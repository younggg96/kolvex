"""What creators discussed in the 24 hours before a daily brief: top topics and stocks.

The brief reader shows it under each issue; the window ends at the issue's reference time, so an
old issue shows what creators said then, not now. See docs/brief-creator-views.md.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Sequence, Tuple

from app.services.youtube_topic_views import IncompleteRead
from supabase import Client

STOCK_TABLE = "youtube_stock_opinions"
# The stored video-level analysis row (empty ticker) is not a stock.
VIDEO_ANALYSIS_TICKER = ""
WINDOW = timedelta(days=1)
MAX_LOOKBACK = timedelta(days=400)
MIN_CREATORS = 2
MAX_STOCKS = 5
MAX_TOPICS = 3
PAGE_SIZE = 1000
# A day of imports stays far below this; past it the counts would be partial, so fail instead.
MAX_PAGES = 20
STOCK_COLUMNS = (
    "id,ticker,company_name,channel_id,channel_title,video_id,video_published_at,sentiment,summary"
)


class InvalidUntil(ValueError):
    """The requested window end is not a usable time."""


def window_end(until: Optional[datetime], now: datetime) -> datetime:
    """The window end: ``until`` (never later than now), floored to the minute.

    Flooring keeps the set of distinct cached URLs small; a time zone is required so a naive
    timestamp cannot silently mean UTC.
    """
    if until is None:
        end = now
    else:
        if until.tzinfo is None:
            raise InvalidUntil("until needs a time zone")
        end = min(until, now)
        if end < now - MAX_LOOKBACK:
            raise InvalidUntil("until is too far in the past")
    return end.replace(second=0, microsecond=0)


def _published(row: Dict[str, Any]) -> datetime:
    return datetime.fromisoformat(str(row["video_published_at"]).replace("Z", "+00:00"))


def iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def stock_rows_between(
    supabase: Client, start: datetime, end: datetime, tickers: Optional[Sequence[str]] = None
) -> List[Dict[str, Any]]:
    """Every stock-opinion row published in [start, end), page by page.

    Video-level rows are included unless ``tickers`` limits the read to those stocks.
    """
    rows: List[Dict[str, Any]] = []
    for page in range(MAX_PAGES):
        offset = page * PAGE_SIZE
        query = supabase.table(STOCK_TABLE).select(STOCK_COLUMNS)
        if tickers is not None:
            query = query.in_("ticker", list(tickers))
        batch = (
            query.gte("video_published_at", iso(start))
            .lt("video_published_at", iso(end))
            .order("id")
            .range(offset, offset + PAGE_SIZE - 1)
            .execute()
            .data
            or []
        )
        rows.extend(batch)
        if len(batch) < PAGE_SIZE:
            return rows
    raise IncompleteRead(f"more than {MAX_PAGES * PAGE_SIZE} stock opinions in the window")


def recency(row: Dict[str, Any]) -> Tuple[datetime, str]:
    """Sort key for opinions by publication; the id settles ties."""
    return _published(row), str(row.get("id"))


def latest_calls(
    rows: List[Dict[str, Any]], start: datetime, end: datetime
) -> Tuple[Dict[str, List[Dict[str, Any]]], Dict[str, int]]:
    """Each creator's newest opinion per ticker in [start, end), and how many opinions there were."""
    latest: Dict[str, Dict[str, Dict[str, Any]]] = {}
    opinions: Dict[str, int] = {}
    for row in rows:
        ticker = row.get("ticker")
        channel = row.get("channel_id")
        if not ticker or ticker == VIDEO_ANALYSIS_TICKER or not channel:
            continue
        published = _published(row)
        if not start <= published < end:
            continue
        opinions[ticker] = opinions.get(ticker, 0) + 1
        creators = latest.setdefault(ticker, {})
        current = creators.get(channel)
        if current is None or recency(row) > recency(current):
            creators[channel] = row
    return {ticker: list(creators.values()) for ticker, creators in latest.items()}, opinions


def distribution(calls: List[Dict[str, Any]]) -> Dict[str, int]:
    """Bullish, bearish and neutral creators; mixed is neutral, as on the stock page."""
    bullish = sum(1 for row in calls if row.get("sentiment") == "bullish")
    bearish = sum(1 for row in calls if row.get("sentiment") == "bearish")
    return {"bullish": bullish, "bearish": bearish, "neutral": len(calls) - bullish - bearish}


def top_stocks(rows: List[Dict[str, Any]], start: datetime, end: datetime) -> List[Dict[str, Any]]:
    """Stocks the most distinct creators discussed in [start, end); one vote per creator."""
    latest, opinions = latest_calls(rows, start, end)
    stocks = []
    for ticker, calls in latest.items():
        if len(calls) < MIN_CREATORS:
            continue
        newest = max(calls, key=recency)
        stocks.append(
            {
                "ticker": ticker,
                "company_name": newest.get("company_name"),
                "creators": len(calls),
                "opinions": opinions[ticker],
                "distribution": distribution(calls),
                "latest": {
                    "channel_id": newest["channel_id"],
                    "channel_title": newest.get("channel_title"),
                    "video_id": newest.get("video_id"),
                    "video_published_at": newest["video_published_at"],
                    "sentiment": newest.get("sentiment"),
                    "summary": newest.get("summary"),
                },
            }
        )
    stocks.sort(key=lambda s: (-s["creators"], -s["opinions"], s["ticker"]))
    return stocks[:MAX_STOCKS]


def coverage(rows: List[Dict[str, Any]], start: datetime, end: datetime) -> Dict[str, int]:
    """Creators and videos with any stored analysis in the window, video-level rows included."""
    in_window = [row for row in rows if start <= _published(row) < end]
    return {
        "creators": len({row["channel_id"] for row in in_window if row.get("channel_id")}),
        "videos": len({row["video_id"] for row in in_window if row.get("video_id")}),
    }
