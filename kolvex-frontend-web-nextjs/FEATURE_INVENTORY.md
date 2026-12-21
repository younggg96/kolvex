# Kolvex 功能整合清单

本清单对应 `lib/productFeatures.ts`（功能开关的唯一来源）。三端完整对照（Web / App / 后端 / 文档）见 [`docs/product/feature-catalog.md`](../docs/product/feature-catalog.md)。最后核对：2026-11-13。

已删除功能的历史 URL 由 middleware（`isProductRouteDisabled`）重定向到 `/dashboard`；`enabled: false` 的功能同样会被重定向。

## 当前启用

| 功能 | ID | 页面入口 | 主要代码边界 |
| --- | --- | --- | --- |
| 行情与个股 | `home` | `/dashboard`、`/dashboard/market/[ticker]` | `components/decision/Market.tsx`、`components/decision/StockWorkspace.tsx`、`app/api/market/*` |
| 自选股 | `watchlist` | `/dashboard/watchlist` | `components/decision/Watchlist.tsx`、`hooks/useWatchlist.ts`、`lib/watchlist*.ts` |
| 观点更新 | `journal` | `/dashboard/journal` | `components/decision/Journal.tsx`、`/api/theses` |
| AI 聊天、研究工作区 | `chat` | `/dashboard/chat`、`/dashboard/workspaces` | `components/chat`、`lib/chatApi.ts`、`lib/researchWorkspaceApi.ts`、`/api/chat`、`/api/chat-history`、`/api/research-workspaces` |
| AI 研究 | `tradingAnalysis` | `/dashboard/ai-research`（旧 `/dashboard/research/deep-research`、`/dashboard/trading-analysis` 重定向） | `components/trading-analysis`、`lib/tradingAnalysisApi.ts`、`/api/trading-analysis` |
| 博主观点（YouTube / Reddit / X） | `youtubeOpinions` | `/dashboard/youtube-opinions`、`/dashboard/reddit-opinions`、`/dashboard/x-opinions` | `components/youtube`、`components/x`、`lib/youtubeOpinionsApi.ts`、`lib/xContentApi.ts`、`lib/redditOpinions.ts` |
| 早晚报 | `briefs` | `/dashboard/briefs` | `components/briefs`、`lib/dailyBriefs.ts`、`/api/briefs` |
| 新闻终端 | `news` | `/dashboard/news` | `components/news`、`lib/newsFeed.ts`、`/api/news` |
| 投资组合（Plaid） | `portfolio` | `/dashboard/portfolio`、公开页 `/portfolio/[userId]` | `components/portfolio`、`lib/portfolioApi.ts`、`lib/plaidApi.ts`、`/api/portfolio`、`/api/plaid` |
| 虚拟交易 | `paperTrading` | `/dashboard/paper-trading` | `components/paper-trading`、`lib/paperTrading*.ts`、`/api/paper-trading` |
| 超级投资者 | `superinvestors` | `/dashboard/superinvestors` | `components/superinvestors` |
| 国会交易 | `congressTrades` | `/dashboard/congress-trades` | `components/congress`、`/api/congress/trades` |
| 期权异动 | `optionsActivity` | `/dashboard/options-activity` | `components/options-activity`、`lib/optionsActivity.ts`、`/api/market/options-activity` |
| 设置 | `settings` | `/dashboard/settings`、`/config` | `components/user`、`/api/user-api-keys`、`/api/upload/avatar` |
| 管理后台 | `admin` | `/dashboard/admin` | `components/admin`、`/api/admin` |

## 已删除的功能（`RETIRED_PRODUCT_ROUTE_PREFIXES`）

不得在导航中恢复：

| 功能 | 原页面入口 |
| --- | --- |
| Community | `/community` |
| Alerts | `/dashboard/alerts` |
| Analytics | `/dashboard/analytics` |
| 旧投资者页（已由 `/dashboard/superinvestors` 取代） | `/dashboard/investors` |
| KOL Tracker | `/dashboard/kol` |
| Notifications 页面 | `/dashboard/notifications` |
| Options Flow（已由 `/dashboard/options-activity` 取代） | `/dashboard/options-flow` |
| Social Platforms | `/dashboard/social` |
| 旧股票页与详情（已由 `/dashboard/market/[ticker]` 取代） | `/dashboard/stock`、`/dashboard/stocks` |
| Stock Screener | `/dashboard/stock-screener` |

