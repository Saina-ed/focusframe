ALTER TABLE users
    ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS reset_token_hash TEXT,
    ADD COLUMN IF NOT EXISTS reset_expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS reset_requested_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS users_reset_token_hash_idx
    ON users (reset_token_hash) WHERE reset_token_hash IS NOT NULL;
