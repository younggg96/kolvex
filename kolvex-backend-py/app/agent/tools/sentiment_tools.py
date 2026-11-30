"""Market mood tools: the daily X / Xiaohongshu sentiment digests and CNN Fear & Greed.

Both read what Kolvex already stores (no model calls, no scraping at answer time):
- get_social_sentiment: `x_daily_sentiment` and `xhs_daily_sentiment`, the same days the
  sentiment pages show (docs/x-sentiment.md, docs/xhs-sentiment.md).
- get_fear_greed: `fear_greed_observations`, the same series the dashboard card shows
  (docs/fear-greed.md).
"""

import json
import logging
from datetime import date, datetime, timedelta
from typing import Optional
from zoneinfo import ZoneInfo

from langchain_core.tools import tool

from app.core.supabase import get_supabase_service
from app.schemas.xhs_sentiment import STANCES
from app.services.fear_greed import list_observations
from app.services.x_daily_sentiment import TABLE as X_TABLE
from app.services.xhs_sentiment_store import TABLE as XHS_TABLE

logger = logging.getLogger(__name__)

LOS_ANGELES = ZoneInfo("America/Los_Angeles")
NEW_YORK = ZoneInfo("America/New_York")
TREND_DAYS = 7
MAX_TOPICS = 8
MAX_RUMORS = 5
MAX_SOURCES = 3
COLUMNS = "date_pt,captured_at,sample,sentiment,topics,rumors,limitations"
PLATFORMS = {
    "x": {"table": X_TABLE, "name": "X (Twitter)"},
    "xhs": {"table": XHS_TABLE, "name": "Xiaohongshu (小红书 / RedNote)"},
}
# A day without a new reading after this many calendar days is old news: say so.
FEAR_GREED_STALE_DAYS = 4
FEAR_GREED_RECENT = 10


def _clip(value, limit: int) -> str:
    text = " ".join(str(value or "").split())
    return text[:limit] + ("…" if len(text) > limit else "")


def _counts(counts: Optional[dict]) -> Optional[dict]:
    """Post counts per stance plus each stance's share; shares are computed here, not by the model."""
    if not counts:
        return None
    total = sum(int(counts.get(stance) or 0) for stance in STANCES)
    return {
        "total": total,
        "counts": {stance: int(counts.get(stance) or 0) for stance in STANCES},
        "share_pct": {
            stance: round(100 * int(counts.get(stance) or 0) / total, 1) if total else None
            for stance in STANCES
        },
    }


def _source(platform: str, item: dict) -> dict:
    if platform == "x":
        return {
            "url": item.get("url"),
            "author": item.get("author_username"),
            "text": _clip(item.get("text"), 160),
            "published_at": item.get("published_at"),
        }
    return {
        "url": item.get("url"),
        "title": _clip(item.get("title"), 120),
        "author": item.get("author_nickname"),
        "published_at": item.get("published_at") or item.get("published_raw"),
    }


def _mentions(item: dict, ticker: Optional[str]) -> bool:
    return not ticker or ticker in (item.get("tickers") or [])


