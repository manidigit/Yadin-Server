-- Yadin forward-only migration 021: Bilingual concepts (es + fa), bidirectional translations,
-- catalog migration mappings, ambiguity audit, and canonical symmetric concept_relations.
-- Target: MariaDB 10.6+ (InnoDB, utf8mb4_unicode_ci)
-- Safe & idempotent: never alters learning/difficulty/review_history/focus/session tables.

-- 1. Extend concepts with language_code, binary full_text, and owner_scope_key
ALTER TABLE concepts
    ADD COLUMN IF NOT EXISTS owner_scope_key BIGINT UNSIGNED GENERATED ALWAYS AS (COALESCE(owner_user_id, 0)) STORED AFTER owner_user_id,
    ADD COLUMN IF NOT EXISTS language_code VARCHAR(12) NOT NULL DEFAULT 'es' AFTER owner_scope_key,
    ADD COLUMN IF NOT EXISTS full_text VARCHAR(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL AFTER language_code;

CREATE INDEX IF NOT EXISTS idx_concepts_lang_active_status_owner
    ON concepts (language_code, active, status, owner_user_id);

CREATE INDEX IF NOT EXISTS idx_concepts_scope_lang_fulltext
    ON concepts (owner_scope_key, language_code, full_text(191));

-- Backfill full_text on existing Spanish concepts from their primary ES content row
UPDATE concepts c
JOIN (
    SELECT ct.concept_id,
           TRIM(REPLACE(REPLACE(REPLACE(SUBSTRING_INDEX(
               GROUP_CONCAT(ct.content_text ORDER BY ct.translation_index ASC, ct.id ASC SEPARATOR '\0'),
               '\0', 1
           ), '\r', ' '), '\n', ' '), '\t', ' ')) AS primary_es_text
    FROM contents ct
    WHERE ct.language_code = 'es'
      AND TRIM(ct.content_text) <> ''
    GROUP BY ct.concept_id
) es_src ON es_src.concept_id = c.id
SET c.full_text = es_src.primary_es_text
WHERE c.language_code = 'es'
  AND (c.full_text IS NULL OR c.full_text = '');

-- Add active uniqueness hash in a separate step after base columns exist
ALTER TABLE concepts
    ADD COLUMN IF NOT EXISTS active_unique_hash CHAR(64) GENERATED ALWAYS AS (
        CASE
            WHEN deleted_at IS NULL AND active = 1 AND full_text IS NOT NULL
                THEN SHA2(CONCAT(COALESCE(owner_user_id, 0), ':', language_code, ':', CAST(full_text AS BINARY)), 256)
            ELSE NULL
        END
    ) STORED AFTER full_text;

-- Guard unique index creation after full_text backfill
CREATE UNIQUE INDEX IF NOT EXISTS uq_concepts_active_scope_lang_hash
    ON concepts (active_unique_hash);

-- 2. Create bidirectional translations link table
CREATE TABLE IF NOT EXISTS translations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) NOT NULL,
    owner_user_id BIGINT UNSIGNED NULL,
    owner_scope_key BIGINT UNSIGNED GENERATED ALWAYS AS (COALESCE(owner_user_id, 0)) STORED,
    es_id BIGINT UNSIGNED NOT NULL,
    fa_id BIGINT UNSIGNED NOT NULL,
    es_public_id CHAR(36) NOT NULL,
    fa_public_id CHAR(36) NOT NULL,
    es_order INT NOT NULL DEFAULT 0,
    fa_order INT NOT NULL DEFAULT 0,
    note TEXT NULL,
    example TEXT NULL,
    source VARCHAR(16) NOT NULL DEFAULT 'SEED',
    version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_translations_public_id (public_id),
    UNIQUE KEY uq_translations_scope_pair (owner_scope_key, es_id, fa_id),
    KEY idx_translations_es_lookup (es_id, owner_scope_key, deleted_at, es_order, fa_id),
    KEY idx_translations_fa_lookup (fa_id, owner_scope_key, deleted_at, fa_order, es_id),
    KEY idx_translations_owner_deleted (owner_user_id, deleted_at),
    CONSTRAINT fk_translations_owner FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_translations_es FOREIGN KEY (es_id) REFERENCES concepts(id) ON DELETE CASCADE,
    CONSTRAINT fk_translations_fa FOREIGN KEY (fa_id) REFERENCES concepts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Create catalog migration mapping and ambiguity audit tables
