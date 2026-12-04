import asyncio
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies.auth import get_current_user_id
from app.api.routes.portfolio import router as portfolio_router
from app.services.portfolio import get_portfolio_service
from app.services.portfolio.position_plan_ai import (
    NonPositiveNetValue,
    PositionPlanAiResult,
    build_messages,
    run_position_plan,
    summarize_positions,
)
from app.services.portfolio_ai_analysis import (
    AiKeyRejected,
    NoPositions,
    PortfolioAnalysisInvalid,
)
from app.services.technical_analysis import AiNotConfigured
from app.services.user_api_keys_service import get_user_api_keys_service

KEYS = {"deepseek": "secret-key"}

# Net value 10,000 = 12,000 securities - 2,000 margin debt.
HOLDINGS = {
    "accounts": [
        {
            "cash_balance": -2000,
            "portfolio_positions": [
                {"symbol": "AAPL", "units": 30, "price": 200},  # 6,000
                {"symbol": "MSFT", "units": 10, "price": 400},  # 4,000
                # OCC symbol without underlying_symbol: grouped under SPCX, 2 x 10 x 100
                {
                    "symbol": "SPCX270617P00050000",
                    "position_type": "option",
                    "units": 2,
                    "price": 10,
                },
                {"symbol": "HIDE", "units": 100, "price": 100, "is_hidden": True},
            ],
        }
    ]
}

ANSWER = {
    "summary": "仓位偏高，用了融资。",
    "target_exposure_pct": 90,
    "max_position_pct": 30,
    "targets": [
        {"symbol": "AAPL", "target_pct": 50, "action": "hold", "reason": "最大仓位"},
        {"symbol": "msft", "target_pct": 40, "action": "add", "reason": "核心"},
        {"symbol": "SPCX", "target_pct": 0, "action": "hold", "reason": "期权"},
        {"symbol": "ZZZ", "target_pct": 10, "action": "add", "reason": "不持有"},
    ],
    "risks": ["融资", " "],
    "steps": ["先减 AAPL"],
}


class FakeLlm:
    def __init__(self, *answers):
        self.answers, self.prompts = list(answers), []

    def with_structured_output(self, schema, method=None):
        return self

    async def ainvoke(self, prompt):
        self.prompts.append(prompt)
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer


def run(holdings=HOLDINGS, answer=ANSWER, **kwargs):
    args = dict(model_id="deepseek-flash", user_api_keys=KEYS, locale="zh")
    args.update(kwargs)
    args.setdefault("llm", FakeLlm(PositionPlanAiResult.model_validate(answer)))
    return asyncio.run(run_position_plan(holdings, **args))


class FigureTests(unittest.TestCase):
    def test_weights_use_net_value_and_group_options_by_underlying(self):
        figures = summarize_positions(HOLDINGS)
        self.assertEqual(figures["net_value"], 10000)
        self.assertEqual(figures["securities_value"], 12000)
        self.assertEqual(figures["exposure_pct"], 120)
        weights = {row["symbol"]: row["weight_pct"] for row in figures["positions"]}
        self.assertEqual(weights, {"AAPL": 60.0, "MSFT": 40.0, "SPCX": 20.0})
        self.assertTrue(
            next(r for r in figures["positions"] if r["symbol"] == "SPCX")["has_options"]
        )

    def test_no_positions_and_non_positive_net_value(self):
        with self.assertRaises(NoPositions):
            summarize_positions({"accounts": [{"portfolio_positions": []}]})
        with self.assertRaises(NonPositiveNetValue):
            summarize_positions(
                {
                    "accounts": [
                        {
                            "cash_balance": -500,
                            "portfolio_positions": [{"symbol": "A", "units": 1, "price": 100}],
                        }
                    ]
                }
            )

    def test_prompt_mentions_margin_profile_and_skips_hidden(self):
        messages = build_messages(
            summarize_positions(HOLDINGS),
            "zh",
            "conservative",
            "明年买房",
            {"max_position_pct": 20},
        )
        user = messages[1][1]
        self.assertIn("Margin debt: $2,000.00", user)
        self.assertIn("conservative", user)
        self.assertIn("明年买房", user)
        self.assertIn("single-name cap so far: 20", user)
        self.assertNotIn("HIDE", user)
        self.assertIn("Simplified Chinese", messages[0][1])


