<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Throwable;

/**
 * Executes safe, non-destructive database maintenance and storage pruning.
 * Eliminates expired tokens, dead sync logs, and temporary items of completed/abandoned sessions.
 * Preserves 100% of vocabulary, active learning progress, user settings, and review history.
 */
final class DatabaseMaintenanceService
{
    public function __construct(private readonly PDO $pdo) {}

    /**
     * @param int $retentionDays Days of operational log history to retain (default: 30)
     * @return array<string, mixed>
     */
    public function optimizeStorage(int $retentionDays = 30): array
    {
        $days = max(7, min(365, $retentionDays));
        $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $isMysql = ($driver === 'mysql');
        $nowExpr = $isMysql ? 'NOW()' : "datetime('now')";
        $cutoffExpr = $isMysql ? "NOW() - INTERVAL {$days} DAY" : "datetime('now', '-{$days} days')";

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
                'intermediateChangeLogsDeleted' => 0,
            ],
            'reviewSessions' => [
                'abandonedSessionsCleaned' => 0,
                'completedSessionItemsDeleted' => 0,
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

        // 2. Prune old sync_operations (older than cutoff)
        try {
            $stmt = $this->pdo->prepare("DELETE FROM sync_operations WHERE created_at < {$cutoffExpr}");
            $stmt->execute();
            $results['syncLogs']['syncOperationsDeleted'] = $stmt->rowCount();
        } catch (Throwable $e) {
            $results['warnings'][] = 'sync_operations: ' . $e->getMessage();
        }

        // 3. Prune intermediate sync_change_log rows for mutable entities older than cutoff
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
                        WHERE l.seq < keep_latest.latest_seq
                          AND l.created_at < {$cutoffExpr}";
                $stmt = $this->pdo->prepare($sql);
                $stmt->execute();
                $results['syncLogs']['intermediateChangeLogsDeleted'] = $stmt->rowCount();
            } else {
                $sql = "DELETE FROM sync_change_log
                        WHERE entity_type <> 'review_history'
                          AND created_at < {$cutoffExpr}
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

        // 4. Mark stale active review sessions older than cutoff as ABANDONED
        try {
            $stmt = $this->pdo->prepare("UPDATE user_review_sessions SET status = 'ABANDONED', ended_at = started_at + 3600 WHERE status = 'ACTIVE' AND created_at < {$cutoffExpr}");
            $stmt->execute();
            $results['reviewSessions']['abandonedSessionsCleaned'] = $stmt->rowCount();
        } catch (Throwable $e) {
            $results['warnings'][] = 'user_review_sessions: ' . $e->getMessage();
        }

        // 5. Prune temporary items of completed/abandoned review sessions older than cutoff
        try {
            if ($isMysql) {
                $sql = "DELETE i FROM user_review_session_items i
                        INNER JOIN user_review_sessions s ON i.session_id = s.id
                        WHERE s.status IN ('COMPLETED', 'ABANDONED')
                          AND s.created_at < {$cutoffExpr}";
                $stmt = $this->pdo->prepare($sql);
                $stmt->execute();
                $results['reviewSessions']['completedSessionItemsDeleted'] = $stmt->rowCount();
            } else {
                $sql = "DELETE FROM user_review_session_items
                        WHERE session_id IN (
                            SELECT id FROM user_review_sessions
                            WHERE status IN ('COMPLETED', 'ABANDONED')
                              AND created_at < {$cutoffExpr}
                        )";
                $stmt = $this->pdo->prepare($sql);
                $stmt->execute();
                $results['reviewSessions']['completedSessionItemsDeleted'] = $stmt->rowCount();
            }
        } catch (Throwable $e) {
            $results['warnings'][] = 'user_review_session_items: ' . $e->getMessage();
        }

        // 6. Clear redundant vocabulary_changes payload_json older than cutoff
        try {
            $stmt = $this->pdo->prepare("UPDATE vocabulary_changes SET payload_json = NULL WHERE payload_json IS NOT NULL AND created_at < {$cutoffExpr}");
            $stmt->execute();
            $results['vocabulary']['payloadJsonCleared'] = $stmt->rowCount();
        } catch (Throwable $e) {
            $results['warnings'][] = 'vocabulary_changes: ' . $e->getMessage();
        }

        // 7. Run OPTIMIZE TABLE on MariaDB/MySQL
        if ($isMysql) {
            $tablesToOptimize = [
                'sync_operations',
                'sync_change_log',
                'user_review_session_items',
                'vocabulary_changes',
                'contents',
                'access_tokens',
                'refresh_tokens',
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
