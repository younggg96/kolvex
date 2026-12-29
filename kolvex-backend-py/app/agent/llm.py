"""
Multi-Provider LLM Factory
支持 OpenAI, Anthropic, Ollama, DeepSeek, Qwen, Gemini, Kimi, Grok 多种 LLM provider
"""

import logging
from typing import Optional

from langchain_core.language_models.chat_models import BaseChatModel

from app.agent.config import (
    ANTHROPIC_API_KEY,
    DEEPSEEK_API_KEY,
    GOOGLE_API_KEY,
    GROK_API_KEY,
    KIMI_API_KEY,
    LLM_FALLBACK_MODEL,
    LLM_FALLBACK_PROVIDER,
    LLM_MODEL,
    LLM_PROVIDER,
    LLM_TEMPERATURE,
    OLLAMA_BASE_URL,
    OPENAI_API_KEY,
    QWEN_API_KEY,
)

logger = logging.getLogger(__name__)

# ==================== OpenAI-Compatible 提供商配置 ====================
# 这些提供商都兼容 OpenAI API 格式，可以通过 ChatOpenAI + base_url 使用

OPENAI_COMPATIBLE_PROVIDERS = {
    "deepseek": {
        "base_url": "https://api.deepseek.com/v1",
        "get_api_key": lambda: DEEPSEEK_API_KEY,
        "default_model": "deepseek-v4-pro",
        "fast_model": "deepseek-flash",
    },
    "qwen": {
        "base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1",
        "get_api_key": lambda: QWEN_API_KEY,
        "default_model": "qwen3.8-max",
        "fast_model": "qwen3.8-flash",
    },
    "gemini": {
        "base_url": "https://generativelanguage.googleapis.com/v1beta/openai/",
        "get_api_key": lambda: GOOGLE_API_KEY,
        "default_model": "gemini-3.8-flash",
        "fast_model": "gemini-3.8-flash",
    },
    "kimi": {
        "base_url": "https://api.moonshot.cn/v1",
        "get_api_key": lambda: KIMI_API_KEY,
        "default_model": "kimi-k3",
        "fast_model": "kimi-k3",
    },
    "grok": {
        "base_url": "https://api.x.ai/v1",
        "get_api_key": lambda: GROK_API_KEY,
        "default_model": "grok-4.7",
        "fast_model": "grok-4.7",
    },
}


def _resolve_api_key(
    provider: str,
    user_api_keys: Optional[dict[str, str]] = None,
) -> Optional[str]:
    """
    Resolve API key for a provider: user key takes priority over server default.

    Args:
        provider: LLM provider name (lowercase)
        user_api_keys: Optional dict {provider: api_key} from user settings

    Returns:
        API key string, or None if not available
    """
    # User-provided key has highest priority
    if user_api_keys and provider in user_api_keys:
        return user_api_keys[provider]

    # Fall back to server-level key
    server_keys = {
        "openai": OPENAI_API_KEY,
        "anthropic": ANTHROPIC_API_KEY,
        "deepseek": DEEPSEEK_API_KEY,
        "qwen": QWEN_API_KEY,
        "gemini": GOOGLE_API_KEY,
        "kimi": KIMI_API_KEY,
        "grok": GROK_API_KEY,
    }
    return server_keys.get(provider) or None


def _free_tier_user(provider: str, user_api_keys: Optional[dict[str, str]]) -> Optional[str]:
    """The signed-in user to meter, when this call would otherwise use a server key."""
    from app.services.free_llm_quota import billed_user

    user = billed_user()
    if not user or provider == "ollama":
        return None
    return None if (user_api_keys or {}).get(provider, "").strip() else user


