# Public reading and search discovery

The bilingual homepage links directly to `/downloads/Kolvex-0.4.1-arm64.dmg`.
Serve the Apple silicon Catalyst beta from `public/downloads/` without a session
or PWA precaching. Keep the notarization warning until the build is notarized.
Update the versioned filename and homepage link together when replacing it.

Anonymous readers enter through homepage research links, `/research`, `/creators`
or `/stocks`. Reports use `/research/{uuid}`. A stock page groups paginated
source-linked creator opinions and related published research. Creator links
retain `/share/creators/{channelId}`, whose content follows the latest imported
video; existing shared links keep working.

The Web homepage uses the Wayglim Prism Flow backdrop when dark mode and the
effective Mono palette are active, including when Follow the market selects Mono.
Desktop plays the exported animation. Touch and narrow screens use its opening
frame. Desktop reduced motion also holds that frame.

## Sign-up prompt (2026-12-20)

Signed-out readers are invited to create a free account in three places:

- The reading header's action reads 「免费注册」/"Sign up free" and opens
  `/auth?mode=signup`. Signed-in readers see 「打开工作台」 linking to `/dashboard`.
- Every reading page ends, above the footer, with `SignupPrompt`: a sign-up and
  a sign-in button plus six things a free account opens (`SignupBenefits`):
  every creator opinion, the stock workspace, watchlist and updates, AI chat
  with the free weekly allowance, briefs / news / options activity, portfolio
  and paper trading. Keep that list limited to features enabled for every
  signed-in user in `lib/productFeatures.ts`.
- `/auth?mode=signup` opens the sign-up tab, which lists the same six titles
  under 「注册后免费可用」. Any other `/auth` link still opens on sign-in. The
  homepage's main button now goes to sign-up as 「免费开始使用」.

The session is read only in the browser (`useAuth`), so the cached ISR HTML is
unchanged and always shows the signed-out header button; signed-in readers can
see it switch after hydration, and the bottom prompt only appears once the
browser confirms there is no session.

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
- Stock pages show the company and ticker, counts linked to opinions and
  published research, and the percentage of all recorded opinions in each
  direction. Neutral includes mixed opinions. The latest byline and date
  appear on page 1 only. The descriptive SEO title and `stockOpinionSummary`
  meta description remain in the cached HTML.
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

Public research uses the public variant of `ResearchSummaryCard` with
logos, qualitative decisions, publication dates, excerpts and sharing. Creator/stock directories use the workspace's compact hover rows and
shared avatar/logo components. `StrengthIndicator` supplies the same qualitative
opinion styling to the workspace and public pages. `reader-styles.ts` centralizes
the contents grid, conclusion surface and link styling for both report readers.
The public header keeps all sections on a single horizontally scrollable row
using the shared `SegmentedControl`. Each option is a server-rendered link with
native keyboard and browser behavior. The active section stays in view on
navigation, including nested stock and creator pages and English routes.
A position indicator below the tabs appears only when the row overflows.
Below 768px, scrolling down collapses the toolbar and keeps the tabs in place.
Scrolling up or focusing a toolbar control brings the toolbar back.
The header retains the localized theme toggle and language buttons. Source data, publication checks, full server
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
- Since 2026-12-21 the same applies to `/en/research` (with `/page/N`), every
  report at `/en/research/{uuid}` and `/en/creators` (with `/page/N`). English
  reports show the original text, with an English title, description and
  `Article` data (`inLanguage: en`); the Chinese route keeps the stored
  translation. `/research/performance`, `/creators/rankings` and
  `/share/creators/{channelId}` have no English route yet: the header switch
  stays on the same path there. `ENGLISH_READING_PATH` in `lib/publicRoutes.ts`
  is the one list of paired paths, read by the header, the sitemap and links.
  Research and stock links inside reading pages follow the reader's language,
  so an English reader stays on `/en` paths. `/llms.txt` lists the English
  entry pages.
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
  rank tickers by YouTube opinions across seven Eastern dates (30%), Reddit
  all-stocks mentions (20%), X posts over seven days (20%), positive discussion
  growth against the previous windows (15%) and published earnings events
  today through day +7 (15%). Growth sums positive count changes divided by
  prior counts plus five. Scale each factor by its peak across candidates and
  redistribute unavailable or empty factors proportionally. Break ties by symbol.
