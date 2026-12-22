-- ============================================================================
-- Read-only Audit: Dual-ID Integrity (Numeric Internal ID vs Stored public_id)
-- Purpose:
--   1. Summary mismatch counts across ALL tables that store both an internal
--      numeric FK ID and a denormalized public_id UUID.
--   2. Row-level mismatch inspection for concept_relations.
--   3. Deep semantic & direction inspection for the 7 affected relations from
--      migration 017 (lines 995-1001) comparing stored numeric IDs, real
--      concepts.public_id/full_text, stored UUIDs, and expected canonical UUIDs.
--   4. Row-level mismatch inspection for translations (es/fa dual-ID, language,
--      and owner scope integrity).
--   5. Summary checks for vocabulary_changes, catalog_id_mappings, and user
--      learning/sync tables (counts only, zero PII).
--
-- Safety:
--   STRICTLY READ-ONLY. Zero INSERT/UPDATE/DELETE/ALTER/DROP/CREATE TABLE
--   statements. Safe to run in phpMyAdmin or MariaDB 10.6+ client.
--   Stage 2B and migration 023 remain paused.
-- ============================================================================

SET SESSION TRANSACTION READ ONLY;

-- ----------------------------------------------------------------------------
-- 1. High-level summary across core dual-ID tables
-- ----------------------------------------------------------------------------
SELECT 'concept_relations.source' AS check_name,
       COUNT(*) AS total_rows,
       SUM(CASE WHEN sc.id IS NULL THEN 1 ELSE 0 END) AS missing_fk_row,
       SUM(CASE WHEN sc.id IS NOT NULL AND LOWER(r.source_concept_public_id) <> LOWER(sc.public_id) THEN 1 ELSE 0 END) AS public_id_mismatch,
       SUM(CASE WHEN sc.id IS NOT NULL AND r.source_concept_public_id <> sc.public_id AND LOWER(r.source_concept_public_id) = LOWER(sc.public_id) THEN 1 ELSE 0 END) AS case_only_mismatch
FROM concept_relations r
LEFT JOIN concepts sc ON sc.id = r.source_concept_id
UNION ALL
SELECT 'concept_relations.target',
       COUNT(*),
       SUM(CASE WHEN tc.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN tc.id IS NOT NULL AND LOWER(r.target_concept_public_id) <> LOWER(tc.public_id) THEN 1 ELSE 0 END),
       SUM(CASE WHEN tc.id IS NOT NULL AND r.target_concept_public_id <> tc.public_id AND LOWER(r.target_concept_public_id) = LOWER(tc.public_id) THEN 1 ELSE 0 END)
FROM concept_relations r
LEFT JOIN concepts tc ON tc.id = r.target_concept_id
UNION ALL
SELECT 'translations.es',
       COUNT(*),
       SUM(CASE WHEN es_c.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN es_c.id IS NOT NULL AND LOWER(t.es_public_id) <> LOWER(es_c.public_id) THEN 1 ELSE 0 END),
       SUM(CASE WHEN es_c.id IS NOT NULL AND t.es_public_id <> es_c.public_id AND LOWER(t.es_public_id) = LOWER(es_c.public_id) THEN 1 ELSE 0 END)
FROM translations t
LEFT JOIN concepts es_c ON es_c.id = t.es_id
UNION ALL
SELECT 'translations.fa',
       COUNT(*),
       SUM(CASE WHEN fa_c.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN fa_c.id IS NOT NULL AND LOWER(t.fa_public_id) <> LOWER(fa_c.public_id) THEN 1 ELSE 0 END),
       SUM(CASE WHEN fa_c.id IS NOT NULL AND t.fa_public_id <> fa_c.public_id AND LOWER(t.fa_public_id) = LOWER(fa_c.public_id) THEN 1 ELSE 0 END)
