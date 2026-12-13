# Trade OS — 交易决策与风控系统 (实验性功能 · Beta)

> 面向美股主动交易者的标准化交易计划、风控审批、成交归集与复盘系统（当前处于实验性 Beta 预览阶段）。  
> 核心原则：**Every trade has a reason. Every risk has a limit. Every result improves the system.**

---

## 1. 策略：Swing V3.1（基于 PRD v1.0 的 Swing V3.0，2026-11-23 调整）

**当前实盘规则是 V3.1**：入场规则与 PRD 的 V3.0 完全相同，只改了三个退出参数——止损缓冲 0.25×ATR → **0.75×ATR**，目标 2R → **3R**，时间退出第 16 天 → **第 60 天**。依据见 [参数研究](research-2026-11-23-swing-v3-params.md)（开发集挑选、样本外确认，2026 年仍亏损）。V3.0 参数保留为 `setup_detection.V3_0_PARAMS`，可继续回测对照；每个用户的策略版本里新增 `3.1.0`，原 `3.0.0` 不改。下表中的 PRD 原值以 V3.1 为准。

产品规格以《Kolvex Trade OS PRD v1.0 / Swing Trading Strategy V3.0》为准。旧的 Trend Breakout 20D 已被替换；用户已有的旧策略版本保留不动（版本不可变），系统为每个用户追加 `SWING_V3_TREND_PULLBACK` v3.0.0，状态为 `research`。

| PRD 章节 | 规则 | 代码 | 状态 |
|---|---|---|---|
| §6 市场环境 | 进攻 / 谨慎 / 防守 / 未知；遇到存档缺失、无效或过期，读取时用 SPY / QQQ 已完成日线重算；任一基准数据不足或落后超过 1 个交易日，仍返回未知并禁止开仓 | `services/trade_os/market_regime.py` | ✅ |
| §7.2 股票池 | 固定名单 + YouTube/Reddit 热门 + ETF（见 1.2） | `services/trade_os/universe.py` | ✅ YouTube 在无 Supabase 配置的本机上取不到，生产未验证 |
| §7 扫描四层 | $10 + 2000 万成交额；EMA20>SMA50>SMA200 且收盘>SMA50；RS20>0 并排序；5 个交易日内财报拦截，财报日期未知也拦截 | `services/trade_os/scanner.py` | ✅（财报窗口按 NYSE 交易日计算） |
| §8 回调状态机 | 20 日 Pivot、回调 3–10 天 / 3–10%、触及 EMA20±ATR、跌破 SMA50 失效、确认 K 线四条件 | `services/trade_os/setup_detection.py` | ✅ |
| §9.2 计划价格 | 入场 = 信号高点 + 0.01；止损 = 回调低点 − 0.75×ATR（V3.1，PRD 原为 0.25）；目标 3R（PRD 原为 2R）；止损距离 2.5%–10% | `setup_detection.build_plan_levels` | ✅ |
| §9.3 仓位 | min(风险预算、10% 仓位、可用现金、组合剩余风险) | `services/trade_os/position_sizing.py` | ✅（现金取最新权益快照的 `cash_balance`） |
| §10 入场执行 | t+1/t+2 有效；跳空 >0.5R 取消；同一根 K 线同时触及止损与入场按不利处理 | `setup_detection.py`、`backtester.py` | ✅ |
| §11 持仓退出 | 固定 3R、第 60 天开盘时间退出（V3.1）、财报前最后一个交易日收盘离场、跳空止损按开盘价 | `backtester.py` | ◐ 仅回测；实盘持仓页尚未按此提示 |
| §12 风控 | 市场档位限额、回撤 6/8/10% 三级、周 2% / 月 5% 亏损、连亏 3 笔、重复持仓、最大持仓数、已批准未成交计划计入组合风险、标准拒绝码 | `services/trade_os/risk_engine.py`、`trade_plan_service.py` | ✅（周/月收益暂未剔除期内出入金） |
| §13 回测 | 多股票共用账户、同日信号按 RS20 排序、市场状态限额、开发/样本外/未使用三段、研究门槛、SPY 对照、后台任务 | `backtester.py`、`backtest_jobs.py`、迁移 `20261123150000_trade_os_portfolio_backtests.sql`（未执行） | ◐ 未做财报退出、分红、历史股票池 |
| §22.1 | 前端不能决定市场状态：审批接口忽略客户端传入的 regime | `api/routes/trade_os/plans.py` | ✅ |
| §23 收盘后任务 | 每个 NYSE 交易日收盘 45 分钟后：确认 SPY 已有当天日线 → 保存当日市场状态 → 用该状态跑扫描并保存；节假日、提前收盘按交易所日历；Redis 租约保证多副本只跑一次，数据未到就下个周期重试 | `services/trade_os/daily_job.py`、`trading_calendar.py`、`main.py` | ✅ 生产环境默认开启；本地用 `TRADE_OS_DAILY_JOB_ENABLED=true` 打开 |
| §6.4 / §8.7 只用完整收盘 | 盘中 Yahoo 的「今天」日线会被丢弃；过期判断按交易日（落后超过 1 个交易日 = 未知） | `trading_calendar.completed_bars`、`is_stale` | ✅ |
| §6.5 每日存档 | 市场状态和定时扫描按交易日唯一存一条，带规则版本和判断条件，不覆盖历史 | 迁移 `20261123140000_trade_os_daily_job.sql` | ◐ 迁移文件已写，**尚未在数据库执行**；执行前写入会自动退回旧字段 |
| §14 模拟交易、§16 提醒、§5 持仓/今日信号卡片 | — | — | ❌ 未开始 |

