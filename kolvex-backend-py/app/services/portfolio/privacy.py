"""Who sees what of a shared portfolio.

The defaults share proportions only (tickers, weights, return %); amounts stay
private until the owner turns them on. ``list_in_community`` is a separate
opt-in: a public portfolio is not listed in the community until its owner asks.
"""

from typing import Any, Dict, Optional

DEFAULT_PRIVACY_SETTINGS: Dict[str, Any] = {
    "show_total_value": False,
    "show_total_pnl": False,
    "show_pnl_percent": True,
    "show_positions_count": True,
    "show_shares": False,
    "show_position_value": False,
    "show_position_pnl": False,
    "show_position_pnl_per_share": False,
    "show_position_weight": True,
    "show_position_cost": False,
    "hidden_accounts": [],
    "list_in_community": False,
    # Other members may comment on a listed portfolio unless the owner turns it off.
    "allow_comments": True,
}


def merged_privacy_settings(stored: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    return {**DEFAULT_PRIVACY_SETTINGS, **(stored or {})}
