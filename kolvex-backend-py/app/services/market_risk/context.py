"""Market backdrop beside the risk score: index pullback, breadth and Fear & Greed.

These are facts shown next to the model. None of them enters the score or the stage.
Index and breadth history are computed once per completed session and cached; Fear & Greed
is read from our own table. A part that cannot be read is None, never filled in.
"""

import asyncio
import logging
import time
from datetime import date, datetime, timedelta
from typing import Callable

import pandas as pd

from app.core.redis import get_redis
from app.services.market_risk.calendar import latest_completed_trading_day, trading_days
from app.services.market_risk.service import RANGES
from app.services.technical_analysis import rsi

logger = logging.getLogger(__name__)

PARTS = ("indexes", "breadth", "fear_greed")
SYMBOLS = {"SPX": "^GSPC", "NDX": "^NDX"}
# The score history starts in 2012; a year earlier gives its first day a full 200-day average.
HISTORY_START = date(2011, 1, 3)
YEAR = 252
AVERAGE = 200
RSI_PERIOD = 14
# Yahoo needs a while after the close to settle the daily bar.
SETTLE = timedelta(minutes=30)
# A day counts only when most of today's universe has enough history for the average.
MIN_COVERAGE = 0.8
# Yahoo drops the odd close. An average may miss 5% of its sessions; the gap is not filled.
MIN_WINDOW = 0.95
CACHE_DAYS = 7
RETRY_SECONDS = 60
FEAR_GREED_ROWS = 1000

_locks = {part: asyncio.Lock() for part in ("indexes", "breadth")}
_cache: dict[str, tuple[str, dict]] = {}
_retry: dict[str, float] = {}


def _round(value: float, digits: int = 2) -> float | None:
    return None if pd.isna(value) else round(float(value), digits)


def index_facts(rows: list[dict], day: date) -> dict:
    """Latest pullback figures plus close / 200-day average history. A missing session raises."""
    sessions = [d.isoformat() for d in trading_days(HISTORY_START, day)]
    close = pd.Series({row["date"][:10]: row["close"] for row in rows}, dtype=float)
    close = close.reindex(sessions)
    if close.isna().any() or (close <= 0).any():
        raise ValueError(
            f"Missing or invalid daily close: {close[~(close > 0)].index[:3].tolist()}"
        )
    average = close.rolling(AVERAGE).mean()
    year = close.tail(YEAR)
    last, high = float(close.iloc[-1]), float(year.max())
    return {
        "date": sessions[-1],
        "close": _round(last),
        "previous_close": _round(close.iloc[-2]),
        "high": _round(high),
        "high_date": year.idxmax(),
        "drawdown": _round((last / high - 1) * 100),
        "average_distance": _round((last / average.iloc[-1] - 1) * 100),
        "rsi": _round(rsi(close.tolist(), RSI_PERIOD), 1),
        "history": [
            [day_, _round(value), _round(mean)]
            for day_, value, mean in zip(sessions, close, average)
        ],
    }


def breadth_facts(closes: dict[str, list[tuple[str, float]]], day: date) -> dict:
    """Share of the universe closing above its own 50- and 200-day average, by session."""
    frame = pd.DataFrame({symbol: dict(bars) for symbol, bars in closes.items() if bars})
    first = date.fromisoformat(min(frame.index))
    frame = frame.reindex([d.isoformat() for d in trading_days(first, day)])
    counts = {}
    for days in (50, 200):
        average = frame.rolling(days, min_periods=int(days * MIN_WINDOW)).mean()
        counted = (average.notna() & frame.notna()).sum(axis=1)
        counts[days] = ((frame > average).sum(axis=1), counted)
    needed = MIN_COVERAGE * len(closes)

    def share(days: int, session: str) -> list[int] | None:
        above, counted = counts[days]
        total = int(counted[session])
        return [int(above[session]), total] if total and total >= needed else None

    history = [[s, share(50, s), share(200, s)] for s in frame.index]
    history = [row for row in history if row[1] or row[2]]
    if not history or history[-1][0] != day.isoformat() or None in history[-1]:
        raise ValueError("Breadth is incomplete for the latest session")
    return {"date": day.isoformat(), "universe": len(closes), "history": history}


