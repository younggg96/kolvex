"""Rank public discussion, never private holdings or a model-generated preference."""

import asyncio
import logging
import re
from collections import Counter
from datetime import date, timedelta

from app.services.reddit_opinions import reddit_opinion_service
from app.services.x_content import XContentService

logger = logging.getLogger(__name__)
WEIGHTS = {"youtube": 30, "reddit": 20, "x": 20, "growth": 15, "earnings": 15}


def valid_symbol(symbol):
    return bool(re.fullmatch(r"[A-Z]{1,5}(?:[.-][AB])?", symbol or ""))


def rank(day, youtube, reddit, x, events, recent, excluded):
    current, previous = Counter(), Counter()
    for row in youtube or []:
        try:
            age = (day - date.fromisoformat(row["opinion_date"])).days
        except (KeyError, TypeError, ValueError):
            continue
        if 0 <= age < 14:
            (current if age < 7 else previous)[row["ticker"]] += 1
    counts = {
        "youtube": current,
        "reddit": {r["ticker"]: r["mentions"] for r in (reddit or {}).get("results", [])},
        "x": {r["ticker"]: r["posts"] for r in (x or {}).get("tickers", [])},
    }
    candidates = {
        t
        for source in counts.values()
        for t, n in source.items()
        if n > 0 and valid_symbol(t) and t not in excluded
    }
    if not candidates:
        return []
    # Positive change relative to the prior window. Smooth small samples.
    gains = []
    for source, prior in [
        ("youtube", previous if previous else {}),
        (
            "reddit",
            {r["ticker"]: r.get("previousMentions") for r in (reddit or {}).get("results", [])},
        ),
        ("x", {r["ticker"]: r.get("previous") for r in (x or {}).get("tickers", [])}),
    ]:
        if not prior:
            continue
        for t, n in counts[source].items():
            old = prior.get(t, 0 if source == "youtube" else None)
            if old is not None and t in candidates:
                gains.append((t, max(0, n - old) / (old + 5)))
    counts["growth"] = {t: sum(v for k, v in gains if k == t) for t in candidates}
    special = set()
    earnings = {}
    for row in events or []:
        event = row.get("payload") or {}
        try:
            delta = (date.fromisoformat(event["event_date"]) - day).days
        except (KeyError, TypeError, ValueError):
            continue
        for t in event.get("tickers") or []:
            if event.get("category") == "earnings" and 0 <= delta <= 7:
                earnings[t] = 1
            if (event.get("is_hot") or event.get("importance") == "high") and abs(delta) <= 1:
                special.add(t)
    counts["earnings"] = earnings
    peaks = {k: max(values.get(t, 0) for t in candidates) for k, values in counts.items()}
    active = {k: w for k, w in WEIGHTS.items() if peaks[k] > 0}
    result = []
    for ticker in candidates:
        score = sum(w * counts[k].get(ticker, 0) / peaks[k] for k, w in active.items()) / sum(
            active.values()
        )
        reason = {k: counts[k][ticker] for k in active if counts[k].get(ticker)}
        reason.update(
            score=round(score * 100, 2),
            event=ticker in special,
            day=day.isoformat(),
            sources=list(active),
        )
        result.append((ticker, reason))
    return sorted(
        result,
        key=lambda item: (item[0] in recent and item[0] not in special, -item[1]["score"], item[0]),
    )


async def optional(name, task):
    try:
        return await asyncio.wait_for(task, timeout=20)
    except Exception:
        logger.warning("Research ranking source unavailable: %s", name, exc_info=True)
        return None


async def inputs(db, opinions, now):
    day = now.date()

    def events():
        return (
            db.table("market_events")
            .select("payload")
            .eq("status", "published")
            .gte("event_date", (day - timedelta(days=1)).isoformat())
            .lte("event_date", (day + timedelta(days=7)).isoformat())
            .execute()
            .data
        )

    youtube, reddit, x, calendar = await asyncio.gather(
        optional(
            "youtube",
            opinions.get_opinion_activity((day - timedelta(days=13)).isoformat(), day.isoformat()),
        ),
        optional("reddit", reddit_opinion_service.get("all-stocks")),
        optional("x", asyncio.to_thread(XContentService(db).ticker_heat, 7, now)),
        optional("events", asyncio.to_thread(events)),
    )
    return (youtube or {}).get("opinions"), reddit, x, calendar
