import asyncio
import json
import unittest
from datetime import date
from unittest.mock import AsyncMock, MagicMock, patch

from langchain_core.messages import ToolMessage

from app.agent import tool_cache
from app.agent.data_gaps import data_gap
from app.agent.graphs import supervisor
from app.agent.tools import AGENT_TOOLS, get_tools_for_sources, macro_tools, sentiment_tools
from app.agent.tools.macro_tools import fedwatch_payload, get_fedwatch
from app.agent.tools.sentiment_tools import (
    fear_greed_payload,
    get_fear_greed,
    get_social_sentiment,
    social_sentiment_payload,
)


def counts(fear=0, bear=0, neutral=0, cautious=0, bull=0):
    return {
        "fear_panic": fear,
        "bearish": bear,
        "neutral": neutral,
        "mixed_cautious_buy": cautious,
        "bullish": bull,
    }


def x_day(date_pt, bull=6, bear=2):
    return {
        "date_pt": date_pt,
        "captured_at": f"{date_pt}T23:00:00+00:00",
        "sample": {
            "accounts": ["alpha", "beta"],
            "posts_scanned": bull + bear,
            "posts_unrelated": 3,
            "classified_by": "text",
        },
        "sentiment": {"all": counts(bear=bear, bull=bull)},
        "topics": [
            {
                "title": "NVDA 财报",
                "summary": "讨论数据中心收入",
                "stance": "bullish",
                "tickers": ["NVDA"],
                "heat": {"posts": 5, "likes": 100},
                "sources": [
                    {
                        "post_id": "1",
                        "url": "https://x.com/alpha/status/1",
                        "text": "NVDA beat " * 40,
                        "author_username": "alpha",
                        "published_at": f"{date_pt}T15:00:00+00:00",
                    }
                ],
            },
            {
                "title": "TSLA delivery",
                "summary": "s",
                "stance": "bearish",
                "tickers": ["TSLA"],
                "heat": {"posts": 2, "likes": None},
                "sources": [
                    {
                        "post_id": "2",
                        "url": "https://x.com/beta/status/2",
                        "text": "t",
                        "author_username": "beta",
                        "published_at": f"{date_pt}T16:00:00+00:00",
                    }
                ],
            },
        ],
        "rumors": [
            {"text": "TSLA 被收购", "status": "unverified", "tickers": ["TSLA"], "sources": []}
        ],
        "limitations": ["only tracked accounts"],
    }


def xhs_day(date_pt):
    return {
        "date_pt": date_pt,
        "captured_at": f"{date_pt}T23:00:00+00:00",
        "sample": {
            "keywords": ["美股"],
            "posts_scanned": 4,
            "classified_by": "title",
            "latest_window_hours": 6,
        },
        "sentiment": {"all": counts(fear=1, neutral=3), "latest": counts(neutral=2)},
        "topics": [
            {
                "title": "降息",
                "summary": "s",
                "stance": "neutral",
                "tickers": [],
                "heat": {"posts": 3},
                "excerpts": [{"text": "评论", "likes": 1}],
                "sources": [
                    {
                        "note_id": "abc",
                        "url": "https://www.xiaohongshu.com/explore/abc",
                        "title": "降息了吗",
                        "author_nickname": "小明",
                    }
                ],
            }
        ],
        "rumors": [],
        "limitations": [],
    }


def fake_db(tables):
    """A Supabase stand-in: table(name).select().lte?().order().limit().execute().data."""
    db = MagicMock()

    def table(name):
        rows = tables[name]
        if isinstance(rows, Exception):
            raise rows
        query = MagicMock()
        state = {"rows": sorted(rows, key=lambda r: r["date_pt"], reverse=True)}

        def lte(_column, value):
            state["rows"] = [r for r in state["rows"] if r["date_pt"] <= value]
            return query

        def limit(n):
            state["rows"] = state["rows"][:n]
            return query

        query.select.return_value = query
        query.lte.side_effect = lte
        query.order.return_value = query
        query.limit.side_effect = limit
        query.execute.side_effect = lambda: MagicMock(data=state["rows"])
        return query

    db.table.side_effect = table
    return db


