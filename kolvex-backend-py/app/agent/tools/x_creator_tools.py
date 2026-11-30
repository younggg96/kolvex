"""X creator posts: what the X accounts Kolvex tracks posted, by account, stock or keyword.

Reads `x_creators` / `x_posts` (docs/x-content.md), the same rows the X tab shows, with the stored
per-post AI summary (`ai_analysis`, written at import by app/services/x_post_analysis.py). No model call.
"""

import json
import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Optional

from langchain_core.tools import tool

from app.core.supabase import get_supabase_service

logger = logging.getLogger(__name__)

MAX_POSTS = 15
TEXT_LIMIT = 280
TICKER = re.compile(r"^[A-Z][A-Z0-9.\-]{0,14}$")
FIELDS = "id,author_username,url,published_at,text,cashtags,metrics,ai_analysis"


def _clip(value, limit: int) -> str:
    text = " ".join(str(value or "").split())
    return text[:limit] + ("…" if len(text) > limit else "")


def match_creators(creators: list[dict], name: str) -> list[dict]:
    """Exact handle or display name first, then substring matches."""
    wanted = name.strip().lstrip("@").lower()
    if not wanted:
        return []
    exact = [
        c
        for c in creators
        if c.get("username", "").lower() == wanted
        or (c.get("display_name") or "").strip().lower() == wanted
    ]
    if exact:
        return exact
    return [
        c
        for c in creators
        if wanted in c.get("username", "").lower()
        or wanted in (c.get("display_name") or "").lower()
    ]


def post_item(row: dict, names: dict[str, str]) -> dict:
    analysis = row.get("ai_analysis") or {}
    metrics = row.get("metrics") or {}
    item = {
        "author": row.get("author_username"),
        "author_name": names.get(row.get("author_username") or ""),
        "published_at": row.get("published_at"),
        "url": row.get("url"),
        "text": _clip(row.get("text"), TEXT_LIMIT),
        "cashtags": row.get("cashtags") or [],
        "likes": metrics.get("likes"),
        "views": metrics.get("views"),
    }
    if analysis.get("status") == "complete":
        item["summary_zh"] = analysis.get("summary_zh")
        item["summary_en"] = analysis.get("summary_en")
        item["stock_relevance"] = analysis.get("stock_relevance")
    return item


def x_posts_payload(
    db,
    creator: Optional[str],
    ticker: Optional[str],
    query: Optional[str],
    days: int,
    now: Optional[datetime] = None,
) -> dict:
    now = now or datetime.now(timezone.utc)
    days = max(1, min(int(days or 14), 90))
    creators = db.table("x_creators").select("username,display_name").execute().data or []
    names = {c["username"]: c.get("display_name") or c["username"] for c in creators}
    payload: dict = {"window_days": days, "since": (now - timedelta(days=days)).isoformat()}

    request = db.table("x_posts").select(FIELDS).gte("published_at", payload["since"])
    if creator:
        matches = match_creators(creators, creator)
        if not matches:
            return {"error": f"no tracked X account matches {creator!r}"}
        if len(matches) > 1:
            return {
                "status": "ambiguous",
                "candidates": [
                    {"username": c["username"], "display_name": c.get("display_name")}
                    for c in matches[:10]
                ],
            }
        payload["creator"] = {
            "username": matches[0]["username"],
            "display_name": matches[0].get("display_name"),
        }
        request = request.eq("author_username", matches[0]["username"])
    if ticker:
        ticker = ticker.strip().upper().lstrip("$")
        if not TICKER.match(ticker):
            return {"error": "ticker must look like NVDA or BRK.B"}
        payload["ticker"] = ticker
        request = request.contains("cashtags", [ticker])
    if query and query.strip():
        # Every word must appear (keyword match on the original text, not a semantic search).
        payload["query"] = query.strip()
        for word in query.split()[:5]:
            request = request.ilike("text", f"%{word.replace('%', '').replace('_', '')}%")

    rows = request.order("published_at", desc=True).limit(MAX_POSTS + 1).execute().data or []
    payload["posts"] = [post_item(r, names) for r in rows[:MAX_POSTS]]
    payload["truncated"] = len(rows) > MAX_POSTS
    payload["tracked_accounts"] = len(creators)
    if not payload["posts"]:
        payload["error"] = "no posts by tracked X accounts match this request in the window"
    return payload


@tool
def get_x_creator_posts(
    creator: Optional[str] = None,
    ticker: Optional[str] = None,
    query: Optional[str] = None,
    days: int = 14,
) -> str:
    """Posts by the X (Twitter) accounts Kolvex tracks, newest first, each with author, time, link,
    original text, cashtags, likes / views and the stored AI summary (summary_zh / summary_en).

    Use for "某个 X 博主 / 推特大V 最近说了什么", "X 上哪些博主在聊 NVDA", "推特上有人提到降息吗".
    Combine filters as needed: creator (handle such as "@elonmusk" or display name), ticker, and
    query (keywords that must all appear in the post text; keyword match, not semantic). days is the
    look-back window (1-90, default 14). When several accounts match the name, the tool returns
    "status": "ambiguous" with candidates: ask which one the user means.

    Answer rules: every post you cite carries the @handle, the date and its link. Posts are the
    authors' views, not facts. Quote the original text in its own language; the summaries are
    AI-written aids. stock_relevance "low" or "uncertain" means the AI judged the post barely about
    stocks. Never say an author was right or wrong, never rank or compare authors.
    """
    try:
        payload = x_posts_payload(get_supabase_service(), creator, ticker, query, days)
    except Exception as error:  # noqa: BLE001
        logger.warning("get_x_creator_posts failed: %s", error)
        payload = {"gap": "unavailable", "error": "X posts unavailable"}
    return json.dumps(payload, ensure_ascii=False, default=str)
