"""Valuation multiples that stay comparable across currencies and share classes.

Yahoo's own cross-currency ratios divide a USD market value by CNY / TWD / EUR statements,
and its enterprise value mixes the two (or drops a share class). Those figures are rebuilt
here from the market cap and the statement totals. Nothing is guessed: a missing input
gives None.
"""

import logging
import re
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.services.yfinance.overview_metrics import number, ordered, ratio

logger = logging.getLogger(__name__)

MAX_SYMBOLS = 60
BATCH_TIMEOUT = 20
_EXECUTOR = ThreadPoolExecutor(max_workers=6, thread_name_prefix="valuation")
_SHARE_CLASS = re.compile(r"^([A-Z]{1,5})\.([A-C])$")
# Yahoo divides the B-share price by the A-share book value (BRK-B shows 0.001x).
_IMPLAUSIBLE_PRICE_TO_BOOK = 0.02

# Upper bound of "low" and of "fair"; anything above is "high". One scale for every industry.
THRESHOLDS = {
    "forward_pe": (14, 25),
    "price_to_sales": (2.5, 6),
    "price_to_book": (2.5, 10),
    "ev_to_revenue": (2.5, 5),
    "ev_to_ebitda": (10, 20),
}
# Lower bound in the quote currency, largest first.
SIZE_BANDS = (("mega", 200e9), ("large", 10e9), ("mid", 2e9), ("small", 0))


class TooManySymbolsError(ValueError):
    pass


def _statement_rate(service, info) -> Optional[float]:
    """Statement-currency units per quote-currency unit; None when the rate is unavailable."""
    quote = str(info.get("currency") or "").upper()
    reporting = str(info.get("financialCurrency") or "").upper()
    if not quote or not reporting or quote == reporting:
        return 1.0

    def per_usd(currency):
        if currency == "USD":
            return 1.0
        try:
            return number(service.get_info(f"{currency}=X").get("regularMarketPrice"))
        except Exception as error:
            logger.warning("FX rate unavailable for %s: %s", currency, type(error).__name__)
            return None

    return ratio(per_usd(reporting), per_usd(quote))


def _book_multiple(service, symbol, market_cap, rate) -> Optional[float]:
    try:
        rows = ordered(service.get_balance_sheet(symbol, quarterly=True))
    except Exception as error:
        logger.warning("Balance sheet unavailable for %s: %s", symbol, type(error).__name__)
        return None
    for row in rows:
        equity = number(row.get("Common Stock Equity"))
        if equity is not None:
            return ratio(market_cap, equity / rate, positive=False)
    return None


def consistent_multiples(service, symbol: str, info: Dict[str, Any]) -> Dict[str, Any]:
    """Price/sales, price/book and EV figures with both sides in the quote currency.

    EV = market cap + total debt - total cash. Preferred stock and minority interest are
    not included. Without debt or cash totals a same-currency Yahoo EV is kept.
    """
    market_cap = number(info.get("marketCap"))
    rate = _statement_rate(service, info)
    mixed = rate != 1.0
    price_to_book = number(info.get("priceToBook"))
    price_to_sales = number(info.get("priceToSalesTrailing12Months"))
    result = {
        "price_to_sales": None if mixed else price_to_sales,
        "price_to_book": None if mixed else price_to_book,
        "enterprise_value": None if mixed else number(info.get("enterpriseValue")),
        "ev_to_revenue": None if mixed else number(info.get("enterpriseToRevenue")),
        "ev_to_ebitda": None if mixed else number(info.get("enterpriseToEbitda")),
    }
    if not rate or not market_cap:
        return result

    def converted(key):
        value = number(info.get(key))
        return None if value is None else value / rate

    revenue, ebitda = converted("totalRevenue"), converted("ebitda")
    debt, cash = converted("totalDebt"), converted("totalCash")
    if ebitda is not None and revenue is not None and ebitda > revenue:
        ebitda = None  # one-off gains in the source (SMR: 90x its revenue), not operating profit
        result["ev_to_ebitda"] = None
    if mixed:
        result["price_to_sales"] = ratio(market_cap, revenue)
    if mixed or (price_to_book is not None and 0 <= price_to_book < _IMPLAUSIBLE_PRICE_TO_BOOK):
        result["price_to_book"] = _book_multiple(service, symbol, market_cap, rate)
    if debt is not None and cash is not None:
        ev = market_cap + debt - cash
        result.update(
            enterprise_value=round(ev),
            ev_to_revenue=ratio(ev, revenue),
            ev_to_ebitda=ratio(ev, ebitda, positive=False),
        )
    return result


