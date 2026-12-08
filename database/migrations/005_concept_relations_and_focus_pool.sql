-- Yadin forward-only migration 005: Grammatical role & polarity metadata, directed/symmetric concept relations, and per-user focus/priority pool
-- Target: MariaDB 10.6+ (InnoDB, utf8mb4_unicode_ci)

ALTER TABLE concepts
    ADD COLUMN grammar_role VARCHAR(24) NULL AFTER entry_type,
    ADD COLUMN is_negative TINYINT(1) NOT NULL DEFAULT 0 AFTER grammar_role;

ALTER TABLE concepts
    ADD KEY idx_concepts_grammar_role (grammar_role, is_negative);

CREATE TABLE IF NOT EXISTS concept_relations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) NOT NULL,
    owner_user_id BIGINT UNSIGNED NULL,
    owner_scope_key BIGINT UNSIGNED GENERATED ALWAYS AS (COALESCE(owner_user_id, 0)) STORED,
    source_concept_id BIGINT UNSIGNED NOT NULL,
    source_concept_public_id CHAR(36) NOT NULL,
    target_concept_id BIGINT UNSIGNED NOT NULL,
    target_concept_public_id CHAR(36) NOT NULL,
    relation_type ENUM(
        'USED_IN',
        'INFLECTED_FORM',
        'SYNONYM',
        'ANTONYM',
        'CONTRAST',
        'EXAMPLE_OF',
        'RELATED_TO',
        'DERIVED_FROM',
        'NEGATIVE_FORM'
    ) NOT NULL,
    is_bidirectional TINYINT(1) NOT NULL DEFAULT 0,
    confidence DOUBLE NOT NULL DEFAULT 1.0,
    source VARCHAR(16) NOT NULL DEFAULT 'SEED',
    note VARCHAR(255) NULL,
    version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    client_updated_at BIGINT UNSIGNED NOT NULL DEFAULT 0,
    deleted_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_concept_relations_public (public_id),
    UNIQUE KEY uq_concept_relations_edge (owner_scope_key, source_concept_id, target_concept_id, relation_type),
    KEY idx_concept_relations_source (owner_user_id, source_concept_id, deleted_at),
    KEY idx_concept_relations_target (owner_user_id, target_concept_id, deleted_at),
    KEY idx_concept_relations_type (relation_type),
    CONSTRAINT fk_concept_relations_owner FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_concept_relations_source FOREIGN KEY (source_concept_id) REFERENCES concepts(id) ON DELETE CASCADE,
    CONSTRAINT fk_concept_relations_target FOREIGN KEY (target_concept_id) REFERENCES concepts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_focus_concepts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    concept_id BIGINT UNSIGNED NOT NULL,
    concept_public_id CHAR(36) NOT NULL,
    priority TINYINT NOT NULL DEFAULT 1,
    note VARCHAR(255) NULL,
    version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    client_updated_at BIGINT UNSIGNED NOT NULL DEFAULT 0,
    deleted_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_focus_user_concept (user_id, concept_id),
    UNIQUE KEY uq_user_focus_user_public (user_id, public_id),
    KEY idx_user_focus_active (user_id, deleted_at, priority),
    CONSTRAINT fk_user_focus_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_user_focus_concept FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
