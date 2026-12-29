"""Daily closes of the US dollar index, WTI and gold beside the risk score. None enters it.

All three come from Yahoo, the source of the quote cards above the chart, so both show the
same instruments: ICE DXY and the front-month WTI and COMEX gold futures. Nothing is carried
forward.
"""

from datetime import date, timedelta

import pandas as pd

SYMBOLS = {"dxy": "DX-Y.NYB", "wti": "CL=F", "gold": "GC=F"}
ASSETS = tuple(SYMBOLS)


def read_asset(asset: str, start: date, day: date) -> dict:
    """Closes from ``start`` through ``day``. Blocking."""
    from app.services.yfinance.client import get_yfinance_service

    rows = get_yfinance_service().get_history(
        SYMBOLS[asset], start=start.isoformat(), end=(day + timedelta(days=1)).isoformat()
    )
    closes = {row["date"][:10]: row["close"] for row in rows if pd.notna(row["close"])}
    history = [
        [d, round(float(closes[d]), 2)]
        for d in sorted(closes)
        if start.isoformat() <= d <= day.isoformat()
    ]
    if len(history) < 2:
        raise ValueError("Too few values")
    return {"history": history}
