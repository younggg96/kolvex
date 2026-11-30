-- Answer preferences the user stated in chat ("回答短一点", "我做长线"), remembered across
-- conversations. Written by the backend (service role) only; the existing RLS policies on
-- chat_user_memory already let users read and delete their own row.
-- {"answer_length": {"value": "short", "since": "2026-11-30"}, "horizon": {...}}
ALTER TABLE public.chat_user_memory
    ADD COLUMN IF NOT EXISTS preferences JSONB NOT NULL DEFAULT '{}'::jsonb;
