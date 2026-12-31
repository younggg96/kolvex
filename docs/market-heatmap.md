# 美股热力图

入口：Web `/dashboard?tab=heatmap`（行情页「热力图」标签）· 功能开关 `home`。
`&industry=<key>` 打开单个行业，如 `industry=semiconductors`；`&period=<区间>` 打开指定区间（`1w`、`1m`、`3m`、`ytd`、`1y`，缺省或无效值为 `1d`）。
`&group=theme` 按主题分组（仅 Web），`&theme=<key>` 打开单个主题，如 `group=theme&theme=memory`；`&group=theme&view=ranking` 打开主题排行。

## 用户能做什么

- 按行业看全市场涨跌：每个行业一块，块内每只股票一个方块。面积按市值的平方根，颜色按所选区间的涨跌幅，平盘或没有可用涨跌幅为灰色。
- 切换涨跌区间：1天、1周、1月、3月、YTD、1年。区间写在网址里，切换行业时保留；图下方写明从哪天收盘算到哪天。
- 颜色最深对应的涨跌幅随区间天数变大：1天 ±3%、1周 ±9%、1月 ±15%、3月 ±30%、更长 ±45%。YTD 按已过去的天数取同一套刻度，所以一月初不会一片浅色。
- 鼠标悬停看公司 logo、名称、价格、涨跌幅、市值和行业；点方块进入个股页，返回时回到原来的视图。
- 点行业名或用右上角的行业选择放大一个行业。手机上全图的方块太小，点任意方块先放大所在行业，再点进入个股。
- 方块放不下文字时先去掉涨跌幅，再去掉代码，不裁切。此时涨跌幅仍在悬停卡片、读屏标签和行业放大视图里。
- 键盘：全图用 Tab 在行业名之间移动；放大后可逐只移动。

## 主题视图（Web）

「行业 / 主题」切换。31 个主题、380 只股票，分四大类：科技与 AI、能源与资源、出行太空与国防、金融消费与医药。交互、区间、颜色和灰色含义与行业视图相同，另有：

- 主题名旁是成分股涨跌幅的简单平均，不按市值加权，灰色股票不计入；名称行放不下时只在悬停时显示。
- 主题之间的面积按「成分股市值平方根之和」再开一次平方根，压小差距，小盘主题才看得清；主题内部仍按市值平方根。所以方块大小只能在同一主题内比较。
- 同一只股票可以出现在多个主题里（如 TSLA）。

成分股是人工维护的名单：`app/services/market_themes.py`。收录标准：主题是公司的主要业务，在纽交所、纳斯达克或美交所上市（不收场外交易），加入时市值不低于 3 亿美元；加入后市值下跌不会自动移除。

退市或改代码的股票会从图上消失，后端日志写「Heatmap theme stocks without a quote」，看到后要改名单。退市后 7 天内仍有旧报价，显示为灰色。这种情况不标 `partial`，因为重试没有用。

数据：`GET /api/v1/market/heatmap?group=theme`（缺省 `industry`），响应格式不变，`industries` 里是主题，`sector` 是大类，另有 `group` 字段。前端要求 `group` 与请求一致，旧后端忽略该参数时按失败处理，不会把行业当成主题。报价按代码批量读取（每次 100 只，共 4 个请求），与行业视图各自缓存，一边失败不影响另一边；任何一批失败则整次刷新作废。

### 主题排行

「行业 / 主题 / 排行」里的「排行」把 31 个主题按平均涨跌从高到低列出，跟随同一个涨跌区间。

- 每行：名次、主题名、从零线起的涨跌柱、平均涨跌（与地图上主题名旁的数字相同）、上涨只数 / 有涨跌幅的只数、涨幅最高和最低的成分股。平均涨跌不按市值加权，个别小盘股大涨会拉高整个主题，所以同时列出上涨只数和最强、最弱两只。
- 点一行打开该主题的热力图和博主观点，返回时回到排行。没有任何涨跌幅的主题排在最后，名次显示「—」。
- 只有一只股票有涨跌幅时不显示「最弱」。
- 排行只反映价格涨跌，不是资金流向。
- 与主题热力图用同一份数据和缓存，切换时不再请求；刷新、`stale`、`partial` 和失败的处理也相同。

### 博主观点

打开单个主题后，热力图下面列出近 30 天博主谈过的成分股（`youtubeOpinions` 开启时才显示）：每只股票几位博主、看多 / 看空 / 中性各几位和最新一条观点，可展开看每位博主的最新观点。每条都有原视频链接，点股票进入它的观点页。

