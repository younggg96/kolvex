"""Upcoming earnings dates of the heatmap's stocks, with what creators said about each.

Dates come with the heatmap's Yahoo quotes, so this adds no market-data request. An event published
in the market calendar replaces Yahoo's date for its stocks. See docs/market-events.md.
"""

import logging
import threading
import time
from datetime import date, datetime, timedelta
from typing import Any

from app.services import youtube_brief_digest as digest
from app.services.market_heatmap import NEW_YORK, listed_stocks
from app.services.public_equity import calendar
from app.services.theme_opinions import ALIASES, WINDOW

logger = logging.getLogger(__name__)

WEEKS = 4
OPINIONS_TTL = 10 * 60
SESSIONS = {"before_open": "pre", "after_close": "post"}

_lock = threading.Lock()
# (monotonic time read, the stocks asked for, creators' stances by stock)
_opinions: tuple[float, frozenset[str], dict[str, dict]] | None = None


def window(today: date) -> tuple[date, date]:
    """Four weeks from this week's Monday; at the weekend, from the next one."""
    monday = today - timedelta(days=today.weekday())
    if today.weekday() >= 5:
        monday += timedelta(days=7)
    return monday, monday + timedelta(weeks=WEEKS)


def _creators(db: Any, symbols: frozenset[str], now: datetime) -> dict[str, dict]:
    """Creators per stance for each stock, one newest view per creator; kept for ten minutes."""
    global _opinions
    with _lock:
        if _opinions and time.monotonic() - _opinions[0] < OPINIONS_TTL and symbols <= _opinions[1]:
            return _opinions[2]
        stored = {symbol.replace("-", "."): symbol for symbol in symbols}
        stored |= {alias: symbol for alias, symbol in ALIASES.items() if symbol in symbols}
        stored |= {symbol: symbol for symbol in symbols}
        rows = digest.stock_rows_between(db, now - WINDOW, now, sorted(stored))
        latest, _ = digest.latest_calls(
            [{**row, "ticker": stored[row["ticker"]]} for row in rows], now - WINDOW, now
        )
        counts = {
            symbol: {"total": len(calls), **digest.distribution(calls)}
            for symbol, calls in latest.items()
        }
        _opinions = (time.monotonic(), symbols, counts)
        return counts


def _published(db: Any, now: datetime, today: date) -> dict[str, dict]:
    """The next published earnings event of each stock, by Yahoo symbol."""
    events: dict[str, dict] = {}
    for event in calendar(db, now)["events"]:
        if event["event_date"] >= today.isoformat():
            for ticker in event["tickers"]:
                events.setdefault(ticker.replace(".", "-"), event)
    return events


def upcoming(db: Any, now: datetime) -> dict:
    """Raises HeatmapUnavailable when there are no quotes to read dates from."""
    today = now.astimezone(NEW_YORK).date()
    start, end = window(today)
    stocks, complete = listed_stocks()
    try:
        published = _published(db, now, today)
    except Exception:
        logger.exception("Published earnings events unavailable")
        published, complete = {}, False
    reports = []
    for symbol in stocks.keys() | published.keys():
        stock, event = stocks.get(symbol), published.get(symbol)
        if event:
            report = {
                "date": date.fromisoformat(event["event_date"]),
                "session": SESSIONS.get(event["timing"]),
                "estimated": False,
            }
        else:
            report = stock["next_report"]
        if report and max(start, today) <= report["date"] < end:
            reports.append(
                {
                    "symbol": symbol,
                    "name": stock["name"] if stock else symbol,
                    "market_cap": stock["market_cap"] if stock else None,
                    **report,
                }
            )
    reports.sort(key=lambda r: (r["date"], -(r["market_cap"] or 0), r["symbol"]))
    try:
        creators = _creators(db, frozenset(r["symbol"] for r in reports), now)
    except Exception:
        logger.exception("Creator opinions unavailable for the earnings calendar")
        creators = None
    for report in reports:
        report["creators"] = None if creators is None else creators.get(report["symbol"])
    return {
        "source": "Yahoo Finance",
        "today": today,
        "start_date": start,
        "weeks": WEEKS,
        "opinion_days": WINDOW.days,
        "opinions_available": creators is not None,
        "complete": complete,
        "reports": reports,
    }
