"""Validation for the daily X sentiment digest (x-daily.v1).

Same five stances, topic and rumour shape as the Xiaohongshu digest (xhs-daily.v2). The
differences: sources are X posts (post id, x.com status URL, text, @username), the sample is
the tracked accounts' posts for one whole Pacific day, and there are no comment excerpts,
because the collector does not read replies.
"""

import re
from datetime import date, datetime, timezone
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationError,
    field_validator,
    model_validator,
)
from pydantic_core import PydanticCustomError

from app.schemas.xhs_sentiment import (
    ID_PATTERN,
    Count,
    Counts,
    Stance,
    Text40,
    Text100,
    Text200,
    Text300,
    Ticker,
    _zoned,
)

SCHEMA_VERSION = "x-daily.v1"
POST_ID_PATTERN = r"^[1-9][0-9]{0,24}$"
USERNAME_PATTERN = r"^[a-z0-9_]{1,15}$"
X_HOSTS = {"x.com", "www.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com"}

Username = Annotated[str, StringConstraints(pattern=USERNAME_PATTERN)]


class Strict(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")


class Sample(Strict):
    accounts: Annotated[list[Username], Field(min_length=1, max_length=500)]
    posts_scanned: Count
    posts_by_account: dict[Username, Count]
    # Posts that day the per-post analysis marked as not about stocks; not in the counts.
    posts_unrelated: Count
    classified_by: Literal["text"]


class Sentiment(Strict):
    all: Counts


class Source(Strict):
    post_id: Annotated[str, StringConstraints(pattern=POST_ID_PATTERN)]
    url: str
    # The post text, cut to 200 characters with an ellipsis when longer.
    text: Text200
    author_username: Username
    published_at: str
    likes: Count | None = None
    replies: Count | None = None

    @field_validator("published_at")
    @classmethod
    def validate_time(cls, value: str) -> str:
        return _zoned(value)

    @model_validator(mode="after")
    def validate_url(self):
        parts = urlsplit(self.url)
        if (
            parts.scheme != "https"
            or (parts.hostname or "").lower() not in X_HOSTS
            or parts.username is not None
            or parts.password is not None
            or any(char.isspace() or char == "\\" or ord(char) < 32 for char in self.url)
        ):
            raise PydanticCustomError("x_url", "Use an HTTPS x.com or twitter.com URL")
        if f"/status/{self.post_id}" not in parts.path:
            raise PydanticCustomError("status_url", "The URL path must contain /status/<post_id>")
        return self


class Heat(Strict):
    posts: Count
    # Sum of like counts of the topic's posts; null when any of them was not shown.
    likes: Count | None = None


class Topic(Strict):
    id: Annotated[str, StringConstraints(min_length=1, max_length=64, pattern=ID_PATTERN)]
    title: Text40
    summary: Text200
    stance: Stance
    tickers: Annotated[list[Ticker], Field(max_length=10)] = Field(default_factory=list)
    heat: Heat
    sources: Annotated[list[Source], Field(min_length=1, max_length=5)]


class Rumor(Strict):
    text: Text100
    status: Literal["unverified", "debunked"]
    tickers: Annotated[list[Ticker], Field(max_length=10)] = Field(default_factory=list)
    sources: Annotated[list[Source], Field(max_length=3)] = Field(default_factory=list)


class DailyDigest(Strict):
    schema_version: Literal["x-daily.v1"]
    date_pt: str
    captured_at: str
    sample: Sample
    sentiment: Sentiment
    topics: Annotated[list[Topic], Field(min_length=1, max_length=20)]
    rumors: Annotated[list[Rumor], Field(max_length=20)] = Field(default_factory=list)
    limitations: Annotated[list[Text300], Field(max_length=20)] = Field(default_factory=list)

    @field_validator("date_pt")
    @classmethod
    def validate_date(cls, value: str) -> str:
        try:
            if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                return date.fromisoformat(value).isoformat()
        except ValueError:
            pass
        raise PydanticCustomError("date", "Use YYYY-MM-DD")

    @field_validator("captured_at")
    @classmethod
    def validate_captured(cls, value: str) -> str:
        return _zoned(value)

    @model_validator(mode="after")
    def cross_checks(self):
        if self.sample.posts_scanned != self.sentiment.all.total():
            raise PydanticCustomError(
                "scan_total", "sample.posts_scanned must equal the sum of sentiment.all"
            )
        if sum(self.sample.posts_by_account.values()) != self.sample.posts_scanned:
            raise PydanticCustomError(
                "account_total", "sample.posts_by_account must add up to sample.posts_scanned"
            )
        if not set(self.sample.posts_by_account) <= set(self.sample.accounts):
            raise PydanticCustomError(
                "account_unknown", "sample.posts_by_account may only name sample.accounts"
            )
        seen = set()
        for topic in self.topics:
            if topic.id in seen:
                raise PydanticCustomError("duplicate_topic", "Topic ids must be unique")
            seen.add(topic.id)
        return self


def validate_day(document: dict, today_pt: date) -> tuple[dict | None, list[str]]:
    """Validate one generated day. Topics come back sorted by heat."""
    try:
        digest = DailyDigest.model_validate(document)
    except ValidationError as exc:
        return None, [
            f"{'.'.join(str(part) for part in error['loc']) or 'JSON'}: {error['msg']}"
            for error in exc.errors(include_input=False)
        ]
    if date.fromisoformat(digest.date_pt) > today_pt:
        return None, ["date_pt: cannot be after today (PT)"]
    result = digest.model_dump(mode="json")
    result["topics"].sort(
        key=lambda topic: (topic["heat"]["posts"], topic["heat"]["likes"] or 0), reverse=True
    )
    result["captured_at"] = (
        datetime.fromisoformat(result["captured_at"]).astimezone(timezone.utc).isoformat()
    )
    return result, []
