# 内容分享

入口：Web 各内容卡片上的「分享」按钮 · 公开页 `/share/[id]` · 设置 → 偏好设置 →「我的分享」 · App：博主观点、X 动态、人物动态、AI 回答、期权异动候选、已发布 AI 研究、日报，设置 → 偏好设置 →「我的分享」 · 功能开关：跟随所在功能（无单独开关）

## 用户能做什么

- **分享 AI 回答**：聊天里每条已保存的 AI 回答下有「分享」；也可以**选中回答里的一段文字**，点浮出的「分享所选内容」只分享这一段。可选择是否附上自己的提问。因为聊天是私有内容，弹窗先展示接收者会看到的内容，并提示「任何拿到链接的人无需登录即可看到」，用户点「创建分享链接」后才生成。
- **分享博主观点**（YouTube 观点卡片）、**X 博主动态**、**人物动态**、**期权异动 AI 研究候选**、**已发布的 AI 研究报告**：点卡片上的分享图标直接生成链接。
- **分享日报**：日报页（`/dashboard/briefs`）和单期页在「刷新」旁有「分享」（手机端只显示图标），直接生成链接。快照按分享时的界面语言取对应版本（没有译文时用原文），包含该期**全部文字**：标题、副标题、每个章节的正文、指数、领涨 / 领跌 / 商品、每条新闻的摘要与详情、清单、关键数据、短期 / 仓位 / 长期 / 价格区间影响、相关股票、来源和免责声明，以及头图。「复制文案（含链接）」和邮件里是整期全文，不截断；社交平台预填、链接预览和分享图仍只用标题和摘要。
- **分享单支 YouTube 视频的观点**：在视频列表或博主历史的「按视频」视图，点视频标题行最右侧的分享图标（只有图标，`aria-label` 为「分享视频观点」）。桌面端为居中弹窗，手机端（<640px）为底部 sheet。顶部用「图片 / 文案」分段切换；下方「包含内容」列出视频概括（有概括时）和这支视频的全部已收录股票观点，默认全选，可以逐条勾选、取消全选或恢复全选。预览、PNG 和复制文案只包含所选内容，视频概括排在观点之前，保留博主、视频及美东日期；只选视频概括也可以分享。内容过长时图片自动分页；文案末尾和底部「原视频」链接指向 YouTube。支持系统分享的设备可直接分享图片或文案。操作按钮固定在弹窗底部。
- 生成后，手机端底部弹窗和桌面端居中弹窗都可切换「链接与文案 / 图片」。「链接与文案」预览最多显示三行标题和四行摘要。X、微博、Telegram、WhatsApp、Facebook 和邮件以小图标配横排名称展示。X、微博、Telegram、WhatsApp 和系统文案分享会预填标题、内容摘要与分享链接。X、微博和系统文案使用较短摘要，Facebook 通过链接生成预览。发布由用户在对应应用里确认。可复制链接，或复制含原始来源和链接的文案到微信 / 小红书。浏览器支持系统分享时会显示「更多应用」。
- 「图片」提供独立预览和保存，支持文件分享的浏览器可唤起系统分享。导出 PNG 为 1080×1350（4:5），页眉使用 Kolvex Logo。有作者时显示头像，头像不可用时显示名称首字。图片保留标题、摘要、可用的原始日期、相关股票和分享链接。需要登录的期权分享仅生成提示登录的图片。
- 社交平台和聊天应用从每条分享链接的 Open Graph 和 X Card 标签获取对应的标题、摘要和 1200×630 横版预览图。摘要与分享弹窗和横版图取自同一份快照。Web 分享时，链接记录当时实际生效的浅色或深色模式及配色（也包含「跟随大盘」的结果），横版预览图和竖版 PNG 共用网站的背景、前景和强调色。旧链接仍可打开，横版使用默认深色，竖版使用默认浅色。
- 「停止分享」：弹窗里或「我的分享」列表里随时撤销，链接立即对所有人失效。

## 规则

