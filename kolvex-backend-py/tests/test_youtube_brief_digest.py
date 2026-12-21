import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import Mock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routes import youtube_opinions as routes
from app.core.public_read_cache import PublicReadCacheMiddleware
from app.core.supabase import get_supabase_service
from app.services import youtube_brief_digest as digest
from app.services import youtube_topic_views as topics

END = datetime(2026, 12, 21, 13, 30, tzinfo=timezone.utc)
START = END - digest.WINDOW


def iso(value):
    return value.isoformat().replace("+00:00", "Z")


def stock(ticker, channel, hours_before, sentiment="bullish", video=None, row_id=None):
    published = END - timedelta(hours=hours_before)
    return {
        "id": row_id or f"{ticker}-{channel}-{hours_before}",
        "ticker": ticker,
        "company_name": f"{ticker} Inc.",
        "channel_id": channel,
        "channel_title": f"stored {channel}",
        "video_id": video or f"v-{channel}-{hours_before}",
        "video_published_at": iso(published),
        "sentiment": sentiment,
        "summary": f"{channel} on {ticker}",
    }


def topic(key, channel, hours_before, impact="neutral"):
    published = END - timedelta(hours=hours_before)
    return {
        "id": f"{key}-{channel}-{hours_before}",
        "topic_key": key,
        "channel_id": channel,
        "video_id": f"v-{channel}-{hours_before}",
        "video_published_at": iso(published),
        "opinion_date": published.date().isoformat(),
        "position": 0,
        "market_impact": impact,
        "claim": f"{channel} on {key}",
    }


class WindowEndTests(unittest.TestCase):
    NOW = datetime(2026, 12, 21, 15, 7, 42, 123, tzinfo=timezone.utc)

    def test_defaults_to_now_and_floors_to_the_minute(self):
        self.assertEqual(
            digest.window_end(None, self.NOW), datetime(2026, 12, 21, 15, 7, tzinfo=timezone.utc)
        )

    def test_future_end_is_capped_at_now(self):
        later = self.NOW + timedelta(hours=3)
        self.assertEqual(
            digest.window_end(later, self.NOW), datetime(2026, 12, 21, 15, 7, tzinfo=timezone.utc)
        )

    def test_past_end_is_kept_and_floored(self):
        past = datetime(2026, 3, 9, 12, 30, 59, tzinfo=timezone.utc)
        self.assertEqual(
            digest.window_end(past, self.NOW), datetime(2026, 3, 9, 12, 30, tzinfo=timezone.utc)
        )

    def test_naive_and_too_old_ends_are_rejected(self):
        with self.assertRaises(digest.InvalidUntil):
            digest.window_end(datetime(2026, 12, 21, 8, 30), self.NOW)
        with self.assertRaises(digest.InvalidUntil):
            digest.window_end(self.NOW - digest.MAX_LOOKBACK - timedelta(minutes=1), self.NOW)


