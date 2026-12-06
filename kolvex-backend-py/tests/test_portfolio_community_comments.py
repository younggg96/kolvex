import asyncio
import itertools
import unittest
from datetime import datetime, timedelta, timezone

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies.auth import get_current_user_id, get_supabase, verify_admin
from app.api.routes.portfolio import router as portfolio_router
from app.core.supabase import get_supabase_service
from app.services.portfolio.community import PortfolioCommunityService
from app.services.portfolio.community_comments import (
    CommentInvalid,
    CommentNotAllowed,
    CommentRateLimited,
    CommentsClosed,
    CommentsNotFound,
    CommunityCommentsService,
    get_community_comments_service,
)

NOW = datetime(2026, 12, 6, 12, 0, tzinfo=timezone.utc)


class Query:
    def __init__(self, db, name):
        self.db, self.name = db, name
        self.filters, self.patch, self.row = [], None, None
        self.sort, self.cap, self.counted = None, None, False
        self.negate, self.one = False, False

    @property
    def not_(self):
        self.negate = True
        return self

    def _add(self, test):
        negate, self.negate = self.negate, False
        self.filters.append((lambda r: not test(r)) if negate else test)

    def select(self, _columns, count=None):
        self.counted = count == "exact"
        return self

    def eq(self, column, value):
        self.filters.append(lambda r: r.get(column) == value)
        return self

    def in_(self, column, values):
        values = set(values)
        self.filters.append(lambda r: r.get(column) in values)
        return self

    def is_(self, column, value):
        assert value == "null"
        self._add(lambda r: r.get(column) is None)
        return self

    def ilike(self, column, pattern):
        needle = pattern.strip("%").replace("\\%", "%").replace("\\_", "_").lower()
        self._add(lambda r: needle in (r.get(column) or "").lower())
        return self

    def lt(self, column, value):
        self.filters.append(lambda r: r.get(column) < value)
        return self

    def gte(self, column, value):
        self.filters.append(lambda r: r.get(column) >= value)
        return self

    def single(self):
        self.one = True
        return self

    def order(self, column, desc=False):
        self.sort = (column, desc)
        return self

    def limit(self, n):
        self.cap = n
        return self

    def insert(self, row):
        self.row = row
        return self

    def update(self, patch):
        self.patch = patch
        return self

    def execute(self):
        table = self.db.setdefault(self.name, [])
        if self.row is not None:
            row = {"id": f"c{next(self.db['_ids'])}", "deleted_at": None, **self.row}
            table.append(row)
            return type("Result", (), {"data": [dict(row)], "count": None})()
        rows = [r for r in table if all(f(r) for f in self.filters)]
        if self.patch is not None:
            for row in rows:
                row.update(self.patch)
        if self.sort:
            rows.sort(key=lambda r: r[self.sort[0]], reverse=self.sort[1])
        if self.cap is not None:
            rows = rows[: self.cap]
        count = len(rows) if self.counted else None
        data = [dict(r) for r in rows]
        if self.one:
            data = data[0] if data else None
        return type("Result", (), {"data": data, "count": count})()


class FakeSupabase:
    def __init__(self, db):
        self.db = db

    def table(self, name):
        return Query(self.db, name)


def stamp(minutes_ago):
    return (NOW - timedelta(minutes=minutes_ago)).isoformat()


def seeded(**owner_settings):
    return FakeSupabase(
        {
            "_ids": itertools.count(100),
            "portfolio_connections": [
                {
                    "id": "k1",
                    "user_id": "owner",
                    "provider": "plaid",
                    "is_public": True,
                    "privacy_settings": {"list_in_community": True, **owner_settings},
                },
                {
                    "id": "k2",
                    "user_id": "unlisted",
                    "provider": "plaid",
                    "is_public": True,
                    "privacy_settings": {},
                },
            ],
            "user_profiles": [
                {"id": "owner", "username": "owner_inv"},
                {"id": "alice", "username": "alice", "email": "a@example.com"},
                {"id": "bob", "full_name": "Bob"},
                {"id": "admin", "username": "mod", "is_admin": True},
            ],
            "portfolio_community_comments": [
                {
                    "id": "c1",
                    "owner_id": "owner",
                    "author_id": "alice",
                    "parent_id": None,
                    "body": "Why so much NVDA?",
                    "created_at": stamp(30),
                    "deleted_at": None,
                },
                {
                    "id": "c2",
                    "owner_id": "owner",
                    "author_id": "owner",
                    "parent_id": "c1",
                    "body": "Long-term bet.",
                    "created_at": stamp(20),
                    "deleted_at": None,
                },
                {
                    "id": "c3",
                    "owner_id": "owner",
                    "author_id": "bob",
                    "parent_id": None,
                    "body": "Removed",
                    "created_at": stamp(10),
                    "deleted_at": stamp(5),
                },
            ],
        }
    )


def service_for(db):
    return CommunityCommentsService(db, PortfolioCommunityService(db), now=lambda: NOW)


def run(coro):
    return asyncio.run(coro)


