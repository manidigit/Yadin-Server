<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Throwable;

/**
 * Strictly read-only database optimization, redundancy, growth-rate, and Dual-Write
 * parity diagnostics for administrators.
 *
 * Safety guarantees:
 * - Executes strictly SELECT / PRAGMA read-only queries (never INSERT/UPDATE/DELETE/DDL).
 * - Never reads or returns PII, tokens, emails, display names, or raw word texts.
 * - Never alters Dual-Write flags, schema, or G23/Revision-149 rollback artifacts.
 * - Always reports legacyCleanupPermitted = false during the diagnostic phase.
 */
final class DatabaseOptimizationDiagnosticsService
{
    /** @var array<string, string> */
    private const TABLE_ROLES = [
        'concepts' => 'core_catalog',
        'translations' => 'core_catalog',
        'concept_relations' => 'core_catalog',
        'categories' => 'core_catalog',
        'concept_categories' => 'core_catalog',
        'vocabulary_revisions' => 'core_catalog',
        'contents' => 'legacy_catalog_bridge',
        'catalog_id_mappings' => 'migration_and_rollback',
        'catalog_ambiguity_audit' => 'migration_and_rollback',
        'vocabulary_obsolete_ids' => 'migration_and_rollback',
        'g23_restore' => 'migration_and_rollback',
        'user_card_state' => 'core_learning_v5',
        'user_card_state_reconciliation' => 'migration_and_rollback',
        'user_learning_states' => 'legacy_learning_dual_write',
        'user_difficulty_states' => 'legacy_learning_dual_write',
        'user_focus_concepts' => 'core_learning_v5',
        'user_achievements' => 'core_learning_v5',
        'user_settings' => 'core_learning_v5',
        'user_daily_stats' => 'review_history_and_stats',
        'user_review_history' => 'review_history_and_stats',
        'user_review_attempts' => 'review_history_and_stats',
        'user_review_sessions' => 'review_history_and_stats',
        'user_review_session_items' => 'review_history_and_stats',
        'sync_operations' => 'sync_and_logs',
        'sync_change_log' => 'sync_and_logs',
        'vocabulary_changes' => 'sync_and_logs',
        'audit_logs' => 'admin_and_audit',
        'admin_vocabulary_drafts' => 'admin_and_audit',
        'admin_user_profiles' => 'admin_and_audit',
        'subscription_policies' => 'admin_and_audit',
        'subscription_admin_requests' => 'admin_and_audit',
        'users' => 'auth_and_security',
        'devices' => 'auth_and_security',
        'access_tokens' => 'auth_and_security',
        'refresh_tokens' => 'auth_and_security',
        'rate_limits' => 'auth_and_security',
        'schema_migrations' => 'system_meta',
    ];

    /** @var list<string> */
    private const GROWTH_TABLES = [
        'sync_operations',
        'sync_change_log',
        'vocabulary_changes',
        'audit_logs',
        'user_review_attempts',
        'user_review_history',
        'access_tokens',
        'refresh_tokens',
        'rate_limits',
    ];

    public function __construct(private readonly PDO $pdo) {}

