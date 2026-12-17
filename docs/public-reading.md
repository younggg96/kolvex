# Public reading and search discovery

Anonymous readers enter through homepage research links, `/research`, `/creators`
or `/stocks`. Reports use `/research/{uuid}`. A stock page groups paginated
source-linked creator opinions and related published research. Creator links
retain `/share/creators/{channelId}`, whose content follows the latest imported
video; existing shared links keep working.

The Web homepage uses the Wayglim Prism Flow backdrop when dark mode and the
effective Mono palette are active, including when Follow the market selects Mono.
Desktop plays the exported animation. Touch and narrow screens use its opening
frame. Desktop reduced motion also holds that frame.

## Source and access rules

- The server calls existing public FastAPI routes under `/api/v1`: trading-analysis
  `public/list` and `public/{id}`, plus youtube-opinions `dashboard` and
  `creators/{channelId}/latest-video`.
- No auth cookie, user access token, service key or private analysis endpoint is
  used. Manual reports require explicit author publication. The optional scheduled job below publishes only its own reports. The frontend
  additionally checks `is_published === true` and `status === completed`.
- Server fetches are cached for 600 seconds under the `public-content` tag and
  use bounded timeouts. Publishing, withdrawing or deleting a report through the
  web proxy (`/api/trading-analysis/.../publish|unpublish`, `DELETE`) calls
  `revalidateTag`, so the page and sitemap update on the next request. A change
  made outside the web proxy (for example from the App directly against the
  backend) can stay visible for up to 600 seconds. IDs and tickers are
  validated before upstream reads. A real missing report is a not-found response;
  unavailable backends show a retryable error rather than fabricated content.
- Reading uses source text, dates, bylines and safe YouTube links. Reports are
  identified as AI-generated. Raw HTML from reports is not executed.
- No backend permission rules, database policies or authenticated routes change.

## Rendering cost

Every public reading route (`/stocks`, `/stocks/{ticker}`, `/research`,
`/research/{uuid}`, `/creators`, their `/page/{n}` variants,
`/share/creators/{channelId}` and `/sitemap.xml`) is ISR: rendered on first
request, then served from the CDN cache and revalidated at most every 600
seconds. Do not read `searchParams`, cookies or headers in these routes, and do
not reintroduce `force-dynamic` or `no-store`: that turns every crawler hit into
a Vercel Function render. On 2026-11-14 that pattern exhausted the Hobby Fluid
Active CPU allowance and paused deployments. Middleware skips the Supabase
session refresh for these paths; it only redirects legacy `?page=` links.
Middleware also never runs on `/api/*`. `scripts/render-cost-guards.test.cjs`
fails if any of this regresses.

## Discovery

Titles, descriptions, self-referencing canonicals, article/breadcrumb structured
metadata and server-rendered body text accompany the public pages. Pagination is
20 items per URL with real links; pages 2+ use path URLs (`/stocks/page/2`,
`/stocks/NVDA/page/3`) and legacy `?page=N` links 308-redirect to them, while
`/page/1` redirects to the base URL. Lowercase ticker URLs permanently redirect to
their uppercase canonical. The `/sitemap.xml` walks all 100-report API
batches, includes creator and stock URLs and list pagination, and deduplicates
entries. Backend failure causes sitemap failure, rather than a misleading empty
successful sitemap. Split sitemaps before reaching 50,000 entries.

### AI search (GEO)

- `/llms.txt` (route handler, ISR 600s) lists the entry pages, the 30 stocks and
  creators with the most recorded opinions (with their real counts) and the 30
  latest published reports.
- Stock pages open with a data-backed summary built by `stockOpinionSummary`
  (`lib/publicSeo.ts`): recorded opinion and creator counts, bullish/bearish/
  neutral counts, the latest opinion's creator and date (page 1 only) and the
  published research count. It is also the meta description. With nothing
  recorded it falls back to the generic sentence; it never shows estimates.
- Stock and creator share pages emit a `CollectionPage` whose `ItemList` holds
  one `Comment` per opinion (creator as author, opinion date, summary, source
  video URL, ticker); missing fields are omitted. Research pages' `Article` also
  carries `about` (ticker), `inLanguage` and `isAccessibleForFree`.
