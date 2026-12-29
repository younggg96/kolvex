from datetime import date
from unittest.mock import MagicMock

from fastapi import FastAPI
from fastapi.testclient import TestClient
from postgrest.exceptions import APIError

from app.api.routes import xhs_sentiment as routes
from app.core.supabase import get_supabase_service
from app.services import xhs_stock_ranking as ranking


def view(note_id, ticker="NVDA", leaning="bullish", author=None, day="2026-12-10"):
    return {
        "note_id": note_id,
        "ticker": ticker,
        "leaning": leaning,
        "published_on": day,
        "title": f"标题 {note_id}",
        "url": f"https://www.xiaohongshu.com/explore/{note_id}",
        "author_nickname": author or note_id,
    }


def test_authors_count_once_by_latest_view_and_divided_stocks_are_left_out():
    rows = [
        view("1"),
        view("2"),
        view("3", author="flip", day="2026-12-08"),
        view("4", leaning="bearish", author="flip", day="2026-12-09"),
        view("5", leaning="neutral"),
        view("6", "MU"),
        view("7", "MU"),
        view("8", "MU"),
        view("9", "TSLA"),
        view("10", "TSLA"),
        view("11", "TSLA", "bearish"),
        view("12", "TSLA", "bearish"),
        view("13", "IONQ", author="spam"),
        view("14", "IONQ", author="spam"),
    ]
    result = ranking.rank_stocks(rows)
    assert [(r["rank"], r["ticker"], r["bullish"], r["bearish"]) for r in result] == [
        (1, "MU", 3, 0),
        (2, "NVDA", 2, 1),
    ]
    assert {source["note_id"] for source in result[1]["sources"]} == {"1", "2"}


def test_window_covers_the_beijing_day_of_the_evening_run():
    assert ranking.window_for(date(2026, 12, 13)) == (date(2026, 12, 8), date(2026, 12, 14))


def client(pages=None, error=None):
    db = MagicMock()
    query = db.table.return_value.select.return_value
    for name in ("gte", "lte", "order", "range"):
        getattr(query, name).return_value = query
    if error:
        query.execute.side_effect = error
    else:
        query.execute.side_effect = [MagicMock(data=page) for page in pages]
    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[get_supabase_service] = lambda: db
    return TestClient(app)


def test_endpoint_reads_every_page(monkeypatch):
    monkeypatch.setattr(ranking, "PAGE", 2)
    api = client([[view("1"), view("2")], [view("3")]])
    body = api.get("/xhs-sentiment/stocks/2026-12-13").json()
    assert (body["from"], body["to"], body["posts"]) == ("2026-12-08", "2026-12-14", 3)
    assert body["stocks"][0]["bullish"] == 3


def test_endpoint_reports_bad_dates_and_database_errors():
    assert client([[]]).get("/xhs-sentiment/stocks/2026-13-40").status_code == 422
    failing = client(error=APIError({"message": "missing table"}))
    assert failing.get("/xhs-sentiment/stocks/2026-12-13").status_code == 503
