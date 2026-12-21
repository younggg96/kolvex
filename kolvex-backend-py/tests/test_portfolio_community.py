import asyncio
import unittest

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies.auth import get_current_user_id, get_supabase
from app.api.routes.portfolio import router as portfolio_router
from app.services.portfolio.community import (
    CommunityNotAvailable,
    PortfolioCommunityService,
    get_portfolio_community_service,
)
from app.services.portfolio.privacy import DEFAULT_PRIVACY_SETTINGS


def no_quotes(_symbol):
    return {}


def service_for(db, quotes=no_quotes):
    return PortfolioCommunityService(db, quote_provider=quotes)


class Query:
    def __init__(self, db, name):
        self.db, self.name = db, name
        self.filters, self.patch = [], None

    def select(self, _columns):
        return self

    def eq(self, column, value):
        self.filters.append(lambda row: row.get(column) == value)
        return self

    def in_(self, column, values):
        values = set(values)
        self.filters.append(lambda row: row.get(column) in values)
        return self

    def update(self, patch):
        self.patch = patch
        return self

    def execute(self):
        rows = [r for r in self.db[self.name] if all(f(r) for f in self.filters)]
        if self.patch is not None:
            for row in rows:
                row.update(self.patch)
        return type("Result", (), {"data": [dict(r) for r in rows]})()


class FakeSupabase:
    def __init__(self, db):
        self.db = db

    def table(self, name):
        return Query(self.db, name)


def listed(**overrides):
    return {"list_in_community": True, **overrides}


def seeded():
    return FakeSupabase(
        {
            "portfolio_connections": [
                {
                    "id": "c1",
                    "user_id": "alice",
                    "provider": "plaid",
                    "is_public": True,
                    "privacy_settings": listed(hidden_accounts=["a-secret"]),
                    "last_synced_at": "2026-12-03T10:00:00Z",
                },
                {
                    "id": "c1m",
                    "user_id": "alice",
                    "provider": "manual",
                    "is_public": True,
                    "privacy_settings": {},
                    "last_synced_at": "2026-12-04T10:00:00Z",
                },
                # Public link but never joined the community.
                {
                    "id": "c2",
                    "user_id": "bob",
                    "provider": "plaid",
                    "is_public": True,
                    "privacy_settings": {},
                },
                # Joined once, then turned public sharing off.
                {
                    "id": "c3",
                    "user_id": "carol",
                    "provider": "plaid",
                    "is_public": False,
                    "privacy_settings": listed(),
                },
                # Shares amounts on purpose.
                {
                    "id": "c4",
                    "user_id": "dave",
                    "provider": "plaid",
                    "is_public": True,
                    "privacy_settings": listed(show_total_value=True, show_shares=True),
                    "last_synced_at": "2026-12-01T10:00:00Z",
                },
            ],
            "portfolio_accounts": [
                {"id": "a1", "connection_id": "c1", "account_number": "1234"},
                {"id": "a-secret", "connection_id": "c1"},
                {"id": "a1m", "connection_id": "c1m"},
                {"id": "a2", "connection_id": "c2"},
                {"id": "a3", "connection_id": "c3"},
                {"id": "a4", "connection_id": "c4"},
            ],
            "portfolio_positions": [
                # NVDA held in two accounts: merged into one row.
                {"account_id": "a1", "symbol": "NVDA", "units": 10, "price": 100, "open_pnl": 200},
                {"account_id": "a1m", "symbol": "nvda", "units": 10, "price": 100, "open_pnl": 0},
                {"account_id": "a1", "symbol": "AAPL", "units": 5, "price": 200, "open_pnl": -100},
                {"account_id": "a1", "symbol": "TSLA", "units": 1, "price": 300, "is_hidden": True},
                {"account_id": "a1", "symbol": "CUR:USD", "units": 5000, "price": 1},
                {"account_id": "a-secret", "symbol": "GME", "units": 100, "price": 20},
                {"account_id": "a2", "symbol": "MSFT", "units": 1, "price": 400},
                {"account_id": "a3", "symbol": "AMD", "units": 1, "price": 100},
                {"account_id": "a4", "symbol": "NVDA", "units": 2, "price": 100, "open_pnl": 50},
            ],
            "user_profiles": [
                {"id": "alice", "username": "alice_inv", "email": "alice@example.com"},
                {"id": "dave", "full_name": "Dave", "email": "dave@example.com"},
            ],
        }
    )


def run(coro):
    return asyncio.run(coro)


