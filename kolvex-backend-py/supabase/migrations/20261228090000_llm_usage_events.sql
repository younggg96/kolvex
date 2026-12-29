-- Log of every paid model call (app/services/llm_usage.py, docs/llm-usage.md), shown to
-- administrators only. free_llm_usage_events stays the ledger that enforces the free allowance.
begin;

create table public.llm_usage_events (
    id bigint generated always as identity primary key,
    -- null: a job with no signed-in user. No foreign key, so deleting a user keeps the spend.
    user_id uuid,
    feature text not null check (char_length(feature) between 1 and 40),
    provider text not null check (char_length(provider) between 1 and 40),
    model text not null check (char_length(model) between 1 and 100),
    -- true: called with the user's own key, so it cost the site nothing.
    own_key boolean not null default false,
    -- null when the provider reported no usage.
    cache_hit_tokens integer check (cache_hit_tokens >= 0),
    cache_miss_tokens integer check (cache_miss_tokens >= 0),
    output_tokens integer check (output_tokens >= 0),
    -- Estimated millionths of a yuan on the site's key; null when unknown or own_key.
    cost_micro_yuan bigint check (cost_micro_yuan >= 0),
    -- http_402, or an exception class name. null: the call succeeded.
    error text check (char_length(error) <= 80),
    created_at timestamptz not null default now()
);

create index llm_usage_events_created on public.llm_usage_events (created_at desc, id desc);
create index llm_usage_events_user_created
    on public.llm_usage_events (user_id, created_at desc, id desc);

alter table public.llm_usage_events enable row level security;
revoke all on public.llm_usage_events from anon, authenticated;
grant select, insert on public.llm_usage_events to service_role;

-- History: the free allowance ledger already recorded users' calls on the site's key.
insert into public.llm_usage_events (
    user_id, feature, provider, model, cache_hit_tokens, cache_miss_tokens, output_tokens,
    cost_micro_yuan, created_at
)
select user_id, 'free_allowance', 'deepseek', model, cache_hit_tokens, cache_miss_tokens,
    output_tokens, cost_micro_yuan, created_at
from public.free_llm_usage_events;

-- Totals since a time, and the same split by user, by feature and by model.
create function public.llm_usage_summary(p_since timestamptz)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
    with grouped as (
        select
            grouping(e.user_id, e.feature, e.model) as level,
            e.user_id, e.feature, e.model,
            count(*) as calls,
            count(*) filter (where e.error is not null) as failed,
            count(*) filter (where e.own_key) as own_key_calls,
            count(*) filter (
                where not e.own_key and e.cost_micro_yuan is null
            ) as unpriced_calls,
            coalesce(sum(e.cache_hit_tokens), 0) as cache_hit_tokens,
            coalesce(sum(e.cache_miss_tokens), 0) as cache_miss_tokens,
            coalesce(sum(e.output_tokens), 0) as output_tokens,
            coalesce(sum(e.cost_micro_yuan), 0) as cost_micro_yuan,
            max(e.created_at) as last_at
        from public.llm_usage_events e
        where e.created_at >= p_since
        group by grouping sets ((), (e.user_id), (e.feature), (e.model))
    ),
    top_users as (
        select g.*, p.email, p.username
        from grouped g
        left join public.user_profiles p on p.id = g.user_id
        where g.level = 3
        order by g.cost_micro_yuan desc, g.calls desc
        limit 100
    )
    select jsonb_build_object(
        'total', (select to_jsonb(g) - 'level' - 'user_id' - 'feature' - 'model'
                  from grouped g where g.level = 7),
        'users', (select coalesce(jsonb_agg(
                      to_jsonb(u) - 'level' - 'feature' - 'model'
                      order by u.cost_micro_yuan desc, u.calls desc), '[]'::jsonb)
                  from top_users u),
        'features', (select coalesce(jsonb_agg(
                         to_jsonb(g) - 'level' - 'user_id' - 'model'
                         order by g.cost_micro_yuan desc, g.calls desc), '[]'::jsonb)
                     from grouped g where g.level = 5),
        'models', (select coalesce(jsonb_agg(
                       to_jsonb(g) - 'level' - 'user_id' - 'feature'
                       order by g.cost_micro_yuan desc, g.calls desc), '[]'::jsonb)
                   from grouped g where g.level = 6)
    );
$$;

revoke all on function public.llm_usage_summary(timestamptz) from public, anon, authenticated;
grant execute on function public.llm_usage_summary(timestamptz) to service_role;

commit;
