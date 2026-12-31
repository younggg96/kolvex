# Technical analysis focus

This change extends the existing stock chart analysis rather than introducing a
second analysis pipeline. Next.js `PriceChart` shares a focus selection across its
compact and advanced charts; `ChartView` submits it through the existing authenticated
Next.js proxy to FastAPI. The Python service computes evidence and asks the existing
LLM provider for structured explanations. Existing immutable analysis snapshots save
both the request and response; no new database migration is needed for focus selection.

## Reading and generation

Open **Analysis focus / 分析内容** above the stock chart. The collapsed row previews
the selected topics. Expand it for a plain checkbox grid of common topics, and open
**More categories / 更多类别** for topics with incomplete data. Choose any combination
of the twelve categories, or add up to five custom scenarios (200 characters each).
Use **Add scenario / 添加情景** to reveal the optional input; Enter adds it and Escape
or Cancel closes it. Trend, momentum, levels, scenarios and invalidation are selected by default. At least
one category or custom scenario must remain. Selection is free of network side effects;
**Generate / Update analysis** applies the current focus. Custom questions are optional.
The separate chart-drawing action defaults to levels, trendlines and Fibonacci and
can add wave, pattern, candlestick and breakout annotations. It does not consume the
custom written-analysis focus and never returns a trade plan.
Controls are disabled during generation. Newly generated findings appear in both the
chart analysis panel and the stock page's AI Technical Analysis section. Both lead with
the summary and use a **Technical evidence / 分析依据** disclosure for topic details.
When topic findings exist, the legacy signal list is omitted to avoid repeating the
same evidence. Standard unavailable topics share a compact notice; unavailable custom
questions retain their individual explanations.

Each saved analysis keeps its own categories, scenarios and explanations. Loading a
saved version restores those choices for the next generation. Old snapshots without
focus fields still render and use the default selection. Unsaved choices are scoped to
the current stock chart; they are not stored in browser storage or sent to analytics.

## Advanced chart interaction and settings

In the advanced chart (Web `ChartView` → `PriceGraph`), hovering shows a crosshair: a
vertical rule on the bar under the pointer, a horizontal rule at the pointer with its
price tagged on the right axis, and the bar's date tagged on the time axis. A plain
drag on empty plot area pans (with release momentum); drawing tools and existing
drawings still claim their own drags first. The former **拖动平移 / Drag to pan**
toggle is gone.

The ⚙ **图表设置 / Chart settings** button in the top toolbar opens a dialog. Choices are
saved per browser under `kolvex:chart-settings` (`lib/chart/settings.ts`), are never
sent to the server, and **恢复默认 / Reset** restores the defaults:

