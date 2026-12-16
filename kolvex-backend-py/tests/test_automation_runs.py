import json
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

    async def set_if_absent(self, key, value, ttl):
        if key in self.values:
            return False
        self.values[key] = json.loads(value)
        return True

    async def exists(self, key):
        return key in self.values

    async def delete(self, key):
        return self.values.pop(key, None) is not None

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
    assert api.client.put("/automation-reports/mac", headers=mac_headers, json=mac).json() == {
        "run_requests": []
    }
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


MAC_SNAPSHOT = {
    "x": {"state": "idle"},
    "xhs": {"state": "running"},
    "fear-greed": {"state": "idle"},
}
ADMIN = {"Authorization": "Bearer admin"}
MAC_HEADERS = {"X-Reporter-Token": "mac-reporter"}


def test_mac_run_now_is_claimed_once_by_reporter(api):
    assert api.client.post("/admin/automation-runs/x/run", headers=ADMIN).json()["detail"] == (
        "reporter_offline"
    )
    api.client.put("/automation-reports/mac", headers=MAC_HEADERS, json=MAC_SNAPSHOT)

    response = api.client.post("/admin/automation-runs/x/run", headers=ADMIN)
    assert response.status_code == 202 and response.json()["status"] == "requested"
    again = api.client.post("/admin/automation-runs/x/run", headers=ADMIN)
    assert again.status_code == 409 and again.json()["detail"] == "run_requested"
    running = api.client.post("/admin/automation-runs/xhs/run", headers=ADMIN)
    assert running.status_code == 409 and running.json()["detail"] == "run_in_progress"
    jobs = api.client.get("/admin/automation-runs", headers=ADMIN).json()["jobs"]
    assert jobs["x"]["run_requested_at"] and "run_requested_at" not in jobs["fear-greed"]

    claimed = api.client.put("/automation-reports/mac", headers=MAC_HEADERS, json=MAC_SNAPSHOT)
    assert claimed.json() == {"run_requests": ["x"]}
    second = api.client.put("/automation-reports/mac", headers=MAC_HEADERS, json=MAC_SNAPSHOT)
    assert second.json() == {"run_requests": []}


def test_missing_x_sentiment_is_requested_apart_from_a_collection(api):
    api.client.put("/automation-reports/mac", headers=MAC_HEADERS, json=MAC_SNAPSHOT)
    assert api.client.post("/admin/automation-runs/x-sentiment/run").status_code == 401
    response = api.client.post("/admin/automation-runs/x-sentiment/run", headers=ADMIN)
    assert response.status_code == 202
    x = api.client.get("/admin/automation-runs", headers=ADMIN).json()["jobs"]["x"]
    assert x["sentiment_requested_at"] and "run_requested_at" not in x
    # Same worker: a collection cannot be requested until this one has been claimed.
    blocked = api.client.post("/admin/automation-runs/x/run", headers=ADMIN)
    assert blocked.status_code == 409 and blocked.json()["detail"] == "run_requested"
    claimed = api.client.put("/automation-reports/mac", headers=MAC_HEADERS, json=MAC_SNAPSHOT)
    assert claimed.json() == {"run_requests": ["x-sentiment"]}

    running = {**MAC_SNAPSHOT, "x": {"state": "running"}}
    api.client.put("/automation-reports/mac", headers=MAC_HEADERS, json=running)
    busy = api.client.post("/admin/automation-runs/x-sentiment/run", headers=ADMIN)
    assert busy.status_code == 409 and busy.json()["detail"] == "run_in_progress"


def test_run_now_requires_admin_and_known_job(api):
    assert api.client.post("/admin/automation-runs/x/run").status_code == 401
    assert api.client.post("/admin/automation-runs/x/run", headers=MAC_HEADERS).status_code == 401
    assert (
        api.client.post("/admin/automation-runs/person-updates/run", headers=ADMIN).status_code
        == 422
    )


def test_server_jobs_run_now(api, monkeypatch):
    class Store:
        def __init__(self, _):
            pass

        def create_run(self, trigger, requested_by):
            assert (trigger, requested_by) == ("manual", "admin-id")
            return {"status": "queued", "created_at": "2026-12-02T10:00:00+00:00"}

    monkeypatch.setattr(reports.settings, "YOUTUBE_IMPORT_WORKER_TOKEN", "worker")
    monkeypatch.setattr(reports, "get_supabase_service", lambda: None)
    monkeypatch.setattr(reports.youtube_auto_import, "YouTubeAutoImportStore", Store)
    assert (
        api.client.post("/admin/automation-runs/youtube/run", headers=ADMIN).json()["status"]
        == "queued"
    )

    sessions = []
    monkeypatch.setattr(
        reports.options_service.options_activity_service,
        "collector",
        SimpleNamespace(configured=True),
    )
    monkeypatch.setattr(reports.options_service, "due_session", lambda now: None)
    monkeypatch.setattr(
        reports.options_service,
        "start_manual_run",
        lambda session: sessions.append(session) or True,
    )
    assert api.client.post("/admin/automation-runs/options/run", headers=ADMIN).status_code == 202
    assert sessions == ["post"]
    monkeypatch.setattr(reports.options_service, "start_manual_run", lambda session: False)
    busy = api.client.post("/admin/automation-runs/options/run", headers=ADMIN)
    assert busy.status_code == 409 and busy.json()["detail"] == "run_in_progress"