- 只按股票计票，不给整个主题下看多或看空的结论：同一位博主可能看多 NVDA、看空 AMD。标题旁的博主数按主题去重。
- 每只股票每位博主只算一票，取窗口内最新一条；分歧计入中性（与个股页、早晚报一致）。一位博主谈过就列出，没人谈过的股票不列出。
- 用 30 天而不是 7 天：2026-12-30 查过，近 7 天有 5 个主题没人谈、另有 4 个只有 1 位博主；近 30 天只剩天然气、黄金与白银、铜没人谈。
- 同一家公司的其他代码并入主题里的那只：GOOG → GOOGL、000660.KS → SKHY、ANTH → ANT（`theme_opinions.py` 的 `ALIASES`）。点进观点页只看到主题里那个代码的观点，条数可能更少。
- 没人谈过显示一句话和「看全部博主观点」；加载失败只影响这一块，可单独重试。英文界面标出中文原文，不翻译。

数据：`GET /api/v1/youtube-opinions/themes/{key}`，公开只读，缓存 60 秒，不调用模型。未知主题 404，读不完 503 `theme_incomplete`。

## 数据口径

以下范围和行业两条只适用于行业视图。

`GET /api/v1/market/heatmap?period=1d|1w|1m|3m|ytd|1y`（同源代理 `GET /api/market/heatmap`，无需登录），来源 Yahoo Finance 筛选器（`yfinance.screen`）。

- 范围：纳斯达克、纽交所、美交所（`NMS`、`NGM`、`NCM`、`NYQ`、`ASE`）上市、USD 计价、市值 ≥ 100 亿美元的股票，含 ADR。排除优先股（`-P?` 代码，Yahoo 会给它们标整家公司的市值）和 ETF。同一公司的多个股票类别（如 GOOGL / GOOG）都保留，各自按 Yahoo 给出的市值计算面积。
- 行业：Yahoo 的 145 个行业，中英文名在 `app/services/market_industries.py`，和 yfinance 的行业表由测试核对。
- `session_date` 是多数股票所在的纽约交易日。某只股票的报价不是这一天（如停牌）时 `change_percent` 为 null，显示灰色和「—」，不沿用旧涨跌幅。超过 7 天的报价不显示。
- 不含盘前、盘后和夜盘。
- `1d` 用 Yahoo 给出的相对昨收涨跌幅。其他区间 = 当前常规时段价格 ÷ 基准收盘价 − 1：基准是 `session_date` 往前一周 / 一月 / 三月 / 一年当天或之前最近的收盘价，`ytd` 是去年最后一个收盘价。收盘价已按拆股调整，不含分红。
- `start_date` 是多数股票的基准收盘日，`1d` 为 null。响应里的 `period` 必须等于请求的区间，否则前端按失败处理，不会把一天的涨跌当成一年。
- 没有可信基准时 `change_percent` 为 null：区间开始时还没上市、基准日前 10 天内没有收盘价，或历史收盘价与报价的昨收相差过大（拆股口径不一致）。
- 方块面积始终按当前市值，不是区间开始时的市值。

## 刷新与失败

- 筛选器的返回里没有行业，所以每个行业单独查一次成分（145 个请求，4 并发，实测约 4 秒），保存在进程内 24 小时；之后每次刷新只需约 4 个报价请求。
- 报价缓存 60 秒，由请求触发，没有后台任务。同一时间只有一次刷新，其他请求直接拿现有快照。
- 任何一页报价失败则整次刷新作废，15 分钟内返回上次快照并标 `stale`，界面提示「刷新失败，正在显示上次的行情」；没有可用快照返回 503。失败后 30 秒内不再请求 Yahoo。
- 各区间的基准收盘价在一个交易日内不变，首次请求非 `1d` 区间时批量读取一次（每个请求 20 只，约 46 个请求，4 并发，实测约 1–3 秒），所有区间共用，换交易日或满 6 小时后重读。内存里只留基准价，不留整段历史。
- 部分基准价读取失败时标 `partial`，这些股票显示灰色，30 秒后只补读失败的；全部失败时该区间返回 503，`1d` 不受影响。
- 某个行业成分读取失败标 `partial`，下次刷新只补这一个。
- 页面可见时每 60 秒检查一次，休市时段按 `useVisiblePolling` 降频。

## 代码

