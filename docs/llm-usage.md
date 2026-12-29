# API 用量（模型调用明细）

管理后台 → 系统 → API 用量（`/dashboard/admin?tab=usage`）。回答「DeepSeek 余额花在谁、哪个功能上」：最近 24 小时 / 7 天 / 30 天的估算费用、调用次数和 token，按用户、按功能、按模型汇总，点选用户或功能可筛选逐次明细。仅管理员可见，只读。

## 记录什么

表 `llm_usage_events`（迁移 `20261228090000_llm_usage_events.sql`），每次模型调用一行：用户、功能、模型、是否用户自己的 Key、缓存命中 / 未命中 / 输出 token、估算费用、错误码、时间。不保存提示词和回答。

| 来源 | 记录方式 |
| --- | --- |
| 聊天、团队研究、技术分析、基本面、估值、持仓分析、仓位计划、期权异动 | `app/agent/llm.py` 的 `_create_llm` 给每个模型挂 `UsageLogCallback`；功能名由入口处的 `track_feature("…")` 设定 |
| 研究报告、每日公开研究、报告翻译 | `trading_analysis_service.py` 的 `usage_log()` |
| YouTube 导入、博主蒸馏 | 直接请求 DeepSeek 后调用 `record_response()` |
| X 帖子分析、X 每日情绪、小红书每日情绪（本机 Mac） | `client_hooks()` 挂在 httpx 客户端上，用本机的数据库连接写入 |

- 没有登录用户的调用 `user_id` 为空，界面显示「后台任务」。YouTube 导入由本机 worker 提交，即使是管理员点的「立即运行」也算后台任务。
- 新增会调用模型的功能时，在入口加 `track_feature("新名称")`，并在 Web `lib/llmUsage.ts` 加中英文名称（`scripts/llm-usage.test.cjs` 会检查）。
- 写入在后台进行，失败只记日志，不影响模型调用。

## 费用口径

- 按 `app/services/llm_usage.py` 里的 DeepSeek 官方标价（2026-12-28 读取）× `FREE_LLM_USD_CNY`（默认 7.2）估算，区分高峰和非高峰（半价）；中国法定节假日按高峰算，会略高。以 DeepSeek 账单为准。免费额度的扣费用同一份 Flash 价格。
- 用户自己的 Key 不计入费用。没有标价的模型、没有返回 token 数的调用、超时等结果不明的失败，都显示「费用未知」或失败原因，不当作 0，并在概览里写明次数。被拒绝的请求（如 402 余额不足）按 0 计。
- 与 `free_llm_usage_events` 的区别：那张表用来执行每人每周 ¥1 的免费额度（见 [free-llm-allowance.md](free-llm-allowance.md)），本表只用于查看，不拦截调用。

## 历史数据

迁移会把 `free_llm_usage_events` 的旧记录导入，功能显示为「免费额度（旧记录，未分功能）」。此前的后台任务和自带 Key 的调用没有记录，无法补回，只能在 DeepSeek 平台查看当时的总量。

## 接口

- `GET /api/v1/admin/llm-usage?days=7`：汇总（数据库函数 `llm_usage_summary`），用户最多返回费用最高的 100 个。
- `GET /api/v1/admin/llm-usage/events?days=7&user_id=<uuid|system>&feature=&page=1`：逐次明细，每页 50 条。
- 迁移未应用时返回 503 `tables_missing`。

## 上线顺序

1. 应用迁移 `20261228090000_llm_usage_events.sql`。迁移之后、后端部署之前的免费额度调用不会出现在本页。
2. 部署后端，再部署 Web。
3. 在 Mac 上重新安装 X 和小红书采集任务（安装时会复制 `llm_usage.py`），否则这两个任务继续正常运行，但用量不会被记录。
