"""Market backdrop beside the risk score: index pullback, breadth, sentiment gauges and assets.

These are facts shown next to the model. None of them enters the score or the stage.
Index, breadth and asset history are computed once per completed session and cached; the
sentiment gauges are read from our own tables. A part that cannot be read is None, never filled in.
"""

import asyncio
import logging
import time
from datetime import date, datetime, timedelta
from typing import Callable

import pandas as pd

from app.core.redis import get_redis
from app.services.market_risk.assets import ASSETS, read_asset
from app.services.market_risk.calendar import (
    is_trading_day,
    latest_completed_trading_day,
    trading_days,
)
from app.services.market_risk.service import RANGES
from app.services.technical_analysis import rsi_series

logger = logging.getLogger(__name__)

PARTS = ("indexes", "breadth", "fear_greed", "put_call", "aaii", *ASSETS)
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

_locks = {part: asyncio.Lock() for part in ("indexes", "breadth", *ASSETS)}
_cache: dict[str, tuple[str, dict]] = {}
_retry: dict[str, float] = {}


def _round(value: float, digits: int = 2) -> float | None:
    return None if pd.isna(value) else round(float(value), digits)


def index_facts(rows: list[dict], day: date) -> dict:
    """Latest pullback figures plus close / 200-day average / RSI history.

    A missing session raises.
    """
    sessions = [d.isoformat() for d in trading_days(HISTORY_START, day)]
    close = pd.Series({row["date"][:10]: row["close"] for row in rows}, dtype=float)
    close = close.reindex(sessions)
    if close.isna().any() or (close <= 0).any():
        raise ValueError(
            f"Missing or invalid daily close: {close[~(close > 0)].index[:3].tolist()}"
        )
    average = close.rolling(AVERAGE).mean()
    strength = rsi_series(close.tolist(), RSI_PERIOD)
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
        "rsi": _round(strength[-1], 1),
        "history": [
            [day_, _round(value), _round(mean), _round(strength_, 1)]
            for day_, value, mean, strength_ in zip(sessions, close, average, strength)
        ],
    }


def breadth_facts(closes: dict[str, list[tuple[str, float]]], day: date) -> dict:
    """Breadth of the universe by session: shares above the averages, moves and yearly extremes.

    `history` rows are [day, above 50, above 200] as [above, counted]. `moves` rows are
    [day, [up, down, unchanged], [new highs, new lows, counted]]. A new high is a close above
    every close of the 251 sessions before it, so a stock without a year of history is not
    counted. A figure that covers too little of the universe is None. `extreme_symbols` names the
    latest session's new highs and lows.
    """
    frame = pd.DataFrame({symbol: dict(bars) for symbol, bars in closes.items() if bars})
    first = date.fromisoformat(min(frame.index))
    frame = frame.reindex([d.isoformat() for d in trading_days(first, day)])
    counts = {}
    for days in (50, 200):
        average = frame.rolling(days, min_periods=int(days * MIN_WINDOW)).mean()
        counted = (average.notna() & frame.notna()).sum(axis=1)
        counts[days] = ((frame > average).sum(axis=1), counted)
    needed = MIN_COVERAGE * len(closes)
    change = frame.diff()
    earlier = frame.shift(1).rolling(YEAR - 1, min_periods=int((YEAR - 1) * MIN_WINDOW))
    high, low = earlier.max(), earlier.min()
    moved = [(change > 0).sum(axis=1), (change < 0).sum(axis=1), (change == 0).sum(axis=1)]
    at_high, at_low = frame > high, frame < low
    extremes = [
        at_high.sum(axis=1),
        at_low.sum(axis=1),
        (high.notna() & frame.notna()).sum(axis=1),
    ]

    def share(days: int, session: str) -> list[int] | None:
        above, counted = counts[days]
        total = int(counted[session])
        return [int(above[session]), total] if total and total >= needed else None

    history = [[s, share(50, s), share(200, s)] for s in frame.index]
    history = [row for row in history if row[1] or row[2]]
    if not history or history[-1][0] != day.isoformat() or None in history[-1]:
        raise ValueError("Breadth is incomplete for the latest session")
    moves = []
    for s in frame.index:
        up_down = [int(count[s]) for count in moved]
        high_low = [int(count[s]) for count in extremes]
        moves.append(
            [
                s,
                up_down if sum(up_down) >= needed else None,
                high_low if high_low[2] >= needed else None,
            ]
        )
    return {
        "date": day.isoformat(),
        "universe": len(closes),
        "history": history,
        "moves": [row for row in moves if row[1] or row[2]],
        "extreme_symbols": {
            "highs": list(frame.columns[at_high.iloc[-1]]),
            "lows": list(frame.columns[at_low.iloc[-1]]),
        },
    }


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
    stocks = [stock for industry in heatmap["industries"] for stock in industry["stocks"]]
    stocks.sort(key=lambda stock: (-stock["market_cap"], stock["symbol"]))
    names = {stock["symbol"]: stock["name"] for stock in stocks}
    facts = breadth_facts(read_closes(list(names), (day + timedelta(days=1)).isoformat()), day)
    facts["extreme_stocks"] = {
        side: [{"symbol": s, "name": name} for s, name in names.items() if s in symbols]
        for side, symbols in facts.pop("extreme_symbols").items()
    }
    return facts


