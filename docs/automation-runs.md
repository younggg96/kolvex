# 管理后台 · 自动任务

Web 设置 → 管理后台 →「系统」→「自动任务」（管理后台默认打开这里）可查看任务排程、最近执行时间和结果。点开任务看最多 12 轮，点开每轮看阶段、计数或失败原因；「去管理」跳到该任务对应的管理页（X 内容、小红书情绪、动态、YouTube 导入、恐慌与贪婪、期权异动）。执行时间用太平洋时间，排程保留各任务自己的时区。「刷新」只读取记录。此运维页面不需要移植到 App。

展开任务后可点「立即运行」，不等排程马上跑一轮（动态由外部调度器执行，没有这个按钮）。任务已在运行或已请求时按钮不可用。X、小红书、恐慌与贪婪三个 Aside 浏览器采集任务，在各自页签（「X 内容」「小红书情绪」「恐慌贪婪」）顶部也有同样的「自动采集」区块：排程与下次运行、本机是否在线、「立即运行」和最近执行记录，与 YouTube 导入页的「自动导入」一致。

- YouTube 自动导入：建一轮手动导入，与 YouTube 导入页的「立即运行」相同，worker 一分钟内领取。
- 期权异动：在后端立即跑当天最近一个已开始的时段（美东盘前 / 盘中 / 盘后），非交易时段按盘后跑。
- X、小红书、恐慌与贪婪：后端在 Redis 记下请求（15 分钟内有效），本机上报器下次上报时领取并用 `launchctl kickstart` 启动对应 LaunchAgent，再补报一次状态。本机快照超过 20 分钟没更新时返回「本机上报器离线」。小红书手动请求启动专用 LaunchAgent，任何时段都可开始，占用当天一次尝试。当天已完成、因登录或风控停止、或用完两次尝试时会跳过。更新时先安装小红书 worker，再更新本机上报器。
- X、小红书、YouTube、期权异动的运行会调用 AI 模型，按钮旁 ⓘ 有费用提示。

接口：`POST /api/v1/admin/automation-runs/{job}/run`（`job` 为 `x`、`x-sentiment`（补最近 7 天缺失的 X 每日情绪，见 [x-sentiment.md](x-sentiment.md)）、`xhs`、`fear-greed`、`youtube`、`options`），由管理员鉴权；上报器的 `PUT /automation-reports/mac` 返回 `{"run_requests": [...]}`。

| 任务 | 数据来源 |
| --- | --- |
| X 内容采集 | 本机 launchd 状态及最近执行文件，包含导入和分析计数、未完成账号及已识别的原因；手动执行的 `run.sh sentiment` 补每日情绪也作为一轮显示（运行中实时更新阶段和天数，见 [x-sentiment.md](x-sentiment.md) 2.1） |
| 小红书日报 | 本机 launchd 状态及最近执行文件，包含采集、深读、日报计数、试跑、跳过原因和情绪标注不完整等分析失败原因 |
| 恐慌与贪婪同步 | 本机 launchd 状态及日志中已同步的天数、失败结果 |
| YouTube 自动导入 | 现有后端导入记录、采集端心跳和计划时间 |
| 期权异动 | 现有后端排程配置、成功或跳过的入库记录、未取得数据的标的数量。入库前的异常仍在后端 worker 日志 |
| 动态 | 外部自动任务上报最近执行快照。首次上报前显示「等待上报」 |

本机上报器读取既有运行记录，每分钟上报一次，并执行管理页的「立即运行」请求。20 分钟没收到本机快照时显示「上报已中断」，仍可展开历史。快照在 Redis 保留至最后一次上报后 30 天。记录仅包含结构化的结果、计数及已识别的日志原因，原始日志留在运行主机。

## 配置 Mac 上报器

1. 后端配置独立随机值 `AUTOMATION_REPORTER_TOKEN`，并连接 Redis。此功能无需 SQL 迁移。
2. 在 `side-projects/automation-reporter/.env.reporter` 写入后端根地址 `KOLVEX_API_URL` 和同一个 `AUTOMATION_REPORTER_TOKEN`，将文件权限设为 `600`。使用 FastAPI 后端域名，地址末尾无需 `/api/v1`。
3. 在仓库根目录运行 `python3 side-projects/automation-reporter/report.py mac --dry-run` 预览本机记录，再运行 `python3 side-projects/automation-reporter/install.py` 安装每分钟上报的 LaunchAgent。macOS 不允许 launchd 任务读取 `~/Documents` 下的文件，安装脚本会把 `report.py` 和 `.env.reporter` 复制到 `~/Library/Application Support/Kolvex/automation-reporter/` 运行，错误写到该目录的 `reporter.log`。改了上报器代码或 token 后重新运行 `install.py`。

重启上报器不影响原有采集排程。暂停上报器可通过 `launchctl bootout "gui/$(id -u)/app.kolvex.automation-reporter"`。

## 接入「动态」的外部调度器

为动态单独配置 `PERSON_UPDATES_REPORTER_TOKEN`，该凭证只允许写入动态快照。让已在执行的外部调度器在每轮完成、跳过或失败时，将最近 12 条执行记录按时间倒序报告给后端。

后端接收 `PUT /api/v1/automation-reports/person-updates`，请求头为 `X-Reporter-Token`。也可由运行主机执行 `python3 side-projects/automation-reporter/report.py person-updates --snapshot /path/to/snapshot.json`，从环境读取 `KOLVEX_API_URL` 和 `PERSON_UPDATES_REPORTER_TOKEN`。快照对象支持以下字段。

| 字段 | 值 |
| --- | --- |
| `state` | `external`、`running`、`disabled` 或其他后端支持的调度状态 |
| `schedule` | 可选。可提供 `interval_minutes`，或 `times`（`HH:MM` 数组）与 `timezone`（IANA 时区），以及带时区的 `next_run_at` |
| `runs` | 从新到旧排列，最多 12 条。每条有稳定的 `id`、`status`（`running`、`complete`、`partial`、`failed`、`skipped`、`test`、`queued`）及带时区的 `started_at` 或 `finished_at` |
| `runs[].events` | 可选。每条事件有 `code`，如 `imported`、`error`、`interrupted`，可附整数 `count`。零导入可报告 `imported` 计数为 0 |

同一调度器重试提交相同快照不会增加重复记录。管理页读取走 `GET /api/v1/admin/automation-runs`，每次由 FastAPI 的管理员鉴权校验。上报端点只接受运行记录。
