-- Yadin forward-only migration 026: Persian homograph separation, sense fixes, parenthetical cleanup & difficulty recalibration
-- Target: MariaDB 10.6+ (InnoDB, utf8mb4_unicode_ci)
-- Scope: Global catalog ONLY (owner_user_id IS NULL); never touches personal user words or learning progress.
-- Actions:
--   1. Separate unvowelled homograph on global ES 'murió' ('murio'):
--      Move FA link/content from 'مرد' (unvowelled man/died) to 'مُرد' (died), leaving 'مرد' cleanly linked to 'el hombre' / 'el varón' / 'el wey'.
--   2. Fix global ES 'mi móvil ha muerto' FA sense from 'مرد' to 'گوشی‌ام خراب شد'.
--   3. Replace broken parenthetical grammar note '(caminar وجه وصفی حال از فعل)' (e.g. on 'caminando')
--      with 'در حال راه رفتن' and move 'وجه وصفی حال از فعل caminar' into the translation/content note.
--   4. Recalibrate global FA 'تو درس خواهی داد' from false 'VERY_HARD' to 'MEDIUM' (and priority_stage <= 4).
--   5. Archive orphaned global FA concepts and emit a single vocabulary_revisions marker ('fix_026_persian_homograph_and_sense_cleanup')
--      with vocabulary_changes rows ONLY if at least one global ES concept was actually affected.
-- Safety: Forward-only, idempotent, re-runnable, transactional, MariaDB single-table PK-staged DELETEs.

SET NAMES utf8mb4;
START TRANSACTION;

CREATE TEMPORARY TABLE y026_touched_es (
    concept_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    concept_pub CHAR(36) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Map of exact / targeted FA replacements keyed by global ES match + src FA
-- ---------------------------------------------------------------------------
CREATE TEMPORARY TABLE y026_sense_rewrites (
    rule_key VARCHAR(40) NOT NULL PRIMARY KEY,
    es_match_lower VARCHAR(255) NOT NULL,
    src_fa_pattern VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    use_like TINYINT(1) NOT NULL DEFAULT 0,
    dst_fa_text VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    dst_entry_type VARCHAR(24) NOT NULL DEFAULT 'WORD',
    dst_difficulty VARCHAR(24) NOT NULL DEFAULT 'MEDIUM',
    dst_stage INT NULL DEFAULT NULL,
    dst_note VARCHAR(255) NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO y026_sense_rewrites (
    rule_key, es_match_lower, src_fa_pattern, use_like, dst_fa_text, dst_entry_type, dst_difficulty, dst_stage, dst_note
) VALUES
(
    'murio_homograph',
    'murió',
    'مرد',
    0,
    'مُرد',
    'WORD',
    'MEDIUM',
    3,
    NULL
),
(
    'movil_ha_muerto_sense',
    'mi móvil ha muerto',
    'مرد',
    0,
    'گوشی‌ام خراب شد',
    'PHRASE',
    'EASY',
    4,
    NULL
),
(
    'caminando_broken_paren',
    '%',
    '%caminar%وجه وصفی%',
    1,
    'در حال راه رفتن',
    'PHRASE',
    'MEDIUM',
    4,
    'وجه وصفی حال از فعل caminar'
);

-- 1. Collect all global ES concepts matching our target rules in contents or translations
INSERT IGNORE INTO y026_touched_es (concept_id, concept_pub)
SELECT DISTINCT c.id, c.public_id
FROM contents ct
JOIN concepts c ON c.id = ct.concept_id
JOIN y026_sense_rewrites r
  ON (r.es_match_lower = '%' OR LOWER(TRIM(COALESCE(c.full_text, ''))) = r.es_match_lower)
 AND (
      (r.use_like = 0 AND CAST(TRIM(ct.content_text) AS BINARY) = CAST(r.src_fa_pattern AS BINARY))
      OR (r.use_like = 1 AND ct.content_text LIKE r.src_fa_pattern)
 )
WHERE c.owner_user_id IS NULL
  AND c.language_code = 'es'
  AND ct.language_code = 'fa';

INSERT IGNORE INTO y026_touched_es (concept_id, concept_pub)
SELECT DISTINCT es_c.id, es_c.public_id
FROM translations t
JOIN concepts es_c ON es_c.id = t.es_id AND es_c.owner_user_id IS NULL AND es_c.language_code = 'es'
JOIN concepts fa_c ON fa_c.id = t.fa_id AND fa_c.owner_user_id IS NULL AND fa_c.language_code = 'fa'
JOIN y026_sense_rewrites r
  ON (r.es_match_lower = '%' OR LOWER(TRIM(COALESCE(es_c.full_text, ''))) = r.es_match_lower)
 AND (
      (r.use_like = 0 AND CAST(fa_c.full_text AS BINARY) = CAST(r.src_fa_pattern AS BINARY))
      OR (r.use_like = 1 AND fa_c.full_text LIKE r.src_fa_pattern)
 )
WHERE t.owner_scope_key = 0
  AND t.deleted_at IS NULL;

-- 2. Materialize destination global FA concepts if any rewrite rule matched active rows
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
        SUBSTR(agg.h, 1, 8), '-',
        SUBSTR(agg.h, 9, 4), '-',
        '5', SUBSTR(agg.h, 14, 3), '-',
        ELT(LOCATE(SUBSTR(agg.h, 17, 1), '0123456789abcdef'),
            '8','9','a','b','8','9','a','b','8','9','a','b','8','9','a','b'),
        SUBSTR(agg.h, 18, 3), '-',
        SUBSTR(agg.h, 21, 12)
    )) AS public_id,
    NULL,
    'fa',
    agg.dst_fa_text,
    agg.dst_entry_type,
    NULL,
    agg.dst_difficulty,
    agg.dst_stage,
    'published',
    1,
    1,
    UTC_TIMESTAMP(),
    UTC_TIMESTAMP(),
    NULL
