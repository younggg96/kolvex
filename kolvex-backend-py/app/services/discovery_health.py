"""Read-only editorial status and Google Search Console diagnostics for admins."""

import asyncio
import json
import logging
import os
import re
import time
from datetime import datetime, timedelta
from functools import lru_cache
from urllib.parse import quote, urlparse
from zoneinfo import ZoneInfo

import httpx

from app.core.redis import get_redis
from app.services.daily_public_research import ET, LAUNCH_HOUR, daily_id

logger = logging.getLogger(__name__)
CHECK_KEY = "research:daily:check:"


async def record_check(now, sources=None, failure=None):
    """Observability is best effort. This must never gate the daily claim."""
    try:
        redis = get_redis()
        if redis.is_connected:
            value = dict(
                at=now.isoformat(),
                failure=failure,
                unavailable=[
                    name
                    for name, rows in zip(("YouTube", "Reddit", "X", "Calendar"), sources or ())
                    if rows is None
                ],
            )
            await asyncio.wait_for(
                redis._client.set(
                    redis.key_prefix + CHECK_KEY + str(now.date()), json.dumps(value), ex=32 * 86400
                ),
                timeout=2,
            )
    except Exception:
        logger.warning("Daily research status store unavailable")


def status_rows(now, records, checks):
    today = now.astimezone(ET).date()
    by_id = {r["id"]: r for r in records}
    result = []
    observed = [
        i for i, check in enumerate(checks) if check or daily_id(today - timedelta(days=i)) in by_id
    ]
    for i, check in enumerate(checks):
        day = today - timedelta(days=i)
        row = by_id.get(daily_id(day), {})
        published = (
            row.get("status") == "completed" and row.get("is_published") and row.get("published_at")
        )
        if published:
            state = "published"
        elif row:
            state = "withdrawn" if row["status"] == "completed" else row["status"]
        elif i:
            state = "missed" if observed and i <= max(observed) else "unknown"
        elif now.astimezone(ET).hour < LAUNCH_HOUR:
            state = "scheduled"
        else:
            state = "waiting" if check else "unconfirmed"
        error = str(row.get("error_message") or "").lower()
        reason = None
        if state == "failed":
            reason = (
                "timeout"
                if "timeout" in error
                else "incomplete"
                if "incomplete editorial" in error
                else "generation"
            )
        result.append(
            dict(
                day=str(day),
                state=state,
                ticker=row.get("ticker"),
                reason=reason or (check or {}).get("failure"),
                published=published or None,
                check=check,
            )
        )
    missed = 0
    for item in result[1:]:
        if item["state"] in ("published", "unknown"):
            break
        missed += 1
    return dict(
        days=result[:7],
        missed=missed if observed and max(observed) > 0 else None,
        last=next((r["published"] for r in result if r["published"]), None),
    )


async def editorial_status(db, now):
    days = [str(now.astimezone(ET).date() - timedelta(days=i)) for i in range(31)]
    ids = [daily_id(datetime.fromisoformat(day).date()) for day in days]
    rows = await asyncio.to_thread(
        db.table("trading_analyses")
        .select("id,status,is_published,ticker,published_at,error_message")
        .in_("id", ids)
        .execute
    )
    checks = [None] * len(days)
    try:
        redis = get_redis()
        if redis.is_connected:
            raw = await redis._client.mget([redis.key_prefix + CHECK_KEY + day for day in days])
            checks = [json.loads(d) if d else None for d in raw]
    except Exception:
        logger.warning("Unable to read daily research checks")
    status = status_rows(now, rows.data, checks)
    latest = await asyncio.to_thread(
        db.table("trading_analyses")
        .select("id,ticker,published_at")
        .eq("is_published", True)
        .eq("status", "completed")
        .not_.is_("published_at", "null")
        .order("published_at", desc=True)
        .limit(1)
        .execute
    )
    latest_report = latest.data[0] if latest.data else None
    if latest_report:
        latest_report["visible"] = await public_visibility(latest_report["id"])
    return dict(**status, latest=latest_report)


async def public_visibility(report_id):
    """Check the actual public first page. Never forward a visitor or admin credential."""
    try:
        async with httpx.AsyncClient(timeout=4) as client:
            response = await client.get("https://kolvex.app/research")
            response.raise_for_status()
            if not re.search(r'href=["\x27]/research/[a-f0-9-]{36}["\x27]', response.text):
                return None
            return (
                f'href="/research/{report_id}"' in response.text
                or f"href='/research/{report_id}'" in response.text
            )
    except httpx.HTTPError:
        return None


def search_summary(current, previous, queries):
    def simplify(row):
        return dict(
            name=row["keys"][0],
            clicks=int(row["clicks"]),
            impressions=int(row["impressions"]),
            ctr=round(row["ctr"] * 100, 2),
        )

    pages = [simplify(row) for row in current]
    older = {r["keys"][0]: int(r["clicks"]) for r in previous}
    gain = []
    for row in pages:
        url = row["name"]
        match = re.fullmatch(r"/(?:en/)?stocks/([A-Z0-9.=-]+)/?", urlparse(url).path)
        if match and url in older and row["clicks"] > older[url]:
            gain.append(dict(**row, gain=row["clicks"] - older[url]))
    opportunities = [r for r in pages if r["impressions"] >= 100 and r["ctr"] < 2]
    return dict(
        status="ready",
        queries=[simplify(q) for q in queries[:10]],
        pages=pages[:10],
        low=sorted(opportunities, key=lambda r: -r["impressions"])[:10],
        growth=sorted(gain, key=lambda r: -r["gain"])[:10],
    )


@lru_cache(maxsize=2)
def _search(site, filename, end, bucket):
    from google.auth.transport.requests import AuthorizedSession
    from google.oauth2.service_account import Credentials

    credentials = Credentials.from_service_account_file(
        filename, scopes=["https://www.googleapis.com/auth/webmasters.readonly"]
    )
    url = (
        "https://www.googleapis.com/webmasters/v3/sites/"
        + quote(site, safe="")
        + "/searchAnalytics/query"
    )
    with AuthorizedSession(credentials) as session:

        def fetch(dimension, last):
            response = session.post(
                url,
                json=dict(
                    startDate=str(last - timedelta(days=27)),
                    endDate=str(last),
                    dimensions=[dimension],
                    rowLimit=25000 if dimension == "page" else 10,
                    dataState="final",
                ),
                timeout=6,
            )
            response.raise_for_status()
            return response.json().get("rows", [])

        return dict(
            search_summary(
                fetch("page", end), fetch("page", end - timedelta(days=28)), fetch("query", end)
            ),
            start=str(end - timedelta(days=27)),
            end=str(end),
        )


async def search_console(now):
    site = os.getenv("GSC_SITE_URL")
    filename = os.getenv("GSC_SERVICE_ACCOUNT_FILE")
    if not site or not filename:
        return dict(status="unconfigured")
    end = now.astimezone(ZoneInfo("America/Los_Angeles")).date() - timedelta(days=3)
    try:
        return await asyncio.wait_for(
            asyncio.to_thread(_search, site, filename, end, int(time.time() // 3600)), timeout=13
        )
    except Exception:
        logger.warning("Search Console unavailable")
        return dict(status="unavailable")
