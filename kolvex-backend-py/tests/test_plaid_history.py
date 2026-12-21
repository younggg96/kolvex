import asyncio
from datetime import date, datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, call

from app.services import plaid_snapshot_worker as worker
from app.services.plaid import PlaidService
from app.services.plaid_history import (
    calculate_snapshot,
    capture_session,
    daily_refresh_time,
)

SESSION = date(2026, 11, 16)


def holdings_payload():
    return {
        "accounts": [{"account_id": "A"}],
        "securities": [
            {
                "security_id": "stock",
                "ticker_symbol": "PANW",
                "type": "equity",
                "market_identifier_code": "XNAS",
                "iso_currency_code": "USD",
            },
            {"security_id": "cash", "type": "cash"},
        ],
        "holdings": [
            {
                "account_id": "A",
                "security_id": "stock",
                "quantity": 10,
                "iso_currency_code": "USD",
                "institution_price": 100,
                "institution_price_as_of": "2026-11-13",
                "institution_value": 1000,
                "cost_basis": 600,
            },
            {
                "account_id": "A",
                "security_id": "cash",
                "quantity": 20,
                "iso_currency_code": "USD",
                "institution_value": 20,
            },
        ],
    }


def test_stale_broker_quote_uses_same_session_market_close():
    lookup = AsyncMock(return_value=110)
    snapshot = asyncio.run(calculate_snapshot([holdings_payload()], SESSION, lookup))
    assert snapshot == {
        "total_value": 1120,
        "total_cost_basis": 600,
        "unrealized_pnl": 500,
        "positions_count": 2,
        "accounts_count": 1,
    }
    lookup.assert_awaited_once_with("PANW", SESSION)


def test_missing_quote_leaves_a_gap_instead_of_recording_stale_value():
    snapshot = asyncio.run(
        calculate_snapshot([holdings_payload()], SESSION, AsyncMock(return_value=None))
    )
    assert snapshot is None


def test_incomplete_second_account_does_not_save_partial_portfolio():
    complete = holdings_payload()
    complete["holdings"][0]["institution_price_as_of"] = SESSION.isoformat()
    incomplete = holdings_payload()
    del incomplete["holdings"][0]["cost_basis"]
    snapshot = asyncio.run(
        calculate_snapshot([complete, incomplete], SESSION, AsyncMock(return_value=110))
    )
    assert snapshot is None


def test_same_price_on_a_new_date_is_valid():
    payload = holdings_payload()
    payload["holdings"][0]["institution_price_as_of"] = SESSION.isoformat()
    lookup = AsyncMock()
    snapshot = asyncio.run(calculate_snapshot([payload], SESSION, lookup))
    assert snapshot["total_value"] == 1020
    lookup.assert_not_awaited()


def test_session_is_exchange_close_not_sync_date():
    assert capture_session(datetime(2026, 11, 14, 3, tzinfo=timezone.utc)) == date(2026, 11, 13)
    assert capture_session(datetime(2026, 11, 17, 11, tzinfo=timezone.utc)) == SESSION
    assert capture_session(datetime(2026, 11, 16, 17, tzinfo=timezone.utc)) is None
    # Thanksgiving and the following early close.
    assert capture_session(datetime(2026, 11, 27, 3, tzinfo=timezone.utc)) is None
    assert capture_session(datetime(2026, 11, 27, 20, tzinfo=timezone.utc)) == date(2026, 11, 27)


def test_securities_close_can_value_stale_broker_holding_without_external_fallback():
    payload = holdings_payload()
    payload["securities"][0].update(close_price=108, close_price_as_of=SESSION.isoformat())
    lookup = AsyncMock()
    snapshot = asyncio.run(calculate_snapshot([payload], SESSION, lookup))
    assert snapshot["total_value"] == 1100
    assert snapshot["unrealized_pnl"] == 480
    lookup.assert_not_awaited()


def test_capture_skips_existing_day_without_calling_broker():
    service = PlaidService(supabase=object())
    service.has_snapshot = AsyncMock(return_value=True)
    service._post = AsyncMock()
    connection = {
        "id": "connection",
        "user_id": "user",
        "created_at": "2026-11-12T00:00:00Z",
    }
    assert not asyncio.run(service.capture_daily_snapshot(connection, SESSION))
    service._post.assert_not_awaited()


