"""Market Risk Monitor (experimental, docs/market-risk/README.md): the score, stage and checks the
/dashboard/market-risk page shows, from Cboe end-of-day VIX / VVIX / VIX9D / VIX3M.

Reads the same in-process evaluation as the page (app/services/market_risk/service.py). No model call,
no writes. The score measures volatility and drawdown risk, not direction (backtest-v1.0.md).
"""

import json
import logging
from datetime import datetime, timezone
from typing import Optional

from langchain_core.tools import tool

from app.services.market_risk import service

logger = logging.getLogger(__name__)

STAGE_NAMES = {
    "stable": "平稳 / stable",
    "stress_build_up": "压力积累 / stress build-up",
    "stress_acceleration": "压力加速 / stress acceleration",
    "post_stress_normalization": "压力后修复 / post-stress normalization",
}
CHECK_NAMES = {
    "RISK-001": "VIX > 28 且 VVIX > 110",
    "RISK-002": "期限结构倒挂 VIX / VIX3M > 1",
    "RISK-003": "短期波动率压力 VIX9D / VIX > 1",
    "RECOVERY-001": "VVIX 回到 110 以下",
    "RECOVERY-002": "期限结构恢复 VIX / VIX3M < 1",
    "RECOVERY-003": "短期压力缓解 VIX9D / VIX < 1",
    "RECOVERY-004": "评分较 20 日高点回落 ≥ 15",
}
WEEK, MONTH = 5, 21
RECENT_EVENTS = 4


def _round(value, digits: int = 2):
    return None if value is None else round(float(value), digits)


def _date(value) -> Optional[str]:
    return None if value is None else str(value)[:10]


def _ago(points: list[dict], sessions: int) -> Optional[dict]:
    if len(points) <= sessions:
        return None
    point = points[-1 - sessions]
    return {"date": _date(point.get("date")), "score": _round(point.get("score"), 1)}


def _term_structure(values: dict) -> Optional[str]:
    short, front, back = values.get("vix9d"), values.get("vix"), values.get("vix3m")
    if None in (short, front, back):
        return None
    if short < front < back:
        return "upward (contango): near-term volatility priced below longer-term"
    if short > front > back:
        return "inverted (backwardation): near-term volatility priced above longer-term"
    return "mixed: neither fully upward nor fully inverted"


def market_risk_payload(latest: dict, history: dict) -> dict:
    """latest: service.build_latest; history: service.build_history (3M is enough)."""
    score, stage = latest.get("score") or {}, latest.get("stage") or {}
    points = [p for p in history.get("points") or [] if p.get("score") is not None]
    since = stage.get("since")
    in_stage = sum(1 for p in points if since is not None and str(p.get("date")) >= str(since))
    metrics = [
        {
            "metric": m.get("metric_key"),
            "name": f"{m.get('name_zh')} / {m.get('name_en')}",
            "value": _round(m.get("value")),
            "previous_value": _round(m.get("previous_value")),
            "previous_date": _date(m.get("previous_date")),
            "status": m.get("status"),
            "percentile_3y": _round(m.get("percentile"), 1),
        }
        for m in latest.get("metrics") or []
    ]
    values = {m["metric"]: m["value"] for m in metrics}
    payload = {
        "source": "Kolvex Market Risk Monitor (experimental), from Cboe end-of-day VIX / VVIX / VIX9D / VIX3M",
        "model_version": latest.get("model_version"),
        "as_of": _date(latest.get("as_of")),
        "freshness": latest.get("freshness"),
        "unscored_latest_date": _date(latest.get("unscored_latest_date")),
        "score": {
            "value": _round(score.get("value"), 1),
            "scale": "0-100, from 3-year percentiles of VIX level, VVIX and the term structure",
            "level": score.get("level"),
            "previous_value": _round(score.get("previous_value"), 1),
            "previous_date": _date(score.get("previous_date")),
            "one_week_ago": _ago(points, WEEK),
            "one_month_ago": _ago(points, MONTH),
            "confidence": score.get("confidence"),
        },
        "stage": {
            "current": stage.get("current"),
            "name": STAGE_NAMES.get(stage.get("current") or ""),
            "since": _date(since),
            "sessions_in_stage": in_stage or None,
            "pending": stage.get("pending"),
            "pending_name": STAGE_NAMES.get(stage.get("pending") or ""),
            "pending_sessions": stage.get("pending_sessions") or None,
            "sessions_to_confirm": stage.get("sessions_to_confirm"),
        },
        "term_structure": _term_structure(values),
        "metrics": metrics,
        "checks_met": [
            {
                "rule": c.get("rule_key"),
                "name": CHECK_NAMES.get(c.get("rule_key"), c.get("rule_key")),
                "type": c.get("rule_type"),
                "status": c.get("status"),
                "since": _date(c.get("first_triggered_on")),
            }
            for c in latest.get("checklist") or []
            if c.get("status") in ("triggered", "pending_confirmation")
        ],
        "recent_stage_changes": [
            {
                "date": _date(e.get("effective_date")),
                "from": e.get("previous_stage"),
                "to": e.get("new_stage"),
                "score": _round(e.get("risk_score"), 1),
            }
            for e in (latest.get("recent_events") or [])[:RECENT_EVENTS]
        ],
        "what_it_means": (
            "The score measures volatility and drawdown risk, not direction. In the 2011-2026 "
            "backtest, average 20-day returns after stress acceleration were not negative; stress "
            "stages mostly confirmed a drawdown already under way rather than warned of it."
        ),
    }
    if latest.get("source_errors"):
        payload["source_errors"] = latest["source_errors"]
    return payload


@tool
async def get_market_risk() -> str:
    """Kolvex's Market Risk Monitor (experimental): a 0-100 stress score from Cboe end-of-day VIX,
    VVIX, VIX9D and VIX3M (3-year percentiles), its level, the risk stage (stable / stress build-up /
    stress acceleration / post-stress normalization) and since when, the volatility term structure,
    each index with its previous close and status, the escalation / recovery checks currently met,
    and the score a week and a month earlier.

    Use for "现在市场风险大吗", "VIX 高不高", "期限结构倒挂了吗", "波动率", "市场压力".

    Answer rules: give as_of (a trading day, end-of-day data) and the stage with its start date. The
    score measures volatility and drawdown risk, not direction: never say a high score means the market
    "will fall" or that it is time to sell, and never say a low score means it is safe to buy. If
    freshness is "delayed" or "stale", say the data is not current. Say it is an experimental Kolvex
    model.
    """
    try:
        loaded = await service.get_loaded()
        latest = service.build_latest(loaded, datetime.now(timezone.utc))
        if latest is None:
            payload = {"error": "no market risk score yet (not enough stored history)"}
        else:
            payload = market_risk_payload(latest, service.build_history(loaded, "3M"))
    except Exception as error:  # noqa: BLE001
        logger.warning("get_market_risk failed: %s", error)
        payload = {"gap": "unavailable", "error": "market risk monitor unavailable"}
    return json.dumps(payload, ensure_ascii=False, default=str)
