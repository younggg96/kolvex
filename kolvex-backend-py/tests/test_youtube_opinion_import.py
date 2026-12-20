import asyncio
import unittest
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies.auth import get_current_user_id
from app.api.routes.youtube_opinions import get_service, router
from app.core.supabase import get_supabase, get_supabase_service
from app.services.youtube_stock_opinions import YouTubeStockOpinionService


def sample_payload():
    return {
        "channel": {"id": "creator-1", "title": "Creator"},
        "video": {"id": "video-1", "title": "Market views", "published_at": "2026-10-05T15:00:00Z"},
        "opinions": [
            {
                "ticker": "nvda",
                "sentiment": "bullish",
                "summary": "Growth expected",
                "direction_score": 60,
                "confidence": 0.8,
            }
        ],
    }


class YouTubeImportTests(unittest.TestCase):
    def setUp(self):
        self.client = Mock()
        self.service = YouTubeStockOpinionService(self.client)

    def test_preview_normalizes_without_writing(self):
        preview = self.service.validate_payload(sample_payload())
        self.assertEqual(preview["opinions"][0]["ticker"], "NVDA")
        self.assertEqual(preview["opinions"][0]["opinion_date"], "2026-10-05")
        self.client.table.assert_not_called()

    def test_duplicate_tickers_rejected_case_insensitively(self):
        payload = sample_payload()
        payload["opinions"].append({**payload["opinions"][0], "ticker": "NVDA"})
        with self.assertRaisesRegex(ValueError, "duplicates"):
            self.service.validate_payload(payload)

    def test_macro_video_preview_and_upload_preserve_analysis_without_stock_opinions(self):
        payload = sample_payload()
        payload["opinions"] = []
        payload["summary"] = "降息预期与通胀风险并存。"
        preview = self.service.validate_import(payload)
        self.assertEqual(preview["errors"], [])
        self.assertEqual(preview["count"], 0)
        self.assertEqual(preview["videos"][0]["opinions"], [])
        self.assertEqual(preview["videos"][0]["video_summary"], payload["summary"])
        table = self.client.table.return_value
        rows = self.service._rows_from_payload(payload, "admin")
        table.upsert.return_value.execute.return_value = SimpleNamespace(data=rows)
        result = asyncio.run(self.service.upload_import(payload, "admin"))
        stored = table.upsert.call_args.args[0][0]
        self.assertEqual(stored["ticker"], "")
        self.assertEqual(stored["raw_payload"], payload)
        self.assertEqual(stored["summary"], payload["summary"])
        self.assertEqual(result["video_count"], 1)
        self.assertEqual(result["inserted_count"], 0)
        self.assertEqual(result["videos"][0]["tickers"], [])
        cleanup = table.delete.return_value.eq.return_value
        cleanup.neq.assert_called_once_with("ticker", "")
        cleanup.neq.return_value.execute.assert_called_once()
        cleanup.not_.in_.assert_not_called()

    def test_macro_video_reimported_with_stocks_replaces_video_analysis_record(self):
        macro = sample_payload()
        macro["opinions"] = []
        table = self.client.table.return_value
        table.upsert.return_value.execute.return_value = SimpleNamespace(data=[])
        result = asyncio.run(self.service.upload_import([macro, sample_payload()]))
        self.assertEqual(result["video_count"], 1)
        self.assertEqual([row["ticker"] for row in table.upsert.call_args.args[0]], ["NVDA"])
        table.delete.return_value.eq.return_value.not_.in_.assert_called_once_with(
            "ticker", ["NVDA"]
        )

    def test_macro_analysis_formats_and_mixed_batch(self):
        for content in (
            {"video": {**sample_payload()["video"], "summary": "宏观观点"}},
            {"analysis": "宏观观点"},
            {"analysis": {"summary": "宏观观点", "risks": ["通胀"]}},
        ):
            payload = {**sample_payload(), "opinions": [], **content}
            preview = self.service.validate_payload(payload)
            self.assertEqual(preview["video_summary"], "宏观观点")
        payload["video"]["id"] = "macro-video-2"
        preview = self.service.validate_import([sample_payload(), payload])
        self.assertEqual(preview["errors"], [])
        self.assertEqual(preview["video_count"], 2)
        self.assertEqual(preview["count"], 1)

        table = self.client.table.return_value
        table.upsert.return_value.execute.return_value = SimpleNamespace(data=[])
        result = asyncio.run(self.service.upload_import([sample_payload(), payload]))
        self.assertEqual(result["video_count"], 2)
        self.assertEqual([video["tickers"] for video in result["videos"]], [["NVDA"], []])
        self.assertEqual([row["ticker"] for row in table.upsert.call_args.args[0]], ["NVDA", ""])
        cleanup = table.delete.return_value.eq.return_value
        cleanup.not_.in_.assert_called_once_with("ticker", ["NVDA"])
        cleanup.neq.assert_called_once_with("ticker", "")

    def test_opinions_still_requires_an_array_and_maximum_200_entries(self):
        for opinions in (None, {}, "", [sample_payload()["opinions"][0]] * 201):
            with self.subTest(opinions=type(opinions)):
                with self.assertRaisesRegex(ValueError, "0 to 200"):
                    self.service.validate_payload({**sample_payload(), "opinions": opinions})

    def test_invalid_fields_rejected(self):
        for field, value in (
            ("sentiment", "unknown"),
            ("direction_score", 101),
            ("confidence", 80),
            ("confidence", True),
            ("summary", ""),
            ("risks", "risk"),
            ("price_targets", [{"value": -1}]),
            ("opinion_date", "2026-02-30"),
        ):
            with self.subTest(field=field, value=value):
                payload = sample_payload()
                payload["opinions"][0][field] = value
                with self.assertRaises(ValueError):
                    self.service.validate_payload(payload)

    def test_publication_requires_timezone(self):
        payload = sample_payload()
        payload["video"]["published_at"] = "2026-10-05T15:00:00"
        with self.assertRaisesRegex(ValueError, "timezone"):
            self.service.validate_payload(payload)

    def test_preview_derives_new_york_day_instead_of_analyzer_opinion_date(self):
        for published, expected in (
            ("2026-10-09T02:42:56Z", "2026-10-08"),
            ("2026-01-09T04:42:56Z", "2026-01-08"),
            ("2026-10-09T23:07:18Z", "2026-10-09"),
        ):
            payload = sample_payload()
            payload["video"]["published_at"] = published
            payload["opinions"][0]["opinion_date"] = "2026-10-10"
            self.assertEqual(
                self.service.validate_payload(payload)["opinions"][0]["opinion_date"], expected
            )

    def test_upload_corrects_all_stock_dates_before_writing(self):
        payload = sample_payload()
        payload["video"]["id"] = "abcdefghijk"
        payload["opinions"].append({**payload["opinions"][0], "ticker": "TSLA"})
        actual = "2026-10-09T02:42:56+00:00"
        self.client.table.return_value.upsert.return_value.execute.return_value = SimpleNamespace(
            data=[]
        )
        with (
            patch(
                "app.services.youtube_stock_opinions.channel_profiles.publications_for_videos",
                AsyncMock(return_value={"abcdefghijk": actual}),
            ),
            patch.object(self.service, "correct_channel_ids", AsyncMock(return_value=[])),
            patch.object(self.service, "_fill_missing_avatars", AsyncMock()),
        ):
            asyncio.run(self.service.upload_import(payload))
        for row in self.client.table.return_value.upsert.call_args.args[0]:
            self.assertEqual(row["video_published_at"], actual)
            self.assertEqual(row["opinion_date"], "2026-10-08")
            self.assertEqual(row["raw_payload"]["video"]["published_at"], actual)
            self.assertEqual(row["raw_payload"]["opinions"][0]["opinion_date"], "2026-10-08")
        self.assertEqual(payload["video"]["published_at"], "2026-10-05T15:00:00Z")

    def test_unverified_publication_prevents_entire_batch_write(self):
        payload = sample_payload()
        payload["video"]["id"] = "abcdefghijk"
        other = deepcopy(payload)
        other["video"]["id"] = "bbbbbbbbbbb"
        with patch(
            "app.services.youtube_stock_opinions.channel_profiles.publications_for_videos",
            AsyncMock(return_value={"abcdefghijk": "2026-10-09T23:07:18Z"}),
        ):
            with self.assertRaisesRegex(ValueError, "bbbbbbbbbbb"):
                asyncio.run(self.service.upload_import([payload, other]))
        self.client.table.assert_not_called()

    def test_score_uses_declared_hundred_point_scale(self):
        payload = sample_payload()
        payload["opinions"][0]["direction_score"] = 1
        preview = self.service.validate_payload(payload)
        self.assertEqual(preview["opinions"][0]["direction_score"], 1)

    def test_invalid_later_row_prevents_all_writes(self):
        payload = sample_payload()
        payload["opinions"].append({"ticker": "TSLA", "sentiment": "invalid", "summary": "View"})
        with self.assertRaises(ValueError):
            asyncio.run(self.service.upload_import(payload, "admin"))
        self.client.table.assert_not_called()

    def test_upload_uses_one_batch_upsert(self):
        payload = sample_payload()
        payload["opinions"].append({**deepcopy(payload["opinions"][0]), "ticker": "TSLA"})
        table = self.client.table.return_value
        table.upsert.return_value.execute.return_value = SimpleNamespace(
            data=[{"ticker": "NVDA"}, {"ticker": "TSLA"}]
        )
        result = asyncio.run(self.service.upload_import(payload, "admin"))
        self.assertEqual(result["inserted_count"], 2)
        self.assertEqual(result["video_count"], 1)
        self.client.table.assert_called_with("youtube_stock_opinions")
        table.upsert.assert_called_once()
        self.assertEqual(len(table.upsert.call_args.args[0]), 2)
        self.assertEqual(table.upsert.call_args.args[0][0]["uploaded_by"], "admin")

    def test_batch_preview_reports_every_rejected_video(self):
        broken = sample_payload()
        broken["video"]["id"] = "video-2"
        broken["opinions"][0]["sentiment"] = "unknown"
        preview = self.service.validate_import([sample_payload(), broken])
        self.assertEqual(preview["video_count"], 2)
        self.assertEqual(preview["count"], 1)
        self.assertEqual([video["video_id"] for video in preview["videos"]], ["video-1"])
        self.assertEqual([error["index"] for error in preview["errors"]], [1])
        self.client.table.assert_not_called()

    def test_batch_keeps_the_last_copy_of_a_repeated_video(self):
        latest = sample_payload()
        latest["opinions"][0]["ticker"] = "TSLA"
        preview = self.service.validate_import([sample_payload(), latest])
        self.assertEqual(preview["errors"], [])
        self.assertEqual(preview["video_count"], 1)
        self.assertEqual(preview["superseded"], [{"index": 0, "by": 1}])
        self.assertEqual(preview["videos"][0]["opinions"][0]["ticker"], "TSLA")

        table = self.client.table.return_value
        table.upsert.return_value.execute.return_value = SimpleNamespace(data=[{"ticker": "TSLA"}])
        result = asyncio.run(self.service.upload_import([sample_payload(), latest], "admin"))
        self.assertEqual(result["video_count"], 1)
        self.assertEqual([row["ticker"] for row in table.upsert.call_args.args[0]], ["TSLA"])

    def test_reupload_removes_tickers_missing_from_latest_payload(self):
        payload = sample_payload()
        payload["opinions"].append({**deepcopy(payload["opinions"][0]), "ticker": "TSLA"})
        table = self.client.table.return_value
        table.upsert.return_value.execute.return_value = SimpleNamespace(data=[])
        asyncio.run(self.service.upload_import(payload, "admin"))
        delete = table.delete.return_value
        delete.eq.assert_called_once_with("video_id", "video-1")
        delete.eq.return_value.not_.in_.assert_called_once_with("ticker", ["NVDA", "TSLA"])
        delete.eq.return_value.not_.in_.return_value.execute.assert_called_once()
        self.assertLess(
            self.client.mock_calls.index(unittest.mock.call.table().upsert().execute()),
            self.client.mock_calls.index(
                unittest.mock.call.table().delete().eq().not_.in_().execute()
            ),
        )

    def test_batch_writes_every_video_in_one_upsert(self):
        second = sample_payload()
        second["video"]["id"] = "video-2"
        second["opinions"][0]["ticker"] = "TSLA"
        table = self.client.table.return_value
        table.upsert.return_value.execute.return_value = SimpleNamespace(
            data=[{"ticker": "NVDA"}, {"ticker": "TSLA"}]
        )
        result = asyncio.run(self.service.upload_import([sample_payload(), second], "admin"))
        self.assertEqual(result["video_count"], 2)
        self.assertEqual(result["inserted_count"], 2)
        self.assertEqual([video["tickers"] for video in result["videos"]], [["NVDA"], ["TSLA"]])
        table.upsert.assert_called_once()
        self.assertEqual(
            [row["video_id"] for row in table.upsert.call_args.args[0]], ["video-1", "video-2"]
        )

    def test_upload_replaces_invented_channel_with_video_owner(self):
        payload = sample_payload()
        payload["video"]["id"] = "9tZvLw7z75E"
        payload["channel"].update({"id": "UC_UNKNOWN_CHANNEL_ID", "handle": "@invented"})
        real = "UC0-5GJAXNt3Bg0Gz6kvghYQ"
        profiles = Mock()
        profiles.publications_for_videos = AsyncMock(
            return_value={"9tZvLw7z75E": "2026-10-07T22:41:58Z"}
        )
        profiles.channel_id_for_video = AsyncMock(return_value=real)
        profiles.get_profile = AsyncMock(
            return_value={
                "profile_status": "available",
                "channel_title": "老A聊美股",
                "channel_handle": "@acestockpicks",
                "channel_avatar_url": "https://yt3.ggpht.com/a",
            }
        )
        table = self.client.table.return_value
        table.upsert.return_value.execute.return_value = SimpleNamespace(data=[])
        with patch("app.services.youtube_stock_opinions.channel_profiles", profiles):
            result = asyncio.run(self.service.upload_import(payload, "admin"))
        row = table.upsert.call_args.args[0][0]
        self.assertEqual(row["channel_id"], real)
        self.assertEqual(row["channel_handle"], "@acestockpicks")
        self.assertEqual(row["channel_title"], "老A聊美股")
        self.assertEqual(row["raw_payload"]["channel"]["id"], real)
        self.assertEqual(payload["channel"]["id"], "UC_UNKNOWN_CHANNEL_ID")
        self.assertEqual(
            result["corrected_channels"],
            [{"video_id": "9tZvLw7z75E", "from": "UC_UNKNOWN_CHANNEL_ID", "to": real}],
        )

    def test_upload_keeps_imported_channel_when_lookup_fails(self):
        payload = sample_payload()
        payload["video"]["id"] = "9tZvLw7z75E"
        profiles = Mock()
        profiles.publications_for_videos = AsyncMock(
            return_value={"9tZvLw7z75E": "2026-10-07T22:41:58Z"}
        )
        profiles.channel_id_for_video = AsyncMock(return_value=None)
        profiles.get_profile = AsyncMock(return_value={"profile_status": "unavailable"})
        table = self.client.table.return_value
        table.upsert.return_value.execute.return_value = SimpleNamespace(data=[])
        with patch("app.services.youtube_stock_opinions.channel_profiles", profiles):
            result = asyncio.run(self.service.upload_import(payload, "admin"))
        self.assertEqual(table.upsert.call_args.args[0][0]["channel_id"], "creator-1")
        self.assertEqual(result["corrected_channels"], [])

    def test_batch_size_and_shape_are_bounded(self):
        for body in ([], [sample_payload()] * 51, "payload", [sample_payload(), "video"]):
            with self.subTest(body=type(body)):
                with self.assertRaises(ValueError):
                    self.service.validate_import(body)

    def test_import_routes_reject_anonymous_and_non_admin(self):
        app = FastAPI()
        app.include_router(router)
        app.dependency_overrides[get_service] = lambda: self.service
        app.dependency_overrides[get_supabase] = lambda: self.client
        app.dependency_overrides[get_supabase_service] = lambda: self.client
        client = TestClient(app)
        for endpoint in ("validate", "upload"):
            self.assertEqual(
                client.post(f"/youtube-opinions/{endpoint}", json=sample_payload()).status_code, 401
            )
        app.dependency_overrides[get_current_user_id] = lambda: "ordinary-user"
        self.client.table.return_value.select.return_value.eq.return_value.single.return_value.execute.return_value = SimpleNamespace(
            data={"is_admin": False}
        )
        for endpoint in ("validate", "upload"):
            self.assertEqual(
                client.post(f"/youtube-opinions/{endpoint}", json=sample_payload()).status_code, 403
            )

    def test_validate_route_accepts_single_and_batch_bodies(self):
        app = FastAPI()
        app.include_router(router)
        app.dependency_overrides[get_service] = lambda: self.service
        app.dependency_overrides[get_supabase] = lambda: self.client
        app.dependency_overrides[get_supabase_service] = lambda: self.client
        app.dependency_overrides[get_current_user_id] = lambda: "admin"
        self.client.table.return_value.select.return_value.eq.return_value.single.return_value.execute.return_value = SimpleNamespace(
            data={"is_admin": True}
        )
        client = TestClient(app)
        second = sample_payload()
        second["video"]["id"] = "video-2"
        for body, expected in ((sample_payload(), 1), ([sample_payload(), second], 2)):
            with self.subTest(videos=expected):
                response = client.post("/youtube-opinions/validate", json=body)
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(response.json()["video_count"], expected)
                self.assertEqual(response.json()["errors"], [])


if __name__ == "__main__":
    unittest.main()
