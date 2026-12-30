"""What creators said about one heatmap theme's stocks over the last 30 days.

Votes are counted per stock, never per theme: the same creator can be bullish on one member and
bearish on another. See docs/market-heatmap.md.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from app.services import youtube_brief_digest as digest
from app.services.market_themes import THEMES, Theme
from supabase import Client

# Over a week, 9 of 31 themes had at most one creator (December 2026); over a month, 3 had none.
WINDOW = timedelta(days=30)
# Other tickers that opinions on a theme stock are stored under: the same company's other share
# class or home listing, and ANTH, which some imports use for Anthropic.
ALIASES = {"GOOG": "GOOGL", "000660.KS": "SKHY", "ANTH": "ANT"}
_THEMES = {theme.key: theme for theme in THEMES}


def find_theme(key: str) -> Optional[Theme]:
    return _THEMES.get(key)


def _view(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        key: row.get(key)
        for key in (
            "id",
            "channel_id",
            "channel_title",
            "video_id",
            "video_published_at",
            "sentiment",
            "summary",
        )
    }


def summarize(
    theme: Theme, rows: List[Dict[str, Any]], start: datetime, end: datetime
) -> Dict[str, Any]:
    """Discussed stocks, most creators first, each with every creator's newest view on it."""
    members = set(theme.symbols)
    folded = []
    for row in rows:
        ticker = str(row.get("ticker") or "")
        ticker = ALIASES.get(ticker, ticker)
        if ticker in members:
            folded.append({**row, "ticker": ticker})
    latest, opinions = digest.latest_calls(folded, start, end)
    stocks = [
        {
            "ticker": ticker,
            "creators": len(calls),
            "opinions": opinions[ticker],
            "distribution": digest.distribution(calls),
            "views": [_view(row) for row in sorted(calls, key=digest.recency, reverse=True)],
        }
        for ticker, calls in latest.items()
    ]
    stocks.sort(key=lambda stock: (-stock["creators"], -stock["opinions"], stock["ticker"]))
    return {
        "theme": theme.key,
        "range": {"from": digest.iso(start), "to": digest.iso(end)},
        "creators": len({row["channel_id"] for calls in latest.values() for row in calls}),
        "stocks": stocks,
    }


def load(supabase: Client, theme: Theme, now: datetime) -> Dict[str, Any]:
    end = now.replace(second=0, microsecond=0)
    start = end - WINDOW
    aliases = [alias for alias, symbol in ALIASES.items() if symbol in theme.symbols]
    rows = digest.stock_rows_between(supabase, start, end, [*theme.symbols, *aliases])
    return summarize(theme, rows, start, end)
