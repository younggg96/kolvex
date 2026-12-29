# X 博主内容

入口：博主观点 → X（`/dashboard/x-opinions`）。支持博主资料、原文时间线、股票标签筛选、分页与来源链接。所有保存和导入操作都由现有管理员权限保护，读取使用公开内容接口。

## 安装

1. 在目标 Supabase 数据库执行 `kolvex-backend-py/migrations/20261030022953_x_creator_content.sql`。迁移新增 `x_creators`、`x_posts` 和事务导入函数，不改动旧 Twitter 表。
2. 后端配置 `SUPABASE_URL` 和 `SUPABASE_SERVICE_KEY`，前端配置 `NEXT_PUBLIC_BACKEND_API_URL`，按仓库说明启动或部署前后端。
3. 管理员登录后打开「管理员 → X 内容」（`/dashboard/admin?tab=x`）。保存博主用户名、名称和简介；保存相同用户名会更新其资料。X 阅读页不再展示管理表单。
4. 选择 JSON 文件，查看校验预览，再点击「导入推文」。导入会自动添加文件内缺失的博主资料，已有资料保持不变。之后可按用户名保存显示名称和简介。

迁移已应用至 Kolvex 的 Supabase 项目；自动采集首轮已写入数据。线上展示需要同时发布前端页面与后端 API，数据库迁移与应用部署是独立步骤。

## 导入格式

支持推文对象数组，或包含 `posts` 数组的导出对象。每批 1 至 500 条，最多 2 MB。必填字段：

| 字段 | 说明 |
| --- | --- |
| `id` | 十进制字符串；不接受 JSON 数字，避免精度损失 |
| `author_username` | X 用户名，可带 @；统一以小写存储与筛选 |
| `published_at` | 包含时区的 ISO 8601 时间，存储为 UTC |
| `text` | 原始正文，最多 50000 字符 |

可选字段：`url`（必须与博主及推文 ID 一致）、`cashtags`（股票代码数组，不提供时从正文 `$TICKER` 标签提取）、`metrics`（`replies`、`reposts`、`likes`、`bookmarks`、`views` 的非负整数或 null）、`quoted_texts`（引用文本数组）、`media_links`（X 图片或视频页面链接数组）、`truncated`、`pinned`。

`side-projects/x-posts/data/MentoviaX-2026-10-26.json` 的现有导出兼容此格式；原始数据仍由该目录的 gitignore 排除，未打包进前端。批内重复 ID 报错；已存在于数据库的 ID 跳过，不更新原文、互动数或发布时间。整个批次在一个数据库事务中写入，失败会整体回滚。重试不会生成重复推文。

用户名更新只影响显示资料，不迁移 X 改名后的历史身份。当前按推文发布日期倒序排列；置顶标记只保留为来源字段，不改变排序。

## API

前端同源代理 `/api/x-content/*` 对应后端 `/api/v1/x-content/*`。

| 方法 | 路径 | 权限与用途 |
| --- | --- | --- |
| GET | `/creators` | 公开读取已保存博主 |
| GET | `/posts?author=mentoviax&ticker=TSLA&limit=20&offset=0` | 公开筛选和分页；limit 上限 100 |
| POST | `/creators` | 管理员保存 username、display_name、bio |
| POST | `/validate` | 管理员校验完整批次，返回数量、博主、股票和截断条数 |
| POST | `/upload` | 管理员原子导入，返回 total、inserted、skipped |

表启用 RLS，并显式授予匿名/登录角色 SELECT。浏览器角色没有表写入和导入 RPC 执行权限；服务端通过现有 `verify_admin` 后才执行写入。服务端密钥不进入前端。

## 每日情绪

已入库推文每天自动汇总成一份情绪日报，见 [x-sentiment.md](x-sentiment.md)。

## Web 博主浏览

桌面和手机网页共用大头像横滑栏，样式与「动态」一致：没有头像时显示名称首字母；按浏览器本地时间，昨天 0 点至今有新推文的博主带绿色描边和条数角标，并按最新一条推文的时间排在最前面，其余博主保持原顺序（`GET /api/v1/x-content/activity?since=<ISO>` 返回 `counts` 和按最新推文排序的 `order`，`since` 最多往前 3 天；请求失败只隐藏角标、不调整顺序）。选中博主会按作者筛选原帖，并在头像栏下显示该作者的 AI 分析。展开分析可以查看生成时间、观点依据、风险和原帖。「全部博主」恢复全部原帖。

## 帖子媒体

