"""Batch valuation rows and currency-consistent multiples (no network)."""

import logging
import unittest
from unittest.mock import Mock, patch

from app.services.yfinance import client as yclient
from app.services.yfinance import valuation_metrics as valuation
from app.services.yfinance.client import YFinanceService

logging.getLogger("app.services.yfinance.valuation_metrics").addHandler(logging.NullHandler())
logging.getLogger("app.services.yfinance.valuation_metrics").propagate = False

ACME = {
    "quoteType": "EQUITY",
    "currency": "USD",
    "financialCurrency": "USD",
    "regularMarketPrice": 10.0,
    "marketCap": 12e9,
    "forwardPE": 14.0,
    "trailingPE": 18.0,
    "trailingEps": 0.5,
    "priceToBook": 3.0,
    "priceToSalesTrailing12Months": 6.5,
    "profitMargins": -1.71211,
    # Yahoo's EV left out a share class.
    "enterpriseValue": 1e9,
    "enterpriseToRevenue": 0.5,
    "enterpriseToEbitda": 2.0,
    "totalDebt": 1e9,
    "totalCash": 3e9,
    "totalRevenue": 2e9,
    "ebitda": 0.5e9,
    "fiftyDayAverage": 9.0,
    "twoHundredDayAverage": 11.0,
}
ADR = {
    **ACME,
    "financialCurrency": "CNY",
    "marketCap": 100e9,
    "priceToBook": 60.97,
    "enterpriseValue": -300e9,
    "totalDebt": 7e9,
    "totalCash": 357e9,
    "totalRevenue": 350e9,
    "ebitda": 70e9,
}


class FakeService:
    def __init__(self, infos, sheets=None):
        self.infos, self.sheets = infos, sheets or {}
        self.get_balance_sheet = Mock(side_effect=lambda s, quarterly: self.sheets.get(s, []))

    def get_info(self, symbol):
        value = self.infos[symbol]
        if isinstance(value, Exception):
            raise value
        return value


class MultiplesTests(unittest.TestCase):
    def row(self, info, sheets=None, **extra):
        service = FakeService({"ACME": info, **extra}, {"ACME": sheets or []})
        return valuation.build_valuation(service, "ACME", info)

    def test_same_currency_ev_is_rebuilt_and_book_value_stays_with_the_source(self):
        row = self.row(ACME)
        self.assertEqual(row["ev_to_revenue"], {"value": 5.0, "status": "fair"})
        self.assertEqual(row["ev_to_ebitda"], {"value": 20.0, "status": "fair"})
        self.assertEqual(row["price_to_book"], {"value": 3.0, "status": "fair"})
        self.assertEqual(row["price_to_sales"], {"value": 6.5, "status": "high"})
        self.assertEqual(row["forward_pe"], {"value": 14.0, "status": "low"})
        self.assertEqual(row["size"], "large")
        # A margin beyond -100% is not squeezed into a percentage again.
        self.assertEqual(row["profit_margin"], -1.71211)

    def test_statements_are_converted_before_dividing(self):
        sheets = [
            {"period": "2026-09-30", "Common Stock Equity": 350e9},
            {"period": "2026-06-30", "Common Stock Equity": 1e9},
        ]
        row = self.row(ADR, sheets, **{"CNY=X": {"regularMarketPrice": 7.0}})
        self.assertEqual(row["price_to_sales"]["value"], 2.0)
        self.assertEqual(row["price_to_book"]["value"], 2.0)
        self.assertEqual(row["ev_to_revenue"]["value"], 1.0)
        self.assertEqual(row["ev_to_ebitda"]["value"], 5.0)

    def test_a_missing_exchange_rate_hides_the_ratios_instead_of_mixing_currencies(self):
        for rate in (RuntimeError("down"), {}, {"regularMarketPrice": 0}):
            with self.subTest(rate=rate):
                row = self.row(ADR, **{"CNY=X": rate})
                for key in ("price_to_sales", "price_to_book", "ev_to_revenue", "ev_to_ebitda"):
                    self.assertEqual(row[key], {"value": None, "status": None}, key)
                self.assertEqual(row["market_cap"], 100e9)

    def test_implausible_share_class_book_value_uses_the_balance_sheet(self):
        sheets = [{"period": "2026-09-30", "Common Stock Equity": 8e9}]
        row = self.row({**ACME, "priceToBook": 0.001}, sheets)
        self.assertEqual(row["price_to_book"], {"value": 1.5, "status": "low"})

    def test_negative_multiples_give_a_reason_and_no_number(self):
        row = self.row(
            {
                **ACME,
                "forwardPE": -235.0,
                "trailingPE": None,
                "trailingEps": -1.5,
                "priceToBook": -2.8,
                "ebitda": -1e9,
            }
        )
        self.assertEqual(row["forward_pe"], {"value": None, "status": "loss"})
        self.assertEqual(row["trailing_pe"], {"value": None, "status": "loss"})
        self.assertEqual(row["price_to_book"], {"value": None, "status": "negative_equity"})
        self.assertEqual(row["ev_to_ebitda"], {"value": None, "status": "loss"})
        net_cash = self.row({**ACME, "totalCash": 20e9})
        self.assertEqual(net_cash["ev_to_revenue"], {"value": None, "status": "net_cash"})
        self.assertEqual(net_cash["ev_to_ebitda"], {"value": None, "status": "net_cash"})

    def test_ebitda_above_revenue_is_not_used(self):
        row = self.row({**ACME, "ebitda": 90e9})
        self.assertEqual(row["ev_to_ebitda"], {"value": None, "status": None})

    def test_funds_keep_prices_and_averages_only(self):
        row = self.row({**ACME, "quoteType": "ETF", "trailingPE": 12.7})
        self.assertEqual(row["fifty_day_average"], 9.0)
        self.assertIsNone(row["trailing_pe"]["value"])
        self.assertIsNone(row["market_cap"])


