"""Public report outcomes and a bounded set of comparison snapshots."""

import asyncio
import logging
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from time import time

from app.services.trade_os.trading_calendar import NEW_YORK, _calendar, last_completed_session
from app.services.yfinance.client import get_yfinance_service
from app.services.yfinance.overview_metrics import number

logger = logging.getLogger(__name__)
PAIRS = (
    "NVDA-vs-AMD",
    "GOOGL-vs-MSFT",
    "TSLA-vs-RIVN",
    "VOO-vs-QQQ",
    "AAPL-vs-MSFT",
    "NVDA-vs-AVGO",
)
HORIZONS = (1, 7, 30, 90)
_slots = asyncio.Semaphore(5)


def positive(n):
    n = number(n)
    return n if n is not None and n > 0 else None


def change(start, end):
    if not positive(start) or not positive(end):
        return None
    return round((end / start - 1) * 100, 4)


def sessions(start, end):
    return [d.date() for d in _calendar().sessions_in_range(start.isoformat(), end.isoformat())]


def outcome(report, bars, spy, as_of):
    item = {key: report.get(key) for key in ("id", "ticker", "published_at", "final_decision")}
    item.update(reference=None, entry=None, entry_day=None, windows={})
    if not item["published_at"]:
        return item
    published = datetime.fromisoformat(item["published_at"].replace("Z", "+00:00"))
    if published.tzinfo is None:
        return item
    day = published.astimezone(NEW_YORK).date()
    if day > as_of + timedelta(days=7):
        return item
    cal = _calendar()
    calendar = sessions(day - timedelta(days=12), day + timedelta(days=155))
    ref = max(d for d in calendar if cal.session_close(str(d)) <= published)
    item["reference"] = positive(bars.get(ref, {}).get("close"))
    dates = [d for d in calendar if cal.session_open(str(d)) > published][:90]
    entry = dates[0]
    item["entry_day"] = str(entry)
    if entry > as_of:
        return item
    price = positive(bars.get(entry, {}).get("open"))
    item["entry"] = price
    for horizon in HORIZONS:
        end = dates[horizon - 1]
        if end > as_of:
            continue
        ret = change(price, bars.get(end, {}).get("close"))
        market = change(spy.get(entry, {}).get("open"), spy.get(end, {}).get("close"))
        peak = price
        drawdown = 0.0
        for d in dates[:horizon]:
            close = positive(bars.get(d, {}).get("close"))
            if not peak or not close:
                drawdown = None
                break
            peak = max(peak, close)
            drawdown = min(drawdown, change(peak, close))
        direction = {"BUY": 1, "SELL": -1}.get(item["final_decision"])
        item["windows"][horizon] = dict(
            end=str(end),
            change=ret,
            spy=market,
            excess=round(ret - market, 4) if ret is not None and market is not None else None,
            drawdown=drawdown,
            hit=ret * direction > 0 if ret is not None and direction else None,
        )
    return item


def prices(symbol, start, end):
    # Refresh delayed or revised closes even when the session hasn't changed.
    return _price_snapshot(symbol, start, end, int(time() // 1800))


@lru_cache(maxsize=256)
def _price_snapshot(symbol, start, end, bucket):
    rows = get_yfinance_service().get_history(
        "^GSPC" if symbol == "SPX" else symbol.replace(".", "-"),
        start=str(start),
        end=str(end + timedelta(days=1)),
    )
    if not rows:
        raise ValueError("No history")
    return {date.fromisoformat(row["date"][:10]): row for row in rows}


async def read(fn, *args):
    async with _slots:
        try:
            return await asyncio.wait_for(asyncio.to_thread(fn, *args), timeout=10)
        except Exception as exc:
            logger.warning(
                "Public %s unavailable for %s: %s", fn.__name__, args[0], type(exc).__name__
            )
            return {}


async def performance(db, now=None):
    as_of = last_completed_session(now or datetime.now(timezone.utc))
    rows = []
    while True:
        batch = await asyncio.to_thread(
            db.table("trading_analyses")
            .select("id,ticker,published_at,final_decision")
            .eq("status", "completed")
            .eq("is_published", True)
            .order("published_at", desc=True)
            .order("id")
            .range(len(rows), len(rows) + 499)
            .execute
        )
        rows.extend(batch.data)
        if len(batch.data) < 500:
            break
    if not rows:
        return {"items": [], "as_of": str(as_of)}
    starts = {}
    for r in rows:
        if r.get("published_at"):
            start = date.fromisoformat(r["published_at"][:10]) - timedelta(days=14)
            for symbol in (r["ticker"], "SPY"):
                starts[symbol] = min(starts.get(symbol, start), start)
    prices_by_ticker = dict(
        zip(
            starts,
            await asyncio.gather(*(read(prices, t, start, as_of) for t, start in starts.items())),
        )
    )
    items = [
        outcome(r, prices_by_ticker.get(r["ticker"], {}), prices_by_ticker.get("SPY", {}), as_of)
        for r in rows
    ]
    return {"items": items, "as_of": str(as_of)}


async def comparison(pair, now=None):
    from app.core.supabase import get_supabase_service
    from app.services.x_content import XContentService

    if pair not in PAIRS:
        raise ValueError("Unknown comparison")
    end = last_completed_session(now or datetime.now(timezone.utc))
    dates = sessions(end - timedelta(days=395), end)

    async def snapshot(t):
        bars, info = await asyncio.gather(
            read(prices, t, dates[0], end), read(get_yfinance_service().get_info, t)
        )
        price = bars.get(end, {}).get("close")
        return dict(
            ticker=t,
            returns=[
                change(bars.get(dates[-n - 1], {}).get("close"), price) for n in (21, 126, 252)
            ],
            pe=positive(info.get("trailingPE")),
            peg=positive(info.get("trailingPegRatio")),
            ps=positive(info.get("priceToSalesTrailing12Months")),
            revenue=number(info.get("revenueGrowth")),
            margin=number(info.get("profitMargins")),
        )

    def heat(days):
        return XContentService(get_supabase_service()).ticker_heat(days)

    a, b, x = await asyncio.gather(*(snapshot(t) for t in pair.split("-vs-")), read(heat, 7))
    for side in (a, b):
        side["posts"] = next(
            (row["posts"] for row in x.get("tickers", []) if row["ticker"] == side["ticker"]), None
        )
    return {"items": [a, b], "as_of": str(end)}
