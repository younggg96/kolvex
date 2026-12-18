"""
Trading Analysis Routes — TradingAgents multi-agent analysis

POST   /trading-analysis/start              — Start a new analysis
GET    /trading-analysis/history            — List user's analyses
GET    /trading-analysis/signals/performance — Scored outcome of the user's agent signals
GET    /trading-analysis/published/list     — List completed analyses (signed-in users)
GET    /trading-analysis/published/{id}     — Get completed analysis (signed-in users)
GET    /trading-analysis/public/list       — List explicitly published analyses (anonymous)
GET    /trading-analysis/public/{id}       — Read explicitly published analysis (anonymous)
GET    /trading-analysis/{id}               — Get analysis detail
GET    /trading-analysis/{id}/stream        — SSE progress stream
PATCH  /trading-analysis/{id}/publish       — Publish an analysis
PATCH  /trading-analysis/{id}/unpublish     — Unpublish an analysis
POST   /trading-analysis/{id}/translations/{language} — Translate a completed report (viewer's model)
GET    /trading-analysis/{id}/translations/{language} — Poll a report translation
DELETE /trading-analysis/{id}               — Delete analysis
"""

import asyncio
import json
import logging
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.agent.config import LLM_MODEL, LLM_PROVIDER
from app.api.dependencies.auth import get_current_user_id
from app.core.supabase import get_supabase, get_supabase_service
from app.services.agent_signal_evaluation import load_user_performance
from app.services.free_llm_quota import FreeTierNotSupported
from app.services.technical_analysis import _choose_model
from app.services.trading_analysis_service import (
    TRADINGAGENTS_AVAILABLE,
    _resolve_api_key,
    get_trading_analysis_service,
)
from app.services.user_api_keys_service import (
    UserApiKeysService,
    get_user_api_keys_service,
)
from supabase import Client

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/trading-analysis", tags=["Trading Analysis"])


class StartAnalysisRequest(BaseModel):
    ticker: str = Field(..., min_length=1, max_length=10, description="Stock ticker symbol")
    trade_date: str = Field(
        ..., pattern=r"^\d{4}-\d{2}-\d{2}$", description="Analysis date (YYYY-MM-DD)"
    )
    provider: str = Field(default="openai", description="LLM provider")
    deep_think_model: str = Field(default="gpt-4o", description="Model for complex reasoning")
    quick_think_model: str = Field(default="gpt-4o-mini", description="Model for quick tasks")
    selected_analysts: Optional[list[str]] = Field(
        default=None,
        description="Analyst types: market, social, news, fundamentals",
    )
    max_debate_rounds: int = Field(default=1, ge=1, le=3, description="Investment debate rounds")
    max_risk_discuss_rounds: int = Field(
        default=1, ge=1, le=3, description="Risk discussion rounds"
    )


class AnalysisResponse(BaseModel):
    id: str
    ticker: str
    trade_date: str
    status: str
    selected_analysts: Optional[list[str]] = None
    llm_provider: Optional[str] = None
    final_decision: Optional[str] = None
    created_at: Optional[str] = None


@router.post("/start", response_model=AnalysisResponse)
async def start_analysis(
    request: StartAnalysisRequest,
    current_user_id: str = Depends(get_current_user_id),
    api_keys_service: UserApiKeysService = Depends(get_user_api_keys_service),
):
    """Start a new TradingAgents multi-agent analysis."""
    if not TRADINGAGENTS_AVAILABLE:
        raise HTTPException(
            status_code=503,
            detail="Trading Analysis is temporarily unavailable (tradingagents package not installed)",
        )
    service = get_trading_analysis_service()

    user_api_keys = await api_keys_service.get_keys_dict(current_user_id)

    try:
        record = await service.start_analysis(
            user_id=current_user_id,
            ticker=request.ticker,
            trade_date=request.trade_date,
            provider=request.provider,
            deep_think_model=request.deep_think_model,
            quick_think_model=request.quick_think_model,
            selected_analysts=request.selected_analysts,
            max_debate_rounds=request.max_debate_rounds,
            max_risk_discuss_rounds=request.max_risk_discuss_rounds,
            user_api_keys=user_api_keys or None,
        )
        return record
    except FreeTierNotSupported:
        raise HTTPException(status_code=403, detail="own_key_required")
    except Exception as e:
        logger.error(f"Failed to start analysis: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Failed to start analysis: {str(e)}")