- Outside explicit English routes the reading shell renders Chinese in cached server HTML and labels itself
  `lang="zh-CN"`. The header offers `中文` and `English`; the chosen interface
  language is shared with the homepage, sign-in, contact and legal pages, and the
  workspace. The browser restores the saved choice after hydration, or uses its
  preferred supported language on a first visit. The wrapper's `lang` follows
  the selection. After sign-in the account's saved preference applies.
- The choice applies to navigation, list and detail labels, dates, pagination,
  and error states, including creator share pages. Stock tickers,
  creator names and video text keep the supplied text. Public reports show the
  original in English mode and use an existing stored Chinese translation in
  Chinese mode, with the original for any missing sections. Reading switches
  do not request a translation or rerun research.
- The cached HTML response, Chinese metadata and canonical URLs remain the same
  for search discovery. The independent English routes below use the same cache policy.

The contact page offers the support email link. Privacy and Terms include a
Chinese translation of the existing English text and keep the same canonical
URLs. The homepage supplies an English Open Graph and X card.

## Congress and social pages (2026-11-21)

Four more anonymous, ISR-cached reading areas, all in the header and sitemap:

- `/congress`: the newest 100 congressional disclosures from `GET /api/v1/congress/public/trades`
  (public filings; only the first page, `Cache-Control: public, max-age=600`; the signed-in
  `/congress/trades` search is unchanged). The summary sentence counts only the rows shown.
- `/social`: one page with X creator summaries (`x-content/summaries`, each with its original
  posts), the Reddit ranking (`reddit-opinions`, all stocks and r/wallstreetbets), the latest
  Xiaohongshu digest and the newest YouTube opinions. Each source loads on its own; one that fails
  shows "unavailable" without hiding the others.
- `/social/xiaohongshu` lists the last 30 digests; `/social/xiaohongshu/{YYYY-MM-DD}` is one day,
  reusing `XhsDayView`, with its own title, description and `Article` data.
- Options activity is **not** public: its quotes are licensed for signed-in users only
  (see `options_activity.py`). Do not add it without confirming the data licence.

`/llms.txt` lists these entry pages. The sitemap adds the four routes and one URL per digest day.
Public readers are in `lib/publicContent.ts`.

## Verification

`node --test scripts/public-reading.test.cjs scripts/creator-sharing.test.cjs`
checks input validation, anonymous requests, published-only visibility, upstream
failures, sitemap batching and existing source/share links. Production build and
browser checks should also cover anonymous list-to-detail navigation, the full
report body in server HTML, missing/withdrawn content, error retry, pagination,
mobile reflow, keyboard links and both themes. Local fixture verification must
be distinguished from checks against a running real backend.

After deployment, submit `/sitemap.xml` in Search Console and inspect representative
report, creator and stock URLs. Search indexing itself is controlled by the search
engine; no rank or traffic result is implied by these technical checks.


## Validation recorded on 2026-10-19

- Production build, TypeScript and lint completed. The build retains the existing
  VideoPlayer image warning and outdated browser-data notice.
- Sixteen focused public-reading and creator-sharing tests passed; simulated
  publication withdrawal and upstream failures are covered without changing real
  publication state.
- Anonymous HTTP/browser checks used the actual local FastAPI backend with its
  existing data: 16 published reports, 14 creators and 148 opinion-covered stocks.
  The generated sitemap contained 207 unique canonical URLs. Representative
  research, creator, stock and paginated pages returned 200 with indexable
  metadata and source content in server HTML. Missing reports returned 404.
- Backend downtime produced HTTP 500 for both research and the sitemap. Error
  retry reloads the current document to request fresh server data; the browser
  recovered the full 16-report list after the backend restarted.
- Light/dark desktop and 390px mobile views were inspected; the stock view had no horizontal
  page overflow. Real stock pagination reached page two without console errors.
- DESIGN.md lint reported zero errors. The strict project-wide UI audit retained
  three existing findings in dashboard settings and the global scrollbar styles;
  it reported no findings in the new public reading files. This change does not
  alter those unrelated settings/scrollbar implementations.

These are local checks; deployment and Search Console submission are separate.


## Shared visual system

