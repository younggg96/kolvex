"""Response models for the upcoming earnings calendar."""

from datetime import date
from typing import Literal

from pydantic import BaseModel


class CreatorStances(BaseModel):
    total: int
    bullish: int
    bearish: int
    # Includes creators whose view is mixed.
    neutral: int


class UpcomingReport(BaseModel):
    symbol: str
    name: str
    market_cap: float | None
    date: date
    # None when the time of day is not known.
    session: Literal["pre", "post"] | None
    # True when the company has not announced the date and Yahoo guessed it.
    estimated: bool
    # None when no creator covered the stock, or opinions could not be read.
    creators: CreatorStances | None


class EarningsCalendarResponse(BaseModel):
    source: Literal["Yahoo Finance"]
    today: date
    # Monday of the first week shown.
    start_date: date
    weeks: int
    opinion_days: int
    opinions_available: bool
    # False when part of the stocks or the published events could not be read just now.
    complete: bool
    reports: list[UpcomingReport]