class StartStockAnalysisRequest(BaseModel):
    ticker: str = Field(min_length=1, max_length=20, pattern=r"^[A-Za-z0-9.\-^=]+$")
    trade_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


@router.post("/start-stock", response_model=AnalysisResponse)
async def start_stock_analysis(
    request: StartStockAnalysisRequest,
    current_user_id: str = Depends(get_current_user_id),
    api_keys_service: UserApiKeysService = Depends(get_user_api_keys_service),
):
    """Explicit stock-page generation, using the configured model/key."""
    if not TRADINGAGENTS_AVAILABLE:
        raise HTTPException(503, "research_unavailable")
    keys = await api_keys_service.get_keys_dict(current_user_id) or {}
    provider, model = _choose_model(keys)
    provider, model = provider or LLM_PROVIDER, model or LLM_MODEL
    if not _resolve_api_key(provider, keys):
        raise HTTPException(503, "ai_not_configured")
    service = get_trading_analysis_service()
    # Resume an existing in-progress stock job after reload instead of starting
    # another expensive research run from the same UI.
    history = await service.list_analyses(current_user_id, limit=100, ticker=request.ticker.upper())
    running = next(
        (item for item in history["items"] if item["status"] in ("running", "pending")), None
    )
    if running:
        return running
    return await service.start_analysis(
        user_id=current_user_id,
        ticker=request.ticker,
        trade_date=request.trade_date,
        provider=provider,
        deep_think_model=model,
        quick_think_model=model,
        user_api_keys=keys or None,
    )


@router.post("/{analysis_id}/translations/{language}")
async def translate_analysis(
    analysis_id: str,
    language: str,
    current_user_id: str = Depends(get_current_user_id),
    api_keys_service: UserApiKeysService = Depends(get_user_api_keys_service),
):
    """Translate an older completed report with the viewer's configured model and key."""
    if not TRADINGAGENTS_AVAILABLE:
        raise HTTPException(503, "research_unavailable")
    keys = await api_keys_service.get_keys_dict(current_user_id) or {}
    provider, model = _choose_model(keys)
    provider, model = provider or LLM_PROVIDER, model or LLM_MODEL
    api_key = _resolve_api_key(provider, keys)
    if not api_key:
        raise HTTPException(503, "ai_not_configured")
    try:
        return await get_trading_analysis_service().translate_existing(
            analysis_id, language, provider, model, api_key
        )
    except ValueError:
        raise HTTPException(400, "unsupported_language")
    except LookupError:
        raise HTTPException(404, "Analysis not found")


@router.get("/{analysis_id}/translations/{language}")
async def get_analysis_translation(
    analysis_id: str,
    language: str,
    current_user_id: str = Depends(get_current_user_id),
):
    service = get_trading_analysis_service()
    record = await service.get_shared_analysis(analysis_id)
    if not record:
        raise HTTPException(404, "Analysis not found")
    return service.translation_status(analysis_id, language, record)


@router.get("/history")
async def list_analyses(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    ticker: Optional[str] = Query(default=None),
    current_user_id: str = Depends(get_current_user_id),
):
    """List the current user's trading analyses."""
    service = get_trading_analysis_service()
    return await service.list_analyses(
        user_id=current_user_id,
        limit=limit,
        offset=offset,
        ticker=ticker,
    )


@router.get("/signals/performance")
async def signal_performance(current_user_id: str = Depends(get_current_user_id)):
    """How the current user's structured agent signals performed once their horizon passed."""
    try:
        return await asyncio.to_thread(
            load_user_performance, get_supabase_service(), current_user_id
        )
    except Exception as error:  # missing tables before the migrations are applied, or DB outage
        logger.warning("Signal performance unavailable: %s", error)
        raise HTTPException(status_code=503, detail="Signal performance unavailable")


@router.get("/public/list")
async def list_public_analyses(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    ticker: Optional[str] = Query(default=None),
):
    """Public reading pages only expose explicitly published, completed reports."""
    return await get_trading_analysis_service().list_published_analyses(
        limit=limit,
        offset=offset,
        ticker=ticker,
        published_only=True,
    )


@router.get("/public/performance")
async def public_performance():
    from app.services.public_research import performance

    return await performance(get_supabase_service())


@router.get("/public/compare/{pair}")
async def public_comparison(pair: str):
    from app.services.public_research import PAIRS, comparison

    if pair not in PAIRS:
        raise HTTPException(status_code=404, detail="Unknown comparison")
    return await comparison(pair)


