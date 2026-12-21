-- ============================================================================
-- Read-only Audit: Global Vocabulary Relations Discrepancy Breakdown
-- Purpose: Explain the exact difference between legacy Manifest count,
--          legacy unfiltered hydrateConcepts() Snapshot count, and the
--          canonical shared relation validity contract.
-- Safety:  STRICTLY READ-ONLY. Zero INSERT/UPDATE/DELETE/ALTER statements.
--          Exposes zero concept texts, translations, emails, or PII.
-- Usage:   Set @target_lang to 'es' or 'fa' (default 'es') and run in
--          phpMyAdmin / MariaDB client.
-- ============================================================================

SET SESSION TRANSACTION READ ONLY;
SET @target_lang := 'es';

-- ----------------------------------------------------------------------------
-- 1. High-level count comparison (Canonical vs Legacy Manifest vs Legacy Snapshot)
-- ----------------------------------------------------------------------------
SELECT
    @target_lang AS language_code,
    SUM(
        CASE
            WHEN r.owner_user_id IS NULL
             AND sc.id IS NOT NULL AND sc.owner_user_id IS NULL AND sc.status = 'published' AND sc.active = 1 AND sc.deleted_at IS NULL AND sc.language_code = @target_lang
             AND tc.id IS NOT NULL AND tc.owner_user_id IS NULL AND tc.status = 'published' AND tc.active = 1 AND tc.deleted_at IS NULL AND tc.language_code = @target_lang
            THEN 1 ELSE 0
        END
    ) AS canonical_valid_count,
    SUM(
        CASE
            WHEN r.owner_user_id IS NULL
             AND sc.id IS NOT NULL AND sc.owner_user_id IS NULL AND sc.active = 1
             AND tc.id IS NOT NULL AND tc.owner_user_id IS NULL AND tc.active = 1
            THEN 1 ELSE 0
        END
    ) AS manifest_legacy_active_only_count,
    SUM(
        CASE
            WHEN (
                sc.id IS NOT NULL AND sc.owner_user_id IS NULL AND sc.status = 'published' AND sc.active = 1 AND sc.deleted_at IS NULL AND sc.language_code = @target_lang
            ) OR (
                r.is_bidirectional = 1
                AND tc.id IS NOT NULL AND tc.owner_user_id IS NULL AND tc.status = 'published' AND tc.active = 1 AND tc.deleted_at IS NULL AND tc.language_code = @target_lang
            )
            THEN 1 ELSE 0
        END
    ) AS snapshot_legacy_unfiltered_count,
    SUM(
        CASE
            WHEN r.owner_user_id IS NULL
             AND sc.id IS NOT NULL AND sc.owner_user_id IS NULL AND sc.status = 'published' AND sc.active = 1 AND sc.deleted_at IS NULL AND sc.language_code = @target_lang
             AND tc.id IS NOT NULL AND tc.owner_user_id IS NULL AND tc.status = 'published' AND tc.active = 1 AND tc.deleted_at IS NULL AND tc.language_code = @target_lang
             AND r.relation_type IN ('SYNONYM', 'ANTONYM', 'CONTRAST', 'RELATED_TO')
             AND r.is_bidirectional = 0
            THEN 1 ELSE 0
        END
    ) AS symmetric_without_bidirectional_count
FROM concept_relations r
LEFT JOIN concepts sc ON sc.id = r.source_concept_id
LEFT JOIN concepts tc ON tc.id = r.target_concept_id
WHERE r.deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 2. Overlapping reason breakdown (per relation touching canonical @target_lang)
-- ----------------------------------------------------------------------------
SELECT
    COUNT(*) AS relations_with_any_invalid_endpoint,
    SUM(CASE WHEN r.owner_user_id IS NOT NULL THEN 1 ELSE 0 END) AS relation_owner_not_null,
    SUM(CASE WHEN sc.id IS NULL OR tc.id IS NULL THEN 1 ELSE 0 END) AS endpoint_missing_row,
    SUM(CASE WHEN (sc.id IS NOT NULL AND sc.owner_user_id IS NOT NULL) OR (tc.id IS NOT NULL AND tc.owner_user_id IS NOT NULL) THEN 1 ELSE 0 END) AS endpoint_owner_not_null,
    SUM(CASE WHEN (sc.id IS NOT NULL AND sc.active <> 1) OR (tc.id IS NOT NULL AND tc.active <> 1) THEN 1 ELSE 0 END) AS endpoint_inactive,
    SUM(CASE WHEN (sc.id IS NOT NULL AND sc.status <> 'published') OR (tc.id IS NOT NULL AND tc.status <> 'published') THEN 1 ELSE 0 END) AS endpoint_not_published,
    SUM(CASE WHEN (sc.id IS NOT NULL AND sc.deleted_at IS NOT NULL) OR (tc.id IS NOT NULL AND tc.deleted_at IS NOT NULL) THEN 1 ELSE 0 END) AS endpoint_soft_deleted,
    SUM(CASE WHEN (sc.id IS NOT NULL AND sc.language_code <> @target_lang) OR (tc.id IS NOT NULL AND tc.language_code <> @target_lang) THEN 1 ELSE 0 END) AS endpoint_wrong_language
