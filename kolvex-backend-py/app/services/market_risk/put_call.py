"""Cboe daily put/call ratios (cboe.com "Daily Market Statistics"), shown beside the score.

The page carries its figures as JSON inside the Next.js flight data and takes any session
since 2019-10-07 as ``?dt=``. The worker keeps the past year complete: each tick reads the
newest missing sessions, a few at a time, so a fresh table backfills itself. A page that
does not have the expected shape raises, and nothing is saved for that session.
"""

import asyncio
import json
import logging
import re
import time as time_module
from datetime import date, datetime, timedelta, timezone

import httpx

from app.services.market_risk.calendar import latest_completed_trading_day, trading_days
from app.services.market_risk.sources import HEADERS, TIMEOUT, SourceFormatError
from app.services.market_risk.worker import POLL_SECONDS, PUBLISH_TIME, RETRY_SECONDS

logger = logging.getLogger(__name__)

TABLE = "put_call_observations"
PAGE_URL = "https://www.cboe.com/markets/us/options/market-statistics/daily"
RATIOS = {
    "total": "TOTAL PUT/CALL RATIO",
    "index_options": "INDEX PUT/CALL RATIO",
    "etp": "EXCHANGE TRADED PRODUCTS PUT/CALL RATIO",
    "equity": "EQUITY PUT/CALL RATIO",
}
FIELDS = ",".join(("date", *RATIOS, "call_volume", "put_volume"))
HISTORY_DAYS = 365
HISTORY_ROWS = 1000
BATCH = 20
PAUSE_SECONDS = 1
_CHUNK = re.compile(r'self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)')


def parse_page(html: str, day: date) -> dict | None:
    """One session's row, or None when Cboe has not published that session."""
    # A long value is split across several script tags, so join them before reading.
    flight = "".join(json.loads(chunk) for chunk in _CHUNK.findall(html))
    marker = '"data":{"optionsData":'
    start = flight.find(marker)
    if start < 0:
        raise SourceFormatError("put/call: no options data")
    try:
        data, _ = json.JSONDecoder().raw_decode(flight, start + len('"data":'))
    except ValueError as exc:
        raise SourceFormatError("put/call: unreadable options data") from exc
    if data.get("selectedDate") != day.isoformat():
        raise SourceFormatError(f"put/call: asked for {day}, got {data.get('selectedDate')}")
    options = data["optionsData"]
    if not options or not options.get("ratios"):
        return None
    try:
        published = {item["name"]: item["value"] for item in options["ratios"]}
        row = {key: float(published[name]) for key, name in RATIOS.items()}
        volume = next(i for i in options["SUM OF ALL PRODUCTS"] if i["name"] == "VOLUME")
        calls, puts = int(volume["call"]), int(volume["put"])
    except (KeyError, StopIteration, TypeError, ValueError) as exc:
        raise SourceFormatError(f"put/call: missing figure {exc}") from exc
    if calls <= 0 or puts <= 0 or not all(0 < row[key] < 100 for key in RATIOS):
        raise SourceFormatError("put/call: figure out of range")
    if abs(puts / calls - row["total"]) > 0.011:
        raise SourceFormatError("put/call: total ratio does not match its volume")
    return {"date": day.isoformat(), **row, "call_volume": calls, "put_volume": puts}


async def fetch_day(client: httpx.AsyncClient, day: date) -> dict | None:
    response = await client.get(PAGE_URL, params={"dt": day.isoformat()}, headers=HEADERS)
    response.raise_for_status()
    return parse_page(response.text, day)


def list_observations(db) -> list[dict]:
    query = db.table(TABLE).select(FIELDS).order("date", desc=True).limit(HISTORY_ROWS)
    return list(reversed(query.execute().data))


def save(db, row: dict) -> None:
    record = {**row, "updated_at": datetime.now(timezone.utc).isoformat()}
    db.table(TABLE).upsert(record, on_conflict="date", returning="minimal").execute()


async def run_tick(now: datetime, db, retry: dict[date, float], fetch, pause=PAUSE_SECONDS) -> int:
    """Read the newest missing sessions of the past year. Returns how many were saved."""
    session = latest_completed_trading_day(now, PUBLISH_TIME)
    stored = {row["date"] for row in await asyncio.to_thread(list_observations, db)}
    clock = time_module.monotonic()
    missing = [
        day
        for day in reversed(trading_days(session - timedelta(days=HISTORY_DAYS), session))
        if day.isoformat() not in stored and retry.get(day, 0) <= clock
    ]
    saved = 0
    for day in missing[:BATCH]:
        # Today's figures may still be on their way; an old gap is only worth a daily look.
        retry[day] = clock + (RETRY_SECONDS if day == session else 86400)
        row = await fetch(day)
        if row:
            await asyncio.to_thread(save, db, row)
            retry.pop(day)
            saved += 1
        await asyncio.sleep(pause)
    return saved


async def run_put_call_worker() -> None:
    from app.core.supabase import get_supabase_service

    retry: dict[date, float] = {}
    while True:
        try:
            async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=True) as client:
                saved = await run_tick(
                    datetime.now(timezone.utc),
                    get_supabase_service(),
                    retry,
                    lambda day: fetch_day(client, day),
                )
            if saved:
                logger.info("put/call: %d sessions saved", saved)
        except Exception:
            logger.exception("put/call worker tick failed")
        await asyncio.sleep(POLL_SECONDS)
