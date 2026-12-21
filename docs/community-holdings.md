# 持仓社区

入口：Web 侧边栏「组合与模拟 → 社区」`/dashboard/community` · 成员详情 `/dashboard/community/[userId]` · 功能开关 `community` · App 手机菜单或桌面侧栏「社区」`/community`

> 旧的 `/community`（2026 年前的社区 / 帖子功能）仍在 `RETIRED_PRODUCT_ROUTE_PREFIXES` 里，不恢复。持仓社区是新的功能，只做持仓浏览和成员页留言，不做帖子。

## 用户能做什么

- **界面文案**：只保留标题、按钮、字段名和状态提示，不加说明句；页脚只有「不构成投资建议」。列表页没有分区标题，标题下面直接是成员列表；成员页的持仓表上方也不加标题。
- **浏览**：登录用户看到所有主动加入社区的持仓。列表每行显示头像、名字（用户名 → 姓名 → 「Kolvex 用户 XXXX」）、整体收益率、前 5 大持仓（有占比时带占比）、持仓数量和最近同步日期。同步日期后写明更新方式（接口字段 `auto_sync`）：有已连接的 Plaid 时为「同步于 日期 · 每日自动更新」（后台每天纽约时间凌晨 4 点后同步，含周末）；只列出手动导入时为「手动导入于 日期 · 不自动更新」，要本人重新导入才会变。成员页标题下用同一句。
- **看详情**：点一行进入成员页，显示收益率 / 持仓数量（以及成员公开的总市值、总盈亏），下方的持仓表**直接复用投资组合页的 `EquityPositionsTable` / `OptionPositionsTable`**（同样的列、排序、走势图、手机卡片），按股票合并后展示。成员没公开的字段**整列不显示**（手机卡片里也不出现），不会显示成 `***`；社区额外多一列「收益率」。
- **留言**：成员页持仓表下方是「留言」区（标题旁显示条数）。登录用户可以发留言（1–500 字，⌘/Ctrl + Enter 发送），可以回复顶层留言（只有一层回复），按时间倒序，每页 20 条，「加载更多」翻页。作者、持仓主人和管理员能删除（二次确认，「删除后其他人将看不到这条留言」）；删除后还有回复的留言显示「该留言已删除。」，没有回复的直接消失。主人关掉留言后显示「留言已关闭。」，旧留言仍可看。用户写的正文不翻译。
- **个人设置里管理留言**：「设置 → 偏好」里的「留言」组（功能开关 `community` 打开时显示）。已连接持仓的用户有「允许在我的持仓页留言」开关（和分享弹窗里的「允许留言」是同一个设置）；下面用「我收到的 / 我发的」切换，列出自己持仓页上的留言和自己在别人页面写的留言（不含已删除的），每行有发布时间、是否为回复、「查看持仓页」链接和「删除」（行内二次确认）。退出社区后仍能在这里管理自己页面上的留言。
- **管理员管理所有留言**：管理后台「系统 → 社区留言」。按留言内容搜索，按「正常 / 已删除 / 全部」筛选，每行显示作者 → 持仓主人、时间、是否为回复；可删除，也可恢复已删除的留言。管理员能看到已删除留言的原文，普通用户永远拿不到。
- **分享我的持仓**：页头「分享我的持仓」打开弹窗，分「比例」「金额」「留言」三组开关（「留言」组只有「允许留言」，默认开），确认后点「分享到社区」。打开金额类开关时提示「公开金额后，其他人可以推算出你的账户规模」。已加入时按钮变成「分享设置」，弹窗里可「保存」或「退出社区」。没有连接或导入持仓时，弹窗引导去投资组合页。

## 规则