    /**
     * Collects a complete non-destructive diagnostic snapshot.
     *
     * @return array<string, mixed>
     */
    public function collect(): array
    {
        $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $isMysql = ($driver === 'mysql');
        $warnings = [];

        $tables = $isMysql ? $this->collectMysqlTables($warnings) : $this->collectSqliteTables($warnings);
        $existing = [];
        foreach ($tables as $t) {
            $existing[(string) $t['tableName']] = true;
        }

        $rolesSummary = [];
        foreach ($tables as &$t) {
            $name = (string) $t['tableName'];
            $role = self::TABLE_ROLES[$name] ?? 'unknown';
            $t['role'] = $role;
            if (!isset($rolesSummary[$role])) {
                $rolesSummary[$role] = ['tableCount' => 0, 'totalRowsApprox' => 0, 'totalBytes' => 0];
            }
            $rolesSummary[$role]['tableCount']++;
            $rolesSummary[$role]['totalRowsApprox'] += (int) $t['rows'];
            $rolesSummary[$role]['totalBytes'] += (int) $t['totalBytes'];
        }
        unset($t);

        $contentsAudit = $this->auditContentsRedundancy($existing, $warnings);
        $learningParity = $this->auditLearningStateParity($existing, $warnings);
        $difficultyParity = $this->auditDifficultyStateParity($existing, $warnings);
        $reconciliation = $this->auditReconciliationSummary($existing, $warnings);
        $historyAndStats = $this->auditHistoryAndStats($existing, $isMysql, $warnings);
        $growthTables = $this->auditGrowthTables($existing, $isMysql, $warnings);
        $dualIdSummary = $this->auditDualIdSummary($existing, $warnings);
        $g23Safety = $this->auditG23RollbackSafety($existing, $isMysql, $warnings);

        $allGatesPass = ($learningParity['available'] === true)
            && ($difficultyParity['available'] === true)
            && ($learningParity['missingPracticedInUcs'] === 0)
            && ($learningParity['stageMismatches'] === 0)
            && ($learningParity['nextReviewDayMismatches'] === 0)
            && ($difficultyParity['missingNonDefaultInUcs'] === 0)
            && ($difficultyParity['veryHardRegressions'] === 0);

        $totalDataBytes = 0;
        $totalIndexBytes = 0;
        $totalFreeBytes = 0;
        $totalRowsApprox = 0;
        foreach ($tables as &$t) {
            $t['dataMb'] = round(((int) $t['dataBytes']) / 1048576, 3);
            $t['indexMb'] = round(((int) $t['indexBytes']) / 1048576, 3);
            $t['freeMb'] = round(((int) $t['freeBytes']) / 1048576, 3);
            $t['totalMb'] = round(((int) $t['totalBytes']) / 1048576, 3);
            $t['rowsIsApproximate'] = $isMysql && strtolower((string) ($t['engine'] ?? '')) === 'innodb';
            $totalDataBytes += (int) $t['dataBytes'];
            $totalIndexBytes += (int) $t['indexBytes'];
            $totalFreeBytes += (int) $t['freeBytes'];
            $totalRowsApprox += (int) $t['rows'];
        }
        unset($t);
        $totalAllocatedBytes = $totalDataBytes + $totalIndexBytes;
        $reclaimableRatio = $totalAllocatedBytes > 0
            ? round(($totalFreeBytes / $totalAllocatedBytes) * 100, 2)
            : 0.0;

        $dualWriteStatus = \Yadin\Support\V5CutoverConfig::statusSnapshot(isset($existing['user_card_state']));
        $dualWriteStatus['legacyIngressTranslatorActivated'] = LegacyIngressTranslator::ACTIVATED;

        $practicedLegacy = (int) ($learningParity['legacyPracticedRows'] ?? 0);
        $missingPracticed = (int) ($learningParity['missingPracticedInUcs'] ?? 0);
        $migratedPracticed = max(0, $practicedLegacy - $missingPracticed);
        $learningCoveragePct = $practicedLegacy > 0
            ? round(($migratedPracticed / $practicedLegacy) * 100, 2)
            : 100.0;

        $nonDefaultDiff = (int) ($difficultyParity['legacyNonDefaultRows'] ?? 0);
        $missingNonDefault = (int) ($difficultyParity['missingNonDefaultInUcs'] ?? 0);
        $migratedDiff = max(0, $nonDefaultDiff - $missingNonDefault);
        $difficultyCoveragePct = $nonDefaultDiff > 0
            ? round(($migratedDiff / $nonDefaultDiff) * 100, 2)
            : 100.0;

        $learningMigrationStatus = [
            'userCardStateTableExists' => isset($existing['user_card_state']),
            'practicedLearningCoveragePercent' => $learningCoveragePct,
            'nonDefaultDifficultyCoveragePercent' => $difficultyCoveragePct,
            'legacyPracticedRows' => $practicedLegacy,
            'missingPracticedInUcs' => $missingPracticed,
            'legacyNonDefaultDifficultyRows' => $nonDefaultDiff,
            'missingNonDefaultDifficultyInUcs' => $missingNonDefault,
            'reconciliationTotalRows' => (int) ($reconciliation['total'] ?? 0),
            'reconciliationByStatus' => $reconciliation['byStatus'] ?? [],
            'allStateParityGatesPass' => $allGatesPass,
        ];

        $provableRedundancy = [
            'untouchedLegacyLearningRows' => (int) ($learningParity['legacyUntouchedRows'] ?? 0),
            'defaultLegacyDifficultyRows' => max(
                0,
                (int) ($difficultyParity['legacyTotalRows'] ?? 0) - (int) ($difficultyParity['legacyNonDefaultRows'] ?? 0)
            ),
            'contentsMatchedPairRows' => max(
                0,
                (int) ($contentsAudit['totalRows'] ?? 0)
                - (int) ($contentsAudit['nonEsFaRows'] ?? 0)
                - (int) ($contentsAudit['nonTermTranslationTypeRows'] ?? 0)
                - (int) ($contentsAudit['unmatchedTextRows'] ?? 0)
            ),
            'contentsUniqueNonPairRows' => (int) ($contentsAudit['nonEsFaRows'] ?? 0)
                + (int) ($contentsAudit['nonTermTranslationTypeRows'] ?? 0)
                + (int) ($contentsAudit['unmatchedTextRows'] ?? 0),
            'closedSessionItemsCount' => (int) ($historyAndStats['closedSessionItemsCount'] ?? 0),
            'reviewHistoryOptionsJsonBytes' => (int) ($historyAndStats['reviewHistory']['optionsJsonBytes'] ?? 0),
            'vocabularyChangesPayloadJsonBytes' => (int) ($growthTables['vocabulary_changes']['payloadJsonBytes'] ?? 0),
            'syncChangeLogPayloadJsonBytes' => (int) ($growthTables['sync_change_log']['payloadJsonBytes'] ?? 0),
            'syncOperationsResultJsonBytes' => (int) ($growthTables['sync_operations']['resultJsonBytes'] ?? 0),
            'expiredAccessTokens' => (int) ($growthTables['access_tokens']['expiredOrRevoked'] ?? 0),
            'expiredRefreshTokens' => (int) ($growthTables['refresh_tokens']['expiredOrRevoked'] ?? 0),
            'staleRateLimitsOver2d' => (int) ($growthTables['rate_limits']['staleOver2d'] ?? 0),
        ];

        $authCleanupPreview = $this->runSafe(
            $warnings,
            'authCleanupPreview',
            ['dryRun' => true, 'executed' => false, 'tables' => []],
            fn(): array => (new DatabaseMaintenanceService($this->pdo))->dryRunExpiredAuthAndRateLimits()
        );

        return [
            'generatedAt' => gmdate(DATE_ATOM),
            'databaseEngine' => $isMysql ? 'mariadb' : $driver,
            'phpVersion' => PHP_VERSION,
            'readOnly' => true,
            'legacyCleanupPermitted' => false,
            'summary' => [
                'tableCount' => count($tables),
                'totalRowsApprox' => $totalRowsApprox,
                'totalDataBytes' => $totalDataBytes,
                'totalIndexBytes' => $totalIndexBytes,
                'totalAllocatedBytes' => $totalAllocatedBytes,
                'totalFreeBytes' => $totalFreeBytes,
                'totalDataMb' => round($totalDataBytes / 1048576, 3),
                'totalIndexMb' => round($totalIndexBytes / 1048576, 3),
                'totalAllocatedMb' => round($totalAllocatedBytes / 1048576, 3),
                'totalFreeMb' => round($totalFreeBytes / 1048576, 3),
                'reclaimableRatioPercent' => $reclaimableRatio,
                'roles' => $rolesSummary,
                'allStateParityGatesPass' => $allGatesPass,
            ],
            'tables' => $tables,
            'dualWriteStatus' => $dualWriteStatus,
            'learningMigrationStatus' => $learningMigrationStatus,
            'provableRedundancy' => $provableRedundancy,
            'authCleanupPreview' => $authCleanupPreview,
            'contentsRedundancy' => $contentsAudit,
            'learningStateParity' => $learningParity,
            'difficultyStateParity' => $difficultyParity,
            'reconciliationSummary' => $reconciliation,
            'historyAndStats' => $historyAndStats,
            'growthTables' => $growthTables,
            'dualIdSummary' => $dualIdSummary,
            'g23RollbackSafety' => $g23Safety,
            'cutoverReadiness' => [
                'missingPracticedLearningInUcsZero' => ($learningParity['available'] === true && $learningParity['missingPracticedInUcs'] === 0),
                'learningScheduleParity' => ($learningParity['available'] === true && $learningParity['stageMismatches'] === 0 && $learningParity['nextReviewDayMismatches'] === 0),
                'missingNonDefaultDifficultyInUcsZero' => ($difficultyParity['available'] === true && $difficultyParity['missingNonDefaultInUcs'] === 0),
                'veryHardMonotonicityPreserved' => ($difficultyParity['available'] === true && $difficultyParity['veryHardRegressions'] === 0),
                'g23UndoCurrentlyActive' => $g23Safety['undoCurrentlyActive'],
                'contentsHasUniqueNonPairRows' => ($contentsAudit['nonEsFaRows'] > 0 || $contentsAudit['nonTermTranslationTypeRows'] > 0 || $contentsAudit['unmatchedTextRows'] > 0),
                'legacyCleanupPermitted' => false,
            ],
            'warnings' => $warnings,
        ];
    }

