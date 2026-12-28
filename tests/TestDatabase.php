<?php
declare(strict_types=1);

namespace Yadin\Tests;

use PDO;

/**
 * Creates an in-memory SQLite PDO database mirroring MariaDB migrations 001 + 002 + 003
 * with foreign keys strictly enabled (PRAGMA foreign_keys = ON) for fast, isolated tests.
 */
final class TestDatabase
{
    public static function createPdo(): PDO
    {
        $pdo = new PDO('sqlite::memory:', null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
        $pdo->exec('PRAGMA foreign_keys = ON');
        $pdo->exec('PRAGMA synchronous = OFF');
        $pdo->exec('PRAGMA journal_mode = MEMORY');

        $schema = <<<'SQL'
CREATE TABLE schema_migrations (
    version TEXT PRIMARY KEY,
    checksum TEXT NOT NULL,
    applied_at TEXT NOT NULL
);

CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    username TEXT NOT NULL UNIQUE,
    email TEXT NULL UNIQUE,
    google_sub TEXT NULL UNIQUE,
    password_hash TEXT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    status TEXT NOT NULL DEFAULT 'active',
    subscription_plan TEXT NOT NULL DEFAULT 'free',
    subscription_started_at TEXT NULL,
    subscription_expires_at TEXT NULL,
    subscription_paused_at TEXT NULL,
    subscription_paused_remaining_seconds INTEGER NULL,
    subscription_note TEXT NULL,
    subscription_version INTEGER NOT NULL DEFAULT 1,
    admin_profile_version INTEGER NOT NULL DEFAULT 1,
    time_zone TEXT NULL,
    last_login_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE admin_user_profiles (
    user_id INTEGER PRIMARY KEY,
    first_name TEXT NULL,
    last_name TEXT NULL,
    phone_e164 TEXT NULL,
    birth_date TEXT NULL,
    country_code TEXT NULL,
    private_note TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE devices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    device_uuid TEXT NOT NULL,
    device_name TEXT NULL,
    platform TEXT NULL,
    last_synced_revision INTEGER NOT NULL DEFAULT 0,
    last_sync_at TEXT NULL,
    last_seen_at TEXT NULL,
    revoked_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, device_uuid),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE refresh_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    device_id INTEGER NOT NULL,
    family_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    rotated_from_id INTEGER NULL,
    replaced_by_id INTEGER NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT NULL,
    revoked_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
);

CREATE TABLE access_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    device_id INTEGER NOT NULL,
    refresh_token_id INTEGER NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    revoked_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE,
    FOREIGN KEY (refresh_token_id) REFERENCES refresh_tokens(id) ON DELETE CASCADE
);

CREATE TABLE rate_limits (
    rate_key TEXT PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 0,
    window_started_at TEXT NOT NULL,
    blocked_until TEXT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id INTEGER NULL,
    device_id INTEGER NULL,
    event_type TEXT NOT NULL,
    target_type TEXT NULL,
    target_id TEXT NULL,
    ip_address TEXT NULL,
    details_json TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE user_settings (
    user_id INTEGER NOT NULL,
    setting_key TEXT NOT NULL,
    value_json TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, setting_key),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    owner_user_id INTEGER NULL,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE concepts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    owner_user_id INTEGER NULL,
    owner_scope_key INTEGER GENERATED ALWAYS AS (COALESCE(owner_user_id, 0)) STORED,
    language_code TEXT NOT NULL DEFAULT 'es',
    full_text TEXT COLLATE BINARY NULL,
    entry_type TEXT NOT NULL DEFAULT 'WORD',
    grammar_role TEXT NULL,
    is_negative INTEGER NOT NULL DEFAULT 0,
    primary_category_id INTEGER NULL,
    default_difficulty TEXT NOT NULL DEFAULT 'EASY',
    priority_stage INTEGER NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    active INTEGER NOT NULL DEFAULT 1,
    version INTEGER NOT NULL DEFAULT 1,
    client_created_at INTEGER NULL,
    client_updated_at INTEGER NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TEXT NULL,
    FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (primary_category_id) REFERENCES categories(id) ON DELETE SET NULL
);
CREATE INDEX idx_concepts_lang_active_status_owner ON concepts (language_code, active, status, owner_user_id);
CREATE INDEX idx_concepts_scope_lang_fulltext ON concepts (owner_scope_key, language_code, full_text);
CREATE UNIQUE INDEX uq_concepts_active_scope_lang_text
    ON concepts (owner_scope_key, language_code, full_text)
    WHERE deleted_at IS NULL AND active = 1 AND full_text IS NOT NULL;

CREATE TABLE translations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    owner_user_id INTEGER NULL,
    owner_scope_key INTEGER GENERATED ALWAYS AS (COALESCE(owner_user_id, 0)) STORED,
    es_id INTEGER NOT NULL,
    fa_id INTEGER NOT NULL,
    es_public_id TEXT NOT NULL,
    fa_public_id TEXT NOT NULL,
    es_order INTEGER NOT NULL DEFAULT 0,
    fa_order INTEGER NOT NULL DEFAULT 0,
    note TEXT NULL,
    example TEXT NULL,
    source TEXT NOT NULL DEFAULT 'SEED',
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TEXT NULL,
    UNIQUE (owner_scope_key, es_id, fa_id),
    FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (es_id) REFERENCES concepts(id) ON DELETE CASCADE,
    FOREIGN KEY (fa_id) REFERENCES concepts(id) ON DELETE CASCADE
);
CREATE INDEX idx_translations_es_lookup ON translations (es_id, owner_scope_key, deleted_at, es_order, fa_id);
CREATE INDEX idx_translations_fa_lookup ON translations (fa_id, owner_scope_key, deleted_at, fa_order, es_id);
CREATE INDEX idx_translations_owner_deleted ON translations (owner_user_id, deleted_at);

