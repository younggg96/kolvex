# X 每日情绪

> **状态：Web 和后端已实现（2026-11-28），尚未上线。** 上线前需要在生产库应用迁移 `20261128090000_x_daily_sentiment.sql`，部署后端和 Web，并在本机重新执行 `./side-projects/x-posts/run.sh install`，让 X 采集运行目录拿到新代码。
>
> 入口：Web `/dashboard/x-opinions/sentiment`（X 博主观点页顶部「推文 / 每日情绪」切换）· 功能开关 `youtubeOpinions` · App `(tabs)/opinions`（2026-12-09）

## 1. 定位

和 [小红书每日情绪](xhs-sentiment.md) 同一种日报：一天一份，看当天整体情绪、大家在讨论什么。区别只在数据来源：

| | 小红书 | X |
| --- | --- | --- |
| 样本 | 按关键词搜索当天的帖子 | Kolvex 跟踪的 X 账号**当天（太平洋时间整天）发布**、已入库的推文 |
| 采集 | 每天 21:30 单独跑一轮浏览器采集 | 不额外采集，直接读 `x_posts`（X 采集每 2 小时一轮） |
| 情绪判断依据 | 标题 | 推文正文 |
| 评论摘录 | 有（热评原话） | 无（X 采集不读回复） |
| 「近 N 小时」切换 | 有 | 无：一天结束后才生成，统计的就是整天 |
| 管理员导入 | 有（备用） | 无 |

页面复用小红书的组件：情绪卡片（五档分布、多数帖子、恐慌 + 看空占比）、近期走势和 SPY / QQQ 当日涨跌对照、讨论话题（展开看出处推文）、传言、覆盖说明。规则同小红书第 3 节：不显示数字分数、计数由后端从标签算出、每个话题至少一条可追溯出处、传言只有「未经证实 / 已被否认」、不在阅读时调用模型。

## 2. 生成规则

由 `kolvex-backend-py/app/services/x_daily_sentiment.py` 的 `build_pending_days` 完成，挂在 X 采集每轮的入库后处理（`side-projects/x-posts/sync.py` 的 `post_process`，在逐帖分析和媒体归档之后）。

1. **哪些天**：最近 3 个已结束的太平洋时间自然日；为了等最后几条推文被采到，午夜后 3 小时才算结束。已有记录的日期不重写，每轮最多生成 2 天。
2. **哪些推文**：`published_at` 落在这一天的推文；跳过 `truncated`；逐帖分析（`ai_analysis`）为 `related` 的计入，`low` / `uncertain` 只计入「另有 N 条与股票无关」。这一天还有推文在等逐帖分析时，整天推迟到下一轮。逐帖分析失败（`failed`，模型对单条推文也返回无效结果，或 DeepSeek 以 HTTP 400 拒绝这条推文）的推文不计入，覆盖说明里写「另有 N 条推文 AI 未能分析，未计入」。没有相关推文的日期不生成。
   一批推文被拒绝（HTTP 400）或返回无效结果时逐条重试，只把有问题的那条标为失败，不再堵住后面的队列（2026-12-11 至 12-16 因此停摆）。响应写明是内容审核拦截（`Content Exists Risk`）时直接标失败；原因不明的 400 只有在本轮 DeepSeek 接受过其他请求时才算单条问题，否则整轮停下、推文保留待分析。
3. **模型**：DeepSeek V4.1 Flash（`deepseek-flash`，关闭思考模式，使用 `DEEPSEEK_API_KEY`）。一次按正文逐条标五档情绪（每批 40 条，漏标任何一条整天失败），一次归纳 3–12 个话题和传言。
4. **拼装**：计数、每个账号的条数、出处（推文 ID、x.com 链接、正文前 200 字、作者、发布时间、赞数和回复数）全部由脚本从数据库行拼出；模型给出不存在的 ID 一律丢弃，没有出处的话题丢弃。话题热度是涉及推文数和赞数之和；任何一条赞数缺失时赞数写 `null`，不补 0。
5. **覆盖说明**固定写明「由 AI 自动生成，可能有误」和「只统计 Kolvex 跟踪的 N 个账号」，再加最多 3 条模型给的说明。
6. **校验**：写库前走 `app/schemas/x_sentiment.py`（`x-daily.v1`），不通过就不写，原因记在本轮 `workflow-result.json` 的 `daily_sentiment.skipped`。

