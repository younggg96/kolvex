"""US market heatmap: stocks grouped by industry or by theme, from bounded Yahoo reads.

By industry it covers large caps. Screener rows carry price, change and market cap but no
industry, so industry membership is read separately (one screen per industry) and kept for a
day. A quote refresh then only needs a few pages of the cap-ranked list.

By theme it covers the listed stocks of `market_themes`, small caps included, so their quotes
are read by symbol instead.
"""

import logging
import math
import re
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import datetime, timezone
from typing import Callable, Iterable, Literal
from zoneinfo import ZoneInfo

import yfinance as yf
from yfinance import EquityQuery
from yfinance.data import YfData

from app.services.market_heatmap_periods import (
    HeatmapPeriod,
    period_change,
    read_bases,
)
from app.services.market_industries import INDUSTRIES
from app.services.market_themes import THEMES
from app.services.yfinance.client import report_session
from app.services.yfinance.overview_metrics import number

logger = logging.getLogger(__name__)

HeatmapGroup = Literal["industry", "theme"]

MIN_MARKET_CAP = 10_000_000_000
# Lower than the display floor so a stock that grows past it during the day has an industry.
MEMBER_MIN_MARKET_CAP = 5_000_000_000
EXCHANGES = ("NMS", "NYQ", "ASE", "NGM", "NCM")
QUOTE_URL = "https://query1.finance.yahoo.com/v7/finance/quote"
QUOTE_CHUNK_SIZE = 100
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
# industry key -> (monotonic time read, symbols)
_members: dict[str, tuple[float, frozenset[str]]] = {}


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


def _quote(symbols: tuple[str, ...]) -> dict:
    """Quotes by symbol, in the screener's row format; unknown symbols are left out."""
    result = YfData().get_raw_json(
        QUOTE_URL, params={"symbols": ",".join(symbols)}, timeout=TIMEOUT
    )
    rows = result.get("quoteResponse", {}).get("result") if isinstance(result, dict) else None
    if not isinstance(rows, list):
        raise HeatmapUnavailable("Malformed quote response")
    return {"quotes": rows}


def _gather(read: Callable[..., dict], calls: list[tuple]) -> list[dict | None]:
    """Run reads on the bounded pool; a failed or late read yields None."""
    futures = [_executor.submit(read, *call) for call in calls]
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
            logger.warning("Heatmap read failed: %s", error)
            results.append(None)
    return results


def _read_quotes() -> list[dict]:
    """Every page or nothing: a missing page would silently drop a band of companies."""
    first = _gather(_screen, [(MIN_MARKET_CAP,)])[0]
    if first is None:
        raise HeatmapUnavailable("Quotes unavailable")
    pages = min(math.ceil((number(first.get("total")) or 0) / PAGE_SIZE), MAX_PAGES)
    rest = _gather(_screen, [(MIN_MARKET_CAP, page * PAGE_SIZE) for page in range(1, pages)])
    if any(page is None for page in rest):
        raise HeatmapUnavailable("Quotes incomplete")
    return [row for page in (first, *rest) for row in page["quotes"]]


def _refresh_members(clock: float) -> None:
    due = [
        industry
        for industry in INDUSTRIES
        if industry.key not in _members or clock - _members[industry.key][0] >= MEMBERS_TTL
    ]
    results = _gather(_screen, [(MEMBER_MIN_MARKET_CAP, 0, industry.yahoo) for industry in due])
    for industry, result in zip(due, results):
        # A failed industry keeps its previous members and is retried on the next refresh.
        if result is not None:
            symbols = frozenset(
                row["symbol"]
                for row in result["quotes"]
                if isinstance(row, dict) and isinstance(row.get("symbol"), str)
            )
            _members[industry.key] = (clock, symbols)