## Plaid Investments 接入

| 能力 | 路径 |
| --- | --- |
| Plaid 前端客户端 | `lib/plaidApi.ts` |
| Plaid 后端代理 | `/api/plaid/[...path]` |
| Plaid Link 连接入口 | `components/portfolio/ConnectionStates.tsx` |
| 投资交易表 | `components/portfolio/InvestmentTransactionsTable.tsx` |

后端提供 `/api/v1/plaid/status`、`/link-token`、`/exchange-token`、`/sync`、`/transactions`、`/disconnect`。

**每日自动更新**：后端 worker（`kolvex-backend-py/app/services/plaid_snapshot_worker.py`）每个自然日（含周末、节假日，2026-12-21 起；之前只在交易日）自动同步一次已连接的 Plaid：每天纽约时间凌晨 4 点（等 Plaid 隔夜更新持仓）之后，凡是在这之后还没同步过的连接，都跑一次与「刷新」按钮相同的完整同步（持仓、交易记录、`last_synced_at`），页面上的「Updated N ago」和社区的「同步于」因此每天前移；周末同步拿到的持仓与周五收盘一致。另外每个交易日收盘后采集收益快照。自动同步某个机构失败时只记 `plaid_items.last_error`，不把连接标成断开（避免 Plaid 偶发错误让用户掉线），下一个 2 小时时段重试；需要重新授权的连接仍由用户点「刷新」时发现。任何一个机构都没同步成功时不更新 `last_synced_at`（手动刷新同样如此）。开关见后端 README 的 `PLAID_SNAPSHOT_WORKER_ENABLED`；手动导入的账户没有上游可同步，不受影响。

### Mac Catalyst 与原生 App 投资组合

`kolvex-mobile/src/app/portfolio.tsx` 复用本人持仓和估算历史接口。桌面按账户折叠股票、期权表，窄屏使用卡片。现金取各账户的 `cash_balance`，股票和期权按带符号数量计算，期权每张乘 100。行业配置按标的归组。组合价值、浮动盈亏曲线均注明按当前持仓估算。缺失必要字段时显示「—」，缺少价格、数量或现金余额时不计算目标差额。

仓位计划按用户保存到本机，模板、目标分配和手动导入校验与 Web 做源码一致性测试。手动导入替换前显示清单并再次确认。可导出 CSV / JSON、移除账户、同步已连接券商、筛选交易、查看分析历史。AI 分析及仓位建议使用个人模型密钥，仅在点击生成后请求。新增 Plaid 授权、公开分享与逐仓隐藏设置仍在 Web 操作。

### 实时价格

`GET /api/v1/portfolio/holdings`（含公开页）返回前，会把美国上市、美元计价的股票和 ETF 的价格换成 Yahoo Finance 最新报价（常规、盘前、盘后三者中时间最新的一个，`price_session` 标 `regular` / `pre` / `post`，持仓表在价格下方标「盘前」「盘后」）（`app/services/portfolio/live_prices.py`），并按价差同步调整 `open_pnl`。原券商价格保留在 `broker_price`，`price_source` 标 `market` 或 `broker`，`price_as_of` 是报价时间或券商最近同步时间。期权、非美元持仓和报价失败的股票保持券商价格，持仓表在价格下方标「券商价 · 日期」。

### 组合价值曲线

本人查看时，曲线来自 `GET /api/v1/portfolio/history/estimated?period=`（`app/services/portfolio/estimated_history.py`）：用当前持仓股数乘每根 K 线的收盘价估算，K 线粒度与个股走势图一致：4小时用 1 分钟线（最近交易日的最后 4 小时）、1日用 5 分钟线、1周用 15 分钟线，1月及以上用日线。最后一点用最新报价，排在报价时间之前的 K 线之后；没有实时报价时止于最后一根 K 线。分时 K 线包含盘前盘后（美东 4:00–20:00）；20:00 到次日 4:00 的隔夜交易 Yahoo 不提供，不在图上。分时点按纽约时间显示。4小时和1日只对本人显示。期权、现金等没有日收盘价的持仓按当前价值计为常数，并在 ⓘ 提示里列出。不考虑期间买卖，ⓘ 里注明「按当前持仓估算」。公开页访客仍看下面的估值快照。

### 每日估值快照

