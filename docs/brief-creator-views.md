# 早晚报「博主怎么看」

> 状态：已实现（2026-12-21），**待上线**。没有在浏览器里看过，见「验证」。
>
> 依赖 [话题观点](topic-views.md) 和 [话题热度榜](topic-trending.md) 上线。个股部分只用已有的个股观点，不依赖它们。

入口：Web `/dashboard/briefs`（每日阅读页）和 `/dashboard/briefs/[id]`（单期文章）· App `(more)/briefs`、`brief/[id]`（2026-12-21 移植，股票点开个股页，见 MIGRATION.md）· 功能开关沿用 `briefs`，个股和话题链接只在 `youtubeOpinions` 开启时可点

## 为什么做

早晚报讲的是市场发生了什么，Kolvex 的核心却是博主观点。现在两者是分开的：读完日报，想知道「博主们这段时间在谈什么、看多还是看空」，得自己切到观点页去找。

每日精选邮件里已经有「博主观点」一块（每位博主最新视频提到的股票，见 `email_digest.py`），但站内日报阅读页没有，而且邮件里也没有话题。

## 用户能做什么

读某一期日报时，正文下面多一块「博主怎么看」，统计**这一期发布前 24 小时**里的博主观点：

1. **谈得最多的话题**（最多 3 个）：话题名、几位博主、利好 / 利空 / 中性 / 分歧各几位、最新一条观点。点话题进入话题热度榜。
2. **谈得最多的股票**（最多 5 只）：股票代码和公司名、几位博主、看多 / 看空 / 中性各几位、最新一条观点的一句摘要。点股票进入个股观点页。
3. 末尾一句统计范围：「美东 12/20 08:30 – 12/21 08:30 · N 位博主 · M 个视频」，加「看全部博主观点」链接。

看历史日报时，显示的是那一期之前 24 小时的观点，不是现在的，这样日报和博主观点讲的是同一段时间。

## 规则

### 时间窗口

- 窗口终点按这一期的参考时间定（美东）：盘前 08:30、盘中 12:30、盘后 17:00，周末刊按当天 17:00。日期用日报自己的日期。
- 窗口 = 终点往前 24 小时，按视频发布时间算，和话题热度榜同一口径。
- 终点还没到（比如早上 7 点打开当天的盘前日报）时，终点用现在。
- 日报不存在的日期不显示这一块，跟着日报的空状态走。

### 上榜条件

- 话题：沿用热度榜规则（同一博主只算一票、取最新一条、至少 2 位博主、不含「其他」），取前 3。
- 股票：窗口内谈到这只股票的不同博主数，至少 2 位，按博主数、再按观点条数、再按代码排序，取前 5。每位博主按窗口内最新一条观点计入看多 / 看空 / 中性（分歧算中性，与个股页「博主分布」一致）。不含视频级摘要行（空代码）。
- 两部分都不够条件时，各自写一句「这段时间没有足够的博主观点」，不凑数。话题数据还没开始积累的日期（早于话题观点上线日），话题部分写「这一期之前还没有话题数据」。

### 显示

- 看多 / 看空、利好 / 利空都带文字和数字，不只靠颜色。
- 观点原文是中文的，英文界面标「Chinese」，不翻译（沿用话题热度榜的做法）。
- 这块放在正文之后、免责声明之前，免责声明仍只在文末出现一次。
- 日报正文按日报自己的语言显示（`FixedLocale`），这一块跟随界面语言。
- `youtubeOpinions` 关闭时，话题、股票名和「看全部博主观点」不可点，内容照常显示。
- 不显示模型生成的总结句，只列数据和原话。

### 失败

- 接口失败时这一块显示「博主观点暂时无法加载」和重试，不影响日报正文。
- 话题表还没迁移（503）时只隐藏话题部分，股票部分照常。

### 权限与费用

- 不调用模型，不改日报 JSON 格式和导入流程，日报导入仍是管理员上传的原文。
- 新接口和观点页其他读接口一样公开只读、缓存 60 秒。窗口终点只接受过去 400 天内的时间，并按分钟取整，避免任意参数打满缓存。

### 不做什么

- 不把这块写进日报 JSON，也不改外部日报生成流程。
- 这次不改邮件。邮件的「博主观点」已有个股部分，要不要加话题，等站内版本用一段时间再定。
- 不做公开页（日报阅读页本身就要登录）。

## 实现

### 接口

`GET /api/v1/youtube-opinions/digest?until=2026-12-21T13:30:00Z`

- `until` 可选，省略为现在；晚于现在按现在算；早于 400 天前、没有时区或格式不对返回 422 `invalid_until`。
- 个股观点读不完（超过 2 万行）返回 503 `digest_incomplete`；话题观点读不完返回 503 `topics_incomplete`；话题表不存在时 `topics` 为 `null`，股票照常。
- 每只股票另带 `opinions`（窗口内观点条数，用于排序）；最新观点带 `sentiment`、`channel_avatar_url`。博主名优先取博主列表，取不到时用观点行里存的名字。
- 返回：

