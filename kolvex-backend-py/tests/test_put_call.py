"""Cboe put/call page parsing and the worker's backfill of missing sessions."""

import asyncio
import json
from datetime import date, datetime, timezone

import pytest

from app.services.market_risk import put_call
from app.services.market_risk.sources import SourceFormatError

DAY = date(2026, 12, 28)


def options(**ratios):
    values = {"total": "0.85", "index_options": "0.95", "etp": "0.96", "equity": "0.62", **ratios}
    return {
        "ratios": [
            *({"name": name, "value": values[key]} for key, name in put_call.RATIOS.items()),
            {"name": "OEX PUT/CALL RATIO", "value": "0.00"},
        ],
        "SUM OF ALL PRODUCTS": [
            {"name": "VOLUME", "call": 6331249, "put": 5399683, "total": 11730932},
            {"name": "OPEN INTEREST", "call": 1, "put": 2, "total": 3},
        ],
    }


def page(data, selected="2026-12-28"):
    flight = '25:["$","$L33",null,' + json.dumps(
        {"data": {"optionsData": data, "selectedDate": selected}}, separators=(",", ":")
    )
    # Next.js cuts long values anywhere, including inside a word.
    parts = flight[:120], flight[120:]
    return "<p>x</p>".join(
        f"<script>self.__next_f.push([1,{json.dumps(part)}])</script>" for part in parts
    )


def test_reads_the_ratios_across_split_chunks():
    assert put_call.parse_page(page(options()), DAY) == {
        "date": "2026-12-28",
        "total": 0.85,
        "index_options": 0.95,
        "etp": 0.96,
        "equity": 0.62,
        "call_volume": 6331249,
        "put_volume": 5399683,
    }


@pytest.mark.parametrize("empty", [None, {}, {"ratios": []}])
def test_a_session_without_figures_is_not_published(empty):
    assert put_call.parse_page(page(empty), DAY) is None


@pytest.mark.parametrize(
    "html",
    [
        "<html>maintenance</html>",
        page(options(), selected="2026-12-24"),
        page(options(equity="n/a")),
        page(options(equity="0.00")),
        page(options(total="1.85")),
        page({**options(), "SUM OF ALL PRODUCTS": []}),
    ],
)
def test_unexpected_pages_are_rejected(html):
    with pytest.raises(SourceFormatError):
        put_call.parse_page(html, DAY)


def test_worker_reads_newest_missing_sessions_first_and_waits_before_retrying(monkeypatch):
    saved, asked = [{"date": "2026-12-24"}], []
    monkeypatch.setattr(put_call, "BATCH", 3)
    monkeypatch.setattr(put_call, "list_observations", lambda db: saved)
    monkeypatch.setattr(put_call, "save", lambda db, row: saved.append(row))

    async def fetch(day):
        asked.append(day.isoformat())
        return None if day == DAY else {"date": day.isoformat()}

    # Before the evening publish time the 29th is not expected yet.
    now = datetime(2026, 12, 29, 20, 0, tzinfo=timezone.utc)
    retry = {}

    async def run():
        return [await put_call.run_tick(now, None, retry, fetch, pause=0) for _ in range(2)]

    assert asyncio.run(run()) == [2, 3]
    assert asked[:3] == ["2026-12-28", "2026-12-23", "2026-12-22"]
    assert asked[3:] == ["2026-12-21", "2026-12-18", "2026-12-17"]
    assert list(retry) == [DAY]


def test_a_failed_page_stops_the_tick_and_is_not_asked_again_at_once(monkeypatch):
    monkeypatch.setattr(put_call, "list_observations", lambda db: [])
    retry = {}

    async def fetch(day):
        raise SourceFormatError("changed")

    now = datetime(2026, 12, 29, 20, 0, tzinfo=timezone.utc)
    with pytest.raises(SourceFormatError):
        asyncio.run(put_call.run_tick(now, None, retry, fetch, pause=0))
    assert list(retry) == [DAY]
