"""
Portfolio Tools
封装投资组合服务为 LangGraph 工具
支持自动注入当前认证用户的 user_id
"""

import json
import logging
from typing import Any, Dict, List, Optional, Tuple

from langchain_core.tools import tool

from app.core.supabase import get_supabase_service
from app.services.portfolio.cash import cash_amount, is_cash_position
from app.services.portfolio.options import (
    OPTION_MULTIPLIER,
    normalize_option_positions,
    position_value,
)

logger = logging.getLogger(__name__)


def _option_pnl(position: Dict[str, Any], market_value: float) -> Optional[float]:
    """Long options gain as the premium rises, short ones as it falls."""
    average = position.get("average_purchase_price")
    if not isinstance(average, (int, float)) or average <= 0:
        return None
    units = float(position.get("units") or 0)
    cost = abs(average) * abs(units) * OPTION_MULTIPLIER
    return cost - abs(market_value) if units < 0 else abs(market_value) - cost


def option_bias(option_type: Any, units: float) -> Optional[str]:
    """Long call / short put are bullish; long put / short call are bearish."""
    kind = str(option_type or "").lower()
    if kind not in {"call", "put"} or not units:
        return None
    return "bullish" if (kind == "call") == (units > 0) else "bearish"


def summarize_holdings(
    accounts: List[Dict[str, Any]],
) -> Tuple[List[Dict[str, Any]], float, float]:
    """Visible holdings for the agent, their net market value and broker cash.

    Options are normalized first (contracts and per-share premium), the same way the
    holdings API does. Weights divide by the sum of absolute market values, so short
    positions do not shrink the base; their weights come out negative.
    """
    visible = []
    cash_balance = 0.0
    for account in accounts:
        positions = []
        for pos in account.get("portfolio_positions") or []:
            # 跳过隐藏的持仓
            if pos.get("is_hidden", False):
                continue
            # 券商现金（CUR:USD）单独汇总，不算持仓；负数是融资欠款
            if is_cash_position(pos):
                cash_balance += cash_amount(pos)
                continue
            positions.append(dict(pos))
        visible.append({**account, "portfolio_positions": positions})
    normalize_option_positions(visible)

    holdings = []
    total_value = 0.0
    gross = 0.0
    for account in visible:
        for pos in account["portfolio_positions"]:
            units = float(pos.get("units") or 0)
            position_type = pos.get("position_type", "equity")
            is_option = position_type == "option"
            multiplier = OPTION_MULTIPLIER if is_option else 1
            market_value = position_value(pos)
            total_value += market_value
            gross += abs(market_value)

            avg_cost = pos.get("average_purchase_price")
            if is_option:
                gain = _option_pnl(pos, market_value)
            else:
                raw = pos.get("open_pnl")
                gain = float(raw) if isinstance(raw, (int, float)) else None
            cost_basis = (
                abs(float(avg_cost)) * abs(units) * multiplier
                if isinstance(avg_cost, (int, float)) and avg_cost > 0
                else 0.0
            )
            holding = {
                "symbol": pos.get("symbol"),
                "name": pos.get("security_name"),
                "quantity": units,
                "direction": "short" if units < 0 else "long",
                "avg_cost": avg_cost,
                "current_price": pos.get("price"),
                "market_value": round(market_value, 2),
                "gain_loss": round(gain, 2) if gain is not None else None,
                "gain_loss_percent": round(gain / cost_basis * 100, 2)
                if gain is not None and cost_basis > 0
                else None,
                "position_type": position_type,
                "currency": pos.get("currency"),
            }
            if is_option:
                holding.update(
                    {
                        "underlying_symbol": pos.get("underlying_symbol"),
                        "option_type": pos.get("option_type"),
                        "strike_price": pos.get("strike_price"),
                        "expiration_date": pos.get("expiration_date"),
                        "contract_multiplier": OPTION_MULTIPLIER,
                        "bias": option_bias(pos.get("option_type"), units),
                    }
                )
            holdings.append(holding)

    for h in holdings:
        h["weight_percent"] = round(h["market_value"] / gross * 100, 2) if gross > 0 else 0.0
    holdings.sort(key=lambda x: abs(x["market_value"]), reverse=True)
    return holdings, total_value, cash_balance


