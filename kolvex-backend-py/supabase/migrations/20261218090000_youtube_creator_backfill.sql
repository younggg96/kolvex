-- Frozen channel and public uploads selected by the admin. Null for ordinary runs.
alter table public.youtube_auto_import_runs
    add column if not exists creator_target jsonb
    check (jsonb_typeof(creator_target) = 'object');
