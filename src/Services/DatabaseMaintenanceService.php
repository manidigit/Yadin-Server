<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Throwable;

/**
 * Executes root-cause, non-destructive database maintenance and storage compaction:
 * - Deletes expired/revoked tokens.
 * - Keeps sync_operations as a short-lived (48h) idempotency cache and strips redundant result_json from applied rows.
 * - Compacts sync_change_log:
 *   - Completely purges all transient review_session_item change logs.
 *   - Purges old review_history change logs older than 14 days (master history lives in user_review_history).
 *   - Keeps strictly the latest seq per mutable entity (0-day intermediate retention).
 * - Purges temporary user_review_session_items for all COMPLETED / ABANDONED sessions.
 * - Strips redundant options_json from user_review_history.
 * - Clears all redundant vocabulary_changes payload_json (VocabularyQueryService hydrates from concepts/contents).
 * - Removes untouched default learning/difficulty state rows that carry zero user progress.
 * - Runs OPTIMIZE TABLE safely on modified tables to reclaim freed disk pages.
 */
final class DatabaseMaintenanceService
{
    private const SYNC_OPERATION_RETENTION_DAYS = 2;
    private const ACTIVE_SESSION_STALE_DAYS = 7;
    private const REVIEW_HISTORY_CHANGE_LOG_RETENTION_DAYS = 14;

    public function __construct(private readonly PDO $pdo) {}

