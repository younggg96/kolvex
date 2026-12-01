"""X posts, research reports, 动态, saved chart analysis, Polymarket, consensus, preferences."""

import asyncio
import json
import unittest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pandas as pd
from langchain_core.messages import ToolMessage

from app.agent import chat_memory as cm
from app.agent import tool_cache
from app.agent.answer_check import check_answer
from app.agent.data_gaps import data_gap
from app.agent.financial_evidence import extract_financial_evidence
from app.agent.graphs import supervisor
from app.agent.tools import chart_analysis_tools, get_tools_for_sources
from app.agent.tools.chart_analysis_tools import polymarket_payload, saved_technical_payload
from app.agent.tools.estimates_tools import estimates_payload
from app.agent.tools.person_update_tools import is_fed_official, person_updates_payload
from app.agent.tools.research_report_tools import research_reports_payload
from app.agent.tools.x_creator_tools import match_creators, x_posts_payload

NOW = datetime(2026, 11, 30, tzinfo=timezone.utc)


class Query:
    """Records the filters a tool applies; returns the rows it was given."""

    def __init__(self, rows):
        self.rows, self.calls = rows, []

    def __getattr__(self, name):
        def call(*args, **kwargs):
            self.calls.append((name, args))
            return self

        return call

    def execute(self):
        return MagicMock(data=self.rows)


def db_with(tables: dict) -> MagicMock:
    queries = {name: Query(rows) for name, rows in tables.items()}
    db = MagicMock()
    db.table.side_effect = lambda name: queries[name]
    db.queries = queries
    return db


CREATORS = [
    {"username": "elonmusk", "display_name": "Elon Musk"},
    {"username": "muskfan", "display_name": "Musk Fan"},
    {"username": "unusual_whales", "display_name": "unusual_whales"},
]
POST = {
    "id": "1",
    "author_username": "unusual_whales",
    "url": "https://x.com/unusual_whales/status/1",
    "published_at": "2026-11-29T15:00:00+00:00",
    "text": "NVDA calls are busy " * 30,
    "cashtags": ["NVDA"],
    "metrics": {"likes": 120, "views": 5000},
    "ai_analysis": {
        "status": "complete",
        "summary_zh": "作者提到 NVDA 看涨期权活跃。",
        "summary_en": "NVDA calls are active.",
        "stock_relevance": "related",
    },
}


class XCreatorPostTests(unittest.TestCase):
    def test_exact_handle_or_name_wins_over_substrings(self):
        self.assertEqual(
            [c["username"] for c in match_creators(CREATORS, "@ElonMusk")], ["elonmusk"]
        )
        self.assertEqual(len(match_creators(CREATORS, "musk")), 2)

    def test_posts_carry_link_text_and_stored_summary(self):
        db = db_with({"x_creators": CREATORS, "x_posts": [POST]})
        out = x_posts_payload(db, "unusual_whales", "$nvda", "calls", 7, NOW)
        post = out["posts"][0]
        self.assertEqual(post["url"], POST["url"])
        self.assertLessEqual(len(post["text"]), 281)
        self.assertEqual(post["summary_zh"], "作者提到 NVDA 看涨期权活跃。")
        self.assertEqual(out["ticker"], "NVDA")
        calls = db.queries["x_posts"].calls
        self.assertIn(("eq", ("author_username", "unusual_whales")), calls)
        self.assertIn(("contains", ("cashtags", ["NVDA"])), calls)
        self.assertIn(("ilike", ("text", "%calls%")), calls)

    def test_ambiguous_and_unknown_creators(self):
        db = db_with({"x_creators": CREATORS, "x_posts": []})
        self.assertEqual(x_posts_payload(db, "musk", None, None, 7, NOW)["status"], "ambiguous")
        missing = x_posts_payload(db, "nobody", None, None, 7, NOW)
        self.assertTrue(missing["error"].startswith("no "))

    def test_unfinished_analysis_is_not_shown_as_a_summary(self):
        row = {**POST, "ai_analysis": {"status": "pending"}}
        out = x_posts_payload(
            db_with({"x_creators": CREATORS, "x_posts": [row]}), None, None, None, 7, NOW
        )
        self.assertNotIn("summary_zh", out["posts"][0])


class ResearchReportTests(unittest.TestCase):
    def test_newest_report_in_full_and_earlier_ratings(self):
        rows = [
            {"id": "b", "ticker": "NVDA", "trade_date": "2026-11-20", "final_decision": "HOLD",
             "full_signal": "x" * 3000},
            {"id": "a", "ticker": "NVDA", "trade_date": "2026-10-01", "final_decision": "BUY"},
        ]  # fmt: skip
        out = research_reports_payload(db_with({"trading_analyses": rows}), "nvda")
        self.assertEqual(out["latest"]["rating"], "HOLD")
        self.assertLessEqual(len(out["latest"]["final_decision_text"]), 1501)
        self.assertEqual(out["earlier"], [{**out["earlier"][0], "rating": "BUY"}])
        self.assertNotIn("final_decision_text", out["earlier"][0])

    def test_no_report_is_no_data(self):
        out = research_reports_payload(db_with({"trading_analyses": []}), "COST")
        self.assertTrue(out["error"].startswith("no "))


