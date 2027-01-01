---
version: alpha
name: Kolvex
description: Chinese-first equity research with source-linked opinions, quiet data lists and green navigation accents.
# Light-mode snapshot only. Dark mode differs (e.g. primary #00C805, ground #000000, card #0E0F10);
# app/globals.css is the source of truth for both themes. See "## Colors" below.
colors:
  primary: "#16A34A"
  button-primary: "#15803D"
  primary-hover: "#166534"
  primary-accent: "#22C55E"
  market-up: "#16A34A"
  market-down: "#E5484D"
  market-neutral: "#64748B"
  market-warning: "#F59E0B"
  background: "#F7FAF6"
  foreground: "#0F172A"
  card: "#FFFFFF"
  card-foreground: "#0F172A"
  sidebar: "#EFF5ED"
  muted: "#F3F8F2"
  muted-foreground: "#64748B"
  secondary: "#C6F4D5"
  secondary-foreground: "#0C6524"
  border: "#E2EAE1"
  positive: "#166534"
  negative: "#B42332"
  warning: "#855700"
  destructive: "#B42332"
typography:
  sans:
    fontFamily: "Inter, PingFang SC, Hiragino Sans GB, Microsoft YaHei, Noto Sans SC, sans-serif"
rounded:
  control: "10px"
  card: "16px"
  row: "1rem"
  surface: "1.5rem"
spacing:
  page-mobile: "1rem"
  page-desktop: "2rem"
  section-gap: "3rem"
components:
  button: {}
  primary-navigation: {}
  market-stock: {}
  creator-opinions: {}
  report-list: {}
---

# Kolvex design system

## Virtual trading workspace

`/dashboard/paper-trading` extends the existing retail-investing product language.
It reuses semantic runtime tokens, Inter/Chinese typography, pill controls, 24px
surfaces, shared ListCard table shells and Radix Select/Dialog. Account metrics
lead into the equity graph, lot positions and order ticket; narrow screens retain
native horizontally scrollable tables with explicit labels and load-more actions.
Positive/negative text always accompanies a signed monetary value or written
direction. All balances and performance are explicitly virtual. AI setup actions
open editable drafts; they never execute trades. `UX-CONTRACT.md` records feedback,
privacy, idempotent retries and state ownership for this new workflow.

Stock details add a URL-restorable `paper-trading` tab after Technicals, labelled
My virtual trades / 我的虚拟交易. It keeps the shared price chart mounted and
shows only that ticker's private virtual lots, open orders and executions. The
existing OrderTicket is reused with a read-only stock symbol; account-wide funds
remain distinct from ticker-scoped P&L. The panel loads on first visit and pauses
polling when hidden, preserving a draft while switching research tabs.

## Overview

The product reference is the retail investing interface described in PRODUCT.md:
Robinhood-level scanability, applied to Chinese-language creator evidence and US
equities. Readers move between source opinions, published research and holdings
on desktop or phone. This is a product interface; clarity and familiar controls
take precedence over new visual effects.

The signature is a stock identifier beside its evidence and direction. Green
marks brand actions and current navigation. Do not turn the research library
into a promotional hero, decorative metric dashboard or terminal-style display.
Chinese and English are supported; no Japan-specific market scope is established.

Runtime tokens remain authoritative. This file records the existing identity;
it does not generate CSS or introduce a separate theme.

## Colors

`app/globals.css` owns semantic variables, which `tailwind.config.ts` maps to
utilities consumed by shared components. The frontmatter mirrors light-mode
values. Light mode uses a pale green canvas and sidebar, white cards, slate ink,
and green actions. Standard cards use a 16px radius, and shared fields, buttons
and segmented controls use a 10px radius. Surface fills carry most of the
separation. Fields keep a visible edge and focus ring.

**Quiet surfaces (2026-12-29, every Web page).** This rule takes precedence over
older mentions of card borders, hairlines, row dividers and tinted pills below.

- Cards are a soft fill with no rim or shadow. Space separates rows, headers,
  footers and sections; do not add `divide-*`, `border-t` or `border-b` between them.
- In dark mode `--card-glass` is 82% of `--card`, so muted text stays readable
  where the backdrop is bright.
- Status and direction are plain coloured text with a word, sign or icon, not a
  tinted pill. Alert blocks keep their tint and lose their outline.
- A card leads with one large figure. Interface text is at least 12px; notes move
  into an `InfoTip`, and disclaimers sit once in the page footer.
- Exceptions: form fields, focus and error edges, dashed drop zones, quote bars,
  floating popups and tooltips, and the pane separators of the advanced chart
  workbench. `prefers-contrast: more` draws the rims back.

Chart fills use the market green, red and amber. Small direction labels use
deeper shades for contrast. In light mode, enabled primary buttons use white
text on #15803D, with a darker green on hover and press. Tinted surfaces use
#475569 for muted text.

Dark mode uses black ground, #0E0F10 cards, #FFFFFF foreground,
#9BA0A6 muted text, #282A2D borders and #00C805 green text and accents; solid green fills use the deeper #15803D with white text.
Direction always pairs color with a sign, a written label or an icon.

## Typography

Inter and the established Chinese fallback stack serve headings and body text.
Research headings are 28px, growing to 32px on larger screens; navigation is
14px semibold, report identifiers 15px semibold and metadata 12px. Data uses
tabular numerals through `figure` or `tabular-nums`. Preserve Chinese line height
and allow descriptions to wrap.

## Layout

AppShell owns the viewport, desktop sidebar and mobile navigation. The desktop
sidebar starts as a 56px icon-only rail (40px buttons, 18px icons, label in a
tooltip and `sr-only`); the header toggle expands it to the labelled sidebar. Expanded, its five
groups fold (`NAV_GROUPS`): the current page's group opens on arrival, other groups stay closed until
opened, and the choice is kept in `localStorage` (`kolvex:sidebar-groups`). The icon rail always shows
every route. Spacing separates sidebar areas; it has no divider lines or edge border. DashboardLayout
has no top header or duplicate page title. Its only optional row is the
breadcrumb. Page actions belong in the page content, beside the heading or list
they act on: report actions sit on the ticker row, the AI Research management
action beside its content heading, news controls in the list-card toolbar,
portfolio account actions above the portfolio content and New chat above the
message input. Mobile navigation includes a menu button that expands the dock to
keep other routes and settings reachable. The sidebar footer holds only the account card (avatar, name, email), which opens Settings; administrator access and log out live once, on the Settings account tab, and are not repeated in the sidebar. Pages retain their established content scroller and use 16px
horizontal padding on mobile and 32px from the medium breakpoint. The root font size is 14px below 640px and 16px otherwise.
Primary mobile dock targets are at least 44px tall.

Phone patterns (below 768px): page-level tabs are 40px with 15px labels and fill the row; controls inside a view,
such as ranges and weeks, are 32px with 13px labels, so the two levels read differently. A tab list that does not
fit scrolls and centers its active tab, with no fade over the labels. Secondary controls share the tab row as icon
buttons (refresh, sort) rather than wrapping below it. Markets keeps its card and table views on phones, with a scrolling range control on the left and refresh on the right; it drops the
Watchlist column, and stock filters collapse behind a filter icon button. Collection lists (`ListCard`, card `Panel`) drop the card surface on phones and align rows to the page gutters; tables with their own cell padding bleed past the gutter so their cells still line up. List-row company logos are 32px on phones. The event calendar shows one day at a time from a seven-day
strip, opening on today. Macro indicators are one-line rows that expand in place. News runs edge to edge beneath
the dock through `data-nav-underlay`, which keeps the last row reachable.

Trend comparison charts (`MarketCompareChart`) open full screen and plot change since the start of the range on one axis, for up to five
instruments. Lines use `--compare-1` to `--compare-5`, which mark identity and deliberately avoid the green and orange
direction hues. The order passed the palette validator in both themes, so do not reorder it, and a symbol keeps its
color while selected. Daily series are unavailable in the 1D range because they have no intraday line.
The answer comes first: one sentence names the highest, the lowest and the gap in percentage points, replaced by a
caution when the lines cover different periods. A ranked list (right of the plot on desktop, above it on phones) is both
the legend and the readout. Scrubbing changes its values and date but not its order, and no tooltip covers the lines.
Pointing at a row, or pressing it, fades the other lines. 1Y and YTD plot the last value of each week with month
labels; returns always use the latest value. The logic is in `lib/marketCompare.ts`.
Editable controls are a fixed-pixel exception: `app/globals.css` owns a
16px input font and a 44px minimum single-line field height on narrow screens
and touch devices, including landscape. Inputs, textareas, selects and editable
regions use 16 CSS pixels before and during focus to prevent iOS auto-zoom.
Placeholders inherit the field size. Keep manual zoom available and preserve
textarea autogrow, non-text input geometry and desktop pointer typography.
Published
reports stay within 1080px; Creator Opinions retains a wider two-column layout.

Markets, Creator Opinions and AI Research each have one primary navigation entry.
Expanded, Creator Opinions shows YouTube, Reddit, X and RedNote child links; in
the icon rail it becomes one icon per source instead. Each source carries that platform's own monochrome brand mark from
`components/common/PlatformIcons.tsx`; no two sources share a generic glyph. All
sources keep the parent active in shared desktop/mobile navigation. Below the
large breakpoint, `DashboardLayout` owns the shared `OpinionSourceNav` beneath
the header on either source and its nested routes: flat text links, a green
active underline, `aria-current` and visible keyboard focus. Source switching
uses route links rather than in-page tabs.
The stock detail route belongs to Markets.
AI generation remains an explicit action on the stock detail page. The stock
workspace is capped at 1800px, uses the existing page gutters and presents company
identity, exchange/currency and regular/available after-hours quotes before a single
sticky horizontal Radix research tab bar. The bar scrolls horizontally on phones;
its shared `pill-solid` surface uses the denser `glass-track-strong` material so
scrolling content blurs out behind the labels, with a 16px sticky inset from the
content viewport's top edge.
A single active pill slides between labels there, as it does in
`components/ui/segmented-control.tsx`, the shared iOS-style switcher behind the
in-page toggles. Selection is one continuously animated thumb rather than two
fading backgrounds: the thumb keeps the pill radius so it grows and shrinks with
the target width, glides on a `cubic-bezier(0.32, 0.72, 0.24, 1)` curve, presses
down under the finger, and is measured from the live DOM so it stays put across
reflows, font loads and horizontal scrolling. Labels never move. The control keeps
`aria-pressed` / `aria-selected` / `aria-checked` / `aria-current` for whichever
pattern the caller needs, supports roving focus with arrow, Home and End keys, and
re-measures instead of animating on first paint.
Range and view switches on the Markets and market risk pages all use its `toolbar` size with
`quietTrackClass`: 36px segments with 14px text, 32px with 13px on phones. Do not set another height or
text size there; `max-md:` overrides only fit the segments to the row.
all labels remain full text. The `tab` query parameter restores the selected module
without losing the Markets return filter or legacy creator deep links. Indices retain
the chart/research modules without stock-only financial tabs.
Technicals is the first tab and the default when no valid tab or creator deep link
is supplied. Its analysis content uses the shared Card with the same 24px corners,
border, card fill and 16px mobile / 20px desktop padding as the chart surface.

Overview, Technicals and Setup share one mounted price graph,
`components/youtube/chart/PriceGraph.tsx`: a quiet line graph with no frame and no
left axis, a ~2px close line in `chart-up` green or `chart-down` orange by the
window's own change, a soft gradient area under it, a faint dashed baseline at the
price the window opened at, small numerals with the window's high and low on the
right edge, one floating tag on the peak, the latest price as a filled pill on the
axis, and three or four short date labels. Hover or touch scrubs with a dashed
guide, a dot on the line and a small date/price pill; the plot pans by drag and the
range bar's crossfade is skipped under `prefers-reduced-motion`. Creator calls stay
triangles above and below the bar (▲ bullish, ▼ bearish, · neutral, counted when a
day has several). Tapping one pins a 320px popover (`PinnedCalls`) beside the bar, or above or
below the plot when it is narrower than 640px; each call in it is one link to the creator's opinion. Earnings and rating changes are 16px outlined letter badges on the
plot's bottom edge (`EventBadge`): neutral 财 / E on the lower row, 升 / U in `positive`
and 降 / D in `negative` above it. The workspace plot is 320px on phones and 420px from sm; the
Creator Opinions preview is 260px and 320px from sm.

The graph owns its time span. A range row offers 1D, 1W, 1M, 3M, 6M, YTD, 1Y, 5Y,
and All; choosing one loads exactly that window's history rather
than trimming a fixed three-month fetch. ⌘/Ctrl + wheel and pinch zoom, horizontal
drag pans, double-click or double-tap resets, and a reset action appears only while
the view is modified. Phones stack the range row over the icon row so a long label
never hides the buttons. Clicking the plot or the single Advanced action beside the
range row opens the fullscreen chart, which shares the same chrome and range row and adds candlesticks,
volume, indicators, the KDJ/RSI/MACD subpane and saved/manual drawings on the same
visible window. In the advanced chart, dragging or scrolling over the bottom time
axis zooms the visible dates. The right price axis adjusts the vertical scale and
locks it until auto-scale is restored. Each axis also accepts +, − and 0 when
focused. Double-clicking an axis resets that scale; the toolbar resets both.
The Creator Opinions page keeps its own range control only for the
opinion-strength view; the price view uses the graph's bar. AI actions live in a
collapsed disclosure below the preview; Analysis and Drawings use neutral outlined
controls. Advanced mode keeps its manual toolbar, with AI controls in a desktop side
panel or a sheet on narrow screens. The desktop panel scales from 22rem to 30rem with
the viewport (28vw). The chart header can hide or show the panel; when hidden, the
plot fills the available width and retains its range, drawings and AI results. Drawing
overlays take dimensions and anchor mappings directly from the mounted price graph. Settings and reversible drawing visibility retain their
existing dialogs.
Advanced charts default to a KDJ (9,3,3) subpane, switchable to Wilder RSI (14)
or MACD (12,26,9). The subpane shares the price chart's time scale and inspected
bar, supports keyboard inspection and can be closed/reopened from Indicators.
Its selection persists locally. Warmup points remain missing; flat RSI is 50,
KDJ starts K/D at 50 after a full nine-bar window, and J is not clamped.
MACD uses SMA-seeded EMAs and an unscaled DIF-minus-DEA histogram. These are
price-derived displays, not generated trade signals. New manual tools include
bidirectional extended lines, one-anchor vertical time lines and two-anchor
Fibonacci projections (1, 1.272, 1.618, 2 and 2.618 times the anchored move).
They use the existing time/price anchors, undo history and per-user sync API;
both the client renderer and server validation own support for each type.
Setup content, loading and empty states use the same Card fill, border and
24px corners as Technicals, with 16px mobile / 20px desktop content padding.
Financials, Earnings, Metric trends, Target price, Profile,
News, Creators and Research show their own content directly below navigation. The
chart remains mounted but hidden for these views, preserving overlays and jobs.
Overview orders the chart, source-backed growth indicators, nine grouped financial
fact lists (one column on phones, two on medium screens, three on wide screens), then research signals.
New chart modules load on demand; visited modules stay mounted while hidden,
preserving local report frequency and metric selections. Switching tabs does not
start AI generation. The technical portal remains mounted while hidden.

