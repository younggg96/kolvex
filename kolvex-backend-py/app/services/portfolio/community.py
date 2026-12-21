"""Community: portfolios their owners chose to list for other signed-in users.

Only portfolios that are public *and* opted into ``list_in_community`` appear.
Positions are merged by ticker across accounts and carry no account names,
numbers or brokers. Hidden accounts and hidden positions are left out entirely
(not even the ticker), and every amount follows the owner's privacy settings;
a field the owner keeps private comes back as ``None`` with ``visible`` false.
Stocks and ETFs are repriced with the latest quote, exactly as on the owner's
Portfolio page (``live_prices.mark_to_market``), so weights and returns match it;
anything that cannot be quoted keeps the broker price from the last sync.
"""

import asyncio
from collections import defaultdict
from typing import Any, Dict, List, Optional

from app.core.supabase import get_supabase_service
from app.services.portfolio.cash import is_cash_position
from app.services.portfolio.live_prices import QuoteProvider, mark_to_market
from app.services.portfolio.options import normalize_option_positions, position_value
from app.services.portfolio.privacy import merged_privacy_settings
from supabase import Client

MAX_MEMBERS = 200
TOP_HOLDINGS = 5

_POSITION_COLUMNS = (
    "account_id, symbol, security_name, units, price, open_pnl, average_purchase_price, "
    "currency, is_hidden, position_type, option_type, strike_price, expiration_date, "
    "underlying_symbol"
)


class CommunityNotAvailable(Exception):
    """The user has no portfolio connected, so there is nothing to list."""


def _number(value: Any) -> Optional[float]:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if number == number and abs(number) != float("inf") else None


def _round(value: Optional[float], digits: int = 2) -> Optional[float]:
    return None if value is None else round(value, digits)


def _cost(pnl: float, value: float) -> float:
    """The amount a position cost: what was paid for a long, what a short brought in.

    ``value - pnl`` is negative for a short (it is a credit), so it is taken as a size.
    """
    return abs(value - pnl)


def _return_percent(pnl: Optional[float], value: float) -> Optional[float]:
    if pnl is None:
        return None
    cost = _cost(pnl, value)
    if cost <= 0:
        return None
    return pnl / cost * 100


def _visibility(settings: Dict[str, Any]) -> Dict[str, bool]:
    return {
        "weight": bool(settings.get("show_position_weight")),
        "return_percent": bool(settings.get("show_pnl_percent")),
        "positions_count": bool(settings.get("show_positions_count")),
        "total_value": bool(settings.get("show_total_value")),
        "total_pnl": bool(settings.get("show_total_pnl")),
        "shares": bool(settings.get("show_shares")),
        "position_value": bool(settings.get("show_position_value")),
        "position_pnl": bool(settings.get("show_position_pnl")),
        "position_cost": bool(settings.get("show_position_cost")),
    }


