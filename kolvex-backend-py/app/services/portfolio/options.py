"""Put option positions into one shape before anything prices them.

Every reader of a holding treats an option the same way: ``units`` is the number of
contracts (negative when short), ``price`` and ``average_purchase_price`` are the
premium per share, and a contract is 100 shares. Manual imports are stored that way.

Plaid is not. It stores ``quantity``, ``institution_price`` and ``cost_basis`` as the
institution reports them, and institutions disagree: some count contracts and quote the
premium per share, some count contracts and quote the price of a whole contract, and
Plaid's own documentation counts options in shares (contracts x 100). We keep the raw
Plaid numbers in the database and convert them here, on read, using the one figure
every institution agrees on: the position's total value (``open_pnl`` + total cost).

Contract details (underlying, call/put, strike, expiration) are read from the OCC
symbol when the row does not carry them.
"""

import re
from datetime import date
from typing import Any, Dict, List, Optional

OPTION_MULTIPLIER = 100

# OCC symbol: root (1-6 chars), YYMMDD, C/P, strike x 1000 in 8 digits. Some brokers pad
# the root with spaces ("SOFI  270115C00022000"), others do not ("SOFI270115C00022000").
_OCC = re.compile(r"^([A-Z][A-Z0-9.]{0,5})\s*(\d{2})(\d{2})(\d{2})([CP])(\d{8})$")


def parse_occ_symbol(symbol: Any) -> Optional[Dict[str, Any]]:
    """Underlying, type, strike and expiration from an OCC option symbol, or None."""
    match = _OCC.match(str(symbol or "").strip().upper())
    if not match:
        return None
    root, yy, mm, dd, kind, strike = match.groups()
    try:
        expiration = date(2000 + int(yy), int(mm), int(dd))
    except ValueError:
        return None
    return {
        "underlying_symbol": root,
        "option_type": "call" if kind == "C" else "put",
        "strike_price": int(strike) / 1000,
        "expiration_date": expiration.isoformat(),
    }


def _number(value: Any) -> Optional[float]:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value)


def _close(a: float, b: float, tolerance: float = 0.05) -> bool:
    return b != 0 and abs(a / b - 1) <= tolerance


def normalize_plaid_option(
    quantity: Optional[float],
    price: Optional[float],
    cost_basis: Optional[float],
    value: Optional[float],
) -> Optional[Dict[str, float]]:
    """Contracts and per-share premiums from Plaid's raw option numbers.

    ``value`` and ``cost_basis`` are position totals. Returns None when there is not
    enough to tell the units apart.
    """
    if not quantity or price is None:
        return None
    looks_like_shares = abs(quantity) >= OPTION_MULTIPLIER and quantity % OPTION_MULTIPLIER == 0
    if value is not None and price:
        # value = price x quantity means each unit is priced on its own: either the units are
        # shares (premium per share) or contracts (price per contract). value = price x
        # quantity x 100 means contracts priced per share.
        per_unit = _close(abs(value), abs(price * quantity))
        contracts = quantity / OPTION_MULTIPLIER if per_unit and looks_like_shares else quantity
        premium = abs(value) / (abs(contracts) * OPTION_MULTIPLIER)
    else:
        contracts = quantity / OPTION_MULTIPLIER if looks_like_shares else quantity
        premium = abs(price)
    average = (
        abs(cost_basis) / (abs(contracts) * OPTION_MULTIPLIER) if cost_basis is not None else None
    )
    result = {"units": contracts, "price": round(premium, 4)}
    if average is not None:
        result["average_purchase_price"] = round(average, 4)
    return result


def _normalize_position(position: Dict[str, Any], from_plaid: bool) -> None:
    details = parse_occ_symbol(position.get("symbol"))
    if details:
        for key, parsed in details.items():
            if not position.get(key):
                position[key] = parsed
    if not from_plaid:
        return

    quantity = _number(position.get("units"))
    price = _number(position.get("price"))
    average = _number(position.get("average_purchase_price"))
    open_pnl = _number(position.get("open_pnl"))
    # Plaid stores average = cost_basis / quantity and open_pnl = value - cost_basis.
    cost_basis = average * quantity if average is not None and quantity else None
    value = open_pnl + cost_basis if open_pnl is not None and cost_basis is not None else None
    normalized = normalize_plaid_option(quantity, price, cost_basis, value)
    if not normalized:
        return
    position.update(normalized)
    position["fractional_units"] = normalized["units"]


def position_value(position: Dict[str, Any]) -> float:
    """Signed market value of a normalized position: price x units, x100 for options.

    Short positions (negative units) come out negative.
    """
    price = _number(position.get("price")) or 0.0
    units = _number(position.get("units")) or 0.0
    multiplier = OPTION_MULTIPLIER if position.get("position_type") == "option" else 1
    return price * units * multiplier


def normalize_option_positions(accounts: List[Dict[str, Any]]) -> None:
    """Convert every option position in place to contracts and per-share premiums."""
    for account in accounts:
        from_plaid = account.get("source", "plaid") != "manual"
        for position in account.get("portfolio_positions") or []:
            if position.get("position_type") == "option":
                _normalize_position(position, from_plaid)