class CommunityCommentsTests(unittest.TestCase):
    def test_lists_comments_with_one_level_of_replies(self):
        result = run(service_for(seeded()).list_comments("owner", "bob"))
        # The deleted comment with no replies is left out.
        assert [c["id"] for c in result["comments"]] == ["c1"]
        first = result["comments"][0]
        assert first["author"]["display_name"] == "alice"
        assert "email" not in first["author"]
        assert [r["body"] for r in first["replies"]] == ["Long-term bet."]
        assert first["can_delete"] is False
        assert result["total"] == 2
        assert result["allow_comments"] is True
        assert result["next_cursor"] is None

    def test_deleted_comment_with_replies_keeps_a_placeholder(self):
        db = seeded()
        db.db["portfolio_community_comments"][0]["deleted_at"] = stamp(1)
        first = run(service_for(db).list_comments("owner", "bob"))["comments"][0]
        assert first["deleted"] is True and first["body"] is None
        assert len(first["replies"]) == 1

    def test_pages_by_created_at(self):
        db = seeded()
        service = service_for(db)
        for minute in range(3):
            db.db["portfolio_community_comments"].append(
                {
                    "id": f"p{minute}",
                    "owner_id": "owner",
                    "author_id": "bob",
                    "parent_id": None,
                    "body": f"#{minute}",
                    "created_at": stamp(minute),
                    "deleted_at": None,
                }
            )
        page = run(service.list_comments("owner", "bob", limit=2))
        assert [c["id"] for c in page["comments"]] == ["p0", "p1"]
        rest = run(service.list_comments("owner", "bob", page["next_cursor"], limit=2))
        # The deleted c3 on this page is dropped, so the page comes back short.
        assert [c["id"] for c in rest["comments"]] == ["p2"]
        last = run(service.list_comments("owner", "bob", rest["next_cursor"], limit=2))
        assert [c["id"] for c in last["comments"]] == ["c1"]
        assert last["next_cursor"] is None

    def test_unlisted_members_have_no_comments(self):
        service = service_for(seeded())
        with self.assertRaises(CommentsNotFound):
            run(service.list_comments("unlisted", "bob"))
        with self.assertRaises(CommentsNotFound):
            run(service.create_comment("unlisted", "bob", "hi"))

    def test_post_and_reply(self):
        db = seeded()
        service = service_for(db)
        comment = run(service.create_comment("owner", "bob", "  Nice weights  "))
        assert comment["body"] == "Nice weights"
        assert comment["is_mine"] and comment["can_delete"]
        reply = run(service.create_comment("owner", "alice", "Agreed", comment["id"]))
        assert reply["parent_id"] == comment["id"]

    def test_replies_are_one_level_and_stay_on_the_page(self):
        service = service_for(seeded())
        with self.assertRaises(CommentInvalid):
            run(service.create_comment("owner", "bob", "deeper", "c2"))
        with self.assertRaises(CommentInvalid):
            run(service.create_comment("owner", "bob", "to deleted", "c3"))
        with self.assertRaises(CommentInvalid):
            run(service.create_comment("owner", "bob", "missing", "nope"))

    def test_length_limits(self):
        service = service_for(seeded())
        with self.assertRaises(CommentInvalid):
            run(service.create_comment("owner", "bob", "   "))
        with self.assertRaises(CommentInvalid):
            run(service.create_comment("owner", "bob", "x" * 501))

    def test_closed_comments_can_be_read_not_written(self):
        service = service_for(seeded(allow_comments=False))
        assert run(service.list_comments("owner", "bob"))["allow_comments"] is False
        with self.assertRaises(CommentsClosed):
            run(service.create_comment("owner", "bob", "hi"))

    def test_rate_limit(self):
        service = service_for(seeded())
        for n in range(5):
            run(service.create_comment("owner", "bob", f"#{n}"))
        with self.assertRaises(CommentRateLimited):
            run(service.create_comment("owner", "bob", "one more"))

    def test_who_can_delete(self):
        db = seeded()
        service = service_for(db)
        with self.assertRaises(CommentNotAllowed):
            run(service.delete_comment("c1", "bob"))
        run(service.delete_comment("c2", "owner"))  # the owner, on their own page
        run(service.delete_comment("c1", "alice"))  # the author
        mine = run(service.create_comment("owner", "bob", "x"))
        run(service.delete_comment(mine["id"], "admin"))  # an admin
        rows = {r["id"]: r for r in db.db["portfolio_community_comments"]}
        assert rows["c1"]["deleted_by"] == "alice" and rows["c2"]["deleted_by"] == "owner"
        with self.assertRaises(CommentsNotFound):
            run(service.delete_comment("c1", "alice"))

    def test_owner_sees_delete_on_every_comment(self):
        result = run(service_for(seeded()).list_comments("owner", "owner"))
        first = result["comments"][0]
        assert first["can_delete"] and first["replies"][0]["can_delete"]