async def _daily(part: str, day: date, read: Callable[[date], dict]) -> dict | None:
    """One computation per session, shared through Redis; a failure pauses retries briefly."""
    key = f"market-risk:context:v4:{part}:{day}"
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


def _read_put_call() -> list[dict]:
    from app.core.supabase import get_supabase_service
    from app.services.market_risk.put_call import list_observations

    return list_observations(get_supabase_service())


def _read_aaii() -> list[dict]:
    from app.core.supabase import get_supabase_service
    from app.services.aaii_sentiment import list_weeks

    return list_weeks(get_supabase_service())


async def _stored(part: str, read: Callable[[], list[dict]]) -> list[dict] | None:
    try:
        return await asyncio.to_thread(read) or None
    except Exception:
        logger.exception("Market context %s unavailable", part)
        return None


async def warm(now: datetime) -> tuple[dict | None, dict | None]:
    day = latest_completed_trading_day(now - SETTLE)
    return await asyncio.gather(
        _daily("indexes", day, _read_indexes), _daily("breadth", day, _read_breadth)
    )


async def _assets(now: datetime) -> dict[str, dict | None]:
    day = latest_completed_trading_day(now - SETTLE)

    def reader(asset: str) -> Callable[[date], dict]:
        return lambda session: read_asset(asset, HISTORY_START, session)

    facts = await asyncio.gather(*(_daily(asset, day, reader(asset)) for asset in ASSETS))
    return dict(zip(ASSETS, facts))


async def load(now: datetime) -> dict:
    (indexes, breadth), assets, fear_greed, put_call, aaii = await asyncio.gather(
        warm(now),
        _assets(now),
        _stored("fear_greed", _read_fear_greed),
        _stored("put_call", _read_put_call),
        _stored("aaii", _read_aaii),
    )
    return {
        "indexes": indexes,
        "breadth": breadth,
        "fear_greed": fear_greed,
        "put_call": put_call,
        "aaii": aaii,
        **assets,
    }


def _percent(share: list[int] | None) -> float | None:
    return round(100 * share[0] / share[1], 1) if share else None


def _without_history(facts: dict) -> dict:
    return {name: value for name, value in facts.items() if name != "history"}


def _with_previous(rows: list[dict] | None) -> dict | None:
    return {**rows[-1], "previous": rows[-2] if len(rows) > 1 else None} if rows else None


def build(data: dict, range_key: str) -> dict:
    """The latest facts and one row per session in the range; absent values stay null."""
    indexes, breadth, fear_greed, put_call, aaii, *_ = (data[part] for part in PARTS)
    moves = breadth["moves"] if breadth else []
    points: dict[str, dict] = {}

    def put(day: str, **values) -> None:
        # Futures trade and AAII reports on some NYSE holidays; the charts have sessions only.
        if is_trading_day(date.fromisoformat(day)):
            points.setdefault(day, {"date": day}).update(values)

    for key, facts in (indexes or {}).items():
        name = key.lower()
        for day, close, average, strength in facts["history"]:
            put(day, **{name: close, f"{name}_ma200": average, f"{name}_rsi": strength})
    for day, above_50, above_200 in breadth["history"] if breadth else []:
        put(day, above_50=_percent(above_50), above_200=_percent(above_200))
    for day, moved, extremes in moves:
        if moved:
            put(day, up=moved[0], down=moved[1])
        if extremes:
            put(day, new_highs=extremes[0], new_lows=extremes[1])
    for row in fear_greed or []:
        put(row["date"], fear_greed=row["score"])
    for row in put_call or []:
        put(row["date"], put_call=row["total"], put_call_equity=row["equity"])
    for row in aaii or []:
        put(row["date"], aaii_spread=round(row["bullish"] - row["bearish"], 1))

    for asset in ASSETS:
        for day, value in data[asset]["history"] if data[asset] else []:
            put(day, **{asset: value})

    rows = [points[day] for day in sorted(points)]
    sessions = RANGES[range_key]
    latest_breadth = breadth["history"][-1] if breadth else None
    # The two lists drop thin sessions separately, so match the day instead of the position.
    latest_moves = next((row for row in moves if row[0] == breadth["date"]), None)
    return {
        "range": range_key,
        "indexes": indexes and {key: _without_history(facts) for key, facts in indexes.items()},
        "breadth": latest_breadth
        and {
            "date": latest_breadth[0],
            "universe": breadth["universe"],
            "above_50": latest_breadth[1],
            "above_200": latest_breadth[2],
            "moves": latest_moves and latest_moves[1],
            "extremes": latest_moves and latest_moves[2],
            # Largest companies first.
            "extreme_stocks": breadth["extreme_stocks"]
            if latest_moves and latest_moves[2]
            else None,
        },
        "fear_greed": fear_greed[-1] if fear_greed else None,
        "put_call": _with_previous(put_call),
        "aaii": _with_previous(aaii),
        # The score can trail these by a few sessions; the margin still covers its first day.
        "points": rows[-(sessions + 10) :] if sessions else rows,
    }
