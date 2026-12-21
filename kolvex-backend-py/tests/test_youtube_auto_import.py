import asyncio
import json
import unittest
from datetime import date, datetime, time, timezone
from unittest.mock import AsyncMock, Mock, patch

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from postgrest import SyncPostgrestClient

from app.api.dependencies.auth import verify_admin
from app.api.routes import youtube_auto_import as routes
from app.services import youtube_auto_import as auto

VIDEO = {
    "video_id": "abcdefghijk",
    "title": "英伟达可以抄底了吗？",
    "published_at": "2026-11-16T21:48:02Z",
    "channel_id": "UC" + "a" * 22,
    "channel_title": "老A聊美股",
    "channel_handle": "@acestockpicks",
    "channel_url": "https://www.youtube.com/channel/UC" + "a" * 22,
}


def utc(text):
    return datetime.fromisoformat(text).replace(tzinfo=timezone.utc)


class ScheduleTests(unittest.TestCase):
    def setUp(self):
        patcher = patch.multiple(
            auto.settings,
            YOUTUBE_IMPORT_SCHEDULE_TIME="21:00, 06:30,16:30",
            YOUTUBE_IMPORT_TIMEZONE="America/Los_Angeles",
        )
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_slots_are_sorted(self):
        self.assertEqual(
            [slot.strftime("%H:%M") for slot in auto.schedule_clock()[0]],
            ["06:30", "16:30", "21:00"],
        )

    def test_not_due_before_first_slot_of_the_day(self):
        # 2026-11-17 14:29 UTC = 2026-11-17 06:29 PST; yesterday's 21:00 is not caught up.
        self.assertIsNone(auto.schedule_due(utc("2026-11-17T14:29:00")))

    def test_due_returns_latest_passed_slot_with_local_date(self):
        self.assertEqual(
            auto.schedule_due(utc("2026-11-17T14:30:00")), (date(2026, 11, 17), time(6, 30))
        )
        self.assertEqual(
            auto.schedule_due(utc("2026-11-18T00:31:00")), (date(2026, 11, 17), time(16, 30))
        )
        # 2026-11-18 05:00 UTC = 2026-11-17 21:00 PST
        self.assertEqual(
            auto.schedule_due(utc("2026-11-18T05:00:00")), (date(2026, 11, 17), time(21, 0))
        )

    def test_next_run_is_next_slot_then_tomorrow_morning(self):
        self.assertEqual(
            auto.next_scheduled_at(utc("2026-11-17T15:00:00")).isoformat(),
            "2026-11-17T16:30:00-08:00",
        )
        self.assertEqual(
            auto.next_scheduled_at(utc("2026-11-18T05:00:00")).isoformat(),
            "2026-11-18T06:30:00-08:00",
        )

    def test_claim_creates_run_for_due_slot(self):
        store = auto.YouTubeAutoImportStore.__new__(auto.YouTubeAutoImportStore)
        store.touch_worker = Mock()
        store.fail_stale = Mock()
        store._first_with_status = Mock(return_value=None)
        store.create_run = Mock()
        self.assertIsNone(store.claim(utc("2026-11-18T00:31:00")))
        store.create_run.assert_called_once_with(
            "schedule", scheduled_for=date(2026, 11, 17), schedule_slot=time(16, 30)
        )


class PayloadTests(unittest.TestCase):
    def test_parses_fenced_json(self):
        self.assertEqual(
            auto.parse_model_json('```json\n{"summary": "x", "opinions": []}\n```')["summary"], "x"
        )

    def test_rejects_non_json(self):
        with self.assertRaises(auto.AnalysisError):
            auto.parse_model_json("没有观点")

    def test_identity_comes_from_worker_not_model(self):
        analysis = {
            "channel": {"id": "UCinvented", "title": "假名字"},
            "video": {"id": "zzzzzzzzzzz", "published_at": "2020-01-01T00:00:00Z"},
            "summary": "宏观偏谨慎",
            "opinions": [{"ticker": "NVDA", "sentiment": "bullish", "summary": "看好"}],
        }
        payload = auto.build_payload(VIDEO, analysis, "deepseek-v4-pro", utc("2026-11-17T05:01:00"))
        self.assertEqual(payload["channel"]["id"], VIDEO["channel_id"])
        self.assertEqual(payload["video"]["id"], "abcdefghijk")
        self.assertEqual(payload["video"]["published_at"], VIDEO["published_at"])
        self.assertEqual(payload["model"], "deepseek-v4-pro")
        self.assertEqual(payload["opinions"][0]["ticker"], "NVDA")


