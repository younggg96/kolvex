"""The chat agent's get_market_risk tool: payload, failures, number check and routing."""

import asyncio
import json
from datetime import date, datetime, timezone
from unittest.mock import AsyncMock, patch

from langchain_core.messages import ToolMessage

from app.agent import data_evidence
from app.agent.answer_check import check_answer
from app.agent.graphs.supervisor import AGENT_TOOL_NAMES, route_by_keywords
from app.agent.tools import market_risk_tools
from app.agent.tools.market_risk_tools import get_market_risk, market_risk_payload
from app.services.market_risk import engine, service
from app.services.market_risk.calendar import trading_days

DAYS = trading_days(date(2021, 1, 4), date(2024, 12, 31))
CALM = {"vix": 15.0, "vvix": 90.0, "vix9d": 14.0, "vix3m": 17.0}
STRESS = {"vix": 40.0, "vvix": 140.0, "vix9d": 46.0, "vix3m": 33.0}


def _loaded(stress_days: set[int], n: int = 400) -> service.Loaded:
    series: engine.Series = {}
    for i in range(n):
        values = dict(STRESS if i in stress_days else CALM)
        values["vix9d_vix_ratio"] = values["vix9d"] / values["vix"]
        values["vix_vix3m_ratio"] = values["vix"] / values["vix3m"]
        for key, value in values.items():
            series.setdefault(key, {})[DAYS[i]] = (value, "valid")
    return service.Loaded(series, engine.evaluate(series), "database", datetime.now(timezone.utc))


def _payload(loaded: service.Loaded) -> dict:
    latest = service.build_latest(loaded, datetime.now(timezone.utc))
    return market_risk_payload(latest, service.build_history(loaded, "3M"))


def _run(loaded=None, error=None) -> dict:
    mock = AsyncMock(side_effect=error) if error else AsyncMock(return_value=loaded)
    with patch.object(market_risk_tools.service, "get_loaded", mock):
        return json.loads(asyncio.run(get_market_risk.ainvoke({})))


def test_payload_carries_score_stage_and_term_structure():
    payload = _payload(_loaded({398, 399}))
    assert payload["as_of"] == DAYS[399].isoformat()
    assert payload["stage"]["current"] == engine.ACCELERATION
    assert payload["stage"]["name"].startswith("压力加速")
    assert payload["stage"]["since"] == DAYS[399].isoformat()
    assert payload["term_structure"].startswith("inverted")
    assert payload["score"]["one_week_ago"]["date"] == DAYS[394].isoformat()
    assert payload["score"]["one_month_ago"]["date"] == DAYS[378].isoformat()
    assert {c["rule"] for c in payload["checks_met"]} >= {"RISK-002", "RISK-003"}
    assert [m["metric"] for m in payload["metrics"]][:2] == ["vix", "vvix"]
    assert "not direction" in payload["what_it_means"]


def test_calm_market_is_upward_and_stable():
    payload = _payload(_loaded(set()))
    assert payload["stage"]["current"] == engine.STABLE
    assert payload["term_structure"].startswith("upward")
    assert payload["checks_met"] == [] or all(
        c["type"] == "recovery" for c in payload["checks_met"]
    )


def test_failures_are_gaps_not_zeros():
    from app.agent.data_gaps import data_gap

    unavailable = _run(error=service.MarketRiskUnavailable("db down"))
    assert unavailable["gap"] == "unavailable" and "score" not in unavailable
    short = _run(_loaded(set(), n=100))
    assert short["error"].startswith("no ")
    message = ToolMessage(content=json.dumps(short), name="get_market_risk", tool_call_id="1")
    assert data_gap(message)["kind"] == "no_data"


def test_score_is_checked_in_answers():
    payload = _payload(_loaded({398, 399}))
    evidence = data_evidence.extract("get_market_risk", payload)
    score = payload["score"]["value"]
    right = check_answer(f"市场压力评分为 {score}，处于压力加速阶段。", [], [], evidence)
    assert right["matched"] == 1 and right["mismatch"] == 0
    wrong = check_answer(f"市场压力评分为 {score - 3:.1f}。", [], [], evidence)
    assert wrong["mismatch"] == 1


def test_macro_and_buzz_can_use_it_and_questions_route_to_macro():
    assert "get_market_risk" in AGENT_TOOL_NAMES["macro"]
    assert "get_market_risk" in AGENT_TOOL_NAMES["buzz"]
    for question in (
        "现在市场风险大吗",
        "VIX 期限结构倒挂了吗",
        "what's the VIX at",
        "大盘波动大不大",
    ):
        assert route_by_keywords(question) == "macro", question
    # A single stock's implied volatility stays an options question.
    assert route_by_keywords("NVDA 的隐含波动率多少") != "macro"
