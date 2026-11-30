"""动态 (person updates): dated statements by Fed officials, CEOs and leaders (docs/person-updates.md).

Reads `person_updates`, the timeline the Updates page shows. Fed officials are matched the same way
as the web (kolvex-frontend-web-nextjs/lib/personUpdates.ts: the October 2026 FOMC roster, or a
"美联储官员" / "Fed official" tag). No model call.
"""

import json
import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Optional

from langchain_core.tools import tool

from app.core.supabase import get_supabase_service

logger = logging.getLogger(__name__)

MAX_ITEMS = 12
FETCH_LIMIT = 500
FIELDS = "id,person,person_cn,published_at,title,summary,source_url,impact,tags,tickers"
# Keep in step with FED_OFFICIALS in the web's lib/personUpdates.ts.
FED_OFFICIALS = {
    "kevin warsh",
    "john williams",
    "michael barr",
    "michelle bowman",
    "lisa cook",
    "beth hammack",
    "philip jefferson",
    "neel kashkari",
    "lorie logan",
    "anna paulson",
    "jerome powell",
    "christopher waller",
    "thomas barkin",
    "mary daly",
    "austan goolsbee",
    "sushmita shukla",
    "cheryl venable",
    "susan collins",
    "alberto musalem",
    "jeffrey schmid",
}
FED_TAGS = {"美联储官员", "fed official"}


def person_key(person: str) -> str:
    """Same as the web's personKey: case and spacing ignored, middle initials dropped."""
    key = re.sub(r"\s+", " ", (person or "").strip().lower())
    return re.sub(r" [a-z]\.?(?= )", "", key)


def is_fed_official(row: dict) -> bool:
    return person_key(row.get("person") or "") in FED_OFFICIALS or any(
        str(tag).strip().lower() in FED_TAGS for tag in row.get("tags") or []
    )


def _matches_person(row: dict, wanted: str) -> bool:
    wanted = wanted.strip().lower()
    return (
        wanted in person_key(row.get("person") or "")
        or wanted in (row.get("person_cn") or "").lower()
    )


def person_updates_payload(
    rows: list[dict],
    person: Optional[str] = None,
    ticker: Optional[str] = None,
    query: Optional[str] = None,
    fed_only: bool = False,
) -> dict:
    """rows: newest first."""
    if fed_only:
        rows = [r for r in rows if is_fed_official(r)]
    if person and person.strip():
        rows = [r for r in rows if _matches_person(r, person)]
    if ticker and ticker.strip():
        wanted = ticker.strip().upper().lstrip("$")
        rows = [r for r in rows if wanted in [str(t).upper() for t in r.get("tickers") or []]]
    if query and query.strip():
        words = [w.lower() for w in query.split()[:5]]
        rows = [
            r
            for r in rows
            if all(
                w in " ".join(str(r.get(k) or "") for k in ("title", "summary", "tags")).lower()
                for w in words
            )
        ]
    items = [
        {
            "person": r.get("person"),
            "person_cn": r.get("person_cn"),
            "fed_official": is_fed_official(r),
            "published_at": r.get("published_at"),
            "title": r.get("title"),
            "summary": r.get("summary"),
            "impact": r.get("impact"),
            "tags": r.get("tags") or [],
            "tickers": r.get("tickers") or [],
            "source_url": r.get("source_url"),
        }
        for r in rows[:MAX_ITEMS]
    ]
    payload: dict = {"items": items, "truncated": len(rows) > MAX_ITEMS}
    if not items:
        payload["error"] = "no updates match this request in the window"
    return payload


@tool
def get_person_updates(
    person: Optional[str] = None,
    fed_officials: bool = False,
    ticker: Optional[str] = None,
    query: Optional[str] = None,
    days: int = 30,
) -> str:
    """Kolvex's 动态 timeline: dated, sourced statements and actions by Fed officials, CEOs and
    political leaders, newest first, each with person (English and Chinese name), time, title,
    summary, an editor's impact level (high / medium / low), tags, tickers and the source link.

    Use for "美联储官员最近怎么说", "鲍威尔 / 沃什最近讲了什么", "黄仁勋最近有什么表态". Set
    fed_officials=True for all Fed officials; person matches an English or Chinese name; ticker and
    query (keywords in title, summary or tags) narrow further. days: 1-180, default 30.

    Answer rules: give each statement with the person, the date and the source link, and keep it as
    what that person said or did. impact is Kolvex's editorial label, not a market forecast. Do not
    infer a Fed decision from one official's remarks.
    """
    days = max(1, min(int(days or 30), 180))
    since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    try:
        rows = (
            get_supabase_service()
            .table("person_updates")
            .select(FIELDS)
            .gte("published_at", since)
            .order("published_at", desc=True)
            .order("id", desc=True)
            .limit(FETCH_LIMIT)
            .execute()
            .data
            or []
        )
        payload = {
            "window_days": days,
            **person_updates_payload(rows, person, ticker, query, fed_officials),
        }
    except Exception as error:  # noqa: BLE001
        logger.warning("get_person_updates failed: %s", error)
        payload = {"gap": "unavailable", "error": "updates unavailable"}
    return json.dumps(payload, ensure_ascii=False, default=str)