def _create_llm(
    provider: str,
    model: str,
    temperature: float = 0.7,
    user_api_keys: Optional[dict[str, str]] = None,
    **kwargs,
) -> BaseChatModel:
    """
    根据 provider 创建对应的 LLM 实例

    支持 OpenAI, Anthropic, Ollama 以及 OPENAI_COMPATIBLE_PROVIDERS。
    当前用户可选型号统一由 MODEL_TO_PROVIDER 定义。

    Args:
        provider: LLM provider 名称
        model: 模型名称
        temperature: 温度参数
        user_api_keys: 用户自定义 API keys dict {provider: key}，优先级高于服务端配置
        **kwargs: 额外参数

    Returns:
        BaseChatModel 实例
    """
    provider = provider.lower().strip()

    # A signed-in user without their own key for this provider gets the free model on the
    # server DeepSeek key, metered against their weekly allowance (app/services/free_llm_quota.py).
    free_user = _free_tier_user(provider, user_api_keys)
    if free_user:
        from app.services.free_llm_quota import FREE_MODEL, FREE_PROVIDER, FreeQuotaCallback

        provider, model, user_api_keys = FREE_PROVIDER, FREE_MODEL, None
        kwargs["callbacks"] = [*(kwargs.get("callbacks") or []), FreeQuotaCallback(free_user)]
        kwargs["stream_usage"] = True  # streamed calls report usage only when asked

    # A chat turn in progress counts every model call's tokens (app/agent/turn_usage.py).
    from app.agent.turn_usage import TurnUsageCallback, current_turn

    turn = current_turn()
    if turn is not None:
        kwargs["callbacks"] = [*(kwargs.get("callbacks") or []), TurnUsageCallback(turn)]
        if provider != "ollama":
            kwargs["stream_usage"] = True

    # Every paid call is logged for the admin usage page (app/services/llm_usage.py).
    if provider != "ollama":
        from app.services.free_llm_quota import billed_user
        from app.services.llm_usage import current_feature
        from app.services.llm_usage_callback import UsageLogCallback

        usage_log = UsageLogCallback(
            feature=current_feature(),
            provider=provider,
            model=model,
            user_id=billed_user(),
            own_key=bool((user_api_keys or {}).get(provider, "").strip()),
        )
        kwargs["callbacks"] = [*(kwargs.get("callbacks") or []), usage_log]
        kwargs["stream_usage"] = True

    # ---- OpenAI 原生 ----
    if provider == "openai":
        from langchain_openai import ChatOpenAI

        api_key = _resolve_api_key("openai", user_api_keys) or OPENAI_API_KEY
        return ChatOpenAI(
            model=model,
            temperature=None if model.startswith("gpt-6") else temperature,
            api_key=api_key,
            **kwargs,
        )

    # ---- Anthropic 原生 ----
    elif provider == "anthropic":
        from langchain_anthropic import ChatAnthropic

        api_key = _resolve_api_key("anthropic", user_api_keys) or ANTHROPIC_API_KEY
        return ChatAnthropic(
            model=model,
            temperature=None
            if model.startswith("claude-") and model in MODEL_TO_PROVIDER
            else temperature,
            api_key=api_key,
            **kwargs,
        )

    # ---- Ollama 本地 ----
    elif provider == "ollama":
        from langchain_ollama import ChatOllama

        return ChatOllama(
            model=model,
            temperature=temperature,
            base_url=OLLAMA_BASE_URL,
            **kwargs,
        )

    # ---- OpenAI-Compatible 提供商 (DeepSeek, Qwen, Gemini, Kimi, Grok) ----
    elif provider in OPENAI_COMPATIBLE_PROVIDERS:
        from langchain_openai import ChatOpenAI

        config = OPENAI_COMPATIBLE_PROVIDERS[provider]
        api_key = _resolve_api_key(provider, user_api_keys) or config["get_api_key"]()

        if not api_key:
            raise ValueError(
                f"API key not configured for provider '{provider}'. "
                f"Please set the corresponding API key in Settings or .env"
            )

        if provider in {"deepseek", "kimi"}:
            from app.agent.thinking_chat import ThinkingChatOpenAI

            chat_class = ThinkingChatOpenAI
        else:
            chat_class = ChatOpenAI

        return chat_class(
            model=model,
            temperature=None if provider in {"kimi", "gemini", "grok"} else temperature,
            api_key=api_key,
            base_url=config["base_url"],
            **kwargs,
        )

    else:
        supported = ["openai", "anthropic", "ollama"] + list(OPENAI_COMPATIBLE_PROVIDERS.keys())
        raise ValueError(
            f"Unsupported LLM provider: '{provider}'. Supported providers: {', '.join(supported)}"
        )


def get_user_llm(
    provider: str,
    model: str,
    user_api_keys: Optional[dict[str, str]],
    temperature: float = 0.2,
) -> BaseChatModel:
    """Create the selected model using only its user's key, without server fallback."""
    key = (user_api_keys or {}).get(provider, "").strip()
    if not key:
        raise ValueError("User API key required")
    return _create_llm(provider, model, temperature, user_api_keys={provider: key})


