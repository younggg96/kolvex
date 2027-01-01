"""Market context: pullback figures, breadth counts, range payload and partial failures."""

import asyncio
from datetime import date, datetime, timezone

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.api.dependencies.auth import get_current_user_id
from app.api.routes import market_risk
from app.services import market_heatmap_periods as periods
from app.services.market_risk import context
from app.services.market_risk.calendar import trading_days
from app.services.technical_analysis import rsi, rsi_series

DAY = date(2026, 12, 28)
SESSIONS = [d.isoformat() for d in trading_days(context.HISTORY_START, DAY)]


def rows(closes):
    return [{"date": f"{d} 00:00:00", "close": c} for d, c in zip(SESSIONS, closes)]


def test_index_facts_measure_from_the_highest_close_of_the_year():
    closes = [100.0] * len(SESSIONS)
    closes[-300] = 500  # older than 252 sessions: not the yearly high
    closes[-20] = 200
    closes[-1] = 150
    facts = context.index_facts(rows(closes), DAY)
    assert (facts["high"], facts["high_date"]) == (200, SESSIONS[-20])
    assert facts["drawdown"] == -25
    average = sum(closes[-200:]) / 200
    assert facts["average_distance"] == pytest.approx((150 / average - 1) * 100, abs=0.01)
    assert facts["history"][198][2] is None
    assert facts["history"][199][2] == 100


def test_index_history_carries_the_rsi_of_every_session():
    closes = [100.0 + (i % 7) - (i % 3) for i in range(len(SESSIONS))]
    facts = context.index_facts(rows(closes), DAY)
    assert facts["history"][13][3] is None and facts["history"][14][3] is not None
    assert facts["history"][-1][3] == facts["rsi"]
    # Each day's value uses only the closes up to that day.
    assert facts["history"][500][3] == round(rsi(closes[:501]), 1)
    flat_then_up = rsi_series([1.0, 1.0, 2.0], period=2)
    assert flat_then_up == [None, None, 100.0]
    assert rsi([]) is None and rsi([1.0] * 14) is None


def test_a_missing_index_session_is_not_filled():
    with pytest.raises(ValueError):
        context.index_facts(rows([100.0] * len(SESSIONS))[:-1], DAY)


def breadth_input():
    days = SESSIONS[-260:]
    rising = [(d, 100.0 + i) for i, d in enumerate(days)]
    falling = [(d, 900.0 - i) for i, d in enumerate(days)]
    return {"UP1": rising, "UP2": rising, "UP3": rising, "DOWN": falling, "NEW": rising[-60:]}


def test_breadth_counts_only_stocks_with_a_full_average():
    facts = context.breadth_facts(breadth_input(), DAY)
    assert facts["history"][-1] == [SESSIONS[-1], [4, 5], [3, 4]]
    assert facts["universe"] == 5
    # Four of five symbols is the 80% floor, reached at the 47th of 50 sessions.
    assert facts["history"][0] == [SESSIONS[-260:][46], [3, 4], None]


def test_breadth_keeps_a_stock_with_an_odd_missing_close():
    closes = breadth_input()
    del closes["UP1"][-100]
    facts = context.breadth_facts(closes, DAY)
    assert facts["history"][-1][1:] == [[4, 5], [3, 4]]
    # A long hole drops the stock, which leaves too few with a 200-day average here.
    del closes["UP1"][-30:-10]
    with pytest.raises(ValueError):
        context.breadth_facts(closes, DAY)


def test_moves_and_new_highs_count_only_stocks_that_can_be_compared():
    facts = context.breadth_facts(breadth_input(), DAY)
    # NEW has 60 sessions: it moves every day but has no year to set a high in.
    assert facts["moves"][-1] == [SESSIONS[-1], [4, 1, 0], [3, 1, 4]]
    # The latest session's names match its counts.
    assert facts["extreme_symbols"] == {"highs": ["UP1", "UP2", "UP3"], "lows": ["DOWN"]}
    # The first session has nothing to compare with; the year's window fills at the 239th.
    assert facts["moves"][0] == [SESSIONS[-259], [3, 1, 0], None]
    assert [row[0] for row in facts["moves"] if row[2]][0] == SESSIONS[-260:][238]