- Zoom anchor: cursor (default) or right edge — wheel and toolbar zoom.
- Crosshair snap: off (default), close, or nearest of open/high/low/close.
- Extended hours (default on): minute and hour intervals request `prepost=true` from
  `GET /api/v1/market/history/{symbol}` for available pre-market, after-hours and
  [Blue Ocean ATS overnight bars](decision-workspace.md#美股盘前盘后和夜盘走势).
  If Alpaca rejects access to recent historical bars, the backend retries with a
  15-minute delay. The same history feed serves Web and App.
  Daily and longer intervals use the instrument's regular historical bars.
  AI analysis requests never send `prepost`, so it always reads regular-session bars.
- Highlight trading session (default on, needs extended hours): shades pre-market,
  after-hours and source-tagged overnight bars. A bar that overlaps the regular session counts as regular.
- Candle colours: body, border and wick each have an on/off switch and up/down colours
  chosen from design tokens (`--chart-up`, `--chart-down`, `--compare-1…6`,
  `--foreground`, `--muted-foreground`), plus 绿涨红跌 / 红涨绿跌 presets. Turning a part
  off keeps candles visible (hollow body, neutral wick or outline).

The quote information tip shows the source and quote timestamp. Session badges use session names.

## Advanced chart indicators (技术指标)

The 技术指标 menu groups the overlays: **均线 MA** (simple average) 5 / 10 / 20 / 30 / 60 /
120 / 250, **指数均线 EMA** 5 / 10 / 12 / 20 / 26 / 50 / 100 / 200, and **其他** VWAP, Bollinger
(20, 2) and volume; 副图指标 (KDJ / MACD / RSI) follows. Periods are toggle chips; each line keeps
one colour in the plot, the legend and the menu (`components/youtube/chart/indicators.ts`).
The selection is saved per browser under `kolvex:chart-indicators:advanced`; defaults stay
volume, VWAP and EMA 20 / 50 / 200. The indicator legend sits above the plot so it
leaves drawing labels visible, with an expand control in narrow charts.

## Editing drawings

Manual drawings can be moved, recoloured and deleted. AI drawings (the conditional plan's lines
included) are fixed: they can be selected and deleted, but have no drag handles, and a drag that
starts on one pans the Web chart. Deleting works with the toolbar's **删除选中画线**, the Delete
key or **清除全部画线**, and undo brings the lines back.

Saved AI results are shared by all signed-in users and are never changed by this. A deletion is a
marker in the user's own `user_chart_drawings` row (`source: "ai"`, the line's ID, time 0; see
`components/youtube/removedAiDrawings.ts`, copied to the App), so it follows the account across
devices and only affects that user. The newest 100 markers per stock are kept. On the Web,
choosing a saved AI version from the history shows all of its lines again; the App has no version
picker, so undo is the way back there. New AI results have new IDs and always show in full.

## Advanced chart rendering (zoom / pan performance)

Grid, extended-session shading, volume and candles are painted on one `<canvas>`
(`components/youtube/chart/PlotCanvas.tsx`, fed by `paintAdvancedCanvas` in `ChartView`); the
SVG above it keeps indicator lines, price tags, creator-call markers and AI drawings. Horizontal grid lines
and price ticks cover the visible price scale, including space beyond the candles. Colours
come from the same CSS tokens (resolved at paint time) and the canvas repaints when the theme
changes. Wheel, pinch and drag steps build on the latest requested view and reach React at most
once per animation frame (`queueView` in `PriceGraph`). The watchlist, news, earnings and AI
analysis panels are memoized so a zoom frame doesn't re-render them.

Volume: the volume bars scale to the typical visible bar (3× the 95th percentile, capped at the
largest), so an opening or closing auction print reaches the top of the volume area instead of
flattening every other bar. The backend (`_drop_cumulative_volume` in
`kolvex-backend-py/app/services/yfinance/client.py`) blanks intraday bars where Yahoo reports
the day's running volume total on one bar (seen on NVDA 1m, 2026-11-23: 512M–616M on scattered
minutes); those bars return `volume: null`, never an estimate, and a 4h bar built from one is
`null` too.

## Advanced chart intervals (周期)

The interval menu always lists every interval: 1分钟 / 5分钟 / 15分钟 / 30分钟 / 1小时 / 4小时 /
日线 / 周线 / 月线 (`CHART_INTERVALS` in `lib/chart/range.ts`). Picking one the current range
can't hold switches the range (`rangeForInterval`: 1m and 5m → 1日, 15m and 30m → 1周, 1h → 1月,
4h → 3月, 1d → 6月, 1wk → 5年, 1mo → 全部), TradingView-style. History limits follow yfinance:
1m loads 5 days, 5m–30m one month, hourly (4h is resampled from 60m) about two years.

## 看盘 page (`/dashboard/chart`)

The Web chart workspace and its plots use a solid background from the active theme.

The sidebar's 盯盘 group has **看盘** between 行情 and 自选股. It opens the advanced chart as a
page of its own (`components/decision/ChartTerminal.tsx` → `PriceChart` with `terminal`), with
the same side panels, drawings, AI and settings as the stock page's full-screen chart. The
symbol lives in the URL (`?symbol=NVDA`); without one it reopens the last symbol charted there
(this browser), else SPY. Select a 自选 row to switch stocks and replace the chart URL. The page
belongs to `home` (行情) in `lib/productFeatures.ts`.

