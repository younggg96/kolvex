"""Market heatmap: industry grouping, session dates, cache fallback and HTTP contract."""

import time

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from yfinance.const import EQUITY_SCREENER_EQ_MAP

from app.api.routes import market_data
from app.services import market_heatmap as service
from app.services.market_industries import INDUSTRIES

NOW = time.time()


def quote(symbol, **patches):
    return {
        "symbol": symbol,
        "shortName": f"{symbol} Inc",
        "quoteType": "EQUITY",
        "currency": "USD",
        "regularMarketPrice": 100,
        "regularMarketChangePercent": 1.5,
        "regularMarketTime": int(NOW),
        "marketCap": 50e9,
        **patches,
    }


class Yahoo:
    """Fake screener: `quotes` is the ranked list, `members` maps industry to symbols."""

    def __init__(self):
        self.quotes = [
            quote("NVDA", marketCap=4e12, regularMarketChangePercent=11.75),
            quote("AMD", marketCap=4e11, regularMarketChangePercent=-2),
            quote("JPM", marketCap=8e11),
        ]
        self.members = {"Semiconductors": ["AMD", "NVDA"], "Banks—Diversified": ["JPM"]}
        self.fail_quotes = False
        self.fail_industries = set()
        self.quote_calls = 0
        self.member_calls = []

    def __call__(self, minimum_cap, offset=0, industry=None):
        if industry:
            self.member_calls.append(industry)
            if industry in self.fail_industries:
                raise RuntimeError("rate limited")
            return {"quotes": [quote(symbol) for symbol in self.members.get(industry, [])]}
        self.quote_calls += 1
        if self.fail_quotes:
            raise RuntimeError("rate limited")
        page = self.quotes[offset : offset + service.PAGE_SIZE]
        return {"total": len(self.quotes), "quotes": page}


@pytest.fixture
def yahoo(monkeypatch):
    fake = Yahoo()
    monkeypatch.setattr(service, "_screen", fake)
    monkeypatch.setattr(service, "_members", {})
    monkeypatch.setattr(service, "_snapshot", None)
    monkeypatch.setattr(service, "_failed_at", None)
    return fake


def age_snapshot(seconds):
    stored_at, payload = service._snapshot
    service._snapshot = (stored_at - seconds, payload)


def symbols(data):
    return {group["key"]: [s["symbol"] for s in group["stocks"]] for group in data["industries"]}


def test_industry_table_matches_the_yahoo_taxonomy():
    expected = {
        (sector, name)
        for sector, names in EQUITY_SCREENER_EQ_MAP["industry"].items()
        for name in names
    }
    assert {(item.sector, item.yahoo) for item in INDUSTRIES} == expected
    assert len({item.key for item in INDUSTRIES}) == len(INDUSTRIES)
    assert all(item.name_zh for item in INDUSTRIES)


def test_groups_by_industry_largest_first(yahoo):
    data = service.get_market_heatmap()
    assert symbols(data) == {"semiconductors": ["NVDA", "AMD"], "banks-diversified": ["JPM"]}
    semis = next(group for group in data["industries"] if group["key"] == "semiconductors")
    assert (semis["name"], semis["name_zh"]) == ("Semiconductors", "半导体")
    assert semis["stocks"][0]["change_percent"] == 11.75
    assert not data["stale"] and not data["partial"]


def test_reads_every_page_once(yahoo, monkeypatch):
    monkeypatch.setattr(service, "PAGE_SIZE", 2)
    assert symbols(service.get_market_heatmap())["banks-diversified"] == ["JPM"]
    assert yahoo.quote_calls == 2


def test_excludes_preferred_series_small_caps_and_malformed_rows(yahoo):
    yahoo.quotes += [
        quote("JPM-PC", marketCap=8e11),
        quote("KEY-PK"),
        quote("TINY", marketCap=9e9),
        quote("ETF", quoteType="ETF"),
        quote("CAD", currency="CAD"),
        quote("NOPX", regularMarketPrice=None),
        quote("OLD", regularMarketTime=NOW - 8 * 86400),
        quote("BRK-B"),
        None,
    ]
    yahoo.members["Banks—Diversified"] += [
        "JPM-PC",
        "KEY-PK",
        "TINY",
        "ETF",
        "CAD",
        "NOPX",
        "OLD",
        "BRK-B",
    ]
    assert symbols(service.get_market_heatmap())["banks-diversified"] == ["JPM", "BRK-B"]


def test_a_halted_stock_keeps_its_tile_without_an_old_move(yahoo):
    yahoo.quotes[1]["regularMarketTime"] = NOW - 3 * 86400
    stocks = service.get_market_heatmap()["industries"]
    changes = {s["symbol"]: s["change_percent"] for group in stocks for s in group["stocks"]}
    assert changes == {"NVDA": 11.75, "AMD": None, "JPM": 1.5}


def test_quotes_refresh_without_rereading_industries(yahoo):
    service.get_market_heatmap()
    service.get_market_heatmap()
    assert yahoo.quote_calls == 1
    assert len(yahoo.member_calls) == len(INDUSTRIES)
    age_snapshot(service.TTL)
    yahoo.quotes[0]["regularMarketChangePercent"] = 9
    data = service.get_market_heatmap()
    semis = next(group for group in data["industries"] if group["key"] == "semiconductors")
    assert semis["stocks"][0]["change_percent"] == 9
    assert len(yahoo.member_calls) == len(INDUSTRIES)


def test_a_failed_industry_is_flagged_and_retried_alone(yahoo):
    yahoo.fail_industries = {"Semiconductors"}
    data = service.get_market_heatmap()
    assert data["partial"] and symbols(data) == {"banks-diversified": ["JPM"]}
    yahoo.fail_industries = set()
    yahoo.member_calls.clear()
    age_snapshot(service.TTL)
    data = service.get_market_heatmap()
    assert yahoo.member_calls == ["Semiconductors"]
    assert not data["partial"] and "semiconductors" in symbols(data)


def test_failed_refresh_serves_a_labelled_recent_snapshot_then_gives_up(yahoo):
    first = service.get_market_heatmap()
    yahoo.fail_quotes = True
    age_snapshot(service.TTL)
    data = service.get_market_heatmap()
    assert data["stale"] and data["fetched_at"] == first["fetched_at"]
    calls = yahoo.quote_calls
    service.get_market_heatmap()
    assert yahoo.quote_calls == calls, "a failure must not be retried on every request"
    age_snapshot(service.MAX_AGE)
    with pytest.raises(service.HeatmapUnavailable):
        service.get_market_heatmap()


def test_callers_during_a_refresh_get_the_current_snapshot(yahoo):
    service.get_market_heatmap()
    age_snapshot(service.TTL)
    with service._refresh_lock:
        data = service.get_market_heatmap()
    assert symbols(data)["semiconductors"] == ["NVDA", "AMD"]
    assert not data["stale"]


def test_route_returns_the_contract_or_503(yahoo):
    app = FastAPI()
    app.include_router(market_data.router)
    client = TestClient(app)
    body = client.get("/market/heatmap").json()
    assert set(body) == {
        "source",
        "session_date",
        "fetched_at",
        "stale",
        "partial",
        "industries",
    }
    service._snapshot = None
    yahoo.fail_quotes = True
    assert client.get("/market/heatmap").status_code == 503
