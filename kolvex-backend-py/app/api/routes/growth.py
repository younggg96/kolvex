import asyncio
import logging
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException

from app.api.dependencies.auth import verify_admin
from app.core.supabase import get_supabase_service
from app.services import site_growth as growth
from app.services.discovery_health import editorial_status, search_console

router = APIRouter()


@router.post("/growth/event", status_code=204)
async def record_growth(event: growth.Visit):
    try:
        accepted = await growth.record(event, datetime.now(growth.ET).date(), *growth.store())
    except Exception as exc:
        raise HTTPException(503, "Growth metrics unavailable") from exc
    if not accepted:
        raise HTTPException(429, "Too many events")


@router.get("/admin/growth")
async def admin_growth(admin_id: str = Depends(verify_admin)):
    try:
        data = await growth.overview(datetime.now(growth.ET).date(), *growth.store())
    except Exception:
        logging.getLogger(__name__).warning("Growth metrics unavailable")
        data = {"trafficUnavailable": True, "reports": [], "signups": [], "costs": []}

    now = datetime.now(growth.ET)
    health, search = await asyncio.gather(
        editorial_status(get_supabase_service(), now), search_console(now), return_exceptions=True
    )
    data["editorial"] = health if isinstance(health, dict) else None
    data["search"] = search if isinstance(search, dict) else {"status": "unavailable"}
    try:
        data["labels"] = await asyncio.to_thread(report_labels, data)
    except Exception:
        logging.getLogger(__name__).warning("Growth report titles unavailable")
        data["labels"] = {}
    return data


def report_labels(data):
    candidates = [
        r["name"][10:]
        for r in data["reports"] + data["signups"]
        if r["name"].startswith("/research/")
    ]
    candidates.extend(row["id"] for row in data["costs"])
    ids = set()
    for value in candidates:
        try:
            ids.add(str(UUID(value)))
        except ValueError:
            continue
    if not ids:
        return {}
    rows = (
        get_supabase_service()
        .table("trading_analyses")
        .select("id,ticker,trade_date")
        .in_("id", sorted(ids))
        .eq("is_published", True)
        .eq("status", "completed")
        .execute()
        .data
    )
    return {"/research/" + r["id"]: r["ticker"] + " · " + r["trade_date"] for r in rows}
