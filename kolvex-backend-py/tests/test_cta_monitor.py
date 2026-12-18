import json
from datetime import date
from unittest.mock import Mock

import numpy as np
import pandas as pd
import pytest

from app.services import cta_monitor as model

DAY = date(2026, 12, 17)


def bars():
    return [
        {"date": str(d), "open": 100 + i, "close": 101 + i}
        for i, d in enumerate(model.trading_days(date(2015, 1, 1), DAY))
    ]


def test_history_and_next_session_thresholds():
    rows = bars()
    result = model.build(rows, DAY)
    json.dumps(result, allow_nan=False)
    assert len(result["history"]) > 2500
    assert result["history"][-1]["date"] == str(DAY)
    assert result["position"] == pytest.approx(result["history"][-1]["position"], abs=0.0001)
    for t in result["triggers"]:
        prices = [r["close"] for r in rows[-t["days"] + 1 :]] + [t["level"]]
        assert np.mean(prices) == pytest.approx(t["level"])
        assert t["trend"] == 1
    for s in result["scenarios"]:
        for key in ("week", "month"):
            assert abs(result["position"] + s[key]) <= 100.00001


def test_gap_is_not_forward_filled():
    rows = bars()
    del rows[-10]
    with pytest.raises(ValueError):
        model.build(rows, DAY)


def test_flat_and_volatile_trends():
    assert model.simulate(pd.Series([10.0] * 200), 0, 21) == 0
    prices = pd.Series(np.geomspace(100, 300, 220))
    assert model.exposure(prices).iloc[-1] == pytest.approx(100)
    prices.iloc[-2] *= 0.75
    assert 0 < model.exposure(prices).iloc[-1] < 50


def test_execution_is_lagged_and_uses_last_close():
    frame = pd.DataFrame(
        {"open": [100, 200, 220], "close": [150, 240, 198], "position": [100, 0, -100]}
    )
    stats = model.backtest(frame)
    assert stats["returnPct"] == pytest.approx(10)
    assert stats["benchmark"] == pytest.approx(-1)
    assert stats["drawdown"] == 0


@pytest.mark.asyncio
async def test_no_redis_cache_and_failure(monkeypatch):
    monkeypatch.setattr(model, "_cache", {})
    monkeypatch.setattr(model, "_retry", {})
    monkeypatch.setattr(model, "latest_completed_trading_day", lambda now: DAY)
    calculate = Mock(side_effect=[{"date": str(DAY)}, ValueError()])
    monkeypatch.setattr(model, "calculate", calculate)
    assert await model.load("SPX") == {"date": str(DAY)}
    assert await model.load("SPX") == {"date": str(DAY)}
    assert await model.load("NDX") is None
    assert await model.load("NDX") is None
    assert calculate.call_count == 2
