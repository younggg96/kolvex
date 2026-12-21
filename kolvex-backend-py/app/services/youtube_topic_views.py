"""Topic views: judgments in a YouTube video about anything other than a single listed company.

The automatic importer asks the model for them next to the stock opinions. Each view must quote
the transcript; a view whose quote is not in the transcript, or whose fields are invalid, is
dropped and counted, never stored. See docs/topic-views.md.
"""

from __future__ import annotations

import logging
import re
import unicodedata
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Optional, Tuple

from supabase import Client

logger = logging.getLogger(__name__)

TABLE = "youtube_topic_views"
MAX_VIEWS = 8
MAX_TICKERS = 5
# The quote must be long enough that matching it in the transcript means something.
MIN_QUOTE_CHARS = 4

CATEGORIES = ("macro", "rates", "flows", "sector", "strategy", "risk", "event", "other")
MARKET_IMPACTS = ("positive", "negative", "neutral", "mixed")
# Fixed vocabulary so the same topic is counted together across videos. Add a key here and in
# docs/topic-views.md; the database does not check it.
TOPIC_KEYS: Dict[str, Dict[str, str]] = {
    "fed_policy": {"zh": "美联储政策", "en": "Fed policy"},
    "inflation": {"zh": "通胀", "en": "Inflation"},
    "labor": {"zh": "就业", "en": "Jobs"},
    "growth": {"zh": "经济增长 / 衰退", "en": "Growth / recession"},
    "treasury_yields": {"zh": "美债收益率", "en": "Treasury yields"},
    "dollar_fx": {"zh": "美元与汇率", "en": "Dollar & FX"},
    "credit": {"zh": "信用与流动性", "en": "Credit & liquidity"},
    "commodities": {"zh": "原油与大宗", "en": "Oil & commodities"},
    "fiscal_policy": {"zh": "财政与关税", "en": "Fiscal policy & tariffs"},
    "geopolitics": {"zh": "地缘政治", "en": "Geopolitics"},
    "index_trend": {"zh": "大盘走势", "en": "Market trend"},
    "fund_flows": {"zh": "资金与仓位", "en": "Flows & positioning"},
    "ai_capex": {"zh": "AI 投资周期", "en": "AI capex cycle"},
    "earnings_season": {"zh": "财报季", "en": "Earnings season"},
    "sector_rotation": {"zh": "板块轮动", "en": "Sector rotation"},
    "crypto": {"zh": "加密资产", "en": "Crypto"},
    "other": {"zh": "其他", "en": "Other"},
}

# Upper bounds match the database checks; the prompt asks for shorter text.
_LIMITS = {"topic": 24, "claim": 200, "stance": 16, "time_horizon": 60, "evidence_quote": 300}
_TICKER = re.compile(r"^[A-Z][A-Z0-9.\-]{0,9}$")


def normalized_text(text: str) -> str:
    """Letters and digits only, width-folded and case-folded, for matching a quote in a transcript."""
    folded = unicodedata.normalize("NFKC", text or "").casefold()
    return "".join(ch for ch in folded if ch.isalnum())


def _text(item: Dict[str, Any], key: str, required: bool = True) -> Optional[str]:
    value = item.get(key)
    if value is None or (isinstance(value, str) and not value.strip()):
        if required:
            raise ValueError(key)
        return None
    if not isinstance(value, str):
        raise ValueError(key)
    value = " ".join(value.split())
    if len(value) > _LIMITS[key]:
        raise ValueError(key)
    return value


def _tickers(value: Any) -> List[str]:
    if not isinstance(value, list):
        return []
    tickers: List[str] = []
    for item in value:
        if not isinstance(item, str):
            continue
        ticker = item.strip().upper().replace("$", "")
        if _TICKER.match(ticker) and ticker not in tickers:
            tickers.append(ticker)
    return tickers[:MAX_TICKERS]


def _clean_one(item: Any, haystack: str) -> Dict[str, Any]:
    if not isinstance(item, dict):
        raise ValueError("item")
    category = item.get("category")
    if category not in CATEGORIES:
        raise ValueError("category")
    topic_key = item.get("topic_key")
    if topic_key not in TOPIC_KEYS:
        topic_key = "other"
    impact = item.get("market_impact") or "neutral"
    if impact not in MARKET_IMPACTS:
        raise ValueError("market_impact")
    quote = _text(item, "evidence_quote")
    needle = normalized_text(quote)
    if len(needle) < MIN_QUOTE_CHARS or needle not in haystack:
        raise ValueError("evidence_quote")
    return {
        "category": category,
        "topic_key": topic_key,
        "topic": _text(item, "topic"),
        "claim": _text(item, "claim"),
        "stance": _text(item, "stance"),
        "market_impact": impact,
        "time_horizon": _text(item, "time_horizon", required=False),
        "related_tickers": _tickers(item.get("related_tickers")),
        "evidence_quote": quote,
    }


