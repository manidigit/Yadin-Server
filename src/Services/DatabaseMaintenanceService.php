<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Throwable;

/**
 * Executes root-cause, non-destructive database maintenance and storage compaction:
 * - Deletes expired/revoked tokens.
 * - Keeps sync_operations as a short-lived (48h) idempotency cache and strips redundant result_json from applied rows.
 * - Compacts sync_change_log immediately to strictly the latest seq per mutable entity (0-day intermediate retention)
 *   while preserving 100% of append-only review_history.
 * - Purges temporary user_review_session_items (and their sync_change_log entries) for all COMPLETED / ABANDONED sessions.
 * - Removes untouched default learning/difficulty state rows that carry zero user progress.
 * - Runs OPTIMIZE TABLE on InnoDB tables to reclaim freed disk pages.
 */
final class DatabaseMaintenanceService
{
    private const SYNC_OPERATION_RETENTION_DAYS = 2;
    private const ACTIVE_SESSION_STALE_DAYS = 7;

    public function __construct(private readonly PDO $pdo) {}

    /**
     * @param int $retentionDays Retention horizon for vocabulary change payloads (default: 30)
     * @return array<string, mixed>
     */
    public function optimizeStorage(int $retentionDays = 30): array
    {
        $days = max(7, min(365, $retentionDays));
        $opDays = min($days, self::SYNC_OPERATION_RETENTION_DAYS);
        $staleSessionDays = min($days, self::ACTIVE_SESSION_STALE_DAYS);

        $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $isMysql = ($driver === 'mysql');
        $nowExpr = $isMysql ? 'NOW()' : "datetime('now')";
        $cutoffExpr = $isMysql ? "NOW() - INTERVAL {$days} DAY" : "datetime('now', '-{$days} days')";
        $opCutoffExpr = $isMysql ? "NOW() - INTERVAL {$opDays} DAY" : "datetime('now', '-{$opDays} days')";
        $staleSessionCutoffExpr = $isMysql ? "NOW() - INTERVAL {$staleSessionDays} DAY" : "datetime('now', '-{$staleSessionDays} days')";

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
                'intermediateChangeLogsDeleted' => 0,
                'finishedSessionChangeLogsDeleted' => 0,
            ],
            'reviewSessions' => [
                'abandonedSessionsCleaned' => 0,
                'completedSessionItemsDeleted' => 0,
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

        // 4. Purge ALL temporary session items (and their sync_change_log entries) for COMPLETED / ABANDONED sessions
        try {
            if ($isMysql) {
                $delLogSql = "DELETE l FROM sync_change_log l
                              INNER JOIN user_review_session_items i
                                ON l.user_id = i.user_id
                               AND l.entity_type = 'review_session_item'
                               AND l.entity_id = i.public_id
                              INNER JOIN user_review_sessions s ON i.session_id = s.id
                              WHERE s.status IN ('COMPLETED', 'ABANDONED')";
                $logStmt = $this->pdo->prepare($delLogSql);
                $logStmt->execute();
                $results['syncLogs']['finishedSessionChangeLogsDeleted'] += $logStmt->rowCount();

                $sql = "DELETE i FROM user_review_session_items i
                        INNER JOIN user_review_sessions s ON i.session_id = s.id
                        WHERE s.status IN ('COMPLETED', 'ABANDONED')";
                $stmt = $this->pdo->prepare($sql);
                $stmt->execute();
                $results['reviewSessions']['completedSessionItemsDeleted'] = $stmt->rowCount();

                $orphanLogSql = "DELETE l FROM sync_change_log l
                                 LEFT JOIN user_review_session_items i
                                   ON l.user_id = i.user_id AND l.entity_id = i.public_id
                                 WHERE l.entity_type = 'review_session_item'
                                   AND i.id IS NULL";
                $orphanStmt = $this->pdo->prepare($orphanLogSql);
                $orphanStmt->execute();
                $results['syncLogs']['finishedSessionChangeLogsDeleted'] += $orphanStmt->rowCount();
            } else {
                $logSql = "DELETE FROM sync_change_log
                           WHERE entity_type = 'review_session_item'
                             AND entity_id IN (
                                 SELECT i.public_id FROM user_review_session_items i
                                 INNER JOIN user_review_sessions s ON i.session_id = s.id
                                 WHERE s.status IN ('COMPLETED', 'ABANDONED')
                             )";
                $logStmt = $this->pdo->prepare($logSql);
                $logStmt->execute();
                $results['syncLogs']['finishedSessionChangeLogsDeleted'] += $logStmt->rowCount();

                $sql = "DELETE FROM user_review_session_items
                        WHERE session_id IN (
                            SELECT id FROM user_review_sessions
                            WHERE status IN ('COMPLETED', 'ABANDONED')
                        )";
                $stmt = $this->pdo->prepare($sql);
                $stmt->execute();
                $results['reviewSessions']['completedSessionItemsDeleted'] = $stmt->rowCount();

                $orphanSql = "DELETE FROM sync_change_log
                              WHERE entity_type = 'review_session_item'
                                AND entity_id NOT IN (SELECT public_id FROM user_review_session_items)";
                $orphanStmt = $this->pdo->prepare($orphanSql);
                $orphanStmt->execute();
                $results['syncLogs']['finishedSessionChangeLogsDeleted'] += $orphanStmt->rowCount();
            }
        } catch (Throwable $e) {
            $results['warnings'][] = 'user_review_session_items: ' . $e->getMessage();
        }

        // 5. Remove untouched default learning_states and difficulty_states with zero progress
        try {
            if ($isMysql) {
                $this->pdo->exec(
                    "DELETE l FROM sync_change_log l
                     INNER JOIN user_learning_states s
                       ON l.user_id = s.user_id
                      AND l.entity_type = 'learning_state'
                      AND l.entity_id = s.public_id
                     WHERE s.last_reviewed_day IS NULL
                       AND s.stage = 'DAILY'
                       AND s.sm2_repetitions = 0
                       AND s.fsrs_reps = 0
                       AND s.fsrs_lapses = 0
                       AND s.deleted_at IS NULL"
                );
            } else {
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
            }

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
            if ($isMysql) {
                $this->pdo->exec(
                    "DELETE l FROM sync_change_log l
                     INNER JOIN user_difficulty_states d
                       ON l.user_id = d.user_id
                      AND l.entity_type = 'difficulty_state'
                      AND l.entity_id = d.public_id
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
                       AND ls.id IS NULL"
                );

                $dsStmt = $this->pdo->prepare(
                    "DELETE d FROM user_difficulty_states d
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
                       AND ls.id IS NULL"
                );
                $dsStmt->execute();
                $results['stateBloatCleaned']['untouchedDifficultyStatesDeleted'] = $dsStmt->rowCount();
            } else {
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
                     )"
                );
                $dsStmt->execute();
                $results['stateBloatCleaned']['untouchedDifficultyStatesDeleted'] = $dsStmt->rowCount();
            }
        } catch (Throwable $e) {
            $results['warnings'][] = 'user_difficulty_states: ' . $e->getMessage();
        }

        // 6. Immediately prune ALL intermediate sync_change_log rows for mutable entities (keep strictly MAX(seq))
        // Note: review_history is strictly excluded as it is immutable append-only.
        try {
            if ($isMysql) {
                $sql = "DELETE l FROM sync_change_log l
                        INNER JOIN (
                            SELECT user_id, entity_type, entity_id, MAX(seq) AS latest_seq
                            FROM sync_change_log
                            WHERE entity_type <> 'review_history'
                            GROUP BY user_id, entity_type, entity_id
                        ) keep_latest
                          ON l.user_id = keep_latest.user_id
                         AND l.entity_type = keep_latest.entity_type
                         AND l.entity_id = keep_latest.entity_id
                        WHERE l.seq < keep_latest.latest_seq";
                $stmt = $this->pdo->prepare($sql);
                $stmt->execute();
                $results['syncLogs']['intermediateChangeLogsDeleted'] = $stmt->rowCount();
            } else {
                $sql = "DELETE FROM sync_change_log
                        WHERE entity_type <> 'review_history'
                          AND seq NOT IN (
                              SELECT MAX(seq)
                              FROM sync_change_log
                              WHERE entity_type <> 'review_history'
                              GROUP BY user_id, entity_type, entity_id
                          )";
                $stmt = $this->pdo->prepare($sql);
                $stmt->execute();
                $results['syncLogs']['intermediateChangeLogsDeleted'] = $stmt->rowCount();
            }
        } catch (Throwable $e) {
            $results['warnings'][] = 'sync_change_log: ' . $e->getMessage();
        }

        // 7. Clear redundant vocabulary_changes payload_json older than cutoff
        try {
            $stmt = $this->pdo->prepare("UPDATE vocabulary_changes SET payload_json = NULL WHERE payload_json IS NOT NULL AND created_at < {$cutoffExpr}");
            $stmt->execute();
            $results['vocabulary']['payloadJsonCleared'] = $stmt->rowCount();
        } catch (Throwable $e) {
            $results['warnings'][] = 'vocabulary_changes: ' . $e->getMessage();
        }

        // 8. Run OPTIMIZE TABLE on MariaDB/MySQL to reclaim disk space
        if ($isMysql) {
            $tablesToOptimize = [
                'sync_operations',
                'sync_change_log',
                'user_review_session_items',
                'user_difficulty_states',
                'user_learning_states',
                'vocabulary_changes',
                'contents',
                'access_tokens',
                'refresh_tokens',
                'user_review_history',
            ];
            foreach ($tablesToOptimize as $tbl) {
                try {
                    $stmt = $this->pdo->query("OPTIMIZE TABLE `{$tbl}`");
                    if ($stmt !== false) {
                        $stmt->fetchAll();
                        $stmt->closeCursor();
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
