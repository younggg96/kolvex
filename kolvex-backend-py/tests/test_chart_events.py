import unittest
from unittest.mock import Mock, PropertyMock, patch

import pandas as pd
from fastapi import HTTPException
from yfinance.exceptions import YFDataException, YFRateLimitError

from app.api.routes.market_data import get_chart_events
from app.core.public_read_cache import PublicReadCacheMiddleware
from app.services.yfinance.client import YFinanceService, clear_market_cache


def ratings_frame(*rows):
    frame = pd.DataFrame(rows, columns=["GradeDate", "Firm", "ToGrade", "FromGrade", "Action"])
    return frame.assign(currentPriceTarget=170.0).set_index("GradeDate")


class ChartEventsTests(unittest.TestCase):
    def setUp(self):
        clear_market_cache()
        self.addCleanup(clear_market_cache)
        self.service = YFinanceService()
        self.ticker = Mock()
        self.service.get_ticker = Mock(return_value=self.ticker)

    def test_reports_are_sorted_with_session_and_gaps_as_null(self):
        zone = "America/New_York"
        self.ticker.get_earnings_dates.return_value = pd.DataFrame(
            {
                "EPS Estimate": [4.5, 0.75, 0.64],
                "Reported EPS": [float("nan"), 0.81, 0.68],
                "Surprise(%)": [float("nan"), 8.52, 5.66],
            },
            index=[
                pd.Timestamp("2027-02-24 12:00", tz=zone),
                pd.Timestamp("2026-11-20 16:00", tz=zone),
                pd.Timestamp("2026-08-28 08:00", tz=zone),
            ],
        )
        reports = self.service.get_report_dates("nvda")
        self.assertEqual(
            [(r["date"], r["session"], r["reported_eps"]) for r in reports],
            [("2026-08-28", "pre", 0.68), ("2026-11-20", "post", 0.81), ("2027-02-24", None, None)],
        )
        self.service.get_report_dates("NVDA")
        self.ticker.get_earnings_dates.assert_called_once()

    def test_only_upgrades_and_downgrades_dated_in_new_york(self):
        self.ticker.upgrades_downgrades = ratings_frame(
            (pd.Timestamp("2026-12-07 10:31"), "Bernstein", "Market Perform", "Outperform", "down"),
            (pd.Timestamp("2026-12-04 02:00"), "Goldman Sachs", "Buy", "", "up"),
            (pd.Timestamp("2026-12-03 13:00"), "UBS", "Buy", "Buy", "main"),
            (pd.Timestamp("2026-12-02 13:00"), "Citi", "Buy", "", "init"),
        )
        self.assertEqual(
            self.service.get_rating_changes("MU"),
            [
                {
                    "date": "2026-12-03",
                    "action": "up",
                    "firm": "Goldman Sachs",
                    "from_grade": None,
                    "to_grade": "Buy",
                },
                {
                    "date": "2026-12-07",
                    "action": "down",
                    "firm": "Bernstein",
                    "from_grade": "Outperform",
                    "to_grade": "Market Perform",
                },
            ],
        )

    def test_a_fund_has_neither_and_an_unreadable_answer_is_not_empty(self):
        self.ticker.get_earnings_dates.return_value = None
        self.ticker.upgrades_downgrades = pd.DataFrame()
        self.assertEqual(self.service.get_report_dates("SPY"), [])
        self.assertEqual(self.service.get_rating_changes("SPY"), [])
        history = PropertyMock(
            side_effect=[
                YFDataException("No upgrade/downgrade history found for X"),
                YFDataException("Failed to parse json response from Yahoo Finance"),
            ]
        )
        type(self.ticker).upgrades_downgrades = history
        self.assertEqual(self.service.get_rating_changes("X"), [])
        with self.assertRaises(YFDataException):
            self.service.get_rating_changes("X")

    def test_one_failed_source_is_null_and_two_are_unavailable(self):
        service = Mock()
        service.get_report_dates.side_effect = YFRateLimitError()
        service.get_rating_changes.return_value = []
        with patch("app.api.routes.market_data.get_yfinance_service", return_value=service):
            response = get_chart_events("mu")
            self.assertEqual(
                (response.symbol, response.earnings, response.ratings), ("MU", None, [])
            )
            service.get_rating_changes.side_effect = YFRateLimitError()
            with self.assertRaises(HTTPException) as raised:
                get_chart_events("mu")
        self.assertEqual(raised.exception.status_code, 503)

    def test_the_public_response_is_cached(self):
        path = "/api/v1/market/chart-events/BRK-B"
        self.assertEqual(
            [ttl for rule, _, ttl in PublicReadCacheMiddleware.PUBLIC if rule.fullmatch(path)], [60]
        )


if __name__ == "__main__":
    unittest.main()