def social_day_payload(platform: str, row: dict, ticker: Optional[str] = None) -> dict:
    """One stored day as the model sees it: stance counts, top topics with sources, rumours."""
    sample = row.get("sample") or {}
    sentiment = row.get("sentiment") or {}
    topics = [t for t in row.get("topics") or [] if _mentions(t, ticker)]
    rumors = [r for r in row.get("rumors") or [] if _mentions(r, ticker)]
    day = {
        "date_pt": row.get("date_pt"),
        "captured_at": row.get("captured_at"),
        "posts_scanned": sample.get("posts_scanned"),
        "classified_by": sample.get("classified_by"),
        "sentiment_all_posts": _counts(sentiment.get("all")),
        "topics": [
            {
                "title": t.get("title"),
                "summary": t.get("summary"),
                "stance": t.get("stance"),
                "tickers": t.get("tickers") or [],
                "heat": t.get("heat"),
                "sources": [_source(platform, s) for s in (t.get("sources") or [])[:MAX_SOURCES]],
            }
            for t in topics[:MAX_TOPICS]
        ],
        "topics_total": len(topics),
        "rumors": [
            {
                "text": r.get("text"),
                "status": r.get("status"),
                "tickers": r.get("tickers") or [],
                "sources": [_source(platform, s) for s in (r.get("sources") or [])[:MAX_SOURCES]],
            }
            for r in rumors[:MAX_RUMORS]
        ],
        "limitations": row.get("limitations") or [],
    }
    if platform == "x":
        day["accounts_tracked"] = len(sample.get("accounts") or [])
        day["posts_unrelated"] = sample.get("posts_unrelated")
    else:
        day["search_keywords"] = sample.get("keywords") or []
        if sentiment.get("latest"):
            day["sentiment_latest_window"] = _counts(sentiment["latest"])
            day["latest_window_hours"] = sample.get("latest_window_hours")
        if sentiment.get("comments"):
            day["sentiment_comments"] = _counts(sentiment["comments"])
    if ticker:
        day["ticker_filter"] = ticker
    return day


def social_platform_payload(
    platform: str, rows: list[dict], day: Optional[str], ticker: Optional[str]
) -> dict:
    """rows: newest first, the requested day (when given) or the latest day first."""
    result: dict = {"platform": PLATFORMS[platform]["name"]}
    if not rows:
        result["error"] = "no sentiment digest stored" + (f" on or before {day}" if day else "")
        return result
    target = rows[0]
    if day and target.get("date_pt") != day:
        result["error"] = f"no sentiment digest for {day}"
        result["nearest_earlier_date_pt"] = target.get("date_pt")
        return result
    result["day"] = social_day_payload(platform, target, ticker)
    result["trend"] = [
        {
            "date_pt": r.get("date_pt"),
            "posts_scanned": (r.get("sample") or {}).get("posts_scanned"),
            "sentiment_all_posts": _counts((r.get("sentiment") or {}).get("all")),
        }
        for r in rows
    ]
    return result


def _rows(db, platform: str, day: Optional[str]) -> list[dict]:
    query = db.table(PLATFORMS[platform]["table"]).select(COLUMNS)
    if day:
        query = query.lte("date_pt", day)
    return query.order("date_pt", desc=True).limit(TREND_DAYS).execute().data or []


def social_sentiment_payload(
    db, platform: Optional[str], day: Optional[str], ticker: Optional[str]
) -> dict:
    platforms = [platform] if platform in PLATFORMS else list(PLATFORMS)
    ticker = (ticker or "").strip().upper().lstrip("$") or None
    payload: dict = {
        "today_pt": datetime.now(LOS_ANGELES).date().isoformat(),
        "platforms": [],
        "unavailable_sources": [],
    }
    for name in platforms:
        try:
            rows = _rows(db, name, day)
        except Exception as error:  # noqa: BLE001
            logger.warning("social sentiment %s failed: %s", name, error)
            payload["unavailable_sources"].append(PLATFORMS[name]["name"])
            continue
        payload["platforms"].append(social_platform_payload(name, rows, day, ticker))
    if not payload["platforms"]:
        payload["gap"] = "unavailable"
    elif all("error" in p for p in payload["platforms"]) and not payload["unavailable_sources"]:
        payload["gap"] = "no_data"
    return payload


