# 话题观点

> 状态：第 1 步已实现（2026-12-21），**待上线**：迁移未应用、后端未部署，也还没用真实视频试跑过提示词（见「验证」）。
>
> 本文只覆盖第 1 步：从视频里把「个股以外的观点」结构化存下来。话题信息流（第 2 步）和话题立场统计（第 3 步）另写文档，但本文的字段要能支撑它们。

入口：暂无用户界面 · 功能开关沿用 `youtubeOpinions` · 后端 `youtube_auto_import.py`、`youtube_stock_opinions.py`

## 为什么要做

现在每条视频只抽「博主 × 股票」的观点。宏观、利率、资金面、行业、操作策略这类判断，只写在视频级 `summary` 这一段自由文本里（`youtube_auto_import.py` 的提示词要求「没有个股观点就返回 `opinions: []`，分析放进 summary」）。这些内容因此做不了下面三件事：

- 按话题筛选，例如只看「美联储」
- 统计立场，例如「这周几位博主认为 1 月会加息」
- 跟踪某位博主在同一话题上的转向

## 用户能做什么（第 1 步结束时）

第 1 步不加用户界面，只保证新导入的视频都带上结构化的话题观点，并能通过管理员接口 `GET /api/v1/admin/youtube-auto-import/topic-views`（可按 `video_id`、`channel_id`、`topic_key`、`category`、`since`、`until` 筛选）查看，供第 2、3 步使用。管理后台「YouTube 导入」的运行结果里，每个视频多显示「话题观点 N 条」，有丢弃时附「未通过校验丢弃 M 条」；本功能上线前的运行没有这项数字，不显示。

## 规则

### 什么算话题观点

- 博主**明确表达**的判断，对象**不是单独一家上市公司**：宏观数据、美联储和利率、美债、美元汇率、大宗商品、资金流向、板块和行业、大盘、交易策略、风险提示、即将发生的事件。
- 针对单只股票的判断仍然放在 `opinions`，不能重复写进话题观点。行业观点可以在 `related_tickers` 里列出博主点名的股票。
- 只复述新闻、没有表达判断的内容不算。比如「CPI 公布为 2.9%」不算，「CPI 2.9% 说明通胀没下来，1 月还会加息」算。
- 每个视频最多 8 条，按博主强调的程度排序，同一话题合并成一条。

### 字段

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `category` | 是 | 固定取值：`macro` 宏观、`rates` 利率与美联储、`flows` 大盘与资金、`sector` 行业、`strategy` 操作策略、`risk` 风险提示、`event` 前瞻事件、`other` 其他 |
| `topic_key` | 是 | 固定词表（见下），用于跨视频统计；词表外的用 `other` |
| `topic` | 是 | 中文短标签，2～12 字，给界面显示，如「美联储 加息」「10 年期美债」 |
| `claim` | 是 | 中文一句话主张，≤ 80 字。视频里说到数字、条件或时间的必须写进去 |
| `stance` | 是 | 博主对这个话题的立场，中文 2～8 字，如「偏鹰」「收益率上行」「看多半导体」 |
| `market_impact` | 是 | 博主认为对美股的影响：`positive` / `negative` / `neutral` / `mixed`，没说就填 `neutral` |
| `time_horizon` | 否 | 博主说的时间范围，原样中文，如「1 月议息会议前」 |
| `related_tickers` | 否 | 博主点名的相关股票代码，最多 5 个，规则同个股观点（字幕识别不确定就不写） |
| `evidence_quote` | 是 | 字幕原文里能支撑这条观点的一句话，**逐字照抄**，≤ 120 字，保留原语言 |

`topic_key` 词表（第一版，加词只改后端常量和本文）：

`fed_policy` 美联储政策 · `inflation` 通胀 · `labor` 就业 · `growth` 经济增长 / 衰退 · `treasury_yields` 美债收益率 · `dollar_fx` 美元与汇率 · `credit` 信用与流动性 · `commodities` 原油与大宗 · `fiscal_policy` 财政与关税 · `geopolitics` 地缘政治 · `index_trend` 大盘走势 · `fund_flows` 资金与仓位 · `ai_capex` AI 投资周期 · `earnings_season` 财报季 · `sector_rotation` 板块轮动 · `crypto` 加密资产 · `other` 其他

### 防编造

- `evidence_quote` 由后端在字幕里核对：去掉空白和标点后必须是字幕的子串。核对不通过的那一条**丢弃**，不写库，并计入运行结果的「已丢弃」数字，便于观察模型是否在编。
- 字段非法的单条（分类不在取值里、缺 `claim` 等）同样丢弃，**不影响**同一视频的个股观点入库。个股观点的校验规则不变。
- 不做方向分数，不做置信度数字（产品原则 6：不展示观点的数字分数）。

