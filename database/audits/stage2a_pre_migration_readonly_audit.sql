-- Stage 2A Pre-Migration Read-Only Audit (MariaDB 10.6+)
-- STRICTLY READ-ONLY: Contains ZERO DDL/DML writes (no INSERT, UPDATE, DELETE, ALTER, DROP, TRUNCATE).
-- Usage on live backup / replica snapshot:
--   mysql --default-character-set=utf8mb4 -u <user> -p <db_name> < database/audits/stage2a_pre_migration_readonly_audit.sql

SET SESSION TRANSACTION READ ONLY;

-- ============================================================================
-- 1. Inventory Check: Legacy States vs 022 user_card_state & Bilingual Catalog
-- ============================================================================
SELECT 'inventory_summary' AS section,
       (SELECT COUNT(*) FROM concepts WHERE deleted_at IS NULL AND active = 1 AND language_code = 'es') AS active_es_concepts,
       (SELECT COUNT(*) FROM concepts WHERE deleted_at IS NULL AND active = 1 AND language_code = 'fa') AS active_fa_concepts,
       (SELECT COUNT(*) FROM translations WHERE deleted_at IS NULL) AS active_translation_links,
       (SELECT COUNT(*) FROM user_learning_states WHERE deleted_at IS NULL) AS total_legacy_learning_states,
       (SELECT COUNT(*) FROM user_difficulty_states WHERE deleted_at IS NULL) AS total_legacy_difficulty_states,
       (SELECT COUNT(*) FROM user_card_state WHERE deleted_at IS NULL) AS total_022_card_states,
       (SELECT COUNT(*) FROM user_review_history) AS total_review_history_rows;

-- ============================================================================
-- 2. Per-User & Per-Direction Baseline Breakdown + Concept Language Check
-- ============================================================================
SELECT 'user_direction_baseline' AS section,
       ucs.user_id,
       ucs.direction,
       ucs.target_language,
       COALESCE(c.language_code, 'MISSING') AS stored_concept_language,
       COUNT(*) AS card_state_rows,
       SUM(CASE WHEN ucs.stage = 'LEARNED' THEN 1 ELSE 0 END) AS learned_rows,
       SUM(CASE WHEN ucs.stage = 'MONTHLY' THEN 1 ELSE 0 END) AS monthly_rows,
       SUM(CASE WHEN ucs.stage = 'WEEKLY' THEN 1 ELSE 0 END) AS weekly_rows,
       SUM(CASE WHEN ucs.stage = 'DAILY' THEN 1 ELSE 0 END) AS daily_rows
FROM user_card_state ucs
LEFT JOIN concepts c ON c.id = ucs.concept_id
WHERE ucs.deleted_at IS NULL
GROUP BY ucs.user_id, ucs.direction, ucs.target_language, COALESCE(c.language_code, 'MISSING')
ORDER BY ucs.user_id, ucs.direction;