CREATE TABLE catalog_id_mappings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mapping_type TEXT NOT NULL,
    owner_scope_key INTEGER NOT NULL DEFAULT 0,
    legacy_content_id INTEGER NULL,
    legacy_content_public_id TEXT NULL UNIQUE,
    es_concept_id INTEGER NULL,
    es_concept_public_id TEXT NULL,
    fa_concept_id INTEGER NULL,
    fa_concept_public_id TEXT NULL,
    translation_public_id TEXT NULL,
    raw_text TEXT COLLATE BINARY NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE catalog_ambiguity_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    audit_key TEXT NOT NULL UNIQUE,
    audit_kind TEXT NOT NULL,
    owner_scope_key INTEGER NOT NULL DEFAULT 0,
    es_concept_public_id TEXT NULL,
    fa_concept_public_id TEXT NULL,
    normalized_key TEXT NULL,
    raw_text TEXT COLLATE BINARY NOT NULL,
    details_json TEXT NULL,
    status TEXT NOT NULL DEFAULT 'OPEN',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE contents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    concept_id INTEGER NOT NULL,
    language_code TEXT NOT NULL,
    content_type TEXT NOT NULL DEFAULT 'translation',
    content_text TEXT NOT NULL,
    canonical_key TEXT NOT NULL DEFAULT '',
    note TEXT NULL,
    translation_index INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE CASCADE
);

CREATE TABLE concept_categories (
    concept_id INTEGER NOT NULL,
    category_id INTEGER NOT NULL,
    PRIMARY KEY (concept_id, category_id),
    FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
);

CREATE TABLE vocabulary_revisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    revision_number INTEGER NOT NULL UNIQUE,
    seed_version TEXT NULL,
    concept_count INTEGER NOT NULL DEFAULT 0,
    snapshot_sha256 TEXT NULL,
    snapshot_size_bytes INTEGER NULL,
    changelog_fa TEXT NULL,
    changelog_en TEXT NULL,
    published_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by INTEGER NULL,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE vocabulary_changes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    revision_id INTEGER NOT NULL,
    concept_id INTEGER NULL,
    concept_public_id TEXT NOT NULL,
    operation TEXT NOT NULL,
    payload_json TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (revision_id, concept_public_id),
    FOREIGN KEY (revision_id) REFERENCES vocabulary_revisions(id) ON DELETE CASCADE,
    FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE SET NULL
);

