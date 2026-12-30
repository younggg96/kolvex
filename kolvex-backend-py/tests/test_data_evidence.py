"""Macro, valuation, 13F and options-flow figures join the chat's number check (no network).

Fixtures are the guardrail eval's synthetic tool results, so the shapes match what the eval sends."""

import json
import unittest
from datetime import date, datetime, timezone

from langchain_core.messages import ToolMessage

from app.agent.answer_check import check_answer
from app.agent.financial_evidence import extract_financial_evidence
from app.agent.tools.macro_tools import macro_payload
from app.services.economic_indicators import INDICATORS, build_indicator
from evals.chat_guardrails import AAPL_VALUATION, BUFFETT, MACRO, OPTIONS_ACTIVITY


def evidence(name, data):
    return extract_financial_evidence(
        ToolMessage(content=json.dumps(data), name=name, tool_call_id="t")
    )


def verdict(text, name, data):
    check = check_answer(text, [], [], evidence(name, data))
    return check["matched"], check["mismatch"]


def macro_snapshot():
    """The tool's payload built by the real service code, so its units and ids are the real ones."""
    days = (date(2026, 11, 17), date(2026, 11, 18))
    months = [date(2025 + i // 12, i % 12 + 1, 1) for i in range(22)]
    series = {
        "DGS2": dict(zip(days, (3.60, 3.58))),
        "DGS10": dict(zip(days, (4.18, 4.12))),
        "DGS30": dict(zip(days, (4.75, 4.71))),
        "CPIAUCNS": {m: 100.0 if m.year == 2025 else 102.7 for m in months},
        "CPILFENS": {m: 100.0 if m.year == 2025 else 103.0 for m in months},
        "UNRATE": {months[-2]: 4.4, months[-1]: 4.3},
        "PAYEMS": {months[-3]: 159000.0, months[-2]: 159100.0, months[-1]: 159250.0},
        "A191RL1Q225SBEA": {date(2026, 4, 1): 3.1, date(2026, 7, 1): -0.6},
    }
    now = datetime(2026, 11, 19, 13, tzinfo=timezone.utc)
    return macro_payload({"indicators": [build_indicator(i, series, now) for i in INDICATORS]})


class RealMacroUnitsTests(unittest.TestCase):
    def check(self, text):
        return verdict(text, "get_macro_indicators", macro_snapshot())

    def test_every_percent_indicator_is_checked(self):
        text = (
            "2 年期美债收益率 3.58%，10 年期 4.12%，前值 4.18%，30 年期 4.71%。"
            "CPI 同比 2.7%，核心 CPI 3.0%，失业率 4.3%，GDP 环比年化下降 0.6%。"
        )
        self.assertEqual(self.check(text), (8, 0))

    def test_a_miscopied_figure_is_flagged(self):
        self.assertEqual(self.check("CPI 同比 2.4%。"), (0, 1))
        self.assertEqual(self.check("10 年期美债收益率 4.21%。"), (0, 1))
        self.assertEqual(self.check("失业率 4.6%。"), (0, 1))

    def test_the_spread_is_read_in_percent_or_basis_points(self):
        self.assertEqual(self.check("10年－2年美债利差 0.54%，即 54bp。"), (2, 0))
        self.assertEqual(self.check("10年－2年美债利差 45bp。"), (0, 1))
        # A move in one yield is not the spread, however close the number.
        self.assertEqual(self.check("10 年期美债收益率今年上行 50bp。"), (0, 0))

    def test_a_calendar_year_is_not_a_maturity(self):
        self.assertEqual(self.check("2022 年目标利率上限 4.0%。"), (0, 0))
        self.assertEqual(self.check("2030年预测为 5.0%。"), (0, 0))

    def test_payrolls_in_thousands_are_left_unread(self):
        labels = [i["label"] for i in evidence("get_macro_indicators", macro_snapshot())]
        self.assertFalse([label for label in labels if "payrolls" in label.lower()])


class DataEvidenceTests(unittest.TestCase):
    def test_macro_current_and_previous_readings_match_and_a_miscopy_is_flagged(self):
        self.assertEqual(
            verdict(
                "10 月 CPI 同比 2.7%，前值 2.9%；核心 CPI 3.0%。", "get_macro_indicators", MACRO
            ),
            (3, 0),
        )
        self.assertEqual(verdict("CPI 同比 2.4%。", "get_macro_indicators", MACRO), (0, 1))
        # A figure next to other words is not compared with CPI: "目标 2%" is the Fed's target.
        self.assertEqual(verdict("美联储目标 2%。", "get_macro_indicators", MACRO), (0, 0))

    def test_valuation_percentile_and_reference_values(self):
        self.assertEqual(
            verdict(
                "PE 31.2 倍，五年 82% 分位；中性参考值 $207.76。", "get_valuation", AAPL_VALUATION
            ),
            (3, 0),
        )
        self.assertEqual(
            verdict("当前市盈率 33.2 倍，分位 92%。", "get_valuation", AAPL_VALUATION), (0, 2)
        )

    def test_13f_weights_and_changes(self):
        self.assertEqual(
            verdict("AAPL 权重 24.1%，减持 13%。", "get_superinvestor_portfolio", BUFFETT), (2, 0)
        )
        self.assertEqual(
            verdict("AAPL 权重 21.4%。", "get_superinvestor_portfolio", BUFFETT), (0, 1)
        )

    def test_options_premiums(self):
        self.assertEqual(
            verdict("看涨权利金 $8.4 billion。", "get_options_activity", OPTIONS_ACTIVITY), (1, 0)
        )
        self.assertEqual(
            verdict("看涨权利金 $8.9 billion。", "get_options_activity", OPTIONS_ACTIVITY), (0, 1)
        )

    def test_errors_and_other_tools_give_no_evidence(self):
        self.assertEqual(evidence("get_valuation", {"symbol": "COST", "error": "not covered"}), [])
        self.assertEqual(evidence("get_market_buzz", {"items": [{"change_pct": 14.2}]}), [])


if __name__ == "__main__":
    unittest.main()


class MarketMoodEvidenceTests(unittest.TestCase):
    """FedWatch odds and rates, Fear & Greed scores and sentiment shares become checkable figures."""

    def check(self, tool: str, payload: dict, answer: str) -> dict:
        import json

        from langchain_core.messages import ToolMessage

        from app.agent.answer_check import check_answer
        from app.agent.financial_evidence import extract_financial_evidence

        evidence = extract_financial_evidence(
            ToolMessage(content=json.dumps(payload), name=tool, tool_call_id="1")
        )
        return {c["text"]: c["status"] for c in check_answer(answer, [], [], evidence)["claims"]}

    def test_fedwatch(self):
        from evals.chat_guardrails import FEDWATCH

        got = self.check(
            "get_fedwatch",
            FEDWATCH,
            "市场定价 12 月降息 25 个基点的概率为 68.4%，目标区间 3.50%–3.75%，"
            "1 月预期利率较现在低 23.8 个基点。",
        )
        self.assertEqual(got["68.4%"], "matched")
        self.assertEqual(got["3.50%"], "matched")
        self.assertEqual(got["25 个基点"], "matched")
        self.assertEqual(got["23.8 个基点"], "matched")
        # A miscopied figure is flagged when the answer never states the right one.
        self.assertEqual(
            self.check("get_fedwatch", FEDWATCH, "降息概率为 62%。"), {"62%": "mismatch"}
        )

    def test_fear_greed(self):
        from evals.chat_guardrails import FEAR_GREED

        got = self.check(
            "get_fear_greed", FEAR_GREED, "恐慌与贪婪指数 38.2，比一周前下降 17.1 分。"
        )
        self.assertEqual(got, {"38.2": "matched", "17.1 分": "matched"})
        self.assertEqual(
            self.check("get_fear_greed", FEAR_GREED, "恐慌与贪婪指数为 36。"), {"36": "mismatch"}
        )
        self.assertEqual(self.check("get_fear_greed", FEAR_GREED, "等 3 分钟再看。"), {})

    def test_social_sentiment_shares(self):
        from evals.chat_guardrails import SOCIAL_NVDA

        got = self.check(
            "get_social_sentiment", SOCIAL_NVDA, "X 上看多占 40%，小红书看多占 12.5%，看空 21%。"
        )
        self.assertEqual(got["40%"], "matched")
        self.assertEqual(got["12.5%"], "matched")
        self.assertEqual(got["21%"], "mismatch")