    /**
     * @param array<string, bool> $existing
     * @param list<string> $warnings
     * @return array<string, mixed>
     */
    private function auditContentsRedundancy(array $existing, array &$warnings): array
    {
        $fallback = [
            'available' => false,
            'totalRows' => 0,
            'byLanguageAndType' => [],
            'nonEsFaRows' => 0,
            'nonTermTranslationTypeRows' => 0,
            'unmatchedTextRows' => 0,
            'rowsWithNote' => 0,
        ];
        return $this->runSafe($warnings, 'contentsRedundancy', $fallback, function () use ($existing): array {
            if (!isset($existing['contents'], $existing['concepts'])) {
                return ['available' => false, 'totalRows' => 0, 'byLanguageAndType' => [], 'nonEsFaRows' => 0, 'nonTermTranslationTypeRows' => 0, 'unmatchedTextRows' => 0, 'rowsWithNote' => 0];
            }
            $totalRows = (int) $this->pdo->query('SELECT COUNT(*) FROM contents')->fetchColumn();
            $breakdownRows = $this->pdo->query(
                'SELECT language_code, content_type, COUNT(*) AS row_count
                 FROM contents
                 GROUP BY language_code, content_type
                 ORDER BY row_count DESC'
            )->fetchAll(PDO::FETCH_ASSOC) ?: [];
            $breakdown = array_map(static fn(array $r): array => [
                'languageCode' => (string) $r['language_code'],
                'contentType' => (string) $r['content_type'],
                'rowCount' => (int) $r['row_count'],
            ], $breakdownRows);

            $nonEsFa = (int) $this->pdo->query(
                "SELECT COUNT(*) FROM contents WHERE language_code NOT IN ('es', 'fa')"
            )->fetchColumn();
            $nonTermTr = (int) $this->pdo->query(
                "SELECT COUNT(*) FROM contents WHERE content_type NOT IN ('term', 'translation')"
            )->fetchColumn();
            $rowsWithNote = (int) $this->pdo->query(
                "SELECT COUNT(*) FROM contents WHERE note IS NOT NULL AND TRIM(note) <> ''"
            )->fetchColumn();

            $unmatched = 0;
            if (isset($existing['translations'])) {
                $esUnmatched = (int) $this->pdo->query(
                    "SELECT COUNT(*)
                     FROM contents ct
                     INNER JOIN concepts c ON c.id = ct.concept_id
                     WHERE ct.language_code = 'es'
                       AND ct.content_type = 'term'
                       AND (c.full_text IS NULL OR TRIM(c.full_text) <> TRIM(ct.content_text))"
                )->fetchColumn();
                $faUnmatched = (int) $this->pdo->query(
                    "SELECT COUNT(*)
                     FROM contents ct
                     WHERE ct.language_code = 'fa'
                       AND ct.content_type = 'translation'
                       AND NOT EXISTS (
                           SELECT 1
                           FROM translations tr
                           INNER JOIN concepts fa ON fa.id = tr.fa_id
                           WHERE tr.es_id = ct.concept_id
                             AND tr.deleted_at IS NULL
                             AND TRIM(fa.full_text) = TRIM(ct.content_text)
                       )"
                )->fetchColumn();
                $unmatched = $esUnmatched + $faUnmatched;
            }

            return [
                'available' => true,
                'totalRows' => $totalRows,
                'byLanguageAndType' => $breakdown,
                'nonEsFaRows' => $nonEsFa,
                'nonTermTranslationTypeRows' => $nonTermTr,
                'unmatchedTextRows' => $unmatched,
                'rowsWithNote' => $rowsWithNote,
            ];
        });
    }