每日估值快照用于公开页曲线和历史留档。后端在美股收盘后到下一次开盘前（最长 18 小时）自动读取已连接账户的持仓；在这个窗口内手动刷新也可采集当次收盘的快照。同一个纽约交易日只保存一份完整的美元估值。对有明确美国市场身份的股票和 ETF，券商报价缺失或过期时可使用同一交易日的收盘价。估值或成本不完整时历史留空。已有快照继续显示，连接前和漏采的历史需要独立的可验证持仓数据才能补齐。

## 手动导入持仓

| 能力 | 路径 |
| --- | --- |
| 提示词、JSON 解析与校验 | `lib/portfolioManualImport.ts`（测试 `scripts/portfolio-manual-import.test.cjs`） |
| 导入弹窗 | `components/portfolio/ManualImportDialog.tsx` |
| 清除确认 | `components/portfolio/ClearManualDialog.tsx` |
| 入口 | 未连接页「手动导入持仓」按钮；持仓页「设置」菜单「手动导入 / 重新导入持仓」「清除手动导入」 |

用户复制提示词，连同券商截图或导出文件发给 Codex、Muse 等外部助手，再把返回的 JSON 粘贴进弹窗。前端先校验并预览，再调用 `POST /api/v1/portfolio/manual-import`；`DELETE` 同一路径清除。数据存为 `portfolio_connections.provider = 'manual'` 的连接（需先执行迁移 `kolvex-backend-py/migrations/20261118000000_portfolio_manual_provider.sql`，否则接口返回 503），每次导入整体替换上一次手动导入，但账户和持仓行 id 保持不变，所以公开隐藏设置不会丢。没写价格的股票由后端取 Finnhub 实时报价，取不到就留空（市值不计入），不估算。期权按 OCC 合约代码存储，价格和成本按每股计、市值乘 100。

持仓、公开页、状态和 AI 持仓工具都会合并 Plaid 与手动导入的账户；公开开关和隐私设置对用户的所有连接同时生效。手动导入是静态快照，不参与每日收益快照采集，也没有交易记录（「交易」标签只在连接 Plaid 时显示）。断开 Plaid 不会删除手动导入的持仓。

## 移除账户

| 项 | 位置 |
| --- | --- |
| 入口 | 持仓页每个账户卡片右侧的垃圾桶按钮（仅本人可见），确认弹窗 `components/portfolio/RemoveAccountDialog.tsx` |
| 接口 | `DELETE /api/v1/portfolio/accounts/{id}`（`app/api/routes/portfolio/account_routes.py`、`app/services/portfolio/account_removal.py`） |

删除账户行及其持仓，并从公开隐私设置的隐藏账户列表里去掉它。Plaid 会在每次同步时返回该机构下的所有账户（支票、信用卡、车贷等），所以移除 Plaid 账户时还会把它的 Plaid `account_id` 记到 `portfolio_connections.removed_account_ids`，并删掉该账户的投资交易；之后的同步、交易拉取和每日收益快照都会跳过它。需先执行迁移 `kolvex-backend-py/migrations/20261118010000_portfolio_removed_accounts.sql`，否则移除 Plaid 账户返回 503（手动导入账户不受影响）。断开 Plaid 会删除整个连接，重新连接后被移除的账户会回来。手动导入账户直接删除，下次导入若仍包含它会重新出现。

## AI 洞察（投资组合分析）

| 项 | 位置 |
| --- | --- |
| 界面 | 持仓页「AI 洞察」标签，`components/portfolio/PortfolioAIAnalysis.tsx`；模型选择 `components/ai/AiModelSelect.tsx`（共用 `lib/aiModels.ts` 模型列表和 `/api/user-api-keys` 可用服务商） |
| 接口 | `POST /api/v1/portfolio/analysis`（body `model`、`locale`）；历史 `GET /api/v1/portfolio/analysis/runs?limit=`、`GET /api/v1/portfolio/analysis/runs/{id}`（`app/api/routes/portfolio/analysis_routes.py`、`app/services/portfolio_ai_analysis.py`），Web 经 `/api/portfolio/[...path]` 代理 |
| 存储 | `portfolio_ai_analyses`（迁移 `kolvex-backend-py/migrations/20261119000000_portfolio_ai_analyses.sql`，RLS 只允许本人读取，只有服务端写入，行不可修改） |

