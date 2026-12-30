"""Market heatmap: industry grouping, session dates, cache fallback and HTTP contract."""

import time

import pandas as pd
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from yfinance.const import EQUITY_SCREENER_EQ_MAP

from app.api.routes import market_data
from app.services import market_heatmap as service
from app.services import market_heatmap_periods as periods
from app.services.market_industries import INDUSTRIES
from app.services.market_themes import THEMES, Theme

NOW = time.time()


def quote(symbol, **patches):
    return {
        "symbol": symbol,
        "shortName": f"{symbol} Inc",
        "quoteType": "EQUITY",
        "currency": "USD",
        "regularMarketPrice": 100,
        "regularMarketChangePercent": 1.5,
        "regularMarketPreviousClose": 98.5,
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
    for snapshot in service._snapshots.values():
        monkeypatch.setattr(snapshot, "stored", None)
        monkeypatch.setattr(snapshot, "failed_at", None)
    return fake


def age_snapshot(seconds, group="industry"):
    snapshot = service._snapshots[group]
    stored_at, payload = snapshot.stored
    snapshot.stored = (stored_at - seconds, payload)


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
    with service._snapshots["industry"].lock:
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
        "group",
        "period",
        "session_date",
        "start_date",
        "fetched_at",
        "stale",
        "partial",
        "industries",
    }
    assert (body["group"], body["period"], body["start_date"]) == ("industry", "1d", None)
    assert "previous_close" not in body["industries"][0]["stocks"][0]
    assert client.get("/market/heatmap?period=5y").status_code == 422
    assert client.get("/market/heatmap?group=sector").status_code == 422
    service._snapshots["industry"].stored = None
    yahoo.fail_quotes = True
    assert client.get("/market/heatmap").status_code == 503


SESSION = "2026-03-31"


class Spark:
    """Fake batch closes: every weekday close is 80 unless `closes` overrides a symbol."""

    def __init__(self):
        self.calls = []
        self.fail = set()
        self.closes = {}

    def __call__(self, symbols):
        self.calls.append(symbols)
        if self.fail & set(symbols):
            raise RuntimeError("rate limited")
        return {"spark": {"result": [self._item(symbol) for symbol in symbols]}}

    def _item(self, symbol):
        days = [day.date().isoformat() for day in pd.bdate_range("2024-06-03", SESSION)]
        bars = self.closes.get(symbol, {day: 80 if day < "2026-03-30" else 100 for day in days})
        stamps = [
            int(pd.Timestamp(f"{day} 09:30", tz="America/New_York").timestamp()) for day in bars
        ]
        quote = {"close": list(bars.values())}
        return {
            "symbol": symbol,
            "response": [{"timestamp": stamps, "indicators": {"quote": [quote]}}],
        }


@pytest.fixture
def spark(yahoo, monkeypatch):
    stamp = pd.Timestamp(f"{SESSION} 16:00", tz="America/New_York").timestamp()
    monkeypatch.setattr(service.time, "time", lambda: stamp + 60)
    for row in yahoo.quotes:
        row["regularMarketTime"] = int(stamp)
    fake = Spark()
    monkeypatch.setattr(periods, "_fetch", fake)
    monkeypatch.setattr(periods, "_bases", {})
    monkeypatch.setattr(periods, "_failed_at", None)
    return fake


def moves(data):
    return {s["symbol"]: s["change_percent"] for g in data["industries"] for s in g["stocks"]}


@pytest.mark.parametrize(
    ("period", "start"),
    [
        ("1w", "2026-03-24"),
        # February has no 31st, and the 28th is a Saturday: Friday's close counts.
        ("1m", "2026-02-27"),
        ("3m", "2025-12-31"),
        ("ytd", "2025-12-31"),
        ("1y", "2025-03-31"),
    ],
)
def test_a_period_is_measured_from_the_last_close_on_or_before_its_start(spark, period, start):
    data = service.get_market_heatmap(period)
    assert (data["period"], data["start_date"]) == (period, start)
    assert moves(data) == {"NVDA": 25, "AMD": 25, "JPM": 25}


def test_every_period_shares_one_read_and_leaves_the_day_map_alone(spark):
    for period in ("1w", "1y", "ytd", "1w"):
        service.get_market_heatmap(period)
    assert spark.calls == [["AMD", "JPM", "NVDA"]]
    assert moves(service.get_market_heatmap()) == {"NVDA": 11.75, "AMD": -2, "JPM": 1.5}


def test_a_stock_without_a_close_at_the_start_has_no_move(spark):
    recent = {"2026-03-02": 80, "2026-03-30": 100}
    spark.closes = {
        "NVDA": recent,  # listed in March
        "AMD": {"2025-03-03": 80, **recent},  # a gap around the anniversary
    }
    data = service.get_market_heatmap("1y")
    assert moves(data) == {"NVDA": None, "AMD": None, "JPM": 25}
    assert not data["partial"], "a missing base is a fact, not a failed read"


