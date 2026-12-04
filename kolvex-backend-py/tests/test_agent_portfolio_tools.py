import unittest

from app.agent.tools.portfolio_tools import option_bias, summarize_holdings
from app.services.portfolio.options import position_value


class OptionBiasTest(unittest.TestCase):
    def test_four_directions(self):
        self.assertEqual(option_bias("call", 1), "bullish")
        self.assertEqual(option_bias("put", -1), "bullish")
        self.assertEqual(option_bias("put", 2), "bearish")
        self.assertEqual(option_bias("CALL", -3), "bearish")
        self.assertIsNone(option_bias(None, 1))
        self.assertIsNone(option_bias("call", 0))


class PositionValueTest(unittest.TestCase):
    def test_options_count_100_shares_and_shorts_are_negative(self):
        self.assertEqual(
            position_value({"price": 2.5, "units": -2, "position_type": "option"}), -500
        )
        self.assertEqual(position_value({"price": 10, "units": 3}), 30)
        self.assertEqual(position_value({"price": None, "units": 3}), 0)


class SummarizeHoldingsTest(unittest.TestCase):
    def _accounts(self):
        return [
            {
                "id": "a1",
                "source": "plaid",
                "portfolio_positions": [
                    {"symbol": "CUR:USD", "units": -1000, "price": 1.0},
                    {
                        "symbol": "AAPL",
                        "units": 10,
                        "price": 200.0,
                        "average_purchase_price": 150.0,
                        "open_pnl": 500.0,
                        "position_type": "equity",
                    },
                    # Plaid row: quantity in shares, price per share, cost_basis 300 total.
                    # Bought at 3.00, now 0.20: a 93% loss must stay a loss.
                    {
                        "symbol": "AAPL270115P00150000",
                        "units": 100,
                        "price": 0.2,
                        "average_purchase_price": 3.0,
                        "open_pnl": -280.0,
                        "position_type": "option",
                    },
                    {"symbol": "HIDE", "units": 1, "price": 1, "is_hidden": True},
                ],
            }
        ]

    def test_normalizes_options_and_keeps_losses(self):
        holdings, total, cash = summarize_holdings(self._accounts())
        self.assertEqual(cash, -1000)
        self.assertEqual([h["symbol"] for h in holdings], ["AAPL", "AAPL270115P00150000"])
        put = holdings[1]
        self.assertEqual(put["quantity"], 1)
        self.assertEqual(put["market_value"], 20.0)
        self.assertEqual(put["gain_loss"], -280.0)
        self.assertEqual(put["gain_loss_percent"], round(-280 / 300 * 100, 2))
        self.assertEqual(put["option_type"], "put")
        self.assertEqual(put["bias"], "bearish")
        self.assertEqual(total, 2020.0)
        self.assertAlmostEqual(sum(h["weight_percent"] for h in holdings), 100, places=1)

    def test_short_option_gains_when_premium_falls(self):
        accounts = [
            {
                "id": "a1",
                "source": "manual",
                "portfolio_positions": [
                    {
                        "symbol": "TSLA270115C00500000",
                        "units": -2,
                        "price": 1.0,
                        "average_purchase_price": 4.0,
                        "position_type": "option",
                    }
                ],
            }
        ]
        holdings, total, _ = summarize_holdings(accounts)
        call = holdings[0]
        self.assertEqual(call["market_value"], -200.0)
        self.assertEqual(call["gain_loss"], 600.0)
        self.assertEqual(call["direction"], "short")
        self.assertEqual(call["bias"], "bearish")
        self.assertEqual(call["weight_percent"], -100.0)
        self.assertEqual(total, -200.0)

    def test_does_not_mutate_input(self):
        accounts = self._accounts()
        summarize_holdings(accounts)
        self.assertEqual(accounts[0]["portfolio_positions"][2]["units"], 100)


if __name__ == "__main__":
    unittest.main()
