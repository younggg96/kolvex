"""Aggregate anonymous public traffic by US Eastern date, with bounded retention."""

from collections import Counter
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from langchain_core.callbacks import BaseCallbackHandler
from pydantic import BaseModel, ConfigDict, Field

from app.core.redis import get_redis
from app.services.free_llm_quota import cost_micro_yuan, usage_of

TTL = 65 * 86400
ET = ZoneInfo("America/New_York")
PATH = r"^/(en/)?(daily(/[0-9-]{10})?|research(/(performance|[a-f0-9-]{36}))?|stocks(/[A-Z0-9.^=-]{1,20})?|compare(/[A-Z]+-vs-[A-Z]+)?|valuation|social(/trends|/xiaohongshu)?|congress|tracker|creators(/rankings)?|earnings(/[A-Z]{1,5}([.-][AB])?)?|auth)?$"


class Visit(BaseModel):
    model_config = ConfigDict(extra="forbid")
    visitor: UUID
    page: str = Field(pattern=PATH, max_length=65)
    channel: Literal[
        "direct", "google", "bing", "reddit", "x", "youtube", "xiaohongshu", "share", "other"
    ]
    event: Literal["view", "signup", "download", "share"]


class ResearchCost(BaseCallbackHandler):
    """Same token rate table as the server's DeepSeek Flash meter."""

    def __init__(self):
        self.micro = 0
        self.calls = 0
        self.incomplete = False

    def on_llm_end(self, response, **kwargs):
        counts = usage_of(response)
        if counts is None:
            self.incomplete = True
        else:
            self.calls += 1
            self.micro += cost_micro_yuan(*counts, datetime.now(timezone.utc))


def store():
    cache = get_redis()
    if not cache.is_connected:
        raise RuntimeError("Growth store unavailable")
    return cache._client, cache.key_prefix + "growth:v1:"


async def record_cost(report_id, meter):
    if not meter.calls or meter.incomplete:
        return
    client, prefix = store()
    key = prefix + str(datetime.now(ET).date())
    async with client.pipeline() as pipe:
        pipe.hset(key, "cost:" + report_id, meter.micro)
        pipe.expire(key, TTL)
        await pipe.execute()


async def record(visit, day, client, prefix):
    vid = sha256(visit.visitor.bytes).hexdigest()[:32]
    key = prefix + str(day)
    first = prefix + "first:" + vid
    # Cap anonymous intake before allocating visitor or dimension keys.
    async with client.pipeline() as pipe:
        minute = prefix + "limit:" + str(int(datetime.now().timestamp()) // 60)
        pipe.incr(minute)
        pipe.expire(minute, 120)
        if (await pipe.execute())[0] > 3000:
            return False
    async with client.pipeline() as pipe:
        pipe.set(first, day.isoformat(), nx=True, ex=TTL)
        pipe.get(first)
        pipe.expire(first, TTL)
        pipe.sadd(key + ":visitors", vid)
        pipe.expire(key + ":visitors", TTL)
        channel_key = key + ":channel:" + visit.channel
        pipe.sadd(channel_key, vid)
        pipe.expire(channel_key, TTL)
        if visit.event == "signup":
            pipe.sadd(channel_key + ":signup", vid)
            pipe.expire(channel_key + ":signup", TTL)
        new, origin, _, unique, _, first_channel, _, *conversion = await pipe.execute()
    age = (day - date.fromisoformat(origin)).days
    async with client.pipeline() as pipe:
        if new:
            pipe.hincrby(key, "new", 1)
        if unique:
            pipe.hincrby(key, "visitors", 1)
            if age in (7, 30):
                pipe.hincrby(key, "return" + str(age), 1)
        if first_channel:
            pipe.hincrby(key, "audience:" + visit.channel, 1)
        if conversion and conversion[0]:
            pipe.hincrby(key, "converted:" + visit.channel, 1)
        pipe.hincrby(key, visit.event, 1)
        if visit.event == "view":
            pipe.hincrby(key, "page:" + visit.page, 1)
            pipe.hincrby(key, "channel:" + visit.channel, 1)
        if visit.event == "signup":
            pipe.hincrby(key, "signup:" + visit.page, 1)
        pipe.expire(key, TTL)
        await pipe.execute()
    return True


async def overview(day, client, prefix):
    days = [day - timedelta(days=i) for i in range(60)]
    async with client.pipeline(transaction=False) as pipe:
        for d in days:
            pipe.hgetall(prefix + str(d))
        records = await pipe.execute()
    totals = Counter()
    timeline = []
    for i, row in enumerate(records[:30]):
        totals.update({k: int(v) for k, v in row.items()})
        timeline.append(
            {
                "date": str(days[i]),
                **{
                    k: int(row.get(k, 0))
                    for k in ("view", "visitors", "new", "signup", "download", "share")
                },
            }
            if "visitors" in row
            else {"date": str(days[i])}
        )

    def top(start):
        return [
            {"name": k.split(":", 1)[1], "count": n}
            for k, n in totals.most_common()
            if k.startswith(start) and k != "page:/research/performance"
        ][:10]

    retention = {}
    for lag in (7, 30):
        # Exclude today's still-open window and days with no telemetry.
        pairs = [
            (row, records[i + lag]) for i, row in enumerate(records[1:30], 1) if "visitors" in row
        ]
        retention[str(lag)] = {
            "returned": sum(int(r.get("return" + str(lag), 0)) for r, _ in pairs),
            "cohort": sum(int(c.get("new", 0)) for _, c in pairs),
        }
    costs = [
        {"id": k[5:], "yuan": n / 1e6, "reads": totals["page:/research/" + k[5:]]}
        for k, n in totals.items()
        if k.startswith("cost:")
    ]
    return dict(
        days=timeline,
        channels=top("channel:"),
        conversion=[
            {**stat, "signups": totals["converted:" + stat["name"]]} for stat in top("audience:")
        ],
        stocks=top("page:/stocks/"),
        reports=top("page:/research/"),
        signups=top("signup:"),
        retention=retention,
        costs=costs,
    )
