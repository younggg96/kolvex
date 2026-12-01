from datetime import datetime, timezone
from unittest.mock import MagicMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies.auth import get_current_user_id
from app.api.routes.trade_os import market, plans
from app.services.trade_os import market_regime
from app.services.trade_os.market_regime import evaluate_benchmark_bars
from app.services.trade_os.trade_plan_service import TradePlanService


def _generate_bars(num_bars: int, start_price: float, step: float):
    bars = []
    price = start_price
    for i in range(num_bars):
        price += step
        bars.append(
            {
                "date": f"2026-01-{(i % 28) + 1:02d}",
                "open": price - 1.0,
                "high": price + 2.0,
                "low": price - 2.0,
                "close": price,
                "volume": 50000000,
            }
        )
    return bars


def test_evaluate_benchmark_insufficient_bars():
    bars = _generate_bars(50, 100.0, 0.5)
    res = evaluate_benchmark_bars("SPY", bars)
    assert res["valid"] is False
    assert res["status"] == "stale_data"


def test_evaluate_benchmark_bullish():
    # 250 bars with upward trend: 100 up to 225
    bars = _generate_bars(250, 100.0, 0.5)
    res = evaluate_benchmark_bars("SPY", bars)
    assert res["valid"] is True
    assert res["status"] == "bullish"
    assert res["is_above_sma200"] is True
    assert res["is_above_sma50"] is True
    assert res["is_golden_cross"] is True


def test_evaluate_benchmark_bearish():
    # 250 bars with downward trend: 300 down to 175
    bars = _generate_bars(250, 300.0, -0.5)
    res = evaluate_benchmark_bars("QQQ", bars)
    assert res["valid"] is True
    assert res["status"] == "bearish"
    assert res["is_above_sma200"] is False


# compute_market_regime rules (Swing V3.0, PRD §6.3) are covered in test_trade_os_swing_v3.py.


@pytest.mark.parametrize(
    ("has_stale_snapshot", "qqq_close_date", "qqq_bar_count", "expected_regime", "expected_status"),
    [
        (False, "2026-11-30", 250, "risk_on", "approved"),
        (True, "2026-11-30", 250, "risk_on", "approved"),
        (False, "2026-11-25", 250, "unknown", "blocked"),
        (False, "2026-11-30", 0, "unknown", "blocked"),
    ],
)
def test_approval_recovers_unavailable_market_snapshot(
    monkeypatch, has_stale_snapshot, qqq_close_date, qqq_bar_count, expected_regime, expected_status
):
    from app.core import supabase
    from app.services.trade_os import trading_calendar
    from app.services.yfinance import client as yfinance_client

    class MarketHours(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 12, 1, 20, tzinfo=timezone.utc).astimezone(tz)

    monkeypatch.setattr(market_regime, "datetime", MarketHours)
    monkeypatch.setattr(trading_calendar, "datetime", MarketHours)
    monkeypatch.setattr(market_regime, "_CACHED_REGIME", None)
    monkeypatch.setattr(market_regime, "_LAST_LIVE_REFRESH", None)
    market_db = MagicMock()
    stored_query = market_db.table.return_value.select.return_value.order.return_value
    stored_rows = []
    if has_stale_snapshot:
        stale_bars = _generate_bars(250, 100, 0.5)
        stale_bars[-1]["date"] = "2026-11-24"
        stored_rows.append(
            {
                "spy_metrics": evaluate_benchmark_bars("SPY", stale_bars),
                "qqq_metrics": evaluate_benchmark_bars("QQQ", stale_bars),
                "evaluated_at": "2026-11-24T22:00:00+00:00",
            }
        )
    stored_query.limit.return_value.execute.return_value.data = stored_rows
    monkeypatch.setattr(supabase, "get_supabase_service", lambda: market_db)

    spy_bars = _generate_bars(250, 100, 0.5)
    spy_bars[-1]["date"] = "2026-11-30"
    unfinished_bar = {"date": "2026-12-01", "close": 1}
    qqq_bars = _generate_bars(qqq_bar_count, 100, 0.5)
    if qqq_bars:
        qqq_bars[-1]["date"] = qqq_close_date
    history = {"SPY": spy_bars + [unfinished_bar], "QQQ": qqq_bars}
    fetch = Mock(side_effect=lambda symbol, **_: history[symbol])
    monkeypatch.setattr(yfinance_client, "get_yfinance_service", lambda: Mock(get_history=fetch))

    # Only the user account and DB I/O are stubbed. The approval route runs the real risk checks.
    plan_db = MagicMock()
    query = plan_db.table.return_value
    query.select.return_value = query.eq.return_value = query.order.return_value = query
    query.limit.return_value = query
    query.execute.return_value.data = []
    service = TradePlanService(plan_db)
    monkeypatch.setattr(
        service,
        "get_plan",
        lambda *_: {
            "account_id": "account",
            "symbol": "NVDA",
            "side": "long",
            "planned_entry": 130,
            "planned_stop": 123.5,
            "planned_target": 143,
            "planned_quantity": 16,
        },
    )
    monkeypatch.setattr(service, "list_plans", lambda *_: [])
    monkeypatch.setattr(
        service.account_service, "get_account", lambda *_: {"initial_equity": 50000}
    )
    monkeypatch.setattr(service.account_service, "get_latest_equity", lambda *_: None)
    monkeypatch.setattr(service.account_service, "get_equity_history", lambda *_, **__: [])
    monkeypatch.setattr(service.position_service, "get_open_positions", lambda *_: [])

    app = FastAPI()
    app.include_router(market.router)
    app.include_router(plans.router)
    app.dependency_overrides[get_current_user_id] = lambda: "user"
    app.dependency_overrides[plans.get_plan_service] = lambda: service
    client = TestClient(app)

    approval = client.post("/plans/plan/approve", json={"market_regime": "risk_on"})
    assert approval.status_code == 200, approval.text
    assert approval.json()["status"] == expected_status
    check = next(
        row for row in approval.json()["assessment"]["checks"] if row["rule"] == "market_regime"
    )
    assert check["current_value"] == expected_regime

    response = client.get("/market/regime")
    assert response.status_code == 200
    assert response.json()["regime"] == expected_regime
    assert response.json()["data_as_of"] == "2026-11-30"
    assert [call.args[0] for call in fetch.call_args_list] == ["SPY", "QQQ"]
    market_db.table.return_value.insert.assert_not_called()
