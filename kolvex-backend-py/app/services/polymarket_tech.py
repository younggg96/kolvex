"""Bounded public Gamma API reads for technology-stock/company prediction events."""

import asyncio
import json
import logging
import math
import re
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import httpx

from app.core.redis import get_redis

logger = logging.getLogger(__name__)
UTC = timezone.utc
API_URL = "https://gamma-api.polymarket.com"
CACHE_KEY = "market:polymarket-tech:v1"
LEASE_KEY = "market:polymarket-tech:refresh"
REFRESH_MINUTES = 15
MAX_PAGES = 2
PAGE_SIZE = 25
MAX_MARKETS = 50
# An explicit coverage universe, not a claim to rank all technology stocks.
COMPANIES = {
    "AAPL": ("Apple", ("apple", "aapl")),
    "MSFT": ("Microsoft", ("microsoft", "msft")),
    "NVDA": ("Nvidia", ("nvidia", "nvda")),
    "AMZN": ("Amazon", ("amazon", "amzn")),
    "GOOGL": ("Google", ("google", "alphabet", "googl", "goog")),
    "META": ("Meta", ("meta", "facebook")),
    "TSLA": ("Tesla", ("tesla", "tsla")),
    "AMD": ("AMD", ("amd", "advanced micro devices")),
    "AVGO": ("Broadcom", ("broadcom", "avgo")),
    "TSM": ("TSMC", ("tsmc", "taiwan semiconductor", "tsm")),
    "PLTR": ("Palantir", ("palantir", "pltr")),
}
PATTERNS = {
    symbol: re.compile(r"\b(?:" + "|".join(map(re.escape, aliases)) + r")\b", re.I)
    for symbol, (_, aliases) in COMPANIES.items()
}
BUSINESS_CONTEXT = re.compile(
    r"\b(?:stocks?|shares?|market cap(?:italization)?|largest compan(?:y|ies)|"
    r"earnings|eps|revenue|profits?|gross margin|sales|shipments?|exports?|"
    r"antitrust|acquisition|merger|ipo|dividends?|buybacks?|ceo|cfo|board|"
    r"resignation|removal|ai lab|chips?|launch|robotaxi|deliveries|"
    r"closing|close|stock price)\b|(?:above|below|hit|reach|price).*\$",
    re.I,
)
IRRELEVANT_CONTEXT = re.compile(
    r"year in search|(?:most|#1|top) searched|amazon (?:river|rainforest)|meta-analysis", re.I
)


def number(value):
    if value is None or isinstance(value, bool):
        return None
    try:
        result = float(value)
        return result if math.isfinite(result) and result >= 0 else None
    except (ValueError, TypeError):
        return None


def timestamp(value):
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed.astimezone(UTC) if parsed.tzinfo else None
    except ValueError:
        return None


def symbols_in(text):
    return [symbol for symbol, pattern in PATTERNS.items() if pattern.search(text)]


def open_record(record):
    return (
        isinstance(record, dict)
        and record.get("active") is True
        and record.get("closed") is False
        and not record.get("archived")
    )


def parse_outcomes(market):
    """Keep label/price alignment, real zeroes and missing values distinct."""
    try:
        labels, prices = market.get("outcomes"), market.get("outcomePrices")
        labels = json.loads(labels) if isinstance(labels, str) else labels
        prices = json.loads(prices) if isinstance(prices, str) else prices
        if not isinstance(labels, list) or not 2 <= len(labels) <= 20:
            return []
        if any(not isinstance(x, str) or not x.strip() for x in labels) or len(set(labels)) != len(
            labels
        ):
            return []
        valid = isinstance(prices, list) and len(prices) == len(labels)
        values = [number(x) for x in prices] if valid else []
        valid = valid and all(x is not None and x <= 1 for x in values)
        valid = valid and abs(sum(values) - 1) <= 0.02
        return [
            {"label": label, "probability": round(values[i] * 100, 4) if valid else None}
            for i, label in enumerate(labels)
        ]
    except (ValueError, TypeError):
        return []