### 存储与替换

- 新表 `youtube_topic_views`，一条话题观点一行。
- 和个股观点一样，同一视频最新一次导入是准的：写入前先删掉该视频的全部旧话题观点。
- 删除博主时（管理后台「YouTube 观点」）一并删除其话题观点。
- 后台逐条删除观点时，删掉一个视频的最后一条观点（含只有摘要的视频级行）会先删除该视频的话题观点，再删观点；话题观点删除失败则观点保留，可再删一次。
- 只允许后端 service role 读写（不开 RLS 策略），读者通过后端接口读取，和 `youtube_creator_distillations` 一致。

### 费用

- 新视频：还是**一次** DeepSeek 调用，提示词和输出变长，单视频费用会略增。上线前用 3～5 个已收录视频在本地估算一次（需要你同意才调用）。
- 历史视频：第 1 步**不回填**。回填需要对旧视频重新付费分析，是否回填、回填多少由你决定，另行安排。

### 不做什么

- 不改个股观点的字段、校验和展示。
- 不给话题观点做「事后表现」或命中率（第 3 步再讨论口径）。
- 不加用户可见页面、不加导航。
- 暂不提供出处时间点（见「后续」）。

## 实现

### 提示词改动（`youtube_auto_import.py`）

模板 `_TEMPLATE` 增加：

```json
"topic_views": [
  {
    "category": "rates",
    "topic_key": "fed_policy",
    "topic": "美联储 加息",
    "claim": "他判断 1 月议息会议再加息 25 个基点的概率不低，前提是 11 月核心 PCE 不回落",
    "stance": "偏鹰",
    "market_impact": "negative",
    "time_horizon": "1 月议息会议前",
    "related_tickers": [],
    "evidence_quote": "TRANSCRIPT_SENTENCE"
  }
]
```

`SYSTEM_PROMPT` 追加（英文，与现有提示词一致）：

```
Also extract topic_views: judgments the creator explicitly expresses about subjects other than a single listed company
(macro data, the Fed and rates, Treasuries, the dollar, commodities, fund flows, sectors, the overall market, trading strategy, risks, upcoming events).
A judgment about one company belongs in opinions, never in topic_views. Restating news without a judgment is not a topic view.
category must be one of macro, rates, flows, sector, strategy, risk, event, other.
topic_key must be one of <TOPIC_KEYS>; use other when none fits.
topic is a 2-12 character Chinese label. claim is one Chinese sentence of at most 80 characters and must keep every number, condition or date the creator gives.
stance is a 2-8 character Chinese phrase. market_impact is the creator's stated effect on US stocks: positive, negative, neutral or mixed.
evidence_quote copies one sentence from the transcript verbatim, in its original language, at most 120 characters.
Return at most 8 topic_views ordered by emphasis, merge views on the same topic, and return topic_views: [] when there are none.
Never invent a topic view to fill the array.
```

`<TOPIC_KEYS>` 由后端常量拼进去，词表只在一处维护。

### 后端

| 位置 | 改动 |
| --- | --- |
| `app/services/youtube_topic_views.py` | 词表常量、`clean_topic_views(raw, transcript)`：校验字段、核对 `evidence_quote`、返回 `(kept, dropped_count)`；`rows_for_video`；`YouTubeTopicViewStore`（`replace_for_video`、`delete_for_channel`、`delete_for_video`、`list`） |
| `app/services/youtube_auto_import.py` | 模板和提示词按上文修改（词表从 `TOPIC_KEYS` 拼入）；`save_topic_views` 在个股观点导入成功后清洗并替换话题观点，运行结果的每个视频多记 `topic_view_count`、`topic_view_dropped`，失败时记 `topic_view_error`。模型原始的 `topic_views` 不进 `build_payload`，未经核对的内容不会落进个股观点的 `raw_payload` |
| `app/services/youtube_stock_opinions.py` | `delete_creator` 先删画像和话题观点，最后删个股观点（失败可重试）；`delete_opinion` 删到视频最后一条观点时先删该视频的话题观点；表还不存在时跳过话题观点 |
| `app/api/routes/youtube_auto_import.py` | 管理员只读接口 `GET /admin/youtube-auto-import/topic-views`；词表或分类非法返回 422，表不存在返回 503 `tables_missing` |
| Web `components/admin/YouTubeAutoImportPanel.tsx` | 运行结果显示话题观点条数 |