```json
{
  "range": { "from": "…", "to": "…" },
  "coverage": { "creators": 9, "videos": 14, "topics_since": "2026-12-22" },  // topics_since：话题表最早的观点日期（美东），表不可用时为 null
  "topics": [ /* 与 /topics/trending 的 topics 同结构，最多 3 个，或 null 表示话题表不可用 */ ],
  "stocks": [
    {
      "ticker": "NVDA",
      "company_name": "NVIDIA",
      "creators": 4,
      "distribution": { "bullish": 3, "bearish": 1, "neutral": 0 },
      "latest": { "channel_id": "…", "channel_title": "…", "video_id": "…", "video_published_at": "…", "summary": "…" }
    }
  ]
}
```

- 话题部分复用 `youtube_topic_views.trending_topics`（按 `until` 而不是现在计算，再截前 3），因此要给它加一个结束时间参数，`/topics/trending` 行为不变。
- 股票部分新写一个纯函数，读窗口内的个股观点行（分页读完，超限返回 503，不拿部分数据算）。

### 改动位置

| 文件 | 改动 |
| --- | --- |
| `kolvex-backend-py/app/services/youtube_topic_views.py` | 不用改：`trending_topics` 已有参数 `now`，直接传窗口终点 |
| `kolvex-backend-py/app/services/youtube_brief_digest.py`（新） | `window_end`（校验、按分钟取整）、`stock_rows_between`（分页读）、`top_stocks`、`coverage` |
| `kolvex-backend-py/app/api/routes/youtube_opinions.py` | `GET /youtube-opinions/digest` |
| `kolvex-backend-py/app/core/public_read_cache.py` | 缓存规则加 `digest` |
| `kolvex-frontend-web-nextjs/app/api/youtube-opinions/[...path]/route.ts` | 公开读放行 `digest` |
| `kolvex-frontend-web-nextjs/lib/briefCreatorViews.ts`（新） | 每期参考时间 → `until`（美东，含夏令时） |
| `kolvex-frontend-web-nextjs/components/briefs/BriefCreatorViews.tsx`（新） | 「博主怎么看」区块 |
| `components/briefs/BriefContent.tsx`、`BriefLibrary.tsx`、`BriefReader.tsx` | `afterSections` 插槽（在免责声明前，按界面语言渲染），两个阅读页都放这一块 |
| `lib/youtubeOpinionsApi.ts` | `getOpinionDigest(until)` |
| 中英文案、测试、`docs/daily-briefs.md`、功能总表、`kolvex-mobile/MIGRATION.md` | 同步 |

不需要数据库迁移（话题部分依赖的两个迁移属于话题观点和热度榜）。

### 界面草图

```
（日报正文……）

博主怎么看                                       美东 12/20 08:30 – 12/21 08:30
──────────────────────────────────────────────
话题
  美联储政策   5 位博主   利好 2 · 利空 2 · 分歧 1
               最新：博主 A 12/21「……」
  ……
股票
  NVDA  NVIDIA   4 位博主   看多 3 · 看空 1
               最新：博主 B 12/20「……」
  ……
9 位博主 · 14 个视频                               看全部博主观点 →
──────────────────────────────────────────────
（免责声明）
```

## 验证

- 已通过：
  - 后端 `tests/test_youtube_brief_digest.py`（19 项）：窗口终点默认现在并按分钟取整、晚于现在取现在、无时区或超过 400 天拒绝；股票至少 2 位博主、跳过视频级行、一位博主按最新一条计入、分歧算中性、只算窗口内、按博主数 → 条数 → 代码排序并取前 5；分页读完、超限失败；接口窗口、博主命名、话题最多 3 个、话题表缺失时股票照常、话题或股票读不完 503、非法 `until` 422；缓存规则。
  - 同时跑了话题观点、热度榜、自动导入、观点管理、缓存、日报相关测试：133 项通过，4 项失败是本地没配 Supabase 的权限测试，上一次提交上同样失败。
  - Web `scripts/brief-creator-views.test.cjs`（冬令时 / 夏令时、换时制当天、格式错误、话题数据起始日按美东日期判断、股票链接）以及日报、话题相关 node 测试共 23 项通过；`npm run lint`、`npx tsc --noEmit`、`scripts/style.sh check` 通过。
- 未验证：没有在浏览器里看过（日报页要登录），桌面 / 390px、中英文、空状态和失败状态都没看过；没有连真实数据库跑过接口。

## 定下来的做法

1. 盘中这一期的窗口终点用 12:30（和邮件一致），不用导入时的生成时间。
2. 股票部分不排除日报正文里写过的股票：日报 JSON 里没有可靠的「重点股票」字段。
