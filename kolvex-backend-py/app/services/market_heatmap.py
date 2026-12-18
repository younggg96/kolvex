"""US market heatmap: large caps grouped by industry, from bounded Yahoo screener reads.

Screener rows carry price, change and market cap but no industry, so industry membership
is read separately (one screen per industry) and kept for a day. A quote refresh then only
needs a few pages of the cap-ranked list.
"""

import logging
import math
import re
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import yfinance as yf
from yfinance import EquityQuery

from app.services.market_industries import INDUSTRIES
from app.services.yfinance.overview_metrics import number

logger = logging.getLogger(__name__)

MIN_MARKET_CAP = 10_000_000_000
# Lower than the display floor so a stock that grows past it during the day has an industry.
MEMBER_MIN_MARKET_CAP = 5_000_000_000
EXCHANGES = ("NMS", "NYQ", "ASE", "NGM", "NCM")
PAGE_SIZE = 250
MAX_PAGES = 8
TTL = 60
MAX_AGE = 15 * 60
MEMBERS_TTL = 24 * 3600
RETRY_AFTER_FAILURE = 30
TIMEOUT = 20
NEW_YORK = ZoneInfo("America/New_York")
_SYMBOL = re.compile(r"[A-Z][A-Z0-9.-]{0,9}")
# Yahoo reports the issuer's whole market cap on each preferred series (JPM-PC, KEY-PK).
_PREFERRED = re.compile(r"-P[A-Z]?$")

_executor = ThreadPoolExecutor(max_workers=4, thread_name_prefix="market-heatmap")
_refresh_lock = threading.Lock()
# industry key -> (monotonic time read, symbols)
_members: dict[str, tuple[float, frozenset[str]]] = {}
# (monotonic time read, payload)
_snapshot: tuple[float, dict] | None = None
_failed_at: float | None = None


class HeatmapUnavailable(Exception):
    pass


def _screen(minimum_cap: int, offset: int = 0, industry: str | None = None) -> dict:
    filters = [
        EquityQuery("eq", ["region", "us"]),
        EquityQuery("is-in", ["exchange", *EXCHANGES]),
        EquityQuery("gte", ["intradaymarketcap", minimum_cap]),
    ]
    if industry:
        filters.append(EquityQuery("eq", ["industry", industry]))
    result = yf.screen(
        EquityQuery("and", filters),
        offset=offset,
        size=PAGE_SIZE,
        sortField="intradaymarketcap",
        sortAsc=False,
    )
    if not isinstance(result, dict) or not isinstance(result.get("quotes"), list):
        raise HeatmapUnavailable("Malformed screener response")
    return result


def _gather(calls: list[tuple]) -> list[dict | None]:
    """Run screens on the bounded pool; a failed or late screen yields None."""
    futures = [_executor.submit(_screen, *call) for call in calls]
    _, pending = wait(futures, timeout=TIMEOUT)
    for future in pending:
        future.cancel()
    results: list[dict | None] = []
    for future in futures:
        if future in pending:
            results.append(None)
            continue
        try:
            results.append(future.result())
        except Exception as error:
            logger.warning("Heatmap screen failed: %s", error)
            results.append(None)
    return results


def _read_quotes() -> list[dict]:
    """Every page or nothing: a missing page would silently drop a band of companies."""
    first = _gather([(MIN_MARKET_CAP,)])[0]
    if first is None:
        raise HeatmapUnavailable("Quotes unavailable")
    pages = min(math.ceil((number(first.get("total")) or 0) / PAGE_SIZE), MAX_PAGES)
    rest = _gather([(MIN_MARKET_CAP, page * PAGE_SIZE) for page in range(1, pages)])
    if any(page is None for page in rest):
        raise HeatmapUnavailable("Quotes incomplete")
    return [row for page in (first, *rest) for row in page["quotes"]]


def _refresh_members(clock: float) -> None:
    due = [
        industry
        for industry in INDUSTRIES
        if industry.key not in _members or clock - _members[industry.key][0] >= MEMBERS_TTL
    ]
    results = _gather([(MEMBER_MIN_MARKET_CAP, 0, industry.yahoo) for industry in due])
    for industry, result in zip(due, results):
        # A failed industry keeps its previous members and is retried on the next refresh.
        if result is not None:
            symbols = frozenset(
                row["symbol"]
                for row in result["quotes"]
                if isinstance(row, dict) and isinstance(row.get("symbol"), str)
            )
            _members[industry.key] = (clock, symbols)


