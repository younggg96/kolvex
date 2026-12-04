-- 博主画像（蒸馏）：把一位 YouTube 博主已入库的观点归纳成一份可追溯的画像。
-- 每次生成新增一行；读取时取最新一条成功的记录。只有后端（service role）读写。

create table public.youtube_creator_distillations (
    id uuid primary key default gen_random_uuid(),
    channel_id text not null,
    status text not null default 'running'
        check (status in ('running', 'succeeded', 'failed')),
    requested_by uuid references auth.users(id) on delete set null,
    model text,
    -- 代码统计的硬指标（观点数、时间跨度、周期分布、转向记录）。
    stats jsonb not null default '{}'::jsonb check (jsonb_typeof(stats) = 'object'),
    -- 模型归纳并经过出处校验的画像。
    profile jsonb not null default '{}'::jsonb check (jsonb_typeof(profile) = 'object'),
    -- 画像引用到的观点快照：opinion id -> 视频、股票、方向、日期。
    evidence jsonb not null default '{}'::jsonb check (jsonb_typeof(evidence) = 'object'),
    opinion_count integer not null default 0,
    sampled_count integer not null default 0,
    latest_opinion_date date,
    error text,
    created_at timestamptz not null default now(),
    finished_at timestamptz
);

comment on table public.youtube_creator_distillations is
    'Creator profiles distilled from stored YouTube stock opinions; every claim cites opinion ids.';

create index youtube_creator_distillations_channel_idx
    on public.youtube_creator_distillations (channel_id, created_at desc);

-- 同一博主同时最多一个生成中的任务。
create unique index youtube_creator_distillations_one_running_idx
    on public.youtube_creator_distillations (channel_id)
    where status = 'running';

alter table public.youtube_creator_distillations enable row level security;
-- No policies: clients never access this table directly.
