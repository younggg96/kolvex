import asyncio
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, Mock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies.auth import verify_admin
from app.api.routes import youtube_opinions as routes
from app.services import creator_distill as cd

CHANNEL = "UC" + "a" * 22


def row(i, ticker, sentiment, day, **extra):
    return {
        "id": f"id-{i}",
        "video_id": f"v{i}",
        "video_title": f"视频 {i}",
        "video_url": f"https://www.youtube.com/watch?v=v{i}",
        "channel_id": CHANNEL,
        "channel_title": "老A聊美股",
        "ticker": ticker,
        "company_name": None,
        "sentiment": sentiment,
        "direction_score": 60 if sentiment == "bullish" else -60,
        "confidence": 0.8,
        "time_horizon": extra.pop("horizon", None),
        "thesis": f"{ticker} 论点 {i}",
        "key_points": ["要点"],
        "risks": ["估值"],
        "opinion_date": day,
        "created_at": f"{day}T00:00:00+00:00",
        **extra,
    }


ROWS = [
    row(1, "NVDA", "bullish", "2026-01-05", horizon="3-6 months"),
    row(2, "TSLA", "bullish", "2026-02-01", horizon="短期"),
    row(3, "TSLA", "bearish", "2026-03-10", horizon="1-2年"),
    row(4, "AMD", "neutral", "2026-04-01"),
    row(5, "NVDA", "bullish", "2026-05-01", horizon="2 weeks"),
    row(6, "", "neutral", "2026-05-02"),  # video-level summary row
]

MODEL_REPLY = {
    "one_liner": {"zh": "偏好 AI 成长股", "en": "Leans to AI growth", "evidence": ["o1", "o5"]},
    "style": {"zh": "成长", "en": "Growth", "evidence": ["o99"]},  # unknown id → dropped
    "horizon": None,
    "lenses": [
        {"label": {"zh": "看订单", "en": "Orders"}, "zh": "说明", "en": "Text", "evidence": ["o1"]},
        {"label": {"zh": "无出处", "en": "None"}, "zh": "说明", "en": "Text", "evidence": []},
    ],
    "themes": [
        {
            "label": {"zh": "AI", "en": "AI"},
            "tickers": ["NVDA", "AAPL"],
            "zh": "说明",
            "en": "Text",
            "evidence": ["o1"],
        }
    ],
    "risks": [{"zh": "命中率 80%", "en": "80% hit", "evidence": ["o2"]}],  # percent → dropped
    "shifts": [
        {
            "ticker": "TSLA",
            "zh": "交付下滑后转空",
            "en": "Turned bearish",
            "evidence": ["o2", "o3"],
        },
        {"ticker": "AMD", "zh": "没有转向", "en": "No shift", "evidence": ["o4"]},
    ],
}


class StatsTests(unittest.TestCase):
    def test_horizon_buckets(self):
        cases = {
            "2 weeks": "short",
            "3-6 months": "medium",
            "1-2年": "long",
            "一个季度": "medium",
            "短期": "short",
            "长期持有": "long",
            None: "unspecified",
            "看情况": "unspecified",
        }
        for text, bucket in cases.items():
            self.assertEqual(cd.horizon_bucket(text), bucket, text)

    def test_stats_skip_video_level_rows(self):
        stats = cd.build_stats(ROWS)
        self.assertEqual(stats["opinion_count"], 5)
        self.assertEqual(stats["video_count"], 6)
        self.assertEqual(stats["ticker_count"], 3)
        self.assertEqual((stats["first_date"], stats["last_date"]), ("2026-01-05", "2026-05-01"))
        self.assertEqual(stats["horizon"], {"short": 2, "medium": 1, "long": 1, "unspecified": 1})
        self.assertEqual(stats["sentiment"]["bullish"], 3)

    def test_shift_detection(self):
        shifts = cd.build_stats(ROWS)["shifts"]
        self.assertEqual(len(shifts), 1)
        self.assertEqual(shifts[0]["ticker"], "TSLA")
        self.assertEqual((shifts[0]["from_id"], shifts[0]["to_id"]), ("id-2", "id-3"))

    def test_selection_keeps_shifts_and_latest_when_sampling(self):
        many = [row(i, f"T{i % 40}", "bullish", f"2026-01-{1 + i % 28:02d}") for i in range(400)]
        many.append(row(900, "T1", "bearish", "2026-02-01"))
        stats = cd.build_stats(many)
        chosen = cd.select_opinions(cd._stock_opinions(many), stats["shifts"])
        ids = {r["id"] for r in chosen}
        self.assertEqual(len(chosen), cd.MAX_LINES)
        self.assertIn("id-900", ids)
        for shift in stats["shifts"]:
            self.assertIn(shift["from_id"], ids)


