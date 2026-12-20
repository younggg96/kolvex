# Kolvex Backend API

基于 FastAPI 的股票观点与 AI 投资分析后端。以下内容以 `app/api/routes/__init__.py` 当前注册的路由和业务服务为准，未表示线上第三方服务已经配置或通过端到端验证。

## 功能与 API

业务接口统一使用 `/api/v1` 前缀。需要用户身份或管理员权限的接口由认证依赖校验，具体参数及响应以 `/docs` 为准。

| 接口模块 | 功能 |
| --- | --- |
| `/auth` | 注册、登录、OAuth URL、退出、密码重置与修改、当前用户、令牌刷新 |
| `/users` | 用户资料查询、创建和修改，主题和语言偏好、资料删除、用户列表 |
| `/upload` | 文件或 Base64 头像上传、头像删除 |
| `/market` | 单只及批量报价、批量近期涨跌表现、历史和日内数据、公司信息、财务指标、利润表、资产负债表、现金流、分红、分析师评级、财报信息、期权到期日、股票综合概览、股票观察列表（discovery）、[行业热力图](../docs/market-heatmap.md)（heatmap）、AI 基本面与 AI 技术分析、图表分析任务、基金持仓 |
| `/market/options-chain`、`/market/indicators`、`/market/observations`、`/market/fedwatch`、`/market/forecast`、`/market/events` | 完整期权链；宏观指标；宏观序列；CME FedWatch 下次会议概率（每 15 分钟自动更新，`FEDWATCH_WORKER_ENABLED` 默认开启）；Kronos 价格预测（实验）；重大事件日历（管理员增改在 `/admin/market-events`） |
| `/market/fear-greed`、`/admin/fear-greed` | CNN 恐慌与贪婪指数的历史读数、管理员 CSV 预检和导入，见 [功能文档](../docs/fear-greed.md) |
| `/market/polymarket-tech` | Polymarket 科技股预测事件公开数据，后台每15分钟更新（`POLYMARKET_TECH_WORKER_ENABLED` 默认开启），[范围和缓存规则](../docs/polymarket-tech.md) |
| `/market/free-research` | 超级投资者（13F）机构列表、持仓与摘要；个股 SEC 财务等免费研究数据 |
| `/market/options-activity` | 期权异动每日运行结果、最新一期及单期详情 |
| `/valuation` | 估值输入、情景计算、AI 估值假设及历史、市销率历史、后台任务 |
| `/chart-drawings` | 按股票读取和保存用户图表画线 |
| `/paper-trading` | 虚拟账户、报价校验、下单命令、交易复盘的发布与撤回 |
| `/research-workspaces` | 研究工作区、关联聊天、研究运行记录 |
| `/person-updates`、`/admin/person-updates` | 人物动态公开时间线、管理员 JSON 校验与批量覆盖写入，支持头像和事件配图链接 |
| `/briefs` | 早晚报列表、日历、详情（管理员增删改） |
| `/news` | 新闻终端的标题流，可附带后台准备的中文译文 |
| `/reddit-opinions` | ApeWisdom Reddit 股票讨论热度榜 |
| `/x-content` | X 博主、原帖、摘要、股票标签；管理员校验与导入 |
| `/x-sentiment` | X 每日情绪日报公开读取（由本机 X 采集生成，见 docs/x-sentiment.md） |
| `/congress` | 国会议员股票交易披露 |
| `/youtube-opinions` | 观点看板、股票详情、创作者资料；管理员 JSON 校验、单条和批量导入；按股票、创作者、情绪及日期筛选 |
| `/plaid` | 连接状态、Link Token 创建、Public Token 交换、持仓和投资交易同步、交易查询、断开连接 |
| `/portfolio` | 账户和持仓、公开分享、单个及批量持仓可见性、隐私设置、资产及盈亏历史、快照、组合与单只持仓 AI 分析 |
| `/chat` | 对话及消息管理、普通与流式 AI 回复、模型选择、数据源选择 |
| `/discovery` | [公开个股、财报、观点排行和历次研究对比](../docs/public-reading.md#public-company-pages)（`equity/{ticker}`、`pe/{ticker}`、`earnings`、`rankings`、`changes/{report_id}`） |
| `/growth/event`、`/admin/growth` | [公开页访问事件和管理员增长看板](../docs/public-reading.md#growth-dashboard)，使用 Redis，读取统计需管理员身份，附自动研究发布监测和可选的 Search Console 只读数据 |
| `/trading-analysis` | 启动分析、查询详情和历史、SSE 进度、公开报告列表和详情、历史表现（`public/performance`）、股票对比（`public/compare/{pair}`）、发布、撤回、删除。可选[每日热门股自动研究与发布](../docs/public-reading.md#scheduled-public-stock-research)，默认关闭 |
| `/user-api-keys` | 用户模型密钥新增、更新、删除、脱敏展示、可用提供商查询 |
| `/admin` | 业务表记录数量、管理概览、用户列表、管理员权限调整、批量组合快照 |
| `/health`、`/ping` | API 健康与连通性检查 |

应用还提供根路径 `/`、包含 Redis 状态的 `/health`、Swagger `/docs`、ReDoc `/redoc` 和 `/openapi.json`。

### YouTube 股票观点

管理员通过 `POST /api/v1/youtube-opinions/validate` 预览校验，通过 `POST /api/v1/youtube-opinions/upload` 写入外部生成的分析 JSON。支持一个视频对象或视频对象数组。

服务提供股票、创作者和日期维度的汇总、看多／看空等观点分布、每日变化及公开频道资料。另支持由本地 worker 获取字幕、后端调用 DeepSeek 分析的 [YouTube 自动导入](../docs/youtube-auto-import.md)。两种导入方式都会保留没有明确个股观点的视频摘要。

### AI 金融助手与交易分析

聊天通过 LangGraph 将请求分配给金融问答或深度研究 Agent，调用行情、财务、历史价格、期权链、Tavily 网页搜索及当前用户持仓工具。对话与消息保存在 Supabase，支持普通回复和 SSE 流式回复。

交易分析使用仓库内置的 `tradingagents/`，支持选择市场、社交、新闻、基本面分析师，设置复杂推理及快速模型、多空辩论和风险讨论轮数。任务后台执行，结果和进度保存用于历史查询与报告分享；应用启动时会清理上次残留的运行状态。输出是分析报告和建议，没有自动下单接口。

用户模型密钥支持 OpenAI、Anthropic、DeepSeek、Qwen、Gemini、Kimi 和 Grok。投资组合 AI 分析另使用 Ollama，需要对应服务及模型可用。

## 技术栈与目录

- FastAPI、Uvicorn、Pydantic：HTTP API 与数据验证。
- Supabase Auth、Supabase PostgreSQL 和 Storage：认证、主要业务数据及头像存储。
- Redis：缓存和交易分析进度。
- yfinance、Plaid、YouTube Data API、Tavily：市场、投资账户、频道资料及网页搜索。
- LangGraph、LangChain、TradingAgents、Ollama：金融助手和分析。

SQLAlchemy、Alembic 和 asyncpg 仍在依赖列表中，但主要业务服务直接使用 Supabase 客户端。当前 SQL 迁移文件位于 `migrations/`，没有完整的 Alembic 迁移目录。

```text
kolvex-backend-py/
├── main.py                 # 应用入口、生命周期及路由注册
├── app/
│   ├── api/routes/         # API 模块
│   ├── api/dependencies/   # 用户认证及管理员校验
│   ├── core/               # 配置、Supabase、Redis
│   ├── services/           # 业务服务
│   └── agent/              # LangGraph 路由、Agent 和工具
├── tradingagents/          # 多智能体交易分析实现
├── migrations/             # SQL 文件，包含历史创建及退役迁移
├── tests/                  # YouTube 导入、看板及频道资料测试
├── requirements.txt
├── docker-compose.yml
└── railway.toml
```

## 本地启动

### 管理员 MCP

可以通过独立 MCP 服务管理日报、YouTube 创作者与观点，以及市场事件。支持 stdio 和带独立 Bearer 认证的 Streamable HTTP；复用本后端的管理员校验和日报版本检查。安装时使用独立的 `requirements-mcp.txt` 和虚拟环境，详见[内容管理 MCP 使用说明](../docs/mcp-content-admin.md)。

使用 Python 3.11+，先配置 Supabase 项目及所需业务表。

```bash
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

编辑 `.env`。现有示例保留了 Robinhood、Twilio 等旧配置，且缺少部分当前所需变量；请按下列配置表补充，不需要为退役功能配置凭据。

| 配置 | 用途 |
| --- | --- |
| `SUPABASE_URL`、`SUPABASE_KEY` | Supabase 项目 URL 和 anon key，用于当前认证客户端 |
| `SUPABASE_SERVICE_KEY` | 后端管理客户端使用的 service_role key；仅供服务端使用 |
| `SECRET_KEY` | 使用强随机值；Plaid 访问令牌加密由此派生密钥，已有连接时更换需要同步处理旧令牌 |
| `ALLOWED_ORIGINS` | 逗号分隔的前端来源，例如 `http://localhost:3000` |
| `REDIS_URL` | 本地通常为 `redis://localhost:6379/0` |
| `LLM_PROVIDER`、`LLM_MODEL` | 聊天默认提供商和模型；代码默认 `openai` / `gpt-4o-mini` |
| `OPENAI_API_KEY`、`ANTHROPIC_API_KEY`、`DEEPSEEK_API_KEY`、`QWEN_API_KEY`、`GOOGLE_API_KEY`、`KIMI_API_KEY`、`GROK_API_KEY` | 按所选提供商配置，也可由用户通过个人密钥接口提供 |
| `TAVILY_API_KEY` | 聊天和研究工具的网页搜索 |
| `OLLAMA_BASE_URL`、`OLLAMA_MODEL`、`OLLAMA_TIMEOUT` | 本地模型服务地址、已安装模型及超时；本地默认地址 `http://localhost:11434`，模型需配置 |
| `PLAID_CLIENT_ID`、`PLAID_SECRET`、`PLAID_ENV`、`PLAID_CLIENT_NAME` | Plaid Investments；环境默认 `sandbox` |
| `PLAID_REDIRECT_URI`、`PLAID_WEBHOOK_URL` | 可选，创建 Plaid Link Token 时使用 |
| `PLAID_SNAPSHOT_WORKER_ENABLED` | 可选。控制 Plaid 每日任务：收盘后采集收益快照，收盘 12 小时后（正常交易日约纽约时间凌晨 4 点）到下一次开盘前，对当天之后没刷新过的连接做一次完整同步（持仓、交易记录、「Updated N ago」）。Railway 的 `production` 部署连接 Plaid production 时默认开启，其他环境默认关闭。需要共享 Redis 来避免多实例重复请求。 |
| `YOUTUBE_DATA_API_KEY` | 获取 YouTube 公开频道资料；未配置时尝试使用 `GOOGLE_API_KEY` |

`DATABASE_URL` 和 `POSTGRES_*` 用于仓库保留的本地数据库配置，不能替代 Supabase 配置。按需要检查 `tradingagents/dataflows/` 中的数据源配置。

```bash
python main.py
```

等效开发命令：

```bash
uvicorn main:app --host 0.0.0.0 --port 8080 --reload
```

访问：

- API：`http://localhost:8080/api/v1`
- Swagger：`http://localhost:8080/docs`
- ReDoc：`http://localhost:8080/redoc`
- 健康检查：`http://localhost:8080/health`

### 数据库准备

根据目标 Supabase 数据库当前结构和迁移记录，审核并执行需要的 SQL。`migrations/` 同时包含旧功能创建文件和移除表的文件，不应将整个目录无差别执行。启动应用不会自动执行这些迁移，也不会自动创建所需业务表或 Storage bucket。

## Docker 与部署配置

配置好 `.env` 后：

```bash
docker compose up -d --build
docker compose logs -f backend
docker compose down
```

开发 Compose 启动后端、Redis 和本地 PostgreSQL，后端映射 `8080:8080`，仍需连接配置好的 Supabase。Ollama 默认连接宿主机 `http://host.docker.internal:11434`，需要宿主机服务和所选模型可用。

生产编排位于 `docker-compose.prod.yml`，包括 Ollama 容器；模型需要另行安装。Railway 配置位于 `railway.toml`，通过 `$PORT` 启动，未设置时使用 `8000`，健康检查路径为 `/health`。这些配置文件的存在不代表已完成部署验证。

### 接口与后台任务分开运行（`PROCESS_ROLE`）

默认 `PROCESS_ROLE=all`：同一个进程既提供接口，又运行全部后台任务（13F 同步、图表任务、期权异动、邮件、Plaid 快照等），和以前一样。拆分步骤：

1. 在 Railway 用同一仓库新建服务，根目录 `/kolvex-backend-py`，配置文件 `/kolvex-backend-py/railway.worker.toml`，不绑定公开域名；复制接口服务的变量，并设置 `PROCESS_ROLE=worker`。
2. 新服务正常运行后，把接口服务设为 `PROCESS_ROLE=web`。

`web` 只提供接口，并在启动时清理残留的运行中分析；`worker` 只跑后台任务，不做这些清理，避免它重启时把接口进程里正在进行的分析标记为失败。两种角色都会刷新机构名单，也都会上报自己的流量。各任务原有的开关变量（如 `SEC_13F_SYNC_ENABLED`）只在 `worker` 和 `all` 角色下生效。

部分 Makefile 和启动脚本仍使用旧的 `8000` 提示或 Alembic 命令；本地操作优先使用本文的直接命令。

## 测试

`tests/` 下有 60 多个测试文件，覆盖行情、估值、期权、虚拟交易、日报、聊天 Agent、YouTube / X 导入等服务。CI 使用 `pytest` 运行（`unittest` 风格的测试同样会被收集）：

```bash
pip install pytest pytest-asyncio
python -m pytest tests/                       # 全部
python -m pytest tests/test_paper_trading.py  # 单个文件
```

外部服务（yfinance、Supabase、模型）在测试中应被 mock。`test_mcp_server.py`、`test_mcp_live_http.py` 需要先安装 `requirements-mcp.txt`；虚拟交易的数据库测试 `tests/run_paper_trading_db.sh` 需在一次性 `postgres:17-alpine` 容器中单独运行。测试通过不代表所有 API 或外部服务均经过端到端验证。

代码风格（ruff 检查与格式化）配置在 `pyproject.toml`，在仓库根目录运行 `scripts/style.sh check backend`。

## 已退役功能

不再注册 Robinhood、IBKR、SnapTrade、旧 Twitter／小红书 KOL、量化策略及回测、选股器、股票追踪、用户关注、通知及定时预警接口。`app/api/routes/` 下未在 `__init__.py` 注册的目录（`kol_tweets`、`xiaohongshu`、`snaptrade`、`stock_alerts`、`scraper`、`kol_subscriptions`、`stocks`、`dataroma`）都属于退役代码。当前启动流程没有启用旧 Finnhub WebSocket 监控或通知调度。

新闻（`/news`）、超级投资者（`/market/free-research/institutions`）和期权异动（`/market/options-activity`）曾经退役，现已以上表中的新接口重新上线。

历史 SQL、依赖、配置或残留辅助文件不代表这些功能仍可用。Next.js 中的联系邮件接口已禁用。哪些功能启用以 `kolvex-frontend-web-nextjs/lib/productFeatures.ts` 和 `app/api/routes/__init__.py` 为准。
# Background chart analysis and drawings

Apply `supabase/migrations/20261016172845_stock_chart_jobs.sql` after the existing
stock analysis history migrations before releasing the new frontend. The queue
and its RPCs are service-role-only. No API keys are stored in queued requests.

The FastAPI lifespan starts one chart worker per API process by default, so the
existing Railway start command needs no change. An empty queue is checked every
60 seconds; a non-empty queue is drained serially without a polling delay. A
process guard rejects duplicate worker starts. Production Docker defaults to one
API process; additional API processes/replicas each add a consumer. Database claims use `FOR UPDATE
SKIP LOCKED` to avoid duplicate processing across replicas. Blocking market and
database calls run outside the API event loop. For a separate worker service, set
`CHART_WORKER_ENABLED=false` on the API and run:

```sh
python -m app.services.stock_chart_jobs
```

Use the same backend environment and Supabase service key. The worker reads each
user's configured provider key just before generation.
Jobs run once: shutdown/crash/timeout produces a terminal failure, and retry is
an explicit user action. An expired job cannot save a result or advance history.
The completion RPC commits the snapshot and job together, making completion retries
safe. Queued jobs expire after 20 minutes; running jobs after 10 minutes, with an
8-minute generation timeout. Monitor failed jobs and worker logs; submit only
authenticated user requests. The original synchronous endpoint remains for legacy
clients; the new chart UI uses only the job endpoints.

Validation (without paid provider calls):

```sh
python -m unittest discover -s tests -p 'test_stock_chart_jobs.py'
```

Run `supabase/tests/stock_chart_jobs.sql` in a test database with the migrations
and a test auth user. Its queue/history fixtures roll back.


## Egress controls and monitoring

See [the egress audit](docs/supabase-egress-audit.md) for verified sources,
request estimates, validation results, and rollout checks. Public stock news,
OHLCV and X reads use a bounded process-local cache (30–60 seconds). Personal
jobs, AI history/generation, portfolio and authentication routes bypass this
cache. No business tables or stored data are changed.

Every 60 seconds, each API/standalone chart-worker process emits `egress_metrics`
JSON logs: per-route request counts, decoded response-body bytes, HTTP errors,
and public cache hits/misses/hit ratios. PostgREST table/RPC traffic is measured
separately from API output; do not add both as Supabase egress. Aggregate by
`source`, `endpoint`, and time across processes. Query strings, user IDs,
credentials and response content are excluded from these metrics.

### Congress trades

Apply the `congress_trade_disclosures` Supabase migration to your development
database. For a one-off import, run this from the backend directory:

```bash
python -c 'from app.services.congress_trades import sync_congress_trades; print(sync_congress_trades())'
```

The CongressInvests free feed requires no API key. The importer reads the
provider's paginated snapshot and keeps usable disclosures filed in the past
365 days. For ongoing development, set `CONGRESS_TRADES_SYNC_ENABLED=true` and
restart the backend to import on startup and refresh daily. A failed refresh
preserves the last successful snapshot and retries in an hour.

Signed-in users can open `/dashboard/congress-trades` or the ownership tab on
a stock page to see reported ranges and links to original filings when
available. Check data-use terms before publishing the feed commercially.