def test_capture_reads_all_items_and_saves_first_valid_snapshot(monkeypatch):
    service = PlaidService(supabase=object())
    connection = {
        "id": "connection",
        "user_id": "user",
        "created_at": "2026-11-12T00:00:00Z",
        "is_connected": True,
    }
    item = {"id": "item", "is_connected": True, "access_token_encrypted": service._encrypt("mock")}
    service.has_snapshot = AsyncMock(return_value=False)
    service._get_items = AsyncMock(return_value=[item])
    service._get_portfolio_connection = AsyncMock(return_value=connection)
    payload = holdings_payload()
    payload["holdings"][0]["institution_price_as_of"] = SESSION.isoformat()
    service._post = AsyncMock(return_value=payload)
    record = AsyncMock(return_value={"snapshot_date": SESSION.isoformat()})
    monkeypatch.setattr(
        "app.services.plaid.get_portfolio_snapshot_service",
        lambda: SimpleNamespace(record_snapshot=record),
    )

    assert asyncio.run(service.capture_daily_snapshot(connection, SESSION))
    service._post.assert_awaited_once_with("/investments/holdings/get", {"access_token": "mock"})
    record.assert_awaited_once_with(
        user_id="user",
        snapshot_date=SESSION,
        replace_existing=False,
        total_value=1020,
        total_cost_basis=600,
        unrealized_pnl=400,
        positions_count=2,
        accounts_count=1,
    )

    service._get_items.side_effect = [[item], [item, {"id": "new", "is_connected": True}]]
    assert not asyncio.run(service.capture_daily_snapshot(connection, SESSION))
    assert record.await_count == 1


def test_worker_runs_once_per_slot_and_retries_next_slot(monkeypatch):
    completed = {}

    async def remember(key, value, ttl):
        completed[key] = value

    redis = SimpleNamespace(
        get=AsyncMock(side_effect=completed.get),
        acquire_lock=AsyncMock(return_value=True),
        release_lock=AsyncMock(),
        set=AsyncMock(side_effect=remember),
    )
    service = object()
    collect = AsyncMock()
    monkeypatch.setattr(worker, "get_redis", lambda: redis)
    monkeypatch.setattr(worker, "PlaidService", lambda: service)
    monkeypatch.setattr(worker, "collect_snapshots", collect)

    async def run():
        await worker.run_snapshot_tick(datetime(2026, 11, 16, 17, tzinfo=timezone.utc))
        await worker.run_snapshot_tick(datetime(2026, 11, 17, 0, tzinfo=timezone.utc))
        await worker.run_snapshot_tick(datetime(2026, 11, 17, 1, tzinfo=timezone.utc))
        await worker.run_snapshot_tick(datetime(2026, 11, 17, 2, tzinfo=timezone.utc))

    asyncio.run(run())
    # The daily sync also runs during the session (no snapshot window, so session None).
    assert collect.await_args_list == [
        call(service, None, datetime(2026, 11, 16, 17, tzinfo=timezone.utc)),
        call(service, SESSION, datetime(2026, 11, 17, 0, tzinfo=timezone.utc)),
        call(service, SESSION, datetime(2026, 11, 17, 2, tzinfo=timezone.utc)),
    ]
    assert redis.release_lock.await_count == 3


class FakeConnectionsQuery:
    def __init__(self, rows):
        self.rows = rows

    def __getattr__(self, name):
        return lambda *args, **kwargs: self

    def execute(self):
        return SimpleNamespace(data=self.rows)


def worker_service(rows):
    service = SimpleNamespace(
        supabase=SimpleNamespace(table=lambda name: FakeConnectionsQuery(rows)),
        sync=AsyncMock(),
        capture_daily_snapshot=AsyncMock(return_value=True),
    )
    return service


def test_daily_refresh_is_4am_new_york_every_calendar_day():
    # Winter (EST): 4am New York is 09:00 UTC; before it, the previous day's 4am still applies.
    assert daily_refresh_time(datetime(2026, 11, 17, 10, tzinfo=timezone.utc)) == datetime(
        2026, 11, 17, 9, tzinfo=timezone.utc
    )
    assert daily_refresh_time(datetime(2026, 11, 17, 8, 59, tzinfo=timezone.utc)) == datetime(
        2026, 11, 16, 9, tzinfo=timezone.utc
    )
    # Weekends count too: Sunday 2026-12-20.
    assert daily_refresh_time(datetime(2026, 12, 20, 12, tzinfo=timezone.utc)) == datetime(
        2026, 12, 20, 9, tzinfo=timezone.utc
    )
    # Summer (EDT): 4am New York is 08:00 UTC.
    assert daily_refresh_time(datetime(2026, 7, 1, 8, tzinfo=timezone.utc)) == datetime(
        2026, 7, 1, 8, tzinfo=timezone.utc
    )