Financial statements default to a chart view with a labelled Charts / List toggle.
Chart reading runs oldest to newest, with annual/quarterly and bar/line controls,
latest value and the change from the previous available report. Initial charts show
six priority metrics; Show more reveals six additional metrics at a time. Missing
observations remain gaps and negative values retain their zero baseline. Each chart
also exposes period values in a native disclosure. Charts share their implementation
with Metric trends (`multicharts` remains the compatible URL value). The list retains a semantic table, sticky first column and header,
and a keyboard-focusable scroll region; its latest column also shows the change from
the prior report. Percentage changes are omitted for zero or negative baselines,
where the absolute change remains available. View selection survives category and
frequency changes while the module is mounted. Report category and annual/quarterly controls use
labelled button groups in the same segmented style as the research tab bar: a
`glass-track` pill container with fully rounded, equal-height segments, the selected
segment on a `glass-thumb` with `text-foreground` (matching the active tab) and
unselected labels in `muted-foreground` with a `secondary` hover. The
Charts / List and Bars / Line controls share that exact treatment, and the CSV
action stays a neutral outlined pill beside them. Columns show actual fiscal ending dates; unsupported history
ranges and invented TTM columns do not appear. CSV exports raw numeric values,
protects text cells against formula injection and preserves missing data. Multi-metric
charts use a two-column grid on large screens and one column on phones, support
bar/line and annual/quarterly switches, and permit adding/removing metrics through
the shared authored Select and Buttons. Theme colors resolve through the existing
`rgb(var(--...))` runtime tokens; chart marks use the text-safe positive color in
both themes. EPS actuals and estimates have named legends and an accompanying table. Earnings
bars show a Beat / Miss / Met label and small downward pointer above the higher
bar in each reported pair. Hover/tap details retain source dates, estimated EPS,
reported EPS and the absolute difference in the supplied currency. The history
table repeats the outcome and delta; missing actuals or estimates have no outcome.
Markers are computed from reported EPS versus estimates (including losses and zero),
not inferred from source surprise percentages. The chart reserves headroom for
labels and scrolls horizontally on narrow screens to keep labels readable.
Moves after earnings (`StockEarningsMoves`) is a ListCard: four facts, then one row per report with a
bar growing left or right of a shared centre line, in `positive-fill` / `negative-fill`, beside the signed percent.
Free research data uses SEC EDGAR and the existing Yahoo provider only; nothing here
calls a paid service. Financials adds a Statements / Long-term, TTM & ratios switch:
the long-term view reads SEC company facts, keeps a real TTM column only when four
contiguous quarters connect, marks derived cells with `*` and links each date to the
filing. Earnings adds current revenue consensus and SEC filings, with 8-K Item 2.02
marking earnings releases; past revenue beat/miss, transcripts and slides have no
reliable free source and say so rather than being inferred. Peers compares up to four
user-chosen companies on one provider's definitions, restored from the `peers` query
parameter. Series color follows the company and removing one never repaints the rest;
S&P 500 stays a dashed neutral line. P/S and EV/EBITDA are hidden when listing and
reporting currencies differ, because the source's ratio mixes them. Ownership shows
Form 4 trades and a curated list of 13F investors; totals count only open-market
codes P and S, and a failed 13F name match is worded as "no name match", never "not held".
Analyst target differences are relative to the source-supplied price and are labelled
as estimates, with no claim that the stock is objectively undervalued. The target
section pairs a price-range visualization (reference and mean markers, explicit
low/high endpoints) with horizontal rating-share bars. Analyst coverage and rating
sample size retain distinct labels. Company descriptions and stock source notes
use the full available content width, without a prose-width cap. Stock chart tooltips
use a subtle theme-colored cursor; tab selection uses the green underline, while
keyboard focus adds a quiet background and text underline rather than a green box.

All modules retain localized loading, empty, retry and partial-data states. Missing
numbers use an em dash and missing values are not converted to zero. Market currency
and available financial reporting currency are distinguished. Profile source links
accept only HTTP(S). Existing news, creator, research, holdings and AI history behavior
remains available. Repeated headings inside the news, creator and research panels
remain visually hidden but available to screen readers. Active panels retain the
existing short transition and global reduced-motion behavior. Shared typography,
light/dark themes and controls retain the Kolvex identity.

Creator Opinions shows the first
10 filtered stocks with a full stock directory at `/dashboard/youtube-opinions/stocks`.
The count shows displayed/filtered totals. When more stocks match, View all links
beside the count and below the preview open that directory with search, sentiment,
scope and sort preserved. The full directory starts at 40 rows and loads 40 more
per explicit action.
Both directory tabs render one canonical list card (see **Canonical list cards**)
below the page heading and search. Tone pills lead the card; the search and the
sort Select share the next row; the displayed/filtered count, the list rule and one
column header precede 80px hover rows. Creator rows keep
the avatar, name, handle and last-updated date on the identity side and the
qualitative consensus with the opinion count on the end side; stock rows keep the
price column, creator count and their labelled disclosure. The right rail's
latest-video and holdings modules use the same card bodies below their headings,
with their view-all links as top-divided footers. Recent opinion changes follows
the directory as another list card. Controls keep 40px minimum height and existing
URL state; light, dark, phone and wide layouts share the same anatomy.
Creator detail pages show the creator’s five latest individual opinions across
all dates, with a View all opinions button that clears history filters and focuses
the full opinion history below. They order latest opinions, opinion history, then most
discussed stocks in one reading column on all screen sizes. The stock list sorts
by opinion count, initially shows at most five stocks, and offers a labelled
expansion to the full searchable list and a collapse action.
Stock and creator detail pages use the Markets card language. The trend view
controls sit above the chart: the price / opinion-strength switch on the start side
and the shared range pills in one muted track on the end side. The price chart and
its AI drawing and analysis results render in separate 24px cards below that
control row, followed by the opinion distribution card and the opinion history
card, with 24px gaps. Drawing and analysis results are portalled out of the chart
component into the second card, so the chart card keeps the same shape and height
as the Markets chart card; the AI results card stacks the written analysis first,
then the drawing detail disclosure and the saved analysis history, and hides its
top divider. The creator rail that lists who discusses the stock is one card body
below its heading, with 16px row corners, a 320px rail width, and the last-updated
date under the creator handle so names keep their width. The opinion distribution
card removes its own top padding because the card body supplies it. Controls and
loading, empty, error and retry states keep their existing behavior.

Recent opinion changes follow the directory in the left column. Its right rail
orders latest creator videos and my holdings. The video preview shows at most five
different creators, one newest imported video per creator, ordered by publication
time. All stock opinions from the same video form one group before preview selection
or pagination. `VideoOpinionCard` owns both the compact rail (two stock summaries
initially) and the full list (three initially), with explicit expansion, creator
attribution and source links. The section links to `/dashboard/youtube-opinions/opinions`,
which pages 20 complete videos at a time, ordered by publication time, with a displayed/total
video count and retryable Load more. Imported videos with no stock opinions retain
their creator and video analysis, display an analyzed status, and remain visible
when untracked uploads are hidden. They do not render a stock row or affect stock
sentiment counts. The complete list retains older videos from
the same creator. No opinion is discarded to diversify the preview. Updates
remains accessible by legacy URL but has no primary navigation tab. Legacy Research URLs redirect
to the appropriate entry so refresh and saved links keep working.