class BatchTests(unittest.TestCase):
    def test_share_classes_failures_and_order(self):
        dead = {**ACME, "regularMarketPrice": 0.0}
        service = FakeService(
            {"BRK-B": ACME, "ACME": ACME, "BAD": RuntimeError("x"), "NONE": {}, "DEAD": dead}
        )
        data = valuation.get_valuations(service, ["brk.b,ACME", "BAD", "none", "DEAD", "ACME"])
        self.assertEqual(list(data["stocks"]), ["BRK.B", "ACME"])
        self.assertEqual(data["stocks"]["BRK.B"]["symbol"], "BRK.B")
        self.assertEqual(data["unavailable"], ["BAD", "NONE", "DEAD"])
        self.assertEqual(data["thresholds"]["forward_pe"], [14, 25])

    def test_symbol_limit(self):
        symbols = [f"S{index}" for index in range(valuation.MAX_SYMBOLS + 1)]
        with self.assertRaises(valuation.TooManySymbolsError):
            valuation.get_valuations(FakeService({}), symbols)


class FinancialsTests(unittest.TestCase):
    def test_stock_page_financials_use_the_same_multiples(self):
        yclient.clear_market_cache()
        self.addCleanup(yclient.clear_market_cache)
        service = YFinanceService()
        infos = {"ADR": ADR, "CNY=X": {"regularMarketPrice": 7.0}}
        sheet = [{"period": "2026-09-30", "Common Stock Equity": 350e9}]
        with (
            patch.object(service, "get_info", side_effect=infos.__getitem__),
            patch.object(service, "get_balance_sheet", return_value=sheet),
        ):
            data = service.get_financials("ADR")
        self.assertEqual(data["price_to_sales"], 2.0)
        self.assertEqual(data["price_to_book"], 2.0)
        self.assertEqual(data["enterprise_value"], 50_000_000_000)
        self.assertEqual(data["ev_to_revenue"], 1.0)
        self.assertEqual(data["ev_to_ebitda"], 5.0)


if __name__ == "__main__":
    unittest.main()