| 部分 | 位置 |
| --- | --- |
| 后端 | `app/services/market_heatmap.py`、`app/services/market_heatmap_periods.py`（各区间基准价）、`app/services/market_industries.py`、`app/services/market_themes.py`（主题名单）、`app/services/theme_opinions.py`（主题的博主观点，接口在 `app/api/routes/youtube_opinions.py`）、`app/schemas/market_heatmap.py`、`app/api/routes/market_data.py` |
| Web | `components/decision/MarketHeatmap.tsx`、`components/decision/ThemeRanking.tsx`（主题排行）、`components/decision/ThemeOpinions.tsx`（主题的博主观点）、`lib/marketHeatmap.ts`（校验、布局、配色）、`lib/heatmapGroups.ts`（主题分组、平均涨跌、排行和主题布局）、`lib/treemap.ts`、`app/api/market/heatmap/route.ts` |
| 颜色 | 与全站图表共用 `--chart-up` / `--chart-down`，不单独设颜色；深浅由 `app/globals.css` 的 `--heat-strength` 控制（浅色 1、深色 0.65），取文字对比度仍达 AA（4.5:1）的深度，由 `scripts/theme-palettes.test.cjs` 检查 |
| 测试 | `kolvex-backend-py/tests/test_market_heatmap.py`、`kolvex-backend-py/tests/test_theme_opinions.py`、`kolvex-frontend-web-nextjs/scripts/market-heatmap.test.cjs` |

## App

入口：探索页「市场热力图」小预览 → 完整热力图 `/heatmap` → 单个行业 `/heatmap/[industry]`。三处都直接读取 `GET /market/heatmap`，范围、口径、布局、标签和配色与 Web 相同。

- 探索页只放约 200pt 高的预览：总市值最大的 4 个行业。点预览或「查看全部」打开完整热力图。
- 完整热力图的高度同 Web 手机宽度（屏宽的 4 倍以内，随页面滚动）。点任意方块或行业名先打开该行业，再点方块进入个股；返回或选「全部行业」回到全图，滚动位置不变。
- 顶部切换涨跌区间，进入行业时保留；探索页预览固定为 1天。
- 行业选择用原生选项面板，按板块分组；说明收在 ⓘ 里，就地展开。
- `change_percent` 为 null 显示灰色和「—」。`stale`、`partial` 和刷新失败显示与 Web 相同的提示；首次加载失败显示「暂时无法加载热力图。」和「重新加载」。
- 页面在前台且被查看时每 60 秒刷新一次，休市时段降频（`useMarketPolling`）。同一区间三处共用一份内存快照。
- 性能：全图每个行业只有一个可点区域，方块只负责绘制；数据没变的方块不重画。
- 深链接：`/dashboard?tab=heatmap` 打开完整热力图，带 `&industry=<key>` 打开该行业，带 `&period=<区间>` 打开该区间。

与 Web 的差异：没有主题视图和主题排行，`group=theme` 的链接打开行业热力图；iPad 窄窗口也先放大行业（Web 640px 以上直接进个股）；没有悬停卡片；宽窗口（≥ 960pt，含 Mac）的探索页不显示预览，但深链接可用。

| 部分 | 位置 |
| --- | --- |
| 界面 | `src/components/search/MarketHeatmap.tsx`、`src/app/heatmap/index.tsx`、`src/app/heatmap/[industry].tsx` |
| 校验、布局、配色 | `src/lib/marketHeatmap.ts`（除请求和颜色输出外逐字复制 Web，由测试核对）、`src/lib/treemap.ts` |
| 颜色 | `src/lib/palette.ts` 的 `chartUp` / `chartDown` / `heatStrength` |
| 测试 | `tests/market-heatmap.test.ts`、`tests/theme-parity.test.ts`、`tests/treemap.test.ts` |

上线顺序：先部署支持 `/market/heatmap?period=` 的后端，再发布 Web 和 App；否则热力图只会显示加载失败。旧版 App 连新后端不受影响。

## AI 聊天

市场热度 Agent 用 `get_market_heatmap_summary`（`kolvex-backend-py/app/agent/tools/market_trends_tools.py`）读同一份热力图：涨跌家数（算法与市场速览一致）、大类和行业涨跌、市值前十、涨跌幅前十，也可按行业名看其中的股票。行业涨跌按行业总市值的变化计算，同一公司的多个股份类别只算一次；它和板块 ETF 的涨跌（`get_market_trends`）口径不同，回答里要写明用的是哪一个。