应用 [X 媒体迁移](../kolvex-backend-py/supabase/migrations/20261120013121_x_post_media.sql) 后，本机 `sync.py finish` 会把已入库帖子在渲染页面中暴露的公开图片、MP4 和视频封面下载到 `x-post-media` 存储桶。存储桶只供服务端写入，阅读端通过公开文件地址加载。每个文件按推文 ID 和来源去重。下载校验包括 CDN 主机、来源归属、文件类型和大小，图片上限 10 MiB，视频上限 40 MiB。暂时失败的归档任务会在后续轮次重试。

`GET /posts` 返回已归档的 `media_assets`。Web 在原帖下展示图片，可打开完整图像；已归档的 MP4 可在页面内播放。X 播放器只暴露浏览器内视频地址时，Web 展示可取得的公开封面并链接回原帖。旧帖原有的 `media_links` 仍可打开。App（2026-12-27）同样在原帖下显示图片（点开完整图片），多张时两列排列；App 没有视频播放器，视频显示封面和「在 X 观看视频」，点了打开原帖。历史帖会随再次采集补齐可观察到的媒体，不自动回扫整个历史。

## 逐帖 AI 摘要与股票相关性

应用 `supabase/migrations/20261119221645_x_post_ai_analysis.sql` 后，新导入的完整推文会在原子导入时进入分析队列。每轮本机 `sync.py finish` 先确认入库并更新符合条件的采集检查点，再使用后端 `DEEPSEEK_API_KEY` 调用 DeepSeek V4.1 Flash（`deepseek-flash`，关闭思考模式）分批处理。下一轮继续处理仍待分析的帖子，即使本轮没有新增；迁移前的历史帖不自动回填。某一批模型返回格式无效时，这一批会逐条重试；单条仍无效的帖子记为失败（`status: failed`，无摘要），不再留在队列里，以免一直挡住当天的每日情绪。其他错误（HTTP、网络）本轮停止，未处理的帖子留到下一轮。

`GET /posts` 的 `ai_analysis` 可为历史帖的 `null`、待分析状态、分析失败状态（不显示），或包含中英文摘要、相关性、模型和分析时间的完成状态。Web 和 App 在原帖下显示摘要，对 `low` 标注「股票相关性低」，对 `uncertain` 标注「股票相关性不明确」。政治新闻、个人内容或顺带提及股票可被标为低相关，具体公司、交易、股市或有明确股市影响的事件可被标为相关。只有外链或媒体线索时可标为不明确。分析读取原文和有限的引用文字，不访问外链，不改变原帖、股票标签或现有筛选。

模型或分析保存失败时，已入库的原帖仍可阅读，待分析记录留在队列里。完成的分析不会在后续轮次重复生成。浏览器采集与内容阅读本身不触发分析调用。

## 阅读翻译

中文网页优先显示后台已准备的正文和引文译文，缺少预译文时只为进入视口附近的帖子请求即时翻译。排队等待不计入单次请求的超时；加载失败时仍显示原文，可手动重试。译文仅用于阅读，数据库保留原始正文。股票标签和可识别的 HTTPS 链接在翻译时保留。网页和 App 共用 [内容翻译接口](content-translation.md)。App（2026-12-28）同样优先显示预译文，可切回原文；缺少预译文时不自动翻译，由读者点「翻译」。

## 当前边界

