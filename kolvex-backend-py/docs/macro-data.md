# Macro indicators

## Free government indicators (current Markets tab)

`/dashboard?tab=macro` shows native cards for nine government indicators. The authenticated
Next.js endpoint `/api/market/indicators` proxies
`GET /api/v1/market/indicators`. No API key, subscription or external-display switch is required for this allowlisted government dataset.

The service retrieves FRED's public CSV export. Mixed-frequency exports may be
ZIP archives with daily/monthly/quarterly CSV files; only CSV contents are parsed,
never extracted to disk. Export size and uncompressed size are bounded. Inputs:

| Card | Government series / calculation | Units |
| --- | --- | --- |
| 2Y / 10Y / 30Y Treasury | Federal Reserve DGS2 / DGS10 / DGS30 | Yield %, prior-observation change in bp |
| 10Y−2Y spread | DGS10 minus DGS2 on matching dates | Percentage points, change in bp |
| CPI / core CPI YoY | BLS CPIAUCNS / CPILFENS, same-month ratio to prior year minus one | %, change in percentage points |
| Unemployment | BLS UNRATE | %, change in percentage points |
| Nonfarm jobs added | BLS PAYEMS minus previous calendar month | Thousands of people, change from prior month's additions |
| Real GDP growth | BEA A191RL1Q225SBEA | Already seasonally adjusted annualized QoQ %, change in percentage points |

CPI inputs are not seasonally adjusted; unemployment and payroll inputs are.
GDP is not annualized a second time. Missing prior months/years/quarters never
become fabricated changes. Values use the current published vintage and can be
revised. Observation dates identify the period measured, **not release dates**.
Each card links to its FRED source and the UI credits original government sources
and FRED. This allowlist does not authorize ingesting arbitrary third-party FRED
series; reassess source rights before adding series.

The service retains six calendar years for CPI YoY warm-up and 1Y/3Y/5Y charts.
The web chart also offers 1D, 1W and 1M. The 1D view compares the two latest
available daily observations and shows just the latest monthly or quarterly
observation. Weekly and longer views filter actual observations by date.
It checks sources every six hours, with hourly retries for failures/partial data.
Redis shares `macro:government:v1` and a token-owned 90-second refresh lease across
replicas. Snapshots are retained for 30 days. Process-local caching is available
without Redis. `ECONOMIC_INDICATORS_WORKER_ENABLED=true` runs refresh checks in
FastAPI's lifecycle; cold or due reader requests can also fill the cache, with a
35-second collection deadline and a 45-second proxy timeout. Failed refreshes
preserve old values with stale status. No sample or paid-data fallback is used.

