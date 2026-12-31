"""
YFinance 客户端服务
封装 yfinance 库的各种功能
"""

import copy
import logging
import math
import threading
import time
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
from functools import wraps
from typing import Any, Dict, List, Optional
from urllib.parse import urlsplit
from xml.etree import ElementTree

import httpx
import pandas as pd
import yfinance as yf
from yfinance.exceptions import YFDataException, YFRateLimitError

from app.services.yfinance import overnight
from app.services.yfinance.valuation_metrics import consistent_multiples

# Yahoo calls take 0.5-1.5 s each and the stock page used to repeat the same
# `ticker.info` download in every endpoint, for every visitor. Successful
# results are shared per symbol for a short, data-appropriate time.
INFO_TTL = 60  # price-bearing metadata: quotes, valuation ratios
SLOW_TTL = 60 * 60  # analyst ratings, earnings, dividends
STATEMENT_TTL = 6 * 60 * 60  # company profile and financial statements
_CACHE_MAX = 512
_cache: Dict[tuple, tuple] = {}
_cache_lock = threading.Lock()
_key_locks: Dict[tuple, threading.Lock] = {}


def clear_market_cache() -> None:
    with _cache_lock:
        _cache.clear()
        _key_locks.clear()


def _cached(ttl: int):
    """Share a successful result per (method, args); one Yahoo call per miss."""

    def decorate(method):
        @wraps(method)
        def wrapper(self, symbol, *args, **kwargs):
            key = (method.__name__, str(symbol).upper(), args, tuple(sorted(kwargs.items())))
            with _cache_lock:
                hit = _cache.get(key)
                if hit and hit[0] > time.monotonic():
                    return copy.deepcopy(hit[1])
                lock = _key_locks.setdefault(key, threading.Lock())
            with lock:  # concurrent misses wait for the first download
                with _cache_lock:
                    hit = _cache.get(key)
                    if hit and hit[0] > time.monotonic():
                        return copy.deepcopy(hit[1])
                value = method(self, symbol, *args, **kwargs)
                if value:
                    with _cache_lock:
                        if len(_cache) >= _CACHE_MAX:
                            now = time.monotonic()
                            for stale in [k for k, v in _cache.items() if v[0] <= now] or [
                                next(iter(_cache))
                            ]:
                                _cache.pop(stale, None)
                                _key_locks.pop(stale, None)
                        _cache[key] = (time.monotonic() + ttl, copy.deepcopy(value))
                return value

        return wrapper

    return decorate


_QUOTE_EXECUTOR = ThreadPoolExecutor(max_workers=6, thread_name_prefix="market-quotes")
_QUOTE_BATCH_TIMEOUT = 12
_HISTORY_RATE_LIMIT_COOLDOWN = 60
_FUND_HOLDINGS_TTL = timedelta(hours=6)
_FUND_HOLDINGS_CACHE: Dict[str, tuple] = {}


def _safe_float(value, default: float = 0.0) -> float:
    """Convert a value to float, handling NaN/Inf/None from pandas."""
    if value is None:
        return default
    try:
        f = float(value)
        return default if math.isnan(f) or math.isinf(f) else round(f, 6)
    except (ValueError, TypeError):
        return default


def _safe_int(value, default: int = 0) -> int:
    """Convert a value to int, handling NaN/Inf/None from pandas."""
    if value is None:
        return default
    try:
        f = float(value)
        return default if math.isnan(f) or math.isinf(f) else int(f)
    except (ValueError, TypeError):
        return default


def _optional_number(value, digits: int) -> Optional[float]:
    """Finite float rounded to `digits`, or None when the source bar has no price."""
    if value is None:
        return None
    try:
        number = float(value)
    except (ValueError, TypeError):
        return None
    if not math.isfinite(number):
        return None
    return round(number, digits)


def _optional_volume(value) -> Optional[int]:
    number = _optional_number(value, 0)
    if not number:
        return None
    return int(number)


def _financial_number(value):
    """Keep source precision and zeroes; represent pandas gaps as JSON null."""
    if value is None or pd.isna(value):
        return None
    if hasattr(value, "item"):
        value = value.item()
    return value if isinstance(value, (int, float)) and math.isfinite(value) else None


def _statement_rows(df) -> List[Dict[str, Any]]:
    if df is None or df.empty:
        return []
    return [
        {
            "period": col.isoformat() if hasattr(col, "isoformat") else str(col),
            **{str(idx): _financial_number(df.loc[idx, col]) for idx in df.index},
        }
        for col in df.columns
    ]


def _history_point(row) -> Dict[str, Any]:
    """One OHLCV bar. Incomplete sessions from Yahoo use NaN prices; those stay null."""
    date_val = row.get("Date") or row.get("Datetime")
    return {
        "date": date_val.isoformat() if hasattr(date_val, "isoformat") else str(date_val),
        "open": _optional_number(row.get("Open"), 2),
        "high": _optional_number(row.get("High"), 2),
        "low": _optional_number(row.get("Low"), 2),
        "close": _optional_number(row.get("Close"), 2),
        "volume": _optional_volume(row.get("Volume")),
        "dividends": _optional_number(row.get("Dividends"), 4) or 0.0,
        "stock_splits": _optional_number(row.get("Stock Splits"), 4) or 0.0,
        "source": "Alpaca / Blue Ocean ATS" if row.get("Source") == "boats" else None,
        "session": "overnight" if row.get("Source") == "boats" else None,
    }


