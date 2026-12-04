"""Cash held at the broker, kept apart from securities.

Plaid reports an account's cash (or margin debt, when negative) as a holding
whose ticker is ``CUR:<currency>``. Stored that way it would show up as a
position, take a slice of the portfolio weights and get quoted like a stock.
"""

from typing import Any, Dict, List


def is_cash_position(position: Dict[str, Any]) -> bool:
    symbol = str(position.get("symbol") or "").strip().upper()
    return symbol.startswith("CUR:")


def cash_amount(position: Dict[str, Any]) -> float:
    """Cash value of a ``CUR:`` row: units times price, where price is 1 unless reported."""
    units = float(position.get("units") or 0)
    price = position.get("price")
    return units * (float(price) if isinstance(price, (int, float)) and price else 1.0)


def split_cash(accounts: List[Dict[str, Any]], include_hidden: bool = True) -> float:
    """Move cash rows out of each account's positions, in place; returns the total cash.

    Each account gets ``cash_balance`` (rounded to cents; negative means margin
    debt) and ``cash_positions`` (one entry per currency row).
    """
    total = 0.0
    for account in accounts:
        positions = account.get("portfolio_positions") or []
        cash_rows = [p for p in positions if is_cash_position(p)]
        account["portfolio_positions"] = [p for p in positions if not is_cash_position(p)]
        counted = [p for p in cash_rows if include_hidden or not p.get("is_hidden")]
        balance = sum(cash_amount(p) for p in counted)
        account["cash_balance"] = round(balance, 2)
        account["cash_positions"] = [
            {
                "symbol": str(p.get("symbol") or "").upper(),
                "currency": p.get("currency") or str(p.get("symbol") or "")[4:] or "USD",
                "amount": round(cash_amount(p), 2),
            }
            for p in counted
        ]
        total += balance
    return round(total, 2)
