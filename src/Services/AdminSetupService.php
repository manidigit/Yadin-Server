<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Database\MigrationRunner;
use Yadin\Http\ApiException;
use Yadin\Security\RateLimiter;
use Yadin\Support\Env;

final class AdminSetupService
{
    private const HARDENED_MIGRATION_018_FILE = '018_vocabulary_split_and_cleanup.sql';
    private const HARDENED_MIGRATION_018_SHA256 = '800dd36115b2e1e4a0f502c51923e0e7da86dcafdf39c55ed5ddedcba2a44e56';

    public function __construct(
        private readonly PDO $pdo,
        private readonly AuthService $authService,
        private readonly RateLimiter $rateLimiter,
        private readonly string $migrationsDir
    ) {}

    /**
     * Returns minimal public setup readiness flags (never exposes secrets or DB internals).
     *
     * @return array{setupRequired: bool, adminExists: bool, migrationsReady: bool, bootstrapEnabled: bool}
     */
    public function status(): array
    {
        $expectedToken = trim((string) (Env::get('ADMIN_BOOTSTRAP_TOKEN', '') ?? ''));
        $bootstrapConfigured = strlen($expectedToken) >= 32;

        $adminExists = $this->hasAnyAdmin();
        $migrationsReady = false;

        if (is_dir($this->migrationsDir)) {
            try {
                $runner = new MigrationRunner($this->pdo, $this->migrationsDir);
                $migrationsReady = $runner->status()['ready'];
            } catch (\Throwable) {
                $migrationsReady = false;
            }
        }

        return [
            'setupRequired' => !$adminExists || !$migrationsReady,
            'adminExists' => $adminExists,
            'migrationsReady' => $migrationsReady,
            'bootstrapEnabled' => $bootstrapConfigured && !$adminExists,
        ];
    }

    /**
     * One-time guarded setup for cPanel shared hosting without SSH:
     * 1. Verifies ADMIN_BOOTSTRAP_TOKEN before touching the database.
     * 2. Refuses permanently (409) if any admin account already exists.
     * 3. Applies pending forward-only migrations (001, 002, 003) non-destructively.
     * 4. Creates the first administrator account.
     *
     * @return array{migrationsApplied: list<string>, user: array<string, mixed>}
     */
    public function runOneTimeSetup(
        string $providedToken,
        string $username,
        ?string $email,
        string $password,
        string $displayName,
        string $ipAddress
    ): array {
        $expectedToken = trim((string) (Env::get('ADMIN_BOOTSTRAP_TOKEN', '') ?? ''));
        if (strlen($expectedToken) < 32) {
            throw new ApiException(
                'BOOTSTRAP_DISABLED',
                'First-admin setup is disabled. Configure ADMIN_BOOTSTRAP_TOKEN (>=32 chars).',
                403
            );
        }
        if ($providedToken === '' || !hash_equals($expectedToken, $providedToken)) {
            throw new ApiException('FORBIDDEN', 'Invalid bootstrap token.', 403);
        }

        if ($this->hasAnyAdmin()) {
            throw new ApiException(
                'BOOTSTRAP_DISABLED',
                'Initial setup has already been completed.',
                409
            );
        }

        $newlyApplied = [];
        if (is_dir($this->migrationsDir)) {
            $this->reconcileLegacyMigrationsBeforeRun();
            $runner = new MigrationRunner($this->pdo, $this->migrationsDir);
            $newlyApplied = $runner->migratePending();
        }

        // Now rate_limits and audit_logs tables are guaranteed to exist
        $this->rateLimiter->hit('admin_setup', $ipAddress, 5, 900, 900);

        $admin = $this->authService->bootstrapFirstAdmin(
            $providedToken,
            $username,
            $email,
            $password,
            $displayName,
            $ipAddress
        );

        return [
            'migrationsApplied' => $newlyApplied,
            'user' => $admin,
        ];
    }

    /**
     * Controlled admin-triggered forward-only migration execution (never invoked during login/review hot paths).
     *
     * @return array{ready: bool, appliedNow: list<string>, pending: list<string>}
     */
    public function applyPendingMigrations(): array
    {
        if (!is_dir($this->migrationsDir)) {
            return ['ready' => false, 'appliedNow' => [], 'pending' => []];
        }
        $this->reconcileLegacyMigrationsBeforeRun();
        $runner = new MigrationRunner($this->pdo, $this->migrationsDir);
        $appliedNow = $runner->migratePending();
        $status = $runner->status();
        return [
            'ready' => $status['ready'],
            'appliedNow' => $appliedNow,
            'pending' => $status['pending'],
        ];
    }