- **双重开关**：只有 `is_public = true` **且** `privacy_settings.list_in_community = true` 的持仓才出现在社区。加入社区会同时打开公开分享；退出社区只关掉列表，不改公开链接；在投资组合页关掉公开分享，社区里也随即消失。已有公开链接的用户不会被自动列入社区。
- **默认只公开比例**：后端默认隐私设置（`app/services/portfolio/privacy.py`）和数据库列默认值（迁移 `20261205090000_portfolio_privacy_ratio_default.sql`）都改为只公开占比、收益率、持仓数量；总市值、总盈亏、股数、市值、成本、盈亏金额默认关闭。**已有用户保存过的设置不改写**，加入弹窗会预填他们已保存的值，由用户确认后再提交。
- **不公开的内容**：账户名称、账号、券商、现金余额永远不返回；用户隐藏的账户和单个持仓整行不出现（连股票代码都不返回）；邮箱不返回。
- 成员关闭占比时，持仓按代码字母排序，避免按市值排序泄露相对大小。
- 每只持仓按「代码 + 类型」跨账户合并。占比 = 该持仓市值 ÷ 全部可见持仓市值绝对值之和（与投资组合页一致）；收益率 = 未实现盈亏 ÷ |市值 − 未实现盈亏|（成本按金额大小计：买入是付出的成本，卖出期权 / 做空是收到的权利金或卖出所得，所以空头也有收益率），任一账户缺盈亏数据时该只股票收益率为空，显示「—」。整体收益率 = 已知盈亏之和 ÷ 各持仓成本金额之和，空头收到的钱不会把分母抵小；没有可计算的成本时为空，显示「—」，不显示 0%。
- 价格与投资组合页一致：美股 / ETF 用最新行情（含盘前盘后，`live_prices.mark_to_market`，按股票去重查询），盈亏按价格变化同步调整；期权和取不到行情的持仓用同步时的券商价，标「券商价 · 日期」。所以占比、收益率和成员自己在投资组合页看到的一致。
- 列与隐私设置的对应：价格、走势总是显示（价格是行情数据，不暴露账户规模）；成本 ← 成本；股数 / 合约数 ← 股数；市值 ← 单只市值；总盈亏 ← 单只盈亏；每股盈亏 ← 成本（价格公开时每股盈亏可反推成本，所以跟成本一起开关）；收益率 ← 收益率；仓位 ← 占比。期权的总盈亏和每股盈亏由价格、成本、合约数算出，所以还要求成本和股数都公开。规则在 `lib/portfolioCommunity.ts` 的 `communityColumns`。
- 成本是各账户「平均成本 × 股数」的加权平均。
- 统计区里未公开的收益率显示「未公开」，缺失的数据显示「—」，两者不混用。持仓表同理：成员公开了某列但这只股票没有数据时显示「—」，只有未公开才是 `***`。
- 每只持仓返回 `is_short`（只有方向，不含数量），所以成员不公开股数和占比时，期权仍能正确显示「买入 / 卖出」。
- 列表最多 200 人，按最近同步时间倒序；没有可见持仓的成员不列出。
- **留言规则**：只有已列入社区的成员页能看和写留言；成员退出社区或关掉公开后留言保留但不展示（接口返回 404），重新加入后恢复。`privacy_settings.allow_comments`（默认 `true`）为 `false` 时不能发新留言（403），旧留言照常显示。回复只能挂在本页未删除的顶层留言下（否则 400）。每人每分钟最多 5 条（按库里的 `created_at` 计数，超出返回 429）。删除是软删除（`deleted_at` / `deleted_by`），已删除留言不返回正文。作者只返回用户名 / 姓名和头像，不返回邮箱。

## 实现

