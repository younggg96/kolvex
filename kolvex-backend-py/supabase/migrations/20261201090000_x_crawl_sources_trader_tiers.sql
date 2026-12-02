-- Add the top two tiers ("夯" and "顶级") of the 2026-11 global trader tier list to the X crawl list.
-- Re-adding a creator an admin had deleted turns it back on, same as adding it on the admin page.
begin;

insert into public.x_crawl_sources (username)
values
    -- 夯: champions / market-proven
    ('markminervini'), ('peterlbrandt'), ('qullamaggie'), ('lindaraschke'), ('alphatrends'),
    ('theonelanceb'), ('martinlukkt'), ('jlawstock'), ('oliverkell_'), ('andreaungeroyt'),
    -- 顶级: top tier (crypto-only accounts left out: Kolvex covers US stocks)
    ('jam_croissant'), ('ksidiii'), ('traderstewie'), ('mikebellafiore'), ('traderxiaoxia')
on conflict (username) do update
    set enabled = true, deleted_at = null, updated_at = now();

commit;
