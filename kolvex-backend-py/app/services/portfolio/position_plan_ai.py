"""AI position-plan suggestion, run with the model the user picked on that user's own API key.

The server computes every figure (net value, exposure, each symbol's weight) from the
holdings; the model only proposes targets and explains them. Its numbers are then checked
here: unknown symbols are dropped, each target is held under the single-name cap, and the
targets are scaled down when they add up to more than the proposed exposure. Nothing is
saved; the user decides in the browser whether to copy the targets into their own plan.

The valuation rules match ``kolvex-frontend-web-nextjs/lib/positionManagement.ts``:
options are valued at premium x 100 and grouped under their underlying, hidden positions
are skipped, and negative cash is margin debt.
"""

import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

from app.agent.llm import get_user_llm
from app.services.portfolio.options import OPTION_MULTIPLIER, parse_occ_symbol
from app.services.portfolio_ai_analysis import (
    AiKeyRejected,
    AiRateLimited,
    NoPositions,
    PortfolioAnalysisInvalid,
    _is_rate_limited,
)
from app.services.technical_analysis import (
    STRUCTURED_METHODS,
    _choose_user_model,
    _is_auth_error,
    _is_unsupported,
)

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 150
MAX_EXPOSURE_PCT = 200.0
RiskProfile = Literal["conservative", "balanced", "aggressive"]
Action = Literal["add", "trim", "hold", "exit"]


class NonPositiveNetValue(ValueError):
    """Net value is zero or negative, so weights cannot be computed."""


# ---------- Model output schema ----------


class SuggestedTarget(BaseModel):
    symbol: str
    target_pct: float = Field(description="Target share of net value in percent, 0-100")
    action: str = Field(description="add, trim, hold or exit")
    reason: str = Field(description="One short sentence")


class PositionPlanAiResult(BaseModel):
    summary: str = Field(description="Two or three sentences on the current position sizing")
    target_exposure_pct: float = Field(
        description="Suggested securities value as a percent of net value (100 = no margin)"
    )
    max_position_pct: float = Field(description="Suggested cap for any single symbol, percent")
    targets: List[SuggestedTarget] = []
    risks: List[str] = []
    steps: List[str] = Field(default=[], description="Ordered steps to get from now to the plan")


# ---------- Holdings -> figures ----------


def _number(value: Any) -> Optional[float]:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value)


def _underlying(position: Dict[str, Any]) -> str:
    symbol = str(position.get("symbol") or "").strip().upper()
    if position.get("position_type") != "option":
        return symbol
    explicit = str(position.get("underlying_symbol") or "").strip().upper()
    if explicit:
        return explicit
    parsed = parse_occ_symbol(symbol)
    return parsed["underlying_symbol"] if parsed else symbol


def summarize_positions(holdings: Dict[str, Any]) -> Dict[str, Any]:
    """Net value, exposure and per-symbol weights, the way the position tab computes them."""
    groups: Dict[str, Dict[str, Any]] = {}
    cash = 0.0
    for account in holdings.get("accounts") or []:
        cash += _number(account.get("cash_balance")) or 0.0
        for position in account.get("portfolio_positions") or []:
            if position.get("is_hidden"):
                continue
            units, price = _number(position.get("units")), _number(position.get("price"))
            if units is None or price is None:
                continue
            is_option = position.get("position_type") == "option"
            value = units * price * (OPTION_MULTIPLIER if is_option else 1)
            symbol = _underlying(position)
            if not symbol:
                continue
            group = groups.setdefault(symbol, {"value": 0.0, "has_options": False})
            group["value"] += value
            group["has_options"] = group["has_options"] or is_option
    if not groups:
        raise NoPositions("No positions to plan")
    securities = sum(g["value"] for g in groups.values())
    net = securities + cash
    if net <= 0:
        raise NonPositiveNetValue("Net value is not positive")
    rows = sorted(
        (
            {
                "symbol": symbol,
                "value": round(g["value"], 2),
                "weight_pct": round(g["value"] / net * 100, 2),
                "has_options": g["has_options"],
            }
            for symbol, g in groups.items()
        ),
        key=lambda row: -abs(row["value"]),
    )
    return {
        "net_value": round(net, 2),
        "securities_value": round(securities, 2),
        "cash": round(cash, 2),
        "exposure_pct": round(securities / net * 100, 2),
        "positions": rows,
    }