CREATE TABLE vocabulary_obsolete_ids (
    public_id TEXT PRIMARY KEY,
    merged_into_public_id TEXT NULL,
    revision_number INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE user_learning_states (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    concept_id INTEGER NOT NULL,
    concept_public_id TEXT NOT NULL,
    direction TEXT NOT NULL DEFAULT 'NORMAL',
    stage TEXT NOT NULL DEFAULT 'DAILY',
    next_review_day TEXT NULL,
    last_reviewed_day TEXT NULL,
    sm2_repetitions INTEGER NOT NULL DEFAULT 0,
    sm2_easiness_factor REAL NOT NULL DEFAULT 2.5,
    sm2_interval_days INTEGER NOT NULL DEFAULT 0,
    fsrs_stability REAL NOT NULL DEFAULT 0.0,
    fsrs_difficulty REAL NOT NULL DEFAULT 5.0,
    fsrs_reps INTEGER NOT NULL DEFAULT 0,
    fsrs_lapses INTEGER NOT NULL DEFAULT 0,
    fsrs_state INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    client_created_at INTEGER NOT NULL DEFAULT 0,
    client_updated_at INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, concept_id, direction),
    UNIQUE (user_id, public_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE CASCADE
);

CREATE TABLE user_difficulty_states (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    concept_id INTEGER NOT NULL,
    concept_public_id TEXT NOT NULL,
    direction TEXT NOT NULL DEFAULT 'NORMAL',
    current_difficulty TEXT NOT NULL DEFAULT 'EASY',
    consecutive_correct INTEGER NOT NULL DEFAULT 0,
    consecutive_wrong INTEGER NOT NULL DEFAULT 0,
    has_reached_very_hard INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    client_updated_at INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, concept_id, direction),
    UNIQUE (user_id, public_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE CASCADE
);

CREATE TABLE user_review_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    started_at INTEGER NOT NULL,
    ended_at INTEGER NULL,
    review_type TEXT NOT NULL,
    mode TEXT NOT NULL,
    direction TEXT NOT NULL,
    quiz_level TEXT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    current_position INTEGER NOT NULL DEFAULT 0,
    total_items INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    deleted_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, public_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE user_review_session_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    session_id INTEGER NOT NULL,
    session_public_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    concept_id INTEGER NOT NULL,
    concept_public_id TEXT NOT NULL,
    direction TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'PENDING',
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, public_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (session_id) REFERENCES user_review_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE CASCADE
);

CREATE TABLE user_review_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    session_id INTEGER NOT NULL,
    session_public_id TEXT NOT NULL,
    review_attempt_id TEXT NOT NULL,
    concept_id INTEGER NOT NULL,
    concept_public_id TEXT NOT NULL,
    direction TEXT NOT NULL,
    reviewed_at INTEGER NOT NULL,
    reviewed_day TEXT NOT NULL,
    quota_day TEXT NULL,
    entitlement_tier TEXT NULL,
    is_correct INTEGER NOT NULL,
    review_type TEXT NOT NULL,
    mode TEXT NOT NULL,
    attempt_mode TEXT NULL,
    stage_before TEXT NOT NULL,
    quiz_level TEXT NULL,
    options_json TEXT NULL,
    selected_index INTEGER NULL,
    correct_index INTEGER NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, review_attempt_id),
    UNIQUE (user_id, public_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (session_id) REFERENCES user_review_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE CASCADE
);

CREATE TABLE user_achievements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    achievement_id TEXT NOT NULL,
    unlocked_at INTEGER NULL,
    progress INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, achievement_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE sync_operations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    device_id INTEGER NULL,
    operation_id TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    operation TEXT NOT NULL,
    status TEXT NOT NULL,
    result_json TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, operation_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE SET NULL
);

CREATE TABLE sync_change_log (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    operation TEXT NOT NULL,
    payload_json TEXT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX idx_sync_change_log_user_entity ON sync_change_log (user_id, entity_type, entity_id);

CREATE TABLE admin_vocabulary_drafts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    concept_public_id TEXT NOT NULL UNIQUE,
    operation TEXT NOT NULL DEFAULT 'upsert',
    payload_json TEXT NULL,
    summary_es TEXT NOT NULL DEFAULT '',
    summary_fa TEXT NOT NULL DEFAULT '',
    updated_by INTEGER NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE concept_relations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    owner_user_id INTEGER NULL,
    owner_scope_key INTEGER GENERATED ALWAYS AS (COALESCE(owner_user_id, 0)) STORED,
    source_concept_id INTEGER NOT NULL,
    source_concept_public_id TEXT NOT NULL,
    target_concept_id INTEGER NOT NULL,
    target_concept_public_id TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    is_bidirectional INTEGER NOT NULL DEFAULT 0,
    confidence REAL NOT NULL DEFAULT 1.0,
    source TEXT NOT NULL DEFAULT 'SEED',
    note TEXT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    client_updated_at INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (owner_scope_key, source_concept_id, target_concept_id, relation_type),
    FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (source_concept_id) REFERENCES concepts(id) ON DELETE CASCADE,
    FOREIGN KEY (target_concept_id) REFERENCES concepts(id) ON DELETE CASCADE
);
CREATE INDEX idx_concept_relations_target_type ON concept_relations (target_concept_id, relation_type);

CREATE TABLE user_focus_concepts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    concept_id INTEGER NOT NULL,
    concept_public_id TEXT NOT NULL,
    priority INTEGER NOT NULL DEFAULT 1,
    note TEXT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    client_updated_at INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, concept_id),
    UNIQUE (user_id, public_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE CASCADE
);

