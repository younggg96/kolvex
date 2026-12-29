"""Read-only view of paid model calls (app/services/llm_usage.py)."""

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Literal, Optional, Union
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.dependencies.auth import verify_admin
from app.core.supabase import get_supabase_service
from app.services.llm_usage import TABLE
from supabase import Client

router = APIRouter(prefix="/llm-usage")

EVENT_COLUMNS = (
    "id,user_id,feature,provider,model,own_key,cache_hit_tokens,cache_miss_tokens,"
    "output_tokens,cost_micro_yuan,error,created_at"
)


def _since(days: int) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()


async def _run(query) -> Any:
    try:
        return await asyncio.to_thread(query.execute)
    except Exception as error:
        # PostgREST "not in schema cache": the migration has not been applied.
        if "PGRST202" in str(error) or "PGRST205" in str(error):
            raise HTTPException(503, "tables_missing") from error
        raise


@router.get("")
async def usage_summary(
    days: int = Query(7, ge=1, le=90),
    admin_id: str = Depends(verify_admin),
    supabase: Client = Depends(get_supabase_service),
) -> Dict[str, Any]:
    since = _since(days)
    result = await _run(supabase.rpc("llm_usage_summary", {"p_since": since}))
    return {"days": days, "since": since, **result.data}


@router.get("/events")
async def usage_events(
    days: int = Query(7, ge=1, le=90),
    user_id: Optional[Union[Literal["system"], UUID]] = None,
    feature: Optional[str] = Query(None, pattern=r"^[a-z_]{1,40}$"),
    page: int = Query(1, ge=1, le=10_000),
    page_size: int = Query(50, ge=1, le=100),
    admin_id: str = Depends(verify_admin),
    supabase: Client = Depends(get_supabase_service),
) -> Dict[str, Any]:
    """Single calls, newest first. user_id=system: calls with no signed-in user."""
    query = supabase.table(TABLE).select(EVENT_COLUMNS).gte("created_at", _since(days))
    if user_id == "system":
        query = query.is_("user_id", "null")
    elif user_id:
        query = query.eq("user_id", str(user_id))
    if feature:
        query = query.eq("feature", feature)
    start = (page - 1) * page_size
    # One extra row tells whether there is a next page without counting the table.
    result = await _run(
        query.order("created_at", desc=True).order("id", desc=True).range(start, start + page_size)
    )
    rows = result.data or []
    return {"events": rows[:page_size], "page": page, "has_more": len(rows) > page_size}
