# Mobile migration verification

## Search discovery cards — 2026-12-18

- Dropped the ↗ icon from every "View all" in Search and the repeated link at the foot of the trending card, as on the Web. On wide windows the creators card is one column and matches the height of the stocks card.
- Isolated Catalyst debug copy (about 1894 × 1200 points) and an iPhone 17 Pro simulator, with a fixture session and public GET requests to the local FastAPI server. Checked loading and loaded states, switching to Reddit and X, and that "View all" opens the Reddit ranking (Mac) and the X creators (iPhone). Dark theme on both, light theme on Mac.
- Not checked: the signed-in sections, English, a Mac window between 960 and 1272pt, iPad, Android, VoiceOver.
- The same change for links that stay inside the app: Market card headings (now "View all" / "View details"), chat suggestions, the workspace list and a stock's opinion rows. Links to other websites keep ↗. Looked at Market on Mac and iPhone, chat suggestions on Mac and TTD's opinions on iPhone, dark theme, and opened the KOL details link. The workspace rows need a signed-in account and were not seen.

## Moving sign-in light on Mac — 2026-12-18

- Release Catalyst copy with its own bundle id, about 1745 × 1230 points, dark theme, signed out. Pictures a few seconds apart show the light moving and reaching all four edges, title bar included; before `PlainEdgesView`, macOS 26 faded it out under the title bar and the still showed through.
- Aside previews of the React Native Web build at 390px and 1820px load the portrait and the wide still.
- Not checked: Reduce Motion, a Mac window under 768pt, the light theme, an iPhone or iPad, frame rate and battery use.

## Mac chart performance — 2026-12-18

- Release Catalyst copy with its own bundle id, a 1600 × 1000 window, synthetic bars and a fixture session; pointer, wheel and pan events were sent to the chart's own handlers. Frames per second on a 60 Hz display, before → after: 1-minute chart zoomed out (4,800 bars) crosshair 29 → 60, zoom 25 → 55; 1-minute default crosshair 47 → 60, zoom 46 → 60; daily zoomed out zoom 45 → 60.
- Compared before and after pictures of the daily and 1-minute charts at rest, with the crosshair, while zooming and while panning, in the dark theme. At default zoom they match; zoomed out, grouped candles show both colours where the falling ones used to cover the rising ones.
- Not checked: a real mouse or trackpad, a signed-in account, the light theme.

## Market-wide search — 2026-12-12

Catalyst and Aside at 390px and 1440px returned DUOL for Duolingo outside both active lists. Cleared the query and verified 12 stock picks on Mac. Verified a narrow direct link, changing queries and clearing the field. The local Docker API failed health checks, so the isolated preview used a read-only proxy for Kolvex public endpoints. No signed-in research, private data or physical phone verification. Tests cover Web ranking parity, cancellation during debounce, malformed payloads and encoding.

## Discovery data — 2026-12-12

The isolated Catalyst preview used public GET requests to the local FastAPI server. Verified stock picks, creator avatars and news after a reload. Aside at 390px and 1440px showed populated lists without the SVG attribute or nested-button warnings. Checked Reddit and X switching on desktop. The preview does not include a signed-in session. Reports and briefs returned 401 without login. No authentication changes in the app.

## Bar replay and scanner results — 2026-12-12

- In a local Catalyst preview, stepping from bar 84 to 85 advanced the date and recomputed EMA. Exiting restored the previous indicators and chart panels. In Trade OS, reversing relative strength changed the sort direction and selecting stocks excluded the ETF from the signal count.
- Aside previews at 390px and 1440px covered the chart controls and responsive scanner metrics. The narrow preview also covered picking a candle and exiting. The browser preview showed a React DOM development warning. No real scan, account writes, iPhone simulator or release build.
- After reconnecting the local Catalyst preview, verified the watch filter, an earnings blackout explanation, a signed stop distance and the next earnings date. Aside also showed these fields at 390px and 1440px.
- Tests compare replay helpers to Web and check history truncation, end conditions, source counts and missing sort values.

## Earnings and sharing — 2026-12-12

- An isolated Mac Catalyst preview rendered the earnings and sharing components with local fixtures. Checked date switching, missing estimates, video image and text modes, clearing all items, selecting the summary alone, and the disabled share action for an empty answer selection. A system text selection showed the exact excerpt and survived turning off the question. Automated dragging alone did not select the text.
- Aside previews at 390px and 1440px showed stacked and paired earnings columns and a responsive video share sheet. No real sign-in, public link creation, outbound sharing, iPhone simulator or release build. Watchlist scope and stock deep links have unit coverage.
- Web parity tests cover earnings dates, price reaction, creator comparisons, video summary and share copy. Additional tests check missing estimates, live candles, video exclusions and Unicode pagination.

## Chat and research workspaces — 2026-12-12