CREATE TABLE subscription_policies (
    id INTEGER PRIMARY KEY,
    policy_version INTEGER NOT NULL DEFAULT 1,
    enforcement_enabled INTEGER NOT NULL DEFAULT 1,
    daily_free_cap INTEGER NOT NULL DEFAULT 20,
    previous_daily_free_cap INTEGER NULL,
    daily_cap_effective_from_day TEXT NULL,
    max_free_stage INTEGER NOT NULL DEFAULT 3,
    trial_days INTEGER NOT NULL DEFAULT 7,
    expiring_soon_hours INTEGER NOT NULL DEFAULT 72,
    offline_lease_days INTEGER NOT NULL DEFAULT 7,
    updated_by INTEGER NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);

INSERT OR IGNORE INTO subscription_policies (
    id, policy_version, enforcement_enabled, daily_free_cap, previous_daily_free_cap,
    daily_cap_effective_from_day, max_free_stage, trial_days, expiring_soon_hours, offline_lease_days
) VALUES (
    1, 1, 1, 20, NULL, NULL, 3, 7, 72, 7
);

CREATE TABLE user_daily_stats (
    user_id INTEGER NOT NULL,
    stat_day TEXT NOT NULL,
    direction TEXT NOT NULL,
    device_id INTEGER NOT NULL DEFAULT 0,
    reviewed INTEGER NOT NULL DEFAULT 0,
    correct INTEGER NOT NULL DEFAULT 0,
    flashcard_count INTEGER NOT NULL DEFAULT 0,
    quiz_count INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, stat_day, direction, device_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE user_review_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    attempt_id TEXT NOT NULL,
    device_id INTEGER NOT NULL DEFAULT 0,
    reviewed_at INTEGER NOT NULL,
    quota_day TEXT NULL,
    entitlement_tier TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, attempt_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE subscription_admin_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_user_id INTEGER NOT NULL,
    request_id TEXT NOT NULL,
    request_hash TEXT NOT NULL,
    response_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (target_user_id, request_id),
    FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE user_card_state (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    concept_id INTEGER NOT NULL,
    concept_public_id TEXT NOT NULL,
    direction TEXT NOT NULL DEFAULT 'NORMAL',
    target_language TEXT NOT NULL DEFAULT 'fa',
    prompt_entry_id INTEGER NULL,
    prompt_language TEXT NULL,
    stage TEXT NOT NULL DEFAULT 'DAILY',
    next_review_day TEXT NULL,
    last_reviewed_day TEXT NULL,
    sm2_repetitions INTEGER NOT NULL DEFAULT 0,
    sm2_easiness_factor REAL NOT NULL DEFAULT 2.5,
    sm2_interval_days INTEGER NOT NULL DEFAULT 0,
    fsrs_stability REAL NOT NULL DEFAULT 0.0,
    fsrs_difficulty REAL NOT NULL DEFAULT 5.0,
    fsrs_reps INTEGER NOT NULL DEFAULT 0,
    fsrs_lapses INTEGER NOT NULL DEFAULT 0,
    fsrs_state INTEGER NOT NULL DEFAULT 0,
    difficulty TEXT NOT NULL DEFAULT 'EASY',
    difficulty_consecutive_correct INTEGER NOT NULL DEFAULT 0,
    difficulty_consecutive_wrong INTEGER NOT NULL DEFAULT 0,
    has_reached_very_hard INTEGER NOT NULL DEFAULT 0,
    total_reviews INTEGER NOT NULL DEFAULT 0,
    total_correct INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0,
    last_attempt_at INTEGER NOT NULL DEFAULT 0,
    last_device_id INTEGER NOT NULL DEFAULT 0,
    rev INTEGER NOT NULL DEFAULT 1,
    client_updated_at INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, concept_id, direction),
    UNIQUE (user_id, prompt_entry_id, target_language),
    UNIQUE (user_id, public_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE CASCADE
);
CREATE INDEX idx_user_card_state_due ON user_card_state (user_id, direction, deleted_at, stage, next_review_day);
CREATE INDEX idx_user_card_state_lang_due ON user_card_state (user_id, prompt_language, target_language, deleted_at, stage, next_review_day);
CREATE INDEX idx_user_card_state_concept ON user_card_state (concept_id, direction);
CREATE INDEX idx_user_card_state_rev ON user_card_state (user_id, rev);
SQL;

        $pdo->exec($schema);
        return $pdo;
    }
}
