"""Response models for the US market heatmap."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

from app.services.market_heatmap import HeatmapGroup
from app.services.market_heatmap_periods import HeatmapPeriod


class HeatmapStock(BaseModel):
    symbol: str
    name: str
    price: float
    # Change over the response's period. None when the last regular-session quote is not from
    # `session_date` (e.g. a halted stock) or the stock has no close at the period's start.
    change_percent: float | None
    market_cap: float


class HeatmapIndustry(BaseModel):
    """One industry, or one theme under its heading (`sector`) when `group` is theme."""

    key: str
    sector: str
    sector_zh: str
    name: str
    name_zh: str
    stocks: list[HeatmapStock]


class MarketHeatmapResponse(BaseModel):
    source: Literal["Yahoo Finance"]
    group: HeatmapGroup
    period: HeatmapPeriod
    session_date: date
    # The close most stocks are measured from; None for 1d, which uses the previous close.
    start_date: date | None
    fetched_at: datetime
    # True when the latest refresh failed and an earlier snapshot is being served.
    stale: bool
    # True when some industries or period closes could not be read, so stocks or moves are missing.
    partial: bool
    industries: list[HeatmapIndustry]