FROM translations t
LEFT JOIN concepts fa_c ON fa_c.id = t.fa_id
UNION ALL
SELECT 'vocabulary_changes.concept',
       COUNT(*),
       SUM(CASE WHEN vc.concept_id IS NOT NULL AND c.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN c.id IS NOT NULL AND LOWER(vc.concept_public_id) <> LOWER(c.public_id) THEN 1 ELSE 0 END),
       SUM(CASE WHEN c.id IS NOT NULL AND vc.concept_public_id <> c.public_id AND LOWER(vc.concept_public_id) = LOWER(c.public_id) THEN 1 ELSE 0 END)
FROM vocabulary_changes vc
LEFT JOIN concepts c ON c.id = vc.concept_id
UNION ALL
SELECT 'catalog_id_mappings.legacy_content',
       COUNT(*),
       SUM(CASE WHEN m.legacy_content_id IS NOT NULL AND ct.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN ct.id IS NOT NULL AND m.legacy_content_public_id IS NOT NULL AND LOWER(m.legacy_content_public_id) <> LOWER(ct.public_id) THEN 1 ELSE 0 END),
       0
FROM catalog_id_mappings m
LEFT JOIN contents ct ON ct.id = m.legacy_content_id
UNION ALL
SELECT 'catalog_id_mappings.es_concept',
       COUNT(*),
       SUM(CASE WHEN m.es_concept_id IS NOT NULL AND es_c.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN es_c.id IS NOT NULL AND m.es_concept_public_id IS NOT NULL AND LOWER(m.es_concept_public_id) <> LOWER(es_c.public_id) THEN 1 ELSE 0 END),
       0
FROM catalog_id_mappings m
LEFT JOIN concepts es_c ON es_c.id = m.es_concept_id
UNION ALL
SELECT 'catalog_id_mappings.fa_concept',
       COUNT(*),
       SUM(CASE WHEN m.fa_concept_id IS NOT NULL AND fa_c.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN fa_c.id IS NOT NULL AND m.fa_concept_public_id IS NOT NULL AND LOWER(m.fa_concept_public_id) <> LOWER(fa_c.public_id) THEN 1 ELSE 0 END),
       0
FROM catalog_id_mappings m
LEFT JOIN concepts fa_c ON fa_c.id = m.fa_concept_id
UNION ALL
SELECT 'user_learning_states.concept',
       COUNT(*),
       SUM(CASE WHEN c.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN c.id IS NOT NULL AND LOWER(t.concept_public_id) <> LOWER(c.public_id) THEN 1 ELSE 0 END),
       0
FROM user_learning_states t
LEFT JOIN concepts c ON c.id = t.concept_id
UNION ALL
SELECT 'user_difficulty_states.concept',
       COUNT(*),
       SUM(CASE WHEN c.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN c.id IS NOT NULL AND LOWER(t.concept_public_id) <> LOWER(c.public_id) THEN 1 ELSE 0 END),
       0
FROM user_difficulty_states t
LEFT JOIN concepts c ON c.id = t.concept_id
UNION ALL
SELECT 'user_focus_concepts.concept',
       COUNT(*),
       SUM(CASE WHEN c.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN c.id IS NOT NULL AND LOWER(t.concept_public_id) <> LOWER(c.public_id) THEN 1 ELSE 0 END),
       0
FROM user_focus_concepts t
LEFT JOIN concepts c ON c.id = t.concept_id
UNION ALL
SELECT 'user_review_session_items.concept',
       COUNT(*),
       SUM(CASE WHEN c.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN c.id IS NOT NULL AND LOWER(t.concept_public_id) <> LOWER(c.public_id) THEN 1 ELSE 0 END),
       0
FROM user_review_session_items t
LEFT JOIN concepts c ON c.id = t.concept_id
UNION ALL
SELECT 'user_review_session_items.session',
       COUNT(*),
       SUM(CASE WHEN s.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN s.id IS NOT NULL AND LOWER(t.session_public_id) <> LOWER(s.public_id) THEN 1 ELSE 0 END),
       0
