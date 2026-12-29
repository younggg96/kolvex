"""Dollar, oil and gold facts: change windows, negative prices and unreadable rows."""

from datetime import date
from types import SimpleNamespace

import pytest

from app.services.market_risk import assets


def test_changes_use_the_last_value_on_or_before_each_start():
    facts = assets.asset_facts(
        [
            (date(2026, 12, 28), 110.0),
            (date(2025, 12, 26), 50.0),  # a year earlier is a Sunday
            (date(2026, 11, 27), 100.0),
            (date(2026, 11, 30), 90.0),
            (date(2026, 12, 24), 88.0),
        ]
    )
    assert (facts["date"], facts["previous_date"]) == ("2026-12-28", "2026-12-24")
    assert (facts["change"], facts["month_change"], facts["year_change"]) == (25.0, 10.0, 120.0)


def test_no_percentage_from_a_negative_price_or_missing_start():
    facts = assets.asset_facts([(date(2020, 4, 20), -36.98), (date(2020, 4, 21), 8.91)])
    assert facts["value"] == 8.91
    assert (facts["change"], facts["month_change"]) == (None, None)


def test_fred_blank_days_are_dropped_and_the_window_is_respected(monkeypatch):
    csv = b"observation_date,DCOILWTICO\n2010-12-31,1\n2026-12-21,84.47\n2026-12-22,86.64\n2026-12-23,\n2026-12-29,9\n"
    response = SimpleNamespace(content=csv, raise_for_status=lambda: None)
    monkeypatch.setattr(assets.httpx, "get", lambda url, **kwargs: response)
    facts = assets.read_asset("oil", date(2011, 1, 3), date(2026, 12, 28))
    assert facts["history"] == [["2026-12-21", 84.47], ["2026-12-22", 86.64]]


def test_too_few_values_raise():
    with pytest.raises(ValueError):
        assets.asset_facts([(date(2026, 12, 28), 1.0)])
