"""Daily brief emails go out per brief edition: pre-market, intraday, after-hours."""

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from app.services import email_service

NY = ZoneInfo("America/New_York")
BRIEF = {
    "kind": "daily_brief",
    "enabled": True,
    "send_time": "07:00",
    "send_times": {"morning": "08:30", "intraday": "12:30", "evening": "17:00"},
    "timezone": "America/New_York",
    "weekdays": [0, 1, 2, 3, 4],
}
HOLDINGS = {**BRIEF, "kind": "holdings_change", "send_times": {}}


def at(*args):
    return datetime(*args, tzinfo=NY)


@pytest.mark.parametrize(
    ("moment", "expected"),
    [
        (at(2026, 11, 30, 8, 29), None),
        (at(2026, 11, 30, 8, 30), "morning"),
        (at(2026, 11, 30, 12, 29), "morning"),
        (at(2026, 11, 30, 12, 30), "intraday"),
        (at(2026, 11, 30, 17, 0), "evening"),
        (at(2026, 11, 30, 23, 59), "evening"),
        (at(2026, 11, 29, 12, 30), None),  # Sunday
    ],
)
def test_due_edition_follows_the_three_slots(moment, expected):
    assert email_service.due_edition(BRIEF, moment) == expected


def test_disabled_or_cleared_slots_are_skipped():
    assert email_service.due_edition({**BRIEF, "enabled": False}, at(2026, 11, 30, 9)) is None
    no_intraday = {**BRIEF, "send_times": {"morning": "08:30", "evening": "17:00"}}
    assert email_service.due_edition(no_intraday, at(2026, 11, 30, 13)) == "morning"


def test_kinds_without_editions_send_once_at_send_time():
    assert email_service.due_edition(HOLDINGS, at(2026, 11, 30, 6, 59)) is None
    assert email_service.due_edition(HOLDINGS, at(2026, 11, 30, 7)) == ""


def test_current_edition_defaults_to_first_slot_before_the_day_starts():
    assert email_service.current_edition(BRIEF, at(2026, 11, 30, 6)) == "morning"
    assert email_service.current_edition(BRIEF, at(2026, 11, 30, 14)) == "intraday"


def test_send_times_validation():
    clean = email_service.validate_settings(
        {"send_times": {"evening": "17:00", "morning": "08:30"}}, "daily_brief"
    )
    assert list(clean["send_times"]) == ["morning", "evening"]
    with pytest.raises(ValueError):
        email_service.validate_settings({"send_times": {"lunch": "12:00"}}, "daily_brief")
    with pytest.raises(ValueError):
        email_service.validate_settings({"send_times": {"morning": "8:30am"}}, "daily_brief")
