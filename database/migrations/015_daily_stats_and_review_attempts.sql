-- Phase 1 of the compact storage architecture (docs/yadin-db-new-architecture-proposal.md).
-- Purely additive: two new tables plus idempotent backfills. No existing column,
-- table or row is changed or removed, and quota is still read from user_review_history.

CREATE TABLE IF NOT EXISTS user_daily_stats (
    user_id BIGINT UNSIGNED NOT NULL,
    stat_day CHAR(10) NOT NULL,
    direction ENUM('NORMAL', 'REVERSE') NOT NULL,
    device_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
    reviewed INT UNSIGNED NOT NULL DEFAULT 0,
    correct INT UNSIGNED NOT NULL DEFAULT 0,
    flashcard_count INT UNSIGNED NOT NULL DEFAULT 0,
    quiz_count INT UNSIGNED NOT NULL DEFAULT 0,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, stat_day, direction, device_id),
    CONSTRAINT fk_user_daily_stats_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_review_attempts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    attempt_id CHAR(36) NOT NULL,
    device_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
    reviewed_at BIGINT UNSIGNED NOT NULL,
    quota_day CHAR(10) NULL,
    entitlement_tier VARCHAR(16) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_review_attempts_user_attempt (user_id, attempt_id),
    KEY idx_review_attempts_created (created_at),
    KEY idx_review_attempts_quota (user_id, quota_day, entitlement_tier),
    CONSTRAINT fk_review_attempts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Backfill daily totals from existing history (device 0 = unknown). Runs only while the table is empty.
INSERT INTO user_daily_stats (user_id, stat_day, direction, device_id, reviewed, correct, flashcard_count, quiz_count)
SELECT h.user_id, h.reviewed_day, h.direction, 0, COUNT(*), SUM(h.is_correct),
       SUM(h.mode = 'FLASHCARD'), SUM(h.mode = 'QUIZ')
FROM user_review_history h
WHERE NOT EXISTS (SELECT 1 FROM user_daily_stats)
GROUP BY h.user_id, h.reviewed_day, h.direction;

-- Backfill the last 90 days of attempts so retry de-duplication and quota derivation work from day one.
INSERT IGNORE INTO user_review_attempts (user_id, attempt_id, device_id, reviewed_at, quota_day, entitlement_tier, created_at)
SELECT user_id, review_attempt_id, 0, reviewed_at, quota_day, entitlement_tier, created_at
FROM user_review_history
WHERE reviewed_at >= (UNIX_TIMESTAMP() - 90 * 86400) * 1000;