def clean_topic_views(raw: Any, transcript: str) -> Tuple[List[Dict[str, Any]], int]:
    """Valid views whose quote is in the transcript, and how many were dropped.

    Only the first MAX_VIEWS entries are considered: the model orders them by emphasis.
    """
    if not isinstance(raw, list):
        return [], 0
    haystack = normalized_text(transcript)
    kept: List[Dict[str, Any]] = []
    dropped = 0
    for item in raw[:MAX_VIEWS]:
        try:
            kept.append(_clean_one(item, haystack))
        except ValueError:
            dropped += 1
    return kept, dropped


def rows_for_video(
    views: List[Dict[str, Any]],
    stored: Dict[str, Any],
    model: Optional[str],
    analyzed_at: Optional[str],
) -> List[Dict[str, Any]]:
    """Database rows; video, channel and date come from the video's stored stock-opinion row.

    That row already has the corrected channel id and the opinion date, so topic views and stock
    opinions of one video always fall on the same day.
    """
    return [
        {
            **view,
            "video_id": stored["video_id"],
            "channel_id": stored["channel_id"],
            "video_published_at": stored.get("video_published_at"),
            "opinion_date": stored["opinion_date"],
            "position": position,
            "source_model": model,
            "analyzed_at": analyzed_at,
        }
        for position, view in enumerate(views)
    ]


# ---------- trending ----------

WINDOWS = {"1d": timedelta(days=1), "7d": timedelta(days=7), "30d": timedelta(days=30)}
# A topic only one creator talks about is not "trending".
MIN_CREATORS = 2
MAX_TRENDING = 10
MAX_TOPIC_CREATORS = 20
PAGE_SIZE = 1000
# 30 days plus the comparison period at 8 views a video stays far below this; past it the
# counts would be partial, so the request fails instead.
MAX_PAGES = 100
TRENDING_COLUMNS = (
    "id,topic_key,channel_id,video_id,video_published_at,opinion_date,position,market_impact,claim"
)


class IncompleteRead(Exception):
    """The rows of the requested period could not all be read."""


def _published(row: Dict[str, Any]) -> datetime:
    return datetime.fromisoformat(str(row["video_published_at"]).replace("Z", "+00:00"))


