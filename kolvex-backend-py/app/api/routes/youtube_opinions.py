"""
YouTube creator stock opinion API routes.
"""

import asyncio
import logging
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Literal, Optional, Union

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Path, Query, status
from pydantic import BaseModel, ConfigDict, Field, StrictStr

from app.api.dependencies.auth import verify_admin
from app.core.config import settings
from app.core.supabase import get_supabase_service
from app.services import creator_distill, opinion_outcomes, opinion_review, theme_opinions
from app.services import youtube_brief_digest as digest
from app.services import youtube_topic_views as topic_views
from app.services.youtube_stock_opinions import YouTubeStockOpinionService
from supabase import Client

logger = logging.getLogger(__name__)


router = APIRouter(prefix="/youtube-opinions", tags=["YouTube Opinions"])

ImportBody = Union[Dict[str, Any], List[Dict[str, Any]]]


class CreatorUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    channel_title: Optional[StrictStr] = None
    channel_handle: Optional[StrictStr] = None
    channel_url: Optional[StrictStr] = None
    channel_avatar_url: Optional[StrictStr] = None


class PriceTargetInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: Optional[StrictStr] = None
    value: float


class OpinionWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ticker: StrictStr
    company_name: Optional[StrictStr] = None
    sentiment: StrictStr
    direction_score: Optional[float] = None
    confidence: Optional[float] = None
    time_horizon: Optional[StrictStr] = None
    thesis: Optional[StrictStr] = None
    summary: StrictStr
    key_points: List[StrictStr] = Field(default_factory=list)
    risks: List[StrictStr] = Field(default_factory=list)
    price_targets: List[PriceTargetInput] = Field(default_factory=list)
    opinion_date: Optional[StrictStr] = None
    video_title: Optional[StrictStr] = None
    video_url: Optional[StrictStr] = None
    video_published_at: Optional[StrictStr] = None


def get_service(
    supabase: Client = Depends(get_supabase_service),
) -> YouTubeStockOpinionService:
    return YouTubeStockOpinionService(supabase)


