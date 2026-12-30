"""Markets page tools: ranked trends, the heatmap by industry, and a fund's top holdings.

They read the services behind the 市场走势 / 热力图 / 宏观指标 tabs (Yahoo Finance and FRED). Rankings,
counts and industry moves are computed here so the model does no arithmetic. No model call, no writes.
"""

import asyncio
import json
import logging
import re
from typing import Literal, Optional

from langchain_core.tools import tool

from app.services import market_trends
from app.services.market_heatmap import HeatmapUnavailable, get_market_heatmap
from app.services.yfinance.client import get_yfinance_service

logger = logging.getLogger(__name__)

Period = Literal["1d", "1w", "1m", "3m", "ytd", "1y"]
Group = Literal["indices", "sectors", "styles", "cross_assets"]
TOP_INDUSTRIES = 8
TOP_STOCKS = 10
MAX_INDUSTRY_STOCKS = 25
TICKER = re.compile(r"^[A-Z][A-Z0-9.\-]{0,9}$")


def _dump(payload: dict) -> str:
    return json.dumps(payload, ensure_ascii=False, default=str)


@tool
async def get_market_trends(group: Group = "sectors", period: Period = "1d") -> str:
    """Kolvex's market trends, ranked strongest to weakest over one period, each with its gap to the
    S&P 500 in percentage points (vs_sp500_pp).

    Use for "哪些板块涨得最好 / 板块轮动 / 成长还是价值强 / 黄金和标普今年谁涨得多 / 美元、原油、黄金、
    比特币走势 / 垃圾债利差". Groups:
    - indices: S&P 500, Nasdaq, Dow, Russell 2000, VIX
    - sectors: 13 sector ETFs (technology, semiconductors, software, banks, energy, health care ...)
    - styles: value, growth, Magnificent Seven, S&P 500 equal weight, high beta (ETFs)
    - cross_assets: dollar index, WTI, gold, long Treasuries (TLT), MOVE, bitcoin, plus "rates":
      2Y / 10Y Treasury yields and the high-yield bond spread (FRED, daily, moves in bp)

    Answer rules: name the period and its measured_from day. Sectors and styles are ETF prices, not
    the sector itself: say so. Prices are regular-session; futures and bitcoin trade nearly all day.
    Rates carry their own date, often a day or two behind. Name anything in "unavailable" instead of
    skipping it. VIX and MOVE are volatility indexes: a rise is stress, not strength. A past ranking is not a forecast and not a reason to buy or sell.

    Args:
        group: One of the groups above.
        period: "1d", "1w", "1m", "3m", "ytd" or "1y".
    """
    try:
        trends = await asyncio.to_thread(market_trends.group_trends, group, period)
        if group == "cross_assets":
            trends["rates"], failed = await market_trends.rate_trends(period)
            trends["unavailable"] += failed
    except Exception as error:  # noqa: BLE001
        logger.warning("get_market_trends failed: %s", error)
        return _dump({"gap": "unavailable", "error": "market trends unavailable"})
    payload = {
        "source": "Yahoo Finance" + (", FRED" if group == "cross_assets" else ""),
        "group": group,
        "period": period,
        **trends,
    }
    if not trends["ranked"] and not trends.get("rates"):
        payload["gap"] = "unavailable"
    return _dump(payload)


def _unique(stocks: list[dict]) -> list[dict]:
    """One share class per company: each class carries the issuer's whole market cap."""
    names: set[str] = set()
    return [s for s in stocks if not (s["name"] in names or names.add(s["name"]))]


def _counts(stocks: list[dict]) -> dict:
    moves = [round(s["change_percent"], 2) for s in stocks if s["change_percent"] is not None]
    return {
        "up": sum(move > 0 for move in moves),
        "down": sum(move < 0 for move in moves),
        "flat": sum(move == 0 for move in moves),
        "no_move_available": len(stocks) - len(moves),
    }


def _group_change(stocks: list[dict]) -> Optional[float]:
    """Change of the group's total market value, from today's caps and each stock's own move."""
    moved = [
        s for s in _unique(stocks) if s["change_percent"] is not None and s["change_percent"] > -100
    ]
    before = sum(s["market_cap"] / (1 + s["change_percent"] / 100) for s in moved)
    return round((sum(s["market_cap"] for s in moved) / before - 1) * 100, 2) if before else None


def _stock(stock: dict) -> dict:
    change = stock["change_percent"]
    return {
        "symbol": stock["symbol"],
        "name": stock["name"],
        "price": stock["price"],
        "change_pct": None if change is None else round(change, 2),
        "market_cap_usd_bn": round(stock["market_cap"] / 1e9, 1),
    }


def _industry(industry: dict) -> dict:
    return {
        "name": industry["name"],
        "name_zh": industry["name_zh"],
        "sector": industry["sector"],
        "sector_zh": industry["sector_zh"],
        "change_pct": _group_change(industry["stocks"]),
        **_counts(industry["stocks"]),
    }


def _matching(industries: list[dict], query: str) -> list[dict]:
    """Industries named by the query (either language), else those in the sector it names."""
    wanted = query.strip().lower()
    fields = (("name", "name_zh", "key"), ("sector", "sector_zh"))
    for keys in fields:
        exact = [i for i in industries if wanted in (i[key].lower() for key in keys)]
        found = exact or [i for i in industries if any(wanted in i[key].lower() for key in keys)]
        if found:
            return found
    return []