class CommunityServiceTests(unittest.TestCase):
    def test_lists_only_public_opted_in_members(self):
        result = run(service_for(seeded()).list_members("dave"))
        assert [m["user_id"] for m in result["members"]] == ["alice", "dave"]
        assert result["members"][1]["is_self"] is True
        assert "popular_symbols" not in result

    def test_hidden_positions_accounts_and_cash_are_left_out(self):
        member = run(service_for(seeded()).get_member("alice", "dave"))
        assert [h["symbol"] for h in member["holdings"]] == ["NVDA", "AAPL"]
        nvda = member["holdings"][0]
        # 2000 of 3000 gross; 200 P&L on 1800 cost.
        assert nvda["weight_percent"] == 66.67
        assert nvda["return_percent"] == 11.11
        assert member["return_percent"] == 3.45  # 100 on 2900 cost
        assert member["positions_count"] == 2
        assert member["display_name"] == "alice_inv"
        assert "email" not in member

    def test_defaults_share_proportions_only(self):
        member = run(service_for(seeded()).get_member("alice", "dave"))
        assert member["total_value"] is None and member["total_pnl"] is None
        for holding in member["holdings"]:
            assert holding["units"] is None
            assert holding["market_value"] is None
            assert holding["average_purchase_price"] is None
            assert holding["open_pnl"] is None
            assert "account_id" not in holding and "account_number" not in holding
        assert member["visible"]["weight"] and not member["visible"]["total_value"]
        # The last synced price is market data, not an amount of the owner's.
        assert member["holdings"][0]["price"] == 100
        assert DEFAULT_PRIVACY_SETTINGS["list_in_community"] is False

    def test_auto_sync_only_for_a_connected_plaid_link(self):
        db = seeded()
        # Plaid plus a manual import: the Plaid link is re-synced daily.
        assert run(service_for(db).get_member("alice", "dave"))["auto_sync"] is True
        db.db["portfolio_connections"] = [
            {**c, "provider": "manual"} if c["id"] == "c4" else c
            for c in db.db["portfolio_connections"]
        ]
        assert run(service_for(db).get_member("dave", "alice"))["auto_sync"] is False
        db.db["portfolio_connections"] = [
            {**c, "provider": "plaid", "is_connected": False} if c["id"] == "c4" else c
            for c in db.db["portfolio_connections"]
        ]
        assert run(service_for(db).get_member("dave", "alice"))["auto_sync"] is False

    def test_owner_can_share_amounts(self):
        member = run(service_for(seeded()).get_member("dave", "alice"))
        assert member["total_value"] == 200
        assert member["holdings"][0]["units"] == 2
        assert member["holdings"][0]["market_value"] is None

    def test_shared_cost_is_weighted_by_units_across_accounts(self):
        db = seeded()
        db.db["portfolio_connections"][0]["privacy_settings"] = listed(show_position_cost=True)
        positions = db.db["portfolio_positions"]
        positions[0]["average_purchase_price"] = 80  # 10 units in a1
        positions[1]["average_purchase_price"] = 100  # 10 units in a1m
        member = run(service_for(db).get_member("alice", "dave"))
        nvda = next(h for h in member["holdings"] if h["symbol"] == "NVDA")
        assert nvda["average_purchase_price"] == 90
        assert nvda["units"] is None

    def test_prices_follow_the_latest_quote_like_the_portfolio_page(self):
        def quotes(symbol):
            price = {"NVDA": 150, "AAPL": 200}[symbol]
            return {
                "currency": "USD",
                "quote_type": "EQUITY",
                "current_price": price,
                "market_time": 1764849600,
            }

        member = run(service_for(seeded(), quotes).get_member("alice", "dave"))
        nvda = next(h for h in member["holdings"] if h["symbol"] == "NVDA")
        # Broker P&L 200 at 100 moves by (150 - 100) x 20 units: 1200 on 1800 cost.
        assert nvda["price"] == 150
        assert nvda["price_source"] == "market"
        assert nvda["return_percent"] == 66.67

    def test_unlisted_or_private_members_are_not_found(self):
        service = service_for(seeded())
        assert run(service.get_member("bob", "alice")) is None
        assert run(service.get_member("carol", "alice")) is None
        assert run(service.get_member("nobody", "alice")) is None

    def test_hidden_weights_do_not_leak_through_order(self):
        db = seeded()
        db.db["portfolio_connections"][0]["privacy_settings"] = listed(show_position_weight=False)
        member = run(service_for(db).get_member("alice", "dave"))
        assert [h["symbol"] for h in member["holdings"]] == ["AAPL", "GME", "NVDA"]
        assert all(h["weight_percent"] is None for h in member["holdings"])

    def test_join_makes_public_and_leave_keeps_public_link(self):
        db = seeded()
        service = service_for(db)
        joined = run(service.set_membership("bob", True, {"show_total_value": False}))
        assert joined["listed"] and joined["is_public"]
        assert run(service.get_member("bob", "alice")) is not None

        left = run(service.set_membership("bob", False))
        assert left == {**left, "listed": False, "is_public": True}
        assert run(service.get_member("bob", "alice")) is None

    def test_cannot_join_without_portfolio(self):
        with self.assertRaises(CommunityNotAvailable):
            run(service_for(seeded()).set_membership("nobody", True))


class CommunityRouteTests(unittest.TestCase):
    def client(self, db):
        app = FastAPI()
        app.include_router(portfolio_router, prefix="/api/v1")
        app.dependency_overrides[get_current_user_id] = lambda: "dave"
        app.dependency_overrides[get_portfolio_community_service] = lambda: (service_for(db))
        return TestClient(app)

    def test_routes(self):
        client = self.client(seeded())
        assert client.get("/api/v1/portfolio/community").json()["members_count"] == 2
        assert client.get("/api/v1/portfolio/community/members/bob").status_code == 404
        member = client.get("/api/v1/portfolio/community/members/alice").json()
        assert member["holdings"][0]["symbol"] == "NVDA"
        response = client.put(
            "/api/v1/portfolio/community/membership",
            json={"listed": False, "settings": {"show_shares": True, "list_in_community": True}},
        )
        assert response.status_code == 200
        assert response.json()["listed"] is False
        assert response.json()["settings"]["show_shares"] is True

    def test_requires_login(self):
        app = FastAPI()
        app.include_router(portfolio_router, prefix="/api/v1")
        db = seeded()
        app.dependency_overrides[get_supabase] = lambda: db
        app.dependency_overrides[get_portfolio_community_service] = lambda: (service_for(db))
        response = TestClient(app).get("/api/v1/portfolio/community")
        assert response.status_code in (401, 403)
