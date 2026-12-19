CREATE TABLE IF NOT EXISTS recall_attempts (
    user_text_id BIGINT NOT NULL REFERENCES user_text(id) ON DELETE CASCADE,
    id UUID NOT NULL,
    note_id TEXT NOT NULL,
    answer TEXT NOT NULL,
    feedback JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (user_text_id, id)
);
