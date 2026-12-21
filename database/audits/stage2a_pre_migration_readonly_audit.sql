-- Stage 2A Pre-Migration Read-Only Audit — Revision 3 (MariaDB 10.6+)
-- STRICTLY READ-ONLY: Contains ZERO DDL/DML writes (no INSERT, UPDATE, DELETE, ALTER, DROP, TRUNCATE).
-- Usage on a live backup / replica snapshot (NEVER run directly against production without snapshot/replica):
--   mysql --default-character-set=utf8mb4 -u <user> -p <backup_db_name> < database/audits/stage2a_pre_migration_readonly_audit.sql
--
-- Revision 2 & 3 fixes per independent reviews:
--   1. Counts ONLY valid target concepts (COUNT(DISTINCT fa_from_es.id) / COUNT(DISTINCT es_from_fa.id) after full JOIN checks),
--      never raw COUNT(DISTINCT tr.fa_id) which could include deleted/inactive/unpublished/wrong-lang/wrong-owner rows.
--   2. Enforces ownership scope matching (global NULL->0 or same user_id), active=1, deleted_at IS NULL,
--      status='published', exact language_code ('es' or 'fa'), AND valid target_language ('fa' for NORMAL, 'es' for REVERSE)
--      across Sections 2, 3, 4, and 5.
--   3. Removes hardcoded valid_fa_count = 1 and OR bypass in Section 5; validates ES->FA and FA->ES links independently
--      via eligible_reverse_cards CTE before counting N-to-1 groups, and reports future_due_rows_preserved.
--   4. Evaluates N-to-1 collision groups under the approved CONFIRMATION_REVIEW policy (preserving legacy rows
--      and reporting confirmation workload + history completeness, alongside read-only stage-spread diagnostics).

SET SESSION TRANSACTION READ ONLY;

-- ============================================================================
-- 1. Inventory Summary: Global & Personal Active Entities vs Legacy & 022 Rows
-- ============================================================================
SELECT 'inventory_summary' AS section,
       (SELECT COUNT(*) FROM concepts WHERE deleted_at IS NULL AND active = 1 AND status = 'published' AND language_code = 'es' AND owner_user_id IS NULL) AS global_active_es_concepts,
       (SELECT COUNT(*) FROM concepts WHERE deleted_at IS NULL AND active = 1 AND status = 'published' AND language_code = 'fa' AND owner_user_id IS NULL) AS global_active_fa_concepts,
       (SELECT COUNT(*) FROM concepts WHERE deleted_at IS NULL AND active = 1 AND language_code = 'es' AND owner_user_id IS NOT NULL) AS personal_active_es_concepts,
       (SELECT COUNT(*) FROM concepts WHERE deleted_at IS NULL AND active = 1 AND language_code = 'fa' AND owner_user_id IS NOT NULL) AS personal_active_fa_concepts,
       (SELECT COUNT(*)
        FROM translations tr
        INNER JOIN concepts es ON es.id = tr.es_id
        INNER JOIN concepts fa ON fa.id = tr.fa_id
        WHERE tr.deleted_at IS NULL
          AND es.owner_scope_key = tr.owner_scope_key
          AND fa.owner_scope_key = tr.owner_scope_key
          AND es.language_code = 'es' AND es.active = 1 AND es.deleted_at IS NULL AND es.status = 'published'
          AND fa.language_code = 'fa' AND fa.active = 1 AND fa.deleted_at IS NULL AND fa.status = 'published') AS valid_active_translation_links,
       (SELECT COUNT(*)
        FROM translations tr
        LEFT JOIN concepts es ON es.id = tr.es_id
        LEFT JOIN concepts fa ON fa.id = tr.fa_id
        WHERE tr.deleted_at IS NULL
          AND (
              es.id IS NULL OR fa.id IS NULL
              OR es.owner_scope_key <> tr.owner_scope_key
              OR fa.owner_scope_key <> tr.owner_scope_key
              OR es.language_code <> 'es' OR es.active <> 1 OR es.deleted_at IS NOT NULL OR es.status <> 'published'
              OR fa.language_code <> 'fa' OR fa.active <> 1 OR fa.deleted_at IS NOT NULL OR fa.status <> 'published'
          )) AS invalid_or_orphan_translation_links,
       (SELECT COUNT(*) FROM user_learning_states WHERE deleted_at IS NULL) AS total_legacy_learning_states,
       (SELECT COUNT(*) FROM user_difficulty_states WHERE deleted_at IS NULL) AS total_legacy_difficulty_states,
       (SELECT COUNT(*) FROM user_card_state WHERE deleted_at IS NULL) AS total_022_card_states,
       (SELECT COUNT(*) FROM user_review_history) AS total_review_history_rows;

