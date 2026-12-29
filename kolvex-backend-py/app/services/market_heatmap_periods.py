"""Closes the heatmap's longer periods are measured from.

A period's base close cannot change during a session, so one bounded read per session
(20 symbols a request) serves every period; the live price comes from the quote snapshot.
"""

import logging
import math
import threading
import time
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import date, datetime, timezone
from typing import Iterable, Literal, NamedTuple
from zoneinfo import ZoneInfo

import pandas as pd
from yfinance.data import YfData

from app.services.yfinance.overview_metrics import number

logger = logging.getLogger(__name__)

HeatmapPeriod = Literal["1d", "1w", "1m", "3m", "ytd", "1y"]
# 1d comes with the quote itself.
PERIODS: tuple[HeatmapPeriod, ...] = ("1w", "1m", "3m", "ytd", "1y")

URL = "https://query1.finance.yahoo.com/v7/finance/spark"
# Yahoo rejects more symbols in one request.
CHUNK_SIZE = 20
TIMEOUT = 20
RETRY_AFTER_FAILURE = 30
# Re-read within a session too, so a split Yahoo adjusts late does not last all day.
TTL = 6 * 3600
# An older close means the source has a gap there; it does not stand for the period's start.
MAX_GAP = 10
# A close this far from the quote's own previous close is on another split basis.
MAX_BASIS_DRIFT = 0.25
NEW_YORK = ZoneInfo("America/New_York")


class Bases(NamedTuple):
    # Last close before the session.
    last: float
    # period -> (date, close) its change is measured from; absent when there is none.
    starts: dict[str, tuple[str, float]]


_executor = ThreadPoolExecutor(max_workers=4, thread_name_prefix="heatmap-periods")
_lock = threading.Lock()
# symbol -> (session, monotonic time read, bases; None when Yahoo has no history)
_bases: dict[str, tuple[str, float, Bases | None]] = {}
_failed_at: float | None = None


def period_start(period: HeatmapPeriod, session: str) -> str:
    """Last calendar day whose close can be the base of `period`."""
    day = pd.Timestamp(session)
    if period == "ytd":
        return date(day.year - 1, 12, 31).isoformat()
    offset = {
        "1w": pd.DateOffset(days=7),
        "1m": pd.DateOffset(months=1),
        "3m": pd.DateOffset(months=3),
        "1y": pd.DateOffset(years=1),
    }[period]
    return (day - offset).date().isoformat()


def _fetch(symbols: list[str]) -> dict:
    # Two years: the base of a one-year change is on or before the anniversary.
    response = YfData().get(
        URL,
        params={"symbols": ",".join(symbols), "range": "2y", "interval": "1d"},
        timeout=TIMEOUT,
    )
    response.raise_for_status()
    return response.json()


def _bars(series: dict, before: str) -> list[tuple[str, float]]:
    """(New York date, close) ascending, for sessions earlier than `before`."""
    closes = series["indicators"]["quote"][0].get("close") or []
    bars = []
    for stamp, close in zip(series.get("timestamp") or [], closes):
        day = datetime.fromtimestamp(stamp, timezone.utc).astimezone(NEW_YORK).date().isoformat()
        value = number(close)
        if value and value > 0 and day < before:
            bars.append((day, value))
    return sorted(bars)


def _parse(payload: dict, session: str) -> dict[str, Bases | None]:
    parsed = {}
    for item in payload["spark"]["result"]:
        bars = _bars(item["response"][0], session)
        starts = {}
        for period in PERIODS:
            start = period_start(period, session)
            base = next((bar for bar in reversed(bars) if bar[0] <= start), None)
            if base and (date.fromisoformat(start) - date.fromisoformat(base[0])).days <= MAX_GAP:
                starts[period] = base
        parsed[item["symbol"]] = Bases(bars[-1][1], starts) if bars else None
    return parsed


def read_closes(symbols: Iterable[str], before: str) -> dict[str, list[tuple[str, float]]]:
    """Two years of daily closes by symbol, uncached; any failed batch raises."""
    wanted = sorted(set(symbols))
    chunks = [wanted[start : start + CHUNK_SIZE] for start in range(0, len(wanted), CHUNK_SIZE)]
    closes = {}
    for payload in _executor.map(_fetch, chunks, timeout=2 * TIMEOUT):
        for item in payload["spark"]["result"]:
            closes[item["symbol"]] = _bars(item["response"][0], before)
    return closes


def _refresh(symbols: list[str], session: str) -> None:
    global _failed_at
    chunks = [symbols[start : start + CHUNK_SIZE] for start in range(0, len(symbols), CHUNK_SIZE)]
    futures = [_executor.submit(_fetch, chunk) for chunk in chunks]
    _, pending = wait(futures, timeout=TIMEOUT)
    failed = False
    for chunk, future in zip(chunks, futures):
        try:
            if future in pending:
                future.cancel()
                raise TimeoutError("late response")
            parsed = _parse(future.result(), session)
        except Exception as error:  # noqa: BLE001 - one bad batch must not sink the others
            logger.warning("Heatmap closes failed: %s", error)
            failed = True
            continue
        clock = time.monotonic()
        for symbol in chunk:
            _bases[symbol] = (session, clock, parsed.get(symbol))
    _failed_at = time.monotonic() if failed else None


def _known(symbol: str, session: str, clock: float) -> bool:
    entry = _bases.get(symbol)
    return entry is not None and entry[0] == session and clock - entry[1] < TTL


def read_bases(symbols: Iterable[str], session: str) -> tuple[dict[str, Bases | None], bool]:
    """Period bases by symbol, and whether every symbol could be read."""
    wanted = sorted(set(symbols))
    with _lock:
        clock = time.monotonic()
        missing = [symbol for symbol in wanted if not _known(symbol, session, clock)]
        if missing and (_failed_at is None or clock - _failed_at >= RETRY_AFTER_FAILURE):
            _refresh(missing, session)
        # A failed re-read may keep this session's earlier bases, never another session's.
        found = {
            symbol: _bases[symbol][2]
            for symbol in wanted
            if symbol in _bases and _bases[symbol][0] == session
        }
    return found, len(found) == len(wanted)


def period_change(
    bases: Bases | None, period: HeatmapPeriod, price: float, previous_close: float | None
) -> tuple[float, str] | None:
    """Percent change and the date it is measured from; None without a trustworthy base."""
    base = bases.starts.get(period) if bases else None
    if base is None:
        return None
    if previous_close and abs(math.log(bases.last / previous_close)) > MAX_BASIS_DRIFT:
        return None
    return round((price / base[1] - 1) * 100, 4), base[0]