def _next_report(row: dict) -> dict | None:
    """The stock's next earnings date in New York, as Yahoo lists it on the quote."""
    start = number(row.get("earningsTimestampStart"))
    if start is None:
        return None
    at = datetime.fromtimestamp(start, NEW_YORK)
    end = number(row.get("earningsTimestampEnd"))
    # Yahoo fills dates the company has not announced with its own guess, or with a range.
    estimated = bool(row.get("isEarningsDateEstimate")) or (
        end is not None and datetime.fromtimestamp(end, NEW_YORK).date() != at.date()
    )
    return {
        "date": at.date(),
        # A guessed date carries a placeholder time.
        "session": None if estimated else report_session(at),
        "estimated": estimated,
    }


def _normalize(row: object, now: float, minimum_cap: int) -> dict | None:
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
    if not price or price <= 0 or not cap or cap < minimum_cap or stamp is None:
        return None
    if not now - 7 * 86400 <= stamp <= now + 300:
        return None
    return {
        "symbol": symbol,
        "name": row.get("shortName") or row.get("longName") or symbol,
        "price": price,
        "change_percent": number(row.get("regularMarketChangePercent")),
        "market_cap": cap,
        "previous_close": number(row.get("regularMarketPreviousClose")),
        "session": datetime.fromtimestamp(stamp, NEW_YORK).date().isoformat(),
        "next_report": _next_report(row),
    }


def _stocks(rows: list[dict], now: float, minimum_cap: int) -> tuple[dict[str, dict], str]:
    """Eligible stocks by symbol, and the session most of them traded in."""
    stocks: dict[str, dict] = {}
    for row in rows:
        stock = _normalize(row, now, minimum_cap)
        if stock:
            stocks.setdefault(stock["symbol"], stock)
    if not stocks:
        raise HeatmapUnavailable("No eligible quotes")
    # A halted stock's old move is not shown as today's.
    session = Counter(stock["session"] for stock in stocks.values()).most_common(1)[0][0]
    for stock in stocks.values():
        if stock.pop("session") != session:
            stock["change_percent"] = None
    return stocks, session


def _largest_first(stocks: Iterable[dict]) -> list[dict]:
    return sorted(stocks, key=lambda stock: (-stock["market_cap"], stock["symbol"]))


def _payload(session: str, now: float, partial: bool, groups: list[dict]) -> dict:
    groups = [group for group in groups if group["stocks"]]
    if not groups:
        raise HeatmapUnavailable("Groups unavailable")
    return {
        "source": "Yahoo Finance",
        "session_date": session,
        "fetched_at": datetime.fromtimestamp(now, timezone.utc).isoformat(),
        "partial": partial,
        "industries": groups,
    }


def _load_industries() -> dict:
    rows = _read_quotes()
    _refresh_members(time.monotonic())
    now = time.time()
    stocks, session = _stocks(rows, now, MIN_MARKET_CAP)
    groups = []
    for industry in INDUSTRIES:
        members = _members.get(industry.key, (0.0, frozenset()))[1]
        groups.append(
            {
                "key": industry.key,
                "sector": industry.sector,
                "sector_zh": industry.sector_zh,
                "name": industry.name,
                "name_zh": industry.name_zh,
                "stocks": _largest_first(s for symbol, s in stocks.items() if symbol in members),
            }
        )
    return _payload(session, now, len(_members) < len(INDUSTRIES), groups)


def _load_themes() -> dict:
    symbols = sorted({symbol for theme in THEMES for symbol in theme.symbols})
    chunks = [
        tuple(symbols[start : start + QUOTE_CHUNK_SIZE])
        for start in range(0, len(symbols), QUOTE_CHUNK_SIZE)
    ]
    pages = _gather(_quote, [(chunk,) for chunk in chunks])
    if any(page is None for page in pages):
        raise HeatmapUnavailable("Quotes incomplete")
    now = time.time()
    # Listed by hand, so there is no size floor.
    stocks, session = _stocks([row for page in pages for row in page["quotes"]], now, 0)
    missing = [symbol for symbol in symbols if symbol not in stocks]
    if missing:
        # Usually renamed or delisted: the list needs an edit, a retry would not help.
        logger.warning("Heatmap theme stocks without a quote: %s", ", ".join(missing))
    groups = [
        {
            "key": theme.key,
            "sector": theme.group,
            "sector_zh": theme.group_zh,
            "name": theme.name,
            "name_zh": theme.name_zh,
            "stocks": _largest_first(stocks[s] for s in theme.symbols if s in stocks),
        }
        for theme in THEMES
    ]
    return _payload(session, now, False, groups)


