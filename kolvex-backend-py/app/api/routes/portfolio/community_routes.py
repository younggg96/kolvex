"""Community: browse portfolios other users chose to share, and join or leave it."""

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from starlette import status as http_status

from app.api.dependencies.auth import get_current_user_id
from app.services.portfolio.community import (
    CommunityNotAvailable,
    PortfolioCommunityService,
    get_portfolio_community_service,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/community")


class CommunityVisibility(BaseModel):
    """The fields a member shares with the community. Omitted fields keep their value."""

    show_position_weight: Optional[bool] = None
    show_pnl_percent: Optional[bool] = None
    show_positions_count: Optional[bool] = None
    show_total_value: Optional[bool] = None
    show_total_pnl: Optional[bool] = None
    show_shares: Optional[bool] = None
    show_position_value: Optional[bool] = None
    show_position_pnl: Optional[bool] = None
    show_position_cost: Optional[bool] = None
    allow_comments: Optional[bool] = None


class MembershipRequest(BaseModel):
    listed: bool = Field(..., description="List my portfolio in the community")
    settings: Optional[CommunityVisibility] = None


@router.get("")
async def list_community(
    current_user_id: str = Depends(get_current_user_id),
    service: PortfolioCommunityService = Depends(get_portfolio_community_service),
):
    try:
        return await service.list_members(current_user_id)
    except Exception:
        logger.exception("Failed to list community portfolios")
        raise HTTPException(
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to load community portfolios",
        )


@router.get("/membership")
async def get_membership(
    current_user_id: str = Depends(get_current_user_id),
    service: PortfolioCommunityService = Depends(get_portfolio_community_service),
):
    try:
        return await service.get_membership(current_user_id)
    except Exception:
        logger.exception("Failed to read community membership")
        raise HTTPException(
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to read community membership",
        )


@router.put("/membership")
async def set_membership(
    request: MembershipRequest,
    current_user_id: str = Depends(get_current_user_id),
    service: PortfolioCommunityService = Depends(get_portfolio_community_service),
):
    settings = request.settings.model_dump(exclude_none=True) if request.settings else None
    try:
        return await service.set_membership(current_user_id, request.listed, settings)
    except CommunityNotAvailable:
        raise HTTPException(
            status_code=http_status.HTTP_409_CONFLICT,
            detail="Connect or import a portfolio before sharing it",
        )
    except Exception:
        logger.exception("Failed to update community membership")
        raise HTTPException(
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update community membership",
        )


@router.get("/members/{user_id}")
async def get_community_member(
    user_id: str,
    current_user_id: str = Depends(get_current_user_id),
    service: PortfolioCommunityService = Depends(get_portfolio_community_service),
):
    try:
        member = await service.get_member(user_id, current_user_id)
    except Exception:
        logger.exception("Failed to load community portfolio")
        raise HTTPException(
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to load this portfolio",
        )
    if member is None:
        raise HTTPException(
            status_code=http_status.HTTP_404_NOT_FOUND,
            detail="This portfolio is not shared in the community",
        )
    return member