失败或推迟不影响推文入库，下一轮自动重试；没有 `DEEPSEEK_API_KEY` 时记 `deepseek_key_missing`。

定时采集每一轮的日报结果（已写入几天、按原因汇总的跳过天数、AI 无法分析的推文数）由 Mac 上报器报到管理后台「博主内容 → X 内容 → 自动采集」，展开某一轮即可看到；逐帖分析失败时同时显示原因，例如「DeepSeek 余额不足」。

同一页签的「每日情绪」区块（`components/admin/XSentimentStatus.tsx`）列出最近 7 个已结束日期：已生成的显示多数情绪和推文数，缺口显示「未生成」，「查看日报」打开情绪页。有缺口时显示「生成缺失日期」：后端记下请求（`POST /admin/automation-runs/x-sentiment/run`），本机上报器一分钟内启动 LaunchAgent `app.kolvex.x-posts-sentiment`，执行 `run.sh sentiment --recent 7`，先分析排队中的推文再补缺失日期，已有日期不重写，会产生模型费用。它和采集共用一个 worker，采集运行中或已请求时按钮不可用。超过 7 天的缺口按 2.1 手动补。

### 2.1 补历史日期

自动生成只看最近 3 天。用已入库的历史推文补日报，在本机执行：

```bash
./side-projects/x-posts/run.sh sentiment --from 2026-10-26            # 到最新一个已结束的日期
./side-projects/x-posts/run.sh sentiment --from 2026-11-01 --to 2026-11-15
./side-projects/x-posts/run.sh sentiment --recent 7                   # 最近 7 个已结束的日期
./side-projects/x-posts/run.sh sentiment --from 2026-11-20 --overwrite  # 重新生成已有的日期
```

1. **范围**：`--to` 默认是最新一个已结束的日期（规则同上），不能更晚；一次最多 120 天。已有日报的日期默认跳过，加 `--overwrite` 才重新生成。
2. **补逐帖分析**：2026-11-19 前入库的推文没有逐帖分析（`ai_analysis` 为空）。命令先把范围内这些推文排进分析队列、跑完逐帖分析，再生成日报。分析失败的日期记为 `analysis_pending`，再跑一次同样的命令即可。
3. **没有逐帖分析的日期**：任何一天还有未分析的推文时记为 `analysis_missing` 不生成，避免只按一部分推文统计。自动生成遇到这种情况也一样，需用本命令补。
4. **花费**：每条未分析的推文约 1/8 次 DeepSeek 调用（每批 8 条），每天的日报另需「相关推文数 ÷ 40 + 1」次。
5. 和定时采集共用锁：采集正在跑时返回 `busy`，稍后再试。结果直接打印，包括排队数、逐帖分析结果、`written` 和 `skipped`。
6. **进度和运行记录**：运行中终端（stderr）每一步打印一行进度，例如「分析帖子：待分析 120，已分析 64」「生成日报：3/30 天（已写入 2，跳过 1）」。同时在运行目录写 `data/incoming/sentiment-*/workflow-result.json`，每步更新；Mac 上报器把它当作一轮「X 内容采集」报到管理后台「自动任务」，显示阶段、已写入/需生成/区间天数、补排队与已分析帖数、按原因汇总的跳过天数。命令每分钟最多唤醒一次上报器，结束时再唤醒一次，后台大约 1 分钟内能看到进度（未安装上报器时只写本地记录）。日期参数不合法不留记录；中断记为「采集中断」，异常只记错误类名。

## 3. 数据格式 `x-daily.v1`

一张表 `x_daily_sentiment`，主键 `date_pt`，列和 `xhs_daily_sentiment` 相同（`imported_by` 恒为空）。RLS 启用，`anon` / `authenticated` 无权限，读写经后端 `service_role`。

| 字段 | 规则 |
| --- | --- |
| `sample.accounts` | 跟踪的账号（小写用户名） |
| `sample.posts_scanned` | 计入情绪的推文数，等于 `sentiment.all` 之和，也等于 `posts_by_account` 之和 |
| `sample.posts_by_account` | `{用户名: 条数}`，只能出现 `accounts` 里的账号 |
| `sample.posts_unrelated` | 与股票无关、未计入的条数 |
| `sample.classified_by` | 固定 `text` |
| `sentiment.all` | 五档计数，键同小红书 |
| `topics[]` | `id`、`title`（≤40）、`summary`（≤200）、`stance`、`tickers`、`heat: {posts, likes}`、`sources`（1–5 条） |
| `sources[]` | `post_id`、`url`（HTTPS 的 x.com / twitter.com，路径含 `/status/<post_id>`）、`text`（≤200）、`author_username`、`published_at`、`likes`、`replies` |
| `rumors[]`、`limitations[]` | 同小红书 |

