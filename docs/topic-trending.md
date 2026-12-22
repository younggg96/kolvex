# 话题热度榜

> 状态：已实现（2026-12-21），**待上线**，没有在浏览器里看过（见「验证」）。
>
> 依赖 [话题观点](topic-views.md) 第 1 步上线，并攒够数据：上线前导入的视频没有话题观点，第 1 步也不回填历史。

入口：Web `/dashboard/youtube-opinions/topics`（观点页切换器新增「话题」）· App `opinion-topics`（YouTube 观点切换器「话题」，2026-12-21 移植，含市场数据行） · 功能开关沿用 `youtubeOpinions`

## 用户能做什么

1. 看最近 **1 天 / 7 天 / 30 天**（默认 7 天）里，YouTube 博主谈得最多的话题排行。
2. 每个话题看到：
   - 有几位博主谈到；
   - 和上一个同样长的时段比，多了还是少了几位；
   - 这些博主认为对美股是利好、利空、中性还是分歧，各几位；
   - 最新的一条观点。
3. 展开某个话题，看窗口内每位博主最新的一条观点和字幕原文，点进原视频。
4. 美联储政策、美债收益率、通胀、就业、经济增长这五个话题展开后，先看到一行对应的市场数据，见 [话题配行情](topic-market-data.md)。

## 规则

### 热度怎么算

- **热度 = 窗口内谈到该话题的不同博主数**，不按视频数或观点条数算。这样同一位博主一天发三个视频也只算一次，避免一个人刷榜。
- 窗口按视频发布时间往前滚动计算：最近 24 小时、7×24 小时、30×24 小时。不按日历日切，因为美东早上「今天」几乎没有视频，和完整的前一天比，每个话题都会显示「降温」。
  - 没有发布时间的行不计入。话题观点的发布时间取自同一视频的个股观点行，导入时缺发布时间的视频会被拒绝，所以实际不会出现。
- 对比时段是紧挨在窗口前面、同样长的一段。
  - 变化写成「+3 位」「−2 位」「持平」，上一时段为 0 的写「新上榜」。
  - 符号和文字始终都在，不只靠颜色。
- **上榜门槛**：至少 2 位博主谈到。只有一位博主谈到的话题不算「热」。
- `other`（其他）不参与排名，它是兜底分类，排进去没有意义。
- 排序依次按：博主数（多的在前）→ 变化（升得多的在前）→ 词表顺序。最多显示 10 个话题。

### 立场分布

- 每位博主只算一票：取他在窗口内对这个话题**最新**的一条观点，按它的 `market_impact` 计入利好 / 利空 / 中性 / 分歧。
- 显示成四个人数，再配一条按人数比例分段的横条，每段都标文字。
- 不算「多空指数」或任何综合分数（产品原则 6）。

### 代表观点

- 列表行显示该话题窗口内**发布时间最新**的一条观点：博主名、`claim`、发布日期。不由模型挑「最有代表性」的，免得夹带判断。
- 展开后列出每位博主最新的一条，最多 20 位，按发布时间倒序。每条都有：
  - `claim`、`stance`，以及默认折叠的字幕原文；
  - 原视频链接；
  - 相关股票（有的话），可点进个股页。

### 数据覆盖说明

- 页脚只出现一次：「统计 X 位博主、Y 个视频 · 话题数据始于 YYYY-MM-DD · 更新于 HH:MM」。
  - 「始于」取表里最早的 `opinion_date`，让读者知道更早的视频没有统计进来。
- 窗口内一个话题都没达到门槛时，空状态只写一句「这段时间还没有 2 位以上博主讨论的话题」，再给一个「看近 30 天」按钮（当前已是 30 天时不显示按钮）。
- 接口失败显示错误和「重试」，不显示旧数据冒充新数据。

### 权限与费用

- 读接口公开，和现有 `/youtube-opinions/dashboard` 一样；Web 页面在 `/dashboard` 下，沿用现有登录要求。
- 纯数据库计数，**不调用任何模型**，没有费用。

### 双语

- 话题名：后端词表同时给中英文标签（`TOPIC_KEYS` 改成 `{key: {zh, en}}`）。
- `claim`、`stance` 是中文：英文界面先显示中文原文，并标「Chinese」。接入[内容翻译](content-translation.md)放到第 2 步「话题信息流」一起做。

### 不做什么

- 不做推送或提醒（「通知 / 预警」已退役）。
- 不和行情、FedWatch 对照（属于「观点配行情」）。
- 不给博主或话题打分，不判断谁对谁错。
- 首页侧栏卡片不在这一版，页面上线并确认数据质量后再加。

## 实现

### 接口

`GET /api/v1/youtube-opinions/topics/trending?window=7d`（`window` 取 `1d` / `7d` / `30d`）

