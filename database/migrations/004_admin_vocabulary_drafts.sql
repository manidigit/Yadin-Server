-- Yadin Multi-User Platform — Migration 004
-- Server-side admin vocabulary staging queue (draft edits, additions, and archives)
-- Forward-only, additive migration: does not alter any existing table.

CREATE TABLE IF NOT EXISTS admin_vocabulary_drafts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    concept_public_id CHAR(36) NOT NULL,
    operation ENUM('upsert', 'delete') NOT NULL DEFAULT 'upsert',
    payload_json LONGTEXT NULL,
    summary_es VARCHAR(255) NOT NULL DEFAULT '',
    summary_fa VARCHAR(255) NOT NULL DEFAULT '',
    updated_by BIGINT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_admin_vocab_drafts_concept (concept_public_id),
    KEY idx_admin_vocab_drafts_updated (updated_at),
    CONSTRAINT fk_admin_vocab_drafts_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
