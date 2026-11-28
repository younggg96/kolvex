"""Publicly displayed, admin-set portraits for the person updates feed."""

import logging

from postgrest.exceptions import APIError

from app.schemas.person_updates import person_key
from supabase import Client

logger = logging.getLogger(__name__)


def person_avatars(db: Client, person: str | None = None) -> dict[str, str]:
    """A failure only costs the portraits, not the timeline or share."""
    query = db.table("person_avatars").select("person_key,avatar_url")
    if person is not None:
        query = query.eq("person_key", person_key(person))
    try:
        rows = query.execute().data
    except APIError:
        logger.exception("Person avatars unavailable")
        return {}
    return {row["person_key"]: row["avatar_url"] for row in rows}