class CommentManagementTests(unittest.TestCase):
    def test_received_and_posted_skip_deleted(self):
        service = service_for(seeded())
        received = run(service.list_mine("owner", "received"))
        assert [c["id"] for c in received["comments"]] == ["c2", "c1"]
        assert all(c["can_delete"] for c in received["comments"])
        assert received["comments"][1]["author"]["display_name"] == "alice"
        posted = run(service.list_mine("bob", "posted"))
        assert posted["comments"] == []  # bob's only comment is deleted
        alice = run(service.list_mine("alice", "posted"))["comments"][0]
        assert alice["owner"]["display_name"] == "owner_inv" and alice["is_mine"]

    def test_owner_can_manage_after_leaving_the_community(self):
        db = seeded()
        db.db["portfolio_connections"][0]["privacy_settings"] = {}
        service = service_for(db)
        assert len(run(service.list_mine("owner", "received"))["comments"]) == 2
        run(service.delete_comment("c1", "owner"))

    def test_admin_lists_filters_and_searches(self):
        service = service_for(seeded())
        active = run(service.admin_list("admin", "active"))
        assert {c["id"] for c in active["comments"]} == {"c1", "c2"}
        deleted = run(service.admin_list("admin", "deleted"))["comments"]
        assert [c["id"] for c in deleted] == ["c3"]
        # Admins see a deleted comment's text and can restore it.
        assert deleted[0]["body"] == "Removed" and deleted[0]["can_restore"]
        assert len(run(service.admin_list("admin", "all"))["comments"]) == 3
        found = run(service.admin_list("admin", "all", "nvda"))["comments"]
        assert [c["id"] for c in found] == ["c1"]

    def test_admin_restores(self):
        db = seeded()
        service = service_for(db)
        run(service.restore_comment("c3"))
        assert db.db["portfolio_community_comments"][2]["deleted_at"] is None
        with self.assertRaises(CommentsNotFound):
            run(service.restore_comment("c3"))


class CommunityCommentRouteTests(unittest.TestCase):
    def client(self, db, user="bob"):
        app = FastAPI()
        app.include_router(portfolio_router, prefix="/api/v1")
        app.dependency_overrides[get_current_user_id] = lambda: user
        app.dependency_overrides[get_community_comments_service] = lambda: service_for(db)
        return TestClient(app)

    def test_routes(self):
        db = seeded()
        client = self.client(db)
        base = "/api/v1/portfolio/community"
        assert client.get(f"{base}/members/owner/comments").status_code == 200
        assert client.get(f"{base}/members/unlisted/comments").status_code == 404
        created = client.post(f"{base}/members/owner/comments", json={"body": "hi"})
        assert created.status_code == 201
        assert client.post(f"{base}/members/owner/comments", json={"body": ""}).status_code == 422
        assert (
            client.post(
                f"{base}/members/owner/comments", json={"body": "x", "parent_id": "c2"}
            ).status_code
            == 400
        )
        assert client.delete(f"{base}/comments/c1").status_code == 403
        assert client.delete(f"{base}/comments/{created.json()['id']}").status_code == 204

    def test_closed_and_rate_limited(self):
        base = "/api/v1/portfolio/community/members/owner/comments"
        closed = self.client(seeded(allow_comments=False))
        assert closed.post(base, json={"body": "hi"}).status_code == 403
        client = self.client(seeded())
        codes = [client.post(base, json={"body": f"#{n}"}).status_code for n in range(6)]
        assert codes == [201] * 5 + [429]

    def test_management_routes(self):
        db = seeded()
        base = "/api/v1/portfolio/community"
        owner = self.client(db, "owner")
        assert len(owner.get(f"{base}/comments/mine").json()["comments"]) == 2
        assert owner.get(f"{base}/comments/mine?scope=posted").status_code == 200
        assert owner.get(f"{base}/comments/mine?scope=nope").status_code == 422

        app = FastAPI()
        app.include_router(portfolio_router, prefix="/api/v1")
        app.dependency_overrides[get_current_user_id] = lambda: "admin"
        app.dependency_overrides[verify_admin] = lambda: "admin"
        app.dependency_overrides[get_community_comments_service] = lambda: service_for(db)
        admin = TestClient(app)
        listed = admin.get(f"{base}/admin/comments?status=deleted").json()["comments"]
        assert [c["id"] for c in listed] == ["c3"]
        assert admin.post(f"{base}/admin/comments/c3/restore").status_code == 204
        assert admin.post(f"{base}/admin/comments/c3/restore").status_code == 404

    def test_admin_routes_need_an_admin(self):
        db = seeded()
        app = FastAPI()
        app.include_router(portfolio_router, prefix="/api/v1")
        app.dependency_overrides[get_current_user_id] = lambda: "bob"
        app.dependency_overrides[get_supabase] = lambda: db
        app.dependency_overrides[get_community_comments_service] = lambda: service_for(db)
        app.dependency_overrides[get_supabase_service] = lambda: db
        client = TestClient(app)
        assert client.get("/api/v1/portfolio/community/admin/comments").status_code == 403
        restore = client.post("/api/v1/portfolio/community/admin/comments/c3/restore")
        assert restore.status_code == 403

    def test_requires_login(self):
        app = FastAPI()
        app.include_router(portfolio_router, prefix="/api/v1")
        app.dependency_overrides[get_supabase] = lambda: FakeSupabase({})
        client = TestClient(app)
        response = client.get("/api/v1/portfolio/community/members/owner/comments")
        assert response.status_code in (401, 403)