The **全屏 / Fullscreen** button sits next to **K 线回放 / Bar replay** in the quote header.
The browser's fullscreen mode fills the display and hides the browser toolbar and dashboard
navigation. The watchlist and other chart panels remain available. If the browser cannot
enter fullscreen, the chart stays in its regular layout and shows a message. Exit with the
same control or Escape. The chart preserves the ticker, period, zoom, drawings and any active
replay.

### Creator calls (Web, 2026-12-31)

In the advanced chart, hovering a bar with creator calls previews up to four of them. Tapping a
marker (or Enter on the active bar) pins a card with every call behind it, including the
neighbouring bars a merged marker stands for (`lib/chart/calls.ts`); the compact chart pins the
same card. It stays open and follows its bar while the chart pans or zooms, and closes on ×,
Escape, a tap on empty plot or a second tap on the marker. Each call links to that creator's
page for the stock, `/dashboard/youtube-opinions?tab=creators&stock=…&creator=…&opinion=<id>`
(`lib/opinionLinks.ts`), which loads history until the opinion is listed and scrolls to it.
Replay shows no calls, so nothing can be pinned there.

### Earnings and rating changes (Web, 2026-12-31)

The compact and advanced charts mark earnings days (财 / E) and analyst upgrades and downgrades
(升, 降 / U, D) along the bottom of the plot, apart from the creators' ▲ / ▼ on the bars. Pointing at a
bar opens the details: report session, EPS, estimate and surprise, or the firm and both grades (kept in
the source's English). Badges closer than 26px share one with a count; a group with both directions
reads 评 / R. On narrow bars the popover also covers events within 8px.

- `GET /api/v1/market/chart-events/{symbol}` (proxy `/api/market/chart-events/{symbol}`): public, no
  model call, Yahoo Finance through `yfinance`. Each source is cached for an hour per process, the
  response for 60 seconds. `earnings` or `ratings` is null when that source failed and `[]` when the symbol
  has none (funds); both failed is 503. Indexes and futures are not requested.
- Dates are New York calendar days. An after-close report is marked on its own day, so the price
  reaction shows on the next bar. Weekends and holidays move to the next session; weekly and monthly bars
  contain the day; intraday charts use the session's first bar. Scheduled reports are not drawn.
- Only grade changes count: reiterations, initiations and target-only updates are left out (MU has about
  900 rating rows but 135 changes). Price targets are not shown because Yahoo does not adjust old ones for
  splits; its EPS history is adjusted.
- The advanced toolbar's calendar button hides them. Bar replay hides them too, so it reveals nothing ahead.
- A failed source is named under the compact chart with a retry; in the advanced chart the calendar button
  turns into a warning that retries. It never reads as "no events".

Code: `lib/chart/events.ts`, `components/youtube/chart/ChartEvents.tsx`; tests `scripts/chart-events.test.cjs`
and `kolvex-backend-py/tests/test_chart_events.py`. Deploy the backend before the Web.

### Historical bar replay

From the terminal or an advanced stock chart, open **K 线回放 / Bar replay**, then click a
candle or choose a start on the timeline. Keyboard users can also inspect bars with the
arrow keys and start on the inspected candle with Enter. Replay starts paused and advances
one loaded candle per step. Play at 1×, 2× or 4×, step either way, or seek to a bar using the
timeline. Playback stops at the end of the loaded history and skips timer ticks while the
tab is hidden.

The current range and interval determine which historical candles are available. Replay
holds that set steady across live updates. Once the starting bar is selected, future
candles and their indicator values stay hidden until revealed. Live quotes, side panels,
forecasts, creator markers and existing drawings are hidden throughout the replay session.
The oscillator and price indicators use the revealed history. **退出回放 / Exit replay**
restores the live chart with its prior view. Switch range, interval or ticker from the
live view to replay a different set of bars.

On phones (< `lg`) the side column is replaced by a sheet rendered inside the tab bar's floating
dock, above its tabs (`MobileChartSheet` in `AdvancedSidePanels.tsx`, portaled into
`MOBILE_DOCK_SLOT_ID`), so sheet and tab bar always move together. In browser fullscreen the tab
bar is hidden and the sheet floats on its own at the bottom. Collapsed it is one row of tabs — **自选 / AI / 新闻 /
财报** — and a tab opens it with that panel (same watchlist, AI, news and earnings bodies as desktop).
Tapping the open tab, the collapse button, Escape, or dragging the handle down closes it; dragging
up opens it. Choosing a stock from 自选 switches the chart and closes the sheet. Panels load only after
the sheet is first opened. On this page the header has no **AI 图表操作** button on phones; the AI
panel is mounted in either the sheet or the desktop column, never both (`renderMobilePanels` on
`ChartView`, switched by `useMinWidth(1024)`), so its settings dialog opens once. Escape closes that
dialog before the sheet. The stock page's full-screen chart keeps its header AI sheet. AppShell reserves the tab bar;
the page adds only the collapsed sheet's row of tabs (and sizes itself with `svh`, so iOS Safari
never scrolls the whole page), so the chart ends just above the dock with no empty band.