UPDATES = [
    {"person": "Christopher J. Waller", "person_cn": "沃勒", "published_at": "2026-11-28T15:00:00Z",
     "title": "Waller on rate cuts", "summary": "Supports a December cut", "tags": [], "tickers": [],
     "impact": "high", "source_url": "https://www.federalreserve.gov/x"},
    {"person": "Jensen Huang", "person_cn": "黄仁勋", "published_at": "2026-11-27T15:00:00Z",
     "title": "Blackwell demand", "summary": "Demand is strong", "tags": ["AI"], "tickers": ["NVDA"],
     "impact": "medium", "source_url": "https://nvidia.com/x"},
    {"person": "Someone", "person_cn": "某官员", "published_at": "2026-11-26T15:00:00Z",
     "title": "Remarks", "summary": "Inflation", "tags": ["Fed official"], "tickers": [],
     "impact": "low", "source_url": "https://example.com/x"},
]  # fmt: skip


class PersonUpdateTests(unittest.TestCase):
    def test_fed_officials_match_the_web_roster_and_tag(self):
        self.assertTrue(is_fed_official(UPDATES[0]))  # middle initial dropped
        self.assertFalse(is_fed_official(UPDATES[1]))
        self.assertTrue(is_fed_official(UPDATES[2]))
        out = person_updates_payload(UPDATES, fed_only=True)
        self.assertEqual([i["person_cn"] for i in out["items"]], ["沃勒", "某官员"])

    def test_filters_by_person_ticker_and_keywords(self):
        self.assertEqual(len(person_updates_payload(UPDATES, person="黄仁勋")["items"]), 1)
        self.assertEqual(len(person_updates_payload(UPDATES, ticker="$nvda")["items"]), 1)
        self.assertEqual(len(person_updates_payload(UPDATES, query="december cut")["items"]), 1)
        self.assertIn("error", person_updates_payload(UPDATES, person="nobody"))


class ChartAndPolymarketTests(unittest.TestCase):
    def setUp(self):
        tool_cache.clear()

    def test_saved_analysis_keeps_the_view_but_not_the_entry_plan(self):
        rows = [{"created_at": "2026-11-20", "payload": {
            "trend": "uptrend", "bias": "bullish", "summary": "s", "levels": [{"price": 180}],
            "signals": ["a"], "setup": {"entry_low": 170, "targets": [200]}}}]  # fmt: skip
        out = saved_technical_payload(rows, "NVDA")
        self.assertTrue(out["has_conditional_plan"])
        self.assertNotIn("setup", out)
        self.assertEqual(out["saved_at"], "2026-11-20")
        self.assertTrue(saved_technical_payload([], "NVDA")["error"].startswith("no "))

    def test_polymarket_filters_by_company_and_reports_gaps(self):
        snapshot = {"status": "ready", "fetched_at": "t", "markets": [
            {"question": "NVDA largest company?", "symbols": ["NVDA"], "status": "stale",
             "outcomes": [{"label": "Yes", "probability": 61.5}, {"label": "No", "probability": 38.5}]},
            {"question": "AAPL?", "symbols": ["AAPL"], "outcomes": []}]}  # fmt: skip
        out = polymarket_payload(snapshot, "NVDA")
        self.assertEqual(len(out["markets"]), 1)
        self.assertTrue(out["markets"][0]["stale"])
        self.assertIn("error", polymarket_payload(snapshot, "TSLA"))
        service = MagicMock(
            get_snapshot=AsyncMock(return_value={"status": "pending", "markets": []})
        )
        with patch.object(chart_analysis_tools, "polymarket_tech_service", service):
            result = asyncio.run(chart_analysis_tools.get_polymarket_tech.ainvoke({}))
        gap = data_gap(ToolMessage(content=result, name="get_polymarket_tech", tool_call_id="1"))
        self.assertEqual(gap["kind"], "unavailable")
        evidence = extract_financial_evidence(
            ToolMessage(content=json.dumps(out), name="get_polymarket_tech", tool_call_id="1")
        )
        check = check_answer("Polymarket 上押注概率 61.5%。", [], [], evidence)
        self.assertEqual(check["matched"], 1)


def frame(rows: dict) -> pd.DataFrame:
    return pd.DataFrame.from_dict(rows, orient="index")


