-- Read-only phpMyAdmin preflight and DATA-01 verification queries for Yadin.
-- STRICTLY SELECT ONLY: no INSERT, UPDATE, DELETE, ALTER, DROP, or TRUNCATE statements.

-- 1. DATA-01: Active global/personal concepts count & priority_stage integrity (migrations 018 / 019)
SELECT
    CASE WHEN c.owner_user_id IS NULL THEN 'GLOBAL' ELSE 'PERSONAL' END AS concept_scope,
    c.status,
    c.active,
    COUNT(*) AS concept_count,
    SUM(CASE WHEN c.priority_stage BETWEEN 1 AND 20 THEN 1 ELSE 0 END) AS valid_stage_count,
    SUM(CASE WHEN c.priority_stage IS NULL OR c.priority_stage < 1 OR c.priority_stage > 20 THEN 1 ELSE 0 END) AS invalid_stage_count
FROM concepts c
GROUP BY concept_scope, c.status, c.active
ORDER BY concept_scope, c.status, c.active;

-- 2. Language split preflight (es vs fa active published global concepts)
SELECT
    co.language_code,
    COUNT(DISTINCT co.concept_id) AS active_concepts
FROM contents co
INNER JOIN concepts c ON c.id = co.concept_id
WHERE c.owner_user_id IS NULL
  AND c.active = 1
  AND c.status = 'published'
GROUP BY co.language_code
ORDER BY co.language_code;

-- 3. DATA-01: Verify priority_stage distribution for active published GLOBAL concepts
SELECT
    c.priority_stage,
    COUNT(*) AS concept_count
FROM concepts c
WHERE c.owner_user_id IS NULL
  AND c.active = 1
  AND c.status = 'published'
GROUP BY c.priority_stage
ORDER BY c.priority_stage;

-- 4. Periodic maintenance visibility: expired / revoked auth token counts
SELECT 'access_tokens' AS table_name,
       COUNT(*) AS total_rows,
       SUM(CASE WHEN expires_at <= NOW() OR revoked_at IS NOT NULL THEN 1 ELSE 0 END) AS stale_rows
FROM access_tokens
UNION ALL
SELECT 'refresh_tokens' AS table_name,
       COUNT(*) AS total_rows,
       SUM(CASE WHEN expires_at <= NOW() OR revoked_at IS NOT NULL THEN 1 ELSE 0 END) AS stale_rows
FROM refresh_tokens;

-- 5. Applied migration ledger check (confirm 018, 019, 023-026)
SELECT version, checksum, applied_at
FROM schema_migrations
ORDER BY version;