CREATE TABLE IF NOT EXISTS catalog_id_mappings (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    mapping_type VARCHAR(32) NOT NULL,
    owner_scope_key BIGINT UNSIGNED NOT NULL DEFAULT 0,
    legacy_content_id BIGINT UNSIGNED NULL,
    legacy_content_public_id CHAR(36) NULL,
    es_concept_id BIGINT UNSIGNED NULL,
    es_concept_public_id CHAR(36) NULL,
    fa_concept_id BIGINT UNSIGNED NULL,
    fa_concept_public_id CHAR(36) NULL,
    translation_public_id CHAR(36) NULL,
    raw_text VARCHAR(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_catalog_mapping_legacy_pub (legacy_content_public_id),
    KEY idx_catalog_mapping_es_fa (es_concept_id, fa_concept_id),
    KEY idx_catalog_mapping_type (mapping_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS catalog_ambiguity_audit (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    audit_key CHAR(64) NOT NULL,
    audit_kind VARCHAR(32) NOT NULL,
    owner_scope_key BIGINT UNSIGNED NOT NULL DEFAULT 0,
    es_concept_public_id CHAR(36) NULL,
    fa_concept_public_id CHAR(36) NULL,
    normalized_key VARCHAR(512) NULL,
    raw_text VARCHAR(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    details_json LONGTEXT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'OPEN',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_catalog_ambiguity_key (audit_key),
    KEY idx_catalog_ambiguity_kind_status (audit_kind, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Materialize deduplicated Persian (fa) concepts with deterministic v5 UUIDs
-- Hash contract: SHA1('yadin:deterministic:fa:' + scopeKey + ':' + binaryCleanedText)
INSERT IGNORE INTO concepts (
    public_id,
    owner_user_id,
    language_code,
    full_text,
    entry_type,
    primary_category_id,
    default_difficulty,
    priority_stage,
    status,
    active,
    version,
    created_at,
    updated_at,
    deleted_at
)
SELECT
    LOWER(CONCAT(
        SUBSTR(fa_agg.h, 1, 8), '-',
        SUBSTR(fa_agg.h, 9, 4), '-',
        '5', SUBSTR(fa_agg.h, 14, 3), '-',
        ELT(LOCATE(SUBSTR(fa_agg.h, 17, 1), '0123456789abcdef'),
            '8','9','a','b','8','9','a','b','8','9','a','b','8','9','a','b'),
        SUBSTR(fa_agg.h, 18, 3), '-',
        SUBSTR(fa_agg.h, 21, 12)
    )) AS public_id,
    fa_agg.owner_user_id,
    'fa' AS language_code,
    fa_agg.fa_text AS full_text,
    fa_agg.entry_type,
    NULL AS primary_category_id,
    'EASY' AS default_difficulty,
    NULL AS priority_stage,
    fa_agg.status,
    fa_agg.active,
    1 AS version,
    fa_agg.first_created_at,
    fa_agg.last_updated_at,
    CASE WHEN fa_agg.active = 1 THEN NULL ELSE fa_agg.last_deleted_at END AS deleted_at
FROM (
    SELECT
        base.scope_key,
        CASE WHEN base.scope_key = 0 THEN NULL ELSE base.scope_key END AS owner_user_id,
        base.fa_text,
        LOWER(SHA1(CONCAT('yadin:deterministic:fa:', base.scope_key, ':', CAST(base.fa_text AS BINARY)))) AS h,
        CASE
            WHEN SUM(CASE WHEN base.entry_type = 'WORD' THEN 1 ELSE 0 END) > 0 THEN 'WORD'
            ELSE MIN(base.entry_type)
        END AS entry_type,
        CASE
            WHEN SUM(CASE WHEN base.status = 'published' AND base.active = 1 AND base.deleted_at IS NULL THEN 1 ELSE 0 END) > 0 THEN 'published'
            WHEN SUM(CASE WHEN base.status = 'draft' AND base.deleted_at IS NULL THEN 1 ELSE 0 END) > 0 THEN 'draft'
            ELSE 'archived'
        END AS status,
        CASE
            WHEN SUM(CASE WHEN base.active = 1 AND base.deleted_at IS NULL THEN 1 ELSE 0 END) > 0 THEN 1
            ELSE 0
        END AS active,
        MIN(base.created_at) AS first_created_at,
        MAX(base.updated_at) AS last_updated_at,
        MAX(base.deleted_at) AS last_deleted_at
    FROM (
        SELECT
            c.owner_scope_key AS scope_key,
            TRIM(REPLACE(REPLACE(REPLACE(ct.content_text, '\r', ' '), '\n', ' '), '\t', ' ')) AS fa_text,
            c.entry_type,
            c.status,
            c.active,
            c.created_at,
            c.updated_at,
            c.deleted_at
        FROM contents ct
        JOIN concepts c ON c.id = ct.concept_id
        WHERE ct.language_code = 'fa'
          AND c.language_code = 'es'
          AND TRIM(REPLACE(REPLACE(REPLACE(ct.content_text, '\r', ' '), '\n', ' '), '\t', ' ')) <> ''
    ) base
    GROUP BY base.scope_key, CAST(base.fa_text AS BINARY)
) fa_agg;

-- 5. Backfill bidirectional translations linking es_c -> fa_c while preserving translation-level notes
INSERT IGNORE INTO translations (
    public_id,
    owner_user_id,
    es_id,
    fa_id,
    es_public_id,
    fa_public_id,
    es_order,
    fa_order,
    note,
    example,
    source,
    version,
    created_at,
    updated_at,
    deleted_at
)
SELECT
    LOWER(CONCAT(
        SUBSTR(tr_agg.h, 1, 8), '-',
        SUBSTR(tr_agg.h, 9, 4), '-',
        '5', SUBSTR(tr_agg.h, 14, 3), '-',
        ELT(LOCATE(SUBSTR(tr_agg.h, 17, 1), '0123456789abcdef'),
            '8','9','a','b','8','9','a','b','8','9','a','b','8','9','a','b'),
        SUBSTR(tr_agg.h, 18, 3), '-',
        SUBSTR(tr_agg.h, 21, 12)
    )) AS public_id,
    tr_agg.owner_user_id,
    tr_agg.es_id,
    tr_agg.fa_id,
    tr_agg.es_public_id,
    tr_agg.fa_public_id,
    tr_agg.es_order,
    0 AS fa_order,
    tr_agg.note,
    NULL AS example,
    CASE WHEN tr_agg.owner_user_id IS NULL THEN 'SEED' ELSE 'USER' END AS source,
    1 AS version,
    tr_agg.created_at,
    tr_agg.updated_at,
    tr_agg.deleted_at
FROM (
    SELECT
        es_c.owner_user_id,
        es_c.owner_scope_key,
        es_c.id AS es_id,
        fa_c.id AS fa_id,
        es_c.public_id AS es_public_id,
        fa_c.public_id AS fa_public_id,
        LOWER(SHA1(CONCAT('yadin:deterministic:tr:', es_c.owner_scope_key, ':', LOWER(es_c.public_id), ':', LOWER(fa_c.public_id)))) AS h,
        MIN(ct.translation_index) AS es_order,
        NULLIF(MAX(TRIM(COALESCE(ct.note, ''))), '') AS note,
        MIN(ct.created_at) AS created_at,
        MAX(ct.updated_at) AS updated_at,
        CASE
            WHEN es_c.deleted_at IS NOT NULL OR es_c.active = 0 THEN COALESCE(es_c.deleted_at, es_c.updated_at)
            ELSE NULL
        END AS deleted_at
    FROM contents ct
    JOIN concepts es_c ON es_c.id = ct.concept_id AND es_c.language_code = 'es'
    JOIN concepts fa_c
      ON fa_c.owner_scope_key = es_c.owner_scope_key
     AND fa_c.language_code = 'fa'
     AND CAST(fa_c.full_text AS BINARY) = CAST(TRIM(REPLACE(REPLACE(REPLACE(ct.content_text, '\r', ' '), '\n', ' '), '\t', ' ')) AS BINARY)
    WHERE ct.language_code = 'fa'
      AND TRIM(REPLACE(REPLACE(REPLACE(ct.content_text, '\r', ' '), '\n', ' '), '\t', ' ')) <> ''
    GROUP BY es_c.owner_scope_key, es_c.id, fa_c.id, es_c.owner_user_id, es_c.public_id, fa_c.public_id, es_c.deleted_at, es_c.active, es_c.updated_at
) tr_agg;

-- 6. Populate catalog_id_mappings for rollback/audit traceability
INSERT IGNORE INTO catalog_id_mappings (
    mapping_type,
    owner_scope_key,
    legacy_content_id,
    legacy_content_public_id,
    es_concept_id,
    es_concept_public_id,
    fa_concept_id,
    fa_concept_public_id,
    translation_public_id,
    raw_text
)
SELECT
    'FA_CONTENT_TO_CONCEPT' AS mapping_type,
    es_c.owner_scope_key,
    ct.id AS legacy_content_id,
    ct.public_id AS legacy_content_public_id,
    es_c.id AS es_concept_id,
    es_c.public_id AS es_concept_public_id,
    fa_c.id AS fa_concept_id,
    fa_c.public_id AS fa_concept_public_id,
    tr.public_id AS translation_public_id,
    TRIM(REPLACE(REPLACE(REPLACE(ct.content_text, '\r', ' '), '\n', ' '), '\t', ' ')) AS raw_text
FROM contents ct
JOIN concepts es_c ON es_c.id = ct.concept_id AND es_c.language_code = 'es'
JOIN concepts fa_c
  ON fa_c.owner_scope_key = es_c.owner_scope_key
 AND fa_c.language_code = 'fa'
 AND CAST(fa_c.full_text AS BINARY) = CAST(TRIM(REPLACE(REPLACE(REPLACE(ct.content_text, '\r', ' '), '\n', ' '), '\t', ' ')) AS BINARY)
JOIN translations tr
  ON tr.owner_scope_key = es_c.owner_scope_key
 AND tr.es_id = es_c.id
 AND tr.fa_id = fa_c.id
WHERE ct.language_code = 'fa';

-- 7. Audit compound FA entries (non-destructive review queue, never auto-split)
INSERT IGNORE INTO catalog_ambiguity_audit (
    audit_key,
    audit_kind,
    owner_scope_key,
    es_concept_public_id,
    fa_concept_public_id,
    normalized_key,
    raw_text,
    details_json,
    status
)
SELECT
    SHA2(CONCAT('COMPOUND_FA:', tr.owner_scope_key, ':', tr.es_public_id, ':', tr.fa_public_id), 256) AS audit_key,
    'COMPOUND_FA' AS audit_kind,
    tr.owner_scope_key,
    tr.es_public_id,
    tr.fa_public_id,
    NULL AS normalized_key,
    fa_c.full_text AS raw_text,
    JSON_OBJECT('entryType', es_c.entry_type, 'esText', COALESCE(es_c.full_text, '')) AS details_json,
    'OPEN' AS status
FROM translations tr
JOIN concepts es_c ON es_c.id = tr.es_id
JOIN concepts fa_c ON fa_c.id = tr.fa_id
WHERE tr.deleted_at IS NULL
  AND es_c.deleted_at IS NULL
  AND es_c.active = 1
  AND (
      fa_c.full_text LIKE '%،%'
      OR fa_c.full_text LIKE '%,%'
      OR fa_c.full_text LIKE '%/%'
      OR fa_c.full_text LIKE '%؛%'
      OR fa_c.full_text LIKE '%;%'
  );

-- 8. Audit ZWNJ-only pairs across FA concepts (non-destructive review queue, never auto-merged)
INSERT IGNORE INTO catalog_ambiguity_audit (
    audit_key,
    audit_kind,
    owner_scope_key,
    es_concept_public_id,
    fa_concept_public_id,
    normalized_key,
    raw_text,
    details_json,
    status
)
SELECT
    SHA2(CONCAT('ZWNJ_PAIR:', a.owner_scope_key, ':', a.public_id, ':', b.public_id), 256) AS audit_key,
    'ZWNJ_PAIR' AS audit_kind,
    a.owner_scope_key,
    NULL AS es_concept_public_id,
    a.public_id AS fa_concept_public_id,
    REPLACE(a.full_text, UNHEX('E2808C'), '') AS normalized_key,
    a.full_text AS raw_text,
    JSON_OBJECT('pairFaId', b.public_id, 'pairText', b.full_text) AS details_json,
    'OPEN' AS status
FROM concepts a
JOIN concepts b
  ON a.owner_scope_key = b.owner_scope_key
 AND a.language_code = 'fa'
 AND b.language_code = 'fa'
 AND a.deleted_at IS NULL
 AND b.deleted_at IS NULL
 AND a.active = 1
 AND b.active = 1
 AND a.id < b.id
 AND REPLACE(a.full_text, UNHEX('E2808C'), '') = REPLACE(b.full_text, UNHEX('E2808C'), '')
 AND CAST(a.full_text AS BINARY) <> CAST(b.full_text AS BINARY);

-- 9. Canonicalize symmetric concept_relations (source_concept_id < target_concept_id, is_bidirectional = 1)
CREATE INDEX IF NOT EXISTS idx_concept_relations_target_type
    ON concept_relations (target_concept_id, relation_type);

UPDATE concept_relations
SET is_bidirectional = 1
WHERE relation_type IN ('SYNONYM', 'ANTONYM', 'CONTRAST', 'RELATED_TO')
  AND is_bidirectional <> 1;

-- Merge active status / version / note onto canonical row (source < target) before dropping reverse duplicate
UPDATE concept_relations canon
JOIN concept_relations rev
  ON canon.owner_scope_key = rev.owner_scope_key
 AND canon.source_concept_id = rev.target_concept_id
 AND canon.target_concept_id = rev.source_concept_id
 AND canon.relation_type = rev.relation_type
SET canon.is_bidirectional = 1,
    canon.deleted_at = CASE
        WHEN canon.deleted_at IS NULL OR rev.deleted_at IS NULL THEN NULL
        ELSE GREATEST(canon.deleted_at, rev.deleted_at)
    END,
    canon.note = COALESCE(NULLIF(canon.note, ''), NULLIF(rev.note, '')),
    canon.confidence = GREATEST(canon.confidence, rev.confidence),
    canon.version = GREATEST(canon.version, rev.version) + 1
WHERE canon.relation_type IN ('SYNONYM', 'ANTONYM', 'CONTRAST', 'RELATED_TO')
  AND canon.source_concept_id < canon.target_concept_id;

-- Remove non-canonical duplicate rows that now have a canonical counterpart
DELETE rev
FROM concept_relations rev
JOIN concept_relations canon
  ON canon.owner_scope_key = rev.owner_scope_key
 AND canon.source_concept_id = rev.target_concept_id
 AND canon.target_concept_id = rev.source_concept_id
 AND canon.relation_type = rev.relation_type
WHERE rev.relation_type IN ('SYNONYM', 'ANTONYM', 'CONTRAST', 'RELATED_TO')
  AND rev.source_concept_id > rev.target_concept_id;

-- Flip remaining single non-canonical symmetric edges so source_concept_id < target_concept_id
UPDATE concept_relations r
JOIN (
    SELECT id, source_concept_id, target_concept_id, source_concept_public_id, target_concept_public_id
    FROM concept_relations
    WHERE relation_type IN ('SYNONYM', 'ANTONYM', 'CONTRAST', 'RELATED_TO')
      AND source_concept_id > target_concept_id
) orig ON orig.id = r.id
SET r.source_concept_id = orig.target_concept_id,
    r.target_concept_id = orig.source_concept_id,
    r.source_concept_public_id = orig.target_concept_public_id,
    r.target_concept_public_id = orig.source_concept_public_id,
    r.is_bidirectional = 1;