市场状态页面、手动扫描和计划审批共用服务端评估。按需重算只在进程内缓存，收盘后任务继续负责写入每日存档。若行情暂未恢复，每个进程至少间隔 60 秒再试。

验收测试：`tests/test_trade_os_swing_v3.py`（AC-01–03、05–12、15–19、21、24、26、28 与 §25.1 数值例）、`test_trade_os_scanner.py`、`test_trade_os_backtester.py`。

## 1.0 回测结论（2026-11-23，组合回测引擎 swing-v3-portfolio-1）

扫描用的 25 只股票，2017-01 → 2026-11-20，10 万美元共用账户，双边滑点各 5 bp，市场过滤开。**未达到 PRD 研究门槛**：

| 区间 | 笔数 | 胜率 | 每笔期望 | PF | 最大回撤 | 收益 |
|---|---|---|---|---|---|---|
| 全部 | 353 | 44.2% | +0.06R | 1.12 | 9.8% | +9.8% |
| 开发集 2017–2023 | 224 | 46.4% | +0.06R | 1.11 | 7.7% | +6.6% |
| 样本外 2024–2025 | 103 | 46.6% | +0.26R | 1.47 | 4.0% | +10.4% |
| 未使用数据 2026 | 26 | 15.4% | −0.76R | 0.23 | 6.6% | −6.1% |

同期 SPY 买入持有约 +206%（价格收益，不含分红）。关掉市场过滤：423 笔、+0.11R、PF 1.20、回撤 11.8%，仍不达标。出场分布：止损 127、第 16 天退出 113、止盈 74、跳空止损 38；最多的未成交原因是持仓已满（145）。结果仍偏乐观：用的是今天的股票名单（幸存者偏差），也没有财报前退出。

扩大名单后的复测见 [参数研究文档末尾](research-2026-11-23-swing-v3-params.md)：154 只名单加上账户回撤规则后每笔期望 +0.17R、PF 1.27、最大回撤 10.8%，**未达标**（25 只核心名单达标）。行业持仓上限试过，无效，没有采用。**决定（2026-11-23）：扫描页默认保持 154 只固定名单 + YouTube/Reddit 热榜，不缩回 25 只核心名单；该名单整体回测未达 PRD 门槛，扫到的信号不等于有回测背书。**回测默认已应用 PRD §12.4 的账户回撤规则。

