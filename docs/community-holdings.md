# 持仓社区

入口：Web 侧边栏「组合与模拟 → 社区」`/dashboard/community` · 成员详情 `/dashboard/community/[userId]` · 功能开关 `community` · App 待移植

> 旧的 `/community`（2026 年前的社区 / 帖子功能）仍在 `RETIRED_PRODUCT_ROUTE_PREFIXES` 里，不恢复。持仓社区是新的、只做持仓浏览的功能。

## 用户能做什么

- **浏览**：登录用户看到所有主动加入社区的持仓。列表每行显示头像、名字（用户名 → 姓名 → 「Kolvex 用户 XXXX」）、整体收益率、前 5 大持仓（有占比时带占比）、持仓数量和最近同步日期。列表上方是「社区热门持仓」：持有人数最多的 10 只股票（期权按标的计）。
- **看详情**：点一行进入成员页，显示收益率 / 持仓数量（以及成员公开的总市值、总盈亏），下方是按股票合并后的持仓：股票标识、名称或期权合约（看涨 / 看跌 · 行权价 · 到期日）、占比、收益率，以及成员公开的股数、市值、成本、盈亏金额。
- **分享我的持仓**：页头「分享我的持仓」打开弹窗，分「比例」「金额」两组开关，确认后点「分享到社区」。打开金额类开关时提示「公开金额后，其他人可以推算出你的账户规模」。已加入时按钮变成「分享设置」，弹窗里可「保存」或「退出社区」。没有连接或导入持仓时，弹窗引导去投资组合页。

## 规则

- **双重开关**：只有 `is_public = true` **且** `privacy_settings.list_in_community = true` 的持仓才出现在社区。加入社区会同时打开公开分享；退出社区只关掉列表，不改公开链接；在投资组合页关掉公开分享，社区里也随即消失。已有公开链接的用户不会被自动列入社区。
- **默认只公开比例**：后端默认隐私设置（`app/services/portfolio/privacy.py`）和数据库列默认值（迁移 `20261205090000_portfolio_privacy_ratio_default.sql`）都改为只公开占比、收益率、持仓数量；总市值、总盈亏、股数、市值、成本、盈亏金额默认关闭。**已有用户保存过的设置不改写**，加入弹窗会预填他们已保存的值，由用户确认后再提交。
- **不公开的内容**：账户名称、账号、券商、现金余额永远不返回；用户隐藏的账户和单个持仓整行不出现（连股票代码都不返回）；邮箱不返回。
- 成员关闭占比时，持仓按代码字母排序，避免按市值排序泄露相对大小。
- 每只持仓按「代码 + 类型」跨账户合并。占比 = 该持仓市值 ÷ 全部可见持仓市值绝对值之和（与投资组合页一致）；收益率 = 未实现盈亏 ÷（市值 − 未实现盈亏），任一账户缺盈亏数据时该只股票收益率为空，显示「—」。
- 价格用最近一次同步时存的券商价格，社区接口不拉实时报价；页脚注明「截至各自最近一次同步」。
- 未公开的字段显示「未公开」，缺失的数据显示「—」，两者不混用。
- 列表最多 200 人，按最近同步时间倒序；没有可见持仓的成员不列出。

## 实现

| 层 | 位置 |
| --- | --- |
| Web | `app/dashboard/community/`（列表、`[userId]` 详情）、`components/community/`（`CommunityPage`、`CommunityMemberPage`、`JoinCommunityDialog`、`shared`）、`lib/portfolioCommunity.ts`（类型、接口、纯函数）、代理 `app/api/portfolio/[...path]/route.ts` 的 `community` 分支 |
| 后端 | `app/api/routes/portfolio/community_routes.py`：`GET /portfolio/community`、`GET /portfolio/community/members/{user_id}`、`GET/PUT /portfolio/community/membership`，全部需要登录；逻辑在 `app/services/portfolio/community.py` |
| 数据库 | 复用 `portfolio_connections` / `portfolio_accounts` / `portfolio_positions` / `user_profiles`，后端用 service role 读取并只返回清洗后的字段；`list_in_community` 存在已有的 `privacy_settings` JSONB 里，不加新表。迁移 `kolvex-backend-py/supabase/migrations/20261205090000_portfolio_privacy_ratio_default.sql` 只改列默认值 |
| App | 待移植（见 `kolvex-mobile/MIGRATION.md`） |

## 验证

- `python -m pytest tests/test_portfolio_community.py`（10 项：只列公开且加入的用户、隐藏账户 / 持仓 / 现金不出现、跨账户合并与占比收益率、默认只公开比例、成员主动公开金额、未加入 / 已关闭公开返回 404、关闭占比时不按大小排序、加入与退出、未连接不能加入、路由与登录校验）。
- `node --test scripts/portfolio-community.test.cjs`（加入表单默认值、保存值预填、期权显示、无名用户标签）。
- 浏览器用本地模拟接口看过列表、详情和加入弹窗；未用真实账号走加入 / 退出写操作，未在生产数据库应用迁移。

## 已知遗留

- 旧的公开持仓接口 `GET /portfolio/holdings/{user_id}`（无需登录）和 `portfolio_accounts` 的公开 RLS 策略会返回账户名称和账号字段，社区接口没有使用它们，但它们本身仍需单独评估。
