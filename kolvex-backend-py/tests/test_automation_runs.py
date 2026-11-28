from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient

from app.api.routes import automation_runs as reports


class MemoryRedis:
    def __init__(self):
        self.values = {}

    async def get_json(self, key):
        return self.values.get(key)

    async def set_json(self, key, value, *, ttl):
        assert ttl == 30 * 86400
        self.values[key] = value
        return True

    async def health_check(self):
        return {"status": "healthy"}


@pytest.fixture
def api(monkeypatch):
    redis = MemoryRedis()
    monkeypatch.setattr(reports, "get_redis", lambda: redis)
    monkeypatch.setattr(reports.settings, "AUTOMATION_REPORTER_TOKEN", "mac-reporter")
    monkeypatch.setattr(reports.settings, "PERSON_UPDATES_REPORTER_TOKEN", "updates-reporter")
    monkeypatch.setattr(reports, "read_youtube", lambda now: {"state": "online", "runs": []})
    monkeypatch.setattr(
        reports, "read_options", AsyncMock(return_value={"state": "idle", "runs": []})
    )

    def verify_admin(authorization: str | None = Header(default=None)):
        if not authorization:
            raise HTTPException(401)
        if authorization != "Bearer admin":
            raise HTTPException(403)
        return "admin-id"

    app = FastAPI()
    app.include_router(reports.admin_router, prefix="/admin")
    app.include_router(reports.reporter_router)
    app.dependency_overrides[reports.verify_admin] = verify_admin
    return SimpleNamespace(client=TestClient(app), redis=redis)


def test_report_credentials_cannot_read_or_write_other_job(api):
    assert api.client.get("/admin/automation-runs").status_code == 401
    assert (
        api.client.get(
            "/admin/automation-runs", headers={"Authorization": "Bearer mac-reporter"}
        ).status_code
        == 403
    )
    assert (
        api.client.put(
            "/automation-reports/person-updates",
            headers={"X-Reporter-Token": "mac-reporter"},
            json={"state": "external"},
        ).status_code
        == 401
    )
    assert api.redis.values == {}


def test_snapshot_and_history_are_visible_to_admin(api):
    mac = {
        "x": {
            "state": "idle",
            "schedule": {"interval_minutes": 120},
            "runs": [
                {
                    "id": "2026-11-28T21:01:17+00:00",
                    "status": "partial",
                    "started_at": "2026-11-28T21:01:17+00:00",
                    "events": [
                        {"code": "imported", "count": 0},
                        {"code": "limit", "subject": "stock_account"},
                    ],
                },
            ],
        },
        "xhs": {
            "state": "idle",
            "schedule": {"times": ["21:30"], "timezone": "America/Los_Angeles"},
        },
        "fear-greed": {"state": "disabled"},
    }
    mac_headers = {"X-Reporter-Token": "mac-reporter"}
    assert (
        api.client.put("/automation-reports/mac", headers=mac_headers, json=mac).status_code == 204
    )
    admin = {"Authorization": "Bearer admin"}
    response = api.client.get("/admin/automation-runs", headers=admin)
    assert response.headers["Cache-Control"] == "private, no-store"
    jobs = response.json()["jobs"]
    assert jobs["x"]["runs"][0]["events"][0]["count"] == 0
    assert not jobs["xhs"]["stale"]
    assert jobs["person-updates"]["state"] == "waiting"

    person = {
        "state": "external",
        "runs": [
            {"id": "updates-20261128", "status": "complete", "finished_at": "2026-11-28T21:00:00Z"},
        ],
    }
    for _ in range(2):
        response = api.client.put(
            "/automation-reports/person-updates",
            headers={"X-Reporter-Token": "updates-reporter"},
            json=person,
        )
        assert response.status_code == 204
    api.redis.values[reports.MAC_REPORT]["reported_at"] = (
        datetime.now(timezone.utc) - timedelta(hours=1)
    ).isoformat()
    jobs = api.client.get("/admin/automation-runs", headers=admin).json()["jobs"]
    assert jobs["x"]["stale"] and jobs["x"]["runs"][0]["status"] == "partial"
    assert [run["id"] for run in jobs["person-updates"]["runs"]] == ["updates-20261128"]


def test_report_validation_rejects_raw_log_and_incomplete_snapshot(api):
    headers = {"X-Reporter-Token": "mac-reporter"}
    assert (
        api.client.put(
            "/automation-reports/mac", headers=headers, json={"x": {"state": "idle"}}
        ).status_code
        == 422
    )
    assert (
        api.client.put(
            "/automation-reports/person-updates",
            headers={"X-Reporter-Token": "updates-reporter"},
            json={
                "state": "external",
                "runs": [{"id": "run", "status": "complete", "logs": "raw"}],
            },
        ).status_code
        == 422
    )
    assert api.redis.values == {}


def test_backend_source_failure_is_visible_and_isolated(api, monkeypatch):
    monkeypatch.setattr(
        reports, "read_options", AsyncMock(side_effect=RuntimeError("private provider error"))
    )
    response = api.client.get("/admin/automation-runs", headers={"Authorization": "Bearer admin"})
    assert response.status_code == 200
    jobs = response.json()["jobs"]
    assert jobs["options"]["state"] == "unavailable"
    assert jobs["youtube"]["state"] == "online"
    assert "private provider error" not in response.text
