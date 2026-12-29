"""Model call log: what each caller records, and the admin endpoints that read it."""

import asyncio
from datetime import datetime, timezone
from functools import partial
from unittest.mock import MagicMock, patch

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from langchain_core.outputs import ChatGeneration, LLMResult

from app.agent import llm
from app.api.dependencies.auth import verify_admin
from app.api.routes.admin import llm_usage as routes
from app.core.supabase import get_supabase_service
from app.services import llm_usage
from app.services.free_llm_quota import bill_to

PEAK = datetime(2026, 12, 28, 2, tzinfo=timezone.utc)  # Monday
OFF_PEAK = datetime(2026, 12, 28, 12, tzinfo=timezone.utc)
USAGE = {"prompt_tokens": 100, "prompt_cache_hit_tokens": 40, "completion_tokens": 7}


def test_cost_uses_each_models_price_and_halves_off_peak():
    million = (0, 1_000_000, 0)
    near = partial(pytest.approx, abs=1)  # costs round up to the next millionth of a yuan
    assert llm_usage.estimate_micro_yuan("deepseek-v4-pro", million, PEAK, 10) == near(13_200_000)
    assert llm_usage.estimate_micro_yuan("deepseek-v4-pro", million, OFF_PEAK, 10) == near(
        6_600_000
    )
    assert llm_usage.estimate_micro_yuan("deepseek-flash", million, PEAK, 10) == near(3_000_000)
    assert llm_usage.estimate_micro_yuan("gpt-6-luna", million, PEAK, 10) is None


@pytest.mark.parametrize(
    "extra, cost",
    [
        ({"usage": (0, 10, 5), "own_key": True}, None),
        ({"usage": None}, None),
        ({"error": "http_402"}, 0),
        ({"error": "ReadTimeout"}, None),
    ],
)
def test_unknown_cost_is_never_reported_as_a_number(extra, cost):
    row = llm_usage.build_row(
        feature="chat", provider="deepseek", model="deepseek-flash", now=PEAK, **extra
    )
    assert row["cost_micro_yuan"] == cost


def test_http_client_hook_logs_success_and_refusal():
    db = MagicMock()
    replies = iter(
        [
            httpx.Response(200, json={"usage": USAGE}),
            httpx.Response(402, json={"error": {"message": "Insufficient Balance"}}),
        ]
    )
    with patch.object(llm_usage, "_insert") as insert:
        with httpx.Client(
            transport=httpx.MockTransport(lambda request: next(replies)),
            event_hooks=llm_usage.client_hooks(db, "x_posts", "deepseek-flash"),
        ) as client:
            assert client.post("https://api.deepseek.com/x").json()["usage"] == USAGE
            client.post("https://api.deepseek.com/x")
    ok, refused = (call.args[0] for call in insert.call_args_list)
    assert (ok["cache_hit_tokens"], ok["cache_miss_tokens"], ok["output_tokens"]) == (40, 60, 7)
    assert (ok["feature"], ok["user_id"], ok["error"]) == ("x_posts", None, None)
    assert refused["error"] == "http_402"


def _finished_call(user, keys):
    """The row logged by a model built for user after one finished call."""

    async def run():
        bill_to(user)
        llm_usage.track_feature("chat")
        model = llm._create_llm("deepseek", "deepseek-v4-pro", user_api_keys=keys)
        log = next(c for c in model.callbacks if type(c).__name__ == "UsageLogCallback")
        message = AIMessage(
            content="hi",
            usage_metadata={"input_tokens": 10, "output_tokens": 2, "total_tokens": 12},
        )
        log.on_llm_end(LLMResult(generations=[[ChatGeneration(message=message)]]), run_id="r")

    with (
        patch.object(llm_usage, "record") as record,
        patch.dict(llm.OPENAI_COMPATIBLE_PROVIDERS["deepseek"], {"get_api_key": lambda: "server"}),
    ):
        asyncio.run(run())
    return record.call_args.kwargs


def test_a_users_free_call_is_logged_with_the_model_that_really_answered():
    row = _finished_call("user-1", None)
    assert (row["user_id"], row["own_key"], row["feature"]) == ("user-1", False, "chat")
    assert row["model"] == "deepseek-flash" and row["usage"] == (0, 10, 2)


def test_a_call_on_the_users_own_key_is_marked():
    row = _finished_call("user-1", {"deepseek": "mine"})
    assert row["own_key"] is True and row["model"] == "deepseek-v4-pro"


def test_a_job_without_a_user_is_logged_too():
    row = _finished_call(None, None)
    assert row["user_id"] is None and row["own_key"] is False


def test_a_failing_log_never_raises():
    db = MagicMock()
    db.table.side_effect = RuntimeError("down")
    # conftest replaces the module attribute, so take the function from its own source.
    source = llm_usage.__loader__.get_code(llm_usage.__name__)
    module = {"__name__": "app.services.llm_usage"}
    exec(source, module)
    module["_insert"]({}, db)


@pytest.fixture
def api():
    app = FastAPI()
    app.include_router(routes.router)
    db = MagicMock()
    app.dependency_overrides[verify_admin] = lambda: "admin"
    app.dependency_overrides[get_supabase_service] = lambda: db
    return TestClient(app, raise_server_exceptions=False), db


def test_events_filter_by_user_and_report_the_next_page(api):
    client, db = api
    query = MagicMock()
    for name in ("select", "gte", "eq", "is_", "order", "range"):
        getattr(query, name).return_value = query
    query.execute.return_value.data = [{"id": 3}, {"id": 2}, {"id": 1}]
    db.table.return_value = query
    body = client.get("/llm-usage/events?user_id=system&page=2&page_size=2").json()
    assert body == {"events": [{"id": 3}, {"id": 2}], "page": 2, "has_more": True}
    query.is_.assert_called_once_with("user_id", "null")
    query.range.assert_called_once_with(2, 4)
    assert client.get("/llm-usage/events?user_id=nobody").status_code == 422


def test_summary_says_when_the_migration_is_missing(api):
    client, db = api
    db.rpc.return_value.execute.side_effect = RuntimeError("{'code': 'PGRST202'}")
    response = client.get("/llm-usage")
    assert response.status_code == 503 and response.json()["detail"] == "tables_missing"


def test_admin_only():
    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[get_supabase_service] = MagicMock
    assert TestClient(app).get("/llm-usage").status_code == 401
