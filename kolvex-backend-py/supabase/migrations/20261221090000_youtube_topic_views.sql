-- 话题观点：YouTube 视频里个股以外的结构化观点（宏观、利率、资金、行业、策略、风险、事件）。
-- 同一视频最新一次自动导入替换全部旧记录。只有后端（service role）读写。见 docs/topic-views.md。

create table public.youtube_topic_views (
    id uuid primary key default gen_random_uuid(),
    video_id text not null,
    channel_id text not null,
    video_published_at timestamptz,
    opinion_date date not null,
    position smallint not null check (position between 0 and 7),
    category text not null
        check (category in ('macro', 'rates', 'flows', 'sector', 'strategy', 'risk', 'event', 'other')),
    -- 词表由后端维护（会扩充），这里不加 check。
    topic_key text not null,
    topic text not null check (char_length(topic) between 1 and 24),
    claim text not null check (char_length(claim) between 1 and 200),
    stance text not null check (char_length(stance) between 1 and 16),
    market_impact text not null default 'neutral'
        check (market_impact in ('positive', 'negative', 'neutral', 'mixed')),
    time_horizon text,
    related_tickers text[] not null default '{}' check (cardinality(related_tickers) <= 5),
    -- 字幕原文，后端写入前已核对是字幕的子串。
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