## Advanced chart side panels (看盘)

On desktop (≥ `lg`) the advanced chart keeps the K-line on the left and a column of
flat, divider-separated panels on the right (`components/youtube/chart/AdvancedSidePanels.tsx`),
with a 44px icon rail on the far edge (TradingView-inspired). Each rail icon (自选 / AI 分析 /
新闻 / 财报) shows or hides its panel; the last icon, **排列面板 / Arrange panels**, reorders
them. Each panel's header collapses it or closes it. With every panel off only the rail
remains, so the chart takes the width. The layout is saved per browser under
`kolvex:advanced-chart-panels` (`lib/chart/sidePanels.ts`) and is never sent to the server.

Desktop chart chrome is dense: the symbol and the hovered bar's OHLC share one header line
(phones wrap OHLC to its own line), the drawing toolbar uses 28px buttons, the price line
carries the extended-hours quote inline, the range / interval / toggle strip is a 28px row
ruled off from the plot, and on desktop **画线图层 / Drawing layers** is a button in that strip
(shown / total count) opening the layer toggles in a popover — phones keep the 画线图层 row
and its bottom sheet. The oscillator pane is 80px tall and prints its values on its tab line. The plot has a
TradingView-style grid (a price rule about every 48px, a labelled vertical rule about every
110px) and the current price as a dotted line with a `SYMBOL | price` axis tag in the day's
up/down colour; a newer pre-market / after-hours / overnight quote adds its own dotted line
and `盘前 / 盘后 / 夜盘 | price` tag in `--chart-extended`. The axis tag and watchlist mark the 15-minute delay when a quote comes from Alpaca’s delayed overnight feed. Below `xl` the 自选 table drops
the absolute 涨跌 column so tickers stay readable.
A 我的持仓 group leads the 自选 table: the signed-in user's held stocks (options left out), with the same quotes, sorting and click-to-chart as the sector groups; it is hidden when nothing is held and shows a retry line if holdings fail to load.
Phones keep 44px touch targets.

- **自选 / Watchlist** (default, first): the account-synced watchlist as a dense,
  TradingView-style table — 代码 / 最新价 / 涨跌 / 涨跌幅 (Symbol / Last / Chg / Chg%),
  using the newest session price (a 盘前 / 盘后 / 夜盘 tag marks extended hours).
  Rows stay grouped by sector (same grouping as the Watchlist page); each sector header
  folds its rows. Clicking a column header sorts within each sector (descending →
  ascending → saved order); stocks without a quote sink to the bottom. The charted row
  is highlighted with a left accent bar. A details block pinned under the list shows the
  charted stock's price, signed change, session, open / prev close / high / low /
  volume / market cap (— when the source has no value) and a link to its quote page.
  Selecting a row charts that stock inside the dialog; closing the dialog returns to the
  page's stock. The star adds or removes the charted stock. Signed-out readers see a
  sign-in action.