def _read_indexes(day: date) -> dict:
    from app.services.yfinance.client import get_yfinance_service

    end = (day + timedelta(days=1)).isoformat()
    return {
        key: index_facts(
            get_yfinance_service().get_history(symbol, start=HISTORY_START.isoformat(), end=end),
            day,
        )
        for key, symbol in SYMBOLS.items()
    }


def _read_breadth(day: date) -> dict:
    from app.services.market_heatmap import get_market_heatmap
    from app.services.market_heatmap_periods import read_closes

    heatmap = get_market_heatmap()
    if heatmap["partial"]:
        raise ValueError("Universe is incomplete")
    symbols = [s["symbol"] for industry in heatmap["industries"] for s in industry["stocks"]]
    return breadth_facts(read_closes(symbols, (day + timedelta(days=1)).isoformat()), day)


async def _daily(part: str, day: date, read: Callable[[date], dict]) -> dict | None:
    """One computation per session, shared through Redis; a failure pauses retries briefly."""
    key = f"market-risk:context:v1:{part}:{day}"
    async with _locks[part]:
        cached = _cache.get(part)
        if cached and cached[0] == key:
            return cached[1]
        redis = get_redis()
        saved = await redis.get_json(key)
        if not saved:
            if _retry.get(part, 0) > time.monotonic():
                return None
            try:
                saved = await asyncio.to_thread(read, day)
            except Exception:
                logger.exception("Market context %s unavailable for %s", part, day)
                _retry[part] = time.monotonic() + RETRY_SECONDS
                return None
            await redis.set_json(key, saved, ttl=CACHE_DAYS * 86400)
        _cache[part] = (key, saved)
        return saved


def _read_fear_greed() -> list[dict]:
    from app.core.supabase import get_supabase_service
    from app.services.fear_greed import list_observations

    return list_observations(get_supabase_service(), FEAR_GREED_ROWS)


async def _fear_greed() -> list[dict] | None:
    try:
        return await asyncio.to_thread(_read_fear_greed) or None
    except Exception:
        logger.exception("Market context Fear & Greed unavailable")
        return None


async def warm(now: datetime) -> tuple[dict | None, dict | None]:
    day = latest_completed_trading_day(now - SETTLE)
    return await asyncio.gather(
        _daily("indexes", day, _read_indexes), _daily("breadth", day, _read_breadth)
    )


async def load(now: datetime) -> dict:
    (indexes, breadth), fear_greed = await asyncio.gather(warm(now), _fear_greed())
    return {"indexes": indexes, "breadth": breadth, "fear_greed": fear_greed}


def _percent(share: list[int] | None) -> float | None:
    return round(100 * share[0] / share[1], 1) if share else None


def build(data: dict, range_key: str) -> dict:
    """The latest facts and one row per session in the range; absent values stay null."""
    indexes, breadth, fear_greed = (data[part] for part in PARTS)
    points: dict[str, dict] = {}

    def put(day: str, **values) -> None:
        points.setdefault(day, {"date": day}).update(values)

    for key, facts in (indexes or {}).items():
        for day, close, average in facts["history"]:
            put(day, **{key.lower(): close, f"{key.lower()}_ma200": average})
    for day, above_50, above_200 in breadth["history"] if breadth else []:
        put(day, above_50=_percent(above_50), above_200=_percent(above_200))
    for row in fear_greed or []:
        put(row["date"], fear_greed=row["score"])

    rows = [points[day] for day in sorted(points)]
    sessions = RANGES[range_key]
    latest_breadth = breadth["history"][-1] if breadth else None
    return {
        "range": range_key,
        "indexes": indexes
        and {
            key: {name: value for name, value in facts.items() if name != "history"}
            for key, facts in indexes.items()
        },
        "breadth": latest_breadth
        and {
            "date": latest_breadth[0],
            "universe": breadth["universe"],
            "above_50": latest_breadth[1],
            "above_200": latest_breadth[2],
        },
        "fear_greed": fear_greed[-1] if fear_greed else None,
        # The score can trail these by a few sessions; the margin still covers its first day.
        "points": rows[-(sessions + 10) :] if sessions else rows,
    }
