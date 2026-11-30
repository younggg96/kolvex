"""Saved AI chart analysis and Polymarket tech-company markets.

- get_saved_technical_analysis: the newest saved AI technical analysis for a stock
  (`stock_analysis_versions`, kind "technical"), the conclusion the chart page shows. Reading never
  starts a new analysis (that costs a model call).
- get_polymarket_tech: the Polymarket snapshot the Macro tab shows (app/services/polymarket_tech.py,
  refreshed every 15 minutes in the background).
"""

import json
import logging
import re
from typing import Optional

from langchain_core.tools import tool

from app.core.supabase import get_supabase_service
from app.services.polymarket_tech import polymarket_tech_service

logger = logging.getLogger(__name__)

TICKER = re.compile(r"^[A-Z][A-Z0-9.\-]{0,14}$")
MAX_MARKETS = 10


def saved_technical_payload(rows: list[dict], symbol: str) -> dict:
    """rows: newest first, kind "technical"."""
    if not rows:
        return {"symbol": symbol, "error": f"no saved AI technical analysis for {symbol}"}
    row = rows[0]
    data = row.get("payload") or {}
    return {
        "symbol": symbol,
        "saved_at": row.get("created_at"),
        "source": "AI technical analysis saved on Kolvex's chart page (model-generated)",
        "trend": data.get("trend"),
        "bias": data.get("bias"),
        "summary": data.get("summary"),
        "signals": data.get("signals") or [],
        "levels": data.get("levels") or [],
        "invalidation": data.get("invalidation"),
        # The conditional plan (entry / targets) stays on the chart page: the chat gives no entries.
        "has_conditional_plan": bool(data.get("setup")),
        "earlier_versions": len(rows) - 1,
    }


@tool
def get_saved_technical_analysis(symbol: str) -> str:
    """The newest AI technical analysis saved on Kolvex's chart page for a stock: when it was saved,
    trend, bias, summary, signals, key price levels and what would invalidate it.

    Use when the user asks what Kolvex's chart / AI 技术分析 concluded, or to compare that saved view
    with today's indicators (get_technical_indicators). It never runs a new analysis.

    Answer rules: give saved_at and say the view was model-generated then and may be stale; check
    current price with get_stock_quote before saying a level still holds. Describe levels and bias;
    do not turn them into entries, targets or buy / sell advice.
    """
    symbol = (symbol or "").strip().upper().lstrip("$")
    if not TICKER.match(symbol):
        return json.dumps({"error": "symbol must look like NVDA or BRK.B"})
    try:
        rows = (
            get_supabase_service()
            .table("stock_analysis_versions")
            .select("id,created_at,payload")
            .eq("ticker", symbol)
            .eq("kind", "technical")
            .order("created_at", desc=True)
            .order("id", desc=True)
            .limit(5)
            .execute()
            .data
            or []
        )
        payload = saved_technical_payload(rows, symbol)
    except Exception as error:  # noqa: BLE001
        logger.warning("get_saved_technical_analysis failed: %s", error)
        payload = {"gap": "unavailable", "error": "saved technical analysis unavailable"}
    return json.dumps(payload, ensure_ascii=False, default=str)


def polymarket_payload(snapshot: dict, ticker: Optional[str] = None) -> dict:
    markets = snapshot.get("markets") or []
    if ticker:
        markets = [m for m in markets if ticker in (m.get("symbols") or [])]
    payload = {
        "source": "Polymarket",
        "status": snapshot.get("status"),
        "fetched_at": snapshot.get("fetched_at"),
        "tracked_symbols": snapshot.get("tracked_symbols") or [],
        "failed_symbols": snapshot.get("failed_symbols") or [],
        "markets": [
            {
                "question": m.get("question"),
                "event_title": m.get("event_title"),
                "symbols": m.get("symbols") or [],
                "outcomes_pct": m.get("outcomes") or [],
                "volume_24h_usd": m.get("volume_24h_usd"),
                "ends_at": m.get("ends_at"),
                "source_updated_at": m.get("source_updated_at"),
                "stale": m.get("status") == "stale",
                "source_url": m.get("source_url"),
            }
            for m in markets[:MAX_MARKETS]
        ],
    }
    if snapshot.get("status") in ("pending", "unavailable") and not markets:
        payload["gap"] = "unavailable"
    elif not markets:
        payload["error"] = "no open Polymarket market on " + (ticker or "the tracked companies")
    return payload


@tool
async def get_polymarket_tech(ticker: Optional[str] = None) -> str:
    """Open Polymarket prediction markets about large tech companies (earnings, products, deals,
    market cap races): each question with its outcome probabilities (percent, from market prices),
    24h volume, end date, source time and link.

    Use for "市场押注 / 预测市场 / Polymarket 上怎么看 NVDA". ticker narrows to one company.

    Answer rules: these are prices traders paid on a betting market, not forecasts by Kolvex or
    facts; say so, give fetched_at, and mark "stale" markets. Polymarket covers only the companies in
    tracked_symbols.
    """
    ticker = (ticker or "").strip().upper().lstrip("$") or None
    try:
        payload = polymarket_payload(await polymarket_tech_service.get_snapshot(), ticker)
    except Exception as error:  # noqa: BLE001
        logger.warning("get_polymarket_tech failed: %s", error)
        payload = {"gap": "unavailable", "error": "Polymarket unavailable"}
    return json.dumps(payload, ensure_ascii=False, default=str)
