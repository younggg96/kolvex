"""Read CME's public FedWatch table, without browser sessions or model calls."""

import asyncio
import logging
import re
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from uuid import uuid4
from zoneinfo import ZoneInfo

import httpx
from bs4 import BeautifulSoup

from app.core.redis import get_redis

logger = logging.getLogger(__name__)
UTC = timezone.utc
SOURCE_URL = "https://www.cmegroup.com/markets/interest-rates/cme-fedwatch-tool.html"
# Public anonymous view linked by CME; no saved insid/qsid or private credentials.
TABLE_URL = "https://cmegroup-tools.quikstrike.net/User/QuikStrikeView.aspx"
CACHE_KEY = "macro:fedwatch:v1"
LEASE_KEY = "macro:fedwatch:refresh"
REFRESH_MINUTES = 15
PROBABILITIES_TAB = "ctl00$MainContent$ucViewControl_IntegratedFedWatchTool$lbPTree"


def parse_fedwatch(content: str, now: datetime) -> dict:
    """Fail closed if CME changes its table; blank cells never become zero odds."""
    soup = BeautifulSoup(content, "html.parser")
    header = soup.find("th", string=lambda s: s and s.strip() == "Meeting Date")
    if not header:
        raise ValueError("fedwatch_meeting_missing")
    cells = header.find_parent("tr").find_next_sibling("tr").find_all("td")
    meeting = datetime.strptime(cells[0].get_text(strip=True), "%d %b %Y").replace(
        hour=14, tzinfo=ZoneInfo("America/New_York")
    )
    if meeting <= now:
        raise ValueError("fedwatch_meeting_expired")
    header = soup.find("th", string=lambda s: s and s.strip() == "Target Rate (bps)")
    if not header:
        raise ValueError("fedwatch_distribution_missing")
    table = header.find_parent("table")
    columns = header.find_parent("tr").find_next_sibling("tr")
    labels = [cell.get_text(" ", strip=True) for cell in columns.find_all("th")]
    if len(labels) != 4 or not labels[0].startswith("Now"):
        raise ValueError("fedwatch_current_column_missing")
    stamp = re.search(
        r"Data as of\s+(\d{1,2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2}) CT",
        table.get_text(" ", strip=True),
    )
    if not stamp:
        raise ValueError("fedwatch_timestamp_missing")
    as_of = (
        datetime.strptime(stamp[1], "%d %b %Y %H:%M:%S")
        .replace(tzinfo=ZoneInfo("America/Chicago"))
        .astimezone(UTC)
    )
    if as_of > now + timedelta(minutes=5) or as_of >= meeting:
        raise ValueError("fedwatch_timestamp_invalid")
    outcomes, current = [], None
    seen = set()
    for row in table.find_all("tr"):
        cells = row.find_all("td", recursive=False)
        if len(cells) != 5:
            continue
        label = cells[0].get_text(strip=True)
        match = re.fullmatch(r"(\d+)\s*-\s*(\d+)(?:\s*\(Current\))?", label)
        if not match:
            raise ValueError("fedwatch_range_invalid")
        lower, upper = map(int, match.groups())
        if upper - lower != 25 or lower in seen:
            raise ValueError("fedwatch_range_invalid")
        seen.add(lower)
        if "(Current)" in label:
            if current is not None:
                raise ValueError("fedwatch_current_duplicate")
            current = {"lower_bp": lower, "upper_bp": upper}
        value = cells[1].get_text(strip=True)
        if not value:
            continue
        if not re.fullmatch(r"\d+(?:\.\d+)?\s*%", value):
            raise ValueError("fedwatch_probability_invalid")
        probability = float(value.replace("%", ""))
        if not 0 <= probability <= 100:
            raise ValueError("fedwatch_probability_invalid")
        outcomes.append({"lower_bp": lower, "upper_bp": upper, "probability": probability})
    if not current or not outcomes or abs(sum(x["probability"] for x in outcomes) - 100) > 0.5:
        raise ValueError("fedwatch_distribution_incomplete")
    if not any(x["lower_bp"] == current["lower_bp"] for x in outcomes):
        raise ValueError("fedwatch_current_probability_missing")
    probabilities = {"cut_25": 0.0, "cut_50_plus": 0.0, "unchanged": 0.0, "hike": 0.0}
    for item in outcomes:
        delta = item["lower_bp"] - current["lower_bp"]
        if delta % 25:
            raise ValueError("fedwatch_range_misaligned")
        key = (
            "cut_25"
            if delta == -25
            else "cut_50_plus"
            if delta <= -50
            else "hike"
            if delta > 0
            else "unchanged"
        )
        probabilities[key] += item["probability"]
    probabilities = {k: round(v, 2) for k, v in probabilities.items()}
    probabilities["cut"] = round(probabilities["cut_25"] + probabilities["cut_50_plus"], 2)
    return {
        "source": "CME FedWatch",
        "source_url": SOURCE_URL,
        "meeting_date": meeting.date().isoformat(),
        "decision_at": meeting.astimezone(UTC).isoformat(),
        "as_of": as_of.isoformat(),
        "current_target": current,
        "probabilities": probabilities,
        "outcomes": sorted(outcomes, key=lambda x: x["lower_bp"]),
    }