def _normalize(row: object, now: float) -> dict | None:
    if not isinstance(row, dict):
        return None
    symbol = row.get("symbol")
    if not isinstance(symbol, str) or not _SYMBOL.fullmatch(symbol) or _PREFERRED.search(symbol):
        return None
    if row.get("quoteType") != "EQUITY" or row.get("currency") != "USD":
        return None
    price = number(row.get("regularMarketPrice"))
    cap = number(row.get("marketCap"))
    stamp = number(row.get("regularMarketTime"))
    if not price or price <= 0 or not cap or cap < MIN_MARKET_CAP or stamp is None:
        return None
    if not now - 7 * 86400 <= stamp <= now + 300:
        return None
    return {
        "symbol": symbol,
        "name": row.get("shortName") or row.get("longName") or symbol,
        "price": price,
        "change_percent": number(row.get("regularMarketChangePercent")),
        "market_cap": cap,
        "session": datetime.fromtimestamp(stamp, NEW_YORK).date().isoformat(),
    }


def _build(rows: list[dict], now: float) -> dict:
    stocks = {}
    for row in rows:
        stock = _normalize(row, now)
        if stock:
            stocks.setdefault(stock["symbol"], stock)
    if not stocks:
        raise HeatmapUnavailable("No eligible quotes")
    # The session most stocks traded in; a halted stock's old move is not shown as today's.
    session = Counter(stock["session"] for stock in stocks.values()).most_common(1)[0][0]
    for stock in stocks.values():
        if stock.pop("session") != session:
            stock["change_percent"] = None
    industries = []
    for industry in INDUSTRIES:
        members = _members.get(industry.key, (0.0, frozenset()))[1]
        group = [stock for symbol, stock in stocks.items() if symbol in members]
        if group:
            group.sort(key=lambda stock: (-stock["market_cap"], stock["symbol"]))
            industries.append(
                {
                    "key": industry.key,
                    "sector": industry.sector,
                    "sector_zh": industry.sector_zh,
                    "name": industry.name,
                    "name_zh": industry.name_zh,
                    "stocks": group,
                }
            )
    if not industries:
        raise HeatmapUnavailable("Industries unavailable")
    return {
        "source": "Yahoo Finance",
        "session_date": session,
        "fetched_at": datetime.fromtimestamp(now, timezone.utc).isoformat(),
        "partial": len(_members) < len(INDUSTRIES),
        "industries": industries,
    }


def _usable(clock: float, max_age: float) -> dict | None:
    return _snapshot[1] if _snapshot and clock - _snapshot[0] < max_age else None


def get_market_heatmap() -> dict:
    """One refresh at a time; other callers get the current snapshot instead of waiting."""
    global _snapshot, _failed_at
    clock = time.monotonic()
    if fresh := _usable(clock, TTL):
        return {**fresh, "stale": False}
    previous = _usable(clock, MAX_AGE)
    acquired = _refresh_lock.acquire(timeout=0 if previous else 2 * TIMEOUT)
    if not acquired:
        if previous:
            return {**previous, "stale": _failed_at is not None}
        raise HeatmapUnavailable("Heatmap busy")
    try:
        clock = time.monotonic()
        if fresh := _usable(clock, TTL):
            return {**fresh, "stale": False}
        if _failed_at is None or clock - _failed_at >= RETRY_AFTER_FAILURE:
            try:
                rows = _read_quotes()
                _refresh_members(clock)
                _snapshot = (time.monotonic(), _build(rows, time.time()))
                _failed_at = None
                return {**_snapshot[1], "stale": False}
            except HeatmapUnavailable as error:
                logger.warning("Market heatmap refresh failed: %s", error)
                _failed_at = time.monotonic()
        if previous := _usable(clock, MAX_AGE):
            return {**previous, "stale": True}
        raise HeatmapUnavailable("No recent snapshot")
    finally:
        _refresh_lock.release()
