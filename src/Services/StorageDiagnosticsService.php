<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Throwable;

/**
 * Read-only Stage 0 database storage diagnostics for administrators.
 * Executes strictly SELECT / PRAGMA queries and excludes all user PII and raw content.
 */
final class StorageDiagnosticsService
{
    private const CORE_VOCAB_TABLES = [
        'concepts',
        'translations',
        'contents',
        'concept_relations',
        'concept_categories',
        'catalog_id_mappings',
        'catalog_ambiguity_audit',
    ];

    private const SYNC_LOG_TABLES = [
        'sync_operations',
        'sync_change_log',
    ];

    public function __construct(private readonly PDO $pdo) {}

    /**
     * @return array<string, mixed>
     */
    public function collect(): array
    {
        $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $isMysql = ($driver === 'mysql');
        $warnings = [];

        $tables = $isMysql ? $this->collectMysqlTables($warnings) : $this->collectSqliteTables($warnings);
        $existingTables = [];
        foreach ($tables as $t) {
            $existingTables[(string) $t['tableName']] = true;
        }

        $totalRowsApprox = 0;
        $totalDataBytes = 0;
        $totalIndexBytes = 0;
        $totalFreeBytes = 0;
        $coreVocabBytes = 0;
        $syncTablesBytes = 0;

        foreach ($tables as $t) {
            $name = (string) $t['tableName'];
            $totalRowsApprox += (int) $t['rows'];
            $totalDataBytes += (int) $t['dataBytes'];
            $totalIndexBytes += (int) $t['indexBytes'];
            $totalFreeBytes += (int) $t['freeBytes'];
            $allocated = (int) $t['totalBytes'];
            if (in_array($name, self::CORE_VOCAB_TABLES, true)) {
                $coreVocabBytes += $allocated;
            }
            if (in_array($name, self::SYNC_LOG_TABLES, true)) {
                $syncTablesBytes += $allocated;
            }
        }

        $totalAllocatedBytes = $totalDataBytes + $totalIndexBytes;
        $syncSharePercent = $totalAllocatedBytes > 0
            ? round(($syncTablesBytes * 100.0) / $totalAllocatedBytes, 1)
            : 0.0;

        $byteLenExpr = static fn(string $col): string => $isMysql
            ? "OCTET_LENGTH(COALESCE({$col}, ''))"
            : "LENGTH(CAST(COALESCE({$col}, '') AS BLOB))";
        $nowExpr = $isMysql ? 'UTC_TIMESTAMP()' : "datetime('now')";

        $syncOperationsBreakdown = $this->runSafe(
            $warnings,
            'syncOperationsBreakdown',
            [],
            function () use ($existingTables, $byteLenExpr): array {
                if (!isset($existingTables['sync_operations'])) {
                    return [];
                }
                $lenExpr = $byteLenExpr('result_json');
                $stmt = $this->pdo->query(
                    "SELECT entity_type, status, COUNT(*) AS row_count,
                            COALESCE(SUM({$lenExpr}), 0) AS result_json_bytes
                     FROM sync_operations
                     GROUP BY entity_type, status
                     ORDER BY row_count DESC"
                );
                $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
                return array_map(static fn(array $r): array => [
                    'entityType' => (string) $r['entity_type'],
                    'status' => (string) $r['status'],
                    'rowCount' => (int) $r['row_count'],
                    'resultJsonMb' => self::toMb((int) $r['result_json_bytes']),
                ], $rows);
            }
        );

        $syncChangeLogBreakdown = $this->runSafe(
            $warnings,
            'syncChangeLogBreakdown',
            [],
            function () use ($existingTables, $isMysql, $byteLenExpr): array {
                if (!isset($existingTables['sync_change_log'])) {
                    return [];
                }
                $lenExpr = $byteLenExpr('payload_json');
                $distinctExpr = $isMysql
                    ? 'COUNT(DISTINCT user_id, entity_id)'
                    : "COUNT(DISTINCT (CAST(user_id AS TEXT) || ':' || entity_id))";
                $stmt = $this->pdo->query(
                    "SELECT entity_type, operation, COUNT(*) AS total_rows,
                            {$distinctExpr} AS distinct_entities,
                            COALESCE(SUM({$lenExpr}), 0) AS payload_json_bytes,
                            COALESCE(MIN(seq), 0) AS min_seq,
                            COALESCE(MAX(seq), 0) AS max_seq
                     FROM sync_change_log
                     GROUP BY entity_type, operation
                     ORDER BY payload_json_bytes DESC, total_rows DESC"
                );
                $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
                return array_map(static fn(array $r): array => [
                    'entityType' => (string) $r['entity_type'],
                    'operation' => (string) $r['operation'],
                    'totalRows' => (int) $r['total_rows'],
                    'distinctEntities' => (int) $r['distinct_entities'],
                    'payloadJsonMb' => self::toMb((int) $r['payload_json_bytes']),
                    'minSeq' => (int) $r['min_seq'],
                    'maxSeq' => (int) $r['max_seq'],
                ], $rows);
            }
        );

        $deviceStats = $this->runSafe(
            $warnings,
            'deviceStats',
            ['registeredDevices' => [], 'opsByDevice' => []],
            function () use ($existingTables): array {
                $registered = [];
                if (isset($existingTables['devices'])) {
                    $stmt = $this->pdo->query(
                        'SELECT id, user_id, platform, last_synced_revision, last_sync_at, last_seen_at, revoked_at
                         FROM devices
                         ORDER BY user_id ASC, id ASC'
                    );
                    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
                    foreach ($rows as $r) {
                        $registered[] = [
                            'deviceId' => (int) $r['id'],
                            'userId' => (int) $r['user_id'],
                            'platform' => $r['platform'] !== null ? (string) $r['platform'] : 'unknown',
                            'lastSyncedRevision' => (int) ($r['last_synced_revision'] ?? 0),
                            'lastSyncAt' => $r['last_sync_at'],
                            'lastSeenAt' => $r['last_seen_at'],
                            'revoked' => $r['revoked_at'] !== null,
                        ];
                    }
                }

                $opsByDevice = [];
                if (isset($existingTables['sync_operations'])) {
                    $stmt = $this->pdo->query(
                        'SELECT device_id, COUNT(*) AS op_count, MIN(created_at) AS first_op, MAX(created_at) AS last_op
                         FROM sync_operations
                         GROUP BY device_id
                         ORDER BY op_count DESC'
                    );
                    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
                    foreach ($rows as $r) {
                        $opsByDevice[] = [
                            'deviceId' => $r['device_id'] !== null ? (int) $r['device_id'] : null,
                            'opCount' => (int) $r['op_count'],
                            'firstOpAt' => $r['first_op'],
                            'lastOpAt' => $r['last_op'],
                        ];
                    }
                }

                return [
                    'registeredDevices' => $registered,
                    'opsByDevice' => $opsByDevice,
                ];
            }
        );

        $learningStates = $this->runSafe(
            $warnings,
            'learningStates',
            ['totalRows' => 0, 'untouchedRows' => 0],
            function () use ($existingTables): array {
                if (!isset($existingTables['user_learning_states'])) {
                    return ['totalRows' => 0, 'untouchedRows' => 0];
                }
                $row = $this->pdo->query(
                    "SELECT COUNT(*) AS total_rows,
                            COALESCE(SUM(CASE
                                WHEN last_reviewed_day IS NULL
                                 AND stage = 'DAILY'
                                 AND sm2_repetitions = 0
                                 AND fsrs_reps = 0
                                 AND fsrs_lapses = 0
                                THEN 1 ELSE 0
                            END), 0) AS untouched_rows
                     FROM user_learning_states"
                )->fetch(PDO::FETCH_ASSOC) ?: [];
                return [
                    'totalRows' => (int) ($row['total_rows'] ?? 0),
                    'untouchedRows' => (int) ($row['untouched_rows'] ?? 0),
                ];
            }
        );

        $difficultyStates = $this->runSafe(
            $warnings,
            'difficultyStates',
            ['totalRows' => 0, 'zeroStreakRows' => 0],
            function () use ($existingTables): array {
                if (!isset($existingTables['user_difficulty_states'])) {
                    return ['totalRows' => 0, 'zeroStreakRows' => 0];
                }
                $row = $this->pdo->query(
                    'SELECT COUNT(*) AS total_rows,
                            COALESCE(SUM(CASE WHEN consecutive_correct = 0 AND consecutive_wrong = 0 THEN 1 ELSE 0 END), 0) AS zero_streak_rows
                     FROM user_difficulty_states'
                )->fetch(PDO::FETCH_ASSOC) ?: [];
                return [
                    'totalRows' => (int) ($row['total_rows'] ?? 0),
                    'zeroStreakRows' => (int) ($row['zero_streak_rows'] ?? 0),
                ];
            }
        );

        $reviewHistory = $this->runSafe(
            $warnings,
            'reviewHistory',
            ['totalRows' => 0, 'rowsWithOptions' => 0, 'optionsJsonMb' => 0.0],
            function () use ($existingTables, $byteLenExpr): array {
                if (!isset($existingTables['user_review_history'])) {
                    return ['totalRows' => 0, 'rowsWithOptions' => 0, 'optionsJsonMb' => 0.0];
                }
                $lenExpr = $byteLenExpr('options_json');
                $row = $this->pdo->query(
                    "SELECT COUNT(*) AS total_rows,
                            COALESCE(SUM(CASE WHEN options_json IS NOT NULL AND options_json <> '' THEN 1 ELSE 0 END), 0) AS rows_with_options,
                            COALESCE(SUM({$lenExpr}), 0) AS options_json_bytes
                     FROM user_review_history"
                )->fetch(PDO::FETCH_ASSOC) ?: [];
                return [
                    'totalRows' => (int) ($row['total_rows'] ?? 0),
                    'rowsWithOptions' => (int) ($row['rows_with_options'] ?? 0),
                    'optionsJsonMb' => self::toMb((int) ($row['options_json_bytes'] ?? 0)),
                ];
            }
        );

        $reviewSessionsByStatus = $this->runSafe(
            $warnings,
            'reviewSessionsByStatus',
            [],
            function () use ($existingTables): array {
                if (!isset($existingTables['user_review_sessions'])) {
                    return [];
                }
                $hasItems = isset($existingTables['user_review_session_items']);
                $sql = $hasItems
                    ? 'SELECT s.status, COUNT(DISTINCT s.id) AS session_count, COUNT(i.id) AS item_count
                       FROM user_review_sessions s
                       LEFT JOIN user_review_session_items i ON i.session_id = s.id
                       GROUP BY s.status'
                    : 'SELECT status, COUNT(*) AS session_count, 0 AS item_count
                       FROM user_review_sessions
                       GROUP BY status';
                $rows = $this->pdo->query($sql)->fetchAll(PDO::FETCH_ASSOC) ?: [];
                return array_map(static fn(array $r): array => [
                    'status' => (string) $r['status'],
                    'sessionCount' => (int) $r['session_count'],
                    'itemCount' => (int) $r['item_count'],
                ], $rows);
            }
        );

        $vocabularyChanges = $this->runSafe(
            $warnings,
            'vocabularyChanges',
            ['totalRows' => 0, 'rowsWithPayload' => 0, 'payloadJsonMb' => 0.0],
            function () use ($existingTables, $byteLenExpr): array {
                if (!isset($existingTables['vocabulary_changes'])) {
                    return ['totalRows' => 0, 'rowsWithPayload' => 0, 'payloadJsonMb' => 0.0];
                }
                $lenExpr = $byteLenExpr('payload_json');
                $row = $this->pdo->query(
                    "SELECT COUNT(*) AS total_rows,
                            COALESCE(SUM(CASE WHEN payload_json IS NOT NULL AND payload_json <> '' THEN 1 ELSE 0 END), 0) AS rows_with_payload,
                            COALESCE(SUM({$lenExpr}), 0) AS payload_json_bytes
                     FROM vocabulary_changes"
                )->fetch(PDO::FETCH_ASSOC) ?: [];
                return [
                    'totalRows' => (int) ($row['total_rows'] ?? 0),
                    'rowsWithPayload' => (int) ($row['rows_with_payload'] ?? 0),
                    'payloadJsonMb' => self::toMb((int) ($row['payload_json_bytes'] ?? 0)),
                ];
            }
        );

        // Lets the admin verify the compact statistics against history without running any SQL.
        $aggregateCheck = $this->runSafe(
            $warnings,
            'aggregateCheck',
            ['available' => false],
            function () use ($existingTables): array {
                if (!isset($existingTables['user_daily_stats'], $existingTables['user_review_history'])) {
                    return ['available' => false];
                }
                $stats = $this->pdo->query(
                    'SELECT COUNT(*) AS row_count, COALESCE(SUM(reviewed), 0) AS reviewed, COALESCE(SUM(correct), 0) AS correct
                     FROM user_daily_stats'
                )->fetch(PDO::FETCH_ASSOC) ?: [];
                $history = $this->pdo->query(
                    'SELECT COUNT(*) AS total_rows, COALESCE(SUM(is_correct), 0) AS correct FROM user_review_history'
                )->fetch(PDO::FETCH_ASSOC) ?: [];
                $attempts = isset($existingTables['user_review_attempts'])
                    ? (int) $this->pdo->query('SELECT COUNT(*) FROM user_review_attempts')->fetchColumn()
                    : 0;
                $reviewed = (int) ($stats['reviewed'] ?? 0);
                $historyRows = (int) ($history['total_rows'] ?? 0);
                return [
                    'available' => true,
                    'dailyStatsRows' => (int) ($stats['row_count'] ?? 0),
                    'dailyStatsReviewed' => $reviewed,
                    'dailyStatsCorrect' => (int) ($stats['correct'] ?? 0),
                    'historyRows' => $historyRows,
                    'historyCorrect' => (int) ($history['correct'] ?? 0),
                    'reviewedDifference' => $historyRows - $reviewed,
                    'attemptRows' => $attempts,
                ];
            }
        );

        $operationalTables = $this->runSafe(
            $warnings,
            'operationalTables',
            [
                'accessTokens' => ['total' => 0, 'expiredOrRevoked' => 0],
                'refreshTokens' => ['total' => 0, 'expiredOrRevoked' => 0],
                'auditLogs' => ['total' => 0],
                'rateLimits' => ['total' => 0],
            ],
            function () use ($existingTables, $nowExpr): array {
                $access = ['total' => 0, 'expiredOrRevoked' => 0];
                if (isset($existingTables['access_tokens'])) {
                    $r = $this->pdo->query(
                        "SELECT COUNT(*) AS total_rows,
                                COALESCE(SUM(CASE WHEN expires_at < {$nowExpr} OR revoked_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS stale_rows
                         FROM access_tokens"
                    )->fetch(PDO::FETCH_ASSOC) ?: [];
                    $access = [
                        'total' => (int) ($r['total_rows'] ?? 0),
                        'expiredOrRevoked' => (int) ($r['stale_rows'] ?? 0),
                    ];
                }

                $refresh = ['total' => 0, 'expiredOrRevoked' => 0];
                if (isset($existingTables['refresh_tokens'])) {
                    $r = $this->pdo->query(
                        "SELECT COUNT(*) AS total_rows,
                                COALESCE(SUM(CASE WHEN expires_at < {$nowExpr} OR revoked_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS stale_rows
                         FROM refresh_tokens"
                    )->fetch(PDO::FETCH_ASSOC) ?: [];
                    $refresh = [
                        'total' => (int) ($r['total_rows'] ?? 0),
                        'expiredOrRevoked' => (int) ($r['stale_rows'] ?? 0),
                    ];
                }

                $auditTotal = isset($existingTables['audit_logs'])
                    ? (int) $this->pdo->query('SELECT COUNT(*) FROM audit_logs')->fetchColumn()
                    : 0;
                $rateTotal = isset($existingTables['rate_limits'])
                    ? (int) $this->pdo->query('SELECT COUNT(*) FROM rate_limits')->fetchColumn()
                    : 0;

                return [
                    'accessTokens' => $access,
                    'refreshTokens' => $refresh,
                    'auditLogs' => ['total' => $auditTotal],
                    'rateLimits' => ['total' => $rateTotal],
                ];
            }
        );

        $accountCounts = $this->runSafe(
            $warnings,
            'accountCounts',
            ['totalUsers' => 0, 'activeUsers' => 0, 'totalDevices' => 0, 'activeDevices' => 0],
            function () use ($existingTables): array {
                $uRow = isset($existingTables['users'])
                    ? ($this->pdo->query(
                        "SELECT COUNT(*) AS total_users,
                                COALESCE(SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END), 0) AS active_users
                         FROM users"
                    )->fetch(PDO::FETCH_ASSOC) ?: [])
                    : [];
                $dRow = isset($existingTables['devices'])
                    ? ($this->pdo->query(
                        'SELECT COUNT(*) AS total_devices,
                                COALESCE(SUM(CASE WHEN revoked_at IS NULL THEN 1 ELSE 0 END), 0) AS active_devices
                         FROM devices'
                    )->fetch(PDO::FETCH_ASSOC) ?: [])
                    : [];
                return [
                    'totalUsers' => (int) ($uRow['total_users'] ?? 0),
                    'activeUsers' => (int) ($uRow['active_users'] ?? 0),
                    'totalDevices' => (int) ($dRow['total_devices'] ?? 0),
                    'activeDevices' => (int) ($dRow['active_devices'] ?? 0),
                ];
            }
        );

        $publicTables = array_map(static fn(array $t): array => [
            'tableName' => $t['tableName'],
            'engine' => $t['engine'],
            'rows' => $t['rows'],
            'dataMb' => self::toMb((int) $t['dataBytes']),
            'indexMb' => self::toMb((int) $t['indexBytes']),
            'freeMb' => self::toMb((int) $t['freeBytes']),
            'totalMb' => self::toMb((int) $t['totalBytes']),
        ], $tables);

        return [
            'generatedAt' => gmdate(DATE_ATOM),
            'databaseEngine' => $isMysql ? 'mariadb' : $driver,
            'readOnly' => true,
            'summary' => [
                'tableCount' => count($publicTables),
                'totalRowsApprox' => $totalRowsApprox,
                'totalDataMb' => self::toMb($totalDataBytes),
                'totalIndexMb' => self::toMb($totalIndexBytes),
                'totalFreeMb' => self::toMb($totalFreeBytes),
                'totalAllocatedMb' => self::toMb($totalAllocatedBytes),
                'coreVocabularyMb' => self::toMb($coreVocabBytes),
                'syncTablesMb' => self::toMb($syncTablesBytes),
                'syncSharePercent' => $syncSharePercent,
            ],
            'accountCounts' => $accountCounts,
            'tables' => $publicTables,
            'syncOperationsBreakdown' => $syncOperationsBreakdown,
            'syncChangeLogBreakdown' => $syncChangeLogBreakdown,
            'deviceStats' => $deviceStats,
            'stateBloat' => [
                'learningStates' => $learningStates,
                'difficultyStates' => $difficultyStates,
                'reviewHistory' => $reviewHistory,
                'reviewSessionsByStatus' => $reviewSessionsByStatus,
                'vocabularyChanges' => $vocabularyChanges,
            ],
            'operationalTables' => $operationalTables,
            'aggregateCheck' => $aggregateCheck,
            'warnings' => $warnings,
        ];
    }

    /**
     * @param list<string> $warnings
     * @return list<array{tableName: string, engine: string, rows: int, dataBytes: int, indexBytes: int, freeBytes: int, totalBytes: int}>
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
     * @return list<array{tableName: string, engine: string, rows: int, dataBytes: int, indexBytes: int, freeBytes: int, totalBytes: int}>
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
            usort($out, static fn(array $a, array $b): int => $b['rows'] <=> $a['rows']);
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

    private static function toMb(int $bytes): float
    {
        return round($bytes / 1048576.0, 2);
    }
}
