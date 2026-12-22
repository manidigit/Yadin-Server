<?php
declare(strict_types=1);

namespace Yadin\Database;

use PDO;
use RuntimeException;

final class MigrationRunner
{
    private const COMPAT_021_FILE = '021_bilingual_concepts_and_translations.sql';
    private const COMPAT_021_HISTORICAL_SHA256 = 'f29232e35a7659e624976c57716151a725368ef2571a5b5c04c499ec4f955209';
    private const COMPAT_021_CURRENT_SHA256 = '67d318bb876a8d9616134139b0e7a45d5b161a5e49c954eb0a9700a5973cb272';

    public function __construct(
        private readonly PDO $pdo,
        private readonly string $migrationsDir
    ) {}

    /**
     * Returns sorted list of migration filenames (e.g. 001_initial_schema.sql).
     *
     * @return list<string>
     */
    public function discoverMigrations(): array
    {
        if (!is_dir($this->migrationsDir)) {
            throw new RuntimeException('Migrations directory does not exist.');
        }

        $files = glob(rtrim($this->migrationsDir, '/\\') . '/*.sql') ?: [];
        $names = array_map(static fn(string $path): string => basename($path), $files);
        sort($names, SORT_STRING);
        return $names;
    }

    /**
     * @return array<string, array{version: string, checksum: string, applied_at: string}>
     */
    public function getAppliedMigrations(): array
    {
        $this->ensureMigrationsTable();
        $stmt = $this->pdo->query('SELECT version, checksum, applied_at FROM schema_migrations ORDER BY version ASC');
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
        $applied = [];
        foreach ($rows as $row) {
            $applied[(string) $row['version']] = [
                'version' => (string) $row['version'],
                'checksum' => (string) $row['checksum'],
                'applied_at' => (string) $row['applied_at'],
            ];
        }
        return $applied;
    }

    /**
     * Checks whether all discovered migrations are recorded in schema_migrations.
     *
     * @return array{ready: bool, applied: list<string>, pending: list<string>}
     */
    public function status(): array
    {
        $all = $this->discoverMigrations();
        if (!$this->tableExists('schema_migrations')) {
            return [
                'ready' => false,
                'applied' => [],
                'pending' => $all,
            ];
        }

        $appliedMap = $this->getAppliedMigrations();
        $applied = [];
        $pending = [];
        foreach ($all as $file) {
            if (isset($appliedMap[$file])) {
                $applied[] = $file;
            } else {
                $pending[] = $file;
            }
        }

        return [
            'ready' => $pending === [],
            'applied' => $applied,
            'pending' => $pending,
        ];
    }

    /**
     * Applies pending forward-only migrations.
     * Refuses to proceed if an already-applied migration's checksum changed on disk.
     *
     * @return list<string> Newly applied migration filenames
     */
    public function migratePending(): array
    {
        $this->ensureMigrationsTable();
        $applied = $this->getAppliedMigrations();
        $all = $this->discoverMigrations();
        $newlyApplied = [];

        foreach ($all as $file) {
            $path = rtrim($this->migrationsDir, '/\\') . '/' . $file;
            $sql = file_get_contents($path);
            if ($sql === false) {
                throw new RuntimeException("Unable to read migration file: {$file}");
            }
            $rawChecksum = self::computeRawChecksum($sql);

            if (isset($applied[$file])) {
                $recordedChecksum = $applied[$file]['checksum'];
                if (
                    !self::checksumMatches($recordedChecksum, $sql)
                    && !$this->isCompatibleMigration021($file, $recordedChecksum, $rawChecksum)
                ) {
                    throw new RuntimeException(sprintf(
                        'Checksum mismatch for already-applied migration %s (recorded=%s, disk=%s, normalized=%s). Formatting-only equivalence (BOM, line endings, EOF newline) did not match; refusing to proceed or rewrite schema_migrations.',
                        $file,
                        substr($recordedChecksum, 0, 12),
                        substr($rawChecksum, 0, 12),
                        substr(self::computeNormalizedChecksum($sql), 0, 12)
                    ));
                }
                continue;
            }

            foreach (self::splitSqlStatements($sql) as $offset => $statement) {
                try {
                    $this->pdo->exec($statement);
                } catch (\PDOException $error) {
                    if ($this->pdo->inTransaction()) {
                        $this->pdo->rollBack();
                    }
                    $driverCode = (int) ($error->errorInfo[1] ?? 0);
                    $driverMsg = trim((string) ($error->errorInfo[2] ?? $error->getMessage()));
                    $cleanMsg = preg_replace('/\s+/', ' ', $driverMsg) ?? '';
                    throw new RuntimeException(sprintf('Migration step %d failed (DB %d: %s)',
                        $offset + 1, $driverCode, $cleanMsg), 0, $error);
                }
            }

            $stmt = $this->pdo->prepare(
                'INSERT INTO schema_migrations (version, checksum, applied_at) VALUES (:version, :checksum, :applied_at)'
            );
            $stmt->execute([
                'version' => $file,
                'checksum' => $rawChecksum,
                'applied_at' => gmdate('Y-m-d H:i:s'),
            ]);
            $newlyApplied[] = $file;
        }

        return $newlyApplied;
    }