- Require SEC company mapping. Skip tickers already published for the latest
  closed NYSE session and use that session as trade date. Move tickers published
  within seven days behind fresh candidates unless a high-priority or hot event
  falls within one day of today. A repeat is possible if fresh candidates run out.
  Retry empty inputs. The publication progress event stores a selection snapshot
  for the public detail view. No additional model call is used to explain it.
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

## Research discovery and performance

- `/research` sorts completed public reports by publication time. Cards reuse
  stored conclusions or plans, including stored Chinese translations where
  available. Search by ticker or Chinese alias and filter by direction. The
  first filter request retrieves the remaining public index through
  `/api/research-index` if multiple pages exist. History opens the stock's
  published research section. Shares link to the public UUID.
- `/research/performance` uses the last close available when published as a
  reference. Returns start at the first strictly later NYSE regular open.
  Measure through closes 1, 7, 30 and 90, counting entry as session one.
  Use Yahoo Finance price bars without dividends, costs or execution assumptions.
  SPX maps to ^GSPC. Drawdown uses entry and daily closes. Excess is the price
  change minus SPY's matching change in percentage points. Rising BUY and falling
  SELL count as hits. Flat prices miss. Missing prices, pending windows and HOLD
  stay visible outside the hit-rate denominator. Withdrawal removes a report
  from the sample on refresh. This is the current public library's history.
- `/compare` and six canonical `/compare/{pair}` paths are in the sitemap.
  Keep Web `comparisonPairs` and backend `PAIRS` aligned. Reversed pairs and
  alternate casing redirect. Unlisted pairs return 404. Price changes span
  21, 126 and 252 sessions. Company ratios are latest snapshots. Missing values
  and unranked tickers display a dash. Social counts retain their own windows.

## Growth dashboard

`/dashboard/admin?tab=growth` reads `GET /api/v1/admin/growth` with the existing
admin check. Public pages send a random browser UUID, normalized path, session
channel and event type via `/api/growth` to `POST /api/v1/growth/event`. The
counter omits credentials, query strings, full referrer and personal fields.
Do Not Track, Global Privacy Control or blocked storage suppress collection.
Redis stores hashed browser IDs and daily counters with 65-day expiry. No
historical backfill. A missing recording day appears as a dash.

The rolling 30 Eastern dates show daily browsers and views, first visits,
entry pages for successful email signup requests, shares and trend PNG downloads.
Channel conversions count distinct signup browsers over distinct visitors per
channel per day, summed over the window. These are client events and can be
blocked or spoofed. OAuth completions, email confirmations and app installs are
outside this metric. Day 7 and 30 retention uses exact-day revisits and only
closed observation dates with traffic. Daily editorial jobs record estimated
DeepSeek Flash cost when token usage is available. Report reads cover the same
30-day window. Missing token usage leaves cost unavailable.

`components/admin/GrowthPanel.tsx` lays this out as today's tiles with a 30-day
sparkline, a daily column chart (`GrowthTrend`, visitors split into new and
returning) with the full table behind "Daily figures", one channel table that
joins views with conversion, and ranked bars (`GrowthBlocks`) for pages, search
results and cost. Unrecorded days stay empty in the charts and read "No data
recorded" in the tooltip. Derivations live in `lib/growthReport.ts`. Bars use
the theme colour (`--primary`); new visitors stack on top in a neutral grey.

## Public company pages