def test_matching_the_yearly_high_is_not_a_new_one():
    closes = breadth_input()
    for symbol in ("UP1", "UP2"):
        closes[symbol] = closes[symbol][:-1] + [(SESSIONS[-1], closes[symbol][-2][1])]
    facts = context.breadth_facts(closes, DAY)
    assert facts["moves"][-1][1:] == [[2, 1, 2], [1, 1, 4]]


def test_moves_need_most_of_the_universe():
    closes = breadth_input()
    for symbol in ("UP1", "UP2"):
        del closes[symbol][-3]
    facts = context.breadth_facts(closes, DAY)
    rows = {row[0]: row[1:] for row in facts["moves"]}
    # Neither the missing day nor the day after it has a move for the two stocks.
    assert SESSIONS[-3] not in rows
    assert rows[SESSIONS[-2]] == [None, [3, 1, 4]]
    assert rows[SESSIONS[-1]] == [[4, 1, 0], [3, 1, 4]]


def test_breadth_without_the_latest_session_is_unavailable():
    stale = {symbol: bars[:-1] for symbol, bars in breadth_input().items()}
    with pytest.raises(ValueError):
        context.breadth_facts(stale, DAY)


def test_read_closes_drops_the_open_session_and_raises_on_a_failed_batch(monkeypatch):
    stamps = [int(datetime(2026, 12, d, 15, tzinfo=timezone.utc).timestamp()) for d in (24, 28, 29)]

    def fetch(symbols):
        if "BAD" in symbols:
            raise RuntimeError("rate limited")
        quote = {"close": [1, None, 3]}
        series = {"timestamp": stamps, "indicators": {"quote": [quote]}}
        return {"spark": {"result": [{"symbol": s, "response": [series]} for s in symbols]}}

    monkeypatch.setattr(periods, "_fetch", fetch)
    assert periods.read_closes(["A"], "2026-12-29") == {"A": [("2026-12-24", 1)]}
    with pytest.raises(RuntimeError):
        periods.read_closes(["BAD"], "2026-12-29")


class FakeRedis:
    def __init__(self):
        self.values = {}

    async def get_json(self, key):
        return self.values.get(key)

    async def set_json(self, key, value, ttl=None):
        self.values[key] = value


def test_daily_part_is_computed_once_and_failures_pause(monkeypatch):
    redis, calls = FakeRedis(), []
    monkeypatch.setattr(context, "get_redis", lambda: redis)
    monkeypatch.setattr(context, "_cache", {})
    monkeypatch.setattr(context, "_retry", {})

    def fails(day):
        calls.append("fail")
        raise ValueError("no data")

    async def run():
        for _ in range(2):
            assert await context._daily("breadth", DAY, fails) is None
        for _ in range(2):
            assert await context._daily("indexes", DAY, lambda d: calls.append("ok") or {"a": 1})

    asyncio.run(run())
    assert calls == ["fail", "ok"]
    assert list(redis.values) == [f"market-risk:context:v4:indexes:{DAY}"]


def test_new_highs_are_named_largest_company_first(monkeypatch):
    from app.services import market_heatmap, market_heatmap_periods

    closes = breadth_input()
    caps = {"UP1": 1, "UP2": 3, "UP3": 2, "DOWN": 9, "NEW": 4}
    stocks = [{"symbol": s, "name": f"{s} Inc", "market_cap": cap} for s, cap in caps.items()]
    monkeypatch.setattr(
        market_heatmap,
        "get_market_heatmap",
        lambda: {"partial": False, "industries": [{"stocks": stocks}]},
    )
    monkeypatch.setattr(
        market_heatmap_periods, "read_closes", lambda symbols, end: {s: closes[s] for s in symbols}
    )
    named = context._read_breadth(DAY)["extreme_stocks"]
    assert [stock["symbol"] for stock in named["highs"]] == ["UP2", "UP3", "UP1"]
    assert named["lows"] == [{"symbol": "DOWN", "name": "DOWN Inc"}]