Sources:
- [Federal Reserve 2-year yield](https://fred.stlouisfed.org/series/DGS2)
- [Federal Reserve 10-year yield](https://fred.stlouisfed.org/series/DGS10)
- [Federal Reserve 30-year yield](https://fred.stlouisfed.org/series/DGS30)
- [CPI](https://fred.stlouisfed.org/series/CPIAUCNS), [Core CPI](https://fred.stlouisfed.org/series/CPILFENS)
- [Unemployment](https://fred.stlouisfed.org/series/UNRATE), [Nonfarm payrolls](https://fred.stlouisfed.org/series/PAYEMS)
- [Real GDP growth](https://fred.stlouisfed.org/series/A191RL1Q225SBEA)

## Interest rate outlook / 利率走势 (web)

The panel at `/dashboard?tab=expectations` (Market expectations / 市场预期) reads **CME FedWatch**, replacing the
Polymarket embed. `GET /api/v1/market/fedwatch` requires authentication; the
Next.js `/api/market/fedwatch` proxy forwards the session and uses private/no-store
responses. The App shows the same panel on `/macro`
(`kolvex-mobile/src/components/FedWatchPanel.tsx`; see `kolvex-mobile/MIGRATION.md`).

`app/services/fedwatch.py` reads the public anonymous QuikStrike view embedded by
[CME's official page](https://www.cmegroup.com/markets/interest-rates/cme-fedwatch-tool.html).
It sends the official page as Referer, without saved session identifiers, account
credentials, an API key, Firecrawl or model calls. This is a public HTML table
adapter, not the separately offered commercial FedWatch API. A provider markup
change or access failure produces unavailable/stale status; no alternate provider
or sample odds are substituted.

The source selects the next meeting automatically. The parser validates meeting
date, current target range, source timestamp in America/Chicago, 25 bp ranges and
probability totals. It reads only the **Now** column, preserving genuine zeroes
and ignoring blank historical-only rows. Missing timestamps, expired meetings,
invalid probabilities and regressing source timestamps fail closed. CME's rounded
probabilities are retained without renormalization. Cut probability sums all
ranges below the current range; 25 bp and 50+ bp subtotals are shown separately,
alongside no change, hike and a target-range distribution. These are futures-implied
market estimates, not a Fed forecast. Values are attributed to CME FedWatch.

AI chat's macro agent reads the same snapshot through the `get_fedwatch` tool
(`app/agent/tools/macro_tools.py`): next-meeting odds, the non-zero distribution and,
per meeting, `expected_change_bp` against today's range midpoint, computed in code.

In the same anonymous page view the service then posts back to CME's
**Probabilities** tab (conditional meeting probabilities) and stores every listed
FOMC meeting under `meetings`: meeting date, each 25 bp target range's probability
and `expected_bp`, the probability-weighted range midpoint. Ranges must be
contiguous, dates ascending, each row must total 100 ± 0.5 and the first row must
match the next-meeting table; otherwise `meetings` is `null` while the next-meeting
snapshot stays usable. The QuikStrike session id comes from that page's own form
and is never saved. Snapshots cached before this field existed have no `meetings`
until the next refresh.

A FastAPI lifecycle worker checks every minute and retrieves the source every
**15 minutes**. `FEDWATCH_WORKER_ENABLED` defaults to `true`; set it to `false`
to disable background reads. Cold/due API reads can also fill the cache. Redis
shares `macro:fedwatch:v1` for seven days and a token-owned 60-second refresh lease
across replicas; without Redis, caching/locking is per process. Failure retries
are limited to once every five minutes. Collection has a 25-second deadline and
a 2 MB decoded response limit; no database migration is needed.

Failed refreshes preserve the original fetched/source times and mark the snapshot
stale. A fetch older than 30 minutes, source time older than 72 hours, or a passed
meeting decision (14:00 America/New_York) also marks it stale. The Web panel is
expanded by default, fetches on first render, polls once a minute while visible and
pauses when collapsed/hidden. It draws the expected rate path as a line chart
against the current range and lists every meeting × target range as a shaded grid;
without `meetings` it shows the next meeting alone.
Its refresh button checks the cached endpoint; it does not bypass source backoff.
The UI shows source time in CT, explicit failure/retry, and stale status.

Verification: `venv/bin/python -m pytest tests/test_fedwatch.py tests/test_economic_indicators.py`;
`node --test scripts/fedwatch.test.cjs scripts/economic-indicators.test.cjs`.
The implemented collector fetched and parsed the public table successfully locally.
The panel was checked in an isolated browser preview (captured official data) on
desktop and 390px viewports, light/dark, zh/en, stale/error/retry and keyboard
expansion. The temporary preview was removed. Production worker operation and
authenticated deployed end-to-end access have not been verified. Full Web build
compiles but fails prerendering existing public directories, sitemap and llms.txt
because backend reads time out. The strict UI audit reports eight existing issues
outside the changed panel. Backend/Web style checks pass; the root style command
cannot check the App Markdown because App's local Prettier is not installed (the
changed Markdown was checked with Web's installed Prettier at App's 80-column setting).

## Polymarket technology-stock events

A separate native disclosure below FedWatch collects technology-stock/company prediction
events through the public Gamma API. It does not supply rate-cut probabilities.
See [the collection and freshness contract](../../docs/polymarket-tech.md).