@tool
def get_social_sentiment(
    platform: Optional[str] = None,
    date_pt: Optional[str] = None,
    ticker: Optional[str] = None,
) -> str:
    """Daily retail-sentiment digests Kolvex builds from X (Twitter) and Xiaohongshu (小红书) posts.

    Use for "市场情绪 / 散户情绪 / 小红书上大家怎么看 / X 上的情绪 / what's the mood on social media".
    Each platform gives one Pacific-time day: how many stock-related posts were scanned, how many fell
    in each of five stances (fear_panic 恐慌, bearish 看空, neutral 中性, mixed_cautious_buy 谨慎看多,
    bullish 看多) with computed shares, the most discussed topics with their stance and source posts,
    rumours marked unverified or debunked, and the digest's own limitations; plus up to 7 days of
    stance counts for the trend.

    Answer rules: name the platform and the date_pt of every figure. Stances were labelled by an AI
    model from post text, so call them AI-labelled; the X sample is only the accounts Kolvex tracks
    and the Xiaohongshu sample is a keyword search, so neither is the whole market. Sentiment is not a
    signal: never say a stock will rise or fall because of it. Repeat a rumour only with its status
    (未经证实 / 已被辟谣). Quote post text in its original language; do not translate it.

    Args:
        platform: "x" or "xhs" for one platform; both when omitted.
        date_pt: Optional day as YYYY-MM-DD (Pacific time); the latest stored day when omitted.
        ticker: Optional ticker such as "NVDA" to keep only topics and rumours that name it.
    """
    if date_pt:
        try:
            date_pt = date.fromisoformat(date_pt.strip()).isoformat()
        except ValueError:
            return json.dumps({"error": "date_pt must be YYYY-MM-DD"})
    try:
        payload = social_sentiment_payload(get_supabase_service(), platform, date_pt, ticker)
    except Exception as error:  # noqa: BLE001
        logger.warning("get_social_sentiment failed: %s", error)
        payload = {"gap": "unavailable", "error": "social sentiment unavailable"}
    return json.dumps(payload, ensure_ascii=False, default=str)


def _on_or_before(rows: list[dict], day: date) -> Optional[dict]:
    earlier = [r for r in rows if date.fromisoformat(str(r["date"])) <= day]
    return earlier[-1] if earlier else None


def _point(row: Optional[dict]) -> Optional[dict]:
    if not row:
        return None
    return {"date": str(row["date"]), "score": row["score"], "rating": row.get("rating")}


def fear_greed_payload(rows: list[dict], today: date) -> dict:
    """rows: oldest first, as list_observations returns them."""
    if not rows:
        return {"error": "no Fear & Greed readings stored"}
    latest = rows[-1]
    latest_day = date.fromisoformat(str(latest["date"]))
    previous = rows[-2] if len(rows) > 1 else None
    week = _on_or_before(rows[:-1], latest_day - timedelta(days=7))
    month = _on_or_before(rows[:-1], latest_day - timedelta(days=30))

    def change(other):
        return None if not other else round(float(latest["score"]) - float(other["score"]), 1)

    return {
        "source": "CNN Fear & Greed Index",
        "source_url": "https://edition.cnn.com/markets/fear-and-greed",
        "scale": "0-100: 0-25 extreme fear, 25-45 fear, 45-55 neutral, 55-75 greed, 75-100 extreme greed",
        "latest": _point(latest),
        "stale": (today - latest_day).days > FEAR_GREED_STALE_DAYS,
        "previous_reading": _point(previous),
        "change_vs_previous": change(previous),
        "one_week_ago": _point(week),
        "change_vs_one_week": change(week),
        "one_month_ago": _point(month),
        "change_vs_one_month": change(month),
        "recent": [_point(r) for r in rows[-FEAR_GREED_RECENT:]],
    }


@tool
def get_fear_greed() -> str:
    """CNN Fear & Greed Index as Kolvex stores it: latest score (0-100) and rating, the previous
    reading, the reading about a week and a month earlier with the changes, and the last 10 readings.

    Use for "恐慌贪婪指数 / 市场是恐慌还是贪婪 / fear and greed". Give the score with its date; if
    "stale" is true, say the latest reading is from that date and has not been updated since. It
    measures market mood from CNN's own inputs; it is not a forecast or a buy / sell signal.
    """
    try:
        rows = list_observations(get_supabase_service())
        payload = fear_greed_payload(rows, datetime.now(NEW_YORK).date())
    except Exception as error:  # noqa: BLE001
        logger.warning("get_fear_greed failed: %s", error)
        payload = {"gap": "unavailable", "error": "Fear & Greed unavailable"}
    return json.dumps(payload, ensure_ascii=False, default=str)