class DistillTests(unittest.TestCase):
    def run_distill(self, reply):
        with patch.object(cd, "call_model", AsyncMock(return_value=reply)) as call:
            result = asyncio.run(cd.distill(ROWS, "deepseek-v4-pro"))
        return result, call

    def test_validation_keeps_only_cited_claims(self):
        result, call = self.run_distill(MODEL_REPLY)
        prompt = call.await_args.args[0]
        self.assertIn("TSLA: bullish (o2", prompt)
        profile = result["profile"]
        self.assertEqual(profile["one_liner"]["evidence"], ["id-1", "id-5"])
        self.assertIsNone(profile["style"])
        self.assertEqual([c["label"]["zh"] for c in profile["lenses"]], ["看订单"])
        self.assertEqual(profile["themes"][0]["tickers"], ["NVDA"])
        self.assertEqual(profile["risks"], [])
        self.assertEqual([s["ticker"] for s in profile["shifts"]], ["TSLA"])
        self.assertEqual(set(result["evidence"]), {"id-1", "id-2", "id-3", "id-5"})
        self.assertEqual(
            result["evidence"]["id-3"]["video_url"], "https://www.youtube.com/watch?v=v3"
        )

    def test_nothing_cited_fails(self):
        with self.assertRaises(cd.DistillError):
            self.run_distill({"one_liner": {"zh": "x", "en": "x", "evidence": ["o42"]}})

    def test_too_few_opinions(self):
        with self.assertRaises(cd.NotEnoughOpinions):
            asyncio.run(cd.distill(ROWS[:2], "m"))

    def test_prune_drops_deleted_opinions(self):
        result, _ = self.run_distill(MODEL_REPLY)
        record = {"id": "r", **result}
        pruned = cd.prune(record, {"id-1", "id-2", "id-5"})
        self.assertEqual(pruned["profile"]["shifts"], [])
        self.assertEqual(pruned["stats"]["shifts"], [])
        self.assertEqual(pruned["profile"]["one_liner"]["evidence"], ["id-1", "id-5"])


class PublicViewTests(unittest.TestCase):
    def test_new_opinions_and_newer_failed_run(self):
        result = asyncio.run(self._distilled())
        success = {
            "id": "r1",
            "status": "succeeded",
            "created_at": "2026-04-15T00:00:00+00:00",
            "finished_at": "2026-04-15T00:02:00+00:00",
            **result,
        }
        failed = {
            "id": "r2",
            "status": "failed",
            "created_at": "2026-06-01T00:00:00+00:00",
            "error": "DeepSeek 返回 500",
        }
        view = cd.public_view(CHANNEL, [failed, success], ROWS)
        self.assertEqual(view["new_opinions_since"], 1)  # id-5; the video-level row is not counted
        self.assertEqual(view["job"]["status"], "failed")
        self.assertEqual(view["profile"]["id"], "r1")

    def test_stale_running_reads_as_failed(self):
        started = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
        view = cd.public_view(CHANNEL, [{"status": "running", "created_at": started}], ROWS)
        self.assertIsNone(view["profile"])
        self.assertEqual(view["job"]["status"], "failed")

    async def _distilled(self):
        with patch.object(cd, "call_model", AsyncMock(return_value=MODEL_REPLY)):
            return await cd.distill(ROWS, "m")


class RouteTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(routes.router)
        self.service = Mock()
        self.service._fetch_rows.return_value = ROWS
        self.store = Mock()
        self.store.recent.return_value = []
        self.store.start.return_value = {"id": "run-1", "created_at": "2026-12-04T00:00:00+00:00"}
        app.dependency_overrides[routes.get_service] = lambda: self.service
        app.dependency_overrides[routes.get_distill_store] = lambda: self.store
        app.dependency_overrides[verify_admin] = lambda: "admin-1"
        self.client = TestClient(app)

    def test_get_without_profile(self):
        body = self.client.get(f"/youtube-opinions/creators/{CHANNEL}/distillation").json()
        self.assertIsNone(body["profile"])
        self.assertEqual(body["opinion_count"], 5)

    def test_post_starts_background_run(self):
        with patch.object(routes.creator_distill, "run", AsyncMock()) as run:
            response = self.client.post(f"/youtube-opinions/creators/{CHANNEL}/distillation")
        self.assertEqual(response.status_code, 202)
        self.store.start.assert_called_once_with(
            CHANNEL, "admin-1", routes.settings.YOUTUBE_IMPORT_MODEL
        )
        run.assert_awaited_once()

    def test_post_conflict(self):
        self.store.start.side_effect = cd.DistillConflict(CHANNEL)
        response = self.client.post(f"/youtube-opinions/creators/{CHANNEL}/distillation")
        self.assertEqual(response.status_code, 409)

    def test_post_needs_enough_opinions(self):
        self.service._fetch_rows.return_value = ROWS[:2]
        response = self.client.post(f"/youtube-opinions/creators/{CHANNEL}/distillation")
        self.assertEqual(response.status_code, 400)
        self.store.start.assert_not_called()

    def test_failed_run_is_recorded(self):
        store = Mock()
        with patch.object(
            cd, "call_model", AsyncMock(side_effect=cd.DistillError("DeepSeek 返回 500"))
        ):
            asyncio.run(cd.run(store, "run-1", ROWS, "m"))
        store.fail.assert_called_once_with("run-1", "DeepSeek 返回 500")
        store.succeed.assert_not_called()


if __name__ == "__main__":
    unittest.main()
