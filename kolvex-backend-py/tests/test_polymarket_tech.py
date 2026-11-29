import asyncio
import importlib.util
import json
import unittest
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.services import polymarket_tech as poly

NOW = datetime(2026, 11, 27, 9, tzinfo=timezone.utc)
SOURCE = json.loads((Path(__file__).parent / "fixtures/polymarket-tech.json").read_text())


class ParserTests(unittest.TestCase):
    def test_official_data_keeps_correct_label_price_pair_and_missing_volume(self):
        items = poly.parse_events(SOURCE["events"], NOW)
        self.assertEqual(len(items), 4)
        self.assertEqual(items[0]["symbols"], ["NVDA"])
        self.assertEqual(items[0]["outcomes"][0], {"label": "Yes", "probability": 3.65})
        self.assertEqual(items[0]["outcomes"][1], {"label": "No", "probability": 96.35})
        self.assertIsNone(items[2]["volume_24h_usd"])
        self.assertEqual(items[0]["status"], "ready")
        self.assertTrue(items[0]["source_url"].startswith("https://polymarket.com/event/"))

    def test_missing_invalid_prices_are_unavailable_not_zero(self):
        for prices in [
            None,
            "[]",
            '["NaN","0.3"]',
            '["0.2","0.3"]',
            "[true,0]",
            '["1.1","-0.1"]',
            "bad",
        ]:
            result = poly.parse_outcomes({"outcomes": '["No","Yes"]', "outcomePrices": prices})
            if result:
                self.assertTrue(all(x["probability"] is None for x in result))
        self.assertEqual(
            poly.parse_outcomes({"outcomes": ["No", "Yes"], "outcomePrices": ["1", "0"]}),
            [{"label": "No", "probability": 100}, {"label": "Yes", "probability": 0}],
        )

    def test_word_boundaries_and_event_fallback_do_not_use_sibling_names(self):
        self.assertEqual(poly.symbols_in("Metaphor for Amazons and appleseeds"), [])
        self.assertEqual(poly.symbols_in("GOOG vs Microsoft"), ["MSFT", "GOOGL"])
        event = deepcopy(SOURCE["events"][0])
        event["title"] = "Largest company by market cap?"
        event["markets"][0]["question"] = "Will Apple be largest?"
        event["markets"][1]["question"] = "Will Microsoft be largest?"
        items = poly.parse_events([event], NOW)
        self.assertEqual(items[0]["symbols"], ["AAPL"])
        self.assertEqual(items[1]["symbols"], ["MSFT"])

    def test_closed_inactive_archived_expired_and_unsafe_sources_are_excluded(self):
        for field, value in [
            ("closed", True),
            ("active", False),
            ("archived", True),
            ("slug", "//evil.example/x"),
        ]:
            event = deepcopy(SOURCE["events"][0])
            event[field] = value
            self.assertEqual(poly.parse_events([event], NOW), [])
        event = deepcopy(SOURCE["events"][0])
        event["markets"][0]["closed"] = True
        event["markets"][1]["endDate"] = (NOW - timedelta(seconds=1)).isoformat()
        self.assertEqual(poly.parse_events([event], NOW), [])

    def test_brand_mentions_without_business_context_are_excluded(self):
        for title in [
            "Who will be most searched on Google?",
            "Apple pie contest?",
            "Amazon rainforest size?",
            "Google Year in Search 2026 released by December 5?",
        ]:
            event = deepcopy(SOURCE["events"][0])
            event["title"] = title
            for market in event["markets"]:
                market["question"] = title
            self.assertEqual(poly.parse_events([event], NOW), [])

    def test_old_or_missing_provider_record_time_marks_stale(self):
        event = deepcopy(SOURCE["events"][0])
        event["markets"][0]["updatedAt"] = None
        event["markets"][1]["updatedAt"] = (NOW - timedelta(days=2)).isoformat()
        self.assertTrue(all(x["status"] == "stale" for x in poly.parse_events([event], NOW)))

    def test_rank_deduplicates_by_newest_record_with_actual_zero_above_missing(self):
        items = poly.parse_events(SOURCE["events"], NOW)
        missing = deepcopy(items[0])
        missing.update(id="missing", volume_24h_usd=None)
        zero = deepcopy(items[0])
        zero.update(id="zero", volume_24h_usd=0)
        newer = deepcopy(items[0])
        newer["source_updated_at"] = NOW.isoformat()
        rows = poly.rank_markets([items[0], missing, zero, newer])
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[0]["source_updated_at"], NOW.isoformat())
        self.assertEqual([x["id"] for x in rows[-2:]], ["zero", "missing"])


class ServiceTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.service = poly.PolymarketTechService()
        self.redis = Mock(
            is_connected=False, get_json=AsyncMock(return_value=None), set_json=AsyncMock()
        )
        patcher = patch.object(poly, "get_redis", return_value=self.redis)
        patcher.start()
        self.addCleanup(patcher.stop)

    async def test_public_search_follows_bounded_pages_and_ignores_profiles(self):
        pages = []

        async def respond(request):
            pages.append(request.url.params["page"])
            self.assertEqual(request.method, "GET")
            self.assertEqual(request.url.host, "gamma-api.polymarket.com")
            self.assertEqual(request.url.params["search_profiles"], "false")
            self.assertNotIn("authorization", request.headers)
            return httpx.Response(200, json={**SOURCE, "pagination": {"hasMore": True}})

        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            items, limited = await self.service._search(client, "Nvidia", NOW)
        self.assertEqual(pages, ["1", "2"])
        self.assertTrue(limited)
        self.assertEqual(len(items), 8)

    async def test_invalid_payload_and_http_failure_fail_closed(self):
        for response in [httpx.Response(200, json={}), httpx.Response(429, json={})]:
            async with httpx.AsyncClient(
                transport=httpx.MockTransport(lambda request: response)
            ) as client:
                with self.assertRaises((ValueError, httpx.HTTPStatusError)):
                    await self.service._search(client, "Nvidia", NOW)

    async def test_cache_schedule_cold_failure_and_retry_backoff(self):
        with patch.object(self.service, "_collect", AsyncMock(side_effect=TimeoutError)) as collect:
            result = await self.service.get_snapshot(NOW)
            await self.service.get_snapshot(NOW + timedelta(minutes=4))
            collect.assert_awaited_once()
            self.assertEqual(result["status"], "unavailable")
            self.assertEqual(result["markets"], [])
            self.assertIsNone(result["fetched_at"])
            await self.service.get_snapshot(NOW + timedelta(minutes=5))
            self.assertEqual(collect.await_count, 2)

    async def test_collection_caps_concurrency_and_deduplicates_companies(self):
        active = peak = 0

        async def search(client, query, now):
            nonlocal active, peak
            active += 1
            peak = max(active, peak)
            await asyncio.sleep(0)
            active -= 1
            return poly.parse_events(SOURCE["events"], now), False

        with patch.object(self.service, "_search", side_effect=search):
            result = await self.service._collect(NOW, None)
        self.assertEqual(peak, 3)
        self.assertEqual(len(result["markets"]), 4)
        self.assertEqual(result["status"], "ready")

    async def test_partial_failure_preserves_failed_scope_with_its_original_times(self):
        previous = {"markets": poly.parse_events(SOURCE["events"], NOW)}

        async def search(client, query, now):
            if query == "Nvidia":
                raise httpx.ConnectError("offline")
            return [], False

        with patch.object(self.service, "_search", side_effect=search):
            result = await self.service._collect(NOW + timedelta(minutes=16), previous)
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["failed_symbols"], ["NVDA"])
        self.assertEqual(len(result["markets"]), 4)
        self.assertTrue(all(x["status"] == "stale" for x in result["markets"]))
        self.assertEqual(result["markets"][0]["fetched_at"], NOW.isoformat())

    async def test_successful_empty_query_clears_old_markets(self):
        with patch.object(self.service, "_search", AsyncMock(return_value=([], False))):
            result = await self.service._collect(
                NOW, {"markets": poly.parse_events(SOURCE["events"], NOW)}
            )
        self.assertEqual(result["status"], "ready")
        self.assertEqual(result["markets"], [])

    async def test_failure_preserves_stale_values_without_rewriting_original_collection_time(self):
        with patch.object(
            self.service,
            "_search",
            AsyncMock(return_value=(poly.parse_events(SOURCE["events"], NOW), False)),
        ):
            first = await self.service.get_snapshot(NOW)
        with patch.object(self.service, "_collect", AsyncMock(side_effect=TimeoutError)):
            stale = await self.service.get_snapshot(NOW + timedelta(minutes=16))
        self.assertEqual(stale["status"], "stale")
        self.assertEqual(stale["fetched_at"], first["fetched_at"])
        self.assertTrue(all(x["status"] == "stale" for x in stale["markets"]))

    async def test_cached_reads_do_not_refetch_and_filter_expired_markets(self):
        with patch.object(
            self.service,
            "_search",
            AsyncMock(return_value=(poly.parse_events(SOURCE["events"], NOW), False)),
        ):
            await self.service.get_snapshot(NOW)
        self.service._snapshot["markets"][0]["ends_at"] = (NOW + timedelta(minutes=1)).isoformat()
        with patch.object(self.service, "_collect", AsyncMock()) as collect:
            result = await self.service.get_snapshot(NOW + timedelta(minutes=2))
        collect.assert_not_awaited()
        self.assertEqual(len(result["markets"]), 3)

    async def test_lease_loser_does_not_fetch(self):
        self.redis.is_connected = True
        self.redis.acquire_lock = AsyncMock(return_value=False)
        with patch.object(self.service, "_collect", AsyncMock()) as collect:
            result = await self.service.get_snapshot(NOW)
        collect.assert_not_awaited()
        self.assertEqual(result["status"], "pending")


class RouteTests(unittest.TestCase):
    def test_authentication_and_no_store(self):
        spec = importlib.util.spec_from_file_location(
            "polymarket_route_under_test",
            Path(__file__).parents[1] / "app/api/routes/polymarket_tech.py",
        )
        route = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(route)
        from app.api.dependencies.auth import get_supabase

        app = FastAPI()
        app.include_router(route.router)
        app.dependency_overrides[get_supabase] = lambda: Mock()
        with (
            TestClient(app) as client,
            patch.object(
                poly.polymarket_tech_service,
                "get_snapshot",
                AsyncMock(return_value={"status": "ready", "markets": []}),
            ) as reader,
        ):
            self.assertEqual(client.get("/market/polymarket-tech").status_code, 401)
            reader.assert_not_awaited()
            app.dependency_overrides[route.get_current_user_id] = lambda: "test-user"
            response = client.get("/market/polymarket-tech")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["cache-control"], "private, no-store")
            self.assertEqual(response.json()["markets"], [])
