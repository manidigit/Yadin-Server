-- Yadin forward-only migration 025: Persian catalog AI-supervised audit cleanup
-- Target: MariaDB 10.6+ (InnoDB, utf8mb4_unicode_ci)
-- Scope: Global catalog ONLY (owner_user_id IS NULL); never touches personal user words or learning progress.
-- Actions:
--   1. Apply curated AI-supervised semantic ZWNJ merges:
--        باقیمانده -> باقی‌مانده
--        روبهرو -> روبه‌رو
--        صاحبخانه -> صاحب‌خانه
--        گواهینامه رانندگی / گواهینامهرانندگی -> گواهی‌نامه رانندگی
--      Strictly preserves پاسخگو (responsible) and پاسخ‌گو (answering machine) separately.
--   2. Remove leaked editorial prompt fragments from global FA contents/translations/concepts.
--   3. Safely normalize invisible characters (\u200B, \u200E, \u200F, \uFEFF) and Arabic letter
--      variants (ي/ى -> ی, ك -> ک, ة -> ه) on global FA entries, merging collisions cleanly
--      without violating uq_concepts_active_scope_lang_hash or uq_translations_scope_pair.
--   4. Archive any global FA concepts orphaned after cleanup/merges.
--   5. Record a single vocabulary_revisions marker ('fix_025_persian_catalog_audit') and
--      vocabulary_changes rows for affected ES concepts ONLY when at least one row actually changed.
-- Safety: Forward-only, idempotent, re-runnable, transactional.

SET NAMES utf8mb4;
START TRANSACTION;

