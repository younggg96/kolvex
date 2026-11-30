import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock

spec = importlib.util.spec_from_file_location("x_sync", Path(__file__).with_name("sync.py"))
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)


def post(post_id="10", **values):
    return {"id": post_id, "author_username": "TestUser", "published_at": "2026-10-29T12:00:00Z", "text": "$TSLA", **values}


class SyncTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / "state").mkdir()
        self.service = Mock()
        self.service.upload.return_value = {"inserted": 1, "skipped": 0}
        # Default: crawler settings migration not applied yet.
        self.service.db.table.return_value.select.return_value.order.return_value.execute.side_effect = RuntimeError("PGRST205")

    def tearDown(self):
        self.temp.cleanup()

    def capture(self, payload):
        return Path(sync.ingest(self.root, payload)["file"])

    def test_capture_does_not_advance_checkpoint(self):
        self.capture({"posts": [post()], "scan_complete": True, "stop_reason": "initial_window"})
        self.assertFalse((self.root / "state" / "testuser.json").exists())

    def test_db_failure_keeps_data_and_checkpoint(self):
        file = self.capture({"posts": [post()], "scan_complete": True, "stop_reason": "initial_window"})
        self.service.upload.side_effect = RuntimeError("failure")
        with self.assertRaises(RuntimeError):
            sync.sync_file(self.root, file, self.service)
        self.assertTrue(file.exists())
        self.assertFalse((self.root / "state" / "testuser.json").exists())

    def test_success_advances_boundary_and_retry_does_not_resend(self):
        file = self.capture({"posts": [post()], "scan_complete": True, "stop_reason": "initial_window"})
        sync.sync_file(self.root, file, self.service)
        result = sync.sync_file(self.root, file, self.service)
        self.service.upload.assert_called_once()
        self.assertEqual(result["pending"], 0)
        state = sync.state_for(self.root, "testuser")
        self.assertEqual(state["boundary_ids"], ["10"])
        self.assertEqual(state["synced_post_ids"], ["10"])

    def test_limited_scan_does_not_hide_a_gap(self):
        sync.atomic_json(self.root / "state" / "testuser.json", {"boundary_ids": ["5"], "last_collected_post_id": "5"})
        file = self.capture({"posts": [post()], "scan_complete": False, "stop_reason": "limit"})
        sync.sync_file(self.root, file, self.service)
        state = sync.state_for(self.root, "testuser")
        self.assertEqual(state["boundary_ids"], ["5"])
        self.assertEqual(state["last_collected_post_id"], "5")
        self.assertIn("10", state["synced_post_ids"])

    def test_pinned_old_post_cannot_satisfy_checkpoint(self):
        sync.atomic_json(self.root / "state" / "testuser.json", {"boundary_ids": ["5"]})
        with self.assertRaises(ValueError):
            self.capture({"posts": [post(), post("5", pinned=True)], "scan_complete": True, "stop_reason": "checkpoint"})

    def test_existing_boundary_cannot_be_replaced_by_initial_window(self):
        sync.atomic_json(self.root / "state" / "testuser.json", {"boundary_ids": ["5"]})
        with self.assertRaises(ValueError):
            self.capture({"posts": [post()], "scan_complete": True, "stop_reason": "initial_window"})

    def test_long_posts_must_be_expanded_before_saving(self):
        with self.assertRaises(ValueError):
            self.capture({"posts": [post(truncated=True)]})
        self.service.upload.assert_not_called()

    def test_original_mixed_case_checkpoint_is_read(self):
        sync.atomic_json(self.root / "state" / "TestUser.json", {"seen_post_ids": ["5"]})
        self.assertEqual(sync.state_for(self.root, "testuser")["seen_post_ids"], ["5"])

    def test_database_lookup_failure_never_silently_drops_creators(self):
        sync.atomic_json(self.root / "sources.json", {"usernames": ["TestUser"], "include_database_creators": True})
        self.service.creators.side_effect = RuntimeError("offline")
        with self.assertRaises(RuntimeError):
            sync.plan(self.root, self.service)

    def test_plan_combines_database_and_config(self):
        sync.atomic_json(self.root / "sources.json", {"usernames": ["TestUser"], "include_database_creators": True})
        self.service.creators.return_value = {"creators": [{"username": "other"}, {"username": "testuser"}]}
        result = sync.plan(self.root, self.service)
        self.assertEqual([source["username"] for source in result["sources"]], ["other", "testuser"])

    def admin_settings(self, sources, max_posts=200, max_scrolls=20):
        query = self.service.db.table.return_value.select.return_value
        query.order.return_value.execute.side_effect = None
        query.order.return_value.execute.return_value.data = sources
        query.eq.return_value.limit.return_value.execute.return_value.data = [
            {"max_posts_per_creator": max_posts, "max_scrolls_per_creator": max_scrolls}]

    def test_plan_uses_admin_list_and_limits(self):
        sync.atomic_json(self.root / "sources.json", {"usernames": ["TestUser", "Paused", "LocalOnly"], "include_database_creators": True})
        self.admin_settings([{"username": "testuser", "enabled": True}, {"username": "paused", "enabled": False},
                             {"username": "added", "enabled": True}])
        result = sync.plan(self.root, self.service)
        self.assertEqual([s["username"] for s in result["sources"]], ["added", "localonly", "testuser"])
        self.assertEqual({(s["max_posts"], s["max_scrolls"]) for s in result["sources"]}, {(200, 20)})
        self.service.creators.assert_not_called()

    def test_admin_settings_failure_never_silently_drops_creators(self):
        sync.atomic_json(self.root / "sources.json", {"usernames": ["TestUser"], "include_database_creators": True})
        self.service.db.table.return_value.select.return_value.order.return_value.execute.side_effect = RuntimeError("offline")
        with self.assertRaises(RuntimeError):
            sync.plan(self.root, self.service)

    def test_add_normalizes_profile_urls_and_deduplicates(self):
        config = self.root / "sources.json"
        sync.atomic_json(config, {"usernames": ["TestUser"], "include_database_creators": True})
        result = sync.add_sources(self.root, ["@testuser", "https://x.com/Other?lang=en", "@other"])
        self.assertEqual(result, {"added": ["other"], "already_tracked_locally": ["testuser"]})
        self.assertEqual(sync.read_json(config)["usernames"], ["TestUser", "other"])
        with self.assertRaises(ValueError):
            sync.add_sources(self.root, ["https://x.com/other/status/123"])

    def test_finish_persists_all_exports_before_upload_and_prepare_retries(self):
        sync.atomic_json(self.root / "sources.json", {"usernames": ["TestUser", "Other"]})
        run = self.root / "run"
        sync.atomic_json(run / "plan.json", sync.plan(self.root))
        sync.atomic_json(run / "testuser-export.json", {"posts": [post()]})
        sync.atomic_json(run / "other-export.json", {
            "posts": [{**post("11"), "author_username": "Other"}],
            "scan_complete": True,
            "stop_reason": "initial_window",
        })
        self.service.upload.side_effect = RuntimeError("offline")
        with self.assertRaises(RuntimeError):
            sync.finish_run(self.root, run, self.service)
        self.assertEqual(len(list((self.root / "data").glob("*.json"))), 2)
        self.assertEqual(sync.state_for(self.root, "other"), {"username": "other"})
        self.service.upload.side_effect = None
        result = sync.prepare(self.root, self.service)
        self.assertEqual(result["retried"], 2)
        self.assertEqual(result["sources"][0]["stop_ids"], ["11"])
        self.assertEqual(sync.finish_run(self.root, run, self.service), {"files": []})


    def test_backfill_queues_old_posts_then_analyses_before_building(self):
        from datetime import date
        from unittest.mock import call, patch

        calls = []
        days = [date(2026, 11, 20), date(2026, 11, 19)]
        with (
            patch.dict(os.environ, {"DEEPSEEK_API_KEY": "key"}),
            patch("app.services.x_daily_sentiment.backfill_dates", return_value=days),
            patch(
                "app.services.x_daily_sentiment.queue_unanalyzed",
                side_effect=lambda db, day: calls.append("queue") or 3,
            ) as queue,
            patch(
                "app.services.x_post_analysis.analyze_pending",
                side_effect=lambda db, key, on_batch: calls.append("analyse") or {"analyzed": 6},
            ),
            patch(
                "app.services.x_daily_sentiment.build_days",
                side_effect=lambda *args, **kwargs: calls.append("build")
                or {"written": ["2026-11-20", "2026-11-19"], "skipped": {}},
            ) as build,
        ):
            result = sync.backfill_sentiment(self.service, date(2026, 11, 19), None, True)
        self.assertEqual(calls, ["queue", "queue", "analyse", "build"])
        self.assertEqual(queue.call_args_list, [call(self.service.db, day) for day in days])
        self.assertTrue(build.call_args.kwargs["overwrite"])
        self.assertEqual(result["queued_for_analysis"], 6)
        self.assertEqual((result["from"], result["to"]), ("2026-11-19", "2026-11-20"))

    def test_backfill_reports_each_stage_to_progress(self):
        from datetime import date
        from unittest.mock import patch

        def analyse(db, key, on_batch):
            on_batch({"analyzed": 8})
            return {"analyzed": 8}

        def build(*args, on_day, **kwargs):
            on_day({"written": [], "skipped": {}, "todo": 1})
            on_day({"written": ["2026-11-20"], "skipped": {}, "todo": 1})
            return {"written": ["2026-11-20"], "skipped": {}}

        updates = []
        with (
            patch.dict(os.environ, {"DEEPSEEK_API_KEY": "key"}),
            patch(
                "app.services.x_daily_sentiment.backfill_dates",
                return_value=[date(2026, 11, 20)],
            ),
            patch("app.services.x_daily_sentiment.queue_unanalyzed", return_value=2),
            patch("app.services.x_post_analysis.analyze_pending", side_effect=analyse),
            patch("app.services.x_daily_sentiment.build_days", side_effect=build),
        ):
            result = sync.backfill_sentiment(
                self.service, date(2026, 11, 20), progress=updates.append
            )
        self.assertEqual(
            [update["status"] for update in updates],
            ["analyzing", "analyzing", "analyzing", "summarizing", "summarizing", "summarizing"],
        )
        self.assertEqual(updates[1]["queued_for_analysis"], 2)
        self.assertEqual(updates[2]["analysis"], {"analyzed": 8})
        self.assertEqual(updates[-1]["written"], ["2026-11-20"])
        self.assertEqual((result["days"], result["todo"]), (1, 1))
        self.assertEqual(result["written"], ["2026-11-20"])

    def test_backfill_needs_a_deepseek_key_before_touching_the_database(self):
        from datetime import date
        from unittest.mock import patch

        with (
            patch.dict(os.environ, {"DEEPSEEK_API_KEY": ""}),
            patch("app.services.x_daily_sentiment.backfill_dates", return_value=[date(2026, 11, 20)]),
            patch("app.services.x_daily_sentiment.queue_unanalyzed") as queue,
        ):
            with self.assertRaises(RuntimeError):
                sync.backfill_sentiment(self.service, date(2026, 11, 20))
        queue.assert_not_called()

    def test_post_process_isolates_analysis_failure_from_media(self):
        from unittest.mock import patch
        with (
            patch("app.services.x_post_analysis.analyze_pending", side_effect=RuntimeError("key sk-secret")),
            patch("app.services.x_post_media.archive_media", return_value={"archived": 2}) as media,
            patch(
                "app.services.x_daily_sentiment.build_pending_days",
                return_value={"written": ["2026-11-20"], "skipped": {}},
            ) as daily,
        ):
            result = sync.post_process(self.root, self.service)
        self.assertEqual(result["analysis"], {"error": "RuntimeError"})
        self.assertEqual(result["media"], {"archived": 2})
        self.assertEqual(result["daily_sentiment"]["written"], ["2026-11-20"])
        daily.assert_called_once()
        self.assertNotIn("secret", json.dumps(result))
        media.assert_called_once_with(self.service.db, self.root / "data" / "incoming")

    def test_finish_moves_checkpoint_when_every_post_was_already_imported(self):
        sync.atomic_json(self.root / "state" / "testuser.json", {
            "username": "testuser", "synced_post_ids": ["11", "10"], "boundary_ids": ["10"],
            "last_collected_post_id": "10",
        })
        run = self.root / "run"
        sync.atomic_json(run / "plan.json", {"sources": []})
        sync.atomic_json(run / "testuser-export.json", {
            "posts": [post("11"), post("10")], "scan_complete": True, "stop_reason": "checkpoint",
        })
        sync.finish_run(self.root, run, self.service)
        self.service.upload.assert_not_called()
        state = sync.state_for(self.root, "testuser")
        self.assertEqual(state["boundary_ids"], ["11", "10"])
        self.assertEqual(state["last_collected_post_id"], "11")
        # Re-running recovery on the same directory is a no-op once the checkpoint matches.
        self.assertEqual(sync.finish_run(self.root, run, self.service), {"files": []})

    def test_old_complete_export_does_not_rewind_a_newer_checkpoint(self):
        # A later run already moved the checkpoint to 20; an old run directory still holds 11/10.
        sync.atomic_json(self.root / "state" / "testuser.json", {
            "username": "testuser", "synced_post_ids": ["20", "11", "10"], "boundary_ids": ["20"],
            "last_collected_post_id": "20",
        })
        run = self.root / "old-run"
        sync.atomic_json(run / "plan.json", {"sources": []})
        sync.atomic_json(run / "testuser-export.json", {
            "posts": [post("11"), post("10")], "scan_complete": True, "stop_reason": "checkpoint",
        })
        self.assertEqual(sync.finish_run(self.root, run, self.service), {"files": []})
        self.service.upload.assert_not_called()
        self.assertEqual(sync.state_for(self.root, "testuser")["boundary_ids"], ["20"])

    def test_disabled_account_is_never_uploaded_and_kept_for_later(self):
        file = self.capture({"posts": [post()], "scan_complete": True, "stop_reason": "initial_window"})
        self.service.db.table.return_value.select.return_value.order.return_value.execute.side_effect = None
        self.service.db.table.return_value.select.return_value.order.return_value.execute.return_value.data = [
            {"username": "testuser", "enabled": False}
        ]
        self.service.db.table.return_value.select.return_value.eq.return_value.limit.return_value.execute.return_value.data = []
        result = sync.sync_saved(self.root, self.service)
        self.service.upload.assert_not_called()
        self.assertTrue(result[0]["disabled"])
        self.assertTrue(file.exists())
        self.assertFalse((self.root / "state" / "testuser.json").exists())

    def test_profiles_fill_skips_disabled_and_isolates_failures(self):
        run = self.root / "run"
        for name in ("good", "broken", "off"):
            sync.atomic_json(run / f"{name}-profile.json", {"username": name, "display_name": name.title()})
        self.service.db.table.return_value.select.return_value.order.return_value.execute.side_effect = None
        self.service.db.table.return_value.select.return_value.order.return_value.execute.return_value.data = [
            {"username": "off", "enabled": False}
        ]
        self.service.db.table.return_value.select.return_value.eq.return_value.limit.return_value.execute.return_value.data = []
        self.service.fill_profile.side_effect = lambda p: (_ for _ in ()).throw(RuntimeError("x")) if p["username"] == "broken" else ["display_name"]
        result = sync.fill_profiles(run, self.service)
        self.assertEqual(result, {"filled": {"good": ["display_name"]}, "errors": ["RuntimeError"]})
        self.assertEqual([c.args[0]["username"] for c in self.service.fill_profile.call_args_list], ["broken", "good"])

if __name__ == "__main__":
    unittest.main()