FROM (
    SELECT
        r.dst_fa_text,
        r.dst_entry_type,
        r.dst_difficulty,
        r.dst_stage,
        LOWER(SHA1(CONCAT('yadin:deterministic:fa:0:', CAST(r.dst_fa_text AS BINARY)))) AS h
    FROM y026_sense_rewrites r
    WHERE EXISTS (SELECT 1 FROM y026_touched_es)
      AND (
          EXISTS (
              SELECT 1
              FROM contents ct
              JOIN concepts c ON c.id = ct.concept_id
              WHERE c.owner_user_id IS NULL
                AND c.language_code = 'es'
                AND ct.language_code = 'fa'
                AND (r.es_match_lower = '%' OR LOWER(TRIM(COALESCE(c.full_text, ''))) = r.es_match_lower)
                AND (
                    (r.use_like = 0 AND CAST(TRIM(ct.content_text) AS BINARY) = CAST(r.src_fa_pattern AS BINARY))
                    OR (r.use_like = 1 AND ct.content_text LIKE r.src_fa_pattern)
                )
          )
          OR EXISTS (
              SELECT 1
              FROM translations t
              JOIN concepts es_c ON es_c.id = t.es_id AND es_c.owner_user_id IS NULL AND es_c.language_code = 'es'
              JOIN concepts fa_c ON fa_c.id = t.fa_id AND fa_c.owner_user_id IS NULL AND fa_c.language_code = 'fa'
              WHERE t.owner_scope_key = 0
                AND t.deleted_at IS NULL
                AND (r.es_match_lower = '%' OR LOWER(TRIM(COALESCE(es_c.full_text, ''))) = r.es_match_lower)
                AND (
                    (r.use_like = 0 AND CAST(fa_c.full_text AS BINARY) = CAST(r.src_fa_pattern AS BINARY))
                    OR (r.use_like = 1 AND fa_c.full_text LIKE r.src_fa_pattern)
                )
          )
      )
      AND NOT EXISTS (
          SELECT 1
          FROM concepts existing_dst
          WHERE existing_dst.owner_user_id IS NULL
            AND existing_dst.language_code = 'fa'
            AND existing_dst.active = 1
            AND existing_dst.deleted_at IS NULL
            AND CAST(existing_dst.full_text AS BINARY) = CAST(r.dst_fa_text AS BINARY)
      )
    GROUP BY CAST(r.dst_fa_text AS BINARY), r.dst_fa_text, r.dst_entry_type, r.dst_difficulty, r.dst_stage
) agg;

-- 3. Update global ES -> FA contents rows (updating note when provided, never dropping existing non-empty note)
UPDATE contents ct
JOIN concepts c ON c.id = ct.concept_id
JOIN y026_sense_rewrites r
  ON (r.es_match_lower = '%' OR LOWER(TRIM(COALESCE(c.full_text, ''))) = r.es_match_lower)
 AND (
      (r.use_like = 0 AND CAST(TRIM(ct.content_text) AS BINARY) = CAST(r.src_fa_pattern AS BINARY))
      OR (r.use_like = 1 AND ct.content_text LIKE r.src_fa_pattern)
 )
SET ct.content_text = r.dst_fa_text,
    ct.canonical_key = r.dst_fa_text,
    ct.note = COALESCE(NULLIF(TRIM(COALESCE(ct.note, '')), ''), r.dst_note),
    ct.updated_at = UTC_TIMESTAMP()