EXTREMES = {"highs": [{"symbol": "UP1", "name": "UP1 Inc"}], "lows": []}


def loaded(**patches):
    facts = context.index_facts(rows([100.0] * len(SESSIONS)), DAY)
    return {
        "indexes": {"SPX": facts, "NDX": facts},
        "breadth": {**context.breadth_facts(breadth_input(), DAY), "extreme_stocks": EXTREMES},
        "fear_greed": [{"date": SESSIONS[-1], "score": 52.2, "rating": "neutral"}],
        "put_call": [
            {"date": SESSIONS[-2], "total": 0.61, "equity": 0.44},
            {"date": SESSIONS[-1], "total": 0.85, "equity": 0.62},
        ],
        "aaii": [{"date": SESSIONS[-1], "bullish": 41.5, "neutral": 25.4, "bearish": 33.2}],
        "dxy": {"history": [["2026-12-23", 106.37], ["2026-12-24", 106.06]]},
        "wti": None,
        # Dec 25 is not a session: it stays out of the chart rows.
        "gold": {"history": [["2026-12-25", 3600.0], ["2026-12-28", 3603.1]]},
        **patches,
    }


@pytest.fixture
def client(monkeypatch):
    state = {"data": loaded()}

    async def load(now):
        return state["data"]

    monkeypatch.setattr(context, "load", load)
    app = FastAPI()
    app.include_router(market_risk.router)
    app.dependency_overrides[get_current_user_id] = lambda: "user"
    return TestClient(app), state


def test_context_payload(client):
    http, _ = client
    body = http.get("/market-risk/context?range=1M").json()
    assert "history" not in body["indexes"]["SPX"]
    assert body["breadth"]["above_200"] == [3, 4]
    assert (body["breadth"]["moves"], body["breadth"]["extremes"]) == ([4, 1, 0], [3, 1, 4])
    assert body["breadth"]["extreme_stocks"] == EXTREMES
    assert len(body["points"]) == 31
    last = body["points"][-1]
    assert (last["spx"], last["above_50"], last["above_200"], last["fear_greed"]) == (
        100,
        80,
        75,
        52.2,
    )
    assert last["spx_rsi"] == last["ndx_rsi"] == 100
    assert (last["up"], last["down"], last["new_highs"], last["new_lows"]) == (4, 1, 3, 1)
    assert "fear_greed" not in body["points"][0]
    assert (last["put_call"], last["put_call_equity"], last["aaii_spread"]) == (0.85, 0.62, 8.3)
    assert (body["put_call"]["total"], body["put_call"]["previous"]["total"]) == (0.85, 0.61)
    assert (body["aaii"]["bullish"], body["aaii"]["previous"]) == (41.5, None)
    assert last["gold"] == 3603.1 and "dxy" not in last
    assert body["points"][-2]["dxy"] == 106.06
    assert not any("wti" in point for point in body["points"])
    assert "2026-12-25" not in [point["date"] for point in body["points"]]
    assert http.get("/market-risk/context?range=2Y").status_code == 422


def test_failed_parts_are_null_and_all_failed_is_503(client):
    http, state = client
    state["data"] = loaded(breadth=None, fear_greed=None, put_call=None, aaii=None)
    body = http.get("/market-risk/context").json()
    assert body["breadth"] is None and body["fear_greed"] is None
    assert body["put_call"] is None and body["aaii"] is None
    assert "above_50" not in body["points"][-1] and "up" not in body["points"][-1]
    state["data"] = dict.fromkeys(context.PARTS)
    response = http.get("/market-risk/context")
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "unavailable"


def test_context_requires_sign_in():
    def signed_out():
        raise HTTPException(401)

    app = FastAPI()
    app.include_router(market_risk.router)
    app.dependency_overrides[get_current_user_id] = signed_out
    assert TestClient(app).get("/market-risk/context").status_code == 401
