"""Daily X sentiment digest: public reads. Days are written by the local X collector."""

import logging
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from postgrest.exceptions import APIError

from app.core.supabase import get_supabase_service
from app.services.x_daily_sentiment import TABLE
from supabase import Client

router = APIRouter(prefix="/x-sentiment", tags=["X sentiment"])
logger = logging.getLogger(__name__)

DAY_PATTERN = r"^\d{4}-\d{2}-\d{2}$"
SUMMARY_COLUMNS = "date_pt,captured_at,sample,sentiment"
DETAIL_COLUMNS = "date_pt,captured_at,sample,sentiment,topics,rumors,limitations"
UNAVAILABLE = "X sentiment is temporarily unavailable"


def _summary(row: dict) -> dict:
    """Same shape as the Xiaohongshu trend rows, so both pages share one chart."""
    sample = row["sample"]
    return {
        "date_pt": row["date_pt"],
        "captured_at": row["captured_at"],
        "posts_scanned": sample["posts_scanned"],
        "classified_by": sample["classified_by"],
        "latest_window_hours": None,
        "sentiment": {"all": row["sentiment"]["all"], "latest": None},
    }


@router.get("/days")
def days(
    limit: int = Query(30, ge=1, le=90),
    db: Client = Depends(get_supabase_service),
):
    try:
        rows = (
            db.table(TABLE)
            .select(SUMMARY_COLUMNS)
            .order("date_pt", desc=True)
            .limit(limit)
            .execute()
            .data
        )
    except APIError as exc:
        logger.exception("X sentiment history failed")
        raise HTTPException(503, detail=UNAVAILABLE) from exc
    return {"days": [_summary(row) for row in rows]}


@router.get("/days/{date_pt}")
def day(
    date_pt: str = Path(pattern=DAY_PATTERN),
    db: Client = Depends(get_supabase_service),
):
    try:
        date.fromisoformat(date_pt)
    except ValueError as exc:
        raise HTTPException(422, detail="Use YYYY-MM-DD") from exc
    try:
        rows = db.table(TABLE).select(DETAIL_COLUMNS).eq("date_pt", date_pt).limit(1).execute().data
    except APIError as exc:
        logger.exception("X sentiment day failed")
        raise HTTPException(503, detail=UNAVAILABLE) from exc
    if not rows:
        raise HTTPException(404, detail="No digest for this date")
    return rows[0]
