import json
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

import pandas as pd

from app.agent.graphs.supervisor import tools_for_agent
from app.agent.tools import earnings_release as er
from app.agent.tools import get_tools_for_sources
from app.services.sec.client import SecUnavailable

INDEX = b"""<table>
<tr><td>2</td><td>Slides</td><td><a href="slides.htm">slides</a></td><td>EX-99.1</td></tr>
<tr><td>3</td><td>Press Release</td><td><a href="/release.htm">release</a></td><td>EX-99.2</td></tr>
</table>"""
BODY = b"""<script>untrusted</script>first quarter of fiscal 2027, which ended December&nbsp;3, 2026.
<table><tr><td>GAAP</td><td>Non-GAAP</td></tr><tr><td>Diluted EPS</td><td>41.19</td><td>39.93</td></tr></table>"""


class ReleaseTests(IsolatedAsyncioTestCase):
    def setUp(self):
        self.submissions = {
            "cik": "723125",
            "filings": {
                "recent": {
                    "form": ["8-K", "8-K"],
                    "items": ["5.02", "2.02,9.01"],
                    "accessionNumber": ["0000723125-26-000043", "0000723125-26-000042"],
                    "filingDate": ["2026-12-18", "2026-12-17"],
                }
            },
        }
        self.enterContext(
            patch.object(
                er.sec_client, "company", AsyncMock(return_value={"cik": 723125, "name": "Micron"})
            )
        )
        self.fetch = self.enterContext(
            patch.object(er.sec_client, "json", AsyncMock(return_value=self.submissions))
        )
        self.read = self.enterContext(
            patch.object(er.sec_client, "read", AsyncMock(side_effect=[INDEX, BODY]))
        )
        self.ticker = self.enterContext(
            patch.object(er, "get_yfinance_service")
        ).return_value.get_ticker.return_value
        self.ticker.info = {"financialCurrency": "USD"}
        self.ticker.quarterly_income_stmt = pd.DataFrame(
            {pd.Timestamp("2026-08-31"): [54229000000]}, index=["Total Revenue"]
        )
        clock = self.enterContext(patch.object(er, "datetime", wraps=er.datetime))
        clock.now.return_value = er.datetime.fromisoformat("2026-12-17T16:33:00-05:00")

    async def query(self):
        return json.loads(
            await er.get_earnings_release.ainvoke({"symbol": "mu", "release_date": "2026-12-17"})
        )

    async def test_new_exhibit_beats_stale_statement(self):
        result = await self.query()
        self.assertEqual(self.fetch.await_args.kwargs["ttl"], 30)
        self.assertEqual(result["sec"]["period_end"], "2026-12-03")
        self.assertTrue(result["sec"]["source_url"].endswith("/000072312526000042/release.htm"))
        self.assertIn("Diluted EPS | 41.19 | 39.93", result["sec"]["release_excerpt"])
        self.assertNotIn("untrusted", result["sec"]["release_excerpt"])
        self.assertEqual(result["yahoo"]["status"], "older_quarter")

    async def test_old_filing_is_skipped_and_rechecked(self):
        self.submissions["filings"]["recent"]["filingDate"][1] = "2026-09-30"
        result = await self.query()
        self.assertEqual(result["sec"]["status"], "no_data")
        self.assertEqual(result["yahoo"]["status"], "historical_only")
        self.assertNotIn("preferred_source", result)
        self.read.assert_not_awaited()
        self.submissions["filings"]["recent"]["filingDate"][1] = "2026-12-17"
        self.assertIn("release_excerpt", (await self.query())["sec"])

    async def test_sources_fail_independently(self):
        self.fetch.side_effect = SecUnavailable()
        result = await self.query()
        self.assertEqual(result["yahoo"]["period_end"], "2026-08-31")
        self.assertEqual(result["sec"]["status"], "unavailable")
        self.ticker.quarterly_income_stmt = None
        self.assertEqual((await self.query())["gap"], "unavailable")

    def test_tool_obeys_skills(self):
        for skill, enabled in [("fundamentals", True), ("news", False)]:
            tools = tools_for_agent("earnings", get_tools_for_sources([], skills=[skill]))
            self.assertEqual("get_earnings_release" in {t.name for t in tools}, enabled)

    async def test_6k_skips_unrelated_exhibit_then_reads_primary(self):
        self.submissions["filings"]["recent"].update(
            form=["6-K", "6-K"],
            items=["", ""],
            filingDate=["2026-12-17"] * 2,
            primaryDocument=["first.htm", "results.htm"],
        )
        self.read.side_effect = [
            INDEX,
            b"Monthly sales release",
            b"Notice",
            b"<table></table>",
            BODY,
        ]
        result = await self.query()
        self.assertTrue(result["sec"]["source_url"].endswith("/results.htm"))
        self.assertEqual(result["preferred_source"], "sec")
        self.assertFalse(
            er._is_results("Interim report " + "x" * 4000 + " quarter ended revenue 123")
        )

    async def test_web_switch_and_issuer_discovery(self):
        self.ticker.info.update(website="https://example.com", longName="Micron Technology")
        self.fetch.side_effect = SecUnavailable()

        async def pages(roots):
            self.assertIn("https://example.com", roots)
            yield "https://example.com/other", b"Other company " + BODY
            yield "https://example.com/results", b"Micron " + BODY

        with patch.object(er, "issuer_documents", pages):
            result = await self.query()
            self.assertEqual(result["preferred_source"], "ir")
            self.assertTrue(result["ir"]["source_url"].endswith("/results"))
            limited = next(t for t in get_tools_for_sources([]) if t.name == "get_earnings_release")
            result = json.loads(await limited.ainvoke({"symbol": "MU"}))
            self.assertEqual(result["ir"]["status"], "disabled")

    def test_fiscal_week_and_newer_statement(self):
        result = {
            "sec": {"release_excerpt": "quarter ended December 3, 2026", "filed_on": "2026-12-17"},
            "ir": {"period_end": "2026-09-30"},
            "yahoo": {"period_end": "2026-11-30"},
        }
        er._compare(result, er.date(2026, 12, 17))
        self.assertEqual(result["matching_period_sources"], ["sec", "yahoo"])
        self.assertEqual(result["ir"]["status"], "older_quarter")
        result = {
            "sec": {"release_excerpt": "Q3 results", "filed_on": "2026-12-17"},
            "ir": {},
            "yahoo": {"period_end": "2026-06-30"},
        }
        er._compare(result, er.date(2026, 12, 17))
        self.assertNotIn("preferred_source", result)

    def test_pdf_exhibit_and_extraction(self):
        import io

        from pypdf import PdfWriter
        from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

        self.assertEqual(er._exhibit(INDEX.replace(b"release.htm", b"release.pdf")), "/release.pdf")
        pdf = PdfWriter()
        page = pdf.add_blank_page(width=612, height=792)
        font = DictionaryObject(
            {
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
            }
        )
        page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})}
        )
        stream = DecodedStreamObject()
        stream.set_data(b"BT /F1 12 Tf 20 700 Td (Quarter ended September 30, 2026) Tj ET")
        page[NameObject("/Contents")] = pdf._add_object(stream)
        data = io.BytesIO()
        pdf.write(data)
        self.assertEqual(er._period_end(er._excerpt(data.getvalue())), er.date(2026, 9, 30))

    async def test_discovery_rejects_nonpublic_destinations(self):
        from app.services import earnings_documents as docs

        for url in [
            "http://127.0.0.1/",
            "https://localhost",
            "file:///etc",
            "https://example.com:8000",
        ]:
            with self.assertRaises(ValueError):
                docs._https(url)
        with patch.object(
            docs.ThreadedResolver, "resolve", AsyncMock(return_value=[{"host": "10.1.1.1"}])
        ):
            with self.assertRaises(OSError):
                await docs.PublicResolver().resolve("example.com")
        self.assertEqual(
            docs._links("https://example.com/", b'<a href="/release.pdf">Quarterly results</a>'),
            ["https://example.com/release.pdf"],
        )
