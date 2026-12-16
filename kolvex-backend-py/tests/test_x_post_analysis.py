import json
from unittest.mock import Mock, patch

import httpx
import pytest

from app.services.x_post_analysis import AnalysisError, analyze_batch, analyze_pending

POST = {
    "id": "2123513385858056311",
    "text": "A joke with an incidental $TSLA tag.",
    "cashtags": ["TSLA"],
    "quoted_texts": [],
}
LABEL = {
    "id": POST["id"],
    "stock_relevance": "low",
    "summary_zh": "作者发了一条带股票标签的玩笑。",
    "summary_en": "The author posts a joke with a stock tag.",
}


def response(rows, finish_reason="stop"):
    return httpx.Response(
        200,
        json={
            "choices": [
                {
                    "finish_reason": finish_reason,
                    "message": {"content": json.dumps({"posts": rows})},
                }
            ]
        },
    )


def test_uses_flash_non_thinking_and_preserves_string_id():
    def send(request):
        assert request.url.host == "api.deepseek.com"
        body = json.loads(request.content)
        assert body["model"] == "deepseek-flash"
        assert body["thinking"] == {"type": "disabled"}
        assert json.loads(body["messages"][1]["content"])[0]["id"] == POST["id"]
        return response([LABEL])

    with httpx.Client(transport=httpx.MockTransport(send)) as client:
        result = analyze_batch(client, [POST])
    assert result[POST["id"]]["stock_relevance"] == "low"
    assert result[POST["id"]]["status"] == "complete"


@pytest.mark.parametrize(
    ("rows", "finish_reason"),
    [
        ([], "stop"),
        ([{**LABEL, "id": int(POST["id"])}], "stop"),
        ([{**LABEL, "stock_relevance": "other"}], "stop"),
        ([{**LABEL, "summary_zh": " "}], "stop"),
        ([LABEL], "length"),
    ],
)
def test_invalid_model_response_is_rejected(rows, finish_reason):
    with httpx.Client(
        transport=httpx.MockTransport(lambda _: response(rows, finish_reason))
    ) as client:
        with pytest.raises(AnalysisError, match="^invalid_model_response$"):
            analyze_batch(client, [POST])


def test_drains_pending_only_and_writes_analysis_without_mutating_source():
    db = Mock()
    table = db.table.return_value
    query = table.select.return_value.eq.return_value.eq.return_value.order.return_value.limit
    query.return_value.execute.side_effect = [Mock(data=[POST]), Mock(data=[])]
    query.return_value.gt.return_value.execute.return_value = Mock(data=[])
    table.update.return_value.eq.return_value.eq.return_value.execute.return_value = Mock(
        data=[{"id": POST["id"]}]
    )
    analysis = {key: value for key, value in LABEL.items() if key != "id"}
    with patch(
        "app.services.x_post_analysis.analyze_batch", return_value={POST["id"]: analysis}
    ) as model:
        progress = []
        result = analyze_pending(db, "test-key", on_batch=progress.append)
        again = analyze_pending(db, "test-key")
    assert result["analyzed"] == result["low_relevance"] == 1
    assert [update["analyzed"] for update in progress] == [1]
    assert again["analyzed"] == 0
    model.assert_called_once()
    table.update.assert_called_once_with({"ai_analysis": analysis})
    table.update.return_value.eq.assert_called_once_with("id", POST["id"])
    table.update.return_value.eq.return_value.eq.assert_called_once_with(
        "ai_analysis->>status", "pending"
    )


def test_provider_failure_keeps_result_pending_without_leaking_details():
    db = Mock()
    table = db.table.return_value
    query = table.select.return_value.eq.return_value.eq.return_value.order.return_value.limit
    query.return_value.execute.return_value = Mock(data=[POST])
    with patch(
        "app.services.x_post_analysis.analyze_batch",
        side_effect=AnalysisError("deepseek_http_429"),
    ):
        result = analyze_pending(db, "test-key")
    assert result["error"] == "deepseek_http_429"
    assert result["analyzed"] == result["low_relevance"] == 0
    table.update.assert_not_called()


