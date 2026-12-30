"""Moves of the instruments on the Markets page's trend and macro tabs, ranked over one period.

The groups are the Web's ``lib/marketBenchmarks.ts`` (tests/test_market_trends.py compares them).
Periods use the market heatmap's rule: the latest regular price against the last close on or before
the period's first day, so every row names the day it is measured from. Nothing is filled in: an
instrument without a quote or a base close is listed as unavailable.
"""

import asyncio
import logging
from datetime import date, datetime, timezone
from typing import NamedTuple, Optional
from zoneinfo import ZoneInfo

from app.services.market_heatmap_periods import (
    MAX_GAP,
    HeatmapPeriod,
    period_change,
    period_start,
    read_bases,
)
from app.services.yfinance.client import get_yfinance_service

logger = logging.getLogger(__name__)

NEW_YORK = ZoneInfo("America/New_York")
BENCHMARK = "^GSPC"
BITCOIN = "BTC-USD"
# A rise here is stress, not strength, so no gap to the S&P 500 is given.
VOLATILITY = ("^VIX", "^MOVE")


class Instrument(NamedTuple):
    symbol: str
    name_en: str
    name_zh: str


GROUPS: dict[str, tuple[Instrument, ...]] = {
    "indices": (
        Instrument("^GSPC", "S&P 500", "标普 500"),
        Instrument("^IXIC", "NASDAQ", "纳斯达克"),
        Instrument("^DJI", "Dow Jones", "道琼斯"),
        Instrument("^RUT", "Russell 2000", "罗素 2000"),
        Instrument("^VIX", "VIX", "VIX"),
    ),
    "sectors": (
        Instrument("IXP", "Communication services", "通讯服务"),
        Instrument("XLY", "Consumer discretionary", "非必需品消费"),
        Instrument("XLP", "Consumer staples", "必需品消费"),
        Instrument("XLE", "Energy", "能源"),
        Instrument("KBWB", "Banks", "银行"),
        Instrument("XLU", "Utilities", "公共事业"),
        Instrument("IYR", "Real estate / REITs", "房地产 / REITs"),
        Instrument("XLK", "Technology", "科技"),
        Instrument("XLV", "Health care", "医疗"),
        Instrument("ITA", "Aerospace & defense", "国防"),
        Instrument("IAK", "Insurance", "保险"),
        Instrument("SOXX", "Semiconductors", "芯片"),
        Instrument("IGV", "Software", "软件"),
    ),
    "styles": (
        Instrument("IWD", "Russell 1000 value", "罗素1000价值"),
        Instrument("IWF", "Russell 1000 growth", "罗素1000成长"),
        Instrument("MAGS", "Magnificent Seven", "前七大科技"),
        Instrument("RSP", "S&P 500 equal weight", "标普等权指数"),
        Instrument("SPHB", "High beta", "高贝塔动能"),
    ),
    "cross_assets": (
        Instrument("DX-Y.NYB", "US dollar index (DXY)", "美元指数 DXY"),
        Instrument("CL=F", "WTI crude oil futures", "WTI 原油期货"),
        Instrument("GC=F", "Gold futures", "黄金期货"),
        Instrument("TLT", "20+ year Treasury bonds", "长期美债 TLT"),
        Instrument("^MOVE", "MOVE bond volatility", "MOVE 债券波动率"),
        Instrument(BITCOIN, "Bitcoin", "比特币"),
    ),
}
# Daily FRED series beside the cross assets, in percent; their moves are in basis points.
RATES = (
    Instrument("DGS2", "2-year Treasury yield", "2年美债收益率"),
    Instrument("DGS10", "10-year Treasury yield", "10年美债收益率"),
    Instrument("BAMLH0A0HYM2", "High-yield bond spread", "垃圾债利差"),
)


def _closes_before(points: list[tuple[str, float]], start: str) -> Optional[tuple[str, float]]:
    """The last (day, value) on or before ``start``, unless the source has a gap there."""
    base = next((point for point in reversed(points) if point[0] <= start), None)
    if base and (date.fromisoformat(start) - date.fromisoformat(base[0])).days <= MAX_GAP:
        return base
    return None