用户先选模型，只有已配置自己 API Key 的服务商的模型可选；没有任何 Key 时显示一句话和「前往设置添加」。分析只用用户自己的 Key，不回退到服务器模型。模型读取当前持仓（隐藏持仓除外），按界面语言（中 / 英）写分析；失败返回固定错误码（`ai_not_configured`、`ai_key_rejected`、`ai_rate_limited`、`ai_analysis_invalid`、`ai_analysis_timeout`、`no_positions`、`ai_unavailable`），界面显示对应文案，不显示占位结果。

每次成功的分析都会保存，右侧（窄屏在下方）「历史分析」按时间倒序列出日期、模型和摘要，点一条即可打开当时的完整结果；进入页面时自动打开最近一次。保存失败时仍显示本次结果，并提示「未能保存到历史记录」。迁移未执行时历史接口返回 503，界面显示「历史记录暂时无法加载」，分析本身照常可用。单股分析 `POST /analysis/stock` 仍走服务器 Ollama，未改动。

## 现金与仓位管理

| 项目 | 位置 |
| --- | --- |
| 现金拆分（后端） | `kolvex-backend-py/app/services/portfolio/cash.py`，在 `PortfolioService.get_user_holdings` / `get_public_holdings` 里调用 |
| 仓位计算 | `lib/positionManagement.ts`（测试 `scripts/position-management.test.cjs`） |
| 仓位管理界面 | `components/portfolio/PositionManagement.tsx`，持仓页「仓位管理」标签（仅本人） |
| AI 仓位建议 | `components/portfolio/PositionPlanAI.tsx` → `POST /api/portfolio/analysis/position-plan` → 后端 `app/services/portfolio/position_plan_ai.py`（测试 `tests/test_portfolio_position_plan_ai.py`） |

Plaid 把账户现金报成 `CUR:USD` 这样的持仓（负数是融资欠款）。`/portfolio/holdings` 现在把这些行从 `portfolio_positions` 里拿掉，改放到每个账户的 `cash_balance`（和 `cash_positions`），服务层计算 `securities_value`、`cash_value`，本人接口的 `HoldingsResponse` 未透传这两个顶层字段；`total_value` 仍是净资产（证券 + 现金），持仓权重 `weight_percent` 只以证券市值为分母，不再被现金占掉。数据库里的行不变，所以无需迁移。公开页在关闭「显示总价值」时现金一并显示为 `***`；隐藏的现金行不计入。收益图估算和每日快照把现金当作不变的值计入，跟净资产对得上。AI 聊天的持仓工具返回单独的 `cash_balance`。

**期权的单位**：各券商经 Plaid 报来的期权口径不一致（有的数量是合约张数、价格是每股权利金；有的价格是整张合约；Plaid 文档里数量按股数 = 张数 × 100）。数据库保留 Plaid 原始值，`/portfolio/holdings`（本人和公开页）在 `kolvex-backend-py/app/services/portfolio/options.py` 里用总市值（`open_pnl` + 总成本）反推，统一成 `units` = 合约张数、`price` / `average_purchase_price` = 每股权利金；手动导入本来就是这个口径，不做换算。标的、看涨 / 看跌、行权价、到期日优先取 Plaid 的 `option_contract`（同步时写入），缺失时从 OCC 代码（如 `SPCX270617P00050000`）解析。测试：`kolvex-backend-py/tests/test_portfolio_options.py`。

**期权与空头的口径**：前端所有读者（期权表、排序、汇总盈亏、配置图）都按 `optionCost`（`lib/portfolioApi.ts`）把 `average_purchase_price` 当每股权利金，不再猜「是不是整张合约价」（旧猜法在期权跌超 90% 时把成本除以 100，亏损显示成盈利）。`weight_percent` = 该持仓市值 ÷ 全部持仓市值绝对值之和，空头为负，分母不会被空头抵小；`securities_value` 仍是净值。配置图里卖出期权按负市值计入，净空的行业只进表格不进饼图；期权标出偏多 / 偏空（买 call、卖 put 偏多；买 put、卖 call 偏空）。账户卡的「N 个持仓」只数股票，期权另计。AI 聊天的持仓工具（`app/agent/tools/portfolio_tools.py` 的 `summarize_holdings`）同样先做期权换算，并给期权带上 `option_type` / 行权价 / 到期日 / `bias`。测试：`kolvex-backend-py/tests/test_agent_portfolio_tools.py`、`tests/test_portfolio_cash.py`、`kolvex-frontend-web-nextjs/scripts/portfolio-option-math.test.cjs`。