FROM user_review_session_items t
LEFT JOIN user_review_sessions s ON s.id = t.session_id
UNION ALL
SELECT 'user_review_history.concept',
       COUNT(*),
       SUM(CASE WHEN c.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN c.id IS NOT NULL AND LOWER(t.concept_public_id) <> LOWER(c.public_id) THEN 1 ELSE 0 END),
       0
FROM user_review_history t
LEFT JOIN concepts c ON c.id = t.concept_id
UNION ALL
SELECT 'user_review_history.session',
       COUNT(*),
       SUM(CASE WHEN s.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN s.id IS NOT NULL AND LOWER(t.session_public_id) <> LOWER(s.public_id) THEN 1 ELSE 0 END),
       0
FROM user_review_history t
LEFT JOIN user_review_sessions s ON s.id = t.session_id
UNION ALL
SELECT 'user_card_state.concept',
       COUNT(*),
       SUM(CASE WHEN c.id IS NULL THEN 1 ELSE 0 END),
       SUM(CASE WHEN c.id IS NOT NULL AND LOWER(t.concept_public_id) <> LOWER(c.public_id) THEN 1 ELSE 0 END),
       0
FROM user_card_state t
LEFT JOIN concepts c ON c.id = t.concept_id;

-- ----------------------------------------------------------------------------
-- 2. ALL concept_relations rows with internal-vs-public ID mismatch
--    (includes both active and soft-deleted rows; excludes personal text)
-- ----------------------------------------------------------------------------
SELECT
    r.id AS relation_id,
    r.public_id AS relation_public_id,
    CASE WHEN r.owner_user_id IS NULL THEN 'GLOBAL' ELSE 'PERSONAL' END AS scope,
    r.relation_type,
    r.is_bidirectional,
    r.source AS relation_source,
    r.version,
    r.deleted_at AS relation_deleted_at,
    r.source_concept_id,
    sc.public_id AS real_src_public_id,
    r.source_concept_public_id AS stored_src_public_id,
    CASE WHEN sc.owner_user_id IS NULL THEN sc.full_text ELSE NULL END AS real_src_text,
    sc.language_code AS real_src_lang,
    sc.status AS real_src_status,
    sc.active AS real_src_active,
    sc.deleted_at AS real_src_deleted_at,
    CASE WHEN sc_by_pub.id IS NULL THEN 0 ELSE 1 END AS stored_src_exists_in_concepts,
    r.target_concept_id,
    tc.public_id AS real_tgt_public_id,
    r.target_concept_public_id AS stored_tgt_public_id,
    CASE WHEN tc.owner_user_id IS NULL THEN tc.full_text ELSE NULL END AS real_tgt_text,
    tc.language_code AS real_tgt_lang,
    tc.status AS real_tgt_status,
    tc.active AS real_tgt_active,
    tc.deleted_at AS real_tgt_deleted_at,
    CASE WHEN tc_by_pub.id IS NULL THEN 0 ELSE 1 END AS stored_tgt_exists_in_concepts,
    r.note
FROM concept_relations r
LEFT JOIN concepts sc ON sc.id = r.source_concept_id
LEFT JOIN concepts tc ON tc.id = r.target_concept_id
LEFT JOIN concepts sc_by_pub ON sc_by_pub.public_id = r.source_concept_public_id
LEFT JOIN concepts tc_by_pub ON tc_by_pub.public_id = r.target_concept_public_id
WHERE sc.id IS NULL
   OR tc.id IS NULL
   OR LOWER(r.source_concept_public_id) <> LOWER(sc.public_id)
   OR LOWER(r.target_concept_public_id) <> LOWER(tc.public_id)
ORDER BY r.id ASC;