def queue_db(batches):
    """A db whose pending queue returns the given batches, then nothing; every update saves."""
    db = Mock()
    table = db.table.return_value
    query = table.select.return_value.eq.return_value.eq.return_value.order.return_value.limit
    query.return_value.execute.return_value = Mock(data=batches[0])
    query.return_value.gt.return_value.execute.side_effect = [Mock(data=b) for b in batches[1:]] + [
        Mock(data=[])
    ]
    table.update.return_value.eq.return_value.eq.return_value.execute.return_value = Mock(
        data=[{"id": "saved"}]
    )
    return db, table


def test_unusable_batch_is_retried_one_by_one_and_a_bad_post_leaves_the_queue():
    good = {**POST, "id": "1"}
    bad = {**POST, "id": "2"}
    db, table = queue_db([[good, bad]])
    analysis = {key: value for key, value in LABEL.items() if key != "id"}

    def model(_client, posts):
        if len(posts) > 1 or posts[0]["id"] == "2":
            raise AnalysisError("invalid_model_response")
        return {"1": {**analysis, "status": "complete"}}

    with patch("app.services.x_post_analysis.analyze_batch", side_effect=model):
        result = analyze_pending(db, "test-key")
    assert "error" not in result
    assert (result["analyzed"], result["failed"]) == (1, 1)
    saved = [call.args[0]["ai_analysis"] for call in table.update.call_args_list]
    assert saved[0]["status"] == "complete"
    assert saved[1]["status"] == "failed"
    assert saved[1]["error"] == "invalid_model_response"
    assert "summary_zh" not in saved[1]


def test_provider_error_during_single_retries_keeps_untried_posts_pending():
    first, second = {**POST, "id": "1"}, {**POST, "id": "2"}
    db, table = queue_db([[first, second]])

    def model(_client, posts):
        if len(posts) > 1:
            raise AnalysisError("invalid_model_response")
        if posts[0]["id"] == "1":
            raise AnalysisError("invalid_model_response")
        raise AnalysisError("deepseek_http_429")

    with patch("app.services.x_post_analysis.analyze_batch", side_effect=model):
        result = analyze_pending(db, "test-key")
    assert result["error"] == "deepseek_http_429"
    assert result["failed"] == 1
    table.update.assert_called_once()
    table.update.return_value.eq.assert_called_once_with("id", "1")


@pytest.mark.parametrize(
    ("message", "code"),
    [("Content Exists Risk", "content_rejected"), ("Model Not Exist", "deepseek_http_400")],
)
def test_content_filter_is_told_apart_from_other_bad_requests(message, code):
    refuse = httpx.MockTransport(
        lambda _: httpx.Response(400, json={"error": {"message": message}})
    )
    with httpx.Client(transport=refuse) as client:
        with pytest.raises(AnalysisError, match=f"^{code}$"):
            analyze_batch(client, [POST])


@pytest.mark.parametrize("code", ["content_rejected", "deepseek_http_400"])
def test_refused_post_leaves_the_queue_and_later_batches_are_analyzed(code):
    """Regression: one refused post stopped every run at the same batch for five days."""
    db, table = queue_db([[{**POST, "id": "1"}, {**POST, "id": "2"}], [{**POST, "id": "3"}]])
    analysis = {key: value for key, value in LABEL.items() if key != "id"}

    def model(_client, posts):
        if any(post["id"] == "1" for post in posts):
            raise AnalysisError(code)
        return {post["id"]: {**analysis, "status": "complete"} for post in posts}

    with patch("app.services.x_post_analysis.analyze_batch", side_effect=model):
        result = analyze_pending(db, "test-key")
    assert "error" not in result
    assert (result["analyzed"], result["failed"]) == (2, 1)
    saved = {
        eq.args[1]: call.args[0]["ai_analysis"]
        for call, eq in zip(
            table.update.call_args_list, table.update.return_value.eq.call_args_list, strict=True
        )
    }
    assert (saved["1"]["status"], saved["1"]["error"]) == ("failed", code)
    assert saved["2"]["status"] == saved["3"]["status"] == "complete"


def test_bad_request_on_every_post_stops_without_failing_any():
    db, table = queue_db([[{**POST, "id": "1"}, {**POST, "id": "2"}], [{**POST, "id": "3"}]])
    with patch(
        "app.services.x_post_analysis.analyze_batch",
        side_effect=AnalysisError("deepseek_http_400"),
    ):
        result = analyze_pending(db, "test-key")
    assert result["error"] == "deepseek_http_400"
    assert result["failed"] == 0
    table.update.assert_not_called()