默认采集入口为本机 LaunchAgent（`run.sh install`），默认每 2 小时在用户已登录 X 的 Aside 浏览器里读取公开时间线（`aside mcp` 的 `repl` 工具逐步执行固定脚本），不调用 AI 操作浏览器。每轮读取采集名单和检查点，导入公开正文后执行 DeepSeek 分析并归档媒体，与 `sync.py finish` 共用同一段处理。Codex 自动化 `x-kolvex` 改为手动备用，应保持停用。2026-12-02 起不再使用专用 Chrome 或日常 Chrome 常驻连接；Aside 浏览器配置写在 `~/Library/Application Support/Kolvex/aside.json`，与小红书、恐慌贪婪采集共用。启动时若浏览器配置与后台服务断开，采集器会尝试在 macOS 后台打开 Aside，等待 5 秒后用原配置重连一次。仍不可用时本轮记为 `aside_unavailable`。说明见 [本地工作流](../side-projects/x-posts/README.md#aside-自动同步默认)。

采集名单和每轮上限由「管理员 → X 内容 → X 采集」（`/dashboard/admin?tab=x`）管理：可添加账号（支持批量：一次粘贴最多 200 个用户名或 x.com 链接，按换行、空格或逗号分隔；有任何一条无效就整批不添加；批量添加会把已关闭的账号重新开启）、逐个开关、修改每个账号每轮最多帖子数和滚动次数，下一轮生效；关闭只停止后续采集，已导入推文保留。每行的删除按钮（需二次确认，不可恢复）会依次关闭采集、删除该博主已存档的媒体文件、全部推文（含 AI 分析）和博主资料；该账号在 `x_crawl_sources` 里保留为关闭并记下 `deleted_at`（迁移 `20261127120000_x_crawl_sources_deleted.sql`），名单界面不再显示，`sources.json` 里的同名账号也不会被重新采集；迁移执行前删除会直接报「缺少迁移」且不删任何数据。之后在添加框里重新添加会清除删除标记并开启，只导入新帖。数据存在 `x_crawl_sources`、`x_crawl_settings`（迁移 `kolvex-backend-py/supabase/migrations/20261126120000_x_crawler_settings.sql`，迁移会带入现有全部博主和本地名单；两表仅服务端可读写），接口为管理员专用的 `GET /api/v1/admin/x-crawler`、`PUT /admin/x-crawler/settings`、`POST /admin/x-crawler/sources`、`POST /admin/x-crawler/sources/batch`（`{"usernames": [...]}`，1–200 个）、`DELETE /admin/x-crawler/creators/{username}`。采集时名单 = 后台开启的账号 + `sources.json` 里后台从未出现过的账号；后台关闭的账号即使在 `sources.json` 里也跳过；入库前再按后台名单检查一次，已关闭或已删除账号的导出不上传（文件保留，重新开启后才上传），所以正在进行的一轮也不会把刚删除的博主导回来。迁移未执行时保持旧行为：合并 `sources.json` 和数据库 `x_creators`，上限取 `sources.json`。仅在获准导入时写入生产数据库，数据库确认后才更新检查点。采集失败仍处理已完成导出；登录失效、正文暂时取不到和未达到旧边界都保留旧检查点。订阅者专属帖和经详情页确认只有引用内容的帖不入库，但不再阻止检查点推进。每次打开博主主页时还会读取公开主页的头像（仅接受 `pbs.twimg.com/profile_images/`）、显示名称和简介，存为本轮目录的 `<账号>-profile.json`；推文入库后只补空字段（头像为空、名称仍等于用户名、简介为空），不覆盖后台手动填写的值，也不为还没有推文的账号新建博主，已关闭账号跳过。补全失败只在 `workflow.json` 的 `profiles.errors` 记录错误类型，不影响推文入库。工作流详见 [采集规程](../side-projects/x-posts/COLLECTOR.md)。

运行依赖本机、Node.js、正在运行的 Aside（CLI 已登录）、Aside 里已登录的 X 会话和网络。关机、休眠、登录限制或页面变化可能中断采集。互动数是采集时快照，缺失值保持 null。浏览器采集是确定性脚本；数据库导入沿用确定性校验，原始正文保持不变。覆盖范围由导出决定，无法视为完整历史。

## 验证

- `cd kolvex-backend-py && venv/bin/python -m unittest tests.test_x_content tests.test_youtube_creator_admin -q`
- 前端新增文件通过 Next ESLint；新增 TypeScript 文件无类型错误。
- 隔离 PostgreSQL 15 验证迁移、25 条真实快照导入、重复导入、错误批次回滚、公开读取与禁止匿名写入/RPC。
- 本地临时预览验证桌面和 390px 手机宽度、TSLA 筛选、空结果、第二页五条推文、错误提示与重试。预览使用真实测试数据库和临时读取适配器；不等同于已登录管理员端到端验证。
- 发布前已补齐 `MarketEventCalendar.tsx` 缺失的滚动引用、状态、处理函数及图标；完整生产构建通过。全项目 UI 审计另有设置页、Reddit select 所有权与全局滚动条的既有问题，新增 X 文件无审计报告项。

## 自动采集验证记录

2026-10-29（洛杉矶）：已启用本机每小时采集。首轮浏览器回溯到上次已知的非置顶检查点，捕获 124 条推文，其中 21 条通过详情页补全，导入新增 123 条。加上此前导入的 25 条，数据库当前合计 148 条、1 位博主。SQL 复查两表 RLS 均启用，匿名角色不能写表或调用导入 RPC；新 X 对象没有出现在安全 Advisor 的问题列表中。

新增 10 项同步测试覆盖提交失败、重复提交、限量回溯、置顶停止条件、旧检查点和博主名单合并；4 项 DOM 提取器测试覆盖作者归属、引用归属、精确计数和截断检测。

## AI 聊天

AI 聊天的博主 Agent 和市场热度 Agent 通过 `get_x_creator_posts` 读取同样的推文（按账号、股票、关键词，带链接和入库时的 AI 摘要），见 `kolvex-backend-py/app/agent/README.md` 第 3 节。