- In an isolated Catalyst preview, opened a local workspace, changed the comparison round and expanded both conclusions. Aside previews at 1440px and 390px showed side-by-side and stacked comparisons without horizontal overflow.
- Local tests cover agent permissions, ticker carryover, pinned and automatic stream payloads, workspace errors, saved links, source groups and conflicting figures. The Web source parity tests cover routing settings, researchers and comparison logic.
- No live sign-in, team launch, model calls or production changes. Panel creation, simultaneous real answers, iPhone simulator and release signing remain unverified. Web `CommandLayer` sets `canAsk` to false, so the native sidebar keeps the ordinary chat entry.

## Portfolio — 2026-12-12

- Opened the portfolio from the sidebar of a local Catalyst debug copy. Verified the estimate, negative cash, short contract, exposure, balanced preset and capped allocation with fixture accounts.
- Aside previews at 1440px and 390px covered both themes. Tested edits and persistence across tabs, transaction history, empty AI history, allocation and a local-only manual import. No production data, brokerage calls, removals or paid model requests. Native file sharing, iPhone simulator and distribution signing remain unverified.
- Added parity checks for Web planning and manual import functions, with calculation and input tests.

## Trade OS — 2026-12-12

- In the isolated Mac Catalyst debug preview, used the sidebar, viewed Today, generated a plan from a synthetic signal and opened the blocked assessment for a fixture draft. No live account or brokerage actions.
- Aside with the React Native Web fixture at 1440px and 390px, dark and light, showed no horizontal document overflow. Verified the sizing button, simulated create and approval, account lock and plan isolation, empty review and strategy and settings navigation. The Web preview displayed a development-only React attribute warning, dismissed for the final screenshots.
- TypeScript, style, i18n, 124 tests and iOS Hermes export passed. Expo lint has five pre-existing warnings. Native file selection, CSV upload, actual account writes, real scanner runs and backtests, iPhone simulator and team-signed builds were not exercised in this pass.

## Mac Catalyst desktop pass — 2026-12-12

- Apple Silicon Debug Catalyst compilation and iOS Hermes export passed. The native app was opened in an isolated local preview with synthetic HTTP responses and a fixture session.
- In the dark Mac Catalyst window, opened the chart from the sidebar, selected NVDA from the watchlist, checked its chart, and opened Market Risk with the score, stage, term structure and history.
- In the light React Native Web preview at 1440px and 390px, checked panel ordering, ticker switching, collapsible navigation, risk ranges, narrow-screen spacing, and desktop search.
- TypeScript, formatting, translations and 121 unit and contract tests passed. Expo lint reported five existing warnings with no errors. Team-signed installation, simulator screenshots and production-account or model operations remain unverified.

## Latest status — Mobile 0.4, 2026-11-02

| Level                              | Result                                                                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Code implemented                   | See `MIGRATION.md`.                                                                                                       |
| Type check, lint, format, i18n     | Pass.                                                                                                                     |
| Unit and contract tests            | 75 of 75 pass.                                                                                                            |
| Expo Doctor                        | 20 of 20 pass.                                                                                                            |
| iOS and Android bundles            | Metro/Hermes exports pass. **This is not a native compile.**                                                              |
| React Native Web preview at 390 px | Exercised with real data, below. **Not native acceptance.**                                                               |
| Native run on iOS                  | **Partial.** iOS 26.0 (2026-11-02) and iOS 27.2 (2026-11-26) runs below; findings on 27.2 fixed except parts of 8 and 10. |
| Native run on Android              | **Not done.** Set aside at the owner's request.                                                                           |
| Real signed-in or mutating flows   | **Not done.** No test account. No sign-in, AI run, save, upload, role change or deletion was performed.                   |

### iOS simulator run (iPhone 17 Pro, iOS 27.2 runtime, Xcode 27.2) — 2026-11-26

The app was already installed on the simulator; this pass is observation only, no code changes.
Backend: **production** (`https://kolvex-production.up.railway.app/api/v1`), signed in on the
owner's account, browsing only. Screens were opened by tapping or by `kolvex://` deep links;
screenshots via `xcrun simctl io <udid> screenshot`.

Seen working natively with real data:

- Markets: 市场概览, 市场走势, 事件日历, 宏观指标, in light and dark.
- System glass tab bar on iOS 27.
- Event calendar marks "today" by the backend's US Eastern date (Thanksgiving 11/26 shown as today
  while the Mac was still on 11/25 Pacific).
- Stock detail (AAPL): header with separate regular and after-hours lines, overview chart,
  key indicators, basic info.
- Technical chart (AAPL): candles, VWAP/EMA, KDJ/MACD/RSI, saved drawings, crosshair bar readout;
  no back-gesture pop.
- Research report (MSFT): sections, Markdown, ticker mentions, per-section translate toggle, dark theme.
- Dark theme down colour is orange, matching the Web's dark `--negative` (255 80 0).
- `kolvex://` links show iOS's "Open in Kolvex?" confirmation when sent from `simctl`; expected.

Findings (not fixed):