_INTRADAY_INTERVALS = {"1m", "2m", "5m", "15m", "30m", "60m", "90m", "1h"}

# A minute bar this many times the day's typical regular-session minute is a candidate glitch.
_CUMULATIVE_VOLUME_RATIO = 50


def _drop_cumulative_volume(df):
    """
    Yahoo's intraday feed sometimes reports the day's running volume total on a single bar
    (NVDA 2026-11-23 1m: 512M … 616M on scattered minutes, against ~0.7M per minute). One such
    bar flattens every other volume bar and inflates any sum. The true minute volume can't be
    recovered (the total doesn't match the bars before it), so the bar's volume becomes unknown.
    A bar is treated as a running total only when it is both far above the day's typical
    regular-session bar and at least the day's volume so far — real spikes such as the opening
    print or the closing auction are a small fraction of the day, so they stay.
    """
    if df.empty or "Volume" not in df:
        return df
    volume = df["Volume"].astype("float64")
    cleaned = volume.copy()
    index = df.index
    minutes = index.hour * 60 + index.minute
    regular = (minutes >= 570) & (minutes < 960)
    for day in pd.unique(index.date):
        in_day = index.date == day
        day_volume = volume[in_day]
        typical = day_volume[regular[in_day] & (day_volume > 0)].median()
        if pd.isna(typical):
            typical = day_volume[day_volume > 0].median()
        if pd.isna(typical) or typical <= 0:
            continue
        running = 0.0
        for stamp, value in day_volume.items():
            if pd.isna(value):
                continue
            if value >= _CUMULATIVE_VOLUME_RATIO * typical and running > 0 and value >= running:
                cleaned[stamp] = float("nan")
                continue
            running += value
    if cleaned.isna().sum() == volume.isna().sum():
        return df
    df = df.copy()
    df["Volume"] = cleaned
    return df


def _sum_known(values):
    """A merged bar's volume is unknown when any of its source bars' volume is unknown."""
    return values.sum() if values.notna().all() else float("nan")


def _group_session_bars(df, size: int):
    """
    Merge consecutive hourly bars into `size`-hour bars without crossing sessions,
    e.g. 09:30–13:30 and 13:30–16:00 for a regular US session.
    """
    session = df.index.date
    keys = [session]
    if str(df.index.tz) == "America/New_York" and "Source" in df:
        minutes = df.index.hour * 60 + df.index.minute
        phase = [
            "overnight"
            if source == "boats"
            else "pre"
            if minute + 60 <= 570
            else "post"
            if minute >= 960
            else "regular"
            for minute, source in zip(minutes, df["Source"])
        ]
        keys.append(phase)
    bucket = df.groupby(keys).cumcount() // size
    keys.append(bucket.values)
    grouped = df.groupby(keys, sort=True)
    merged = grouped.agg(
        {
            "Open": "first",
            "High": "max",
            "Low": "min",
            "Close": "last",
            "Volume": _sum_known,
            **({"Source": "first"} if "Source" in df else {}),
            **({"Dividends": "sum"} if "Dividends" in df else {}),
            **({"Stock Splits": "sum"} if "Stock Splits" in df else {}),
        }
    )
    merged.index = pd.DatetimeIndex([frame.index[0] for _, frame in grouped], name="Datetime")
    return merged


def _latest_us_session(df, interval):
    """Keep the latest cash session, its preceding night and all subsequent prints."""
    index = df.index
    minutes = index.hour * 60 + index.minute
    duration = 60 if interval == "1h" else int(interval[:-1])
    regular = index[(minutes + duration > 570) & (minutes < 960) & df["Close"].notna()]
    if len(regular) == 0:
        return df
    session_day = regular[-1].normalize()
    night_open = (session_day - pd.DateOffset(days=1)).replace(hour=20)
    previous = regular[regular < session_day]
    visible = df[index >= night_open]
    if len(previous):
        return pd.concat([df.loc[[previous[-1]]], visible])
    return visible


# Yahoo dropped the 1d and 5d ranges for futures (2026-12): it answers them without any bars,
# while the same bars still come back inside a one-month request. 1m bars do not reach a month.
_FUTURES_SHORT_PERIODS = {"1d": 1, "5d": 5}
_FUTURES_INTERVALS = _INTRADAY_INTERVALS - {"1m"}


def _last_weekdays(df, days: int):
    """Bars from the last `days` weekdays. Sunday evening's reopening is kept but not counted."""
    dates = pd.Index(df.index.date)
    weekdays = [day for day in dates.unique() if day.weekday() < 5]
    return df[dates >= weekdays[-days:][0]] if weekdays else df


def _parse_option_row(row) -> Dict[str, Any]:
    """Parse a single options row from a pandas DataFrame with NaN safety."""
    return {
        "contract_symbol": row.get("contractSymbol") or "",
        "strike": _safe_float(row.get("strike")),
        "last_price": _safe_float(row.get("lastPrice")),
        "bid": _safe_float(row.get("bid")),
        "ask": _safe_float(row.get("ask")),
        "change": _safe_float(row.get("change")),
        "percent_change": _safe_float(row.get("percentChange")),
        "volume": _safe_int(row.get("volume")),
        "open_interest": _safe_int(row.get("openInterest")),
        "implied_volatility": _safe_float(row.get("impliedVolatility")),
        "in_the_money": bool(row.get("inTheMoney", False)),
    }


