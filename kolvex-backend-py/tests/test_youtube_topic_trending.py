import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import Mock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routes import youtube_opinions as routes
from app.core.supabase import get_supabase_service
from app.services import youtube_topic_views as topics

NOW = datetime(2026, 12, 21, 15, 0, tzinfo=timezone.utc)


def row(topic, channel, hours_ago, impact="neutral", video=None, position=0, claim=None):
    published = NOW - timedelta(hours=hours_ago)
    return {
        "id": f"{topic}-{channel}-{hours_ago}-{position}",
        "topic_key": topic,
        "channel_id": channel,
        "video_id": video or f"v-{channel}-{hours_ago}",
        "video_published_at": published.isoformat().replace("+00:00", "Z"),
        "opinion_date": published.date().isoformat(),
        "position": position,
        "market_impact": impact,
        "claim": claim or f"{channel} on {topic}",
    }


class TrendingTests(unittest.TestCase):
    def trending(self, rows, window="7d"):
        return topics.trending_topics(rows, window, NOW)

    def test_counts_distinct_creators_not_videos(self):
        rows = [row("fed_policy", "A", h) for h in (1, 5, 30)] + [row("fed_policy", "B", 2)]
        [topic] = self.trending(rows)["topics"]
        self.assertEqual(topic["creators"], 2)
        self.assertEqual(self.trending(rows)["coverage"], {"creators": 2, "videos": 4})

    def test_one_creator_is_not_trending_and_other_is_never_ranked(self):
        rows = [row("inflation", "A", 1)] + [row("other", c, 1) for c in "ABC"]
        self.assertEqual(self.trending(rows)["topics"], [])

    def test_one_vote_per_creator_from_their_newest_view(self):
        rows = [
            row("fed_policy", "A", 50, "positive"),
            row("fed_policy", "A", 3, "negative"),
            row("fed_policy", "B", 4, "mixed"),
        ]
        [topic] = self.trending(rows)["topics"]
        self.assertEqual(topic["impact"], {"positive": 0, "negative": 1, "neutral": 0, "mixed": 1})
        self.assertEqual(topic["latest"]["claim"], "A on fed_policy")

    def test_same_video_keeps_the_view_the_creator_stressed_most(self):
        rows = [
            row("fed_policy", "A", 3, "positive", video="v", position=2),
            row("fed_policy", "A", 3, "negative", video="v", position=0),
            row("fed_policy", "B", 4),
        ]
        [topic] = self.trending(rows)["topics"]
        self.assertEqual(topic["impact"]["negative"], 1)
        self.assertEqual(topic["impact"]["positive"], 0)

    def test_compares_with_the_equally_long_period_before(self):
        rows = [
            row("fed_policy", "A", 1),
            row("fed_policy", "B", 1),
            row("fed_policy", "C", 1),
            row("fed_policy", "A", 24 * 8),  # previous 7 days
            row("fed_policy", "Z", 24 * 15),  # before the comparison period
            row("inflation", "A", 2),
            row("inflation", "B", 2),
        ]
        ranked = self.trending(rows)["topics"]
        self.assertEqual([t["topic_key"] for t in ranked], ["fed_policy", "inflation"])
        self.assertEqual(ranked[0]["previous_creators"], 1)
        self.assertEqual(ranked[1]["previous_creators"], 0)

    def test_ties_break_on_rise_then_vocabulary_order(self):
        rows = [row(t, c, 1) for t in ("crypto", "inflation", "labor") for c in "AB"]
        rows += [row("labor", "C", 24 * 8)]  # labor was discussed before: smaller rise
        ranked = [t["topic_key"] for t in self.trending(rows)["topics"]]
        self.assertEqual(ranked, ["inflation", "crypto", "labor"])

    def test_window_lengths_and_ranges(self):
        rows = [row("fed_policy", c, 30) for c in "AB"]
        self.assertEqual(self.trending(rows, "1d")["topics"], [])
        day = self.trending(rows, "1d")
        self.assertEqual(
            day["range"], {"from": "2026-12-20T15:00:00Z", "to": "2026-12-21T15:00:00Z"}
        )
        self.assertEqual(day["topics"], [])
        self.assertEqual(len(self.trending(rows, "7d")["topics"]), 1)

    def test_at_most_ten_topics(self):
        keys = [k for k in topics.TOPIC_KEYS if k != "other"]
        rows = [row(k, c, 1) for k in keys for c in "AB"]
        self.assertEqual(len(self.trending(rows)["topics"]), topics.MAX_TRENDING)

    def test_topic_creator_views_are_newest_first_one_per_creator(self):
        rows = [row("fed_policy", "A", 10), row("fed_policy", "A", 2), row("fed_policy", "B", 5)]
        views = topics.topic_creator_views(rows)
        self.assertEqual(
            [(v["channel_id"], v["video_id"]) for v in views], [("A", "v-A-2"), ("B", "v-B-5")]
        )