def build_member_portfolio(
    connections: List[Dict[str, Any]],
    accounts: List[Dict[str, Any]],
    positions: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Merge one owner's visible positions by ticker and apply their privacy settings."""
    ordered = sorted(connections, key=lambda c: (c.get("provider") == "manual", str(c.get("id"))))
    settings = merged_privacy_settings(ordered[0].get("privacy_settings"))
    visible = _visibility(settings)
    hidden_accounts = set(settings.get("hidden_accounts") or [])
    provider = {c["id"]: c.get("provider", "plaid") for c in ordered}

    by_account: Dict[str, Dict[str, Any]] = {}
    for account in accounts:
        if account["id"] in hidden_accounts:
            continue
        by_account[account["id"]] = {
            "source": provider.get(account.get("connection_id"), "plaid"),
            "portfolio_positions": [],
        }
    for position in positions:
        holder = by_account.get(position.get("account_id"))
        if holder is None or position.get("is_hidden") or is_cash_position(position):
            continue
        holder["portfolio_positions"].append(dict(position))
    normalize_option_positions(list(by_account.values()))

    merged: Dict[tuple, Dict[str, Any]] = {}
    for holder in by_account.values():
        for position in holder["portfolio_positions"]:
            symbol = str(position.get("symbol") or "").strip().upper()
            kind = position.get("position_type") or "equity"
            key = (symbol, kind)
            row = merged.setdefault(
                key,
                {
                    "symbol": symbol,
                    "security_name": position.get("security_name"),
                    "position_type": kind,
                    "underlying_symbol": (position.get("underlying_symbol") or "").upper() or None,
                    "option_type": position.get("option_type"),
                    "strike_price": _number(position.get("strike_price")),
                    "expiration_date": position.get("expiration_date"),
                    "_value": 0.0,
                    "_units": 0.0,
                    "_pnl": 0.0,
                    "_pnl_known": True,
                    "_price": None,
                    "_price_source": None,
                    "_price_as_of": None,
                    "_price_session": None,
                    "_cost_sum": 0.0,
                    "_cost_units": 0.0,
                },
            )
            row["_value"] += position_value(position)
            units = _number(position.get("units")) or 0.0
            row["_units"] += units
            price = _number(position.get("price"))
            if price is not None:
                row["_price"] = price
                row["_price_source"] = position.get("price_source")
                row["_price_as_of"] = position.get("price_as_of")
                row["_price_session"] = position.get("price_session")
            average = _number(position.get("average_purchase_price"))
            if average is not None and average > 0 and units:
                row["_cost_sum"] += average * abs(units)
                row["_cost_units"] += abs(units)
            pnl = _number(position.get("open_pnl"))
            if pnl is None:
                row["_pnl_known"] = False
            else:
                row["_pnl"] += pnl

    rows = list(merged.values())
    gross = sum(abs(row["_value"]) for row in rows)
    net = sum(row["_value"] for row in rows)
    known_pnl = [row for row in rows if row["_pnl_known"]]
    total_pnl = sum(row["_pnl"] for row in known_pnl) if known_pnl else None
    # Over the summed size of each cost, so a short's credit never shrinks the base.
    total_cost = sum(_cost(row["_pnl"], row["_value"]) for row in known_pnl)
    total_return = total_pnl / total_cost * 100 if known_pnl and total_cost > 0 else None

    # Order by size only when the owner shares weights; otherwise the order would leak them.
    if visible["weight"]:
        rows.sort(key=lambda row: (-abs(row["_value"]), row["symbol"]))
    else:
        rows.sort(key=lambda row: row["symbol"])

    holdings = []
    for row in rows:
        value = row["_value"]
        pnl = row["_pnl"] if row["_pnl_known"] else None
        weight = value / gross * 100 if gross > 0 else None
        units = row["_units"]
        # Average cost per share (per underlying share for options), weighted by units.
        cost = row["_cost_sum"] / row["_cost_units"] if row["_cost_units"] else None
        holdings.append(
            {
                "symbol": row["symbol"],
                "security_name": row["security_name"],
                "position_type": row["position_type"],
                "underlying_symbol": row["underlying_symbol"],
                "option_type": row["option_type"],
                "strike_price": row["strike_price"],
                "expiration_date": row["expiration_date"],
                "weight_percent": _round(weight) if visible["weight"] else None,
                "return_percent": (
                    _round(_return_percent(pnl, value)) if visible["return_percent"] else None
                ),
                "units": _round(units, 4) if visible["shares"] else None,
                # Only the side, not the size: an option table needs it to say bought or sold.
                "is_short": units < 0,
                "market_value": _round(value) if visible["position_value"] else None,
                "open_pnl": _round(pnl) if visible["position_pnl"] else None,
                # The last synced market price is public information, so it is always shared.
                "price": _round(row["_price"], 4),
                "price_source": row["_price_source"],
                "price_as_of": row["_price_as_of"],
                "price_session": row["_price_session"],
                "average_purchase_price": _round(cost, 4) if visible["position_cost"] else None,
            }
        )

    stamps = [c["last_synced_at"] for c in ordered if c.get("last_synced_at")]
    return {
        "visible": visible,
        "allow_comments": bool(settings.get("allow_comments")),
        "last_synced_at": max(stamps) if stamps else None,
        # A connected Plaid link is re-synced every day; a manual import changes only on re-import.
        "auto_sync": any(
            c.get("provider", "plaid") == "plaid" and c.get("is_connected", True) for c in ordered
        ),
        "positions_count": len(holdings) if visible["positions_count"] else None,
        "return_percent": _round(total_return) if visible["return_percent"] else None,
        "total_value": _round(net) if visible["total_value"] else None,
        "total_pnl": _round(total_pnl) if visible["total_pnl"] else None,
        "holdings": holdings,
    }


def public_profile(profile: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    profile = profile or {}
    name = (profile.get("username") or "").strip() or (profile.get("full_name") or "").strip()
    return {"display_name": name or None, "avatar_url": profile.get("avatar_url") or None}


class PortfolioCommunityService:
    def __init__(
        self, supabase: Optional[Client] = None, quote_provider: Optional[QuoteProvider] = None
    ):
        self.supabase = supabase or get_supabase_service()
        self.quote_provider = quote_provider

    async def _select(self, table: str, columns: str, **filters: Any) -> List[Dict[str, Any]]:
        query = self.supabase.table(table).select(columns)
        for column, value in filters.items():
            if isinstance(value, list):
                if not value:
                    return []
                query = query.in_(column, value)
            else:
                query = query.eq(column, value)
        result = await asyncio.to_thread(query.execute)
        return result.data or []

    async def _listed_connections(self, user_id: Optional[str] = None) -> Dict[str, List[Dict]]:
        filters: Dict[str, Any] = {"is_public": True}
        if user_id:
            filters["user_id"] = user_id
        rows = await self._select(
            "portfolio_connections",
            "id, user_id, provider, is_connected, privacy_settings, last_synced_at",
            **filters,
        )
        grouped: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for row in rows:
            grouped[row["user_id"]].append(row)
        return {
            owner: connections
            for owner, connections in grouped.items()
            if merged_privacy_settings(
                sorted(
                    connections,
                    key=lambda c: (c.get("provider") == "manual", str(c.get("id"))),
                )[0].get("privacy_settings")
            ).get("list_in_community")
        }

    async def _portfolios(self, grouped: Dict[str, List[Dict]]) -> Dict[str, Dict[str, Any]]:
        connection_ids = [c["id"] for connections in grouped.values() for c in connections]
        accounts = await self._select(
            "portfolio_accounts", "id, connection_id", connection_id=connection_ids
        )
        positions = await self._select(
            "portfolio_positions", _POSITION_COLUMNS, account_id=[a["id"] for a in accounts]
        )
        profiles = await self._select(
            "user_profiles", "id, username, full_name, avatar_url", id=list(grouped)
        )
        profile_by_id = {p["id"]: p for p in profiles}

        # Reprice to the latest quote the same way the Portfolio page does (one lookup per ticker).
        synced_at = {
            c["id"]: c.get("last_synced_at")
            for connections in grouped.values()
            for c in connections
        }
        by_account: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for position in positions:
            by_account[position.get("account_id")].append(position)
        await mark_to_market(
            [
                {
                    "synced_at": synced_at.get(a.get("connection_id")),
                    "portfolio_positions": by_account.get(a["id"], []),
                }
                for a in accounts
            ],
            self.quote_provider,
        )

        result = {}
        for owner, connections in grouped.items():
            ids = {c["id"] for c in connections}
            own_accounts = [a for a in accounts if a.get("connection_id") in ids]
            account_ids = {a["id"] for a in own_accounts}
            own_positions = [p for p in positions if p.get("account_id") in account_ids]
            portfolio = build_member_portfolio(connections, own_accounts, own_positions)
            result[owner] = {
                "user_id": owner,
                **public_profile(profile_by_id.get(owner)),
                **portfolio,
            }
        return result

    async def list_members(self, viewer_id: str) -> Dict[str, Any]:
        grouped = await self._listed_connections()
        portfolios = await self._portfolios(grouped)
        members = [p for p in portfolios.values() if p["holdings"]]
        members.sort(key=lambda m: m.get("last_synced_at") or "", reverse=True)
        members = members[:MAX_MEMBERS]

        summaries = []
        for member in members:
            holdings = member.pop("holdings")
            member["top_holdings"] = [
                {
                    "symbol": h["symbol"],
                    "position_type": h["position_type"],
                    "underlying_symbol": h["underlying_symbol"],
                    "weight_percent": h["weight_percent"],
                }
                for h in holdings[:TOP_HOLDINGS]
            ]
            member["is_self"] = member["user_id"] == viewer_id
            summaries.append(member)
        return {
            "members": summaries,
            "members_count": len(summaries),
        }

    async def listed_settings(self, user_id: str) -> Optional[Dict[str, Any]]:
        """The privacy settings of a member listed in the community, or None if not listed."""
        connections = (await self._listed_connections(user_id)).get(user_id)
        if not connections:
            return None
        ordered = sorted(
            connections, key=lambda c: (c.get("provider") == "manual", str(c.get("id")))
        )
        return merged_privacy_settings(ordered[0].get("privacy_settings"))

    async def get_member(self, user_id: str, viewer_id: str) -> Optional[Dict[str, Any]]:
        grouped = await self._listed_connections(user_id)
        if user_id not in grouped:
            return None
        member = (await self._portfolios(grouped))[user_id]
        member["is_self"] = user_id == viewer_id
        return member

    async def get_membership(self, user_id: str) -> Dict[str, Any]:
        connections = await self._select(
            "portfolio_connections", "id, provider, is_public, privacy_settings", user_id=user_id
        )
        if not connections:
            return {"is_connected": False, "listed": False, "is_public": False, "settings": None}
        ordered = sorted(
            connections, key=lambda c: (c.get("provider") == "manual", str(c.get("id")))
        )
        settings = merged_privacy_settings(ordered[0].get("privacy_settings"))
        is_public = bool(ordered[0].get("is_public"))
        return {
            "is_connected": True,
            "is_public": is_public,
            "listed": is_public and bool(settings.get("list_in_community")),
            "settings": settings,
        }

    async def set_membership(
        self, user_id: str, listed: bool, settings: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """Join (also makes the portfolio public) or leave the community.

        Leaving keeps the portfolio's public link as it was; it only stops the listing.
        """
        current = await self.get_membership(user_id)
        if not current["is_connected"]:
            raise CommunityNotAvailable()
        updated = {**current["settings"], **(settings or {}), "list_in_community": listed}
        patch: Dict[str, Any] = {"privacy_settings": updated}
        if listed:
            patch["is_public"] = True
        query = self.supabase.table("portfolio_connections").update(patch).eq("user_id", user_id)
        await asyncio.to_thread(query.execute)
        return await self.get_membership(user_id)


def get_portfolio_community_service() -> PortfolioCommunityService:
    return PortfolioCommunityService()
