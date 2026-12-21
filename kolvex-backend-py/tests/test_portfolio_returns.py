"""Return % of a shared portfolio: shorts count by the size of their cost, unknown stays unknown."""

import asyncio
import unittest

from app.services.portfolio import PortfolioService
from app.services.portfolio.community import build_member_portfolio

CONNECTION = {
    "id": "c1",
    "user_id": "u1",
    "provider": "manual",
    "is_public": True,
    "privacy_settings": {"show_pnl_percent": True, "show_total_pnl": True},
    "last_synced_at": "2026-12-20T00:00:00Z",
}
ACCOUNTS = [{"id": "a1", "connection_id": "c1"}]


def stock(**overrides):
    # 100 shares bought at $100, now $110: +$1,000 on a $10,000 cost.
    return {
        "id": "p-stock",
        "account_id": "a1",
        "symbol": "AAPL",
        "position_type": "equity",
        "units": 100,
        "price": 110,
        "average_purchase_price": 100,
        "open_pnl": 1000,
        "is_hidden": False,
        **overrides,
    }


def sold_puts(**overrides):
    # Sold 5 puts for $5 a share ($2,500 in), now worth $0.50: +$2,250.
    return {
        "id": "p-put",
        "account_id": "a1",
        "symbol": "AAPL270115P00100000",
        "position_type": "option",
        "units": -5,
        "price": 0.5,
        "average_purchase_price": 5,
        "open_pnl": 2250,
        "is_hidden": False,
        **overrides,
    }


class Query:
    def __init__(self, db, table):
        self.db, self.table, self.filters, self.embed = db, table, [], False

    def select(self, columns="*"):
        self.embed = "portfolio_positions(" in columns
        return self

    def eq(self, key, value):
        self.filters.append(lambda row: row.get(key) == value)
        return self

    def in_(self, key, values):
        self.filters.append(lambda row: row.get(key) in values)
        return self

    def execute(self):
        rows = [dict(r) for r in self.db[self.table] if all(f(r) for f in self.filters)]
        if self.embed:
            for row in rows:
                row["portfolio_positions"] = [
                    dict(p) for p in self.db["portfolio_positions"] if p["account_id"] == row["id"]
                ]
        return type("Result", (), {"data": rows})()


class FakeSupabase:
    def __init__(self, positions):
        self.db = {
            "portfolio_connections": [CONNECTION],
            "portfolio_accounts": ACCOUNTS,
            "portfolio_positions": positions,
        }

    def table(self, name):
        return Query(self.db, name)


def public_holdings(positions):
    service = PortfolioService(FakeSupabase(positions), quote_provider=lambda _symbol: {})
    return asyncio.run(service.get_public_holdings("u1"))


class CommunityReturnTests(unittest.TestCase):
    def member(self, positions, **settings):
        connection = {**CONNECTION, "privacy_settings": {"show_pnl_percent": True, **settings}}
        return build_member_portfolio([connection], ACCOUNTS, positions)

    def test_a_sold_option_has_a_return_on_the_premium_it_brought_in(self):
        holdings = {h["symbol"]: h for h in self.member([stock(), sold_puts()])["holdings"]}
        self.assertEqual(holdings["AAPL270115P00100000"]["return_percent"], 90.0)
        self.assertEqual(holdings["AAPL"]["return_percent"], 10.0)

    def test_a_short_credit_does_not_shrink_the_portfolio_base(self):
        # $3,250 over $10,000 + $2,500, not over $10,000 - $2,500.
        self.assertEqual(self.member([stock(), sold_puts()])["return_percent"], 26.0)

    def test_the_side_of_a_holding_is_shared_while_its_size_stays_private(self):
        holdings = {h["symbol"]: h for h in self.member([stock(), sold_puts()])["holdings"]}
        self.assertIsNone(holdings["AAPL270115P00100000"]["units"])
        self.assertTrue(holdings["AAPL270115P00100000"]["is_short"])
        self.assertFalse(holdings["AAPL"]["is_short"])


class PublicReturnTests(unittest.TestCase):
    def test_return_uses_the_size_of_each_cost(self):
        public = public_holdings([stock(), sold_puts()])
        self.assertEqual(public["total_pnl"], 3250)
        self.assertEqual(public["pnl_percent"], 26.0)

    def test_credits_bigger_than_costs_still_give_a_return_not_zero(self):
        # Only the sold puts: the old formula divided by a negative cost and showed 0%.
        self.assertEqual(public_holdings([sold_puts()])["pnl_percent"], 90.0)

    def test_unknown_pnl_is_not_reported_as_zero(self):
        public = public_holdings([stock(open_pnl=None)])
        self.assertIsNone(public["total_pnl"])
        self.assertIsNone(public["pnl_percent"])

    def test_unknown_pnl_is_left_out_of_both_sides(self):
        public = public_holdings([stock(), sold_puts(open_pnl=None)])
        self.assertEqual(public["total_pnl"], 1000)
        self.assertEqual(public["pnl_percent"], 10.0)


if __name__ == "__main__":
    unittest.main()