- **快照由后端从数据库原始记录生成**，前端只提交「分享哪一条」（类型 + ID）。客户端提交的文字一律不进入快照，唯一例外是聊天选段：后端会在去掉 Markdown 格式和空白后核对选段确实是原回答的一部分，对不上返回 `excerpt_not_found`。
- 快照不可变：原内容之后被修改或删除，已分享的链接仍显示分享时的内容（附原日期）；用户撤销后才失效。
- 人物动态的资料头像跟随时间线当前设置，已有分享链接也会读取。分享正文及单条动态原有的头像仍保存在快照中。
- 同一用户重复分享同一内容（同一选段、同一语言、同样是否附提问）复用已有内容快照；不同主题的链接均指向这份快照，可以一并撤销。每个用户 24 小时内最多新建 100 个链接。
- 聊天：只能分享自己对话里已保存的 AI 回答；提问会去掉附带的页面上下文。分享内容会去掉 emoji。
- 期权异动：数据授权仅限登录用户，所以分享链接 `visibility = signed_in`。未登录访问只看到合约名称（如 `NVDA $150 Call · 2026-12-19`）和登录按钮；外发文案和预览图也只使用合约名称及登录提示，不包含理由、成交额等内容；登录后由 `/api/shares/[id]` 带会话读取完整内容。
- 日报：`source_id` 为期号（如 `evening-2026-11-29`），后端用 `read_saved_brief` 读取并校验后转成一份 Markdown 全文（最长 60000 字）。日报阅读需要登录，但分享链接是公开的（`visibility = public`），与分享聊天回答一样由分享者决定公开。卡片底部「在 Kolvex 日报中查看」指向日报页（需登录）。
- AI 研究：只能分享**已发布且已完成**的报告，快照包含结论和投资计划（最长 3000 字），并链接到公开报告页 `/research/[id]`。
- 博主观点保留博主、美东日期、原视频链接；强度用文字描述，不显示数字分数。AI 生成的内容（聊天、研究、期权候选）在卡片底部标注「AI 生成 · 不构成投资建议」。
- 分享页面不进搜索索引（`robots: noindex`），ISR 缓存 600 秒；撤销时 `revalidateTag` + `revalidatePath` 立即清掉缓存。
- 横版预览图（`opengraph-image`）和竖版导出图（`/share/[id]/image`）按需从 Google Fonts 拉取图上用到的 Noto Sans SC 字形；拉取失败时使用图片服务的默认字体。
- 分享预览和公开页的 Markdown 用聊天同一套 `RICH_MARKDOWN_COMPONENTS`：` ```chart ` 画成图表，表格按列定宽、放不下时横向滚动，股票代码带 Logo。纯文本（复制文案、社交预填、分享图）里图表写成标题加「标签 · 数值」；后端生成的摘要直接略去图表 JSON。
- 不做：分享整段对话、分享持仓 / 虚拟账户、匿名用户创建链接（未登录点分享会提示登录）。

## 实现

| 层 | 位置 |
| --- | --- |
| Web | `components/share/`（`ShareButton`、`ShareDialog`、`SelectionShare`、`SharedCard`、`SharedPage`）、`components/settings/ShareLinksSettings.tsx`、`lib/contentShare.ts`（类型、链接、文案）、`lib/contentShareApi.ts`、`app/api/shares/`（代理）、`app/share/[id]/`（公开页 + 分享图）；接入点：`chat/ChatBubble.tsx`、`youtube/OpinionCard.tsx`、`x/XContentExplorer.tsx`、`person-updates/PersonUpdateTimeline.tsx`、`options-activity/sections.tsx`、`trading-analysis/report-actions.tsx`、`briefs/BriefLibrary.tsx`、`briefs/BriefReader.tsx` |
| App | `src/components/ContentShare.tsx`（`ShareButton` + 底部 sheet）、`src/lib/contentShare.ts`（Web 同名文件原样复制，`tests/web-source-parity.test.ts` 守住一致）、`src/lib/contentShareApi.ts`（直接调 FastAPI `/shares`）、`src/lib/shareTheme.ts`；接入点：`OpinionCard`、`StockOpinions`、`XOverview`、`creator/[platform]/[id]`、`(more)/person-updates`、`chat/[id]`（`Answer` 头部）、`OptionsActivity`（`CandidateCard`）、`ReportBody`（`ReportActions`）、`(more)/briefs`、`(more)/brief/[id]`；`src/lib/pageEvidence.ts`（Web `visibleQuestion` 原样复制）；`src/components/ShareLinksSettings.tsx`（设置「我的分享」） |
| 后端 | `app/api/routes/content_shares.py`（`POST/GET /shares`、`GET/DELETE /shares/{id}`）、`app/services/content_shares.py`（各类型快照构建、选段核对、限流、撤销） |
| 数据库 | `supabase/migrations/20261120090000_content_shares.sql`；日报类型需迁移 `20261129090000_content_shares_brief.sql`（只放宽 `kind` 检查约束）：`content_shares` 表，开启 RLS 且不给 anon / authenticated 任何权限，只有后端 service role 读写 |

博主整页分享使用 `/share/creators/[channelId]`，链接随最新已收录视频更新。单支视频分享复用 `CreatorShare`，通过只读接口 `GET /api/v1/youtube-opinions/creators/{channel_id}/videos/{video_id}` 获取完整观点。图片和文案在浏览器内生成，无需创建公开快照。

## App 与 Web 的差别

- 复制用 `expo-clipboard`（原生模块，加入后需要重新构建 dev client）；「更多应用」用 RN `Share`。
- 「图片」下载 Web 的 `/share/{id}~{明暗}-green/image` 后交给 `expo-sharing`；系统分享面板自带「存储图像」，所以没有单独的「保存图片」按钮。App 没有配色选择，链接固定带默认配色 `green`，明暗跟随 App。
- 公开内容点分享直接创建链接；AI 回答和 Web 一样先显示本地预览（去掉 Markdown 标记的纯文本，最多 8 行，不画图表和表格）、「附上我的提问」开关和隐私提示，点「创建分享链接」才创建。2026-12-12 起，在分享预览切换到「分享所选内容」，从只读原文选择 2 至 4000 个字符。空选区无法创建链接，后端会核对所选内容。
- Mac 和移动 App 的视频列表、最新视频及博主历史「按视频」视图通过 `VideoShare` 读取单支视频的全部观点。可分别勾选概括和个股观点，复制文案或按页分享 PNG。长图按内容分页，每次通过系统分享当前页，整个过程无需创建公开链接。
- AI 研究和 Web 一样：已发布且已完成的报告显示「分享」（链接），其余仍是原来的「分享研究报告」（系统分享全文）。
- 「我的分享」：App 没有 `/share/[id]` 页面，点一行用应用内浏览器（`expo-web-browser`）打开 Web 的分享页。停止分享的确认按钮是普通样式加红色提示「链接会对所有人失效。」，和分享弹窗里的确认一致（App 的 `Button` 没有红色破坏性样式）。

## 验证

- 已验证：`python -m pytest tests/test_content_shares.py`（8 项：选段核对、他人回答不可分享、编造选段被拒、去重、期权未登录只给预告、研究必须已发布、仅本人可撤销、路由）；`node --test scripts/content-share.test.cjs`；`npx tsc --noEmit`、`npm run lint`。用本地假后端（不连数据库）在浏览器看过 `/share/[id]` 的 AI 回答、选段、博主观点、期权锁定页，390px 和桌面、浅色和深色，以及中文分享图。
- 分享弹窗使用本地模拟接口验证 390px 和桌面宽度、浅色和深色、复制链接与文案、图片失败重试及下载。用实际图片路由验证横版预览、竖版 PNG 的头像和 Logo，以及缺失头像时的回退。本地生产构建确认撤销分享后竖版图片链接立即返回 404。
- 人物头像回归覆盖旧分享链接、原动态被删除和取消资料头像的情况。用线上公开资料作为本地夹具，确认单条动态没有头像时，PNG 仍能嵌入时间线的特朗普头像。
- 日报分享：`tests/test_content_shares.py` 用 `docs/examples` 样例确认每个章节标题、新闻标题 / 摘要 / 详情和免责声明都进入快照，中英文分别取对应版本，非法或不存在的期号返回 404；`content-share.test.cjs` 确认复制文案包含整期全文不截断。浏览器在 390px 和桌面宽度看过日报页的分享按钮；因新类型需要后端部署和数据库迁移，未在本地点开分享弹窗、未看过日报的 `/share/[id]` 页面和分享图。
- 图表与表格（2026-12-30）：用本地假后端和测试夹具在 390px 与桌面、浅色与深色看过弹窗预览和 `/share/[id]`，并看过横版预览图和竖版 PNG，都不再出现图表 JSON。App 的纯文本预览只跑了类型检查和测试，未在模拟器里看过。
- 未验证：生产账号创建 / 撤销链接、聊天选段浮动按钮、手机系统分享面板和微信等第三方应用里的链接预览。
