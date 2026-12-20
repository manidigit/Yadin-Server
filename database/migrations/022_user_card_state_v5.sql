-- Migration 022: Architecture v5 Step 3 — Lazy Merged user_card_state (MariaDB 10.6+)
-- Idempotent & non-destructive: keeps legacy user_learning_states & user_difficulty_states untouched
-- for rollback and Step 4 shadow comparison.
-- Explicitly omits deprecated columns (monthly_wrong_count, has_path_failure).

CREATE TABLE IF NOT EXISTS user_card_state (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    concept_id BIGINT UNSIGNED NOT NULL,
    concept_public_id CHAR(36) NOT NULL,
    direction ENUM('NORMAL', 'REVERSE') NOT NULL DEFAULT 'NORMAL',
    target_language CHAR(2) NOT NULL DEFAULT 'fa',
    stage ENUM('DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED') NOT NULL DEFAULT 'DAILY',
    next_review_day CHAR(10) NULL,
    last_reviewed_day CHAR(10) NULL,
    sm2_repetitions INT UNSIGNED NOT NULL DEFAULT 0,
    sm2_easiness_factor DECIMAL(5, 3) NOT NULL DEFAULT 2.500,
    sm2_interval_days INT UNSIGNED NOT NULL DEFAULT 0,
    fsrs_stability DOUBLE NOT NULL DEFAULT 0.0,
    fsrs_difficulty DOUBLE NOT NULL DEFAULT 5.0,
    fsrs_reps INT UNSIGNED NOT NULL DEFAULT 0,
    fsrs_lapses INT UNSIGNED NOT NULL DEFAULT 0,
    fsrs_state TINYINT UNSIGNED NOT NULL DEFAULT 0,
    difficulty ENUM('EASY', 'MEDIUM', 'HARD', 'VERY_HARD') NOT NULL DEFAULT 'EASY',
    difficulty_consecutive_correct INT UNSIGNED NOT NULL DEFAULT 0,
    difficulty_consecutive_wrong INT UNSIGNED NOT NULL DEFAULT 0,
    has_reached_very_hard TINYINT(1) NOT NULL DEFAULT 0,
    total_reviews INT UNSIGNED NOT NULL DEFAULT 0,
    total_correct INT UNSIGNED NOT NULL DEFAULT 0,
    lapses INT UNSIGNED NOT NULL DEFAULT 0,
    last_attempt_at BIGINT UNSIGNED NOT NULL DEFAULT 0,
    last_device_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
    rev BIGINT UNSIGNED NOT NULL DEFAULT 1,
    client_updated_at BIGINT UNSIGNED NOT NULL DEFAULT 0,
    deleted_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_card_state_key (user_id, concept_id, direction),
    UNIQUE KEY uq_user_card_state_pub (user_id, public_id),
    KEY idx_user_card_state_due (user_id, direction, deleted_at, stage, next_review_day),
    KEY idx_user_card_state_concept (concept_id, direction),
    KEY idx_user_card_state_rev (user_id, rev),
    CONSTRAINT fk_ucs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_ucs_concept FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Non-destructive lazy backfill of practiced learning states only
INSERT IGNORE INTO user_card_state (
    public_id, user_id, concept_id, concept_public_id, direction, target_language,
    stage, next_review_day, last_reviewed_day,
    sm2_repetitions, sm2_easiness_factor, sm2_interval_days,
    fsrs_stability, fsrs_difficulty, fsrs_reps, fsrs_lapses, fsrs_state,
    difficulty, difficulty_consecutive_correct, difficulty_consecutive_wrong, has_reached_very_hard,
    total_reviews, total_correct, lapses, last_attempt_at, last_device_id,
    rev, client_updated_at, deleted_at, created_at, updated_at
)
SELECT
    ls.public_id,
    ls.user_id,
    ls.concept_id,
    ls.concept_public_id,
    ls.direction,
    CASE WHEN ls.direction = 'REVERSE' THEN 'es' ELSE 'fa' END,
    ls.stage,
    ls.next_review_day,
    ls.last_reviewed_day,
    ls.sm2_repetitions,
    ls.sm2_easiness_factor,
    ls.sm2_interval_days,
    ls.fsrs_stability,
    ls.fsrs_difficulty,
    ls.fsrs_reps,
    ls.fsrs_lapses,
    ls.fsrs_state,
    COALESCE(ds.current_difficulty, 'EASY'),
    COALESCE(ds.consecutive_correct, 0),
    COALESCE(ds.consecutive_wrong, 0),
    COALESCE(ds.has_reached_very_hard, 0),
    0,
    0,
    ls.fsrs_lapses,
    0,
    0,
    ls.version,
    GREATEST(ls.client_updated_at, COALESCE(ds.client_updated_at, 0)),
    ls.deleted_at,
    ls.created_at,
    ls.updated_at
FROM user_learning_states ls
LEFT JOIN user_difficulty_states ds
  ON ds.user_id = ls.user_id AND ds.concept_id = ls.concept_id AND ds.direction = ls.direction AND ds.deleted_at IS NULL
WHERE ls.deleted_at IS NULL
  AND (
      ls.last_reviewed_day IS NOT NULL
      OR ls.stage <> 'DAILY'
      OR ls.sm2_repetitions > 0
      OR ls.fsrs_reps > 0
      OR COALESCE(ds.has_reached_very_hard, 0) = 1
      OR COALESCE(ds.consecutive_correct, 0) > 0
      OR COALESCE(ds.consecutive_wrong, 0) > 0
      OR COALESCE(ds.current_difficulty, 'EASY') <> 'EASY'
  );