「仓位管理」：股票仓位 = 证券净市值 ÷ 净资产（超过 100% 标「融资」）；同一标的的正股和期权合并一行，期权按权利金市值计。用户可设目标股票仓位（0–300%）、单只上限（0–100%）和每只目标占比，页面算出达到目标还差多少金额 / 约多少股、哪些超过上限。计划存在浏览器 `localStorage`（`kolvex:position-plan:<userId>`），换设备不同步。隐藏的持仓不计入；期权缺标的时从 OCC 代码读出标的。

帮用户起步的三样东西：
- **模板**：保守（仓位 60% / 单只 10%）、均衡（90% / 15%）、进取（100% / 25%），一键填入目标股票仓位和单只上限，之后可改；不等于任何模板时显示「自定义」。
- **按当前比例填入目标**：把现有多头按市值比例缩放到目标股票仓位，超过单只上限的部分按比例分给其余股票（可能多轮），全部封顶时合计会低于目标；空头不给目标；向下取一位小数，合计不超过目标。已填目标时先确认再覆盖。
- **体检行**：融资占净资产、最大一只及占比（超过单只上限标红）、前五大占多头比例、标的数，只列事实。

**AI 仓位建议**（仓位管理标签底部）：用户选模型（自己的 API Key）、可选风险偏好和补充说明，后端从持仓算出净资产 / 股票仓位 / 每只占比（与前端同口径），模型只给目标股票仓位、单只上限、每只目标和理由、风险、调整顺序。后端再校验：不持有的代码丢掉、每只目标不超过它建议的上限、合计超过建议仓位时等比缩小、加仓 / 减仓 / 持有 / 清仓按数字重算。不保存、不扣平台额度。用户点「用 AI 建议覆盖我的计划」（已有计划时先确认）才写入本机计划。错误码同 AI 洞察，另有 `non_positive_net_value`。

## 持仓估值（「估值」标签）

| 项目 | 位置 |
| --- | --- |
| 估值倍数与批量接口（后端） | `kolvex-backend-py/app/services/yfinance/valuation_metrics.py` → `GET /api/v1/market/valuations?symbols=`（最多 60 只；测试 `tests/test_valuation_metrics.py`） |
| 代理与数据 | `/api/market/valuations`、`lib/holdingValuation.ts`（每批 30 只；测试 `scripts/holding-valuation.test.cjs`） |
| 界面 | `components/portfolio/ValuationTable.tsx`，持仓页「估值」标签（仅本人） |

各账户的股票按代码合并，期权不列入，默认按持仓市值从大到小。价格和涨跌用共享报价缓存，有更新的盘前 / 盘后 / 夜盘价时显示在下一行；估值指标来自 Yahoo Finance，浏览器缓存 5 分钟。

**口径**（个股概览的 `get_financials` 用同一套函数）：
- EV = 市值 + 总债务 − 现金，不含优先股和少数股东权益。Yahoo 自带的 EV 会混用币种或漏算股权类别，只在缺债务或现金数据、且财报与报价同币种时使用。
- 财报币种与报价不同时（PDD、TSM 等），营收、EBITDA、债务、现金按当前汇率换算后再相除，市净率用最新季度普通股权益计算；汇率取不到就显示「—」，不显示混币种的比率。
- Yahoo 的市净率低于 0.02 倍（BRK.B 这类股权类别错配）时，也改用普通股权益计算。
- EBITDA 高于营收时视为源数据异常，不算 EV/EBITDA。
- 倍数为负时不显示数字，只标原因：亏损、净资产为负、净现金。ETF 只有价格和均线。

**标签**：远期市盈率 14 / 25、市销率 2.5 / 6、市净率 2.5 / 10、EV/营收 2.5 / 5、EV/EBITDA 10 / 20。不高于前一个数为「偏低」，高于后一个数为「偏高」，中间为「适中」。所有行业同一标准，ⓘ 里写明。市值分档：20 亿 / 100 亿 / 2000 亿美元。均线标签是现价（常规时段）相对均线的距离，均线列按这个距离排序。排序时缺失和无意义的值始终在最后。

取不到的股票会在表格上方列出并提供重试；刷新失败时保留旧数据并写明时间。