-- ============================================================================
-- 3. Cardinality Breakdown per User & Direction (1-to-1, N-to-1, 1-to-N, 0-target)
--    PLUS 4 Reconciliation Classes: MAPPED_EXACT, MAPPED_CONSERVATIVE,
--    AMBIGUOUS_COMPOUND, UNRESOLVED
-- ============================================================================
WITH card_links AS (
    SELECT
        ucs.id AS ucs_id,
        ucs.user_id,
        ucs.concept_id,
        ucs.concept_public_id,
        ucs.direction,
        ucs.target_language,
        ucs.stage,
        ucs.next_review_day,
        ucs.last_reviewed_day,
        c.language_code AS stored_concept_lang,
        c.active AS concept_active,
        c.deleted_at AS concept_deleted_at,
        COUNT(DISTINCT tr.fa_id) AS linked_fa_count,
        MIN(tr.fa_id) AS first_fa_id,
        SUM(CASE WHEN fa.full_text LIKE '%،%' OR fa.full_text LIKE '%,%' OR fa.full_text LIKE '%/%' OR fa.full_text LIKE '%؛%' OR fa.full_text LIKE '%;%' THEN 1 ELSE 0 END) AS compound_fa_links
    FROM user_card_state ucs
    LEFT JOIN concepts c ON c.id = ucs.concept_id
    LEFT JOIN translations tr
      ON ucs.direction = 'REVERSE'
     AND tr.es_id = ucs.concept_id
     AND tr.deleted_at IS NULL
    LEFT JOIN concepts fa ON fa.id = tr.fa_id AND fa.deleted_at IS NULL AND fa.active = 1
    WHERE ucs.deleted_at IS NULL
    GROUP BY ucs.id, ucs.user_id, ucs.concept_id, ucs.concept_public_id,
             ucs.direction, ucs.target_language, ucs.stage, ucs.next_review_day,
             ucs.last_reviewed_day, c.language_code, c.active, c.deleted_at
),
reverse_fan_in AS (
    SELECT user_id, first_fa_id AS fa_id, COUNT(*) AS es_sources_per_fa
    FROM card_links
    WHERE direction = 'REVERSE' AND linked_fa_count = 1
    GROUP BY user_id, first_fa_id
),
history_witness AS (
    SELECT
        h.user_id,
        h.concept_id,
        h.direction,
        COUNT(*) AS history_rows,
        COUNT(DISTINCT h.review_attempt_id) AS unique_attempt_ids,
        SUM(CASE WHEN h.options_json IS NOT NULL AND h.selected_index IS NOT NULL THEN 1 ELSE 0 END) AS rows_with_options,
        MIN(h.reviewed_at) AS min_reviewed_at,
        MAX(h.reviewed_at) AS max_reviewed_at
    FROM user_review_history h
    GROUP BY h.user_id, h.concept_id, h.direction
),
classified AS (
    SELECT
        cl.*,
        COALESCE(hw.history_rows, 0) AS history_rows,
        COALESCE(hw.unique_attempt_ids, 0) AS unique_attempt_ids,
        COALESCE(hw.rows_with_options, 0) AS rows_with_options,
        COALESCE(rfi.es_sources_per_fa, 0) AS es_sources_per_fa,
        CASE
            WHEN cl.stored_concept_lang IS NULL OR cl.concept_deleted_at IS NOT NULL OR cl.concept_active = 0 THEN 'ZERO_TARGET'
            WHEN cl.direction = 'NORMAL' AND cl.stored_concept_lang = 'es' THEN 'ONE_TO_ONE'
            WHEN cl.direction = 'REVERSE' AND cl.linked_fa_count = 0 THEN 'ZERO_TARGET'
            WHEN cl.direction = 'REVERSE' AND cl.linked_fa_count = 1 AND COALESCE(rfi.es_sources_per_fa, 1) = 1 THEN 'ONE_TO_ONE'
            WHEN cl.direction = 'REVERSE' AND cl.linked_fa_count = 1 AND COALESCE(rfi.es_sources_per_fa, 1) > 1 THEN 'N_TO_ONE'
            WHEN cl.direction = 'REVERSE' AND cl.linked_fa_count > 1 THEN 'ONE_TO_N'
            ELSE 'ZERO_TARGET'
        END AS cardinality_kind,
        CASE
            WHEN cl.stored_concept_lang IS NULL OR cl.concept_deleted_at IS NOT NULL OR cl.concept_active = 0 THEN 'UNRESOLVED'
            WHEN cl.direction = 'NORMAL' AND cl.stored_concept_lang = 'es' THEN 'MAPPED_EXACT'
            WHEN cl.direction = 'REVERSE' AND cl.linked_fa_count = 0 THEN 'UNRESOLVED'
            WHEN cl.direction = 'REVERSE' AND cl.linked_fa_count = 1 AND cl.compound_fa_links > 0 THEN 'AMBIGUOUS_COMPOUND'
            WHEN cl.direction = 'REVERSE' AND cl.linked_fa_count = 1 AND COALESCE(rfi.es_sources_per_fa, 1) = 1 THEN 'MAPPED_EXACT'
            WHEN cl.direction = 'REVERSE' AND cl.linked_fa_count = 1 AND COALESCE(rfi.es_sources_per_fa, 1) > 1 THEN 'MAPPED_CONSERVATIVE'
            WHEN cl.direction = 'REVERSE' AND cl.linked_fa_count > 1 THEN 'AMBIGUOUS_COMPOUND'
            ELSE 'UNRESOLVED'
        END AS reconciliation_class
    FROM card_links cl
    LEFT JOIN reverse_fan_in rfi ON rfi.user_id = cl.user_id AND rfi.fa_id = cl.first_fa_id AND cl.linked_fa_count = 1
    LEFT JOIN history_witness hw ON hw.user_id = cl.user_id AND hw.concept_id = cl.concept_id AND hw.direction = cl.direction
)
SELECT 'reconciliation_and_cardinality_by_user_dir' AS section,
       user_id,
       direction,
       COUNT(*) AS total_input_rows,
       SUM(CASE WHEN cardinality_kind = 'ONE_TO_ONE' THEN 1 ELSE 0 END) AS count_1_to_1,
       SUM(CASE WHEN cardinality_kind = 'N_TO_ONE' THEN 1 ELSE 0 END) AS count_n_to_1,
       SUM(CASE WHEN cardinality_kind = 'ONE_TO_N' THEN 1 ELSE 0 END) AS count_1_to_n,
       SUM(CASE WHEN cardinality_kind = 'ZERO_TARGET' THEN 1 ELSE 0 END) AS count_no_target,
       SUM(CASE WHEN reconciliation_class = 'MAPPED_EXACT' THEN 1 ELSE 0 END) AS mapped_exact,
       SUM(CASE WHEN reconciliation_class = 'MAPPED_CONSERVATIVE' THEN 1 ELSE 0 END) AS mapped_conservative,
       SUM(CASE WHEN reconciliation_class = 'AMBIGUOUS_COMPOUND' THEN 1 ELSE 0 END) AS ambiguous_compound,
       SUM(CASE WHEN reconciliation_class = 'UNRESOLVED' THEN 1 ELSE 0 END) AS unresolved,
       SUM(CASE WHEN history_rows = 0 THEN 1 ELSE 0 END) AS cards_missing_history
