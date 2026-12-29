"""AAII survey table: dates without a year, strict rows and the worker endpoint."""

from datetime import date
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routes import fear_greed as routes
from app.services import aaii_sentiment as survey

TODAY = date(2027, 1, 14)
ROWS = [
    ["Jan 13", "41.5%", "25.4%", "33.2%"],
    ["Jan 6", "39.2%", "20.6%", "40.2%"],
    ["Dec 30", "41.5%", "22.6%", "35.8%"],
]


def test_years_follow_the_row_order_across_new_year():
    weeks = survey.parse_rows({"rows": ROWS}, TODAY)
    assert [str(week.date) for week in weeks] == ["2026-12-30", "2027-01-06", "2027-01-13"]
    assert weeks[-1].model_dump(exclude={"date"}) == {
        "bullish": 41.5,
        "neutral": 25.4,
        "bearish": 33.2,
    }


def test_leap_day():
    rows = [["Mar 1", *ROWS[0][1:]], ["Feb 29", *ROWS[1][1:]]]
    assert str(survey.parse_rows({"rows": rows}, date(2028, 3, 2))[0].date) == "2028-02-29"


@pytest.mark.parametrize(
    ("payload", "code"),
    [
        ([], "shape"),
        ({"rows": []}, "shape"),
        ({"rows": [ROWS[0][:3]]}, "row"),
        ({"rows": [["Someday", *ROWS[0][1:]]]}, "date"),
        # Not yet reached this year, so it could only be last year's: too old to be the latest.
        ({"rows": [["Jan 20", *ROWS[0][1:]]]}, "date"),
        ({"rows": [ROWS[0], ["Jan 13", *ROWS[1][1:]]]}, "date"),
        ({"rows": [ROWS[0], ["Oct 7", *ROWS[1][1:]]]}, "date"),
        ({"rows": [["Jan 13", "41.5", "25.4%", "33.2%"]]}, "percent"),
        ({"rows": [["Jan 13", "141.5%", "25.4%", "33.2%"]]}, "percent"),
        ({"rows": [["Jan 13", "41.5%", "25.4%", "23.2%"]]}, "sum"),
    ],
)
def test_reject_whole_malformed_table(payload, code):
    with pytest.raises(survey.InvalidSurvey) as error:
        survey.parse_rows(payload, TODAY)
    assert str(error.value) == code


def test_worker_endpoint_requires_token_and_saves_by_week(monkeypatch):
    db = Mock()
    monkeypatch.setattr(routes, "get_supabase_service", lambda: db)
    monkeypatch.setattr(routes.settings, "FEAR_GREED_WORKER_TOKEN", "secret")
    monkeypatch.setattr(routes, "datetime", Mock(now=lambda tz: Mock(date=lambda: TODAY)))
    app = FastAPI()
    app.include_router(routes.router)
    client, path = TestClient(app), "/fear-greed/worker/aaii"
    token = {"X-Worker-Token": "secret"}

    assert client.post(path, json={"rows": ROWS}).status_code == 401
    assert client.post(path, content=b"no", headers=token).json()["detail"] == {"code": "json"}
    assert client.post(path, json={"rows": []}, headers=token).status_code == 422
    db.table.assert_not_called()

    assert client.post(path, json={"rows": ROWS}, headers=token).json() == {
        "count": 3,
        "first_date": "2026-12-30",
        "last_date": "2027-01-13",
    }
    db.table.assert_called_once_with(survey.TABLE)
    assert db.table.return_value.upsert.call_args.kwargs["on_conflict"] == "date"
