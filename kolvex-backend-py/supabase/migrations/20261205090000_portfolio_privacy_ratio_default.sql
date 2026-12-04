-- Community holdings sharing: new portfolio connections share proportions only.
-- Existing rows keep the privacy settings their owners already have; nothing is rewritten.
-- Listing in the community is a separate opt-in (`list_in_community`, default false)
-- that the backend sets when a user joins from /dashboard/community.

ALTER TABLE public.portfolio_connections
    ALTER COLUMN privacy_settings SET DEFAULT '{
        "show_total_value": false,
        "show_total_pnl": false,
        "show_pnl_percent": true,
        "show_positions_count": true,
        "show_shares": false,
        "show_position_value": false,
        "show_position_pnl": false,
        "show_position_pnl_per_share": false,
        "show_position_weight": true,
        "show_position_cost": false,
        "hidden_accounts": [],
        "list_in_community": false
    }'::jsonb;
