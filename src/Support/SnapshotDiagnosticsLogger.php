<?php
declare(strict_types=1);

namespace Yadin\Support;

use PDO;
use Throwable;

/**
 * Controlled, cPanel-friendly diagnostic ring buffer for vocabulary snapshot/changes failures.
 *
 * Security & operational guarantees:
 * - Toggleable via SNAPSHOT_DIAGNOSTICS_ENABLED (default: true; set false to disable writes immediately).
 * - Bounded growth: hard ring-buffer cap (10..250 entries, default 100) and max 256 KiB file size.
 * - Zero sensitive data: never logs tokens, Authorization headers, passwords, emails, raw SQL bindings,
 *   or raw concept/translation texts. Paths are converted to workspace-relative paths.
 * - Protected on Apache/cPanel via .htaccess deny rule inside storage/logs/.
 * - Never drops, hides, or alters snapshot data.
 */
final class SnapshotDiagnosticsLogger
{
    public const DEFAULT_MAX_ENTRIES = 100;
    public const MIN_MAX_ENTRIES = 10;
    public const MAX_MAX_ENTRIES = 250;
    public const MAX_MESSAGE_LENGTH = 320;
    public const MAX_FILE_BYTES = 262144; // 256 KiB hard ceiling

    private readonly string $storageBase;
    private readonly string $rootDir;

    public function __construct(?string $storageBase = null, ?string $rootDir = null)
    {
        $resolvedRoot = $rootDir ?? (defined('YADIN_ROOT') ? (string) YADIN_ROOT : dirname(__DIR__, 2));
        $this->rootDir = rtrim(str_replace('\\', '/', $resolvedRoot), '/');

        $rawStorage = $storageBase ?? Env::get('STORAGE_PATH');
        if (is_string($rawStorage) && trim($rawStorage) !== '') {
            $trimmed = rtrim(str_replace('\\', '/', trim($rawStorage)), '/');
            if ($this->isAbsolutePath($trimmed)) {
                $this->storageBase = $trimmed;
            } else {
                $this->storageBase = $this->rootDir . '/' . $trimmed;
            }
        } else {
            $this->storageBase = $this->rootDir . '/storage';
        }
    }

    public function isEnabled(): bool
    {
        return Env::bool('SNAPSHOT_DIAGNOSTICS_ENABLED', true);
    }

    public function maxEntries(): int
    {
        $raw = Env::get('SNAPSHOT_DIAGNOSTICS_MAX_ENTRIES');
        if ($raw === null || !is_numeric(trim($raw))) {
            return self::DEFAULT_MAX_ENTRIES;
        }
        return max(self::MIN_MAX_ENTRIES, min(self::MAX_MAX_ENTRIES, (int) trim($raw)));
    }

    public function logFilePath(): string
    {
        return $this->storageBase . '/logs/snapshot_diagnostics.json';
    }