FROM classified
GROUP BY user_id, direction
ORDER BY user_id, direction;

-- ============================================================================
-- 4. Duplicate & Anomaly Audit per User and Direction (History & Card State)
-- ============================================================================
SELECT 'history_duplicates_by_user_dir' AS section,
       user_id,
       direction,
       COUNT(*) AS total_attempts,
       COUNT(DISTINCT review_attempt_id) AS distinct_attempt_ids,
       COUNT(*) - COUNT(DISTINCT review_attempt_id) AS duplicate_attempt_id_rows,
       COUNT(*) - COUNT(DISTINCT CONCAT(concept_id, ':', reviewed_at, ':', is_correct)) AS same_timestamp_duplicate_rows
FROM user_review_history
GROUP BY user_id, direction
ORDER BY user_id, direction;

-- Same-FA collisions in legacy 022 REVERSE rows (cards that would share prompt_entry_id)
SELECT 'reverse_target_collisions_by_user' AS section,
       ucs.user_id,
       'REVERSE' AS direction,
       tr.fa_id AS target_fa_id,
       fa.full_text AS target_fa_text,
       COUNT(DISTINCT ucs.concept_id) AS colliding_es_cards,
       GROUP_CONCAT(ucs.stage ORDER BY FIELD(ucs.stage, 'DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED')) AS legacy_stages,
       MIN(FIELD(ucs.stage, 'DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED')) AS min_stage_rank,
       MAX(FIELD(ucs.stage, 'DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED')) AS max_stage_rank,
       MIN(ucs.next_review_day) AS earliest_due_day,
       MAX(ucs.next_review_day) AS latest_due_day