-- ============================================================================
-- 2. Per-User & Per-Direction Baseline Breakdown
--    Separately flags REVERSE rows already keyed by a valid FA concept vs ES concept
--    and flags ownership/status/deleted/language anomalies.
-- ============================================================================
SELECT 'user_direction_baseline' AS section,
       ucs.user_id,
       ucs.direction,
       ucs.target_language,
       COALESCE(c.language_code, 'MISSING') AS stored_concept_language,
       CASE
           WHEN c.id IS NULL THEN 'MISSING_CONCEPT'
           WHEN c.deleted_at IS NOT NULL OR c.active <> 1 OR c.status <> 'published' THEN 'INACTIVE_OR_UNPUBLISHED'
           WHEN c.owner_user_id IS NOT NULL AND c.owner_user_id <> ucs.user_id THEN 'WRONG_OWNER_SCOPE'
           WHEN ucs.direction = 'NORMAL' AND ucs.target_language <> 'fa' THEN 'INVALID_TARGET_LANGUAGE'
           WHEN ucs.direction = 'REVERSE' AND ucs.target_language <> 'es' THEN 'INVALID_TARGET_LANGUAGE'
           WHEN ucs.direction = 'NORMAL' AND c.language_code = 'es' THEN 'VALID_ES_KEYED_NORMAL'
           WHEN ucs.direction = 'REVERSE' AND c.language_code = 'fa' THEN 'ALREADY_FA_KEYED_REVERSE'
           WHEN ucs.direction = 'REVERSE' AND c.language_code = 'es' THEN 'LEGACY_ES_KEYED_REVERSE'
           ELSE 'INVALID_DIRECTION_LANGUAGE_PAIR'
       END AS row_key_kind,
       COUNT(*) AS card_state_rows,
       SUM(CASE WHEN ucs.stage = 'LEARNED' THEN 1 ELSE 0 END) AS learned_rows,
       SUM(CASE WHEN ucs.stage = 'MONTHLY' THEN 1 ELSE 0 END) AS monthly_rows,
       SUM(CASE WHEN ucs.stage = 'WEEKLY' THEN 1 ELSE 0 END) AS weekly_rows,
       SUM(CASE WHEN ucs.stage = 'DAILY' THEN 1 ELSE 0 END) AS daily_rows
FROM user_card_state ucs
LEFT JOIN concepts c ON c.id = ucs.concept_id
WHERE ucs.deleted_at IS NULL
GROUP BY ucs.user_id, ucs.direction, ucs.target_language, COALESCE(c.language_code, 'MISSING'), row_key_kind
ORDER BY ucs.user_id, ucs.direction, row_key_kind;