class FakeStore:
    def __init__(self, run=None):
        self.run = run
        self.appended = []
        self.created = []

    def get_run(self, run_id):
        return self.run if self.run and self.run["id"] == run_id else None

    def append_video(self, run, result, now):
        self.appended.append(result)

    def create_run(self, trigger, requested_by=None, scheduled_for=None, schedule_slot=None):
        if self.run and self.run["status"] in ("queued", "running"):
            raise auto.RunConflict()
        self.created.append(trigger)
        return {"id": "new", "trigger": trigger, "status": "queued"}


class ImportVideoTests(unittest.TestCase):
    def test_new_creator_survives_summary_only_first_video(self):
        # Exercise the installed PostgREST serializer. Mocking in_() hides the
        # difference between a single empty ticker and an empty filter list.
        db = SyncPostgrestClient("https://db.invalid")
        self.addCleanup(db.session.close)
        opinions = auto.YouTubeStockOpinionService(db)
        store = FakeStore()
        videos = [{**VIDEO, "video_id": f"abcdefghij{i}"} for i in range(5)]
        target = {**VIDEO, "existing": False, "videos": videos, "follow": True}
        run = {"id": "r", "creator_target": target, "videos": store.appended}
        rows = {}
        filters = []

        topic_deletes = []

        def respond(request, **kwargs):
            params = request.url.params
            if request.url.path.endswith("/youtube_topic_views"):
                topic_deletes.append((request.method, params["video_id"]))
                return httpx.Response(204, request=request)
            if request.method == "POST":
                [row] = json.loads(request.content)
                rows[row["video_id"]] = row
                return httpx.Response(201, json=[row], request=request)
            if request.method == "DELETE":
                video_id = params["video_id"].removeprefix("eq.")
                filters.append(params["ticker"])
                if params["ticker"] == "not.in.()":
                    rows.pop(video_id)
                return httpx.Response(200, json=[], request=request)
            matches = [r for r in rows.values() if params["channel_id"] == "eq." + r["channel_id"]]
            return httpx.Response(200, json=matches[:1], request=request)

        with (
            patch.object(db.session, "send", side_effect=respond),
            patch.object(opinions, "correct_publication_times"),
            patch.object(opinions, "correct_channel_ids"),
            patch.object(opinions, "_fill_missing_avatars"),
            patch.object(
                auto, "analyze_transcript", return_value={"summary": "大盘", "opinions": []}
            ),
        ):
            for video in videos:
                asyncio.run(auto.import_video(store, opinions, run, video, "字幕" * 20))

        self.assertEqual([v["status"] for v in store.appended], ["imported"] * len(videos))
        self.assertEqual(filters, ["neq."] * len(videos))
        self.assertEqual(set(rows), {v["video_id"] for v in videos})
        # Without topic views each import still clears the video's old ones.
        self.assertEqual(topic_deletes, [("DELETE", "eq." + v["video_id"]) for v in videos])
        self.assertEqual({v["topic_view_count"] for v in store.appended}, {0})

    def test_imports_analysis(self):
        store = FakeStore()
        opinions = Mock()
        opinions.upload_import = AsyncMock(return_value={"videos": [{"tickers": ["NVDA"]}]})
        with patch.object(
            auto, "analyze_transcript", AsyncMock(return_value={"summary": "s", "opinions": []})
        ):
            result = asyncio.run(
                auto.import_video(
                    store, opinions, {"id": "r", "requested_by": "admin"}, VIDEO, "字幕" * 20
                )
            )
        self.assertEqual(result["status"], "imported")
        self.assertEqual(result["tickers"], ["NVDA"])
        self.assertEqual(opinions.upload_import.await_args.kwargs["uploaded_by"], "admin")
        self.assertEqual(
            opinions.upload_import.await_args.kwargs["known_publications"],
            {"abcdefghijk": VIDEO["published_at"]},
        )
        self.assertEqual(store.appended, [result])

    def test_new_creator_only_bootstraps_selected_videos_until_first_success(self):
        store = FakeStore()
        opinions = Mock()
        opinions.has_creator.return_value = False
        opinions.upload_import = AsyncMock(return_value={"videos": []})
        target = {**VIDEO, "existing": False, "videos": [VIDEO], "follow": False}
        run = {"id": "r", "creator_target": target}
        with patch.object(
            auto, "analyze_transcript", AsyncMock(return_value={"opinions": []})
        ) as analyze:

            def submit(video):
                return asyncio.run(auto.import_video(store, opinions, run, video, "字幕" * 20))

            self.assertEqual(submit({**VIDEO, "video_id": "12345678901"})["status"], "failed")
            self.assertEqual(submit(VIDEO)["status"], "imported")
            self.assertFalse(opinions.upload_import.await_args.args[0]["channel"]["follow_uploads"])
            run["videos"] = [{"status": "imported"}]
            self.assertEqual(submit(VIDEO)["status"], "failed")
            analyze.assert_awaited_once()

    def test_records_analysis_failure_without_writing(self):
        store = FakeStore()
        opinions = Mock()
        opinions.upload_import = AsyncMock()
        with patch.object(
            auto,
            "analyze_transcript",
            AsyncMock(side_effect=auto.AnalysisError("DeepSeek 返回 500")),
        ):
            result = asyncio.run(
                auto.import_video(store, opinions, {"id": "r"}, VIDEO, "字幕" * 20)
            )
        self.assertEqual(result["status"], "failed")
        self.assertIn("500", result["error"])
        opinions.upload_import.assert_not_awaited()

    def test_deleted_creator_is_not_imported_again(self):
        # Deleted before the analysis (which is then not paid for), or while it was running.
        for present, analyses in ([False], 0), ([True, False], 1):
            with self.subTest(present=present):
                store = FakeStore()
                opinions = Mock()
                opinions.has_creator.side_effect = present
                opinions.upload_import = AsyncMock()
                analyze = AsyncMock(return_value={"summary": "s", "opinions": []})
                with patch.object(auto, "analyze_transcript", analyze):
                    result = asyncio.run(
                        auto.import_video(store, opinions, {"id": "r"}, VIDEO, "字幕" * 20)
                    )
                self.assertEqual(result["status"], "failed")
                self.assertIn("已在管理后台删除", result["error"])
                self.assertEqual(analyze.await_count, analyses)
                opinions.upload_import.assert_not_awaited()
                self.assertEqual(store.appended, [result])