FROM user_card_state ucs
JOIN translations tr ON tr.es_id = ucs.concept_id AND tr.deleted_at IS NULL
JOIN concepts fa ON fa.id = tr.fa_id AND fa.deleted_at IS NULL
WHERE ucs.deleted_at IS NULL
  AND ucs.direction = 'REVERSE'
GROUP BY ucs.user_id, tr.fa_id, fa.full_text
HAVING COUNT(DISTINCT ucs.concept_id) > 1
ORDER BY ucs.user_id, colliding_es_cards DESC;

-- ============================================================================
-- 5. Dry-Run Simulation Metrics: Conservative N-to-1 Leitner Level Drops
--    and Due-Date Shifts (READ-ONLY projection, ZERO updates)
-- ============================================================================
WITH card_links AS (
    SELECT
        ucs.id AS ucs_id,
        ucs.user_id,
        ucs.concept_id,
        ucs.direction,
        ucs.stage,
        FIELD(ucs.stage, 'DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED') AS stage_rank,
        ucs.next_review_day,
        COUNT(DISTINCT tr.fa_id) AS linked_fa_count,
        MIN(tr.fa_id) AS single_fa_id
    FROM user_card_state ucs
    LEFT JOIN translations tr ON ucs.direction = 'REVERSE' AND tr.es_id = ucs.concept_id AND tr.deleted_at IS NULL
    WHERE ucs.deleted_at IS NULL
    GROUP BY ucs.id, ucs.user_id, ucs.concept_id, ucs.direction, ucs.stage, ucs.next_review_day
),
n_to_1_groups AS (
    SELECT
        user_id,
        single_fa_id AS fa_id,
        COUNT(*) AS group_size,
        MIN(stage_rank) AS conservative_stage_rank,
        MAX(stage_rank) AS max_stage_rank,
        MIN(next_review_day) AS conservative_due_day,
        MAX(next_review_day) AS latest_due_day
    FROM card_links
    WHERE direction = 'REVERSE' AND linked_fa_count = 1
    GROUP BY user_id, single_fa_id
    HAVING COUNT(*) > 1
)
SELECT 'conservative_n_to_1_impact_by_user' AS section,
       cl.user_id,
       'REVERSE' AS direction,
       COUNT(DISTINCT ng.fa_id) AS n_to_1_fa_targets,
       COUNT(*) AS affected_es_cards,
       SUM(CASE WHEN cl.stage_rank > ng.conservative_stage_rank THEN 1 ELSE 0 END) AS cards_with_stage_drop,
       SUM(CASE WHEN cl.stage = 'LEARNED' AND ng.conservative_stage_rank < 4 THEN 1 ELSE 0 END) AS learned_cards_downgraded,
       SUM(CASE WHEN cl.next_review_day IS NOT NULL AND ng.conservative_due_day IS NOT NULL AND cl.next_review_day > ng.conservative_due_day THEN 1 ELSE 0 END) AS cards_with_earlier_due_shift,
       COALESCE(SUM(CASE WHEN cl.next_review_day IS NOT NULL AND ng.conservative_due_day IS NOT NULL AND cl.next_review_day > ng.conservative_due_day
                         THEN DATEDIFF(STR_TO_DATE(cl.next_review_day, '%Y-%m-%d'), STR_TO_DATE(ng.conservative_due_day, '%Y-%m-%d'))
                         ELSE 0 END), 0) AS total_due_days_shifted_earlier
FROM card_links cl
JOIN n_to_1_groups ng ON ng.user_id = cl.user_id AND ng.fa_id = cl.single_fa_id
WHERE cl.direction = 'REVERSE' AND cl.linked_fa_count = 1
GROUP BY cl.user_id
ORDER BY cl.user_id;
