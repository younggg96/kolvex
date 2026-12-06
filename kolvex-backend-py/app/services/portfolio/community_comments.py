"""Comments on a community member's shared holdings.

Besides the page itself, members manage comments from Settings (those on
their page and those they wrote) and admins moderate every comment.

Signed-in users comment on a listed member's page, with one level of replies.
Comments show only while the owner is listed in the community; leaving keeps
them stored but hidden. Authors, the owner and admins can delete a comment;
deleting is soft, so replies stay under a "deleted" placeholder. Clients never
touch the table: the backend reads and writes it with the service role.
"""

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Optional

from app.core.supabase import get_supabase_service
from app.services.portfolio.community import PortfolioCommunityService, public_profile
from supabase import Client

TABLE = "portfolio_community_comments"
MAX_LENGTH = 500
PAGE_SIZE = 20
RATE_LIMIT = 5
RATE_WINDOW = timedelta(minutes=1)
_COLUMNS = "id, owner_id, author_id, parent_id, body, created_at, deleted_at"
_ADMIN_COLUMNS = _COLUMNS + ", deleted_by"
MANAGE_SCOPES = ("received", "posted")
ADMIN_STATUSES = ("active", "deleted", "all")


class CommentsNotFound(Exception):
    """The page or comment does not exist, or the owner is not listed."""


class CommentsClosed(Exception):
    """The owner turned comments off."""


class CommentNotAllowed(Exception):
    """The viewer may not delete this comment."""


class CommentInvalid(Exception):
    """Empty or too long, or a reply to something that cannot be replied to."""


class CommentRateLimited(Exception):
    """Too many comments in a short time."""


def clean_body(body: str) -> str:
    text = (body or "").strip()
    if not text or len(text) > MAX_LENGTH:
        raise CommentInvalid(f"Comments are 1 to {MAX_LENGTH} characters")
    return text


