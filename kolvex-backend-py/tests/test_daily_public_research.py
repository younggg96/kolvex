from datetime import date, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, Mock, patch

import pytest

from app.services import daily_public_research as job
from app.services import trading_analysis_service as ta

DAY = date(2026, 12, 13)
NOW = datetime(2026, 12, 13, 19, tzinfo=job.ET)


def rows(*symbols):
    return [{"ticker": t, "opinion_date": DAY.isoformat()} for t in symbols]


def test_rank_window_and_ties():
    data = rows("B", "A", "D", "D", "^SPX", "bad", "C")
    data.extend(
        {"ticker": "C", "opinion_date": d} for d in ["2026-12-07", "2026-12-06", "2026-12-14"]
    )
    assert [k for k, _ in job.rank(DAY, data, None, None, None, set(), {"D"})] == ["C", "A", "B"]
    assert job.daily_id(DAY) != job.daily_id(date(2026, 12, 14))


async def load_inputs(db, opinions, now):
    data = await opinions.get_opinion_activity("2026-11-30", "2026-12-13")
    return data["opinions"], None, None, None


def mocks():
    db = MagicMock()
    db.table.return_value.select.return_value.eq.return_value.execute.return_value.data = []
    db.table.return_value.select.return_value.eq.return_value.eq.return_value.eq.return_value.execute.return_value.data = [
        {"ticker": "A"}
    ]
    opinions = AsyncMock()
    opinions.get_opinion_activity.return_value = {"opinions": rows("A", "A", "B", "C")}
    return db, opinions, AsyncMock(), AsyncMock()


@pytest.mark.asyncio
async def test_weekend_last_close_skip_published_and_invalid():
    db, opinions, service, sec = mocks()
    sec.company.side_effect = [job.SecNotFound(), {}]
    assert await job.schedule(NOW, "owner", db, opinions, service, sec, load_inputs)
    opinions.get_opinion_activity.assert_awaited_once_with("2026-11-30", "2026-12-13")
    args = service.start_analysis.await_args.kwargs
    assert args["selection"]["youtube"] == 1
    assert args["ticker"] == "C" and args["trade_date"] == "2026-12-11"
    assert args["editorial_day"] == DAY and args["user_id"] == "owner"


@pytest.mark.asyncio
async def test_early_duplicate_withdrawn_or_missing():
    db, opinions, service, sec = mocks()
    assert not await job.schedule(
        NOW.replace(hour=18), "owner", db, opinions, service, sec, load_inputs
    )
    db.table.assert_not_called()
    query = db.table.return_value.select.return_value.eq.return_value.execute
    query.return_value.data = [{"id": job.daily_id(DAY)}]
    assert await job.schedule(NOW, "owner", db, opinions, service, sec, load_inputs)
    opinions.get_opinion_activity.assert_not_awaited()
    query.return_value.data = []
    opinions.get_opinion_activity.return_value = {"opinions": []}
    assert not await job.schedule(NOW, "owner", db, opinions, service, sec, load_inputs)
    service.start_analysis.assert_not_awaited()


@pytest.mark.asyncio
async def test_database_claim_precedes_execution(monkeypatch):
    db = MagicMock()
    monkeypatch.setattr(ta, "get_supabase_service", lambda: db)
    monkeypatch.setattr(ta, "build_ta_config", lambda **kw: {})
    service = ta.TradingAnalysisService()
    with patch.object(ta._executor, "submit") as submit:
        db.table.return_value.insert.return_value.execute.side_effect = RuntimeError("duplicate")
        with pytest.raises(RuntimeError, match="duplicate"):
            await service.start_analysis("owner", "A", "2026-12-11", editorial_day=DAY)
        assert db.table.return_value.insert.call_args.args[0]["id"] == job.daily_id(DAY)
        submit.assert_not_called()


@pytest.mark.parametrize(
    "status,complete,publish",
    [("structured", True, True), ("fallback_hold", True, False), ("structured", False, False)],
)
def test_editorial_publication(monkeypatch, status, complete, publish):
    db = MagicMock()
    monkeypatch.setattr(ta, "get_supabase_service", lambda: db)
    service = ta.TradingAnalysisService()
    report = dict.fromkeys(
        [
            "market_report",
            "news_report",
            "sentiment_report",
            "fundamentals_report",
            "investment_plan",
            "trader_plan",
            "full_signal",
            "investment_debate",
            "risk_debate",
        ],
        "text",
    )
    report.update(final_decision="HOLD", signal_extraction=SimpleNamespace(status=status))
    if not complete:
        report["market_report"] = "  "
    graph = Mock(return_value=report)
    monkeypatch.setattr(ta, "_run_graph_sync", graph)
    for func in ("_load_portfolio", "_save_signal"):
        monkeypatch.setattr(ta, func, Mock(side_effect=AssertionError(func)))
    service._translate_result = Mock(return_value={})
    service._push_failure_progress = Mock()
    selection = {"youtube": 7, "day": DAY.isoformat()}
    service._run_in_thread(
        "id", "owner", {"editorial_selection": selection}, [], "A", "2026-12-11", editorial=True
    )
    assert graph.call_args.kwargs["portfolio"] is None
    ta._load_portfolio.assert_not_called()
    ta._save_signal.assert_not_called()
    update = db.table.return_value.update.call_args.args[0]
    assert bool(update.get("is_published")) == publish
    assert update["status"] == ("completed" if publish else "failed")
    if publish:
        assert update["published_at"] == update["completed_at"]
        event = db.table.return_value.update.call_args_list[-2].args[0]["progress_events"][-1]
        assert event["stage"] == "publishing" and event["selection"] == selection
