"""Opt-in editorial TradingAgents job. One database claim per New York date."""

import asyncio
import logging
import os
import re
from collections import Counter
from datetime import date, datetime, timedelta
from uuid import NAMESPACE_URL, UUID, uuid5
from zoneinfo import ZoneInfo

from app.services.sec.client import SecNotFound, sec_client

logger = logging.getLogger(__name__)
ET = ZoneInfo("America/New_York")


def daily_id(day: date) -> str:
    # The existing primary key is the cross-replica lock, even if rankings change.
    return str(uuid5(NAMESPACE_URL, f"https://kolvex.app/research/daily/{day}"))


def ranked_tickers(rows: list[dict], day: date, excluded: set[str]) -> list[str]:
    counts: Counter[str] = Counter()
    for row in rows:
        ticker = row.get("ticker") or ""
        if ticker in excluded or not re.fullmatch(r"[A-Z]{1,5}(?:[.-][AB])?", ticker):
            continue
        try:
            age = (day - date.fromisoformat(row.get("opinion_date") or "")).days
        except ValueError:
            continue
        if 0 <= age < 7:
            counts[ticker] += 1
    return sorted(counts, key=lambda t: (-counts[t], t))


async def schedule(now, owner, db, opinions, service, sec=sec_client):
    from app.services.trade_os.trading_calendar import last_completed_session
    from app.services.trading_analysis_service import TABLE

    local = now.astimezone(ET)
    if local.hour < 19:
        return False
    day = local.date()
    claim = daily_id(day)
    existing = await asyncio.to_thread(db.table(TABLE).select("id").eq("id", claim).execute)
    if existing.data:
        return True

    session = last_completed_session(now).isoformat()
    published = await asyncio.to_thread(
        db.table(TABLE)
        .select("ticker")
        .eq("trade_date", session)
        .eq("is_published", True)
        .eq("status", "completed")
        .execute
    )
    excluded = {r["ticker"] for r in published.data}
    data = await opinions.get_opinion_activity(
        (day - timedelta(days=6)).isoformat(), day.isoformat()
    )
    for ticker in ranked_tickers(data["opinions"], day, excluded):
        try:
            await sec.company(ticker)
        except SecNotFound:
            continue
        logger.info("Daily research selected %s for %s, session %s", ticker, day, session)
        await service.start_analysis(
            user_id=owner,
            ticker=ticker,
            trade_date=session,
            provider="deepseek",
            deep_think_model="deepseek-flash",
            quick_think_model="deepseek-flash",
            editorial_day=day,
        )
        return True
    logger.warning("No eligible public research ticker for %s", day)
    return False


async def run_daily_public_research():
    from app.agent.config import DEEPSEEK_API_KEY
    from app.core.supabase import get_supabase_service
    from app.services.trading_analysis_service import (
        TRADINGAGENTS_AVAILABLE,
        get_trading_analysis_service,
    )
    from app.services.youtube_stock_opinions import YouTubeStockOpinionService

    try:
        owner = str(UUID(os.getenv("DAILY_PUBLIC_RESEARCH_AUTHOR_ID", "")))
    except ValueError:
        logger.error("Daily public research disabled: missing or invalid editorial author UUID")
        return
    if not TRADINGAGENTS_AVAILABLE or not DEEPSEEK_API_KEY:
        logger.error("Daily public research disabled: missing TradingAgents or DeepSeek key")
        return
    done = None
    while True:
        now = datetime.now(ET)
        if now.hour >= 19 and done != now.date():
            try:
                db = get_supabase_service()
                if await schedule(
                    now, owner, db, YouTubeStockOpinionService(db), get_trading_analysis_service()
                ):
                    done = now.date()
            except Exception:
                logger.exception("Daily public research scheduling failed")
        await asyncio.sleep(300)
