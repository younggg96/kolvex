# 小红书每日情绪 · 本机自动采集

每天由本机定时任务（macOS LaunchAgent）在**你已登录小红书的 Aside 浏览器**里读取小红书搜索结果，再用 DeepSeek V4.1 Flash（`deepseek-flash`）给帖子标情绪、归纳话题，经过与后台导入**相同的校验**后写入 `xhs_daily_sentiment`。功能说明见 [docs/xhs-sentiment.md](../../docs/xhs-sentiment.md)。

浏览器操作不调用任何模型；模型只看采集到的文字，不操作浏览器。

## 浏览器：Aside

`collect.mjs` 启动 `aside mcp`，只调用其中的 `repl` 工具，在 Aside 的**新标签页**里逐步执行固定的 Playwright 式步骤（通用接口见 [`side-projects/aside/aside-page.mjs`](../aside/aside-page.mjs)），跑完关掉这些标签页，不碰你自己的标签，也不退出 Aside。不调用 Aside 的 AI（`exec`）。和 X 采集各自开会话，同时运行也互不等待。

前提：

- Aside 正在运行，`aside` CLI 已登录（`aside login`），默认路径 `~/.local/bin/aside`（可用 `KOLVEX_ASIDE_BIN` 指定）。
- `~/Library/Application Support/Kolvex/aside.json` 的 `profile` 指向已登录小红书的浏览器配置（与 X、恐慌贪婪采集共用；可用 `KOLVEX_ASIDE_PROFILE` 覆盖）。
- 21:30 时 Aside 开着。连不上 Aside 时当天这次记为 `browser_unavailable`（原因 `aside_unavailable`），不写库；当天还可再试一次。
- 旧方案（借用 X 的日常 Chrome 常驻连接）已移除。

## 首次设置

```bash
# 1. 安装定时任务（复制运行文件到 ~/Library/Application Support/Kolvex/xhs-worker/）
./side-projects/xhs-daily/run.sh install

# 2. 先试一轮：只采集，不调模型、不写库，看 data/run-*/raw.json
./side-projects/xhs-daily/run.sh run --force --no-ai

# 3. 再试一轮：采集 + DeepSeek + 校验，结果写到 data/run-*/digest.json，不写库
./side-projects/xhs-daily/run.sh run --force --dry-run
```

`install` 需要后端 `.env` 里有 `SUPABASE_URL`、`SUPABASE_SERVICE_KEY` 和 `DEEPSEEK_API_KEY`，会写进运行目录下权限为 600 的 `.env`。运行目录的路径是 `~/Library/Application Support/Kolvex/xhs-worker/side-projects/xhs-daily/`（`data/`、`state/` 都在这里）；仓库里的 `run.sh` 安装后会自动转发过去。改了代码后需要重新 `install`。

## 调度规则

- LaunchAgent 每天**本机时间 21:30** 触发，**22:30** 再唤醒一次：当天已完成就跳过，21:30 那轮失败（如浏览器被占用）时作为第 2 次尝试（本机是太平洋时间）。错过的日子无法事后补生成。如果电脑在 21:30 正在休眠，launchd 会在唤醒时补跑；但唤醒时间如果已经过了午夜（早于 21:00），这一轮会跳过，不拿新一天清早的少量帖子凑数，那一天就缺数据。
- 管理后台的「立即运行」由本机上报器启动手动 LaunchAgent，跳过 21:00 的时间检查，仍计入当天尝试次数，当天已完成时跳过。更新时先重新运行本目录的 `run.sh install`，再更新本机上报器。
- 想改时间，改 `workflow.py` 的 `RUN_TIME` / `RETRY_TIME`，再重新 `install`。
- 每天最多尝试 2 次。遇到**验证码、安全验证或登录页**，当天直接停止，不重试，也不尝试绕过。需要你在 Chrome 里手动处理，然后运行 `run.sh run --force`，或者等第二天。
- 当天如果管理员已经在后台手动导入过，采集器不会覆盖，采集前和写库前各查一次。反过来，管理员之后再导入同一天，会覆盖自动结果。
- 任何一步失败（采集不完整、模型输出不完整、校验不通过）当天都不写库，页面上就是缺这一天。

## 采集内容

| 步骤 | 内容 |
| --- | --- |
| 搜索 | 默认关键词：美股、美股行情、美股投资、纳斯达克、标普500（只用大盘和泛美股词，不用个股名，避免像「特斯拉」那样搜出一堆买车帖）；尝试切到「最新」排序，每个关键词翻 4 屏，按 note_id 去重 |
| 深读 | 优先选 24 小时内、赞数高、带 `xsec_token` 的 5 篇，打开详情页读正文和前 15 条热评 |
| 隐私 | 评论只读原文和赞数，**不读**评论人昵称、头像、IP 属地 |
| 版权 | 正文只发给模型做归纳，不入库；入库的出处只有标题和链接 |

| 个股讨论 | 每日情绪采完后再搜：美股看多、美股看空、美股加仓、美股做空、美股个股，另读最多 15 篇正文。单独存进 `raw.json` 的 `stock_posts` / `stock_deep_reads`，**不计入每日情绪**，只给下面的「个股多空 Top10」用。这一步遇到验证码或出错就停下，只记 `stock_step_stopped:<原因>` 警告，当天的情绪日报照常生成 |

关键词和数量可以在运行目录放一个 `config.json` 覆盖：

```json
{ "keywords": ["美股", "美股行情", "美股投资", "纳斯达克", "标普500"], "scrollsPerKeyword": 4, "deepReads": 5, "commentsPerPost": 15, "stockDeepReads": 15 }
```