# ---------- Prompt ----------

RISK_TEXT = {
    "conservative": "conservative: protect capital, avoid margin, keep single names small",
    "balanced": "balanced: moderate concentration, little or no margin",
    "aggressive": "aggressive: accepts concentration and some volatility",
}


def build_messages(
    figures: Dict[str, Any],
    locale: str,
    risk_profile: Optional[str],
    user_context: Optional[str],
    current_plan: Optional[Dict[str, Optional[float]]],
):
    language = (
        "Write summary, reasons, risks and steps in Simplified Chinese; keep ticker symbols "
        "and the action values (add, trim, hold, exit) in English."
        if (locale or "").lower().startswith("zh")
        else "Write every text field in English."
    )
    system = (
        "You are a position-sizing coach for a self-directed investor. Using only the figures "
        "given, propose how large the overall stock exposure and each holding should be. "
        "Do not invent prices, returns, news or positions, and do not add symbols that are not "
        "held. Give a target_pct for every holding listed (0 means exit). Keep every target at "
        "or below max_position_pct and the sum of targets at or below target_exposure_pct. "
        "Leveraged or inverse ETFs and options carry more risk than their market value shows; "
        "say so when present. Explain margin use plainly when exposure is above 100%. "
        "Steps should be an order of operations (what to trim first, what to add later), "
        "not trade timing. " + language
    )
    lines = [
        f"Net value: ${figures['net_value']:,.2f}",
        f"Securities value: ${figures['securities_value']:,.2f}",
        (
            f"Margin debt: ${-figures['cash']:,.2f}"
            if figures["cash"] < 0
            else f"Cash: ${figures['cash']:,.2f}"
        ),
        f"Current exposure (securities / net value): {figures['exposure_pct']:.1f}%",
        "",
        "Holdings (share of net value; options valued at premium and grouped under the underlying):",
    ]
    for row in figures["positions"]:
        note = " (includes options)" if row["has_options"] else ""
        lines.append(f"- {row['symbol']}: ${row['value']:,.2f}, {row['weight_pct']:.1f}%{note}")
    if risk_profile in RISK_TEXT:
        lines.append(f"\nInvestor's risk preference: {RISK_TEXT[risk_profile]}")
    plan = current_plan or {}
    if plan.get("target_exposure_pct") is not None:
        lines.append(f"Investor's own target exposure so far: {plan['target_exposure_pct']}%")
    if plan.get("max_position_pct") is not None:
        lines.append(f"Investor's own single-name cap so far: {plan['max_position_pct']}%")
    if user_context:
        lines.append(f"Investor's notes: {user_context}")
    return [("system", system), ("user", "\n".join(lines))]


# ---------- Checking the model's numbers ----------


def _clamp(value: Optional[float], low: float, high: float) -> Optional[float]:
    if value is None or value != value:  # NaN
        return None
    return max(low, min(high, float(value)))