@router.get("/creators")
def list_creators(
    admin_id: str = Depends(verify_admin),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    return {"creators": service.list_creators()}


@router.patch("/creators/{channel_id}")
def update_creator(
    channel_id: str,
    payload: CreatorUpdate,
    admin_id: str = Depends(verify_admin),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    try:
        return service.update_creator(channel_id, payload.model_dump(exclude_unset=True))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except LookupError:
        raise HTTPException(status_code=404, detail="Creator not found")


@router.delete("/creators/{channel_id}")
def delete_creator(
    channel_id: str,
    admin_id: str = Depends(verify_admin),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    """Admin only: permanently remove a creator with all their videos and opinions."""
    try:
        return service.delete_creator(channel_id)
    except LookupError:
        raise HTTPException(status_code=404, detail="Creator not found")


@router.get("/coverage")
async def get_youtube_upload_coverage(
    service: YouTubeStockOpinionService = Depends(get_service),
):
    """Compare imported videos with each creator's latest public YouTube uploads."""
    try:
        return await service.get_upload_coverage()
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to check YouTube uploads: {str(e)}",
        )


@router.get("/dashboard")
async def get_youtube_opinions_dashboard(
    ticker: Optional[str] = Query(default=None, max_length=20),
    channel_id: Optional[str] = Query(default=None),
    sentiment: Optional[str] = Query(default=None),
    date_from: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    date_to: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    limit: int = Query(default=80, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    """Return dashboard aggregates for YouTube stock opinions."""
    try:
        return await service.get_dashboard(
            ticker=ticker,
            channel_id=channel_id,
            sentiment=sentiment,
            date_from=date_from,
            date_to=date_to,
            limit=limit,
            offset=offset,
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to load YouTube opinions: {str(e)}",
        )


@router.get("/activity")
async def get_youtube_opinion_activity(
    date_from: date,
    date_to: date,
    ticker: Optional[str] = Query(default=None, pattern=r"^[A-Za-z0-9^][A-Za-z0-9.^=-]{0,19}$"),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    """Read source-linked stock opinions for a bounded publication-date window."""
    if not 0 <= (date_to - date_from).days < 35:
        raise HTTPException(status_code=422, detail="Select a date range of at most 35 days")
    try:
        return await service.get_opinion_activity(
            date_from.isoformat(), date_to.isoformat(), ticker=ticker
        )
    except Exception as exc:
        logger.exception("YouTube opinion activity read failed")
        raise HTTPException(status_code=503, detail="Opinion activity unavailable") from exc


@router.get("/videos")
async def get_youtube_video_feed(
    limit: int = Query(default=20, ge=1, le=40),
    offset: int = Query(default=0, ge=0),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    """Page complete videos by publication time, including every stock opinion."""
    try:
        return await service.get_video_feed(limit=limit, offset=offset)
    except Exception:
        raise HTTPException(status_code=500, detail="Failed to load video opinions")


@router.get("/stocks/{ticker}")
async def get_youtube_stock_detail(
    ticker: str,
    date_from: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    date_to: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    """Return creator and day-level opinion detail for a single ticker."""
    try:
        return await service.get_stock_detail(
            ticker=ticker,
            date_from=date_from,
            date_to=date_to,
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to load stock opinion detail: {str(e)}",
        )


@router.get("/review")
async def get_youtube_opinion_review(
    service: YouTubeStockOpinionService = Depends(get_service),
):
    """How stocks moved after bullish and bearish opinions, across all opinions (versus SPY)."""
    try:
        return await asyncio.to_thread(opinion_review.get_review, service.all_rows)
    except opinion_review.ReviewUnavailable as e:
        logger.info("Opinion review not ready: %s", e)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="building" if str(e) == "building" else "Review is temporarily unavailable",
        )
    except Exception:
        logger.exception("Failed to load opinion review")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to load opinion review",
        )


def _review_unavailable(error: "opinion_review.ReviewUnavailable") -> HTTPException:
    logger.info("Opinion review not ready: %s", error)
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="building" if str(error) == "building" else "Review is temporarily unavailable",
    )


@router.get("/review/opinions")
async def get_youtube_opinion_review_opinions(
    horizon: int = Query(..., description="Trading sessions held: 5 or 20"),
    sentiment: str = Query(..., pattern="^(bullish|bearish)$"),
    low: Optional[float] = Query(None, description="Inclusive lower bound, percent vs SPY"),
    high: Optional[float] = Query(None, description="Exclusive upper bound, percent vs SPY"),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    """The opinions behind one bar of the review histogram, newest first."""
    try:
        return await asyncio.to_thread(
            opinion_review.opinions_in_bin, service.all_rows, horizon, sentiment, low, high
        )
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unknown horizon"
        )
    except opinion_review.ReviewUnavailable as e:
        raise _review_unavailable(e)


@router.get("/review/creators")
async def get_youtube_review_creators(service: YouTubeStockOpinionService = Depends(get_service)):
    """Creators with scored opinions and fixed-horizon directional counts."""
    try:
        return await asyncio.to_thread(opinion_review.review_creators, service.all_rows)
    except opinion_review.ReviewUnavailable as e:
        raise _review_unavailable(e)


@router.get("/review/creators/{channel_id}")
async def get_youtube_review_creator_opinions(
    channel_id: str,
    service: YouTubeStockOpinionService = Depends(get_service),
):
    """One creator's opinions, each with the stock and SPY move after 5 and 20 sessions."""
    try:
        return await asyncio.to_thread(
            opinion_review.creator_opinions, service.all_rows, channel_id
        )
    except opinion_review.ReviewUnavailable as e:
        raise _review_unavailable(e)


@router.get("/creators/{channel_id}/review")
async def get_youtube_creator_review(
    channel_id: str,
    service: YouTubeStockOpinionService = Depends(get_service),
):
    """One creator's price-after-opinion card, behind the sample and time-span gates."""
    try:
        return await asyncio.to_thread(opinion_review.creator_review, service.all_rows, channel_id)
    except opinion_review.ReviewUnavailable as e:
        raise _review_unavailable(e)


@router.get("/stocks/{ticker}/outcomes")
async def get_youtube_stock_outcomes(
    ticker: str,
    service: YouTubeStockOpinionService = Depends(get_service),
):
    """What the stock did after each opinion on it (5 and 20 sessions, versus SPY)."""
    try:
        rows = await asyncio.to_thread(service.ticker_rows, ticker)
        return await asyncio.to_thread(opinion_outcomes.stock_outcomes, ticker, rows)
    except opinion_outcomes.PricesUnavailable as e:
        logger.warning("Opinion outcomes unavailable for %s: %s", ticker, e)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Price data is temporarily unavailable",
        )
    except Exception:
        logger.exception("Failed to load opinion outcomes for %s", ticker)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to load opinion outcomes",
        )


TopicWindow = Literal["1d", "7d", "30d"]
TOPIC_VIEW_COLUMNS = (
    topic_views.TRENDING_COLUMNS
    + ",category,topic,stance,time_horizon,related_tickers,evidence_quote"
)


def _creator_names(service: YouTubeStockOpinionService) -> Dict[str, Dict[str, Any]]:
    return {
        creator["channel_id"]: {
            "channel_title": creator.get("channel_title"),
            "channel_avatar_url": creator.get("channel_avatar_url"),
            "subscriber_count": creator.get("subscriber_count"),
        }
        for creator in service.list_creators()
    }


def _named(row: Dict[str, Any], names: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    empty = {"channel_title": None, "channel_avatar_url": None, "subscriber_count": None}
    return {**row, **names.get(row["channel_id"], empty)}


async def _topic_read(read):
    """Run a topic-view read; a missing table or partial read is a 503, never partial data."""
    try:
        return await asyncio.to_thread(read)
    except topic_views.IncompleteRead as e:
        logger.error("Topic views read incomplete: %s", e)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "topics_incomplete") from e
    except Exception as e:
        if "PGRST205" in str(e):
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "topics_unavailable") from e
        logger.exception("Failed to load topic views")
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "topics_failed") from e


