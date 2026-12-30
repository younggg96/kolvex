"""Market backdrop and CTA tools: the 市场情绪 and CTA 仓位 tabs of the Markets page.

- get_market_backdrop: index pullback, market breadth, Cboe put/call and the AAII survey
  (app/services/market_risk/context.py). Fear & Greed and the VIX curve have their own tools.
- get_cta_positioning: the close-only trend model (app/services/cta_monitor.py). It is an estimate,
  not reported positions or flows.
Both read what the page reads. No model call, no writes.

The two services are imported when a tool runs: they reach app.services.technical_analysis, which
imports app.agent, so importing them here would be a circular import at startup.
"""

import asyncio
import json
import logging
from datetime import date, datetime, timezone
from typing import Literal, Optional
from zoneinfo import ZoneInfo

from langchain_core.tools import tool

logger = logging.getLogger(__name__)

NEW_YORK = ZoneInfo("America/New_York")
WEEK, MONTH = 5, 21
# The put/call page is daily and the AAII survey weekly; older than this is old news.
PUT_CALL_STALE_DAYS = 5
AAII_STALE_DAYS = 10
AAII_MONTH, AAII_YEAR = 4, 52
INDEX_NAMES = {"SPX": "S&P 500", "NDX": "Nasdaq-100", "RUT": "Russell 2000"}


def _dump(payload: dict) -> str:
    return json.dumps(payload, ensure_ascii=False, default=str)


def _back(rows: list, steps: int):
    return rows[-1 - steps] if len(rows) > steps else None


def _share(pair: Optional[list[int]]) -> Optional[dict]:
    if not pair:
        return None
    return {"above": pair[0], "of": pair[1], "pct": round(100 * pair[0] / pair[1], 1)}


def _breadth(breadth: dict) -> dict:
    def point(row) -> Optional[dict]:
        return row and {
            "date": row[0],
            "above_50_day_average": _share(row[1]),
            "above_200_day_average": _share(row[2]),
        }

    rows = breadth["history"]
    return {
        "universe": "US-listed stocks with a market cap of at least $10B, not all S&P 500 members",
        "latest": point(rows[-1]),
        "one_week_ago": point(_back(rows, WEEK)),
        "one_month_ago": point(_back(rows, MONTH)),
    }


def _put_call(rows: list[dict], today: date) -> dict:
    def point(row: Optional[dict]) -> Optional[dict]:
        keys = ("date", "total", "equity", "index_options", "etp")
        return row and {key: row.get(key) for key in keys}

    return {
        "source": "Cboe daily market statistics",
        "meaning": "put volume / call volume on Cboe; above 1 means more puts than calls traded",
        "latest": point(rows[-1]),
        "previous": point(_back(rows, 1)),
        "one_month_ago": point(_back(rows, MONTH)),
        "stale": (today - date.fromisoformat(rows[-1]["date"])).days > PUT_CALL_STALE_DAYS,
    }


def _aaii(rows: list[dict], today: date) -> dict:
    def point(row: Optional[dict]) -> Optional[dict]:
        return row and {
            "week_ending": row["date"],
            "bullish_pct": row["bullish"],
            "neutral_pct": row["neutral"],
            "bearish_pct": row["bearish"],
            "bull_bear_spread_pp": round(row["bullish"] - row["bearish"], 1),
        }

    year = rows[-AAII_YEAR:]
    return {
        "source": "AAII Investor Sentiment Survey (weekly, US individual investors, next six months)",
        "latest": point(rows[-1]),
        "previous": point(_back(rows, 1)),
        "four_weeks_ago": point(_back(rows, AAII_MONTH)),
        "one_year_average": {
            f"{key}_pct": round(sum(row[key] for row in year) / len(year), 1)
            for key in ("bullish", "neutral", "bearish")
        }
        if len(year) == AAII_YEAR
        else None,
        "stale": (today - date.fromisoformat(rows[-1]["date"])).days > AAII_STALE_DAYS,
    }


def backdrop_payload(data: dict, today: date) -> dict:
    """data: context.load. A part that could not be read is named, never filled in."""
    payload: dict = {"unavailable": []}
    indexes = data.get("indexes")
    if indexes:
        payload["indexes"] = {
            INDEX_NAMES[key]: {
                "date": facts["date"],
                "close": facts["close"],
                "one_year_high": facts["high"],
                "one_year_high_date": facts["high_date"],
                "below_high_pct": facts["drawdown"],
                "vs_200_day_average_pct": facts["average_distance"],
                "rsi_14": facts["rsi"],
            }
            for key, facts in indexes.items()
        }
    if data.get("breadth"):
        payload["breadth"] = _breadth(data["breadth"])
    if data.get("put_call"):
        payload["put_call"] = _put_call(data["put_call"], today)
    if data.get("aaii"):
        payload["aaii"] = _aaii(data["aaii"], today)
    parts = ("indexes", "breadth", "put_call", "aaii")
    payload["unavailable"] = [part for part in parts if part not in payload]
    if len(payload["unavailable"]) == len(parts):
        payload["gap"] = "unavailable"
    return payload


