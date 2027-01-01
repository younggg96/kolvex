# 功能总表与功能要求

> 所有用户可见功能在 Web、App、后端的位置，以及对应的文档。
> **功能是否启用以 `kolvex-frontend-web-nextjs/lib/productFeatures.ts` 为准**；App 的移植细节和验证等级以 `kolvex-mobile/MIGRATION.md` 为准。
> 产品定位与用户画像见 `kolvex-frontend-web-nextjs/PRODUCT.md`。最后核对：2026-11-16。

## 1. 产品原则（所有功能都要遵守）

1. **观点记录就是产品**：谁、在哪天、对哪只股票、说了什么、多强。
2. **永远可追溯**：每条观点链接到原视频 / 原帖和博主；AI 结论附来源。
3. **结合用户自己的持仓**，而不是孤立地展示观点。
4. **平静、快速，不花哨**：用户经常深夜查看，要能快速扫读，不需要娱乐性。
5. **中文优先**：文案、信息密度、字体都要适合中文阅读；英文界面同时可用。
6. **只提供信息，不替用户做决定**：不要求用户写自己的观点、目标价或止损；不展示观点的数字分数，强度用文字描述。
7. **不编造**：不造博主、观点、收益率、用户数或推荐语；缺失的数据就是缺失。

## 2. 功能总表

App 列：✅ 已移植 · ◐ 部分移植（差异见 MIGRATION.md）· — 不提供。

### 行情与个股（`home`）

