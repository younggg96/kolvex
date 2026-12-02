import copy
import json
from datetime import date, datetime, timezone
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routes import x_sentiment as routes
from app.core.supabase import get_supabase_service
from app.schemas.x_sentiment import validate_day
from app.services import x_daily_sentiment as service

TODAY = date(2026, 11, 21)
DAY = date(2026, 11, 20)
NOW = datetime(2026, 11, 21, 12, 0, tzinfo=timezone.utc)  # 04:00 PT on Nov 21


def post(post_id, author="alice", stance_text="NVDA looks strong", relevance="related", **extra):
    row = {
        "id": post_id,
        "author_username": author,
        "url": f"https://x.com/{author}/status/{post_id}",
        "published_at": "2026-11-20T18:00:00+00:00",
        "text": stance_text,
        "cashtags": ["NVDA"],
        "metrics": {"likes": 10, "replies": 2},
        "truncated": False,
        "ai_analysis": {
            "status": "complete",
            "stock_relevance": relevance,
            "summary_en": "summary",
            "summary_zh": "概括",
        },
    }
    row.update(extra)
    return row


def topic_result(source_ids=("101",), post_ids=("101", "102")):
    return {
        "topics": [
            {
                "id": "nvda-strength",
                "title": "英伟达走强",
                "summary": "多位作者认为英伟达走势强劲。",
                "stance": "bullish",
                "tickers": ["nvda", "$AMD", "not a ticker"],
                "post_ids": list(post_ids),
                "source_ids": list(source_ids),
            },
            {
                "id": "made-up",
                "title": "编造",
                "summary": "只引用不存在的帖子。",
                "stance": "bearish",
                "source_ids": ["999"],
            },
        ],
        "rumors": [{"text": "传闻并购", "status": "unverified", "source_ids": ["102", "999"]}],
        "limitations": ["周五盘后推文较少"],
    }


def built():
    posts = [post("101"), post("102", author="bob")]
    return service.build_day(
        DAY, posts, 3, {"101": "bullish", "102": "neutral"}, topic_result(), ["alice", "bob"], NOW
    )


# ---------- schema ----------


def test_built_day_validates_and_keeps_only_real_sources():
    day, errors = validate_day(built(), TODAY)
    assert errors == []
    assert day["sample"]["posts_scanned"] == 2
    assert day["sample"]["posts_by_account"] == {"alice": 1, "bob": 1}
    assert day["sentiment"]["all"]["bullish"] == 1
    assert [topic["id"] for topic in day["topics"]] == ["nvda-strength"]
    topic = day["topics"][0]
    assert topic["tickers"] == ["NVDA", "AMD"]
    assert topic["heat"] == {"posts": 2, "likes": 20}
    assert topic["sources"][0]["url"] == "https://x.com/alice/status/101"
    assert [source["post_id"] for source in day["rumors"][0]["sources"]] == ["102"]
    assert any("3 条与股票无关" in note for note in day["limitations"])
    assert "周五盘后推文较少" in day["limitations"]


def test_schema_rejects_non_x_or_mismatched_source_urls():
    for url in (
        "http://x.com/alice/status/101",
        "https://evil.com/alice/status/101",
        "https://x.com/alice/status/555",
    ):
        day = built()
        day["topics"][0]["sources"][0]["url"] = url
        assert validate_day(day, TODAY)[0] is None


def test_schema_rejects_counts_that_do_not_add_up_and_future_dates():
    day = built()
    day["sample"]["posts_scanned"] = 5
    assert validate_day(day, TODAY)[0] is None
    day = built()
    day["sample"]["posts_by_account"] = {"alice": 3}
    assert validate_day(day, TODAY)[0] is None
    assert validate_day(built(), date(2026, 11, 19))[0] is None


def test_schema_rejects_unknown_fields_such_as_a_score():
    day = built()
    day["sentiment"]["score"] = 42
    assert validate_day(day, TODAY)[0] is None


def test_unknown_like_count_makes_topic_likes_unknown():
    posts = [post("101"), post("102", metrics={"likes": None})]
    day = service.build_day(
        DAY, posts, 0, {"101": "bullish", "102": "bullish"}, topic_result(), ["alice"], NOW
    )
    assert day["topics"][0]["heat"]["likes"] is None


def test_no_traceable_topic_fails_the_day():
    with pytest.raises(service.DigestError, match="no_traceable_topics"):
        service.build_day(
            DAY,
            [post("101")],
            0,
            {"101": "bullish"},
            topic_result(source_ids=("999",), post_ids=()),
            ["alice"],
            NOW,
        )