`"stockKeywords": []` 可以关掉个股讨论这一步。

## 页面上的「看好的股票」（每天，自动）

每日情绪写库成功后，`workflow.py` 再让 DeepSeek 给这一轮近 7 天的帖子标「股票 + 看多 / 看空 / 中性」，写入 `xhs_stock_views`，供小红书页面的排行使用。结果记在 `workflow-result.json` 的 `stock_views`（写入行数，或 `failed:<原因>`）；失败不影响当天的情绪日报。

上线顺序：先在生产库应用迁移 `20261229090000_xhs_stock_views.sql`，再部署后端和 Web，最后重新运行 `run.sh install`。

## 个股多空 Top10（每周，手动运行）

`stocks.py` 用本机保留的 `raw.json` 统计上一周小红书集中看多 / 看空的美股，再算它们接下来一周的涨跌幅。不写数据库，不在定时任务里，也没有页面。

```bash
cd side-projects/xhs-daily
# 只看有多少帖子可用，不调模型
../../kolvex-backend-py/venv/bin/python stocks.py --week 2026-12-14 --no-ai
# 生成名单并算涨跌幅（调用 DeepSeek，会产生费用）
../../kolvex-backend-py/venv/bin/python stocks.py --week 2026-12-14
```

- `--week` 填要跟踪的那一周的周一。名单来自**前 7 天**（北京时间周一到周日）发布的帖子，涨跌幅是上周最后收盘到本周最近一个收盘。
- 名单第一次生成后就固定，存在运行目录的 `data/stocks/<周一>.json`；之后再运行只刷新涨跌幅，不会看着结果重新选股。要重新统计，删掉这个文件。
- 模型逐帖给出「股票 + 看多 / 看空 / 中性」，必须附上帖子里点名该股票的原文，原文对不上就丢弃。指数和常见 ETF 不算。
- 排名由脚本算：同一作者对同一只股票只算一次（取最近一次明确观点），按「看多人数 − 看空人数」排序；一边少于 3 位作者不进榜，不够 10 只就少列，不凑数。
- 每只股票都带出处帖子的标题和链接。缺行情时涨跌幅和组均值留空。
- 这里的 DeepSeek 调用没有写进后台的 API 用量（写用量需要连生产库）。

## 防编造

模型只负责打标签和分组，最终的 JSON 由 `digest.py` 拼出来：

- 五档计数由脚本按模型的逐条标签累加。只要有一条帖子没拿到标签，整轮就失败，不会猜。
- 话题出处只能是当天采到、且被判为美股相关的 note_id，链接由脚本根据卡片地址重建；模型编出来的 ID 一律丢弃。没有出处的话题直接删掉。
- 评论摘录只能引用采集到的评论 ID，原文由脚本填进去，模型不能改写。
- 话题的评论数只有在所有成员帖都打开过时才填，否则填 `null`，不拿部分和充数。
- `limitations` 固定写明「由 AI 自动生成」以及热评是抽样。

## 常用命令

```bash
./side-projects/xhs-daily/run.sh status           # 最近一轮结果
./side-projects/xhs-daily/run.sh run --force      # 立即跑一轮（会写库）
./side-projects/xhs-daily/run.sh schedule-status  # launchd 状态
./side-projects/xhs-daily/run.sh pause            # 暂停，再次 install 恢复
./side-projects/xhs-daily/run.sh uninstall        # 卸载
```

## 测试

```bash
cd side-projects/xhs-daily
../../kolvex-backend-py/venv/bin/python -m pytest test_digest.py test_workflow.py test_stocks.py
node --test collect.test.mjs
```

## 已知局限

- 2026-12-02 改到 Aside 后实测（只采集，不调模型、不写库）：一轮约 3.5 分钟，5 个默认关键词共 265 条帖子，全部带 `xsec_token` 链接，「最新」排序成功，5 篇深读都拿到正文和热评，无警告。
- 2026-11-27 在日常 Chrome 里实测（`--no-ai`）：一轮约 3 分钟，当时 4 个关键词（美股、英伟达、特斯拉、纳斯达克）共采到 279–332 条帖子，全部带 note_id、`xsec_token` 链接、作者和时间；5 篇深读都拿到了正文和热评。小红书改版后，`status` 会显示 `empty`，或者带 `no_cards:<关键词>` 警告。
- 同日用一轮采集（266 条）跑通了 DeepSeek 归纳和校验，没有写库：183 条判为美股相关，生成了 12 个话题、5 条传闻，出处全部能回到采集到的帖子。DeepSeek 的 `json_object` 模式要求提示词里出现 "json"，否则返回 400；这类失败的原因会带上 DeepSeek 的报错原文（`deepseek_http_400:…`）。
- 关键词「特斯拉」搜出来的大多是买车、租车帖，基本都会被判为无关（这一轮 70 条里 0 条相关），所以默认关键词改成了不含个股名的通用词；个股讨论会在这些词的结果里自然出现。
- 「最新」排序的做法是悬停 `div.filter` 打开 `.filter-panel`，点击文字为「最新」的 `div.tags`，再确认它变成 `.active` 才算成功。失败时记 `sort_latest_unavailable` 警告，页面的覆盖说明里会写明；当时面板的结构写进 `raw.json` 的 `diagnostics.sort`，方便排查。
- 采集时会在 Aside 里打开新标签页（跑完会关掉）；机器休眠、用户退出登录、或者 Aside 没开时不会采集。
- 小红书风控针对的是 Aside 里登录的那个账号。
