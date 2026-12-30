# CNN 恐慌与贪婪指数

Web「市场概览」右侧栏顶部（自选股上方）显示最新 CNN Fear & Greed Index 分数、观察日期和最近一个月的走势（以最新观察日期往前推一个自然月）。分数下方是一条横向分档刻度，带分数标记，按 CNN 的五档区间（0–25、25–45、45–55、55–75、75–100）分段，只有当前档着色，与市场风险指标共用配色：恐慌 / 极度恐慌时分数、当前档和标记用 `--negative`，贪婪 / 极度贪婪用 `--primary`，中性时分数为正文色、当前档和标记用 `--primary`。市场风险页「大盘状态」里的恐慌与贪婪用同一套颜色。分数范围为 0 至 100。评级按 CNN 原始评级展示，留空时只显示分数。页面链接至 [CNN 指数原页](https://www.cnn.com/markets/fear-and-greed)。

市场指数卡片中的 Cboe VIX 沿用原来的自动行情来源。生产库中曾为手动 VIX 方案创建空表 `vix_daily_bars`，对应迁移保留以匹配线上记录。CNN 指数的数据由本机脚本在 Aside 浏览器里自动同步，管理员 CSV 导入保留作补数和纠错。

## 自动同步（本机 Aside 浏览器）

CNN 拒绝普通 HTTP 客户端，所以由本机 Aside 浏览器（`aside repl`，不调用模型）打开 [CNN 指数页](https://www.cnn.com/markets/fear-and-greed)，等页面请求图表数据（`production.dataviz.cnn.io/index/fearandgreed/graphdata`）后，在页面里再取一次同一地址，原样发给后端。

| 部分 | 位置 | 作用 |
| --- | --- | --- |
| 本机脚本 | `side-projects/fear-greed/collect.py`（`./start.sh`） | 在 Aside 新标签页打开 CNN 页面（用完即关），取出图表 JSON，带 `X-Worker-Token` POST 给后端。没截到数据或后端拒绝时以非零状态退出，不写任何数据 |
| 定时 | `side-projects/fear-greed/install_worker.sh [分钟]` | 安装 macOS LaunchAgent `app.kolvex.fear-greed`，登录后立即跑一次，之后每 60 分钟（可改，最少 15）跑一次。macOS 不允许 launchd 任务读写 `~/Documents`，安装脚本会把采集器和 `.env.worker` 复制到 `~/Library/Application Support/Kolvex/fear-greed-worker/` 运行，日志在该目录的 `logs/collect.log`；改了代码或 `.env.worker` 后重新运行安装脚本。Mac 休眠时不跑，唤醒后补跑 |
| AAII | 同一脚本 | 每 12 小时另读一次 AAII 散户情绪调查表，两者互不影响，日志行以 `AAII` 开头，见 [market-risk/README.md](market-risk/README.md) |
| 后端 | `POST /api/v1/fear-greed/worker/cnn` | 校验 `FEAR_GREED_WORKER_TOKEN`（为空则返回 503，整个功能关闭），解析后按日期 upsert，`updated_by` 为空表示自动同步 |
| 管理后台 | `/dashboard/admin?tab=fear-greed` 顶部 | 显示是否开启、最新一天的日期 / 分数 / 来源（自动同步或管理员导入）/ 更新时间；开启时超过 24 小时没更新会提示检查 Mac |

解析规则（`parse_cnn_graph`）：
- 历史点 `x` 为 UTC 零点的毫秒时间戳，取该 UTC 日期为交易日；当前读数 `fear_and_greed.timestamp` 带真实时间，换算为美东日期。同一天以当前读数为准。盘中每次同步会覆盖当天的值，收盘后的最后一次即为当日收盘值。
- 每次写入 CNN 返回的全部历史（约一年、250 个交易日），首轮同步即完成回填。会覆盖同日期的管理员导入值。
- 只保存 NYSE 交易日（复用 `app/services/market_risk/calendar.py`）。CNN 在美东 19:00（UTC 零点）后会先建下一天的点并沿用上一个收盘值，所以非交易日（周末、节假日）的点、当天美东 09:30 开盘前的点、晚于今天的点都丢弃，避免把沿用值记成新一天的观察。
- 评级统一成小写，不在五档内的评级存为空，分数照常保存。
- 结构不对、任一点日期或分数无效（非数字、超出 0–100）时整份拒绝（422），不写入任何一行，避免 CNN 改格式后写进半解析的数据。

上线步骤：
1. 在 Railway API 服务设置 `FEAR_GREED_WORKER_TOKEN`（随机长字符串），部署后端和 Web。
2. 在 Mac 上：`cd side-projects/fear-greed && ./setup.sh`，复制 `.env.worker.example` 为 `.env.worker` 并填写 `KOLVEX_API_URL`、`KOLVEX_WORKER_TOKEN`。
3. `./start.sh --dry-run` 试抓（不写库），再 `./start.sh` 同步一次，确认后台显示「自动同步」，最后 `./install_worker.sh`。
4. 需要 Aside 正在运行、Aside CLI 已登录（`aside login`）。浏览器配置读 `~/Library/Application Support/Kolvex/aside.json` 的 `profile`（与 X、小红书采集共用），也可用环境变量 `KOLVEX_ASIDE_PROFILE` 覆盖；CLI 默认 `~/.local/bin/aside`，可用 `KOLVEX_ASIDE_BIN` 指定。Aside 没开或连不上时本轮失败退出、不写库，下一轮再试。

## 手动导入（补数 / 纠错）

1. 打开 Web「管理后台 → 恐慌与贪婪」(`/dashboard/admin?tab=fear-greed`)。
2. 上传 UTF-8 CSV，或把 CSV 内容粘贴到编辑框。表头为 `DATE,SCORE`，也可用 `DATE,SCORE,RATING`。日期使用 `YYYY-MM-DD`，不能晚于美东当天。每批最多 512 KB 和 10,000 条。可选评级为 `extreme fear`、`fear`、`neutral`、`greed`、`extreme greed`。
3. 点「校验 CSV」，核对条数和日期范围，再点「确认导入」。同一批次中重复日期会使校验失败。已导入日期可以重新导入覆盖，同一行的评级留空则清除旧评级。

## 接口和上线

- `GET /api/v1/market/fear-greed` 返回最近 90 条记录，按日期升序排列。空表返回空数组，读取失败返回 503。
- `GET /api/v1/admin/fear-greed/status`（管理员）返回 `worker_configured` 和最新一天的 `date`、`score`、`updated_at`、`source`（`worker` / `admin`）。
- `POST /api/v1/admin/fear-greed` 接收 CSV，`?validate=true` 只校验不写入。正式导入由后端校验管理员权限，按日期在一个批次中写入，记录导入人和时间。
- 生产 Supabase 已应用 `20261120085843_fear_greed_observations.sql`。不需要新迁移。Web 2026-12-29 起显示在「行情 → 市场情绪」的「大盘状态」里（走势随页面区间切换，默认近 6 个月，2026-12-30），市场概览的「市场速览」只写一行读数。App 仍在「行情 → 市场概览」股票观察下方显示只读卡片（`kolvex-mobile/src/components/FearGreedCard.tsx`），横向拖动近一个月走势可查看当天的分数、评级和分档（2026-12-29，`ScrubLine.tsx`），竖向滑动仍滚动页面，松手回到最新读数。

## AI 聊天

AI 聊天的宏观和市场热度 Agent 通过 `get_fear_greed` 读取同一份数据（最新读数、约一周前和一个月前的变化、最近 10 个点；超过 4 天没有新读数标为过期），见 `kolvex-backend-py/app/agent/README.md` 第 3 节。