FROM concept_relations r
LEFT JOIN concepts sc ON sc.id = r.source_concept_id
LEFT JOIN concepts tc ON tc.id = r.target_concept_id
WHERE r.deleted_at IS NULL
  AND NOT (
      r.owner_user_id IS NULL
      AND sc.id IS NOT NULL AND sc.owner_user_id IS NULL AND sc.status = 'published' AND sc.active = 1 AND sc.deleted_at IS NULL AND sc.language_code = @target_lang
      AND tc.id IS NOT NULL AND tc.owner_user_id IS NULL AND tc.status = 'published' AND tc.active = 1 AND tc.deleted_at IS NULL AND tc.language_code = @target_lang
  )
  AND (
      (sc.id IS NOT NULL AND sc.owner_user_id IS NULL AND sc.status = 'published' AND sc.active = 1 AND sc.deleted_at IS NULL AND sc.language_code = @target_lang)
      OR (r.is_bidirectional = 1 AND tc.id IS NOT NULL AND tc.owner_user_id IS NULL AND tc.status = 'published' AND tc.active = 1 AND tc.deleted_at IS NULL AND tc.language_code = @target_lang)
      OR (r.owner_user_id IS NULL AND sc.id IS NOT NULL AND sc.owner_user_id IS NULL AND sc.active = 1 AND tc.id IS NOT NULL AND tc.owner_user_id IS NULL AND tc.active = 1)
  );

-- ----------------------------------------------------------------------------
-- 3. Distinct invalid endpoint IDs referenced by those relations (no text/PII)
-- ----------------------------------------------------------------------------
SELECT
    bad.endpoint_id,
    bad.endpoint_public_id,
    CASE WHEN c.id IS NULL THEN 0 ELSE 1 END AS exists_in_concepts,
    CASE WHEN c.id IS NULL THEN NULL WHEN c.owner_user_id IS NULL THEN 1 ELSE 0 END AS owner_is_null,
    c.language_code,
    c.status,
    c.active,
    CASE WHEN c.deleted_at IS NULL THEN 0 ELSE 1 END AS is_soft_deleted,
    COUNT(*) AS relation_count
FROM (
    SELECT r.source_concept_id AS endpoint_id, r.source_concept_public_id AS endpoint_public_id
    FROM concept_relations r
    LEFT JOIN concepts sc ON sc.id = r.source_concept_id
    LEFT JOIN concepts tc ON tc.id = r.target_concept_id
    WHERE r.deleted_at IS NULL
      AND (
          sc.id IS NULL
          OR sc.owner_user_id IS NOT NULL
          OR sc.status <> 'published'
          OR sc.active <> 1
          OR sc.deleted_at IS NOT NULL
          OR sc.language_code <> @target_lang
      )
      AND (
          (r.is_bidirectional = 1 AND tc.id IS NOT NULL AND tc.owner_user_id IS NULL AND tc.status = 'published' AND tc.active = 1 AND tc.deleted_at IS NULL AND tc.language_code = @target_lang)
          OR (r.owner_user_id IS NULL AND sc.id IS NOT NULL AND sc.owner_user_id IS NULL AND sc.active = 1 AND tc.id IS NOT NULL AND tc.owner_user_id IS NULL AND tc.active = 1)
      )
    UNION ALL
    SELECT r.target_concept_id AS endpoint_id, r.target_concept_public_id AS endpoint_public_id
    FROM concept_relations r
    LEFT JOIN concepts sc ON sc.id = r.source_concept_id
    LEFT JOIN concepts tc ON tc.id = r.target_concept_id
    WHERE r.deleted_at IS NULL
      AND (
          tc.id IS NULL
          OR tc.owner_user_id IS NOT NULL
          OR tc.status <> 'published'
          OR tc.active <> 1
          OR tc.deleted_at IS NOT NULL
          OR tc.language_code <> @target_lang
      )
      AND (
          (sc.id IS NOT NULL AND sc.owner_user_id IS NULL AND sc.status = 'published' AND sc.active = 1 AND sc.deleted_at IS NULL AND sc.language_code = @target_lang)
          OR (r.owner_user_id IS NULL AND sc.id IS NOT NULL AND sc.owner_user_id IS NULL AND sc.active = 1 AND tc.id IS NOT NULL AND tc.owner_user_id IS NULL AND tc.active = 1)
      )
) bad
LEFT JOIN concepts c ON c.id = bad.endpoint_id
GROUP BY bad.endpoint_id, bad.endpoint_public_id, c.id, c.owner_user_id, c.language_code, c.status, c.active, c.deleted_at
ORDER BY relation_count DESC, bad.endpoint_id ASC
LIMIT 100;
