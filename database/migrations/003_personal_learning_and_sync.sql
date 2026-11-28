-- Yadin forward-only migration 003: Per-user learning states, difficulty states, sessions, append-only history, achievements, and sync log
-- Target: MariaDB 10.6+ (InnoDB, utf8mb4_unicode_ci)

CREATE TABLE IF NOT EXISTS user_learning_states (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    concept_id BIGINT UNSIGNED NOT NULL,
    concept_public_id CHAR(36) NOT NULL,
    direction ENUM('NORMAL', 'REVERSE') NOT NULL DEFAULT 'NORMAL',
    stage ENUM('DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED') NOT NULL DEFAULT 'DAILY',
    next_review_day CHAR(10) NULL,
    last_reviewed_day CHAR(10) NULL,
    sm2_repetitions INT NOT NULL DEFAULT 0,
    sm2_easiness_factor DOUBLE NOT NULL DEFAULT 2.5,
    sm2_interval_days INT NOT NULL DEFAULT 0,
    fsrs_stability DOUBLE NOT NULL DEFAULT 0.0,
    fsrs_difficulty DOUBLE NOT NULL DEFAULT 5.0,
    fsrs_reps INT NOT NULL DEFAULT 0,
    fsrs_lapses INT NOT NULL DEFAULT 0,
    fsrs_state INT NOT NULL DEFAULT 0,
    version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    client_created_at BIGINT UNSIGNED NOT NULL DEFAULT 0,
    client_updated_at BIGINT UNSIGNED NOT NULL DEFAULT 0,
    deleted_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_learning_user_concept_dir (user_id, concept_id, direction),
    UNIQUE KEY uq_user_learning_user_public (user_id, public_id),
    KEY idx_user_learning_stage (user_id, direction, stage),
    KEY idx_user_learning_next_day (user_id, direction, next_review_day),
    KEY idx_user_learning_updated (user_id, updated_at),
    CONSTRAINT fk_user_learning_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_user_learning_concept FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_difficulty_states (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    concept_id BIGINT UNSIGNED NOT NULL,
    concept_public_id CHAR(36) NOT NULL,
    direction ENUM('NORMAL', 'REVERSE') NOT NULL DEFAULT 'NORMAL',
    current_difficulty ENUM('EASY', 'MEDIUM', 'HARD', 'VERY_HARD') NOT NULL DEFAULT 'EASY',
    consecutive_correct INT NOT NULL DEFAULT 0,
    consecutive_wrong INT NOT NULL DEFAULT 0,
    has_reached_very_hard TINYINT(1) NOT NULL DEFAULT 0,
    version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    client_updated_at BIGINT UNSIGNED NOT NULL DEFAULT 0,
    deleted_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_diff_user_concept_dir (user_id, concept_id, direction),
    UNIQUE KEY uq_user_diff_user_public (user_id, public_id),
    KEY idx_user_diff_current (user_id, direction, current_difficulty),
    KEY idx_user_diff_updated (user_id, updated_at),
    CONSTRAINT fk_user_diff_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_user_diff_concept FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_review_sessions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    started_at BIGINT UNSIGNED NOT NULL,
    ended_at BIGINT UNSIGNED NULL,
    review_type ENUM('DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED', 'RANDOM', 'SM2', 'FSRS') NOT NULL,
    mode ENUM('FLASHCARD', 'QUIZ') NOT NULL,
    direction ENUM('NORMAL', 'REVERSE') NOT NULL,
    quiz_level ENUM('BEGINNER', 'NORMAL', 'PROFESSIONAL') NULL,
    status ENUM('ACTIVE', 'COMPLETED', 'ABANDONED') NOT NULL DEFAULT 'ACTIVE',
    current_position INT NOT NULL DEFAULT 0,
    total_items INT NOT NULL DEFAULT 0,
    version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    deleted_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_sessions_user_public (user_id, public_id),
    KEY idx_user_sessions_status (user_id, status, started_at),
    CONSTRAINT fk_user_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_review_session_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    session_id BIGINT UNSIGNED NOT NULL,
    session_public_id CHAR(36) NOT NULL,
    position INT NOT NULL,
    concept_id BIGINT UNSIGNED NOT NULL,
    concept_public_id CHAR(36) NOT NULL,
    direction ENUM('NORMAL', 'REVERSE') NOT NULL,
    state ENUM('PENDING', 'ANSWERED', 'SKIPPED') NOT NULL DEFAULT 'PENDING',
    version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_session_items_user_public (user_id, public_id),
    KEY idx_user_session_items_session_pos (session_id, position),
    KEY idx_user_session_items_concept (concept_id),
    CONSTRAINT fk_user_session_items_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_user_session_items_session FOREIGN KEY (session_id) REFERENCES user_review_sessions(id) ON DELETE CASCADE,
    CONSTRAINT fk_user_session_items_concept FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Append-only review history: deduplicated by (user_id, review_attempt_id), never overwritten
CREATE TABLE IF NOT EXISTS user_review_history (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    session_id BIGINT UNSIGNED NOT NULL,
    session_public_id CHAR(36) NOT NULL,
    review_attempt_id CHAR(36) NOT NULL,
    concept_id BIGINT UNSIGNED NOT NULL,
    concept_public_id CHAR(36) NOT NULL,
    direction ENUM('NORMAL', 'REVERSE') NOT NULL,
    reviewed_at BIGINT UNSIGNED NOT NULL,
    reviewed_day CHAR(10) NOT NULL,
    is_correct TINYINT(1) NOT NULL,
    review_type ENUM('DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED', 'RANDOM', 'SM2', 'FSRS') NOT NULL,
    mode ENUM('FLASHCARD', 'QUIZ') NOT NULL,
    attempt_mode ENUM('FLASHCARD', 'QUIZ') NULL,
    stage_before ENUM('DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED') NOT NULL,
    quiz_level ENUM('BEGINNER', 'NORMAL', 'PROFESSIONAL') NULL,
    options_json LONGTEXT NULL,
    selected_index INT NULL,
    correct_index INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_history_attempt (user_id, review_attempt_id),
    UNIQUE KEY uq_user_history_user_public (user_id, public_id),
    KEY idx_user_history_day (user_id, reviewed_day),
    KEY idx_user_history_reviewed_at (user_id, reviewed_at),
    KEY idx_user_history_session (session_id),
    CONSTRAINT fk_user_history_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_user_history_session FOREIGN KEY (session_id) REFERENCES user_review_sessions(id) ON DELETE CASCADE,
    CONSTRAINT fk_user_history_concept FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_achievements (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    achievement_id VARCHAR(64) NOT NULL,
    unlocked_at BIGINT UNSIGNED NULL,
    progress INT NOT NULL DEFAULT 0,
    version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_achievements_user_ach (user_id, achievement_id),
    CONSTRAINT fk_user_achievements_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Idempotency journal for sync/push operations
CREATE TABLE IF NOT EXISTS sync_operations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    device_id BIGINT UNSIGNED NULL,
    operation_id CHAR(36) NOT NULL,
    entity_type VARCHAR(64) NOT NULL,
    entity_id VARCHAR(64) NOT NULL,
    operation VARCHAR(32) NOT NULL,
    status ENUM('applied', 'duplicate', 'conflict', 'rejected') NOT NULL,
    result_json LONGTEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_sync_operations_user_op (user_id, operation_id),
    KEY idx_sync_operations_created (user_id, created_at),
    CONSTRAINT fk_sync_operations_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_sync_operations_device FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Monotonic per-user sync pull feed
CREATE TABLE IF NOT EXISTS sync_change_log (
    seq BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    entity_type VARCHAR(64) NOT NULL,
    entity_id VARCHAR(64) NOT NULL,
    operation ENUM('upsert', 'delete', 'append') NOT NULL,
    payload_json LONGTEXT NULL,
    version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (seq),
    KEY idx_sync_change_log_user_seq (user_id, seq),
    CONSTRAINT fk_sync_change_log_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
