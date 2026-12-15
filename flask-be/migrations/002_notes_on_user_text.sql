-- Initializes the study tables on a fresh database and extends existing ones.
--   user_text = one generated set of notes (progress: PENDING / IN_PROGRESS / COMPLETED / FAILED)
--   history   = one study session on a user_text (opened -> ended, with duration)

CREATE TABLE IF NOT EXISTS user_text (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id),
    title VARCHAR(255) NOT NULL,
    description TEXT,
    progress VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS history (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id),
    user_text_id BIGINT NOT NULL REFERENCES user_text(id),
    action VARCHAR(50) NOT NULL DEFAULT 'opened',
    started_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMPTZ,
    duration_seconds INT
);

-- Store the input and the generated sticky notes on user_text.
ALTER TABLE user_text ADD COLUMN IF NOT EXISTS query TEXT;
ALTER TABLE user_text ADD COLUMN IF NOT EXISTS notes JSONB;   -- [{"title": ..., "content": [...]}]
ALTER TABLE user_text ADD COLUMN IF NOT EXISTS total_notes INT NOT NULL DEFAULT 0;
ALTER TABLE user_text ADD COLUMN IF NOT EXISTS completed_notes INT NOT NULL DEFAULT 0;
ALTER TABLE user_text ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS idx_user_text_user_created
    ON user_text (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_history_user_started
    ON history (user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_history_user_text
    ON history (user_text_id);


CREATE OR REPLACE VIEW user_text_progress AS
SELECT
    t.id AS user_text_id,
    t.user_id,
    t.title,
    t.progress,
    t.completed_notes,
    t.total_notes,
    CASE WHEN t.total_notes = 0 THEN 0
         ELSE ROUND(100.0 * t.completed_notes / t.total_notes, 1)
    END AS percent_complete,
    COUNT(h.id) AS sessions,
    COALESCE(SUM(h.duration_seconds), 0) AS total_seconds,
    MAX(h.started_at) AS last_opened_at
FROM user_text t
LEFT JOIN history h ON h.user_text_id = t.id
GROUP BY t.id;