def parse_meeting_path(content: str, next_meeting: str) -> list[dict]:
    """Conditional probabilities for every listed FOMC meeting, validated row by row."""
    soup = BeautifulSoup(content, "html.parser")
    title = soup.find(string=lambda s: s and "Conditional Meeting Probabilities" in s)
    if not title:
        raise ValueError("fedwatch_path_missing")
    rows = title.find_parent("table").find_all("tr")
    header = next(
        (r for r in rows if r.find("th", string=lambda s: s and s.strip() == "Meeting Date")),
        None,
    )
    if header is None:
        raise ValueError("fedwatch_path_header_missing")
    ranges = []
    for cell in header.find_all("th")[1:]:
        match = re.fullmatch(r"(\d+)\s*-\s*(\d+)", cell.get_text(strip=True))
        if not match:
            raise ValueError("fedwatch_path_range_invalid")
        lower, upper = map(int, match.groups())
        if upper - lower != 25 or (ranges and lower != ranges[-1][1]):
            raise ValueError("fedwatch_path_range_invalid")
        ranges.append((lower, upper))
    if not ranges:
        raise ValueError("fedwatch_path_range_invalid")
    meetings = []
    for row in rows[rows.index(header) + 1 :]:
        cells = [c.get_text(strip=True) for c in row.find_all("td", recursive=False)]
        if not cells:
            continue
        if len(cells) != len(ranges) + 1:
            raise ValueError("fedwatch_path_row_invalid")
        date = datetime.strptime(cells[0], "%m/%d/%Y").date().isoformat()
        if meetings and date <= meetings[-1]["meeting_date"]:
            raise ValueError("fedwatch_path_order_invalid")
        outcomes = []
        for (lower, upper), value in zip(ranges, cells[1:]):
            if not re.fullmatch(r"\d+(?:\.\d+)?%", value):
                raise ValueError("fedwatch_path_probability_invalid")
            probability = float(value[:-1])
            if probability > 100:
                raise ValueError("fedwatch_path_probability_invalid")
            outcomes.append({"lower_bp": lower, "upper_bp": upper, "probability": probability})
        if abs(sum(x["probability"] for x in outcomes) - 100) > 0.5:
            raise ValueError("fedwatch_path_distribution_incomplete")
        expected = sum(x["probability"] * (x["lower_bp"] + x["upper_bp"]) / 2 for x in outcomes)
        meetings.append(
            {
                "meeting_date": date,
                "expected_bp": round(expected / 100, 1),
                "outcomes": outcomes,
            }
        )
    if not meetings or meetings[0]["meeting_date"] != next_meeting:
        raise ValueError("fedwatch_path_meeting_mismatch")
    return meetings


def _postback_form(content: str, target: str) -> tuple[str, dict]:
    soup = BeautifulSoup(content, "html.parser")
    form = soup.find("form")
    if not form or not form.get("action"):
        raise ValueError("fedwatch_form_missing")
    fields = {
        field["name"]: field.get("value", "")
        for field in form.find_all("input", type="hidden")
        if field.get("name")
    }
    fields.update({"__EVENTTARGET": target, "__EVENTARGUMENT": ""})
    return form["action"], fields