-- ============================================================================
-- 3. Cardinality (1-to-1, N-to-1, 1-to-N, 0-target) & 4 Reconciliation Classes
--    Per User & Direction — strictly validating target activity, status, ownership, language.
-- ============================================================================
WITH card_base AS (
    SELECT
        ucs.id AS ucs_id,
        ucs.user_id,
        ucs.concept_id,
        ucs.direction,
        ucs.target_language,
        ucs.stage,
        ucs.next_review_day,
        c.id AS src_exists_id,
        c.owner_user_id AS src_owner_user_id,
        c.owner_scope_key AS src_scope_key,
        c.language_code AS src_lang,
        c.active AS src_active,
        c.status AS src_status,
        c.deleted_at AS src_deleted_at,
        CASE
            WHEN (ucs.direction = 'NORMAL' AND ucs.target_language = 'fa')
              OR (ucs.direction = 'REVERSE' AND ucs.target_language = 'es')
            THEN 1 ELSE 0
        END AS target_lang_is_valid,
        CASE
            WHEN c.id IS NOT NULL
             AND c.deleted_at IS NULL
             AND c.active = 1
             AND c.status = 'published'
             AND (c.owner_user_id IS NULL OR c.owner_user_id = ucs.user_id)
            THEN 1 ELSE 0
        END AS src_is_valid
    FROM user_card_state ucs
    LEFT JOIN concepts c ON c.id = ucs.concept_id
    WHERE ucs.deleted_at IS NULL
),
card_links AS (
    SELECT
        cb.*,
        -- Count ALL raw non-deleted translation rows referencing this source (independent of target_language validity)
        COUNT(DISTINCT CASE
            WHEN cb.direction = 'NORMAL' AND cb.src_lang = 'es' AND tr_es.id IS NOT NULL THEN tr_es.fa_id
            WHEN cb.direction = 'REVERSE' AND cb.src_lang = 'es' AND tr_es.id IS NOT NULL THEN tr_es.fa_id
            WHEN cb.direction = 'REVERSE' AND cb.src_lang = 'fa' AND tr_fa.id IS NOT NULL THEN tr_fa.es_id
            ELSE NULL
        END) AS raw_tr_target_count,
        -- Count structurally valid target concepts (active, published, same-scope, right-language),
        -- INDEPENDENT of card target_language validity so rows_with_filtered_invalid_links never conflates both errors
        COUNT(DISTINCT CASE
            WHEN cb.direction = 'NORMAL' AND cb.src_lang = 'es' AND fa_from_es.id IS NOT NULL THEN fa_from_es.id
            WHEN cb.direction = 'REVERSE' AND cb.src_lang = 'es' AND fa_from_es.id IS NOT NULL THEN fa_from_es.id
            WHEN cb.direction = 'REVERSE' AND cb.src_lang = 'fa' AND es_from_fa.id IS NOT NULL THEN es_from_fa.id
            ELSE NULL
        END) AS structurally_valid_target_count,
        -- Count ONLY valid, active, published, same-scope, right-language target concepts with matching target_language
        COUNT(DISTINCT CASE
            WHEN cb.target_lang_is_valid = 1 AND cb.direction = 'NORMAL' AND cb.src_lang = 'es' AND fa_from_es.id IS NOT NULL THEN fa_from_es.id
            WHEN cb.target_lang_is_valid = 1 AND cb.direction = 'REVERSE' AND cb.src_lang = 'es' AND fa_from_es.id IS NOT NULL THEN fa_from_es.id
            WHEN cb.target_lang_is_valid = 1 AND cb.direction = 'REVERSE' AND cb.src_lang = 'fa' AND es_from_fa.id IS NOT NULL THEN es_from_fa.id
            ELSE NULL
        END) AS valid_target_count,
        -- Deterministic single target FA id ONLY for legacy ES-keyed REVERSE with valid target_language & 1 valid FA target
        MIN(CASE
            WHEN cb.target_lang_is_valid = 1 AND cb.direction = 'REVERSE' AND cb.src_lang = 'es' AND fa_from_es.id IS NOT NULL THEN fa_from_es.id
            ELSE NULL
        END) AS first_valid_fa_id,
        SUM(CASE
            WHEN cb.target_lang_is_valid = 1 AND cb.direction = 'REVERSE' AND cb.src_lang = 'es' AND fa_from_es.id IS NOT NULL
             AND (fa_from_es.full_text LIKE '%،%' OR fa_from_es.full_text LIKE '%,%' OR fa_from_es.full_text LIKE '%/%' OR fa_from_es.full_text LIKE '%؛%' OR fa_from_es.full_text LIKE '%;%')
            THEN 1 ELSE 0
        END) AS compound_valid_fa_links
    FROM card_base cb
    -- Links when source concept is ES (NORMAL or legacy ES-keyed REVERSE)
    LEFT JOIN translations tr_es
      ON cb.src_is_valid = 1
     AND cb.src_lang = 'es'
     AND tr_es.es_id = cb.concept_id
     AND tr_es.owner_scope_key = cb.src_scope_key
     AND tr_es.deleted_at IS NULL
    LEFT JOIN concepts fa_from_es
      ON fa_from_es.id = tr_es.fa_id
     AND fa_from_es.owner_scope_key = tr_es.owner_scope_key
     AND fa_from_es.language_code = 'fa'
     AND fa_from_es.active = 1
     AND fa_from_es.status = 'published'
     AND fa_from_es.deleted_at IS NULL
    -- Links when source concept is ALREADY FA (already-FA-keyed REVERSE)
    LEFT JOIN translations tr_fa
      ON cb.src_is_valid = 1
     AND cb.direction = 'REVERSE'
     AND cb.src_lang = 'fa'
     AND tr_fa.fa_id = cb.concept_id
     AND tr_fa.owner_scope_key = cb.src_scope_key
     AND tr_fa.deleted_at IS NULL
    LEFT JOIN concepts es_from_fa
      ON es_from_fa.id = tr_fa.es_id
     AND es_from_fa.owner_scope_key = tr_fa.owner_scope_key
     AND es_from_fa.language_code = 'es'
     AND es_from_fa.active = 1
     AND es_from_fa.status = 'published'
     AND es_from_fa.deleted_at IS NULL
    GROUP BY cb.ucs_id, cb.user_id, cb.concept_id, cb.direction, cb.target_language,
             cb.stage, cb.next_review_day, cb.src_exists_id, cb.src_owner_user_id,
             cb.src_scope_key, cb.src_lang, cb.src_active, cb.src_status, cb.src_deleted_at,
             cb.target_lang_is_valid, cb.src_is_valid
),
-- Compute resolved prompt_entry_id (FA id) for ALL valid REVERSE rows with target_language = 'es'
reverse_prompt_candidates AS (
    SELECT
        ucs_id,
        user_id,
        CASE
            WHEN target_lang_is_valid = 1 AND src_is_valid = 1 AND src_lang = 'fa' AND valid_target_count >= 1 THEN concept_id
            WHEN target_lang_is_valid = 1 AND src_is_valid = 1 AND src_lang = 'es' AND valid_target_count = 1 THEN first_valid_fa_id
            ELSE NULL
        END AS resolved_fa_id
    FROM card_links
    WHERE direction = 'REVERSE'
),
reverse_fan_in AS (
    SELECT user_id, resolved_fa_id, COUNT(*) AS rows_sharing_fa_prompt
    FROM reverse_prompt_candidates
    WHERE resolved_fa_id IS NOT NULL
    GROUP BY user_id, resolved_fa_id
),
history_stats AS (
    SELECT
        h.user_id,
        h.concept_id,
        h.direction,
        COUNT(*) AS history_rows,
        COUNT(DISTINCT h.review_attempt_id) AS unique_attempt_ids
    FROM user_review_history h
    GROUP BY h.user_id, h.concept_id, h.direction
),
classified AS (
    SELECT
        cl.*,
        rpc.resolved_fa_id,
        COALESCE(rfi.rows_sharing_fa_prompt, 0) AS rows_sharing_fa_prompt,
        COALESCE(hs.history_rows, 0) AS history_rows,
        CASE WHEN cl.raw_tr_target_count > cl.structurally_valid_target_count THEN 1 ELSE 0 END AS had_invalid_tr_targets,
        CASE
            WHEN cl.src_is_valid = 0 OR cl.target_lang_is_valid = 0 THEN 'ZERO_TARGET'
            WHEN cl.direction = 'NORMAL' AND cl.src_lang <> 'es' THEN 'ZERO_TARGET'
            WHEN cl.direction = 'NORMAL' AND cl.valid_target_count = 0 THEN 'ZERO_TARGET'
            WHEN cl.direction = 'NORMAL' AND cl.valid_target_count >= 1 THEN 'ONE_TO_ONE'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'fa' AND cl.valid_target_count = 0 THEN 'ZERO_TARGET'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'fa' AND COALESCE(rfi.rows_sharing_fa_prompt, 1) > 1 THEN 'N_TO_ONE'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'fa' AND cl.valid_target_count >= 1 THEN 'ONE_TO_ONE'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'es' AND cl.valid_target_count = 0 THEN 'ZERO_TARGET'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'es' AND cl.valid_target_count = 1 AND COALESCE(rfi.rows_sharing_fa_prompt, 1) = 1 THEN 'ONE_TO_ONE'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'es' AND cl.valid_target_count = 1 AND COALESCE(rfi.rows_sharing_fa_prompt, 1) > 1 THEN 'N_TO_ONE'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'es' AND cl.valid_target_count > 1 THEN 'ONE_TO_N'
            ELSE 'ZERO_TARGET'
        END AS cardinality_kind,
        CASE
            WHEN cl.src_is_valid = 0 OR cl.target_lang_is_valid = 0 THEN 'UNRESOLVED'
            WHEN cl.direction = 'NORMAL' AND cl.src_lang = 'es' AND cl.valid_target_count >= 1 AND cl.target_language = 'fa' THEN 'MAPPED_EXACT'
            WHEN cl.direction = 'NORMAL' THEN 'UNRESOLVED'
            WHEN cl.direction = 'REVERSE' AND cl.target_language <> 'es' THEN 'UNRESOLVED'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'fa' AND cl.valid_target_count = 0 THEN 'UNRESOLVED'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'fa' AND COALESCE(rfi.rows_sharing_fa_prompt, 1) = 1 THEN 'MAPPED_EXACT'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'fa' AND COALESCE(rfi.rows_sharing_fa_prompt, 1) > 1 THEN 'MAPPED_CONSERVATIVE'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'es' AND cl.valid_target_count = 0 THEN 'UNRESOLVED'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'es' AND cl.valid_target_count = 1 AND cl.compound_valid_fa_links > 0 THEN 'AMBIGUOUS_COMPOUND'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'es' AND cl.valid_target_count = 1 AND COALESCE(rfi.rows_sharing_fa_prompt, 1) = 1 THEN 'MAPPED_EXACT'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'es' AND cl.valid_target_count = 1 AND COALESCE(rfi.rows_sharing_fa_prompt, 1) > 1 THEN 'MAPPED_CONSERVATIVE'
            WHEN cl.direction = 'REVERSE' AND cl.src_lang = 'es' AND cl.valid_target_count > 1 THEN 'AMBIGUOUS_COMPOUND'
            ELSE 'UNRESOLVED'
        END AS reconciliation_class
    FROM card_links cl
    LEFT JOIN reverse_prompt_candidates rpc ON rpc.ucs_id = cl.ucs_id
    LEFT JOIN reverse_fan_in rfi ON rfi.user_id = cl.user_id AND rfi.resolved_fa_id = rpc.resolved_fa_id
    LEFT JOIN history_stats hs ON hs.user_id = cl.user_id AND hs.concept_id = cl.concept_id AND hs.direction = cl.direction
)
SELECT 'reconciliation_and_cardinality_by_user_dir' AS section,
       user_id,
       direction,
       COUNT(*) AS total_input_rows,
       SUM(CASE WHEN target_lang_is_valid = 0 THEN 1 ELSE 0 END) AS invalid_target_language_rows,
       SUM(CASE WHEN direction = 'REVERSE' AND src_is_valid = 1 AND target_lang_is_valid = 1 AND src_lang = 'fa' THEN 1 ELSE 0 END) AS already_fa_keyed_reverse_rows,
       SUM(CASE WHEN had_invalid_tr_targets = 1 THEN 1 ELSE 0 END) AS rows_with_filtered_invalid_links,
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
-- 4. Duplicate History Attempts & Valid REVERSE Target Collisions
--    Includes both legacy ES-keyed REVERSE and already-FA-keyed REVERSE sharing the same FA prompt.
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