参数研究（加入财报规则后）见 [research-2026-11-23-swing-v3-params.md](research-2026-11-23-swing-v3-params.md)：止损缓冲 0.75×ATR、最长持有 60 天、目标 3R 的组合在开发集和样本外都达标（全部 +0.30R / PF 1.50 / 回撤 5.1%），2026 年仍亏损（14 笔，−0.36R）。**已于 2026-11-23 采用为 V3.1。**

## 1.2 扫描股票池

每次扫描 = 固定名单 + 当天的热门榜，去重后每只股票保留所有来源标签（`services/trade_os/universe.py`）：

| 来源 | 内容 | 变化 |
|---|---|---|
| 核心 | 25 只大型成长股 | 固定 |
| 行业 | 金融、医疗、消费、工业、能源、原材料、公用事业、地产、通信、其他科技、汽车，共 94 只 | 固定 |
| ETF | 35 只非杠杆、非反向 ETF（大盘、11 个行业、主题、黄金、债券、海外） | 固定 |
| YouTube 热议 | 最近 7 天至少 2 个 KOL 频道提到的股票，最多 30 只（读 `youtube_stock_opinions`） | 每天 |
| Reddit 热榜 | Reddit 提及排名前 30（`reddit_opinions` / ApeWisdom） | 每天 |

- 总数上限 220，固定名单不会被挤掉；热门榜取不到时只跳过这一项，页面会提示「YouTube 热议获取失败，本次没有包含」，不会用别的数据顶替。
- 热门榜来自 cashtag 抓取，会混进 `ALL`、`IT`、`YOU` 这类英文词，已用词表剔除；杠杆和反向产品（TQQQ、SOXL、TSLL 等）直接剔除，名单外的新产品在出信号时按 Yahoo 的产品类型和名称再检查一次，杠杆的标成「被拦截」。
- ETF 不查财报；个股查不到财报日期仍然拦截。
- 热门榜里的股票和其他股票走同一套筛选：流动性、趋势、相对强度不合格就显示「未通过筛选」，不会因为热门而放行。
- **回测只用固定名单**，热门榜不回测（前视偏差，且没有历史榜单存档）。所以 YouTube/Reddit 来源的信号没有回测依据，只是额外的候选，是否值得交易靠这套规则本身判断。
- 手动输入股票代码的扫描只扫你输入的，不含热门榜。

## 1.3 扫描逻辑（默认 + 自定义）

扫描的代码路径只有一条（四层筛选 + 回调状态机）；「扫描逻辑」是它使用的一组数值。

- **默认逻辑**：内置的 Swing V3.1，数值就是上面表格里的，只读，不能编辑或删除。每个交易日收盘后的定时扫描只跑它，结果所有人共用。
- **自定义逻辑**：在「今天」页今日信号右上角「管理逻辑」里新建、复制、编辑、删除；下拉框选中哪个，「运行扫描」就用哪个。选择只记在本机浏览器；选中的逻辑被删除后自动回到默认。
- **可改的数值**（`services/trade_os/scanner_params.py` 的 `PARAM_SPEC`，含默认值和允许范围）：最低股价、20 日均成交额、20 日相对 SPY 下限、新高回看天数、回调天数 / 幅度上下限、回踩 EMA20 的 ATR 倍数、止损 ATR 缓冲、目标 R、止损距离上下限、入场有效天数、跳空作废 R、财报回避交易日、最长持有天数。超出范围或下限大于上限直接报错（指明哪个字段），不会自动改成别的值。
- **存储**：复用 `strategy_versions` 表，不需要新迁移。自定义逻辑的 `strategy_key` 是 `CUSTOM_<12位>`；**编辑 = 插入下一个版本**（1、2、3…），旧版本不动，所以用旧版本建的交易计划仍指向当时的数值；**删除 = 所有版本标为 `retired`**，交易计划的关联保留，策略列表不再显示。
- **扫描结果**：自定义逻辑的结果存进 `trade_os_scanner_runs`，`strategy_code` 为 `CUSTOM:<key>`、带 `user_id`；`GET /scanner/latest?logic=<key>` 只返回本人的结果（需要登录）。默认逻辑的 `/scanner/latest` 仍不需要登录。
- **接口**：`GET /scanner/logics`、`GET /scanner/logics/spec`、`POST /scanner/logics`、`PUT /scanner/logics/{key}`、`DELETE /scanner/logics/{key}`；`POST /scanner/run` 的 `logic` 字段选逻辑（默认 `"default"`）。
- **注意**：自定义逻辑没有经过回测，扫出的信号不代表有回测背书；回测接口目前仍只跑默认逻辑。测试：`tests/test_trade_os_scanner_logics.py`。

