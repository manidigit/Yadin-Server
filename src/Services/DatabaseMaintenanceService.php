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

    public function runBatch(string $step, int $cursor): array
    {
        $mysql = $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';
        $now = $mysql ? 'NOW()' : "datetime('now')";
        $older = static fn(int $days): string => $mysql
            ? "NOW() - INTERVAL {$days} DAY" : "datetime('now', '-{$days} days')";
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
        ];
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
}
