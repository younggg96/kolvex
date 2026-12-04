import asyncio
import unittest
from datetime import datetime

from app.services.portfolio.cash import is_cash_position, split_cash
from app.services.portfolio.estimated_history import NEW_YORK, estimate_history
from app.services.portfolio.service import PortfolioService


def _accounts():
    return [
        {
            "id": "a1",
            "connection_id": "c1",
            "account_name": "Robinhood individual",
            "portfolio_positions": [
                {"symbol": "CUR:USD", "units": -40321.34, "price": 1.0, "currency": "USD"},
                {"symbol": "SQQQ", "units": 17, "price": 43.77, "position_type": "equity"},
                {"symbol": "AAPL", "units": 10, "price": 200.0, "position_type": "equity"},
            ],
        }
    ]


class _Query:
    def __init__(self, data):
        self.data = data

    def __getattr__(self, _name):
        return lambda *args, **kwargs: self

    def execute(self):
        return self


class _Supabase:
    def __init__(self, tables):
        self.tables = tables

    def table(self, name):
        return _Query(self.tables[name])


def _no_quote(symbol):
    return {}


class SplitCashTest(unittest.TestCase):
    def test_cash_rows_are_recognised_by_currency_ticker(self):
        self.assertTrue(is_cash_position({"symbol": "cur:usd"}))
        self.assertFalse(is_cash_position({"symbol": "CURE"}))

    def test_moves_cash_off_positions_onto_account(self):
        accounts = _accounts()
        total = split_cash(accounts)
        self.assertEqual(total, -40321.34)
        account = accounts[0]
        self.assertEqual([p["symbol"] for p in account["portfolio_positions"]], ["SQQQ", "AAPL"])
        self.assertEqual(account["cash_balance"], -40321.34)
        self.assertEqual(account["cash_positions"][0]["currency"], "USD")

    def test_hidden_cash_is_left_out_of_public_totals(self):
        accounts = _accounts()
        accounts[0]["portfolio_positions"][0]["is_hidden"] = True
        self.assertEqual(split_cash(accounts, include_hidden=False), 0)
        self.assertEqual(accounts[0]["cash_positions"], [])

    def test_account_without_cash_reports_zero(self):
        accounts = [{"id": "a2", "portfolio_positions": [{"symbol": "MSFT", "units": 1}]}]
        self.assertEqual(split_cash(accounts), 0)
        self.assertEqual(accounts[0]["cash_balance"], 0)


class HoldingsWithCashTest(unittest.TestCase):
    def test_weights_cover_securities_and_total_includes_cash(self):
        supabase = _Supabase(
            {
                "portfolio_connections": [
                    {"id": "c1", "provider": "plaid", "is_connected": True, "is_public": False}
                ],
                "portfolio_accounts": _accounts(),
            }
        )
        service = PortfolioService(supabase=supabase, quote_provider=_no_quote)
        holdings = asyncio.run(service.get_user_holdings("u1"))
        securities = 17 * 43.77 + 10 * 200.0
        self.assertEqual(holdings["securities_value"], round(securities, 2))
        self.assertEqual(holdings["cash_value"], -40321.34)
        self.assertEqual(holdings["total_value"], round(securities - 40321.34, 2))
        positions = holdings["accounts"][0]["portfolio_positions"]
        self.assertEqual(len(positions), 2)
        self.assertAlmostEqual(sum(p["weight_percent"] for p in positions), 100, places=1)


class HistoryKeepsCashTest(unittest.TestCase):
    def test_estimated_history_holds_cash_flat(self):
        accounts = [{"cash_balance": 500.0, "portfolio_positions": []}]

        def no_history(symbol, start, interval):
            return []

        result = asyncio.run(
            estimate_history(
                accounts, "1M", provider=no_history, now=datetime(2026, 12, 4, 12, tzinfo=NEW_YORK)
            )
        )
        self.assertTrue(result["data"])
        self.assertEqual(result["data"][-1]["value"], 500.0)


if __name__ == "__main__":
    unittest.main()


class ShortWeightTest(unittest.TestCase):
    def test_short_positions_do_not_shrink_the_weight_base(self):
        accounts = _accounts()
        accounts[0]["portfolio_positions"].append(
            {"symbol": "TSLA", "units": -2, "price": 400.0, "position_type": "equity"}
        )
        supabase = _Supabase(
            {
                "portfolio_connections": [
                    {"id": "c1", "provider": "plaid", "is_connected": True, "is_public": False}
                ],
                "portfolio_accounts": accounts,
            }
        )
        service = PortfolioService(supabase=supabase, quote_provider=_no_quote)
        holdings = asyncio.run(service.get_user_holdings("u1"))
        weights = {
            p["symbol"]: p["weight_percent"] for p in holdings["accounts"][0]["portfolio_positions"]
        }
        gross = 17 * 43.77 + 10 * 200.0 + 2 * 400.0
        self.assertEqual(weights["AAPL"], round(2000 / gross * 100, 2))
        self.assertEqual(weights["TSLA"], round(-800 / gross * 100, 2))
        self.assertAlmostEqual(sum(abs(w) for w in weights.values()), 100, places=1)
        # Net value still nets the short out.
        self.assertEqual(holdings["securities_value"], round(17 * 43.77 + 2000 - 800, 2))
