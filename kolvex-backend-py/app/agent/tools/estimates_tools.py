"""Analyst consensus (Yahoo Finance via yfinance): EPS and revenue estimates, and past surprises.

Gives the earnings agent the consensus it used to lack. Estimates are Yahoo's aggregation of analyst
forecasts at fetch time; past surprises compare reported EPS with the estimate before the report.
"""

import asyncio
import json
import logging
import math
from datetime import datetime, timezone
from typing import Any

from langchain_core.tools import tool

logger = logging.getLogger(__name__)

PERIODS = {
    "0q": "current quarter",
    "+1q": "next quarter",
    "0y": "current fiscal year",
    "+1y": "next fiscal year",
}
MAX_HISTORY = 4


def _value(value: Any) -> Any:
    if value is None or isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return None if math.isnan(value) or math.isinf(value) else round(float(value), 4)
    try:
        number = float(value)
    except (TypeError, ValueError):
        return str(value)
    return None if math.isnan(number) else round(number, 4)


def _records(frame) -> dict[str, dict]:
    if frame is None or getattr(frame, "empty", True):
        return {}
    return {
        str(index): {str(k): _value(v) for k, v in row.items()}
        for index, row in frame.to_dict(orient="index").items()
    }


def estimates_payload(symbol: str, earnings, revenue, history, fetched_at: str) -> dict:
    eps, rev = _records(earnings), _records(revenue)
    periods = []
    for key, label in PERIODS.items():
        if key not in eps and key not in rev:
            continue
        e, r = eps.get(key, {}), rev.get(key, {})
        periods.append(
            {
                "period": key,
                "label": label,
                "eps_avg": e.get("avg"),
                "eps_low": e.get("low"),
                "eps_high": e.get("high"),
                "eps_year_ago": e.get("yearAgoEps"),
                "eps_analysts": e.get("numberOfAnalysts"),
                "eps_growth_pct": None if e.get("growth") is None else round(e["growth"] * 100, 2),
                "revenue_avg": r.get("avg"),
                "revenue_low": r.get("low"),
                "revenue_high": r.get("high"),
                "revenue_year_ago": r.get("yearAgoRevenue"),
                "revenue_analysts": r.get("numberOfAnalysts"),
                "revenue_growth_pct": None
                if r.get("growth") is None
                else round(r["growth"] * 100, 2),
            }
        )
    past = [
        {
            "quarter": str(date)[:10],
            "eps_actual": row.get("epsActual"),
            "eps_estimate": row.get("epsEstimate"),
            "surprise_pct": None
            if row.get("surprisePercent") is None
            else round(row["surprisePercent"] * 100, 2),
        }
        for date, row in sorted(_records(history).items(), reverse=True)[:MAX_HISTORY]
    ]
    payload = {
        "symbol": symbol,
        "source": "Yahoo Finance analyst consensus",
        "fetched_at": fetched_at,
        "currency_note": "revenue in the company's reporting currency, in units (not millions)",
        "estimates": periods,
        "past_surprises": past,
    }
    if not periods and not past:
        payload["error"] = f"no analyst estimates for {symbol}"
    return payload


def _fetch(symbol: str) -> dict:
    import yfinance as yf

    ticker = yf.Ticker(symbol)
    parts = {}
    for name in ("earnings_estimate", "revenue_estimate", "earnings_history"):
        try:
            parts[name] = getattr(ticker, name)
        except Exception as error:  # noqa: BLE001
            logger.info("yfinance %s %s failed: %s", symbol, name, error)
            parts[name] = None
    return estimates_payload(
        symbol,
        parts["earnings_estimate"],
        parts["revenue_estimate"],
        parts["earnings_history"],
        datetime.now(timezone.utc).isoformat(),
    )


@tool
async def get_earnings_estimates(symbol: str) -> str:
    """Analyst consensus from Yahoo Finance: EPS and revenue estimates (average, low, high, number of
    analysts, growth vs a year ago) for the current and next quarter and fiscal year, plus the last
    four quarters' reported EPS against the estimate (surprise %).

    Use before or after earnings ("一致预期是多少", "上季度超预期了吗"). Name the source and the
    fetch time; a period's label is relative ("current quarter"), so pair it with the earnings date
    from get_market_events when you can.

    Answer rules: these are analysts' forecasts, not Kolvex's. Report past surprises as facts, but
    never predict whether the coming report will beat or miss.
    """
    symbol = (symbol or "").strip().upper().lstrip("$")
    try:
        payload = await asyncio.wait_for(asyncio.to_thread(_fetch, symbol), timeout=20)
    except Exception as error:  # noqa: BLE001
        logger.warning("get_earnings_estimates failed: %s", error)
        payload = {"gap": "unavailable", "error": "analyst estimates unavailable"}
    return json.dumps(payload, ensure_ascii=False, default=str)
