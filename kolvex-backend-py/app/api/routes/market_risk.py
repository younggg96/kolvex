"""Market Risk Monitor (experimental): latest score, stage, checklist and history."""

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.dependencies.auth import get_current_user_id
from app.services.market_risk import context, service

router = APIRouter(prefix="/market-risk", tags=["Market Risk"])
logger = logging.getLogger(__name__)


async def _loaded() -> service.Loaded:
    try:
        return await service.get_loaded()
    except service.MarketRiskUnavailable as exc:
        logger.warning("market_risk unavailable: %s", exc)
        raise HTTPException(503, detail={"code": "unavailable"}) from exc


@router.get("/latest")
async def latest(_user_id: str = Depends(get_current_user_id)):
    payload = service.build_latest(await _loaded(), datetime.now(timezone.utc))
    if payload is None:
        raise HTTPException(503, detail={"code": "no_score"})
    return payload


@router.get("/history")
async def history(
    range: str = Query("1Y", pattern="^(1M|3M|6M|1Y|3Y|MAX)$"),
    _user_id: str = Depends(get_current_user_id),
):
    return service.build_history(await _loaded(), range)


@router.get("/context")
async def market_context(
    range: str = Query("1Y", pattern="^(1M|3M|6M|1Y|3Y|MAX)$"),
    _user_id: str = Depends(get_current_user_id),
):
    """Index pullback, market breadth and Fear & Greed; a part that failed to load is null."""
    data = await context.load(datetime.now(timezone.utc))
    if not any(data[part] for part in context.PARTS):
        raise HTTPException(503, detail={"code": "unavailable"})
    return context.build(data, range)


@router.get("/cta/{symbol}")
async def cta_monitor(symbol: str, _user_id: str = Depends(get_current_user_id)):
    from app.services.cta_monitor import SYMBOLS, load

    if symbol not in SYMBOLS:
        raise HTTPException(404, detail={"code": "unknown_index"})
    data = await load(symbol)
    if data is None:
        raise HTTPException(503, detail={"code": "unavailable"})
    return data
