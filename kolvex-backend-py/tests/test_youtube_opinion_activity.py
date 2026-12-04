from unittest.mock import Mock

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routes.youtube_opinions import get_service, router
from app.services.youtube_stock_opinions import VIDEO_ANALYSIS_TICKER, YouTubeStockOpinionService


def test_activity_reads_the_bounded_window_and_exposes_only_stock_opinion_fields():
    db = Mock()
    service = YouTubeStockOpinionService(db)
    service._fetch_rows = Mock(
        return_value=[
            {"id": "stock-opinion", "ticker": "NVDA", "raw_payload": {"transcript": "private"}},
            {"id": "video-analysis", "ticker": VIDEO_ANALYSIS_TICKER},
        ]
    )
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_service] = lambda: service
    client = TestClient(app)

    response = client.get(
        "/youtube-opinions/activity",
        params={"date_from": "2026-11-01", "date_to": "2026-12-05", "ticker": "NVDA"},
    )
    assert response.status_code == 200
    [opinion] = response.json()["opinions"]
    assert opinion["id"] == "stock-opinion"
    assert "raw_payload" not in opinion
    service._fetch_rows.assert_called_once_with(
        ticker="NVDA", date_from="2026-11-01", date_to="2026-12-05"
    )
    db.table.assert_not_called()

    for end in ("2026-12-06", "2026-10-31", "2026-11-31"):
        invalid = client.get(
            "/youtube-opinions/activity", params={"date_from": "2026-11-01", "date_to": end}
        )
        assert invalid.status_code == 422
    assert service._fetch_rows.call_count == 1