def _iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def latest_per_creator(rows: Iterable[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """Each creator's newest view; within one video the one the creator stressed most."""
    latest: Dict[str, Dict[str, Any]] = {}
    for row in sorted(rows, key=lambda r: (_published(r), -int(r.get("position") or 0))):
        latest[row["channel_id"]] = row
    return latest


def _impact_counts(rows: Iterable[Dict[str, Any]]) -> Dict[str, int]:
    counts = {impact: 0 for impact in MARKET_IMPACTS}
    for row in rows:
        impact = row.get("market_impact")
        counts[impact if impact in counts else "neutral"] += 1
    return counts


def trending_topics(rows: List[Dict[str, Any]], window: str, now: datetime) -> Dict[str, Any]:
    """Rank topics by how many distinct creators discussed them in the window.

    ``rows`` must cover the window and the equally long period right before it.
    """
    length = WINDOWS[window]
    start, previous_start = now - length, now - 2 * length
    current: Dict[str, List[Dict[str, Any]]] = {}
    previous: Dict[str, set] = {}
    for row in rows:
        published = _published(row)
        if row["topic_key"] == "other" or published >= now:
            continue
        if published >= start:
            current.setdefault(row["topic_key"], []).append(row)
        elif published >= previous_start:
            previous.setdefault(row["topic_key"], set()).add(row["channel_id"])

    order = list(TOPIC_KEYS)
    topics = []
    for key, topic_rows in current.items():
        latest = latest_per_creator(topic_rows)
        if len(latest) < MIN_CREATORS:
            continue
        newest = max(latest.values(), key=_published)
        topics.append(
            {
                "topic_key": key,
                "label": TOPIC_KEYS[key],
                "creators": len(latest),
                "previous_creators": len(previous.get(key, ())),
                "impact": _impact_counts(latest.values()),
                "latest": {
                    "channel_id": newest["channel_id"],
                    "video_id": newest["video_id"],
                    "video_published_at": newest["video_published_at"],
                    "claim": newest["claim"],
                },
            }
        )
    topics.sort(
        key=lambda t: (
            -t["creators"],
            -(t["creators"] - t["previous_creators"]),
            order.index(t["topic_key"]),
        )
    )
    in_window = [row for rows_ in current.values() for row in rows_]
    return {
        "window": window,
        "range": {"from": _iso(start), "to": _iso(now)},
        "previous_range": {"from": _iso(previous_start), "to": _iso(start)},
        "coverage": {
            "creators": len({row["channel_id"] for row in in_window}),
            "videos": len({row["video_id"] for row in in_window}),
        },
        "topics": topics[:MAX_TRENDING],
    }


def topic_creator_views(rows: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Each creator's newest view on one topic, newest first."""
    latest = sorted(latest_per_creator(rows).values(), key=_published, reverse=True)
    return latest[:MAX_TOPIC_CREATORS]


def _table_missing(error: Exception) -> bool:
    # PostgREST "table not in schema cache": the migration has not been applied.
    return "PGRST205" in str(error)


class YouTubeTopicViewStore:
    def __init__(self, supabase: Client):
        self.supabase = supabase

    def replace_for_video(self, video_id: str, rows: List[Dict[str, Any]]) -> None:
        """The latest import of a video is authoritative: drop its old views, then insert."""
        self.supabase.table(TABLE).delete(returning="minimal").eq("video_id", video_id).execute()
        if rows:
            self.supabase.table(TABLE).insert(rows, returning="minimal").execute()

    def delete_for_channel(self, channel_id: str) -> None:
        self._delete_where("channel_id", channel_id)

    def delete_for_video(self, video_id: str) -> None:
        self._delete_where("video_id", video_id)

    def _delete_where(self, column: str, value: str) -> None:
        try:
            self.supabase.table(TABLE).delete(returning="minimal").eq(column, value).execute()
        except Exception as e:
            # Before the migration there is nothing to delete; do not block the deletion it serves.
            if not _table_missing(e):
                raise
            logger.warning("youtube_topic_views is missing; skipped deleting %s=%s", column, value)

    def rows_published_between(
        self,
        start: datetime,
        end: datetime,
        columns: str = TRENDING_COLUMNS,
        topic_key: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Every row with a publish time in [start, end), read page by page.

        Rows without a publish time are left out (every stored stock-opinion row has one).
        """
        rows: List[Dict[str, Any]] = []
        for page in range(MAX_PAGES):
            query = (
                self.supabase.table(TABLE)
                .select(columns)
                .gte("video_published_at", _iso(start))
                .lt("video_published_at", _iso(end))
            )
            if topic_key:
                query = query.eq("topic_key", topic_key)
            offset = page * PAGE_SIZE
            batch = query.order("id").range(offset, offset + PAGE_SIZE - 1).execute().data or []
            rows.extend(batch)
            if len(batch) < PAGE_SIZE:
                return rows
        raise IncompleteRead(f"more than {MAX_PAGES * PAGE_SIZE} topic views in the period")

    def first_opinion_date(self) -> Optional[str]:
        result = (
            self.supabase.table(TABLE)
            .select("opinion_date")
            .order("opinion_date")
            .limit(1)
            .execute()
        )
        return result.data[0]["opinion_date"] if result.data else None

    def list(
        self,
        *,
        video_id: Optional[str] = None,
        channel_id: Optional[str] = None,
        topic_key: Optional[str] = None,
        category: Optional[str] = None,
        since: Optional[str] = None,
        until: Optional[str] = None,
        limit: int = 200,
    ) -> List[Dict[str, Any]]:
        query = self.supabase.table(TABLE).select("*")
        for column, value in (
            ("video_id", video_id),
            ("channel_id", channel_id),
            ("topic_key", topic_key),
            ("category", category),
        ):
            if value:
                query = query.eq(column, value)
        if since:
            query = query.gte("opinion_date", since)
        if until:
            query = query.lte("opinion_date", until)
        result = (
            query.order("opinion_date", desc=True)
            .order("video_id")
            .order("position")
            .limit(limit)
            .execute()
        )
        return result.data or []
