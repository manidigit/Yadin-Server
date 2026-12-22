-- Yadin forward-only migration 024: Stage 2B — Language-independent prompt/target key for user_card_state
-- & non-destructive legacy REVERSE reconciliation/confirmation table.
-- Target: MariaDB 10.6+ (InnoDB, utf8mb4_unicode_ci)
-- Safety guarantees:
--   * Strictly separate from migration 023 (7-relations dual-ID fix).
--   * Does NOT modify already-applied migrations 021 or 022.
--   * Does NOT delete or overwrite user_learning_states, user_difficulty_states, or user_card_state rows.
--   * Does NOT duplicate multi-target scores and does NOT auto-downgrade LEARNED stages.
--   * Avoids referencing newly added columns with AFTER or generated columns in the same ALTER TABLE.

-- 1. Add language-independent prompt columns and widen target_language to support any catalog language code.
ALTER TABLE user_card_state
    ADD COLUMN IF NOT EXISTS prompt_entry_id BIGINT UNSIGNED NULL,
    ADD COLUMN IF NOT EXISTS prompt_language VARCHAR(12) NULL,
    ADD COLUMN IF NOT EXISTS confirmation_status ENUM('NONE', 'PENDING_CONFIRMATION', 'CONFIRMED', 'CONFIRMED_ADJUSTED') NOT NULL DEFAULT 'NONE',
    ADD COLUMN IF NOT EXISTS protected_legacy_stage ENUM('DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED') NULL,
    ADD COLUMN IF NOT EXISTS confirmation_due_day CHAR(10) NULL,
    MODIFY COLUMN target_language VARCHAR(12) NOT NULL DEFAULT 'fa';

-- 2. Backfill prompt_entry_id & prompt_language from canonical concepts table (never guessing language from direction).
UPDATE user_card_state u
JOIN concepts c ON c.id = u.concept_id
SET u.prompt_entry_id = COALESCE(u.prompt_entry_id, u.concept_id),
    u.prompt_language = COALESCE(u.prompt_language, c.language_code)
WHERE u.prompt_entry_id IS NULL
   OR u.prompt_language IS NULL;

-- 3. Add canonical unique key (user_id, prompt_entry_id, target_language) and lookup index.
--    Note: legacy uq_user_card_state_key (user_id, concept_id, direction) stays intact for rollback compatibility.
ALTER TABLE user_card_state
    ADD UNIQUE KEY IF NOT EXISTS uq_user_card_state_prompt_target (user_id, prompt_entry_id, target_language),
    ADD KEY IF NOT EXISTS idx_user_card_state_lang_due (user_id, prompt_language, target_language, deleted_at, stage, next_review_day),
    ADD KEY IF NOT EXISTS idx_user_card_state_confirm (user_id, confirmation_status, confirmation_due_day);