def test_closes_on_another_split_basis_are_not_compared(spark, yahoo):
    yahoo.quotes[0]["regularMarketPreviousClose"] = 9.85
    yahoo.quotes[0]["regularMarketPrice"] = 10
    assert moves(service.get_market_heatmap("1m")) == {"NVDA": None, "AMD": 25, "JPM": 25}


def test_a_halted_stock_has_no_period_move(spark, yahoo):
    yahoo.quotes[1]["regularMarketTime"] -= 3 * 86400
    assert moves(service.get_market_heatmap("1m")) == {"NVDA": 25, "AMD": None, "JPM": 25}


def test_a_failed_batch_is_flagged_and_retried_alone_after_a_pause(spark, monkeypatch):
    monkeypatch.setattr(periods, "CHUNK_SIZE", 1)
    spark.fail = {"AMD"}
    data = service.get_market_heatmap("1m")
    assert data["partial"] and moves(data)["AMD"] is None and moves(data)["NVDA"] == 25
    spark.fail = set()
    spark.calls.clear()
    service.get_market_heatmap("1m")
    assert spark.calls == []
    periods._failed_at -= periods.RETRY_AFTER_FAILURE
    data = service.get_market_heatmap("1m")
    assert spark.calls == [["AMD"]] and not data["partial"]


def test_no_closes_at_all_is_unavailable_but_the_day_map_still_works(spark):
    spark.fail = {"AMD"}
    with pytest.raises(service.HeatmapUnavailable):
        service.get_market_heatmap("1m")
    assert moves(service.get_market_heatmap())["NVDA"] == 11.75


class Quotes:
    """Fake quotes by symbol: every stock moves 1.5% unless `patches` overrides it."""

    def __init__(self):
        self.calls = []
        self.fail = False
        self.missing = set()
        self.patches = {}

    def __call__(self, symbols):
        self.calls.append(symbols)
        if self.fail:
            raise RuntimeError("rate limited")
        return {
            "quotes": [
                quote(symbol, **self.patches.get(symbol, {}))
                for symbol in symbols
                if symbol not in self.missing
            ]
        }


@pytest.fixture
def themes(yahoo, monkeypatch):
    fake = Quotes()
    monkeypatch.setattr(service, "_quote", fake)
    monkeypatch.setattr(
        service,
        "THEMES",
        (
            Theme("cloud", "AI", "人工智能", "Cloud", "云", ("GLXY", "ORCL")),
            Theme("crypto", "Frontier", "前沿", "Crypto", "加密", ("COIN", "GLXY")),
        ),
    )
    return fake


def test_the_theme_list_is_well_formed():
    assert len({theme.key for theme in THEMES}) == len(THEMES)
    for theme in THEMES:
        assert all(theme), theme.key
        assert len(set(theme.symbols)) == len(theme.symbols), theme.key
        assert all(service._SYMBOL.fullmatch(symbol) for symbol in theme.symbols), theme.key


def test_groups_by_theme_with_small_caps_and_shared_stocks(yahoo, themes):
    themes.patches = {"GLXY": {"marketCap": 4e9}}
    data = service.get_market_heatmap(group="theme")
    assert data["group"] == "theme" and not data["partial"]
    assert symbols(data) == {"cloud": ["ORCL", "GLXY"], "crypto": ["COIN", "GLXY"]}
    assert (data["industries"][0]["sector_zh"], data["industries"][0]["name_zh"]) == (
        "人工智能",
        "云",
    )
    assert themes.calls == [("COIN", "GLXY", "ORCL")], "a shared stock is read once"
    assert yahoo.quote_calls == 0 and yahoo.member_calls == []


def test_a_delisted_theme_stock_is_logged_and_left_out(themes, caplog):
    themes.missing = {"COIN"}
    data = service.get_market_heatmap(group="theme")
    assert symbols(data)["crypto"] == ["GLXY"]
    assert "COIN" in caplog.text
    assert not data["partial"], "a delisting is a fact, not a failed read"


def test_one_failed_theme_batch_fails_the_refresh(themes, monkeypatch):
    service.get_market_heatmap(group="theme")
    monkeypatch.setattr(service, "QUOTE_CHUNK_SIZE", 2)
    themes.fail = True
    age_snapshot(service.TTL, "theme")
    assert service.get_market_heatmap(group="theme")["stale"]
    age_snapshot(service.MAX_AGE, "theme")
    with pytest.raises(service.HeatmapUnavailable):
        service.get_market_heatmap(group="theme")
    assert not service.get_market_heatmap()["stale"], "the industry map does not depend on it"


def test_themes_have_periods_too(spark, themes):
    stamp = pd.Timestamp(f"{SESSION} 16:00", tz="America/New_York").timestamp()
    themes.patches = {s: {"regularMarketTime": int(stamp)} for s in ("COIN", "GLXY", "ORCL")}
    data = service.get_market_heatmap("1m", "theme")
    assert (data["group"], data["start_date"]) == ("theme", "2026-02-27")
    assert moves(data) == {"COIN": 25, "GLXY": 25, "ORCL": 25}
