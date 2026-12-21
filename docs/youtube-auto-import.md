# YouTube 自动导入

把「网站未追踪的博主新视频 → 字幕 → 股票观点 → 数据库」串成一条自动流程。默认每天定时运行三次，管理员也可以在后台立即运行。

## 添加 YouTube 博主

Web 管理后台 → 博主内容 → YouTube 导入 → 添加 YouTube 博主。输入频道链接（/@用户名 或 /channel/UC…）、@用户名、用户名或频道 ID，可一次粘贴多个（每行一个，或用空格、逗号分隔，最多 20 个，重复的自动合并），选择每位博主最近 5、10、20 或 50 个上传（默认 10），点「识别频道」。逐位核对头像、名称和视频清单，可移除不要的博主，再点「确认导入」。识别仅查询公开资料和收录情况。确认后将产生 DeepSeek 分析费用，导入结果公开。

- 每位博主各建一个任务，worker 按顺序逐个处理；其他任务运行时也可以继续添加。识别或排队失败的博主留在列表里并显示原因，不影响其他博主。同一博主已在排队或运行时返回 `creator_queued`。
- 排队期间已被其他任务导入的视频，在 worker 领取任务时从清单中去掉，不重复付费分析。

- 后端通过 YouTube Data API 读取上传列表第一页，排除已收录、缺失标题或发布时间无效的项目。实际数量可能少于选择的上限。已收录博主可用同一入口补漏，保留原追踪状态。
- 管理员接口 `POST /api/v1/admin/youtube-auto-import/creator-preview` 预览，`POST /api/v1/admin/youtube-auto-import/creator` 重新核对频道、收录状态及视频 ID。任务保存频道和清单到 `creator_target`，仅处理清单中的视频。两个接口每次处理一个频道，批量添加由页面逐个调用。进度和失败原因见下方「自动导入」。失败后可重新预览补抓。
- 新博主至少一个视频成功入库才会显示。默认继续定时追踪。取消「后续新视频自动导入」后，本次视频的 `raw_payload.channel.follow_uploads` 为 false。只有全部记录都明确关闭时才跳过该频道，之后手动导入常规 JSON 会恢复追踪。
- 上线顺序为先应用 `20261218090000_youtube_creator_backfill.sql`，再部署后端、在 `side-projects/youtube-notes` 执行 `./install_worker.sh` 更新 Mac worker 到 v3，最后部署 Web。须配置 `YOUTUBE_DATA_API_KEY` 或支持 YouTube Data API 的 `GOOGLE_API_KEY`。旧 worker 不会领取单频道任务。
- 批量添加另需先应用 `20261219090000_youtube_creator_queue.sql`（放开全局只能有一个排队任务的限制），再部署后端和 Web；worker 不用更新。迁移前只能排一个任务，其余博主会被误报为已在排队。

## 组成

| 部分 | 位置 | 做什么 |
| --- | --- | --- |
| 本地 worker | `side-projects/youtube-notes/auto_import.py`（`./start.sh worker`） | 每分钟向后端领取任务；有任务时读取网站未追踪视频（同 `batch untracked`），本地获取字幕（同 `batch run --transcript-only`，无字幕用 MLX Whisper），逐个把字幕发给后端，并轮询到该视频分析完成 |
| 后端 | `kolvex-backend-py/app/services/youtube_auto_import.py`、`app/api/routes/youtube_auto_import.py` | 管理排队、定时、进度；用 DeepSeek 分析字幕，再走与「JSON 导入」相同的校验和写入（`YouTubeStockOpinionService.upload_import`） |
| 管理后台 | `/dashboard/admin?tab=youtube`（「博主内容」→「YouTube 导入」→「自动导入」） | 显示定时、worker 是否在线、全部排队和运行中的任务、最近 5 次已结束的运行与每个视频结果；「立即运行」 |

字幕需要在 Mac 上获取（YouTube 常拦截云服务器 IP，Whisper 依赖 Apple Silicon），所以 worker 跑在本地；DeepSeek Key 只在后端。

## 运行规则