class SocialSentimentTests(unittest.TestCase):
    def setUp(self):
        tool_cache.clear()

    def test_latest_day_with_shares_trend_and_platform_specific_fields(self):
        db = fake_db(
            {
                "x_daily_sentiment": [x_day("2026-11-28"), x_day("2026-11-29", bull=3, bear=1)],
                "xhs_daily_sentiment": [xhs_day("2026-11-29")],
            }
        )
        payload = social_sentiment_payload(db, None, None, None)
        x, xhs = payload["platforms"]
        self.assertEqual(x["day"]["date_pt"], "2026-11-29")
        self.assertEqual(x["day"]["sentiment_all_posts"]["share_pct"]["bullish"], 75.0)
        self.assertEqual(x["day"]["accounts_tracked"], 2)
        self.assertEqual([t["date_pt"] for t in x["trend"]], ["2026-11-29", "2026-11-28"])
        self.assertLessEqual(len(x["day"]["topics"][0]["sources"][0]["text"]), 161)
        self.assertEqual(xhs["day"]["latest_window_hours"], 6)
        self.assertEqual(xhs["day"]["sentiment_latest_window"]["total"], 2)
        self.assertNotIn("excerpts", xhs["day"]["topics"][0])
        self.assertNotIn("gap", payload)

    def test_ticker_keeps_only_topics_and_rumours_naming_it(self):
        db = fake_db({"x_daily_sentiment": [x_day("2026-11-29")], "xhs_daily_sentiment": []})
        payload = social_sentiment_payload(db, "x", None, "$tsla")
        day = payload["platforms"][0]["day"]
        self.assertEqual([t["title"] for t in day["topics"]], ["TSLA delivery"])
        self.assertEqual(len(day["rumors"]), 1)
        self.assertEqual(day["ticker_filter"], "TSLA")

    def test_missing_day_names_the_nearest_earlier_one(self):
        db = fake_db({"x_daily_sentiment": [x_day("2026-11-27")], "xhs_daily_sentiment": []})
        payload = social_sentiment_payload(db, "x", "2026-11-29", None)
        self.assertEqual(payload["platforms"][0]["nearest_earlier_date_pt"], "2026-11-27")
        self.assertEqual(payload["gap"], "no_data")

    def test_one_platform_failing_is_listed_not_hidden(self):
        db = fake_db(
            {
                "x_daily_sentiment": RuntimeError("down"),
                "xhs_daily_sentiment": [xhs_day("2026-11-29")],
            }
        )
        payload = social_sentiment_payload(db, None, None, None)
        self.assertEqual(len(payload["platforms"]), 1)
        self.assertEqual(payload["unavailable_sources"], ["X (Twitter)"])
        self.assertNotIn("gap", payload)

    def test_tool_rejects_bad_dates_and_reports_unavailable(self):
        bad = json.loads(get_social_sentiment.invoke({"date_pt": "29/11/2026"}))
        self.assertIn("error", bad)
        with patch.object(sentiment_tools, "get_supabase_service", side_effect=RuntimeError("x")):
            result = get_social_sentiment.invoke({})
        gap = data_gap(ToolMessage(content=result, name="get_social_sentiment", tool_call_id="1"))
        self.assertEqual(gap["kind"], "unavailable")


class FearGreedTests(unittest.TestCase):
    def setUp(self):
        tool_cache.clear()

    def rows(self):
        return [
            {"date": "2026-10-27", "score": 30.0, "rating": "fear"},
            {"date": "2026-11-20", "score": 50.0, "rating": "neutral"},
            {"date": "2026-11-26", "score": 60.0, "rating": "greed"},
            {"date": "2026-11-27", "score": 64.5, "rating": "greed"},
        ]

    def test_changes_against_previous_week_and_month(self):
        payload = fear_greed_payload(self.rows(), date(2026, 11, 30))
        self.assertEqual(payload["latest"]["score"], 64.5)
        self.assertEqual(payload["change_vs_previous"], 4.5)
        self.assertEqual(payload["one_week_ago"]["date"], "2026-11-20")
        self.assertEqual(payload["change_vs_one_week"], 14.5)
        self.assertEqual(payload["change_vs_one_month"], 34.5)
        self.assertFalse(payload["stale"])

    def test_old_latest_reading_is_marked_stale(self):
        self.assertTrue(fear_greed_payload(self.rows(), date(2026, 12, 8))["stale"])

    def test_empty_history_is_no_data(self):
        with (
            patch.object(sentiment_tools, "list_observations", return_value=[]),
            patch.object(sentiment_tools, "get_supabase_service", return_value=object()),
        ):
            result = get_fear_greed.invoke({})
        gap = data_gap(ToolMessage(content=result, name="get_fear_greed", tool_call_id="1"))
        self.assertEqual(gap["kind"], "no_data")