    /**
     * @param array<string, bool> $existing
     * @param list<string> $warnings
     * @return array<string, mixed>
     */
    private function auditLearningStateParity(array $existing, array &$warnings): array
    {
        $fallback = [
            'available' => false,
            'legacyTotalRows' => 0,
            'legacyPracticedRows' => 0,
            'legacyUntouchedRows' => 0,
            'ucsTotalRows' => 0,
            'missingPracticedInUcs' => 0,
            'stageMismatches' => 0,
            'nextReviewDayMismatches' => 0,
            'sm2Mismatches' => 0,
            'fsrsMismatches' => 0,
            'softDeleteMismatches' => 0,
        ];
        return $this->runSafe($warnings, 'learningStateParity', $fallback, function () use ($existing, $fallback): array {
            if (!isset($existing['user_learning_states'], $existing['user_card_state'])) {
                return $fallback;
            }
            $legacy = $this->pdo->query(
                "SELECT COUNT(*) AS total_rows,
                        COALESCE(SUM(CASE
                            WHEN last_reviewed_day IS NOT NULL OR stage <> 'DAILY' OR sm2_repetitions > 0 OR fsrs_reps > 0 OR fsrs_lapses > 0
                            THEN 1 ELSE 0
                        END), 0) AS practiced_rows
                 FROM user_learning_states"
            )->fetch(PDO::FETCH_ASSOC) ?: [];
            $legacyTotal = (int) ($legacy['total_rows'] ?? 0);
            $legacyPracticed = (int) ($legacy['practiced_rows'] ?? 0);
            $ucsTotal = (int) $this->pdo->query('SELECT COUNT(*) FROM user_card_state')->fetchColumn();

            $parity = $this->pdo->query(
                "SELECT
                    COALESCE(SUM(CASE
                        WHEN ls.deleted_at IS NULL
                         AND (ls.last_reviewed_day IS NOT NULL OR ls.stage <> 'DAILY' OR ls.sm2_repetitions > 0 OR ls.fsrs_reps > 0 OR ls.fsrs_lapses > 0)
                         AND u.id IS NULL
                        THEN 1 ELSE 0
                    END), 0) AS missing_practiced,
                    COALESCE(SUM(CASE WHEN ls.deleted_at IS NULL AND u.id IS NOT NULL AND ls.stage <> u.stage THEN 1 ELSE 0 END), 0) AS stage_mismatch,
                    COALESCE(SUM(CASE WHEN ls.deleted_at IS NULL AND u.id IS NOT NULL AND COALESCE(ls.next_review_day, '') <> COALESCE(u.next_review_day, '') THEN 1 ELSE 0 END), 0) AS due_mismatch,
                    COALESCE(SUM(CASE WHEN ls.deleted_at IS NULL AND u.id IS NOT NULL AND (ls.sm2_repetitions <> u.sm2_repetitions OR ls.sm2_interval_days <> u.sm2_interval_days) THEN 1 ELSE 0 END), 0) AS sm2_mismatch,
                    COALESCE(SUM(CASE WHEN ls.deleted_at IS NULL AND u.id IS NOT NULL AND (ls.fsrs_reps <> u.fsrs_reps OR ls.fsrs_lapses <> u.fsrs_lapses OR ls.fsrs_state <> u.fsrs_state) THEN 1 ELSE 0 END), 0) AS fsrs_mismatch,
                    COALESCE(SUM(CASE WHEN ls.deleted_at IS NOT NULL AND u.id IS NOT NULL AND u.deleted_at IS NULL THEN 1 ELSE 0 END), 0) AS soft_delete_mismatch
                 FROM user_learning_states ls
                 LEFT JOIN user_card_state u
                   ON u.user_id = ls.user_id AND u.concept_id = ls.concept_id AND u.direction = ls.direction"
            )->fetch(PDO::FETCH_ASSOC) ?: [];

            return [
                'available' => true,
                'legacyTotalRows' => $legacyTotal,
                'legacyPracticedRows' => $legacyPracticed,
                'legacyUntouchedRows' => max(0, $legacyTotal - $legacyPracticed),
                'ucsTotalRows' => $ucsTotal,
                'missingPracticedInUcs' => (int) ($parity['missing_practiced'] ?? 0),
                'stageMismatches' => (int) ($parity['stage_mismatch'] ?? 0),
                'nextReviewDayMismatches' => (int) ($parity['due_mismatch'] ?? 0),
                'sm2Mismatches' => (int) ($parity['sm2_mismatch'] ?? 0),
                'fsrsMismatches' => (int) ($parity['fsrs_mismatch'] ?? 0),
                'softDeleteMismatches' => (int) ($parity['soft_delete_mismatch'] ?? 0),
            ];
        });
    }

