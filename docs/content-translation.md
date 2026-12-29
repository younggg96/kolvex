# 内容翻译

中文网页优先读取已准备好的 X 帖子和新闻快讯译文。X 简介、其他语言和缺少预译文的内容继续使用 Next.js 的 `/api/translate`。原始内容保留在原有接口字段中，译文只用于阅读。Web 的技术分析、条件计划和 AI 研究列表中的已存技术结论，在原文与界面语言不同的时候，支持通过同一接口按需翻译已生成的文字。

研究报告正文用存好的整篇译文：记录的 `translations[<语言>]` 有内容就逐字段覆盖英文原文（`applyResearchTranslation`），读者可以切回原文。没有译文时显示「翻译成中文」，调用 `POST /api/v1/trading-analysis/{id}/translations/{语言}`，用读者在设置中选择的模型翻译，前端每 4 秒轮询 `GET` 同一路径，最长 6 分钟；没有 API Key 时返回 `ai_not_configured`，提示前往设置。译文保存后所有人可见。Web 和 App（`src/lib/useResearchTranslation.ts`）行为一致，App 不再逐节调用免费机翻。

## 博主观点英文界面

- Web 界面为英文时，YouTube 博主观点里的中文文字（股票目录的最新观点、视频标题与摘要、单条观点摘要、要点、风险）通过 `/api/translate` 自动显示英文译文，悬停可看「机器翻译 · 原文」。组件为 `components/common/TranslatedText.tsx`，浏览器内缓存最多 2,000 段，同时最多 3 个请求。
- 翻译失败时保留中文原文，不显示其他替代内容。中文界面不受影响。

## 后台预翻译

- 默认开启（`CONTENT_TRANSLATION_WORKER_ENABLED=false` 可关闭），需要 FastAPI 部署能连上 Redis；连不上 Redis 时拿不到锁，后台不翻译，网页继续即时翻译。这里不需要数据库迁移或新增密钥。
- 后台每轮检查最新 100 条 X 帖子和当前 FinancialJuice RSS 标题。每个来源每轮最多翻译 12 段正文、引用或标题，支持长度不超过 5,000 字符的单段。每轮结束后等待 60 秒。Redis 锁避免多个副本重复运行。
- 译文按原文哈希缓存 30 天。失败的条目 5 分钟后可再试。成功翻好的正文和引用分别复用，正文和所有非空引用均就绪后才下发整帖译文。后台沿用现有 Google 翻译入口，从 FastAPI 发出请求。
- `GET /api/v1/x-content/posts` 可附带 `translation_zh: {text, quoted_texts}`，`GET /api/v1/news/feed` 每条新闻可附带 `title_zh`。Redis 超时、历史条目或尚未完成的内容仍提供原文，网页按原流程尝试即时翻译。App（2026-12-28）在中文界面读取 X 帖子的 `translation_zh`：有预译文时直接显示，按钮切回原文，不发请求；没有时仍由读者点「翻译」。App 新闻的 `title_zh` 尚未接入。
- 启用后可查看后台日志中的成功数，并通过上述只读接口确认新字段出现。有上游失败的那一轮会再记一条 `Public translation upstream failures: <入口> <状态码或错误类型> xN`；重定向会附带目标地址（如 `302 -> www.google.com/sorry/index`）。日志不记录原文。若后台上游持续失败，先根据这条日志确认是限流、拦截还是超时，再评估正式翻译 API。

## 即时翻译

- 接口兼容 GET `?q=…&tl=zh-CN` 和 POST `{ q, tl }`。Web 按 URL 编码后的长度选择 GET 或 POST；服务端按编码长度分段，保留 Unicode 字符和段间空白。
- 每次上游请求最多等待 5 秒。主入口失败时切换到第二个 Google 入口；两者均失败时，短暂等待后尝试一次主入口。主入口返回 429 时不再重试它。
- 同一进程内合并相同原文和目标语言的并发请求。只缓存经校验的成功译文，最多 256 段，每段保留 1 小时；失败不缓存，也不记录原文。
- 上游均失败时返回 503，阅读界面可保留原文并重试。两个入口同属 Google，仍受其服务可用性和限流影响。

后台回归测试见 `kolvex-backend-py/tests/test_content_translation.py`。Web 回归测试见`node --test scripts/news-feed.test.cjs` 覆盖上游无效响应、限流、恢复、并发请求合并和长文本分段。