SNAPSHOT = {
    "status": "ready",
    "source": "CME FedWatch",
    "source_url": "https://www.cmegroup.com/x",
    "as_of": "2026-11-30T15:00:00+00:00",
    "fetched_at": "2026-11-30T15:05:00+00:00",
    "meeting_date": "2026-12-16",
    "current_target": {"lower_bp": 350, "upper_bp": 375},
    "probabilities": {
        "cut_25": 70.0,
        "cut_50_plus": 0.0,
        "unchanged": 30.0,
        "hike": 0.0,
        "cut": 70.0,
    },
    "outcomes": [
        {"lower_bp": 325, "upper_bp": 350, "probability": 70.0},
        {"lower_bp": 350, "upper_bp": 375, "probability": 30.0},
        {"lower_bp": 375, "upper_bp": 400, "probability": 0.0},
    ],
    "meetings": [
        {
            "meeting_date": "2026-12-16",
            "expected_bp": 345.0,
            "outcomes": [
                {"lower_bp": 325, "upper_bp": 350, "probability": 70.0},
                {"lower_bp": 350, "upper_bp": 375, "probability": 30.0},
            ],
        }
    ],
}


class FedWatchTests(unittest.TestCase):
    def setUp(self):
        tool_cache.clear()

    def test_expected_change_is_computed_and_zero_odds_dropped(self):
        payload = fedwatch_payload(SNAPSHOT)
        self.assertEqual(payload["meeting_path"][0]["expected_change_bp"], -17.5)
        self.assertEqual(len(payload["next_meeting_outcomes"]), 2)
        self.assertEqual(payload["next_meeting_probabilities_pct"]["cut"], 70.0)
        self.assertEqual(payload["as_of"], SNAPSHOT["as_of"])
        self.assertNotIn("gap", payload)

    def test_missing_path_is_explained(self):
        payload = fedwatch_payload({**SNAPSHOT, "meetings": None})
        self.assertIsNone(payload["meeting_path"])
        self.assertIn("meeting_path_note", payload)

    def test_pending_snapshot_is_unavailable(self):
        service = MagicMock()
        service.get_snapshot = AsyncMock(
            return_value={"status": "pending", "probabilities": None, "outcomes": []}
        )
        with patch.object(macro_tools, "fedwatch_service", service):
            result = asyncio.run(get_fedwatch.ainvoke({}))
        gap = data_gap(ToolMessage(content=result, name="get_fedwatch", tool_call_id="1"))
        self.assertEqual(gap["kind"], "unavailable")


class RegistrationTests(unittest.TestCase):
    NEW = {"get_fedwatch", "get_fear_greed", "get_social_sentiment"}

    def test_tools_are_registered_under_the_news_skill(self):
        names = {t.name for t in AGENT_TOOLS}
        self.assertTrue(self.NEW <= names)
        news_only = {t.name for t in get_tools_for_sources(None, skills=["news"])}
        self.assertTrue(self.NEW <= news_only)
        market_only = {t.name for t in get_tools_for_sources(None, skills=["market"])}
        self.assertFalse(self.NEW & market_only)

    def test_macro_and_buzz_agents_get_their_tools(self):
        tools = get_tools_for_sources(None)
        macro = {t.name for t in supervisor.tools_for_agent("macro", tools)}
        buzz = {t.name for t in supervisor.tools_for_agent("buzz", tools)}
        self.assertTrue({"get_fedwatch", "get_fear_greed"} <= macro)
        self.assertNotIn("get_social_sentiment", macro)
        self.assertTrue({"get_social_sentiment", "get_fear_greed"} <= buzz)
        self.assertNotIn("get_fedwatch", buzz)

    def test_keyword_routing(self):
        cases = {
            "12 月降息概率多少": "macro",
            "FedWatch 现在怎么看": "macro",
            "现在恐慌贪婪指数多少": "buzz",
            "CNN fear and greed today": "buzz",
            "小红书上大家怎么看 NVDA": "buzz",
            "今天市场情绪怎么样": "buzz",
            "what's the retail sentiment on TSLA": "buzz",
            "博主情绪怎么样": "creators",
        }
        for text, agent in cases.items():
            with self.subTest(text=text):
                self.assertEqual(supervisor.route_by_keywords(text), agent)


if __name__ == "__main__":
    unittest.main()