    /**
     * @param array<string, bool> $existing
     * @param list<string> $warnings
     * @return array<string, mixed>
     */
    private function auditDifficultyStateParity(array $existing, array &$warnings): array
    {
        $fallback = [
            'available' => false,
            'legacyTotalRows' => 0,
            'legacyNonDefaultRows' => 0,
            'missingNonDefaultInUcs' => 0,
            'difficultyMismatches' => 0,
            'veryHardRegressions' => 0,
            'softDeleteMismatches' => 0,
        ];
        return $this->runSafe($warnings, 'difficultyStateParity', $fallback, function () use ($existing, $fallback): array {
            if (!isset($existing['user_difficulty_states'], $existing['user_card_state'])) {
                return $fallback;
            }
            $row = $this->pdo->query(
                "SELECT
                    COUNT(*) AS total_rows,
                    COALESCE(SUM(CASE
                        WHEN ds.current_difficulty <> 'EASY' OR ds.consecutive_correct > 0 OR ds.consecutive_wrong > 0 OR ds.has_reached_very_hard = 1
                        THEN 1 ELSE 0
                    END), 0) AS non_default_rows,
                    COALESCE(SUM(CASE
                        WHEN ds.deleted_at IS NULL
                         AND (ds.current_difficulty <> 'EASY' OR ds.consecutive_correct > 0 OR ds.consecutive_wrong > 0 OR ds.has_reached_very_hard = 1)
                         AND u.id IS NULL
                        THEN 1 ELSE 0
                    END), 0) AS missing_non_default,
                    COALESCE(SUM(CASE WHEN ds.deleted_at IS NULL AND u.id IS NOT NULL AND ds.current_difficulty <> u.difficulty THEN 1 ELSE 0 END), 0) AS diff_mismatch,
                    COALESCE(SUM(CASE WHEN ds.deleted_at IS NULL AND u.id IS NOT NULL AND ds.has_reached_very_hard = 1 AND u.has_reached_very_hard = 0 THEN 1 ELSE 0 END), 0) AS vh_regressions,
                    COALESCE(SUM(CASE WHEN ds.deleted_at IS NOT NULL AND u.id IS NOT NULL AND u.deleted_at IS NULL THEN 1 ELSE 0 END), 0) AS soft_delete_mismatch
                 FROM user_difficulty_states ds
                 LEFT JOIN user_card_state u
                   ON u.user_id = ds.user_id AND u.concept_id = ds.concept_id AND u.direction = ds.direction"
            )->fetch(PDO::FETCH_ASSOC) ?: [];

            return [
                'available' => true,
                'legacyTotalRows' => (int) ($row['total_rows'] ?? 0),
                'legacyNonDefaultRows' => (int) ($row['non_default_rows'] ?? 0),
                'missingNonDefaultInUcs' => (int) ($row['missing_non_default'] ?? 0),
                'difficultyMismatches' => (int) ($row['diff_mismatch'] ?? 0),
                'veryHardRegressions' => (int) ($row['vh_regressions'] ?? 0),
                'softDeleteMismatches' => (int) ($row['soft_delete_mismatch'] ?? 0),
            ];
        });
    }

    /**
     * Reads user_card_state_reconciliation using the actual migration-024 column name
     * `reconciliation_status` (avoiding the SyncService.php:1413 `resolution_status` bug).
     *
     * @param array<string, bool> $existing
     * @param list<string> $warnings
     * @return array<string, mixed>
     */
    private function auditReconciliationSummary(array $existing, array &$warnings): array
    {
        return $this->runSafe($warnings, 'reconciliationSummary', ['available' => false, 'total' => 0, 'byStatus' => []], function () use ($existing): array {
            if (!isset($existing['user_card_state_reconciliation'])) {
                return ['available' => false, 'total' => 0, 'byStatus' => []];
            }
            $rows = $this->pdo->query(
                'SELECT reconciliation_status, COUNT(*) AS cnt FROM user_card_state_reconciliation GROUP BY reconciliation_status'
            )->fetchAll(PDO::FETCH_ASSOC) ?: [];
            $byStatus = [];
            $total = 0;
            foreach ($rows as $r) {
                $status = (string) $r['reconciliation_status'];
                $cnt = (int) $r['cnt'];
                $byStatus[$status] = $cnt;
                $total += $cnt;
            }
            return ['available' => true, 'total' => $total, 'byStatus' => $byStatus];
        });
    }