# ---------- days ----------


def test_day_bounds_follow_pacific_daylight_changes():
    start, end = service.day_bounds(date(2026, 11, 1))  # DST ends: a 25-hour day
    assert start.isoformat() == "2026-11-01T07:00:00+00:00"
    assert end.isoformat() == "2026-11-02T08:00:00+00:00"


def test_settled_days_wait_for_late_posts_to_be_collected():
    early = datetime(2026, 11, 21, 9, 0, tzinfo=timezone.utc)  # 01:00 PT
    assert service.settled_days(early, 2) == [date(2026, 11, 19), date(2026, 11, 18)]
    assert service.settled_days(NOW, 1) == [date(2026, 11, 20)]


def test_split_posts_skips_truncated_and_counts_pending_and_missing():
    posts = [
        post("1"),
        post("2", relevance="low"),
        post("3", truncated=True, ai_analysis={"status": "pending"}),
        post("4", ai_analysis={"status": "pending"}),
        post("5", ai_analysis=None),
        post("6", ai_analysis={"status": "failed", "error": "invalid_model_response"}),
    ]
    related, unrelated, pending, missing, failed = service.split_posts(posts)
    assert [row["id"] for row in related] == ["1"]
    assert (unrelated, pending, missing, failed) == (1, 1, 1, 1)


def test_posts_the_model_could_not_analyse_are_left_out_and_noted():
    posts = [post("101"), post("102", author="bob")]
    day = service.build_day(
        DAY,
        posts,
        0,
        {"101": "bullish", "102": "neutral"},
        topic_result(),
        ["alice", "bob"],
        NOW,
        2,
    )
    assert "另有 2 条推文 AI 未能分析，未计入。" in day["limitations"]
    assert validate_day(day, TODAY)[1] == []


# ---------- model ----------


def model_reply(payload):
    response = Mock()
    response.raise_for_status.return_value = None
    response.json.return_value = {
        "choices": [{"finish_reason": "stop", "message": {"content": json.dumps(payload)}}]
    }
    return response


def test_classify_requires_every_post():
    client = Mock()
    client.post.return_value = model_reply({"posts": [{"id": "101", "stance": "bullish"}]})
    with pytest.raises(service.DigestError, match="incomplete_classification"):
        service.classify(client, [post("101"), post("102")])
    client.post.return_value = model_reply(
        {"posts": [{"id": 101, "stance": "bullish"}, {"id": "102", "stance": "fear_panic"}]}
    )
    assert service.classify(client, [post("101"), post("102")]) == {
        "101": "bullish",
        "102": "fear_panic",
    }


class FakeQuery:
    def __init__(self, db, table):
        self.db, self.table = db, table

    def __getattr__(self, name):
        if name in ("select", "gte", "lt", "order", "range", "in_", "eq", "limit", "is_"):
            return lambda *args, **kwargs: self
        raise AttributeError(name)

    def upsert(self, record, **kwargs):
        self.db.upserts.append(record)
        return self

    def update(self, values):
        self.db.updates.append((self.table, values))
        return self

    def execute(self):
        return SimpleNamespace(data=self.db.rows.get(self.table, []))


class FakeDb:
    def __init__(self, rows):
        self.rows, self.upserts, self.updates = rows, [], []

    def table(self, name):
        return FakeQuery(self, name)


def test_build_pending_days_writes_a_validated_day_once():
    db = FakeDb(
        {
            "x_daily_sentiment": [],
            "x_posts": [post("101"), post("102", author="bob")],
            "x_creators": [{"username": "alice"}, {"username": "bob"}],
        }
    )
    client = Mock()
    client.post.side_effect = [
        model_reply(
            {"posts": [{"id": "101", "stance": "bullish"}, {"id": "102", "stance": "neutral"}]}
        ),
        model_reply(topic_result()),
    ]
    service.LOOKBACK_DAYS, previous = 1, service.LOOKBACK_DAYS
    try:
        result = service.build_pending_days(db, "key", now=NOW, client=client)
    finally:
        service.LOOKBACK_DAYS = previous
    assert result["written"] == ["2026-11-20"]
    record = db.upserts[0]
    assert record["imported_by"] is None
    assert record["sample"]["posts_scanned"] == 2
    assert "schema_version" not in record