```json
{
  "window": "7d",
  "range": { "from": "2026-12-14T15:00:00Z", "to": "2026-12-21T15:00:00Z" },
  "previous_range": { "from": "2026-12-07T15:00:00Z", "to": "2026-12-14T15:00:00Z" },
  "coverage": { "creators": 41, "videos": 213, "since": "2026-12-22" },
  "topics": [
    {
      "topic_key": "fed_policy",
      "label": { "zh": "美联储政策", "en": "Fed policy" },
      "creators": 12,
      "previous_creators": 7,
      "impact": { "positive": 2, "negative": 7, "neutral": 2, "mixed": 1 },
      "latest": {
        "channel_id": "UC…",
        "channel_title": "…",
        "claim": "…",
        "video_id": "…",
        "video_published_at": "2026-12-21T13:02:00Z"
      }
    }
  ]
}
```

`GET /api/v1/youtube-opinions/topics/{topic_key}/views?window=7d`：展开用，返回每位博主最新的一条（最多 20 条），字段同 `youtube_topic_views` 再加博主名和头像。

两个接口都加进 `PublicReadCacheMiddleware` 的公开列表，缓存 60 秒，和观点 dashboard 相同。

### 计算

- 一次查询取 `[previous_range.from, range.to)` 内的行，只选 `id, topic_key, channel_id, video_id, video_published_at, opinion_date, position, market_impact, claim` 这几列，在 Python 里聚合（`trending_topics`）。
- 同一位博主同一时刻有多条（同一视频里谈了两次）时，取 `position` 最小、也就是他最强调的那条。
- Supabase 单次最多返回 1000 行：按 `id` 排序，用 `.range()` 每页 1000 行读完；超过 100 页抛 `IncompleteRead`，接口返回 503 `topics_incomplete`，不拿部分数据去算。表不存在返回 503 `topics_unavailable`。
- 博主名、头像和订阅数取自现有博主列表（`YouTubeStockOpinionService.list_creators`，有进程内缓存）；找不到的博主名字为空，界面显示频道 ID。

### 改动位置

| 层 | 位置 |
| --- | --- |
| 数据库 | `supabase/migrations/20261221100000_youtube_topic_views_published_idx.sql`：`youtube_topic_views (video_published_at desc)` 索引 |
| 后端 | `app/services/youtube_topic_views.py`（`TOPIC_KEYS` 改为中英标签、`trending_topics`、`topic_creator_views`、分页读取 `rows_published_between`、`first_opinion_date`）；`app/api/routes/youtube_opinions.py` 两个接口；`app/core/public_read_cache.py` 公开路径 |
| Web | `app/dashboard/youtube-opinions/topics/page.tsx`、`components/youtube/TopicTrending.tsx`、`lib/topicTrending.ts`、`lib/youtubeOpinionsApi.ts`（`getTrendingTopics`、`getTopicViews`）、代理 `app/api/youtube-opinions/[...path]/route.ts` 放行两个公开路径；`YouTubeOpinionExplorer.tsx` 和 `OpinionReview.tsx` 的切换器加「话题」；文案在 `lib/i18n/locales/*.json` 的 `youtubeOpinions.topics`；窗口写进 URL `?window=1d|30d`（默认 7 天不写） |
| App | `kolvex-mobile/src/app/opinion-topics.tsx`；`src/lib/topicTrending.ts` 原样复制（`tests/web-source-parity.test.ts` 整文件比较）；`src/lib/topicTrendingApi.ts`（请求、Web `youtubeOpinions.topics` 中文文案，英文由 Web en.json 生成）；`YouTubeOverview.tsx` 切换器加「话题」；深链接 `/dashboard/youtube-opinions/topics?window=` → `/opinion-topics`；市场数据行 `src/lib/topicMarketData.ts`（Web 复制，声明比较），只对已登录用户显示 |

### 界面草图（桌面，手机同结构单列）

```
YouTube 观点   [按股票] [按博主] [话题] [回看]
                                        [1 天] [7 天] [30 天]
 1  美联储政策     12 位  +5 位   利好 2 · 利空 7 · 中性 2 · 分歧 1   ▸
    ▇▇▇▇▇▇▇▇▇▇▇▇ 横条（每段带文字）
    最新：贝拉聊财金 · 12-21「他判断 12 月 23 日的 PCE 决定 1 月是否加息」
 2  美债收益率      9 位  新上榜  …
 …
统计 41 位博主、213 个视频 · 话题数据始于 2026-12-22 · 更新于 15:00
```

## 验证

- 已验证：
  - 后端 `tests/test_youtube_topic_trending.py`：不同博主去重；一人一票取最新、同一视频取最强调的一条；门槛和 `other` 排除；对比时段和「新上榜」；平局排序；窗口长度；最多 10 个；分页读完、超过上限报错、按话题筛选；接口补博主名、`since`、非法窗口 422、未知话题 404、缺表和读不完整 503。`tests/test_egress_controls.py` 通过。
  - Web：`node --test scripts/topic-trending.test.cjs`（窗口读取、变化、立场分段、标签），`npm run lint`、`npx tsc --noEmit`、`scripts/style.sh check`。
- 未验证：
  - **没有在浏览器里看过页面**：本地 dev server 的 `/dashboard` 要求登录，按项目规则没有用真实账号登录，所以没有 390px / 桌面截图，中英文、深浅色、空状态和错误状态都没看过。
  - 没有真实数据：迁移未应用，第 1 步也还没上线；真实热度分布要等第 1 步上线、攒几天数据后才能看到。