## 1.1 怎么用（Web 三个页面）

| 页面 | 路由 | 回答的问题 | 内容 |
|---|---|---|---|
| 今天 | `/dashboard/trade-os` | 今天能不能开仓？哪些股票有信号？手上有多少风险？ | 大字结论（可开 / 不开及原因）+ 可展开的 SPY/QQQ 明细；今日信号（每个带「生成计划」）；持仓与风险 |
| 交易 | `/dashboard/trade-os/trades` | 这笔怎么做？做得怎么样？ | 计划（新建、审批、列表）/ 复盘 / 统计 三个视图 |
| 策略 | `/dashboard/trade-os/strategies` | 这套规则过去有没有用？ | Swing V3.0 回测与策略版本 |

交易计划在窄屏按笔分行，直接显示状态、创建日期、入场／止损／目标价、股数、计划风险与盈亏比，审批和取消操作位于各自的计划下方。宽屏使用表格。创建日期以美国东部时间显示。

审批结果弹窗直接显示本次提交的股数、单笔风险和对应上限，未通过的校验及警告默认可见。已通过的校验、规则版本和完整审计指纹可展开查看。

账户与 CSV 导入在右上角齿轮（`/dashboard/trade-os/settings`）。选中的账户在三个页面间共用（只记在本机浏览器）。旧路由 `market`、`scanner`、`risk` 跳到「今天」，`plans`、`journal`、`analytics` 跳到「交易」（`plans?symbol=…` 的参数会保留）。

### Mac Catalyst 与原生 App（2026-12-12）

桌面侧栏和窄屏菜单均可打开 `/trade-os`。沿用上述 Web 页面和旧链接，按登录用户在本机记住所选交易账户。今天页读取市场条件、账户风控、敞口、回撤和扫描结果。账户状态未知时不显示「可以开新多仓」。只有信号确认和等待入场的股票提供「生成计划」，价格直接取扫描结果。

交易页支持按状态筛选，点击股票代码可查看计划和最近一次审批。新建表单不预填示例价格、股数或理由。按账户初始权益试算后可手动填入股数，缺少初始权益时不试算。创建草稿后单独请求审批，审批失败时先查看列表中的草稿。服务端负责最终判断。原生端还支持成交复盘、交易统计、单股回测、策略版本查看、新建账户、权益快照、Robinhood CSV 文件选择与确认导入、导入历史及对账问题查看。

扫描结果支持全部来源、YouTube、Reddit、ETF 和个股。个股排除带 ETF 标签的候选。信号、观察、全部的计数随来源变化，不受搜索词影响。默认按相对 SPY 降序排列，可点股票、状态、相对 SPY 或回调切换排序，再点反向。缺值始终排在末尾。原生端直接展示未入选或被拦截的原因，未知原因码保留原文。存在入场价时展示入场、止损与目标价，按接口返回值补充止损距离及适用的下次财报日期。

仍需移植自定义扫描逻辑管理、组合回测与资金曲线等细节。未用真实账户验证导入或审批。

## 2. 路由与接口

### Web 路由
- 今天：`/dashboard/trade-os`
- 交易：`/dashboard/trade-os/trades`
- 策略：`/dashboard/trade-os/strategies`
- 账户与导入：`/dashboard/trade-os/settings`