class HistoryRateLimited(Exception):
    def __init__(self, retry_after: int):
        super().__init__("Yahoo Finance history is temporarily rate limited")
        self.retry_after = retry_after


def report_session(at: datetime) -> Optional[str]:
    """Whether a report's New York time is before the open or after the close, else None."""
    if at.hour * 60 + at.minute < 9 * 60 + 30:
        return "pre"
    return "post" if at.hour >= 16 else None


class YFinanceService:
    """YFinance 数据服务"""

    def __init__(self):
        self._history_retry_at = 0.0
        self._history_rate_limit_lock = threading.Lock()

    def get_ticker(self, symbol: str) -> yf.Ticker:
        """获取股票 Ticker 对象"""
        return yf.Ticker(symbol.upper())

    @_cached(INFO_TTL)
    def get_info(self, symbol: str) -> Dict[str, Any]:
        """Yahoo `info` metadata, shared by quote, financials, analyst and overview."""
        return self.get_ticker(symbol).info or {}

    def get_news(self, symbol: str, limit: int = 8) -> List[Dict[str, Any]]:
        """Return source-linked stock news in a stable shape for the stock page."""
        symbol = symbol.upper()
        failures = []
        for source, fetch in (
            ("ticker", lambda: self.get_ticker(symbol).get_news(count=limit)),
            (
                "search",
                lambda: yf.Search(symbol, news_count=limit, include_research=False, timeout=4).news,
            ),
            ("rss", lambda: self._get_news_rss(symbol)),
        ):
            try:
                articles = fetch()
                if not isinstance(articles, list):
                    raise ValueError("Invalid news response")
                news = self._normalize_news(articles, symbol, limit)
            except Exception as error:
                failures.append(error)
                logging.getLogger(__name__).warning(
                    "Stock news %s failed for %s: %s", source, symbol, type(error).__name__
                )
                continue
            logging.getLogger(__name__).info(
                "Stock news %s for %s: %d raw, %d usable", source, symbol, len(articles), len(news)
            )
            if news:
                return news
        if failures:
            raise RuntimeError("Stock news sources unavailable") from failures[-1]
        return []

    @staticmethod
    def _get_news_rss(symbol: str) -> List[Dict[str, Any]]:
        """Yahoo's public symbol feed, independent of its ticker/search JSON APIs."""
        with httpx.Client(timeout=4, follow_redirects=True) as client:
            response = client.get(
                "https://feeds.finance.yahoo.com/rss/2.0/headline",
                params={"s": symbol, "region": "US", "lang": "en-US"},
            )
            response.raise_for_status()
        payload = response.content
        if (
            len(payload) > 1_000_000
            or b"<!DOCTYPE" in payload.upper()
            or b"<!ENTITY" in payload.upper()
        ):
            raise ValueError("Invalid news feed")
        root = ElementTree.fromstring(payload.decode("utf-8-sig"))
        channel = root.find("channel")
        if root.tag != "rss" or channel is None:
            raise ValueError("Invalid news feed")
        articles = []
        for item in channel.findall("item")[:50]:
            published = None
            try:
                published = int(parsedate_to_datetime(item.findtext("pubDate") or "").timestamp())
            except (ValueError, TypeError, OverflowError):
                pass
            articles.append(
                {
                    "uuid": item.findtext("guid"),
                    "title": item.findtext("title"),
                    "link": item.findtext("link"),
                    "providerPublishTime": published,
                    "publisher": item.findtext("source"),
                }
            )
        return articles

    @staticmethod
    def _normalize_news(articles: list, symbol: str, limit: int) -> List[Dict[str, Any]]:
        # Alphabet's share classes refer to the same company's news.
        aliases = {"GOOG", "GOOGL"} if symbol in {"GOOG", "GOOGL"} else {symbol}
        seen = set()
        news: List[Dict[str, Any]] = []
        for article in articles:
            if not isinstance(article, dict):
                continue
            content = article.get("content") or article
            if not isinstance(content, dict):
                continue
            related = content.get("relatedTickers") or article.get("relatedTickers") or []
            related = {
                str(item.get("symbol", "") if isinstance(item, dict) else item).upper()
                for item in related
            }
            if related and not aliases.intersection(related):
                continue
            links = (
                content.get("canonicalUrl"),
                content.get("clickThroughUrl"),
                content.get("link"),
            )
            candidates = [
                value.get("url", "") if isinstance(value, dict) else value for value in links
            ]
            link = next(
                (
                    value
                    for value in candidates
                    if isinstance(value, str) and value.startswith(("https://", "http://"))
                ),
                None,
            )
            if not link or link in seen:
                continue
            try:
                if not urlsplit(link).hostname:
                    continue
            except ValueError:
                continue
            title = content.get("title")
            if not isinstance(title, str) or not title.strip():
                continue
            provider = content.get("provider") or content.get("publisher") or {}
            publisher = provider.get("displayName") if isinstance(provider, dict) else provider
            published = content.get("pubDate") or content.get("providerPublishTime")
            publish_time = None
            if isinstance(published, (int, float)):
                publish_time = int(published)
            elif isinstance(published, str):
                try:
                    publish_time = int(
                        datetime.fromisoformat(published.replace("Z", "+00:00")).timestamp()
                    )
                except ValueError:
                    pass
            seen.add(link)
            news.append(
                {
                    "uuid": str(article.get("id") or article.get("uuid") or link),
                    "title": title.strip(),
                    "summary": content.get("summary")
                    if isinstance(content.get("summary"), str)
                    else None,
                    "publisher": publisher if isinstance(publisher, str) else None,
                    "link": link,
                    "publish_time": publish_time,
                    "type": content.get("contentType") or article.get("type"),
                    "related_tickers": [symbol.upper()],
                }
            )
        return sorted(news, key=lambda item: item["publish_time"] or 0, reverse=True)[:limit]

    # ============================================================
    # 市场行情数据
    # ============================================================

    def get_quote(self, symbol: str) -> Dict[str, Any]:
        """
        获取实时报价信息
        包含: 当前价格、涨跌幅、成交量、市值等
        """
        ticker = self.get_ticker(symbol)
        # Detail metadata can fail independently of price history (notably indices).
        # Keep the fast-info fallback reachable when Yahoo's info endpoint fails.
        try:
            info = self.get_info(symbol)
        except Exception:
            info = {}

        regular_price = info.get("regularMarketPrice")
        current_price = regular_price or info.get("currentPrice")
        previous_close = info.get("regularMarketPreviousClose") or info.get("previousClose")

        if not current_price or not previous_close:
            try:
                fi = ticker.fast_info
                current_price = (
                    current_price
                    or getattr(fi, "last_price", None)
                    or getattr(fi, "lastPrice", None)
                )
                previous_close = (
                    previous_close
                    or getattr(fi, "previous_close", None)
                    or getattr(fi, "previousClose", None)
                )
            except Exception:
                pass

        # Compute both from the same price/baseline; metadata fields may be from
        # different observations, especially when fast_info supplies a fallback.
        change = info.get("regularMarketChange")
        change_percent = info.get("regularMarketChangePercent")
        if current_price and previous_close:
            change = round(current_price - previous_close, 4)
            change_percent = round(((current_price - previous_close) / previous_close) * 100, 4)

        pre_market_price = info.get("preMarketPrice")
        pre_market_time = info.get("preMarketTime")
        pre_market_change = info.get("preMarketChange")
        pre_market_change_percent = info.get("preMarketChangePercent")
        post_market_price = info.get("postMarketPrice")
        post_market_time = info.get("postMarketTime")
        post_market_change = info.get("postMarketChange")
        post_market_change_percent = info.get("postMarketChangePercent")
        market_state = info.get("marketState")

        overnight_price, overnight_time, overnight_delay = self._overnight_quote(symbol, info)

        return {
            "symbol": symbol.upper(),
            "name": info.get("shortName") or info.get("longName"),
            "exchange": info.get("exchange"),
            "currency": info.get("currency"),
            "quote_type": info.get("quoteType"),
            # 价格信息
            "current_price": current_price,
            "previous_close": previous_close,
            "open": info.get("open") or info.get("regularMarketOpen"),
            "day_high": info.get("dayHigh") or info.get("regularMarketDayHigh"),
            "day_low": info.get("dayLow") or info.get("regularMarketDayLow"),
            "fifty_two_week_high": info.get("fiftyTwoWeekHigh"),
            "fifty_two_week_low": info.get("fiftyTwoWeekLow"),
            # 涨跌
            "change": change,
            "change_percent": change_percent,
            # 成交量
            "volume": info.get("volume") or info.get("regularMarketVolume"),
            "avg_volume": info.get("averageVolume"),
            "avg_volume_10day": info.get("averageVolume10days"),
            # 市值
            "market_cap": info.get("marketCap"),
            # 时间
            "market_time": info.get("regularMarketTime") if regular_price else None,
            "market_state": market_state,
            "quote_source": "Yahoo Finance",
            "exchange_timezone_name": info.get("exchangeTimezoneName"),
            "pre_market_price": pre_market_price,
            "pre_market_time": pre_market_time,
            "pre_market_change": pre_market_change,
            "pre_market_change_percent": pre_market_change_percent,
            "post_market_price": post_market_price,
            "post_market_time": post_market_time,
            "post_market_change": post_market_change,
            "post_market_change_percent": post_market_change_percent,
            "overnight_market_price": overnight_price,
            "overnight_market_time": overnight_time,
            "overnight_market_source": "Alpaca / Blue Ocean ATS" if overnight_time else None,
            "overnight_market_delay_minutes": overnight_delay,
        }

    def get_history(
        self,
        symbol: str,
        period: str = "1mo",
        interval: str = "1d",
        start: Optional[str] = None,
        end: Optional[str] = None,
        prepost: bool = False,
    ) -> List[Dict[str, Any]]:
        """
        获取历史行情数据（prepost=True 时日内 K 线包含盘前盘后）

        Args:
            symbol: 股票代码
            period: 时间范围 (1d, 5d, 1mo, 3mo, 6mo, 1y, 2y, 5y, 10y, ytd, max)
            interval: K线间隔 (1m, 2m, 5m, 15m, 30m, 60m, 90m, 1h, 1d, 5d, 1wk, 1mo, 3mo)
            start: 开始日期 (YYYY-MM-DD)
            end: 结束日期 (YYYY-MM-DD)

        Returns:
            历史价格数据列表
        """
        with self._history_rate_limit_lock:
            remaining = self._history_retry_at - time.monotonic()
        if remaining > 0:
            raise HistoryRateLimited(math.ceil(remaining))

        source_interval = "60m" if interval == "4h" else interval
        # Ask for enough Yahoo history to retain the prior cash close after midnight.
        latest_session = (
            prepost
            and period == "1d"
            and not (start and end)
            and (source_interval in overnight.INTERVALS)
            and overnight.is_us_symbol(symbol)
        )
        futures_days = (
            _FUTURES_SHORT_PERIODS.get(period)
            if symbol.upper().endswith("=F")
            and source_interval in _FUTURES_INTERVALS
            and not (start and end)
            else None
        )
        yahoo_period = "1mo" if futures_days else "5d" if latest_session else period

        window = {"start": start, "end": end} if start and end else {"period": yahoo_period}
        try:
            df = self.get_ticker(symbol).history(
                **window, interval=source_interval, auto_adjust=False, prepost=prepost
            )
        except YFRateLimitError as error:
            with self._history_rate_limit_lock:
                self._history_retry_at = time.monotonic() + _HISTORY_RATE_LIMIT_COOLDOWN
            raise HistoryRateLimited(_HISTORY_RATE_LIMIT_COOLDOWN) from error

        if futures_days and not df.empty:
            df = _last_weekdays(df, futures_days)

        if not df.empty and source_interval in _INTRADAY_INTERVALS:
            df = _drop_cumulative_volume(df)

        if (
            prepost
            and source_interval in overnight.INTERVALS
            and (df.empty or str(df.index.tz) == "America/New_York")
        ):
            night = self._overnight_bars(symbol, period, source_interval, start, end)
            if night:
                night_frame = pd.DataFrame.from_records(night).set_index("Datetime")
                if source_interval == "90m":
                    night_frame = (
                        night_frame.resample("90min", offset="20h")
                        .agg(
                            {
                                "Open": "first",
                                "High": "max",
                                "Low": "min",
                                "Close": "last",
                                "Volume": "sum",
                                "Source": "first",
                            }
                        )
                        .dropna(subset=["Close"])
                    )
                if not df.empty:
                    first_day = df.index.min().normalize()
                    earliest = (first_day - pd.DateOffset(days=1)).replace(hour=20)
                    night_frame = night_frame[night_frame.index >= earliest]
                df = pd.concat([df, night_frame] if not df.empty else [night_frame]).sort_index(
                    kind="stable"
                )
                df = df[~df.index.duplicated(keep="last")].rename_axis("Datetime")

        if df.empty:
            return []

        if latest_session:
            if str(df.index.tz) == "America/New_York":
                df = _latest_us_session(df, source_interval)
            else:
                df = df[df.index.date == df.index[-1].date()]
        if interval == "4h":
            df = _group_session_bars(df, 4).sort_index()

        return [_history_point(row) for _, row in df.reset_index().iterrows()]

    def _overnight_quote(self, symbol: str, info: dict):
        if info.get("exchangeTimezoneName") != "America/New_York":
            return None, None, None
        return self._latest_overnight_trade(symbol) or (None, None, None)

    @_cached(15)
    def _latest_overnight_trade(self, symbol: str):
        return overnight.latest_trade(symbol)

    @_cached(45)
    def _overnight_bars(self, symbol: str, period: str, interval: str, start, end):
        # Cache a serializable collection; the shared cache checks truthiness.
        return overnight.history(symbol, period, interval, start, end)

    def get_intraday(
        self, symbol: str, interval: str = "5m", prepost: bool = True
    ) -> List[Dict[str, Any]]:
        """
        获取日内行情数据

        Args:
            symbol: 股票代码
            interval: K线间隔 (1m, 2m, 5m, 15m, 30m, 60m, 90m, 1h)
            prepost: 是否包含盘前盘后数据

        Returns:
            日内价格数据列表
        """
        return self.get_history(symbol, period="1d", interval=interval, prepost=prepost)

    # ============================================================
    # 基本面数据
    # ============================================================

    @_cached(STATEMENT_TTL)
    def get_company_info(self, symbol: str) -> Dict[str, Any]:
        """
        获取公司基本信息
        """
        info = self.get_info(symbol)

        return {
            "symbol": symbol.upper(),
            "name": info.get("shortName") or info.get("longName"),
            "long_name": info.get("longName"),
            "sector": info.get("sector"),
            "industry": info.get("industry"),
            "country": info.get("country"),
            "city": info.get("city"),
            "state": info.get("state"),
            "address": info.get("address1"),
            "zip": info.get("zip"),
            "phone": info.get("phone"),
            "website": info.get("website"),
            "employees": info.get("fullTimeEmployees"),
            "business_summary": info.get("longBusinessSummary"),
            "logo_url": info.get("logo_url"),
        }

    def get_fund_holdings(self, symbol: str) -> Dict[str, Any]:
        """ETF top holdings by weight; filings change slowly, so results are kept for hours."""
        key = symbol.upper()
        saved = _FUND_HOLDINGS_CACHE.get(key)
        if saved and datetime.now() - saved[0] < _FUND_HOLDINGS_TTL:
            return saved[1]
        frame = self.get_ticker(key).funds_data.top_holdings
        holdings = []
        if frame is not None and not frame.empty:
            for index, row in frame.iterrows():
                weight = _optional_number(row.get("Holding Percent"), 6)
                ticker = (
                    str(index).strip().upper() if index is not None and not pd.isna(index) else ""
                )
                name = row.get("Name")
                if weight is None or weight <= 0 or not (ticker or name):
                    continue
                holdings.append(
                    {
                        "symbol": ticker or None,
                        "name": str(name).strip()
                        if isinstance(name, str) and name.strip()
                        else None,
                        "weight": weight,
                    }
                )
        holdings.sort(key=lambda item: item["weight"], reverse=True)
        data = {"symbol": key, "holdings": holdings}
        if holdings:
            _FUND_HOLDINGS_CACHE[key] = (datetime.now(), data)
        return data

    def get_financials(self, symbol: str) -> Dict[str, Any]:
        """
        获取财务数据概览
        包含: 收入、利润、资产负债等关键指标
        """
        info = self.get_info(symbol)
        multiples = consistent_multiples(self, symbol, info)

        return {
            "symbol": symbol.upper(),
            "financial_currency": info.get("financialCurrency"),
            # 估值指标
            "pe_ratio": info.get("trailingPE"),
            "forward_pe": info.get("forwardPE"),
            "peg_ratio": info.get("pegRatio"),
            "price_to_book": multiples["price_to_book"],
            "price_to_sales": multiples["price_to_sales"],
            "enterprise_value": multiples["enterprise_value"],
            "ev_to_revenue": multiples["ev_to_revenue"],
            "ev_to_ebitda": multiples["ev_to_ebitda"],
            # 盈利指标
            "profit_margins": info.get("profitMargins"),
            "operating_margins": info.get("operatingMargins"),
            "gross_margins": info.get("grossMargins"),
            "ebitda_margins": info.get("ebitdaMargins"),
            "return_on_assets": info.get("returnOnAssets"),
            "return_on_equity": info.get("returnOnEquity"),
            # 收入与利润
            "total_revenue": info.get("totalRevenue"),
            "revenue_per_share": info.get("revenuePerShare"),
            "revenue_growth": info.get("revenueGrowth"),
            "earnings_growth": info.get("earningsGrowth"),
            "quarterly_earnings_growth": info.get("earningsQuarterlyGrowth"),
            "quarterly_revenue_growth": info.get("revenueQuarterlyGrowth"),
            "gross_profits": info.get("grossProfits"),
            "ebitda": info.get("ebitda"),
            "net_income": info.get("netIncomeToCommon"),
            # 每股数据
            "eps_trailing": info.get("trailingEps"),
            "eps_forward": info.get("forwardEps"),
            "book_value": info.get("bookValue"),
            # 资产负债
            "total_cash": info.get("totalCash"),
            "total_cash_per_share": info.get("totalCashPerShare"),
            "total_debt": info.get("totalDebt"),
            "debt_to_equity": info.get("debtToEquity"),
            "current_ratio": info.get("currentRatio"),
            "quick_ratio": info.get("quickRatio"),
            # 现金流
            "free_cash_flow": info.get("freeCashflow"),
            "operating_cash_flow": info.get("operatingCashflow"),
        }

    @_cached(STATEMENT_TTL)
    def get_income_statement(self, symbol: str, quarterly: bool = False) -> List[Dict[str, Any]]:
        """
        获取利润表
        """
        ticker = self.get_ticker(symbol)

        if quarterly:
            df = ticker.quarterly_income_stmt
        else:
            df = ticker.income_stmt

        return _statement_rows(df)

    @_cached(STATEMENT_TTL)
    def get_balance_sheet(self, symbol: str, quarterly: bool = False) -> List[Dict[str, Any]]:
        """
        获取资产负债表
        """
        ticker = self.get_ticker(symbol)

        if quarterly:
            df = ticker.quarterly_balance_sheet
        else:
            df = ticker.balance_sheet

        return _statement_rows(df)

    @_cached(STATEMENT_TTL)
    def get_cash_flow(self, symbol: str, quarterly: bool = False) -> List[Dict[str, Any]]:
        """
        获取现金流量表
        """
        ticker = self.get_ticker(symbol)

        if quarterly:
            df = ticker.quarterly_cashflow
        else:
            df = ticker.cashflow

        return _statement_rows(df)

    @_cached(SLOW_TTL)
    def get_dividends(self, symbol: str) -> Dict[str, Any]:
        """
        获取股息信息
        """
        ticker = self.get_ticker(symbol)
        info = self.get_info(symbol)

        # 获取历史股息
        dividends = ticker.dividends
        dividend_history = []
        if not dividends.empty:
            for date, amount in dividends.items():
                dividend_history.append(
                    {
                        "date": date.isoformat() if hasattr(date, "isoformat") else str(date),
                        "amount": round(float(amount), 4),
                    }
                )

        return {
            "symbol": symbol.upper(),
            "dividend_rate": info.get("dividendRate"),
            "dividend_yield": info.get("dividendYield"),
            "trailing_annual_dividend_rate": info.get("trailingAnnualDividendRate"),
            "trailing_annual_dividend_yield": info.get("trailingAnnualDividendYield"),
            "five_year_avg_dividend_yield": info.get("fiveYearAvgDividendYield"),
            "payout_ratio": info.get("payoutRatio"),
            "ex_dividend_date": info.get("exDividendDate"),
            "last_dividend_date": info.get("lastDividendDate"),
            "last_dividend_value": info.get("lastDividendValue"),
            "history": dividend_history[-20:],  # 最近20次股息
        }

    # ============================================================
    # 交易与持仓数据
    # ============================================================

    def get_options(self, symbol: str) -> Dict[str, Any]:
        """
        获取期权数据
        """
        ticker = self.get_ticker(symbol)

        # 获取到期日列表
        try:
            expirations = ticker.options
        except Exception:
            return {
                "symbol": symbol.upper(),
                "expirations": [],
                "options_chain": None,
                "error": "No options data available",
            }

        if not expirations:
            return {
                "symbol": symbol.upper(),
                "expirations": [],
                "options_chain": None,
            }

        # 获取最近到期日的期权链
        nearest_exp = expirations[0]
        opt = ticker.option_chain(nearest_exp)

        calls = []
        if not opt.calls.empty:
            for _, row in opt.calls.iterrows():
                calls.append(_parse_option_row(row))

        puts = []
        if not opt.puts.empty:
            for _, row in opt.puts.iterrows():
                puts.append(_parse_option_row(row))

        return {
            "symbol": symbol.upper(),
            "expirations": list(expirations),
            "options_chain": {
                "expiration": nearest_exp,
                "calls": calls,
                "puts": puts,
            },
        }

    def get_options_chain(self, symbol: str, expiration: str) -> Dict[str, Any]:
        """
        获取指定到期日的期权链
        """
        ticker = self.get_ticker(symbol)

        try:
            opt = ticker.option_chain(expiration)
        except Exception as e:
            return {
                "symbol": symbol.upper(),
                "expiration": expiration,
                "error": str(e),
            }

        calls = []
        if not opt.calls.empty:
            for _, row in opt.calls.iterrows():
                calls.append(_parse_option_row(row))

        puts = []
        if not opt.puts.empty:
            for _, row in opt.puts.iterrows():
                puts.append(_parse_option_row(row))

        return {
            "symbol": symbol.upper(),
            "expiration": expiration,
            "calls": calls,
            "puts": puts,
        }

    # ============================================================
    # 分析师与新闻
    # ============================================================

    @_cached(SLOW_TTL)
    def get_analyst_recommendations(self, symbol: str) -> Dict[str, Any]:
        """
        获取分析师评级和目标价格
        """
        ticker = self.get_ticker(symbol)
        info = self.get_info(symbol)

        # 获取推荐历史
        recommendations = []
        try:
            rec_df = ticker.recommendations
            if rec_df is not None and not rec_df.empty:
                rec_df = rec_df.tail(30)  # 最近30条
                for idx, row in rec_df.iterrows():
                    recommendations.append(
                        {
                            "date": idx.isoformat() if hasattr(idx, "isoformat") else str(idx),
                            "firm": row.get("Firm"),
                            "to_grade": row.get("To Grade"),
                            "from_grade": row.get("From Grade"),
                            "action": row.get("Action"),
                        }
                    )
        except Exception:
            pass

        # 获取评级摘要
        recommendations_summary = []
        try:
            sum_df = ticker.recommendations_summary
            if sum_df is not None and not sum_df.empty:
                for idx, row in sum_df.iterrows():
                    recommendations_summary.append(
                        {
                            "period": row.get("period") or str(idx),
                            "strong_buy": row.get("strongBuy"),
                            "buy": row.get("buy"),
                            "hold": row.get("hold"),
                            "sell": row.get("sell"),
                            "strong_sell": row.get("strongSell"),
                        }
                    )
        except Exception:
            pass

        return {
            "symbol": symbol.upper(),
            "recommendation_key": info.get("recommendationKey"),
            "recommendation_mean": info.get("recommendationMean"),
            "number_of_analyst_opinions": info.get("numberOfAnalystOpinions"),
            "target_mean_price": info.get("targetMeanPrice"),
            "target_high_price": info.get("targetHighPrice"),
            "target_low_price": info.get("targetLowPrice"),
            "target_median_price": info.get("targetMedianPrice"),
            "current_price": info.get("currentPrice"),
            "recommendations": recommendations,
            "recommendations_summary": recommendations_summary,
        }

    @_cached(SLOW_TTL)
    def get_earnings(self, symbol: str) -> Dict[str, Any]:
        """
        获取盈利信息和预期
        """
        ticker = self.get_ticker(symbol)
        info = self.get_info(symbol)

        # 历史盈利
        earnings_history = []
        try:
            earnings_df = ticker.earnings_history
            if earnings_df is not None and not earnings_df.empty:
                for idx, row in earnings_df.iterrows():
                    eps_actual = row.get("epsActual")
                    eps_estimate = row.get("epsEstimate")
                    quarter = row.get("quarter", idx)
                    earnings_history.append(
                        {
                            "quarter": None
                            if pd.isna(quarter)
                            else quarter.isoformat()
                            if hasattr(quarter, "isoformat")
                            else str(quarter),
                            "eps_actual": _financial_number(eps_actual),
                            "eps_estimate": _financial_number(eps_estimate),
                            "surprise_percent": _financial_number(row.get("surprisePercent")),
                        }
                    )
        except Exception:
            pass

        # 盈利预期
        earnings_dates = []
        try:
            dates_df = ticker.earnings_dates
            if dates_df is not None and not dates_df.empty:
                for idx, row in dates_df.head(8).iterrows():
                    earnings_dates.append(
                        {
                            "date": idx.isoformat() if hasattr(idx, "isoformat") else str(idx),
                            "eps_estimate": _financial_number(row.get("EPS Estimate")),
                            "reported_eps": _financial_number(row.get("Reported EPS")),
                            "surprise_percent": _financial_number(row.get("Surprise(%)")),
                        }
                    )
        except Exception:
            pass

        return {
            "symbol": symbol.upper(),
            "earnings_date": info.get("earningsDate"),
            "earnings_quarterly_growth": _financial_number(info.get("earningsQuarterlyGrowth")),
            "revenue_quarterly_growth": _financial_number(info.get("revenueQuarterlyGrowth")),
            "earnings_history": earnings_history,
            "earnings_dates": earnings_dates,
        }

    @_cached(SLOW_TTL)
    def get_report_dates(self, symbol: str) -> List[Dict[str, Any]]:
        """Past and scheduled earnings reports, oldest first; EPS is split-adjusted by Yahoo.

        Empty for funds and indexes. Raises when Yahoo cannot be read.
        """
        df = self.get_ticker(symbol).get_earnings_dates(limit=100)
        if df is None or df.empty:
            return []
        reports = {
            at.date().isoformat(): {
                "date": at.date().isoformat(),
                "session": report_session(at),
                "eps_estimate": _financial_number(row.get("EPS Estimate")),
                "reported_eps": _financial_number(row.get("Reported EPS")),
                "surprise_percent": _financial_number(row.get("Surprise(%)")),
            }
            for at, row in df.iterrows()
            if not pd.isna(at)
        }
        return [reports[date] for date in sorted(reports)]

    @_cached(SLOW_TTL)
    def get_rating_changes(self, symbol: str) -> List[Dict[str, Any]]:
        """Analyst upgrades and downgrades, oldest first, dated in New York.

        Reiterations and target-only updates are left out, as are price targets: Yahoo does not
        adjust old ones for splits. Raises when Yahoo cannot be read.
        """
        try:
            df = self.get_ticker(symbol).upgrades_downgrades
        except YFDataException as error:
            if "No upgrade/downgrade history" in str(error):  # Yahoo answered: there is none
                return []
            raise
        if df is None or df.empty:
            return []
        changes = []
        for at, row in df.sort_index().iterrows():
            firm, action = row.get("Firm"), row.get("Action")
            if pd.isna(at) or action not in ("up", "down") or not isinstance(firm, str) or not firm:
                continue
            changes.append(
                {
                    "date": at.tz_localize("UTC").tz_convert("America/New_York").date().isoformat(),
                    "action": action,
                    "firm": firm,
                    "from_grade": row.get("FromGrade") or None,
                    "to_grade": row.get("ToGrade") or None,
                }
            )
        return changes

    # ============================================================
    # 批量操作
    # ============================================================

    def get_multiple_quotes(self, symbols: List[str]) -> Dict[str, Dict[str, Any]]:
        """
        批量获取多个股票的报价
        """
        symbols = list(
            dict.fromkeys(symbol.strip().upper() for symbol in symbols if symbol.strip())
        )
        futures = {symbol: _QUOTE_EXECUTOR.submit(self.get_quote, symbol) for symbol in symbols}
        done, _ = wait(futures.values(), timeout=_QUOTE_BATCH_TIMEOUT)
        result = {}
        for symbol, future in futures.items():
            if future not in done:
                future.cancel()
                result[symbol] = {"error": "Quote timed out"}
                continue
            try:
                result[symbol] = future.result()
            except Exception as error:
                result[symbol] = {"error": str(error)}
        return result

    def download_data(
        self,
        symbols: List[str],
        period: str = "1mo",
        interval: str = "1d",
    ) -> Dict[str, List[Dict[str, Any]]]:
        """
        批量下载多个股票的历史数据
        """
        result = {}
        for symbol in symbols:
            try:
                result[symbol.upper()] = self.get_history(symbol, period=period, interval=interval)
            except Exception:
                result[symbol.upper()] = []
        return result


# 创建全局服务实例
_yfinance_service: Optional[YFinanceService] = None


def get_yfinance_service() -> YFinanceService:
    """获取 YFinance 服务单例"""
    global _yfinance_service
    if _yfinance_service is None:
        _yfinance_service = YFinanceService()
    return _yfinance_service