def _bitcoin_change(period: HeatmapPeriod, price: float) -> Optional[tuple[float, str]]:
    # Its daily bars are UTC days, which the heatmap's reader would date one New York day early.
    rows = get_yfinance_service().get_history(BITCOIN, period="2y", interval="1d")
    points = [(row["date"][:10], row["close"]) for row in rows if row.get("close")]
    base = _closes_before(
        points, period_start(period, datetime.now(timezone.utc).date().isoformat())
    )
    return (round((price / base[1] - 1) * 100, 4), base[0]) if base else None


def _measure(quotes: dict[str, dict], period: HeatmapPeriod) -> dict[str, dict]:
    """symbol -> price, session, change and the day it is measured from; no change, no entry."""
    known = {}
    for symbol, quote in quotes.items():
        price, stamp = quote.get("current_price"), quote.get("market_time")
        if price and stamp:
            session = datetime.fromtimestamp(stamp, NEW_YORK).date().isoformat()
            known[symbol] = (price, session, quote)
    measured = {}
    if period == "1d":
        for symbol, (price, session, quote) in known.items():
            if quote.get("change_percent") is not None:
                measured[symbol] = {
                    "price": price,
                    "session_date": session,
                    "change_pct": round(quote["change_percent"], 2),
                    "measured_from": "previous close",
                }
        return measured
    bases = {}
    # Futures can already be in the next session while the ETFs are not.
    for session in {session for _, session, _ in known.values()}:
        symbols = [s for s, (_, day, _) in known.items() if day == session and s != BITCOIN]
        if symbols:
            bases.update(read_bases(symbols, session)[0])
    for symbol, (price, session, quote) in known.items():
        try:
            change = (
                _bitcoin_change(period, price)
                if symbol == BITCOIN
                else period_change(bases.get(symbol), period, price, quote.get("previous_close"))
            )
        except Exception as error:  # noqa: BLE001 - one instrument must not sink the others
            logger.warning("Market trend %s failed: %s", symbol, error)
            continue
        if change:
            measured[symbol] = {
                "price": price,
                "session_date": session,
                "change_pct": round(change[0], 2),
                "measured_from": change[1],
            }
    return measured


def group_trends(group: str, period: HeatmapPeriod) -> dict:
    """The group ranked from strongest to weakest, each beside the S&P 500's move. Blocking."""
    instruments = GROUPS[group]
    symbols = [BENCHMARK, *(item.symbol for item in instruments)]
    measured = _measure(get_yfinance_service().get_multiple_quotes(symbols), period)
    benchmark = measured.get(BENCHMARK)
    rows = []
    for item in instruments:
        row = measured.get(item.symbol)
        if row:
            versus = benchmark and item.symbol not in (BENCHMARK, *VOLATILITY)
            rows.append(
                {
                    **item._asdict(),
                    **row,
                    "vs_sp500_pp": round(row["change_pct"] - benchmark["change_pct"], 2)
                    if versus
                    else None,
                }
            )
    rows.sort(key=lambda row: -row["change_pct"])
    return {
        "sp500": benchmark,
        "ranked": rows,
        "unavailable": [item.name_en for item in instruments if item.symbol not in measured],
    }


def rate_change(history: list[dict], period: HeatmapPeriod) -> Optional[dict]:
    """The latest daily observation (percent) and its move over the period in basis points."""
    points = [(row["date"], row["value"]) for row in history]
    if not points:
        return None
    day, value = points[-1]
    if period == "1d":
        base = points[-2] if len(points) > 1 else None
    else:
        base = _closes_before(points, period_start(period, day))
    return {
        "value_pct": value,
        "date": day,
        "change_bp": round((value - base[1]) * 100, 1) if base else None,
        "measured_from": base[0] if base else None,
    }


async def rate_trends(period: HeatmapPeriod) -> tuple[list[dict], list[str]]:
    """The FRED series beside the cross assets, and the names of those that could not be read."""
    # The route module owns the FRED reader and its six-hour cache.
    from app.api.routes.market_observations import daily_observations

    results = await asyncio.gather(
        *(daily_observations(item.symbol) for item in RATES), return_exceptions=True
    )
    rows, failed = [], []
    for item, result in zip(RATES, results):
        row = None if isinstance(result, BaseException) else rate_change(result["history"], period)
        if row:
            rows.append({**item._asdict(), **row})
        else:
            failed.append(item.name_en)
    return rows, failed
