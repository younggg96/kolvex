-- The daily brief email goes out once per brief edition: pre-market, intraday and after-hours.
begin;

-- {edition: "HH:MM"} in the row's timezone; empty means one daily send at send_time.
alter table public.email_settings
    add column send_times jsonb not null default '{}'::jsonb;

-- 08:30 ET is an hour before the open, 12:30 mid-session, 17:00 an hour after the close
-- (the reference times of the three brief editions). Weekdays only; holidays have no brief.
update public.email_settings
set send_times = '{"morning": "08:30", "intraday": "12:30", "evening": "17:00"}'::jsonb,
    timezone = 'America/New_York',
    weekdays = '{0,1,2,3,4}'
where kind = 'daily_brief';

-- One draft per kind, day and edition ('' for kinds sent once a day).
alter table public.email_drafts
    add column edition text not null default ''
        check (edition in ('', 'morning', 'intraday', 'evening'));
alter table public.email_drafts drop constraint email_drafts_kind_send_date_key;
alter table public.email_drafts
    add constraint email_drafts_kind_send_date_edition_key unique (kind, send_date, edition);

commit;
