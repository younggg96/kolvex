-- Shown beside the market risk score (GET /market-risk/context); neither enters the model.
create table public.put_call_observations (
  date date primary key,
  total numeric not null check (total > 0),
  index_options numeric not null check (index_options > 0),
  etp numeric not null check (etp > 0),
  equity numeric not null check (equity > 0),
  call_volume bigint not null check (call_volume > 0),
  put_volume bigint not null check (put_volume > 0),
  updated_at timestamptz not null default now()
);

create table public.aaii_sentiment_observations (
  date date primary key,
  bullish numeric not null check (bullish between 0 and 100),
  neutral numeric not null check (neutral between 0 and 100),
  bearish numeric not null check (bearish between 0 and 100),
  updated_at timestamptz not null default now()
);

alter table public.put_call_observations enable row level security;
revoke all on public.put_call_observations from public, anon, authenticated;
grant select, insert, update on public.put_call_observations to service_role;

alter table public.aaii_sentiment_observations enable row level security;
revoke all on public.aaii_sentiment_observations from public, anon, authenticated;
grant select, insert, update on public.aaii_sentiment_observations to service_role;
