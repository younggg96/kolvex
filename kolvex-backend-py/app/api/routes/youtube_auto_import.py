"""Automatic YouTube opinion import: admin control + local transcript worker API."""

import asyncio
import hmac
import re
from datetime import date
from typing import Any, Dict, List, Literal, Optional
from urllib.parse import unquote, urlparse

from fastapi import APIRouter, Depends, Header, HTTPException, Path, Query, status
from pydantic import BaseModel, ConfigDict, Field

from app.api.dependencies.auth import verify_admin
from app.core.config import settings
from app.core.supabase import get_supabase_service
from app.services import youtube_auto_import as auto
from app.services.youtube_channel_profiles import (
    channel_identity,
    channel_profiles,
    parse_youtube_time,
)
from app.services.youtube_stock_opinions import YouTubeStockOpinionService
from app.services.youtube_topic_views import CATEGORIES, TOPIC_KEYS, YouTubeTopicViewStore
from supabase import Client

# Mounted under /admin by app.api.routes.admin.
admin_router = APIRouter(prefix="/youtube-auto-import", tags=["Admin"])
worker_router = APIRouter(prefix="/youtube-auto-import/worker", tags=["YouTube Auto Import"])


def get_store(supabase: Client = Depends(get_supabase_service)) -> auto.YouTubeAutoImportStore:
    return auto.YouTubeAutoImportStore(supabase)


def get_opinions(supabase: Client = Depends(get_supabase_service)) -> YouTubeStockOpinionService:
    return YouTubeStockOpinionService(supabase)


def verify_worker(x_worker_token: Optional[str] = Header(default=None)) -> None:
    expected = settings.YOUTUBE_IMPORT_WORKER_TOKEN
    if not expected:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "worker_not_configured")
    # Compare bytes: compare_digest raises on non-ASCII str, e.g. a mistyped token.
    if not x_worker_token or not hmac.compare_digest(x_worker_token.encode(), expected.encode()):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "invalid_worker_token")


# ---------------- admin ----------------


@admin_router.get("/status")
async def get_status(
    admin_id: str = Depends(verify_admin),
    store: auto.YouTubeAutoImportStore = Depends(get_store),
) -> Dict[str, Any]:
    try:
        return await asyncio.to_thread(auto.admin_status, store)
    except Exception as e:
        # PostgREST "table not in schema cache": the migration has not been applied.
        if "PGRST205" in str(e):
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "tables_missing") from e
        raise


@admin_router.get("/topic-views")
async def list_topic_views(
    video_id: Optional[str] = Query(default=None, max_length=20),
    channel_id: Optional[str] = Query(default=None, max_length=40),
    topic_key: Optional[str] = Query(default=None, max_length=40),
    category: Optional[str] = Query(default=None, max_length=20),
    since: Optional[date] = None,
    until: Optional[date] = None,
    limit: int = Query(default=200, ge=1, le=500),
    admin_id: str = Depends(verify_admin),
    supabase: Client = Depends(get_supabase_service),
) -> Dict[str, Any]:
    """Stored topic views, newest first. Read-only; there is no reader page yet."""
    if topic_key and topic_key not in TOPIC_KEYS:
        raise HTTPException(422, "invalid_topic_key")
    if category and category not in CATEGORIES:
        raise HTTPException(422, "invalid_category")
    try:
        rows = await asyncio.to_thread(
            YouTubeTopicViewStore(supabase).list,
            video_id=video_id,
            channel_id=channel_id,
            topic_key=topic_key,
            category=category,
            since=since.isoformat() if since else None,
            until=until.isoformat() if until else None,
            limit=limit,
        )
    except Exception as e:
        if "PGRST205" in str(e):
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "tables_missing") from e
        raise
    return {"topic_views": rows, "topic_keys": TOPIC_KEYS}


@admin_router.post("/run")
async def run_now(
    admin_id: str = Depends(verify_admin),
    store: auto.YouTubeAutoImportStore = Depends(get_store),
) -> Dict[str, Any]:
    if not settings.YOUTUBE_IMPORT_WORKER_TOKEN:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "worker_not_configured")
    try:
        run = await asyncio.to_thread(store.create_run, "manual", admin_id)
    except auto.RunConflict:
        raise HTTPException(status.HTTP_409_CONFLICT, "run_in_progress")
    return {"run": run}


class CreatorRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    channel: str = Field(min_length=1, max_length=300)
    limit: Literal[5, 10, 20, 50] = 10


class CreatorConfirm(CreatorRequest):
    existing: bool
    video_ids: list[str] = Field(min_length=1, max_length=50)
    follow: bool = True


def channel_reference(value: str) -> str:
    if re.match(r"^(?:https?://)?(?:(?:www|m)\.)?youtube\.com/", value, re.I):
        parts = (
            unquote(urlparse(value if "://" in value else "https://" + value).path)
            .strip("/")
            .split("/")
        )
        if parts[0].startswith("@"):
            value = parts[0]
        elif len(parts) >= 2 and parts[0] == "channel":
            value = parts[1]
        else:
            raise HTTPException(422, "invalid_identity")
    elif re.fullmatch(r"[\w.-]{3,30}", value) and not value.startswith("UC"):
        value = "@" + value
    if not channel_identity(value):
        raise HTTPException(422, "invalid_identity")
    return value


@admin_router.post("/creator-preview")
async def preview_creator(
    body: CreatorRequest,
    admin_id: str = Depends(verify_admin),
    opinions: YouTubeStockOpinionService = Depends(get_opinions),
) -> Dict[str, Any]:
    profile = await channel_profiles.get_profile(channel_reference(body.channel))
    if profile["profile_status"] != "available":
        raise HTTPException(422, profile["profile_status"])
    identity = profile["youtube_channel_id"]
    uploads = (
        await channel_profiles.latest_uploads({identity: None}, page_size=body.limit, max_pages=1)
    )[identity]
    if uploads["status"] != "available":
        raise HTTPException(503, uploads["status"])
    existing = await asyncio.to_thread(opinions.creator_import_state, identity)
    videos = [
        v
        for v in uploads["videos"]
        if v["video_id"] not in existing["ids"]
        and v.get("title")
        and parse_youtube_time(v.get("published_at"))
    ]
    return {
        "channel_id": identity,
        "channel_title": profile["channel_title"],
        "channel_handle": profile.get("channel_handle"),
        "channel_url": profile["channel_url"],
        "channel_avatar_url": profile.get("channel_avatar_url"),
        "videos": videos,
        "existing": bool(existing["ids"]),
        "follow": existing["follow"],
    }


@admin_router.post("/creator")
async def add_creator(
    body: CreatorConfirm,
    admin_id: str = Depends(verify_admin),
    store: auto.YouTubeAutoImportStore = Depends(get_store),
    opinions: YouTubeStockOpinionService = Depends(get_opinions),
) -> Dict[str, Any]:
    if not settings.YOUTUBE_IMPORT_WORKER_TOKEN or not settings.DEEPSEEK_API_KEY:
        raise HTTPException(503, "missing_config")
    worker = await asyncio.to_thread(store.worker)
    if not auto.supports_target((worker or {}).get("version")):
        raise HTTPException(409, "worker_update")
    target = await preview_creator(body, admin_id, opinions)
    if (
        target["existing"] != body.existing
        or target["channel_id"] != body.channel
        or body.video_ids != [v["video_id"] for v in target["videos"]]
    ):
        raise HTTPException(409, "selection_changed")
    if not target["existing"]:
        target["follow"] = body.follow
    try:
        run = await asyncio.to_thread(store.create_run, "manual", admin_id, creator_target=target)
    except auto.RunConflict:
        raise HTTPException(409, "creator_queued")
    return {"run": run}


# ---------------- worker ----------------


class ClaimBody(BaseModel):
    model_config = ConfigDict(extra="ignore")
    hostname: Optional[str] = Field(default=None, max_length=200)
    version: Optional[str] = Field(default=None, max_length=50)


class Progress(BaseModel):
    model_config = ConfigDict(extra="forbid")
    stage: str = Field(max_length=40)
    done: int = Field(default=0, ge=0, le=10_000)
    total: int = Field(default=0, ge=0, le=10_000)
    current: Optional[str] = Field(default=None, max_length=300)