def get_llm(
    provider: Optional[str] = None,
    model: Optional[str] = None,
    temperature: Optional[float] = None,
    user_api_keys: Optional[dict[str, str]] = None,
    **kwargs,
) -> BaseChatModel:
    """
    获取 LLM 实例（带 fallback 支持）

    Args:
        provider: LLM provider，默认使用配置
        model: 模型名称，默认使用配置
        temperature: 温度，默认使用配置
        user_api_keys: 用户自定义 API keys dict {provider: key}
        **kwargs: 额外参数

    Returns:
        BaseChatModel 实例
    """
    _provider = provider or LLM_PROVIDER
    _model = model or LLM_MODEL
    _temperature = temperature if temperature is not None else LLM_TEMPERATURE

    try:
        llm = _create_llm(_provider, _model, _temperature, user_api_keys=user_api_keys, **kwargs)
        key_source = "user" if (user_api_keys and _provider in user_api_keys) else "server"
        logger.info(f"Created LLM: provider={_provider}, model={_model}, key_source={key_source}")
        return llm
    except Exception as e:
        logger.warning(f"Failed to create LLM ({_provider}/{_model}): {e}")

        # 尝试 fallback
        if LLM_FALLBACK_PROVIDER and LLM_FALLBACK_MODEL:
            logger.info(f"Trying fallback LLM: {LLM_FALLBACK_PROVIDER}/{LLM_FALLBACK_MODEL}")
            try:
                fallback_llm = _create_llm(
                    LLM_FALLBACK_PROVIDER,
                    LLM_FALLBACK_MODEL,
                    _temperature,
                    user_api_keys=user_api_keys,
                    **kwargs,
                )
                logger.info("Fallback LLM created successfully")
                return fallback_llm
            except Exception as fallback_error:
                logger.error(f"Fallback LLM also failed: {fallback_error}")

        raise RuntimeError(
            f"Failed to create LLM. Primary: {_provider}/{_model}. "
            f"Fallback: {LLM_FALLBACK_PROVIDER}/{LLM_FALLBACK_MODEL}. "
            f"Error: {e}"
        )


def get_fast_llm(
    user_api_keys: Optional[dict[str, str]] = None,
    **kwargs,
) -> BaseChatModel:
    """
    获取快速/便宜的 LLM（用于意图分类等简单任务）
    根据当前 provider 自动选择对应的快速模型
    如果默认 provider 失败，自动 fallback 到其他可用 provider

    Args:
        user_api_keys: 用户自定义 API keys dict {provider: key}
        **kwargs: 额外参数
    """
    fast_models = {
        "openai": "gpt-6-luna",
        "anthropic": "claude-haiku-5-5",
        "ollama": LLM_MODEL or "gemma2:2b",
    }

    # 加入 OpenAI-Compatible 提供商的快速模型
    for name, config in OPENAI_COMPATIBLE_PROVIDERS.items():
        fast_models[name] = config["fast_model"]

    provider = LLM_PROVIDER
    model = fast_models.get(provider, LLM_MODEL)

    try:
        return get_llm(
            provider=provider, model=model, temperature=0.3, user_api_keys=user_api_keys, **kwargs
        )
    except Exception as e:
        logger.warning(f"Fast LLM ({provider}/{model}) creation failed: {e}")
        # Fallback 顺序: deepseek → openai → gemini
        fallback_chain = [
            ("deepseek", "deepseek-flash", DEEPSEEK_API_KEY),
            ("openai", "gpt-6-luna", OPENAI_API_KEY),
            ("gemini", "gemini-3.8-flash", GOOGLE_API_KEY),
        ]
        for fb_provider, fb_model, fb_key in fallback_chain:
            if fb_key and fb_provider != provider:
                try:
                    llm = _create_llm(
                        fb_provider, fb_model, 0.3, user_api_keys=user_api_keys, **kwargs
                    )
                    logger.info(f"Fast LLM fallback to {fb_provider}/{fb_model}")
                    return llm
                except Exception:
                    continue
        raise


# API model IDs verified against provider documentation on 2026-10-09.
MODEL_TO_PROVIDER: dict[str, str] = {
    "deepseek-flash": "deepseek",
    "deepseek-v4-pro": "deepseek",
    "gpt-6-astra": "openai",
    "gpt-6.1-sol": "openai",
    "gpt-6-luna": "openai",
    "claude-fable-5-1": "anthropic",
    "claude-opus-5-5": "anthropic",
    "claude-sonnet-5-5": "anthropic",
    "claude-haiku-5-5": "anthropic",
    "gemini-3.8-flash": "gemini",
    "gemini-3.1-pro-preview": "gemini",
    "qwen3.8-max": "qwen",
    "qwen3.7-plus": "qwen",
    "qwen3.8-flash": "qwen",
    "kimi-k3": "kimi",
    "grok-4.7": "grok",
}


def resolve_model_id(model_id: Optional[str]) -> tuple[Optional[str], Optional[str]]:
    """Resolve current selectable models; retired IDs are no longer accepted."""
    provider = MODEL_TO_PROVIDER.get(model_id or "")
    return (provider, model_id) if provider else (None, None)


def uses_free_model(model_id: Optional[str], user_api_keys: Optional[dict[str, str]]) -> bool:
    """Whether a request for model_id is answered by the metered free model."""
    provider, _ = resolve_model_id(model_id)
    return _free_tier_user((provider or LLM_PROVIDER).lower(), user_api_keys) is not None
