"""Bounded public issuer website reads and text extraction for earnings releases."""

import asyncio
import ipaddress
import re
import socket
import subprocess
import sys
from pathlib import Path

import aiohttp
from aiohttp.resolver import ThreadedResolver
from bs4 import BeautifulSoup
from yarl import URL


class PublicResolver(ThreadedResolver):
    async def resolve(self, host, port=0, family=socket.AF_UNSPEC):
        records = await super().resolve(host, port, family)
        for row in records:
            address = ipaddress.ip_address(row["host"])
            if not address.is_global or address.is_multicast:
                raise OSError("Non-public issuer address")
        return records


def _https(value):
    url = URL(value)
    host = url.raw_host or ""
    # Require DNS names. aiohttp would bypass the resolver for numeric addresses.
    if (
        url.scheme not in ("http", "https")
        or url.port not in (80, 443)
        or url.user is not None
        or not re.fullmatch(r"[A-Za-z0-9.-]+\.[a-zA-Z]{2,}", host)
    ):
        raise ValueError("Unsupported issuer URL")
    return url.with_scheme("https").with_port(None).with_fragment(None)


async def _fetch(session, url):
    for _ in range(4):
        url = _https(url)
        async with session.get(url, allow_redirects=False) as response:
            if response.status in {301, 302, 303, 307, 308}:
                url = url.join(URL(response.headers.get("Location", "")))
                continue
            response.raise_for_status()
            data = bytearray()
            async for chunk in response.content.iter_chunked(65536):
                data.extend(chunk)
                if len(data) > 10000000:
                    raise ValueError("Oversize issuer document")
            return str(url), bytes(data)
    raise ValueError("Too many redirects")


def _links(url, body):
    links = []
    soup = BeautifulSoup(body, "lxml")
    for a in soup.select("a[href]"):
        href = a["href"].strip()
        if not href or href.startswith("#"):
            continue
        label = a.get_text(" ", strip=True) + " " + href
        if re.search(
            r"transcript|slides|presentation|to.report|will.announce|to.announce|webcast",
            label,
            re.I,
        ):
            continue
        if re.search(
            r"financial.results|earnings.release|quarter.{0,30}results|results.{0,30}quarter|press.release.*pdf|业绩公告",
            label,
            re.I,
        ):
            rank = 0
        elif re.search(
            r"quarterly|earnings|financial.reports|results|press.releases|財務報告", label, re.I
        ):
            rank = 1
        elif re.search(r"investor.relations|^investors?\b|\bir\.|投资者关系", label, re.I):
            rank = 2
        else:
            continue
        try:
            target = str(_https(URL(url).join(URL(href))))
        except ValueError:
            continue
        links.append((rank, target))
    return [target for _, target in sorted(links, key=lambda item: item[0])]


async def issuer_documents(roots):
    """Follow only links discovered from company metadata, never model-provided URLs."""
    queue = list(dict.fromkeys(url for url in roots if url))
    seen = set()
    failures = 0
    connector = aiohttp.TCPConnector(resolver=PublicResolver())
    async with aiohttp.ClientSession(
        connector=connector,
        timeout=aiohttp.ClientTimeout(total=4),
        cookie_jar=aiohttp.DummyCookieJar(),
        headers={"User-Agent": "Kolvex/1.0 (https://kolvex.app)"},
    ) as session:
        while queue and len(seen) < 7:
            url = queue.pop(0)
            if url in seen:
                continue
            seen.add(url)
            try:
                final, body = await _fetch(session, url)
                seen.add(final)
                if not body.startswith(b"%PDF"):
                    links = await asyncio.to_thread(_links, final, body)
                    queue = list(dict.fromkeys(links[:5] + queue))
                yield final, body
            except (aiohttp.ClientError, TimeoutError, ValueError):
                failures += 1
        if failures:
            raise OSError("Incomplete company site coverage")


def pdf_text(body: bytes) -> str:
    # Isolate decompression and layout extraction from the API worker.
    proc = subprocess.run(
        [sys.executable, "-I", str(Path(__file__).with_name("earnings_pdf.py"))],
        input=body,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        timeout=6,
        check=True,
    )
    return proc.stdout.decode("utf-8")