- **AI 分析 / AI analysis** (default, second): the AI actions and results that used to
  fill the column. Only offered when the chart has AI.
- **新闻 / News**: the charted stock's latest related news (same source as the stock
  page), with Chinese headlines when the interface is Chinese.
- **财报 / Earnings**: next report date and the last eight reported quarters' EPS
  estimate, actual and surprise (Yahoo Finance; missing values stay "—").

While another stock is charted, its AI analysis is not reported to the page's own
technical tab. Phones keep the existing AI sheet; the panel column is desktop-only.

## Mac Catalyst 看盘

Mac 光标模式下水平拖动时，主图和副图同步平移，价格轴保持固定。画布在可见范围两侧各预绘 0.75 屏（最多 900pt）的 K 线，平移由原生动画驱动；预绘部分用掉约一半时在后台准备下一段，松手时对齐到整根 K 线，这两个时刻才重算可见区间和自动价格刻度。平移期间隐藏十字线。显示预测区间时沿用逐根平移。

- Mac 宽屏从侧栏「盯盘 → 看盘」进入 `/chart?symbol=`，也识别 Web 对应链接。可输入股票代码或从自选面板选择，切换时更新当前路由，按账户保留上次标的，初次使用打开 SPY。
- 宽屏右侧显示可开关、折叠和排序的自选、AI、新闻、财报面板，面板布局保存在设备上。自选包含持仓和行业分组，列头可排序（缺报价的排最后），底部固定当前股票详情；新闻使用现有股票新闻接口，财报显示下次日期和最近 8 季 EPS。
- 宽屏布局与 Web 一致：顶部 K 线数据行、单行画线工具栏（含指标菜单和 ⚙ 图表设置）、价格与盘后报价行（查看 K 线时报价说明按钮隐藏，行高不变，图表不移动），图表下方是区间、周期、画线图层、自动缩放、预测和缩放按钮。关闭自动缩放会锁定当前价格刻度。图表设置保存在设备上，1 日等分钟图按设置加载盘前盘后数据并高亮时段。
- 原生高级图表与看盘共用周期和指标，提供从 1 分钟到月线的九档周期，并在区间不兼容时自动切换。MA / EMA 周期和模型计算沿用 Web 源码。窗口缩窄后，图表保留股票输入和 AI 操作入口。
- 原生看盘页和个股高级图表把指标图例置于绘图区上方。用光标工具打开 K 线回放，点选柱线或时间轴后，按已揭示的历史重算指标。支持单步、拖动进度、1× / 2× / 4× 播放和暂停。回放期间隐藏实时行情、画线、预测与博主标记，退出恢复原窗口。
- 鼠标和键盘操作由本地原生模块 `kolvex-mobile/modules/kolvex-desktop` 提供，旧的 Mac 构建需重新 `pod install` 并编译；没有该模块时图表退回点击查看。
  - 悬停显示十字线和价格、日期标签；滚轮或触控板双指上下滑动以光标为中心缩放，左右滑动平移，捏合缩放。
  - 拖动价格轴或时间轴缩放该轴，双击还原。
  - 点一下图表后可用键盘：`+` / `-` / `0` 缩放与还原，`←` `→` 逐根查看，`Esc` 依次取消画线工具、取消选中、退出全屏，`⌘Z` 撤销画线，`Delete` 删除选中的手动画线。回放中 `←` `→` 逐根前后，空格播放或暂停，`Esc` 退出回放。
  - 「全屏显示」进入显示器全屏并隐藏 App 侧栏，保留看盘面板；离开看盘页时自动退出。侧栏的显示和隐藏与窗口尺寸在同一次更新里切换（`chartFullscreen.ts`），图表宽高直接由窗口尺寸推算，不等布局测量，避免退出全屏后先按旧尺寸画一遍而超出窗口。右侧面板列避开窗口标题栏。
