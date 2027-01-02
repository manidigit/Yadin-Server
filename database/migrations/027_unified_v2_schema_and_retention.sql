-- Yadin forward-only migration 027: Shared Data Contract v2 unified schema & retention indexes
-- Target: MariaDB 10.6+ (InnoDB, utf8mb4_unicode_ci)
-- Phase B guarantees:
--   * Strictly forward-only and idempotent (does NOT rewrite migrations 001..026).
--   * Strictly non-destructive (does NOT DROP legacy tables or delete review history).
--   * Adds concepts.note, composite filter indexes, catalog_id_aliases, and retention indexes.

-- 1. Add concepts.note for ES/global notes removed from legacy contents in catalog schemaVersion 2.
ALTER TABLE concepts
    ADD COLUMN IF NOT EXISTS note TEXT NULL,
    ADD KEY IF NOT EXISTS idx_concepts_lang_active_diff (language_code, active, default_difficulty),
    ADD KEY IF NOT EXISTS idx_concepts_deleted_lang_active (deleted_at, language_code, active);

-- 2. Backfill ES concepts.note from legacy contents where empty (non-destructive).
UPDATE concepts c
JOIN (
    SELECT concept_id, MIN(note) AS note_text
    FROM contents
    WHERE language_code = 'es'
      AND note IS NOT NULL
      AND TRIM(note) <> ''
    GROUP BY concept_id
) src ON src.concept_id = c.id
SET c.note = src.note_text
WHERE c.language_code = 'es'
  AND (c.note IS NULL OR TRIM(c.note) = '');

-- 3. Stable legacy-to-canonical ID alias map (e.g. seed 150 faId -> serverFaId).
CREATE TABLE IF NOT EXISTS catalog_id_aliases (
    legacy_id CHAR(36) NOT NULL,
    canonical_id CHAR(36) NOT NULL,
    language_code VARCHAR(12) NOT NULL DEFAULT 'fa',
    reason VARCHAR(128) NOT NULL DEFAULT 'seed150_faId_to_serverFaId',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (legacy_id),
    KEY idx_catalog_id_aliases_canonical (canonical_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Reconcile missing user_card_state aggregate counters from user_review_history
--    strictly where total_reviews = 0 to prevent double counting.
UPDATE user_card_state u
JOIN (
    SELECT
        user_id,
        concept_id,
        direction,
        COUNT(*) AS review_count,
        SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) AS correct_count,
        SUM(CASE WHEN is_correct = 0 THEN 1 ELSE 0 END) AS wrong_count
    FROM user_review_history
    GROUP BY user_id, concept_id, direction
) h
  ON h.user_id = u.user_id
 AND h.concept_id = u.concept_id
 AND h.direction = u.direction
SET u.total_reviews = h.review_count,
    u.total_correct = h.correct_count,
    u.lapses = GREATEST(u.lapses, h.wrong_count)
WHERE u.total_reviews = 0
  AND h.review_count > 0;

-- 5. Retention-support indexes for bounded operational cleanup (90d attempts/audit/logs, expired tokens).
ALTER TABLE sync_operations
    ADD KEY IF NOT EXISTS idx_sync_operations_created_at (created_at);

ALTER TABLE sync_change_log
    ADD KEY IF NOT EXISTS idx_sync_change_log_created_at (created_at);

ALTER TABLE audit_logs
    ADD KEY IF NOT EXISTS idx_audit_logs_created_at (created_at);

ALTER TABLE access_tokens
    ADD KEY IF NOT EXISTS idx_access_tokens_expires_at (expires_at);

ALTER TABLE refresh_tokens
    ADD KEY IF NOT EXISTS idx_refresh_tokens_expires_at (expires_at);