class TopStocksTests(unittest.TestCase):
    def top(self, rows):
        return digest.top_stocks(rows, START, END)

    def test_needs_two_creators_and_skips_video_level_rows(self):
        rows = [
            stock("NVDA", "A", 1),
            stock("NVDA", "A", 2),
            stock("AAPL", "A", 1),
            stock("AAPL", "B", 2),
            stock("", "A", 1),
            stock("", "B", 1),
        ]
        self.assertEqual([s["ticker"] for s in self.top(rows)], ["AAPL"])

    def test_one_vote_per_creator_from_their_newest_opinion(self):
        rows = [
            stock("NVDA", "A", 20, "bullish"),
            stock("NVDA", "A", 2, "bearish"),
            stock("NVDA", "B", 3, "mixed"),
            stock("NVDA", "C", 4, "bullish"),
        ]
        [nvda] = self.top(rows)
        self.assertEqual(nvda["creators"], 3)
        self.assertEqual(nvda["opinions"], 4)
        self.assertEqual(nvda["distribution"], {"bullish": 1, "bearish": 1, "neutral": 1})
        self.assertEqual(nvda["latest"]["summary"], "A on NVDA")
        self.assertEqual(nvda["latest"]["sentiment"], "bearish")

    def test_only_the_window_counts(self):
        rows = [
            stock("TSLA", "A", 1),
            stock("TSLA", "B", 25),  # before the window
            stock("TSLA", "C", 0),  # at the window end, excluded
        ]
        self.assertEqual(self.top(rows), [])

    def test_ranks_by_creators_then_opinions_then_ticker_and_keeps_five(self):
        rows = [stock("MSFT", c, 1) for c in "ABC"]
        rows += [stock("AMD", c, 1) for c in "AB"] + [stock("AMD", "A", 2)]
        rows += [stock(t, c, 1) for t in ("ZM", "BA", "CAT", "DE") for c in "AB"]
        ranked = [s["ticker"] for s in self.top(rows)]
        self.assertEqual(ranked, ["MSFT", "AMD", "BA", "CAT", "DE"])

    def test_coverage_counts_creators_and_videos_including_video_level_rows(self):
        rows = [
            stock("NVDA", "A", 1, video="v1"),
            stock("", "B", 2, video="v2"),
            stock("NVDA", "C", 30),
        ]
        self.assertEqual(digest.coverage(rows, START, END), {"creators": 2, "videos": 2})


class StockReadTests(unittest.TestCase):
    def setUp(self):
        self.db = Mock()
        self.query = self.db.table.return_value.select.return_value.gte.return_value.lt.return_value
        self.execute = self.query.order.return_value.range.return_value.execute

    def test_reads_every_page_in_utc(self):
        self.execute.side_effect = [
            Mock(data=[{"id": i} for i in range(n)]) for n in (digest.PAGE_SIZE, 2)
        ]
        rows = digest.stock_rows_between(self.db, START, END)
        self.assertEqual(len(rows), digest.PAGE_SIZE + 2)
        self.db.table.assert_called_with("youtube_stock_opinions")
        self.db.table.return_value.select.return_value.gte.assert_called_with(
            "video_published_at", "2026-12-20T13:30:00Z"
        )

    def test_too_many_rows_fail(self):
        self.execute.return_value = Mock(data=[{"id": i} for i in range(digest.PAGE_SIZE)])
        with patch.object(digest, "MAX_PAGES", 2), self.assertRaises(topics.IncompleteRead):
            digest.stock_rows_between(self.db, START, END)