- The first page of `/stocks/{ticker}` and `/en/stocks/{ticker}` adds an
  anonymous `GET /api/v1/discovery/equity/{ticker}` snapshot. The backend
  requires a known opinion, published report or published earnings event
  before fetching market data. Quote and 63-session history use completed
  NYSE sessions. When the last daily bar is missing, the service accepts the
  Yahoo regular price only if its timestamp falls on that Eastern date from
  the official close through the observation time. It never uses after-hours
  prices. Otherwise the missing day stays empty and the reader labels the last
  available close with its own date and hides the daily change.
  The chart selects 5, 21 or 63 trading sessions from this snapshot. Touch,
  hover or arrow keys inspect a session. Missing days remain gaps and the
  chart does not fetch data when the range changes.
  Current PE, PEG and PS come from Yahoo. Separate point-in-time
  PE history reuses the SEC pilot (NVDA, AAPL, MSFT). The first load can show
  a pending build. Expanding the chart can recheck `/api/v1/discovery/pe/{ticker}`
  without waiting for page revalidation. Charts leave missing observations blank.
- Counts compare YouTube opinions and X posts across consecutive seven-day
  windows and Reddit mentions across 24-hour snapshots. Creator proportions
  use each channel's latest call, including neutral and mixed in the denominator.
  The stock links to its existing reports, relevant comparisons, the calculator
  and earnings history.
- `/earnings` uses `GET /api/v1/discovery/earnings` for the three Eastern weeks
  around today and `GET /api/v1/market/earnings-calendar` for dated reports of the
  next weeks; if the second fails the page says so and keeps the published events. See [earnings dates](market-events.md#公开财报日历).
  `/earnings/{ticker}` uses the company endpoint. Empty earnings histories
  have noindex. The sitemap lists histories for company-style symbols with
  at least ten recorded opinions. The calendar and creator rankings are also
  in the sitemap. Public routes keep the reading shell's 600-second ISR.
- `/creators/rankings` uses [public YouTube ranking rules](opinion-backtest.md#公开博主排行).
- Report detail calls `GET /api/v1/discovery/changes/{report_id}` for the
  strictly earlier public report on that ticker. Both must be completed and
  published. If the earlier report is absent, the page omits the comparison.
  Price windows match the public performance page and are evaluated through the
  latest completed session. Side-by-side excerpts use stored text, optionally
  in Chinese. A changed sentence can reflect wording alone. The comparison
  also lists the latest creator views in the seven Eastern dates before the
  current publication, excluding its publication day. No additional AI run.

## Editorial monitoring and search traffic

The admin growth tab combines independent reads. Daily status uses the
deterministic job IDs, public flags and worker observations, never a second
model run. The last seven dates show individual states. The missed count starts
at the first observed job or check, covers up to 30 closed Eastern dates and
excludes today. An unknown history stays unknown. The worker stores only the
check time, unavailable source names and a short reason code for 32 days.
The API separately checks whether the newest published report is linked from
the production research list. ISR can temporarily serve the previous list.
A failed public read is distinct from an absent link.

Search Console is optional. Supply `GSC_SITE_URL` matching a verified property
and `GSC_SERVICE_ACCOUNT_FILE` pointing to an existing server-only credentials
file with read access. Keep the file out of source control and frontend bundles.
The backend requests only the read-only Search Console scope. With no credentials,
the panel explicitly reports that the integration is disconnected.
[Search Analytics](https://developers.google.com/webmaster-tools/v1/searchanalytics/query)
uses finalized data in two 28-day Pacific windows ending three days ago and
28 days earlier, cached for one hour. Results cover the returned rows (up to
25,000 pages), not a full export. Show top clicks and queries, pages with at
least 100 impressions and CTR below 2%, and stock URLs gaining clicks where
both periods have data. This is separate from anonymous site traffic counters.

### Checking a release

Next.js reads the earnings calendar and research performance during prerendering.
When a release introduces these routes, verify the backend is serving both
before deploying or retrying Web. In `kolvex-frontend-web-nextjs`, run
`PUBLIC_READING_CHECK_ORIGIN="$BACKEND_API_URL" node --test scripts/public-reading-release.test.cjs`
with the target backend origin set. Both checks must pass. They skip when
the origin is unset so offline tests never contact production.

A push that changes both projects restarts the backend while Web is building.
The first opinion dashboard reads then load the whole table into an empty cache
and can take about 15 seconds. Public reads therefore wait up to 45 seconds
during `next build` and 15 seconds at runtime. If a build still fails with
`TimeoutError`, wait for the backend deployment to finish, then redeploy Web.