AI Research detail pages lead with the existing final conclusion, then the
investment plan, analyst evidence and supporting debate. The reading area uses
16px body text on mobile and 17px on desktop, line height 1.85 and full available
reading-column width (`w-full min-w-0 max-w-none` overrides Typography's default cap).
Markdown titles are subordinate to the stock heading; major sections use quiet
top dividers, numbered lists retain visible markers, and tables scroll within
keyboard-focusable bordered regions. Paragraphs
and sections have distinct spacing. Desktop gets a sticky section directory;
mobile uses a horizontal text directory. Analyst tabs stay visible as words,
separate from article actions. Debate verdicts precede native disclosures whose
expanded text follows document flow, without nested vertical scrolling. Both
published and completed authoring reports use `ResearchReportContent`.
Report and debate actions show a labelled Translate / Original toggle; verdicts
also expose it beside their heading. Translation uses the existing API, retains
the original on failure with an inline retry hint, and resets when source content
or the target language changes.

## Elevation & Depth

Reading surfaces are flat with quiet border separators. Hover adds the existing
muted fill. Reserve `surface-overlay` shadows and dark borders for popovers and
dialogs; research navigation and static lists do not require elevation.

## Shapes

Shared Buttons and primary sidebar selections are pills. Published AI Research
reports use 12px cards with a quiet border and no static shadow, arranged in one
column on phones, two from the small breakpoint and three from the large
breakpoint. Each card links to its report and groups stock/direction above author
and report metadata. Route navigation uses an underline and otherwise stays flat.

## Components

Stock identity always pairs a company logo with its ticker in structured stock
references. `components/ui/company-logo.tsx` owns logo loading, its white image
surface (dark for white-on-transparent artwork such as Nike's) and the symbol fallback. Every company logo and its symbol fallback renders
as a circle; the former 22% rounded-square shape is retired. Use at least the
32px `sm` size for stock tags and opinion identities. `components/ui/stock-badge.tsx` owns the bordered,
wrapping logo/ticker link used by event calendars, daily briefs and X cashtags;
calendar badges sit above the event title, separately from source attribution.
Every company in a multi-stock event gets its own badge. Existing stock lists
and detail headings retain their shared logo treatment. Broad market events
without tickers do not invent a company identity.

Markets' stock observation list uses the existing flat rows, pill Buttons and
Radix Selects inside one rounded card body. Core US stocks and Creator activity select the stock universe;
The shared Input searches the current list by ticker or company name, accepting
an optional dollar prefix. Search leads the toolbar, followed by labelled sector
and sort Selects; on phones search spans the first row. Removable filter buttons
and Reset filters preserve the current scope and restore the first ten rows.
Rows show identity and signed daily price change at every width, without a
separate creator link below each item. Below 400px the decorative sparkline
yields space to identity and price. The Watchlist star sits inside the same
rounded row background as the stock identity, trend and quote; hover and keyboard
focus highlight the whole row. It remains a separate 44px button beside the detail
link, so saving never opens the stock. The aligned Watch / 自选 heading identifies
the action column. Use ten-row Load more increments,
explicit loading/error/empty states, and the existing semantic theme tokens.
Market list state belongs to URL query parameters; local storage remembers the
last scope/filter/sort, excluding search. Search is URL state, applies before
pagination, and waits for IME composition to finish. Clear returns focus to the
search input. No-results offers Reset filters. Details retain a validated market
return link including the active search.

Creator stock directory rows retain the flat separators and existing semantic
colors. `StockDirectoryRow` defaults to a compact overview: stock identity,
latest price, today's move, historical consensus and evidence count, followed by
one truncated reason and a labelled Expand/Collapse control. The overview link
and disclosure button are separate keyboard targets. Each row independently
expands through the shared Radix Collapsible, revealing the full attributed
reason, dated price periods, 30-day creator distribution, dated opinion change,
7-day heat and the source link.
Expanded content stays in document flow and long reasons remain readable.
`OpinionChange` and `StockDirectoryContext` own these evidence treatments; qualitative
direction continues to use `OpinionStrength`. Data periods and limits are defined
in `../docs/decision-workspace.md`. No new palette, type family or surface effect
is introduced.

| Visual role | Runtime owner | Adapter and consumers |
|---|---|---|
| Semantic colors and themes | `app/globals.css` | `tailwind.config.ts` → shared UI and research views |
| Font stack | `tailwind.config.ts` | `font-sans`, `font-display`; global body sizing in CSS |
| Buttons and focus | `components/ui/button.tsx` | Pill variants; neutral navigation actions use `asChild` links |
| AI Research routes | `lib/researchRoutes.ts` | AI Research list, authoring and report return links |
| Route navigation | `components/layout/navItems.ts` | Markets, Creator Opinions and AI Research; `aria-current`, visible keyboard focus |
| Opinion source links | `components/layout/OpinionSourceNav.tsx`, `navItems.ts` and `components/common/PlatformIcons.tsx` | Sidebar child links (one rail icon each when collapsed) with platform brand marks; shared mobile source row in `DashboardLayout` |
| In-page tabs | `components/ui/tabs.tsx` | Radix tabs for peer report panels; not a replacement for route links |
| Loading and data states | `components/ui/content-loading.tsx` and the owning list | Delayed status text, pending values in known rows, explicit empty/error states and retry |
| Scrollbars | `app/globals.css` | Global standards properties and WebKit fallback; new scrollers need no opt-in class |

Signed-in detail pages return through `components/layout/PageBreadcrumb.tsx`, passed
to `DashboardLayout.breadcrumb`: a text trail such as `Markets / AMZN` with no back
arrow. Parents are links or in-app navigation buttons with at least 44px of height
and keep the existing return target, including list filters and pages. The current
page is foreground text that truncates. Loading and missing states show parents
only, so the way back stays available. The public reading pages keep
`HeaderBackButton`.

The stock workspace places the same breadcrumb above its stock identity row. Its
`PriceChart` workspace variant reserves
360px for the plot on phones and `clamp(480px, 60vh, 760px)` from the small breakpoint,
including loading and error states. Creator-opinion compact charts and the advanced
dialog retain their existing sizing. The page retains natural content scrolling.

Reddit rankings use a short 24/32px heading, an icon-only Refresh button with a
localized accessible label, and the shared search Input. The page scroller uses
`bg-background` to cover the shell's decorative grid. Below md, flat native
`details` rows show rank, the shared 32px company logo, ticker, truncated company
name and right-aligned mentions with signed percentage change beneath. Touch or
keyboard expansion reveals the full name, rank movement and upvotes. From md,
the shared Table keeps a labelled keyboard-focusable horizontal scroll region
inside the list card. Its stock rows follow the canonical 80px minimum height,
40px company logo and divider-free rhythm. Stock identity typography and the
12px gap beside the logo match the YouTube stock directory at each breakpoint.
Activity stays neutral in color.
Keep the ApeWisdom methodology link and actual fetch date/time in a compact
footer, with retry and distinct empty/search-empty states in document flow.
Repeated descriptions, coverage counts and explanatory notes are omitted.

Lucide outline icons accompany visible labels except for these return controls and
the monochrome platform brand marks on opinion-source links. Hover/focus must
reveal no otherwise inaccessible actions. Global reduced-motion rules apply to
existing page animations. Report data and author attribution come from the API;
missing reports get an empty state, never invented content. The behavioral
companion is `../docs/decision-workspace.md`.

Stock-page Creator Intelligence is owned by
`components/decision/CreatorIntelligence.tsx`. Three quiet bordered cards group
the latest creator calls into bullish, neutral or mixed, and bearish. They retain
the existing 12px card shape, semantic positive/negative direction colors and
muted neutral treatment; each group also has a written label and creator count.
The cards form three columns only when their content container reaches 42rem,
and stack below that width. Creator rows show real attribution, date and a short
preview; each group initially shows three creators with an explicit expansion
control.

A horizontally scrollable date timeline follows the cards, with wrapping creator
chips for the selected day and an inline reading region below. Selection uses
muted fills, a border and pressed state rather than color alone. The reader keeps
full opinion text in document flow with a 72ch maximum measure, including supplied
supporting points and risks. Card selection focuses and reveals that region;
timeline and chip buttons retain visible keyboard focus. Loading preserves the
card geometry, errors offer retry, and empty groups and missing stock opinions
have explicit translated messages. Preserve the existing Inter/Chinese stack
and theme tokens throughout this component.

### Authentication

Login, signup, forgotten password and reset password share the existing theme,
Inter/Chinese stack and one flat bordered card. `AuthLayout` centers a reading
column capped at 440px, with 16px outer horizontal space and 24px card padding
on phones, increasing card padding to 32px from the small breakpoint. The card
has 12px corners and no static shadow. Its heading is 30px semibold; supporting
copy is 14px with 24px line height. The page scrolls with the document, and the
localized heading also supplies the browser title. Authentication retains
BaseLayout's animated grid background and its reduced-motion fallback.
`AuthLayout`'s Tailwind classes disable only the form's entry animation; runtime tokens remain the
color authority.

**The Shared Auth Controls Rule.** Auth forms use the shared Input's `auth`
variant for aligned 48px controls with 12px corners, semantic borders, muted
fill, 16px text and visible focus. Password visibility augments this same Input.
Shared pill Buttons provide full-width primary and outline actions; shared Radix
tabs provide two equal pill-shaped login/signup choices with visible keyboard
focus. The `auth` list reuses the shared sliding `bg-foreground` indicator behind
the active `text-background` label, keeping text and fill paired in both themes.
Its two-column grid needs no horizontal scroll fades. Labels, hints, validation
messages and status copy follow the active
Chinese or English locale. Invalid fields expose their associated description
and semantic negative border; submission focuses the first invalid field.

#### Canonical UI Map for authentication

| Capability | Canonical owner | Source of truth | Allowed variants | Verification |
|---|---|---|---|---|
| Input/Text field | `components/ui/input.tsx` | Runtime semantic tokens and shared Input | Default; `auth` for 48px authentication fields | Captured light/dark layouts and empty-form focus/errors; invalid border uses `aria-[invalid=true]` selectors |
| Password visibility | `components/ui/password-input.tsx` | Shared Input and `lib/i18n/locales/{zh,en}.json` | Same Input variants; localized show/hide button | Keyboard Enter toggles type and accessible name; preserves autocomplete and paste |
| Tabs | `components/ui/tabs.tsx` | Shared Radix tabs | Default scrolling list; `auth` two-column list without scroll clipping | ArrowLeft/ArrowRight mode switching and visible focus |
| Label/Button | `components/ui/label.tsx`; `components/ui/button.tsx` | Shared label and pill button variants | Auth uses labelled fields and large primary/outline actions | Captured alignment and keyboard focus |
| Field descriptions, validation and feedback | `components/auth/AuthUI.tsx` with the owning form | Locale messages and local form state | Field hint/error; alert/status; busy submit; recovery back link | Empty login/signup/recovery and invalid reset captured; API busy/success/failure presentation checked in source |
| Auth shell | `components/auth/AuthLayout.tsx` | Runtime theme; localized route title/subtitle | Login/signup at `/auth`; `/auth/forgot-password`; `/auth/reset-password` | Desktop/light and 390px mobile/dark captures; document width and scrolling |

The presentation retains the backend-defined six-character password minimum
and existing authentication services and redirect handling. Browser verification
covered local validation and the invalid recovery-link state; it did not complete
real sign-in, account creation, OAuth, reset-email delivery or password updates.
The valid reset form and service result states were checked in source. English
copy was checked statically, without an English runtime capture.

## Do's and Don'ts

- Keep creator discovery and the former Research overview within Creator Opinions.
- Keep published reports under AI Research and the stock detail route under Markets.
- Reuse semantic theme tokens, translated labels and shared UI primitives.
- Preserve administrator-only authoring and existing backend access checks.
- Do not restore the former Research or Deep Research navigation entries.
- The stock workspace offers user-requested shared AI analysis generation and version history. The public report library retains its reading workflow.

## Stock analysis history

Creator opinions use `America/New_York` calendar dates across cards, filters,
daily summaries and price-chart annotations. `lib/opinionDates.ts` owns their
display formatting; date-only values remain calendar labels in every viewer's
timezone. The backend verifies imported YouTube publication instants against
the YouTube Data API, stores the UTC instant, and derives `opinion_date` in New
York. Admin publication edits use New York calendar dates and preserve the full
original timestamp when unchanged.

`CreatorShare` adds one Share action beside the creator profile action. Its
shared Radix dialog opens on Link & social: copy the public link or complete
share text, open X/Facebook/WhatsApp/email composers, or explicitly invoke the
native share menu. `/share/creators/[channelId]` reads the same public latest-video
API without forwarding reader credentials and shows every stock summary without
requiring sign-in. The link follows the newest imported video, independently of
screen filters and pagination; publication remains the reader's explicit action.
Image is a tab inside this same flow; canvas/fonts load only when selected.
`lib/creatorShareImage.ts` draws
1080px-wide PNGs with content-fitted height up to 1440px using a snapshot of the preview's inherited CSS color tokens,
computed website font family and `rounded-xl` radius. `app/globals.css` remains
the color owner, including light and dark themes; the renderer maintains no
separate palette. `lib/brandAssets.ts` owns the candlestick path and existing
logo color consumed by both `LogoIcon` and the renderer. The image shares the
website's Kolvex wordmark, flat bordered card and row separators, and calls
`describeStrength` for the same translated label and three-step meter as
`OpinionStrength`. Theme changes invalidate and regenerate the preview.
Full summaries continue
onto numbered pages; opinions that fit on a new page remain together. Source
title and link remain visible. Every image includes the creator's circular avatar
beside the name/date; unavailable avatars use the name initial. The existing
same-origin image proxy owns YouTube CDN loading for canvas export. The preview
and loading region share a viewport-bounded frame (45dvh, up to 440px), with the
complete image contained inside it. Card and footer height follow the content so
short pages do not retain a large blank area. Desktop and mobile readers can save each
image, while supported devices can explicitly open native file sharing. PNGs
are prepared before the share click and remain local; object URLs are revoked
on page changes and close. Empty/error/retry states retain the same dialog. Every CreatorShare trigger is an icon-only ghost button (44px on phones,
36px from `sm`) with a bilingual `aria-label`; on a video card it sits at the
right end of the title row. The dialog uses `DialogContent layout="sheet"`:
a bottom sheet on phones, centred from `sm`. A full-width SegmentedControl
switches Image / Text, the body scrolls, and the actions stay in a fixed footer.
On a video card Image is selected first and an "Include" checkbox group sits
below the preview, led by the whole-video summary when one exists. Each choice combines its ticker, opinion strength and summary. The count
and select-all control apply to all of the selected video's recorded opinions.
Changing the selection invalidates the PNG preview and updates the copied text.
The video preview is capped at 32dvh or 320px to keep export actions in view.
The text tab labels the source URL as the original video link.

`components/decision/AnalysisHistory.tsx` owns the shared dated version list,
pagination, current marker, historical-view notice, retry and current-version
switching for both technical analysis and shared research. Its `useStockHistory`
hook owns cancellable loads and conflict recovery. Existing Buttons and native
disclosures retain the established colors, shapes and keyboard behavior.

`PriceChart` reads saved technical snapshots and derives AI drawings from their
original coordinates. Historical viewing uses captured OHLCV bars and does not
write the chart-drawing store or the current-version pointer. Manual drawings
retain their existing sync. Personal research uses the existing background job
API; completed reports are snapshotted in the database, and the existing shared
`ResearchReportContent` renders complete saved reports. Missing technical,
fundamental and news analysis offers an explicit generation action. Generation
happens only after a click, saves a new version and preserves older versions.

AI chart actions are separate: **AI analysis** produces written interpretation
and requested technical findings; **AI drawings** produces chart overlays only.
`PriceChart` owns independent selected/current snapshots for `technical` and
`drawings`. Updating, clearing or restoring one channel preserves the other.
Both compact and advanced charts show the two explicitly labelled buttons;
analysis focus controls apply to the text action. Each channel has separate
history controls and its own current-version marker.

AI drawings expose the shared `DrawingVersionSelector` in both charts' AI control
regions, using the authored Select. Options show saved time, model and the current
marker. Generation retains immutable older versions; viewing does not change the
saved current pointer. Loading older versions preserves the viewed version.
Hide only removes overlays from view; selecting any saved version restores them,
including the same version and any lines deleted from it. AI drawings can be
selected and deleted but not moved: no drag handles, a pointer cursor, and a drag
on one pans the chart. Returning to current and setting a historical version
as current remain explicit actions. Text analysis retains its history disclosure.


AI analysis focus uses a single disclosure row with a preview of selected topics.
Expanded controls use the shared Checkbox in a flat two-column mobile/four-column
wide grid. Optional scenario entry appears only after Add scenario; limited-data
categories live under More categories with an explicit availability note. The
written result leads with its summary, then a Technical evidence disclosure;
unavailable standard topics share one notice. Preserve the existing theme tokens,
keyboard focus and Inter/Chinese typography rather than adding colored topic pills.

Chart focus controls use `TechnicalFocusSelector` dialogs for written analysis and
AI drawings separately. Opening copies the saved selection into a draft; confirm
applies it, while cancel, Escape and dismissal discard it. Checkboxes wrap into
two columns on phones and three on desktop. Changing focus takes effect only on
the next generation, preserving saved results. Drawing categories include levels,
trendlines, candidate Elliott counts, computed EMA paths, detected chart and
candlestick patterns, and Fibonacci. Wave counts remain explicitly tentative;
missing detections show an unavailable state. Annotation dates and prices belong
to the saved drawing version; EMA paths render as a single polyline rather than
hundreds of editable segments.

Chart AI analysis and drawings require an explicit selection from the shared
`lib/aiModels.ts` catalogue and the user's own configured provider key. The
chart uses the shared Radix Select and offers API Keys settings when configuration
is missing or invalid. No server model or key fallback is allowed. Result
metadata shows the provider and API model from the saved snapshot; changing the
selector never changes attribution on an existing result. Legacy snapshots with
no model metadata omit attribution.

`ResultHeader` is the one header for both the analysis panel and the `条件计划`
card: eyebrow label, trend/plan title, bias/direction badge and the same
provenance line (interval, visible window, generated time, author and completed
model) in the same typography and order. The plan card is derived from the same
saved analysis version, so both headers show identical values for that version.

Only written analysis carries a conditional setup; it is the single execution
plan. The chart marks its entry at the range midpoint, invalidation and each
target from the selected analysis version, and the `条件计划` card shows the full
range, conditional reason, reward-to-risk ratio and evidence-alignment score.
The server validates direction and price ordering and computes the ratio from
the entry midpoint and nearest target. Invalid or neutral setups produce no plan
overlays and an unavailable plan finding. Drawing requests never return a setup,
so the chart plan and the card cannot diverge. These fields remain in the
immutable saved analysis payload; the separate drawing payload stores annotations
only.

Drawing and analysis selectors expose breakout/breakdown, retest and false-break
categories. Detected events remain chart annotations inside the saved drawing
version; labels distinguish pending, confirmed, failed and unconfirmed breaks.
Detection uses swing levels confirmed before the event, tolerance from preceding
candles, two consecutive closes for confirmation, a ten-bar retest window and a
five-bar failed-break window. Wick rejection is separate from a close crossing.
These are declared detection rules, not a guarantee that a future break or retest
will occur. The drawings result has no expandable panel: annotation ownership and
generation metadata live with the chart layers and saved drawing version, so the
chart itself is the result.

## Chart controls and result reading

No chart paints a background of its own. The K-line plot and its oscillator panes
(`PriceGraph`, `OscillatorPane`), the opinion trend (`StrengthChart`) and Recharts
line, area, bar and donut charts all sit directly on the card or page surface
around them. Only the fullscreen chart container is opaque, using the theme
background token. The main K-line plot indicates keyboard focus with the shared
focus background. Sparklines in rows and market cards are transparent
too, so the enclosing surface shows through on hover and keyboard focus.

`ChartView` places the primary AI analysis and secondary AI drawings actions
first, with a quiet AI settings action aligned right. Phones keep the two
generation actions and icon settings action on one row with 44px minimum touch
targets. Desktop uses compact 36px controls. The shared Radix dialog's `sheet`
variant anchors settings to the phone's bottom safe area and centers it on
desktop; only its body scrolls, keeping the close action reachable. It contains the model selector and
`PriceChart`'s analysis/drawing tabs. `TechnicalFocusSelector` reuses its topic
editor inline in each tab, with immediate settings updates for the next generation;
its standalone dialog variant retains draft/apply/cancel behavior. Saved drawing
versions appear inside the drawing tab. No model field, focus summary rows or
version dropdown sit above the chart. Common focus topics stay visible; more
technical topics use a native disclosure that shows the selected count. On phones,
manual drawing tools use a labelled popover, color selection uses a swatch popover,
and zoom/edit actions occupy a second row without overflowing the page.
Selecting generation before choosing a model opens settings, with guidance
and the API Keys settings link inside the settings dialog. The shared authored
Select owns keyboard selection and a trigger-width, height-bounded popup.

`useChartAiJobs` in `PriceChart` owns background job state shared by compact and
fullscreen charts. Queued/running status and safe localized errors appear beside
the AI controls; the fullscreen mobile status remains visible outside its AI
popover. Status failures offer Check status rather than another generation.
Pending jobs disable duplicate generation, survive navigation and resume polling
on return. A successful job reloads the saved version; failure retains the previous
saved analysis and drawing pointers. Uncertain submission retries reuse the same
idempotency key. No task runs simply by opening the chart.

The advanced chart uses the shared `DialogContent` fullscreen layout variant.
Its visible title and translated close action occupy a compact fixed header.
The fullscreen body never scrolls: the chart fills the remaining viewport height,
with quote/OHLC data and drawing tools above it and time controls below. AI model,
actions, focus settings and results share a 288px right rail on desktop; only
that rail scrolls. Below the desktop breakpoint, AI controls and results open
from a translated toolbar action in a bounded popover. Nested focus dialogs retain their existing draft,
confirmation and Escape behavior. Default dialog geometry is unchanged.

The standalone 看盘 workspace places **Bar replay** and the fullscreen toggle at the
end of its OHLC header. Browser fullscreen fills the display, hides browser and dashboard
navigation, and keeps the chart panels. The mobile panel dock moves to the bottom safe
area. The fullscreen layout activates after the browser confirms entry. If the request
fails or fullscreen is unavailable, the regular layout stays visible and a toast explains
the result.

Replay adds a thin control row between the range strip and the oscillator. Start with
a candle tap, keyboard selection on the plot, or the timeline. The playback row
combines step and play/pause buttons, a labelled timeline with the current bar date,
and the shared Select for playback speed. The timeline wraps below the controls on
phones. During replay, the chart hides live quotes, side panels, historical annotations
and forecasts. Indicators and oscillator values follow the revealed bars.

Written analysis leads with trend, direction and a 16px/28px conclusion. Saved
analysis and conditional plans can offer a compact inline translation action
when their original language differs from the workspace language. Translated
text is identified and the original remains readable during loading and errors.
`AnalysisSummary` clamps the conclusion to three rendered lines and only shows the
expand/collapse control when the text actually overflows at the current width; the
check measures the rendered paragraph (and re-runs on width and font changes), not
a character count. Expanding restores the full saved text. Invalidation remains
visible, followed by key prices; price explanations, technical findings and
indicator/trendline details use native disclosures.
Secondary actions follow the report rather than competing with its heading.
Conditional drawing plans lead with the entry range, stop, targets and ratio in
a wrapping data strip. Their full rationale and signal detection rules expand
in document flow. Body explanations use 14px/28px text and a 72ch maximum
measure; metadata uses 12px/20px. Existing content, attribution, saved history,
theme tokens and Chinese/English messages remain authoritative.

### Canonical UI Map for chart analysis

| Capability | Canonical owner | Source of truth | Allowed variants | Verification |
|---|---|---|---|---|
| Select/Listbox | `components/ui/select.tsx` | DESIGN.md; `lib/aiModels.ts` catalogue | Authored Radix model and interval selectors | Browser keyboard, popup width, collision and bounded scrolling |
| Overlay | `components/ui/dialog.tsx` | DESIGN.md; `PriceChart` and focus draft behavior | Default dialog; fullscreen chart; mobile sheet/desktop dialog for AI settings | Browser nested Escape, close, focus restoration and narrow layout |
| Disclosure | Native details | Saved analysis payload | Technical evidence and plan rationale | Browser expand/collapse and long content |

## Stock research reading

Stock detail research reuses `ReportCard` for the investment thesis, evidence and
bull/bear discussion. The same translation hook, visible Translate/Show original
action and inline failure recovery apply to published and saved versions.
Translations are requested explicitly, keyed to source content and locale, and
never replace the saved report. Evidence is arranged vertically so long Chinese
and English reports retain a comfortable measure on desktop and phone.
`components/trading-analysis/markdown.tsx` owns report typography: 72ch maximum
measure, 1.85 line height, separated paragraphs, semantic Markdown headings,
lists, emphasis and horizontally scrollable tables/code. It uses the existing
global theme tokens and font stack.

## Creator detail loading

Creator Opinions keeps the current page readable while preparing an internal
detail navigation, then commits the route and its data together. A compact
status sits above the content without moving it. Cold loads use the existing
Loader2/status treatment rather than large skeleton blocks; missing creator
names use a localized page label, never a raw channel ID.
`lib/youtubeOpinionsApi.ts` owns a bounded 30-second in-memory dashboard cache
and concurrent-request reuse. Context and first-page opinions share a request
when their filters match. Refresh and successful admin edits invalidate it;
failed requests are not cached and requests time out after 20 seconds.

## Daily Briefs

Daily Briefs is a primary route at `/dashboard/briefs`, shared by the desktop
sidebar and mobile navigation. Primary navigation follows Markets / 行情, Daily Briefs / 日报, News / 新闻,
KOL Opinions / KOL 观点, then Research / 研究 on desktop and mobile. Mobile
retains its menu control; Portfolio remains excluded from the mobile tabs. The route is readable by signed-in
users; only administrators import content. Importing makes the issue visible
immediately, as requested in the reader-flow extension.

The reader uses the existing 1080px reading width, 16/32px page padding,
Inter/Chinese stack and semantic light/dark tokens. It renders the selected
issue's full `BriefContent` immediately, with no summary card or read-more step.
Supplied image credits remain visible; no new design tokens are introduced.

Shared Radix Tabs owns pre-market/intraday/post-market selection and keyboard navigation. There
is no All tab. Opening without an explicit edition chooses pre-market before
06:30 America/Los_Angeles, intraday until 14:00 and post-market thereafter, including weekends;
this is an editorial time rule, not an exchange holiday/early-close schedule.
Explicit type/date URL selection always wins. The reader requests the unique
`{type}-{date}` detail directly, and a missing issue shows an edition-specific
empty state without switching to another date or edition. Legacy article URLs
remain supported; Admin import and preview share the three-edition contract.
`BriefContent` owns the article in both admin preview and the reader, and
`BriefImage` owns images, captions, credit links and failed-image placeholders.
Long text wraps; article disclosures remain in document flow.

`useBriefData` owns bounded, cancellable reads, stale-response protection and
focus/reconnection refresh. Loading uses the existing Loader2/status treatment.
Empty, missing, expired-session and retryable error states are localized.
Imported article text remains in its source language. `app/globals.css` remains
the theme and scrollbar owner; the page's established content scroller owns
vertical scrolling.

### Brief calendar

The date button opens the monthly calendar in the shared Radix Popover.
It is closed initially on desktop and phones; selection closes it and restores
focus to the trigger. Escape and outside click dismiss it. Collision-aware
placement and bounded internal scrolling keep the popup within the viewport. The introductory sentence and
import action are absent from the reader, per the follow-up request. Importing
remains in Admin. Calendar owns dates, not financial events or a generated
market schedule.

`components/ui/calendar.tsx` (React Day Picker) owns date-grid keyboard behavior.
`BriefCalendar` is its editorial variant: localized months/weekdays/labels,
Pacific today, filled circle/square/outlined circle pre-market/intraday/post-market markers and matching accessible
day labels. Selected dates use existing foreground/background tokens for contrast.
The calendar queries only its displayed month, at most 93 issue records. Marker
loading/failure has its own retry without blocking reading.

`date=YYYY-MM-DD` and `type=morning|intraday|evening` live in URLs; date and edition
changes retain the other choice. Opening without a valid date selects today
in America/Los_Angeles and requests only that date’s selected edition. Empty days show an empty
state, never an older latest issue. There is no All dates mode. Today returns
to the current Pacific date; previous/next day cross month and year boundaries.
Dates remain calendar labels in every reader timezone.


## Public research reading

The anonymous content library lives at `/research`, `/research/[id]`, `/creators`,
`/stocks` and `/stocks/[ticker]`. Existing `/share/creators/[channelId]` URLs remain
canonical for each creator's latest imported video; no competing creator detail
URL is introduced. Homepage research links lead to these public reading routes.
Authenticated authoring, portfolios, accounts and daily briefs keep their existing
access rules.

Public library copy defaults to Chinese in cached HTML. The header shows both
`中文` and `English` as buttons with a visible selected state. The reading shell
shares the browser language preference with the landing, auth, contact, legal,
and workspace pages and updates its `lang` attribute. Interface
labels and dates follow the selection; source names and report bodies keep their
supplied text. The shell has crawlable text
navigation, document scrolling, 16/32px padding, 1120px outer width and the
existing shared Button, logo and semantic light/dark tokens. Stock identifiers,
source names and New York opinion dates carry hierarchy; no promotional metrics
or independent color palette are introduced. Report bodies reuse `MarkdownBody`.
All supplied report sections appear in server HTML, including native discussion
disclosures. Public pages do not request translations or trigger AI generation.

Lists use 20-item numbered URL pages with real previous/next links, explicit
empty states and retryable route errors. Navigation waits for server content
without a streaming loading boundary so missing pages retain real HTTP 404 status. Each page has its own
canonical URL. Missing and unpublished reports return not-found; backend failures
remain errors. Publication is checked on every revalidated fetch; public content uses a
600-second cache and publication actions invalidate its cache tag. Dynamic sitemap discovery reads public endpoints only, includes all
published report batches and public opinion directories, and fails visibly if
its data source fails. Full access and testing details live in
`../docs/public-reading.md`.



### Public directory motion

`ReadingMotion` and `readingMotionClass` in `components/public/ReadingLayout.tsx` add progressive
animation to `/research`, `/creators` and `/stocks`. The existing reading layout,
font stack, colors and card recipes remain authoritative. Headings and list items
enter once per route or URL page with a 500ms opacity and 12px upward reveal;
visible items stagger by 40ms, capped at 160ms. An IntersectionObserver reveals
later items as they enter, with at most 150ms stagger per batch. No scroll handler,
new animation dependency, data request or layout sizing is introduced.

On fine pointers, report cards lift 4px and their logos scale to 1.06; directory
rows and their arrow move 4px. Press feedback uses scale .99, while header and
pagination controls use .97. The shared segmented control moves its thumb to the current section. All motion uses the existing `--ease-out-quint` token, with 300ms color
transitions and 500ms transforms. Hover movement is disabled on touch devices.
Keyboard focus remains visible and immediately reveals its target. Reduced motion,
print, absent browser APIs and JavaScript-disabled reading retain visible content;
active animations and observers are cleaned up on navigation. No fonts or
heading gradients are added by this motion update.

### Public and workspace presentation parity

Public reading uses the workspace's 28/32px headings, 15px directory identifiers,
12px metadata, 16/32px page padding and semantic surfaces. The public header uses
the same compact header rhythm, shared theme toggle and pill Buttons. A single
scrollable `SegmentedControl` carries the section links and centers the active
section where space permits. A small position indicator tracks horizontal overflow.
Below 768px, the top toolbar slides out of view while scrolling down. The tabs
remain accessible. Scrolling up or focusing a toolbar control reveals it.
Public stock pages pair the company name and ticker with linked counts, a
labelled opinion distribution and a closing price chart. Its range switcher
uses the same segmented control. The header retains document scrolling and anonymous access.

`ResearchSummaryCard` owns report presentation in both `PublishedResearch` and
public `ResearchList`: company logo and decision above author/date metadata,
12px corners, quiet border and no static shadow. Public lists use the same
one/two/three-column breakpoints. Related reports in a stock sidebar use the
single-column variant of that same card. `ReadingDirectories` reuses the canonical
list card (`components/ui/list-card.tsx`) for public stock and creator
directories, and `ReadingElements` uses it for public opinion feeds, keeping the
creator avatar, company logo and reading measure.

`StrengthIndicator` owns the qualitative word/meter presentation. The existing
`OpinionStrength` supplies the active workspace translation; public reading
uses the selected interface language. Stock opinion rows and creator share
pages reuse that presentation, avatar sizes, 15px/28px text and source-video icon.
Creator shares use `ReadingLayout`, preserving their existing sharing actions.

`reader-styles.ts` owns the report grid, conclusion panel and directory-link
recipes for public reports and `ResearchReportContent`. Public report bodies keep
all evidence in server HTML while matching the workspace's sticky desktop
contents, horizontally scrolling mobile contents, conclusion surface and shared
`MarkdownBody` typography. Access rules, content, URLs and SEO metadata stay under
their existing owners; visual parity does not introduce authenticated app shell
providers or hide the public body behind tabs.


## News terminal

`/dashboard/news` is a single-column reading feed. The list card's toolbar holds
the delayed-headline notice, update status, pause/resume and refresh.
Date separators and local timestamps introduce plain headline links. There are
no row actions, bookmarks, source tags, category rails, search, Focus rules,
details panes/drawers or related-symbol chips.

Headlines follow the active application locale automatically. English uses the
English RSS source; Chinese translates the displayed rows without a manual
button. `useNewsTranslations` reuses the existing `translateText` client/API,
limits concurrency to three, deduplicates title text and retains up to 1000
translations in memory. Switching language or correcting source text cancels
outdated work. A pass times out after 45 seconds. Pending/failed translations
retain readable originals; one page status and retry action handles failures.
Translations are display-only and never replace the source article.

Shared pill Buttons, Inter/Chinese typography, semantic themes and the existing
content scroller remain canonical. Feed updates stay buffered behind an explicit
reveal button. Rendering starts at 40 rows and expands explicitly; only displayed
rows are translated. The source remains documented in `../docs/news-feed.md`.


### Public valuation calculator

`/valuation` starts with one action: pick a stock. Method and earnings fields appear only after that,
already filled in. The result is a single table (multiple, value per share, gap to today's price) with
today's multiple slotted in by size and marked in words, and the reader's own multiple as the last row.
Gaps carry a sign as well as colour. Definitions of P/E, PEG and earnings per share stay in InfoTips.

## Public landing page

The public `/` surface uses `components/pages/HomePageClient.tsx` and the
`components/landing/` components, styled with Tailwind only. Existing semantic theme tokens, Inter/Chinese
fonts, shared pill Buttons, navigation labels and public URLs remain canonical.
The landing page is a marketing surface with stronger motion than the workspace.

The hero is a centered overlay composition. In light mode, stock-research copy
and links sit over the shared Wayglim background mounted by `SiteBackground`.
A soft veil follows the center of the viewport to keep the heading legible.
The dark theme uses Waylume artwork through `LandingBackground`. When the
effective dark palette is Mono, the homepage switches to the monochrome
Wayglim Prism Flow export. Desktop plays the loop with pointer response and
uses the opening frame for reduced motion. Narrow and touch screens use a WebP
of that frame. Higher contrast and reduced transparency hide the Mono artwork.
The landing shell and its header let the backdrop show through.
The former closing CTA section is removed, including its accompanying text,
as requested. The feature links lead directly into the existing footer.
Header destinations are grouped in the shared Radix dropdown behind a single
Navigation button. Both that menu and the feature links use the shared
`components/landing/landingNavigation.ts` destinations in this order:
Stock research / 股票研究 (`/research`), Creator opinions / 博主观点
(`/creators`), Stock directory / 股票目录 (`/stocks`).
On phones the trigger is an accessibly labelled menu icon; the redundant
header signup CTA is hidden while the hero signup action remains available.
Selecting a destination closes the menu and opens its public route. The artwork has no central
Logo disc or circular frame. The previous
NVDA/TSLA/AMD stock reader is removed from the homepage. The signal field is
abstract brand artwork, not a chart or a representation of market data.
The Wayglim look (studio settings) is kept in `components/layout/WayglimBackground.tsx`;
the Waylume/Wayglim backdrops share one engine in `components/backgrounds/WaylumeCanvas.tsx`.
The root layout mounts one decorative background layer in light mode. The
desktop homepage plays the Wayglim loop, and desktop interior routes pause it.
Phones load a WebP of the exported opening frame, with portrait and landscape
compositions in `public/media/wayglim-*.webp`. Reading and workspace routes add
a light veil. The page theme supplies the fallback when desktop WebGL is
unavailable. Higher contrast and reduced-transparency preferences show the
solid page surface.

The headline cycles through five localized two-line phrases using typing,
reading pauses and deletion, with a blinking caret. Both line heights are reserved
so the actions do not move during a cycle. Initial HTML contains the complete
first phrase, which also remains the stable accessible heading; animated text
is hidden from screen readers. Locale changes reset the cycle, and offscreen or
hidden-document states suspend its timer. The primary CTA responds to mouse
proximity, and feature links reveal once on entry. The hero's primary link opens `/auth`; its secondary link opens
`/research`. Product navigation anchors the hero. Existing feature links retain their routes, portfolio visibility switch and content owners.

The three feature destinations form a compact row capped at 920px, using
16px headings, 12px descriptions and 16px arrows with 24/32px section padding.
They stack with compact spacing on phones and retain at least 44px click targets.
The composition remains centered at every breakpoint, with 20px phone gutters. Desktop display type
scales from 44 to 72px; phone type scales from 36 to 54px. Both light and dark
modes use existing theme colors, with green as the only accent. The hero reserves a responsive minimum height to prevent layout shifts.

System reduced motion makes the field static, removes pointer/click responses,
disables magnetic movement and shows the complete first headline without a caret
or typing timer. The background engine suspends drawing when the document is hidden. Supporting reveals retain
keyboard-focus handling and reduced-motion behavior.


### Portfolio visibility

Portfolio is temporarily hidden through `lib/productFeatures.ts`. Navigation,
landing promotions, holdings filters and position panels follow this switch.
Disabled portfolio URLs redirect to Markets; account and holdings data are retained.
The homepage feature grid adapts to the number of visible entries.


## Market overview

Markets presents S&P 500, NASDAQ Composite, Dow Jones, Russell 2000 and VIX
as five equal index cards above the stock list and desktop rail. Each card groups
its trading date, index symbol, point value, signed change and a 96px chart.
Index points have no currency prefix; the data uses the actual index symbols
(^GSPC, ^IXIC, ^DJI, ^RUT, ^VIX), rather than ETF proxy prices.
The shared range controls update every chart. Cards stay at 272 × 272px in a single horizontal row on every viewport.
The overview scrolls horizontally with a visible themed scrollbar, native touch
and keyboard scrolling, and proximity scroll snapping; cards never shrink or wrap. They retain existing
card/background/border tokens, 12px corners, tabular figures and semantic
green/orange direction colors. Missing data keeps card geometry and offers
retry; dates come from chart data. Other market lists and analysis routes retain
their existing owners.

Market overview cards link as a whole to the corresponding index detail route.
`lib/marketBenchmarks.ts` owns the five supported index symbols; the market
route accepts that allowlist alongside ordinary tickers. Index detail headings
show localized index names and point values without a currency prefix. Card
retry buttons remain separate from the link, with independent keyboard focus.


The CNN Fear & Greed reading is a column of the Sentiment tab's market backdrop, with its source link,
the rating in words and a compact horizontal scale split into CNN's five ranges (0–25, 25–45, 45–55,
55–75, 75–100). It shares the market risk colours (`moodTone` in
`components/market-risk/palette.ts`): in fear the score, current band and marker use
`--negative`; in greed they use `--primary`; in neutral the score stays foreground and the
band and marker use `--primary`. The other bands stay grey. Its line follows the tab's range, and hovering it shows that day's score, rating and marker. CSV administration uses the shared
Input, Textarea, Card and Button. Preview shows count and dates before import.

### Featured investors

The featured spotlight uses the shared large AvatarRail with portraits or name
monograms. Choosing a tile switches the spotlight card below it. For 13F
filings, the card displays the person and the reporting institution. Portrait
credits appear after the spotlight. The card places
the five largest disclosed share positions before the 13F simulated return
chart, with SPY as a comparison. Pelosi uses the same card structure for
disclosed trades and the selected stock's return.

The separate 13F institution directory has a divider, section heading, firm
marks, and a Sort button using the shared FilterSheet. Directory sorting never
changes the active spotlight.

### Market activity lists

The market movers section retains flat rows and existing text/direction colors.
Creator coverage quotes load in batches of five with at most three requests in
flight. Successful batches render immediately; pending prices show the `PendingValue` line,
and a partial failure keeps valid quotes and exposes a quote retry action. The
proxy preserves cached successes and never turns failures into zero prices.
The backend bounds quote workers and batch wait time so an unavailable symbol
cannot block the full catalogue or the server event loop.

The Stock watch header places its title on the left, the existing segmented lists
in the center and the search and filter actions on the right. On narrow screens
the segmented lists move to a second row and scroll horizontally when needed.
The search icon links to dashboard search. The shared FilterSheet holds the
current-list search and applicable Select controls at all viewport widths.
The column header in the canonical list card precedes 80px hover rows without
per-row separators. A passive sparkline sits between creator consensus
and price, following the shared 1D/1W/1M/3M range. Desktop fixed columns are
120px consensus, 88px trend, 88px price and 72px change. On phones, the trend
keeps a 72px column; price and daily change stack in an 80px column and creator
consensus is hidden. Row links include the trend and still open the K-line page.
Trends use actual close observations, with green/orange based on range endpoints
and a muted line for no net change. SVG previews contain no interactive elements.
They load within 200px of the viewport, queue at most three history requests,
reuse successful results for five minutes, and cancel on range/list changes.
Missing history is shown as a dash, never as a synthetic curve.
The creator updates rail aligns its heading with the movers heading, uses 80px
rows and places its stock-directory link after the updates. A thin divider
separates the rail on desktop. All entries retain their existing detail routes,
shared logos, opinion-strength presentation and keyboard focus treatment.

The shared primary navigation order is Markets, Daily Briefs, News, KOL Opinions,
then Research. Chinese navigation labels are 行情、日报、新闻、KOL 观点、研究.
`components/layout/navItems.ts` owns this order for the sidebar and mobile tabs;
existing destination routes and active-state matching remain canonical.

### Rate outlook, prediction markets and macro indicators in Markets

Rate outlook (利率走势, `tab=rates`, CME FedWatch) and Prediction markets (市场预测,
`tab=predictions`, Polymarket) are separate tabs that share the `MarketOddsPanel` shell:
filter, refresh and info controls in the tab row; one ListCard with a summary line and
source name on top; one warning notice for stale or partial data; and a footer with the source link and time. Neither tab collapses. The old
`tab=expectations` address opens Rate outlook.

Rate outlook shows the
next decision as `FedDecisionCard`: the most likely move, current → likely target range and
days left, beside a Federal Reserve facade whose three columns (cut / no change / hike) fill
to their probability, the highest in `--primary` and the rest neutral. 25 bp / 50+ bp cut
subtotals follow,
then an expected rate path line chart (single `--primary` series, so it follows the chosen palette, dashed
current-rate reference, hover tooltip with the most likely range) and a meeting ×
target-range table whose cells are shaded with `--primary` by probability. The
table is the chart's accessible data view. Below `md` the table becomes
`FedMeetingOddsList`: one row per meeting with its most likely range and probability;
tapping a row lists every range with a non-zero probability as a `--primary` bar with
its value. One row is open at a time, starting with the next meeting. Values use tabular
figures.
Cold reads use ContentLoading, failed reads expose Retry, and retained stale
snapshots carry a visible stale label. No external iframe or history of past
probabilities is shown. Each panel loads only while its tab is open.

Prediction markets lists Polymarket tech-stock events as flat rows. Desktop rows align company logos and linked questions,
outcome probabilities, and USD volume and ET deadlines in three columns. Phones
stack those groups. Two-way odds are one split bar (first outcome `--primary`, so it follows the chosen palette; second neutral)
with check/cross icons, both values below it, and for Yes/No questions a plain-language reading above
(市场认为：几乎不会发生 …). Up/down colours are not used, because Yes is not always good news.
Outcomes without a price fall back to `OddsTile` and are never drawn. Rows have no source details.
The stock filter narrows the current snapshot without changing its volume ranking.
Lists start with ten markets and offer explicit Load more. Refresh and info use
shared primitives. Original questions retain their source language, and interface
labels use zh/en. Stale rows and partial-source failures keep visible status labels.


Markets uses the shared Radix Tabs primitive in this order: Market overview, Market trends, Heatmap,
Sentiment, CTA model, Macro indicators, Rate outlook, Event calendar, Prediction markets (prices, then mood
and positioning, then the economy and rates, then what is coming up; Sentiment and CTA follow the `marketRisk`
flag). Below the index cards the overview shows 「市场速览」 (`MarketGlance`): one card per other tab in the same
order, each one picture with only its key numbers, and a 「更多」 link into the tab: sector bars from zero with the
two ends named; the ten largest companies as heat tiles over the rise/fall split; the Fear & Greed scale over the
put/call and AAII splits, with the share above the 200-day average and
52-week highs / lows beneath; three months of model exposure; a one-year line per indicator; cut / hold / hike columns;
seven days with a dot per important event; and odds bars. Colours follow the tab each picture comes from, every
picture has its number or a text label, and names cut short keep the full text in `title`.
Each figure appears once on the overview: no separate summary row repeats the cards. The pictures in a row stretch to its tallest card. It is a four-column grid
from `xl` and a peeking strip below. Card strips here scroll sideways only (`overflow-x-auto overflow-y-hidden`): cards waiting
to rise sit 14px low, and that overflow would otherwise trap a vertical swipe meant for the page. On phones the strip has two rows of cards 45% wide, so four show at once and
the next column peeks in; there the cards use short labels, nine heat tiles and two predictions. The full reading of a figure lives only in its own tab. Sentiment (`tab=sentiment`) holds the market backdrop, the
put/call and AAII panels, the buy and sell point timeline and the volatility curve. The timeline
(`components/market-risk/TimingTimeline.tsx`) stacks the index, Fear & Greed, VIX and RSI on one time axis: figure and limits on
the left, history on the right. Days that meet the rule are shaded in the market green or red through every row, a dashed line
marks each point, and the triangle on the index (up and below the line for buy, down and above it for sell) carries its name.
Every reading there has a chart of its history below the
figure (`components/market-risk/TrendLines.tsx`, shared with the market risk history): the index under its dashed
52-week high, both breadth shares, daily risers minus fallers, new highs beside new lows, Fear & Greed, put/call around 1, weekly AAII columns from zero, and VIX beside
the 3-month index. One toolbar range (1W / 1M / 3M / 6M / 1Y, 1Y first) drives them all, charts in a row share their height
and time axis, and the session charts of the backdrop move their cursor together. Risers against fallers and new highs against new lows also take their large figures and bar from the range, as daily averages: the heading names its first and last session, and the latest session is a row of its own with its date. The first line is `--primary`, the second
muted. Up against down is the exception, here and in 「市场速览」: risers and fallers, new highs and lows, calls and
puts, bulls and bears take the market green and red (`--positive-fill` / `--negative-fill`, `--chart-up` /
`--chart-down`) in every palette, grey is left for unchanged and neutral, and each side keeps its name, sign or number. RSI and the put/call groups also sit on a small scale with their marks explained in the ⓘ. On phones a quote-card strip runs to the screen edge and its cards
take 44% of the width, so the third card always peeks in. Market trends owns the index ETF, sector and
style cards and their range controls. The five major index cards remain
in Market overview above the stock list.
`/dashboard?tab=trends` restores it on refresh. Market overview retains index cards, stock
movers and creator updates, with range controls shared by indices and stock previews. Each tab places its range, view and refresh controls at the right of the row shared with the Markets tabs, wrapping below them when space runs out; on phones both groups center and the active tab scrolls into the middle; the overview, calendar and macro tabs show no visible section title. `MarketRefreshButton` is the one refresh style. The
selected chart range is shared across overview and trends while switching tabs.
Each tab loads only its own quotes/context. The overview also loads the glance cards' summaries, through the
same cache keys as the tabs; of the market trends quotes it asks for the sector ETFs only.
The Heatmap tab (`tab=heatmap`) fills industry groups with stock tiles sized by the square
root of market cap. Tiles use the shared `--chart-up` / `--chart-down` colours at an opacity scaled by
`--heat-strength`, over an opaque page-colour backing, so foreground text stays readable in both themes; a tile drops its
change, then its ticker, before any text is clipped. A segmented control picks the change period
(1D, 1W, 1M, 3M, YTD, 1Y); the full-colour move widens with the days covered, and the legend always
shows the current scale. On phones the control takes its own row. A second segmented control
switches between industries, themes and the theme ranking (`ThemeRanking`, a `ListCard` sorted by average
change, bars from one shared zero line, one line per theme from `xl` and stacked below); a theme's name row adds its plain average change, and theme
areas are evened out so small-cap themes stay readable. Signed in, held stocks carry a 2px solid `foreground`
outline and watched ones a 1px dashed outline, both named under the map; the ranking lists those tickers under
the theme name. The ranking also shows each theme's rank over the next longer period with ▲ / ▼ places moved, in
`foreground` because it is not a price move. The stock header lists the stock's themes beside its quote (`StockThemes`). See `docs/market-heatmap.md`.
`/dashboard?tab=macro` restores the selected tab on refresh; other query parameters
are preserved. Each panel mounts its own data
requests and Ask Kolvex context, so macro figures do not mix with intraday quotes.

Macro indicators uses native cards with the existing card/border tokens, 12px
corners, tabular figures and shared ScrubChart. A responsive grid uses a 260px
minimum card width and collapses to one column on phones. Eight cards cover
Treasury yields, the 10Y−2Y yield spread, CPI/core CPI YoY, unemployment, monthly
nonfarm jobs added and real GDP annualized quarterly growth. Shared 1Y/3Y/5Y
controls change every chart, with 3Y selected initially. Rates are daily, inflation
and employment monthly, and GDP quarterly. Each card shows the observation period.

The selected tab provides the visible section title; the content heading is
screen-reader-only and the redundant introductory subtitle is omitted. The compact
toolbar contains range controls, refresh and a data information button. Empty status
messages reserve no visual block between it and the cards. Card headings lead, with
an information button for publication frequency, calculation method, data status and
the source link. On phones, the same button appears in the expanded indicator row.

Macro curves use green/orange for the selected range's first-to-last movement;
signed changes use the previous observation's direction. These encode increases
and decreases, not economic desirability or investment returns. Macro chart fill
roles locally map to the contrast-safe `positive`/`negative` text tokens, preserving
existing market chart colors. The toolbar's information popover explains the two
comparison periods, the one-day range, official sources and retrieval time.
Hovered points
show their own historical value/date and suppress the latest-period delta until
hover ends. A full-width Recent values button sits below the chart and opens the shared
Dialog (`layout="sheet"`: centred from `sm`, a bottom sheet on phones) with the dates and
values of the latest 12 observations. The figures never expand inside the card, so opening
them does not move the other cards. Dates align left and tabular values align right without
wrapping. The button is absent when an indicator has no history.

The allowlisted public-domain Federal Reserve, BLS and BEA series are retrieved
through FRED public CSV/ZIP downloads, without a paid key. Checks are cached for
six hours and failures retry hourly. Missing values stay as dashes; cached old
values are marked delayed. Loading, empty, partial, stale and expired-session
states have explicit bilingual copy and retry/sign-in actions.


### Shared AI result history

AnalysisHistory and DrawingVersionSelector use the shared Button and Select
primitives for Everyone / Mine filtering, author labels, and version selection.
All generated results are visible to all signed-in users. The initial result is the viewer's
current version when available, otherwise their latest result, otherwise the
newest result from any user. Server-derived ownership controls restoration;
viewing another author's version is read-only and never changes their data.
The research detail header states public visibility without a publishing toggle.
Existing disclosure layout, tokens and bilingual copy remain canonical.

Reference instruments are split between the overview indices, the Market trends tab
(index ETFs, sectors, investment styles) and the Macro indicators tab (dollar, oil and
gold; bonds and Bitcoin). `lib/marketBenchmarks.ts` owns the catalogue;
ETFs stay separate from the five-index route allowlist. Sector coverage includes
banks, utilities, REITs, technology, healthcare, defense, insurance, semiconductors
and software. Style cards use IWD, IWF, MAGS (explicitly an equal-weight ETF), RSP
(ETF proxy for the equal-weight index) and SPHB (high-beta ETF).

Market and trend cards use single-line headings, an actual observation date and
a chart. Trend cards use the price symbol to indicate USD and show ETF methodology,
special quote units and daily series notes behind an information button when applicable.
All four groups scroll horizontally with the established visible scrollbar,
keyboard focus and touch behavior. Shared 1D/1W/1M/3M/1Y/QTD/YTD controls update all groups and stock-list previews.
The controls wrap on narrow screens. QTD and YTD follow the current New York
calendar quarter/year and include the preceding close as their return baseline.
1Y uses the latest observation’s one-year anniversary, with a prior close.
Two years of daily history retain these boundary values; missing pre-period
history leaves the full-period change unavailable. Daily series with no release
in the current quarter/year do not show the previous period’s return.
History loads near the viewport and reuses the three-worker cached stock-trend
queue. Missing data remains unavailable with retry, never a fabricated curve.

Sector and style cards open the fund's top holdings (`FundHoldingsDialog`). Each holding's change
covers the range selected on the page, on the same basis as the cards (`marketRangePercent` in
`lib/marketSeries.ts`), and the line under the title names that range. A holding without a price
before the range shows a dash, and failed histories offer a retry; today's move never stands in.

Below the government indicators, the Macro indicators tab shows the dollar (DXY), WTI and
gold futures cards, each with the latest price's own time (ET), then bonds and Bitcoin: 2-/10-year Treasury yields, TLT,
MOVE, high-yield OAS and bitcoin. Index values are points,
prices are USD, yields/spreads are percentages with changes in basis points.
Gold is USD per troy ounce; WTI is USD per barrel. Treasury yields and ICE BofA
high-yield OAS use allowlisted FRED observations via
`/api/market/observations/[series]`, which proxies the backend, cached for six hours with source attribution.
The "Compare" dialog of the dollar, oil and gold group adds the S&P 500 and draws all four lines at first.
These series remain distinct from the government-only macro snapshot service.
Daily cards show actual observation dates; 1D compares the last two observations.
MOVE also uses daily history. Source cards link to FRED or Yahoo; tradable ETF
and crypto cards retain their market-detail links. Futures and index data are
not relabelled as ETFs. Ask Kolvex context lists all four instrument groups.

### Market display preference

Market overview indices and Market trends share a Cards / List segmented control
beside the toolbar. Cards remain the default. The chosen display is stored
locally under `kolvex:market-view`, validated on load, and retained across tabs
and refreshes; unavailable browser storage does not disable the control.

List mode is a comparison matrix matching the supplied market-performance table:
one row per instrument, latest daily close/observation, then 1D, 1W, 1M, 1Y,
QTD and YTD side by side. It replaces the range controls with a comparison label;
returning to cards preserves the selected chart range. The groups and tab ownership
remain unchanged: indices in overview; index ETFs, sectors and styles in trends; dollar, oil, gold and bonds in macro.

`MarketComparison` owns the native table and per-row viewport loading.
`lib/marketComparison.ts` owns the tested calendar/return calculations. A single
two-year daily history per instrument feeds every column, reusing the cached
three-worker stock-history queue or allowlisted FRED observations. Price performance follows the existing adjusted-history source. All columns
use that row's same dated closing observation, never an intraday quote mixed with
old history. Active daily candles are excluded: US asset days are conservatively
complete at 17:00 New York, crypto at UTC midnight; published FRED observations
retain their own release dates. Rolling periods use the last close on/before their calendar target;
QTD/YTD use the close before the current New York quarter/year. Missing baselines,
large source gaps, newly listed assets or no current-period release show dashes.
Prices show percentage returns; Treasury yields and credit spreads show percentage
point changes (pp); MOVE shows point changes. Positive/negative cells use semantic
green/orange signed text with very faint number-sized tints (2.5% in light,
6% in dark), rather than whole-cell heatmap fills. Neutral cell surfaces and
quiet horizontal hairlines lead the table; rounded zero is neutral. Source and
unit notes distinguish ETF proxies, futures and rates.

The table scrolls horizontally in its own focusable region with a visible scrollbar,
while the first instrument column stays pinned. On phones all comparison columns
remain available without shrinking the figures. Native row/column/group headings,
per-row dates, detail/source links and separate failure retry buttons remain
keyboard accessible. Card styling and its seven time ranges remain unchanged.

## Client data caching

`lib/clientCache.ts` owns bounded browser memory snapshots and in-flight request
sharing. `hooks/useCachedResource.ts` owns initial loading versus background
refresh. Returning to a cached route paints the snapshot synchronously; stale
snapshots revalidate without replacing readable content with a loading state. Explicit
refresh bypasses freshness, and successful writes invalidate the related URL
namespace. The auth client clears snapshots and aborts requests when account
identity changes. Cached data and provider availability are never shared by SSR;
API key values are excluded. Detailed policies and verification are recorded in
`../docs/frontend-data-cache.md`.

### Market event calendar

Markets has an Event calendar tab; URL state
uses `tab=calendar`. Shared Radix Tabs own the outer view and the three week
selectors. The server fixes the window to last/current/next Monday-based weeks
in America/New_York, including DST. Only published high-impact or hot events
appear. Week selectors, the information button and the calendar grid share one card body
below the section heading, matching the Markets observation card: 24px card radius,
1px border, card surface and 12–16px inner padding. Day sections are their own
cards with 16–20px padding, semantic headings, a per-day event count and divided
event rows instead of nested bordered boxes. A labelled Calendar / List button
group switches presentation without changing the selected week or fetching data.
Calendar is the default: seven equal Monday-to-Sunday columns, including empty
days, with today's border highlighted. Event summaries show their opening four
lines inline; only the remainder hides behind an explicit Event details/Show less
disclosure, so the week reads without opening every event. Calendar columns retain
a minimum width of 23rem (368px), with 16px gaps; the seven-column grid has a
168rem minimum width. The calendar region is constrained to the content width and
scrolls horizontally from the card body, with labelled scroll buttons and keyboard
focus. The information popover shows the selected week's date range and event
count, plus calendar navigation guidance for the current viewport. Day cards carry no background animation and event
rows highlight on hover without moving; List keeps the same static cards. Long
source names wrap within their event row. List preserves one reading column with
full summaries and hides empty days. Both views retain event ordering, tickers and
source links.
Chinese/English dates and labels use useCopy, with explicit Eastern-time context.
Loading uses `MarketEventCalendarSkeleton`, which mirrors the week switcher and day columns; empty weeks, error/retry and refresh use shared primitives.
The calendar checks cache freshness when the tab resumes, reconnects and each minute.
Fresh responses are reused for one minute; recent snapshots remain visible during
background refresh and recoverable refresh failures. Manual refresh bypasses freshness.
Admin's Major events section reuses Input, Textarea and Button for JSON import,
validation preview, upsert and loading saved events for editing. Drafts stay
mounted across admin tab switches; dirty edits disable replacement by a file or
another event. Textarea owns typed JSON dates and timestamps; no date-picker
popup is introduced. Business/schema/permissions are in docs/market-events.md.

### Three daily editions

Daily Briefs uses the shared Radix Tabs for pre-market 1h (`morning`), intraday
(`intraday`), and post-market 1h (`evening`). The edition capsule fits its labels
instead of stretching across the toolbar. Refresh stays right-aligned and wraps
onto a separate row on narrow screens; the shared max-width and horizontal scroll
keep longer translated labels accessible. There is no underline beneath the pill.
Existing IDs and imported content
remain valid. Default selection follows regular US market hours in Pacific time:
pre-market before 06:30, intraday until 14:00, then post-market; URL selections win.
The admin importer uses the shared Select for edition selection and list filtering.
Auto uses the JSON edition; an explicit selection must match the validated JSON.
Changing edition invalidates preview/save state. Saving preserves immutable IDs,
idempotent retries, and the shared reader-cache invalidation. No new theme tokens.

### Brief content language

Daily Briefs displays administrator-uploaded Chinese/English content according to
the existing saved user language preference. There is no article language control
and no automatic translation or translation API request. `localizedBrief` selects
the uploaded `translations[locale]` without modifying the stored envelope.
`language` identifies the base content (legacy default: zh); translations supplies
only the other language's title, headline, subtitle, full sections and disclaimer.
Date, type, ID and generation time are shared. Hero images fall back to the source
image when the localized copy has none. Missing languages show the original.
`BriefContent` owns this rule for the reader and admin preview; page titles use
the same selection. Backend validates nested sections and URLs; translations
cannot override identity. Admin saves both languages in the existing JSONB payload.

### Admin daily brief CRUD

The Daily Briefs admin tab is labelled 日报管理. It reuses shared Button, Select,
Textarea and Dialog. The existing importer is the create/edit form; list rows
have explicit View, Edit and Delete actions. View opens a read-only Dialog and
does not overwrite a draft. Edit loads the full original bilingual JSON into the
editor. Existing IDs, dates and edition types cannot be changed by an edit.
Validation gates each save. A discard Dialog protects unsaved content when
resetting, replacing a file or opening another record; page unload uses the narrow
beforeunload mechanism. Save preserves entered JSON on failure.

Delete uses the shared modal Dialog, initially focusing Cancel, naming the issue
and warning that both languages are permanently removed. Failure remains in the
dialog with retry; success focuses the list heading and clamps pagination.
Admin GET detail supplies a revision token; PUT/DELETE require If-Match and
compare that revision atomically in the database. A stale edit/delete returns 409.
Successful create/edit/delete invalidates the shared reader and calendar cache.
Browser database access remains denied; verify_admin owns all write operations.

## X creator content

`/dashboard/x-opinions` uses DashboardLayout and OpinionSourceNav, with the
existing semantic tokens and shared Button/Input controls. The full-width shared
AvatarRail appears above the chronological feed on both desktop and mobile. It filters the feed by author. The chosen author’s AI
analysis appears in a disclosure beneath the rail. All creators restores the
unfiltered feed. Posts are separated by space inside the list card, with the shared
Avatar and initial fallback. Public profile facts include biography, website, location
and known follower/following counts; absent facts are omitted. Profile administration
can load and edit these fields. Post text, quotes and biographies translate automatically to the saved user
interface locale as they approach the viewport. A shared three-request limit
bounds translation traffic. Switching locale cancels stale work; an explicit
original/translation toggle and retry remain available, with machine-translation
attribution, an original toggle, cancellation and retry. Translations stay in a
bounded session cache and never replace stored originals. The page title sits
above the rail. Author, stock ticker and page are committed URL filters. Stock filter
validation is explicit on submit, with a localized clear action and inline error.
New requests cancel old ones, time out, and retain a retry action. No-results
and first-use empty states explain how to recover.

Administrator controls live exclusively under `/dashboard/admin?tab=x` in the
X content tab, using `components/admin/XContentManager` and the existing
UserProfileProvider permission state; the backend verifies permissions independently.
The reader has no management form. The manager opens directly without a nested
collapsible wrapper. Profile saves are explicit and
imports follow file selection, validation preview, then import. Input and preview
state remain transient on this page; no draft or file is persisted in browser
storage. Imported IDs are skipped on conflicts, making retries safe. Source text
wraps naturally, quoted text uses a muted surface, and source/media links open X.
Dates and numbers follow the active Chinese/English locale and reader timezone.
Unknown engagement counts are omitted rather than rendered as zero.


### Stock workspace on phones

The stock price preview uses the full page width below 640px, with one inset
for the plotting area. The line chart leads; AI actions stay collapsed below it
beside the quiet Advanced entry. Fullscreen candlesticks keep manual drawing
tools visible and AI controls in a mobile popover. Editing controls wrap to fit
narrow screens without shrinking their 44px touch targets.
Stock insight tabs stay in one horizontally scrollable row on phones, retaining
Radix keyboard navigation and the active underline. Summary facts use separated
rows on phones and the existing three-column layout on larger screens.

## Markets overview refinement

Dashboard reading surfaces use the flat background token without a decorative
grid. Markets has a centered 1600px maximum content width; direct stock lookup
is capped at 672px. Main section headings use 20px semibold, with the secondary
creator rail at 18px. Instrument names and controls use 14px, primary index values
24px, stock tickers and prices 16px, and metadata 12px. Numeric columns retain
tabular figures.

Overview cards lead with one number. Index cards show the name, a 28px value, the
signed percent change and a 64px chart; the point change, symbol and date are left to the detail page
(the date returns while scrubbing and on daily series). When the line is the tracking ETF's
extended-hours trade, one muted label names the ETF, session and move. Fear & Greed, Market risk and
KOL sentiment show a 60px number and its reading in words. Fear & Greed and Market risk colour only
danger (`--negative`) and calm (`--primary`) readings; their unused scale bands stay grey;
Market risk shows its date only when the score is not fresh. These surfaces use `quietCardClass` and
`quietTrackClass` from `components/ui/card.tsx`: a soft fill, no rim or shadow (the rim returns in
high-contrast mode). Sections sit 48px apart and rail cards use 24px padding. This paragraph takes
precedence over older card sizes, borders and band colours described elsewhere for the overview.

Five equal columns fill the wide
desktop overview; smaller screens retain a single horizontally scrollable row
with 240px cards so the stock list stays close to the overview. The lower grid
uses a flexible stock list and a 320px secondary rail with matching header height.
Stock watch keeps its list switcher in the section header, right of the title, outside the card. Stock watch, Watchlist and Creator updates use matching card bodies below their
headings: shared Card, 24px corners, semantic card fill, 1px border and 12px padding
on phones / 16px from sm. Section headers share a 56px minimum height and a 12px
gap above their card. Stock rows stay flat within the card. The rail has no extra
vertical divider; card boundaries separate its modules. Creator updates uses the
same top-divided footer link as Watchlist. The plain Panel variant is unchanged
for other screens; only these Markets sections opt into the card body.
Range and view controls use neutral foreground selection; stock scope selection
uses the muted surface. Brand green remains on the primary lookup action, active
navigation and focus indicators, with semantic positive/negative data unchanged.

Stock watch adds Daily movers / 今日异动, Volume surge / 放量活跃 and Creator
buzz / 博主热议 alongside the maintained Core US stocks list. The desktop switcher
reuses SegmentedControl; below lg the same URL-backed choices use the shared
Radix Select in the section header. Each row has a wrapping, quiet entry reason
below identity, chart and quote. Reasons use dated ranking snapshots or actual
seven-day opinion counts; the right-hand prices retain the shared quote cache.
The ranking disclosure states eligibility, candidate limits, source session and
full-day volume-average basis. Partial, stale, unavailable and no-candidate states
remain distinct, with ranking retries independent of quote retries. Source and
verification details live in `../docs/stock-discovery.md`; browser QA is pending
because local browser control is disabled in Work settings.

The Markets secondary rail leads with a compact Watchlist card above creator
updates. It uses the shared account-scoped watchlist store and quote cache, previews
the six most recently saved symbols, and groups known stocks by the maintained
sector catalogue. USD crypto pairs use Crypto; unclassified symbols use Other
stocks. Native disclosures collapse each group. The header shows displayed/total
count, refresh and a link to the full Watchlist; empty, loading, partial quote
failure and session-only storage states remain explicit. Mobile places the rail
after the stock observation list. No quotes or sector classifications are invented.

## Interaction feedback

In light mode, `surface-hover` supplies the hover wash, `secondary` marks
selection with deep green labels, and deep green identifies keyboard focus and
the active underline tab. Pill tabs and segmented controls use the same
selection colors with a compact shadow. Standard cards and secondary
controls use fills in place of repeated outlines. Fields keep an edge and
validation state.

Dark mode uses these glass and neutral interaction rules:

- `bg-foreground/[0.04]`–`/[0.06]` fills a hovered or focused surface; rows use
  `/[0.06]`, form fields a lighter `/[0.04]`. Pressed states deepen to `/[0.1]`.
- `border-foreground/25` draws the hover hairline on bordered controls, table
  rows and disclosure boundaries; `border-foreground/35` marks the pressed edge.
- Hovered labels and glyphs resolve to `text-foreground` rather than to a
  coloured accent, so text contrast is never weaker on hover than at rest.

Rules that follow from that:

- Filled brand buttons (`default`, `icon`) keep their green fill and darken it on
  hover and press; they are the one interactive control that stays green.
- Neutral `outline` and `ghost` Buttons take a grey hairline and wash on hover,
  and a deeper grey wash while pressed. `link` and `text` actions rest on
  `text-foreground`, not `text-positive`, so a navigation link is not mistaken
  for an up move.
- List rows (`ListRow`, `listRowTargetClass`, `listCompactRowClass`) wash in
  `foreground/6` with an outline on keyboard focus. Feed rows use
  `listFeedRowClass`, whose `list-row-interactive` component class paints the
  neutral wash on hover or `focus-within`; there is no hairline or leading accent
  mark.
  A feed row that holds its own hoverable rows (a video and its stock opinions)
  uses `listFeedGroupRowClass` so only the inner row washes, never both.
- Tabs, `SegmentedControl`, `SwitchTab` and other tab-like pill groups use the
  iOS-style glass material from `app/globals.css`, matching the mobile dock: a
  smoky, blurred `glass-track` with a bright rim, holding a solid white
  `glass-thumb` whose label is near-black (`--glass-thumb-foreground`); unselected labels are `foreground` at 70%. Unselected options preview with the
  same grey wash. Solid fallbacks apply without backdrop filters and under
  reduced-transparency or increased-contrast preferences.
  Selected controls retain that pairing during keyboard focus; the global
  focus wash excludes selected/pressed/checked/current states. Chart ranges
  and on/off toggles, such as chart tools and translation, follow the same rule
  with `glass-thumb` as their selected state.
- Every glass surface shares one material from the `--glass-*` tokens in
  `app/globals.css`: the same rim, top and bottom highlight, drop shadow and blur.
  Only the fill changes by role (controls about 8%, fields 6%, cards `--card-glass`,
  popups about 75%). Change those tokens rather than a single component's shadow.
  The chat composer and the mobile dock use `glass-track glass-track-strong`
  with 28px corners and share a 16px gutter on phones. The light-mode composer
  uses the white card fill, a field edge and a green edge when focused.
  Below `lg`, dragging or wheeling the thread shrinks an idle composer into a 48px
  round button at its bottom-right; a tap reopens and focuses it. It stays open while
  focused, holding a draft, or showing the API-key notice.
- `Button`, `ChipButton`, `TriggerButton` and hand-written action buttons are
  glass as well. `glass-button` adds the shared glass edge and blur (outline
  buttons use that rim instead of a border), while translucent
  fill utilities carry each variant and its hover and press states: `default` and
  `icon` are tinted green glass (the label stays `primary-foreground`), `destructive`
  tinted orange, and `secondary` and `outline` neutral. `ghost` stays bare at rest
  so icon toolbars do not become rows of bubbles, and gains glass on hover. `link`
  and `text` have no surface. Reduced-transparency and increased-contrast
  preferences restore solid fills through the `glass-button-*` role classes.
- `Card` and card-shaped containers use `glass-card` with `bg-card-glass`: a fill
  with no rim or shadow. `glass-card` clears a resting `border-foreground/10`, while
  hover and state borders still show. On the page background the fill resolves to
  almost exactly `--card`. Regular
  cards do not use a backdrop filter, which would trap `position: fixed` descendants
  and clip popups against the next card, and has nothing to blur on a flat page.
  Add `glass-card-blur` only over a visible backdrop, such as the auth grid, with
  `bg-card-glass-strong` when text sits over live content, such as `HoverCard`.
  Sticky table cells and chart tooltips stay opaque `bg-card` so scrolling content
  cannot show through their text.
- Fields (`Input`, `Textarea`, `SelectTrigger`, `SearchInput`) are recessed
  `glass-field` panes with translucent fills. Floating surfaces (`surface-overlay`:
  dropdown menus, select lists, popovers, dialogs and search suggestions) are
  frosted glass at about 75% opacity so their text stays readable over any content.
  The landing and public reading headers are sticky, nearly transparent `glass-header`
  bars (20% page tint plus blur) that content scrolls beneath. Their
  navigation, language and theme controls are round `outline` glass buttons.
  Pill triggers paint a matching translucent fill until the sliding indicator has
  valid visible dimensions, including server rendering and hidden panels.
  Radix triggers inherit their list's pill/underline variant unless explicitly
  overridden. Segmented controls show a measured thumb immediately, then arm
  movement; focus never covers it. The legacy SwitchTab uses the same neutral
  palette. Indicator stacking is isolated per control and reduced motion skips
  movement. Selection measurement ignores its own style writes.
- Desktop sidebar, mobile dock and the mobile opinion source nav take a grey
  wash on hover by default. The current route uses a filled pill, and icons
  follow the label color. Desktop sidebar rows and the mobile dock (tabs and
  menu panel) give each icon a short motion (≤560ms) matching what it draws —
  chart bars grow, text lines write in, the star turns, signal waves spread,
  the pulse line draws, the gear turns, the menu bars extend. It plays on hover,
  keyboard focus and when the row becomes the current page, so on phones a tap
  plays it. Rules key on lucide's per-icon class in `globals.css`; icons without
  their own rule (platform logos, new icons) fall back to a small pop. Reduced
  motion turns all of it off. AI Chat is the primary link in the fixed desktop
  sidebar header: it uses a solid brand fill from another route and a neutral,
  inverted fill when chat is current. The collapsed rail keeps the chat icon
  and its accessible label.
- Menus (`DropdownMenuItem`, `MultiSelect`, native disclosures) highlight on a
  grey wash with foreground text.
- Tables keep semantic positive/negative direction colours untouched; the row
  wash, hover hairline and sort order indicators are neutral too.
- All of it is colour and border feedback with 150ms transitions and no new
  motion, so `prefers-reduced-motion` behavior is unchanged. `prefers-contrast:
  more` strengthens the hovered hairline.

## Focus without rings

Ring utilities are disabled in `tailwind.config.ts`. Components do not use ring
colors, widths or offsets, including sidebar navigation and decorative rings.
`app/globals.css` provides keyboard focus feedback through secondary background
and underlined control labels instead of surrounding ring shadows. Inputs,
textareas, native selects and editable regions are excluded from this underline;
their existing background/border/outline feedback identifies focus without
decorating entered text. Focus carries a 2px
`primary` outline because a keyboard-focus ring is a distinct affordance, not
data; the focused background behind it stays neutral grey.

### Floating mobile navigation

Below lg, Markets, KOL Views, Search and Menu share one centered floating
capsule. The supplied iOS glass reference
owns this material: a translucent white tint in both themes, 24px background blur,
saturation and a fine reflective edge. The dock has no opaque black fill.
Active routes use a neutral inset pill and foreground icon. Targets are at least
44px; icon-only controls retain localized accessible names.

Menu expands the capsule upward in place rather than opening a sheet. It holds a
three-column grid of every other route, settings, admin for admins, and log out.
An outside press, Escape, a route change or page scrolling collapses it. Once a
page scroller moves vertically away from its top, the capsule stays scaled down
from its bottom edge and returns to full size at the top or bottom of the scroll
or on a new route. Opening the menu also restores full size. Horizontal scrollers
do not trigger this, and reduced motion disables it.

Search opens Explore. Below lg, its field sits directly above the dock and
discovery and results scroll independently above it. The field moves above the
mobile keyboard while the dock is hidden. Discovery previews use the shared
ListCard shell with compact rows. From lg, the sidebar links to Explore and the
field sits below the page heading.

Page-level scroll viewports extend beneath the glass; their bottom clearance and
scroll padding keep the final row reachable above it, including the safe area.
Fixed-composer pages retain AppShell's reserved inset. Nested tables and popup
scrollers are excluded. Safari uses the prefixed backdrop filter; unsupported
browsers, reduced transparency and increased contrast use a solid secondary
surface. Desktop navigation is unchanged; no global theme colors change.

## Markets rounded surfaces

Markets uses a Robinhood-inspired rounded treatment: pill search inputs, select
triggers, scope filters, range buttons, view switches and primary tabs. The shared
Tabs primitives own the opt-in `pill` variant; existing tab styles remain the
default elsewhere. Market cards, comparison surfaces, calendar day containers
and the watchlist use 24px corners (`rounded-3xl`); rows and popup menus use 16px
(`rounded-2xl`). Time ranges stay in a single pill track and scroll horizontally
on narrow screens. Shared Input and SelectTrigger own an opt-in `shape="pill"`
so their default corner styles cannot override the Markets treatment.
Market overview, trends, calendar and macro indicators share this treatment,
with existing typography, data colors and focus feedback retained.

## Application-wide rounded geometry

All pages share the Markets rounded style. Single-line inputs, search fields,
select triggers, buttons, navigation and segmented controls use pill corners.
Input and SelectTrigger now default to the pill shape; TabsList and TabsTrigger
default to the pill variant, including the two-column auth tab layout.
Cards, dialogs, textareas and large containers use 24px corners. Rows, popup
menus and compact surfaces use 16px corners. Fullscreen surfaces, directional
sheet edges, chart marks, checkboxes and brand assets retain functional shapes.
These rules apply to research, creator opinions, portfolios, watchlists, news,
briefs, chat, settings, admin, authentication and public reading pages. Existing
ring utilities remain disabled.

## Canonical list cards

Every collection list in the web app reads as one shared list card. Markets'
**Stock watch** surface is the reference, and `components/ui/list-card.tsx` owns
the primitives: `ListCard`, `ListToolbar`, `ListColumnHeader`, `ListRows`,
`ListRow`, `listRowTargetClass`, `listFeedRowClass`, `ListLoadMore`,
`ListFooterLink` and `listCompactRowClass`. `components/decision/Watchlist.tsx`
is the adopted reference for a full list page. Lists reuse this shell instead of
defining their own box, header, hover or load-more styling.

The Shared List Card Rule:
- The section heading (and its count, refresh or view-all action) sits outside
  and above the card, following the Markets heading rhythm.
- The card body is one `ListCard`: 24px corners, no border, card surface and
  12–16px inner padding. Lists never nest cards, and rows never become boxed
  cards inside the card.
- Search, scope pills, sort and result counts sit in an in-card toolbar; status,
  stale-quote and retry notices sit between the toolbar and the rows.
- Column lists show a `ListColumnHeader`: 12px muted labels with no divider. Data rows use `ListRow` + `listRowTargetClass`: at least 80px
  tall for stock rows, 16px corners, a transparent resting background and a muted
  hover/focus-within fill. Stock rows carry no per-row dividers.
- A trailing action (watch star, disclosure, chevron) is a sibling of the row
  link, never nested inside it. Row height, logo size, price/change alignment,
  tabular figures and the semantic green/orange tokens match Markets.
- Long-form feeds (opinions, X posts, headlines) keep the same card shell, but
  their rows keep hairlines, a 24px reading rhythm and `last:border-0` so the
  card edge is not doubled; prose keeps its existing typography.
- Footers use `ListLoadMore` for explicit pagination and `ListFooterLink` for the
  "view all" route. Empty, loading, retry and partial states stay inside the
  card without adding a second surface.
- Native data tables (Reddit's desktop ranking, portfolio positions and
  transactions, Market comparison) keep their table semantics and horizontal
  scrolling inside the same card surface instead of becoming fake list rows.
  Ordered ranked collections keep a native `<ol>` with `ListRow`; table-in-card
  surfaces may use the full-bleed `!p-0` variant until a padding variant exists.
- Existing semantic theme tokens, Inter/Chinese typography, pill controls,
  `prefers-reduced-motion` behavior and keyboard focus feedback remain canonical.
  Ring utilities stay disabled.

Deliberate exceptions: admin authoring forms and management tables, chat and the
command palette, article/report prose, marketing surfaces, calendar grids, and
chart or metric matrices are content or tooling, not list cards. They keep their
current owners.

Adoption map:

| Surface | Canonical owner | Presentation |
|---|---|---|
| Markets stock watch | `components/decision/StockObservationList.tsx` | Reference list card |
| Watchlist page and rail card | `components/decision/Watchlist.tsx`, `MarketWatchlistCard.tsx` | List card, with 1D trend in the page list |
| KOL opinion page and directories | `components/youtube/YouTubeOpinionExplorer.tsx`, `OpinionList.tsx`, `VideoOpinionCard.tsx`, `OpinionCard.tsx`, `OtherCreatorOpinions.tsx` | List cards with feed rows |
| X creator content | `components/x/XContentExplorer.tsx` | List cards for creators and posts |
| Reddit ranking | `app/dashboard/reddit-opinions/page.tsx` | List card with native table/list rows |
| News terminal | `components/news/NewsFeed.tsx`, `NewsRows.tsx` | List card inside the terminal reading column |
| Public directories, public opinions | `components/public/ReadingDirectories.tsx`, `ReadingElements.tsx` | List cards |
| Updates and holdings changes | `components/decision/Journal.tsx`, `PortfolioChanges.tsx` | List cards |
| Analysis history | `components/decision/AnalysisHistory.tsx` | List card |
| Portfolio positions and transactions | `components/portfolio/**` | List card surfaces around native tables |
| Published research list | `components/trading-analysis/PublishedResearch.tsx` | List card or same card grid |

## Opinion feed background and motion

X and Reddit use the same `bg-background` page ground as the rest of the
workspace. Their collections sit in the shared list card; feed rows keep hairline
separators and muted hover feedback inside that card instead of adding a second
page-level border. X creator filters use pill geometry and 150ms color feedback.
Result changes use a 180ms fade and rows use the shared list reveal below. Animations start from visible content, never
gate interaction, and stop under `prefers-reduced-motion`. Refresh and loading
controls use existing spinners.

### Data motion

Markets figures and charts share three helpers. Do not add a second set.

- **Entrance and scroll:** `Reveal`, `RevealCard` or `useReveal` in
  `components/ui/reveal.tsx`. A card rises 14px over 441ms, 40ms after its left
  neighbour, then its contents follow: digits, `.data-pop` tiles, `.data-grow`
  columns (from the zero line) and `.data-wipe` lines and bars (left to right).
  Below the fold they wait until scrolled to, and each plays once.
- **Figures:** `RollingNumber` in `components/ui/rolling-number.tsx`. Only the
  digits that changed roll, up for a rise and down for a fall. It never counts
  through values in between, because those were not reported. Pass `still` while
  the reader scrubs a chart. Screen readers get the plain text.
- **Charts:** put `.chart-draw` on the chart's `Reveal` and spread
  `useChartMotion(data)` on each recharts `Line` or `Bar`. The chart draws in
  once; new data (range, index, refresh) moves the shape over 441ms. Keep `data`
  memoised, or every render counts as new data. Split bars, columns and heat
  tiles move with 500ms CSS transitions.

Polling never replays an entrance. Reduced motion and print skip all of it, and
keyboard focus releases a card that is still waiting.

### List reveal

Every list row rises 8px and fades up from 55% opacity over 400ms on the
spring curve, staggered 28ms by position and capped at the 13th row (336ms), so
long lists and new pages never make rows wait. `ListRow` and the feed row
classes (`listFeedRowClass` and its variants) carry it; custom `<li>` / `<tr>`
rows add `listRevealClass` (`.list-reveal` in `app/globals.css`). Rows animate
when they mount, so a tab, segment or sort switch that keeps the same row keys
wraps the list in `<ListReveal trigger={tab}>` to replay it. Polling refreshes
keep their keys and do not replay. Stops under `prefers-reduced-motion`.

### Weekend brief reader

Pacific weekend dates show a single Weekend brief heading and daily cadence note
in place of session tabs. Refresh stays right-aligned and dates remain navigable.
Weekend article metadata and calendar cells use the same label; empty copy never
suggests changing sessions. Existing evening issue IDs are the canonical weekend
storage key. Weekday navigation retains its fitted three-option pill.

### X opinion summary snapshots

X Opinions places original posts in the main column and the creator directory
with per-creator AI analysis in the right column. Narrow layouts stack the
directory above the feed. Selecting a creator filters the posts, resets pagination
and retains the ticker. Expanding an AI analysis leaves post filters unchanged.
Creator, ticker and post page remain URL state; older view parameters are ignored.

The directory uses the shared ListCard and includes creators without a saved
analysis. Expanded analyses show coverage, reasoning, risks and cited posts.
Ticker search scopes the feed; each saved summary covers selected source posts
across stocks. The directory, summaries and feed can load or fail independently.
Post refresh retains already loaded rows for the same query.

### Content loading states

Initial content requests use `ContentLoading` from `components/ui/content-loading.tsx`:
a small Loader2 and one localized status line that fades in after 300ms, so fast
reads show nothing. Lists never draw placeholder rows. When a row already knows its
name or ticker, render the real row and use `PendingValue` for values still in flight;
its line stays distinct from the "—" of missing data. Existing specialized chart,
financial and portfolio skeletons remain canonical. Motion stops under reduced motion. Content remains
visible during cached background refreshes. Button submissions, authentication
processing, AI generation/streaming, translation and sync actions retain explicit
progress feedback; they are not cold content placeholders.

When Technicals has no AI results, show one compact empty state: icon and explanation,
window metadata, one generation action and a short drawing hint. The action sits beside
the explanation when space permits and wraps below on narrow surfaces. Omit the empty
history footer after a successful zero-result load and the separate setup placeholder
until an analysis exists. Keep history loading, error and author-filter recovery visible.

The advanced chart AI action group uses two aligned, equal-column rows: analysis and
drawings first, settings and drawing visibility second. Buttons fill each cell with
44px minimum height and 8px gaps. Visibility uses the existing short label in this
narrow control group and retains its full accessible name. Without saved drawings,
settings stays in the left cell. Compact chart controls retain their wrapping toolbar.

YouTube Creator Opinions shows price/strength charts and creator-call markers without
AI technical controls, AI overlays, results or history, including in its advanced chart.
AI technical analysis belongs to the Markets stock workspace.

### AI Research grouped task library

The signed-in library groups completed report summaries by normalized stock symbol.
Each native disclosure shows the stock, total task count, latest research-date
conclusion and date. Expanding lists every task, newest research date first,
with author, provider, duration, short task ID and its existing report link;
the explicit stock link preserves Markets navigation. Same-date tasks stay
separate. Missing conclusions are not inferred. English/Chinese copy and dates
follow the reader locale. Load all summary pages before grouping, then paginate
12 stocks per page, so one stock's tasks cannot split between pages. Failed or
incomplete catalog loads retain the retry flow rather than showing partial
counts. Permissions and the anonymous report-card library are unchanged.

The library is one `ListCard`. The heading stays above the card; All, Technical
analysis and Conditional plan scope pills and the plan sort sit in its toolbar.
`researchList.tsx` owns a shared grid template for the `ListColumnHeader` and
rows, so columns align whatever the value width. Direction is plain semantic text
with its written label (`DecisionText`), not a pill per row. From 1400px, plan rows
show entry, stop and target in columns; narrower widths move them into the
disclosure, and phones keep the stock, risk/reward and direction. Rows carry no
dividers and keep the shared neutral wash.

### YouTube opinion initial loading

The directory and creator/stock details use one page-level ContentLoading until
core opinion data is available. Do not render empty subsection cards or repeated
spinners during that initial read. Cached content stays readable during background
refresh. Upload coverage starts after core content, and detail pages do not fetch
the global catalogue just to populate their header.

The By Creator directory starts with the shared horizontal AvatarRail. Selecting
an avatar opens the existing creator detail, with native link behavior for
modified clicks. View all switches to the detailed rows and Avatar view returns
to the rail. Both use the same searched, filtered and sorted creator set. The
shared filter sheet owns sentiment and sort on this tab at every breakpoint.
A ring marks a video published in the preceding 24 hours from recorded video
timestamps or available upload coverage. Opinion and import dates do not mark a
video as new. The shared rail has 64px portraits on phones and 78px on desktop,
one-line names, and a short underline for the selection. Status rings have
accessible text. Reduced motion disables entrance, press and scroll animations.

### Virtual trading after-hours valuation

The authoritative paper quote selects a timestamped after-hours observation only
when newer than the regular quote and not in the future. Both the stock tab and
full workspace use this mark for floating P&L, equity and subsequent equity samples.
Label these observations as after-hours alongside their actual timestamps. Missing
or invalid extended data retains the regular/previous mark. After-hours marks never
execute pending orders or protective exits; matching remains regular-session only.

### Stock valuation

StockWorkspace adds the URL-restorable `valuation` tab, loaded on first visit.
`StockValuation` reuses Card, Button, Input, Label, ContentLoading and
SegmentedControl, with the existing semantic theme and Chinese/English copy.
The business and calculation contract is `../docs/stock-valuation/PRD.md`;
the first vertical slice covers NVDA, AAPL and MSFT.

The current reference uses an explicitly dated completed-session close, separate
from the live header quote. Three scenario values and a price-position track
precede the historical price/reference, PE and premium/discount chart views.
Filing-driven references use steps; missing inputs remain gaps. The selected
session and its source disclosure have previous/next keyboard controls.
History view/range live in valuation-specific URL parameters. Personal simulation
updates the current card and future date table without rewriting system history.
Future targets use 3/6/9 calendar-month dates, explicitly distinct from fiscal
quarter ends. Targets precede the native Adjust assumptions disclosure; controls
stack on phones and the native scenario table scrolls horizontally with a hint.

All computation remains deterministic on the backend. Cold builds expose a
bounded status poll; no request triggers AI. Source failures, unsupported tickers,
invalid inputs and stale snapshots have visible recovery text. Source links
include direct GAAP earnings exhibits and original values when split-normalized.
No new palette, typography, navigation shell or shared theme tokens are introduced.

### Company valuation calculator

The valuation tab defaults to Company calculator, with Valuation history as a
visited, state-preserving sibling. Legacy history links retain their destination.
The calculator supports DCF, PE and PEG with three named scenarios, an explicit
enterprise-to-equity bridge for DCF, and separately labelled model per-share values.
Current vendor financial inputs never backfill the SEC historical series.

Result summary precedes the visible scenario editor. Financial basis and periods
stay visible beside the heading; financial overrides and source links use native
disclosure. Financial-sector and REIT exclusions explain the disabled DCF option.
Defaults are explicitly trial assumptions. Inputs reuse Input/Label with field
bounds and accessible errors. Forecast and sensitivity tables use native semantics.
Debounced requests retain the last valid same-model result on invalid edits.
Refreshing financials preserves user edits and updates untouched source fields;
switching companies resets the calculator. Nothing is saved to an account.

### Quote and chart freshness

The shared price graph defaults to an independent source quote and its session
comparison, rather than treating the last candle or the window return as today's
quote. The primary price is the regular-session quote on lists, stock details and
both graph modes, compared with the previous close. Newer timestamped pre/post
market quotes appear separately, compared with the regular close and identifying
their own session and observation time.
The graph retains regular-session, unadjusted OHLC candles. Its source timestamp,
exchange timezone and possible vendor delay remain visible. Inspecting a candle
shows that historical price and its comparison. Saved analysis snapshots stay
historical. Quote failures retain the last available value with a retry notice;
candle failures do not hide an independently available quote. Existing semantic
colors and shared controls own the presentation.

Market overview, sector cards, stock discovery and Watchlist readers share the
same per-symbol quote snapshots with the stock workspace and analyst reference
price. Visible pages poll every 15 seconds; returning to the tab revalidates.
Late requests cannot roll newer session observations back. Missing quotes remain
unavailable rather than receiving fabricated sample prices. Historic comparison
tables and explicitly dated financial/valuation inputs keep their own snapshot
meaning and reporting periods.

### Person Updates

Person Updates / 人物动态 appears in the workspace's Read group (and its mobile
More menu) at `/dashboard/person-updates`. It shares the timeline with public
`/tracker`. One shared ListCard contains the feed. A row opens with the
person's circular avatar, localized name and impact badge. The PT timestamp
sits beneath the name and opens a shared Popover with the full dates in PT, ET
and Beijing time. The title and summary sit together above the optional
full-aspect event image. The summary shows four lines; a Read more / Show less
button appears only when text is cut off. Linked StockBadge pills wrap in their
own row. Topics are neutral muted pills, so they never read as the outlined
impact badge. The source link and its hostname sit at the end of the topic row,
and on their own line below it on phones. A Federal Reserve official uses a
plain FED wordmark in the timeline, preview and avatar rail. A missing or failed
avatar uses the first character of the name. Missing or failed event images
leave the remaining row intact. The horizontal avatar rail offers an All
people item and one circular portrait per person. A primary ring identifies
updates published in the past 24 hours, with the count in the accessible
label and hover tooltip. An underline identifies the current selection. Touch scrolling, keyboard focus and desktop overflow
buttons reach additional people. The labeled shared FilterSheet opens from the
bottom on phones and centers on desktop. Person and topic changes apply
immediately and are reflected in the URL.

In the Admin 动态 tab, the Add update Dialog uses the shared SegmentedControl
for manual entry and JSON import. The import mode uses the shared Button
and Textarea. Selecting a valid JSON file fills the editor, which also accepts
pasted JSON. Preview reuses the reader's timeline rows in the result region.
Progress, validation errors, and saved record IDs use live regions. Both
drafts survive mode changes while the dialog is open. Saving JSON refreshes
the saved updates list.