| 层 | 位置 |
| --- | --- |
| Web | `app/dashboard/community/`（列表、`[userId]` 详情）、`components/community/`（`CommunityPage`、`CommunityMemberPage`、`JoinCommunityDialog`、`shared`）、`CommunityComments`（留言区）、`ManagedCommentList`（设置和后台共用的留言列表）、`components/settings/CommunityCommentsSettings.tsx`、`components/admin/CommunityCommentsManager.tsx`、`lib/portfolioCommunity.ts`（类型、接口、`communityColumns` / `communityPosition` / `removeComment` 等纯函数）；持仓表复用 `components/portfolio/EquityPositionsTable`、`OptionPositionsTable`，它们的 `columns` 参数用来去掉列（不传时投资组合页不变）、代理 `app/api/portfolio/[...path]/route.ts` 的 `community` 分支 |
| 后端 | `app/api/routes/portfolio/community_routes.py`：`GET /portfolio/community`、`GET /portfolio/community/members/{user_id}`、`GET/PUT /portfolio/community/membership`；`community_comments_routes.py`：`GET/POST /portfolio/community/members/{user_id}/comments`（`GET` 支持 `?before=` 翻页）、`DELETE /portfolio/community/comments/{id}`、`GET /portfolio/community/comments/mine?scope=received|posted`（个人设置）、`GET /portfolio/community/admin/comments?status=active|deleted|all&q=`、`POST /portfolio/community/admin/comments/{id}/restore`（后两个用 `verify_admin`，非管理员 403）。全部需要登录；逻辑在 `app/services/portfolio/community.py`、`community_comments.py` |
| 数据库 | 复用 `portfolio_connections` / `portfolio_accounts` / `portfolio_positions` / `user_profiles`，后端用 service role 读取并只返回清洗后的字段；`list_in_community`、`allow_comments` 存在已有的 `privacy_settings` JSONB 里。迁移 `20261205090000_portfolio_privacy_ratio_default.sql` 只改列默认值；留言新表 `portfolio_community_comments`（迁移 `20261206090000_portfolio_community_comments.sql`，开 RLS、不建客户端策略，只有后端 service role 读写） |
| App | `kolvex-mobile/src/app/community.tsx`、`community-member/[userId].tsx`、`components/CommunityComments.tsx`、`JoinCommunitySheet.tsx`、`lib/portfolioCommunity.ts`（纯函数与 Web 逐字一致）。App 没有投资组合持仓表，成员页每只持仓一行，只显示 `communityColumns` 允许的字段；设置里的留言管理、后台留言管理只在 Web。见 `kolvex-mobile/MIGRATION.md` 第 26 项 |

## 验证

- `python -m pytest tests/test_portfolio_returns.py`（7 项：卖出期权按收到的权利金算收益率、空头不把整体收益率的分母抵小、`is_short` 在不公开股数时仍返回；公开持仓页同一口径，未知盈亏不当作 0、算不出时返回空而不是 0%）。
- `python -m pytest tests/test_portfolio_community.py`（12 项：只列公开且加入的用户、隐藏账户 / 持仓 / 现金不出现、跨账户合并与占比收益率、默认只公开比例、成员主动公开金额、未加入 / 已关闭公开返回 404、关闭占比时不按大小排序、成本跨账户加权平均、按最新行情重新计价、加入与退出、未连接不能加入、路由与登录校验）。
- `python -m pytest tests/test_portfolio_community_comments.py`（20 项：个人设置的收到 / 发出列表不含已删除、退出社区后仍能管理、管理员搜索与状态筛选并能看到已删除原文、恢复、管理路由与非管理员 403，以及一层回复与作者信息不含邮箱、删除占位、按时间翻页、未列入社区不能看写、发留言与回复、回复只能一层且在本页、字数、关闭留言、限流、三种删除权限、路由状态码、需要登录）。
- `node --test scripts/portfolio-community.test.cjs`（留言字数、翻页去重、删除后占位规则，加入表单默认值、保存值预填、期权按标的显示、无名用户标签、未公开字段不出列、持仓映射成表格行、已公开但缺数据显示「—」、投资组合整体收益率口径）。
- 浏览器用本地模拟接口看过列表、详情、加入弹窗和留言区；未用真实账号走加入 / 退出 / 留言写操作，两个迁移都未在任何数据库应用。

## 已知遗留

- 旧的公开持仓接口 `GET /portfolio/holdings/{user_id}`（无需登录）和 `portfolio_accounts` 的公开 RLS 策略会返回账户名称和账号字段，社区接口没有使用它们，但它们本身仍需单独评估。