写入顺序：个股观点先入库（现有路径不动），再替换话题观点。视频、频道（已校正的频道 ID）和日期取自刚写入的个股观点行。替换是先删后插，不是事务：插入失败时该视频暂时没有话题观点。话题观点写入失败只记日志和运行结果，不把视频标成导入失败；重新导入该视频会重新付费分析，所以不会自动补写。

手动 JSON 导入：手动导入没有字幕可核对，不写话题观点；JSON 里即使带 `topic_views` 也会忽略（不影响导入）。

### 数据库（`kolvex-backend-py/supabase/migrations/20261221090000_youtube_topic_views.sql`）

```sql
-- 话题观点：YouTube 视频里个股以外的结构化观点（宏观、利率、资金、行业、策略、风险、事件）。
-- 同一视频最新一次导入替换全部旧记录。只有后端（service role）读写。

create table public.youtube_topic_views (
    id uuid primary key default gen_random_uuid(),
    video_id text not null,
    channel_id text not null,
    video_published_at timestamptz,
    opinion_date date not null,
    position smallint not null check (position between 0 and 7),
    category text not null
        check (category in ('macro', 'rates', 'flows', 'sector', 'strategy', 'risk', 'event', 'other')),
    topic_key text not null,
    topic text not null check (char_length(topic) between 1 and 24),
    claim text not null check (char_length(claim) between 1 and 200),
    stance text not null check (char_length(stance) between 1 and 16),
    market_impact text not null default 'neutral'
        check (market_impact in ('positive', 'negative', 'neutral', 'mixed')),
    time_horizon text,
    related_tickers text[] not null default '{}' check (cardinality(related_tickers) <= 5),
    evidence_quote text not null,
    source_model text,
    analyzed_at timestamptz,
    created_at timestamptz not null default now(),
    unique (video_id, position)
);

comment on table public.youtube_topic_views is
    'Non-single-stock views extracted from YouTube videos; evidence_quote is checked against the transcript.';

create index youtube_topic_views_topic_date_idx
    on public.youtube_topic_views (topic_key, opinion_date desc);
create index youtube_topic_views_channel_date_idx
    on public.youtube_topic_views (channel_id, opinion_date desc);
create index youtube_topic_views_category_date_idx
    on public.youtube_topic_views (category, opinion_date desc);

alter table public.youtube_topic_views enable row level security;
-- No policies: clients never access this table directly.
```

`opinion_date` 取导入时为该视频个股观点算出的同一个日期，保证同一视频的话题观点和个股观点落在同一天。

`topic_key` 不在数据库里加 check：词表会扩充，由后端校验，避免每次加词都要迁移。

### 上线顺序

1. 应用迁移。
2. 部署后端。worker 不用更新（字幕格式没变）。
3. 部署 Web（只有管理后台运行结果多一列）。

## 验证

- 已验证：`tests/test_youtube_topic_views.py`（字段校验、词表外取 `other`、引文核对含空白 / 标点 / 大小写 / 全半角差异、编造或过短引文丢弃、只取前 8 条、股票代码规整、行数据取自个股观点行、先删后插、删除博主时表不存在可跳过、写入失败视频仍算导入成功、提示词包含全部词表、管理员接口筛选和报错）；`tests/test_youtube_auto_import.py` 用真实 PostgREST 序列化验证只有摘要的视频也会清掉旧话题观点；`tests/test_youtube_creator_admin.py` 验证删除博主连带删除；`tests/test_youtube_opinion_admin.py` 验证删除视频最后一条观点时先删话题观点、还有其他观点时不删、话题观点删除失败时观点保留、表不存在时不挡删除。
- 未验证：没有用真实字幕调用 DeepSeek 试跑（**会产生费用，需要单独同意**），所以漏抽率、把个股观点放进话题、`claim` 丢数字、引文核对丢弃率都还不知道；迁移没有在任何数据库上执行过；管理后台的新文字没有在浏览器里看过。

## 后续（不在第 1 步）

- **出处时间点**：worker 现在发给后端的字幕只有文字（`auto_import.py` 的 `transcript_text` 丢掉了分段时间）。改成每行带 `[mm:ss]` 后，模型可以回填时间点，界面就能跳到原视频对应位置。需要同时改 worker 和后端，worker 要重新安装。
- **来源类型**：区分「头部媒体」和个人博主，属于频道级字段，和本表无关。
- **英文界面**：`claim`、`topic`、`stance` 是中文，第 2 步上界面时接入[内容翻译](content-translation.md)。
- **App**：第 1 步没有界面，App 无需跟进；第 2 步时在 `kolvex-mobile/MIGRATION.md` 登记。