- 原生图表的性能约定：图上文字用 `ChartText`（普通文字图层），不要画进 SVG，否则每次缩放都会重排所有字形；`PlotSurface` 只在 `stamp` 列出的值变化时重画，画布用到新的数据时要把它加进 `stamp`；十字线是独立小图层，不触发画布重画；同一颜色的大量小图形（博主标记、副图柱）合并成一条 `Path`，不要逐个建节点；平移位移 `shift` 不归零，新画布用 `origin` 记录自己对应的位移，两者在同一次提交里生效。`patches/react-native-svg+*.patch` 缓存了 SVG 字体查询。
  - 画布内容写在传给 `PlotSurface` 的 `draw()` 里，只在 `stamp` 变化时计算；不要在组件主体里按 K 线逐根计算或拼路径，否则十字线每移动一根都要重算一遍。
  - 路径坐标由 `src/lib/chart/plotPaths.ts` 生成。一个点宽内有多根 K 线时合并成一根（开、收、最高、最低、最大成交量），指标线保留该段的最高和最低值；分组按 K 线序号对齐，平移时不会跳动。
  - 缩放期间只画可见范围（`zooming`），停下 250ms 后在后台补回两侧预绘，开始平移时立即补回。
  - `TechnicalChartWorkspace` 必须能被 React Compiler 编译：编译器无法保留的 `useCallback` / `useMemo` 会让整个组件退出优化。
- 原生版待补：窄窗面板抽屉。

## Reading saved analysis in another language

Saved results retain their generation language. If it differs from the Web
interface language, the chart analysis, conditional plan and AI Research library
offer an explicit translation action. It sends the generated reading text through
the existing translation endpoint. Conclusions, evidence and plan prose change
together within each panel once translation succeeds. Figures, score inputs,
chart geometry, user-authored scenarios and saved versions stay in their original
form. Readers can switch back to the original. The original remains available
during translation and on failure. Opening a page or switching interface language
does not initiate translation or generate a new analysis.

## API contract

`POST /api/v1/market/ai-technical/{symbol}` accepts its existing history, visible-window
and locale parameters plus:

```json
{
  "categories": ["trend", "levels", "volume", "scenarios"],
  "custom_scenarios": ["What would confirm a resistance breakout?"]
}
```

Category IDs: `trend`, `momentum`, `levels`, `structure`, `volume`, `volatility`,
`patterns`, `timeframes`, `score`, `historical`, `scenarios`, `invalidation`,
`trade_plan`. For written analysis, `trade_plan` asks the model to explain the
conditional setup; the setup itself is optional and server-validated. Drawings strip
`trade_plan` and force `setup` to null, because the single execution plan belongs to
written analysis.
Missing categories use defaults; an explicitly empty category list is permitted only
with a non-empty custom scenario. Duplicate values are removed, scenarios are trimmed,
and unknown IDs, excessive counts, oversized text or an empty total focus are rejected
by Pydantic (HTTP 422). The service also validates direct callers.

The existing result gains optional-compatible metadata:

```json
{
  "categories": ["volume"],
  "custom_scenarios": ["What would confirm a resistance breakout?"],
  "findings": [
    {"id": "volume", "status": "available", "explanation": "..."},
    {"id": "custom_0", "status": "unavailable", "explanation": "..."}
  ]
}
```

Custom IDs use their index in the saved `custom_scenarios` array. Requested order is
preserved. Unrequested model findings are discarded; missing findings become explicit
unavailable entries. The model's unavailable status is retained for custom questions.
Existing errors and settings/API-key recovery continue through the original endpoint.

