-- Yadin forward-only migration 002: Android Room v11 compatibility, security, token revocation, and safe ownership
-- Target: MariaDB 10.6+ (InnoDB, utf8mb4_unicode_ci)
-- Never modify 001_initial_schema.sql or run destructive resets on production.

CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(120) NOT NULL,
    checksum CHAR(64) NOT NULL,
    applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1. Users: stable UUID public_id, username support (D97), nullable email, last_login_at
ALTER TABLE users
    ADD COLUMN public_id CHAR(36) NULL AFTER id,
    ADD COLUMN username VARCHAR(64) NULL AFTER public_id,
    MODIFY COLUMN email VARCHAR(254) NULL,
    ADD COLUMN last_login_at DATETIME NULL AFTER status;

UPDATE users
SET public_id = UUID()
WHERE public_id IS NULL OR public_id = '';

UPDATE users
SET username = LOWER(SUBSTRING_INDEX(email, '@', 1))
WHERE (username IS NULL OR username = '') AND email IS NOT NULL AND email != '';

UPDATE users
SET username = CONCAT('user_', id)
WHERE username IS NULL OR username = '';

ALTER TABLE users
    MODIFY COLUMN public_id CHAR(36) NOT NULL,
    MODIFY COLUMN username VARCHAR(64) NOT NULL,
    ADD UNIQUE KEY uq_users_public_id (public_id),
    ADD UNIQUE KEY uq_users_username (username);

-- 2. Devices: track sync revision metadata
ALTER TABLE devices
    ADD COLUMN last_synced_revision BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER platform,
    ADD COLUMN last_sync_at DATETIME NULL AFTER last_synced_revision;

-- 3. Refresh tokens: token family rotation and reuse detection
ALTER TABLE refresh_tokens
    ADD COLUMN family_id CHAR(36) NULL AFTER device_id,
    ADD COLUMN rotated_from_id BIGINT UNSIGNED NULL AFTER token_hash,
    ADD COLUMN replaced_by_id BIGINT UNSIGNED NULL AFTER rotated_from_id,
    ADD COLUMN used_at DATETIME NULL AFTER expires_at;

UPDATE refresh_tokens
SET family_id = UUID()
WHERE family_id IS NULL OR family_id = '';

ALTER TABLE refresh_tokens
    MODIFY COLUMN family_id CHAR(36) NOT NULL,
    ADD KEY idx_refresh_tokens_family (family_id);

