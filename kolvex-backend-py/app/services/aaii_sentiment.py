"""Validation and storage for the weekly AAII Investor Sentiment Survey.

The local Aside collector (side-projects/fear-greed) posts the table of
https://www.aaii.com/sentimentsurvey/sent_results as text. The page prints dates without a
year, so the year is worked out here from the order of the rows.
"""

import re
from datetime import date, datetime, timedelta, timezone

from pydantic import BaseModel, Field

from supabase import Client

TABLE = "aaii_sentiment_observations"
HISTORY_ROWS = 1000
MAX_ROWS = 200
# The survey is weekly; a holiday can shift a report by a few days.
MAX_GAP = timedelta(days=21)
MAX_AGE = timedelta(days=35)
ROUNDING = 0.35


class SurveyWeek(BaseModel):
    date: date
    bullish: float = Field(ge=0, le=100)
    neutral: float = Field(ge=0, le=100)
    bearish: float = Field(ge=0, le=100)


class InvalidSurvey(ValueError):
    """The posted table is not in the expected shape; nothing is saved."""


def _latest_before(label: str, limit: date) -> date:
    """The last ``Dec 23``-style day on or before ``limit``."""
    # Four years back always includes a leap year, so Feb 29 resolves too.
    for year in range(limit.year, limit.year - 5, -1):
        try:
            day = datetime.strptime(f"{label} {year}", "%b %d %Y").date()
        except ValueError:
            continue
        if day <= limit:
            return day
    raise InvalidSurvey("date")


def _percent(value: object) -> float:
    match = re.fullmatch(r"(\d{1,3}(?:\.\d+)?)%", str(value).strip())
    if not match or float(match[1]) > 100:
        raise InvalidSurvey("percent")
    return float(match[1])


def parse_rows(payload: object, today: date) -> list[SurveyWeek]:
    """Rows as printed, newest first: ``[["Dec 23", "41.5%", "25.4%", "33.2%"], ...]``.

    One bad row rejects the whole table. A wrong year would leave a gap of months, so the
    limits on age and spacing also guard the inferred dates.
    """
    rows = payload.get("rows") if isinstance(payload, dict) else None
    if not isinstance(rows, list) or not 0 < len(rows) <= MAX_ROWS:
        raise InvalidSurvey("shape")
    weeks: list[SurveyWeek] = []
    for row in rows:
        if not isinstance(row, list) or len(row) != 4:
            raise InvalidSurvey("row")
        previous = weeks[-1].date if weeks else None
        limit = previous - timedelta(days=1) if previous else today
        day = _latest_before(" ".join(str(row[0]).split()), limit)
        if (previous or today) - day > (MAX_GAP if previous else MAX_AGE):
            raise InvalidSurvey("date")
        bullish, neutral, bearish = (_percent(value) for value in row[1:])
        if abs(bullish + neutral + bearish - 100) > ROUNDING:
            raise InvalidSurvey("sum")
        weeks.append(SurveyWeek(date=day, bullish=bullish, neutral=neutral, bearish=bearish))
    return weeks[::-1]


def save_weeks(db: Client, weeks: list[SurveyWeek]) -> None:
    now = datetime.now(timezone.utc).isoformat()
    records = [{**week.model_dump(mode="json"), "updated_at": now} for week in weeks]
    db.table(TABLE).upsert(records, on_conflict="date", returning="minimal").execute()


def list_weeks(db: Client) -> list[dict]:
    query = db.table(TABLE).select("date,bullish,neutral,bearish")
    return list(reversed(query.order("date", desc=True).limit(HISTORY_ROWS).execute().data))