    private function hasAnyAdmin(): bool
    {
        if (!$this->tableExists('users')) {
            return false;
        }
        try {
            $count = (int) $this->pdo->query("SELECT COUNT(*) FROM users WHERE role = 'admin'")->fetchColumn();
            return $count > 0;
        } catch (\Throwable) {
            return false;
        }
    }

    /**
     * On databases where 002 was applied manually before schema_migrations existed,
     * records its checksum so ALTER TABLE ... ADD COLUMN is not re-executed.
     */
    private function reconcileLegacyMigrationsBeforeRun(): void
    {
        $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($driver !== 'mysql') {
            return;
        }

        $m002Path = rtrim($this->migrationsDir, '/\\') . '/002_android_compatibility_and_security.sql';
        if (!is_file($m002Path)) {
            return;
        }

        if (
            $this->tableExists('users')
            && $this->columnExistsMysql('users', 'public_id')
            && $this->tableExists('access_tokens')
            && $this->tableExists('rate_limits')
            && $this->tableExists('vocabulary_obsolete_ids')
        ) {
            $runner = new MigrationRunner($this->pdo, $this->migrationsDir);
            $applied = $runner->getAppliedMigrations();

            foreach (['001_initial_schema.sql', '002_android_compatibility_and_security.sql'] as $file) {
                $path = rtrim($this->migrationsDir, '/\\') . '/' . $file;
                if (!isset($applied[$file]) && is_file($path)) {
                    $sql = (string) file_get_contents($path);
                    $this->pdo->prepare(
                        'INSERT INTO schema_migrations (version, checksum, applied_at) VALUES (:v, :c, :a)'
                    )->execute([
                        'v' => $file,
                        'c' => hash('sha256', $sql),
                        'a' => gmdate('Y-m-d H:i:s'),
                    ]);
                }
            }
        }

        $this->reconcileHardenedMigration018Checksum();
    }

    /**
     * Reconciles schema_migrations checksum for migration 018 when the file was hardened
     * after rev_split_018 had already been applied on production MySQL/MariaDB.
     * Strictly pinned to the known hardened SHA-256 so MigrationRunner's tamper guard remains active.
     */
    private function reconcileHardenedMigration018Checksum(): void
    {
        $m018Path = rtrim($this->migrationsDir, '/\\') . '/' . self::HARDENED_MIGRATION_018_FILE;
        if (!is_file($m018Path) || !$this->tableExists('schema_migrations') || !$this->tableExists('vocabulary_revisions')) {
            return;
        }

        $sql = file_get_contents($m018Path);
        if (!is_string($sql)) {
            return;
        }
        $diskChecksum = hash('sha256', $sql);
        if (!hash_equals(self::HARDENED_MIGRATION_018_SHA256, $diskChecksum)) {
            return;
        }

        $runner = new MigrationRunner($this->pdo, $this->migrationsDir);
        $applied = $runner->getAppliedMigrations();
        $recorded = $applied[self::HARDENED_MIGRATION_018_FILE]['checksum'] ?? null;
        if ($recorded === null || hash_equals($recorded, $diskChecksum)) {
            return;
        }

        $revExists = $this->pdo->query(
            "SELECT 1 FROM vocabulary_revisions WHERE seed_version = 'rev_split_018' LIMIT 1"
        )->fetchColumn();
        if ($revExists === false) {
            return;
        }

        if ($this->tableExists('concepts')) {
            $this->pdo->exec(
                "UPDATE concepts
                 SET status = 'archived',
                     deleted_at = COALESCE(deleted_at, UTC_TIMESTAMP())
                 WHERE public_id = 'aca38c3c-f6e3-4845-a48d-40b35ebbf2b2'
                   AND owner_user_id IS NULL
                   AND active = 0
                   AND (status <> 'archived' OR deleted_at IS NULL)"
            );
        }

        $this->pdo->prepare(
            'UPDATE schema_migrations SET checksum = :checksum WHERE version = :version'
        )->execute([
            'checksum' => self::HARDENED_MIGRATION_018_SHA256,
            'version' => self::HARDENED_MIGRATION_018_FILE,
        ]);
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

    private function columnExistsMysql(string $table, string $column): bool
    {
        $stmt = $this->pdo->prepare(
            'SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t AND COLUMN_NAME = :c'
        );
        $stmt->execute(['t' => $table, 'c' => $column]);
        return (int) $stmt->fetchColumn() > 0;
    }
}