class BackgroundImportTests(unittest.IsolatedAsyncioTestCase):
    """A request may not outlive Railway's 5-minute limit, so the analysis runs behind it."""

    def setUp(self):
        self.run_row = {"id": "r", "status": "running", "videos": []}
        self.store = FakeStore(self.run_row)
        self.store.append_video = lambda run, result, now: self.run_row["videos"].append(result)
        self.opinions = Mock()
        self.opinions.upload_import = AsyncMock(return_value={"videos": [{"tickers": ["NVDA"]}]})
        self.release = asyncio.Event()
        self.calls = 0

        async def slow_analysis(*args):
            self.calls += 1
            await self.release.wait()
            return {"summary": "s", "opinions": []}

        patcher = patch.object(auto, "analyze_transcript", slow_analysis)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(auto._video_jobs.clear)

    def submit(self):
        return auto.start_video_import(self.store, self.opinions, self.run_row, VIDEO, "字幕" * 20)

    async def result(self):
        return await auto.video_import_result(self.store, "r", VIDEO["video_id"])

    async def finish_job(self):
        task = auto._video_jobs[("r", VIDEO["video_id"])]
        self.release.set()
        await task
        await asyncio.sleep(0)

    async def test_returns_before_analysis_finishes_then_reports_result(self):
        self.assertEqual(self.submit()["status"], "processing")
        self.assertEqual((await self.result())["status"], "processing")
        await self.finish_job()
        result = await self.result()
        self.assertEqual((result["status"], result["tickers"]), ("imported", ["NVDA"]))
        self.assertEqual(auto._video_jobs, {})

    async def test_resubmitting_does_not_pay_for_a_second_analysis(self):
        self.submit()
        await asyncio.sleep(0)
        self.assertEqual(self.submit()["status"], "processing")
        await self.finish_job()
        self.assertEqual(self.submit()["status"], "imported")
        self.assertEqual(self.calls, 1)

    async def test_result_lost_in_a_restart_is_interrupted(self):
        self.assertEqual((await self.result())["status"], "interrupted")
        self.assertIsNone(await auto.video_import_result(self.store, "other", VIDEO["video_id"]))

    async def test_analysis_that_never_ends_is_given_up(self):
        with patch.object(auto, "ANALYSIS_TIMEOUT_SECONDS", 0.01):
            result = await auto.import_video(
                self.store, self.opinions, self.run_row, VIDEO, "字幕" * 20
            )
        self.assertEqual(result["status"], "failed")
        self.assertIn("已放弃", result["error"])


