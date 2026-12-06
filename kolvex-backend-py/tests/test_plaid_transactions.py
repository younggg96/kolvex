import asyncio
from datetime import date
from unittest.mock import AsyncMock

from app.services import plaid as plaid_module
from app.services.plaid import PlaidService


class FakeTable:
    def __init__(self, sink):
        self.sink = sink

    def upsert(self, rows, on_conflict=None):
        self.sink.append(rows)
        return self

    def execute(self):
        return None


class FakeSupabase:
    def __init__(self):
        self.upserts = []

    def table(self, name):
        assert name == "plaid_investment_transactions"
        return FakeTable(self.upserts)


def page(ids, total, account="A"):
    return {
        "investment_transactions": [
            {"investment_transaction_id": i, "account_id": account, "security_id": f"s{i}"}
            for i in ids
        ],
        "securities": [{"security_id": f"s{i}", "ticker_symbol": f"T{i}"} for i in ids],
        "accounts": [{"account_id": account, "name": "Brokerage"}],
        "total_investment_transactions": total,
    }


def test_fetch_pages_until_total_and_merges_securities(monkeypatch):
    monkeypatch.setattr(plaid_module, "TRANSACTIONS_PAGE_SIZE", 2)
    service = PlaidService(supabase=object())
    service._post = AsyncMock(side_effect=[page([1, 2], 5), page([3, 4], 5), page([5], 5)])

    data = asyncio.run(
        service._fetch_all_investment_transactions("tok", date(2025, 1, 1), date(2026, 12, 1))
    )

    offsets = [c.args[1]["options"]["offset"] for c in service._post.await_args_list]
    assert offsets == [0, 2, 4]
    assert [t["investment_transaction_id"] for t in data["investment_transactions"]] == [
        1,
        2,
        3,
        4,
        5,
    ]
    assert len(data["securities"]) == 5
    assert len(data["accounts"]) == 1


def test_fetch_stops_on_empty_page_and_page_cap(monkeypatch):
    monkeypatch.setattr(plaid_module, "TRANSACTIONS_PAGE_SIZE", 2)
    service = PlaidService(supabase=object())
    service._post = AsyncMock(side_effect=[page([1, 2], 10), page([], 10)])
    data = asyncio.run(
        service._fetch_all_investment_transactions("tok", date(2025, 1, 1), date(2026, 12, 1))
    )
    assert service._post.await_count == 2
    assert len(data["investment_transactions"]) == 2

    monkeypatch.setattr(plaid_module, "TRANSACTIONS_MAX_PAGES", 2)
    service._post = AsyncMock(side_effect=[page([1, 2], 99), page([3, 4], 99), page([5], 99)])
    data = asyncio.run(
        service._fetch_all_investment_transactions("tok", date(2025, 1, 1), date(2026, 12, 1))
    )
    assert service._post.await_count == 2
    assert len(data["investment_transactions"]) == 4


def test_sync_saves_every_page_and_skips_removed_accounts(monkeypatch):
    monkeypatch.setattr(plaid_module, "TRANSACTIONS_PAGE_SIZE", 2)
    supabase = FakeSupabase()
    service = PlaidService(supabase=supabase)
    second = page([3, 4], 5)
    second["investment_transactions"][1]["account_id"] = "GONE"
    service._post = AsyncMock(side_effect=[page([1, 2], 5), second, page([5], 5)])

    count = asyncio.run(
        service._sync_transactions("user", {"item_id": "item"}, "tok", removed={"GONE"})
    )

    assert count == 4
    saved = [row["investment_transaction_id"] for batch in supabase.upserts for row in batch]
    assert saved == [1, 2, 3, 5]
    assert all(len(batch) <= 2 for batch in supabase.upserts)
    assert saved and supabase.upserts[0][0]["symbol"] == "T1"