def parse_events(events, now):
    items = []
    for event in events:
        if not open_record(event):
            continue
        slug, title = event.get("slug"), event.get("title")
        if not isinstance(slug, str) or not re.fullmatch(r"[a-zA-Z0-9-]+", slug):
            continue
        if not isinstance(title, str) or not title.strip():
            continue
        markets = event.get("markets")
        if not isinstance(markets, list):
            raise ValueError("polymarket_markets_missing")
        for market in markets:
            if not open_record(market):
                continue
            question = market.get("question")
            if not isinstance(question, str) or not question.strip() or not market.get("id"):
                continue
            symbols = symbols_in(question) or symbols_in(title)
            context = f"{title} {question}"
            if (
                not symbols
                or not BUSINESS_CONTEXT.search(context)
                or IRRELEVANT_CONTEXT.search(context)
            ):
                continue
            ends_at = timestamp(market.get("endDate") or event.get("endDate"))
            if ends_at and ends_at <= now:
                continue
            outcomes = parse_outcomes(market)
            if not outcomes:
                continue
            updated = timestamp(market.get("updatedAt"))
            if updated and updated > now + timedelta(minutes=5):
                updated = None
            # Provider updatedAt is a record time, not a guaranteed last trade time.
            stale = updated is None or now - updated > timedelta(hours=24)
            items.append(
                {
                    "id": str(market["id"]),
                    "event_id": str(event.get("id", slug)),
                    "event_title": title,
                    "question": question,
                    "symbols": symbols,
                    "source_url": f"https://polymarket.com/event/{slug}",
                    "outcomes": outcomes,
                    "volume_24h_usd": number(market.get("volume24hr")),
                    "ends_at": ends_at.isoformat() if ends_at else None,
                    "source_updated_at": updated.isoformat() if updated else None,
                    "fetched_at": now.isoformat(),
                    "status": "stale" if stale else "ready",
                }
            )
    return items


def rank_markets(items):
    unique = {}
    for item in items:
        previous = unique.get(item["id"])
        if previous is None or (item["source_updated_at"] or "") > (
            previous["source_updated_at"] or ""
        ):
            unique[item["id"]] = item
    # Missing volume sorts after actual zero volume; it never becomes a displayed zero.
    ranked = sorted(
        unique.values(),
        key=lambda x: (x["volume_24h_usd"] is not None, x["volume_24h_usd"] or 0, x["id"]),
        reverse=True,
    )
    return ranked[:MAX_MARKETS]


