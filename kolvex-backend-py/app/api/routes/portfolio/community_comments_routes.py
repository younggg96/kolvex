"""Comments on a community member's shared holdings."""

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from starlette import status as http_status

from app.api.dependencies.auth import get_current_user_id, verify_admin
from app.services.portfolio.community_comments import (
    ADMIN_STATUSES,
    MANAGE_SCOPES,
    MAX_LENGTH,
    CommentInvalid,
    CommentNotAllowed,
    CommentRateLimited,
    CommentsClosed,
    CommentsNotFound,
    CommunityCommentsService,
    get_community_comments_service,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/community")


class CommentRequest(BaseModel):
    body: str = Field(..., min_length=1, max_length=MAX_LENGTH)
    parent_id: Optional[str] = None


def _error(exc: Exception) -> HTTPException:
    if isinstance(exc, CommentsNotFound):
        return HTTPException(http_status.HTTP_404_NOT_FOUND, "Comments are not available here")
    if isinstance(exc, CommentsClosed):
        return HTTPException(http_status.HTTP_403_FORBIDDEN, "Comments are turned off")
    if isinstance(exc, CommentNotAllowed):
        return HTTPException(http_status.HTTP_403_FORBIDDEN, "You can't delete this comment")
    if isinstance(exc, CommentInvalid):
        return HTTPException(http_status.HTTP_400_BAD_REQUEST, str(exc))
    if isinstance(exc, CommentRateLimited):
        return HTTPException(
            http_status.HTTP_429_TOO_MANY_REQUESTS, "Too many comments; wait a minute"
        )
    logger.exception("Community comments request failed", exc_info=exc)
    return HTTPException(http_status.HTTP_500_INTERNAL_SERVER_ERROR, "Comments request failed")


@router.get("/members/{user_id}/comments")
async def list_comments(
    user_id: str,
    before: Optional[str] = Query(None, description="created_at of the last comment seen"),
    current_user_id: str = Depends(get_current_user_id),
    service: CommunityCommentsService = Depends(get_community_comments_service),
):
    try:
        return await service.list_comments(user_id, current_user_id, before)
    except Exception as exc:
        raise _error(exc)


@router.post("/members/{user_id}/comments", status_code=http_status.HTTP_201_CREATED)
async def create_comment(
    user_id: str,
    request: CommentRequest,
    current_user_id: str = Depends(get_current_user_id),
    service: CommunityCommentsService = Depends(get_community_comments_service),
):
    try:
        return await service.create_comment(
            user_id, current_user_id, request.body, request.parent_id
        )
    except Exception as exc:
        raise _error(exc)


@router.delete("/comments/{comment_id}", status_code=http_status.HTTP_204_NO_CONTENT)
async def delete_comment(
    comment_id: str,
    current_user_id: str = Depends(get_current_user_id),
    service: CommunityCommentsService = Depends(get_community_comments_service),
):
    try:
        await service.delete_comment(comment_id, current_user_id)
    except Exception as exc:
        raise _error(exc)
    return Response(status_code=http_status.HTTP_204_NO_CONTENT)


@router.get("/comments/mine")
async def list_my_comments(
    scope: str = Query("received", pattern="^(" + "|".join(MANAGE_SCOPES) + ")$"),
    before: Optional[str] = None,
    current_user_id: str = Depends(get_current_user_id),
    service: CommunityCommentsService = Depends(get_community_comments_service),
):
    """Comments on my page ("received") or written by me ("posted"), for Settings."""
    try:
        return await service.list_mine(current_user_id, scope, before)
    except Exception as exc:
        raise _error(exc)


@router.get("/admin/comments")
async def admin_list_comments(
    status: str = Query("active", pattern="^(" + "|".join(ADMIN_STATUSES) + ")$"),
    q: Optional[str] = Query(None, max_length=100),
    before: Optional[str] = None,
    admin_id: str = Depends(verify_admin),
    service: CommunityCommentsService = Depends(get_community_comments_service),
):
    try:
        return await service.admin_list(admin_id, status, q, before)
    except Exception as exc:
        raise _error(exc)


@router.post("/admin/comments/{comment_id}/restore", status_code=http_status.HTTP_204_NO_CONTENT)
async def admin_restore_comment(
    comment_id: str,
    _admin_id: str = Depends(verify_admin),
    service: CommunityCommentsService = Depends(get_community_comments_service),
):
    try:
        await service.restore_comment(comment_id)
    except Exception as exc:
        raise _error(exc)
    return Response(status_code=http_status.HTTP_204_NO_CONTENT)
