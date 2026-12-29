"""One row per paid model call, for the admin "API usage" page (docs/llm-usage.md).

Unlike free_llm_usage_events, which enforces the free weekly allowance, this log covers every
caller: signed-in users (free or with their own key) and jobs with no user (YouTube import,
X and RedNote digests, daily research). It never blocks or fails a model call.

The Mac collectors copy this file into their runtimes, so it must import only the standard
library here. The langchain callback lives in llm_usage_callback.py.
"""

from __future__ import annotations

import logging
import math
import os
from concurrent.futures import ThreadPoolExecutor
from contextvars import ContextVar
from datetime import datetime, timezone
from typing import Any, Optional

logger = logging.getLogger(__name__)

TABLE = "llm_usage_events"
MICRO = 1_000_000  # cost is stored in millionths of a yuan

# DeepSeek USD per 1M tokens at peak hours, from
# https://api-docs.deepseek.com/quick_start/pricing (read 2026-12-28). Off-peak is half.
PEAK_USD_PER_M = {
    "deepseek-flash": {"cache_hit": 0.006, "cache_miss": 0.30, "output": 1.20},
    "deepseek-v4-pro": {"cache_hit": 0.044, "cache_miss": 1.32, "output": 3.96},
}
# Peak: Mon-Fri 01:00-04:00 and 06:00-10:00 UTC. Chinese public holidays are off-peak on
# DeepSeek's side but counted as peak here, so an estimate is never too low because of them.
PEAK_UTC_HOURS = {1, 2, 3, 6, 7, 8, 9}

_feature: ContextVar[str] = ContextVar("llm_usage_feature", default="other")
# One background writer: logging must not slow a model call down.
_writer = ThreadPoolExecutor(max_workers=1, thread_name_prefix="llm-usage")


def track_feature(feature: str) -> None:
    """Attribute models created from here on (in this request and tasks it starts) to feature."""
    _feature.set(feature)


def current_feature() -> str:
    return _feature.get()


def is_peak(now: datetime) -> bool:
    utc = now.astimezone(timezone.utc)
    return utc.weekday() < 5 and utc.hour in PEAK_UTC_HOURS


def estimate_micro_yuan(
    model: str, usage: tuple[int, int, int], now: datetime, usd_cny: Optional[float] = None
) -> Optional[int]:
    """Cost of (cache_hit, cache_miss, output) tokens, rounded up; None without a known price."""
    price = PEAK_USD_PER_M.get(model)
    if price is None:
        return None
    if usd_cny is None:
        usd_cny = float(os.getenv("FREE_LLM_USD_CNY", "7.2"))
    hit, miss, output = usage
    usd = (
        (hit * price["cache_hit"] + miss * price["cache_miss"] + output * price["output"])
        * (1.0 if is_peak(now) else 0.5)
        / 1_000_000
    )
    return math.ceil(usd * usd_cny * MICRO)


def build_row(
    *,
    feature: str,
    provider: str,
    model: str,
    usage: Optional[tuple[int, int, int]] = None,
    user_id: Optional[str] = None,
    own_key: bool = False,
    error: Optional[str] = None,
    now: Optional[datetime] = None,
) -> dict[str, Any]:
    now = now or datetime.now(timezone.utc)
    hit, miss, output = usage or (None, None, None)
    if error and error.startswith("http_"):
        cost = 0  # refused requests are not charged; a timeout may be, so it stays unknown
    elif own_key or usage is None:
        cost = None  # not billed to us, or unknown
    else:
        cost = estimate_micro_yuan(model, usage, now)
    return {
        "user_id": user_id,
        "feature": feature,
        "provider": provider,
        "model": (model or "unknown")[:100],
        "own_key": own_key,
        "cache_hit_tokens": hit,
        "cache_miss_tokens": miss,
        "output_tokens": output,
        "cost_micro_yuan": cost,
        "error": error[:80] if error else None,
        "created_at": now.isoformat(),
    }


def _insert(row: dict[str, Any], db=None) -> None:
    try:
        if db is None:
            from app.core.supabase import get_supabase_service

            db = get_supabase_service()
        db.table(TABLE).insert(row).execute()
    except Exception as error:
        # Class name only: database errors may echo request details.
        logger.warning("Model usage row was not saved: %s", type(error).__name__)


def record(**fields: Any) -> None:
    """Save one call in the background. Takes the arguments of build_row."""
    _writer.submit(_insert, build_row(**fields))


def response_fields(response, model: str) -> dict[str, Any]:
    """usage or error of one DeepSeek HTTP response (its body must already be read)."""
    if response.status_code != 200:
        return {"model": model, "error": f"http_{response.status_code}"}
    try:
        raw = response.json()["usage"]
        prompt = int(raw["prompt_tokens"])
        hit = int(raw.get("prompt_cache_hit_tokens") or 0)
        return {"model": model, "usage": (hit, max(prompt - hit, 0), int(raw["completion_tokens"]))}
    except (KeyError, TypeError, ValueError):
        return {"model": model}


def record_response(response, *, feature: str, model: str, user_id: Optional[str] = None) -> None:
    """Log one DeepSeek call made with httpx on the server key."""
    record(
        feature=feature, provider="deepseek", user_id=user_id, **response_fields(response, model)
    )


def client_hooks(db, feature: str, model: str) -> dict[str, list]:
    """httpx.Client event_hooks that log every DeepSeek response through db.

    For the Mac collectors, which hold their own database client and exit when done.
    """

    def log(response) -> None:
        try:
            response.read()
            row = build_row(
                feature=feature, provider="deepseek", **response_fields(response, model)
            )
        except Exception as error:
            logger.warning("Model usage was not read: %s", type(error).__name__)
            return
        _insert(row, db)

    return {"response": [log]}
