import json
import sys
from datetime import date, datetime
from pathlib import Path
from unittest.mock import MagicMock

import httpx
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

import digest  # noqa: E402
import stocks  # noqa: E402

CAPTURED = datetime.fromisoformat("2026-12-14T05:30:00+00:00")  # 13:30 Beijing
MONDAY = date(2026, 12, 14)


def post(note_id, title="", author=None, day="2026-12-10", body=None):
    return {
        "note_id": note_id,
        "url": f"https://www.xiaohongshu.com/explore/{note_id}",
        "title": title,
        "author": author or note_id,
        "day": day,
        "body": body,
    }


def client_for(content):
    choice = {"finish_reason": "stop", "message": {"content": json.dumps(content)}}
    return httpx.Client(
        transport=httpx.MockTransport(lambda _: httpx.Response(200, json={"choices": [choice]}))
    )


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("3小时前", "2026-12-14"),
        ("昨天 23:10 广东", "2026-12-13"),
        ("2天前", "2026-12-12"),
        ("12-08", "2026-12-08"),
        ("12-30", "2025-12-30"),
        ("2025-6-1", "2025-06-01"),
        ("02-30", None),
        (None, None),
    ],
)
def test_published_day(raw, expected):
    day = stocks.published_day(raw, CAPTURED)
    assert (day.isoformat() if day else None) == expected


def test_load_posts_merges_runs_and_keeps_only_the_week(tmp_path):
    def card(note_id, raw):
        return {"note_id": note_id, "url": "u", "title": note_id, "published_raw": raw}

    run = {
        "captured_at": CAPTURED.isoformat(),
        "posts": [card("a", "2天前"), card("today", "1小时前"), card("odd", "某天")],
        "stock_posts": [card("a", "2天前"), card("b", "3天前")],
        "stock_deep_reads": [{"note_id": "b", "body": "正文"}],
    }
    for name in ("run-1", "run-2"):
        (tmp_path / name).mkdir()
        (tmp_path / name / "raw.json").write_text(json.dumps(run))
    posts, undated = stocks.load_posts(tmp_path, date(2026, 12, 7), date(2026, 12, 13))
    assert {item["note_id"]: item["body"] for item in posts} == {"a": None, "b": "正文"}
    assert undated == 1


def test_label_drops_invented_stocks_funds_and_merges_share_classes():
    def stock(ticker, mention, leaning="bullish"):
        return {"ticker": ticker, "mention": mention, "leaning": leaning}

    reply = {
        "posts": [
            {
                "id": "1",
                "stocks": [
                    stock("goog", "谷歌"),
                    stock("BRK.A", "伯克希尔"),
                    stock("NVDA", "英伟达"),  # not in the post
                    stock("QQQ", "纳指"),
                    stock("TSLA", "特斯拉"),
                    stock("TSLA", "tsla", "bearish"),
                ],
            }
        ]
    }
    posts = [post("a", "加仓谷歌和纳指", body="特斯拉 TSLA 再看看，伯克希尔拿着")]
    assert stocks.label(client_for(reply), posts) == {
        "a": {"GOOGL": "bullish", "BRK-B": "bullish", "TSLA": "neutral"}
    }
    with pytest.raises(digest.DigestError, match="incomplete_stock_labels"):
        stocks.label(client_for({"posts": []}), posts)


def test_rank_counts_authors_once_and_needs_three():
    posts = [post(f"n{n}") for n in range(3)]
    posts += [post(f"spam{n}", author="same") for n in range(5)]
    posts += [post("old", author="flip", day="2026-12-08"), post("new", author="flip")]
    labels = {f"n{n}": {"NVDA": "bullish", "ORCL": "bearish", "MU": "neutral"} for n in range(3)}
    labels |= {f"spam{n}": {"IONQ": "bullish"} for n in range(5)}
    labels |= {"old": {"NVDA": "bullish"}, "new": {"NVDA": "bearish"}}
    ranking = stocks.rank(posts, labels)
    assert [(r["ticker"], r["bullish"], r["bearish"]) for r in ranking["bullish"]] == [
        ("NVDA", 3, 1)
    ]
    assert [r["ticker"] for r in ranking["bearish"]] == ["ORCL"]
    assert len(ranking["bearish"][0]["sources"]) == 3


def test_changes_use_the_close_before_the_week_and_keep_gaps_empty():
    index = pd.to_datetime(["2026-12-10", "2026-12-11", "2026-12-14", "2026-12-18"])
    closes = pd.DataFrame(
        {"BRK-B": [1.0, 100.0, 90.0, 103.0], "X": [1.0, 1.0, 1.0, float("nan")]}, index=index
    )
    symbols = {"BRK.B": "BRK-B", "X": "X", "GONE": "GONE"}
    changes, base, last = stocks.changes_from_closes(closes, symbols, MONDAY)
    assert changes == {"BRK.B": 3.0, "X": None, "GONE": None}
    assert (base, last) == ("2026-12-11", "2026-12-18")
    assert stocks.average([1.0, None]) is None
    assert stocks.average([1.0, 2.0]) == 1.5


def test_an_open_session_is_not_a_close():
    at = datetime.fromisoformat
    assert stocks.closed_before(at("2026-12-18T15:00:00-05:00")) == date(2026, 12, 18)
    assert stocks.closed_before(at("2026-12-18T17:00:00-05:00")) == date(2026, 12, 19)


def test_save_run_stores_one_row_per_post_and_stock():
    raw = {
        "captured_at": CAPTURED.isoformat(),  # Dec 13 in Pacific time
        "posts": [
            {"note_id": "a", "url": "u", "title": "加仓谷歌", "published_raw": "2天前"},
            {"note_id": "old", "url": "u", "title": "谷歌", "published_raw": "9天前"},
        ],
    }
    reply = {
        "posts": [
            {"id": "1", "stocks": [{"ticker": "GOOG", "mention": "谷歌", "leaning": "bullish"}]}
        ]
    }
    db = MagicMock()
    assert stocks.save_run(raw, client_for(reply), db) == 1
    db.table.assert_called_once_with("xhs_stock_views")
    (row,) = db.table.return_value.upsert.call_args.args[0]
    assert (row["note_id"], row["ticker"], row["leaning"]) == ("a", "GOOGL", "bullish")
    assert row["published_on"] == "2026-12-12"
