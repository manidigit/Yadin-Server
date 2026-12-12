-- Yadin forward-only migration 006: Commercial subscription lifecycle, central policy settings, admin request idempotency, and quota history metadata
-- Target: MariaDB 10.6+ (InnoDB, utf8mb4_unicode_ci)

ALTER TABLE users
    ADD COLUMN subscription_plan VARCHAR(24) NOT NULL DEFAULT 'free' AFTER status,
    ADD COLUMN subscription_started_at DATETIME NULL AFTER subscription_plan,
    ADD COLUMN subscription_expires_at DATETIME NULL AFTER subscription_started_at,
    ADD COLUMN subscription_paused_at DATETIME NULL AFTER subscription_expires_at,
    ADD COLUMN subscription_paused_remaining_seconds BIGINT UNSIGNED NULL AFTER subscription_paused_at,
    ADD COLUMN subscription_note VARCHAR(500) NULL AFTER subscription_paused_remaining_seconds,
    ADD COLUMN subscription_version BIGINT UNSIGNED NOT NULL DEFAULT 1 AFTER subscription_note,
    ADD COLUMN time_zone VARCHAR(64) NULL AFTER subscription_version;

ALTER TABLE users
    ADD KEY idx_users_subscription (subscription_plan, subscription_expires_at);

UPDATE users
SET subscription_plan = 'unlimited',
    subscription_started_at = COALESCE(subscription_started_at, created_at),
    subscription_expires_at = NULL
WHERE role = 'admin' OR subscription_plan = 'free';

ALTER TABLE user_review_history
    ADD COLUMN quota_day CHAR(10) NULL AFTER reviewed_day,
    ADD COLUMN entitlement_tier VARCHAR(16) NULL AFTER quota_day;

ALTER TABLE user_review_history
    ADD KEY idx_user_history_quota_day (user_id, quota_day, entitlement_tier);

CREATE TABLE IF NOT EXISTS subscription_policies (
    id TINYINT UNSIGNED NOT NULL DEFAULT 1,
    policy_version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    enforcement_enabled TINYINT(1) NOT NULL DEFAULT 1,
    daily_free_cap INT UNSIGNED NOT NULL DEFAULT 20,
    previous_daily_free_cap INT UNSIGNED NULL,
    daily_cap_effective_from_day CHAR(10) NULL,
    max_free_stage TINYINT UNSIGNED NOT NULL DEFAULT 3,
    trial_days INT UNSIGNED NOT NULL DEFAULT 7,
    expiring_soon_hours INT UNSIGNED NOT NULL DEFAULT 72,
    offline_lease_days INT UNSIGNED NOT NULL DEFAULT 7,
    updated_by BIGINT UNSIGNED NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_subscription_policies_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO subscription_policies (
    id, policy_version, enforcement_enabled, daily_free_cap, previous_daily_free_cap,
    daily_cap_effective_from_day, max_free_stage, trial_days, expiring_soon_hours, offline_lease_days
) VALUES (
    1, 1, 1, 20, NULL, NULL, 3, 7, 72, 7
);

CREATE TABLE IF NOT EXISTS subscription_admin_requests (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    target_user_id BIGINT UNSIGNED NOT NULL,
    request_id VARCHAR(120) NOT NULL,
    request_hash CHAR(64) NOT NULL,
    response_json LONGTEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_sub_admin_req_target_id (target_user_id, request_id),
    KEY idx_sub_admin_req_created (created_at),
    CONSTRAINT fk_sub_admin_req_user FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