| #   | Screen                       | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 股票观察 list                | ~~LI (Li Auto) logo is a white image; invisible on the light background and on the white logo circle in dark.~~ Fixed 2026-12-06: the Web already detects blank logos by reading pixels on a canvas and shows the initials; React Native cannot read pixels, so `CompanyLogo` lists known blank logos (`BLANK_LOGOS`) and shows the initials for them.                                                                                                                                                                                                                                                                                      |
| 2   | 市场走势                     | ~~Cards in one row differ in height when one has no session line (IXP vs XLY).~~ Fixed 2026-11-26: cards stretch to the row's height and the sparkline sits at the bottom. Verified on 市场走势 (IXP vs XLY).                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 3   | 市场走势                     | ~~1D ETF cards show only the after-hours move under "盘后" (SPY +0.52% while it closed −0.29%); reads as contradicting the index.~~ Fixed 2026-12-06: the session line reads "盘后 · 较收盘", and a "收盘 −0.29%" line shows the regular close (the Web keeps it in a hover tooltip, which a phone does not have).                                                                                                                                                                                                                                                                                                                          |
| 4   | Pages with a floating header | ~~Top scroll-edge fade (92%) still lets numbers show behind status-bar icons.~~ Fixed 2026-11-26: the fade is fully opaque over the status bar (`insets.top`), then fades as before. Verified on AAPL scrolled, light and dark.                                                                                                                                                                                                                                                                                                                                                                                                             |
| 5   | Stock 关键指标               | ~~`financialFormat().percent` prints ASCII `-` and no `+` (e.g. `-2.8%`, `11.7%`), against the `format.ts` sign rule.~~ Fixed 2026-12-06: `percent` (levels: margins, yields, weights) uses the typographic minus; a new `change` (growth, returns, drawdown, key indicators, 13F position change) adds "+" or "−". Same on the Web's `useFinancialFormat`.                                                                                                                                                                                                                                                                                 |
| 6   | Stock detail                 | ~~Initial scroll offset is wrong: ~110pt too low when opened by deep link, ~50pt too high (logo under Back) when opened in-app.~~ Fixed 2026-11-26: background loads (cached revalidation, quote polling, returning to the foreground) set `refreshing`, and iOS moved the offset for that programmatic refresh. `Page` now drives the spinner only after a user pull. Verified by deep link, in-app open and pull-to-refresh on AAPL.                                                                                                                                                                                                      |
| 7   | Stock vs technical           | ~~Same 3M range shows +13.44% on the stock chart and +14.74% on the technical chart.~~ Fixed 2026-12-06: the stock chart used yfinance's `3mo` (measured back from today) while the technical chart cuts 3 months back from the last bar, so after a weekend or holiday they started on different bars. The stock chart (App and Web) now loads one period more and cuts with the technical chart's rule.                                                                                                                                                                                                                                   |
| 8   | Technical chart              | Drawing labels (目标/入场/阻力/止损) overlap each other and candles; a selected drawing's price tag covers the neighbouring tag (344.20 over 345.00). Minor. Partly fixed Fixed 2026-12-06: axis-tag placement reserved the last-price tag at 18pt while it is drawn 20pt tall, and tags could touch; it now reserves the drawn size plus a 2pt gap. In-plot label overlap not reproduced (the placement already skips overlapping labels); re-check with saved drawings.                                                                                                                                                                   |
| 9   | AI 研究 tab                  | ~~Without an API key, 生成 AI 研究 fails with the generic "研究生成或状态加载失败，请重试"; history load errors are not shown; `trade_date` uses the device's local date.~~ Fixed 2026-12-06: the backend's `ai_not_configured` / `ai_key_rejected` / `research_unavailable` codes show their own message (with 前往设置添加 for key errors), a failed history load shows 加载失败 with 重新加载, and `trade_date` is the US Eastern date (`src/lib/marketDate.ts`). The Web's `useStockResearch` has the same generic error and local date; not changed.                                                                                   |
| 10  | Pushed screens               | Two back-button styles: custom `GlassIconButton` (stock, technical) vs native stack header (report). Fixed 2026-12-06 for reports: the report and research-task pages use the stock page's pinned glass Back (`BackHeader`). Since 2026-12-06 every pushed page uses it; chat and the signed-out auth pages keep the native bar.                                                                                                                                                                                                                                                                                                            |
| 11  | Research report              | ~~Machine translation turns the conclusion `HOLD` into 「抓住」.~~ Fixed 2026-11-26: the rating shows as a fixed 看多 / 看空 / 中性 label (`src/lib/decision.ts`, as on the Web), with no translate toggle. ~~Still open: each section's translate button sits at the end of that section.~~ Fixed 2026-12-06: as on the Web, the report reads the translation stored with it (`useResearchTranslation`), with a language bar to switch to the original or to request a translation with the reader's model; the per-section machine translation is gone. Requesting a translation with a configured key is not verified (paid model call). |
| 12  | Research report, dark        | ~~The native header area is solid black above the page's gradient, leaving a visible seam.~~ Fixed 2026-12-06: the report page hides the native bar (see 10), so the dark backdrop runs to the top. Since 2026-12-06 no pushed page except chat and the auth pages has the native bar.                                                                                                                                                                                                                                                                                                                                                      |

