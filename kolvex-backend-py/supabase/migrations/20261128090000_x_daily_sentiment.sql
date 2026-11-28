-- One sentiment digest per completed Pacific date, built from the X posts already in x_posts.
-- Written by the local X collector after each run; reads go through the FastAPI service role,
-- like xhs_daily_sentiment.
create table public.x_daily_sentiment (
  date_pt date primary key,
  captured_at timestamptz not null,
  sample jsonb not null,
  sentiment jsonb not null,
  topics jsonb not null check (jsonb_typeof(topics) = 'array'),
  rumors jsonb not null default '[]'::jsonb check (jsonb_typeof(rumors) = 'array'),
  limitations jsonb not null default '[]'::jsonb check (jsonb_typeof(limitations) = 'array'),
  imported_by uuid references auth.users(id) on delete set null,
  imported_at timestamptz not null default now()
);

alter table public.x_daily_sentiment enable row level security;
revoke all on public.x_daily_sentiment from public, anon, authenticated;
grant select, insert, update on public.x_daily_sentiment to service_role;