    private function ensureMigrationsTable(): void
    {
        $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($driver === 'sqlite') {
            $this->pdo->exec(
                'CREATE TABLE IF NOT EXISTS schema_migrations (
                    version TEXT PRIMARY KEY,
                    checksum TEXT NOT NULL,
                    applied_at TEXT NOT NULL
                )'
            );
            return;
        }

        $this->pdo->exec(
            'CREATE TABLE IF NOT EXISTS schema_migrations (
                version VARCHAR(120) NOT NULL,
                checksum CHAR(64) NOT NULL,
                applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (version)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    private function tableExists(string $table): bool
    {
        $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($driver === 'sqlite') {
            $stmt = $this->pdo->prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = :name LIMIT 1");
            $stmt->execute(['name' => $table]);
            return $stmt->fetchColumn() !== false;
        }

        $stmt = $this->pdo->prepare(
            'SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :name LIMIT 1'
        );
        $stmt->execute(['name' => $table]);
        return $stmt->fetchColumn() !== false;
    }

    /**
     * Explicit compatibility strictly pinned to migration 021's known historical SHA-256
     * (before moving active_unique_hash creation to a standalone ALTER TABLE) and current
     * SHA-256. Never re-runs 021, never modifies schema_migrations, and requires the final
     * concepts.active_unique_hash column and uq_concepts_active_scope_lang_hash unique index
     * to be present and structurally valid.
     */
    private function isCompatibleMigration021(string $file, string $recordedChecksum, string $rawChecksum): bool
    {
        if ($file !== self::COMPAT_021_FILE) {
            return false;
        }
        if (!hash_equals(self::COMPAT_021_HISTORICAL_SHA256, strtolower(trim($recordedChecksum)))) {
            return false;
        }
        if (!hash_equals(self::COMPAT_021_CURRENT_SHA256, strtolower(trim($rawChecksum)))) {
            return false;
        }

        return $this->verifyMigration021ActiveUniqueHashSchema();
    }

    private function verifyMigration021ActiveUniqueHashSchema(): bool
    {
        try {
            $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
            if ($driver === 'sqlite') {
                $cols = $this->pdo->query("PRAGMA table_xinfo('concepts')")->fetchAll(PDO::FETCH_ASSOC) ?: [];
                $colOk = false;
                foreach ($cols as $col) {
                    if (strtolower((string) ($col['name'] ?? '')) !== 'active_unique_hash') {
                        continue;
                    }
                    $type = strtoupper((string) ($col['type'] ?? ''));
                    $hidden = (int) ($col['hidden'] ?? 0);
                    $colOk = str_contains($type, 'CHAR(64)') && in_array($hidden, [2, 3], true);
                    break;
                }
                if (!$colOk) {
                    return false;
                }

                $indexes = $this->pdo->query("PRAGMA index_list('concepts')")->fetchAll(PDO::FETCH_ASSOC) ?: [];
                $uniqueIndexFound = false;
                foreach ($indexes as $idx) {
                    if (
                        strtolower((string) ($idx['name'] ?? '')) === 'uq_concepts_active_scope_lang_hash'
                        && (int) ($idx['unique'] ?? 0) === 1
                    ) {
                        $uniqueIndexFound = true;
                        break;
                    }
                }
                if (!$uniqueIndexFound) {
                    return false;
                }

                $idxCols = $this->pdo->query("PRAGMA index_info('uq_concepts_active_scope_lang_hash')")->fetchAll(PDO::FETCH_ASSOC) ?: [];
                return count($idxCols) === 1
                    && strtolower((string) ($idxCols[0]['name'] ?? '')) === 'active_unique_hash';
            }

            $colStmt = $this->pdo->prepare(
                "SELECT DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, EXTRA, GENERATION_EXPRESSION
                 FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE()
                   AND TABLE_NAME = 'concepts'
                   AND COLUMN_NAME = 'active_unique_hash'
                 LIMIT 1"
            );
            $colStmt->execute();
            $col = $colStmt->fetch(PDO::FETCH_ASSOC);
            if (!is_array($col)) {
                return false;
            }
            $dataType = strtolower((string) ($col['DATA_TYPE'] ?? ''));
            $maxLen = (int) ($col['CHARACTER_MAXIMUM_LENGTH'] ?? 0);
            $extra = strtoupper((string) ($col['EXTRA'] ?? ''));
            $expr = strtolower((string) ($col['GENERATION_EXPRESSION'] ?? ''));
            if ($dataType !== 'char' || $maxLen !== 64) {
                return false;
            }
            if (!str_contains($extra, 'GENERATED') || !str_contains($extra, 'STORED')) {
                return false;
            }
            foreach (['sha2', 'owner_user_id', 'language_code', 'full_text', 'deleted_at', 'active'] as $token) {
                if (!str_contains($expr, $token)) {
                    return false;
                }
            }

            $idxStmt = $this->pdo->prepare(
                "SELECT NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME
                 FROM information_schema.STATISTICS
                 WHERE TABLE_SCHEMA = DATABASE()
                   AND TABLE_NAME = 'concepts'
                   AND INDEX_NAME = 'uq_concepts_active_scope_lang_hash'
                 ORDER BY SEQ_IN_INDEX ASC"
            );
            $idxStmt->execute();
            $idxRows = $idxStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
            if (count($idxRows) !== 1) {
                return false;
            }

            return (int) ($idxRows[0]['NON_UNIQUE'] ?? 1) === 0
                && (int) ($idxRows[0]['SEQ_IN_INDEX'] ?? 0) === 1
                && strtolower((string) ($idxRows[0]['COLUMN_NAME'] ?? '')) === 'active_unique_hash';
        } catch (\Throwable) {
            return false;
        }
    }

    public static function computeRawChecksum(string $sql): string
    {
        return hash('sha256', $sql);
    }

    /**
     * Canonicalizes strictly non-semantic file formatting (UTF-8 BOM, CRLF/CR/LF,
     * and trailing EOF newline(s)). Does NOT modify SQL tokens, comments, quotes,
     * indentation, or internal blank lines.
     */
    public static function normalizeForChecksum(string $sql): string
    {
        if (str_starts_with($sql, "\xEF\xBB\xBF")) {
            $sql = substr($sql, 3);
        }
        $normalized = str_replace(["\r\n", "\r"], "\n", $sql);
        return rtrim($normalized, "\n");
    }

    public static function computeNormalizedChecksum(string $sql): string
    {
        return hash('sha256', self::normalizeForChecksum($sql));
    }

    /**
     * Checks whether a recorded schema_migrations SHA-256 matches the disk SQL either
     * byte-for-byte or under a strictly formatting-only transformation (optional UTF-8 BOM,
     * CRLF/CR/LF line endings, and absent vs single trailing EOF newline).
     * Never matches real content, comment, or internal whitespace differences.
     */
    public static function checksumMatches(string $recordedChecksum, string $diskSql): bool
    {
        if (hash_equals($recordedChecksum, self::computeRawChecksum($diskSql))) {
            return true;
        }

        $base = self::normalizeForChecksum($diskSql);
        if (hash_equals($recordedChecksum, hash('sha256', $base))) {
            return true;
        }

        foreach (['', "\xEF\xBB\xBF"] as $bom) {
            foreach (["\n", "\r\n", "\r"] as $eol) {
                $withEol = ($eol === "\n") ? $base : str_replace("\n", $eol, $base);
                if (hash_equals($recordedChecksum, hash('sha256', $bom . $withEol))) {
                    return true;
                }
                if (hash_equals($recordedChecksum, hash('sha256', $bom . $withEol . $eol))) {
                    return true;
                }
            }
        }

        return false;
    }

    /**
     * Splits SQL script into top-level statements, respecting single/double quotes and `--` / `/*` comments.
     *
     * @return list<string>
     */
    public static function splitSqlStatements(string $sql): array
    {
        $statements = [];
        $current = '';
        $len = strlen($sql);
        $inSingle = false;
        $inDouble = false;
        $inLineComment = false;
        $inBlockComment = false;

        for ($i = 0; $i < $len; $i++) {
            $ch = $sql[$i];
            $next = ($i + 1 < $len) ? $sql[$i + 1] : '';

            if ($inLineComment) {
                if ($ch === "\n") {
                    $inLineComment = false;
                }
                continue;
            }

            if ($inBlockComment) {
                if ($ch === '*' && $next === '/') {
                    $inBlockComment = false;
                    $i++;
                }
                continue;
            }

            if (!$inSingle && !$inDouble) {
                if ($ch === '-' && $next === '-') {
                    $inLineComment = true;
                    $i++;
                    continue;
                }
                if ($ch === '/' && $next === '*') {
                    $inBlockComment = true;
                    $i++;
                    continue;
                }
            }

            if ($ch === "'" && !$inDouble) {
                $escaped = ($i > 0 && $sql[$i - 1] === '\\');
                if (!$escaped) {
                    $inSingle = !$inSingle;
                }
            } elseif ($ch === '"' && !$inSingle) {
                $escaped = ($i > 0 && $sql[$i - 1] === '\\');
                if (!$escaped) {
                    $inDouble = !$inDouble;
                }
            } elseif ($ch === ';' && !$inSingle && !$inDouble) {
                $trimmed = trim($current);
                if ($trimmed !== '') {
                    $statements[] = $trimmed;
                }
                $current = '';
                continue;
            }

            $current .= $ch;
        }

        $trimmed = trim($current);
        if ($trimmed !== '') {
            $statements[] = $trimmed;
        }

        return $statements;
    }
}
