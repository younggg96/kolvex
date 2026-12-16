import json
import plistlib
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import Mock, patch

import workflow


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / "sources.json").write_text(json.dumps({"usernames": ["testuser"]}))
        self.service = Mock()
        self.service.upload.return_value = {"inserted": 1, "skipped": 0}
        # Default: crawler settings migration not applied, so no account is turned off.
        self.service.db.table.return_value.select.return_value.order.return_value.execute.side_effect = RuntimeError("PGRST205")
        for name, value in (
            ("node_binary", "node"),
            ("sync.database", Mock()),
            ("sync.XContentService", self.service),
            ("sync.post_process", {"analysis": {"analyzed": 0}, "media": {"archived": 0}}),
        ):
            context = patch("workflow." + name, return_value=value)
            context.start()
            self.addCleanup(context.stop)

    def export(self, directory, timeout, root):
        workflow.sync.atomic_json(
            directory / "testuser-export.json",
            {
                "posts": [
                    {
                        "id": "10",
                        "author_username": "testuser",
                        "text": "Public source",
                        "published_at": "2026-11-17T12:00:00Z",
                    }
                ],
                "scan_complete": True,
                "stop_reason": "initial_window",
            },
        )
        workflow.sync.atomic_json(
            directory / "testuser-summary.json",
            {
                "handle": "testuser",
                "complete": True,
                "reason": "initial_window",
            },
        )
        return 0

    def test_failed_collector_still_commits_valid_exports(self):
        def timeout_after_export(*args):
            self.export(*args)
            return 124

        with patch.object(workflow, "collect", side_effect=timeout_after_export):
            result = workflow.run_once(root=self.root)
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["inserted"], 1)
        self.assertEqual(workflow.sync.state_for(self.root, "testuser")["boundary_ids"], ["10"])

    def test_collector_exit_zero_with_missing_sources_is_partial(self):
        with patch.object(workflow, "collect", return_value=0):
            result = workflow.run_once(root=self.root)
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["sources"][0]["reason"], "collection_interrupted")
        self.service.upload.assert_not_called()

    def test_commit_failure_preserves_exports_for_next_run(self):
        self.service.upload.side_effect = RuntimeError("secret provider details")
        with patch.object(workflow, "collect", side_effect=self.export):
            result = workflow.run_once(root=self.root)
        self.assertEqual(result["status"], "failed")
        self.assertNotIn("secret", json.dumps(result))
        self.assertTrue((Path(result["directory"]) / "testuser-export.json").exists())
        self.assertFalse((self.root / "state" / "testuser.json").exists())
        self.service.upload.side_effect = None
        with patch.object(workflow, "collect", return_value=0):
            recovered = workflow.run_once(root=self.root)
        self.assertEqual(recovered["inserted"], 1)
        self.assertEqual(workflow.sync.state_for(self.root, "testuser")["synced_post_ids"], ["10"])

    def test_unreadable_old_run_does_not_block_collection(self):
        broken = self.root / "data" / "incoming" / "old-broken"
        workflow.sync.atomic_json(broken / "plan.json", {"sources": []})
        workflow.sync.atomic_json(broken / "testuser-export.json", {"posts": []})
        with patch.object(workflow, "collect", side_effect=self.export):
            result = workflow.run_once(root=self.root)
        self.assertEqual(result["recovery_errors"], ["old-broken"])
        self.assertEqual(result["status"], "complete")
        self.assertEqual(result["inserted"], 1)
        self.assertTrue((broken / "plan.json").exists())

    def test_full_run_lock_prevents_overlap(self):
        with workflow.workflow_lock(self.root):
            with self.assertRaises(BlockingIOError):
                workflow.run_once(root=self.root)
        self.service.upload.assert_not_called()

    def test_database_connection_failure_is_persisted(self):
        with patch.object(workflow.sync, "database", side_effect=OSError("private connection")):
            result = workflow.run_once(root=self.root)
        self.assertEqual(result["status"], "failed")
        self.assertEqual(result["error"], "OSError")
        self.assertEqual(workflow.sync.read_json(self.root / "state" / "workflow.json"), result)
        self.assertNotIn("private", json.dumps(result))

    def test_run_without_new_posts_still_retries_analysis_and_media(self):
        with patch.object(workflow, "collect", return_value=0):
            result = workflow.run_once(root=self.root)
        workflow.sync.post_process.assert_called_once()
        self.assertEqual(result["analysis"], {"analyzed": 0})
        self.assertEqual(result["media"], {"archived": 0})

    def test_scheduler_custom_interval(self):
        with (
            patch.object(workflow.sys, "platform", "darwin"),
            patch.object(workflow.Path, "home", return_value=self.root),
            patch.object(workflow, "deploy_runtime", return_value=self.root),
            patch.object(workflow.subprocess, "run"),
        ):
            workflow.schedule("install", 45)
        path = self.root / "Library" / "LaunchAgents" / f"{workflow.LABEL}.plist"
        self.assertEqual(plistlib.loads(path.read_bytes())["StartInterval"], 2700)

    def test_install_removes_the_old_chrome_daemon_and_pause_stops_it(self):
        agents = self.root / "Library" / "LaunchAgents"
        agents.mkdir(parents=True)
        legacy = agents / f"{workflow.LEGACY_DAEMON_LABEL}.plist"
        legacy.write_bytes(plistlib.dumps({"Label": workflow.LEGACY_DAEMON_LABEL}))
        (self.root / "state").mkdir()
        (self.root / "state" / "browser.json").write_text('{"mode": "daily"}')
        with (
            patch.object(workflow.sys, "platform", "darwin"),
            patch.object(workflow.Path, "home", return_value=self.root),
            patch.object(workflow, "deploy_runtime", return_value=self.root),
            patch.object(workflow.subprocess, "run") as run,
        ):
            workflow.schedule("install", 120)
            self.assertFalse(legacy.exists())
            self.assertFalse((self.root / "state" / "browser.json").exists())
            run.reset_mock()
            workflow.schedule("pause")
            stopped = [call.args[0][-1] for call in run.call_args_list]
        self.assertIn(f"gui/{workflow.os.getuid()}/{workflow.LEGACY_DAEMON_LABEL}", stopped)
        self.assertIn(f"gui/{workflow.os.getuid()}/{workflow.LABEL}", stopped)

    def test_collector_runs_browser_mjs_without_extra_environment(self):
        directory = self.root / "run"
        directory.mkdir()
        process = Mock(returncode=0)
        with patch.object(workflow.subprocess, "Popen", return_value=process) as popen:
            self.assertEqual(workflow.collect(directory, 5, self.root), 0)
        command = popen.call_args.args[0]
        self.assertEqual(command[1:], [str(self.root / "browser.mjs"), "collect", str(directory)])
        self.assertNotIn("env", popen.call_args.kwargs)

    def test_scheduler_uses_shell_every_two_hours_without_a_model(self):
        with (
            patch.object(workflow.sys, "platform", "darwin"),
            patch.object(workflow.Path, "home", return_value=self.root),
            patch.object(workflow, "ROOT", self.root),
            patch.object(workflow, "deploy_runtime", return_value=self.root),
            patch.object(workflow.subprocess, "run") as run,
        ):
            self.assertEqual(workflow.schedule("install"), 0)
        path = self.root / "Library" / "LaunchAgents" / f"{workflow.LABEL}.plist"
        config = plistlib.loads(path.read_bytes())
        self.assertEqual(config["StartInterval"], 7200)
        self.assertEqual(
            config["ProgramArguments"], ["/bin/bash", str(self.root / "run.sh"), "run"]
        )
        self.assertFalse(config["RunAtLoad"])
        commands = [call.args[0][1] for call in run.call_args_list]
        self.assertEqual(commands[-2:], ["enable", "bootstrap"])
        manual = plistlib.loads(
            (path.parent / f"{workflow.SENTIMENT_LABEL}.plist").read_bytes()
        )
        self.assertEqual(manual["ProgramArguments"][2:], ["sentiment", "--recent", "7"])
        self.assertNotIn("StartInterval", manual)
        self.assertFalse(manual["RunAtLoad"])

    def test_recent_days_end_at_the_newest_finished_day(self):
        days = [date(2026, 12, 14), date(2026, 12, 13)]
        with patch("app.services.x_daily_sentiment.settled_days", return_value=days) as settled:
            self.assertEqual(workflow.recent_start(2), date(2026, 12, 13))
        self.assertEqual(settled.call_args.args[1], 2)



class SentimentBackfillLogTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def records(self):
        paths = list(self.root.glob("data/incoming/sentiment-*/workflow-result.json"))
        return [json.loads(path.read_text()) for path in paths]

    def test_backfill_keeps_a_run_record_for_the_admin_panel(self):
        seen = []

        def backfill(service, start, end, overwrite, progress):
            progress({"status": "analyzing", "queued_for_analysis": 4})
            seen.extend(self.records())
            progress({"status": "summarizing", "written": [], "skipped": {}, "todo": 2})
            return {"written": ["2026-11-20"], "skipped": {"2026-11-19": "no_related_posts"}}

        with (
            patch.object(workflow.sync, "backfill_sentiment", side_effect=backfill),
            patch.object(workflow.subprocess, "run") as run,
        ):
            result = workflow.backfill_with_log(Mock(), None, None, False, self.root)
        self.assertEqual(result["written"], ["2026-11-20"])
        self.assertEqual(seen[0]["status"], "analyzing")
        self.assertEqual(seen[0]["kind"], "sentiment")
        [record] = self.records()
        self.assertEqual(record["status"], "partial")
        self.assertIn("finished_at", record)
        self.assertEqual(record["todo"], 2)
        # The reporter is asked for a fresh snapshot, at least once at the end.
        self.assertIn("kickstart", run.call_args.args[0])

    def test_failed_backfill_records_only_the_error_class(self):
        with (
            patch.object(
                workflow.sync, "backfill_sentiment", side_effect=RuntimeError("key sk-secret")
            ),
            patch.object(workflow.subprocess, "run"),
        ):
            with self.assertRaises(RuntimeError):
                workflow.backfill_with_log(Mock(), None, None, False, self.root)
        [record] = self.records()
        self.assertEqual((record["status"], record["error"]), ("failed", "RuntimeError"))
        self.assertNotIn("secret", json.dumps(record))

    def test_rejected_range_leaves_no_run_record(self):
        with (
            patch.object(workflow.sync, "backfill_sentiment", side_effect=ValueError("range")),
            patch.object(workflow.subprocess, "run"),
        ):
            with self.assertRaises(ValueError):
                workflow.backfill_with_log(Mock(), None, None, False, self.root)
        self.assertEqual(self.records(), [])


if __name__ == "__main__":
    unittest.main()