def _multiple(key, value, problem=None):
    """A negative multiple is not a low price: return the reason instead of the number."""
    if problem:
        return {"value": None, "status": problem}
    if value is None:
        return {"value": None, "status": None}
    low, fair = THRESHOLDS[key]
    status = "low" if value <= low else "fair" if value <= fair else "high"
    return {"value": round(value, 4), "status": status}


def build_valuation(service, symbol: str, info: Dict[str, Any]) -> Dict[str, Any]:
    def n(key):
        return number(info.get(key))

    equity = info.get("quoteType") == "EQUITY"
    row = {
        "symbol": symbol,
        "name": info.get("shortName") or info.get("longName"),
        "quote_type": info.get("quoteType"),
        "currency": info.get("currency"),
        "price": n("regularMarketPrice"),
        "change_percent": n("regularMarketChangePercent"),
        "fifty_day_average": n("fiftyDayAverage"),
        "two_hundred_day_average": n("twoHundredDayAverage"),
        "market_cap": None,
        "size": None,
        "profit_margin": None,
        "trailing_pe": {"value": None, "status": None},
        **{key: _multiple(key, None) for key in THRESHOLDS},
    }
    if not equity:  # funds have no statements of their own
        return row

    market_cap = n("marketCap")
    multiples = consistent_multiples(service, symbol, info)
    forward_pe, trailing_pe, trailing_eps = n("forwardPE"), n("trailingPE"), n("trailingEps")
    book, ebitda, ev = multiples["price_to_book"], n("ebitda"), multiples["enterprise_value"]
    net_cash = "net_cash" if ev is not None and ev <= 0 else None
    revenue = n("totalRevenue")
    row.update(
        market_cap=market_cap,
        size=next((name for name, floor in SIZE_BANDS if market_cap >= floor), None)
        if market_cap
        else None,
        # Yahoo reports 0.0 for companies whose margin it did not compute.
        profit_margin=n("profitMargins") or None,
        trailing_pe={
            "value": trailing_pe if trailing_pe and trailing_pe > 0 else None,
            "status": "loss" if trailing_eps is not None and trailing_eps < 0 else None,
        },
        forward_pe=_multiple(
            "forward_pe", forward_pe, "loss" if forward_pe is not None and forward_pe < 0 else None
        ),
        price_to_sales=_multiple("price_to_sales", multiples["price_to_sales"]),
        price_to_book=_multiple(
            "price_to_book",
            book,
            "negative_equity" if book is not None and book < 0 else None,
        ),
        ev_to_revenue=_multiple(
            "ev_to_revenue", multiples["ev_to_revenue"], net_cash if revenue else None
        ),
        ev_to_ebitda=_multiple(
            "ev_to_ebitda",
            multiples["ev_to_ebitda"],
            "loss" if ebitda is not None and ebitda < 0 else net_cash if ebitda else None,
        ),
    )
    return row


def _load(service, symbol: str) -> Optional[Dict[str, Any]]:
    # Brokers write share classes with a dot (BRK.B); Yahoo uses a dash.
    source = _SHARE_CLASS.sub(r"\1-\2", symbol)
    info = service.get_info(source)
    # Yahoo answers dead tickers with a price of 0.0.
    if not info.get("quoteType") or not number(info.get("regularMarketPrice")):
        return None
    return {**build_valuation(service, source, info), "symbol": symbol}


def get_valuations(service, symbols: List[str]) -> Dict[str, Any]:
    """Valuation rows for a holdings list. Symbols that failed are listed, never filled in."""
    requested = list(
        dict.fromkeys(
            part.strip().upper() for item in symbols for part in item.split(",") if part.strip()
        )
    )
    if len(requested) > MAX_SYMBOLS:
        raise TooManySymbolsError(f"At most {MAX_SYMBOLS} symbols per request")
    futures = {symbol: _EXECUTOR.submit(_load, service, symbol) for symbol in requested}
    done, _ = wait(futures.values(), timeout=BATCH_TIMEOUT)
    stocks, unavailable = {}, []
    for symbol, future in futures.items():
        row = None
        if future in done:
            try:
                row = future.result()
            except Exception as error:
                logger.warning("Valuation unavailable for %s: %s", symbol, type(error).__name__)
        else:
            future.cancel()
        if row:
            stocks[symbol] = row
        else:
            unavailable.append(symbol)
    return {
        "as_of": datetime.now(timezone.utc).isoformat(),
        "source": "Yahoo Finance",
        "thresholds": {key: list(bounds) for key, bounds in THRESHOLDS.items()},
        "stocks": stocks,
        "unavailable": unavailable,
    }