- 同一时间最多一个任务在运行；「立即运行」和定时任务合计最多一个排队或运行中；添加博主的任务每位博主最多一个，按创建顺序执行（均由数据库唯一索引保证）。「立即运行」冲突时返回 `run_in_progress`；只有添加博主的任务时可以点，排在它们后面。
- 定时：每天 `YOUTUBE_IMPORT_SCHEDULE_TIME` 里的每个时间（逗号分隔，默认 `06:30,16:30,21:00`，`YOUTUBE_IMPORT_TIMEZONE` 默认 `America/Los_Angeles`）各跑一次。过了某个时间点后，worker 第一次领取任务时创建该时间点的任务；同一天同一时间点最多一个（数据库唯一索引）。错过多个时间点时只补跑当天最近的一个；电脑休眠到第二天才唤醒时，前一天的不补跑（下一次运行仍会处理所有未追踪视频）。上一个任务还没跑完时，下一个时间点的任务等它结束后再创建，并排在已排队的博主任务之后。
- worker 30 分钟没有心跳，任务标为失败；worker 重启后会继续它正在运行的任务，已导入的视频不重复分析。
- 结果：全部成功 →「完成」；部分视频字幕或分析失败 →「部分失败」；没有任何导入且有失败 →「失败」。没有新视频也算完成。
- 分析在后端后台执行：提交字幕立即返回 202，worker 每 5 秒查询一次结果。不能让请求一直等到分析结束，因为 Railway 会在 5 分钟时切断单个请求，而长字幕的分析可能超过 5 分钟。单个视频最多分析 15 分钟。
- 后端部署期间的 502 / 断线，worker 会重试最多 5 分钟。重复提交同一视频不会同时分析两次，本次运行已导入的也不会再分析。部署打断正在进行的分析时，该视频记为「分析或导入失败」，其余视频继续，下次运行会重新处理它（不自动重新调用付费模型）。
- 分析结果里的博主和视频身份一律以 worker 提供的元数据为准，不用模型输出；导入时照常按 YouTube 核对发布时间和频道。后端连不上 YouTube（Data API 未开通且网页被限流）时，发布时间改用 worker 提供的值：它来自网站「未追踪视频」接口，本身已经核实过。手动 JSON 导入没有这个退路。
- 追踪名单来自已入库且允许追踪的视频。管理员在「YouTube 观点」删除某个博主后，自动导入不再追踪该博主；删除时正在运行的任务会跳过该博主剩余的视频，记为「该博主已在管理后台删除，未导入」，不再调用付费模型。重新手动导入该博主的任一视频即恢复追踪。
- 模型没有明确个股观点时返回 `opinions: []`。自动导入和手动 JSON 导入都会保存视频摘要，计为已收录视频，个股观点数为零。即使新博主的首条视频只有摘要，同一任务也会继续处理其余视频。重新导入同一视频时，摘要与个股观点按最新结果替换。

- 同一次分析还会抽取个股以外的「话题观点」（宏观、利率、资金、行业等），在个股观点入库后写入 `youtube_topic_views`，每条附字幕原文并由后端核对；运行结果里每个视频记 `topic_view_count`、`topic_view_dropped`。话题观点写入失败只记在结果里，视频仍算导入成功。规则见 [topic-views.md](topic-views.md)。

## 补抓历史任务漏掉的视频

如果新博主的首条视频显示「已导入 · 无明确个股观点」，后续视频却提示博主已删除，且确认管理员没有删除该博主，旧版清理逻辑可能已误删首条摘要。修复不会回填历史数据。部署新版后端后，在「添加 YouTube 博主」重新识别同一频道，选择能覆盖原视频的范围，核对缺失清单和追踪选项。首条视频也可能在清单中。识别不调用模型，确认导入会对缺失视频重新付费分析。

## 配置

后端（Railway 主服务）：

| 变量 | 说明 |
| --- | --- |
| `YOUTUBE_IMPORT_WORKER_TOKEN` | worker 共享密钥，空则整个功能关闭 |
| `DEEPSEEK_API_KEY` | 已有 |
| `YOUTUBE_IMPORT_MODEL` | 默认 `deepseek-v4-pro`（DeepSeek 接口目前只接受 `deepseek-v4-pro` 和 `deepseek-flash`） |
| `YOUTUBE_IMPORT_SCHEDULE_TIME` / `YOUTUBE_IMPORT_TIMEZONE` | 定时时间（逗号分隔的 `HH:MM`，默认 `06:30,16:30,21:00`）与时区 |

数据库迁移：`kolvex-backend-py/supabase/migrations/20261221090000_youtube_topic_views.sql`（话题观点，须先于后端部署应用）、`20261116150000_youtube_auto_import.sql`、`20261126080000_youtube_auto_import_schedule_slots.sql`（每个时间点一个定时任务；须先于后端部署应用）（两张表只允许 service role 访问，未开放 RLS 策略）。

worker 和后端的接口要配套：改动涉及两边时，先等后端部署完成，再运行 `./install_worker.sh` 更新本地 worker，期间不要触发运行。

本地 worker：见 `side-projects/youtube-notes/README.md`「自动导入」。

## 接口

- 管理员：`GET /api/v1/admin/youtube-auto-import/status`、`POST /api/v1/admin/youtube-auto-import/run`
- worker（请求头 `X-Worker-Token`）：`POST /api/v1/youtube-auto-import/worker/claim`、`/runs/{id}/heartbeat`、`/runs/{id}/videos`（提交，返回 `processing`）、`/runs/{id}/finish`；`GET /runs/{id}/videos/{video_id}`（结果：`processing` / `imported` / `failed` / `interrupted`）

## App

App 管理中心未移植这个面板（见 `kolvex-mobile/MIGRATION.md`）。
