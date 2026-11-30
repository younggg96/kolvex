"""Macro tool: the same government indicator snapshot the Macro tab shows (FRED: BLS, BEA, Fed)."""

import json
import logging
from typing import Optional

from langchain_core.tools import tool

from app.services.economic_indicators import economic_indicators_service
from app.services.fedwatch import fedwatch_service

logger = logging.getLogger(__name__)

RECENT_POINTS = 6
MAX_PATH_MEETINGS = 8


def macro_payload(snapshot: dict, indicators: Optional[list[str]] = None) -> dict:
    wanted = {i.strip().lower() for i in indicators or [] if i and i.strip()}
    items = [
        item for item in snapshot.get("indicators") or []
        if not wanted or item.get("id") in wanted
    ]  # fmt: skip
    payload = {
        "status": snapshot.get("status"),
        "fetched_at": snapshot.get("fetched_at"),
        "indicators": [
            {
                "id": item.get("id"),
                "name_zh": item.get("name_zh"),
                "name_en": item.get("name_en"),
                "status": item.get("status"),
                "value": item.get("value"),
                "unit": item.get("unit"),
                "period": item.get("period"),
                "previous_value": item.get("previous_value"),
                "previous_period": item.get("previous_period"),
                "change": item.get("change"),
                "change_unit": item.get("change_unit"),
                "frequency": item.get("frequency"),
                "source": item.get("source"),
                "source_url": item.get("source_url"),
                "recent": (item.get("history") or [])[-RECENT_POINTS:],
            }
            for item in items
        ],
    }
    if not any(i["value"] is not None for i in payload["indicators"]):
        payload["gap"] = (
            "unavailable" if snapshot.get("status") in ("pending", "unavailable") else "no_data"
        )
    return payload


@tool
async def get_macro_indicators(indicators: Optional[list[str]] = None) -> str:
    """Latest US macro indicators from government sources: Treasury yields, CPI, jobs and GDP.

    Each indicator has its value, the period it covers, the previous reading, the change and the
    source link. Ids: us2y, us10y, us30y, spread (10Y-2Y), cpi, core_cpi (YoY), unemployment,
    payrolls (monthly change, thousands), gdp (annualized QoQ). An indicator with status "stale"
    has not been refreshed on schedule: say so. Name the period, not today, as the data's date.

    Args:
        indicators: Optional list of ids to return; all indicators when omitted.
    """
    try:
        snapshot = await economic_indicators_service.get_snapshot()
        payload = macro_payload(snapshot, indicators)
    except Exception as error:  # noqa: BLE001
        logger.warning("get_macro_indicators failed: %s", error)
        payload = {"gap": "unavailable", "error": "macro indicators unavailable"}
    return json.dumps(payload, ensure_ascii=False, default=str)


def _mid(item: dict) -> float:
    return (item["lower_bp"] + item["upper_bp"]) / 2


def _outcomes(outcomes: Optional[list], current: Optional[dict]) -> list[dict]:
    """Non-zero outcomes, each with its range in percent and its move from today's range in bp.

    Both are computed here so neither the model nor the answer check converts bp to percent.
    """
    out = []
    for o in outcomes or []:
        if not (o.get("probability") or 0) > 0:
            continue
        row = {
            **o,
            "lower_pct": round(o["lower_bp"] / 100, 2),
            "upper_pct": round(o["upper_bp"] / 100, 2),
        }
        if current:
            row["change_bp"] = o["lower_bp"] - current["lower_bp"]
        out.append(row)
    return out


def fedwatch_payload(snapshot: dict) -> dict:
    """The FedWatch card's data: next-meeting odds and the expected path, with the source time."""
    current = snapshot.get("current_target")
    payload = {
        "source": snapshot.get("source") or "CME FedWatch",
        "source_url": snapshot.get("source_url"),
        "status": snapshot.get("status"),
        "as_of": snapshot.get("as_of"),
        "fetched_at": snapshot.get("fetched_at"),
        "current_target_bp": current,
        "current_target_pct": (
            {
                "lower": round(current["lower_bp"] / 100, 2),
                "upper": round(current["upper_bp"] / 100, 2),
            }
            if current
            else None
        ),
        "next_meeting_date": snapshot.get("meeting_date"),
        "next_meeting_probabilities_pct": snapshot.get("probabilities"),
        "next_meeting_outcomes": _outcomes(snapshot.get("outcomes"), current),
    }
    meetings = snapshot.get("meetings")
    if meetings:
        payload["meeting_path"] = [
            {
                "meeting_date": m.get("meeting_date"),
                "expected_midpoint_bp": m.get("expected_bp"),
                "expected_rate_pct": (
                    round(m["expected_bp"] / 100, 3) if m.get("expected_bp") is not None else None
                ),
                # Change from today's target-range midpoint; computed here so the model does no math.
                "expected_change_bp": (
                    round(m["expected_bp"] - _mid(current), 1)
                    if current and m.get("expected_bp") is not None
                    else None
                ),
                "outcomes": _outcomes(m.get("outcomes"), current),
            }
            for m in meetings[:MAX_PATH_MEETINGS]
        ]
    elif snapshot.get("probabilities"):
        payload["meeting_path"] = None
        payload["meeting_path_note"] = "the all-meetings table could not be read this time"
    if not snapshot.get("probabilities"):
        payload["gap"] = "unavailable"
    return payload


@tool
async def get_fedwatch() -> str:
    """CME FedWatch: market-implied odds for the Fed's target rate, from 30-day Fed funds futures.

    Returns the current target range (in bp and in percent), the next FOMC meeting date with the odds
    of a cut (cut_25, cut_50_plus, cut), no change and a hike, the distribution of target ranges (each
    with its range in percent and change_bp from today's range), and for each listed meeting the
    probability-weighted expected rate (expected_rate_pct) and its change from today in bp
    (expected_change_bp; negative = cuts priced in). Quote these fields; do not convert units yourself.

    Answer rules: give "as_of" as the data time and say these are probabilities implied by futures
    prices, not a forecast by Kolvex or the Fed. If status is "stale", say the odds have not been
    refreshed since as_of. Do not turn the odds into a prediction of what the Fed will do.
    """
    try:
        payload = fedwatch_payload(await fedwatch_service.get_snapshot())
    except Exception as error:  # noqa: BLE001
        logger.warning("get_fedwatch failed: %s", error)
        payload = {"gap": "unavailable", "error": "CME FedWatch unavailable"}
    return json.dumps(payload, ensure_ascii=False, default=str)
