"""US dollar, oil and gold beside the risk score. None of them enters it.

The dollar is the Fed's broad trade-weighted index and oil the WTI spot price, both from
FRED, which publishes them days late. FRED has no daily gold price, so gold is the COMEX
front-month future from Yahoo. Each value keeps its own date; nothing is carried forward.
"""

from datetime import date, timedelta

import httpx
import pandas as pd

from app.services.market_risk.sources import FRED_CSV_URL, TIMEOUT, parse_fred_series

FRED_SERIES = {"dollar": "DTWEXBGS", "oil": "DCOILWTICO"}
GOLD_SYMBOL = "GC=F"
ASSETS = (*FRED_SERIES, "gold")


def _change(value: float, base: float | None) -> float | None:
    # WTI settled below zero in April 2020; a percentage of that means nothing.
    return round((value / base - 1) * 100, 2) if base and base > 0 else None


def asset_facts(points: list[tuple[date, float]]) -> dict:
    """Latest value, its change on the prior value and over a month and a year, and history."""
    points = sorted(points)
    if len(points) < 2:
        raise ValueError("Too few values")
    (previous_day, previous), (day, value) = points[-2:]

    def before(**offset) -> float | None:
        start = (pd.Timestamp(day) - pd.DateOffset(**offset)).date()
        return next((v for d, v in reversed(points) if d <= start), None)

    return {
        "date": day.isoformat(),
        "value": round(value, 2),
        "previous_date": previous_day.isoformat(),
        "change": _change(value, previous),
        "month_change": _change(value, before(months=1)),
        "year_change": _change(value, before(years=1)),
        "history": [[d.isoformat(), round(v, 2)] for d, v in points],
    }


def read_asset(asset: str, start: date, day: date) -> dict:
    """Facts for one asset through ``day``. Blocking."""
    if asset in FRED_SERIES:
        series = FRED_SERIES[asset]
        response = httpx.get(
            FRED_CSV_URL.format(series_id=series), timeout=TIMEOUT, follow_redirects=True
        )
        response.raise_for_status()
        points = [(p.trading_date, p.value) for p in parse_fred_series(response.content, series)]
    else:
        from app.services.yfinance.client import get_yfinance_service

        rows = get_yfinance_service().get_history(
            GOLD_SYMBOL, start=start.isoformat(), end=(day + timedelta(days=1)).isoformat()
        )
        points = [(date.fromisoformat(row["date"][:10]), row["close"]) for row in rows]
    return asset_facts([(d, float(v)) for d, v in points if pd.notna(v) and start <= d <= day])
