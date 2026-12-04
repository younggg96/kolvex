import unittest

from app.services.plaid import _option_contract_fields
from app.services.portfolio.options import (
    normalize_option_positions,
    normalize_plaid_option,
    parse_occ_symbol,
)


class ParseOccSymbolTest(unittest.TestCase):
    def test_reads_unpadded_symbol(self):
        self.assertEqual(
            parse_occ_symbol("SPCX270617P00050000"),
            {
                "underlying_symbol": "SPCX",
                "option_type": "put",
                "strike_price": 50.0,
                "expiration_date": "2027-06-17",
            },
        )

    def test_reads_space_padded_symbol_and_fractional_strike(self):
        parsed = parse_occ_symbol("SOFI  270115C00022500")
        self.assertEqual(parsed["underlying_symbol"], "SOFI")
        self.assertEqual(parsed["option_type"], "call")
        self.assertEqual(parsed["strike_price"], 22.5)

    def test_rejects_plain_tickers_and_bad_dates(self):
        self.assertIsNone(parse_occ_symbol("AAPL"))
        self.assertIsNone(parse_occ_symbol("AAPL271399C00100000"))


class NormalizePlaidOptionTest(unittest.TestCase):
    def test_contracts_priced_per_contract(self):
        # 1 contract bought for $200 in total, now worth $54 in total.
        result = normalize_plaid_option(1, 54, 200, 54)
        self.assertEqual(result, {"units": 1, "price": 0.54, "average_purchase_price": 2.0})

    def test_contracts_priced_per_share(self):
        result = normalize_plaid_option(2, 1.5, 400, 300)
        self.assertEqual(result, {"units": 2, "price": 1.5, "average_purchase_price": 2.0})

    def test_quantity_counted_in_shares(self):
        result = normalize_plaid_option(300, 0.8, 600, 240)
        self.assertEqual(result, {"units": 3, "price": 0.8, "average_purchase_price": 2.0})

    def test_short_contracts_keep_their_sign(self):
        result = normalize_plaid_option(-2, 120, -500, -240)
        self.assertEqual(result, {"units": -2, "price": 1.2, "average_purchase_price": 2.5})

    def test_without_a_price_nothing_changes(self):
        self.assertIsNone(normalize_plaid_option(1, None, 200, None))


class NormalizeOptionPositionsTest(unittest.TestCase):
    def test_plaid_row_becomes_contracts_and_per_share_premium(self):
        position = {
            "symbol": "SPCX270617P00050000",
            "position_type": "option",
            "units": 1,
            "price": 54,
            "average_purchase_price": 200,
            "open_pnl": -146,
        }
        normalize_option_positions([{"source": "plaid", "portfolio_positions": [position]}])
        self.assertEqual(position["units"], 1)
        self.assertEqual(position["price"], 0.54)
        self.assertEqual(position["average_purchase_price"], 2.0)
        self.assertEqual(position["open_pnl"], -146)
        self.assertEqual(position["underlying_symbol"], "SPCX")
        self.assertEqual(position["strike_price"], 50.0)
        self.assertEqual(position["expiration_date"], "2027-06-17")

    def test_manual_rows_keep_their_numbers(self):
        position = {
            "symbol": "AAPL 250C 2027-01-15",
            "position_type": "option",
            "units": 2,
            "price": 14.1,
            "average_purchase_price": 12.3,
            "open_pnl": 360,
            "underlying_symbol": "AAPL",
        }
        normalize_option_positions([{"source": "manual", "portfolio_positions": [position]}])
        self.assertEqual(position["price"], 14.1)
        self.assertEqual(position["average_purchase_price"], 12.3)

    def test_equities_are_untouched(self):
        position = {"symbol": "AAPL", "position_type": "equity", "units": 1, "price": 200}
        normalize_option_positions([{"source": "plaid", "portfolio_positions": [position]}])
        self.assertEqual(
            position, {"symbol": "AAPL", "position_type": "equity", "units": 1, "price": 200}
        )


class PlaidOptionContractFieldsTest(unittest.TestCase):
    def test_prefers_plaid_option_contract(self):
        fields = _option_contract_fields(
            {
                "ticker_symbol": "SPCX270617P00050000",
                "option_contract": {
                    "contract_type": "put",
                    "expiration_date": "2027-06-17",
                    "strike_price": 50,
                    "underlying_security_ticker": "SPCX",
                },
            }
        )
        self.assertEqual(fields["underlying_symbol"], "SPCX")
        self.assertEqual(fields["option_type"], "put")
        self.assertEqual(fields["strike_price"], 50.0)

    def test_falls_back_to_occ_symbol(self):
        fields = _option_contract_fields({"ticker_symbol": "SPCX270617P00050000"})
        self.assertEqual(fields["expiration_date"], "2027-06-17")
        self.assertEqual(fields["underlying_symbol"], "SPCX")


if __name__ == "__main__":
    unittest.main()