-- 4. Revocable opaque access tokens (15-min lifetime, SHA-256 hashed)
CREATE TABLE IF NOT EXISTS access_tokens (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    device_id BIGINT UNSIGNED NOT NULL,
    refresh_token_id BIGINT UNSIGNED NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    revoked_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_access_tokens_hash (token_hash),
    KEY idx_access_tokens_user_device (user_id, device_id),
    KEY idx_access_tokens_refresh (refresh_token_id),
    KEY idx_access_tokens_expiry (expires_at),
    CONSTRAINT fk_access_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_access_tokens_device FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE,
    CONSTRAINT fk_access_tokens_refresh FOREIGN KEY (refresh_token_id) REFERENCES refresh_tokens(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Rate limiting and security audit logs
CREATE TABLE IF NOT EXISTS rate_limits (
    rate_key CHAR(64) NOT NULL,
    attempts INT UNSIGNED NOT NULL DEFAULT 0,
    window_started_at DATETIME NOT NULL,
    blocked_until DATETIME NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (rate_key),
    KEY idx_rate_limits_window (window_started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    actor_user_id BIGINT UNSIGNED NULL,
    device_id BIGINT UNSIGNED NULL,
    event_type VARCHAR(80) NOT NULL,
    target_type VARCHAR(60) NULL,
    target_id VARCHAR(64) NULL,
    ip_address VARCHAR(45) NULL,
    details_json LONGTEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_audit_logs_actor (actor_user_id),
    KEY idx_audit_logs_event (event_type, created_at),
    CONSTRAINT fk_audit_logs_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. User settings: version counter for deterministic sync
ALTER TABLE user_settings
    ADD COLUMN version BIGINT UNSIGNED NOT NULL DEFAULT 1 AFTER value_json;

-- 7. Categories: Android sortOrder, isDefault, UUID public_id, optional owner_user_id
ALTER TABLE categories
    ADD COLUMN public_id CHAR(36) NULL AFTER id,
    ADD COLUMN owner_user_id BIGINT UNSIGNED NULL AFTER public_id,
    ADD COLUMN sort_order INT NOT NULL DEFAULT 0 AFTER name,
    ADD COLUMN is_default TINYINT(1) NOT NULL DEFAULT 0 AFTER sort_order,
    ADD COLUMN updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at;

UPDATE categories
SET public_id = UUID()
WHERE public_id IS NULL OR public_id = '';

ALTER TABLE categories
    MODIFY COLUMN public_id CHAR(36) NOT NULL,
    ADD UNIQUE KEY uq_categories_public_id (public_id),
    ADD KEY idx_categories_owner_sort (owner_user_id, sort_order),
    ADD CONSTRAINT fk_categories_owner FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE;

-- 8. Concepts: safe owner deletion (CASCADE, never SET NULL), Android fields (entry_type, active, primary_category_id, default_difficulty)
ALTER TABLE concepts
    DROP FOREIGN KEY fk_concepts_owner;

ALTER TABLE concepts
    ADD COLUMN entry_type ENUM('WORD', 'PHRASE', 'SENTENCE', 'IDIOM', 'COLLOCATION', 'STRUCTURE') NOT NULL DEFAULT 'WORD' AFTER owner_user_id,
    ADD COLUMN primary_category_id BIGINT UNSIGNED NULL AFTER entry_type,
    ADD COLUMN default_difficulty ENUM('EASY', 'MEDIUM', 'HARD', 'VERY_HARD') NOT NULL DEFAULT 'EASY' AFTER primary_category_id,
    ADD COLUMN active TINYINT(1) NOT NULL DEFAULT 1 AFTER status,
    ADD COLUMN version BIGINT UNSIGNED NOT NULL DEFAULT 1 AFTER active,
    ADD COLUMN client_created_at BIGINT UNSIGNED NULL AFTER version,
    ADD COLUMN client_updated_at BIGINT UNSIGNED NULL AFTER client_created_at,
    ADD COLUMN deleted_at DATETIME NULL AFTER updated_at,
    ADD KEY idx_concepts_owner_status_active (owner_user_id, status, active),
    ADD KEY idx_concepts_updated_at (updated_at),
    ADD KEY idx_concepts_primary_category (primary_category_id),
    ADD CONSTRAINT fk_concepts_owner FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
    ADD CONSTRAINT fk_concepts_primary_category FOREIGN KEY (primary_category_id) REFERENCES categories(id) ON DELETE SET NULL;

-- 9. Contents: allow multiple translations per concept/language, preserve canonicalKey, note, translationIndex, public_id
ALTER TABLE contents
    ADD COLUMN public_id CHAR(36) NULL AFTER id,
    MODIFY COLUMN content_type ENUM('term', 'translation', 'note', 'example', 'pronunciation') NOT NULL DEFAULT 'translation',
    ADD COLUMN canonical_key VARCHAR(512) NOT NULL DEFAULT '' AFTER content_text,
    ADD COLUMN note TEXT NULL AFTER canonical_key,
    ADD COLUMN translation_index INT NOT NULL DEFAULT 0 AFTER note,
    ADD KEY idx_contents_concept_lang_order (concept_id, language_code, translation_index);

UPDATE contents
SET public_id = UUID()
WHERE public_id IS NULL OR public_id = '';

ALTER TABLE contents
    MODIFY COLUMN public_id CHAR(36) NOT NULL,
    DROP INDEX uq_contents_concept_language_type,
    ADD UNIQUE KEY uq_contents_public_id (public_id),
    ADD KEY idx_contents_lang_canonical (language_code, canonical_key(191));

-- 10. Vocabulary revisions and tombstone-preserving changes
ALTER TABLE vocabulary_revisions
    ADD COLUMN seed_version VARCHAR(64) NULL AFTER revision_number,
    ADD COLUMN concept_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER seed_version,
    ADD COLUMN snapshot_sha256 CHAR(64) NULL AFTER concept_count,
    ADD COLUMN snapshot_size_bytes BIGINT UNSIGNED NULL AFTER snapshot_sha256,
    ADD COLUMN changelog_fa TEXT NULL AFTER snapshot_size_bytes,
    ADD COLUMN changelog_en TEXT NULL AFTER changelog_fa;

ALTER TABLE vocabulary_changes
    DROP FOREIGN KEY fk_vocabulary_changes_concept;

ALTER TABLE vocabulary_changes
    DROP INDEX uq_vocabulary_change,
    MODIFY COLUMN concept_id BIGINT UNSIGNED NULL,
    ADD COLUMN concept_public_id CHAR(36) NOT NULL AFTER concept_id,
    ADD COLUMN payload_json LONGTEXT NULL AFTER operation,
    ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP AFTER payload_json,
    ADD UNIQUE KEY uq_vocabulary_change_rev_pub (revision_id, concept_public_id),
    ADD KEY idx_vocabulary_changes_pub (concept_public_id),
    ADD CONSTRAINT fk_vocabulary_changes_concept FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS vocabulary_obsolete_ids (
    public_id CHAR(36) NOT NULL,
    merged_into_public_id CHAR(36) NULL,
    revision_number BIGINT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (public_id),
    KEY idx_obsolete_revision (revision_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