class AppendVideoTests(unittest.TestCase):
    def test_keeps_results_recorded_since_the_video_was_submitted(self):
        store = auto.YouTubeAutoImportStore(Mock())
        store.get_run = Mock(return_value={"id": "r", "videos": [{"video_id": "a"}]})
        store._update = Mock()
        store.append_video({"id": "r", "videos": []}, {"video_id": "b"}, utc("2026-12-16T09:00:00"))
        self.assertEqual(
            store._update.call_args.args[1]["videos"], [{"video_id": "a"}, {"video_id": "b"}]
        )


class RecentRunsTests(unittest.TestCase):
    def test_a_long_queue_hides_neither_the_running_run_nor_finished_ones(self):
        def row(run_id, status, minute):
            return {"id": run_id, "status": status, "created_at": f"2026-12-19T09:{minute:02}:00Z"}

        queued = [row(f"q{i}", "queued", 10 + i) for i in range(20)]
        # "a" finished between the two reads, so both return it.
        active = [*reversed(queued), row("b", "running", 2), row("a", "running", 1)]
        finished = [row("a", "succeeded", 1), row("old", "failed", 0)]
        supabase = Mock()
        query = supabase.table.return_value.select.return_value.in_
        execute = query.return_value.order.return_value.limit.return_value.execute
        execute.side_effect = [Mock(data=active), Mock(data=finished)]
        runs = auto.YouTubeAutoImportStore(supabase).recent_runs()
        self.assertEqual(query.call_args_list[0].args, ("status", ["queued", "running"]))
        self.assertEqual(runs[0]["id"], "q19")
        self.assertEqual(
            [(run["id"], run["status"]) for run in runs[20:]],
            [("b", "running"), ("a", "succeeded"), ("old", "failed")],
        )


class PublicationFallbackTests(unittest.TestCase):
    def correct(self, verified, known):
        from app.services import youtube_stock_opinions as opinions_module

        service = opinions_module.YouTubeStockOpinionService(Mock())
        rows = [{"video_id": "abcdefghijk", "raw_payload": {"video": {}, "opinions": []}}]
        with patch.object(
            opinions_module.channel_profiles,
            "publications_for_videos",
            AsyncMock(return_value=verified),
        ):
            asyncio.run(service.correct_publication_times(rows, known))
        return rows[0]

    def test_known_time_used_only_when_youtube_unverified(self):
        row = self.correct({}, {"abcdefghijk": "2026-11-16T21:48:02Z"})
        self.assertEqual(row["opinion_date"], "2026-11-16")
        row = self.correct(
            {"abcdefghijk": "2026-11-15T10:00:00Z"}, {"abcdefghijk": "2026-11-16T21:48:02Z"}
        )
        self.assertEqual(row["video_published_at"], "2026-11-15T10:00:00Z")

    def test_without_any_time_import_is_rejected(self):
        with self.assertRaises(ValueError):
            self.correct({}, None)