-- 4. Non-destructive reconciliation & quarantine ledger for legacy REVERSE rows (keeps 1:1 conservation with input rows).
CREATE TABLE IF NOT EXISTS user_card_state_reconciliation (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    legacy_card_state_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    legacy_concept_id BIGINT UNSIGNED NOT NULL,
    legacy_concept_public_id CHAR(36) NOT NULL,
    direction VARCHAR(16) NOT NULL,
    source_language VARCHAR(12) NOT NULL,
    target_language VARCHAR(12) NOT NULL,
    reconciliation_status ENUM(
        'ALREADY_FA_KEYED',
        'MAPPED_EXACT',
        'MAPPED_CONSERVATIVE',
        'AMBIGUOUS_COMPOUND',
        'UNRESOLVED',
        'INVALID_TARGET_LANGUAGE',
        'CONFIRMATION_REVIEW'
    ) NOT NULL,
    candidate_count INT UNSIGNED NOT NULL DEFAULT 0,
    resolved_prompt_entry_id BIGINT UNSIGNED NULL,
    protected_legacy_stage ENUM('DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED') NULL,
    preserved_due_day CHAR(10) NULL,
    notes VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_ucsr_legacy_row (legacy_card_state_id),
    KEY idx_ucsr_user_status (user_id, reconciliation_status),
    KEY idx_ucsr_resolved_prompt (user_id, resolved_prompt_entry_id),
    CONSTRAINT fk_ucsr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_ucsr_card_state FOREIGN KEY (legacy_card_state_id) REFERENCES user_card_state(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Populate non-destructive reconciliation ledger for all active REVERSE rows in user_card_state.
--    Valid translation links enforce ownership scope, published status, active=1, deleted_at IS NULL, and exact es/fa language.
INSERT IGNORE INTO user_card_state_reconciliation (
    legacy_card_state_id,
    user_id,
    legacy_concept_id,
    legacy_concept_public_id,
    direction,
    source_language,
    target_language,
    reconciliation_status,
    candidate_count,
    resolved_prompt_entry_id,
    protected_legacy_stage,
    preserved_due_day,
    notes
)
SELECT
    u.id,
    u.user_id,
    u.concept_id,
    u.concept_public_id,
    u.direction,
    c.language_code,
    u.target_language,
    CASE
        WHEN u.target_language <> 'es' THEN 'INVALID_TARGET_LANGUAGE'
        WHEN c.language_code = 'fa' THEN 'ALREADY_FA_KEYED'
        WHEN COALESCE(tc.valid_fa_count, 0) = 0 THEN 'UNRESOLVED'
        WHEN COALESCE(tc.valid_fa_count, 0) > 1 THEN 'AMBIGUOUS_COMPOUND'
        WHEN COALESCE(coll.peer_count, 0) > 1 THEN 'CONFIRMATION_REVIEW'
        ELSE 'MAPPED_EXACT'
    END,
    CASE
        WHEN c.language_code = 'fa' THEN 1
        ELSE COALESCE(tc.valid_fa_count, 0)
    END,
    CASE
        WHEN u.target_language <> 'es' THEN NULL
        WHEN c.language_code = 'fa' THEN c.id
        WHEN COALESCE(tc.valid_fa_count, 0) = 1 THEN tc.only_fa_id
        ELSE NULL
    END,
    u.stage,
    u.next_review_day,
    CASE
        WHEN u.target_language <> 'es' THEN 'Legacy REVERSE row has invalid target_language'
        WHEN c.language_code = 'fa' THEN 'Already keyed on Persian concept; preserved as-is'
        WHEN COALESCE(tc.valid_fa_count, 0) = 0 THEN 'No active accessible FA translation link found; original history preserved'
        WHEN COALESCE(tc.valid_fa_count, 0) > 1 THEN 'Multiple FA translation candidates; held without duplicating scores'
        WHEN COALESCE(coll.peer_count, 0) > 1 THEN 'N-to-1 collision into shared FA prompt; queued for CONFIRMATION_REVIEW preserving max stage and future due date'
        ELSE 'Unique active accessible ES->FA mapping'
    END
FROM user_card_state u
JOIN concepts c ON c.id = u.concept_id
LEFT JOIN (
    SELECT
        u_in.id AS ucs_id,
        COUNT(DISTINCT fa_c.id) AS valid_fa_count,
        MIN(fa_c.id) AS only_fa_id
    FROM user_card_state u_in
    JOIN concepts es_c
      ON es_c.id = u_in.concept_id
     AND es_c.language_code = 'es'
    JOIN translations tr
      ON tr.es_id = es_c.id
     AND tr.deleted_at IS NULL
     AND tr.owner_scope_key IN (0, u_in.user_id)
    JOIN concepts fa_c
      ON fa_c.id = tr.fa_id
     AND fa_c.language_code = 'fa'
     AND fa_c.owner_scope_key IN (0, u_in.user_id)
     AND fa_c.active = 1
     AND fa_c.status = 'published'
     AND fa_c.deleted_at IS NULL
    WHERE u_in.deleted_at IS NULL
      AND u_in.direction = 'REVERSE'
    GROUP BY u_in.id
) tc ON tc.ucs_id = u.id
LEFT JOIN (
    SELECT
        u_col.user_id,
        tr_col.fa_id,
        COUNT(DISTINCT u_col.id) AS peer_count
    FROM user_card_state u_col
    JOIN concepts es_col
      ON es_col.id = u_col.concept_id
     AND es_col.language_code = 'es'
    JOIN translations tr_col
      ON tr_col.es_id = es_col.id
     AND tr_col.deleted_at IS NULL
     AND tr_col.owner_scope_key IN (0, u_col.user_id)
    JOIN concepts fa_col
      ON fa_col.id = tr_col.fa_id
     AND fa_col.language_code = 'fa'
     AND fa_col.owner_scope_key IN (0, u_col.user_id)
     AND fa_col.active = 1
     AND fa_col.status = 'published'
     AND fa_col.deleted_at IS NULL
    WHERE u_col.deleted_at IS NULL
      AND u_col.direction = 'REVERSE'
      AND u_col.target_language = 'es'
    GROUP BY u_col.user_id, tr_col.fa_id
) coll
  ON coll.user_id = u.user_id
 AND coll.fa_id = tc.only_fa_id
WHERE u.deleted_at IS NULL
  AND u.direction = 'REVERSE';

-- 6. Mark collided N-to-1 REVERSE rows as PENDING_CONFIRMATION WITHOUT forcing immediate due dates
--    and WITHOUT downgrading any LEARNED stage.
UPDATE user_card_state u
JOIN user_card_state_reconciliation r
  ON r.legacy_card_state_id = u.id
 AND r.reconciliation_status = 'CONFIRMATION_REVIEW'
SET u.confirmation_status = 'PENDING_CONFIRMATION',
    u.protected_legacy_stage = COALESCE(u.protected_legacy_stage, u.stage),
    u.confirmation_due_day = COALESCE(u.confirmation_due_day, r.preserved_due_day)
WHERE u.confirmation_status = 'NONE';

-- 7. Record prompt-side target_language check on NORMAL rows that have invalid target_language (audit safety only).
INSERT IGNORE INTO user_card_state_reconciliation (
    legacy_card_state_id,
    user_id,
    legacy_concept_id,
    legacy_concept_public_id,
    direction,
    source_language,
    target_language,
    reconciliation_status,
    candidate_count,
    resolved_prompt_entry_id,
    protected_legacy_stage,
    preserved_due_day,
    notes
)
SELECT
    u.id,
    u.user_id,
    u.concept_id,
    u.concept_public_id,
    u.direction,
    c.language_code,
    u.target_language,
    'INVALID_TARGET_LANGUAGE',
    0,
    NULL,
    u.stage,
    u.next_review_day,
    'Legacy NORMAL row has non-fa target_language'
FROM user_card_state u
JOIN concepts c ON c.id = u.concept_id
WHERE u.deleted_at IS NULL
  AND u.direction = 'NORMAL'
  AND u.target_language <> 'fa';