    /**
     * @param array<string, bool> $existing
     * @param list<string> $warnings
     * @return array<string, mixed>
     */
    private function auditHistoryAndStats(array $existing, bool $isMysql, array &$warnings): array
    {
        $byteLen = static fn(string $col): string => $isMysql
            ? "OCTET_LENGTH(COALESCE({$col}, ''))"
            : "LENGTH(CAST(COALESCE({$col}, '') AS BLOB))";
        $older = static fn(int $days): string => $isMysql
            ? "UTC_TIMESTAMP() - INTERVAL {$days} DAY"
            : "datetime('now', '-{$days} days')";

        return $this->runSafe($warnings, 'historyAndStats', ['available' => false], function () use ($existing, $byteLen, $older): array {
            $history = ['totalRows' => 0, 'correctSum' => 0, 'rowsWithOptionsJson' => 0, 'optionsJsonBytes' => 0, 'last90dRows' => 0];
            if (isset($existing['user_review_history'])) {
                $lenExpr = $byteLen('options_json');
                $cut90 = $older(90);
                $r = $this->pdo->query(
                    "SELECT COUNT(*) AS total_rows,
                            COALESCE(SUM(is_correct), 0) AS correct_sum,
                            COALESCE(SUM(CASE WHEN options_json IS NOT NULL AND options_json <> '' THEN 1 ELSE 0 END), 0) AS opts_rows,
                            COALESCE(SUM({$lenExpr}), 0) AS opts_bytes,
                            COALESCE(SUM(CASE WHEN created_at >= {$cut90} THEN 1 ELSE 0 END), 0) AS last_90d
                     FROM user_review_history"
                )->fetch(PDO::FETCH_ASSOC) ?: [];
                $history = [
                    'totalRows' => (int) ($r['total_rows'] ?? 0),
                    'correctSum' => (int) ($r['correct_sum'] ?? 0),
                    'rowsWithOptionsJson' => (int) ($r['opts_rows'] ?? 0),
                    'optionsJsonBytes' => (int) ($r['opts_bytes'] ?? 0),
                    'last90dRows' => (int) ($r['last_90d'] ?? 0),
                ];
            }

            $dailyStats = ['totalRows' => 0, 'reviewedSum' => 0, 'correctSum' => 0];
            if (isset($existing['user_daily_stats'])) {
                $r = $this->pdo->query(
                    'SELECT COUNT(*) AS total_rows, COALESCE(SUM(reviewed), 0) AS rev_sum, COALESCE(SUM(correct), 0) AS ok_sum FROM user_daily_stats'
                )->fetch(PDO::FETCH_ASSOC) ?: [];
                $dailyStats = [
                    'totalRows' => (int) ($r['total_rows'] ?? 0),
                    'reviewedSum' => (int) ($r['rev_sum'] ?? 0),
                    'correctSum' => (int) ($r['ok_sum'] ?? 0),
                ];
            }

            $attempts = ['totalRows' => 0, 'last90dMissingFromAttempts' => 0];
            if (isset($existing['user_review_attempts'])) {
                $attempts['totalRows'] = (int) $this->pdo->query('SELECT COUNT(*) FROM user_review_attempts')->fetchColumn();
                if (isset($existing['user_review_history'])) {
                    $cut90 = $older(90);
                    $attempts['last90dMissingFromAttempts'] = (int) $this->pdo->query(
                        "SELECT COUNT(*)
                         FROM user_review_history h
                         WHERE h.created_at >= {$cut90}
                           AND NOT EXISTS (
                               SELECT 1 FROM user_review_attempts a
                               WHERE a.user_id = h.user_id AND a.attempt_id = h.review_attempt_id
                           )"
                    )->fetchColumn();
                }
            }

            $sessionItemsClosed = 0;
            if (isset($existing['user_review_sessions'], $existing['user_review_session_items'])) {
                $sessionItemsClosed = (int) $this->pdo->query(
                    "SELECT COUNT(*) FROM user_review_session_items i
                     INNER JOIN user_review_sessions s ON s.id = i.session_id
                     WHERE s.status IN ('COMPLETED', 'ABANDONED')"
                )->fetchColumn();
            }

            return [
                'available' => true,
                'reviewHistory' => $history,
                'dailyStats' => $dailyStats,
                'reviewedDrift' => $history['totalRows'] - $dailyStats['reviewedSum'],
                'correctDrift' => $history['correctSum'] - $dailyStats['correctSum'],
                'reviewAttempts' => $attempts,
                'closedSessionItemsCount' => $sessionItemsClosed,
            ];
        });
    }