def heatmap_payload(data: dict, industry: Optional[str] = None) -> dict:
    industries = data["industries"]
    payload = {
        "source": "Yahoo Finance",
        "period": data["period"],
        "session_date": data["session_date"],
        "measured_from": data["start_date"] or "previous close",
        "fetched_at": data["fetched_at"],
        "stale": data["stale"],
        "partial": data["partial"],
        "scope": "US-listed stocks with a market cap of at least $10B, not the whole market",
        "industry_change_basis": "change of the industry's total market value",
    }
    if industry and industry.strip():
        found = _matching(industries, industry)
        if not found:
            names = [f"{i['name_zh']} / {i['name']}" for i in industries]
            return {**payload, "error": f"no industry matches {industry}", "industries": names}
        stocks = [s for i in found for s in i["stocks"]]
        stocks.sort(key=lambda s: -s["market_cap"])
        payload["industries"] = [_industry(i) for i in found]
        payload["stocks_by_market_cap"] = [_stock(s) for s in stocks[:MAX_INDUSTRY_STOCKS]]
        payload["stocks_total"] = len(stocks)
        return payload
    stocks = [s for i in industries for s in i["stocks"]]
    sectors: dict[str, list[dict]] = {}
    for item in industries:
        sectors.setdefault(f"{item['sector_zh']} / {item['sector']}", []).extend(item["stocks"])
    ranked = [i for i in map(_industry, industries) if i["change_pct"] is not None]
    ranked.sort(key=lambda i: -i["change_pct"])
    moved = sorted(
        (s for s in _unique(stocks) if s["change_percent"] is not None),
        key=lambda s: -s["change_percent"],
    )
    largest = sorted(stocks, key=lambda s: -s["market_cap"])
    payload["stocks"] = _counts(stocks)
    payload["sectors"] = sorted(
        (
            {"sector": name, "change_pct": _group_change(group), **_counts(group)}
            for name, group in sectors.items()
        ),
        key=lambda row: -(row["change_pct"] if row["change_pct"] is not None else -1e9),
    )
    payload["industries_total"] = len(industries)
    payload["strongest_industries"] = ranked[:TOP_INDUSTRIES]
    payload["weakest_industries"] = ranked[TOP_INDUSTRIES:][-TOP_INDUSTRIES:][::-1]
    payload["largest_stocks"] = [_stock(s) for s in _unique(largest)[:TOP_STOCKS]]
    payload["top_gainers"] = [_stock(s) for s in moved[:TOP_STOCKS] if s["change_percent"] > 0]
    payload["top_losers"] = [_stock(s) for s in moved[::-1][:TOP_STOCKS] if s["change_percent"] < 0]
    return payload


@tool
def get_market_heatmap_summary(period: Period = "1d", industry: Optional[str] = None) -> str:
    """Kolvex's US market heatmap (热力图) in numbers: how many large caps rose and fell, every sector's
    move, the strongest and weakest industries, the ten largest companies and the top gainers / losers.
    With an industry or sector name, that group's stocks instead.

    Use for "今天涨的多还是跌的多 / 涨跌家数 / 哪些行业领涨 / 热力图 / 半导体行业里谁涨得多".

    Answer rules: give the period, session_date and measured_from. It covers US-listed stocks worth at
    least $10B, not the whole market: say so when giving counts. Industry and sector moves are changes
    in total market value, so the largest companies dominate; they differ from the sector ETFs in
    get_market_trends, so do not mix the two. If "stale" or "partial" is true, say so. Give no reason
    for a move without a dated headline.

    Args:
        period: "1d", "1w", "1m", "3m", "ytd" or "1y".
        industry: Optional industry or sector name in English or Chinese, e.g. "Semiconductors", "半导体".
    """
    try:
        payload = heatmap_payload(get_market_heatmap(period), industry)
    except HeatmapUnavailable as error:
        logger.warning("get_market_heatmap_summary unavailable: %s", error)
        payload = {"gap": "unavailable", "error": "market heatmap unavailable"}
    except Exception as error:  # noqa: BLE001
        logger.warning("get_market_heatmap_summary failed: %s", error)
        payload = {"gap": "unavailable", "error": "market heatmap unavailable"}
    return _dump(payload)


@tool
def get_fund_holdings(symbol: str) -> str:
    """An ETF's top holdings (up to ten) with their weights, as the Markets page shows for its sector
    and style ETFs. Use for "SOXX 前十大持仓 / XLK 里英伟达占多少 / MAGS 持有什么".

    Answer rules: weights are percent of fund assets from Yahoo Finance, which gives no as-of date: say
    they may lag. A stock missing from the list may still be a smaller holding: say it is not in the
    top holdings, not that the fund does not own it.

    Args:
        symbol: ETF ticker, e.g. "SOXX".
    """
    symbol = (symbol or "").strip().upper().lstrip("$")
    if not TICKER.match(symbol):
        return _dump({"error": "symbol must look like SOXX"})
    try:
        holdings = get_yfinance_service().get_fund_holdings(symbol)["holdings"]
    except Exception as error:  # noqa: BLE001
        logger.warning("get_fund_holdings failed for %s: %s", symbol, error)
        return _dump({"gap": "unavailable", "error": "fund holdings unavailable"})
    if not holdings:
        return _dump({"symbol": symbol, "error": f"no published equity holdings for {symbol}"})
    rows = [
        {"symbol": h["symbol"], "name": h["name"], "weight_pct": round(h["weight"] * 100, 2)}
        for h in holdings
    ]
    return _dump(
        {
            "source": "Yahoo Finance",
            "symbol": symbol,
            "as_of": None,
            "top_holdings": rows,
            "top_holdings_total_pct": round(sum(h["weight"] for h in holdings) * 100, 2),
        }
    )