-- ----------------------------------------------------------------------------
-- 3. Deep semantic & direction audit for the 7 affected relations (migration 017 L995-1001)
--    Expected canonical convention for INFLECTED_FORM:
--      source = conjugated verb form, target = infinitive, is_bidirectional = 0
-- ----------------------------------------------------------------------------
SELECT
    r.id AS relation_id,
    r.public_id AS relation_public_id,
    r.relation_type,
    r.is_bidirectional,
    r.note,
    r.version,
    r.source_concept_id AS src_numeric_id,
    sc.public_id AS src_real_public_id,
    sc.full_text AS src_real_text,
    r.source_concept_public_id AS src_stored_public_id,
    exp.expected_src_pub,
    exp.expected_src_word,
    exp_sc.id AS exp_src_numeric_id,
    exp_sc.full_text AS exp_src_actual_text,
    CASE
        WHEN sc.id IS NULL THEN 'MISSING_NUMERIC_ROW'
        WHEN LOWER(sc.public_id) = LOWER(exp.expected_src_pub) THEN 'NUMERIC_MATCHES_EXPECTED_SRC'
        WHEN LOWER(sc.public_id) = LOWER(exp.expected_dst_pub) THEN 'REVERSED_NUMERIC_POINTS_TO_INFINITIVE'
        ELSE 'NUMERIC_POINTS_TO_OTHER_CONCEPT'
    END AS src_semantic_check,
    r.target_concept_id AS tgt_numeric_id,
    tc.public_id AS tgt_real_public_id,
    tc.full_text AS tgt_real_text,
    r.target_concept_public_id AS tgt_stored_public_id,
    exp.expected_dst_pub,
    exp.expected_dst_word,
    exp_tc.id AS exp_tgt_numeric_id,
    exp_tc.full_text AS exp_tgt_actual_text,
    CASE
        WHEN tc.id IS NULL THEN 'MISSING_NUMERIC_ROW'
        WHEN LOWER(tc.public_id) = LOWER(exp.expected_dst_pub) THEN 'NUMERIC_MATCHES_EXPECTED_DST'
        WHEN LOWER(tc.public_id) = LOWER(exp.expected_src_pub) THEN 'REVERSED_NUMERIC_POINTS_TO_CONJUGATED'
        ELSE 'NUMERIC_POINTS_TO_OTHER_CONCEPT'
    END AS tgt_semantic_check,
    CASE
        WHEN r.relation_type <> 'INFLECTED_FORM' OR r.is_bidirectional <> 0 THEN 'TYPE_OR_BIDIR_MISMATCH'
        WHEN LOWER(sc.public_id) = LOWER(exp.expected_src_pub)
         AND LOWER(tc.public_id) = LOWER(exp.expected_dst_pub) THEN 'DIRECTION_OK'
        WHEN LOWER(sc.public_id) = LOWER(exp.expected_dst_pub)
         AND LOWER(tc.public_id) = LOWER(exp.expected_src_pub) THEN 'DIRECTION_REVERSED'
        ELSE 'NEEDS_MANUAL_REVIEW'
    END AS direction_verdict
FROM (
    SELECT '0b0eb7c7-ff7d-435c-b013-34390bdaecaa' AS rel_pub,
           '2ee77e0b-c7e1-4a20-a837-7a42e7522ca0' AS expected_src_pub, 'subió'      AS expected_src_word,
           'c516c941-e578-49cc-bc4b-be10f296a365' AS expected_dst_pub, 'Subir'      AS expected_dst_word
    UNION ALL SELECT 'af0e25d4-de6f-40cd-8e2f-cf99d5e6f0c7',
           'd8a3ee25-4814-4102-8c08-e55bd160b333', 'dependen',
           'e66c2bb4-d8eb-5150-b2f9-b3100116a395', 'depender'
    UNION ALL SELECT 'c71ed12c-bf08-412f-a37f-6ab227c10207',
           '44895497-0513-470b-b5f5-a5f7d3028014', 'indican',
           'b1388f06-f358-5abd-acc2-d98eef259b3e', 'indicar'
    UNION ALL SELECT '61d7bd9c-7691-4e2d-ab47-62f1bfd5c872',
           '78442270-f750-48da-befc-0bd4b89e4816', 'participan',
           '9d087181-73a4-5b43-9a87-658955043b43', 'participar'
    UNION ALL SELECT 'e3c3747e-fd85-49f5-af4b-9a01db115a46',
           '7c0f137d-74d6-40de-9392-24c99df9b1d3', 'prometen',
           '163333f1-3218-5c32-b911-64ffaf7cd9a2', 'Prometer'
    UNION ALL SELECT '3fcea680-8976-48ea-bc76-10edcc58970a',
           '0bf89355-94cc-41eb-920e-091bf054e501', 'gustan',
           'e488edb6-4c0b-4e10-936d-de985079be3e', 'Gustar'
    UNION ALL SELECT '7530540d-c40d-479c-978e-54cbc82fef40',
           '18943996-57dd-4ba2-8da6-cc5585743443', 'Quitan',
           'b27fbdf0-1089-5417-9b12-94503b06619e', 'quitar'
) exp
LEFT JOIN concept_relations r ON r.public_id = exp.rel_pub
LEFT JOIN concepts sc ON sc.id = r.source_concept_id
LEFT JOIN concepts tc ON tc.id = r.target_concept_id
LEFT JOIN concepts exp_sc ON exp_sc.public_id = exp.expected_src_pub
LEFT JOIN concepts exp_tc ON exp_tc.public_id = exp.expected_dst_pub
ORDER BY r.id ASC;