class VideoBody(BaseModel):
    model_config = ConfigDict(extra="ignore")
    video_id: str = Field(pattern=r"^[A-Za-z0-9_-]{11}$")
    title: str = Field(min_length=1, max_length=500)
    published_at: str = Field(min_length=10, max_length=40)
    channel_id: str = Field(min_length=1, max_length=100)
    channel_title: str = Field(min_length=1, max_length=200)
    channel_handle: Optional[str] = Field(default=None, max_length=200)
    channel_url: Optional[str] = Field(default=None, max_length=300)
    transcript: str = Field(min_length=20, max_length=400_000)


class WorkerFailure(BaseModel):
    model_config = ConfigDict(extra="ignore")
    video_id: str = Field(pattern=r"^[A-Za-z0-9_-]{11}$")
    title: Optional[str] = Field(default=None, max_length=500)
    channel_title: Optional[str] = Field(default=None, max_length=200)
    error: Optional[str] = Field(default=None, max_length=500)
    # "failed": the transcript was fine but its analysis was interrupted.
    status: Literal["transcript_failed", "failed"] = "transcript_failed"


class FinishBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    error: Optional[str] = Field(default=None, max_length=1000)
    transcript_failures: List[WorkerFailure] = Field(default_factory=list, max_length=500)


async def _running_run(store: auto.YouTubeAutoImportStore, run_id: str) -> Dict[str, Any]:
    run = await asyncio.to_thread(store.get_run, run_id)
    if not run:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "run_not_found")
    if run["status"] != "running":
        raise HTTPException(status.HTTP_409_CONFLICT, "run_not_running")
    return run


@worker_router.post("/claim", dependencies=[Depends(verify_worker)])
async def claim(
    body: ClaimBody,
    store: auto.YouTubeAutoImportStore = Depends(get_store),
    opinions: YouTubeStockOpinionService = Depends(get_opinions),
) -> Dict[str, Any]:
    run = await asyncio.to_thread(store.claim, auto._now(), body.hostname, body.version)
    target = (run or {}).get("creator_target")
    if target:
        # Another run may have imported some of these while this one was queued; analyzing them
        # again would be paid for twice.
        known = await asyncio.to_thread(opinions.creator_import_state, target["channel_id"])
        videos = [v for v in target["videos"] if v["video_id"] not in known["ids"]]
        run = {**run, "creator_target": {**target, "videos": videos}}
    return {"run": run}


@worker_router.post("/runs/{run_id}/heartbeat", dependencies=[Depends(verify_worker)])
async def heartbeat(
    run_id: str, body: Progress, store: auto.YouTubeAutoImportStore = Depends(get_store)
) -> Dict[str, Any]:
    if not await asyncio.to_thread(store.heartbeat, run_id, auto._now(), body.model_dump()):
        raise HTTPException(status.HTTP_409_CONFLICT, "run_not_running")
    return {"ok": True}


@worker_router.post(
    "/runs/{run_id}/videos",
    dependencies=[Depends(verify_worker)],
    status_code=status.HTTP_202_ACCEPTED,
)
async def submit_video(
    run_id: str,
    body: VideoBody,
    store: auto.YouTubeAutoImportStore = Depends(get_store),
    opinions: YouTubeStockOpinionService = Depends(get_opinions),
) -> Dict[str, Any]:
    """Start the analysis and return at once; the worker polls the route below for the result."""
    run = await _running_run(store, run_id)
    video = body.model_dump(exclude={"transcript"})
    return auto.start_video_import(store, opinions, run, video, body.transcript)


@worker_router.get("/runs/{run_id}/videos/{video_id}", dependencies=[Depends(verify_worker)])
async def video_result(
    run_id: str,
    video_id: str = Path(pattern=r"^[A-Za-z0-9_-]{11}$"),
    store: auto.YouTubeAutoImportStore = Depends(get_store),
) -> Dict[str, Any]:
    result = await auto.video_import_result(store, run_id, video_id)
    if result is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "run_not_found")
    return result


@worker_router.post("/runs/{run_id}/finish", dependencies=[Depends(verify_worker)])
async def finish(
    run_id: str, body: FinishBody, store: auto.YouTubeAutoImportStore = Depends(get_store)
) -> Dict[str, Any]:
    run = await _running_run(store, run_id)
    failures = [item.model_dump() for item in body.transcript_failures]
    finished = await asyncio.to_thread(store.finish, run, auto._now(), body.error, failures)
    return {"run": finished}
