<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Throwable;

/** One bounded, retryable maintenance action per administrator request. */
final class DatabaseMaintenanceService
{
    private const BATCH = 1500;

    public function __construct(private readonly PDO $pdo) {}

    // Cached web clients still send retentionDays without a step. Reject large
    // runs before any write so the client must switch to the paged protocol.
    public function legacySummary(): array
    {
        $map = [
            'access' => ['tokens','accessTokensDeleted'],
            'refresh' => ['tokens','refreshTokensDeleted'],
            'operations' => ['syncLogs','syncOperationsDeleted'],
            'results' => ['syncLogs','operationResultJsonCleared'],
            'stale' => ['reviewSessions','abandonedSessionsCleaned'],
            'closedLogs' => ['syncLogs','finishedSessionChangeLogsDeleted'],
            'items' => ['reviewSessions','completedSessionItemsDeleted'],
            'options' => ['reviewHistory','optionsJsonCleared'],
            'vocabulary' => ['vocabulary','payloadJsonCleared'],
            'duplicates' => ['syncLogs','intermediateChangeLogsDeleted'],
            'initialLearning' => ['stateBloatCleaned','untouchedLearningStatesDeleted'],
            'initialDifficulty' => ['stateBloatCleaned','untouchedDifficultyStatesDeleted'],
        ];
        foreach (['access_tokens','refresh_tokens','sync_operations','sync_change_log','user_review_sessions',
                  'user_review_session_items','user_review_history','vocabulary_changes','user_learning_states',
                  'user_difficulty_states'] as $table) {
            if ($this->pdo->query("SELECT 1 FROM {$table} LIMIT 1 OFFSET 1499")->fetchColumn() !== false) {
                throw new \InvalidArgumentException('Refresh required');
            }
        }
        $summary = [];
        foreach ($map as $step => [$group, $field]) {
            $summary[$group][$field] = $this->runBatch($step, 0, true)['affected'];
        }
        return $summary;
    }

