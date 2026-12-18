import asyncio
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Path

from app.core.supabase import get_supabase_service
from app.services import opinion_review, public_equity
from app.services.youtube_stock_opinions import YouTubeStockOpinionService

router = APIRouter(prefix="/discovery", tags=["discovery"])


@router.get("/rankings")
async def rankings(db=Depends(get_supabase_service)):
    try:
        snapshot, refreshing = await asyncio.to_thread(
            opinion_review._snapshot, YouTubeStockOpinionService(db).all_rows
        )
    except opinion_review.ReviewUnavailable as exc:
        raise HTTPException(503, "Rankings unavailable") from exc
    return dict(
        as_of=snapshot["as_of"],
        refreshing=refreshing,
        minimum=opinion_review.MIN_RANKING_SAMPLE,
        boards=snapshot["public_rankings"],
    )


@router.get("/earnings")
async def earnings(db=Depends(get_supabase_service)):
    return await asyncio.to_thread(public_equity.calendar, db, datetime.now(timezone.utc))


@router.get("/equity/{ticker}")
async def company(
    ticker: str = Path(pattern=r"^[A-Z]{1,5}([.-][AB])?$"), db=Depends(get_supabase_service)
):
    if not await asyncio.to_thread(public_equity.known, db, ticker):
        raise HTTPException(404, "Unknown stock")
    return await public_equity.equity(db, ticker, datetime.now(timezone.utc))


@router.get("/changes/{report_id}")
async def changes(report_id: UUID, db=Depends(get_supabase_service)):
    result = await public_equity.comparison_context(db, str(report_id), datetime.now(timezone.utc))
    if result is None:
        raise HTTPException(404, "No published predecessor")
    return result


@router.get("/pe/{ticker}")
async def historical_pe(ticker: str = Path(pattern=r"^[A-Z]{1,5}$")):
    return public_equity.historical_pe(ticker)