    /**
     * Collects non-sensitive PHP/PDO runtime metadata relevant to snapshot hydration.
     *
     * @return array<string, mixed>
     */
    public function probeRuntime(?PDO $pdo = null): array
    {
        $driver = 'unknown';
        $emulatePrepares = null;
        if ($pdo instanceof PDO) {
            try {
                $driver = (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
            } catch (Throwable) {
                $driver = 'unknown';
            }
            if ($driver === 'mysql') {
                try {
                    $emulatePrepares = (bool) $pdo->getAttribute(PDO::ATTR_EMULATE_PREPARES);
                } catch (Throwable) {
                    $emulatePrepares = null;
                }
            }
        }

        $logDir = dirname($this->logFilePath());
        $writable = is_dir($logDir) ? is_writable($logDir) : is_writable($this->storageBase) || is_writable($this->rootDir);

        return [
            'phpVersion' => PHP_VERSION,
            'extensions' => [
                'mbstring' => extension_loaded('mbstring'),
                'intl' => extension_loaded('intl'),
                'normalizerClass' => class_exists(\Normalizer::class),
                'pdoMysql' => extension_loaded('pdo_mysql'),
                'json' => extension_loaded('json'),
            ],
            'dbDriver' => $driver,
            'emulatePrepares' => $emulatePrepares,
            'storageWritable' => $writable,
        ];
    }

    /**
     * Records a sanitized diagnostic entry into the bounded ring buffer.
     * Never throws so it cannot mask the original exception.
     *
     * @param array<string, mixed> $context
     * @return array<string, mixed> The sanitized entry built from the throwable.
     */
    public function recordFailure(
        Throwable $error,
        array $context = [],
        ?PDO $pdo = null,
        bool $persist = true
    ): array {
        $entry = $this->buildEntry($error, $context, $pdo);

        if (!$persist || !$this->isEnabled()) {
            return $entry;
        }

        try {
            $this->appendEntry($entry);
        } catch (Throwable $writeError) {
            error_log('[Yadin][SnapshotDiag] Failed to persist diagnostic entry: ' . $writeError::class);
        }

        return $entry;
    }

    /**
     * Builds a sanitized, bounded diagnostic array from an exception and stage context.
     *
     * @param array<string, mixed> $context
     * @return array<string, mixed>
     */
    public function buildEntry(Throwable $error, array $context = [], ?PDO $pdo = null): array
    {
        $sqlState = null;
        $driverCode = null;
        if ($error instanceof \PDOException) {
            $rawState = $error->errorInfo[0] ?? $error->getCode();
            $sqlState = is_scalar($rawState) ? substr((string) $rawState, 0, 16) : null;
            if (isset($error->errorInfo[1]) && is_scalar($error->errorInfo[1])) {
                $driverCode = (int) $error->errorInfo[1];
            }
        }

        $frames = [];
        foreach (array_slice($error->getTrace(), 0, 5) as $frame) {
            if (!is_array($frame)) {
                continue;
            }
            $file = isset($frame['file']) && is_string($frame['file'])
                ? $this->relativePath($frame['file'])
                : '[internal]';
            $line = isset($frame['line']) ? (int) $frame['line'] : 0;
            $class = isset($frame['class']) && is_string($frame['class']) ? $frame['class'] : '';
            $type = isset($frame['type']) && is_string($frame['type']) ? $frame['type'] : '';
            $func = isset($frame['function']) && is_string($frame['function']) ? $frame['function'] : '';
            $frames[] = sprintf('%s:%d %s%s%s()', $file, $line, $class, $type, $func);
        }

        $entry = [
            'timestamp' => gmdate(DATE_ATOM),
            'correlationId' => isset($context['correlationId']) ? substr((string) $context['correlationId'], 0, 64) : '',
            'endpoint' => isset($context['endpoint']) ? substr((string) $context['endpoint'], 0, 80) : '/api/v1/vocabulary/snapshot',
            'cursor' => isset($context['cursor']) ? (int) $context['cursor'] : null,
            'limit' => isset($context['limit']) ? (int) $context['limit'] : null,
            'sinceRevision' => isset($context['sinceRevision']) && $context['sinceRevision'] !== null ? (int) $context['sinceRevision'] : null,
            'stage' => isset($context['stage']) ? substr((string) $context['stage'], 0, 80) : 'unknown',
            'conceptId' => isset($context['conceptId']) && $context['conceptId'] !== null ? (int) $context['conceptId'] : null,
            'conceptPublicId' => isset($context['conceptPublicId']) && is_string($context['conceptPublicId']) && $context['conceptPublicId'] !== ''
                ? substr($context['conceptPublicId'], 0, 40)
                : null,
            'relatedPublicId' => isset($context['relatedPublicId']) && is_string($context['relatedPublicId']) && $context['relatedPublicId'] !== ''
                ? substr($context['relatedPublicId'], 0, 40)
                : null,
            'exceptionClass' => $error::class,
            'sqlState' => $sqlState,
            'driverCode' => $driverCode,
            'errorFile' => $this->relativePath($error->getFile()),
            'errorLine' => $error->getLine(),
            'message' => $this->sanitizeMessage($error->getMessage()),
            'stackSummary' => $frames,
            'runtime' => $this->probeRuntime($pdo),
        ];

        return $entry;
    }

    /**
     * Reads the current bounded diagnostic report for authenticated admins.
     *
     * @return array<string, mixed>
     */
    public function readReport(?PDO $pdo = null): array
    {
        $path = $this->logFilePath();
        $entries = [];
        $fileBytes = 0;

        if (is_file($path) && is_readable($path)) {
            $size = @filesize($path);
            $fileBytes = $size !== false ? (int) $size : 0;
            if ($fileBytes > 0 && $fileBytes <= self::MAX_FILE_BYTES * 2) {
                $raw = @file_get_contents($path);
                if (is_string($raw) && $raw !== '') {
                    $decoded = json_decode($raw, true);
                    if (is_array($decoded)) {
                        $entries = array_values(array_filter($decoded, 'is_array'));
                    }
                }
            }
        }

        // Return newest entries first for fast admin triage.
        $entries = array_reverse($entries);

        $logDir = dirname($path);
        return [
            'enabled' => $this->isEnabled(),
            'maxEntries' => $this->maxEntries(),
            'maxFileBytes' => self::MAX_FILE_BYTES,
            'logFileExists' => is_file($path),
            'logDirWritable' => is_dir($logDir) ? is_writable($logDir) : (is_writable($this->storageBase) || is_writable($this->rootDir)),
            'logFileBytes' => $fileBytes,
            'entryCount' => count($entries),
            'runtime' => $this->probeRuntime($pdo),
            'entries' => $entries,
        ];
    }

    /**
     * Clears the diagnostic ring buffer file.
     *
     * @return array{cleared: bool, previousEntryCount: int}
     */
    public function clear(): array
    {
        $path = $this->logFilePath();
        $prevCount = 0;
        if (is_file($path)) {
            $raw = @file_get_contents($path);
            if (is_string($raw) && $raw !== '') {
                $decoded = json_decode($raw, true);
                if (is_array($decoded)) {
                    $prevCount = count($decoded);
                }
            }
            @unlink($path);
        }
        return [
            'cleared' => true,
            'previousEntryCount' => $prevCount,
        ];
    }

    /**
     * @param array<string, mixed> $entry
     */
    private function appendEntry(array $entry): void
    {
        $dir = dirname($this->logFilePath());
        if (!is_dir($dir)) {
            if (!@mkdir($dir, 0750, true) && !is_dir($dir)) {
                error_log('[Yadin][SnapshotDiag] Unable to create diagnostics log directory.');
                return;
            }
        }

        $htaccessPath = $dir . '/.htaccess';
        if (!is_file($htaccessPath)) {
            $denyRule = "<IfModule mod_authz_core.c>\n    Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n    Order deny,allow\n    Deny from all\n</IfModule>\n";
            if (@file_put_contents($htaccessPath, $denyRule, LOCK_EX) === false) {
                error_log('[Yadin][SnapshotDiag] Unable to write diagnostics .htaccess guard.');
            }
        }

        $lockPath = $dir . '/.snapshot_diagnostics.lock';
        $lockHandle = @fopen($lockPath, 'c+');
        if ($lockHandle === false) {
            error_log('[Yadin][SnapshotDiag] Unable to open diagnostics lock file.');
            return;
        }

        try {
            if (!@flock($lockHandle, LOCK_EX)) {
                error_log('[Yadin][SnapshotDiag] Unable to acquire exclusive lock on diagnostics file.');
                return;
            }

            $path = $this->logFilePath();
            $entries = [];
            if (is_file($path) && is_readable($path)) {
                $raw = @file_get_contents($path);
                if (is_string($raw) && $raw !== '') {
                    $decoded = json_decode($raw, true);
                    if (is_array($decoded)) {
                        $entries = array_values(array_filter($decoded, 'is_array'));
                    }
                }
            }

            $entries[] = $entry;
            $cap = $this->maxEntries();
            if (count($entries) > $cap) {
                $entries = array_slice($entries, -$cap);
            }

            $encoded = json_encode($entries, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
            if ($encoded === false) {
                error_log('[Yadin][SnapshotDiag] json_encode failed: ' . json_last_error_msg());
                return;
            }

            // Hard byte-size cap in addition to entry cap.
            while (strlen($encoded) > self::MAX_FILE_BYTES && count($entries) > 1) {
                array_shift($entries);
                $encoded = json_encode($entries, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
                if ($encoded === false) {
                    error_log('[Yadin][SnapshotDiag] json_encode failed while trimming: ' . json_last_error_msg());
                    return;
                }
            }

            $tmpPath = $path . '.tmp.' . getmypid();
            if (@file_put_contents($tmpPath, $encoded, LOCK_EX) !== false) {
                @chmod($tmpPath, 0640);
                if (!@rename($tmpPath, $path)) {
                    @unlink($tmpPath);
                    error_log('[Yadin][SnapshotDiag] Unable to atomically rename diagnostics temp file.');
                }
            } else {
                error_log('[Yadin][SnapshotDiag] Unable to write diagnostics temp file.');
            }
        } finally {
            @flock($lockHandle, LOCK_UN);
            @fclose($lockHandle);
        }
    }

    private function relativePath(string $path): string
    {
        $norm = str_replace('\\', '/', $path);
        $prefix = $this->rootDir . '/';
        if (str_starts_with($norm, $prefix)) {
            return substr($norm, strlen($prefix));
        }
        return basename($norm);
    }

    private function sanitizeMessage(string $message): string
    {
        // Strip control characters and collapse whitespace.
        $clean = preg_replace('/[\x00-\x1F\x7F]+/', ' ', $message) ?? $message;
        // Redact email-like tokens and bearer/auth secrets if ever echoed inside an exception message.
        $clean = preg_replace('/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/', '[redacted-email]', $clean) ?? $clean;
        $clean = preg_replace('/(?i)(bearer\s+)\S+/', '$1[redacted]', $clean) ?? $clean;
        $clean = preg_replace('/(?i)(password|passwd|secret|token|dsn)\s*[:=]\s*\S+/', '$1=[redacted]', $clean) ?? $clean;
        // Replace absolute Unix home paths so cPanel usernames are never stored.
        $clean = preg_replace('#/home[0-9]*/[^/\s]+#', '/home/[user]', $clean) ?? $clean;
        $clean = trim($clean);

        if (strlen($clean) > self::MAX_MESSAGE_LENGTH) {
            return substr($clean, 0, self::MAX_MESSAGE_LENGTH) . '...';
        }
        return $clean;
    }

    private function isAbsolutePath(string $path): bool
    {
        return str_starts_with($path, '/') || preg_match('/^[A-Za-z]:\//', $path) === 1;
    }
}
