"""Upcoming earnings: Yahoo's dates, published events that replace them, and creator counts."""

from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routes import market_data
from app.core.supabase import get_supabase_service
from app.services import earnings_calendar as service
from app.services import market_heatmap
from app.services.market_heatmap import HeatmapUnavailable

NY = ZoneInfo("America/New_York")
# Friday 1 January 2027, in New York.
NOW = datetime(2027, 1, 1, 15, tzinfo=timezone.utc)


def stamp(month, day, hour=8, minute=0, year=2027):
    return int(datetime(year, month, day, hour, minute, tzinfo=NY).timestamp())


def stock(symbol, cap, day, session="pre", estimated=False):
    report = day and {"date": day, "session": session, "estimated": estimated}
    return {"symbol": symbol, "name": f"{symbol} Inc", "market_cap": cap, "next_report": report}


@pytest.fixture
def world(monkeypatch):
    state = {
        "stocks": [
            stock("JPM", 8e11, date(2027, 1, 14)),
            stock("TSM", 1e12, date(2027, 1, 14)),
            stock("NFLX", 3e11, date(2027, 1, 21), "post"),
            stock("BLK", 1e11, date(2027, 1, 15), None, True),
            stock("PAST", 1e11, date(2026, 12, 30)),
            stock("LATER", 1e11, date(2027, 1, 25)),
            stock("NONE", 1e11, None),
        ],
        "complete": True,
        "events": [],
        "rows": [],
    }

    def listed():
        return {s["symbol"]: s for s in state["stocks"]}, state["complete"]

    def rows(db, start, end, tickers):
        state["asked"] = tickers
        if isinstance(state["rows"], Exception):
            raise state["rows"]
        return [row for row in state["rows"] if row["ticker"] in tickers]

    def calendar(db, now):
        if isinstance(state["events"], Exception):
            raise state["events"]
        return {"events": state["events"]}

    monkeypatch.setattr(service, "listed_stocks", listed)
    monkeypatch.setattr(service, "calendar", calendar)
    monkeypatch.setattr(service.digest, "stock_rows_between", rows)
    monkeypatch.setattr(service, "_opinions", None)
    return state


def opinion(ticker, channel, sentiment, published="2026-12-20T00:00:00+00:00"):
    return {
        "ticker": ticker,
        "channel_id": channel,
        "sentiment": sentiment,
        "video_published_at": published,
    }


def event(ticker, day, timing="after_close"):
    return {"event_date": day, "timing": timing, "tickers": [ticker]}


def listing(data):
    return [(r["symbol"], r["date"].isoformat(), r["session"]) for r in data["reports"]]


def test_four_weeks_by_date_then_size(world):
    data = service.upcoming(None, NOW)
    assert (data["today"], data["start_date"]) == (date(2027, 1, 1), date(2026, 12, 28))
    # Already reported, after the fourth week and without a date are left out.
    assert listing(data) == [
        ("TSM", "2027-01-14", "pre"),
        ("JPM", "2027-01-14", "pre"),
        ("BLK", "2027-01-15", None),
        ("NFLX", "2027-01-21", "post"),
    ]
    assert [r["estimated"] for r in data["reports"]] == [False, False, True, False]


def test_the_weekend_starts_at_the_next_week():
    assert service.window(date(2027, 1, 2)) == (date(2027, 1, 4), date(2027, 2, 1))
    assert service.window(date(2027, 1, 4)) == (date(2027, 1, 4), date(2027, 2, 1))


def test_a_published_event_replaces_yahoos_date_and_adds_unlisted_stocks(world):
    world["events"] = [
        event("BLK", "2027-01-13", "before_open"),
        event("KBH", "2026-12-22"),
        event("PENG", "2027-01-05"),
    ]
    data = service.upcoming(None, NOW)
    found = {r["symbol"]: r for r in data["reports"]}
    assert (found["BLK"]["date"], found["BLK"]["session"]) == (date(2027, 1, 13), "pre")
    assert not found["BLK"]["estimated"]
    assert (found["PENG"]["name"], found["PENG"]["market_cap"]) == ("PENG", None)
    assert "KBH" not in found


def test_each_creator_counts_once_with_their_newest_view(world):
    world["stocks"].append(stock("BRK-B", 1e12, date(2027, 1, 16), None))
    world["rows"] = [
        opinion("JPM", "a", "bearish", "2026-12-10T00:00:00+00:00"),
        opinion("JPM", "a", "bullish", "2026-12-12T00:00:00+00:00"),
        opinion("JPM", "b", "mixed"),
        opinion("BRK.B", "a", "bearish"),
        # More than 30 days old.
        opinion("TSM", "a", "bullish", "2026-11-01T00:00:00+00:00"),
    ]
    data = service.upcoming(None, NOW)
    found = {r["symbol"]: r["creators"] for r in data["reports"]}
    assert found["JPM"] == {"total": 2, "bullish": 1, "bearish": 0, "neutral": 1}
    assert found["BRK-B"]["bearish"] == 1
    assert found["TSM"] is None


def test_failed_parts_are_named_and_the_dates_still_show(world):
    world["rows"] = RuntimeError("database")
    world["events"] = RuntimeError("database")
    data = service.upcoming(None, NOW)
    assert len(data["reports"]) == 4
    assert (data["opinions_available"], data["complete"]) == (False, False)


def test_route_contract_and_503(world, monkeypatch):
    app = FastAPI()
    app.include_router(market_data.router)
    app.dependency_overrides[get_supabase_service] = lambda: None
    client = TestClient(app)
    body = client.get("/market/earnings-calendar").json()
    assert (body["weeks"], body["opinion_days"]) == (4, 30)

    def down():
        raise HeatmapUnavailable("down")

    monkeypatch.setattr(service, "listed_stocks", down)
    assert client.get("/market/earnings-calendar").status_code == 503


def test_yahoo_dates_read_in_new_york():
    read = market_heatmap._next_report
    assert read({}) is None
    assert read({"earningsTimestampStart": stamp(1, 21, 16)}) == {
        "date": date(2027, 1, 21),
        "session": "post",
        "estimated": False,
    }
    # A guess, flagged or given as a range, keeps no time of day.
    flagged = {"earningsTimestampStart": stamp(1, 21, 8), "isEarningsDateEstimate": True}
    ranged = {
        "earningsTimestampStart": stamp(1, 21, 8),
        "earningsTimestampEnd": stamp(1, 25, 8),
    }
    for row in (flagged, ranged):
        assert (read(row)["session"], read(row)["estimated"]) == (None, True)


def test_listed_stocks_joins_both_maps(monkeypatch):
    def snapshot(symbols, **flags):
        payload = {
            "stale": False,
            "partial": False,
            "industries": [{"stocks": [stock(s, 1, None) for s in symbols]}],
            **flags,
        }
        return type("Snapshot", (), {"read": lambda self: payload})()

    class Down:
        def read(self):
            raise HeatmapUnavailable("down")

    use = lambda **maps: monkeypatch.setattr(market_heatmap, "_snapshots", maps)  # noqa: E731
    use(industry=snapshot(["A", "B"]), theme=snapshot(["B", "C"]))
    stocks, complete = market_heatmap.listed_stocks()
    assert (sorted(stocks), complete) == (["A", "B", "C"], True)
    use(industry=snapshot(["A"]), theme=snapshot(["C"], stale=True))
    assert market_heatmap.listed_stocks()[1] is False
    use(industry=snapshot(["A"]), theme=Down())
    stocks, complete = market_heatmap.listed_stocks()
    assert (sorted(stocks), complete) == (["A"], False)
