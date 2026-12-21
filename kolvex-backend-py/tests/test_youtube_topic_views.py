import asyncio
import unittest
from unittest.mock import AsyncMock, Mock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies.auth import verify_admin
from app.api.routes import youtube_auto_import as routes
from app.core.supabase import get_supabase_service
from app.services import youtube_auto_import as auto
from app.services import youtube_topic_views as topics

TRANSCRIPT = (
    "今天聊聊美联储。我认为一月份再加息二十五个基点的概率不低，前提是核心PCE不回落。\n"
    "The 10-year yield is at 4.985%, and it needs to hold below 4.9% for a real reversal.\n"
    "半导体板块我继续看好，英伟达和AMD都会受益。"
)

VIDEO = {
    "video_id": "abcdefghijk",
    "title": "美联储一月会加息吗",
    "published_at": "2026-12-20T21:48:02Z",
    "channel_id": "UC" + "a" * 22,
    "channel_title": "老A聊美股",
}


def view(**overrides):
    base = {
        "category": "rates",
        "topic_key": "fed_policy",
        "topic": "美联储 加息",
        "claim": "他判断 1 月再加息 25 个基点的概率不低，前提是核心 PCE 不回落",
        "stance": "偏鹰",
        "market_impact": "negative",
        "time_horizon": "1 月议息会议前",
        "related_tickers": [],
        "evidence_quote": "我认为一月份再加息二十五个基点的概率不低",
    }
    return {**base, **overrides}


class CleanTopicViewsTests(unittest.TestCase):
    def clean(self, raw):
        return topics.clean_topic_views(raw, TRANSCRIPT)

    def test_keeps_valid_view(self):
        kept, dropped = self.clean([view()])
        self.assertEqual(dropped, 0)
        self.assertEqual(kept[0]["topic_key"], "fed_policy")
        self.assertEqual(kept[0]["market_impact"], "negative")

    def test_missing_or_non_list_is_empty_not_dropped(self):
        for raw in (None, {}, "views"):
            with self.subTest(raw=raw):
                self.assertEqual(self.clean(raw), ([], 0))

    def test_quote_matches_despite_spacing_punctuation_case_and_width(self):
        quotes = [
            "我认为 一月份再加息，二十五个基点的概率不低。",
            "the 10-YEAR yield is at 4.985%",
            "ｔｈｅ　１０－ｙｅａｒ　ｙｉｅｌｄ",
        ]
        for quote in quotes:
            with self.subTest(quote=quote):
                kept, dropped = self.clean([view(evidence_quote=quote)])
                self.assertEqual((len(kept), dropped), (1, 0))

    def test_invented_or_too_short_quote_is_dropped(self):
        for quote in ("美联储明年会降息三次", "美联", "", None):
            with self.subTest(quote=quote):
                self.assertEqual(self.clean([view(evidence_quote=quote)]), ([], 1))

    def test_unknown_topic_key_becomes_other(self):
        kept, _ = self.clean([view(topic_key="fed_hike_odds")])
        self.assertEqual(kept[0]["topic_key"], "other")

    def test_invalid_fields_drop_only_that_view(self):
        bad = [
            view(category="stocks"),
            view(market_impact="very_bad"),
            view(claim=""),
            view(claim="长" * 201),
            view(topic=None),
            view(stance=["偏鹰"]),
            "not a dict",
        ]
        kept, dropped = self.clean(bad + [view()])
        self.assertEqual((len(kept), dropped), (1, len(bad)))

    def test_missing_market_impact_is_neutral(self):
        raw = view()
        del raw["market_impact"]
        kept, _ = self.clean([raw])
        self.assertEqual(kept[0]["market_impact"], "neutral")

    def test_only_first_eight_are_considered(self):
        kept, dropped = self.clean([view(topic=f"话题{i}") for i in range(10)])
        self.assertEqual((len(kept), dropped), (8, 0))
        self.assertEqual(kept[-1]["topic"], "话题7")

    def test_related_tickers_are_normalized_deduplicated_and_capped(self):
        raw = view(related_tickers=["$nvda", "NVDA", "amd", "not a ticker", 7, "A", "B", "C", "D"])
        kept, _ = self.clean([raw])
        self.assertEqual(kept[0]["related_tickers"], ["NVDA", "AMD", "A", "B", "C"])

    def test_rows_take_identity_and_date_from_stored_opinion_row(self):
        kept, _ = self.clean([view(), view(topic="美债")])
        stored = {
            "video_id": "abcdefghijk",
            "channel_id": "UCcorrected",
            "video_published_at": "2026-12-20T21:48:02+00:00",
            "opinion_date": "2026-12-20",
        }
        rows = topics.rows_for_video(kept, stored, "deepseek-v4-pro", "2026-12-21T01:00:00+00:00")
        self.assertEqual([row["position"] for row in rows], [0, 1])
        self.assertEqual({row["channel_id"] for row in rows}, {"UCcorrected"})
        self.assertEqual({row["opinion_date"] for row in rows}, {"2026-12-20"})
        self.assertEqual(rows[1]["topic"], "美债")


