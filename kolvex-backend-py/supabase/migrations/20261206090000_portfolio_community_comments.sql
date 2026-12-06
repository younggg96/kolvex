-- 持仓社区留言：登录用户在成员持仓页下留言，可回复一层。
-- 只有后端（service role）读写；成员离开社区后留言保留但不再展示。

create table public.portfolio_community_comments (
    id uuid primary key default gen_random_uuid(),
    -- 持仓主人（留言所在的页面）。
    owner_id uuid not null references auth.users(id) on delete cascade,
    author_id uuid not null references auth.users(id) on delete cascade,
    -- 回复的顶层留言；后端保证只有一层。
    parent_id uuid references public.portfolio_community_comments(id) on delete cascade,
    body text not null check (char_length(btrim(body)) between 1 and 500),
    created_at timestamptz not null default now(),
    deleted_at timestamptz,
    deleted_by uuid references auth.users(id) on delete set null
);

comment on table public.portfolio_community_comments is
    'Comments on a community member''s shared holdings; soft-deleted rows keep replies in place.';

create index portfolio_community_comments_owner_idx
    on public.portfolio_community_comments (owner_id, created_at desc)
    where parent_id is null;

create index portfolio_community_comments_parent_idx
    on public.portfolio_community_comments (parent_id, created_at);

-- 限流查询：某人最近发过的留言。
create index portfolio_community_comments_author_idx
    on public.portfolio_community_comments (author_id, created_at desc);

alter table public.portfolio_community_comments enable row level security;
-- No policies: clients never access this table directly.
