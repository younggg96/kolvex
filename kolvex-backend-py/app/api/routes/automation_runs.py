"""Read-only administrator view of content automation and a write-only reporting API."""

import asyncio
import hmac
import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Response, status
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from app.api.dependencies.auth import verify_admin
from app.core.config import settings
from app.core.redis import get_redis
from app.core.supabase import get_supabase_service
from app.services import youtube_auto_import
from app.services.options_activity import service as options_service
from app.services.options_activity import store as options_store

logger = logging.getLogger(__name__)
admin_router = APIRouter(prefix="/automation-runs")
reporter_router = APIRouter(prefix="/automation-reports", tags=["Automation Reports"])
MachineJob = Literal["x", "xhs", "fear-greed"]
RunnableJob = Literal["x", "x-sentiment", "xhs", "fear-greed", "youtube", "options"]
Code = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{0,39}$")]
Identifier = Annotated[str, Field(pattern=r"^[a-zA-Z0-9_.:+-]{1,80}$")]
ClockTime = Annotated[str, Field(pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")]
RunStatus = Literal["running", "complete", "partial", "failed", "skipped", "test", "queued"]
REPORT_TTL = 30 * 86400
MACHINE_JOBS = ("x", "xhs", "fear-greed")
# Request name -> the reported job it runs as. x-sentiment builds missing X sentiment
# digests; it shares the X worker's lock, so it never runs next to a collection.
MACHINE_RUNS = {"x": "x", "x-sentiment": "x", "xhs": "xhs", "fear-greed": "fear-greed"}
MAX_RUNS = 12
MAC_REPORT = "automation-runs:v1:mac"
PERSON_REPORT = "automation-runs:v1:person-updates"
# One key per Mac job; the reporter claims it on its next report and starts the launchd job.
RUN_REQUEST = "automation-runs:v1:run-request:"
RUN_REQUEST_TTL = 15 * 60
REPORT_STALE_AFTER = timedelta(minutes=20)


class ReportModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class RunEvent(ReportModel):
    code: Code
    count: int | None = Field(default=None, ge=0)
    subject: str | None = Field(default=None, pattern=r"^[a-zA-Z0-9_]{1,25}$")


class Run(ReportModel):
    id: Identifier
    status: RunStatus
    started_at: AwareDatetime | None = None
    finished_at: AwareDatetime | None = None
    events: list[RunEvent] = Field(default_factory=list, max_length=80)


class Schedule(ReportModel):
    interval_minutes: int | None = Field(default=None, ge=1, le=10080)
    times: list[ClockTime] = Field(default_factory=list, max_length=24)
    timezone: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_+/-]{1,80}$")
    next_run_at: AwareDatetime | None = None


class Snapshot(ReportModel):
    state: Literal["idle", "running", "disabled", "not_loaded", "unknown", "external"]
    schedule: Schedule = Field(default_factory=Schedule)
    exit_code: int | None = None
    runs: list[Run] = Field(default_factory=list, max_length=MAX_RUNS)


def require_reporter(token: str | None, expected: str) -> None:
    if not expected:
        raise HTTPException(503, "reporter_not_configured")
    if not token or not hmac.compare_digest(token.encode(), expected.encode()):
        raise HTTPException(401, "invalid_reporter_token")


def machine_reporter(x_reporter_token: Annotated[str | None, Header()] = None) -> None:
    require_reporter(x_reporter_token, settings.AUTOMATION_REPORTER_TOKEN)


def person_reporter(x_reporter_token: Annotated[str | None, Header()] = None) -> None:
    require_reporter(x_reporter_token, settings.PERSON_UPDATES_REPORTER_TOKEN)


async def claim_run_requests() -> list[str]:
    """Hand pending admin "run now" requests to the reporter, at most once each."""
    redis = get_redis()
    claimed = []
    for job in MACHINE_RUNS:
        key = RUN_REQUEST + job
        if await redis.get_json(key) is not None and await redis.delete(key):
            claimed.append(job)
    return claimed


@reporter_router.put("/mac", dependencies=[Depends(machine_reporter)])
async def put_machine_report(snapshots: dict[MachineJob, Snapshot]) -> dict:
    if set(snapshots) != set(MACHINE_JOBS):
        raise HTTPException(422, "incomplete_machine_snapshot")
    reported_at = datetime.now(timezone.utc).isoformat()
    payload = {
        "reported_at": reported_at,
        "jobs": {job: snapshot.model_dump(mode="json") for job, snapshot in snapshots.items()},
    }
    if not await get_redis().set_json(MAC_REPORT, payload, ttl=REPORT_TTL):
        raise HTTPException(503, "report_store_unavailable")
    return {"run_requests": await claim_run_requests()}


@reporter_router.put("/person-updates", status_code=204, dependencies=[Depends(person_reporter)])
async def put_person_report(snapshot: Snapshot) -> Response:
    payload = {
        "reported_at": datetime.now(timezone.utc).isoformat(),
        **snapshot.model_dump(mode="json"),
    }
    if not await get_redis().set_json(PERSON_REPORT, payload, ttl=REPORT_TTL):
        raise HTTPException(503, "report_store_unavailable")
    return Response(status_code=204)


async def read_reported_jobs(now: datetime) -> dict:
    redis = get_redis()
    mac, person = await asyncio.gather(
        redis.get_json(MAC_REPORT),
        redis.get_json(PERSON_REPORT),
    )
    missing_state = "waiting"
    if (mac is None or person is None) and (await redis.health_check())["status"] != "healthy":
        missing_state = "unavailable"
    requests = dict(
        zip(
            MACHINE_RUNS,
            await asyncio.gather(*(redis.get_json(RUN_REQUEST + run) for run in MACHINE_RUNS)),
            strict=True,
        )
    )
    jobs = {}
    for job in MACHINE_JOBS:
        if not mac:
            jobs[job] = {"state": missing_state, "runs": []}
        else:
            reported_at = mac["reported_at"]
            stale = now - datetime.fromisoformat(reported_at) > REPORT_STALE_AFTER
            jobs[job] = {**mac["jobs"][job], "reported_at": reported_at, "stale": stale}
        if request := requests[job]:
            jobs[job]["run_requested_at"] = request["requested_at"]
    if request := requests["x-sentiment"]:
        jobs["x"]["sentiment_requested_at"] = request["requested_at"]
    jobs["person-updates"] = person or {"state": missing_state, "runs": []}
    return jobs


YOUTUBE_RUN_STATUS = {
    "succeeded": "complete",
    "partial": "partial",
    "failed": "failed",
    "running": "running",
    "queued": "queued",
}


def read_youtube(now: datetime) -> dict:
    status = youtube_auto_import.admin_status(
        youtube_auto_import.YouTubeAutoImportStore(get_supabase_service()), now
    )
    runs = []
    for result in status["runs"]:
        events = []
        videos = result.get("videos") or []
        if videos:
            events = [
                {
                    "code": "imported",
                    "count": sum(video["status"] == "imported" for video in videos),
                },
                {
                    "code": "video_failures",
                    "count": sum(video["status"] != "imported" for video in videos),
                },
            ]
        progress = (result.get("progress") or {}).get("stage")
        if result["status"] == "running" and progress in {"discover", "transcribe", "analyze"}:
            events.append({"code": progress})
        if result.get("error"):
            events.append({"code": "error"})
        runs.append(
            {
                "id": result["id"],
                "status": YOUTUBE_RUN_STATUS[result["status"]],
                "started_at": result["started_at"] or result["created_at"],
                "finished_at": result["finished_at"],
                "events": events,
            }
        )
    return {
        "state": (
            "disabled"
            if not status["configured"]
            else "online"
            if status["worker"]["online"]
            else "offline"
        ),
        "schedule": status["schedule"],
        "reported_at": status["worker"]["last_seen_at"],
        "runs": runs,
    }


async def read_options() -> dict:
    rows = await options_store.list_all(get_supabase_service(), MAX_RUNS)
    runs = []
    for row in rows:
        failed_symbols = len(row.get("failed_symbols") or [])
        run_status = (
            "skipped" if row["status"] == "skipped" else "partial" if failed_symbols else "complete"
        )
        events = [{"code": row["session"]}]
        if run_status == "skipped":
            events.append({"code": "market_closed"})
        else:
            events.extend(
                [
                    {"code": "symbols_scanned", "count": row["universe_size"]},
                    {"code": "symbol_failures", "count": failed_symbols},
                ]
            )
        runs.append(
            {"id": row["id"], "started_at": row["run_at"], "status": run_status, "events": events}
        )
    enabled = (
        settings.OPTIONS_ACTIVITY_WORKER_ENABLED
        and options_service.options_activity_service.collector.configured
    )
    return {
        "state": "idle" if enabled else "disabled",
        "schedule": {
            "times": [slot.strftime("%H:%M") for slot in options_service.SESSIONS.values()],
            "timezone": options_service.NY.key,
        },
        "runs": runs,
    }


@admin_router.get("")
async def get_automation_runs(response: Response, _: str = Depends(verify_admin)) -> dict:
    response.headers["Cache-Control"] = "private, no-store"
    now = datetime.now(timezone.utc)
    jobs, *server_jobs = await asyncio.gather(
        read_reported_jobs(now),
        asyncio.to_thread(read_youtube, now),
        read_options(),
        return_exceptions=True,
    )
    if isinstance(jobs, BaseException):
        logger.warning("Could not load automation reports (%s)", type(jobs).__name__)
        jobs = {
            job: {"state": "unavailable", "runs": []} for job in (*MACHINE_JOBS, "person-updates")
        }
    for name, result in zip(("youtube", "options"), server_jobs, strict=True):
        if isinstance(result, BaseException):
            logger.warning("Could not load %s automation status (%s)", name, type(result).__name__)
            result = {"state": "unavailable", "runs": []}
        jobs[name] = result
    return {"jobs": jobs}


async def request_machine_run(job: str, admin_id: str, now: datetime) -> dict:
    redis = get_redis()
    mac = await redis.get_json(MAC_REPORT)
    if not mac or now - datetime.fromisoformat(mac["reported_at"]) > REPORT_STALE_AFTER:
        raise HTTPException(status.HTTP_409_CONFLICT, "reporter_offline")
    reported_as = MACHINE_RUNS[job]
    if mac["jobs"][reported_as]["state"] == "running":
        raise HTTPException(status.HTTP_409_CONFLICT, "run_in_progress")
    for other, shared in MACHINE_RUNS.items():
        # Two requests for one worker would start together and one would find it locked.
        if other != job and shared == reported_as and await redis.exists(RUN_REQUEST + other):
            raise HTTPException(status.HTTP_409_CONFLICT, "run_requested")
    request = {"requested_at": now.isoformat(), "requested_by": admin_id}
    if not await redis.set_if_absent(RUN_REQUEST + job, json.dumps(request), RUN_REQUEST_TTL):
        if await redis.exists(RUN_REQUEST + job):
            raise HTTPException(status.HTTP_409_CONFLICT, "run_requested")
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "report_store_unavailable")
    return {"job": job, "status": "requested", "requested_at": request["requested_at"]}


