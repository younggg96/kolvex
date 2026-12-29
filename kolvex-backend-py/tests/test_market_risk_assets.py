"""Dollar index, WTI and gold closes: source symbols, blank rows and the date window."""

from datetime import date
from types import SimpleNamespace

import pytest

from app.services.market_risk import assets
from app.services.yfinance import client

START, DAY = date(2011, 1, 3), date(2026, 12, 28)


def serve(monkeypatch, closes):
    calls = []

    def get_history(symbol, start, end):
        calls.append((symbol, start, end))
        return [{"date": f"{day} 00:00:00", "close": close} for day, close in closes]

    monkeypatch.setattr(
        client, "get_yfinance_service", lambda: SimpleNamespace(get_history=get_history)
    )
    return calls


def test_assets_use_the_same_symbols_as_the_quote_cards(monkeypatch):
    calls = serve(monkeypatch, [("2026-12-24", 1.0), ("2026-12-28", 2.0)])
    for asset in assets.ASSETS:
        assets.read_asset(asset, START, DAY)
    assert calls == [
        (symbol, "2011-01-03", "2026-12-29") for symbol in ("DX-Y.NYB", "CL=F", "GC=F")
    ]


def test_blank_days_and_the_open_session_are_dropped(monkeypatch):
    serve(
        monkeypatch,
        [
            ("2010-12-31", 1.0),
            ("2026-12-24", 80.93),
            ("2026-12-27", float("nan")),
            ("2026-12-28", 79.889999),
            ("2026-12-29", 78.76),
        ],
    )
    assert assets.read_asset("wti", START, DAY) == {
        "history": [["2026-12-24", 80.93], ["2026-12-28", 79.89]]
    }


def test_too_few_values_raise(monkeypatch):
    serve(monkeypatch, [("2026-12-28", 1.0)])
    with pytest.raises(ValueError):
        assets.read_asset("gold", START, DAY)