class EstimatesTests(unittest.TestCase):
    def test_consensus_periods_and_past_surprises(self):
        earnings = frame({
            "0q": {"avg": 1.25, "low": 1.1, "high": 1.4, "yearAgoEps": 0.81, "numberOfAnalysts": 40, "growth": 0.543},
            "+1y": {"avg": 6.0, "low": 5.0, "high": 7.0, "yearAgoEps": 4.0, "numberOfAnalysts": 45, "growth": float("nan")},
        })  # fmt: skip
        revenue = frame({"0q": {"avg": 6.5e10, "low": 6e10, "high": 7e10, "yearAgoRevenue": 3.5e10,
                                "numberOfAnalysts": 38, "growth": 0.86}})  # fmt: skip
        history = frame({
            pd.Timestamp("2026-07-31"): {"epsActual": 1.05, "epsEstimate": 1.0, "surprisePercent": 0.05},
            pd.Timestamp("2026-04-30"): {"epsActual": 0.9, "epsEstimate": 0.95, "surprisePercent": -0.0526},
        })  # fmt: skip
        out = estimates_payload("NVDA", earnings, revenue, history, "2026-11-30T00:00:00Z")
        current = out["estimates"][0]
        self.assertEqual((current["eps_avg"], current["eps_growth_pct"]), (1.25, 54.3))
        self.assertEqual(current["revenue_avg"], 6.5e10)
        self.assertIsNone(out["estimates"][1]["eps_growth_pct"])  # NaN never becomes 0
        self.assertEqual(
            [q["quarter"] for q in out["past_surprises"]], ["2026-07-31", "2026-04-30"]
        )
        self.assertEqual(out["past_surprises"][1]["surprise_pct"], -5.26)
        evidence = extract_financial_evidence(
            ToolMessage(content=json.dumps(out), name="get_earnings_estimates", tool_call_id="1")
        )
        got = check_answer(
            "一致预期 EPS $1.25，上季超预期 5%。另说预期 EPS $1.45。", [], [], evidence
        )
        self.assertEqual([c["status"] for c in got["claims"]].count("matched"), 2)

    def test_empty_frames_are_no_data(self):
        out = estimates_payload("XYZ", pd.DataFrame(), None, None, "t")
        self.assertTrue(out["error"].startswith("no "))


class RoutingAndToolSetTests(unittest.TestCase):
    def test_routes(self):
        cases = {
            "X 博主最近怎么看 TSLA": "creators",
            "推特大V 最近说了什么": "creators",
            "NVDA 一致预期是多少": "earnings",
            "鲍威尔最近怎么说": "macro",
            "Polymarket 上怎么押 NVDA": "buzz",
        }
        for text, agent in cases.items():
            with self.subTest(text=text):
                self.assertEqual(supervisor.route_by_keywords(text), agent)

    def test_agents_get_their_new_tools(self):
        tools = get_tools_for_sources(None)
        names = lambda agent: {t.name for t in supervisor.tools_for_agent(agent, tools)}  # noqa: E731
        self.assertIn("get_x_creator_posts", names("creators"))
        self.assertIn("get_earnings_estimates", names("earnings"))
        self.assertIn("get_person_updates", names("macro"))
        self.assertIn("get_polymarket_tech", names("buzz"))
        for name in ("get_research_reports", "get_saved_technical_analysis"):
            self.assertIn(name, names("research"))


class PreferenceMemoryTests(unittest.TestCase):
    def test_stated_preferences_only(self):
        self.assertEqual(cm.detect_preferences("以后回答短一点"), {"answer_length": "short"})
        self.assertEqual(cm.detect_preferences("我做长线"), {"horizon": "long_term"})
        self.assertEqual(cm.detect_preferences("I'm a swing trader"), {"horizon": "short_term"})
        for question in ("长线怎么看？", "我做短线吗？", "长期投资有什么风险"):
            with self.subTest(question=question):
                self.assertEqual(cm.detect_preferences(question), {})

    def test_later_statement_replaces_earlier_and_reaches_the_prompt(self):
        merged = cm.merge_preferences({"answer_length": {"value": "detailed", "since": "2026-11-01"}},
                                      {"answer_length": "short"}, "2026-11-30")  # fmt: skip
        self.assertEqual(merged["answer_length"], {"value": "short", "since": "2026-11-30"})
        note = cm.memory_note(None, {"preferences": merged})
        self.assertIn("asked for short answers (on 2026-11-30)", note)
        self.assertIn("never a reason to give buy / sell advice", note)

    def test_missing_column_keeps_the_rest_of_the_memory(self):
        calls = []

        def table(_name):
            query = MagicMock()

            def select(columns):
                calls.append(columns)
                if "preferences" in columns:
                    raise RuntimeError("column chat_user_memory.preferences does not exist")
                return query

            query.select.side_effect = select
            query.eq.return_value = query
            query.limit.return_value = query
            query.execute.return_value = MagicMock(data=[{"language": "zh", "tickers": {}}])
            return query

        db = MagicMock()
        db.table.side_effect = table
        with patch.object(cm, "_db", lambda: db), patch.object(cm, "_preferences_column", True):
            row = asyncio.run(cm.load_user_memory("u"))
            self.assertEqual(row["language"], "zh")
            self.assertFalse(cm._preferences_column)
        self.assertEqual(len(calls), 2)


if __name__ == "__main__":
    unittest.main()
