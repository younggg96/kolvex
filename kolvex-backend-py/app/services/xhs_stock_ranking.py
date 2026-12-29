"""Stocks that Xiaohongshu posts lean towards, ranked by how many authors share the view.

The local collector copies this file into its runtime, so it imports the standard library only.
"""

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

TABLE = "xhs_stock_views"
COLUMNS = "note_id,ticker,leaning,published_on,title,url,author_nickname"
SOURCE_KEYS = ("note_id", "title", "url", "author_nickname", "published_on")
WINDOW_DAYS = 7
LIST_SIZE = 10
# A single post is an anecdote, not a shared view.
MIN_AUTHORS = 2
MAX_SOURCES = 5
PAGE = 1000  # PostgREST returns at most this many rows per request.


def window_for(date_pt: date) -> tuple[date, date]:
    """Seven Beijing days for a page date.

    Posts carry Beijing dates and the evening run (Pacific) already falls on the next one.
    """
    last = date_pt + timedelta(days=1)
    return last - timedelta(days=WINDOW_DAYS - 1), last


def upsert_views(db, rows: list[dict]) -> None:
    if not rows:
        return
    collected_at = datetime.now(timezone.utc).isoformat()
    db.table(TABLE).upsert(
        [{**row, "collected_at": collected_at} for row in rows],
        on_conflict="note_id,ticker",
        returning="minimal",
    ).execute()


def read_views(db, first: date, last: date) -> list[dict]:
    rows: list[dict] = []
    while True:
        page = (
            db.table(TABLE)
            .select(COLUMNS)
            .gte("published_on", first.isoformat())
            .lte("published_on", last.isoformat())
            .order("note_id")
            .order("ticker")
            .range(len(rows), len(rows) + PAGE - 1)
            .execute()
            .data
        )
        rows.extend(page)
        if len(page) < PAGE:
            return rows


def rank_stocks(
    rows: list[dict], side: str = "bullish", min_authors: int = MIN_AUTHORS
) -> list[dict]:
    """Top stocks by net authors on `side`. One author counts once per stock, by their latest view.

    Stocks where the other side is as large are divided, not favoured, and are left out.
    """
    other = "bearish" if side == "bullish" else "bullish"
    views: dict[str, dict[str, dict]] = defaultdict(dict)
    for row in sorted(rows, key=lambda item: (item["published_on"], item["note_id"])):
        if row["leaning"] != "neutral":
            views[row["ticker"]][row["author_nickname"] or row["note_id"]] = row
    stocks = []
    for ticker, by_author in views.items():
        agree = [row for row in by_author.values() if row["leaning"] == side]
        against = len(by_author) - len(agree)
        if len(agree) >= min_authors and len(agree) > against:
            stocks.append((ticker, agree, against))
    stocks.sort(key=lambda item: (item[2] - len(item[1]), -len(item[1]), item[0]))
    return [
        {
            "rank": number,
            "ticker": ticker,
            side: len(agree),
            other: against,
            "sources": [
                {key: row[key] for key in SOURCE_KEYS}
                for row in sorted(agree, key=lambda item: item["published_on"], reverse=True)
            ][:MAX_SOURCES],
        }
        for number, (ticker, agree, against) in enumerate(stocks[:LIST_SIZE], 1)
    ]