class PolymarketTechService:
    def __init__(self):
        self._snapshot = None
        self._lock = asyncio.Lock()

    async def _stored(self):
        return await get_redis().get_json(CACHE_KEY) or self._snapshot

    async def _search(self, client, query, now):
        events, limited = [], False
        for page in range(1, MAX_PAGES + 1):
            async with client.stream(
                "GET",
                f"{API_URL}/public-search",
                params={
                    "q": query,
                    "events_status": "active",
                    "limit_per_type": PAGE_SIZE,
                    "page": page,
                    "keep_closed_markets": 0,
                    "sort": "volume_24hr",
                    "ascending": "false",
                    "search_tags": "false",
                    "search_profiles": "false",
                    "cache": "false",
                },
            ) as response:
                response.raise_for_status()
                content = bytearray()
                async for chunk in response.aiter_bytes():
                    content.extend(chunk)
                    if len(content) > 4_000_000:
                        raise ValueError("polymarket_response_too_large")
            data = json.loads(content)
            if (
                not isinstance(data, dict)
                or not isinstance(data.get("events"), (list, type(None)))
                or "pagination" not in data
            ):
                raise ValueError("polymarket_search_invalid")
            events.extend(data.get("events") or [])
            limited = data["pagination"].get("hasMore") is True
            if not limited:
                break
        return parse_events(events, now), limited

    async def _collect(self, now, previous):
        semaphore = asyncio.Semaphore(3)
        async with httpx.AsyncClient(timeout=10) as client:

            async def collect(symbol, query):
                async with semaphore:
                    try:
                        items, limited = await self._search(client, query, now)
                        return symbol, items, limited, False
                    except Exception:
                        return symbol, [], False, True

            results = await asyncio.gather(
                *(collect(symbol, query) for symbol, (query, _) in COMPANIES.items())
            )
        items, failed, limited = [], [], []
        for symbol, rows, truncated, error in results:
            items.extend(rows)
            if error:
                failed.append(symbol)
            if truncated:
                limited.append(symbol)
        if len(failed) == len(COMPANIES):
            raise ValueError("polymarket_all_sources_failed")
        # Preserve failed scopes only, explicitly labelled, excluding expired rows.
        fresh_ids = {item["id"] for item in items}
        for item in (previous or {}).get("markets", []):
            if item["id"] not in fresh_ids and set(item["symbols"]) & set(failed):
                if item.get("ends_at") and timestamp(item["ends_at"]) <= now:
                    continue
                retained = deepcopy(item)
                retained["status"] = "stale"
                items.append(retained)
        ranked = rank_markets(items)
        return {
            "status": "partial" if failed else "ready",
            "fetched_at": now.isoformat(),
            "source": "Polymarket",
            "markets": ranked,
            "failed_symbols": failed,
            "limited_symbols": limited,
            "tracked_symbols": list(COMPANIES),
            "refresh_minutes": REFRESH_MINUTES,
        }

    async def refresh(self, now=None):
        now = now or datetime.now(UTC)
        async with self._lock:
            stored = await self._stored()
            if stored and now < datetime.fromisoformat(stored["retry_at"]):
                return
            redis, token = get_redis(), str(uuid4())
            if redis.is_connected and not await redis.acquire_lock(LEASE_KEY, token, ttl=90):
                return
            try:
                stored = await self._stored()
                if stored and now < datetime.fromisoformat(stored["retry_at"]):
                    return
                try:
                    snapshot = await asyncio.wait_for(self._collect(now, stored), timeout=50)
                except Exception:
                    logger.warning("Polymarket tech refresh failed; keeping labelled snapshot")
                    snapshot = (
                        deepcopy(stored)
                        if stored
                        else {
                            "source": "Polymarket",
                            "markets": [],
                            "fetched_at": None,
                            "tracked_symbols": list(COMPANIES),
                            "limited_symbols": [],
                            "refresh_minutes": REFRESH_MINUTES,
                        }
                    )
                    snapshot["status"] = "stale" if snapshot["markets"] else "unavailable"
                    snapshot["failed_symbols"] = list(COMPANIES)
                    for item in snapshot["markets"]:
                        item["status"] = "stale"
                delay = REFRESH_MINUTES if snapshot["status"] == "ready" else 5
                snapshot["retry_at"] = (now + timedelta(minutes=delay)).isoformat()
                self._snapshot = snapshot
                await redis.set_json(CACHE_KEY, snapshot, ttl=86400 * 7)
            finally:
                if redis.is_connected:
                    await redis.release_lock(LEASE_KEY, token)

    async def get_snapshot(self, now=None):
        now = now or datetime.now(UTC)
        await self.refresh(now)
        snapshot = deepcopy(await self._stored())
        if not snapshot:
            return {
                "status": "pending",
                "source": "Polymarket",
                "markets": [],
                "fetched_at": None,
                "tracked_symbols": list(COMPANIES),
                "failed_symbols": [],
                "limited_symbols": [],
                "refresh_minutes": REFRESH_MINUTES,
            }
        delayed = snapshot["fetched_at"] and now - timestamp(snapshot["fetched_at"]) > timedelta(
            minutes=30
        )
        if delayed:
            snapshot["status"] = "stale"
        # Time can pass without a refresh; don't leave expired markets looking active.
        snapshot["markets"] = [
            item
            for item in snapshot["markets"]
            if not item["ends_at"] or timestamp(item["ends_at"]) > now
        ]
        for item in snapshot["markets"]:
            if (
                delayed
                or not item["source_updated_at"]
                or now - timestamp(item["source_updated_at"]) > timedelta(hours=24)
            ):
                item["status"] = "stale"
        return snapshot


polymarket_tech_service = PolymarketTechService()


async def run_polymarket_tech_worker():
    while True:
        try:
            await polymarket_tech_service.refresh()
        except Exception:
            logger.warning("Polymarket tech worker check failed")
        await asyncio.sleep(60)