class StoreTests(unittest.TestCase):
    def setUp(self):
        self.db = Mock()
        self.table = self.db.table.return_value
        self.store = topics.YouTubeTopicViewStore(self.db)

    def test_replace_deletes_video_rows_then_inserts(self):
        rows = [{"video_id": "abcdefghijk", "position": 0}]
        self.store.replace_for_video("abcdefghijk", rows)
        self.table.delete.return_value.eq.assert_called_once_with("video_id", "abcdefghijk")
        self.table.insert.assert_called_once_with(rows, returning="minimal")

    def test_replace_with_no_views_only_deletes(self):
        self.store.replace_for_video("abcdefghijk", [])
        self.table.delete.return_value.eq.return_value.execute.assert_called_once_with()
        self.table.insert.assert_not_called()

    def test_delete_for_channel_tolerates_missing_table_only(self):
        execute = self.table.delete.return_value.eq.return_value.execute
        execute.side_effect = RuntimeError("{'code': 'PGRST205'}")
        self.store.delete_for_channel("UCx")
        execute.side_effect = RuntimeError("down")
        with self.assertRaises(RuntimeError):
            self.store.delete_for_channel("UCx")


class ImportTests(unittest.TestCase):
    def run_import(self, opinions, analysis):
        store = Mock()
        with patch.object(auto, "analyze_transcript", AsyncMock(return_value=analysis)):
            return asyncio.run(auto.import_video(store, opinions, {"id": "r"}, VIDEO, TRANSCRIPT))

    def opinions(self):
        opinions = Mock()
        opinions.upload_import = AsyncMock(
            return_value={
                "videos": [{"tickers": ["NVDA"]}],
                "rows": [
                    {
                        "video_id": VIDEO["video_id"],
                        "channel_id": VIDEO["channel_id"],
                        "video_published_at": VIDEO["published_at"],
                        "opinion_date": "2026-12-20",
                        "analyzed_at": "2026-12-21T01:00:00+00:00",
                    }
                ],
            }
        )
        return opinions

    def test_saves_checked_views_and_reports_counts(self):
        opinions = self.opinions()
        analysis = {
            "summary": "s",
            "opinions": [],
            "topic_views": [view(), view(evidence_quote="鲍威尔说明年降息三次")],
        }
        result = self.run_import(opinions, analysis)
        self.assertEqual(result["status"], "imported")
        self.assertEqual((result["topic_view_count"], result["topic_view_dropped"]), (1, 1))
        [rows], kwargs = opinions.supabase.table.return_value.insert.call_args
        self.assertEqual(rows[0]["opinion_date"], "2026-12-20")
        self.assertEqual(rows[0]["source_model"], auto.settings.YOUTUBE_IMPORT_MODEL)
        # The unchecked model output is not stored with the stock opinions.
        self.assertNotIn("topic_views", opinions.upload_import.await_args.args[0])

    def test_write_failure_keeps_the_video_imported(self):
        opinions = self.opinions()
        opinions.supabase.table.side_effect = RuntimeError("down")
        result = self.run_import(opinions, {"opinions": [], "topic_views": [view()]})
        self.assertEqual(result["status"], "imported")
        self.assertEqual(result["topic_view_count"], 0)
        self.assertIn("话题观点写入失败", result["topic_view_error"])

    def test_prompt_lists_every_topic_key(self):
        for key in topics.TOPIC_KEYS:
            self.assertIn(key, auto.SYSTEM_PROMPT)
        self.assertIn('"topic_views"', auto.SYSTEM_PROMPT)


class AdminRouteTests(unittest.TestCase):
    def setUp(self):
        self.db = Mock()
        app = FastAPI()
        app.include_router(routes.admin_router)
        app.dependency_overrides[verify_admin] = lambda: "admin"
        app.dependency_overrides[get_supabase_service] = lambda: self.db
        self.client = TestClient(app)

    def test_lists_views_with_filters(self):
        with patch.object(
            topics.YouTubeTopicViewStore, "list", return_value=[{"topic": "美债"}]
        ) as listed:
            response = self.client.get(
                "/youtube-auto-import/topic-views",
                params={"topic_key": "treasury_yields", "since": "2026-12-01"},
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["topic_views"], [{"topic": "美债"}])
        self.assertEqual(listed.call_args.kwargs["topic_key"], "treasury_yields")
        self.assertEqual(listed.call_args.kwargs["since"], "2026-12-01")

    def test_rejects_unknown_filters(self):
        for params, code in (
            ({"topic_key": "nope"}, "invalid_topic_key"),
            ({"category": "nope"}, "invalid_category"),
        ):
            with self.subTest(params=params):
                response = self.client.get("/youtube-auto-import/topic-views", params=params)
                self.assertEqual((response.status_code, response.json()["detail"]), (422, code))

    def test_missing_table_is_reported(self):
        with patch.object(
            topics.YouTubeTopicViewStore, "list", side_effect=RuntimeError("PGRST205")
        ):
            response = self.client.get("/youtube-auto-import/topic-views")
        self.assertEqual((response.status_code, response.json()["detail"]), (503, "tables_missing"))


if __name__ == "__main__":
    unittest.main()