def request_youtube_run(admin_id: str) -> dict:
    if not settings.YOUTUBE_IMPORT_WORKER_TOKEN:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "worker_not_configured")
    store = youtube_auto_import.YouTubeAutoImportStore(get_supabase_service())
    try:
        run = store.create_run("manual", admin_id)
    except youtube_auto_import.RunConflict:
        raise HTTPException(status.HTTP_409_CONFLICT, "run_in_progress")
    return {"job": "youtube", "status": run["status"], "requested_at": run["created_at"]}


def request_options_run(now: datetime) -> dict:
    if not options_service.options_activity_service.collector.configured:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "options_data_not_configured")
    # The latest session that has started today (ET); after-close outside trading hours.
    session = options_service.due_session(now) or "post"
    if not options_service.start_manual_run(session):
        raise HTTPException(status.HTTP_409_CONFLICT, "run_in_progress")
    return {"job": "options", "status": "running", "requested_at": now.isoformat()}


@admin_router.post("/{job}/run", status_code=202)
async def run_job_now(job: RunnableJob, admin_id: str = Depends(verify_admin)) -> dict:
    """Start one automation job now, outside its schedule."""
    now = datetime.now(timezone.utc)
    if job == "youtube":
        return await asyncio.to_thread(request_youtube_run, admin_id)
    if job == "options":
        return request_options_run(now)
    return await request_machine_run(job, admin_id, now)