### 后端 API 前缀
`/api/v1/trade-os/*`
- `GET/POST /accounts`：账户管理
- `POST /imports/robinhood-csv/{accountId}`：Robinhood CSV 流水导入与对账
- `GET/POST /equity/{accountId}/snapshots`：权益快照与历史
- `GET/POST /executions/{accountId}`：成交流水与手工录入
- `GET /executions/{accountId}/trade-groups`：FIFO 往返归集交易组
- `GET/POST /strategies`：策略版本管理与只读快照
- `GET/POST /plans`：交易计划管理
- `POST /plans/{id}/approve`：服务端开仓前风控审批
- `GET /portfolio/risk-summary/{accountId}`：实时持仓风险与主题敞口
- `GET /market/regime`, `POST /market/evaluate`：SPY/QQQ 宏观状态与开仓权限
- `GET/POST /scanner/*`：机会扫描与候选标的生成；`/scanner/logics*` 管理自定义扫描逻辑（见 §1.3）
- `POST /backtests/run`：历史全真事件驱动策略回测
- `GET /journal/{accountId}`, `POST /journal/review`：交易日志、违纪标记与 AI 复盘
- `GET /analytics/{accountId}`：期望收益 R、盈亏比与纪律覆盖率统计

---

## 3. 数据库表设计
- `kolvex-backend-py/supabase/migrations/20261122121500_trade_os_foundation.sql`
- `kolvex-backend-py/supabase/migrations/20261122123000_trade_os_risk_mvp.sql`
- `kolvex-backend-py/supabase/migrations/20261122130000_trade_os_market_and_scanner.sql`
- `kolvex-backend-py/supabase/migrations/20261122133000_trade_os_phase3.sql`
- `kolvex-backend-py/supabase/migrations/20261123150000_trade_os_rls_hardening.sql`：收紧 RLS（客户端不能再写市场状态 / 扫描 / 回测 / 复盘表；回测和复盘只能读自己的）。所有写入走后端 service role。

**接口鉴权（2026-11-23 修复）**：`/journal/*`、`/analytics/{account_id}` 原本没有登录校验，任何人凭账户 id 就能读交易和盈亏、写复盘。现在需要登录，并校验账户 / 交易组属于本人（`app/api/routes/trade_os/ownership.py`），不属于本人返回 404。`POST /market/evaluate`、`POST /scanner/run` 需要登录。`POST /backtests/run` 仍未加登录（只读行情、不读用户数据，但会消耗计算）。

核心表结构：
- `trading_accounts`：交易账户主表
- `equity_snapshots`：带时间戳与数据质量的净资产快照
- `cash_flows`：出入金、股息、利息流水
- `import_batches`：文件导入批次与去重统计
- `executions`：带唯一指纹的原始成交记录
- `trade_groups`：通过 FIFO 归集的往返交易（成本均价、已实现净盈亏）
- `reconciliation_issues`：超卖、缺失开仓成本等对账异常
- `trade_os_strategies`：策略定义与版本快照
- `trade_plans`：交易计划与不可篡改参数
- `risk_assessments`：风控审批审计记录与输入哈希
- `risk_configs`：账户级风控参数配置
- `account_risk_states`：账户风险分级与熔断状态
- `trade_os_market_regimes`：SPY/QQQ 宏观市场风险环境历史
- `trade_os_scanner_runs`：机会扫描历史与候选标的快照
- `trade_os_backtest_runs`：策略回测运行记录与资金曲线
- `trade_os_journal_reviews`：交易日志复盘评分、失误标签与 AI 分析
- `trade_os_audit_logs`：关键动作审计日志

---

## 4. 跨端移植状态
- **Web 端**：已实现 Phase 0（账户设置、CSV 导入、FIFO 归集查看）。
- **App 端**：MVP 暂不涉及，记录在 `kolvex-mobile/MIGRATION.md`。
