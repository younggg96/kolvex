"""Authenticated, read-only technology-company prediction market snapshots."""

from fastapi import APIRouter, Depends, Response

from app.api.dependencies.auth import get_current_user_id
from app.services.polymarket_tech import polymarket_tech_service

router = APIRouter(prefix="/market", tags=["Market Data"])


@router.get("/polymarket-tech")
async def get_polymarket_tech(response: Response, user_id: str = Depends(get_current_user_id)):
    response.headers["Cache-Control"] = "private, no-store"
    return await polymarket_tech_service.get_snapshot()
