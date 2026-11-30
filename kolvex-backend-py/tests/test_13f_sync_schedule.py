"""13F holdings sync cadence follows the quarterly SEC filing calendar."""

import unittest
from datetime import datetime
from unittest.mock import patch
from zoneinfo import ZoneInfo

from app.services.sec import holdings_store
from app.services.sec.holdings_store import (
    PEAK_INTERVAL,
    QUIET_INTERVAL,
    SEASON_INTERVAL,
    check_interval,
)

NY = ZoneInfo("America/New_York")


def at(*args):
    return datetime(*args, tzinfo=NY)


class CheckIntervalTest(unittest.TestCase):
    def setUp(self):
        patcher = patch.object(holdings_store, "FIXED_INTERVAL", None)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_hourly_around_each_deadline(self):
        # Deadlines: Feb 14, May 15, Aug 14, Nov 14; peak runs deadline - 10 days .. deadline + 3 days.
        for moment in (
            at(2027, 2, 4, 9),
            at(2027, 2, 17, 20),
            at(2026, 5, 15, 12),
            at(2026, 8, 10),
            at(2026, 11, 14, 23),
        ):
            self.assertEqual(check_interval(moment), PEAK_INTERVAL, moment)

    def test_six_hours_in_rest_of_season(self):
        for moment in (
            at(2026, 10, 1, 1),
            at(2026, 11, 3, 0),
            at(2026, 11, 18, 0),
            at(2026, 11, 27, 12),
            at(2027, 1, 1, 0),
        ):
            self.assertEqual(check_interval(moment), SEASON_INTERVAL, moment)

    def test_daily_between_seasons(self):
        for moment in (at(2026, 11, 29, 12), at(2026, 12, 15), at(2026, 3, 15), at(2026, 6, 20)):
            self.assertEqual(check_interval(moment), QUIET_INTERVAL, moment)

    def test_never_sleeps_past_next_phase(self):
        # Quiet day sleep is cut at midnight ET when the Q4 season opens on Jan 1.
        self.assertEqual(check_interval(at(2026, 12, 31, 22)), 2 * 3600)
        # Season sleep is cut when the peak starts on Nov 4 (deadline Nov 14).
        self.assertEqual(check_interval(at(2026, 11, 3, 23)), 3600)
        self.assertEqual(check_interval(at(2026, 11, 3, 23, 59, 50)), 60)

    def test_fixed_interval_override(self):
        with patch.object(holdings_store, "FIXED_INTERVAL", 900):
            self.assertEqual(check_interval(at(2026, 12, 15)), 900)


if __name__ == "__main__":
    unittest.main()