@router.get("/topics/trending")
async def get_trending_topics(
    window: TopicWindow = "7d",
    supabase: Client = Depends(get_supabase_service),
    service: YouTubeStockOpinionService = Depends(get_service),
) -> Dict[str, Any]:
    """Topics the most creators discussed in the window, compared with the period before it."""
    now = datetime.now(timezone.utc)
    store = topic_views.YouTubeTopicViewStore(supabase)
    length = topic_views.WINDOWS[window]
    rows = await _topic_read(lambda: store.rows_published_between(now - 2 * length, now))
    since = await _topic_read(store.first_opinion_date)
    names = await _topic_read(lambda: _creator_names(service))
    result = topic_views.trending_topics(rows, window, now)
    for topic in result["topics"]:
        topic["latest"] = _named(topic["latest"], names)
    result["coverage"]["since"] = since
    return result


@router.get("/topics/{topic_key}/views")
async def get_topic_views(
    topic_key: str = Path(max_length=40),
    window: TopicWindow = "7d",
    supabase: Client = Depends(get_supabase_service),
    service: YouTubeStockOpinionService = Depends(get_service),
) -> Dict[str, Any]:
    """Each creator's newest view on one topic in the window, newest first."""
    if topic_key not in topic_views.TOPIC_KEYS:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "unknown_topic")
    now = datetime.now(timezone.utc)
    store = topic_views.YouTubeTopicViewStore(supabase)
    start = now - topic_views.WINDOWS[window]
    rows = await _topic_read(
        lambda: store.rows_published_between(start, now, TOPIC_VIEW_COLUMNS, topic_key)
    )
    names = await _topic_read(lambda: _creator_names(service))
    return {
        "topic_key": topic_key,
        "label": topic_views.TOPIC_KEYS[topic_key],
        "window": window,
        "views": [_named(row, names) for row in topic_views.topic_creator_views(rows)],
    }