    /**
     * @param array<string, bool> $existing
     * @param list<string> $warnings
     * @return array<string, mixed>
     */
    private function auditGrowthTables(array $existing, bool $isMysql, array &$warnings): array
    {
        $now = $isMysql ? 'UTC_TIMESTAMP()' : "datetime('now')";
        $older = static fn(int $days): string => $isMysql
            ? "UTC_TIMESTAMP() - INTERVAL {$days} DAY"
            : "datetime('now', '-{$days} days')";
        $byteLen = static fn(string $col): string => $isMysql
            ? "OCTET_LENGTH(COALESCE({$col}, ''))"
            : "LENGTH(CAST(COALESCE({$col}, '') AS BLOB))";

        $out = [];
        foreach (self::GROWTH_TABLES as $table) {
            if (!isset($existing[$table])) {
                $out[$table] = ['available' => false];
                continue;
            }
            $out[$table] = $this->runSafe($warnings, "growth:{$table}", ['available' => false], function () use ($table, $now, $older, $byteLen): array {
                $timeCol = $table === 'rate_limits' ? 'window_started_at' : 'created_at';
                $cut1 = $older(1);
                $cut7 = $older(7);
                $cut30 = $older(30);
                $r = $this->pdo->query(
                    "SELECT COUNT(*) AS total_rows,
                            COALESCE(SUM(CASE WHEN {$timeCol} >= {$cut1} THEN 1 ELSE 0 END), 0) AS rows_24h,
                            COALESCE(SUM(CASE WHEN {$timeCol} >= {$cut7} THEN 1 ELSE 0 END), 0) AS rows_7d,
                            COALESCE(SUM(CASE WHEN {$timeCol} >= {$cut30} THEN 1 ELSE 0 END), 0) AS rows_30d,
                            MIN({$timeCol}) AS oldest_at,
                            MAX({$timeCol}) AS newest_at
                     FROM {$table}"
                )->fetch(PDO::FETCH_ASSOC) ?: [];

                $extra = [];
                if ($table === 'access_tokens' || $table === 'refresh_tokens') {
                    $extra['expiredOrRevoked'] = (int) $this->pdo->query(
                        "SELECT COUNT(*) FROM {$table} WHERE expires_at < {$now} OR revoked_at IS NOT NULL"
                    )->fetchColumn();
                } elseif ($table === 'rate_limits') {
                    $cut2 = $older(2);
                    $extra['staleOver2d'] = (int) $this->pdo->query(
                        "SELECT COUNT(*) FROM rate_limits WHERE window_started_at < {$cut2} AND (blocked_until IS NULL OR blocked_until < {$now})"
                    )->fetchColumn();
                } elseif ($table === 'sync_operations') {
                    $cut2 = $older(2);
                    $lenExpr = $byteLen('result_json');
                    $sr = $this->pdo->query(
                        "SELECT COALESCE(SUM(CASE WHEN created_at < {$cut2} THEN 1 ELSE 0 END), 0) AS older_48h,
                                COALESCE(SUM({$lenExpr}), 0) AS result_bytes
                         FROM sync_operations"
                    )->fetch(PDO::FETCH_ASSOC) ?: [];
                    $extra['olderThan48h'] = (int) ($sr['older_48h'] ?? 0);
                    $extra['resultJsonBytes'] = (int) ($sr['result_bytes'] ?? 0);
                } elseif ($table === 'sync_change_log') {
                    $lenExpr = $byteLen('payload_json');
                    $cut14 = $older(14);
                    $sr = $this->pdo->query(
                        "SELECT COALESCE(SUM({$lenExpr}), 0) AS payload_bytes,
                                COALESCE(SUM(CASE WHEN entity_type = 'review_history' THEN 1 ELSE 0 END), 0) AS review_history_rows,
                                COALESCE(SUM(CASE WHEN entity_type = 'review_history' AND created_at < {$cut14} THEN 1 ELSE 0 END), 0) AS review_history_older_14d,
                                MIN(CASE WHEN entity_type = 'review_history' THEN seq ELSE NULL END) AS oldest_history_seq
                         FROM sync_change_log"
                    )->fetch(PDO::FETCH_ASSOC) ?: [];
                    $extra['payloadJsonBytes'] = (int) ($sr['payload_bytes'] ?? 0);
                    $extra['reviewHistoryRows'] = (int) ($sr['review_history_rows'] ?? 0);
                    $extra['reviewHistoryOlderThan14d'] = (int) ($sr['review_history_older_14d'] ?? 0);
                    $extra['oldestHistorySeq'] = $sr['oldest_history_seq'] !== null ? (int) $sr['oldest_history_seq'] : null;
                } elseif ($table === 'vocabulary_changes') {
                    $lenExpr = $byteLen('payload_json');
                    $extra['payloadJsonBytes'] = (int) $this->pdo->query(
                        "SELECT COALESCE(SUM({$lenExpr}), 0) FROM vocabulary_changes"
                    )->fetchColumn();
                }

                $rows7d = (int) ($r['rows_7d'] ?? 0);
                $rows30d = (int) ($r['rows_30d'] ?? 0);
                return array_merge([
                    'available' => true,
                    'totalRows' => (int) ($r['total_rows'] ?? 0),
                    'rowsLast24h' => (int) ($r['rows_24h'] ?? 0),
                    'rowsLast7d' => $rows7d,
                    'rowsLast30d' => $rows30d,
                    'avgRowsPerDay7d' => round($rows7d / 7, 2),
                    'avgRowsPerDay30d' => round($rows30d / 30, 2),
                    'oldestAt' => $r['oldest_at'] !== null ? (string) $r['oldest_at'] : null,
                    'newestAt' => $r['newest_at'] !== null ? (string) $r['newest_at'] : null,
                ], $extra);
            });
        }
        return $out;
    }

    /**
     * @param array<string, bool> $existing
     * @param list<string> $warnings
     * @return array<string, mixed>
     */
    private function auditDualIdSummary(array $existing, array &$warnings): array
    {
        return $this->runSafe($warnings, 'dualIdSummary', ['available' => false], function () use ($existing): array {
            $trMismatch = 0;
            if (isset($existing['translations'], $existing['concepts'])) {
                $trMismatch = (int) $this->pdo->query(
                    'SELECT COUNT(*)
                     FROM translations t
                     LEFT JOIN concepts es_c ON es_c.id = t.es_id
                     LEFT JOIN concepts fa_c ON fa_c.id = t.fa_id
                     WHERE es_c.id IS NULL OR fa_c.id IS NULL
                        OR es_c.public_id <> t.es_public_id
                        OR fa_c.public_id <> t.fa_public_id'
                )->fetchColumn();
            }
            $relMismatch = 0;
            if (isset($existing['concept_relations'], $existing['concepts'])) {
                $relMismatch = (int) $this->pdo->query(
                    'SELECT COUNT(*)
                     FROM concept_relations r
                     LEFT JOIN concepts src ON src.id = r.source_concept_id
                     LEFT JOIN concepts tgt ON tgt.id = r.target_concept_id
                     WHERE src.id IS NULL OR tgt.id IS NULL
                        OR src.public_id <> r.source_concept_public_id
                        OR tgt.public_id <> r.target_concept_public_id'
                )->fetchColumn();
            }
            return [
                'available' => true,
                'translationsMismatches' => $trMismatch,
                'conceptRelationsMismatches' => $relMismatch,
            ];
        });
    }