| 功能 | Web 入口 | App 入口 | 后端（`app/api/routes/`） | 文档 | App |
| --- | --- | --- | --- | --- | --- |
| 行情总览、指数 / 板块 / 跨资产（股票、ETF 分时图含可用的盘前、盘后及已授权的 BOATS 夜盘（实时历史请求被拒时尝试延迟 15 分钟的 K 线），1 天小走势图只画当前交易日并淡化扩展时段，指数卡片在非计算时段显示跟踪 ETF 的扩展时段走势，指数 ETF 单独显示，各走势分组可打开「对比」全屏图（仅 Web：最高 / 最低 / 相差结论、按涨跌幅排名的读数栏、点选突出单条线，1年和 YTD 按周画线），板块 / 投资风格卡片点开看基金前十大权重股，个股涨跌与页面所选时间范围一致（仅 Web），Yahoo K 线限流后暂停请求 60 秒） | `/dashboard` | `(tabs)/index`、`/markets` | `market_data.py` | [decision-workspace.md](../decision-workspace.md) | ✅ |
| CNN 恐慌与贪婪指数（Web 在「市场情绪」标签，市场概览只有一行摘要；本机脚本在 Aside 浏览器里每小时自动同步，管理员 CSV 导入用于补数） | `/dashboard`、`/dashboard/admin?tab=fear-greed` | `(tabs)/index` 市场概览 | `fear_greed.py` | [fear-greed.md](../fear-greed.md) | ✅（只读卡片，走势图可横向拖动查看，2026-12-29；管理后台仅 Web） |
| 市场速览（市场概览指数卡片下方，走势 / 热力图 / 情绪 / CTA / 宏观 / 利率 / 日历 / 预测各一张卡，每张一个小图形配关键数字：板块涨跌柱、市值前十热力块与涨跌家数、恐慌贪婪刻度加站上 200 日线比例和 52 周新高 / 新低、CTA 仓位曲线、宏观一年走势、利率概率柱、七天事件、预测概率条；「更多」跳到对应标签；2026-12-29，仅 Web；2026-12-30 并入原「今日读数」一行，重复的数只保留在卡片里） | `/dashboard` | — | 复用各标签的接口 | 本行 | 待移植 |
| 美股热力图（市值 ≥ 100 亿美元的美股按 Yahoo 行业分组，面积按市值平方根、颜色按 1天 / 1周 / 1月 / 3月 / YTD / 1年 涨跌幅；可放大单个行业，点方块进入个股；Web 可切换为 31 个主题，含小市值股票，打开主题可看近 30 天博主对成分股的观点，另有按平均涨跌的主题排行（带更长区间的名次对比），个股页显示所属主题和当天名次，登录后标出持仓和自选（2026-12-31），主题、排行、所属主题和标记 App 未移植） | `/dashboard?tab=heatmap` | 探索页「市场热力图」预览、`/heatmap`、`/heatmap/[industry]` | `market_data.py`（`/market/heatmap`）、`youtube_opinions.py`（`/youtube-opinions/themes/{key}`） | [market-heatmap.md](../market-heatmap.md) | ✅ |
| 股票观察（今日异动 / 放量活跃 / 博主热议 / 常看美股 / 自选股 / 我的持仓；Web 首页右侧栏为市场风险指标、KOL 指标（X / 小红书 当日情绪切换）、博主新动态，前两张卡只留一个大数字加一句文字结论（2026-12-29），原右侧「自选股」卡已并入股票观察「自选股」tab；Web 报价原位刷新，超出当前行数的候选每 60 秒检查，手动应用新排名；页头可打开搜索页和榜单筛选弹窗） | `/dashboard` | 首页 | `market_data.py`（`/market/discovery`） | [stock-discovery.md](../stock-discovery.md) | ◐（App 已有「自选股」「我的持仓」tab 和手动应用排名（2026-12-21）；Mac 宽屏已接入市场风险 / KOL 指标卡） |
| 宏观指标（含「美元、石油与黄金」行情卡片（「对比」全屏图默认加入标普 500）、「债券与比特币」，2026-12-29 从市场走势 / 市场风险页移来，仅 Web）+ CME FedWatch「利率走势」（Web 在独立的「利率走势」tab：美联储大楼图示的下次决议（三根石柱 = 降息 / 维持 / 加息概率）、下次会议概率 + 未来各次会议利率路径折线图与概率表，手机宽度下概率表改为按会议展开的列表，后端每 15 分钟自动采集） | `/dashboard?tab=macro`、`/dashboard?tab=rates` | `/macro` | `economic_indicators.py`（含 `/market/fedwatch`）、`market_observations.py` | `kolvex-backend-py/docs/macro-data.md` | ◐（FedWatch 已移植：点选会议查看利率，代替悬停提示） |
| Polymarket 科技股预测事件（公司 Logo、股票筛选、隐含概率和 24 小时成交量；后台每 15 分钟自动采集） | `/dashboard?tab=predictions`「市场预测」 | `/macro`（默认收起） | `polymarket_tech.py`（`/market/polymarket-tech`） | [采集范围与概率口径](../polymarket-tech.md) | ✅ |
| 重大事件日历（Web 另有「财报」视图：未来四周自动财报日程，可筛持仓和自选、博主谈过，2027-01-01，App 未移植） | `/dashboard?tab=calendar` | `/calendar` | `market_events.py`、`market_data.py`（earnings-calendar） | [market-events.md](../market-events.md) | ◐ |
| 个股工作台（概览、财报、盈利、指标趋势、同行、持股、分析师、简介；Web 新闻页另列 SEC 公司公告，页头可用自己的模型查「为什么涨跌」，2027-01-01，App 未移植） | `/dashboard/market/[ticker]?tab=…` | `/stock/[symbol]?tab=…` | `market_data.py`、`free_research.py` | [decision-workspace.md](../decision-workspace.md) | ◐ |
| 技术图表、画线、AI 技术分析（Web 已存结论和条件计划可按需翻译；Web 图表使用不透明主题底色；高级图表有覆盖可见价格范围的横向网格、十字线、1分钟至月线 9 种周期（选不兼容的周期自动切换区间）、MA 5–250 / EMA 5–200 / VWAP / 布林线 / KDJ / MACD / RSI 指标（图例在绘图区上方，避免挡住画线标签）、默认拖动平移、⚙ 图表设置：缩放锚点、十字线吸附、盘前、盘后、夜盘与时段高亮、K 线颜色；独立「看盘」页 `/dashboard/chart?symbol=`（侧栏「盯盘」分组，行情与自选股之间；整页高级图表，自选面板切换股票，记住上次股票，支持占满显示器的浏览器全屏，保留看盘面板，浏览器拒绝时提示）；图上标出财报日和分析师评级上调 / 下调（2026-12-31，仅 Web，接口 `/market/chart-events/{symbol}`）；点击博主观点标记可固定观点卡片，并进入该博主对这只股票的那条观点（2026-12-31，仅 Web）；AI 画线不能移动，可以选中删除，删除只影响自己并随账号同步（2026-12-31，Web 与 App）；高级图表支持 K 线回放（在图表或时间轴选起点、逐根前后、拖动定位、1×／2×／4× 播放、退出恢复实时图表）；桌面端右侧看盘面板：自选（TradingView 式紧凑表：最新价 / 涨跌 / 涨跌幅，顶部「我的持仓」分组（持有的股票，不含期权），按行业分组可折叠，列头排序，底部固定当前股票详情；实时 BOATS 无权限时显示夜盘成交；点选切换图表股票）、AI 分析、新闻、财报，可显示 / 隐藏 / 排序 / 折叠；手机端改为并入底部导航浮动栏（在导航标签上方，随导航一起移动）的面板：自选 / AI / 新闻 / 财报 四个标签（看盘页手机端不再有顶部「AI 图表操作」按钮），点开展开，选股后自动收起） | 个股 `?tab=technical`、`/dashboard/chart?symbol=` | `/technical/[symbol]`、`/chart?symbol=`（Mac 侧栏看盘，布局、图表设置、盘前盘后高亮和自选详情与 Web 一致，主副图同步平移，支持悬停十字线、滚轮与坐标轴缩放、键盘操作和显示器全屏；窄窗面板抽屉待补） | `chart_drawings.py`、`market_data.py`（ai-technical、chart-jobs） | [technical-analysis-focus.md](../technical-analysis-focus.md) | ◐ |
| 估值（PE 区间、情景模拟、公司估值计算器，另有免费公开计算器：选股票后自动带出每股收益和现价，列出各档 PE / PEG 对应的每股价值和与现价的差距） | 公开 `/valuation`、个股 `?tab=valuation` | 个股 `valuation` tab | `valuation.py` | [stock-valuation/PRD.md](../stock-valuation/PRD.md)、[README.md](../stock-valuation/README.md) | ◐ |
| 财报前后对照（按明确发布日期比较历史 EPS、前后博主观点与已完成的收盘价；Web 另列最近 12 次财报后的涨跌和平均波动，临近下次财报时并列期权价格反映的波动，2026-12-31，App 未移植） | 个股 `?tab=earnings` | `/stock/[symbol]?tab=earnings`（可用 `earningsReport` 指定日期） | `market_data.py`、`youtube_opinions.py` | [decision-workspace.md](../decision-workspace.md#财报前后对照) | ◐ |
| 期权链 | 个股 `?tab=options` | 个股 `options` tab | `options.py` | `PRODUCT.md` | ✅ |
| AI 基本面分析 | 个股概览 | 个股 `summary` tab | `market_data.py`（ai-fundamentals） | — | ✅ |
| Kronos 预测（实验） | 技术分析 | `/technical/[symbol]` | `forecast.py` | — | ◐ |
| 报价刷新与时效 | 全站 | 全站 | `market_data.py` | [market-data-freshness-20261104.md](../market-data-freshness-20261104.md)、[frontend-data-cache.md](../frontend-data-cache.md) | ✅ |
| 搜索 / 探索（Web 未输入时展示热议股票、发现创作者、超级投资者、国会议员交易、期权异动（最近一轮按净权利金）、动态、最新研究、新闻、日报；输入时联想股票（博主覆盖的股票优先，再按代码或公司名查全部上市公司，`/market/search`）、创作者、AI 研究、超级投资者、国会议员交易（按议员姓名和股票代码，需登录）、期权异动、动态（期权异动和动态也匹配搜到的前 3 只股票，如搜「nvidia」带出 NVDA），可按「资金动向」「动态」筛选） | `/dashboard/search` | `(tabs)/search` | `market_data.py`（`/market/search`）、`free_research.py`、`congress_trades.py`、`options_activity.py`、`person_updates.py` | [stock-discovery.md](../stock-discovery.md) | ◐（App 2026-12-13 起搜索也含超级投资者、期权异动、动态，并匹配前 3 只股票；差异见 MIGRATION.md） |

### 观点与内容

| 功能 | ID | Web 入口 | App 入口 | 后端 | 文档 | App |
| --- | --- | --- | --- | --- | --- | --- |
| YouTube 博主观点、博主 / 股票目录（Web 博主大头像栏标记近 24 小时新视频，可切换为完整列表，英文界面自动翻译中文观点；管理后台「YouTube 观点」可删除单个博主及其全部视频、观点和画像，不可恢复） | `youtubeOpinions` | `/dashboard/youtube-opinions` | `(tabs)/opinions`、`/creators`、`/creator/youtube/[id]` | `youtube_opinions.py` | [youtube-channel-profiles.md](../youtube-channel-profiles.md)、[内容翻译](../content-translation.md) | ◐ |
| X 博主内容与翻译（本机 Aside 浏览器每 2 小时采集入库，启动连接失败时最多重试一次，逐帖生成 DeepSeek 摘要并标注股票低相关，Web 展示已归档的原帖媒体，优先读取后台中文译文；采集名单（支持批量添加、逐个停止抓取、删除博主及其推文；采集时自动补全博主空缺的头像、名称和简介）和每轮上限在管理员 → X 内容里管理，需迁移 `20261126120000_x_crawler_settings.sql` 和 `20261127120000_x_crawl_sources_deleted.sql`；头像栏与「动态」一致，带昨日至今新推文角标，有新推文的博主按最新时间排在前面；App 2026-12-20 起 X 头像栏同样显示） | `youtubeOpinions` | `/dashboard/x-opinions` | `opinions` 的 X tab、`/creator/x/[id]` | `x_content.py` | [x-content.md](../x-content.md)、[内容翻译](../content-translation.md) | ◐（原帖图片和视频封面 2026-12-27 已移植，视频不在 App 内播放；预译文 2026-12-28 已接入，缺少预译文时不自动翻译） |
| Reddit 热度榜（含 30 日相对趋势，App 未跟进趋势） | `youtubeOpinions` | `/dashboard/reddit-opinions` | `opinions` 的 Reddit tab | `reddit_opinions.py` | `PRODUCT.md` | ✅ |
| X 每日情绪（跟踪账号当天整天的股票相关推文，X 采集入库后由 DeepSeek 自动标五档情绪、归纳话题；页面与小红书日报共用：情绪分布、走势对照 SPY / QQQ、话题及出处推文、传言；无评论摘录，无管理员导入；管理后台「X 内容」页签显示最近 7 天是否已生成，可手动生成缺失日期） | `youtubeOpinions` | `/dashboard/x-opinions/sentiment`（X 博主观点页「推文 / 每日情绪」切换） | `(tabs)/opinions` X 段「推文 / 每日情绪」切换（2026-12-09） | `x_sentiment.py`（需迁移 `20261128090000_x_daily_sentiment.sql`） | [x-sentiment.md](../x-sentiment.md) | ◐（只读，2026-12-09；手动补生成留在 Web 管理后台） |
| 小红书每日情绪（每天一份，本机 Aside 浏览器自动采集 + DeepSeek 归纳，管理员导入作为备用并优先：五档情绪分布、走势图并对照 SPY / QQQ 当日涨跌、讨论话题及出处帖子、传言；近 7 天「看好的股票」排行（按看多作者数，附出处帖子，2026-12-29，仅 Web）；不提供帖子 feed；英文界面显示 RedNote） | `youtubeOpinions` | `/dashboard/xhs-sentiment`、`/dashboard/admin?tab=xhs` | `(tabs)/opinions`「小红书」段（桌面宽窗口可从侧栏打开；只读，导入留在 Web） | `xhs_sentiment.py`（需迁移 `20261121040000_xhs_daily_sentiment.sql`、`20261229090000_xhs_stock_views.sql`） | [xhs-sentiment.md](../xhs-sentiment.md) | ◐（只读，2026-12-09；管理员导入留在 Web；「看好的股票」待移植） |
| 观点事后表现（发布后 5 / 20 个交易日股价，对比 SPY；只陈述事实，不判对错） | `youtubeOpinions` | 股票页和博主 × 股票页的观点卡片（含「其他博主的看法」） | `/creator/youtube/[id]?ticker=` 的观点卡片（含「其他博主的看法」） | `youtube_opinions.py`（`/stocks/{ticker}/outcomes`） | [opinion-backtest.md](../opinion-backtest.md) | ✅（ⓘ 里的「回看」链接 2026-12-24 补齐） |
| 博主画像（YouTube 博主观点的 AI 蒸馏：一句话概括、风格、持有周期、判断依据、常聊主题、常提风险、观点转向，每条结论可展开到出处视频；另有代码统计的时间跨度、视频数、股票数和观点周期分布；读者在有画像时才看到，管理员在博主页点「生成画像 / 重新生成画像」，后台调用一次 DeepSeek，显示「之后新增 N 条观点未纳入」） | `youtubeOpinions` | 博主页（`/dashboard/youtube-opinions?tab=creators&creator=<id>`）「博主画像」卡片 | `/creator/youtube/[id]`（未选股票时）「博主画像」卡片 | `youtube_opinions.py`（`/creators/{id}/distillation` GET / POST）、`creator_distill.py`（需迁移 `20261204090000_youtube_creator_distillations.sql`） | [creator-distillation.md](../creator-distillation.md) | ◐（只读；生成画像仅 Web 管理员） |
| 话题观点（YouTube 自动导入时一并抽取个股以外的观点：宏观、利率、资金、行业、策略、风险、事件；固定话题词表，每条附字幕原文并由后端核对，核对不过或字段非法的丢弃并计数；同一视频重新导入整体替换；删除博主连带删除；手动 JSON 导入不含；暂无读者页面，管理后台「自动导入」运行结果显示每个视频的话题观点条数） | `youtubeOpinions` | 管理后台「YouTube 导入」运行结果（仅条数） | — | `youtube_auto_import.py`、`youtube_topic_views.py`、管理员 `GET /admin/youtube-auto-import/topic-views`（需迁移 `20261221090000_youtube_topic_views.sql`） | [topic-views.md](../topic-views.md) | —（尚无用户界面） |
| 话题热度榜（最近 1 / 7 / 30 天谈到各话题的不同博主数，至少 2 位才上榜、最多 10 个，与上一同长时段比较（+N 位 / −N 位 / 持平 / 新上榜）；每位博主按最新一条计入利好 / 利空 / 中性 / 分歧；展开看各博主最新观点、字幕原文和原视频；美联储政策、美债收益率、通胀、就业、经济增长展开后另显示对应的 CME FedWatch 或宏观指标一行，可跳到宏观指标；页脚注明统计范围和话题数据起始日；不调用模型） | `youtubeOpinions` | `/dashboard/youtube-opinions/topics`（观点页切换器「话题」，`?window=1d|30d`） | `opinion-topics`（YouTube 观点「按股票 / 按博主 / 话题 / 回看」切换，`?window=1d|30d`；2026-12-21） | `youtube_opinions.py`（`/topics/trending`、`/topics/{topic_key}/views`，公开、缓存 60 秒）、`youtube_topic_views.py`（需迁移 `20261221100000_youtube_topic_views_published_idx.sql`） | [topic-trending.md](../topic-trending.md)、[topic-market-data.md](../topic-market-data.md) | ✅ |
| 观点回看（全部看多 / 看空观点之后股价相对 SPY 的整体表现，可点进具体观点；「单个博主」先列全部博主，选中后按股票看这位博主说过的每只股票、说完至今涨跌以及与观点方向是否一致；「博主排行」按 5 / 20 个交易日的方向命中率排序，另有 Web 公开 7 / 30 / 90 日榜，可查看命中、反向、持平的逐条观点；博主主页的个人卡片有样本和跨度门槛） | `youtubeOpinions` | 博主观点「回看」（`/dashboard/youtube-opinions/review`）；博主主页侧栏 | `/opinion-review`（YouTube 区「回看」，2026-12-09：全部观点、博主排行、单个博主三个视图；博主主页卡片同日补齐） | `youtube_opinions.py`（`/review`、`/review/opinions`、`/review/creators`、`/review/creators/{id}`、`/creators/{id}/review`） | [opinion-backtest.md](../opinion-backtest.md) | ✅（2026-12-09：全部观点、博主排行、单个博主；Web 公开排行榜仍只在 Web） |
| 博主分享（图片 / 社交平台） | `youtubeOpinions` | 博主页、`/share/creators/[channelId]` | 博主页 | — | — | ◐ |
| 内容分享（AI 回答整条或选段、单条博主观点、同一视频内任选多条观点生成分享图和文案、X 动态、人物动态、期权异动候选、已发布 AI 研究、整期日报（复制文案为全文）；链接与对应社交预览 / 摘要文案 / 含头像和 Logo 的 4:5 分享图（两种图片跟随主题）（人物头像跟随时间线） / 紧凑社交平台入口，可随时停止分享；期权分享需登录查看） | 跟随所在功能 | 各卡片「分享」、视频标题行右侧分享图标（含视频概括）、`/share/[id]`、设置「我的分享」 | 博主观点卡片、股票页观点、X 动态、人物动态的分享图标（2026-12-10）；AI 回答（整条或选段，先预览再创建）、视频观点多选分享（含视频概括）、期权异动候选、已发布 AI 研究、日报（2026-12-11）；设置 → 偏好设置 →「我的分享」（2026-12-11） | `content_shares.py`（需迁移 `20261120090000_content_shares.sql`、`20261129090000_content_shares_brief.sql`） | [content-sharing.md](../content-sharing.md) | ✅ |
| 观点更新 | `journal` | `/dashboard/journal` | `/updates` | `youtube_opinions.py` | `PRODUCT.md`「Reader Experience」 | ✅ |
| 早晚报（Web 优先显示对应语言版本，缺版时标明并显示完整原版；正文后附「博主怎么看」：这一期发布前 24 小时博主谈得最多的话题（最多 3 个）和股票（最多 5 只，至少 2 位博主），按界面语言显示，不调用模型） | `briefs` | `/dashboard/briefs`、`/dashboard/briefs/[id]` | `(more)/briefs`、`brief/[id]` | `briefs.py` | [daily-briefs.md](../daily-briefs.md)、[brief-creator-views.md](../brief-creator-views.md)、[prompts/daily-brief-generator.md](../prompts/daily-brief-generator.md) | ✅ |
| 新闻终端（Web 优先读取后台中文译文） | `news` | `/dashboard/news` | `(more)/news` | `news_feed.py` | [news-feed.md](../news-feed.md)、[内容翻译](../content-translation.md) | ✅ |

### AI

| 功能 | ID | Web 入口 | App 入口 | 后端 | 文档 | App |
| --- | --- | --- | --- | --- | --- | --- |
| AI 聊天（可比数据优先配图，Web 和 App 还为历史和新回答中的指数、提及次数、情绪占比及财报对比自动配图；十个子 Agent：问答、深度研究、持仓、博主观点、财报、宏观、资金动向、估值、市场热度、模拟交易复盘；按意图自动路由；宏观 Agent 可读 CME FedWatch 降息概率、美联储官员动态和市场风险监控（VIX 压力评分与阶段，只讲波动风险不讲方向），市场热度 Agent 可读 X / 小红书每日情绪、恐慌与贪婪指数和 Polymarket，两者都可读行情页的市场走势排名（板块 / 风格 / 跨资产，含垃圾债利差）、市场宽度、Put/Call、AAII 和 CTA 模型仓位，市场热度 Agent 另可读热力图的涨跌家数与行业涨跌、ETF 前十大持仓（2026-12-30），博主 Agent 可读 X 博主推文，财报 Agent 可读分析师一致预期、SEC 8-K / 6-K、公司官网 IR（开启 Web 时）及文字 PDF，按季末日期核对 Yahoo 最新季报，深度研究可引用研究报告库和看盘页已存的 AI 技术分析；跨对话记住用户明确说过的回答偏好） | `chat` | `/dashboard/chat`（桌面侧栏顶部主入口，手机网页底栏首项，触屏输入框聚焦前后均为 16px，避免 iOS 自动放大） | `(tabs)/chat`、`/chat/[id]` | `chat/` | `kolvex-backend-py/app/agent/README.md`、[model-catalog.md](../model-catalog.md)、[free-llm-allowance.md](../free-llm-allowance.md)（没有自己 key 时用 `deepseek-flash`，每人每周 ¥1；App 2026-12-09 起模型面板同样显示免费标记、本周用量和额度用完提示，每条回答显示 token 数；需迁移 `20261121050000_free_llm_usage_events.sql`、`20261121050500_free_llm_week_usage.sql`、`20261121051000_chat_token_usage.sql`；用户只看到 token 数和已用百分比，不显示金额）、回答来源（回答下方常驻「N 个来源」按钮打开来源面板，列出本轮工具返回的链接：`web_search` 按搜索词分组，快讯、博主视频、X 帖子、宏观数据、市场日历、FedWatch、恐慌与贪婪指数、社交媒体情绪按类别分组；本轮没有带链接的工具结果时不显示；App 2026-12-12 起按工具和搜索词分组，展开可查看来源摘要及链接；需迁移 `20261121052000_chat_web_sources.sql`，未迁移时回答照常保存、只是不带来源）、相关问题（最新一条回答下方列出 3～5 个可直接点选的追问，点了就作为下一条消息发出；由回答模型在同一次调用末尾写 `<follow_ups>` 块，后端从流里剥掉，不额外调用模型；见 agent README 第 8 节；App 2026-11-30 起同样显示；需迁移 `20261123090000_chat_follow_ups.sql`，未迁移时只在当前页面显示、刷新后消失）、[opinion-backtest.md](../opinion-backtest.md)（博主观点后股价工具）；记忆见 README 第 7 节（需迁移 `20261115000000_chat_memory.sql`；查看 / 清除入口在两端设置的偏好设置页） | ✅ |
| 研究工作区（聊天按问题选择专项研究员，自动创建或复用工作区并启动一轮研究；专项结果、进度和综合结论保存在工作区；全局历史只列普通对话；Web、Mac 和 App 的偏好设置可选自动 / 先询问我 / 关闭和 2～4 人上限；手动发起可在五位工作区研究员之外加估值、财报、资金动向、宏观、市场热度，每轮最多 5 位） | `chat` | `/dashboard/workspaces` | `(more)/workspaces` | `research_workspaces.py`、`chat/` | [聊天和团队研究](../../kolvex-backend-py/app/agent/README.md) · 迁移 `20261117011931_chat_team_research.sql`、`20261120213000_team_research_answer_check.sql`（研究员笔记和综合结论的数字核对） | ✅（Mac 和 App 支持聊天发起、专属 Agent 面板、手动选择专项研究员及数字核对） |
| AI 研究报告库、阅读（可选[每日热门股研究](../public-reading.md#scheduled-public-stock-research)，美东 19 点后按 YouTube、Reddit、X、讨论增速及财报选 1 只，优先轮换近 7 天未发布过的标的，完成后自动发布至 /research，默认关闭。Web 列表支持按需翻译已存技术结论和条件计划；报告正文显示存好的整篇中文译文，没有时读者可用自己的模型翻译一次、保存后所有人可见，Web 和 App 一致） | `tradingAnalysis` | `/dashboard/ai-research` | `(more)/research`、`/report/[id]` | `trading_analysis/` | [内容翻译](../content-translation.md) | ✅ |
| 研究任务生成（仅管理员） | `tradingAnalysis` | `/dashboard/ai-research?view=authoring` | `/research-task/[id]` | `trading_analysis/` | — | ◐（轮询代替 SSE） |
| 研究更新对比（同一工作区两轮的立场、原结论、已校验的数字变化和新增出处） | `chat` | 工作区「对比研究轮次」 | `(more)/workspace/[id]` | `research_workspaces.py`（读取已存轮次） | [Agent README](../../kolvex-backend-py/app/agent/README.md#对比研究轮次) | ✅ |

### 交易与持仓

| 功能 | ID | Web 入口 | App 入口 | 后端 | 文档 | App |
| --- | --- | --- | --- | --- | --- | --- |
| 自选股（夜盘报价仅标时段） | `watchlist` | `/dashboard/watchlist` | `(more)/watchlist` | Supabase 直连 + RLS | [watchlist-sync.md](../watchlist-sync.md) | ✅ |
| 我的关注动态（切换自选股／持仓，按股票显示近 7 日观点、转向和未来 7 日财报日程） | `watchlist` | `/dashboard/watchlist` | `(more)/watchlist` 顶部（2026-12-09） | `youtube_opinions.py`、`market_events.py` | [watchlist-sync.md](../watchlist-sync.md#我的关注动态) | ✅ |
| 投资组合（Plaid + 手动导入：复制提示词交给 Codex / Muse 生成 JSON 后粘贴导入，每次整体替换上一次手动导入；可逐个移除账户；AI 洞察可选模型（用户自己的 API Key）并保存历史分析；Plaid 期权统一换算为合约张数 + 每股权利金，并补全标的 / 类型 / 行权价 / 到期日；持仓权重 = 该持仓市值 ÷ 全部持仓市值绝对值之和（空头权重为负，不把分母抵小）；整体收益率 = 未实现盈亏 ÷ 各持仓成本金额之和（卖出期权 / 做空按收到的钱计成本），本人页、公开页和持仓社区同一口径，算不出时显示「—」而不是 0%；配置图里卖出期权按负市值计入，期权标出偏多 / 偏空（买 call、卖 put 偏多；买 put、卖 call 偏空）；AI 聊天的持仓工具走同一套期权换算；券商现金（Plaid `CUR:USD`，负数为融资欠款）不算持仓，单独显示在账户卡和汇总里、不占持仓权重；Web 本人可用「仓位管理」标签：净资产 / 证券市值 / 现金 / 股票仓位，按自己设的目标股票仓位、单只上限和每只目标占比算出差额，可套用保守 / 均衡 / 进取模板、按当前比例自动填入目标、看融资和集中度体检，并可用自己的 API Key 生成 AI 仓位建议（后端校验后一键写入计划，不保存），计划只存在本机浏览器；Web 本人可用「估值」标签：持有股票的市值、远期 / TTM 市盈率、市销率、市净率、净利率、EV 倍数和 50 / 200 日均线，带偏低 / 适中 / 偏高标签，可排序） | `portfolio` | `/dashboard/portfolio`、公开页 `/portfolio/[userId]` | `/portfolio`（只读持仓快照，含手动导入的账户） | `portfolio/`（含 `manual_routes.py`、`account_routes.py`、`analysis_routes.py` 的 `/analysis/position-plan`；需迁移 `20261118000000_portfolio_manual_provider.sql`、`20261118010000_portfolio_removed_accounts.sql`、`20261119000000_portfolio_ai_analyses.sql`）、`plaid.py`、`portfolio_ai_analysis.py` | `kolvex-frontend-web-nextjs/FEATURE_INVENTORY.md`「Plaid」「手动导入」「移除账户」「AI 洞察」 | ◐（持仓价格叠加实时行情；Web 本人收益图按当前持仓 × K 线收盘价估算（4小时 / 1日 / 1周为分时），公开页用收盘后自动采集的 Plaid 收益快照，手动导入不生成快照；Plaid 持仓与交易记录每天（含周末、节假日）纽约时间凌晨 4 点后自动同步一次，不用再手动点刷新；Mac / App 版式与 Web 一致，已接入组合价值与盈亏曲线、持仓相关的博主观点变化、持仓表走势、现金、行业配置（在「仓位管理」里）、手动导入与导出、移除账户、交易记录、仓位管理、AI 洞察和「估值」标签（2026-12-20，按 Web 手机版式逐只卡片显示、不可排序，价格取估值接口返回值，不显示盘前盘后）。新增 Plaid 授权和公开分享设置仍需 Web） |
| 持仓社区（登录用户浏览主动加入社区的持仓：列表含收益率、前 5 大持仓，成员页复用投资组合页的持仓表、按股票合并，未公开的字段整列不显示，表下方有留言区（一层回复，作者 / 主人 / 管理员可删，主人可关闭）；「设置 → 偏好 → 留言」管理收到和发出的留言，管理后台「系统 → 社区留言」管理所有留言（搜索、删除、恢复）；加入需同时公开持仓，默认只公开比例，金额类字段需本人开启；账户名称 / 账号 / 现金 / 隐藏的账户和持仓永不返回；列表和成员页写明更新方式：有 Plaid 连接显示「同步于 日期 · 每日自动更新」，只有手动导入显示「手动导入于 日期 · 不自动更新」；旧 `/community` 仍退役） | `community` | `/dashboard/community`、`/dashboard/community/[userId]` | `/community`、`/community-member/[userId]`（手机菜单或桌面侧栏「社区」；列表、成员页、留言、分享设置；设置里的留言管理和后台留言管理留在 Web） | `portfolio/community_routes.py`、`community_comments_routes.py`（需迁移 `20261205090000_portfolio_privacy_ratio_default.sql`、`20261206090000_portfolio_community_comments.sql`） | [community-holdings.md](../community-holdings.md) | ✅（2026-12-10，`/community`、`/community-member/[userId]`；留言管理在「偏好设置」；后台审核仅 Web） |
| 虚拟交易 | `paperTrading` | `/dashboard/paper-trading`、个股 `?tab=paper-trading` | `(more)/paper-trading`、个股 tab | `paper_trading.py` | [paper-trading/PLAN.md](../paper-trading/PLAN.md)、[README.md](../paper-trading/README.md)、Web `UX-CONTRACT.md` | ✅ |
| Trade OS（交易决策与风控系统【实验性 · Beta】：账户管理、Robinhood CSV 导入、FIFO 成交归集、权益快照、Trade Plan 计划制定与响应式计划列表、服务端风险引擎审批（结果显示提交值、上限和未通过原因，可展开已通过的校验及审计信息）、持仓风控监控、Swing V3.0 回调策略：SPY/QQQ 进攻/谨慎/防守/未知市场状态，存档不可用时按已收盘日线重算、四层扫描 + 回调状态机、多套扫描逻辑（默认 Swing V3.1 只读；可新建 / 复制 / 编辑 / 删除自定义逻辑并选择其一扫描）、PRD 风控拒绝码、同源回测与复盘分析；页面合并为「今天 / 交易 / 策略」三页） | `tradeOS` | `/dashboard/trade-os`（今天）、`/trades`（交易）、`/strategies`（策略）、`/settings`（账户与导入） | `(more)/trade-os.tsx` | `trade_os/`（含 `accounts.py`, `import_.py`, `equity.py`, `executions.py`, `strategies.py`, `plans.py`, `portfolio.py`, `risk.py`, `market.py`, `scanner.py`, `backtests.py`, `journal.py`, `analytics.py`） | [trade-os/README.md](../trade-os/README.md) | 部分（Mac / App 已接入今天、扫描来源筛选与排序、拦截原因、止损距离与财报提示、计划审批、复盘、统计、单股回测、账户与 CSV 导入，组合回测和扫描逻辑编辑待移植） |
| 市场风险监控（【实验性 · Beta】Cboe 日终 VIX / VVIX / VIX9D / VIX3M → 0–100 压力评分（模型 v1.0，756 日分位数，不含 P/C）、四阶段风险状态机（按持续天数画的阶段色带 + 图例）、指标表（文字状态 + 绿黄橙红区间色条）、风险升级 / 修复检查、评分历史；行情页「市场情绪」标签（2026-12-29 从本页移出，仅 Web）：隐含波动率期限结构（曲线 + 一句结论）、买卖时机（2026-12-30：指数、恐慌与贪婪、VIX、RSI 共用时间轴，按固定规则标出近一年买卖点）和大盘状态（标普 500 / 纳指 100 距 52 周高点和 200 日均线、RSI、市场宽度、涨跌家数、52 周新高与新低（两项按所选区间算日均，另列最新一天；新高与新低列出具体股票，2027-01-01）、恐慌与贪婪、Cboe 看跌/看涨比、AAII 散户情绪调查，每项配 1周～1年走势图，不计入评分；与评分联动的历史图留在本页）；历史图标出 VIX / VIX3M 升破 / 回落 1 的「风险升高 / 压力缓和」（2026-12-29，仅 Web，不是买卖信号）；不做提醒；AI 聊天的宏观 / 市场热度 Agent 可通过 `get_market_risk` 读取） | `marketRisk` | `/dashboard/market-risk`、`/dashboard?tab=sentiment` | `(more)/market-risk`（Mac 侧栏、行情卡入口） | `market_risk.py`、`services/market_risk/`（定时采集默认关闭） | [market-risk/README.md](../market-risk/README.md) · 迁移 `20261123120000_market_risk_foundation.sql`、`20261229120000_put_call_and_aaii_sentiment.sql` | ◐（App / Mac 风险配色 2026-12-22 已同步；大盘状态和 2026-12-29 的大数字版式未跟进；手机菜单暂无入口） |
| CTA 趋势仓位模型（Beta，原「CTA 资金流」；三大指数日终模型仓位、模型加减仓、趋势触发点、5 / 21 日情景、十年回测） | `marketRisk` | `/dashboard?tab=cta`（行情页「CTA 仓位」标签；旧地址 `/dashboard/cta` 自动跳转） | `(tabs)/index`「CTA 仓位」标签（`/?tab=cta`） | `market_risk.py`、`services/cta_monitor.py` | [CTA 模型](../market-risk/README.md) | ✅ |
| 超级投资者（Web 明星专区用大头像横滑栏，与 13F 机构目录分区；展示前五大 13F 持仓占比和 1月/3月/6月/今年 的 13F 模拟收益；佩洛西展示交易披露与标的走势） | `superinvestors` | `/dashboard/superinvestors`、`/dashboard/superinvestors/[manager]`；管理 `/dashboard/admin?tab=institutions` | `(more)/superinvestors`、`/superinvestor/[manager]` | `free_research.py`、`congress_trades.py`、`admin/institutions.py` | [名单、收益口径与上线步骤](../superinvestors-coverage.md) | ✅ |
| 国会交易 | `congressTrades` | `/dashboard/congress-trades` | `(more)/congress-trades` | `congress_trades.py` | — | ✅ |
| 期权异动 | `optionsActivity` | `/dashboard/options-activity` | `(more)/options-activity` | `options_activity.py` | — | ✅ |

### 账户与管理

| 功能 | ID | Web 入口 | App 入口 | 后端 | 文档 | App |
| --- | --- | --- | --- | --- | --- | --- |
| 登录注册、OAuth、找回密码（Web 公开阅读页对未登录用户显示「免费注册」入口和注册后可用功能说明，`/auth?mode=signup` 直接打开注册，见[公开阅读](../public-reading.md#sign-up-prompt-2026-12-20)） | — | `/auth/*` | `/sign-in`、`/auth/*` | `auth/` | — | ✅（App 必须登录） |
| 个人资料、头像、主题、语言、模型 API Key、浅色 / 深色配色和「跟随大盘」自动配色（两端都有，仅存本机） | `settings` | `/dashboard/settings`、`/config` | `/account`、`/preferences`、`(more)/settings` | `users.py`、`upload/`、`user_api_keys/` | — | ✅ |
| 管理后台（四个分区：系统＝自动任务 / [增长看板（含研究发布监测与 Search Console）](../public-reading.md#growth-dashboard) / [API 用量](../llm-usage.md) / 数据库 / 用户；博主内容＝YouTube 观点 / YouTube 导入 / X 内容 / 小红书情绪；市场数据＝重大事件 / 期权异动 / 恐慌与贪婪 / 动态 / 超级投资者；日报与邮件＝日报 / 邮件设置。旧的 `?tab=` 链接仍直达对应子页，切换时同步到网址） | `admin` | `/dashboard/admin` | `(more)/admin` | `admin/` 等 | [mcp-content-admin.md](../mcp-content-admin.md) | ◐ |
| API 用量（每次模型调用的用户、功能、模型、token、估算费用和失败原因；含后台任务；按用户 / 功能汇总并可筛选明细） | `admin` | `/dashboard/admin?tab=usage` | — | `llm_usage.py`、`admin/llm_usage.py`（需迁移 `20261228090000_llm_usage_events.sql`） | [llm-usage.md](../llm-usage.md) | Web 运维 |
| 自动任务监控（X、小红书、动态、YouTube、恐慌与贪婪、期权异动的排程和最近执行日志；含手动补 X 每日情绪的实时进度；除动态外每个任务可「立即运行」；X、小红书、恐慌与贪婪的页签顶部也有「自动采集」区块可立即运行，小红书手动启动可在定时时段外采集，运行记录显示采集后的分析失败原因） | `admin` | `/dashboard/admin?tab=automations` | — | `automation_runs.py` | [automation-runs.md](../automation-runs.md) | Web 运维 |
| 动态（原「人物动态」；横滑头像、美联储官员显示 Fed 徽章且在头像栏合并为一个可筛选的「美联储官员」头像、后台按人物单独设置头像（新动态不会覆盖）、站内固定头像与昨日至今新增动态提示圈和数字徽章；时间线支持时区展开、长摘要展开（默认 4 行）、独立股票行情行和筛选；后台可逐条新增、编辑、删除，新增弹窗支持选择 JSON 文件或粘贴 JSON 批量导入） | `personUpdates` | `/dashboard/person-updates`、`/tracker`、`/dashboard/admin?tab=person-updates` | `(more)/person-updates`（菜单「动态」，2026-12-09，只读；后台编辑留在 Web） | `person_updates.py` | [动态](../person-updates.md) | ◐（只读，2026-12-09；后台编辑留在 Web） |
| YouTube 自动导入（本地 Mac worker 每天 06:30、16:30、21:00（洛杉矶时间）获取未追踪视频字幕 → 后端 DeepSeek 分析 → 导入观点，无明确个股观点的视频保留摘要并计为已收录；管理后台「YouTube 导入」支持一次添加多个博主（最多 20 个，各自排队依次处理）、预览并补抓每位博主最近 5 / 10 / 20 / 50 个上传中的缺失视频、选择是否持续追踪、立即运行并查看结果） | `admin` | `/dashboard/admin?tab=youtube` | — | `youtube_auto_import.py`（`/admin/youtube-auto-import/*`、`/youtube-auto-import/worker/*`） | [youtube-auto-import.md](../youtube-auto-import.md)；需迁移 `20261116150000_youtube_auto_import.sql`、`20261126080000_youtube_auto_import_schedule_slots.sql`、`20261218090000_youtube_creator_backfill.sql`、`20261219090000_youtube_creator_queue.sql` 和 worker v3 | — |
| Web 首页、公开阅读页与 SEO | — | `/`（首屏提供 Apple 芯片 Mac 测试版下载，深色「黑白」使用 Wayglim Prism Flow 背景）；`app/(public)/` 使用单行横滑分段导航，溢出时提示位置，手机下滑收起工具栏；`/stocks`、`/creators`、`/research`（摘要、筛选、分享和历次报告对比）、`/research/performance`（发布后表现）、`/compare`（股票和 ETF 对比）、`/creators/rankings`（公开方向命中率）、`/earnings` 和 `/earnings/[ticker]`（未来四周财报日历与历史）、`/congress`、`/social`、`/social/trends`（7 天热度、30 天博主共识与分歧、分享文案和 PNG）、`/social/xiaohongshu`（国会披露、X、Reddit、小红书、YouTube 公开页；期权异动不公开）；`/daily` 和 `/daily/[day]`（按美东日期汇总公开 YouTube 观点）；股票目录、个股、研究列表与报告、博主目录、日报和估值工具支持独立 `/en` 路径和双向语言标记，个股支持中文简称、观点占比、5/21/63 个交易日收盘走势与触摸查价、估值、跨平台热度与财报入口（默认中文缓存首屏，进入后沿用全站语言偏好；ISR 缓存 600 秒，分页用 `/page/N` 路径；`/llms.txt`、观点结构化数据） | —（App 无访客模式） | — | [public-reading.md](../public-reading.md) | — |
| 隐私政策、条款、联系 | — | `/privacy`、`/terms`、`/contact` | 打开网页 | Web 双语，联系页使用支持邮箱 | — | ✅ |

### 已退役（不得恢复）

`RETIRED_PRODUCT_ROUTE_PREFIXES`：旧社区 `/community`（持仓社区是 `/dashboard/community` 的新功能，见上表）、预警、Analytics、旧投资者页 `/dashboard/investors`、KOL tracker、通知、旧期权流 `options-flow`、Social、旧股票页 `/dashboard/stock(s)`、选股器 `stock-screener`。后端对应的未注册路由目录（`kol_tweets`、`xiaohongshu`、`snaptrade`、`stock_alerts`、`scraper` 等）同样视为退役代码。

## 3. 通用功能要求

每个功能上线前都要满足这些要求。

**数据**
- 有真实来源和时间。行情标明是常规时段还是盘后；有快照的数据标明快照日期。
- 加载、空、错误、过期四种状态都要明确显示。错误时提供重试，不显示假数据。
- 观点和 AI 结论附带来源链接。

**权限**
- 公开、登录、管理员三级权限在后端校验，前端只负责隐藏入口。
- AI 生成结果（技术分析、研究报告）对所有登录用户共享，生成和修改只能由作者本人操作。
- 私有数据（持仓、虚拟账户、聊天）按用户隔离，切换账户后不残留。

**交互**
- 页面状态（tab、筛选、范围）写进 URL，刷新和分享后能恢复。App 用同名参数并支持深链接。
- 写操作防重复提交，失败时保留用户输入；危险操作需要确认。
- 会花钱的 AI 调用只能由用户明确点击触发。

**多语言与主题**
- 中英双语、浅色和深色都要支持，桌面和 390px 手机宽度都要可用。Web 的首页、公开阅读、登录、联系及法律页共用同一个浏览器语言偏好。

**跨端**
- 用户可见的新能力要么两端同时实现，要么在 `MIGRATION.md` 登记为待移植（见 [web-mobile-parity.md](../engineering/web-mobile-parity.md)）。

## 4. 新功能文档模板

新功能在 `docs/<功能名>.md` 新建文档，并在本表和 [docs/README.md](../README.md) 各加一行：

```markdown
# <功能名>

入口：Web `<路由>` · App `<路由>` · 功能开关 `<productFeatures id>`

## 用户能做什么
- …（只写用户可见的行为，按优先级排）

## 规则
- 数据来源、刷新频率、缺失时怎么显示
- 权限：公开 / 登录 / 管理员
- 不做什么（明确排除的范围）

## 实现
| 层 | 位置 |
| --- | --- |
| Web | `components/…`、`lib/…`、`app/api/…` |
| App | `src/components/…`、`src/lib/…` |
| 后端 | `app/api/routes/…`、`app/services/…` |
| 数据库 | `supabase/migrations/…`（RLS 说明） |

## 验证
- 已验证：…（命令、测试名、在哪个环境看过）
- 未验证：…
```