Public research now uses the same `ResearchSummaryCard` as the authenticated
published library, including logos, qualitative decisions, metadata and grid
breakpoints. Creator/stock directories use the workspace's compact hover rows and
shared avatar/logo components. `StrengthIndicator` supplies the same qualitative
opinion styling to the workspace and public pages. `reader-styles.ts` centralizes
the contents grid, conclusion surface and link styling for both report readers.
The public header uses active route underlines, shared pill buttons and a localized
version of the existing theme toggle. Source data, publication checks, full server
HTML, canonical URLs and anonymous access remain unchanged.


Visual parity verification (2026-10-19): production build and 16 public-reading /
creator-sharing regression tests passed. Desktop and 390px mobile layouts were
inspected in both themes; header theme controls, keyboard route navigation and
native disclosures worked. Production browser checks recorded no console errors
or page-width overflow. Anonymous HTTP checks retained indexable canonical
metadata, full report HTML, valid pagination and 404 behavior. The sitemap still
contained 207 unique URLs. The Impeccable detector returned no findings for the
changed UI; the project-wide audit retains the previously documented three
unrelated settings/scrollbar findings. No deployment was performed.

## Public stock trends

Stock titles include a company name when supplied. The stock directory, ticker pages,
social page and sitemap link to `/social/trends`. This rolling public view reuses the
dashboard's New York dates and 600-second reading cache. It compares the last seven
days of YouTube opinion counts with the preceding seven. Each 30-day sentiment list
counts only the latest view per creator per ticker (mixed counts as neutral), with
at least three creators. Consensus requires a directional majority and ranks by its
share. Disagreement ranks by the smaller directional share, excluding zero. The
lists can overlap. Ties favor larger samples, then ticker. Each list shows up to five.
Visitors can copy a dated weekly post with a tagged link or download a PNG locally.
No account, scheduled publishing, saved daily archive or model call is involved.

## Public daily archive, stock names and English URLs

- `/daily` lists populated YouTube opinion dates, newest first. `/daily/[day]` uses
  matching Eastern date bounds on the public dashboard. It summarizes all opinions
  for the date, groups mixed with neutral, lists up to ten most discussed stocks
  and shows up to ten recent opinions with sources. Invalid or empty dates return
  404. Backfills update these pages. No private workspace brief is published.
- Stock titles, summaries, directory and digest use curated Chinese aliases where
  available, otherwise the supplied name or ticker. Source text stays intact.
- `/en/stocks`, ticker pages including pagination, `/en/daily`, dated issues and
  `/en/valuation` render English interface text in server HTML. The language switch
  navigates between paired paths. Each has a self canonical, reciprocal zh-CN and
  en alternatives, the base path as x-default and a sitemap entry.
- `/valuation` is a browser-only manual calculator described in
  [stock valuation](stock-valuation/README.md). No financial feed or paid call is used.

## Scheduled public stock research

The optional backend job feeds the existing `/research` library. It is independent
of the opinion digest at `/daily`. The manual publish flow stays unchanged.
Only enable after approving recurring server DeepSeek spend and automatic public
publication under the configured author. In the backend worker or all role set
`DAILY_PUBLIC_RESEARCH_AUTHOR_ID` to an existing editorial user's UUID and
`DAILY_PUBLIC_RESEARCH_ENABLED=true`. Requires TradingAgents, server
`DEEPSEEK_API_KEY`, SEC access and normal backend database access. No schema
change. Disable the flag and restart to prevent new runs.

- Every five minutes from 19:00 to midnight New York time, including weekends,
  pick the most mentioned eligible ticker by YouTube opinion count in the last
  seven Eastern calendar days, breaking ties alphabetically. Require SEC company
  mapping. Skip published tickers for the latest completed NYSE session. Use
  that session as trade date. Empty or unavailable inputs are checked again.
- A deterministic UUID primary key for the calendar day is inserted before model
  execution. Existing records, including failed or withdrawn reports, prevent a
  second paid run. Retain the row when withdrawing. Deleting it can remove this
  guard. A report involves multiple DeepSeek Flash calls including best-effort
  translation. The worker never reads personal portfolio context or saves a
  personal trading signal.
- Only a running editorial job with nonempty analysis sections, plans and verdict
  and a non-fallback rating can complete and publish in one update. This checks
  completeness, not factual accuracy. Look for "Daily research selected" and
  "Published daily research" in worker logs. Verify the public list, then
  `/research` after normal ISR refresh (600 seconds, on request). No immediate
  web cache purge. A worker outage through midnight skips that day.