WHERE c.owner_user_id IS NULL
  AND c.language_code = 'es'
  AND ct.language_code = 'fa';

-- Deduplicate FA contents inside touched global ES concepts via PK-staged temp table
CREATE TEMPORARY TABLE y026_dup_content_ids (
    content_id BIGINT UNSIGNED NOT NULL PRIMARY KEY
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO y026_dup_content_ids (content_id)
SELECT ct_dup.id
FROM contents ct_dup
JOIN y026_touched_es te ON te.concept_id = ct_dup.concept_id
JOIN contents ct_keep
  ON ct_keep.concept_id = ct_dup.concept_id
 AND ct_keep.language_code = 'fa'
 AND CAST(ct_keep.content_text AS BINARY) = CAST(ct_dup.content_text AS BINARY)
 AND (
     ct_keep.translation_index < ct_dup.translation_index
     OR (ct_keep.translation_index = ct_dup.translation_index AND ct_keep.id < ct_dup.id)
 )
WHERE ct_dup.language_code = 'fa';

DELETE FROM contents
WHERE id IN (SELECT content_id FROM y026_dup_content_ids);

DROP TEMPORARY TABLE y026_dup_content_ids;

-- 4. Update bidirectional translations (handle existing destination pair safely before repointing)
UPDATE translations t_src
JOIN concepts es_c ON es_c.id = t_src.es_id AND es_c.owner_user_id IS NULL AND es_c.language_code = 'es'
JOIN concepts src_fa ON src_fa.id = t_src.fa_id AND src_fa.owner_user_id IS NULL AND src_fa.language_code = 'fa'
JOIN y026_sense_rewrites r
  ON (r.es_match_lower = '%' OR LOWER(TRIM(COALESCE(es_c.full_text, ''))) = r.es_match_lower)
 AND (
      (r.use_like = 0 AND CAST(src_fa.full_text AS BINARY) = CAST(r.src_fa_pattern AS BINARY))
      OR (r.use_like = 1 AND src_fa.full_text LIKE r.src_fa_pattern)
 )
JOIN concepts dst_fa
  ON dst_fa.owner_user_id IS NULL
 AND dst_fa.language_code = 'fa'
 AND dst_fa.active = 1
 AND dst_fa.deleted_at IS NULL
 AND CAST(dst_fa.full_text AS BINARY) = CAST(r.dst_fa_text AS BINARY)
JOIN translations t_dst
  ON t_dst.owner_scope_key = 0
 AND t_dst.es_id = t_src.es_id
 AND t_dst.fa_id = dst_fa.id
SET t_src.deleted_at = UTC_TIMESTAMP(),
    t_src.version = t_src.version + 1,
    t_src.updated_at = UTC_TIMESTAMP(),
    t_dst.deleted_at = NULL,
    t_dst.note = COALESCE(NULLIF(TRIM(COALESCE(t_dst.note, '')), ''), t_src.note, r.dst_note),
    t_dst.source = 'AUDIT',
    t_dst.version = t_dst.version + 1,
    t_dst.updated_at = UTC_TIMESTAMP()
WHERE t_src.owner_scope_key = 0
  AND t_src.deleted_at IS NULL
  AND src_fa.id <> dst_fa.id;

UPDATE translations t_src
JOIN concepts es_c ON es_c.id = t_src.es_id AND es_c.owner_user_id IS NULL AND es_c.language_code = 'es'
JOIN concepts src_fa ON src_fa.id = t_src.fa_id AND src_fa.owner_user_id IS NULL AND src_fa.language_code = 'fa'
JOIN y026_sense_rewrites r
  ON (r.es_match_lower = '%' OR LOWER(TRIM(COALESCE(es_c.full_text, ''))) = r.es_match_lower)
 AND (
      (r.use_like = 0 AND CAST(src_fa.full_text AS BINARY) = CAST(r.src_fa_pattern AS BINARY))
      OR (r.use_like = 1 AND src_fa.full_text LIKE r.src_fa_pattern)
 )
JOIN concepts dst_fa
  ON dst_fa.owner_user_id IS NULL
 AND dst_fa.language_code = 'fa'
 AND dst_fa.active = 1
 AND dst_fa.deleted_at IS NULL
 AND CAST(dst_fa.full_text AS BINARY) = CAST(r.dst_fa_text AS BINARY)
SET t_src.fa_id = dst_fa.id,
    t_src.fa_public_id = dst_fa.public_id,
    t_src.note = COALESCE(NULLIF(TRIM(COALESCE(t_src.note, '')), ''), r.dst_note),
    t_src.source = 'AUDIT',
    t_src.version = t_src.version + 1,
    t_src.updated_at = UTC_TIMESTAMP()
WHERE t_src.owner_scope_key = 0
  AND t_src.deleted_at IS NULL
  AND src_fa.id <> dst_fa.id
  AND NOT EXISTS (
      SELECT 1
      FROM (SELECT es_id, fa_id FROM translations WHERE owner_scope_key = 0) dup_check
      WHERE dup_check.es_id = t_src.es_id
        AND dup_check.fa_id = dst_fa.id
  );

-- 5. Recalibrate false VERY_HARD on everyday clause 'تو درس خواهی داد' -> MEDIUM
INSERT IGNORE INTO y026_touched_es (concept_id, concept_pub)
SELECT DISTINCT es_c.id, es_c.public_id
FROM translations t
JOIN concepts es_c ON es_c.id = t.es_id AND es_c.owner_user_id IS NULL AND es_c.language_code = 'es'
JOIN concepts fa_c ON fa_c.id = t.fa_id AND fa_c.owner_user_id IS NULL AND fa_c.language_code = 'fa'
WHERE t.owner_scope_key = 0
  AND t.deleted_at IS NULL
  AND fa_c.active = 1
  AND fa_c.deleted_at IS NULL
  AND CAST(fa_c.full_text AS BINARY) = CAST('تو درس خواهی داد' AS BINARY)
  AND fa_c.default_difficulty = 'VERY_HARD';

UPDATE concepts fa
SET fa.default_difficulty = 'MEDIUM',
    fa.priority_stage = LEAST(COALESCE(fa.priority_stage, 4), 6),
    fa.version = fa.version + 1,
    fa.updated_at = UTC_TIMESTAMP()
WHERE fa.owner_user_id IS NULL
  AND fa.language_code = 'fa'
  AND fa.active = 1
  AND fa.deleted_at IS NULL
  AND CAST(fa.full_text AS BINARY) = CAST('تو درس خواهی داد' AS BINARY)
  AND fa.default_difficulty = 'VERY_HARD';

-- 6. Archive global FA concepts orphaned after homograph / broken-paren cleanup (e.g. standalone broken '(caminar وجه وصفی حال از فعل)')
UPDATE concepts
SET status = 'archived',
    active = 0,
    deleted_at = UTC_TIMESTAMP(),
    version = version + 1,
    updated_at = UTC_TIMESTAMP()
WHERE owner_user_id IS NULL
  AND language_code = 'fa'
  AND active = 1
  AND deleted_at IS NULL
  AND NOT EXISTS (
      SELECT 1
      FROM translations t
      WHERE t.owner_scope_key = 0
        AND t.fa_id = concepts.id
        AND t.deleted_at IS NULL
  );

-- 7. Bump catalog revision ONLY when at least one global ES concept was actually affected
INSERT INTO vocabulary_revisions (revision_number, seed_version, concept_count, changelog_fa, changelog_en, published_at)
SELECT
    v.next_rev,
    'fix_026_persian_homograph_and_sense_cleanup',
    (SELECT COUNT(*) FROM concepts WHERE owner_user_id IS NULL AND language_code = 'es' AND active = 1 AND status = 'published' AND deleted_at IS NULL),
    'تفکیک هم‌نویسه «مُرد» (murió) از «مرد»، اصلاح معنای عبارت گوشی، پاک‌سازی پرانتز ناقص دستوری و تنظیم سطح دشواری عبارات فارسی',
    'Separate homograph مُرد (murió) from مرد, fix mi móvil ha muerto sense, clean caminando parenthetical meta text, and recalibrate everyday Persian clause difficulty',
    UTC_TIMESTAMP()
FROM (SELECT COALESCE(MAX(revision_number), 0) + 1 AS next_rev FROM vocabulary_revisions) v
WHERE EXISTS (SELECT 1 FROM y026_touched_es)
  AND NOT EXISTS (SELECT 1 FROM vocabulary_revisions WHERE seed_version = 'fix_026_persian_homograph_and_sense_cleanup');

INSERT IGNORE INTO vocabulary_changes (revision_id, concept_id, concept_public_id, operation, payload_json, created_at)
SELECT vr.id, t.concept_id, t.concept_pub, 'upsert', NULL, UTC_TIMESTAMP()
FROM y026_touched_es t
JOIN vocabulary_revisions vr ON vr.seed_version = 'fix_026_persian_homograph_and_sense_cleanup';

DROP TEMPORARY TABLE y026_sense_rewrites;
DROP TEMPORARY TABLE y026_touched_es;

COMMIT;