class CommunityCommentsService:
    def __init__(
        self,
        supabase: Optional[Client] = None,
        community: Optional[PortfolioCommunityService] = None,
        now: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
    ):
        self.supabase = supabase or get_supabase_service()
        self.community = community or PortfolioCommunityService(self.supabase)
        self.now = now

    async def _run(self, query) -> Any:
        return await asyncio.to_thread(query.execute)

    def _table(self):
        return self.supabase.table(TABLE)

    async def _is_admin(self, user_id: str) -> bool:
        result = await self._run(
            self.supabase.table("user_profiles").select("id, is_admin").eq("id", user_id)
        )
        return bool(result.data and result.data[0].get("is_admin"))

    async def _authors(self, ids: List[str]) -> Dict[str, Dict[str, Any]]:
        if not ids:
            return {}
        result = await self._run(
            self.supabase.table("user_profiles")
            .select("id, username, full_name, avatar_url")
            .in_("id", sorted(set(ids)))
        )
        return {row["id"]: public_profile(row) for row in result.data or []}

    def _shape(
        self, row: Dict[str, Any], authors: Dict[str, Dict], viewer_id: str, admin: bool
    ) -> Dict[str, Any]:
        deleted = row.get("deleted_at") is not None
        author = authors.get(row["author_id"]) or public_profile(None)
        return {
            "id": row["id"],
            "parent_id": row.get("parent_id"),
            "author": {"user_id": row["author_id"], **author},
            "body": None if deleted else row["body"],
            "deleted": deleted,
            "created_at": row["created_at"],
            "is_mine": row["author_id"] == viewer_id,
            "can_delete": not deleted
            and (viewer_id in (row["author_id"], row["owner_id"]) or admin),
        }

    async def list_comments(
        self, owner_id: str, viewer_id: str, before: Optional[str] = None, limit: int = PAGE_SIZE
    ) -> Dict[str, Any]:
        settings = await self.community.listed_settings(owner_id)
        if settings is None:
            raise CommentsNotFound()

        query = (
            self._table()
            .select(_COLUMNS)
            .eq("owner_id", owner_id)
            .is_("parent_id", "null")
            .order("created_at", desc=True)
            .limit(limit + 1)
        )
        if before:
            query = query.lt("created_at", before)
        top = (await self._run(query)).data or []
        has_more = len(top) > limit
        top = top[:limit]

        replies: List[Dict[str, Any]] = []
        if top:
            replies = (
                await self._run(
                    self._table()
                    .select(_COLUMNS)
                    .in_("parent_id", [row["id"] for row in top])
                    .order("created_at")
                )
            ).data or []
        live_replies = [r for r in replies if r.get("deleted_at") is None]

        count = await self._run(
            self._table()
            .select("id", count="exact")
            .eq("owner_id", owner_id)
            .is_("deleted_at", "null")
        )
        authors = await self._authors([r["author_id"] for r in top + replies])
        admin = await self._is_admin(viewer_id)

        comments = []
        for row in top:
            children = [r for r in replies if r["parent_id"] == row["id"]]
            # A deleted comment with nothing left under it is not worth a placeholder.
            if row.get("deleted_at") is not None and not any(
                r["parent_id"] == row["id"] for r in live_replies
            ):
                continue
            comments.append(
                {
                    **self._shape(row, authors, viewer_id, admin),
                    "replies": [
                        self._shape(r, authors, viewer_id, admin)
                        for r in children
                        if r.get("deleted_at") is None
                    ],
                }
            )

        return {
            "comments": comments,
            "next_cursor": top[-1]["created_at"] if has_more and top else None,
            "total": count.count if count.count is not None else len(count.data or []),
            "allow_comments": bool(settings.get("allow_comments")),
        }

    async def create_comment(
        self, owner_id: str, author_id: str, body: str, parent_id: Optional[str] = None
    ) -> Dict[str, Any]:
        text = clean_body(body)
        settings = await self.community.listed_settings(owner_id)
        if settings is None:
            raise CommentsNotFound()
        if not settings.get("allow_comments"):
            raise CommentsClosed()

        if parent_id:
            parent = (
                await self._run(self._table().select(_COLUMNS).eq("id", parent_id))
            ).data or []
            if (
                not parent
                or parent[0]["owner_id"] != owner_id
                or parent[0].get("parent_id")
                or parent[0].get("deleted_at") is not None
            ):
                raise CommentInvalid("You can only reply to a comment on this page")

        since = (self.now() - RATE_WINDOW).isoformat()
        recent = await self._run(
            self._table()
            .select("id", count="exact")
            .eq("author_id", author_id)
            .gte("created_at", since)
        )
        recent_count = recent.count if recent.count is not None else len(recent.data or [])
        if recent_count >= RATE_LIMIT:
            raise CommentRateLimited()

        row = {
            "owner_id": owner_id,
            "author_id": author_id,
            "parent_id": parent_id,
            "body": text,
            "created_at": self.now().isoformat(),
        }
        inserted = (await self._run(self._table().insert(row))).data or []
        saved = inserted[0] if inserted else row
        authors = await self._authors([author_id])
        admin = await self._is_admin(author_id)
        return {**self._shape(saved, authors, author_id, admin), "replies": []}

    async def delete_comment(self, comment_id: str, viewer_id: str) -> None:
        rows = (await self._run(self._table().select(_COLUMNS).eq("id", comment_id))).data or []
        if not rows or rows[0].get("deleted_at") is not None:
            raise CommentsNotFound()
        row = rows[0]
        if viewer_id not in (row["author_id"], row["owner_id"]) and not await self._is_admin(
            viewer_id
        ):
            raise CommentNotAllowed()
        await self._run(
            self._table()
            .update({"deleted_at": self.now().isoformat(), "deleted_by": viewer_id})
            .eq("id", comment_id)
        )

    # -- Management: Settings (own comments) and the admin console ---------------------

    def _flat(
        self, row: Dict[str, Any], profiles: Dict[str, Dict], viewer_id: str, admin: bool
    ) -> Dict[str, Any]:
        """One comment outside its page: who wrote it, on whose page, and what may be done."""
        deleted = row.get("deleted_at") is not None
        return {
            "id": row["id"],
            "parent_id": row.get("parent_id"),
            "owner": {"user_id": row["owner_id"], **(profiles.get(row["owner_id"]) or {})},
            "author": {"user_id": row["author_id"], **(profiles.get(row["author_id"]) or {})},
            # Members never get a deleted comment's text back; admins need it to review.
            "body": row["body"] if admin or not deleted else None,
            "deleted": deleted,
            "deleted_at": row.get("deleted_at"),
            "created_at": row["created_at"],
            "is_mine": row["author_id"] == viewer_id,
            "can_delete": not deleted
            and (admin or viewer_id in (row["author_id"], row["owner_id"])),
            "can_restore": admin and deleted,
        }

    async def _page(
        self, query, viewer_id: str, admin: bool, before: Optional[str], limit: int
    ) -> Dict[str, Any]:
        query = query.order("created_at", desc=True).limit(limit + 1)
        if before:
            query = query.lt("created_at", before)
        rows = (await self._run(query)).data or []
        has_more = len(rows) > limit
        rows = rows[:limit]
        profiles = await self._authors(
            [r["author_id"] for r in rows] + [r["owner_id"] for r in rows]
        )
        return {
            "comments": [self._flat(row, profiles, viewer_id, admin) for row in rows],
            "next_cursor": rows[-1]["created_at"] if has_more and rows else None,
        }

    async def list_mine(
        self,
        user_id: str,
        scope: str = "received",
        before: Optional[str] = None,
        limit: int = PAGE_SIZE,
    ) -> Dict[str, Any]:
        """Comments on the user's own page ("received") or written by them ("posted").

        Works whether or not the user is listed, so they can tidy up after leaving.
        """
        if scope not in MANAGE_SCOPES:
            raise CommentInvalid("Unknown scope")
        column = "owner_id" if scope == "received" else "author_id"
        query = self._table().select(_COLUMNS).eq(column, user_id).is_("deleted_at", "null")
        return await self._page(query, user_id, False, before, limit)

    async def admin_list(
        self,
        admin_id: str,
        status: str = "active",
        search: Optional[str] = None,
        before: Optional[str] = None,
        limit: int = PAGE_SIZE,
    ) -> Dict[str, Any]:
        """Every comment for moderation; the caller must already be checked as an admin."""
        if status not in ADMIN_STATUSES:
            raise CommentInvalid("Unknown status")
        query = self._table().select(_ADMIN_COLUMNS)
        if status == "active":
            query = query.is_("deleted_at", "null")
        elif status == "deleted":
            query = query.not_.is_("deleted_at", "null")
        text = (search or "").strip()
        if text:
            # Escape LIKE wildcards so a search for "50%" matches literally.
            escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            query = query.ilike("body", f"%{escaped}%")
        return await self._page(query, admin_id, True, before, limit)

    async def restore_comment(self, comment_id: str) -> None:
        """Undo a deletion; the caller must already be checked as an admin."""
        rows = (await self._run(self._table().select(_COLUMNS).eq("id", comment_id))).data or []
        if not rows or rows[0].get("deleted_at") is None:
            raise CommentsNotFound()
        await self._run(
            self._table().update({"deleted_at": None, "deleted_by": None}).eq("id", comment_id)
        )


def get_community_comments_service() -> CommunityCommentsService:
    return CommunityCommentsService()