Not exercised on 27.2: pan and pinch on the technical chart (gestures landed on saved drawings and
the crosshair instead; skipped to avoid editing production drawings), creator pages, chat,
settings, account, admin, keyboard, Dynamic Type, VoiceOver, signed-out flow.

Writes: one tap on 生成 AI 研究 (`POST /trading-analysis/start-stock`) without an API key; it failed
and no running job remained. No drawings were changed (undo stayed disabled). No other writes.

### iOS simulator run (iPhone 17 Pro, iOS 26.0 runtime, Xcode 26.6)

Native Swift/Xcode compile and launch succeeded, against the local read-only backend through Metro.

Seen working natively with real data, signed out:

- All five tabs, with the system glass tab bar.
- Stock detail, Ownership (Form 4), the Peers table.
- Technical chart: horizontal pan moved the window from 2026-08-10–11-02 to 2026-06-18–09-14; pinch reduced it to 15 bars.
- Research report in dark theme, translate toggle, system share sheet, Markdown export (131 KB).
- Creator profile, share sheet, image capture through `react-native-view-shot` (439 KB PNG).
- `kolvex://` links for stock, technical, report, preferences, account and `share/creators`.
- Light and dark themes through the system setting; English settings and account screens.
- Sign-in form accepting input, with nothing submitted.

Native-only defects found and fixed:

| Defect                                                                                                                  | Fix                                                                      |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Horizontal chart drag popped the screen through iOS 26's full-screen back gesture                                       | `gestureEnabled: false` on the technical screen; the back button remains |
| `MutationStatus` rendered a bare space, a red error on every form using it, including sign-in. Existed before this work | Removed; `native-text-contract` now catches one-line spaces              |
| `{text && <View />}` throws on an empty string, reachable with the empty default drawing label                          | 31 guards converted to `!!`; a new contract test covers this pattern     |
| `(tabs)` back label                                                                                                     | Minimal back button                                                      |
| Content under the status bar on tab screens                                                                             | Opaque status-area scrim                                                 |
| 73pt filter buttons with a gray band                                                                                    | Plain chips                                                              |
| Raw ISO time on the selected bar                                                                                        | Date, or date and time for intraday                                      |
| Stacked full-width navigation buttons on Markets and Opinions                                                           | Grouped rows                                                             |
| Timestamp in export file names; share actions below long previews                                                       | Web-style names; actions first                                           |

Open on iOS:

- Tab labels on never-visited tabs sit low and clip until the tab is first opened. Cause not established; it may come from running a 26.5 SDK build on the 26.0 runtime.
- `https://kolvex.app` links open Safari until universal links are configured.
- The software keyboard did not appear because the simulator uses the hardware keyboard, so keyboard avoidance is unverified.
- Whether search and action bars render real glass was not confirmed by inspection.
- Not exercised natively: signed-in flows, draw-on-chart (needs sign-in), 13F, long-term financials, earnings, news, briefs, chat, admin, Dynamic Type, VoiceOver, Reduce Transparency, small screens, iOS 18 fallback.

`expo run:ios` currently fails: Xcode 26.6 reports no destinations because the iOS 26.5 platform component is not installed (about 8 GB, with 10 GB free). The build used instead, from `ios/`, compiles `Pods/Pods.xcodeproj -alltargets`, then `Kolvex.xcodeproj -target Kolvex`, with `-sdk iphonesimulator ARCHS=arm64 CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- SYMROOT=$PWD/build-sim/Products OBJROOT=$PWD/build-sim/Intermediates`. Do not delete `ios/build`: it holds codegen from `pod install`.

### Login is required (no guest mode)

At the owner's request the app has no signed-out experience. Signed out, only `sign-in`, `auth/callback` and `auth/recovery` are reachable; every other route is inside `Stack.Protected`. Guest watchlist and public research reads were removed.

- Simulator: cold start lands on sign-in with no tab bar. `kolvex://stock/AAPL` and `kolvex://admin` stay on sign-in. The language choice survives a cold start.
- `tests/auth-guard.test.ts` walks every route file under `src/app`, because `Stack.Protected` does not cover a route with no declared screen.
- A signed-out deep link is dropped rather than resumed after signing in.
- Local lists saved under `kolvex.mobile.watchlist` by earlier builds are no longer read or merged.
- Unexplained: the sign-in screen once showed Chinese after English had been chosen, following hot reloads. It did not recur across a cold start.

### Signed-in pass (owner's account, read-only)

The owner signed in on the simulator. This is a real, non-admin, free-tier account, so nothing was written with it: no watchlist, drawing, profile, preference, chat or research changes.

| Check                     | Result                                                                                                                                                                                                                |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in                   | **Passed**, performed by the owner. The account's language and theme applied.                                                                                                                                         |
| Session restore           | **Passed** across cold starts, before and after removing the deprecated `lock` option.                                                                                                                                |
| Sign-out                  | **Passed**: returns to sign-in, shows the device's own language and theme, not the account's.                                                                                                                         |
| Read paths with live data | **Passed**: Markets, cloud watchlist, briefs list and reader, news with translated headlines, macro, calendar, updates, research library, opinions, account, preferences, NVDA stock and financials, technical chart. |
| Permission gates          | **Passed** for a non-admin: `/admin` and `/research-tasks` refuse with a message. Admin success paths remain unverified.                                                                                              |
| Empty state               | Chat list with no conversations.                                                                                                                                                                                      |
| OAuth start               | Reaches the system consent prompt without the plain-PKCE warning; cancelling returns to sign-in with no message. The S256 parameter was not read from the URL, and OAuth return was not completed.                    |

