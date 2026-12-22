-- Yadin forward-only migration 023: Fix the 7 dual-ID mismatched relations introduced by migration 017 (L995-1001)
-- Target: MariaDB 10.6+ / MySQL 8.0 (InnoDB, utf8mb4_unicode_ci)
-- Scope: Strictly limited to the 7 confirmed INFLECTED_FORM relations (kept separate from Stage 2B learning-state migration 024).
--   * 6 relations (subió/Subir, dependen/depender, indican/indicar, participan/participar, gustan/Gustar, Quitan/quitar):
--     sync stored source_concept_public_id / target_concept_public_id to canonical concepts.public_id matched by numeric FK.
--   * 1 relation (e3c3747e-fd85-49f5-af4b-9a01db115a46, prometen/Prometer):
--     fix reversed direction to canonical INFLECTED_FORM (prometen -> Prometer, is_bidirectional = 0) AND sync both public_ids.
-- Safety: Transactional, idempotent, re-runnable, zero silent fallback, uniqueness-collision guarded.
-- Note: CREATE/DROP TEMPORARY TABLE do not implicitly commit InnoDB transactions in MariaDB 10.6+ / MySQL 8.0.

START TRANSACTION;

CREATE TEMPORARY TABLE y023_spec (
    rel_pub CHAR(36) NOT NULL PRIMARY KEY,
    expected_src_pub CHAR(36) NOT NULL,
    expected_dst_pub CHAR(36) NOT NULL,
    allow_flip TINYINT(1) NOT NULL DEFAULT 0,
    expected_type VARCHAR(24) NOT NULL DEFAULT 'INFLECTED_FORM',
    expected_bidir TINYINT(1) NOT NULL DEFAULT 0,
    rel_id BIGINT UNSIGNED NULL,
    canonical_src_id BIGINT UNSIGNED NULL,
    canonical_src_pub CHAR(36) NULL,
    canonical_dst_id BIGINT UNSIGNED NULL,
    canonical_dst_pub CHAR(36) NULL,
    needs_update TINYINT(1) NOT NULL DEFAULT 0,
    has_conflict TINYINT(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO y023_spec (rel_pub, expected_src_pub, expected_dst_pub, allow_flip, expected_type, expected_bidir) VALUES
('0b0eb7c7-ff7d-435c-b013-34390bdaecaa', '2ee77e0b-c7e1-4a20-a837-7a42e7522ca0', 'c516c941-e578-49cc-bc4b-be10f296a365', 0, 'INFLECTED_FORM', 0),
('af0e25d4-de6f-40cd-8e2f-cf99d5e6f0c7', 'd8a3ee25-4814-4102-8c08-e55bd160b333', 'e66c2bb4-d8eb-5150-b2f9-b3100116a395', 0, 'INFLECTED_FORM', 0),
('c71ed12c-bf08-412f-a37f-6ab227c10207', '44895497-0513-470b-b5f5-a5f7d3028014', 'b1388f06-f358-5abd-acc2-d98eef259b3e', 0, 'INFLECTED_FORM', 0),
('61d7bd9c-7691-4e2d-ab47-62f1bfd5c872', '78442270-f750-48da-befc-0bd4b89e4816', '9d087181-73a4-5b43-9a87-658955043b43', 0, 'INFLECTED_FORM', 0),
('e3c3747e-fd85-49f5-af4b-9a01db115a46', '7c0f137d-74d6-40de-9392-24c99df9b1d3', '163333f1-3218-5c32-b911-64ffaf7cd9a2', 1, 'INFLECTED_FORM', 0),
('3fcea680-8976-48ea-bc76-10edcc58970a', '0bf89355-94cc-41eb-920e-091bf054e501', 'e488edb6-4c0b-4e10-936d-de985079be3e', 0, 'INFLECTED_FORM', 0),
('7530540d-c40d-479c-978e-54cbc82fef40', '18943996-57dd-4ba2-8da6-cc5585743443', 'b27fbdf0-1089-5417-9b12-94503b06619e', 0, 'INFLECTED_FORM', 0);

-- Resolve canonical active global Spanish concepts strictly via INNER JOIN (never COALESCE fallback).
-- Require numeric FKs on the existing row to already point to the exact expected pair (or reversed pair only when allow_flip = 1).
UPDATE y023_spec s
JOIN concept_relations r
  ON r.public_id = s.rel_pub
 AND r.owner_user_id IS NULL
 AND r.deleted_at IS NULL
JOIN concepts cs
  ON cs.public_id = s.expected_src_pub
 AND cs.owner_user_id IS NULL
 AND cs.language_code = 'es'
 AND cs.active = 1
 AND cs.deleted_at IS NULL
JOIN concepts ct
  ON ct.public_id = s.expected_dst_pub
 AND ct.owner_user_id IS NULL
 AND ct.language_code = 'es'
 AND ct.active = 1
 AND ct.deleted_at IS NULL
SET s.rel_id = r.id,
    s.canonical_src_id = cs.id,
    s.canonical_src_pub = cs.public_id,
    s.canonical_dst_id = ct.id,
    s.canonical_dst_pub = ct.public_id,
    s.needs_update = CASE
        WHEN r.source_concept_id <> cs.id
          OR r.target_concept_id <> ct.id
          OR LOWER(r.source_concept_public_id) <> LOWER(cs.public_id)
          OR LOWER(r.target_concept_public_id) <> LOWER(ct.public_id)
          OR r.relation_type <> s.expected_type
          OR r.is_bidirectional <> s.expected_bidir
        THEN 1 ELSE 0
    END
WHERE cs.id <> ct.id
  AND (
      (r.source_concept_id = cs.id AND r.target_concept_id = ct.id)
      OR (s.allow_flip = 1 AND r.source_concept_id = ct.id AND r.target_concept_id = cs.id)
  );

-- Guard against uq_concept_relations_edge (owner_scope_key, source_concept_id, target_concept_id, relation_type) collision.
UPDATE y023_spec s
JOIN concept_relations dup
  ON dup.owner_scope_key = 0
 AND dup.source_concept_id = s.canonical_src_id
 AND dup.target_concept_id = s.canonical_dst_id
 AND dup.relation_type = s.expected_type
 AND dup.id <> s.rel_id
SET s.has_conflict = 1
WHERE s.rel_id IS NOT NULL
  AND s.needs_update = 1;

-- Track concepts affected by actual updates (for incremental device sync via vocabulary_changes).
CREATE TEMPORARY TABLE y023_touched (
    concept_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    concept_pub CHAR(36) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO y023_touched (concept_id, concept_pub)
SELECT s.canonical_src_id, s.canonical_src_pub
FROM y023_spec s
WHERE s.rel_id IS NOT NULL AND s.needs_update = 1 AND s.has_conflict = 0;

INSERT IGNORE INTO y023_touched (concept_id, concept_pub)
SELECT s.canonical_dst_id, s.canonical_dst_pub
FROM y023_spec s
WHERE s.rel_id IS NOT NULL AND s.needs_update = 1 AND s.has_conflict = 0;

-- Apply the atomic fix only to verified, conflict-free rows that actually need updating.
UPDATE concept_relations r
JOIN y023_spec s
  ON s.rel_id = r.id
 AND s.needs_update = 1
 AND s.has_conflict = 0
 AND s.canonical_src_id IS NOT NULL
 AND s.canonical_dst_id IS NOT NULL
SET r.source_concept_id = s.canonical_src_id,
    r.source_concept_public_id = s.canonical_src_pub,
    r.target_concept_id = s.canonical_dst_id,
    r.target_concept_public_id = s.canonical_dst_pub,
    r.relation_type = s.expected_type,
    r.is_bidirectional = s.expected_bidir,
    r.version = r.version + 1,
    r.updated_at = UTC_TIMESTAMP()
WHERE r.owner_user_id IS NULL
  AND r.deleted_at IS NULL;

-- Bump catalog revision ONLY when at least one relation actually changed and revision marker is not already present.
INSERT INTO vocabulary_revisions (revision_number, seed_version, concept_count, changelog_fa, changelog_en, published_at)
SELECT
    v.next_rev,
    'fix_023_dual_id_relations',
    (SELECT COUNT(*) FROM concepts WHERE owner_user_id IS NULL AND language_code = 'es' AND active = 1 AND status = 'published' AND deleted_at IS NULL),
    'اصلاح شناسه‌های عمومی هفت رابطه صرف فعل و اصلاح جهت رابطه prometen → Prometer (مهاجرت 017)',
    'Fix dual-ID public_id mismatches on 7 migration 017 INFLECTED_FORM relations and correct prometen -> Prometer direction',
    UTC_TIMESTAMP()
FROM (SELECT COALESCE(MAX(revision_number), 0) + 1 AS next_rev FROM vocabulary_revisions) v
WHERE EXISTS (SELECT 1 FROM y023_touched)
  AND NOT EXISTS (SELECT 1 FROM vocabulary_revisions WHERE seed_version = 'fix_023_dual_id_relations');

-- Record affected concepts so clients on incremental sync pull the corrected relations.
INSERT IGNORE INTO vocabulary_changes (revision_id, concept_id, concept_public_id, operation, payload_json, created_at)
SELECT vr.id, t.concept_id, t.concept_pub, 'upsert', NULL, UTC_TIMESTAMP()
FROM y023_touched t
JOIN vocabulary_revisions vr ON vr.seed_version = 'fix_023_dual_id_relations';

DROP TEMPORARY TABLE y023_touched;
DROP TEMPORARY TABLE y023_spec;

COMMIT;
