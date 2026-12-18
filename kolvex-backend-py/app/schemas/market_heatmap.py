"""Response models for the US market heatmap."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel


class HeatmapStock(BaseModel):
    symbol: str
    name: str
    price: float
    # None when the last regular-session quote is not from `session_date` (e.g. a halted stock).
    change_percent: float | None
    market_cap: float


class HeatmapIndustry(BaseModel):
    key: str
    sector: str
    sector_zh: str
    name: str
    name_zh: str
    stocks: list[HeatmapStock]


class MarketHeatmapResponse(BaseModel):
    source: Literal["Yahoo Finance"]
    session_date: date
    fetched_at: datetime
    # True when the latest refresh failed and an earlier snapshot is being served.
    stale: bool
    # True when some industries could not be read, so their stocks are missing.
    partial: bool
    industries: list[HeatmapIndustry]