Backend logged no 4xx or 5xx during the pass. Opening News runs the Web's automatic headline translation, which may use a paid model on the server.

Fixed from this pass:

- Macro showed raw `daily · ready` and diverged from the Web's precision and signs (`4.7%` against `4.70%`, `-5 bp` against `−5.00 bp`). Formatting is now copied from the Web and checked by test, with its frequency, comparison, method and status wording.
- Calendar showed raw `tbd · medium · published`, ignored English titles and summaries, and stacked tickers one per row. It now uses the Web's event time, category, high-impact and trending labels.
- PKCE fell back to plain because Hermes lacks WebCrypto; `expo-crypto` now backs it.
- A signed-in cold start stayed in the system theme until `/users/me` answered, because the account's preferences were never cached. Another account's choices could also carry over after sign-out.

- Tab labels sat low and clipped on every launch, truncating English to `Mar...`. The bar now re-applies its appearance 500 ms after mounting, which relays out the labels. Three light cold starts in English, plus dark in English and in Chinese, showed full labels. The cause inside UIKit is unknown, this is a timed workaround seen on the iOS 26.0 simulator with a dev build, and clipped labels may show briefly before it runs. Tested by opening the route guard locally while signed out, then restoring it; not re-checked in a signed-in launch.
- Cancelling OAuth reported "Operation completed". It now shows nothing.

Open:

- A tap on the tab bar and one `kolvex://preferences` link were each ignored once right after launch or navigation, then worked. Not reproduced on demand.
- The launch screen is blank in the system theme for several seconds in the dev build. Release timing not measured.
- Not exercised: every write path, chat send, draw-on-chart, English while signed in, and 13F, earnings and report reading in this pass.

### Blockers

- Android: set aside for now; requires a JDK and Android SDK with an emulator.
- **Write paths behind sign-in: require a non-production or disposable test account**, and an administrator account for `/admin`.
- Universal links: requires the Apple Team ID and hosted association files.
- `react-native-view-shot` was added, so the next run needs a new development build; Expo Go will not do.

### Live data checks (local backend, read-only)

The local backend ran on port 8082 with `CHART_WORKER_ENABLED=false` and `ECONOMIC_INDICATORS_WORKER_ENABLED=false`, so it could not consume paid AI jobs or write indicators. `ALLOWED_ORIGINS` was overridden for that process only, to admit the preview.

- 200: free-research `financials`, `filings`, `insiders`, `revenue-outlook` for AAPL; `institutions`, `institutions/berkshire`; `market/overview`; `^GSPC` history; `trading-analysis/public/list`; creator `latest-video`.
- 404 for `ZZZZZ` financials. The screen shows an empty state, not a failure.

### Web comparison

The signed-in Web dashboard was not compared, because it redirects to sign-in without an account. The local Web server on port 3000 also lacks the free-research route, so it appears to predate that work. Instead, the public route at `kolvex.app` was compared with the mobile backend source using `fetched_at`-stripped payloads:

- AAPL filings, insiders, revenue outlook and Berkshire 13F: identical.
- AAPL financials: a serialized comparison first reported a difference, but a field-by-field diff found none.
- NVDA financials: the same serialized comparison reported a difference. **It was not re-checked field by field.**

The same mobile-side formulas gave AAPL FY2025 revenue 416.16B, growth 6.43%, FCF margin 23.73%, ROE 151.91%, liabilities/equity 3.87. These were computed with `freeResearch.ts`, which is AST-identical to the Web file, but were not read off a rendered Web page.

### RN-Web preview walkthrough