WITH reverse_valid_targets AS (
    SELECT
        ucs.id AS ucs_id,
        ucs.user_id,
        ucs.concept_id,
        c.language_code AS src_lang,
        CASE WHEN c.language_code = 'fa' THEN c.id ELSE fa.id END AS target_fa_id,
        CASE WHEN c.language_code = 'fa' THEN c.full_text ELSE fa.full_text END AS target_fa_text,
        ucs.stage,
        ucs.next_review_day
    FROM user_card_state ucs
    INNER JOIN concepts c
      ON c.id = ucs.concept_id
     AND c.deleted_at IS NULL AND c.active = 1 AND c.status = 'published'
     AND (c.owner_user_id IS NULL OR c.owner_user_id = ucs.user_id)
    LEFT JOIN translations tr
      ON c.language_code = 'es'
     AND tr.es_id = c.id
     AND tr.owner_scope_key = c.owner_scope_key
     AND tr.deleted_at IS NULL
    LEFT JOIN concepts fa
      ON fa.id = tr.fa_id
     AND fa.owner_scope_key = tr.owner_scope_key
     AND fa.language_code = 'fa'
     AND fa.active = 1 AND fa.status = 'published' AND fa.deleted_at IS NULL
    WHERE ucs.deleted_at IS NULL
      AND ucs.direction = 'REVERSE'
      AND ucs.target_language = 'es'
      AND (
          (c.language_code = 'fa' AND EXISTS (
              SELECT 1 FROM translations tr2
              INNER JOIN concepts es2 ON es2.id = tr2.es_id
              WHERE tr2.fa_id = c.id
                AND tr2.owner_scope_key = c.owner_scope_key
                AND tr2.deleted_at IS NULL
                AND es2.owner_scope_key = tr2.owner_scope_key
                AND es2.language_code = 'es' AND es2.active = 1 AND es2.status = 'published' AND es2.deleted_at IS NULL
          ))
          OR (c.language_code = 'es' AND fa.id IS NOT NULL)
      )
)
SELECT 'reverse_target_collisions_by_user' AS section,
       user_id,
       'REVERSE' AS direction,
       target_fa_id,
       target_fa_text,
       COUNT(DISTINCT ucs_id) AS colliding_card_rows,
       SUM(CASE WHEN src_lang = 'fa' THEN 1 ELSE 0 END) AS already_fa_keyed_in_group,
       SUM(CASE WHEN src_lang = 'es' THEN 1 ELSE 0 END) AS legacy_es_keyed_in_group,
       GROUP_CONCAT(stage ORDER BY FIELD(stage, 'DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED')) AS legacy_stages,
       MIN(FIELD(stage, 'DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED')) AS min_stage_rank,
       MAX(FIELD(stage, 'DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED')) AS max_stage_rank,
       MIN(next_review_day) AS earliest_due_day,
       MAX(next_review_day) AS latest_due_day
