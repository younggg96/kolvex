"""Close-only index trend proxy. Exposure and changes are in percent and percentage points."""

import asyncio
import logging
import time
from datetime import date, datetime, timedelta, timezone
from uuid import uuid4

import numpy as np
import pandas as pd

from app.core.redis import get_redis
from app.services.market_risk import context as market_context
from app.services.market_risk.calendar import latest_completed_trading_day, trading_days
from app.services.yfinance.client import get_yfinance_service

SYMBOLS = {"SPX": "^GSPC", "NDX": "^NDX", "RUT": "^RUT"}
WEIGHTS = {20: 0.3, 60: 0.4, 200: 0.3}
logger = logging.getLogger(__name__)


def exposure(close):
    # Smoothly scale each trend from -1 to +1 within 2% of its moving average.
    score = sum(
        w * ((close / close.rolling(n).mean() - 1) / 0.02).clip(-1, 1) for n, w in WEIGHTS.items()
    )
    volatility = close.pct_change().rolling(20).std() * np.sqrt(252)
    return 100 * score * 0.15 / volatility.clip(lower=0.15)


def simulate(close, move, days):
    path = np.geomspace(close.iloc[-1], close.iloc[-1] * (1 + move / 100), days + 1)
    prices = pd.Series(np.concatenate([close.tail(200).values, path[1:]]))
    return float(exposure(prices).iloc[-1])


def backtest(frame):
    # Trade yesterday's target at today's open. Mark the final open position at the close.
    opens = frame.open
    returns = opens.shift(-1).fillna(frame.close) / opens - 1
    equity = (1 + frame.position.shift(1).fillna(0) / 100 * returns).cumprod()
    return {
        "start": frame.index[0],
        "returnPct": float((equity.iloc[-1] - 1) * 100),
        "drawdown": float((equity / equity.cummax() - 1).min() * 100),
        "benchmark": float((frame.close.iloc[-1] / frame.open.iloc[1] - 1) * 100),
    }


def build(rows, day: date):
    start = (pd.Timestamp(day) - pd.DateOffset(years=10)).date()
    required = [d.isoformat() for d in trading_days(start - timedelta(days=365), day)]
    frame = pd.DataFrame(rows)
    frame.index = frame.date.str[:10]
    frame = frame[["open", "close"]].reindex(required).astype(float)
    if not np.isfinite(frame.values).all() or (frame.values <= 0).any():
        raise ValueError("Missing or invalid daily bar")
    close = frame.close
    frame["position"] = exposure(close)
    window = frame.loc[start.isoformat() :]
    current = float(window.position.iloc[-1])
    price = float(close.iloc[-1])
    triggers = []
    for n in WEIGHTS:
        # Solve P = (sum(previous n-1 closes) + P) / n for tomorrow.
        level = float(close.tail(n - 1).mean())
        triggers.append(
            {
                "days": n,
                "level": level,
                "distance": (level / price - 1) * 100,
                "trend": int(np.sign(price - close.tail(n).mean())),
            }
        )
    return {
        "date": day.isoformat(),
        "close": price,
        "position": current,
        "change": current - float(window.position.iloc[-2]),
        "percentile": float(window.position.rank(pct=True).iloc[-1] * 100),
        "triggers": triggers,
        "scenarios": [
            {
                "move": m,
                "week": simulate(close, m, 5) - current,
                "month": simulate(close, m, 21) - current,
            }
            for m in [5, 2, 0, -2, -5]
        ],
        "history": window[["close", "position"]]
        .round(4)
        .reset_index(names="date")
        .to_dict("records"),
        "backtest": backtest(window),
    }


def calculate(symbol, day):
    rows = get_yfinance_service().get_history(
        SYMBOLS[symbol], start=f"{day.year - 12}-01-01", end=(day + timedelta(days=1)).isoformat()
    )
    return build(rows, day)


_locks = {s: asyncio.Lock() for s in SYMBOLS}
_cache = {}
_retry = {}


async def load(symbol):
    day = latest_completed_trading_day(datetime.now(timezone.utc) - timedelta(minutes=30))
    key = f"cta:v1:{symbol}:{day}"
    redis = get_redis()
    async with _locks[symbol]:
        cached = _cache.get(symbol)
        if cached and cached["date"] == str(day):
            return cached
        if _retry.get(key, 0) > time.monotonic():
            return None
        saved = await redis.get_json(key)
        if saved:
            _cache[symbol] = saved
            return saved
        token = uuid4().hex
        lease = key + ":lock"
        locked = redis.is_connected and await redis.acquire_lock(lease, token, ttl=90)
        if redis.is_connected and not locked:
            for _ in range(12):
                await asyncio.sleep(1)
                saved = await redis.get_json(key)
                if saved:
                    return saved
            return None
        try:
            data = await asyncio.to_thread(calculate, symbol, day)
            _cache[symbol] = data
            await redis.set_json(key, data, ttl=7 * 86400)
            return data
        except Exception:
            logger.exception("CTA data unavailable for %s %s", symbol, day)
            _retry[key] = time.monotonic() + 60
            return None
        finally:
            if locked:
                await redis.release_lock(lease, token)


async def run_cta_worker():
    while True:
        try:
            for symbol in SYMBOLS:
                await load(symbol)
            # Same daily rhythm: keep the market risk page's index and breadth history warm.
            await market_context.warm(datetime.now(timezone.utc))
        except Exception:
            logger.exception("CTA refresh failed")
        await asyncio.sleep(600)
