# Polymarket 科技股预测事件

入口：Web `/dashboard?tab=predictions`（市场 → 市场预测）· 功能开关 `home`。
降息概率继续使用 CME FedWatch，在独立的「利率走势」tab（`/dashboard?tab=rates`）；两个 tab 共用 `components/decision/MarketOddsPanel.tsx` 的外壳；两个来源独立采集、缓存和展示。

## 用户能做什么

- 查看主要科技股的股价、财报、估值及公司经营相关预测事件，按市场近24小时成交量排序。
- 按股票代码筛选当前快照，保留成交量排序；涉及多家公司的事件会在每个对应的筛选结果中出现。每条事件显示对应的公司 Logo 和股票代码。
- 阅读原始问题、每个选项对应的市场隐含概率、成交量（USD）和截止时间；点问题打开 Polymarket 原事件。
- Web 用一条左右分段的概率条对比两个选项；「是／否」问题另附一句白话：低于5%「几乎不会发生」、5%–40%「不太可能」、40%–60%「难分胜负」、60%–95%「较有可能」、高于95%「几乎会发生」（`yesLikelihood`，只描述盘口价格）。缺失概率不画条，显示「暂无概率」。
- Web 不再显示「来源详情」（事件标题、来源记录更新时间，2026-12-29 移除）；来源过期仍在条目上标注「数据已过期」。App 尚未跟进。
- 展开列表加载，首次显示10条，可加载更多，最多50个市场；刷新、空、失败、部分失败和过期状态各自显示。
- 问题和事件标题保留来源原文；界面支持中英文、深浅色和手机宽度。

## 采集范围与口径

使用 [官方公开 Gamma API](https://docs.polymarket.com/market-data/discover-markets.md)
`GET https://gamma-api.polymarket.com/public-search`，无需账号或 API key。
不读取个人档案、不调用交易接口、不调用模型，也不写数据库。

覆盖固定名单：AAPL、MSFT、NVDA、AMZN、GOOGL（含 GOOG）、META、TSLA、AMD、AVGO、TSM、PLTR。
这是主动覆盖名单，不是全市场科技股排名。每家公司用公开名称搜索，最多2页、每页25个事件；
搜索按24小时成交量排序，最多3个并发，最终按市场的 `volume24hr` 去重排序，保留50条。
`limited_symbols` 标明搜索仍有下一页的公司；有限搜索样本不保证覆盖所有相关市场。

只保留 active=true、closed=false、未 archived、未过截止时间的事件与子市场。
公司名称／股票代码按词边界匹配问题，必要时回退事件标题；还需命中财务／经营相关上下文。
Google 人物搜索榜、Amazon 雨林等非公司经营内容排除。关键词筛选不使用 AI，存在漏检可能。
多个公司的事件按各子问题归属，不把兄弟市场中的公司复制给其他问题。

`outcomes` 与 `outcomePrices` 按索引配对，支持源接口的 JSON 字符串数组。
概率为选项价格 ×100；不将某个数组位置固定解释为 Yes。
真实0保留；缺失、非有限、越界、不匹配或合计明显异常的价格显示「暂无概率」。
缺失成交量显示「—」，不补0。成交量缺失排在实际0之后，不用事件总成交量冒充子市场成交量。
不将预测市场概率解释成股票收益预测。

`source_updated_at` 是接口的市场记录更新时间，并非最后成交时间。
超过24小时或未知时，条目标明过期；采集时间与来源时间分别保留。
截止、采集时间显示为 America/New_York（ET）。来源链接仅从固定 HTTPS 域名和校验后的 event slug 构造。

## 自动更新与失败

FastAPI 生命周期启动 `run_polymarket_tech_worker`，每分钟检查到期缓存，正常每15分钟重新采集。
`POLYMARKET_TECH_WORKER_ENABLED` 默认 true，设 false 可关闭后台 worker；读接口仍可填充到期缓存。
Redis 缓存 `market:polymarket-tech:v1` 保存7天，90秒 token-owned lease 避免多实例重复采集。
Redis 不可用时退为进程内缓存／锁。整轮50秒超时，单请求10秒、响应体最多4MB。
失败后每5分钟再试，前端刷新不绕过服务端回退间隔。

部分公司请求失败时保留这些公司原有且未过期的条目并逐条标记 stale；其他成功搜索的范围使用新数据。
全部失败则保留原快照时间、标记 stale，冷启动失败返回 unavailable 和空数组。
成功查询但无结果返回 ready + 空数组，不借旧条目填充。
快照采集时间超过30分钟标为过期；读缓存时再次剔除已到截止时间的市场。
页面展开时每分钟读取快照，隐藏或收起后暂停轮询。

## 实现

| 层 | 位置 |
| --- | --- |
| 后端 | `app/services/polymarket_tech.py`、`app/api/routes/polymarket_tech.py`、`main.py` |
| 接口 | 已注册且需登录的 `GET /api/v1/market/polymarket-tech`，private/no-store |
| Web | `components/decision/PolymarketTechMarkets.tsx`、`components/decision/MarketOddsPanel.tsx`、`lib/polymarketTech.ts`、`app/api/market/polymarket-tech/route.ts` |
| App | `kolvex-mobile/src/components/PolymarketTechMarkets.tsx`、`src/lib/polymarketTech.ts`；`/macro` 页，直接读取共享后端 |
| 数据库 | 不涉及迁移或生产写入，仅 Redis／进程内快照 |

## 验证

- 采集器本地只读访问官方 API 成功，得到真实事件与价格。
- 后端：`venv/bin/python -m pytest tests/test_polymarket_tech.py tests/test_fedwatch.py tests/test_economic_indicators.py`。
- Web：lint、TypeScript、`scripts/polymarket-tech.test.cjs` 及宏观指标/FedWatch相关测试。
- 未验证：部署后的 worker 长期运行、真实账号登录后的端到端链路；App 已在模拟器里用真实数据看过列表（未点开股票筛选和来源详情）。

浏览器验证使用已采集的官方快照和临时隔离路由，已移除临时路由：
桌面和390px宽度、浅色/深色、zh/en、无横向溢出、10→20条加载更多、
信息弹层/Escape、键盘展开、慢速加载、空结果、失败重试和过期提示均已检查。
完整 Web 构建编译与类型校验通过，但现有 `/stocks`、`/creators`、`/research`、
`/sitemap.xml`、`/llms.txt` 的后端读取在预渲染时超时，构建最终失败。
严格 UI 审计仍有8项既有问题，均不在新面板中。后端/Web风格检查通过；
根目录风格检查受 App 未安装本地 Prettier 阻塞，改动的 App Markdown
已用 Web 的 Prettier 按80列设置检查。App未改运行时代码，未运行模拟器。

## AI 聊天

AI 聊天的市场热度和财报 Agent 通过 `get_polymarket_tech` 读取同一份快照，回答时须说明这是盘口价格、不是预测，见 `kolvex-backend-py/app/agent/README.md` 第 3 节。