FROM reverse_valid_targets
GROUP BY user_id, target_fa_id, target_fa_text
HAVING COUNT(DISTINCT ucs_id) > 1
ORDER BY user_id, colliding_card_rows DESC;

-- ============================================================================
-- 5. Read-Only Confirmation-Review Workload & Stage-Spread Diagnostics
--    (No automatic permanent downgrade; reports workload for approved CONFIRMATION_REVIEW policy.)
-- ============================================================================
WITH card_links_single_fa AS (
    SELECT
        ucs.id AS ucs_id,
        ucs.user_id,
        ucs.concept_id,
        ucs.target_language,
        ucs.stage,
        FIELD(ucs.stage, 'DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED') AS stage_rank,
        ucs.next_review_day,
        ucs.total_reviews,
        c.language_code AS src_lang,
        CASE
            WHEN c.language_code = 'fa' THEN c.id
            WHEN c.language_code = 'es' THEN MIN(fa.id)
            ELSE NULL
        END AS resolved_fa_id,
        -- Independent per-language validity checks (never hardcode valid_fa_count = 1 for FA rows)
        CASE WHEN c.language_code = 'es' THEN COUNT(DISTINCT fa.id) ELSE 0 END AS valid_es_to_fa_count,
        CASE WHEN c.language_code = 'fa' AND EXISTS (
            SELECT 1 FROM translations tr2
            INNER JOIN concepts es2 ON es2.id = tr2.es_id
            WHERE tr2.fa_id = c.id
              AND tr2.owner_scope_key = c.owner_scope_key
              AND tr2.deleted_at IS NULL
              AND es2.owner_scope_key = tr2.owner_scope_key
              AND es2.language_code = 'es' AND es2.active = 1 AND es2.status = 'published' AND es2.deleted_at IS NULL
        ) THEN 1 ELSE 0 END AS fa_has_valid_es
    FROM user_card_state ucs
    INNER JOIN concepts c
      ON c.id = ucs.concept_id
     AND c.deleted_at IS NULL AND c.active = 1 AND c.status = 'published'
     AND (c.owner_user_id IS NULL OR c.owner_user_id = ucs.user_id)
    LEFT JOIN translations tr
      ON c.language_code = 'es' AND tr.es_id = c.id
     AND tr.owner_scope_key = c.owner_scope_key AND tr.deleted_at IS NULL
    LEFT JOIN concepts fa
      ON fa.id = tr.fa_id
     AND fa.owner_scope_key = tr.owner_scope_key
     AND fa.language_code = 'fa' AND fa.active = 1 AND fa.status = 'published' AND fa.deleted_at IS NULL
    WHERE ucs.deleted_at IS NULL
      AND ucs.direction = 'REVERSE'
      AND ucs.target_language = 'es'
    GROUP BY ucs.id, ucs.user_id, ucs.concept_id, ucs.target_language, ucs.stage, ucs.next_review_day, ucs.total_reviews, c.language_code, c.id, c.owner_scope_key
),
eligible_reverse_cards AS (
    SELECT *
    FROM card_links_single_fa
    WHERE resolved_fa_id IS NOT NULL
      AND target_language = 'es'
      AND (
          (src_lang = 'es' AND valid_es_to_fa_count = 1)
          OR (src_lang = 'fa' AND fa_has_valid_es = 1)
      )
),
n_to_1_groups AS (
    SELECT
        user_id,
        resolved_fa_id,
        COUNT(*) AS group_size,
        MIN(stage_rank) AS min_stage_rank,
        MAX(stage_rank) AS max_stage_rank,
        MIN(next_review_day) AS earliest_due_day,
        MAX(next_review_day) AS latest_due_day
    FROM eligible_reverse_cards
    GROUP BY user_id, resolved_fa_id
    HAVING COUNT(*) > 1
)
SELECT 'n_to_1_confirmation_review_workload_by_user' AS section,
       cl.user_id,
       'REVERSE' AS direction,
       COUNT(DISTINCT ng.resolved_fa_id) AS n_to_1_fa_targets,
       COUNT(*) AS affected_source_rows,
       SUM(CASE WHEN ng.min_stage_rank < ng.max_stage_rank THEN 1 ELSE 0 END) AS rows_with_divergent_legacy_stages,
       SUM(CASE WHEN cl.stage = 'LEARNED' AND ng.min_stage_rank < 4 THEN 1 ELSE 0 END) AS learned_rows_protected_from_auto_downgrade,
       SUM(CASE WHEN cl.next_review_day IS NOT NULL AND ng.earliest_due_day IS NOT NULL AND cl.next_review_day > ng.earliest_due_day THEN 1 ELSE 0 END) AS rows_with_earlier_peer_due_day,
       SUM(CASE WHEN cl.next_review_day IS NOT NULL AND cl.next_review_day > DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%d') THEN 1 ELSE 0 END) AS future_due_rows_preserved
FROM eligible_reverse_cards cl
JOIN n_to_1_groups ng ON ng.user_id = cl.user_id AND ng.resolved_fa_id = cl.resolved_fa_id
GROUP BY cl.user_id
ORDER BY cl.user_id;
