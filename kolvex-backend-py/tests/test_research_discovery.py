from datetime import date, datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.services.public_research import comparison, outcome
from app.services.research_ranking import inputs, rank
from app.services.site_growth import ResearchCost, Visit, overview

DAY = date(2026, 12, 17)


def test_combined_weights_rotation_and_event_exception():
    youtube = [{"ticker": "A", "opinion_date": str(DAY)}] * 10
    reddit = {"results": [{"ticker": "B", "mentions": 12, "previousMentions": 3}]}
    x = {"tickers": [{"ticker": "B", "posts": 6, "previous": 1}]}
    events = [
        {
            "payload": {
                "event_date": str(DAY),
                "category": "earnings",
                "importance": "high",
                "tickers": ["B"],
            }
        }
    ]
    assert rank(DAY, youtube, reddit, x, [], {"B"}, set())[0][0] == "A"
    ticker, reason = rank(DAY, youtube, reddit, x, events, {"B"}, set())[0]
    assert ticker == "B" and reason["event"] and reason["score"] == 70
    assert rank(DAY, youtube, reddit, x, events, {"B"}, {"B"})[0][0] == "A"
    assert rank(DAY, None, None, None, events, set(), set()) == []


@pytest.mark.asyncio
async def test_partial_outage(monkeypatch):
    db = Mock()
    db.table.side_effect = RuntimeError("offline")
    opinions = AsyncMock()
    opinions.get_opinion_activity.side_effect = RuntimeError("offline")
    monkeypatch.setattr(
        "app.services.research_ranking.reddit_opinion_service.get",
        AsyncMock(return_value={"results": [{"ticker": "AMD", "mentions": 10}]}),
    )
    sources = await inputs(db, opinions, datetime(2026, 12, 17, 22, tzinfo=timezone.utc))
    assert rank(DAY, *sources, set(), set())[0] == (
        "AMD",
        dict(reddit=10, score=100, event=False, day=str(DAY), sources=["reddit"]),
    )


def test_entry_uses_first_future_open_not_report_date_or_lookahead():
    bars = {
        date(2026, 12, d): dict(open=100, close=c)
        for d, c in [
            (10, 91),
            (11, 96),
            (14, 120),
            (15, 90),
            (16, 95),
            (17, 100),
            (18, 110),
            (21, 105),
            (22, 106),
        ]
    }
    report = {"published_at": "2026-12-11T17:00:00Z", "final_decision": "BUY"}
    result = outcome(report, bars, bars, date(2026, 12, 22))
    assert result["entry_day"] == "2026-12-14" and result["reference"] == 91
    assert result["windows"][7]["drawdown"] == -25
    assert result["windows"][7]["change"] == 6 and result["windows"][7]["excess"] == 0
    assert result["windows"][7]["hit"] and 30 not in result["windows"]
    report.update(published_at="2026-12-11T13:00:00Z", final_decision="HOLD")
    result = outcome(report, bars, {}, DAY)
    assert result["entry_day"] == "2026-12-11"
    assert result["windows"][1]["hit"] is None and result["windows"][1]["excess"] is None
    del bars[date(2026, 12, 11)]
    assert outcome(report, bars, {}, DAY)["windows"][1]["change"] is None


@pytest.mark.asyncio
async def test_arbitrary_pairs_rejected():
    with pytest.raises(ValueError):
        await comparison("NVDA-vs-INVALID")


def test_growth_rejects_private_identifiers_and_pii():
    data = dict(visitor=uuid4(), page="/stocks/NVDA", event="view", channel="direct")
    Visit(**data)
    for fields in [
        {"page": "/dashboard/portfolio"},
        {"page": "/stocks/NVDA?token=123"},
        {"email": "email"},
        {"event": "cost"},
    ]:
        with pytest.raises(ValidationError):
            Visit(**(data | fields))
    meter = ResearchCost()
    meter.on_llm_end(
        SimpleNamespace(
            llm_output={"token_usage": {"prompt_tokens": 100, "completion_tokens": 200}}
        )
    )
    assert meter.micro > 0 and meter.calls == 1
    meter.on_llm_end(SimpleNamespace())
    assert meter.incomplete


@pytest.mark.asyncio
async def test_growth_cohorts_require_observed_days_and_cost_is_per_report():
    from unittest.mock import MagicMock

    client = MagicMock()
    pipe = client.pipeline.return_value.__aenter__.return_value
    pipe.hgetall = Mock()
    records = [{} for _ in range(60)]
    records[0] = {"cost:id": "125000", "page:/research/id": "3"}
    records[1] = {"visitors": "7", "return7": "3", "audience:google": "4", "converted:google": "1"}
    records[8] = {"new": "5"}
    records[31] = {"new": "9"}
    pipe.execute = AsyncMock(return_value=records)
    result = await overview(DAY, client, "test")
    assert result["retention"]["7"] == {"returned": 3, "cohort": 5}
    assert result["retention"]["30"] == {"returned": 0, "cohort": 9}
    assert result["conversion"] == [dict(name="google", count=4, signups=1)]
    assert result["costs"] == [dict(id="id", reads=3, yuan=0.125)]


def test_index_uses_sp500_series_and_unknown_symbols_are_not_guessed(monkeypatch):
    from app.services import public_research as service

    client = Mock()
    client.get_history.return_value = [{"date": str(DAY), "close": 1}]
    monkeypatch.setattr(service, "get_yfinance_service", lambda: client)
    for symbol, expected in [("SPX", "^GSPC"), ("APPL", "APPL")]:
        service._price_snapshot(symbol, DAY, DAY, -1)
        assert client.get_history.call_args.args[0] == expected
