-- Which way each collected Xiaohongshu post leans on each stock it names (one row per pair).
-- Written by the local collector; read through the FastAPI service role for the stock ranking.
create table public.xhs_stock_views (
  note_id text not null,
  ticker text not null,
  leaning text not null check (leaning in ('bullish', 'bearish', 'neutral')),
  published_on date not null,
  title text not null,
  url text not null,
  author_nickname text,
  collected_at timestamptz not null default now(),
  primary key (note_id, ticker)
);

create index xhs_stock_views_published_idx on public.xhs_stock_views (published_on);

alter table public.xhs_stock_views enable row level security;
revoke all on public.xhs_stock_views from public, anon, authenticated;
grant select, insert, update on public.xhs_stock_views to service_role;