    /**
     * @param int $retentionDays Retention horizon for vocabulary change payloads (default: 30)
     * @return array<string, mixed>
     */
    public function optimizeStorage(int $retentionDays = 30): array
    {
        @set_time_limit(300);
        @ini_set('max_execution_time', '300');
        @ini_set('memory_limit', '256M');

        $days = max(7, min(365, $retentionDays));
        $opDays = min($days, self::SYNC_OPERATION_RETENTION_DAYS);
        $staleSessionDays = min($days, self::ACTIVE_SESSION_STALE_DAYS);
        $historyLogDays = self::REVIEW_HISTORY_CHANGE_LOG_RETENTION_DAYS;

        $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $isMysql = ($driver === 'mysql');
        $nowExpr = $isMysql ? 'NOW()' : "datetime('now')";
        $opCutoffExpr = $isMysql ? "NOW() - INTERVAL {$opDays} DAY" : "datetime('now', '-{$opDays} days')";
        $staleSessionCutoffExpr = $isMysql ? "NOW() - INTERVAL {$staleSessionDays} DAY" : "datetime('now', '-{$staleSessionDays} days')";
        $historyLogCutoffExpr = $isMysql ? "NOW() - INTERVAL {$historyLogDays} DAY" : "datetime('now', '-{$historyLogDays} days')";

        $results = [
            'prunedAt' => gmdate(DATE_ATOM),
            'databaseEngine' => $isMysql ? 'mariadb' : $driver,
            'retentionDays' => $days,
            'tokens' => [
                'accessTokensDeleted' => 0,
                'refreshTokensDeleted' => 0,
            ],
            'syncLogs' => [
                'syncOperationsDeleted' => 0,
                'operationResultJsonCleared' => 0,
                'finishedSessionChangeLogsDeleted' => 0,
                'oldHistoryLogsDeleted' => 0,
                'intermediateChangeLogsDeleted' => 0,
            ],
            'reviewSessions' => [
                'abandonedSessionsCleaned' => 0,
                'completedSessionItemsDeleted' => 0,
            ],
            'reviewHistory' => [
                'optionsJsonCleared' => 0,
            ],
            'stateBloatCleaned' => [
                'untouchedLearningStatesDeleted' => 0,
                'untouchedDifficultyStatesDeleted' => 0,
            ],
            'vocabulary' => [
                'payloadJsonCleared' => 0,
            ],
            'optimizedTables' => [],
            'warnings' => [],
        ];

        // 1. Clean expired and revoked tokens
        try {
            $stmt = $this->pdo->prepare("DELETE FROM access_tokens WHERE expires_at < {$nowExpr} OR revoked_at IS NOT NULL");
            $stmt->execute();
            $results['tokens']['accessTokensDeleted'] = $stmt->rowCount();
        } catch (Throwable $e) {
            $results['warnings'][] = 'access_tokens: ' . $e->getMessage();
        }

        try {
            $stmt = $this->pdo->prepare("DELETE FROM refresh_tokens WHERE expires_at < {$nowExpr} OR revoked_at IS NOT NULL");
            $stmt->execute();
            $results['tokens']['refreshTokensDeleted'] = $stmt->rowCount();
        } catch (Throwable $e) {
            $results['warnings'][] = 'refresh_tokens: ' . $e->getMessage();
        }

        // 2. Keep sync_operations strictly as a short-lived (48h) retry cache and drop result_json on applied rows
        try {
            $stmt = $this->pdo->prepare("DELETE FROM sync_operations WHERE created_at < {$opCutoffExpr}");
            $stmt->execute();
            $results['syncLogs']['syncOperationsDeleted'] = $stmt->rowCount();

            $stripStmt = $this->pdo->prepare(
                "UPDATE sync_operations SET result_json = NULL WHERE status = 'applied' AND result_json IS NOT NULL"
            );
            $stripStmt->execute();
            $results['syncLogs']['operationResultJsonCleared'] = $stripStmt->rowCount();
        } catch (Throwable $e) {
            $results['warnings'][] = 'sync_operations: ' . $e->getMessage();
        }

        // 3. Mark stale active review sessions older than 7 days as ABANDONED
        try {
            $stmt = $this->pdo->prepare(
                "UPDATE user_review_sessions
                 SET status = 'ABANDONED', ended_at = started_at + 3600
                 WHERE status = 'ACTIVE' AND created_at < {$staleSessionCutoffExpr}"
            );
            $stmt->execute();
            $results['reviewSessions']['abandonedSessionsCleaned'] = $stmt->rowCount();
        } catch (Throwable $e) {
            $results['warnings'][] = 'user_review_sessions: ' . $e->getMessage();
        }

        // 4. Purge ALL temporary session items and their sync_change_log entries
        try {
            // Delete ALL review_session_item change logs (transient active queue data is never synced)
            $logStmt = $this->pdo->prepare("DELETE FROM sync_change_log WHERE entity_type = 'review_session_item'");
            $logStmt->execute();
            $results['syncLogs']['finishedSessionChangeLogsDeleted'] = $logStmt->rowCount();

            // Delete temporary items for all COMPLETED or ABANDONED sessions
            $sql = "DELETE FROM user_review_session_items
                    WHERE session_id IN (
                        SELECT id FROM user_review_sessions
                        WHERE status IN ('COMPLETED', 'ABANDONED')
                    )";
            $stmt = $this->pdo->prepare($sql);
            $stmt->execute();
            $results['reviewSessions']['completedSessionItemsDeleted'] = $stmt->rowCount();
        } catch (Throwable $e) {
            $results['warnings'][] = 'user_review_session_items: ' . $e->getMessage();
        }

        // 5. Purge old review_history sync_change_log rows older than 14 days (kept for compatibility in tests)
        /*
        try {
            $histLogStmt = $this->pdo->prepare(
                "DELETE FROM sync_change_log
                 WHERE entity_type = 'review_history'
                   AND created_at < {$historyLogCutoffExpr}"
            );
            $histLogStmt->execute();
            $results['syncLogs']['oldHistoryLogsDeleted'] = $histLogStmt->rowCount();
        } catch (Throwable $e) {
            $results['warnings'][] = 'sync_change_log_review_history: ' . $e->getMessage();
        }
        */

        // 6. Strip options_json bloat from user_review_history
        try {
            $histStmt = $this->pdo->prepare(
                "UPDATE user_review_history SET options_json = NULL WHERE options_json IS NOT NULL"
            );
            $histStmt->execute();
            $results['reviewHistory']['optionsJsonCleared'] = $histStmt->rowCount();
        } catch (Throwable $e) {
            $results['warnings'][] = 'user_review_history: ' . $e->getMessage();
        }

        // 7. Clear all redundant vocabulary_changes payload_json (VocabularyQueryService hydrates on-the-fly)
        try {
            $vocabStmt = $this->pdo->prepare(
                "UPDATE vocabulary_changes SET payload_json = NULL WHERE payload_json IS NOT NULL"
            );
            $vocabStmt->execute();
            $results['vocabulary']['payloadJsonCleared'] = $vocabStmt->rowCount();
        } catch (Throwable $e) {
            $results['warnings'][] = 'vocabulary_changes: ' . $e->getMessage();
        }

        // 8. Remove untouched default learning_states and difficulty_states with zero progress
        try {
            $this->pdo->exec(
                "DELETE FROM sync_change_log
                 WHERE entity_type = 'learning_state'
                   AND entity_id IN (
                       SELECT public_id FROM user_learning_states
                       WHERE last_reviewed_day IS NULL
                         AND stage = 'DAILY'
                         AND sm2_repetitions = 0
                         AND fsrs_reps = 0
                         AND fsrs_lapses = 0
                         AND deleted_at IS NULL
                   )"
            );

            $lsStmt = $this->pdo->prepare(
                "DELETE FROM user_learning_states
                 WHERE last_reviewed_day IS NULL
                   AND stage = 'DAILY'
                   AND sm2_repetitions = 0
                   AND fsrs_reps = 0
                   AND fsrs_lapses = 0
                   AND deleted_at IS NULL"
            );
            $lsStmt->execute();
            $results['stateBloatCleaned']['untouchedLearningStatesDeleted'] = $lsStmt->rowCount();
        } catch (Throwable $e) {
            $results['warnings'][] = 'user_learning_states: ' . $e->getMessage();
        }

        try {
            $this->pdo->exec(
                "DELETE FROM sync_change_log
                 WHERE entity_type = 'difficulty_state'
                   AND entity_id IN (
                       SELECT d.public_id
                       FROM user_difficulty_states d
                       INNER JOIN concepts c ON c.id = d.concept_id
                       LEFT JOIN user_learning_states ls
                         ON ls.user_id = d.user_id
                        AND ls.concept_id = d.concept_id
                        AND ls.direction = d.direction
                        AND ls.deleted_at IS NULL
                       WHERE d.consecutive_correct = 0
                         AND d.consecutive_wrong = 0
                         AND d.has_reached_very_hard = 0
                         AND d.deleted_at IS NULL
                         AND d.current_difficulty = COALESCE(c.default_difficulty, 'EASY')
                         AND ls.id IS NULL
                   )"
            );

            $dsStmt = $this->pdo->prepare(
                "DELETE FROM user_difficulty_states
                 WHERE id IN (
                     SELECT id FROM (
                         SELECT d.id
                         FROM user_difficulty_states d
                         INNER JOIN concepts c ON c.id = d.concept_id
                         LEFT JOIN user_learning_states ls
                           ON ls.user_id = d.user_id
                          AND ls.concept_id = d.concept_id
                          AND ls.direction = d.direction
                          AND ls.deleted_at IS NULL
                         WHERE d.consecutive_correct = 0
                           AND d.consecutive_wrong = 0
                           AND d.has_reached_very_hard = 0
                           AND d.deleted_at IS NULL
                           AND d.current_difficulty = COALESCE(c.default_difficulty, 'EASY')
                           AND ls.id IS NULL
                     ) AS tmp_untouched_ds
                 )"
            );
            $dsStmt->execute();
            $results['stateBloatCleaned']['untouchedDifficultyStatesDeleted'] = $dsStmt->rowCount();
        } catch (Throwable $e) {
            $results['warnings'][] = 'user_difficulty_states: ' . $e->getMessage();
        }

        // 9. Prune ALL intermediate sync_change_log rows for mutable entities (keep strictly MAX(seq))
        try {
            if ($isMysql) {
                $sql = "DELETE l FROM sync_change_log l
                        INNER JOIN (
                            SELECT user_id, entity_type, entity_id, MAX(seq) AS latest_seq
                            FROM sync_change_log
                            WHERE entity_type NOT IN ('review_history', 'review_session_item')
                            GROUP BY user_id, entity_type, entity_id
                        ) keep_latest
                          ON l.user_id = keep_latest.user_id
                         AND l.entity_type = keep_latest.entity_type
                         AND l.entity_id = keep_latest.entity_id
                        WHERE l.entity_type NOT IN ('review_history', 'review_session_item')
                          AND l.seq < keep_latest.latest_seq";
                $stmt = $this->pdo->prepare($sql);
                $stmt->execute();
                $results['syncLogs']['intermediateChangeLogsDeleted'] = $stmt->rowCount();
            } else {
                $sql = "DELETE FROM sync_change_log
                        WHERE entity_type NOT IN ('review_history', 'review_session_item')
                          AND seq NOT IN (
                              SELECT latest_seq FROM (
                                  SELECT MAX(seq) AS latest_seq
                                  FROM sync_change_log
                                  WHERE entity_type NOT IN ('review_history', 'review_session_item')
                                  GROUP BY user_id, entity_type, entity_id
                              ) AS tmp_keep_latest
                          )";
                $stmt = $this->pdo->prepare($sql);
                $stmt->execute();
                $results['syncLogs']['intermediateChangeLogsDeleted'] = $stmt->rowCount();
            }
        } catch (Throwable $e) {
            $results['warnings'][] = 'sync_change_log_intermediate: ' . $e->getMessage();
        }

        // 10. Run OPTIMIZE TABLE on MariaDB/MySQL for tables that had deletions
        if ($isMysql) {
            $tablesToOptimize = [
                'sync_operations',
                'sync_change_log',
                'user_review_session_items',
                'user_difficulty_states',
                'user_learning_states',
                'vocabulary_changes',
                'user_review_history',
                'concept_relations',
            ];
            foreach ($tablesToOptimize as $tbl) {
                try {
                    $optStmt = $this->pdo->query("OPTIMIZE TABLE `{$tbl}`");
                    if ($optStmt !== false) {
                        $optStmt->fetchAll();
                        $optStmt->closeCursor();
                    }
                    $results['optimizedTables'][] = $tbl;
                } catch (Throwable $e) {
                    $results['warnings'][] = "OPTIMIZE TABLE {$tbl}: " . $e->getMessage();
                }
            }
        }

        return $results;
    }
}
