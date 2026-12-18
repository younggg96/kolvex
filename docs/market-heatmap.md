# 美股热力图

入口：Web `/dashboard?tab=heatmap`（行情页「热力图」标签）· 功能开关 `home`。
`&industry=<key>` 打开单个行业，如 `industry=semiconductors`。

## 用户能做什么

- 按行业看全市场涨跌：每个行业一块，块内每只股票一个方块。面积按市值的平方根，颜色按常规时段相对昨收的涨跌幅，±3% 及以上颜色最深，平盘或当日无报价为灰色。
- 鼠标悬停看公司 logo、名称、价格、涨跌幅、市值和行业；点方块进入个股页，返回时回到原来的视图。
- 点行业名或用右上角的行业选择放大一个行业。手机上全图的方块太小，点任意方块先放大所在行业，再点进入个股。
- 方块放不下文字时先去掉涨跌幅，再去掉代码，不裁切。此时涨跌幅仍在悬停卡片、读屏标签和行业放大视图里。
- 键盘：全图用 Tab 在行业名之间移动；放大后可逐只移动。

## 数据口径

`GET /api/v1/market/heatmap`（同源代理 `GET /api/market/heatmap`，无需登录），来源 Yahoo Finance 筛选器（`yfinance.screen`）。

- 范围：纳斯达克、纽交所、美交所（`NMS`、`NGM`、`NCM`、`NYQ`、`ASE`）上市、USD 计价、市值 ≥ 100 亿美元的股票，含 ADR。排除优先股（`-P?` 代码，Yahoo 会给它们标整家公司的市值）和 ETF。同一公司的多个股票类别（如 GOOGL / GOOG）都保留，各自按 Yahoo 给出的市值计算面积。
- 行业：Yahoo 的 145 个行业，中英文名在 `app/services/market_industries.py`，和 yfinance 的行业表由测试核对。
- `session_date` 是多数股票所在的纽约交易日。某只股票的报价不是这一天（如停牌）时 `change_percent` 为 null，显示灰色和「—」，不沿用旧涨跌幅。超过 7 天的报价不显示。
- 不含盘前、盘后和夜盘。

## 刷新与失败

- 筛选器的返回里没有行业，所以每个行业单独查一次成分（145 个请求，4 并发，实测约 4 秒），保存在进程内 24 小时；之后每次刷新只需约 4 个报价请求。
- 报价缓存 60 秒，由请求触发，没有后台任务。同一时间只有一次刷新，其他请求直接拿现有快照。
- 任何一页报价失败则整次刷新作废，15 分钟内返回上次快照并标 `stale`，界面提示「刷新失败，正在显示上次的行情」；没有可用快照返回 503。失败后 30 秒内不再请求 Yahoo。
- 某个行业成分读取失败标 `partial`，下次刷新只补这一个。
- 页面可见时每 60 秒检查一次，休市时段按 `useVisiblePolling` 降频。

## 代码

| 部分 | 位置 |
| --- | --- |
| 后端 | `app/services/market_heatmap.py`、`app/services/market_industries.py`、`app/schemas/market_heatmap.py`、`app/api/routes/market_data.py` |
| Web | `components/decision/MarketHeatmap.tsx`、`lib/marketHeatmap.ts`（校验、布局、配色）、`lib/treemap.ts`、`app/api/market/heatmap/route.ts` |
| 颜色 | `--heat-up` / `--heat-down`（比 `--positive-fill` / `--negative-fill` 柔和），深浅由 `app/globals.css` 的 `--heat-strength` 控制，保证方块上的文字可读 |
| 测试 | `kolvex-backend-py/tests/test_market_heatmap.py`、`kolvex-frontend-web-nextjs/scripts/market-heatmap.test.cjs` |

## App

入口：探索页「市场热力图」小预览 → 完整热力图 `/heatmap` → 单个行业 `/heatmap/[industry]`。三处都直接读取 `GET /market/heatmap`，范围、口径、布局、标签和配色与 Web 相同。

- 探索页只放约 200pt 高的预览：总市值最大的 4 个行业。点预览或「查看全部」打开完整热力图。
- 完整热力图的高度同 Web 手机宽度（屏宽的 4 倍以内，随页面滚动）。点任意方块或行业名先打开该行业，再点方块进入个股；返回或选「全部行业」回到全图，滚动位置不变。
- 行业选择用原生选项面板，按板块分组；说明收在 ⓘ 里，就地展开。
- `change_percent` 为 null 显示灰色和「—」。`stale`、`partial` 和刷新失败显示与 Web 相同的提示；首次加载失败显示「暂时无法加载热力图。」和「重新加载」。
- 页面在前台且被查看时每 60 秒刷新一次，休市时段降频（`useMarketPolling`）。三处共用一份内存快照。
- 性能：全图每个行业只有一个可点区域，方块只负责绘制；数据没变的方块不重画。
- 深链接：`/dashboard?tab=heatmap` 打开完整热力图，带 `&industry=<key>` 打开该行业。

与 Web 的差异：iPad 窄窗口也先放大行业（Web 640px 以上直接进个股）；没有悬停卡片；宽窗口（≥ 960pt，含 Mac）的探索页不显示预览，但深链接可用。

| 部分 | 位置 |
| --- | --- |
| 界面 | `src/components/search/MarketHeatmap.tsx`、`src/app/heatmap/index.tsx`、`src/app/heatmap/[industry].tsx` |
| 校验、布局、配色 | `src/lib/marketHeatmap.ts`（除请求和颜色输出外逐字复制 Web，由测试核对）、`src/lib/treemap.ts` |
| 颜色 | `src/lib/palette.ts` 的 `heatUp` / `heatDown` / `heatStrength` |
| 测试 | `tests/market-heatmap.test.ts`、`tests/theme-parity.test.ts`、`tests/treemap.test.ts` |

上线顺序：先部署带 `/market/heatmap` 的后端，再发布 App；否则热力图只会显示加载失败。