class RunTests(unittest.TestCase):
    def test_targets_are_held_to_cap_and_exposure(self):
        data = run()
        rows = {row["symbol"]: row for row in data["targets"]}
        self.assertNotIn("ZZZ", rows)  # not held: dropped
        # AAPL 50 -> capped to 30; MSFT 40 -> 30; sum 60 <= 90, no scaling
        self.assertEqual(rows["AAPL"]["target_pct"], 30.0)
        self.assertEqual(rows["MSFT"]["target_pct"], 30.0)
        self.assertEqual(rows["SPCX"]["target_pct"], 0.0)
        # actions follow the numbers, not the model's wording
        self.assertEqual(rows["AAPL"]["action"], "trim")
        self.assertEqual(rows["MSFT"]["action"], "trim")
        self.assertEqual(rows["SPCX"]["action"], "exit")
        self.assertEqual(rows["AAPL"]["current_pct"], 60.0)
        self.assertEqual(data["current_exposure_pct"], 120)
        self.assertEqual(data["risks"], ["融资"])
        self.assertEqual(data["model"], "deepseek-flash")

    def test_targets_scaled_down_when_sum_exceeds_exposure(self):
        answer = {**ANSWER, "target_exposure_pct": 40, "max_position_pct": 100}
        rows = {row["symbol"]: row["target_pct"] for row in run(answer=answer)["targets"]}
        # 50 + 40 + 0 = 90 -> scaled to 40
        self.assertAlmostEqual(rows["AAPL"] + rows["MSFT"] + rows["SPCX"], 40, places=0)
        self.assertGreater(rows["AAPL"], rows["MSFT"])

    def test_missing_target_stays_empty(self):
        answer = {**ANSWER, "targets": [ANSWER["targets"][0]]}
        rows = {row["symbol"]: row for row in run(answer=answer)["targets"]}
        self.assertIsNone(rows["MSFT"]["target_pct"])
        self.assertIsNone(rows["MSFT"]["action"])

    def test_unusable_answers_raise(self):
        with self.assertRaises(PortfolioAnalysisInvalid):
            run(
                answer={
                    **ANSWER,
                    "targets": [{"symbol": "ZZZ", "target_pct": 1, "action": "add", "reason": "x"}],
                }
            )
        with self.assertRaises(PortfolioAnalysisInvalid):
            run(answer={**ANSWER, "summary": " "})
        with self.assertRaises(PortfolioAnalysisInvalid):
            run(llm=FakeLlm({"unexpected": True}))

    def test_requires_users_own_key_and_maps_auth_errors(self):
        with self.assertRaises(AiNotConfigured):
            run(model_id=None)
        with self.assertRaises(AiNotConfigured):
            run(user_api_keys={"openai": "k"})
        with self.assertRaises(AiKeyRejected):
            run(llm=FakeLlm(RuntimeError("401 unauthorized")))


class FakePortfolioService:
    def __init__(self, holdings):
        self.holdings = holdings

    async def get_user_holdings(self, user_id):
        return self.holdings


class FakeKeys:
    async def get_keys_dict(self, user_id):
        return KEYS


def client(holdings=HOLDINGS):
    app = FastAPI()
    app.include_router(portfolio_router, prefix="/api/v1")
    app.dependency_overrides[get_current_user_id] = lambda: "u1"
    app.dependency_overrides[get_portfolio_service] = lambda: FakePortfolioService(holdings)
    app.dependency_overrides[get_user_api_keys_service] = lambda: FakeKeys()
    return TestClient(app)


def fake_run(answer=ANSWER):
    async def _run(holdings, **kwargs):
        return await run_position_plan(
            holdings, llm=FakeLlm(PositionPlanAiResult.model_validate(answer)), **kwargs
        )

    return _run


class RouteTests(unittest.TestCase):
    URL = "/api/v1/portfolio/analysis/position-plan"

    def post(self, body, holdings=HOLDINGS):
        with patch("app.api.routes.portfolio.analysis_routes.run_position_plan", fake_run()):
            return client(holdings).post(self.URL, json=body)

    def test_returns_checked_plan(self):
        res = self.post(
            {
                "model": "deepseek-flash",
                "locale": "zh",
                "risk_profile": "balanced",
                "current_plan": {"target_exposure_pct": 100, "max_position_pct": None},
            }
        )
        self.assertEqual(res.status_code, 200, res.text)
        body = res.json()
        self.assertEqual(body["max_position_pct"], 30)
        self.assertEqual(len(body["targets"]), 3)

    def test_error_codes(self):
        self.assertEqual(self.post({"locale": "zh"}).json()["detail"], "ai_not_configured")
        res = self.post({"model": "deepseek-flash"}, holdings={"accounts": []})
        self.assertEqual(res.json()["detail"], "no_positions")
        broke = {
            "accounts": [
                {
                    "cash_balance": -500,
                    "portfolio_positions": [{"symbol": "A", "units": 1, "price": 100}],
                }
            ]
        }
        self.assertEqual(
            self.post({"model": "deepseek-flash"}, broke).json()["detail"], "non_positive_net_value"
        )
        self.assertEqual(
            self.post({"model": "deepseek-flash", "risk_profile": "yolo"}).status_code, 422
        )


if __name__ == "__main__":
    unittest.main()