未列出的字段（分数、占比等）一律拒绝。

## 4. 实现

| 层 | 位置 |
| --- | --- |
| 数据库 | `kolvex-backend-py/supabase/migrations/20261128090000_x_daily_sentiment.sql` |
| 后端 | 生成 `app/services/x_daily_sentiment.py`；校验 `app/schemas/x_sentiment.py`（复用小红书的五档、文本长度等定义）；路由 `app/api/routes/x_sentiment.py`；测试 `tests/test_x_sentiment.py` |
| 本机 | `side-projects/x-posts/sync.py` 的 `post_process` 新增 `daily_sentiment` 一步，`backfill_sentiment` 补历史日期；`workflow.py` 新增 `sentiment` 命令，安装时把上述后端文件和 `pydantic` 一起复制到运行目录 |
| Web | 页面 `app/dashboard/x-opinions/sentiment/page.tsx` → `components/x/XSentimentPage.tsx`，复用 `components/xhs/XhsSentimentPage.tsx` 和 `XhsDayView.tsx`（`platform="x"`）；切换 `components/x/XViewTabs.tsx`（推文页也显示）；数据与适配 `lib/xSentiment.ts`（`toDayView` 把 X 的一天转成共用的视图结构）；代理 `app/api/x-sentiment/route.ts`、`app/api/x-sentiment/[date]/route.ts`；测试 `scripts/xhs-sentiment.test.cjs` |
| App | 2026-12-09 已移植（只读）：`kolvex-mobile/src/components/SentimentDigest.tsx`，两个平台共用；趋势图点选某天在图下显示读数（Web 为悬停提示）；见 `kolvex-mobile/MIGRATION.md` 第 13、20 项 |

接口（前缀 `/api/v1`，公开）：

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/x-sentiment/days?limit=30` | 按日期倒序返回每天的计数（limit 1–90），结构与 `/xhs-sentiment/days` 相同（`latest` 恒为 `null`），走势图共用 |
| GET | `/x-sentiment/days/{date_pt}` | 单日完整内容；没有返回 404，日期格式错误返回 422 |

## 5. 验证

- 已验证：
  - `cd kolvex-backend-py && python -m pytest tests/test_x_sentiment.py tests/test_xhs_sentiment.py`：通过（校验规则、出处链接、计数一致、只保留真实出处、太平洋时间日界含夏令时切换、等待分析的日期推迟、已有日期不重写、公开读取的 404 / 422）。
  - `python -m unittest discover -s side-projects/x-posts -p 'test_*.py'`：32 项通过（含补历史日期：先排队、再逐帖分析、最后生成；没有 key 时不动数据库）。
  - 补历史日期的后端测试：日期范围、拒绝未结束 / 倒序 / 超过 120 天、未分析推文的日期不生成、`--overwrite` 重新生成。
  - Web `npx tsc --noEmit`、改动文件的 `next lint`、`node --test scripts/xhs-sentiment.test.cjs`（新增 X 适配测试）通过。
  - 本地预览：真实的 `x_sentiment` 路由接内存假数据（4 天，非生产数据），临时不受保护的路由渲染同一页面组件，看完已删除。看过桌面宽度和 390px、中英文、展开话题和出处；390px 无横向滚动。
- 未验证：
  - 没有调用过 DeepSeek（模型调用只用模拟响应测试过），没有在真实推文上生成过一天。
  - 迁移没有在任何数据库上执行过。
  - 登录后的 `/dashboard/x-opinions/sentiment`（侧栏、导航高亮）没有看过；预览里 SPY / QQQ 柱状条因为没有行情后端显示为「暂不可用」。
  - 本机 `run.sh install` 后运行目录里的导入路径没有在 macOS 上实测。

## AI 聊天

AI 聊天的市场热度 Agent 通过 `get_social_sentiment` 读取同一张表（最新一天或指定日期、最近 7 天走势、可按股票过滤话题和传言），见 `kolvex-backend-py/app/agent/README.md` 第 3 节。