class PagedReadTests(unittest.TestCase):
    def setUp(self):
        self.db = Mock()
        self.query = self.db.table.return_value.select.return_value.gte.return_value.lt.return_value
        self.store = topics.YouTubeTopicViewStore(self.db)

    def pages(self, *sizes):
        return [Mock(data=[{"id": i} for i in range(size)]) for size in sizes]

    def test_reads_every_page(self):
        execute = self.query.order.return_value.range.return_value.execute
        execute.side_effect = self.pages(topics.PAGE_SIZE, topics.PAGE_SIZE, 3)
        rows = self.store.rows_published_between(NOW - timedelta(days=14), NOW)
        self.assertEqual(len(rows), 2 * topics.PAGE_SIZE + 3)
        ranges = [c.args for c in self.query.order.return_value.range.call_args_list]
        self.assertEqual(ranges, [(0, 999), (1000, 1999), (2000, 2999)])

    def test_too_many_rows_fail_instead_of_counting_part(self):
        execute = self.query.order.return_value.range.return_value.execute
        execute.return_value = Mock(data=[{"id": i} for i in range(topics.PAGE_SIZE)])
        with patch.object(topics, "MAX_PAGES", 2), self.assertRaises(topics.IncompleteRead):
            self.store.rows_published_between(NOW - timedelta(days=14), NOW)

    def test_filters_by_topic(self):
        filtered = self.query.eq.return_value
        filtered.order.return_value.range.return_value.execute.return_value = Mock(data=[])
        self.store.rows_published_between(NOW - timedelta(days=7), NOW, topic_key="inflation")
        self.query.eq.assert_called_once_with("topic_key", "inflation")


class RouteTests(unittest.TestCase):
    def setUp(self):
        self.service = Mock()
        self.service.list_creators.return_value = [
            {
                "channel_id": "A",
                "channel_title": "老A",
                "channel_avatar_url": None,
                "subscriber_count": 311000,
            }
        ]
        app = FastAPI()
        app.include_router(routes.router)
        app.dependency_overrides[get_supabase_service] = lambda: Mock()
        app.dependency_overrides[routes.get_service] = lambda: self.service
        self.client = TestClient(app)

    def test_trending_names_creators_and_reports_since(self):
        rows = [row("fed_policy", "A", 1), row("fed_policy", "B", 2)]
        with (
            patch.object(
                topics.YouTubeTopicViewStore, "rows_published_between", return_value=rows
            ) as read,
            patch.object(
                topics.YouTubeTopicViewStore, "first_opinion_date", return_value="2026-12-22"
            ),
        ):
            body = self.client.get("/youtube-opinions/topics/trending?window=1d").json()
        start, end = read.call_args.args
        self.assertEqual(end - start, timedelta(days=2))
        self.assertEqual(body["coverage"]["since"], "2026-12-22")
        self.assertEqual(body["topics"][0]["latest"]["channel_title"], "老A")
        self.assertEqual(body["topics"][0]["label"]["en"], "Fed policy")

    def test_unknown_window_and_topic_are_rejected(self):
        self.assertEqual(
            self.client.get("/youtube-opinions/topics/trending?window=2d").status_code, 422
        )
        self.assertEqual(self.client.get("/youtube-opinions/topics/nope/views").status_code, 404)

    def test_missing_table_and_partial_reads_are_503(self):
        for error, code in (
            (RuntimeError("PGRST205"), "topics_unavailable"),
            (topics.IncompleteRead("too many"), "topics_incomplete"),
        ):
            with (
                self.subTest(code=code),
                patch.object(
                    topics.YouTubeTopicViewStore, "rows_published_between", side_effect=error
                ),
            ):
                response = self.client.get("/youtube-opinions/topics/trending")
                self.assertEqual((response.status_code, response.json()["detail"]), (503, code))

    def test_topic_views_are_named_one_per_creator(self):
        rows = [row("inflation", "A", 3), row("inflation", "A", 1), row("inflation", "B", 2)]
        with patch.object(
            topics.YouTubeTopicViewStore, "rows_published_between", return_value=rows
        ) as read:
            body = self.client.get("/youtube-opinions/topics/inflation/views?window=30d").json()
        self.assertEqual(read.call_args.args[3], "inflation")
        self.assertEqual([v["channel_id"] for v in body["views"]], ["A", "B"])
        self.assertEqual(body["views"][0]["channel_title"], "老A")
        self.assertIsNone(body["views"][1]["channel_title"])


if __name__ == "__main__":
    unittest.main()
