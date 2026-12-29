"""Logs langchain model calls to llm_usage_events (see llm_usage.py)."""

from __future__ import annotations

from typing import Any, Optional

from langchain_core.callbacks import BaseCallbackHandler

from app.services import llm_usage
from app.services.free_llm_quota import usage_of


class UsageLogCallback(BaseCallbackHandler):
    """Synchronous, so it works in both the async agents and the threaded research graph."""

    def __init__(
        self,
        *,
        feature: str,
        provider: str,
        user_id: Optional[str],
        own_key: bool,
        model: str = "",
    ):
        self.feature = feature
        self.provider = provider
        self.user_id = user_id
        self.own_key = own_key
        self.model = model
        self._models: dict[Any, str] = {}

    def on_chat_model_start(self, serialized, messages, *, run_id=None, **kwargs) -> None:
        params = kwargs.get("invocation_params") or {}
        self._models[run_id] = str(params.get("model") or params.get("model_name") or self.model)

    def on_llm_end(self, response, *, run_id=None, **kwargs) -> None:
        self._record(run_id, usage=usage_of(response))

    def on_llm_error(self, error, *, run_id=None, **kwargs) -> None:
        status = getattr(error, "status_code", None)
        self._record(run_id, error=f"http_{status}" if status else type(error).__name__)

    def _record(self, run_id, **outcome) -> None:
        llm_usage.record(
            feature=self.feature,
            provider=self.provider,
            model=self._models.pop(run_id, self.model),
            user_id=self.user_id,
            own_key=self.own_key,
            **outcome,
        )