def test_worker_only_snapshots_connections_already_synced_today():
    connection = {
        "id": "c1",
        "user_id": "user-one",
        "created_at": "2026-11-01T00:00:00Z",
        # After 2026-11-16 4am New York (09:00 UTC), the refresh that applies at 21:00 New York.
        "last_synced_at": "2026-11-16T10:00:00+00:00",
    }
    service = worker_service([connection])
    now = datetime(2026, 11, 17, 2, tzinfo=timezone.utc)
    asyncio.run(worker.collect_snapshots(service, SESSION, now))
    service.sync.assert_not_awaited()
    service.capture_daily_snapshot.assert_awaited_once_with(connection, SESSION)


def test_worker_syncs_stale_connections_once_the_refresh_is_due():
    stale = {
        "id": "c1",
        "user_id": "user-stale",
        "created_at": "2026-11-01T00:00:00Z",
        "last_synced_at": "2026-11-14T15:00:00+00:00",
    }
    fresh = {
        "id": "c2",
        "user_id": "user-fresh",
        "created_at": "2026-11-01T00:00:00Z",
        "last_synced_at": "2026-11-17T09:30:00.123456+00:00",
    }
    never = {"id": "c3", "user_id": "user-never", "created_at": "2026-11-01T00:00:00Z"}
    service = worker_service([stale, fresh, never])
    now = datetime(2026, 11, 17, 10, tzinfo=timezone.utc)
    asyncio.run(worker.collect_snapshots(service, SESSION, now))
    assert service.sync.await_args_list == [
        call("user-stale", automated=True),
        call("user-never", automated=True),
    ]
    # The user already refreshed after Plaid's update: only the snapshot may still be due.
    service.capture_daily_snapshot.assert_awaited_once_with(fresh, SESSION)


def test_worker_keeps_going_after_one_user_fails():
    rows = [
        {"id": "c1", "user_id": "user-gone", "created_at": "2026-11-01T00:00:00Z"},
        {"id": "c2", "user_id": "user-error", "created_at": "2026-11-01T00:00:00Z"},
        {"id": "c3", "user_id": "user-ok", "created_at": "2026-11-01T00:00:00Z"},
    ]
    service = worker_service(rows)
    service.sync.side_effect = [
        worker.PlaidNotConnectedError("Plaid is not connected"),
        RuntimeError("Plaid timeout"),
        {"success": True},
    ]
    now = datetime(2026, 11, 17, 10, tzinfo=timezone.utc)
    asyncio.run(worker.collect_snapshots(service, SESSION, now))
    assert service.sync.await_count == 3


def test_worker_syncs_on_weekends_without_a_snapshot():
    # Monday 2026-12-21: Friday's session window closed on Saturday, yet the sync still runs.
    saturday = {
        "id": "c1",
        "user_id": "user-one",
        "created_at": "2026-11-01T00:00:00Z",
        "last_synced_at": "2026-12-19T10:00:00+00:00",
    }
    service = worker_service([saturday])
    now = datetime(2026, 12, 21, 10, tzinfo=timezone.utc)
    assert capture_session(now) is None
    asyncio.run(worker.collect_snapshots(service, None, now))
    assert service.sync.await_args_list == [call("user-one", automated=True)]
    service.capture_daily_snapshot.assert_not_awaited()


class RecordingTable:
    def __init__(self, name, updates):
        self.name = name
        self.updates = updates

    def update(self, values):
        self.updates.append((self.name, values))
        return self

    def eq(self, *args):
        return self

    def execute(self):
        return SimpleNamespace(data=[])


def failing_sync_service():
    updates = []
    supabase = SimpleNamespace(table=lambda name: RecordingTable(name, updates))
    service = PlaidService(supabase=supabase)
    item = {
        "id": "item",
        "item_id": "plaid-item",
        "is_connected": True,
        "access_token_encrypted": service._encrypt("mock"),
    }
    service._get_items = AsyncMock(return_value=[item])
    service._ensure_portfolio_connection = AsyncMock(return_value={"id": "connection"})
    service._post = AsyncMock(side_effect=RuntimeError("INTERNAL_SERVER_ERROR"))
    return service, updates


def test_automated_sync_failure_keeps_the_connection_and_timestamp():
    service, updates = failing_sync_service()
    try:
        asyncio.run(service.sync("user", automated=True))
    except Exception as error:
        assert "INTERNAL_SERVER_ERROR" in str(error)
    else:
        raise AssertionError("a sync where every item failed must raise")
    assert updates == [("plaid_items", {"last_error": "INTERNAL_SERVER_ERROR"})]


def test_manual_sync_failure_still_disconnects_the_item():
    service, updates = failing_sync_service()
    try:
        asyncio.run(service.sync("user"))
    except Exception:
        pass
    assert updates == [
        ("plaid_items", {"last_error": "INTERNAL_SERVER_ERROR", "is_connected": False})
    ]