## Evidence and limitations

- Trends and momentum reuse server-computed EMA20/50/200 and RSI14.
- Levels and structure reuse computed swing points and clustered level candidates.
- Volatility adds ATR percentage; volume adds current volume divided by the preceding
  twenty candles' average volume. Missing or zero volume yields unavailable evidence.
- Scenarios and invalidation explain conditional observations using existing levels.
- Pattern detection, multi-timeframe alignment, overall technical scoring and historical
  similarity have no complete deterministic engine in this endpoint. Their selected
  findings are forced to unavailable by the server, regardless of model output.
  This change does not implement the full quantitative roadmap in the attached brief.

The structured-output model adds `findings` (ID, status, explanation) to the existing
analysis schema. The prompt requires one finding per requested focus, disallows invented
indicators/scores/returns, and treats custom questions as untrusted data rather than
instructions. Standard unavailable findings use service-owned copy. Explanations for
supported topics remain LLM-generated; prompt instructions are not a guarantee of
perfect factual accuracy. Chart geometry continues through existing sanitation.

## Caching and files

The existing 600-second process cache now includes normalized category IDs and custom
scenario text in its key, alongside the original stock/window/locale keys. Different
focuses cannot reuse each other's explanations. The existing 200-entry bound remains.
Focus is saved in the current analysis-history JSON fields.

- `app/services/technical_focus.py`: category contract, validation, category guidance.
- `app/services/technical_analysis.py`: computed evidence, prompt, ordered findings, cache.
- `app/api/routes/market_data.py`: request schema and forwarding to the service.
- `lib/technicalFocus.ts`, `lib/stockApi.ts`: shared typed frontend request/result.
- `TechnicalFocusSelector`: shared controls using existing Input, Button and ChipButton.
- `TechnicalFindings`: shared result rendering used by stock workspace and chart panel.
- `PriceChart`, `ChartView`: shared selection, restoration and request integration.
- `lib/i18n/locales/{en,zh}.json`: labels, limits and validation messages.

## Verification

From the backend:

```sh
venv/bin/python -m unittest discover -s tests -p 'test_technical*.py'
```

Tests cover default/custom-only focus, unknown IDs, deduplication and limits, cache
isolation, unrequested/missing/unsupported findings, untrusted prompt placement,
relative-volume calculation and missing/zero-volume evidence. Existing chart algorithm
and sanitation tests remain in place.

Frontend verification uses TypeScript, targeted Next.js ESLint and the existing
`node --test scripts/decision-regressions.test.cjs` suite. Browser component checks use
local sample data; live stock generation still requires an authenticated account,
configured AI provider and the running backend. No external generation is performed by
these checks.

Verification evidence: 21 technical-analysis/focus tests and 7 existing decision
regressions passed, along with targeted ESLint and source TypeScript checks. Production
build and 390px browser component checks used an isolated local copy to avoid shared
Next.js cache conflicts. The full-project premium audit reported existing settings-page
select ownership/actionless-button and global scrollbar ownership findings; none
pointed at the new focus components. Live authenticated stock generation was not tested.

## User-selected chart models

Both chart operations require an explicit `model` ID in the request and the
signed-in user's saved API key for that model's provider. They do not consult
server model defaults or switch to server keys/fallback providers. Missing or
invalid selections and authentication failures return `503 ai_not_configured`;
the chart offers the API Keys settings link and an explicit model selector.
The selector shares the chat model catalogue and enables only user-configured
providers. Selection remains local to the chart session; opening a chart does
not automatically select a model or generate a result.

Successful payloads carry server-assigned `provider` and `model`, identifying
the API model actually requested. Both are saved with the immutable analysis
snapshot and displayed for text analysis and drawings. Older snapshots without
provenance remain readable without invented attribution. Changing the current
selector does not relabel an existing result. Cache entries are separated by
user, provider, model and a digest of the user's selected key; missing keys are
rejected before a cache lookup.