class RouteTests(unittest.TestCase):
    def setUp(self):
        self.service = Mock()
        self.service.list_creators.return_value = [
            {
                "channel_id": "A",
                "channel_title": "老A",
                "channel_avatar_url": "https://a.example/a.png",
            }
        ]
        app = FastAPI()
        app.include_router(routes.router)
        app.dependency_overrides[get_supabase_service] = lambda: Mock()
        app.dependency_overrides[routes.get_service] = lambda: self.service
        self.client = TestClient(app)

    def get(self, until=END, stock_rows=(), topic_rows=(), topic_error=None, since="2026-12-01"):
        topic_read = (
            {"side_effect": topic_error} if topic_error else {"return_value": list(topic_rows)}
        )
        with (
            patch.object(
                digest, "stock_rows_between", return_value=list(stock_rows)
            ) as read_stocks,
            patch.object(
                topics.YouTubeTopicViewStore, "rows_published_between", **topic_read
            ) as read_topics,
            patch.object(topics.YouTubeTopicViewStore, "first_opinion_date", return_value=since),
        ):
            params = {"until": iso(until)} if until else {}
            response = self.client.get("/youtube-opinions/digest", params=params)
        return response, read_stocks, read_topics

    def test_window_ends_at_until_and_names_creators(self):
        response, read_stocks, read_topics = self.get(
            stock_rows=[stock("NVDA", "A", 1), stock("NVDA", "B", 2, "bearish")],
            topic_rows=[topic("fed_policy", "A", 1, "positive"), topic("fed_policy", "B", 3)],
        )
        body = response.json()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            body["range"], {"from": "2026-12-20T13:30:00Z", "to": "2026-12-21T13:30:00Z"}
        )
        self.assertEqual(read_stocks.call_args.args[1:], (START, END))
        self.assertEqual(read_topics.call_args.args, (START - digest.WINDOW, END))
        self.assertEqual(body["topics"][0]["topic_key"], "fed_policy")
        self.assertEqual(body["topics"][0]["latest"]["channel_title"], "老A")
        [nvda] = body["stocks"]
        self.assertEqual(nvda["latest"]["channel_title"], "老A")
        self.assertEqual(nvda["latest"]["channel_avatar_url"], "https://a.example/a.png")
        self.assertEqual(
            body["coverage"], {"creators": 2, "videos": 2, "topics_since": "2026-12-01"}
        )

    def test_stored_title_is_used_for_creators_not_in_the_list(self):
        response, *_ = self.get(stock_rows=[stock("NVDA", "B", 1), stock("NVDA", "C", 2)])
        self.assertEqual(response.json()["stocks"][0]["latest"]["channel_title"], "stored B")

    def test_at_most_three_topics(self):
        keys = ["fed_policy", "inflation", "labor", "growth"]
        rows = [topic(k, c, 1) for k in keys for c in "AB"]
        response, *_ = self.get(topic_rows=rows)
        self.assertEqual(len(response.json()["topics"]), 3)

    def test_missing_topic_table_keeps_the_stocks(self):
        response, *_ = self.get(
            stock_rows=[stock("NVDA", "A", 1), stock("NVDA", "B", 2)],
            topic_error=RuntimeError("PGRST205"),
        )
        body = response.json()
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(body["topics"])
        self.assertIsNone(body["coverage"]["topics_since"])
        self.assertEqual(body["stocks"][0]["ticker"], "NVDA")

    def test_partial_topic_read_fails_the_request(self):
        response, *_ = self.get(topic_error=topics.IncompleteRead("too many"))
        self.assertEqual(
            (response.status_code, response.json()["detail"]), (503, "topics_incomplete")
        )

    def test_partial_stock_read_and_bad_until(self):
        with patch.object(digest, "stock_rows_between", side_effect=topics.IncompleteRead("x")):
            response = self.client.get("/youtube-opinions/digest", params={"until": iso(END)})
        self.assertEqual(
            (response.status_code, response.json()["detail"]), (503, "digest_incomplete")
        )
        for until in ("2026-12-21T08:30:00", "2020-01-01T00:00:00Z", "soon"):
            with self.subTest(until=until):
                response = self.client.get("/youtube-opinions/digest", params={"until": until})
                self.assertEqual(response.status_code, 422)

    def test_future_until_is_capped_at_now(self):
        before = datetime.now(timezone.utc)
        response, read_stocks, _ = self.get(until=before + timedelta(days=2))
        end = read_stocks.call_args.args[2]
        self.assertEqual(response.status_code, 200)
        self.assertLessEqual(end, datetime.now(timezone.utc))
        self.assertGreaterEqual(end, before.replace(second=0, microsecond=0))


class CacheRuleTests(unittest.TestCase):
    def test_digest_is_a_cached_public_read(self):
        rules = [(pattern, ttl) for pattern, _, ttl in PublicReadCacheMiddleware.PUBLIC]
        matches = [
            ttl for pattern, ttl in rules if pattern.match("/api/v1/youtube-opinions/digest")
        ]
        self.assertEqual(matches, [60])
        self.assertFalse(any(p.match("/api/v1/youtube-opinions/digest/x") for p, _ in rules))


if __name__ == "__main__":
    unittest.main()