    /**
     * @param array<string, bool> $existing
     * @param list<string> $warnings
     * @return array<string, mixed>
     */
    private function auditG23RollbackSafety(array $existing, bool $isMysql, array &$warnings): array
    {
        $fallback = [
            'available' => false,
            'latestRevision' => null,
            'latestSeedVersion' => null,
            'g23RestoreTableExists' => false,
            'g23RestoreRowCount' => 0,
            'g23RestoreBlobBytes' => 0,
            'undoCurrentlyActive' => false,
        ];
        return $this->runSafe($warnings, 'g23RollbackSafety', $fallback, function () use ($existing, $isMysql): array {
            $latestRev = null;
            $latestSeed = null;
            if (isset($existing['vocabulary_revisions'])) {
                $r = $this->pdo->query(
                    'SELECT revision_number, seed_version FROM vocabulary_revisions ORDER BY revision_number DESC LIMIT 1'
                )->fetch(PDO::FETCH_ASSOC);
                if (is_array($r)) {
                    $latestRev = (int) $r['revision_number'];
                    $latestSeed = $r['seed_version'] !== null ? (string) $r['seed_version'] : null;
                }
            }
            $hasRestore = isset($existing['g23_restore']);
            $restoreRows = 0;
            $restoreBytes = 0;
            if ($hasRestore) {
                $lenExpr = $isMysql ? 'OCTET_LENGTH(before_rows)' : 'LENGTH(before_rows)';
                $r = $this->pdo->query(
                    "SELECT COUNT(*) AS cnt, COALESCE(SUM({$lenExpr}), 0) AS bytes FROM g23_restore"
                )->fetch(PDO::FETCH_ASSOC) ?: [];
                $restoreRows = (int) ($r['cnt'] ?? 0);
                $restoreBytes = (int) ($r['bytes'] ?? 0);
            }
            return [
                'available' => true,
                'latestRevision' => $latestRev,
                'latestSeedVersion' => $latestSeed,
                'g23RestoreTableExists' => $hasRestore,
                'g23RestoreRowCount' => $restoreRows,
                'g23RestoreBlobBytes' => $restoreBytes,
                'undoCurrentlyActive' => ($latestSeed === 'g23_apply' && $hasRestore && $restoreRows > 0),
            ];
        });
    }

    /**
     * @param list<string> $warnings
     * @return list<array<string, mixed>>
     */
    private function collectMysqlTables(array &$warnings): array
    {
        return $this->runSafe($warnings, 'tables', [], function (): array {
            $stmt = $this->pdo->query(
                'SELECT TABLE_NAME AS table_name,
                        COALESCE(ENGINE, \'\') AS engine,
                        COALESCE(TABLE_ROWS, 0) AS table_rows,
                        COALESCE(DATA_LENGTH, 0) AS data_bytes,
                        COALESCE(INDEX_LENGTH, 0) AS index_bytes,
                        COALESCE(DATA_FREE, 0) AS free_bytes
                 FROM information_schema.TABLES
                 WHERE TABLE_SCHEMA = DATABASE()
                 ORDER BY (COALESCE(DATA_LENGTH, 0) + COALESCE(INDEX_LENGTH, 0)) DESC, TABLE_NAME ASC'
            );
            $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
            return array_map(static function (array $r): array {
                $data = (int) $r['data_bytes'];
                $index = (int) $r['index_bytes'];
                return [
                    'tableName' => (string) $r['table_name'],
                    'engine' => (string) $r['engine'],
                    'rows' => (int) $r['table_rows'],
                    'dataBytes' => $data,
                    'indexBytes' => $index,
                    'freeBytes' => (int) $r['free_bytes'],
                    'totalBytes' => $data + $index,
                ];
            }, $rows);
        });
    }

    /**
     * @param list<string> $warnings
     * @return list<array<string, mixed>>
     */
    private function collectSqliteTables(array &$warnings): array
    {
        return $this->runSafe($warnings, 'tables', [], function (): array {
            $names = $this->pdo->query(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC"
            )->fetchAll(PDO::FETCH_COLUMN) ?: [];
            $out = [];
            foreach ($names as $rawName) {
                $name = (string) $rawName;
                if (!preg_match('/^[A-Za-z0-9_]+$/', $name)) {
                    continue;
                }
                $count = (int) $this->pdo->query("SELECT COUNT(*) FROM \"{$name}\"")->fetchColumn();
                $out[] = [
                    'tableName' => $name,
                    'engine' => 'SQLite',
                    'rows' => $count,
                    'dataBytes' => 0,
                    'indexBytes' => 0,
                    'freeBytes' => 0,
                    'totalBytes' => 0,
                ];
            }
            return $out;
        });
    }

    /**
     * @template T
     * @param list<string> $warnings
     * @param T $fallback
     * @param callable(): T $fn
     * @return T
     */
    private function runSafe(array &$warnings, string $section, mixed $fallback, callable $fn): mixed
    {
        try {
            return $fn();
        } catch (Throwable $e) {
            $warnings[] = $section . ': unavailable (' . $e::class . ')';
            return $fallback;
        }
    }
}