def _fetch_portfolio(user_id: str) -> str:
    """
    内部函数: 从数据库获取用户持仓数据

    数据模型关系链:
        portfolio_connections (user_id)
            → portfolio_accounts (connection_id)
                → portfolio_positions (account_id)
    """
    if not user_id or not user_id.strip():
        logger.error("_fetch_portfolio called with empty user_id")
        return json.dumps(
            {
                "status": "error",
                "error_type": "missing_user_id",
                "message": "Unable to retrieve portfolio: user authentication context is missing. "
                "This is an internal system error, not the user's fault. "
                "Please apologize and ask the user to try refreshing the page or logging in again.",
            }
        )

    logger.info(f"Fetching portfolio for user_id={user_id}")

    try:
        supabase = get_supabase_service()

        # 1. 获取用户的直连券商缓存
        conn_result = (
            supabase.table("portfolio_connections")
            .select("id, provider")
            .eq("user_id", user_id)
            .execute()
        )

        if not conn_result.data:
            logger.info(f"No broker portfolio found for user_id={user_id}")
            return json.dumps(
                {
                    "status": "empty",
                    "user_id": user_id,
                    "message": "The user has not connected a brokerage account yet, so there is no portfolio data available. "
                    "Suggest the user connect a brokerage via Plaid or import holdings manually from the portfolio page.",
                    "positions": [],
                }
            )

        connections = {row["id"]: row for row in conn_result.data}

        # 2. 通过连接 → 账户 → 持仓关系链查询（Plaid 与手动导入合并）
        accounts_result = (
            supabase.table("portfolio_accounts")
            .select("id, connection_id, portfolio_positions(*)")
            .in_("connection_id", list(connections))
            .execute()
        )

        # 3. 汇总可见持仓：剔除现金行，期权换算成「合约数 + 每股权利金」，算市值、盈亏和权重
        accounts = [
            {
                **account,
                "source": connections.get(account.get("connection_id"), {}).get(
                    "provider", "plaid"
                ),
            }
            for account in accounts_result.data or []
        ]
        holdings, total_value, cash_balance = summarize_holdings(accounts)

        logger.info(
            f"Portfolio query returned {len(holdings)} visible positions for user_id={user_id}"
        )

        if not holdings:
            return json.dumps(
                {
                    "status": "empty",
                    "user_id": user_id,
                    "message": "The user's brokerage account is connected but has no positions yet. "
                    "Suggest the user to sync their portfolio in the Settings page, or check if they have holdings in their brokerage account.",
                    "positions": [],
                }
            )

        return json.dumps(
            {
                "status": "success",
                "user_id": user_id,
                "total_value": round(total_value, 2),
                "cash_balance": round(cash_balance, 2),
                "position_count": len(holdings),
                "holdings": holdings[:20],  # 限制数量
            },
            indent=2,
            default=str,
        )
    except Exception as e:
        logger.error(f"Error getting portfolio for user {user_id}: {e}", exc_info=True)
        return json.dumps(
            {
                "status": "error",
                "error_type": "database_error",
                "message": f"A technical error occurred while fetching portfolio data: {str(e)}. "
                "This is a temporary system issue, not related to the user's identity. "
                "Please apologize and suggest the user try again later.",
            }
        )


@tool
def get_user_portfolio() -> str:
    """Get the current authenticated user's portfolio holdings including stocks, quantities, average cost, current price, gains/losses, and total value.

    This tool automatically uses the current user's identity — no user_id argument needed.
    Call this tool whenever the user asks about their portfolio, holdings, positions, P&L, or invested stocks.

    Returns:
        JSON string with portfolio holdings data including symbol, quantity, avg_cost, current_price, market_value, gain_loss, gain_loss_percent, weight_percent
    """
    # 这个默认实现会被 create_portfolio_tool_for_user() 替换
    logger.warning(
        "Default get_user_portfolio called — user_id was not bound. Check tool creation flow."
    )
    return json.dumps(
        {
            "status": "error",
            "error_type": "tool_not_configured",
            "message": "A temporary system issue prevented loading portfolio data. "
            "This is NOT the user's fault. Please apologize for the inconvenience "
            "and suggest the user try again. If the issue persists, they can try refreshing the page or logging in again.",
        }
    )


def create_portfolio_tool_for_user(user_id: str):
    """
    为指定用户创建一个绑定了 user_id 的 portfolio 工具
    Agent 调用此工具时无需传入 user_id，自动使用当前认证用户
    """
    logger.info(f"Creating portfolio tool bound to user_id={user_id}")

    @tool
    def get_user_portfolio() -> str:
        """Get the current authenticated user's portfolio holdings including stocks, quantities, average cost, current price, gains/losses, and total value.

        This tool automatically uses the current user's identity — no user_id argument needed.
        Call this tool whenever the user asks about their portfolio, holdings, positions, P&L, or invested stocks.

        Returns:
            JSON string with portfolio holdings data including symbol, quantity, avg_cost, current_price, market_value, gain_loss, gain_loss_percent, weight_percent
        """
        return _fetch_portfolio(user_id)

    return get_user_portfolio