class FedWatchService:
    def __init__(self):
        self._snapshot = None
        self._lock = asyncio.Lock()

    async def _stored(self):
        return await get_redis().get_json(CACHE_KEY) or self._snapshot

    async def _fetch(self, now):
        async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:

            async def read(method, url, **kwargs):
                async with client.stream(method, url, **kwargs) as response:
                    response.raise_for_status()
                    content = bytearray()
                    async for chunk in response.aiter_bytes():
                        content.extend(chunk)
                        if len(content) > 2_000_000:
                            raise ValueError("fedwatch_response_too_large")
                return content.decode("utf-8")

            current = await read(
                "GET",
                TABLE_URL,
                params={"viewitemid": "IntegratedFedWatchTool", "userId": "lwolf"},
                headers={"Referer": SOURCE_URL},
            )
            data = await asyncio.to_thread(parse_fedwatch, current, now)
            # The all-meetings table is a postback of the same anonymous page view; the
            # next-meeting snapshot stays usable when only this second table fails.
            try:
                action, form = _postback_form(current, PROBABILITIES_TAB)
                path = await read(
                    "POST",
                    httpx.URL(TABLE_URL).join(action),
                    data=form,
                    headers={"Referer": TABLE_URL},
                )
                data["meetings"] = await asyncio.to_thread(
                    parse_meeting_path, path, data["meeting_date"]
                )
            except Exception:
                logger.warning("CME FedWatch meeting path unavailable")
                data["meetings"] = None
        return data

    async def refresh(self, now=None):
        now = now or datetime.now(UTC)
        async with self._lock:
            stored = await self._stored()
            if stored and now < datetime.fromisoformat(stored["retry_at"]):
                return
            redis, token = get_redis(), str(uuid4())
            if redis.is_connected and not await redis.acquire_lock(LEASE_KEY, token, ttl=60):
                return
            try:
                stored = await self._stored()
                if stored and now < datetime.fromisoformat(stored["retry_at"]):
                    return
                try:
                    data = await asyncio.wait_for(self._fetch(now), timeout=25)
                    if stored and stored.get("as_of") and data["as_of"] < stored["as_of"]:
                        raise ValueError("fedwatch_snapshot_regressed")
                    snapshot = {**data, "status": "ready", "fetched_at": now.isoformat()}
                    delay = REFRESH_MINUTES
                except Exception:
                    logger.warning("CME FedWatch refresh failed; retaining labelled snapshot")
                    snapshot = (
                        deepcopy(stored)
                        if stored
                        else {
                            "source": "CME FedWatch",
                            "source_url": SOURCE_URL,
                            "fetched_at": None,
                            "as_of": None,
                            "probabilities": None,
                            "outcomes": [],
                        }
                    )
                    snapshot["status"] = "stale" if snapshot.get("probabilities") else "unavailable"
                    delay = 5
                snapshot["retry_at"] = (now + timedelta(minutes=delay)).isoformat()
                snapshot["refresh_minutes"] = REFRESH_MINUTES
                self._snapshot = snapshot
                await redis.set_json(CACHE_KEY, snapshot, ttl=86400 * 7)
            finally:
                if redis.is_connected:
                    await redis.release_lock(LEASE_KEY, token)

    async def get_snapshot(self, now=None):
        now = now or datetime.now(UTC)
        await self.refresh(now)
        snapshot = deepcopy(await self._stored())
        if not snapshot:
            return {
                "status": "pending",
                "source": "CME FedWatch",
                "source_url": SOURCE_URL,
                "as_of": None,
                "fetched_at": None,
                "probabilities": None,
                "outcomes": [],
                "refresh_minutes": REFRESH_MINUTES,
            }
        if snapshot.get("probabilities") and (
            now - datetime.fromisoformat(snapshot["fetched_at"]) > timedelta(minutes=30)
            or now - datetime.fromisoformat(snapshot["as_of"]) > timedelta(hours=72)
            or now >= datetime.fromisoformat(snapshot["decision_at"])
        ):
            snapshot["status"] = "stale"
        return snapshot


fedwatch_service = FedWatchService()


async def run_fedwatch_worker():
    while True:
        try:
            await fedwatch_service.refresh()
        except Exception:
            logger.warning("CME FedWatch worker check failed")
        await asyncio.sleep(60)