-- ----------------------------------------------------------------------------
-- 4. translations integrity audit (dual-ID mismatch, wrong language, owner scope)
-- ----------------------------------------------------------------------------
SELECT
    COUNT(*) AS total_translations,
    SUM(CASE WHEN es_c.id IS NULL OR fa_c.id IS NULL THEN 1 ELSE 0 END) AS missing_endpoint_row,
    SUM(CASE WHEN es_c.id IS NOT NULL AND LOWER(t.es_public_id) <> LOWER(es_c.public_id) THEN 1 ELSE 0 END) AS es_public_id_mismatch,
    SUM(CASE WHEN fa_c.id IS NOT NULL AND LOWER(t.fa_public_id) <> LOWER(fa_c.public_id) THEN 1 ELSE 0 END) AS fa_public_id_mismatch,
    SUM(CASE WHEN es_c.id IS NOT NULL AND es_c.language_code <> 'es' THEN 1 ELSE 0 END) AS es_wrong_language,
    SUM(CASE WHEN fa_c.id IS NOT NULL AND fa_c.language_code <> 'fa' THEN 1 ELSE 0 END) AS fa_wrong_language,
    SUM(CASE WHEN (es_c.id IS NOT NULL AND COALESCE(es_c.owner_user_id, 0) <> t.owner_scope_key)
               OR (fa_c.id IS NOT NULL AND COALESCE(fa_c.owner_user_id, 0) <> t.owner_scope_key) THEN 1 ELSE 0 END) AS owner_scope_mismatch
FROM translations t
LEFT JOIN concepts es_c ON es_c.id = t.es_id
LEFT JOIN concepts fa_c ON fa_c.id = t.fa_id;

SELECT
    t.id AS translation_id,
    t.public_id AS translation_public_id,
    t.owner_scope_key,
    t.es_id,
    es_c.public_id AS real_es_public_id,
    t.es_public_id AS stored_es_public_id,
    es_c.language_code AS real_es_lang,
    t.fa_id,
    fa_c.public_id AS real_fa_public_id,
    t.fa_public_id AS stored_fa_public_id,
    fa_c.language_code AS real_fa_lang,
    t.deleted_at
FROM translations t
LEFT JOIN concepts es_c ON es_c.id = t.es_id
LEFT JOIN concepts fa_c ON fa_c.id = t.fa_id
WHERE es_c.id IS NULL
   OR fa_c.id IS NULL
   OR LOWER(t.es_public_id) <> LOWER(es_c.public_id)
   OR LOWER(t.fa_public_id) <> LOWER(fa_c.public_id)
   OR es_c.language_code <> 'es'
   OR fa_c.language_code <> 'fa'
   OR COALESCE(es_c.owner_user_id, 0) <> t.owner_scope_key
   OR COALESCE(fa_c.owner_user_id, 0) <> t.owner_scope_key
ORDER BY t.id ASC
LIMIT 100;