@router.get("/public/{analysis_id}")
async def get_public_analysis(analysis_id: str):
    """Recheck publication on every read so unpublishing revokes public access."""
    record = await get_trading_analysis_service().get_published_analysis(
        analysis_id,
        published_only=True,
    )
    if not record:
        raise HTTPException(status_code=404, detail="Analysis not found or not published")
    return record


@router.get("/published/list")
async def list_published_analyses(
    current_user_id: str = Depends(get_current_user_id),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    ticker: Optional[str] = Query(default=None),
):
    """List all published analyses (all signed-in users)."""
    service = get_trading_analysis_service()
    return await service.list_published_analyses(
        limit=limit,
        offset=offset,
        ticker=ticker,
    )


@router.get("/published/{analysis_id}")
async def get_published_analysis(
    analysis_id: str, current_user_id: str = Depends(get_current_user_id)
):
    """Get a single published analysis (all signed-in users)."""
    service = get_trading_analysis_service()
    record = await service.get_published_analysis(analysis_id)
    if not record:
        raise HTTPException(status_code=404, detail="Analysis not found or not published")
    return record


@router.get("/{analysis_id}")
async def get_analysis(
    analysis_id: str,
    current_user_id: str = Depends(get_current_user_id),
):
    """Get a single analysis with full reports."""
    service = get_trading_analysis_service()
    record = await service.get_analysis(analysis_id, current_user_id)
    if not record:
        raise HTTPException(status_code=404, detail="Analysis not found")
    return record


@router.get("/{analysis_id}/stream")
async def stream_progress(
    analysis_id: str,
    token: Optional[str] = Query(
        None, description="Bearer token for direct browser SSE connections"
    ),
    authorization: Optional[str] = Header(None),
    supabase: Client = Depends(get_supabase),
):
    """SSE stream of analysis progress events with keepalive.

    Supports auth via Authorization header (proxy) or ?token= query param
    (direct browser EventSource, which cannot set custom headers).
    """
    import asyncio as _asyncio

    auth_token = token
    if not auth_token and authorization:
        try:
            scheme, value = authorization.split()
            if scheme.lower() == "bearer":
                auth_token = value
        except ValueError:
            pass

    if not auth_token:
        raise HTTPException(status_code=401, detail="Unauthorized")

    try:
        user_response = supabase.auth.get_user(auth_token)
        if not user_response or not user_response.user:
            raise HTTPException(status_code=401, detail="Invalid token")
        current_user_id = user_response.user.id
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=401, detail=f"Authentication failed: {e}")

    service = get_trading_analysis_service()

    record = await service.get_analysis(analysis_id, current_user_id)
    if not record:
        raise HTTPException(status_code=404, detail="Analysis not found")

    async def event_generator():
        queue: _asyncio.Queue[str | None] = _asyncio.Queue()

        async def _reader():
            try:
                async for event in service.stream_progress(analysis_id):
                    await queue.put(f"data: {json.dumps(event, default=str)}\n\n")
            finally:
                await queue.put(None)

        reader_task = _asyncio.create_task(_reader())

        try:
            while True:
                try:
                    item = await _asyncio.wait_for(queue.get(), timeout=10)
                except _asyncio.TimeoutError:
                    yield ": keepalive\n\n"
                    continue

                if item is None:
                    break
                yield item
        finally:
            reader_task.cancel()
            try:
                await reader_task
            except (_asyncio.CancelledError, Exception):
                pass

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.patch("/{analysis_id}/publish")
async def publish_analysis(
    analysis_id: str,
    current_user_id: str = Depends(get_current_user_id),
):
    """Publish an analysis so all users can view it."""
    service = get_trading_analysis_service()
    record = await service.publish_analysis(analysis_id, current_user_id)
    if not record:
        raise HTTPException(
            status_code=404,
            detail="Analysis not found or not completed",
        )
    return record


@router.patch("/{analysis_id}/unpublish")
def unpublish_analysis(
    analysis_id: str,
    current_user_id: str = Depends(get_current_user_id),
):
    """Completed results are public under the shared-results contract."""
    raise HTTPException(status_code=409, detail="research_results_are_public")


@router.delete("/{analysis_id}")
async def delete_analysis(
    analysis_id: str,
    current_user_id: str = Depends(get_current_user_id),
):
    """Delete an analysis."""
    service = get_trading_analysis_service()
    deleted = await service.delete_analysis(analysis_id, current_user_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Analysis not found")
    return {"message": "Analysis deleted"}
