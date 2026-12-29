"""Automatic YouTube stock-opinion import.

A local worker (side-projects/youtube-notes/auto_import.py) polls this backend,
fetches transcripts of the creators' untracked videos, and posts each transcript
here. The backend analyzes it with DeepSeek, then imports the result through the
same validation and upsert path as the admin JSON upload.

Runs are created by an admin ("run now") or at each configured local time of day;
the worker creates the scheduled run on its first poll after that time.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

import httpx

from app.core.config import settings
from app.services.llm_usage import record_response
from app.services.youtube_stock_opinions import YouTubeStockOpinionService
from app.services.youtube_topic_views import (
    TOPIC_KEYS,
    YouTubeTopicViewStore,
    clean_topic_views,
    rows_for_video,
)
from supabase import Client

logger = logging.getLogger(__name__)

RUNS = "youtube_auto_import_runs"
WORKER = "youtube_auto_import_worker"
# A running run with no worker heartbeat for this long is marked failed (worker died or Mac slept).
STALE_AFTER = timedelta(minutes=30)
# The worker polls every minute; older than this it is shown as offline.
WORKER_ONLINE_WITHIN = timedelta(minutes=3)
MAX_TRANSCRIPT_CHARS = 150_000
# DeepSeek keeps a slow request alive with blank lines, so the HTTP read timeout alone never ends it.
ANALYSIS_TIMEOUT_SECONDS = 900
DEEPSEEK_URL = "https://api.deepseek.com/v1/chat/completions"

_TEMPLATE = {
    "channel": {
        "id": "CHANNEL_ID",
        "title": "CREATOR_NAME",
        "handle": "@creator",
        "url": "https://www.youtube.com/@creator",
    },
    "video": {
        "id": "VIDEO_ID",
        "title": "VIDEO_TITLE",
        "url": "https://www.youtube.com/watch?v=VIDEO_ID",
        "published_at": "2026-10-06T15:00:00Z",
        "analyzed_at": "2026-10-06T16:00:00Z",
    },
    "model": "MODEL",
    "summary": "VIDEO_OR_MACRO_ANALYSIS",
    "opinions": [
        {
            "ticker": "NVDA",
            "company_name": "NVIDIA",
            "sentiment": "bullish",
            "direction_score": 60,
            "confidence": 0.85,
            "time_horizon": "3-6 months",
            "summary": "CREATOR_VIEW",
            "thesis": "REASONING",
            "key_points": ["KEY_POINT"],
            "risks": ["RISK"],
            "price_targets": [{"label": "base", "value": 165}],
        }
    ],
    "topic_views": [
        {
            "category": "rates",
            "topic_key": "fed_policy",
            "topic": "美联储 加息",
            "claim": "CREATOR_CLAIM_WITH_NUMBERS_AND_CONDITIONS",
            "stance": "偏鹰",
            "market_impact": "negative",
            "time_horizon": "1 月议息会议前",
            "related_tickers": [],
            "evidence_quote": "TRANSCRIPT_SENTENCE_VERBATIM",
        }
    ],
}

# Same contract as the admin page's Gemini prompt, adapted to a transcript with supplied metadata.
SYSTEM_PROMPT = (
    "Analyze the supplied YouTube video transcript and extract only stock opinions explicitly expressed by its creator. "
    "Return a single JSON object matching the template below, with no Markdown fences. "
    "The channel and video metadata are supplied by the user message and are authoritative; copy them exactly and never invent missing facts. "
    "The transcript comes from automatic captions or speech recognition, so company names and tickers may be misrecognized; "
    "only output a ticker when you are confident which listed stock the creator means. "
    "Use one opinions entry per stock ticker and combine repeated mentions in the same video. "
    "sentiment must be bullish, bearish, neutral or mixed. direction_score uses -100 to 100 (bearish negative, bullish positive); confidence uses 0 to 1. "
    "Do not infer a directional view from a mere stock mention. "
    "Optional facts that are not stated should be omitted; use empty arrays for missing key_points, risks and price_targets. "
    "Summaries and reasoning should be in Chinese. Price targets require a positive numeric value. "
    "Return no stock opinions that are not present in the video. "
    "Include a Chinese video-level summary in summary, covering macroeconomic or market views when present. "
    "For videos without explicit stock opinions, return opinions: [] and keep the video analysis in summary. "
    "Never invent stock opinions to fill the array. "
    "Also extract topic_views: judgments the creator explicitly expresses about subjects other than a single listed company "
    "(macro data, the Fed and rates, Treasuries, the dollar, commodities, fund flows, sectors, the overall market, trading strategy, risks, upcoming events). "
    "A judgment about one company belongs in opinions, never in topic_views. Restating news without a judgment is not a topic view. "
    "category must be one of macro, rates, flows, sector, strategy, risk, event, other. "
    "topic_key must be one of " + ", ".join(TOPIC_KEYS) + "; use other when none fits. "
    "topic is a 2-12 character Chinese label. claim is one Chinese sentence of at most 80 characters "
    "and must keep every number, condition or date the creator gives. "
    "stance is a 2-8 character Chinese phrase. market_impact is the creator's stated effect on US stocks: "
    "positive, negative, neutral or mixed (neutral when not stated). "
    "related_tickers lists at most 5 tickers the creator names for this topic, only when confident. "
    "evidence_quote copies one sentence from the transcript verbatim, in its original language, at most 120 characters. "
    "Return at most 8 topic_views ordered by emphasis, merge views on the same topic, and return topic_views: [] when there are none. "
    "Never invent a topic view to fill the array.\n\n"
    + json.dumps(_TEMPLATE, ensure_ascii=False, indent=2)
)


class AnalysisError(Exception):
    """The model call failed or returned something that is not an import payload."""


class RunConflict(Exception):
    """An ordinary run, or a run for the same creator, is already queued or running."""


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat()


def _parse_time(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _unique_violation(error: Exception) -> bool:
    return getattr(error, "code", None) == "23505" or "23505" in str(error)


def schedule_clock() -> tuple[list[time], ZoneInfo]:
    """Daily run times (sorted) and their timezone, from a comma-separated ``HH:MM`` list."""
    slots = set()
    for part in settings.YOUTUBE_IMPORT_SCHEDULE_TIME.split(","):
        if part.strip():
            hour, minute = (int(value) for value in part.strip().split(":", 1))
            slots.add(time(hour, minute))
    return sorted(slots), ZoneInfo(settings.YOUTUBE_IMPORT_TIMEZONE)


def schedule_due(now: datetime) -> Optional[tuple[date, time]]:
    """Latest of today's run times that has passed at ``now`` (local date and slot).

    None before today's first run time: a slot missed on an earlier day is not caught up.
    """
    slots, zone = schedule_clock()
    local = now.astimezone(zone)
    passed = [slot for slot in slots if slot <= local.time()]
    return (local.date(), passed[-1]) if passed else None


def next_scheduled_at(now: datetime) -> datetime:
    slots, zone = schedule_clock()
    local = now.astimezone(zone)
    for slot in slots:
        candidate = datetime.combine(local.date(), slot, tzinfo=zone)
        if candidate > local:
            return candidate
    return datetime.combine(local.date() + timedelta(days=1), slots[0], tzinfo=zone)


def parse_model_json(content: str) -> Dict[str, Any]:
    text = (content or "").strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        raise AnalysisError("模型没有返回 JSON 对象。")
    try:
        parsed = json.loads(text[start : end + 1])
    except json.JSONDecodeError as e:
        raise AnalysisError(f"模型返回的 JSON 无法解析：{e.msg}") from e
    if not isinstance(parsed, dict):
        raise AnalysisError("模型返回的不是 JSON 对象。")
    return parsed


def build_payload(
    video: Dict[str, Any], analysis: Dict[str, Any], model: str, analyzed_at: datetime
) -> Dict[str, Any]:
    """Keep the model's analysis but take every identity field from the worker's metadata."""
    channel = {"id": video["channel_id"], "title": video["channel_title"]}
    if video.get("channel_handle"):
        channel["handle"] = video["channel_handle"]
    if video.get("channel_url"):
        channel["url"] = video["channel_url"]
    opinions = analysis.get("opinions")
    if opinions is None:
        opinions = []
    return {
        "channel": channel,
        "video": {
            "id": video["video_id"],
            "title": video["title"],
            "url": f"https://www.youtube.com/watch?v={video['video_id']}",
            "published_at": video["published_at"],
            "analyzed_at": _iso(analyzed_at),
        },
        "model": model,
        "summary": analysis.get("summary") if isinstance(analysis.get("summary"), str) else None,
        "opinions": opinions,
    }


async def analyze_transcript(video: Dict[str, Any], transcript: str, model: str) -> Dict[str, Any]:
    if not settings.DEEPSEEK_API_KEY:
        raise AnalysisError("后端没有配置 DEEPSEEK_API_KEY。")
    metadata = {
        "channel": {
            "id": video["channel_id"],
            "title": video["channel_title"],
            "handle": video.get("channel_handle"),
            "url": video.get("channel_url"),
        },
        "video": {
            "id": video["video_id"],
            "title": video["title"],
            "url": f"https://www.youtube.com/watch?v={video['video_id']}",
            "published_at": video["published_at"],
        },
        "model": model,
    }
    user = (
        "Video metadata (authoritative):\n"
        + json.dumps(metadata, ensure_ascii=False, indent=2)
        + "\n\nTranscript:\n"
        + transcript[:MAX_TRANSCRIPT_CHARS]
    )
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(600, connect=20)) as client:
            response = await client.post(
                DEEPSEEK_URL,
                headers={"Authorization": f"Bearer {settings.DEEPSEEK_API_KEY}"},
                json={
                    "model": model,
                    "messages": [
                        {"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "user", "content": user},
                    ],
                    "stream": False,
                },
            )
    except httpx.HTTPError as e:
        raise AnalysisError(f"DeepSeek 请求失败：{type(e).__name__}") from e
    record_response(response, feature="youtube_import", model=model)
    if response.status_code != 200:
        try:
            detail = response.json().get("error", {}).get("message") or ""
        except ValueError:
            detail = ""
        raise AnalysisError(
            f"DeepSeek 返回 {response.status_code}{'：' + detail[:200] if detail else ''}"
        )
    try:
        content = response.json()["choices"][0]["message"]["content"]
    except (ValueError, KeyError, IndexError, TypeError) as e:
        raise AnalysisError("DeepSeek 响应格式无法识别。") from e
    return parse_model_json(content)


def supports_target(version: Optional[str]) -> bool:
    return bool(version and version.isdecimal() and int(version) >= 3)


class YouTubeAutoImportStore:
    def __init__(self, supabase: Client):
        self.supabase = supabase

    # ---------- reads ----------
    def recent_runs(self, limit: int = 10) -> List[Dict[str, Any]]:
        """Every queued or running run plus the latest finished ones, newest first."""

        def read(statuses: List[str], count: int) -> List[Dict[str, Any]]:
            return (
                self.supabase.table(RUNS)
                .select("*")
                .in_("status", statuses)
                .order("created_at", desc=True)
                .limit(count)
                .execute()
            ).data or []

        # A batch of creators can queue more runs than the limit; the running one is the oldest.
        # Active runs are read first: one finishing in between shows up twice, never not at all.
        active = read(["queued", "running"], 200)
        finished = read(["succeeded", "partial", "failed"], limit)
        done = {run["id"] for run in finished}
        runs = [run for run in active if run["id"] not in done] + finished
        return sorted(runs, key=lambda run: run["created_at"], reverse=True)

    def get_run(self, run_id: str) -> Optional[Dict[str, Any]]:
        result = self.supabase.table(RUNS).select("*").eq("id", run_id).limit(1).execute()
        return (result.data or [None])[0]

    def _first_with_status(self, status: str) -> Optional[Dict[str, Any]]:
        result = (
            self.supabase.table(RUNS)
            .select("*")
            .eq("status", status)
            .order("created_at")
            .limit(1)
            .execute()
        )
        return (result.data or [None])[0]

    def worker(self) -> Optional[Dict[str, Any]]:
        result = self.supabase.table(WORKER).select("*").eq("id", 1).limit(1).execute()
        return (result.data or [None])[0]

    # ---------- writes ----------
    def create_run(
        self,
        trigger: str,
        requested_by: Optional[str] = None,
        scheduled_for: Optional[date] = None,
        schedule_slot: Optional[time] = None,
        creator_target: Optional[dict] = None,
    ) -> Dict[str, Any]:
        row = {"trigger": trigger, "status": "queued", "requested_by": requested_by}
        if creator_target:
            row["creator_target"] = creator_target
        if scheduled_for:
            row["scheduled_for"] = scheduled_for.isoformat()
        if schedule_slot:
            row["schedule_slot"] = schedule_slot.strftime("%H:%M")
        try:
            result = self.supabase.table(RUNS).insert(row).execute()
        except Exception as e:
            if _unique_violation(e):
                raise RunConflict() from e
            raise
        return result.data[0]

    def _update(
        self, run_id: str, values: Dict[str, Any], status: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        query = self.supabase.table(RUNS).update(values).eq("id", run_id)
        if status:
            query = query.eq("status", status)
        result = query.execute()
        return (result.data or [None])[0]

    def touch_worker(self, now: datetime, hostname: Optional[str], version: Optional[str]) -> None:
        self.supabase.table(WORKER).upsert(
            {"id": 1, "last_seen_at": _iso(now), "hostname": hostname, "version": version}
        ).execute()

    def fail_stale(self, now: datetime) -> None:
        running = self._first_with_status("running")
        if not running:
            return
        seen = _parse_time(running.get("heartbeat_at")) or _parse_time(running.get("started_at"))
        if seen and now - seen > STALE_AFTER:
            self._update(
                running["id"],
                {
                    "status": "failed",
                    "finished_at": _iso(now),
                    "error": "本地 worker 超过 30 分钟没有响应（可能已退出或电脑休眠）。",
                },
                status="running",
            )

    def claim(
        self, now: datetime, hostname: Optional[str] = None, version: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        """Called by every worker poll: record the heartbeat, enqueue a due scheduled run, hand out work.

        A run already running is returned again so a restarted worker resumes it.
        """
        self.touch_worker(now, hostname, version)
        self.fail_stale(now)
        running = self._first_with_status("running")
        if running:
            return (
                None if running.get("creator_target") and not supports_target(version) else running
            )
        due = schedule_due(now)
        if due:
            try:
                self.create_run("schedule", scheduled_for=due[0], schedule_slot=due[1])
            except RunConflict:
                pass  # This slot already has its run, or an ordinary run is queued or running.
        queued = self._first_with_status("queued")
        if not queued or (queued.get("creator_target") and not supports_target(version)):
            return None
        return self._update(
            queued["id"],
            {
                "status": "running",
                "started_at": _iso(now),
                "heartbeat_at": _iso(now),
                "model": settings.YOUTUBE_IMPORT_MODEL,
            },
            status="queued",
        )

    def heartbeat(
        self, run_id: str, now: datetime, progress: Dict[str, Any]
    ) -> Optional[Dict[str, Any]]:
        return self._update(
            run_id, {"heartbeat_at": _iso(now), "progress": progress}, status="running"
        )

    def append_video(
        self, run: Dict[str, Any], result: Dict[str, Any], now: datetime
    ) -> Optional[Dict[str, Any]]:
        # The analysis took minutes, so start from the run as it is now, not as it was submitted.
        # Only the single worker writes a run, one video at a time, so read-modify-write is safe.
        current = self.get_run(run["id"]) or run
        videos = [
            item
            for item in current.get("videos") or []
            if item.get("video_id") != result["video_id"]
        ]
        return self._update(
            run["id"], {"videos": [*videos, result], "heartbeat_at": _iso(now)}, status="running"
        )

    def finish(
        self,
        run: Dict[str, Any],
        now: datetime,
        worker_error: Optional[str],
        worker_failures: List[Dict[str, Any]],
    ) -> Optional[Dict[str, Any]]:
        videos = list(run.get("videos") or [])
        known = {item["video_id"] for item in videos}
        videos += [
            {"status": "transcript_failed", **item}
            for item in worker_failures
            if item["video_id"] not in known
        ]
        imported = sum(item.get("status") == "imported" for item in videos)
        failed = sum(item.get("status") != "imported" for item in videos)
        if worker_error or failed:
            status = "partial" if imported else "failed"
        else:
            status = "succeeded"
        return self._update(
            run["id"],
            {"status": status, "finished_at": _iso(now), "videos": videos, "error": worker_error},
            status="running",
        )


async def _require_creator(opinions: YouTubeStockOpinionService, channel_id: str) -> None:
    """A run works through a list made at its start; a creator deleted since must stay deleted."""
    if not await asyncio.to_thread(opinions.has_creator, channel_id):
        raise ValueError("该博主已在管理后台删除，未导入。")


async def import_video(
    store: YouTubeAutoImportStore,
    opinions: YouTubeStockOpinionService,
    run: Dict[str, Any],
    video: Dict[str, Any],
    transcript: str,
) -> Dict[str, Any]:
    """Analyze one transcript and import it. Failures are recorded on the run, not raised."""
    model = run.get("model") or settings.YOUTUBE_IMPORT_MODEL
    result: Dict[str, Any] = {
        "video_id": video["video_id"],
        "title": video["title"],
        "channel_title": video["channel_title"],
    }
    try:
        target = run.get("creator_target")
        if target:
            selected = next(
                (v for v in target["videos"] if v["video_id"] == video["video_id"]), None
            )
            if video["channel_id"] != target["channel_id"] or not selected:
                raise ValueError("视频不属于本次导入清单。")
            video = {
                **video,
                **selected,
                **{k: target.get(k) for k in ("channel_title", "channel_handle", "channel_url")},
            }
        # Only a new channel's first successful import can bypass the deletion guard.
        bootstrap = (
            target
            and not target["existing"]
            and not any(item.get("status") == "imported" for item in run.get("videos") or [])
        )
        if not bootstrap:
            await _require_creator(opinions, video["channel_id"])
        analysis = await asyncio.wait_for(
            analyze_transcript(video, transcript, model), ANALYSIS_TIMEOUT_SECONDS
        )
        if not bootstrap:
            await _require_creator(opinions, video["channel_id"])
        payload = build_payload(video, analysis, model, _now())
        if target:
            payload["channel"].update(
                avatar_url=target.get("channel_avatar_url"), follow_uploads=target["follow"]
            )
        # The worker's publish time comes from Kolvex's verified upload coverage; it is the
        # fallback when this server cannot reach YouTube to verify the video itself.
        uploaded = await opinions.upload_import(
            payload,
            uploaded_by=run.get("requested_by"),
            known_publications={video["video_id"]: video["published_at"]},
        )
        tickers = uploaded["videos"][0]["tickers"] if uploaded.get("videos") else []
        result.update(status="imported", tickers=tickers)
        result.update(
            await save_topic_views(opinions.supabase, uploaded, video, analysis, transcript, model)
        )
    except asyncio.TimeoutError:
        minutes = ANALYSIS_TIMEOUT_SECONDS // 60
        result.update(status="failed", error=f"DeepSeek 分析超过 {minutes} 分钟，已放弃。")
    except (AnalysisError, ValueError) as e:
        result.update(status="failed", error=str(e)[:500])
    except Exception:
        logger.exception("YouTube auto import failed for %s", video["video_id"])
        result.update(status="failed", error="导入时出现未知错误，详见后端日志。")
    await asyncio.to_thread(store.append_video, run, result, _now())
    return result


async def save_topic_views(
    supabase: Client,
    uploaded: Dict[str, Any],
    video: Dict[str, Any],
    analysis: Dict[str, Any],
    transcript: str,
    model: str,
) -> Dict[str, Any]:
    """Replace the video's topic views after its stock opinions were imported.

    A failure here is logged and reported on the video's result; the stock opinions stay
    imported, and re-importing the video writes its topic views again.
    """
    views, dropped = clean_topic_views(analysis.get("topic_views"), transcript)
    stored = next(
        (row for row in uploaded.get("rows") or [] if row.get("video_id") == video["video_id"]),
        None,
    )
    if stored is None:
        return {"topic_view_count": 0, "topic_view_dropped": dropped}
    rows = rows_for_video(views, stored, model, stored.get("analyzed_at"))
    try:
        await asyncio.to_thread(
            YouTubeTopicViewStore(supabase).replace_for_video, video["video_id"], rows
        )
    except Exception:
        logger.exception("Could not save topic views of %s", video["video_id"])
        return {
            "topic_view_count": 0,
            "topic_view_dropped": dropped,
            "topic_view_error": "话题观点写入失败，详见后端日志。",
        }
    return {"topic_view_count": len(rows), "topic_view_dropped": dropped}


# Analyses running in this process, by (run id, video id). Railway's edge ends any request after
# 5 minutes and a long transcript takes longer, so the worker submits a video and polls for it.
_video_jobs: Dict[tuple[str, str], asyncio.Task] = {}


def _recorded_result(run: Dict[str, Any], video_id: str) -> Optional[Dict[str, Any]]:
    return next(
        (item for item in run.get("videos") or [] if item.get("video_id") == video_id), None
    )


def start_video_import(
    store: YouTubeAutoImportStore,
    opinions: YouTubeStockOpinionService,
    run: Dict[str, Any],
    video: Dict[str, Any],
    transcript: str,
) -> Dict[str, Any]:
    """Start analyzing a video in the background.

    Submitting the same video again (the worker retries after a lost response) never starts a
    second paid analysis while one is running or after it was imported.
    """
    video_id = video["video_id"]
    key = (run["id"], video_id)
    if key not in _video_jobs:
        recorded = _recorded_result(run, video_id)
        if recorded and recorded.get("status") == "imported":
            return recorded
        task = asyncio.create_task(import_video(store, opinions, run, video, transcript))
        _video_jobs[key] = task

        def finished(done: asyncio.Task) -> None:
            _video_jobs.pop(key, None)
            if not done.cancelled() and done.exception():
                logger.error(
                    "Could not record YouTube auto import of %s",
                    video_id,
                    exc_info=done.exception(),
                )

        task.add_done_callback(finished)
    return {"video_id": video_id, "status": "processing"}


async def video_import_result(
    store: YouTubeAutoImportStore, run_id: str, video_id: str
) -> Optional[Dict[str, Any]]:
    """The video's recorded result, or status "processing" / "interrupted". None without a run."""
    if (run_id, video_id) in _video_jobs:
        return {"video_id": video_id, "status": "processing"}
    # Read after the job check: a job records its result before it leaves _video_jobs.
    run = await asyncio.to_thread(store.get_run, run_id)
    if not run:
        return None
    # No job and no result: the process analyzing it was replaced (a deploy). The paid analysis is
    # not restarted; the worker reports the video as failed and the next run picks it up.
    return _recorded_result(run, video_id) or {"video_id": video_id, "status": "interrupted"}


def admin_status(store: YouTubeAutoImportStore, now: Optional[datetime] = None) -> Dict[str, Any]:
    now = now or _now()
    worker = store.worker()
    seen = _parse_time(worker.get("last_seen_at")) if worker else None
    slots, zone = schedule_clock()
    times = [slot.strftime("%H:%M") for slot in slots]
    return {
        "configured": bool(settings.YOUTUBE_IMPORT_WORKER_TOKEN and settings.DEEPSEEK_API_KEY),
        "worker_token_configured": bool(settings.YOUTUBE_IMPORT_WORKER_TOKEN),
        "model_configured": bool(settings.DEEPSEEK_API_KEY),
        "model": settings.YOUTUBE_IMPORT_MODEL,
        "schedule": {
            "time": ", ".join(times),
            "times": times,
            "timezone": zone.key,
            "next_run_at": _iso(next_scheduled_at(now)),
        },
        "worker": {
            "last_seen_at": _iso(seen) if seen else None,
            "online": bool(seen and now - seen <= WORKER_ONLINE_WITHIN),
            "hostname": worker.get("hostname") if worker else None,
        },
        "runs": store.recent_runs(),
    }
