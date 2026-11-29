import importlib.util
import unittest
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.services import fedwatch

NOW = datetime(2026, 11, 27, 19, tzinfo=timezone.utc)
HTML = (Path(__file__).parent / "fixtures/fedwatch-current.html").read_text()
PATH_HTML = (Path(__file__).parent / "fixtures/fedwatch-probabilities.html").read_text()
FORM = '<form action="./QuikStrikeView.aspx?viewitemid=IntegratedFedWatchTool&amp;qsid=s1">'
FORM += '<input type="hidden" name="__VIEWSTATE" value="vs"/></form>'


class FedWatchParserTests(unittest.TestCase):
    def test_official_table_preserves_zero_and_reads_now_not_historical_columns(self):
        result = fedwatch.parse_fedwatch(HTML, NOW)
        self.assertEqual(result["meeting_date"], "2026-12-09")
        self.assertEqual(result["as_of"], "2026-11-27T18:55:07+00:00")
        self.assertEqual(result["current_target"], {"lower_bp": 375, "upper_bp": 400})
        self.assertEqual(
            result["probabilities"],
            {"cut": 0, "cut_25": 0, "cut_50_plus": 0, "unchanged": 1.4, "hike": 98.6},
        )
        self.assertEqual(result["decision_at"], "2026-12-09T19:00:00+00:00")

    def test_cut_buckets_are_relative_to_current_target_and_sum_larger_cuts(self):
        html = HTML.replace("375-400 (Current)", "375-400").replace("425-450 ", "425-450 (Current)")
        result = fedwatch.parse_fedwatch(html, NOW)
        self.assertEqual(result["probabilities"]["cut_25"], 98.6)
        self.assertEqual(result["probabilities"]["cut_50_plus"], 1.4)
        self.assertEqual(result["probabilities"]["cut"], 100)

    def test_missing_or_invalid_source_is_never_zero_probability(self):
        for html in [
            "<html>Access denied</html>",
            HTML.replace("(Current)", ""),
            HTML.replace("Data as of", "unknown"),
            HTML.replace("Now", "Historical"),
            HTML.replace("98.6%", ""),
            HTML.replace("98.6%", "NaN%"),
            HTML.replace("98.6%", "101%"),
            HTML.replace("98.6%", "88.6%"),
        ]:
            with self.subTest(html=html[:60]), self.assertRaises(ValueError):
                fedwatch.parse_fedwatch(html, NOW)

    def test_expired_meeting_and_future_source_timestamp_are_rejected(self):
        for now in [NOW - timedelta(hours=2), datetime(2026, 12, 9, 19, tzinfo=timezone.utc)]:
            with self.assertRaises(ValueError):
                fedwatch.parse_fedwatch(HTML, now)


class FedWatchMeetingPathTests(unittest.TestCase):
    def test_every_meeting_keeps_its_distribution_and_expected_rate(self):
        meetings = fedwatch.parse_meeting_path(PATH_HTML, "2026-12-09")
        self.assertEqual(len(meetings), 8)
        self.assertEqual(meetings[0]["meeting_date"], "2026-12-09")
        self.assertEqual(meetings[-1]["meeting_date"], "2027-11-17")
        self.assertEqual(meetings[0]["expected_bp"], 412.1)
        self.assertEqual(
            meetings[0]["outcomes"][0], {"lower_bp": 375, "upper_bp": 400, "probability": 1.6}
        )
        self.assertEqual(meetings[0]["outcomes"][2]["probability"], 0.0)

    def test_invalid_path_tables_are_rejected_not_zero_filled(self):
        for html, meeting in [
            ("<html>Access denied</html>", "2026-12-09"),
            (PATH_HTML, "2027-01-27"),
            (PATH_HTML.replace("98.4%", ""), "2026-12-09"),
            (PATH_HTML.replace("98.4%", "88.4%"), "2026-12-09"),
            (PATH_HTML.replace("400-425", "400-450"), "2026-12-09"),
            (PATH_HTML.replace("1/27/2027", "12/1/2026"), "2026-12-09"),
        ]:
            with self.subTest(html=html[:40], meeting=meeting), self.assertRaises(ValueError):
                fedwatch.parse_meeting_path(html, meeting)


class FedWatchServiceTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.redis = Mock(
            is_connected=False, get_json=AsyncMock(return_value=None), set_json=AsyncMock()
        )
        patcher = patch.object(fedwatch, "get_redis", return_value=self.redis)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.service = fedwatch.FedWatchService()

    async def test_scheduled_refresh_and_cache(self):
        with patch.object(
            self.service, "_fetch", AsyncMock(return_value=fedwatch.parse_fedwatch(HTML, NOW))
        ) as fetch:
            result = await self.service.get_snapshot(NOW)
            await self.service.get_snapshot(NOW + timedelta(minutes=10))
            fetch.assert_awaited_once()
            await self.service.get_snapshot(NOW + timedelta(minutes=16))
            self.assertEqual(fetch.await_count, 2)
        self.assertEqual(result["status"], "ready")
        self.redis.set_json.assert_awaited()

    async def test_failure_retains_actual_timestamp_and_marks_stale_with_retry_backoff(self):
        with patch.object(
            self.service, "_fetch", AsyncMock(return_value=fedwatch.parse_fedwatch(HTML, NOW))
        ):
            good = await self.service.get_snapshot(NOW)
        with patch.object(self.service, "_fetch", AsyncMock(side_effect=TimeoutError)) as fetch:
            stale = await self.service.get_snapshot(NOW + timedelta(minutes=16))
            await self.service.get_snapshot(NOW + timedelta(minutes=17))
            fetch.assert_awaited_once()
        self.assertEqual(stale["status"], "stale")
        self.assertEqual(stale["as_of"], good["as_of"])
        self.assertEqual(stale["fetched_at"], good["fetched_at"])
        self.assertEqual(stale["probabilities"], good["probabilities"])

    async def test_cold_failure_has_no_fabricated_probabilities(self):
        with patch.object(self.service, "_fetch", AsyncMock(side_effect=ValueError)):
            result = await self.service.get_snapshot(NOW)
        self.assertEqual(result["status"], "unavailable")
        self.assertIsNone(result["probabilities"])
        self.assertIsNone(result["fetched_at"])

    async def test_old_source_and_expired_meeting_mark_snapshot_stale(self):
        source = fedwatch.parse_fedwatch(HTML, NOW)
        with patch.object(self.service, "_fetch", AsyncMock(return_value=source)):
            result = await self.service.get_snapshot(NOW + timedelta(days=4))
            self.assertEqual(result["status"], "stale")
            result = await self.service.get_snapshot(datetime(2026, 12, 9, 19, tzinfo=timezone.utc))
            self.assertEqual(result["status"], "stale")

    async def test_regressing_source_does_not_replace_newer_snapshot(self):
        source = fedwatch.parse_fedwatch(HTML, NOW)
        with patch.object(self.service, "_fetch", AsyncMock(return_value=source)):
            await self.service.get_snapshot(NOW)
        older = deepcopy(source)
        older["as_of"] = (NOW - timedelta(hours=1)).isoformat()
        with patch.object(self.service, "_fetch", AsyncMock(return_value=older)):
            result = await self.service.get_snapshot(NOW + timedelta(minutes=16))
        self.assertEqual(result["as_of"], source["as_of"])
        self.assertEqual(result["status"], "stale")

    async def test_redis_lease_loser_does_not_fetch(self):
        self.redis.is_connected = True
        self.redis.acquire_lock = AsyncMock(return_value=False)
        with patch.object(self.service, "_fetch", AsyncMock()) as fetch:
            result = await self.service.get_snapshot(NOW)
        fetch.assert_not_awaited()
        self.assertEqual(result["status"], "pending")

    async def test_public_table_fetch_uses_official_referrer_and_no_saved_session(self):
        async def respond(request):
            self.assertEqual(request.headers["referer"], fedwatch.SOURCE_URL)
            self.assertEqual(request.url.params["viewitemid"], "IntegratedFedWatchTool")
            self.assertNotIn("qsid", request.url.params)
            return fedwatch.httpx.Response(200, text=HTML)

        client = fedwatch.httpx.AsyncClient(transport=fedwatch.httpx.MockTransport(respond))
        with patch.object(fedwatch.httpx, "AsyncClient", return_value=client):
            result = await self.service._fetch(NOW)
        self.assertEqual(result["meeting_date"], "2026-12-09")
        self.assertIsNone(result["meetings"])

    async def test_meeting_path_is_read_by_postback_in_the_same_page_view(self):
        async def respond(request):
            if request.method == "GET":
                return fedwatch.httpx.Response(200, text=FORM + HTML)
            self.assertEqual(request.url.params["qsid"], "s1")
            body = request.content.decode()
            self.assertIn("__VIEWSTATE=vs", body)
            self.assertIn("lbPTree", body)
            return fedwatch.httpx.Response(200, text=PATH_HTML)

        client = fedwatch.httpx.AsyncClient(transport=fedwatch.httpx.MockTransport(respond))
        with patch.object(fedwatch.httpx, "AsyncClient", return_value=client):
            result = await self.service._fetch(NOW)
        self.assertEqual(result["probabilities"]["hike"], 98.6)
        self.assertEqual(
            [m["meeting_date"] for m in result["meetings"]][:2], ["2026-12-09", "2027-01-27"]
        )

    async def test_meeting_path_failure_keeps_next_meeting_snapshot(self):
        async def respond(request):
            if request.method == "GET":
                return fedwatch.httpx.Response(200, text=FORM + HTML)
            return fedwatch.httpx.Response(503)

        client = fedwatch.httpx.AsyncClient(transport=fedwatch.httpx.MockTransport(respond))
        with patch.object(fedwatch.httpx, "AsyncClient", return_value=client):
            result = await self.service._fetch(NOW)
        self.assertEqual(result["meeting_date"], "2026-12-09")
        self.assertIsNone(result["meetings"])


class FedWatchRouteTests(unittest.TestCase):
    def test_authentication_and_private_response(self):
        spec = importlib.util.spec_from_file_location(
            "fedwatch_route_under_test",
            Path(__file__).parents[1] / "app/api/routes/economic_indicators.py",
        )
        route = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(route)
        router = route.router
        from app.api.dependencies.auth import get_current_user_id

        app = FastAPI()
        app.include_router(router)
        from app.api.dependencies.auth import get_supabase

        app.dependency_overrides[get_supabase] = lambda: Mock()
        with TestClient(app) as client:
            self.assertIn(client.get("/market/fedwatch").status_code, [401, 403])
            app.dependency_overrides[get_current_user_id] = lambda: "test-user"
            with patch.object(
                fedwatch.fedwatch_service,
                "get_snapshot",
                AsyncMock(return_value={"status": "unavailable"}),
            ):
                response = client.get("/market/fedwatch")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["cache-control"], "private, no-store")
