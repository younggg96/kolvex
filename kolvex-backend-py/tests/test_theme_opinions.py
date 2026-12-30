import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import Mock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routes import youtube_opinions as routes
from app.core.public_read_cache import PublicReadCacheMiddleware
from app.core.supabase import get_supabase_service
from app.services import theme_opinions
from app.services import youtube_brief_digest as digest
from app.services import youtube_topic_views as topics
from app.services.market_themes import THEMES

END = datetime(2026, 12, 30, 15, 0, tzinfo=timezone.utc)
START = END - theme_opinions.WINDOW


def row(ticker, channel, days_before, sentiment="bullish"):
    return {
        "id": f"{ticker}-{channel}-{days_before}",
        "ticker": ticker,
        "company_name": ticker,
        "channel_id": channel,
        "channel_title": f"stored {channel}",
        "video_id": f"v-{channel}-{days_before}",
        "video_published_at": digest.iso(END - timedelta(days=days_before)),
        "sentiment": sentiment,
        "summary": f"{channel} on {ticker}",
    }


def summarize(key, rows):
    return theme_opinions.summarize(theme_opinions.find_theme(key), rows, START, END)


class SummarizeTests(unittest.TestCase):
    def test_counts_each_creators_newest_view_per_stock(self):
        body = summarize(
            "ai-chips",
            [
                row("AMD", "A", 1, "bearish"),
                row("NVDA", "A", 9, "bearish"),
                row("NVDA", "A", 2),
                row("NVDA", "B", 1, "mixed"),
                row("NVDA", "C", 31),
                row("KO", "D", 1),
            ],
        )
        self.assertEqual(body["creators"], 2)
        nvda, amd = body["stocks"]
        self.assertEqual((nvda["ticker"], nvda["creators"], nvda["opinions"]), ("NVDA", 2, 3))
        self.assertEqual(nvda["distribution"], {"bullish": 1, "bearish": 0, "neutral": 1})
        self.assertEqual([view["id"] for view in nvda["views"]], ["NVDA-B-1", "NVDA-A-2"])
        # One creator is enough here, and A's call on AMD stays apart from the one on NVDA.
        self.assertEqual(amd["distribution"], {"bullish": 0, "bearish": 1, "neutral": 0})

    def test_other_tickers_of_the_same_company_count_once_per_creator(self):
        [stock] = summarize(
            "mega-cap-tech", [row("GOOG", "A", 1, "bearish"), row("GOOGL", "A", 3)]
        )["stocks"]
        self.assertEqual((stock["ticker"], stock["creators"], stock["opinions"]), ("GOOGL", 1, 2))
        self.assertEqual(stock["distribution"]["bearish"], 1)

    def test_aliases_point_at_theme_stocks_and_are_not_members(self):
        members = {symbol for theme in THEMES for symbol in theme.symbols}
        self.assertLessEqual(set(theme_opinions.ALIASES.values()), members)
        self.assertFalse(set(theme_opinions.ALIASES) & members)

    def test_undiscussed_theme_is_empty(self):
        body = summarize("copper", [])
        self.assertEqual((body["creators"], body["stocks"]), (0, []))


class RouteTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(routes.router)
        service = Mock()
        service.list_creators.return_value = [
            {"channel_id": "A", "channel_title": "老A", "channel_avatar_url": "https://a.example/a"}
        ]
        app.dependency_overrides[get_supabase_service] = lambda: Mock()
        app.dependency_overrides[routes.get_service] = lambda: service
        self.client = TestClient(app)

    def get(self, key, **read):
        with patch.object(digest, "stock_rows_between", **read) as reader:
            return self.client.get(f"/youtube-opinions/themes/{key}"), reader

    def test_reads_only_the_themes_tickers_and_names_creators(self):
        now = datetime.now(timezone.utc)
        recent = [
            {**row("GOOG", channel, 1), "video_published_at": digest.iso(now - timedelta(days=1))}
            for channel in "AB"
        ]
        response, reader = self.get("mega-cap-tech", return_value=recent)
        self.assertEqual(response.status_code, 200)
        tickers = reader.call_args.args[3]
        self.assertIn("GOOGL", tickers)
        self.assertIn("GOOG", tickers)
        self.assertNotIn("ANTH", tickers)
        views = {view["channel_id"]: view for view in response.json()["stocks"][0]["views"]}
        self.assertEqual(views["A"]["channel_title"], "老A")
        self.assertEqual(views["A"]["channel_avatar_url"], "https://a.example/a")
        self.assertEqual(views["B"]["channel_title"], "stored B")
        self.assertIsNone(views["B"]["channel_avatar_url"])

    def test_unknown_theme_and_failed_reads_are_errors(self):
        response, reader = self.get("nope", return_value=[])
        self.assertEqual((response.status_code, response.json()["detail"]), (404, "unknown_theme"))
        reader.assert_not_called()
        response, _ = self.get("copper", side_effect=topics.IncompleteRead("x"))
        self.assertEqual(response.status_code, 503)
        response, _ = self.get("copper", side_effect=RuntimeError("secret detail"))
        self.assertEqual((response.status_code, response.json()["detail"]), (500, "theme_failed"))

    def test_every_theme_is_a_cached_public_read(self):
        for theme in THEMES:
            path = f"/api/v1/youtube-opinions/themes/{theme.key}"
            self.assertEqual(
                [ttl for rule, _, ttl in PublicReadCacheMiddleware.PUBLIC if rule.fullmatch(path)],
                [60],
            )


class ReadTests(unittest.TestCase):
    def test_ticker_filter_is_sent_only_when_given(self):
        for tickers, called in ((["NVDA"], True), (None, False)):
            client = Mock()
            query = client.table.return_value.select.return_value
            query.in_.return_value = query
            chain = query.gte.return_value.lt.return_value.order.return_value.range.return_value
            chain.execute.return_value.data = [row("NVDA", "A", 1)]
            self.assertEqual(len(digest.stock_rows_between(client, START, END, tickers)), 1)
            self.assertEqual(query.in_.called, called)


if __name__ == "__main__":
    unittest.main()
