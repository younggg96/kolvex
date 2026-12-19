-- An admin can add several YouTube creators at once: each gets its own queued run and the
-- single worker takes them one after another. Replaces "one queued or running run in total".

drop index if exists public.youtube_auto_import_runs_one_active_idx;

-- Still only one run at a time is being worked on.
create unique index youtube_auto_import_runs_one_running_idx
    on public.youtube_auto_import_runs ((true))
    where status = 'running';

-- Ordinary ("run now" and scheduled) runs cover every tracked creator, so one is enough.
create unique index youtube_auto_import_runs_one_active_ordinary_idx
    on public.youtube_auto_import_runs ((true))
    where status in ('queued', 'running') and creator_target is null;

-- The same creator is not queued twice.
create unique index youtube_auto_import_runs_one_active_per_creator_idx
    on public.youtube_auto_import_runs ((creator_target ->> 'channel_id'))
    where status in ('queued', 'running') and creator_target is not null;