    public function runBatch(string $step, int $cursor, bool $legacy = false): array
    {
        $mysql = $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';
        $now = $mysql ? 'UTC_TIMESTAMP()' : "datetime('now')";
        $older = static fn(int $days): string => $mysql
            ? "UTC_TIMESTAMP() - INTERVAL {$days} DAY" : "datetime('now', '-{$days} days')";
        $expired = "expires_at < {$now} OR revoked_at IS NOT NULL";
        $closed = "SELECT id FROM user_review_sessions WHERE status IN ('COMPLETED','ABANDONED')";
        $jobs = [
            'access' => ['access_tokens', $expired, null],
            'refresh' => ['refresh_tokens', $expired, null],
            'operations' => ['sync_operations', 'created_at < ' . $older(2), null],
            'results' => ['sync_operations', "status = 'applied' AND result_json IS NOT NULL", 'result_json'],
            'stale' => ['user_review_sessions', "status = 'ACTIVE' AND created_at < " . $older(7), 'status'],
            'items' => ['user_review_session_items', "session_id IN ({$closed})", null],
            'historyLogs' => ['sync_change_log', "entity_type = 'review_history' AND created_at < " . $older(14), null],
            'options' => ['user_review_history', 'options_json IS NOT NULL', 'options_json'],
            'vocabulary' => ['vocabulary_changes', 'payload_json IS NOT NULL', 'payload_json'],
            'duplicates' => ['sync_change_log', '', null],
            // Retention: attempts follow the 90-day sync validity window of the architecture proposal.
            'attempts' => ['user_review_attempts', 'created_at < ' . $older(90), null],
            'audit' => ['audit_logs', 'created_at < ' . $older(90), null],
            'adminRequests' => ['subscription_admin_requests', 'created_at < ' . $older(90), null],
        ];
        $jobs['closedLogs'] = ['sync_change_log', "entity_type = 'review_session_item' AND EXISTS (
            SELECT 1 FROM user_review_session_items i WHERE i.user_id = sync_change_log.user_id
            AND i.public_id = sync_change_log.entity_id AND i.session_id IN ({$closed}))", null];
        if ($legacy) {
            $jobs['initialLearning'] = ['user_learning_states', "last_reviewed_day IS NULL AND stage = 'DAILY'
                AND next_review_day IS NULL AND sm2_repetitions = 0 AND fsrs_reps = 0 AND fsrs_lapses = 0
                AND deleted_at IS NULL", null];
            $jobs['initialDifficulty'] = ['user_difficulty_states', "consecutive_correct = 0 AND consecutive_wrong = 0
                AND has_reached_very_hard = 0 AND deleted_at IS NULL
                AND current_difficulty = (SELECT COALESCE(c.default_difficulty,'EASY') FROM concepts c WHERE c.id = user_difficulty_states.concept_id)
                AND NOT EXISTS (SELECT 1 FROM user_learning_states l WHERE l.user_id = user_difficulty_states.user_id
                    AND l.concept_id = user_difficulty_states.concept_id AND l.direction = user_difficulty_states.direction)", null];
            foreach (['initialLearning','initialDifficulty'] as $kind) {
                $target = $jobs[$kind][0];
                $jobs[$kind][1] .= " AND NOT EXISTS (SELECT 1 FROM user_review_history h WHERE h.user_id = {$target}.user_id
                    AND h.concept_id = {$target}.concept_id AND h.direction = {$target}.direction)
                    AND NOT EXISTS (SELECT 1 FROM sync_change_log g WHERE g.user_id = {$target}.user_id AND g.entity_id = {$target}.public_id)";
            }
        }
        if ($step === 'rateLimits') {
            // rate_limits is keyed by a hash, not a numeric id, and is small: one bounded delete.
            if ($cursor < 0) {
                throw new \InvalidArgumentException('Invalid maintenance step');
            }
            $removed = $this->pdo->exec(
                "DELETE FROM rate_limits WHERE window_started_at < {$older(2)}
                 AND (blocked_until IS NULL OR blocked_until < {$now})"
            );
            return ['done' => true, 'affected' => (int) $removed, 'table' => 'rate_limits', 'cursor' => 0];
        }
        $rebuild = str_starts_with($step, 'rebuild:');
        $job = $rebuild ? substr($step, 8) : $step;
        if (!isset($jobs[$job]) || $cursor < 0) {
            throw new \InvalidArgumentException('Invalid maintenance step');
        }
        [$table, $filter, $column] = $jobs[$job];
        if ($rebuild) {
            if (!$mysql) {
                throw new \RuntimeException('Unsupported engine');
            }
            $rows = $this->pdo->query("OPTIMIZE TABLE `{$table}`")->fetchAll(PDO::FETCH_ASSOC);
            $last = end($rows);
            if (!$last || strtolower((string) ($last['Msg_text'] ?? '')) !== 'ok') {
                throw new \RuntimeException('Table rebuild failed');
            }
            return ['done' => true, 'affected' => 0, 'table' => $table, 'cursor' => 0];
        }

        $key = $table === 'sync_change_log' ? 'seq' : 'id';
        $limit = self::BATCH;
        $ids = $this->pdo->query(
            "SELECT {$key} FROM {$table} WHERE {$key} > {$cursor} ORDER BY {$key} LIMIT {$limit}"
        )->fetchAll(PDO::FETCH_COLUMN);
        $end = $ids ? (int) end($ids) : $cursor;
        $range = "{$key} > {$cursor} AND {$key} <= {$end}";
        $count = 0;
        if ($ids && $step === 'duplicates') {
            // Keep the latest version. Limit the outer scan before looking up newer rows.
            $sql = "SELECT a.seq FROM sync_change_log a
                    WHERE a.seq > {$cursor} AND a.seq <= {$end}
                    AND a.entity_type NOT IN ('review_history','review_session_item')
                    AND EXISTS (SELECT 1 FROM sync_change_log b WHERE b.user_id = a.user_id
                      AND b.entity_type = a.entity_type AND b.entity_id = a.entity_id AND b.seq > a.seq)";
            $obsolete = array_map('intval', $this->pdo->query($sql)->fetchAll(PDO::FETCH_COLUMN));
            if ($obsolete) {
                $count = $this->pdo->exec('DELETE FROM sync_change_log WHERE seq IN (' . implode(',', $obsolete) . ')');
            }
        } elseif ($ids) {
            $action = match ($column) {
                null => "DELETE FROM {$table}",
                'status' => "UPDATE {$table} SET status = 'ABANDONED', ended_at = started_at + 3600",
                default => "UPDATE {$table} SET {$column} = NULL",
            };
            $count = $this->pdo->exec("{$action} WHERE {$range} AND ({$filter})");
        }
        return ['done' => count($ids) < $limit, 'cursor' => $end, 'affected' => $count, 'table' => $table];
    }

    /**
     * Strictly read-only dry-run preview for expired/revoked tokens and stale rate limits.
     * Preserves all valid active sessions and active rate-limit blocks.
     *
     * @return array<string, mixed>
     */
    public function dryRunExpiredAuthAndRateLimits(int $batchSize = 1000): array
    {
        return $this->cleanupExpiredAuthAndRateLimits(true, $batchSize, 0);
    }

    /**
     * Controlled batched cleanup for expired/revoked tokens and stale rate_limits.
     * Defaults strictly to $dryRun = true so no rows are deleted unless explicitly enabled.
     *
     * @return array<string, mixed>
     */
    public function cleanupExpiredAuthAndRateLimits(
        bool $dryRun = true,
        int $batchSize = 1000,
        int $maxBatches = 10
    ): array {
        $startedAt = microtime(true);
        $mysql = $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';
        $safeBatch = max(1, min(2000, $batchSize));
        $safeMaxBatches = max(0, min(50, $maxBatches));

        $nowExpr = $mysql ? 'UTC_TIMESTAMP()' : "datetime('now')";
        $older = static fn(int $hours): string => $mysql
            ? "UTC_TIMESTAMP() - INTERVAL {$hours} HOUR"
            : "datetime('now', '-{$hours} hours')";

        $targets = [
            'access_tokens' => [
                'key' => 'id',
                'eligibleSql' => "(expires_at < {$older(24)} OR (revoked_at IS NOT NULL AND revoked_at < {$older(24)}))",
                'activeSql' => "(expires_at >= {$nowExpr} AND revoked_at IS NULL)",
                'retentionRule' => 'expired or revoked > 24h (active sessions preserved)',
            ],
            'refresh_tokens' => [
                'key' => 'id',
                'eligibleSql' => "(expires_at < {$older(168)} OR (revoked_at IS NOT NULL AND revoked_at < {$older(168)}))",
                'activeSql' => "(expires_at >= {$nowExpr} AND revoked_at IS NULL)",
                'retentionRule' => 'expired or revoked > 7d (active sessions preserved)',
            ],
            'rate_limits' => [
                'key' => null,
                'eligibleSql' => "(window_started_at < {$older(48)} AND (blocked_until IS NULL OR blocked_until < {$nowExpr}))",
                'activeSql' => "(window_started_at >= {$older(48)} OR (blocked_until IS NOT NULL AND blocked_until >= {$nowExpr}))",
                'retentionRule' => 'window > 48h and not currently blocked',
            ],
        ];

        $tablesReport = [];
        $totalEligible = 0;
        $totalAffected = 0;

        foreach ($targets as $table => $spec) {
            $t0 = microtime(true);
            $eligibleSql = $spec['eligibleSql'];
            $activeSql = $spec['activeSql'];

            $totalRows = (int) $this->pdo->query("SELECT COUNT(*) FROM {$table}")->fetchColumn();
            $eligible = (int) $this->pdo->query("SELECT COUNT(*) FROM {$table} WHERE {$eligibleSql}")->fetchColumn();
            $activePreserved = (int) $this->pdo->query("SELECT COUNT(*) FROM {$table} WHERE {$activeSql}")->fetchColumn();
            $estimatedBatches = $eligible > 0 ? (int) ceil($eligible / $safeBatch) : 0;

            $affected = 0;
            $batchesRun = 0;
            if (!$dryRun && $eligible > 0 && $safeMaxBatches > 0) {
                for ($i = 0; $i < $safeMaxBatches; $i++) {
                    $removed = 0;
                    if ($spec['key'] !== null) {
                        $key = $spec['key'];
                        if ($mysql) {
                            $removed = (int) $this->pdo->exec(
                                "DELETE FROM {$table} WHERE {$eligibleSql} ORDER BY {$key} ASC LIMIT {$safeBatch}"
                            );
                        } else {
                            $ids = $this->pdo->query(
                                "SELECT {$key} FROM {$table} WHERE {$eligibleSql} ORDER BY {$key} ASC LIMIT {$safeBatch}"
                            )->fetchAll(PDO::FETCH_COLUMN) ?: [];
                            if ($ids !== []) {
                                $cleanIds = implode(',', array_map('intval', $ids));
                                $removed = (int) $this->pdo->exec(
                                    "DELETE FROM {$table} WHERE {$key} IN ({$cleanIds}) AND {$eligibleSql}"
                                );
                            }
                        }
                    } else {
                        if ($mysql) {
                            $removed = (int) $this->pdo->exec(
                                "DELETE FROM {$table} WHERE {$eligibleSql} LIMIT {$safeBatch}"
                            );
                        } else {
                            $removed = (int) $this->pdo->exec(
                                "DELETE FROM {$table} WHERE rowid IN (SELECT rowid FROM {$table} WHERE {$eligibleSql} LIMIT {$safeBatch}) AND {$eligibleSql}"
                            );
                        }
                    }
                    $batchesRun++;
                    $affected += $removed;
                    if ($removed < $safeBatch) {
                        break;
                    }
                }
            }

            $remaining = max(0, $eligible - $affected);
            $totalEligible += $eligible;
            $totalAffected += $affected;

            $tablesReport[$table] = [
                'totalRows' => $totalRows,
                'eligibleForDeletion' => $eligible,
                'activeSessionsPreserved' => $activePreserved,
                'batchSize' => $safeBatch,
                'estimatedBatches' => $estimatedBatches,
                'batchesRun' => $batchesRun,
                'affected' => $affected,
                'remainingEligible' => $remaining,
                'done' => $dryRun ? true : ($remaining === 0),
                'retentionRule' => $spec['retentionRule'],
                'durationMs' => round((microtime(true) - $t0) * 1000, 2),
            ];
        }

        return [
            'dryRun' => $dryRun,
            'executed' => !$dryRun && $totalAffected > 0,
            'batchSize' => $safeBatch,
            'maxBatches' => $safeMaxBatches,
            'totalEligible' => $totalEligible,
            'totalAffected' => $totalAffected,
            'durationMs' => round((microtime(true) - $startedAt) * 1000, 2),
            'generatedAt' => gmdate(DATE_ATOM),
            'tables' => $tablesReport,
        ];
    }
}