def sanitize(result: PositionPlanAiResult, figures: Dict[str, Any]) -> Dict[str, Any]:
    """Hold the model's targets to the rules it was given; weights come from the holdings."""
    exposure = _clamp(result.target_exposure_pct, 0, MAX_EXPOSURE_PCT)
    cap = _clamp(result.max_position_pct, 1, 100)
    if exposure is None or cap is None:
        raise PortfolioAnalysisInvalid("Missing exposure or cap")

    held = {row["symbol"]: row for row in figures["positions"]}
    targets: Dict[str, Dict[str, Any]] = {}
    for item in result.targets:
        symbol = (item.symbol or "").strip().upper()
        pct = _clamp(item.target_pct, 0, cap)
        if symbol not in held or pct is None or symbol in targets:
            continue
        action = item.action if item.action in ("add", "trim", "hold", "exit") else "hold"
        targets[symbol] = {
            "symbol": symbol,
            "target_pct": pct,
            "action": action,
            "reason": item.reason,
        }
    if not targets:
        raise PortfolioAnalysisInvalid("No usable targets")

    total = sum(t["target_pct"] for t in targets.values())
    if total > exposure > 0:
        scale = exposure / total
        for t in targets.values():
            t["target_pct"] *= scale
    elif exposure == 0:
        for t in targets.values():
            t["target_pct"] = 0.0

    rows = []
    for symbol, row in held.items():
        target = targets.get(symbol)
        target_pct = round(target["target_pct"], 1) if target else None
        action = target["action"] if target else None
        if target_pct is not None:
            # The action follows the numbers, not the model's wording.
            diff = target_pct - row["weight_pct"]
            if target_pct == 0:
                action = "exit"
            elif abs(diff) < 0.5:
                action = "hold"
            else:
                action = "add" if diff > 0 else "trim"
        rows.append(
            {
                "symbol": symbol,
                "current_pct": row["weight_pct"],
                "target_pct": target_pct,
                "action": action,
                "reason": (target or {}).get("reason") or None,
            }
        )
    return {
        "summary": result.summary.strip(),
        "target_exposure_pct": round(exposure, 1),
        "max_position_pct": round(cap, 1),
        "current_exposure_pct": figures["exposure_pct"],
        "targets": rows,
        "risks": [r for r in result.risks if r and r.strip()][:6],
        "steps": [s for s in result.steps if s and s.strip()][:6],
    }


async def _structured_call(llm, messages) -> PositionPlanAiResult:
    last: Optional[Exception] = None
    for method in STRUCTURED_METHODS:
        prompt = list(messages)
        if method == "json_mode":
            prompt.append(
                (
                    "system",
                    "Reply with one JSON object only, matching this JSON schema:\n"
                    + json.dumps(PositionPlanAiResult.model_json_schema(), ensure_ascii=False),
                )
            )
        try:
            result = await llm.with_structured_output(PositionPlanAiResult, method=method).ainvoke(
                prompt
            )
        except Exception as e:
            if _is_auth_error(e) or not _is_unsupported(e):
                raise
            logger.info("Structured output method %s unsupported, trying the next: %s", method, e)
            last = e
            continue
        if isinstance(result, PositionPlanAiResult):
            return result
        if isinstance(result, dict):
            return PositionPlanAiResult.model_validate(result)
        last = PortfolioAnalysisInvalid(f"Model returned no structured plan via {method}")
    raise last or PortfolioAnalysisInvalid("Model returned no structured plan")


async def run_position_plan(
    holdings: Dict[str, Any],
    *,
    model_id: Optional[str],
    user_api_keys: Optional[Dict[str, str]],
    locale: str = "zh",
    risk_profile: Optional[str] = None,
    user_context: Optional[str] = None,
    current_plan: Optional[Dict[str, Optional[float]]] = None,
    llm=None,
    timeout: float = TIMEOUT_SECONDS,
) -> Dict[str, Any]:
    """Suggest a position plan with the user's chosen model. Raises; never returns a placeholder."""
    provider, model = _choose_user_model(model_id, user_api_keys)  # AiNotConfigured
    figures = summarize_positions(holdings)  # NoPositions, NonPositiveNetValue
    messages = build_messages(figures, locale, risk_profile, user_context, current_plan)
    from app.services.llm_usage import track_feature

    track_feature("position_plan")
    llm = llm or get_user_llm(
        provider=provider, model=model, temperature=0.2, user_api_keys=user_api_keys
    )
    try:
        result = await asyncio.wait_for(_structured_call(llm, messages), timeout=timeout)
    except asyncio.TimeoutError:
        raise
    except Exception as e:
        if _is_auth_error(e):
            raise AiKeyRejected(str(type(e).__name__)) from e
        if _is_rate_limited(e):
            raise AiRateLimited(str(type(e).__name__)) from e
        if isinstance(e, (PortfolioAnalysisInvalid, ValueError)):
            raise PortfolioAnalysisInvalid(str(type(e).__name__)) from e
        raise
    if not result.summary.strip():
        raise PortfolioAnalysisInvalid("Empty summary")
    return {
        **sanitize(result, figures),
        "model": model_id,
        "analyzed_at": datetime.now(timezone.utc).isoformat(),
    }