@tool
async def get_market_backdrop() -> str:
    """The backdrop on Kolvex's market sentiment tab (市场情绪): how far the S&P 500 and Nasdaq-100 sit
    below their one-year highs and from their 200-day averages with RSI; market breadth (share of large
    caps above their 50- and 200-day averages); Cboe put/call ratios; and the weekly AAII survey of
    individual investors (bullish / neutral / bearish).

    Use for "AAII / 散户调查看多比例 / put/call ratio / 看跌看涨比 / 市场宽度 / 多少股票在 200 日均线上方 /
    大盘离高点多远". The market-wide put/call is here; one stock's is in get_options_chain_summary.
    For "市场情绪" as a whole, pair it with get_fear_greed; the VIX curve is in get_market_risk.

    Answer rules: give each reading its own date; the AAII figure is a week ending, the others are end
    of day. Breadth covers US-listed stocks worth at least $10B, not the S&P 500. If a part is "stale"
    or in "unavailable", say so. These describe positioning and mood, not direction: never call an
    extreme reading a buy or sell signal or say what the market will do next.
    """
    from app.services.market_risk import context

    try:
        now = datetime.now(timezone.utc)
        payload = backdrop_payload(await context.load(now), now.astimezone(NEW_YORK).date())
    except Exception as error:  # noqa: BLE001
        logger.warning("get_market_backdrop failed: %s", error)
        payload = {"gap": "unavailable", "error": "market backdrop unavailable"}
    return _dump(payload)


def _position(row: Optional[dict]) -> Optional[dict]:
    return row and {"date": row["date"], "position_pct": round(row["position"], 1)}


def cta_index_payload(data: dict) -> dict:
    """data: cta_monitor.load for one index."""
    history, backtest = data["history"], data["backtest"]
    return {
        "as_of": data["date"],
        "close": round(data["close"], 2),
        "position_pct": round(data["position"], 1),
        "change_vs_previous_session_pp": round(data["change"], 1),
        "ten_year_percentile": round(data["percentile"], 1),
        "one_week_ago": _position(_back(history, WEEK)),
        "one_month_ago": _position(_back(history, MONTH)),
        "trend_triggers": [
            {
                "moving_average_days": t["days"],
                "level": round(t["level"], 2),
                "distance_from_close_pct": round(t["distance"], 2),
                "close_is": {1: "above", -1: "below"}.get(t["trend"], "at"),
            }
            for t in data["triggers"]
        ],
        "scenarios": [
            {
                "index_move_pct": s["move"],
                "position_change_if_reached_in_5_sessions_pp": round(s["week"], 1),
                "position_change_if_reached_in_21_sessions_pp": round(s["month"], 1),
            }
            for s in data["scenarios"]
        ],
        "ten_year_backtest": {
            "from": backtest["start"],
            "model_return_pct": round(backtest["returnPct"], 1),
            "model_max_drawdown_pct": round(backtest["drawdown"], 1),
            "index_return_pct": round(backtest["benchmark"], 1),
        },
    }


@tool
async def get_cta_positioning(index: Optional[Literal["SPX", "NDX", "RUT"]] = None) -> str:
    """Kolvex's CTA trend-positioning model (CTA 仓位, Beta) for the S&P 500, Nasdaq-100 and Russell 2000:
    model exposure from -100% (short) to +100% (long), its change from the previous session in
    percentage points, its ten-year percentile, the 20 / 60 / 200-day trend trigger levels, and how the
    exposure would change if the index moved -5% to +5% in 5 or 21 sessions.

    Use for "CTA 现在仓位多少 / CTA 会不会减仓 / 跌到多少 CTA 会卖 / 趋势资金".

    Answer rules: say it is a Kolvex model estimate from daily closes, not reported CTA positions or
    real flows, with no significant predictive power, and give as_of. The three indexes are separate
    models: never add them up or convert them into dollars. "Adding" includes covering shorts. A
    scenario is what the model would do if the index moved that far, not a forecast that it will. Never
    turn a trigger level into an entry, a stop or a buy / sell call.

    Args:
        index: "SPX", "NDX" or "RUT"; all three when omitted.
    """
    from app.services import cta_monitor

    symbols = [index] if index else list(cta_monitor.SYMBOLS)
    try:
        loaded = await asyncio.gather(*(cta_monitor.load(symbol) for symbol in symbols))
        found = {s: cta_index_payload(data) for s, data in zip(symbols, loaded) if data}
    except Exception as error:  # noqa: BLE001
        logger.warning("get_cta_positioning failed: %s", error)
        found = {}
    if not found:
        return _dump({"gap": "unavailable", "error": "CTA model unavailable"})
    return _dump(
        {
            "source": "Kolvex CTA trend model (Beta), from Yahoo Finance daily closes",
            "scale": "model exposure, -100% (fully short) to +100% (fully long)",
            "indexes": {INDEX_NAMES[s]: payload for s, payload in found.items()},
            "unavailable": [INDEX_NAMES[s] for s in symbols if s not in found],
        }
    )
