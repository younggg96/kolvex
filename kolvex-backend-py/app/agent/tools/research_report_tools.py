"""Kolvex AI research reports already in the library (trading_analyses, completed only).

Read-only: the chat never starts a report (agent README section 10 explains why). Signed-in users can
read every completed report in the library (routes/trading_analysis `/published/list`), so the chat
reads the same set.
"""

import json
import logging
import re

from langchain_core.tools import tool

from app.core.supabase import get_supabase_service

logger = logging.getLogger(__name__)

TABLE = "trading_analyses"
MAX_REPORTS = 3
TICKER = re.compile(r"^[A-Z][A-Z0-9.\-]{0,14}$")
FIELDS = (
    "id,ticker,trade_date,completed_at,final_decision,full_signal,trader_plan,"
    "investment_plan,selected_analysts"
)


def _clip(value, limit: int) -> str:
    text = " ".join(str(value or "").split())
    return text[:limit] + ("…" if len(text) > limit else "")


def report_item(row: dict, full: bool) -> dict:
    item = {
        "id": row.get("id"),
        "ticker": row.get("ticker"),
        "trade_date": row.get("trade_date"),
        "completed_at": row.get("completed_at"),
        "rating": row.get("final_decision"),
        "analysts": row.get("selected_analysts") or [],
    }
    if full:
        item["final_decision_text"] = _clip(row.get("full_signal"), 1500)
        item["trader_plan"] = _clip(row.get("trader_plan"), 800)
        item["investment_plan"] = _clip(row.get("investment_plan"), 800)
    return item


def research_reports_payload(db, ticker: str) -> dict:
    ticker = (ticker or "").strip().upper().lstrip("$")
    if not TICKER.match(ticker):
        return {"error": "ticker must look like NVDA or BRK.B"}
    rows = (
        db.table(TABLE)
        .select(FIELDS)
        .eq("status", "completed")
        .eq("ticker", ticker)
        .order("created_at", desc=True)
        .limit(MAX_REPORTS)
        .execute()
        .data
        or []
    )
    if not rows:
        return {"ticker": ticker, "error": f"no Kolvex research report for {ticker} yet"}
    return {
        "ticker": ticker,
        "source": "Kolvex AI research library (multi-agent model reports)",
        "latest": report_item(rows[0], full=True),
        "earlier": [report_item(r, full=False) for r in rows[1:]],
    }


@tool
def get_research_reports(ticker: str) -> str:
    """Kolvex's own AI research reports on a stock from the research library: the newest report's
    date, rating, final decision text and plans, plus up to two earlier reports' dates and ratings.

    Use when the user asks what Kolvex's research / 研报 / 研究报告 said about a stock, or when a past
    report adds context. It only reads finished reports; it never starts one.

    Answer rules: name the report date (trade_date) every time, say it is a model-generated report
    from Kolvex's research library and may be out of date, and attribute its rating to the report
    ("该报告的结论是 HOLD"), never as your own advice. If ratings changed between reports, give both
    with their dates.
    """
    try:
        payload = research_reports_payload(get_supabase_service(), ticker)
    except Exception as error:  # noqa: BLE001
        logger.warning("get_research_reports failed: %s", error)
        payload = {"gap": "unavailable", "error": "research library unavailable"}
    return json.dumps(payload, ensure_ascii=False, default=str)