CREATE TEMPORARY TABLE y025_touched_es (
    concept_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    concept_pub CHAR(36) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1. Curated AI-supervised semantic ZWNJ merge map (exact binary source -> canonical Persian text)
CREATE TEMPORARY TABLE y025_zwnj_merges (
    src_text VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
    dst_text VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO y025_zwnj_merges (src_text, dst_text) VALUES
('باقیمانده', 'باقی‌مانده'),
('روبهرو', 'روبه‌رو'),
('صاحبخانه', 'صاحب‌خانه'),
('گواهینامه رانندگی', 'گواهی‌نامه رانندگی'),
('گواهینامهرانندگی', 'گواهی‌نامه رانندگی');

-- Record ES concepts touched by curated ZWNJ merges (contents)
INSERT IGNORE INTO y025_touched_es (concept_id, concept_pub)
SELECT DISTINCT c.id, c.public_id
FROM contents ct
JOIN concepts c ON c.id = ct.concept_id
JOIN y025_zwnj_merges m ON CAST(TRIM(ct.content_text) AS BINARY) = CAST(m.src_text AS BINARY)
WHERE c.owner_user_id IS NULL
  AND c.language_code = 'es'
  AND ct.language_code = 'fa';

-- Record ES concepts touched by curated ZWNJ merges (translations)
INSERT IGNORE INTO y025_touched_es (concept_id, concept_pub)
SELECT DISTINCT es_c.id, es_c.public_id
FROM translations t
JOIN concepts es_c ON es_c.id = t.es_id AND es_c.owner_user_id IS NULL AND es_c.language_code = 'es'
JOIN concepts fa_c ON fa_c.id = t.fa_id AND fa_c.owner_user_id IS NULL AND fa_c.language_code = 'fa'
JOIN y025_zwnj_merges m ON CAST(fa_c.full_text AS BINARY) = CAST(m.src_text AS BINARY)
WHERE t.owner_scope_key = 0
  AND t.deleted_at IS NULL;

-- Update global FA contents rows for curated merges
UPDATE contents ct
JOIN concepts c ON c.id = ct.concept_id
JOIN y025_zwnj_merges m ON CAST(TRIM(ct.content_text) AS BINARY) = CAST(m.src_text AS BINARY)
SET ct.content_text = m.dst_text,
    ct.canonical_key = m.dst_text,
    ct.updated_at = UTC_TIMESTAMP()
WHERE c.owner_user_id IS NULL
  AND c.language_code = 'es'
  AND ct.language_code = 'fa';

-- Ensure canonical FA target concept rows exist when a source row needs repointing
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
    agg.dst_text,
    'WORD',
    NULL,
    'EASY',
    NULL,
    'published',
    1,
    1,
    UTC_TIMESTAMP(),
    UTC_TIMESTAMP(),
    NULL
FROM (
    SELECT
        m.dst_text,
        LOWER(SHA1(CONCAT('yadin:deterministic:fa:0:', CAST(m.dst_text AS BINARY)))) AS h
    FROM y025_zwnj_merges m
    JOIN concepts src_fa
      ON src_fa.owner_user_id IS NULL
     AND src_fa.language_code = 'fa'
     AND src_fa.active = 1
     AND src_fa.deleted_at IS NULL
     AND CAST(src_fa.full_text AS BINARY) = CAST(m.src_text AS BINARY)
    WHERE NOT EXISTS (
        SELECT 1
        FROM concepts existing_dst
        WHERE existing_dst.owner_user_id IS NULL
          AND existing_dst.language_code = 'fa'
          AND existing_dst.active = 1
          AND existing_dst.deleted_at IS NULL
          AND CAST(existing_dst.full_text AS BINARY) = CAST(m.dst_text AS BINARY)
    )
    GROUP BY m.dst_text
) agg;

-- Soft-delete source translation link where ES already links to canonical dst_fa (prevents unique pair collision)
UPDATE translations t_src
JOIN concepts src_fa
  ON src_fa.id = t_src.fa_id
 AND src_fa.owner_user_id IS NULL
 AND src_fa.language_code = 'fa'
JOIN y025_zwnj_merges m
  ON CAST(src_fa.full_text AS BINARY) = CAST(m.src_text AS BINARY)
JOIN concepts dst_fa
  ON dst_fa.owner_user_id IS NULL
 AND dst_fa.language_code = 'fa'
 AND dst_fa.active = 1
 AND dst_fa.deleted_at IS NULL
 AND CAST(dst_fa.full_text AS BINARY) = CAST(m.dst_text AS BINARY)
JOIN translations t_dst
  ON t_dst.owner_scope_key = 0
 AND t_dst.es_id = t_src.es_id
 AND t_dst.fa_id = dst_fa.id
SET t_src.deleted_at = UTC_TIMESTAMP(),
    t_src.version = t_src.version + 1,
    t_src.updated_at = UTC_TIMESTAMP(),
    t_dst.deleted_at = NULL,
    t_dst.version = t_dst.version + 1,
    t_dst.updated_at = UTC_TIMESTAMP()
WHERE t_src.owner_scope_key = 0
  AND t_src.deleted_at IS NULL
  AND src_fa.id <> dst_fa.id;

-- Repoint remaining active source translation links to canonical dst_fa
UPDATE translations t_src
JOIN concepts src_fa
  ON src_fa.id = t_src.fa_id
 AND src_fa.owner_user_id IS NULL
 AND src_fa.language_code = 'fa'
JOIN y025_zwnj_merges m
  ON CAST(src_fa.full_text AS BINARY) = CAST(m.src_text AS BINARY)
JOIN concepts dst_fa
  ON dst_fa.owner_user_id IS NULL
 AND dst_fa.language_code = 'fa'
 AND dst_fa.active = 1
 AND dst_fa.deleted_at IS NULL
 AND CAST(dst_fa.full_text AS BINARY) = CAST(m.dst_text AS BINARY)
SET t_src.fa_id = dst_fa.id,
    t_src.fa_public_id = dst_fa.public_id,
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

-- 2. Remove leaked editorial prompt fragments from global FA contents, translations, and concepts
INSERT IGNORE INTO y025_touched_es (concept_id, concept_pub)
SELECT DISTINCT c.id, c.public_id
FROM contents ct
JOIN concepts c ON c.id = ct.concept_id
WHERE c.owner_user_id IS NULL
  AND c.language_code = 'es'
  AND ct.language_code = 'fa'
  AND (
      ct.content_text LIKE '%در ادامه، معانی فارسی هر یک از خطوط اسپانیایی%'
      OR ct.content_text LIKE '%معانی فارسی هر یک از خطوط اسپانیایی%'
      OR ct.content_text LIKE '%به صورت خط‌به‌خط آورده شده است%'
  );

INSERT IGNORE INTO y025_touched_es (concept_id, concept_pub)
SELECT DISTINCT es_c.id, es_c.public_id
FROM translations t
JOIN concepts es_c ON es_c.id = t.es_id AND es_c.owner_user_id IS NULL AND es_c.language_code = 'es'
JOIN concepts fa_c ON fa_c.id = t.fa_id AND fa_c.owner_user_id IS NULL AND fa_c.language_code = 'fa'
WHERE t.owner_scope_key = 0
  AND t.deleted_at IS NULL
  AND (
      fa_c.full_text LIKE '%در ادامه، معانی فارسی هر یک از خطوط اسپانیایی%'
      OR fa_c.full_text LIKE '%معانی فارسی هر یک از خطوط اسپانیایی%'
      OR fa_c.full_text LIKE '%به صورت خط‌به‌خط آورده شده است%'
  );

UPDATE translations t
JOIN concepts fa_c ON fa_c.id = t.fa_id AND fa_c.owner_user_id IS NULL AND fa_c.language_code = 'fa'
SET t.deleted_at = UTC_TIMESTAMP(),
    t.version = t.version + 1,
    t.updated_at = UTC_TIMESTAMP()
WHERE t.owner_scope_key = 0
  AND t.deleted_at IS NULL
  AND (
      fa_c.full_text LIKE '%در ادامه، معانی فارسی هر یک از خطوط اسپانیایی%'
      OR fa_c.full_text LIKE '%معانی فارسی هر یک از خطوط اسپانیایی%'
      OR fa_c.full_text LIKE '%به صورت خط‌به‌خط آورده شده است%'
  );

-- Collect exact PKs first, then run a plain single-table DELETE (avoids MariaDB multi-table DELETE utf8mb4 buffer underflow / DB 5 OOM)
CREATE TEMPORARY TABLE y025_prompt_content_ids (
    content_id BIGINT UNSIGNED NOT NULL PRIMARY KEY
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO y025_prompt_content_ids (content_id)
SELECT ct.id
FROM contents ct
JOIN concepts c ON c.id = ct.concept_id
WHERE c.owner_user_id IS NULL
  AND c.language_code = 'es'
  AND ct.language_code = 'fa'
  AND (
      ct.content_text LIKE '%در ادامه، معانی فارسی هر یک از خطوط اسپانیایی%'
      OR ct.content_text LIKE '%معانی فارسی هر یک از خطوط اسپانیایی%'
      OR ct.content_text LIKE '%به صورت خط‌به‌خط آورده شده است%'
  );

DELETE FROM contents
WHERE id IN (SELECT content_id FROM y025_prompt_content_ids);

DROP TEMPORARY TABLE y025_prompt_content_ids;

-- 3. Safely normalize invisible characters and Arabic letter variants on global FA contents
CREATE TEMPORARY TABLE y025_norm_contents (
    content_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    concept_id BIGINT UNSIGNED NOT NULL,
    concept_pub CHAR(36) NOT NULL,
    new_text TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO y025_norm_contents (content_id, concept_id, concept_pub, new_text)
SELECT
    ct.id,
    c.id,
    c.public_id,
    TRIM(BOTH CHAR(0xE2, 0x80, 0x8C USING utf8mb4) FROM
        TRIM(
            REPLACE(
                REPLACE(
                    REPLACE(
                        REPLACE(
                            REPLACE(
                                REPLACE(
                                    REPLACE(
                                        REPLACE(
                                            REPLACE(
                                                REPLACE(ct.content_text,
                                                    CHAR(0xE2, 0x80, 0x8B USING utf8mb4), ''),
                                                CHAR(0xE2, 0x80, 0x8E USING utf8mb4), ''),
                                            CHAR(0xE2, 0x80, 0x8F USING utf8mb4), ''),
                                        CHAR(0xEF, 0xBB, 0xBF USING utf8mb4), ''),
                                    'ي', 'ی'),
                                'ى', 'ی'),
                            'ك', 'ک'),
                        'ة', 'ه'),
                    '\r', ' '),
                '\n', ' ')
        )
    ) AS new_text
FROM contents ct
JOIN concepts c ON c.id = ct.concept_id
WHERE c.owner_user_id IS NULL
  AND c.language_code = 'es'
  AND ct.language_code = 'fa'
  AND (
      ct.content_text LIKE CONCAT('%', CHAR(0xE2, 0x80, 0x8B USING utf8mb4), '%')
      OR ct.content_text LIKE CONCAT('%', CHAR(0xE2, 0x80, 0x8E USING utf8mb4), '%')
      OR ct.content_text LIKE CONCAT('%', CHAR(0xE2, 0x80, 0x8F USING utf8mb4), '%')
      OR ct.content_text LIKE CONCAT('%', CHAR(0xEF, 0xBB, 0xBF USING utf8mb4), '%')
      OR ct.content_text LIKE '%ي%'
      OR ct.content_text LIKE '%ى%'
      OR ct.content_text LIKE '%ك%'
      OR ct.content_text LIKE '%ة%'
  );

INSERT IGNORE INTO y025_touched_es (concept_id, concept_pub)
SELECT DISTINCT concept_id, concept_pub
FROM y025_norm_contents
WHERE new_text <> '';

UPDATE contents ct
JOIN y025_norm_contents n ON n.content_id = ct.id
SET ct.content_text = n.new_text,
    ct.canonical_key = n.new_text,
    ct.updated_at = UTC_TIMESTAMP()
WHERE n.new_text <> ''
  AND CAST(ct.content_text AS BINARY) <> CAST(n.new_text AS BINARY);

-- Deduplicate duplicate FA contents rows inside the same global ES concept (keep lowest translation_index, id)
-- Collect exact PKs first, then run a plain single-table DELETE (avoids MariaDB multi-table DELETE OOM bug)
CREATE TEMPORARY TABLE y025_dup_content_ids (
    content_id BIGINT UNSIGNED NOT NULL PRIMARY KEY
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO y025_dup_content_ids (content_id)
SELECT ct_dup.id
FROM contents ct_dup
JOIN concepts c ON c.id = ct_dup.concept_id AND c.owner_user_id IS NULL AND c.language_code = 'es'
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
WHERE id IN (SELECT content_id FROM y025_dup_content_ids);

DROP TEMPORARY TABLE y025_dup_content_ids;

-- Normalize active global FA concepts (build map first so collisions repoint cleanly without hash violations)
CREATE TEMPORARY TABLE y025_norm_fa (
    fa_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    new_text VARCHAR(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    target_fa_id BIGINT UNSIGNED NULL,
    target_fa_pub CHAR(36) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO y025_norm_fa (fa_id, new_text)
SELECT
    fa.id,
    TRIM(BOTH CHAR(0xE2, 0x80, 0x8C USING utf8mb4) FROM
        TRIM(
            REPLACE(
                REPLACE(
                    REPLACE(
                        REPLACE(
                            REPLACE(
                                REPLACE(
                                    REPLACE(
                                        REPLACE(
                                            REPLACE(
                                                REPLACE(fa.full_text,
                                                    CHAR(0xE2, 0x80, 0x8B USING utf8mb4), ''),
                                                CHAR(0xE2, 0x80, 0x8E USING utf8mb4), ''),
                                            CHAR(0xE2, 0x80, 0x8F USING utf8mb4), ''),
                                        CHAR(0xEF, 0xBB, 0xBF USING utf8mb4), ''),
                                    'ي', 'ی'),
                                'ى', 'ی'),
                            'ك', 'ک'),
                        'ة', 'ه'),
                    '\r', ' '),
                '\n', ' ')
        )
    ) AS new_text
FROM concepts fa
WHERE fa.owner_user_id IS NULL
  AND fa.language_code = 'fa'
  AND fa.active = 1
  AND fa.deleted_at IS NULL
  AND (
      fa.full_text LIKE CONCAT('%', CHAR(0xE2, 0x80, 0x8B USING utf8mb4), '%')
      OR fa.full_text LIKE CONCAT('%', CHAR(0xE2, 0x80, 0x8E USING utf8mb4), '%')
      OR fa.full_text LIKE CONCAT('%', CHAR(0xE2, 0x80, 0x8F USING utf8mb4), '%')
      OR fa.full_text LIKE CONCAT('%', CHAR(0xEF, 0xBB, 0xBF USING utf8mb4), '%')
      OR fa.full_text LIKE '%ي%'
      OR fa.full_text LIKE '%ى%'
      OR fa.full_text LIKE '%ك%'
      OR fa.full_text LIKE '%ة%'
  );

DELETE FROM y025_norm_fa WHERE new_text = '';

UPDATE y025_norm_fa n
JOIN concepts existing
  ON existing.owner_user_id IS NULL
 AND existing.language_code = 'fa'
 AND existing.active = 1
 AND existing.deleted_at IS NULL
 AND CAST(existing.full_text AS BINARY) = CAST(n.new_text AS BINARY)
 AND existing.id <> n.fa_id
SET n.target_fa_id = existing.id,
    n.target_fa_pub = existing.public_id;

INSERT IGNORE INTO y025_touched_es (concept_id, concept_pub)
SELECT DISTINCT es_c.id, es_c.public_id
FROM translations t
JOIN y025_norm_fa n ON n.fa_id = t.fa_id
JOIN concepts es_c ON es_c.id = t.es_id AND es_c.owner_user_id IS NULL AND es_c.language_code = 'es'
WHERE t.owner_scope_key = 0
  AND t.deleted_at IS NULL;

-- For colliding rows: soft-delete duplicate link where target already linked, otherwise repoint link
UPDATE translations t_src
JOIN y025_norm_fa n ON n.fa_id = t_src.fa_id AND n.target_fa_id IS NOT NULL
JOIN translations t_dst
  ON t_dst.owner_scope_key = 0
 AND t_dst.es_id = t_src.es_id
 AND t_dst.fa_id = n.target_fa_id
SET t_src.deleted_at = UTC_TIMESTAMP(),
    t_src.version = t_src.version + 1,
    t_src.updated_at = UTC_TIMESTAMP(),
    t_dst.deleted_at = NULL,
    t_dst.version = t_dst.version + 1,
    t_dst.updated_at = UTC_TIMESTAMP()
WHERE t_src.owner_scope_key = 0
  AND t_src.deleted_at IS NULL;

UPDATE translations t_src
JOIN y025_norm_fa n ON n.fa_id = t_src.fa_id AND n.target_fa_id IS NOT NULL
SET t_src.fa_id = n.target_fa_id,
    t_src.fa_public_id = n.target_fa_pub,
    t_src.source = 'AUDIT',
    t_src.version = t_src.version + 1,
    t_src.updated_at = UTC_TIMESTAMP()
WHERE t_src.owner_scope_key = 0
  AND t_src.deleted_at IS NULL
  AND NOT EXISTS (
      SELECT 1
      FROM (SELECT es_id, fa_id FROM translations WHERE owner_scope_key = 0) dup_check
      WHERE dup_check.es_id = t_src.es_id
        AND dup_check.fa_id = n.target_fa_id
  );

-- For non-colliding rows (only one source per normalized target): update full_text safely in place
-- Key on SHA-256 CHAR(64) instead of VARCHAR(1024) utf8mb4 (4096 bytes) to respect InnoDB 3072-byte max key length
CREATE TEMPORARY TABLE y025_norm_fa_unique (
    text_hash CHAR(64) NOT NULL PRIMARY KEY,
    new_text VARCHAR(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    keep_fa_id BIGINT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO y025_norm_fa_unique (text_hash, new_text, keep_fa_id)
SELECT SHA2(CAST(n.new_text AS BINARY), 256), n.new_text, MIN(n.fa_id)
FROM y025_norm_fa n
WHERE n.target_fa_id IS NULL
GROUP BY SHA2(CAST(n.new_text AS BINARY), 256), n.new_text;

UPDATE concepts fa
JOIN y025_norm_fa_unique u ON u.keep_fa_id = fa.id
SET fa.full_text = u.new_text,
    fa.version = fa.version + 1,
    fa.updated_at = UTC_TIMESTAMP()
WHERE fa.owner_user_id IS NULL
  AND fa.language_code = 'fa'
  AND fa.active = 1
  AND fa.deleted_at IS NULL
  AND CAST(fa.full_text AS BINARY) <> CAST(u.new_text AS BINARY);

-- Repoint any secondary unmerged source rows sharing the same new_text to keep_fa_id
-- (handles both active AND soft-deleted existing destination links to avoid uq_translations_scope_pair collision)
UPDATE translations t_src
JOIN y025_norm_fa n ON n.fa_id = t_src.fa_id AND n.target_fa_id IS NULL
JOIN y025_norm_fa_unique u
  ON u.text_hash = SHA2(CAST(n.new_text AS BINARY), 256)
 AND u.keep_fa_id <> n.fa_id
JOIN translations t_dst
  ON t_dst.owner_scope_key = 0
 AND t_dst.es_id = t_src.es_id
 AND t_dst.fa_id = u.keep_fa_id
SET t_src.deleted_at = UTC_TIMESTAMP(),
    t_src.version = t_src.version + 1,
    t_src.updated_at = UTC_TIMESTAMP(),
    t_dst.deleted_at = NULL,
    t_dst.version = t_dst.version + 1,
    t_dst.updated_at = UTC_TIMESTAMP()
WHERE t_src.owner_scope_key = 0
  AND t_src.deleted_at IS NULL;

UPDATE translations t_src
JOIN y025_norm_fa n ON n.fa_id = t_src.fa_id AND n.target_fa_id IS NULL
JOIN y025_norm_fa_unique u
  ON u.text_hash = SHA2(CAST(n.new_text AS BINARY), 256)
 AND u.keep_fa_id <> n.fa_id
JOIN concepts keep_fa ON keep_fa.id = u.keep_fa_id
SET t_src.fa_id = keep_fa.id,
    t_src.fa_public_id = keep_fa.public_id,
    t_src.source = 'AUDIT',
    t_src.version = t_src.version + 1,
    t_src.updated_at = UTC_TIMESTAMP()
WHERE t_src.owner_scope_key = 0
  AND t_src.deleted_at IS NULL
  AND NOT EXISTS (
      SELECT 1
      FROM (SELECT es_id, fa_id FROM translations WHERE owner_scope_key = 0) dup_check
      WHERE dup_check.es_id = t_src.es_id
        AND dup_check.fa_id = u.keep_fa_id
  );

-- 4. Archive global FA concepts orphaned after cleanup/merges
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

-- 5. Bump catalog revision ONLY when at least one global ES concept was actually affected
INSERT INTO vocabulary_revisions (revision_number, seed_version, concept_count, changelog_fa, changelog_en, published_at)
SELECT
    v.next_rev,
    'fix_025_persian_catalog_audit',
    (SELECT COUNT(*) FROM concepts WHERE owner_user_id IS NULL AND language_code = 'es' AND active = 1 AND status = 'published' AND deleted_at IS NULL),
    'پالایش و ادغام هوشمند کلمات عمومی فارسی (نیم‌فاصله‌های تأییدشده، حذف متن‌های ویرایشی و یکسان‌سازی حروف عربی و کاراکترهای مخفی)',
    'AI-supervised Persian catalog cleanup: curated ZWNJ merges, leaked editorial prompt removal, and invisible/Arabic character normalization',
    UTC_TIMESTAMP()
FROM (SELECT COALESCE(MAX(revision_number), 0) + 1 AS next_rev FROM vocabulary_revisions) v
WHERE EXISTS (SELECT 1 FROM y025_touched_es)
  AND NOT EXISTS (SELECT 1 FROM vocabulary_revisions WHERE seed_version = 'fix_025_persian_catalog_audit');

INSERT IGNORE INTO vocabulary_changes (revision_id, concept_id, concept_public_id, operation, payload_json, created_at)
SELECT vr.id, t.concept_id, t.concept_pub, 'upsert', NULL, UTC_TIMESTAMP()
FROM y025_touched_es t
JOIN vocabulary_revisions vr ON vr.seed_version = 'fix_025_persian_catalog_audit';

DROP TEMPORARY TABLE y025_norm_fa_unique;
DROP TEMPORARY TABLE y025_norm_fa;
DROP TEMPORARY TABLE y025_norm_contents;
DROP TEMPORARY TABLE y025_zwnj_merges;
DROP TEMPORARY TABLE y025_touched_es;

COMMIT;