@router.get("/themes/{theme_key}")
async def get_theme_opinions(
    theme_key: str,
    supabase: Client = Depends(get_supabase_service),
    service: YouTubeStockOpinionService = Depends(get_service),
) -> Dict[str, Any]:
    """Creators' newest views on each stock of a heatmap theme over the last 30 days."""
    theme = theme_opinions.find_theme(theme_key)
    if theme is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "unknown_theme")
    try:
        result = await asyncio.to_thread(
            theme_opinions.load, supabase, theme, datetime.now(timezone.utc)
        )
        names = await asyncio.to_thread(_creator_names, service)
    except topic_views.IncompleteRead as e:
        logger.error("Theme opinion read incomplete: %s", e)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "theme_incomplete") from e
    except Exception as e:
        logger.exception("Failed to load opinions for theme %s", theme_key)
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "theme_failed") from e
    for stock in result["stocks"]:
        for view in stock["views"]:
            # The directory has the current name and avatar; keep the stored name as a fallback.
            known = names.get(view["channel_id"], {})
            view["channel_title"] = known.get("channel_title") or view["channel_title"]
            view["channel_avatar_url"] = known.get("channel_avatar_url")
    return result


@router.get("/digest")
async def get_opinion_digest(
    until: Optional[datetime] = None,
    supabase: Client = Depends(get_supabase_service),
    service: YouTubeStockOpinionService = Depends(get_service),
) -> Dict[str, Any]:
    """Top topics and stocks creators discussed in the 24 hours before ``until`` (default now).

    Used under each daily brief. Topics are null when the topic table is not there yet; the
    stocks still show.
    """
    now = datetime.now(timezone.utc)
    try:
        end = digest.window_end(until, now)
    except digest.InvalidUntil as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "invalid_until") from e
    start = end - digest.WINDOW
    try:
        stock_rows = await asyncio.to_thread(digest.stock_rows_between, supabase, start, end)
    except topic_views.IncompleteRead as e:
        logger.error("Opinion digest read incomplete: %s", e)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "digest_incomplete") from e
    except Exception as e:
        logger.exception("Failed to load the opinion digest")
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "digest_failed") from e

    store = topic_views.YouTubeTopicViewStore(supabase)
    topics: Optional[List[Dict[str, Any]]] = None
    topics_since: Optional[str] = None
    try:
        topic_rows = await _topic_read(
            lambda: store.rows_published_between(start - digest.WINDOW, end)
        )
        topics_since = await _topic_read(store.first_opinion_date)
        topics = topic_views.trending_topics(topic_rows, "1d", end)["topics"][: digest.MAX_TOPICS]
    except HTTPException as e:
        # Before the topic-view migration only the topics are missing; the stocks still show.
        if e.detail != "topics_unavailable":
            raise
    names = await _topic_read(lambda: _creator_names(service))
    for topic in topics or []:
        topic["latest"] = _named(topic["latest"], names)
    stocks = digest.top_stocks(stock_rows, start, end)
    for stock in stocks:
        latest = stock["latest"]
        named = names.get(latest["channel_id"], {})
        latest["channel_title"] = named.get("channel_title") or latest.get("channel_title")
        latest["channel_avatar_url"] = named.get("channel_avatar_url")
    return {
        "range": {"from": digest.iso(start), "to": digest.iso(end)},
        "coverage": {**digest.coverage(stock_rows, start, end), "topics_since": topics_since},
        "topics": topics,
        "stocks": stocks,
    }


@router.get("/creators/{channel_id}/latest-video")
def get_creator_latest_video(
    channel_id: str,
    service: YouTubeStockOpinionService = Depends(get_service),
):
    return service.get_creator_latest_video(channel_id)