class FinishTests(unittest.TestCase):
    def finish(self, videos, error=None, failures=()):
        store = auto.YouTubeAutoImportStore(Mock())
        store._update = Mock(side_effect=lambda run_id, values, status=None: values)
        return store.finish(
            {"id": "r", "videos": videos}, utc("2026-11-17T06:00:00"), error, list(failures)
        )

    def test_all_imported_succeeds(self):
        self.assertEqual(
            self.finish([{"video_id": "a", "status": "imported"}])["status"], "succeeded"
        )

    def test_transcript_failure_makes_partial(self):
        result = self.finish(
            [{"video_id": "a", "status": "imported"}], failures=[{"video_id": "b", "error": "429"}]
        )
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["videos"][1]["status"], "transcript_failed")

    def test_interrupted_analysis_is_not_labelled_a_transcript_failure(self):
        result = self.finish(
            [{"video_id": "a", "status": "imported"}],
            failures=[{"video_id": "b", "status": "failed", "error": "后端重启"}],
        )
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["videos"][1]["status"], "failed")

    def test_empty_run_succeeds_and_worker_error_fails(self):
        self.assertEqual(self.finish([])["status"], "succeeded")
        self.assertEqual(self.finish([], error="网站接口失败")["status"], "failed")


class RouteTests(unittest.TestCase):
    def setUp(self):
        patcher = patch.object(routes.settings, "YOUTUBE_IMPORT_WORKER_TOKEN", "secret-token")
        patcher.start()
        self.addCleanup(patcher.stop)
        self.store = FakeStore({"id": "run-1", "status": "running", "videos": []})
        app = FastAPI()
        app.include_router(routes.admin_router, prefix="/admin")
        app.include_router(routes.worker_router)
        app.dependency_overrides[routes.get_store] = lambda: self.store
        app.dependency_overrides[routes.get_opinions] = lambda: Mock()
        app.dependency_overrides[verify_admin] = lambda: "admin-1"
        self.client = TestClient(app)

    def test_one_off_imports_are_not_polled(self):
        service = auto.YouTubeStockOpinionService(Mock())
        service._tracked_video_index = Mock(
            return_value=[{**VIDEO, "raw_payload": {"channel": {"follow_uploads": False}}}]
        )
        with patch.object(routes.channel_profiles, "api_key", "test"):
            self.assertEqual(
                asyncio.run(service.get_upload_coverage()), {"status": "available", "creators": []}
            )

    def test_preview_and_confirm_creator(self):
        self.assertEqual(routes.channel_reference("TradesMax"), "@TradesMax")
        identity = VIDEO["channel_id"]
        opinions = Mock()
        self.client.app.dependency_overrides[routes.get_opinions] = lambda: opinions
        opinions.creator_import_state.return_value = {"ids": set(), "follow": True}
        self.store.worker = Mock(return_value={"version": "2"})
        self.store.create_run = Mock(return_value={"id": "new"})
        path = "/admin/youtube-auto-import/creator"
        profile = {"profile_status": "available", "youtube_channel_id": identity, **VIDEO}
        uploads = {identity: {"status": "available", "videos": [VIDEO]}}
        with (
            patch.object(routes.settings, "DEEPSEEK_API_KEY", "test"),
            patch.object(
                routes.channel_profiles, "get_profile", AsyncMock(return_value=profile)
            ) as lookup,
            patch.object(
                routes.channel_profiles, "latest_uploads", AsyncMock(return_value=uploads)
            ),
        ):
            self.assertEqual(
                self.client.post(
                    path + "-preview", json={"channel": "https://other.example/@a"}
                ).status_code,
                422,
            )
            preview = self.client.post(
                path + "-preview", json={"channel": "https://www.youtube.com/@TradesMax/videos"}
            )
            self.assertEqual(preview.json()["channel_id"], identity)
            lookup.assert_awaited_once_with("@TradesMax")
            body = {
                "existing": False,
                "channel": identity,
                "video_ids": [VIDEO["video_id"]],
                "follow": False,
            }
            self.assertEqual(self.client.post(path, json=body).json()["detail"], "worker_update")
            self.store.worker.return_value = {"version": "3"}
            self.assertEqual(self.client.post(path, json=body).status_code, 200)
            self.assertFalse(self.store.create_run.call_args.kwargs["creator_target"]["follow"])
            self.store.create_run.side_effect = auto.RunConflict()
            self.assertEqual(self.client.post(path, json=body).json()["detail"], "creator_queued")
            self.store.create_run.reset_mock(side_effect=True)
            opinions.creator_import_state.return_value = {
                "ids": {VIDEO["video_id"]},
                "follow": True,
            }
            self.assertEqual(
                self.client.post(path, json=body).json()["detail"], "selection_changed"
            )
            self.store.create_run.assert_not_called()

    def test_claim_leaves_out_videos_imported_while_the_creator_was_queued(self):
        other = {**VIDEO, "video_id": "12345678901"}
        target = {**VIDEO, "existing": True, "follow": True, "videos": [VIDEO, other]}
        self.store.claim = Mock(return_value={"id": "r", "creator_target": target})
        opinions = Mock()
        opinions.creator_import_state.return_value = {"ids": {VIDEO["video_id"]}, "follow": True}
        self.client.app.dependency_overrides[routes.get_opinions] = lambda: opinions

        def claim():
            response = self.client.post(
                "/youtube-auto-import/worker/claim",
                json={"version": "3"},
                headers={"X-Worker-Token": "secret-token"},
            )
            self.assertEqual(response.status_code, 200)
            return response.json()["run"]

        self.assertEqual(claim()["creator_target"]["videos"], [other])
        opinions.creator_import_state.assert_called_once_with(VIDEO["channel_id"])
        for run in ({"id": "r", "creator_target": None}, None):
            self.store.claim.return_value = run
            self.assertEqual(claim(), run)
        opinions.creator_import_state.assert_called_once()

    def test_worker_requires_token(self):
        self.assertEqual(
            self.client.post("/youtube-auto-import/worker/claim", json={}).status_code, 401
        )
        response = self.client.post(
            "/youtube-auto-import/worker/claim", json={}, headers={"X-Worker-Token": "wrong"}
        )
        self.assertEqual(response.status_code, 401)

    def test_non_ascii_configured_token_is_rejected_not_crashed(self):
        with patch.object(routes.settings, "YOUTUBE_IMPORT_WORKER_TOKEN", "密钥"):
            response = self.client.post(
                "/youtube-auto-import/worker/claim",
                json={},
                headers={"X-Worker-Token": "secret-token"},
            )
        self.assertEqual(response.status_code, 401)

    def test_run_now_conflicts_with_active_run(self):
        self.assertEqual(self.client.post("/admin/youtube-auto-import/run").status_code, 409)
        self.store.run["status"] = "succeeded"
        response = self.client.post("/admin/youtube-auto-import/run")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.store.created, ["manual"])

    def test_status_reports_missing_tables(self):
        with patch.object(auto, "admin_status", side_effect=Exception("{'code': 'PGRST205'}")):
            response = self.client.get("/admin/youtube-auto-import/status")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["detail"], "tables_missing")

    def test_video_submit_returns_at_once_and_result_is_polled(self):
        headers = {"X-Worker-Token": "secret-token"}
        path = "/youtube-auto-import/worker/runs/run-1/videos"
        processing = {"video_id": VIDEO["video_id"], "status": "processing"}
        with patch.object(auto, "start_video_import", return_value=processing):
            response = self.client.post(
                path, json={**VIDEO, "transcript": "字幕" * 20}, headers=headers
            )
        self.assertEqual((response.status_code, response.json()), (202, processing))

        result_path = f"{path}/{VIDEO['video_id']}"
        self.assertEqual(self.client.get(result_path).status_code, 401)
        self.assertEqual(
            self.client.get(result_path, headers=headers).json()["status"], "interrupted"
        )
        missing = result_path.replace("run-1", "run-2")
        self.assertEqual(self.client.get(missing, headers=headers).status_code, 404)

    def test_video_upload_rejects_finished_run(self):
        self.store.run["status"] = "succeeded"
        response = self.client.post(
            "/youtube-auto-import/worker/runs/run-1/videos",
            json={**VIDEO, "transcript": "字幕" * 20},
            headers={"X-Worker-Token": "secret-token"},
        )
        self.assertEqual(response.status_code, 409)


if __name__ == "__main__":
    unittest.main()