class _Snapshot:
    """One grouping's latest day map, refreshed on request."""

    def __init__(self, load: Callable[[], dict]):
        self.load = load
        self.lock = threading.Lock()
        # (monotonic time read, payload)
        self.stored: tuple[float, dict] | None = None
        self.failed_at: float | None = None

    def usable(self, clock: float, max_age: float) -> dict | None:
        return self.stored[1] if self.stored and clock - self.stored[0] < max_age else None

    def read(self) -> dict:
        """One refresh at a time; other callers get the current snapshot instead of waiting."""
        clock = time.monotonic()
        if fresh := self.usable(clock, TTL):
            return {**fresh, "stale": False}
        previous = self.usable(clock, MAX_AGE)
        acquired = self.lock.acquire(timeout=0 if previous else 2 * TIMEOUT)
        if not acquired:
            if previous:
                return {**previous, "stale": self.failed_at is not None}
            raise HeatmapUnavailable("Heatmap busy")
        try:
            clock = time.monotonic()
            if fresh := self.usable(clock, TTL):
                return {**fresh, "stale": False}
            if self.failed_at is None or clock - self.failed_at >= RETRY_AFTER_FAILURE:
                try:
                    payload = self.load()
                    self.stored = (time.monotonic(), payload)
                    self.failed_at = None
                    return {**payload, "stale": False}
                except HeatmapUnavailable as error:
                    logger.warning("Market heatmap refresh failed: %s", error)
                    self.failed_at = time.monotonic()
            if previous := self.usable(clock, MAX_AGE):
                return {**previous, "stale": True}
            raise HeatmapUnavailable("No recent snapshot")
        finally:
            self.lock.release()


_snapshots: dict[HeatmapGroup, _Snapshot] = {
    "industry": _Snapshot(_load_industries),
    "theme": _Snapshot(_load_themes),
}


def listed_stocks() -> tuple[dict[str, dict], bool]:
    """Every stock of both maps by symbol, and whether both were read in full just now."""
    maps = [_snapshots["industry"].read()]
    try:
        maps.append(_snapshots["theme"].read())
    except HeatmapUnavailable:
        logger.warning("Theme stocks unavailable; large caps only")
    stocks = {
        s["symbol"]: s for data in maps for group in data["industries"] for s in group["stocks"]
    }
    complete = len(maps) == len(_snapshots) and not any(m["stale"] or m["partial"] for m in maps)
    return stocks, complete


def get_market_heatmap(period: HeatmapPeriod = "1d", group: HeatmapGroup = "industry") -> dict:
    data = {**_snapshots[group].read(), "group": group, "period": period, "start_date": None}
    if period == "1d":
        return data
    session = data["session_date"]
    stocks = [stock for industry in data["industries"] for stock in industry["stocks"]]
    bases, complete = read_bases((stock["symbol"] for stock in stocks), session)
    if not bases:
        raise HeatmapUnavailable("Closes unavailable")
    starts: Counter[str] = Counter()

    def measured(stock: dict) -> dict:
        # No quote this session means no current price to measure to.
        result = stock["change_percent"] is not None and period_change(
            bases.get(stock["symbol"]), period, stock["price"], stock["previous_close"]
        )
        if not result:
            return {**stock, "change_percent": None}
        starts[result[1]] += 1
        return {**stock, "change_percent": result[0]}

    data["industries"] = [
        {**industry, "stocks": [measured(stock) for stock in industry["stocks"]]}
        for industry in data["industries"]
    ]
    if not starts:
        raise HeatmapUnavailable("No base closes")
    data["start_date"] = starts.most_common(1)[0][0]
    data["partial"] = data["partial"] or not complete
    return data