@router.get("/creators/{channel_id}/videos/{video_id}")
def get_creator_video(
    channel_id: str,
    video_id: str = Path(pattern=r"^[A-Za-z0-9_-]{1,128}$"),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    return service.get_creator_video(channel_id, video_id)


@router.get("/creators/{channel_id}/opinions")
def list_creator_opinions(
    channel_id: str,
    admin_id: str = Depends(verify_admin),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    try:
        return service.list_creator_opinions(channel_id)
    except LookupError:
        raise HTTPException(status_code=404, detail="Creator not found")


@router.post("/creators/{channel_id}/opinions")
def create_creator_opinion(
    channel_id: str,
    payload: OpinionWrite,
    admin_id: str = Depends(verify_admin),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    try:
        return service.create_opinion(channel_id, payload.model_dump(), uploaded_by=admin_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except LookupError:
        raise HTTPException(status_code=404, detail="Creator not found")


@router.patch("/opinions/{opinion_id}")
def update_opinion(
    opinion_id: str,
    payload: OpinionWrite,
    admin_id: str = Depends(verify_admin),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    try:
        return service.update_opinion(opinion_id, payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except LookupError:
        raise HTTPException(status_code=404, detail="Opinion not found")


@router.delete("/opinions/{opinion_id}")
def delete_opinion(
    opinion_id: str,
    admin_id: str = Depends(verify_admin),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    try:
        return service.delete_opinion(opinion_id)
    except LookupError:
        raise HTTPException(status_code=404, detail="Opinion not found")


@router.get("/creators/{channel_id}/profile")
async def get_creator_public_profile(
    channel_id: str,
    service: YouTubeStockOpinionService = Depends(get_service),
):
    try:
        return await service.get_creator_profile(channel_id)
    except LookupError:
        raise HTTPException(status_code=404, detail="Creator not found")


def get_distill_store(
    supabase: Client = Depends(get_supabase_service),
) -> creator_distill.DistillationStore:
    return creator_distill.DistillationStore(supabase)


@router.get("/creators/{channel_id}/distillation")
async def get_creator_distillation(
    channel_id: str,
    service: YouTubeStockOpinionService = Depends(get_service),
    store: creator_distill.DistillationStore = Depends(get_distill_store),
):
    """The creator's latest distilled profile (claims cite live opinions) and any newer run."""
    try:
        records, rows = await asyncio.gather(
            asyncio.to_thread(store.recent, channel_id),
            asyncio.to_thread(service._fetch_rows, channel_id=channel_id),
        )
    except Exception:
        logger.exception("Failed to load creator distillation for %s", channel_id)
        raise HTTPException(status_code=500, detail="Failed to load creator profile")
    if not rows and not records:
        raise HTTPException(status_code=404, detail="Creator not found")
    return creator_distill.public_view(channel_id, records, rows)


@router.post("/creators/{channel_id}/distillation", status_code=status.HTTP_202_ACCEPTED)
async def start_creator_distillation(
    channel_id: str,
    background: BackgroundTasks,
    admin_id: str = Depends(verify_admin),
    service: YouTubeStockOpinionService = Depends(get_service),
    store: creator_distill.DistillationStore = Depends(get_distill_store),
):
    """Admin only: one paid model call in the background; poll the GET for the result."""
    rows = await asyncio.to_thread(service._fetch_rows, channel_id=channel_id)
    if not rows:
        raise HTTPException(status_code=404, detail="Creator not found")
    count = len([row for row in rows if row.get("ticker")])
    if count < creator_distill.MIN_OPINIONS:
        raise HTTPException(
            status_code=400,
            detail=f"至少需要 {creator_distill.MIN_OPINIONS} 条观点才能生成画像（当前 {count} 条）。",
        )
    model = settings.YOUTUBE_IMPORT_MODEL
    try:
        run = await asyncio.to_thread(store.start, channel_id, admin_id, model)
    except creator_distill.DistillConflict:
        raise HTTPException(status_code=409, detail="该博主的画像正在生成中。")
    background.add_task(creator_distill.run, store, run["id"], rows, model)
    return {"status": "running", "started_at": run.get("created_at")}


@router.post("/validate")
def validate_youtube_opinion_payload(
    payload: ImportBody,
    admin_id: str = Depends(verify_admin),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    try:
        return service.validate_import(payload)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/upload")
async def upload_youtube_opinion_payload(
    payload: ImportBody,
    admin_id: str = Depends(verify_admin),
    service: YouTubeStockOpinionService = Depends(get_service),
):
    """
    Admin-only JSON upload for Gemini YouTube stock opinion analysis.

    Accepts one video object or an array of video objects for batch imports.
    """
    try:
        return await service.upload_import(payload, uploaded_by=admin_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to upload YouTube opinion payload: {str(e)}",
        )
