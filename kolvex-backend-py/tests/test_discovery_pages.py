from datetime import date, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

import pytest

from app.services import discovery_health as health
from app.services import opinion_backtest as bt
from app.services.daily_public_research import ET, daily_id
from app.services.public_equity import mentions, releases, revenue
from app.services.public_rankings import build_rankings
from app.services.site_growth import Visit

TODAY = date(2026, 12, 17)
NOW = datetime(2026, 12, 17, 19, 30, tzinfo=ET)


def test_reactions_require_adjacent_sessions_ignore_estimated_and_undated():
    before = TODAY - timedelta(days=1)
    after = TODAY + timedelta(days=1)
    data = {
        "earnings_dates": [
            dict(date=str(TODAY), eps_estimate=-1, reported_eps=-0.5),
            dict(date=str(after), reported_eps=None),
        ],
        "earnings_history": [dict(date="2026-11-30", reported_eps=11)],
    }
    prices = {before: {"close": 100}, TODAY: {"close": 95}, after: {"close": 103}}
    rows, next_event = releases(data, prices, [before, TODAY], [], TODAY)
    assert len(rows) == 1 and next_event == after and rows[0]["move"] is None
    assert rows[0]["surprise"] == 50
    rows, _ = releases(data, prices, [before, TODAY, after], None, after)
    assert rows[0]["move"] == 3 and rows[0]["prior"] is None


def test_reaction_follows_the_release_session():
    # Thu 10, Fri 11, Mon 14 December 2026.
    days = [date(2026, 12, 10), date(2026, 12, 11), date(2026, 12, 14)]
    prices = {d: {"close": c} for d, c in zip(days, (100, 110, 99))}

    def move(stamp, known=days):
        data = {"earnings_dates": [dict(date=stamp, eps_estimate=1, reported_eps=1)]}
        [row] = releases(data, prices, known, None, TODAY)[0]
        return row["before"], row["after"], row["move"] and round(row["move"], 2)

    assert move("2026-12-11T08:00:00-05:00") == (days[0], days[1], 10)
    assert move("2026-12-11T16:00:00-05:00") == (days[1], days[2], -10)
    # The time is read in New York, whatever offset it was stored with.
    assert move("2026-12-11T21:00:00+00:00") == (days[1], days[2], -10)
    # During the session or without a time: the closes on either side of the day.
    assert move("2026-12-11T12:00:00-05:00") == (days[0], days[2], -1)
    assert move("2026-12-11") == (days[0], days[2], -1)
    # A Saturday report has no session of its own.
    assert move("2026-12-12T08:00:00-05:00") == (days[1], days[2], -10)
    # An after-hours report waits for the next completed session.
    assert move("2026-12-11T16:00:00-05:00", days[:2]) == (days[1], None, None)


def test_revenue_preserves_basis_and_does_not_guess_yoy():
    rows = [
        {"period": "2026-11-30", "Operating Revenue": 110},
        {"period": "2025-11-30", "Operating Revenue": 100},
    ]
    assert revenue(rows)[0]["yoy"] == 10
    assert revenue(rows)[0]["operating"] is True
    rows[0]["Total Revenue"] = 114
    assert revenue(rows)[0]["yoy"] is None


def test_creator_windows_use_eastern_time_and_latest_per_author():
    def call(stamp, stance):
        return dict(channel_id="a", video_published_at=stamp, sentiment=stance)

    rows = [
        call("2026-12-17T02:00:00Z", "bullish"),
        call("2026-12-17T14:30:00Z", "bearish"),
        call("2026-12-16T12:00:00Z", "bearish"),
    ]
    assert [r["stance"] for r in mentions(rows, TODAY, -1)] == ["bullish"]
    assert mentions(rows, TODAY, 1) == []


def test_public_board_filters_non_calls_duplicates_and_incomplete_windows():
    call = dict(
        channel_id="a",
        video_published_at="2026-12-07T16:00:00Z",
        ticker="A",
        sentiment="bearish",
        video_id="a" * 11,
    )
    kept = bt.dedupe_opinions(
        [call, call, dict(call, sentiment="neutral"), dict(call, channel_id="b", video_id=None)]
    )
    dates = ["2026-12-" + str(i).zfill(2) for i in [7, 8, 9, 10, 11, 14, 15, 16]]
    spy = [dict(date=d, open=100, close=101) for d in dates]
    bars = [dict(date=d, open=100, close=90) for d in dates]

    def score(series, minimum=1):
        return build_rankings(kept, {"A": series}, spy, minimum, 0.05)

    result = score(bars)
    assert len(result["7"]) == 1 and not result["30"] and not result["90"]
    row = result["7"][0]
    assert (row["count"], row["hits"], row["excess"], row["drawdown"]) == (1, 1, 11, -10)
    assert not score(bars, 10)["7"] and not score(bars[:3] + bars[4:])["7"]
    bars[-1]["close"] = 100
    assert score(bars)["7"][0]["flat"] == 1 and score(bars)["7"][0]["hits"] == 0


def test_daily_monitor_does_not_claim_failure_before_launch_or_leak_internal_errors():
    result = health.status_rows(NOW.replace(hour=18), [], [None] * 31)
    assert result["days"][0]["state"] == "scheduled" and result["missed"] is None
    assert health.status_rows(NOW, [], [None] * 31)["days"][0]["state"] == "unconfirmed"
    rows = [
        dict(
            id=daily_id(TODAY - timedelta(days=2)),
            status="completed",
            published_at="2026-12-16T00:00:00Z",
            is_published=True,
        ),
        dict(id=daily_id(TODAY), status="failed", error_message="Timeout confidential"),
    ]
    result = health.status_rows(NOW, rows, [None] * 31)
    assert result["missed"] == 1 and result["days"][0]["reason"] == "timeout"
    assert "confidential" not in str(result)
    assert result["days"][3]["state"] == "unknown"