def test_build_pending_days_skips_saved_days_and_pending_analysis():
    saved = FakeDb({"x_daily_sentiment": [{"date_pt": "2026-11-20"}]})
    client = Mock()
    result = service.build_pending_days(saved, "key", now=NOW, client=client)
    client.post.assert_not_called()
    assert "2026-11-20" not in result["skipped"]

    pending = FakeDb(
        {"x_daily_sentiment": [], "x_posts": [post("1", ai_analysis={"status": "pending"})]}
    )
    result = service.build_pending_days(pending, "key", now=NOW, client=client)
    assert result["skipped"]["2026-11-20"] == "analysis_pending"
    assert pending.upserts == []


def test_build_pending_days_needs_a_key_only_when_there_is_work():
    db = FakeDb({"x_daily_sentiment": []})
    assert service.build_pending_days(db, None, now=NOW)["error"] == "deepseek_key_missing"


# ---------- routes ----------


def client_for(rows):
    app = FastAPI()
    app.include_router(routes.router)
    db = FakeDb({"x_daily_sentiment": rows})
    app.dependency_overrides[get_supabase_service] = lambda: db
    return TestClient(app)


def test_public_reads_share_the_xiaohongshu_trend_shape():
    day, _ = validate_day(built(), TODAY)
    row = {key: copy.deepcopy(day[key]) for key in service.RECORD_KEYS}
    response = client_for([row]).get("/x-sentiment/days")
    assert response.status_code == 200
    summary = response.json()["days"][0]
    assert summary["posts_scanned"] == 2
    assert summary["classified_by"] == "text"
    assert summary["sentiment"]["latest"] is None
    assert client_for([row]).get("/x-sentiment/days/2026-11-20").json()["topics"]


def test_day_read_errors():
    assert client_for([]).get("/x-sentiment/days/2026-11-20").status_code == 404
    assert client_for([]).get("/x-sentiment/days/2026-13-40").status_code == 422


# ---------- backfill ----------


def test_backfill_dates_cover_the_range_newest_first():
    assert service.backfill_dates(date(2026, 11, 18), date(2026, 11, 20), NOW) == [
        date(2026, 11, 20),
        date(2026, 11, 19),
        date(2026, 11, 18),
    ]
    # --to defaults to the newest finished day.
    assert service.backfill_dates(date(2026, 11, 20), None, NOW) == [date(2026, 11, 20)]


def test_backfill_dates_reject_unfinished_reversed_or_long_ranges():
    with pytest.raises(ValueError, match="finished"):
        service.backfill_dates(date(2026, 11, 20), date(2026, 11, 21), NOW)
    with pytest.raises(ValueError, match="after"):
        service.backfill_dates(date(2026, 11, 20), date(2026, 11, 19), NOW)
    with pytest.raises(ValueError, match="At most"):
        service.backfill_dates(date(2026, 1, 1), date(2026, 11, 20), NOW)


def test_days_with_never_analysed_posts_are_not_summarised():
    db = FakeDb({"x_daily_sentiment": [], "x_posts": [post("1"), post("2", ai_analysis=None)]})
    result = service.build_days(db, "key", [DAY], now=NOW, client=Mock())
    assert result["skipped"] == {"2026-11-20": "analysis_missing"}
    assert db.upserts == []


def test_queue_unanalyzed_marks_the_day_pending():
    db = FakeDb({"x_posts": [{"id": "1"}, {"id": "2"}]})
    assert service.queue_unanalyzed(db, DAY) == 2
    assert db.updates == [("x_posts", {"ai_analysis": {"status": "pending"}})]


def test_overwrite_rebuilds_saved_days():
    db = FakeDb(
        {
            "x_daily_sentiment": [{"date_pt": "2026-11-20"}],
            "x_posts": [post("101"), post("102", author="bob")],
            "x_creators": [{"username": "alice"}, {"username": "bob"}],
        }
    )
    client = Mock()
    assert service.build_days(db, "key", [DAY], now=NOW, client=client)["written"] == []
    client.post.side_effect = [
        model_reply(
            {"posts": [{"id": "101", "stance": "bullish"}, {"id": "102", "stance": "neutral"}]}
        ),
        model_reply(topic_result()),
    ]
    progress = []
    result = service.build_days(
        db, "key", [DAY], overwrite=True, now=NOW, client=client, on_day=progress.append
    )
    assert result["written"] == ["2026-11-20"]
    # Once with the work ahead, then after each day.
    assert [(update["todo"], update["written"]) for update in progress] == [
        (1, []),
        (1, ["2026-11-20"]),
    ]
