"""Refresh Plaid portfolios daily and collect their history, under a Redis worker lease.

Every calendar day, once Plaid's overnight holdings refresh is due (``daily_refresh_time``,
4am New York), each connection that has not been synced since then gets a full sync, so
holdings, transactions and "synced on" move every day, weekends included, without a manual
click. After each US market close, every Plaid connection also gets its daily value snapshot.
"""

import asyncio
import logging
import os
from datetime import date, datetime, timezone
from uuid import uuid4

from app.core.redis import get_redis
from app.services.plaid import (
    PLAID_CLIENT_ID,
    PLAID_ENV,
    PLAID_SECRET,
    PlaidNotConnectedError,
    PlaidService,
)
from app.services.plaid_history import capture_session, daily_refresh_time

logger = logging.getLogger(__name__)
POLL_SECONDS = 60
LEASE_KEY = "plaid_history:worker"
LEASE_SECONDS = 25 * 60
PAGE_SIZE = 100


def worker_enabled() -> bool:
    override = os.getenv("PLAID_SNAPSHOT_WORKER_ENABLED")
    if override is not None:
        return override.lower() == "true"
    return (
        PLAID_ENV == "production"
        and bool(os.getenv("RAILWAY_DEPLOYMENT_ID"))
        and os.getenv("RAILWAY_ENVIRONMENT_NAME") == "production"
    )


def _synced_since(connection: dict, moment: datetime) -> bool:
    value = connection.get("last_synced_at")
    if not value:
        return False
    try:
        synced_at = datetime.fromisoformat(value)
    except ValueError:
        return False
    if synced_at.tzinfo is None:
        synced_at = synced_at.replace(tzinfo=timezone.utc)
    return synced_at >= moment


async def collect_snapshots(service: PlaidService, session: date | None, now: datetime) -> None:
    """Sync connections not yet synced today; snapshot the rest while a session's is open."""
    refresh_at = daily_refresh_time(now)
    synced = saved = failed = 0
    cursor = None
    while True:
        query = (
            service.supabase.table("portfolio_connections")
            .select("id,user_id,created_at,last_synced_at")
            .eq("provider", "plaid")
            .eq("is_connected", True)
            .order("id")
            .limit(PAGE_SIZE)
        )
        if cursor:
            query = query.gt("id", cursor)
        page = (await asyncio.to_thread(query.execute)).data or []
        for connection in page:
            user_id = connection["user_id"]
            try:
                if not _synced_since(connection, refresh_at):
                    # A full sync also records the session snapshot when it is missing.
                    await service.sync(user_id, automated=True)
                    synced += 1
                elif session and await service.capture_daily_snapshot(connection, session):
                    saved += 1
            except PlaidNotConnectedError:
                # Every Plaid item of this user is disconnected; only the user can relink.
                continue
            except Exception:
                failed += 1
                logger.exception("Plaid daily refresh failed for %s", user_id[:8])
        if len(page) < PAGE_SIZE:
            break
        cursor = page[-1]["id"]
    logger.info(
        "Plaid daily %s (session %s): %d synced, %d snapshots saved, %d failed",
        refresh_at.date(),
        session,
        synced,
        saved,
        failed,
    )


async def run_snapshot_tick(now: datetime) -> None:
    # None outside a session's snapshot window; the daily sync still runs then.
    session = capture_session(now)
    redis = get_redis()
    # At most one pass per two-hour UTC slot, across API replicas and restarts.
    slot = int(now.timestamp()) // (2 * 3600)
    completed_key = f"plaid_history:completed:{slot}"
    if await redis.get(completed_key):
        return
    token = uuid4().hex
    if not await redis.acquire_lock(LEASE_KEY, token, ttl=LEASE_SECONDS):
        return
    try:
        if await redis.get(completed_key):
            return
        await asyncio.wait_for(collect_snapshots(PlaidService(), session, now), LEASE_SECONDS - 30)
        await redis.set(completed_key, "1", ttl=3 * 3600)
    finally:
        await redis.release_lock(LEASE_KEY, token)


async def run_plaid_snapshot_worker() -> None:
    if not PLAID_CLIENT_ID or not PLAID_SECRET:
        logger.warning("Plaid history worker disabled because Plaid credentials are missing")
        return
    if not get_redis().is_connected:
        logger.warning("Plaid history worker is waiting for a Redis connection")
    while True:
        try:
            await run_snapshot_tick(datetime.now(timezone.utc))
        except Exception:
            logger.exception("Plaid history worker pass failed")
        await asyncio.sleep(POLL_SECONDS)