Checked: AAPL ownership (38 Form 4 rows, totals), NVDA peers with AMD and TSM (TSM's P/S and EV/EBITDA hidden for mixed currency), AAPL earnings materials, long-term financials in English and light theme, research groups and report actions, updates, creators tab distribution (55 AAPL opinions, matching `/youtube-opinions/stocks/AAPL`), `/portfolio` redirecting to Markets, and an unknown ticker's empty state.

Not checked in the preview: the 13F investor view, translate toggle, draw-on-chart, share sheet, image capture, and the multicharts and stock research tabs. Cross-origin translation in a browser is not representative of native.

Defects found this way and fixed: compact digit grouping (caught by comparing with `Intl`), overlapping chart dates on long histories, truncated table dates, untranslated strength phrases and "latest" label, literal `---` in reports, and a previous-to-current strength row with no arrow.

Known preview noise: a development warning about `accessible={false}` on SVG comes from the Web adapter.

Screenshots: `artifacts/mobile-v04-*-rnweb.jpg` are React Native Web; `artifacts/mobile-v04-ios26-*.png` are the iOS simulator.

### New automated coverage

`tests/free-research.test.ts`: compact numbers against `Intl`, percent and date formats, research grouping and incomplete catalogs, deep links including the disabled Portfolio and a traversal attempt, touch-to-price geometry, report export order, translation identifier protection, strength thresholds and English coverage, share content, and the Web feature flag. `web-source-parity` now also covers `freeResearch.ts` and `opinionDates.ts`.

## Earlier records

## Code and packaging

- `npm run typecheck` and `npm run lint`: passed.
- `npm test`: 32 tests passed. Covers public/private request contracts, absent login, account changes during requests, non-replayed mutations, encrypted session chunk integrity/Unicode/failure/sign-out, explicit demo semantics, safe source links, SSE fragmentation/EOF/errors/stop after headers, earnings outcome and unit normalization, financial period ordering/growth/CSV/compact numbers. Four color checks compare light/dark native tokens against the Web CSS source and validate AA text contrast on the actual reading/control surfaces.
- `npx expo-doctor`: 20/20 passed after SecureStore and Supabase dependencies were installed.
- iOS / Android Metro-Hermes and Web exports: passed. Bundle export does not establish native Xcode/Gradle compilation.
- `designmd lint DESIGN.md`: zero errors; documentation token warnings remain.
- Premium static audit output is in `premium-audit.json`. Actionless-button findings are HTML-checker false positives: it recognizes onClick, but these React Native controls require and receive onPress. The audit is not claimed as clean.
- npm installation reports existing moderate transitive advisories. This work did not perform an unrelated major dependency upgrade.

## Live service boundaries

Using the existing local backend and public client configuration (no values committed):

- `/market/quote/AAPL`: 200.
- `/youtube-opinions/dashboard?limit=1`: 200 with a real attributed opinion.
- `/x-content/posts?limit=1`: 200 with real source content.
- `/news/feed`: 200 with 100 delayed articles.
- `/reddit-opinions?community=all-stocks` and `community=stocks`: 200 with 100 rows and actual fetch time after adding the fixed upstream proxy.
- `/market/income-statement/AAPL`: 200 with four annual rows; quarterly statement reading was verified in the browser.
- Unauthenticated `/briefs`, `/portfolio/holdings` and `/chat/conversations`: 401.
- Supabase `user_watchlist` read with the anonymous client key and no session: 401.

The Reddit browser failure from directly calling ApeWisdom was reproduced and fixed by reading the new allowlisted FastAPI proxy. No CORS protections or database grants were relaxed. The unchanged older backend process was left alone; an updated local instance was started on 8082 for verification. The isolated Web preview on 8093 uses a local same-origin proxy because another project now occupies 3001.

## Backend checks

`venv/bin/python -m unittest discover -s tests -p test_reddit_opinions.py`: 6 tests passed, covering source validation, zero/missing baselines, coalesced cache reads, TTL/community separation, arbitrary-community rejection, route validation and sanitized upstream failure. Existing financial serialization checks: 4 tests passed.

## Browser coverage

React Native Web preview at phone width 390px:

- Real quote rows; YouTube source/filter/page UI; real X author/text/source content.
- Reddit real ranking after proxy fix, with fetch time and comparison values.
- Private Research screen leads to the account gate without fetching private content.
- Empty login submission validates locally; password input renders as type=password. No real account was created or signed in.
- Stock annual/quarterly financial reports, chart/list switch, exact source values and reporting currency; real EPS comparisons and analyst target/rating data. CSV sharing code exists but no external share was submitted.
- Direct stock deep link exposes a working back destination. Horizontal filter bars retain swipe navigation without desktop scroll tracks. Screenshot: `artifacts/mobile-v02-financials.jpg`.

Earlier 0.1 checks established visitor-watchlist add/read/reload/remove behavior. The 0.2 account-watchlist path uses existing RLS and was checked through code/negative transport tests; authenticated cross-device success was not exercised.

## Outstanding acceptance

No full Xcode/simctl or native test device is available on this host. Native glass, Keychain/Keystore persistence, system sharing, Dynamic Type, VoiceOver/TalkBack, hardware/gesture back and device keyboard behavior need iOS/Android evidence. No test-account credentials were supplied, so successful authentication, real cloud watchlist changes, private briefs/report/portfolio reading and real AI sends remain authenticated acceptance checks. No real AI question, brokerage mutation or trade was submitted.

Advanced chart/drawing, native Plaid authorization, full bilingual UI and other remaining feature parity are tracked in MIGRATION.md. This is not a store-release or full-web-parity claim.

## Web color alignment — 2026-11-01

- Canonical source: `../kolvex-frontend-web-nextjs/app/globals.css`; native adapter: `src/lib/palette.ts`. Both themes match background/card/text/muted/border/primary/positive/negative/secondary/chart roles. Direction text uses text-safe tokens; chart marks use chart tokens. Selected controls use neutral fills and foreground text.
- Fixed the older-iOS blur theme check to use the theme flag rather than a retired background hex. Native glass remains platform-owned.
- 390px Web preview: visually checked Markets and Opinions with real data in the system dark theme; neutral selectors, grey card surfaces, green active navigation and orange-red declines. Screenshot: `artifacts/mobile-web-colors-dark.jpg`. Light tokens and text contrast are covered automatically; light runtime visual acceptance was not performed.
- Typecheck, lint, formatting, all 32 tests and iOS/Android/Web bundle exports passed. DESIGN lint reports zero errors and seven documentation token warnings. The refreshed premium audit reports 27 existing HTML-style actionless-button false positives for native onPress; it is not clean.
- `agent-device` is not installed, `simctl` is unavailable under the Command Line Tools installation, and no Android adb target is available. Device-level glass and native light/dark appearance remain unverified; no device session was claimed.

## Mobile 0.3 parity expansion — 2026-11-01

Implementation checks: TypeScript, Expo lint, Prettier and 55 Node/transport/calculation/static-contract tests pass. The additional tests include an AST contract preventing raw text/space nodes outside native text owners and AST comparisons with current Web model/catalogue/range/indicator sources. They also cover source-reader paths, public/private bearer boundaries, If-Match, multipart transport, macro units, invalid OHLC/volume/calendar dates and EMA/Bollinger/RSI/MACD/KDJ/VWAP semantics. Model IDs and pure technical/range algorithms were copied from the existing Web source rather than independently redefined. Expo Doctor: 20/20. Updated iOS/Android Metro-Hermes and Web exports passed; no native Swift/Xcode/Gradle compilation is claimed.

The FRED adapter adds four backend tests for allowlisting, date/header validity, duplicate ordering and preserving true zero/negative observations. Those four and the existing six Reddit tests pass. A live local `DGS2` request returned 200 with 505 observations. Live YouTube catalogue, videos, creator profile/history, X creator list and AAPL options contracts returned 200. No account credentials, API key values or private account responses are recorded in this report.

Browser preview at 390px: real creator directory/profile/history and source detail; native SVG OHLC, prior-bar selection, 30/60/120-bar window controls and RSI/MACD/KDJ selector; light app appearance, readable neutral selection and protected inline model/drawing boundaries. Browser preview tests the React Native Web adapter, not SwiftUI material, native hit testing or date-picker sizing. Final screenshots are in `artifacts/mobile-v03-*`.

Native material now uses `@expo/ui/swift-ui` Host/Group/RNHostView with `glassEffect` clear variant on supported iOS, actual SwiftUI glass buttons and SwiftUI DatePicker. Width/placement stays in Yoga and hosted content measures vertically. Reduced transparency retains opaque cards; older iOS retains blur. These native layout/keyboard/accessibility paths remain device acceptance, since Xcode/simctl and a native device are unavailable.

New write UIs were verified by contracts/guards and static inspection, not by production writes: no actual AI run, OAuth sign-in, recovery email/password update, key save/delete, avatar upload, role change, brief/source import, drawing save or destructive action was performed. Native OAuth requires configured providers and the callback allowlist. Native freehand drawing gestures and dormant native Plaid/portfolio features remain explicitly listed in MIGRATION.md. UI locale coverage and chart window pan/pinch math have automated checks; real multitouch remains a device acceptance check. Consequently this is a substantial implementation expansion, not a claim that every Web feature is fully accepted on iOS/Android.

Final 0.3 evidence: light-theme Markets and technical chart previews were exercised at phone width; selecting a prior candle, zooming to 30 bars and changing oscillator changed the visible values. Cross-asset reads included real DGS2/DGS10/credit spread data with percentage-point units. Protected macro/admin/drawings/key/calendar endpoints returned 401 without a session. The static premium audit retains 73 `affordance.actionless-button` findings from its HTML matcher; an AST scan found all 127 literal native Button nodes have onPress handlers. The audit is not claimed clean. The design-document lint remains zero errors / seven warnings.

Final locale/gesture check: the English preference changed the stack header, page labels, filters and account gate. A horizontal drag changed the 60-bar interval from 2026-08-07–2026-10-30 to 2026-06-29–2026-09-22 and updated the selected OHLC/indicator values. Light English technical and dark Chinese Markets screenshots are stored in `artifacts/mobile-v03-*`; they show the React Native Web adapter, not the iOS SwiftUI renderer. The 55-test total includes four bounded pan/pinch window tests and five locale/coverage tests.

## Full-screen status area — 2026-11-10

Owner request: the app must read as full screen; the status bar must not sit on a flat black band. Cause: `StatusScrim` painted `palette.dark.background` (#000000) over `insets.top` on every tab screen and on the conversation page, so the dark-mode backdrop was cut off by a hard edge exactly one status bar tall (the owner's simulator screenshot showed the band; the Web has no such band because `DashboardBackground` fixes to the viewport).

- `StatusScrim` is removed from `components/UI.tsx`, `(tabs)/_layout.tsx` and `chat/[id].tsx`; nothing paints over the status area any more.
- `(tabs)/news.tsx` and `(tabs)/search.tsx` own their roots, so `<Backdrop />` now layers over the whole screen and only their contents carry `insets.top` padding (the news glass card starts below the status bar; the search lists scroll under it, as on the Web).
- Safe areas still govern content: scroll views keep `contentInsetAdjustmentBehavior="automatic"`, headers keep `insets.top` padding, and nothing is drawn underneath the home indicator.
- `tests/full-bleed.test.ts` walks every route file and fails if a screen has neither the shared Page/ListPage shell nor its own `<Backdrop />` (or paints a `height: insets.top` band). It turned up the plain-black Search page, which now also shows the backdrop.
- iPhone 17 Pro / iOS 26.0 simulator, dark and light: all five tabs plus chat welcome, markets, opinions, search, watchlist, briefs, news, settings and NVDA stock detail have a continuous top edge. Sampled top-strip pixels follow the backdrop itself (no uniform band, no seam at the status-bar boundary); light mode runs the ground colour to the top edge with dark status icons.
- Evidence in `artifacts/mobile-v05-fullbleed-status-*`: chat welcome, Markets, News and light-mode Markets after the change, plus a before/after top-strip comparison against the simulator capture taken just before it.
- Typecheck, lint and i18n check pass; 81 of 81 tests pass (79 existing + the 2 new full-bleed contracts).

## Dock glass and icon size — 2026-11-10

Owner request: the floating dock's icons should be a little smaller, and the dock itself should use the iOS glass components.

- The bar already drew with SwiftUI `glassEffect`, but through `SwiftGlass`'s clear variant. Clear glass over the dark ground reads as a flat dark slab, and the selected capsule (regular glass, no tint) sampled ~rgb(31) against the ~rgb(22) track. The iOS 26 system tab bar on the same simulator (Photos, dark) samples ~rgb(56) on a ~rgb(23) track, so the selected tab had no visible glass pill.
- `native/SwiftGlass.ios.tsx` now takes a `SwiftGlassVariant` (`clear` | `regular`); `UI.Glass` exposes it as `glassVariant` and keeps `clear` as the default, so every existing card surface is unchanged.
- `components/Dock.tsx` draws its surface with `glassVariant="regular"` — the iOS 26 regular Liquid Glass component.
- `native/GlassDockRow.ios.tsx` keeps the selected item a morphing glass capsule and gives it the Web's 10% foreground wash (`#FFFFFF1A`) as its glass tint in dark mode, so the selected pill matches the system tab bar instead of disappearing into the track. Light mode passes no tint: a fully transparent tint darkened the light-mode pill (SwiftUI still treats it as a tint), so light mode keeps the glass' own white pill.
- Dock icons are 18pt (was 21pt) in both the SwiftUI row and the React Native fallback; the 46pt row, its horizontal geometry, safe-area padding and the menu/search expansion are unchanged. After the change the selected pill samples ~rgb(50), close to the system's ~rgb(56).
- iPhone 17 Pro / iOS 26.0 simulator, dark and light, Opinions tab with the stock list scrolling under the dock, plus the open menu state: `artifacts/mobile-v05-dock-glass-dark.png`, `artifacts/mobile-v05-dock-glass-light.png`, `artifacts/mobile-v05-dock-glass-menu.png`. Before/after dock crop: `artifacts/mobile-v05-dock-glass-compare.png`. The app was reloaded from Metro each time; labels, hit targets and the expanded menu stay readable in both themes.
- `npx tsc --noEmit`, `npx expo lint` and `npm run i18n:check` pass; `npm test` 81 of 81 tests pass. The changed dock/native files are Prettier-clean; the repo-wide `format:check` still flags pre-existing formatting in untracked earlier work (37 files, including untouched regions of `UI.tsx`). This is the Metro-served simulator build, not a fresh Xcode build.

### Search state keeps the dock's navigation buttons — 2026-11-10

Follow-up request: with the search screen shown, the dock had collapsed its row to a back chevron and the menu button, so the four navigation icons disappeared. The owner asked for the nav icon buttons to stay.

- `components/Dock.tsx` builds one `navItems` list (four tabs plus the menu) and renders it through both the SwiftUI `GlassDockRow` and the React Native fallback, so the search screen's field and recent searches now stack above the unchanged five-button row instead of replacing it.
- The search-only controls are gone: the standalone back chevron did nothing the field's own clear button and the navigation row do not, and the owner then asked to drop the `取消` button too. The field now takes the row's full width, and leaving the search happens through the dock's tabs (the search screen is a tab). `DockSearchSlot.onBack`/`onCancel`, `BACK_ICON` and the search screen's `back()`/`cancel()` (plus the unused `Keyboard` import) were removed with them.
- iPhone 17 Pro / iOS 26.0 simulator, dark: search field above the normal row with the Search tab's glass pill highlighted, and the same stack with the keyboard-adjusting layout. Evidence: `artifacts/mobile-v05-dock-glass-search.png`.
- `npx tsc --noEmit`, `npx expo lint`, `npm run i18n:check` and `npm test` (81/81) pass; both changed files are Prettier-clean.