@pytest.mark.asyncio
async def test_check_public_visibility():
    with patch.object(health.httpx, "AsyncClient") as mock:
        page = MagicMock()
        report_id = str(uuid4())
        mock.return_value.__aenter__.return_value.get = AsyncMock(return_value=page)
        page.text = "error"
        assert await health.public_visibility(report_id) is None
        page.text = f'<a href="/research/{report_id}">report</a>'
        assert await health.public_visibility(report_id) is True
        assert await health.public_visibility(str(uuid4())) is False


@pytest.mark.asyncio
async def test_console_no_credentials_and_compare_only_observed_urls(monkeypatch):
    monkeypatch.delenv("GSC_SITE_URL", raising=False)
    assert (await health.search_console(NOW))["status"] == "unconfigured"

    def entry(path, clicks):
        return dict(
            keys=["https://kolvex.app/" + path], clicks=clicks, impressions=200, ctr=clicks / 200
        )

    result = health.search_summary(
        [entry("stocks/A", 3), entry("en/stocks/B", 25), entry("research", 20)],
        [entry("stocks/A", 1), entry("research", 5)],
        [],
    )
    assert len(result["growth"]) == 1 and result["growth"][0]["gain"] == 2
    assert len(result["low"]) == 1
    for path in ("/earnings", "/earnings/NVDA", "/creators/rankings"):
        Visit(visitor=uuid4(), page=path, channel="google", event="view")


def test_search_console_scope_dimensions_windows_and_cache():
    with (
        patch("google.oauth2.service_account.Credentials.from_service_account_file") as creds,
        patch("google.auth.transport.requests.AuthorizedSession") as auth,
    ):
        session = auth.return_value.__enter__.return_value
        session.post.return_value.json.return_value = {"rows": []}
        args = ("sc-domain:example.org", "test-key.json", TODAY, -1)
        data = health._search(*args)
        assert data["status"] == "ready" and health._search(*args) == data
        assert creds.call_args.kwargs["scopes"] == [
            "https://www.googleapis.com/auth/webmasters.readonly"
        ]
        assert session.post.call_count == 3
        calls = session.post.call_args_list
        assert "sc-domain%3Aexample.org" in calls[0].args[0]
        bodies = [call.kwargs["json"] for call in calls]
        assert [b["dimensions"] for b in bodies] == [["page"], ["page"], ["query"]]
        assert bodies[0]["startDate"] == str(TODAY - timedelta(days=27))
        assert bodies[1]["endDate"] == str(TODAY - timedelta(days=28))


@pytest.mark.asyncio
async def test_missing_source_record_and_redis_outage_never_block_claim():
    cache = MagicMock(is_connected=True, key_prefix="prefix:")
    cache._client.set = AsyncMock()
    with patch.object(health, "get_redis", return_value=cache):
        await health.record_check(NOW, ([], None, {}, []))
        assert '"unavailable": ["Reddit"]' in cache._client.set.await_args.args[1]
        cache._client.set.side_effect = RuntimeError("offline")
        await health.record_check(NOW, failure="configuration")


def test_public_close_uses_only_timestamped_regular_prices_at_or_after_session_close():
    from app.services.public_equity import closing_price

    def info(stamp):
        return dict(regularMarketPrice=42, regularMarketTime=stamp.timestamp(), postMarketPrice=60)

    close = NOW.replace(hour=16, minute=0)
    assert closing_price({"close": 41}, info(close), TODAY, NOW) == 41
    assert closing_price({}, info(close), TODAY, NOW) == 42
    assert closing_price({}, info(close - timedelta(seconds=1)), TODAY, NOW) is None
    assert closing_price({}, info(close - timedelta(days=1)), TODAY, NOW) is None
    assert closing_price({}, info(close + timedelta(days=1)), TODAY, NOW) is None
    assert closing_price({}, {"regularMarketPrice": 42}, TODAY, NOW) is None
    assert closing_price({}, {"postMarketPrice": 60}, TODAY, NOW) is None


@pytest.mark.asyncio
@pytest.mark.parametrize("valid", [True, False])
async def test_public_snapshot_keeps_latest_close_change_and_chart_in_sync(valid):
    from app.services import public_equity

    close = NOW.replace(hour=16, minute=0)
    info = dict(
        regularMarketPrice=42,
        regularMarketTime=(close if valid else close - timedelta(minutes=1)).timestamp(),
    )
    bars = {TODAY - timedelta(days=1): {"close": 40}}
    reads = AsyncMock(side_effect=[bars, info, {}, {}, {}, {}, {}])
    with (
        patch.object(public_equity, "read", reads),
        patch.object(public_equity, "get_yfinance_service", return_value=MagicMock()),
        patch.object(public_equity.valuation_service, "request", return_value=(None, {})),
    ):
        result = await public_equity.equity(None, "TEST", NOW)

    assert result["as_of"] == TODAY
    assert result["price"] == (42 if valid else None)
    assert result["daily"] == (5 if valid else None)
    assert result["series"][-1] == {"day": TODAY, "value": result["price"]}
    assert result["series"][-2]["value"] == 40
    assert len(result["series"]) == 63
