-- Allow sharing a whole daily brief issue. The snapshot is still built by the backend from the
-- stored brief; existing rows, grants and RLS are unchanged.
begin;

alter table public.content_shares drop constraint if exists content_shares_kind_check;
alter table public.content_shares add constraint content_shares_kind_check check (
    kind in ('chat', 'opinion', 'x_post', 'person_update', 'options_candidate', 'research', 'brief')
);

commit;
