<?php
declare(strict_types=1);

require dirname(__DIR__) . '/bootstrap/app.php';
require_once dirname(__DIR__) . '/database/MigrationRunner.php';
require_once __DIR__ . '/TestDatabase.php';

use Yadin\App;
use Yadin\Database\MigrationRunner;
use Yadin\Http\ApiException;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Http\Router;
use Yadin\Security\AuditLogger;
use Yadin\Services\AuthService;
use Yadin\Services\GoogleIdTokenVerifier;
use Yadin\Services\SeedImportService;
use Yadin\Services\TokenService;
use Yadin\Support\Uuid;
use Yadin\Tests\TestDatabase;

$passed = 0;
$failed = 0;

function assertTrue(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException('Assertion failed: ' . $message);
    }
}

function assertEquals(mixed $expected, mixed $actual, string $message): void
{
    if ($expected !== $actual) {
        throw new RuntimeException(sprintf(
            'Assertion failed (%s): expected %s, got %s',
            $message,
            json_encode($expected, JSON_UNESCAPED_UNICODE),
            json_encode($actual, JSON_UNESCAPED_UNICODE)
        ));
    }
}

function test(string $name, callable $fn): void
{
    global $passed, $failed;
    try {
        $fn();
        $passed++;
        echo "[PASS] {$name}\n";
    } catch (Throwable $e) {
        $failed++;
        echo "[FAIL] {$name}: {$e->getMessage()}\n";
    }
}

/**
 * @param array<string, mixed>|null $jsonBody
 * @param array<string, string> $headers
 * @param array<string, mixed> $query
 */
function dispatch(
    Router $router,
    string $method,
    string $path,
    ?array $jsonBody = null,
    array $headers = [],
    array $query = [],
    ?string $rawBody = null,
    string $ip = '127.0.0.1'
): Response {
    $body = $rawBody ?? '';
    if ($jsonBody !== null) {
        $body = json_encode($jsonBody, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        if (!isset($headers['Content-Type']) && !isset($headers['content-type'])) {
            $headers['Content-Type'] = 'application/json';
        }
    }
    return $router->dispatch(new Request($method, $path, $query, $headers, $body, $ip));
}

// -----------------------------------------------------------------------------
// 1. Migration SQL audit & MigrationRunner idempotency / checksum tamper test
// -----------------------------------------------------------------------------
test('Migrations: SQL structure, forward-only safety, and MigrationRunner checksum guard', function (): void {
    $migDir = YADIN_ROOT . '/database/migrations';
    $m001 = file_get_contents($migDir . '/001_initial_schema.sql');
    $m002 = file_get_contents($migDir . '/002_android_compatibility_and_security.sql');
    $m003 = file_get_contents($migDir . '/003_personal_learning_and_sync.sql');
    $m004 = file_get_contents($migDir . '/004_admin_vocabulary_drafts.sql');
    $m005 = file_get_contents($migDir . '/005_concept_relations_and_focus_pool.sql');
    $m006 = file_get_contents($migDir . '/006_user_subscriptions.sql');
    $m011 = file_get_contents($migDir . '/011_google_auth.sql');
    $m014 = file_get_contents($migDir . '/014_sync_storage_optimization.sql');
    assertTrue(is_string($m001) && is_string($m002) && is_string($m003) && is_string($m004) && is_string($m005) && is_string($m006) && is_string($m011) && is_string($m014), 'All audited migration files must exist');

    // Verify 002 fixes private concept deletion cascade and tombstone SET NULL
    assertTrue(str_contains($m002, 'FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE'), '002 must cascade private concept delete');
    assertTrue(str_contains($m002, 'FOREIGN KEY (concept_id) REFERENCES concepts(id) ON DELETE SET NULL'), '002 must preserve tombstones with SET NULL');
    assertTrue(str_contains($m002, 'DROP INDEX uq_contents_concept_language_type'), '002 must allow multiple translations per language');
    assertTrue(str_contains($m003, 'uq_user_history_attempt (user_id, review_attempt_id)'), '003 must deduplicate review history per user+attempt');
    assertTrue(str_contains($m004, 'CREATE TABLE IF NOT EXISTS admin_vocabulary_drafts'), '004 must create admin_vocabulary_drafts');
    assertTrue(str_contains($m005, 'CREATE TABLE IF NOT EXISTS concept_relations'), '005 must create concept_relations');
    assertTrue(str_contains($m005, 'CREATE TABLE IF NOT EXISTS user_focus_concepts'), '005 must create user_focus_concepts');
    assertTrue(str_contains($m006, 'CREATE TABLE IF NOT EXISTS subscription_policies'), '006 must create subscription_policies');
    assertTrue(str_contains($m006, 'CREATE TABLE IF NOT EXISTS subscription_admin_requests'), '006 must create subscription_admin_requests');
    assertTrue(str_contains($m006, "subscription_plan VARCHAR(24) NOT NULL DEFAULT 'free'"), '006 must keep safe free DB default');
    assertTrue(str_contains($m011, 'google_sub'), '011 must add google_sub column');
    assertTrue(str_contains($m011, 'MODIFY COLUMN password_hash VARCHAR(255) NULL'), '011 must allow NULL password_hash');
    assertTrue(str_contains($m014, 'idx_sync_change_log_user_entity'), '014 must add composite index on sync_change_log');

    // Verify SQL splitter parses migration files cleanly
    assertTrue(count(MigrationRunner::splitSqlStatements($m001)) >= 10, '001 statement count');
    assertTrue(count(MigrationRunner::splitSqlStatements($m002)) >= 18, '002 statement count');
    assertTrue(count(MigrationRunner::splitSqlStatements($m003)) === 8, '003 statement count');
    assertTrue(count(MigrationRunner::splitSqlStatements($m004)) === 1, '004 statement count');
    assertTrue(count(MigrationRunner::splitSqlStatements($m005)) === 4, '005 statement count');
    assertTrue(count(MigrationRunner::splitSqlStatements($m006)) === 8, '006 statement count');
    assertTrue(count(MigrationRunner::splitSqlStatements($m011)) === 1, '011 statement count');
    assertTrue(count(MigrationRunner::splitSqlStatements($m014)) === 1, '014 statement count');

    // Verify MigrationRunner apply + idempotency + tamper rejection on temp dir
    $tmpDir = sys_get_temp_dir() . '/yadin_mig_test_' . bin2hex(random_bytes(4));
    mkdir($tmpDir, 0700, true);
    try {
        file_put_contents($tmpDir . '/001_test.sql', 'CREATE TABLE t1 (id INTEGER PRIMARY KEY);');
        file_put_contents($tmpDir . '/002_test.sql', 'CREATE TABLE t2 (id INTEGER PRIMARY KEY);');

        $sqlite = new PDO('sqlite::memory:');
        $sqlite->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $runner = new MigrationRunner($sqlite, $tmpDir);

        assertEquals(false, $runner->status()['ready'], 'Pending before migrate');
        $applied = $runner->migratePending();
        assertEquals(['001_test.sql', '002_test.sql'], $applied, 'Both applied');
        assertEquals(true, $runner->status()['ready'], 'Ready after migrate');
        assertEquals([], $runner->migratePending(), 'Second run is idempotent no-op');

        // Tamper with already-applied migration and assert refusal (and DB checksum untouched)
        $recorded001 = $runner->getAppliedMigrations()['001_test.sql']['checksum'];
        $recorded002 = $runner->getAppliedMigrations()['002_test.sql']['checksum'];
        file_put_contents($tmpDir . '/001_test.sql', 'CREATE TABLE t1 (id INTEGER PRIMARY KEY, x TEXT);');
        $threw = false;
        $mismatchMsg = '';
        try {
            $runner->migratePending();
        } catch (RuntimeException $e) {
            $mismatchMsg = $e->getMessage();
            $threw = str_contains($mismatchMsg, 'Checksum mismatch')
                && str_contains($mismatchMsg, 'recorded=')
                && str_contains($mismatchMsg, 'disk=')
                && str_contains($mismatchMsg, 'normalized=');
        }
        assertTrue($threw, 'Tampered migration must be rejected with diagnostic prefixes');
        assertEquals($recorded001, $runner->getAppliedMigrations()['001_test.sql']['checksum'], 'DB checksum must not be overwritten on tamper');

        // Formatting-only differences (CRLF, UTF-8 BOM + CRLF, CR, trailing EOF newline) must match safely
        // without re-running the migration or rewriting schema_migrations.checksum.
        $base001 = 'CREATE TABLE t1 (id INTEGER PRIMARY KEY);';
        $formattingVariants = [
            "CREATE TABLE t1 (id INTEGER PRIMARY KEY);\r\n",
            "\xEF\xBB\xBF" . $base001 . "\r\n",
            $base001 . "\r",
            $base001 . "\n",
        ];
        foreach ($formattingVariants as $idx => $variant) {
            file_put_contents($tmpDir . '/001_test.sql', $variant);
            assertEquals([], $runner->migratePending(), "Formatting variant #{$idx} must not re-run 001");
            assertEquals($recorded001, $runner->getAppliedMigrations()['001_test.sql']['checksum'], "Formatting variant #{$idx} must not overwrite DB checksum");
        }

        // Verify multi-line CRLF/CR/LF and BOM equivalence plus strict rejection of internal whitespace or SQL edits
        $multiLf = "CREATE TABLE t3 (id INTEGER PRIMARY KEY);\nINSERT INTO t3 VALUES (1);\n";
        $multiLfHash = MigrationRunner::computeRawChecksum($multiLf);
        $multiCrlf = "\xEF\xBB\xBFCREATE TABLE t3 (id INTEGER PRIMARY KEY);\r\nINSERT INTO t3 VALUES (1);\r\n";
        $multiCrNoEof = "CREATE TABLE t3 (id INTEGER PRIMARY KEY);\rINSERT INTO t3 VALUES (1);";
        $multiExtraBlank = "CREATE TABLE t3 (id INTEGER PRIMARY KEY);\n\nINSERT INTO t3 VALUES (1);\n";
        $multiChangedSpace = "CREATE TABLE t3  (id INTEGER PRIMARY KEY);\nINSERT INTO t3 VALUES (1);\n";
        $multiChangedComment = "-- note\n" . $multiLf;
        assertTrue(MigrationRunner::checksumMatches($multiLfHash, $multiCrlf), 'BOM + CRLF multi-line variant must match');
        assertTrue(MigrationRunner::checksumMatches($multiLfHash, $multiCrNoEof), 'CR without EOF newline variant must match');
        assertEquals(false, MigrationRunner::checksumMatches($multiLfHash, $multiExtraBlank), 'Internal blank line change must be rejected');
        assertEquals(false, MigrationRunner::checksumMatches($multiLfHash, $multiChangedSpace), 'Internal whitespace change must be rejected');
        assertEquals(false, MigrationRunner::checksumMatches($multiLfHash, $multiChangedComment), 'Comment change must be rejected');

        // Restore formatting-equivalent 001 and verify a new pending migration 003 runs cleanly
        file_put_contents($tmpDir . '/001_test.sql', "\xEF\xBB\xBF" . $base001 . "\r\n");
        file_put_contents($tmpDir . '/003_test.sql', "CREATE TABLE t3 (id INTEGER PRIMARY KEY);\n");
        assertEquals(['003_test.sql'], $runner->migratePending(), 'Only new pending migration 003 must apply');
        assertEquals($recorded001, $runner->getAppliedMigrations()['001_test.sql']['checksum'], '001 recorded checksum stays intact');
        assertEquals($recorded002, $runner->getAppliedMigrations()['002_test.sql']['checksum'], '002 recorded checksum stays intact');
        assertEquals(
            MigrationRunner::computeRawChecksum("CREATE TABLE t3 (id INTEGER PRIMARY KEY);\n"),
            $runner->getAppliedMigrations()['003_test.sql']['checksum'],
            'New migration records raw SHA-256'
        );

        // Pinned migration 021 historical->current compatibility: strict pair + schema check, no re-run, no DB checksum overwrite
        $m021File = '021_bilingual_concepts_and_translations.sql';
        $m021HistSha = 'f29232e35a7659e624976c57716151a725368ef2571a5b5c04c499ec4f955209';
        $m021DiskBytes = (string) file_get_contents($migDir . '/' . $m021File);
        $compatDir = sys_get_temp_dir() . '/yadin_mig021_compat_' . bin2hex(random_bytes(4));
        mkdir($compatDir, 0700, true);
        try {
            file_put_contents($compatDir . '/' . $m021File, $m021DiskBytes);
            $cDb = new PDO('sqlite::memory:');
            $cDb->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
            $cDb->exec('CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)');
            $cDb->prepare('INSERT INTO schema_migrations (version, checksum, applied_at) VALUES (?, ?, ?)')->execute([
                $m021File, $m021HistSha, '2026-12-20 00:00:00',
            ]);
            $cRunner = new MigrationRunner($cDb, $compatDir);

            // A) Without concepts.active_unique_hash, pinned 021 compat MUST refuse.
            $cDb->exec('CREATE TABLE concepts (id INTEGER PRIMARY KEY, owner_user_id INTEGER NULL, language_code TEXT, full_text TEXT, active INTEGER, deleted_at TEXT NULL)');
            $rejectedNoCol = false;
            try {
                $cRunner->migratePending();
            } catch (RuntimeException $e) {
                $rejectedNoCol = str_contains($e->getMessage(), 'Checksum mismatch');
            }
            assertTrue($rejectedNoCol, '021 compat must reject when active_unique_hash column is missing');

            // B) With generated column present but missing unique index, MUST still refuse.
            $cDb->exec('DROP TABLE concepts');
            $cDb->exec("CREATE TABLE concepts (
                id INTEGER PRIMARY KEY,
                owner_user_id INTEGER NULL,
                language_code TEXT,
                full_text TEXT,
                active INTEGER,
                deleted_at TEXT NULL,
                active_unique_hash CHAR(64) GENERATED ALWAYS AS (
                    CASE WHEN deleted_at IS NULL AND active = 1 AND full_text IS NOT NULL
                         THEN COALESCE(owner_user_id, 0) || ':' || language_code || ':' || full_text
                         ELSE NULL END
                ) STORED
            )");
            $rejectedNoIdx = false;
            try {
                $cRunner->migratePending();
            } catch (RuntimeException $e) {
                $rejectedNoIdx = str_contains($e->getMessage(), 'Checksum mismatch');
            }
            assertTrue($rejectedNoIdx, '021 compat must reject when unique index is missing');

            // C) With non-unique index, MUST still refuse.
            $cDb->exec('CREATE INDEX uq_concepts_active_scope_lang_hash ON concepts (active_unique_hash)');
            $rejectedNonUnique = false;
            try {
                $cRunner->migratePending();
            } catch (RuntimeException $e) {
                $rejectedNonUnique = str_contains($e->getMessage(), 'Checksum mismatch');
            }
            assertTrue($rejectedNonUnique, '021 compat must reject non-unique index');

            // D) With valid generated CHAR(64) column + UNIQUE index, MUST pass without re-running 021 or rewriting checksum, and still apply 022.
            $cDb->exec('DROP INDEX uq_concepts_active_scope_lang_hash');
            $cDb->exec('CREATE UNIQUE INDEX uq_concepts_active_scope_lang_hash ON concepts (active_unique_hash)');
            file_put_contents($compatDir . '/022_after_021.sql', 'CREATE TABLE t_after_021 (id INTEGER PRIMARY KEY);');
            assertEquals(['022_after_021.sql'], $cRunner->migratePending(), '021 compat must skip 021 and apply only pending 022');
            assertEquals($m021HistSha, $cRunner->getAppliedMigrations()[$m021File]['checksum'], '021 stored checksum must remain unchanged');

            // E) Wrong recorded hash must still be rejected even with valid schema.
            $cDb->prepare('UPDATE schema_migrations SET checksum = ? WHERE version = ?')->execute([
                str_repeat('a', 64), $m021File,
            ]);
            $rejectedWrongHist = false;
            try {
                $cRunner->migratePending();
            } catch (RuntimeException $e) {
                $rejectedWrongHist = str_contains($e->getMessage(), 'Checksum mismatch');
            }
            assertTrue($rejectedWrongHist, '021 compat must reject unpinned recorded checksum');

            // F) Restore pinned historical hash, alter disk 021 bytes -> MUST still reject.
            $cDb->prepare('UPDATE schema_migrations SET checksum = ? WHERE version = ?')->execute([
                $m021HistSha, $m021File,
            ]);
            file_put_contents($compatDir . '/' . $m021File, $m021DiskBytes . "\n-- tampered\n");
            $rejectedTamperedDisk = false;
            try {
                $cRunner->migratePending();
            } catch (RuntimeException $e) {
                $rejectedTamperedDisk = str_contains($e->getMessage(), 'Checksum mismatch');
            }
            assertTrue($rejectedTamperedDisk, '021 compat must reject altered disk content');

            // G) Same pinned hash pair on a different filename -> MUST reject.
            file_put_contents($compatDir . '/020_fake.sql', $m021DiskBytes);
            file_put_contents($compatDir . '/' . $m021File, $m021DiskBytes);
            $cDb->prepare('INSERT INTO schema_migrations (version, checksum, applied_at) VALUES (?, ?, ?)')->execute([
                '020_fake.sql', $m021HistSha, '2026-12-20 00:00:00',
            ]);
            $rejectedWrongName = false;
            try {
                $cRunner->migratePending();
            } catch (RuntimeException $e) {
                $rejectedWrongName = str_contains($e->getMessage(), 'Checksum mismatch');
            }
            assertTrue($rejectedWrongName, '021 compat must apply strictly to 021 filename only');
        } finally {
            @unlink($compatDir . '/020_fake.sql');
            @unlink($compatDir . '/' . $m021File);
            @unlink($compatDir . '/022_after_021.sql');
            @rmdir($compatDir);
        }
    } finally {
        @unlink($tmpDir . '/001_test.sql');
        @unlink($tmpDir . '/002_test.sql');
        @unlink($tmpDir . '/003_test.sql');
        @rmdir($tmpDir);
    }
});

// -----------------------------------------------------------------------------
// 2. System endpoints, HTTP errors, CORS strict allowlist, no public signup
// -----------------------------------------------------------------------------
test('HTTP core: health (no DB), ready, 404, 405, OPTIONS, malformed JSON, Content-Type, strict CORS, no public signup', function (): void {
    // Health works even if DB provider throws
    $brokenRouter = App::createRouter(static function (): PDO {
        throw new RuntimeException('DB offline');
    }, ['https://yadin.manico.es']);

    $h = dispatch($brokenRouter, 'GET', '/api/v1/health');
    assertEquals(200, $h->status(), 'Health must return 200 even if DB is offline');
    assertEquals('ok', $h->jsonBody()['status'] ?? null, 'Health status ok');

    $rFail = dispatch($brokenRouter, 'GET', '/api/v1/ready');
    assertEquals(503, $rFail->status(), 'Ready must return 503 when DB is offline');

    // Healthy DB router
    $pdo = TestDatabase::createPdo();
    $router = App::createRouter(static fn(): PDO => $pdo, ['https://yadin.manico.es']);

    $rOk = dispatch($router, 'GET', '/api/v1/ready');
    assertEquals(200, $rOk->status(), 'Ready returns 200 when DB is reachable');
    assertEquals('ok', $rOk->jsonBody()['checks']['database'] ?? null, 'DB check ok');

    // CORS strict allowlist
    $corsAllowed = dispatch($router, 'OPTIONS', '/api/v1/auth/login', null, ['Origin' => 'https://yadin.manico.es']);
    assertEquals(204, $corsAllowed->status(), 'OPTIONS preflight returns 204');
    assertEquals('https://yadin.manico.es', $corsAllowed->header('Access-Control-Allow-Origin'), 'Allowlisted origin reflected');
    assertEquals('Origin', $corsAllowed->header('Vary'), 'Vary: Origin set');

    $corsBlocked = dispatch($router, 'GET', '/api/v1/health', null, ['Origin' => 'https://evil.example']);
    assertEquals(null, $corsBlocked->header('Access-Control-Allow-Origin'), 'Unlisted origin must not get ACAO header');

    // 404, 405, no public signup
    assertEquals(404, dispatch($router, 'POST', '/api/v1/auth/register', ['email' => 'a@b.com'])->status(), 'Public signup must not exist');
    assertEquals(404, dispatch($router, 'GET', '/api/v1/does-not-exist')->status(), 'Unknown route -> 404');
    assertEquals(405, dispatch($router, 'DELETE', '/api/v1/health')->status(), 'Wrong method -> 405');

    // Content-Type & malformed JSON
    $wrongCt = dispatch($router, 'POST', '/api/v1/auth/login', null, ['Content-Type' => 'text/plain'], [], '{"email":"a@b.com"}');
    assertEquals(415, $wrongCt->status(), 'Non-JSON Content-Type -> 415');
    $badJson = dispatch($router, 'POST', '/api/v1/auth/login', null, ['Content-Type' => 'application/json'], [], '{broken');
    assertEquals(400, $badJson->status(), 'Malformed JSON -> 400');
    assertEquals('MALFORMED_JSON', $badJson->jsonBody()['error']['code'] ?? null, 'Error envelope code');
});

// -----------------------------------------------------------------------------
// 3. Shared DB end-to-end integration tests: Auth, RBAC, Seed, Personal, Sync
// -----------------------------------------------------------------------------
$pdo = TestDatabase::createPdo();
$bootstrapToken = str_repeat('a1b2c3d4', 8); // 64-char high-entropy test token
putenv('ADMIN_BOOTSTRAP_TOKEN=' . $bootstrapToken);
$_ENV['ADMIN_BOOTSTRAP_TOKEN'] = $bootstrapToken;
$router = App::createRouter(static fn(): PDO => $pdo, ['https://yadin.manico.es']);

$state = [];

test('Admin bootstrap: one-time guarded setup rejects bad token and blocks second bootstrap', function () use ($router, $bootstrapToken, &$state): void {
    $bad = dispatch($router, 'POST', '/api/v1/admin/bootstrap', [
        'username' => 'admin',
        'email' => 'admin@yadin.test',
        'displayName' => 'Yadin Admin',
        'password' => 'StrongAdminPass!2026',
    ], ['X-Bootstrap-Token' => 'wrong-token']);
    assertEquals(403, $bad->status(), 'Wrong bootstrap token -> 403');

    $ok = dispatch($router, 'POST', '/api/v1/admin/bootstrap', [
        'username' => 'admin',
        'email' => 'admin@yadin.test',
        'displayName' => 'Yadin Admin',
        'password' => 'StrongAdminPass!2026',
    ], ['X-Bootstrap-Token' => $bootstrapToken]);
    assertEquals(201, $ok->status(), 'Valid bootstrap -> 201');
    assertEquals('admin', $ok->jsonBody()['user']['role'] ?? null, 'Bootstrapped user is admin');
    $state['adminPublicId'] = $ok->jsonBody()['user']['id'];

    $second = dispatch($router, 'POST', '/api/v1/admin/bootstrap', [
        'username' => 'admin2',
        'email' => 'admin2@yadin.test',
        'displayName' => 'Second Admin',
        'password' => 'StrongAdminPass!2026',
    ], ['X-Bootstrap-Token' => $bootstrapToken]);
    assertEquals(409, $second->status(), 'Second bootstrap must be rejected with 409');
});

test('Auth & token security: login, hashed storage, rotation, reuse revocation, logout, device IDOR', function () use ($router, $pdo, &$state): void {
    $devAdmin = Uuid::v4();
    $login = dispatch($router, 'POST', '/api/v1/auth/login', [
        'email' => 'admin@yadin.test',
        'password' => 'StrongAdminPass!2026',
        'deviceUuid' => $devAdmin,
        'deviceName' => 'Pixel 9 Pro',
        'platform' => 'android',
    ]);
    assertEquals(200, $login->status(), 'Admin login -> 200');
    $data = $login->jsonBody();
    assertTrue(is_string($data['accessToken'] ?? null) && strlen($data['accessToken']) >= 40, 'Access token issued');
    assertTrue(is_string($data['refreshToken'] ?? null) && strlen($data['refreshToken']) >= 80, 'Refresh token issued');
    $state['adminAccess'] = $data['accessToken'];
    $state['adminRefresh'] = $data['refreshToken'];

    // Verify no plaintext password or raw tokens stored in DB
    $pwHash = (string) $pdo->query("SELECT password_hash FROM users WHERE username = 'admin'")->fetchColumn();
    assertTrue(!str_contains($pwHash, 'StrongAdminPass'), 'Password must be hashed');
    assertTrue(password_verify('StrongAdminPass!2026', $pwHash), 'Password hash verifies');

    $rawAccessCount = (int) $pdo->query("SELECT COUNT(*) FROM access_tokens WHERE token_hash = " . $pdo->quote($state['adminAccess']))->fetchColumn();
    $rawRefreshCount = (int) $pdo->query("SELECT COUNT(*) FROM refresh_tokens WHERE token_hash = " . $pdo->quote($state['adminRefresh']))->fetchColumn();
    assertEquals(0, $rawAccessCount, 'Raw access token must never be stored');
    assertEquals(0, $rawRefreshCount, 'Raw refresh token must never be stored');

    // Create two member accounts (Alice & Bob) via admin endpoint
    $cAlice = dispatch($router, 'POST', '/api/v1/admin/users', [
        'username' => 'alice',
        'email' => 'alice@yadin.test',
        'displayName' => 'Alice',
        'password' => 'AliceSecretPass123!',
        'role' => 'member',
    ], ['Authorization' => 'Bearer ' . $state['adminAccess']]);
    assertEquals(201, $cAlice->status(), 'Admin creates Alice');
    $state['alicePublicId'] = $cAlice->jsonBody()['user']['id'];

    $cBob = dispatch($router, 'POST', '/api/v1/admin/users', [
        'username' => 'bob',
        'email' => 'bob@yadin.test',
        'displayName' => 'Bob',
        'password' => 'BobSecretPass123!',
        'role' => 'member',
    ], ['Authorization' => 'Bearer ' . $state['adminAccess']]);
    assertEquals(201, $cBob->status(), 'Admin creates Bob');
    $state['bobPublicId'] = $cBob->jsonBody()['user']['id'];

    // Alice logs in on Device 1 (by username!) and Device 2 (by email)
    $aliceDev1Uuid = Uuid::v4();
    $aliceDev2Uuid = Uuid::v4();
    $aLogin1 = dispatch($router, 'POST', '/api/v1/auth/login', [
        'username' => 'alice',
        'password' => 'AliceSecretPass123!',
        'deviceUuid' => $aliceDev1Uuid,
        'deviceName' => 'Alice Phone',
        'platform' => 'android',
    ]);
    assertEquals(200, $aLogin1->status(), 'Alice login dev1 via username');
    $a1 = $aLogin1->jsonBody();

    // Member cannot access admin routes -> 403
    $memberAdminTry = dispatch($router, 'GET', '/api/v1/admin/users', null, ['Authorization' => 'Bearer ' . $a1['accessToken']]);
    assertEquals(403, $memberAdminTry->status(), 'Member accessing admin route -> 403');

    // Refresh rotation on Alice dev1
    $rot = dispatch($router, 'POST', '/api/v1/auth/refresh', ['refreshToken' => $a1['refreshToken']]);
    assertEquals(200, $rot->status(), 'First refresh rotation succeeds');
    $a1New = $rot->jsonBody();
    assertTrue($a1New['refreshToken'] !== $a1['refreshToken'], 'Refresh token rotated');

    // Reusing old refresh token MUST fail AND revoke the entire device token family!
    $reuse = dispatch($router, 'POST', '/api/v1/auth/refresh', ['refreshToken' => $a1['refreshToken']]);
    assertEquals(401, $reuse->status(), 'Reused refresh token -> 401');
    assertEquals('REFRESH_TOKEN_REUSED', $reuse->jsonBody()['error']['code'] ?? null, 'Reuse detected');

    // Even the newly rotated access & refresh tokens from that compromised family must now be revoked
    assertEquals(401, dispatch($router, 'GET', '/api/v1/auth/me', null, ['Authorization' => 'Bearer ' . $a1New['accessToken']])->status(), 'Compromised family access token revoked');
    assertEquals(401, dispatch($router, 'POST', '/api/v1/auth/refresh', ['refreshToken' => $a1New['refreshToken']])->status(), 'Compromised family refresh token revoked');

    // Network-dropout retry grace: same refreshAttemptId succeeds while successor is unused, then blocks mismatch/post-use replay
    $aliceGraceDev = Uuid::v4();
    $gLogin = dispatch($router, 'POST', '/api/v1/auth/login', [
        'email' => 'alice@yadin.test',
        'password' => 'AliceSecretPass123!',
        'deviceUuid' => $aliceGraceDev,
        'deviceName' => 'Alice Retry Phone',
        'platform' => 'android',
    ])->jsonBody();
    $attemptId = Uuid::v4();
    $gRot1 = dispatch($router, 'POST', '/api/v1/auth/refresh', [
        'refreshToken' => $gLogin['refreshToken'],
        'refreshAttemptId' => $attemptId,
    ]);
    assertEquals(200, $gRot1->status(), 'Initial refresh with attemptId succeeds');
    $gTok1 = $gRot1->jsonBody();

    // Retry with SAME refreshAttemptId recovers cleanly and supersedes unacknowledged gTok1
    $gRotRetry = dispatch($router, 'POST', '/api/v1/auth/refresh', [
        'refreshToken' => $gLogin['refreshToken'],
        'refreshAttemptId' => $attemptId,
    ]);
    assertEquals(200, $gRotRetry->status(), 'Idempotent retry with matching refreshAttemptId succeeds');
    $gTok2 = $gRotRetry->jsonBody();
    assertTrue($gTok2['refreshToken'] !== $gTok1['refreshToken'], 'Retry issues fresh replacement token');
    assertEquals(401, dispatch($router, 'GET', '/api/v1/auth/me', null, ['Authorization' => 'Bearer ' . $gTok1['accessToken']])->status(), 'Superseded unacknowledged access token revoked');
    assertEquals(200, dispatch($router, 'GET', '/api/v1/auth/me', null, ['Authorization' => 'Bearer ' . $gTok2['accessToken']])->status(), 'Recovered access token works');

    // Consuming recovered token gTok2 permanently closes the grace window for gLogin's token
    $gRotNext = dispatch($router, 'POST', '/api/v1/auth/refresh', [
        'refreshToken' => $gTok2['refreshToken'],
        'refreshAttemptId' => Uuid::v4(),
    ]);
    assertEquals(200, $gRotNext->status(), 'Using recovered refresh token succeeds');
    $gTok3 = $gRotNext->jsonBody();

    $gReplayAfterUse = dispatch($router, 'POST', '/api/v1/auth/refresh', [
        'refreshToken' => $gLogin['refreshToken'],
        'refreshAttemptId' => $attemptId,
    ]);
    assertEquals(401, $gReplayAfterUse->status(), 'Replay after successor consumption is rejected');
    assertEquals('REFRESH_TOKEN_REUSED', $gReplayAfterUse->jsonBody()['error']['code'] ?? null, 'Post-consumption replay revokes family');
    assertEquals(401, dispatch($router, 'GET', '/api/v1/auth/me', null, ['Authorization' => 'Bearer ' . $gTok3['accessToken']])->status(), 'Post-consumption replay revokes active family access token');

    // Re-login Alice on dev1 and dev2 + Bob on devB
    $aLogin1b = dispatch($router, 'POST', '/api/v1/auth/login', [
        'email' => 'alice@yadin.test',
        'password' => 'AliceSecretPass123!',
        'deviceUuid' => $aliceDev1Uuid,
        'deviceName' => 'Alice Phone',
        'platform' => 'android',
    ])->jsonBody();
    $aLogin2 = dispatch($router, 'POST', '/api/v1/auth/login', [
        'email' => 'alice@yadin.test',
        'password' => 'AliceSecretPass123!',
        'deviceUuid' => $aliceDev2Uuid,
        'deviceName' => 'Alice Web',
        'platform' => 'web',
    ])->jsonBody();
    $bLogin = dispatch($router, 'POST', '/api/v1/auth/login', [
        'email' => 'bob@yadin.test',
        'password' => 'BobSecretPass123!',
        'deviceUuid' => Uuid::v4(),
        'deviceName' => 'Bob Phone',
        'platform' => 'android',
    ])->jsonBody();

    // Cross-account device revoke IDOR check: Bob cannot revoke Alice's device
    $aliceDeviceId = $aLogin1b['device']['id'];
    $idorDev = dispatch($router, 'DELETE', '/api/v1/auth/devices/' . $aliceDeviceId, null, ['Authorization' => 'Bearer ' . $bLogin['accessToken']]);
    assertEquals(404, $idorDev->status(), 'Bob cannot revoke Alice device');

    // Alice still authenticated on /api/v1/me alias
    assertEquals(200, dispatch($router, 'GET', '/api/v1/me', null, ['Authorization' => 'Bearer ' . $aLogin1b['accessToken']])->status(), '/api/v1/me alias works');

    $state['aliceAccess1'] = $aLogin1b['accessToken'];
    $state['aliceAccess2'] = $aLogin2['accessToken'];
    $state['bobAccess'] = $bLogin['accessToken'];
});

test('Canonical seed import: SHA-256 verification, exact counts, multi-translation order, idempotency', function () use ($router, $pdo, &$state): void {
    // Pre-create a private concept for Alice to prove seed import NEVER touches private user words
    $prePriv = dispatch($router, 'POST', '/api/v1/me/vocabulary', [
        'entryType' => 'WORD',
        'defaultDifficulty' => 'MEDIUM',
        'contents' => [
            ['languageCode' => 'es', 'text' => 'mi palabra privada', 'translationIndex' => 0],
            ['languageCode' => 'fa', 'text' => 'واژه خصوصی اول', 'note' => 'یادداشت ۱', 'translationIndex' => 0],
            ['languageCode' => 'fa', 'text' => 'واژه خصوصی دوم', 'note' => 'یادداشت ۲', 'translationIndex' => 1],
        ],
    ], ['Authorization' => 'Bearer ' . $state['aliceAccess1']]);
    assertEquals(201, $prePriv->status(), 'Create private concept before seed import');
    $state['alicePrivateId'] = $prePriv->jsonBody()['concept']['id'];

    // Create a self-contained, SHA-256-verified seed fixture under a temporary STORAGE_PATH
    // so CI backend tests never rely on static vocabulary blobs in Git.
    $tmpStorageRoot = sys_get_temp_dir() . '/yadin_seed_fixture_' . bin2hex(random_bytes(4));
    $tmpSeedDir = $tmpStorageRoot . '/seed';
    mkdir($tmpSeedDir, 0700, true);
    $state['seedFixtureRoot'] = $tmpStorageRoot;
    $state['prevStoragePathEnv'] = getenv('STORAGE_PATH');
    $state['prevStoragePath$_ENV'] = $_ENV['STORAGE_PATH'] ?? null;
    $state['prevStoragePath$_SERVER'] = $_SERVER['STORAGE_PATH'] ?? null;
    putenv('STORAGE_PATH=' . $tmpStorageRoot);
    $_ENV['STORAGE_PATH'] = $tmpStorageRoot;
    $_SERVER['STORAGE_PATH'] = $tmpStorageRoot;

    register_shutdown_function(static function () use ($tmpStorageRoot): void {
        @unlink($tmpStorageRoot . '/seed/seed_manifest.json');
        @unlink($tmpStorageRoot . '/seed/vocabulary_seed.json.gz');
        @rmdir($tmpStorageRoot . '/seed');
        @rmdir($tmpStorageRoot);
    });

    $categories = [];
    for ($i = 0; $i < 12; $i++) {
        $categories[] = [
            'id' => Uuid::v4(),
            'name' => 'دسته نمونه ' . ($i + 1),
            'sortOrder' => $i,
            'isDefault' => $i === 0,
        ];
    }

    $concepts = [];
    $contents = [];
    $conceptCategories = [];
    $difficultyStates = [];
    for ($i = 0; $i < 15; $i++) {
        $cid = Uuid::v4();
        $catId = $categories[$i % 12]['id'];
        $concepts[] = [
            'id' => $cid,
            'categoryId' => $catId,
            'entryType' => $i === 0 ? 'PHRASE' : 'WORD',
            'active' => true,
            'createdAt' => 1764000000000 + $i,
            'updatedAt' => 1764000000000 + $i,
            'grammarRole' => $i === 0 ? 'EXPRESSION' : 'NOUN',
            'isNegative' => false,
        ];
        $contents[] = [
            'id' => Uuid::v4(),
            'conceptId' => $cid,
            'languageCode' => 'es',
            'text' => 'término_' . ($i + 1),
            'canonicalKey' => 'termino_' . ($i + 1),
            'note' => $i === 0 ? 'نکته دستوری' : null,
            'translationIndex' => 0,
        ];
        $faMeaningsCount = $i === 0 ? 3 : 1;
        for ($t = 0; $t < $faMeaningsCount; $t++) {
            $contents[] = [
                'id' => Uuid::v4(),
                'conceptId' => $cid,
                'languageCode' => 'fa',
                'text' => 'معنی ' . ($i + 1) . '_' . ($t + 1),
                'canonicalKey' => 'معنی ' . ($i + 1) . '_' . ($t + 1),
                'note' => null,
                'translationIndex' => $t,
            ];
        }
        $conceptCategories[] = ['conceptId' => $cid, 'categoryId' => $catId];
        $diff = $i % 2 === 0 ? 'EASY' : 'MEDIUM';
        foreach (['NORMAL', 'REVERSE'] as $dir) {
            $difficultyStates[] = [
                'id' => Uuid::v4(),
                'conceptId' => $cid,
                'direction' => $dir,
                'current' => $diff,
                'consecutiveCorrect' => 0,
                'consecutiveWrong' => 0,
                'hasReachedVeryHard' => false,
            ];
        }
    }

    $relations = [
        [
            'id' => Uuid::v4(),
            'sourceConceptId' => $concepts[0]['id'],
            'targetConceptId' => $concepts[1]['id'],
            'relationType' => 'RELATED_TO',
            'isBidirectional' => true,
            'confidence' => 0.95,
            'source' => 'SEED',
            'note' => 'ارتباط آزمایشی اول',
        ],
        [
            'id' => Uuid::v4(),
            'sourceConceptId' => $concepts[2]['id'],
            'targetConceptId' => $concepts[3]['id'],
            'relationType' => 'SYNONYM',
            'isBidirectional' => true,
            'confidence' => 0.90,
            'source' => 'SEED',
            'note' => null,
        ],
    ];
    $obsoleteIds = [Uuid::v4(), Uuid::v4()];

    $seedPayload = [
        'schemaVersion' => 1,
        'seedVersion' => '126_test_fixture',
        'data' => [
            'categories' => $categories,
            'concepts' => $concepts,
            'contents' => $contents,
            'conceptCategories' => $conceptCategories,
            'difficultyStates' => $difficultyStates,
            'relations' => $relations,
            'obsoleteConceptIds' => $obsoleteIds,
        ],
    ];
    $gzBytes = gzencode(json_encode($seedPayload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR), 6);
    assertTrue(is_string($gzBytes), 'Compress temporary test seed JSON');
    $pkgPath = $tmpSeedDir . '/vocabulary_seed.json.gz';
    file_put_contents($pkgPath, $gzBytes);
    $sha = hash_file('sha256', $pkgPath);
    file_put_contents($tmpSeedDir . '/seed_manifest.json', json_encode([
        'schemaVersion' => 1,
        'seedRevision' => 126,
        'seedVersion' => '126_test_fixture',
        'conceptCount' => count($concepts),
        'compressed' => true,
        'sha256' => $sha,
        'changelogEn' => 'Temporary CI fixture seed',
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
    $state['expectedSeedConcepts'] = count($concepts);

    $imp1 = dispatch($router, 'POST', '/api/v1/admin/vocabulary/import-seed', [], ['Authorization' => 'Bearer ' . $state['adminAccess']]);
    assertEquals(201, $imp1->status(), 'First canonical seed import -> 201');
    $r1 = $imp1->jsonBody();
    assertEquals(false, $r1['alreadyImported'] ?? null, 'First import alreadyImported=false');
    assertEquals(126, $r1['seedRevision'] ?? null, 'Seed revision 126');
    assertEquals(12, $r1['categoriesImported'] ?? null, '12 global categories');
    assertEquals(15, $r1['conceptsImported'] ?? null, '15 canonical fixture concepts');
    assertEquals(32, $r1['contentsImported'] ?? null, '32 canonical fixture contents');
    assertEquals(15, $r1['conceptCategoriesImported'] ?? null, '15 concept-category links');
    assertEquals(2, $r1['relationsImported'] ?? null, '2 seed relations imported');
    assertEquals(2, $r1['obsoleteIdsRecorded'] ?? null, '2 obsolete IDs');

    // Verify exact DB counts
    $faCount = (int) $pdo->query("SELECT COUNT(*) FROM contents cnt INNER JOIN concepts c ON c.id = cnt.concept_id WHERE c.owner_user_id IS NULL AND cnt.language_code = 'fa'")->fetchColumn();
    assertEquals(17, $faCount, '17 global Persian translations preserved');

    // Verify multi-translation concept ordering preserved (>1 fa row)
    $multiId = (string) $pdo->query("SELECT c.public_id FROM concepts c INNER JOIN contents cnt ON cnt.concept_id = c.id WHERE c.owner_user_id IS NULL AND cnt.language_code = 'fa' GROUP BY c.id HAVING COUNT(*) >= 3 LIMIT 1")->fetchColumn();
    assertTrue(Uuid::isValid($multiId), 'Found multi-translation global concept');
    $state['sampleGlobalConceptId'] = $multiId;

    // Second import must be idempotent (alreadyImported=true, 0 duplicates, private word intact)
    $imp2 = dispatch($router, 'POST', '/api/v1/admin/vocabulary/import-seed', [], ['Authorization' => 'Bearer ' . $state['adminAccess']]);
    assertEquals(200, $imp2->status(), 'Second seed import -> 200 idempotent');
    assertEquals(true, $imp2->jsonBody()['alreadyImported'] ?? null, 'Second import alreadyImported=true');

    $aliceStillThere = dispatch($router, 'GET', '/api/v1/me/vocabulary/' . $state['alicePrivateId'], null, ['Authorization' => 'Bearer ' . $state['aliceAccess1']]);
    assertEquals(200, $aliceStillThere->status(), 'Alice private word survived seed import');
    assertEquals(3, count($aliceStillThere->jsonBody()['concept']['contents'] ?? []), 'Alice multi-translation private word intact');
});

test('Official relations-only import restores missing links and keeps vocabulary unchanged', function () use ($router, $pdo, &$state): void {
    $relationId = $pdo->query("SELECT public_id FROM concept_relations WHERE source = 'SEED' ORDER BY id LIMIT 1")->fetchColumn();
    $pdo->prepare('DELETE FROM concept_relations WHERE public_id = :id')->execute(['id' => $relationId]);
    $conceptBefore = $pdo->query('SELECT * FROM concepts WHERE owner_user_id IS NULL ORDER BY id LIMIT 1')->fetch(PDO::FETCH_ASSOC);
    $headers = ['Authorization' => 'Bearer ' . $state['adminAccess']];
    $query = ['mode' => 'relations'];

    $first = dispatch($router, 'POST', '/api/v1/admin/vocabulary/import-seed', [], $headers, $query);
    assertEquals(201, $first->status(), 'Restores missing relation');
    assertEquals(1, $first->jsonBody()['relationsImported'], 'Exactly one link was restored');
    assertEquals(0, $first->jsonBody()['conceptsImported'], 'No concepts were imported');
    assertEquals($conceptBefore, $pdo->query('SELECT * FROM concepts WHERE owner_user_id IS NULL ORDER BY id LIMIT 1')->fetch(PDO::FETCH_ASSOC), 'Public concept unchanged');
    assertEquals(126, (int) $pdo->query('SELECT MAX(revision_number) FROM vocabulary_revisions')->fetchColumn(), 'Revision unchanged');

    $second = dispatch($router, 'POST', '/api/v1/admin/vocabulary/import-seed', [], $headers, $query);
    assertEquals(200, $second->status(), 'Safe to retry');
    assertEquals(0, $second->jsonBody()['relationsImported'], 'No duplicate links');

    // Restore STORAGE_PATH env after seed fixture tests complete
    $prevEnv = $state['prevStoragePathEnv'] ?? false;
    if ($prevEnv === false) {
        putenv('STORAGE_PATH');
    } else {
        putenv('STORAGE_PATH=' . $prevEnv);
    }
    if ($state['prevStoragePath$_ENV'] === null) {
        unset($_ENV['STORAGE_PATH']);
    } else {
        $_ENV['STORAGE_PATH'] = $state['prevStoragePath$_ENV'];
    }
    if ($state['prevStoragePath$_SERVER'] === null) {
        unset($_SERVER['STORAGE_PATH']);
    } else {
        $_SERVER['STORAGE_PATH'] = $state['prevStoragePath$_SERVER'];
    }
});

test('Vocabulary publication recovers pre-baseline changes without rewriting concepts', function (): void {
    $db = TestDatabase::createPdo();
    $db->prepare("INSERT INTO users (id, public_id, username, password_hash, display_name, role) VALUES (1, ?, 'tester', 'unused', 'Tester', 'admin')")
        ->execute([Uuid::v4()]);
    $publisher = new \Yadin\Services\VocabularyPublisherService(
        $db,
        $query = new \Yadin\Services\VocabularyQueryService($db),
        new \Yadin\Security\AuditLogger($db)
    );
    $legacy = Uuid::v4();
    $archived = Uuid::v4();
    $edited = Uuid::v4();
    $fresh = Uuid::v4();
    $makeConcept = static fn(string $id, string $term): array => [
        'id' => $id,
        'entryType' => 'WORD',
        'contents' => [
            ['languageCode' => 'es', 'text' => $term, 'translationIndex' => 0],
            ['languageCode' => 'fa', 'text' => 'آزمایش', 'translationIndex' => 0],
        ],
    ];
    $publisher->publishRevision(1, ['upserts' => [
        $makeConcept($legacy, 'prueba'),
        $makeConcept($archived, 'archivo'),
        $makeConcept($edited, 'anterior'),
    ]], '127.0.0.1');
    $db->exec('UPDATE vocabulary_revisions SET revision_number = 125');
    $db->prepare("UPDATE concepts SET status = 'archived', active = 0 WHERE public_id = :id")
        ->execute(['id' => $archived]);
    $result = $publisher->publishRevision(1, ['upserts' => [
        $makeConcept($edited, 'actual'),
        $makeConcept($fresh, 'nuevo'),
    ]], '127.0.0.1');
    assertEquals(127, $result['revisionNumber'], 'Release must exceed the bundled 126 even when server is at 125');
    $changes = $query->getChanges(126, 0, 20)['changes'];
    $byId = array_column($changes, null, 'conceptId');
    assertEquals(4, count($changes), 'Two new entries and two recovered entries with no duplicate ID');
    assertEquals('upsert', $byId[$legacy]['operation'], 'Old public word is recovered');
    assertEquals(1, $byId[$legacy]['concept']['version'], 'Recovery does not rewrite the public word');
    assertEquals('delete', $byId[$archived]['operation'], 'Old archived word stays archived');
    assertEquals('actual', $byId[$edited]['concept']['contents'][0]['text'], 'Current batch wins over historical payload');
    assertEquals('upsert', $byId[$fresh]['operation'], 'New batch word is available to Android');
    $publisher->publishRevision(1, ['upserts' => [$makeConcept($fresh, 'nuevo')]], '127.0.0.1');
    assertEquals(1, count($query->getChanges(127, 0, 20)['changes']), 'Later publish does not replay recovered IDs');
});

test('Global vocabulary API & admin publish: manifest, snapshot, changes, tombstones, no private/draft leak', function () use ($router, $pdo, &$state): void {
    // Insert a draft global concept directly to ensure it never leaks
    $draftUuid = Uuid::v4();
    $pdo->prepare("INSERT INTO concepts (public_id, owner_user_id, entry_type, default_difficulty, status, active) VALUES (:pub, NULL, 'WORD', 'EASY', 'draft', 1)")
        ->execute(['pub' => $draftUuid]);

    $manifest = dispatch($router, 'GET', '/api/v1/vocabulary/manifest');
    assertEquals(200, $manifest->status(), 'Manifest returns 200');
    assertEquals(126, $manifest->jsonBody()['revisionNumber'] ?? null, 'Manifest revision 126');
    assertEquals($state['expectedSeedConcepts'], $manifest->jsonBody()['conceptCount'] ?? null, 'Manifest excludes private & draft concepts');

    $snap = dispatch($router, 'GET', '/api/v1/vocabulary/snapshot', null, [], ['cursor' => '0', 'limit' => '10']);
    assertEquals(200, $snap->status(), 'Snapshot returns 200');
    $snapBody = $snap->jsonBody();
    assertEquals(10, count($snapBody['items'] ?? []), 'Snapshot page size 10');
    assertEquals(12, count($snapBody['categories'] ?? []), 'Snapshot first page includes 12 categories');
    assertTrue($snapBody['hasMore'] === true && $snapBody['nextCursor'] !== null, 'Snapshot pagination cursor present');

    // Ensure Alice's private concept and draft concept are NOT in global snapshot
    foreach ($snapBody['items'] as $item) {
        assertTrue($item['id'] !== $state['alicePrivateId'], 'Private concept must never appear in global snapshot');
        assertTrue($item['id'] !== $draftUuid, 'Draft concept must never appear in global snapshot');
    }

    // Admin cannot globally overwrite or delete a private user concept
    $touchPriv = dispatch($router, 'POST', '/api/v1/admin/vocabulary/publish', [
        'deletes' => [$state['alicePrivateId']],
    ], ['Authorization' => 'Bearer ' . $state['adminAccess']]);
    assertEquals(409, $touchPriv->status(), 'Admin publish cannot delete a user private concept');

    // Admin publishes revision 127 (1 new concept + 1 tombstone delete)
    $newGlobalUuid = Uuid::v4();
    $pub121 = dispatch($router, 'POST', '/api/v1/admin/vocabulary/publish', [
        'seedVersion' => 'v127_curated',
        'changelogEn' => 'Added 1 term and archived 1 obsolete term',
        'upserts' => [[
            'id' => $newGlobalUuid,
            'entryType' => 'PHRASE',
            'defaultDifficulty' => 'MEDIUM',
            'contents' => [
                ['languageCode' => 'es', 'text' => 'buenos días', 'translationIndex' => 0],
                ['languageCode' => 'fa', 'text' => 'صبح بخیر', 'translationIndex' => 0],
                ['languageCode' => 'fa', 'text' => 'روز بخیر', 'note' => 'کاربرد مودبانه', 'translationIndex' => 1],
            ],
        ]],
        'deletes' => [Uuid::v4()],
    ], ['Authorization' => 'Bearer ' . $state['adminAccess']]);
    assertEquals(201, $pub121->status(), 'Admin publish next rev -> 201');
    assertEquals(127, $pub121->jsonBody()['revisionNumber'] ?? null, 'Revision incremented to 127');

    // Delta changes since revision 126 return both upsert (with multi-translation) and delete tombstone
    $changes = dispatch($router, 'GET', '/api/v1/vocabulary/changes', null, [], ['sinceRevision' => '126', 'limit' => '50']);
    assertEquals(200, $changes->status(), 'Changes endpoint returns 200');
    $chItems = $changes->jsonBody()['changes'] ?? [];
    assertEquals(2, count($chItems), '2 changes in revision 127');
    $ops = array_column($chItems, 'operation');
    assertTrue(in_array('upsert', $ops, true) && in_array('delete', $ops, true), 'Both upsert and delete tombstone present');
});

test('Personal vocabulary & settings: strict User A vs User B IDOR isolation and D99 key guard', function () use ($router, &$state): void {
    // Bob cannot view, update, or delete Alice's private concept
    assertEquals(404, dispatch($router, 'GET', '/api/v1/me/vocabulary/' . $state['alicePrivateId'], null, ['Authorization' => 'Bearer ' . $state['bobAccess']])->status(), 'Bob cannot GET Alice private word');
    assertEquals(404, dispatch($router, 'PATCH', '/api/v1/me/vocabulary/' . $state['alicePrivateId'], ['defaultDifficulty' => 'HARD'], ['Authorization' => 'Bearer ' . $state['bobAccess']])->status(), 'Bob cannot PATCH Alice private word');
    assertEquals(404, dispatch($router, 'DELETE', '/api/v1/me/vocabulary/' . $state['alicePrivateId'], null, ['Authorization' => 'Bearer ' . $state['bobAccess']])->status(), 'Bob cannot DELETE Alice private word');

    // Bob's list must be empty
    $bobList = dispatch($router, 'GET', '/api/v1/me/vocabulary', null, ['Authorization' => 'Bearer ' . $state['bobAccess']])->jsonBody();
    assertEquals(0, count($bobList['items'] ?? []), 'Bob sees zero of Alice private concepts');

    // Alice creates a personal category and updates her private concept
    $catRes = dispatch($router, 'POST', '/api/v1/me/categories', ['name' => 'سفر اسپانیا'], ['Authorization' => 'Bearer ' . $state['aliceAccess1']]);
    assertEquals(201, $catRes->status(), 'Alice creates personal category');
    $aliceCatId = $catRes->jsonBody()['category']['id'];

    // Bob cannot link a concept to Alice's private category
    $bobBadCat = dispatch($router, 'POST', '/api/v1/me/vocabulary', [
        'categoryId' => $aliceCatId,
        'contents' => [['languageCode' => 'es', 'text' => 'hola']],
    ], ['Authorization' => 'Bearer ' . $state['bobAccess']]);
    assertEquals(422, $bobBadCat->status(), 'Bob cannot link Alice private category');

    // Settings CRUD + D99 device-only key rejection
    $d99Reject = dispatch($router, 'PUT', '/api/v1/me/settings', [
        'settings' => ['seedRevision' => 120],
    ], ['Authorization' => 'Bearer ' . $state['aliceAccess1']]);
    assertEquals(422, $d99Reject->status(), 'Device-only key seedRevision must be rejected');

    $setOk = dispatch($router, 'PUT', '/api/v1/me/settings', [
        'settings' => [
            'reviewAlgorithm' => 'FSRS',
            'dailyGoal' => 25,
            'themeMode' => 'DARK',
        ],
    ], ['Authorization' => 'Bearer ' . $state['aliceAccess1']]);
    assertEquals(200, $setOk->status(), 'Alice saves account settings');
    assertEquals('FSRS', $setOk->jsonBody()['settings']['reviewAlgorithm']['value'] ?? null, 'Setting persisted');

    // Bob's settings remain empty
    $bobSettings = dispatch($router, 'GET', '/api/v1/me/settings', null, ['Authorization' => 'Bearer ' . $state['bobAccess']])->jsonBody();
    assertEquals([], $bobSettings['settings'] ?? null, 'Bob cannot see Alice settings');
});

test('Multi-device personal sync: NORMAL/REVERSE independence, idempotency, append-only history, conflicts, isolation', function () use ($router, $pdo, &$state): void {
    $globalCid = $state['sampleGlobalConceptId'];
    $lsNormalId = Uuid::v4();
    $lsReverseId = Uuid::v4();
    $dsNormalId = Uuid::v4();
    $sessionId = Uuid::v4();
    $sessionItemId = Uuid::v4();
    $historyId = Uuid::v4();
    $attemptId = "{$sessionId}_{$globalCid}_NORMAL_0";
    $opLsNormal = Uuid::v4();
    $opHistory = Uuid::v4();

    // Device 1 pushes NORMAL + REVERSE learning states, difficulty, session, session item, append-only history, and achievement
    $push1 = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [
            [
                'operationId' => $opLsNormal,
                'entityType' => 'learning_state',
                'entityId' => $lsNormalId,
                'operation' => 'upsert',
                'baseVersion' => 0,
                'payload' => [
                    'conceptId' => $globalCid,
                    'direction' => 'NORMAL',
                    'stage' => 'WEEKLY',
                    'nextReviewDay' => '2026-12-05',
                    'lastReviewedDay' => '2026-11-28',
                    'sm2Repetitions' => 3,
                    'sm2EasinessFactor' => 2.6,
                    'sm2IntervalDays' => 7,
                    'fsrsStability' => 8.45,
                    'fsrsDifficulty' => 4.2,
                    'fsrsReps' => 3,
                    'fsrsLapses' => 0,
                    'fsrsState' => 2,
                    'clientCreatedAt' => 1764310000000,
                    'clientUpdatedAt' => 1764310500000,
                ],
            ],
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'learning_state',
                'entityId' => $lsReverseId,
                'operation' => 'upsert',
                'baseVersion' => 0,
                'payload' => [
                    'conceptId' => $globalCid,
                    'direction' => 'REVERSE',
                    'stage' => 'DAILY',
                    'nextReviewDay' => '2026-11-29',
                    'lastReviewedDay' => '2026-11-28',
                ],
            ],
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'difficulty_state',
                'entityId' => $dsNormalId,
                'operation' => 'upsert',
                'baseVersion' => 0,
                'payload' => [
                    'conceptId' => $globalCid,
                    'direction' => 'NORMAL',
                    'currentDifficulty' => 'HARD',
                    'consecutiveCorrect' => 1,
                    'consecutiveWrong' => 2,
                    'hasReachedVeryHard' => true,
                    'clientUpdatedAt' => 1764310500000,
                ],
            ],
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'review_session',
                'entityId' => $sessionId,
                'operation' => 'upsert',
                'baseVersion' => 0,
                'payload' => [
                    'startedAt' => 1764310000000,
                    'endedAt' => 1764310500000,
                    'reviewType' => 'FSRS',
                    'mode' => 'QUIZ',
                    'direction' => 'NORMAL',
                    'quizLevel' => 'PROFESSIONAL',
                    'status' => 'COMPLETED',
                    'currentPosition' => 1,
                    'totalItems' => 1,
                ],
            ],
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'review_session_item',
                'entityId' => $sessionItemId,
                'operation' => 'upsert',
                'baseVersion' => 0,
                'payload' => [
                    'sessionId' => $sessionId,
                    'conceptId' => $globalCid,
                    'position' => 0,
                    'direction' => 'NORMAL',
                    'state' => 'ANSWERED',
                ],
            ],
            [
                'operationId' => $opHistory,
                'entityType' => 'review_history',
                'entityId' => $historyId,
                'operation' => 'append',
                'payload' => [
                    'sessionId' => $sessionId,
                    'reviewAttemptId' => $attemptId,
                    'conceptId' => $globalCid,
                    'direction' => 'NORMAL',
                    'reviewedAt' => 1764310400000,
                    'reviewedDay' => '2026-11-29', // Local device date (ahead of UTC) must be preserved verbatim
                    'isCorrect' => true,
                    'reviewType' => 'FSRS',
                    'mode' => 'QUIZ',
                    'attemptMode' => 'QUIZ',
                    'stageBefore' => 'DAILY',
                    'quizLevel' => 'PROFESSIONAL',
                    'options' => ['الف', 'ب', 'ج', 'د'],
                    'selectedIndex' => 2,
                    'correctIndex' => 2,
                ],
            ],
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'achievement',
                'entityId' => 'streak_7_days',
                'operation' => 'upsert',
                'payload' => [
                    'progress' => 7,
                    'unlockedAt' => 1764310500000,
                ],
            ],
        ],
    ], ['Authorization' => 'Bearer ' . $state['aliceAccess1']]);

    assertEquals(200, $push1->status(), 'Sync push batch succeeds');
    $res1 = $push1->jsonBody()['results'];
    assertEquals(7, count($res1), 'All 7 operations returned');
    foreach ($res1 as $r) {
        assertEquals('applied', $r['status'], 'Operation applied: ' . ($r['entityType'] ?? ''));
    }

    // Verify NORMAL and REVERSE stored independently + local reviewedDay preserved
    $dirRows = $pdo->query("SELECT direction, stage, fsrs_stability FROM user_learning_states ORDER BY direction ASC")->fetchAll(PDO::FETCH_ASSOC);
    assertEquals(2, count($dirRows), 'Two independent direction rows');
    assertEquals('WEEKLY', $dirRows[0]['stage'], 'NORMAL is WEEKLY');
    assertEquals('DAILY', $dirRows[1]['stage'], 'REVERSE is DAILY');
    $savedDay = (string) $pdo->query("SELECT reviewed_day FROM user_review_history LIMIT 1")->fetchColumn();
    assertEquals('2026-11-29', $savedDay, 'Local reviewedDay preserved verbatim');

    // Replay same operationId -> duplicate; replay same reviewAttemptId with new operationId -> duplicate; delete history -> rejected
    $push2 = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [
            [
                'operationId' => $opLsNormal,
                'entityType' => 'learning_state',
                'entityId' => $lsNormalId,
                'operation' => 'upsert',
                'payload' => ['conceptId' => $globalCid, 'direction' => 'NORMAL', 'stage' => 'LEARNED'],
            ],
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'review_history',
                'entityId' => Uuid::v4(),
                'operation' => 'append',
                'payload' => [
                    'sessionId' => $sessionId,
                    'reviewAttemptId' => $attemptId,
                    'conceptId' => $globalCid,
                    'direction' => 'NORMAL',
                    'reviewedAt' => 1764310400000,
                    'reviewedDay' => '2026-11-29',
                    'isCorrect' => false,
                    'reviewType' => 'FSRS',
                    'mode' => 'QUIZ',
                    'stageBefore' => 'DAILY',
                ],
            ],
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'review_history',
                'entityId' => $historyId,
                'operation' => 'delete',
                'payload' => [],
            ],
            // Global vocabulary write attempt via sync MUST be rejected
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'global_concept',
                'entityId' => $globalCid,
                'operation' => 'upsert',
                'payload' => [],
            ],
        ],
    ], ['Authorization' => 'Bearer ' . $state['aliceAccess1']]);

    $res2 = $push2->jsonBody()['results'];
    assertEquals('duplicate', $res2[0]['status'], 'Same operationId deduplicated');
    assertEquals('duplicate', $res2[1]['status'], 'Same reviewAttemptId deduplicated without overwrite');
    assertEquals('rejected', $res2[2]['status'], 'Deleting review_history rejected');
    assertEquals('APPEND_ONLY_ENTITY', $res2[2]['code'], 'Append-only error code');
    assertEquals('rejected', $res2[3]['status'], 'Global concept write via sync rejected');
    assertEquals('FORBIDDEN_ENTITY_TYPE', $res2[3]['code'], 'Forbidden global entity code');

    // Phase 1 dual write: one applied attempt = one counted review; the duplicate replay must not count again
    $dailyRows = $pdo->query('SELECT * FROM user_daily_stats')->fetchAll(PDO::FETCH_ASSOC);
    assertEquals(1, count($dailyRows), 'Exactly one daily stats row (day, direction, device)');
    assertEquals('2026-11-29', $dailyRows[0]['stat_day'], 'Daily stats use the preserved local reviewedDay');
    assertEquals('NORMAL', $dailyRows[0]['direction'], 'Daily stats keep direction independent');
    assertEquals(1, (int) $dailyRows[0]['reviewed'], 'Duplicate attempt not double counted in reviewed');
    assertEquals(1, (int) $dailyRows[0]['correct'], 'Duplicate (incorrect) replay did not change correct');
    assertEquals(1, (int) $dailyRows[0]['quiz_count'], 'Quiz attempt counted in quiz_count');
    assertEquals(0, (int) $dailyRows[0]['flashcard_count'], 'No flashcard count for quiz attempt');
    $attemptRows = $pdo->query('SELECT attempt_id, device_id FROM user_review_attempts')->fetchAll(PDO::FETCH_ASSOC);
    assertEquals(1, count($attemptRows), 'One attempt record for the applied review');
    assertEquals(Uuid::fromDeterministicString($attemptId), $attemptRows[0]['attempt_id'], 'Attempt id matches history attempt id');
    $opDevice = (int) $pdo->query("SELECT device_id FROM sync_operations WHERE entity_type = 'review_history' AND status = 'applied'")->fetchColumn();
    assertEquals($opDevice, (int) $attemptRows[0]['device_id'], 'Attempt records the pushing device');
    assertEquals(1, (int) $pdo->query('SELECT COUNT(*) FROM user_review_history')->fetchColumn(), 'History still written (quota source unchanged)');

    // Multi-device conflict test: Device 2 sends stale baseVersion=0 for lsNormalId (server is at v1) -> conflict with serverRecord
    $conflictPush = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'learning_state',
                'entityId' => $lsNormalId,
                'operation' => 'upsert',
                'baseVersion' => 0,
                'payload' => [
                    'conceptId' => $globalCid,
                    'direction' => 'NORMAL',
                    'stage' => 'MONTHLY',
                ],
            ],
        ],
    ], ['Authorization' => 'Bearer ' . $state['aliceAccess2']]);
    $cRes = $conflictPush->jsonBody()['results'][0];
    assertEquals('conflict', $cRes['status'], 'Stale baseVersion returns conflict');
    assertEquals(1, $cRes['serverVersion'], 'Server version returned in conflict');
    assertEquals('WEEKLY', $cRes['serverRecord']['stage'] ?? null, 'Server record returned for client merge');

    // Cross-account sync security: Bob cannot reference Alice's private concept in his sync push
    $bobIdorPush = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'learning_state',
                'entityId' => Uuid::v4(),
                'operation' => 'upsert',
                'baseVersion' => 0,
                'payload' => [
                    'conceptId' => $state['alicePrivateId'],
                    'direction' => 'NORMAL',
                    'stage' => 'DAILY',
                ],
            ],
        ],
    ], ['Authorization' => 'Bearer ' . $state['bobAccess']]);
    assertEquals('rejected', $bobIdorPush->jsonBody()['results'][0]['status'], 'Bob cannot sync against Alice private concept');
    assertEquals('CONCEPT_NOT_ACCESSIBLE', $bobIdorPush->jsonBody()['results'][0]['code'], 'Concept ownership enforced');

    // Verify root-cause storage rules on push:
    // - Applied sync_operations omit result_json (NULL) while still returning duplicate with entityType/entityId
    // - review_session_item for COMPLETED session is accepted without persisting bloat
    $appliedResultJson = $pdo->prepare('SELECT result_json FROM sync_operations WHERE operation_id = :opid');
    $appliedResultJson->execute(['opid' => $opLsNormal]);
    assertEquals(null, $appliedResultJson->fetchColumn(), 'Applied sync_operations row stores NULL result_json');
    assertEquals('learning_state', $res2[0]['entityType'] ?? null, 'Duplicate response reconstructs entityType');
    assertEquals($lsNormalId, $res2[0]['entityId'] ?? null, 'Duplicate response reconstructs entityId');

    $completedItemRows = (int) $pdo->query("SELECT COUNT(*) FROM user_review_session_items")->fetchColumn();
    assertEquals(0, $completedItemRows, 'COMPLETED review_session_item is not persisted as DB bloat');
    $completedItemChangeLog = (int) $pdo->query("SELECT COUNT(*) FROM sync_change_log WHERE entity_type = 'review_session_item'")->fetchColumn();
    assertEquals(0, $completedItemChangeLog, 'COMPLETED review_session_item creates zero sync_change_log rows');

    // Verify updating a mutable entity replaces its prior sync_change_log row (strictly 1 row per mutable entity)
    // and that expired (>48h) sync_operations are auto-pruned on push
    $aliceUid = (int) $pdo->query("SELECT id FROM users WHERE public_id = '{$state['alicePublicId']}'")->fetchColumn();
    $oldOpUuid = Uuid::v4();
    $pdo->prepare("INSERT INTO sync_operations (user_id, device_id, operation_id, entity_type, entity_id, operation, status, result_json, created_at)
                   VALUES (?, NULL, ?, 'user_setting', 'old_k', 'upsert', 'applied', NULL, '2020-01-01 00:00:00')")
        ->execute([$aliceUid, $oldOpUuid]);

    $updatePush = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'learning_state',
                'entityId' => $lsNormalId,
                'operation' => 'upsert',
                'baseVersion' => 1,
                'payload' => [
                    'conceptId' => $globalCid,
                    'direction' => 'NORMAL',
                    'stage' => 'MONTHLY',
                    'nextReviewDay' => '2026-12-29',
                    'lastReviewedDay' => '2026-11-29',
                    'clientUpdatedAt' => 1764310600000,
                ],
            ],
        ],
    ], ['Authorization' => 'Bearer ' . $state['aliceAccess1']]);
    assertEquals('applied', $updatePush->jsonBody()['results'][0]['status'] ?? null, 'Learning state v2 applied');

    $lsLogStmt = $pdo->prepare("SELECT COUNT(*) FROM sync_change_log WHERE user_id = ? AND entity_type = 'learning_state' AND entity_id = ?");
    $lsLogStmt->execute([$aliceUid, $lsNormalId]);
    assertEquals(1, (int) $lsLogStmt->fetchColumn(), 'Only the latest sync_change_log row is kept for mutable learning_state');

    $oldOpCheck = $pdo->prepare('SELECT COUNT(*) FROM sync_operations WHERE operation_id = ?');
    $oldOpCheck->execute([$oldOpUuid]);
    assertEquals(0, (int) $oldOpCheck->fetchColumn(), 'sync_operations older than 48h are auto-pruned during push');

    // Sync pull isolation: Alice Device 2 pulls all her changes (receiving MONTHLY v2); Bob pulls 0 changes
    $alicePull = dispatch($router, 'GET', '/api/v1/sync/pull', null, ['Authorization' => 'Bearer ' . $state['aliceAccess2']], ['cursor' => '0', 'limit' => '100'])->jsonBody();
    assertTrue(count($alicePull['changes'] ?? []) >= 7, 'Alice device 2 receives full change feed');
    $pulledNormalLs = null;
    foreach ($alicePull['changes'] as $ch) {
        if (($ch['entityType'] ?? '') === 'learning_state' && ($ch['entityId'] ?? '') === $lsNormalId) {
            $pulledNormalLs = $ch;
        }
    }
    assertEquals('MONTHLY', $pulledNormalLs['payload']['stage'] ?? null, 'Device 2 pull receives latest MONTHLY state');

    $bobPull = dispatch($router, 'GET', '/api/v1/sync/pull', null, ['Authorization' => 'Bearer ' . $state['bobAccess']], ['cursor' => '0', 'limit' => '100'])->jsonBody();
    assertEquals(0, count($bobPull['changes'] ?? []), 'Bob pull sees zero of Alice changes');
});

test('Account safety: disabling user revokes tokens immediately; deleting user cascades private concepts (never turns public)', function () use ($router, $pdo, &$state): void {
    // Admin disables Bob -> Bob's active token and login immediately fail
    $dis = dispatch($router, 'PATCH', '/api/v1/admin/users/' . $state['bobPublicId'], [
        'status' => 'disabled',
    ], ['Authorization' => 'Bearer ' . $state['adminAccess']]);
    assertEquals(200, $dis->status(), 'Admin disables Bob');
    assertEquals(401, dispatch($router, 'GET', '/api/v1/auth/me', null, ['Authorization' => 'Bearer ' . $state['bobAccess']])->status(), 'Disabled Bob token rejected');

    $bobLoginFail = dispatch($router, 'POST', '/api/v1/auth/login', [
        'email' => 'bob@yadin.test',
        'password' => 'BobSecretPass123!',
        'deviceUuid' => Uuid::v4(),
    ]);
    assertEquals(403, $bobLoginFail->status(), 'Disabled Bob cannot log in');

    // Delete Alice directly in DB to verify FK ON DELETE CASCADE removes her private concept instead of making owner_user_id NULL!
    $alicePrivateId = $state['alicePrivateId'];
    $pdo->prepare("DELETE FROM users WHERE public_id = :pub")->execute(['pub' => $alicePublicId = $state['alicePublicId']]);

    $orphanCheck = $pdo->prepare('SELECT COUNT(*) FROM concepts WHERE public_id = :pub');
    $orphanCheck->execute(['pub' => $alicePrivateId]);
    assertEquals(0, (int) $orphanCheck->fetchColumn(), 'Deleted user private concept must cascade delete and NEVER become global/public');
});

test('Web App shell: serves strict-CSP HTML at / and /index.php, injects base path safely, keeps /api/* JSON, verifies .htaccess', function () use ($router): void {
    // 1. Router GET / and GET /index.php return HTTP 200 HTML with strict CSP and no inline scripts
    foreach (['/', '/index.php'] as $webRoute) {
        $res = dispatch($router, 'GET', $webRoute);
        assertEquals(200, $res->status(), "GET {$webRoute} returns 200");
        assertTrue(str_contains((string) $res->header('Content-Type'), 'text/html'), "GET {$webRoute} returns text/html");
        assertEquals('DENY', $res->header('X-Frame-Options'), "GET {$webRoute} sets X-Frame-Options: DENY");
        assertEquals('nosniff', $res->header('X-Content-Type-Options'), "GET {$webRoute} sets nosniff");
        $csp = (string) $res->header('Content-Security-Policy');
        assertTrue(str_contains($csp, "script-src 'self'"), "GET {$webRoute} enforces script-src 'self'");
        assertTrue(str_contains($csp, "'sha256-"), "GET {$webRoute} hashes importmap in script-src CSP");
        assertTrue(!str_contains($csp, "'unsafe-eval'"), "GET {$webRoute} forbids unsafe-eval");
        assertTrue(str_contains($res->body(), 'dir="rtl"'), "GET {$webRoute} renders RTL Persian shell");
        assertTrue(str_contains($res->body(), '<script type="importmap">'), "GET {$webRoute} embeds versioned ES module importmap");
        assertTrue(!str_contains($res->body(), '__YADIN_BASE__'), "GET {$webRoute} substitutes base placeholder");
        assertTrue(!str_contains($res->body(), '__YADIN_ASSET_BASE__'), "GET {$webRoute} substitutes asset placeholder");
        assertTrue(!str_contains($res->body(), '__YADIN_ASSET_VER__'), "GET {$webRoute} substitutes asset version placeholder");
        assertTrue(!str_contains($res->body(), '__YADIN_IMPORT_MAP__'), "GET {$webRoute} substitutes importmap placeholder");
    }

    // 2. Explicit subdirectory base path (/yadin) injects clean /yadin prefix and cache-buster hash
    $sub = App::renderWebShell('/yadin');
    assertEquals(200, $sub->status(), 'Subdirectory web shell renders 200');
    assertTrue(str_contains($sub->body(), '<meta name="yadin-base" content="/yadin">'), 'Meta yadin-base injected for /yadin');
    assertTrue(preg_match('#href="/yadin/web/css/app\.css\?v=[0-9a-f]{12}"#', $sub->body()) === 1, 'CSS asset path prefixed with /yadin and cache-buster');
    assertTrue(preg_match('#src="/yadin/web/js/main\.js\?v=[0-9a-f]{12}"#', $sub->body()) === 1, 'JS entry path prefixed with /yadin and cache-buster');

    // Guard against MariaDB native-prepare incompatible SHOW TABLES LIKE queries
    assertTrue(!str_contains((string) file_get_contents(YADIN_ROOT . '/src/Services/AdminSetupService.php'), 'SHOW TABLES LIKE'), 'AdminSetupService uses information_schema');
    assertTrue(!str_contains((string) file_get_contents(YADIN_ROOT . '/database/MigrationRunner.php'), 'SHOW TABLES LIKE'), 'MigrationRunner uses information_schema');

    $sanitized = App::renderWebShell('/yadin"><script>alert(1)</script>');
    assertTrue(!str_contains($sanitized->body(), '<script>alert(1)'), 'Malformed SCRIPT_NAME cannot inject HTML/JS');

    // 3. Unknown /api/* route MUST still return JSON 404 (never HTML)
    $api404 = dispatch($router, 'GET', '/api/v1/unknown-endpoint');
    assertEquals(404, $api404->status(), 'Unknown API route returns 404');
    assertTrue(str_contains((string) $api404->header('Content-Type'), 'application/json'), 'Unknown API route returns JSON');

    // 4. .htaccess blocks all internal directories while allowing /web/* static files
    $htaccess = (string) file_get_contents(YADIN_ROOT . '/.htaccess');
    foreach (['android-reference', 'bin', 'bootstrap', 'database', 'docs', 'src', 'storage', 'tests', 'vendor'] as $blockedDir) {
        assertTrue(str_contains($htaccess, $blockedDir), ".htaccess blocks {$blockedDir}");
    }
    assertTrue(!preg_match('/RewriteRule\s+\^\([^)]*\bweb\b[^)]*\)/i', $htaccess), '.htaccess must allow /web/ static assets');
});

test('One-time Admin Setup Wizard API: status check, token guard, pending migrations, admin creation, and permanent 409 lock', function () use ($bootstrapToken): void {
    // Fresh empty SQLite DB + SQLite-compatible migration file to simulate brand-new cPanel DB
    $freshPdo = new PDO('sqlite::memory:');
    $freshPdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $freshPdo->exec('PRAGMA foreign_keys = ON');

    $tmpMigDir = sys_get_temp_dir() . '/yadin_setup_test_' . bin2hex(random_bytes(4));
    mkdir($tmpMigDir, 0700, true);
    try {
        file_put_contents($tmpMigDir . '/001_fresh_schema.sql', <<<'SQL'
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    username TEXT NOT NULL UNIQUE,
    email TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    status TEXT NOT NULL DEFAULT 'active',
    last_login_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS devices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    device_uuid TEXT NOT NULL,
    device_name TEXT NULL,
    platform TEXT NULL,
    last_synced_revision INTEGER NOT NULL DEFAULT 0,
    last_sync_at TEXT NULL,
    last_seen_at TEXT NULL,
    revoked_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS access_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    device_id INTEGER NOT NULL,
    refresh_token_id INTEGER NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    revoked_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    device_id INTEGER NOT NULL,
    family_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    rotated_from_id INTEGER NULL,
    replaced_by_id INTEGER NULL,
    used_at TEXT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS rate_limits (
    rate_key TEXT PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 0,
    window_started_at TEXT NOT NULL,
    blocked_until TEXT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id INTEGER NULL,
    device_id INTEGER NULL,
    event_type TEXT NOT NULL,
    target_type TEXT NULL,
    target_id TEXT NULL,
    ip_address TEXT NULL,
    details_json TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
SQL);

        $setupRouter = App::createRouter(static fn(): PDO => $freshPdo, ['https://yadin.manico.es'], $tmpMigDir);

        // 1. Status before setup -> setupRequired=true, adminExists=false, bootstrapEnabled=true
        $st1 = dispatch($setupRouter, 'GET', '/api/v1/admin/setup/status');
        assertEquals(200, $st1->status(), 'Setup status returns 200');
        assertEquals(true, $st1->jsonBody()['setupRequired'] ?? null, 'Setup required on fresh DB');
        assertEquals(false, $st1->jsonBody()['adminExists'] ?? null, 'No admin exists yet');
        assertEquals(true, $st1->jsonBody()['bootstrapEnabled'] ?? null, 'Bootstrap enabled when token set');

        // 2. Wrong token rejected BEFORE touching DB (0 tables created)
        $bad = dispatch($setupRouter, 'POST', '/api/v1/admin/setup', [
            'username' => 'admin',
            'email' => 'manidigit@gmail.com',
            'displayName' => 'مدیر یادین',
            'password' => 'StrongSetupPass!2026',
        ], ['X-Bootstrap-Token' => 'invalid-token']);
        assertEquals(403, $bad->status(), 'Invalid setup token returns 403');
        $tblCount = (int) $freshPdo->query("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'users'")->fetchColumn();
        assertEquals(0, $tblCount, 'Invalid token must not run migrations');

        // 3. Valid token applies pending migrations and creates first admin
        $ok = dispatch($setupRouter, 'POST', '/api/v1/admin/setup', [
            'username' => 'admin',
            'email' => 'manidigit@gmail.com',
            'displayName' => 'مدیر یادین',
            'password' => 'StrongSetupPass!2026',
        ], ['X-Bootstrap-Token' => $bootstrapToken]);
        assertEquals(201, $ok->status(), 'Valid one-time setup returns 201');
        assertEquals(['001_fresh_schema.sql'], $ok->jsonBody()['migrationsApplied'] ?? null, 'Pending migration applied');
        assertEquals('admin', $ok->jsonBody()['user']['role'] ?? null, 'Admin role assigned');
        assertEquals('manidigit@gmail.com', $ok->jsonBody()['user']['email'] ?? null, 'Admin email stored');

        // 4. Status after setup -> setupRequired=false, adminExists=true, bootstrapEnabled=false
        $st2 = dispatch($setupRouter, 'GET', '/api/v1/admin/setup/status');
        assertEquals(false, $st2->jsonBody()['setupRequired'] ?? null, 'Setup no longer required');
        assertEquals(true, $st2->jsonBody()['adminExists'] ?? null, 'Admin exists');
        assertEquals(false, $st2->jsonBody()['bootstrapEnabled'] ?? null, 'Bootstrap permanently disabled');

        // 5. Second setup call permanently locked (409)
        $again = dispatch($setupRouter, 'POST', '/api/v1/admin/setup', [
            'username' => 'admin2',
            'email' => 'other@yadin.test',
            'displayName' => 'Other',
            'password' => 'StrongSetupPass!2026',
        ], ['X-Bootstrap-Token' => $bootstrapToken]);
        assertEquals(409, $again->status(), 'Second setup attempt permanently rejected with 409');

        // 6. Created admin can immediately log in via /api/v1/auth/login
        $login = dispatch($setupRouter, 'POST', '/api/v1/auth/login', [
            'email' => 'manidigit@gmail.com',
            'password' => 'StrongSetupPass!2026',
            'deviceUuid' => Uuid::v4(),
            'deviceName' => 'Chrome (Android)',
            'platform' => 'web',
        ]);
        assertEquals(200, $login->status(), 'Newly set up admin logs in cleanly');
    } finally {
        @unlink($tmpMigDir . '/001_fresh_schema.sql');
        @rmdir($tmpMigDir);
    }
});

test('Admin vocabulary draft queue: RBAC, server-side staging without revision bump, private isolation, and single-revision batch release', function () use ($router, &$state): void {
    $adminHeaders = ['Authorization' => 'Bearer ' . $state['adminAccess']];

    // Provision a fresh active member for RBAC and private-concept isolation checks
    $cMember = dispatch($router, 'POST', '/api/v1/admin/users', [
        'username' => 'draft_member',
        'email' => 'draft_member@yadin.test',
        'displayName' => 'Draft Member',
        'password' => 'DraftMemberPass!2026',
        'role' => 'member',
    ], $adminHeaders);
    assertEquals(201, $cMember->status(), 'Admin creates draft_member');

    $mLogin = dispatch($router, 'POST', '/api/v1/auth/login', [
        'username' => 'draft_member',
        'password' => 'DraftMemberPass!2026',
        'deviceUuid' => Uuid::v4(),
        'deviceName' => 'Member Web',
        'platform' => 'web',
    ]);
    assertEquals(200, $mLogin->status(), 'draft_member login -> 200');
    $aliceHeaders = ['Authorization' => 'Bearer ' . $mLogin->jsonBody()['accessToken']];

    // 1. Member cannot list, stage, delete, or publish admin drafts
    assertEquals(403, dispatch($router, 'GET', '/api/v1/admin/vocabulary/drafts', null, $aliceHeaders)->status(), 'Member GET drafts -> 403');
    assertEquals(403, dispatch($router, 'PUT', '/api/v1/admin/vocabulary/drafts', ['operation' => 'upsert', 'concept' => []], $aliceHeaders)->status(), 'Member PUT draft -> 403');
    assertEquals(403, dispatch($router, 'POST', '/api/v1/admin/vocabulary/drafts/publish', [], $aliceHeaders)->status(), 'Member POST publish drafts -> 403');

    // 2. Capture current manifest revision before staging
    $manifestBefore = dispatch($router, 'GET', '/api/v1/vocabulary/manifest')->jsonBody();
    $revBefore = (int) ($manifestBefore['revisionNumber'] ?? 0);

    // Grab two existing global concepts from snapshot (one to edit, one to archive)
    $snap = dispatch($router, 'GET', '/api/v1/vocabulary/snapshot', null, [], ['limit' => 10])->jsonBody();
    $items = $snap['items'] ?? [];
    assertTrue(count($items) >= 2, 'Snapshot must have at least 2 global concepts for draft staging test');
    $editTarget = $items[0];
    $deleteTarget = $items[1];

    // 3. Stage edit on existing global concept (twice to verify deduplication by concept_public_id)
    $stageEdit1 = dispatch($router, 'PUT', '/api/v1/admin/vocabulary/drafts', [
        'operation' => 'upsert',
        'concept' => [
            'id' => $editTarget['id'],
            'entryType' => 'WORD',
            'defaultDifficulty' => 'HARD',
            'contents' => [
                ['languageCode' => 'es', 'contentType' => 'term', 'text' => 'palabra_editada_1', 'translationIndex' => 0],
                ['languageCode' => 'fa', 'contentType' => 'translation', 'text' => 'واژه ویرایش‌شده اول', 'note' => 'یادداشت اول', 'translationIndex' => 0],
            ],
        ],
    ], $adminHeaders);
    assertEquals(200, $stageEdit1->status(), 'Stage edit #1 -> 200');
    assertEquals(1, $stageEdit1->jsonBody()['totalCount'] ?? null, 'Draft count is 1');

    $stageEdit2 = dispatch($router, 'PUT', '/api/v1/admin/vocabulary/drafts', [
        'operation' => 'upsert',
        'concept' => [
            'id' => $editTarget['id'],
            'entryType' => 'PHRASE',
            'defaultDifficulty' => 'MEDIUM',
            'contents' => [
                ['languageCode' => 'es', 'contentType' => 'term', 'text' => 'palabra_editada_final', 'translationIndex' => 0],
                ['languageCode' => 'fa', 'contentType' => 'translation', 'text' => 'واژه ویرایش‌شده نهایی', 'note' => 'یادداشت نهایی', 'translationIndex' => 0],
                ['languageCode' => 'fa', 'contentType' => 'translation', 'text' => 'معنی دوم', 'note' => null, 'translationIndex' => 1],
            ],
        ],
    ], $adminHeaders);
    assertEquals(200, $stageEdit2->status(), 'Stage edit #2 overwrites same draft -> 200');
    assertEquals(1, $stageEdit2->jsonBody()['totalCount'] ?? null, 'Draft count still 1 after re-editing same concept');

    // 4. Stage a brand new global word AND a tombstone delete
    $newGlobalId = Uuid::v4();
    $stageNew = dispatch($router, 'PUT', '/api/v1/admin/vocabulary/drafts', [
        'operation' => 'upsert',
        'concept' => [
            'id' => $newGlobalId,
            'entryType' => 'WORD',
            'defaultDifficulty' => 'EASY',
            'contents' => [
                ['languageCode' => 'es', 'contentType' => 'term', 'text' => 'estrenar', 'translationIndex' => 0],
                ['languageCode' => 'fa', 'contentType' => 'translation', 'text' => 'برای اولین بار استفاده کردن', 'translationIndex' => 0],
            ],
        ],
    ], $adminHeaders);
    assertEquals(200, $stageNew->status(), 'Stage new global word -> 200');

    $stageDel = dispatch($router, 'PUT', '/api/v1/admin/vocabulary/drafts', [
        'operation' => 'delete',
        'conceptId' => $deleteTarget['id'],
    ], $adminHeaders);
    assertEquals(200, $stageDel->status(), 'Stage archive delete -> 200');
    assertEquals(3, $stageDel->jsonBody()['totalCount'] ?? null, 'Draft count is now 3 (edit + new + delete)');

    // 5. Private concept protection: staging a private user concept MUST fail with 409
    $privateCreated = dispatch($router, 'POST', '/api/v1/me/vocabulary', [
        'entryType' => 'WORD',
        'defaultDifficulty' => 'EASY',
        'contents' => [
            ['languageCode' => 'es', 'contentType' => 'term', 'text' => 'privado_test', 'translationIndex' => 0],
            ['languageCode' => 'fa', 'contentType' => 'translation', 'text' => 'شخصی تست', 'translationIndex' => 0],
        ],
    ], $aliceHeaders);
    assertEquals(201, $privateCreated->status(), 'Alice creates private concept');
    $privateId = $privateCreated->jsonBody()['concept']['id'];

    $privateStageTry = dispatch($router, 'PUT', '/api/v1/admin/vocabulary/drafts', [
        'operation' => 'upsert',
        'concept' => [
            'id' => $privateId,
            'entryType' => 'WORD',
            'defaultDifficulty' => 'EASY',
            'contents' => [
                ['languageCode' => 'es', 'contentType' => 'term', 'text' => 'hijack', 'translationIndex' => 0],
                ['languageCode' => 'fa', 'contentType' => 'translation', 'text' => 'تست', 'translationIndex' => 0],
            ],
        ],
    ], $adminHeaders);
    assertEquals(409, $privateStageTry->status(), 'Staging private user concept must return 409 CONFLICT');

    // 6. Verify manifest revision HAS NOT BUMPED YET while changes are staged!
    $manifestWhileStaged = dispatch($router, 'GET', '/api/v1/vocabulary/manifest')->jsonBody();
    assertEquals($revBefore, (int) ($manifestWhileStaged['revisionNumber'] ?? -1), 'Staging drafts must NOT bump global revisionNumber');

    // 7. List drafts returns accurate metadata
    $listRes = dispatch($router, 'GET', '/api/v1/admin/vocabulary/drafts', null, $adminHeaders);
    assertEquals(200, $listRes->status(), 'GET drafts -> 200');
    $listBody = $listRes->jsonBody();
    assertEquals(3, $listBody['totalCount'] ?? null, '3 staged drafts listed');
    assertEquals(2, $listBody['upsertCount'] ?? null, '2 upserts');
    assertEquals(1, $listBody['deleteCount'] ?? null, '1 delete');

    // 8. Stage and remove an extra temporary draft to verify DELETE /drafts/{publicId}
    $tempId = Uuid::v4();
    dispatch($router, 'PUT', '/api/v1/admin/vocabulary/drafts', [
        'operation' => 'upsert',
        'concept' => [
            'id' => $tempId,
            'entryType' => 'WORD',
            'defaultDifficulty' => 'EASY',
            'contents' => [
                ['languageCode' => 'es', 'contentType' => 'term', 'text' => 'temporal', 'translationIndex' => 0],
                ['languageCode' => 'fa', 'contentType' => 'translation', 'text' => 'موقتی', 'translationIndex' => 0],
            ],
        ],
    ], $adminHeaders);
    $rmRes = dispatch($router, 'DELETE', '/api/v1/admin/vocabulary/drafts/' . $tempId, null, $adminHeaders);
    assertEquals(200, $rmRes->status(), 'Remove single draft -> 200');
    assertEquals(true, $rmRes->jsonBody()['removed'] ?? null, 'Draft removed');
    assertEquals(3, $rmRes->jsonBody()['totalCount'] ?? null, 'Back to 3 drafts');

    // 9. Manual Publish releases all 3 changes atomically in ONE single revision (revBefore + 1)!
    $pubRes = dispatch($router, 'POST', '/api/v1/admin/vocabulary/drafts/publish', [
        'changelogFa' => 'اصلاح و افزودن دسته‌ای واژگان عمومی',
    ], $adminHeaders);
    assertEquals(201, $pubRes->status(), 'Publish staged drafts -> 201');
    $pubBody = $pubRes->jsonBody();
    assertEquals($revBefore + 1, $pubBody['revisionNumber'] ?? null, 'Revision incremented by exactly +1 for whole batch');
    assertEquals(2, $pubBody['upsertedCount'] ?? null, '2 upserts published');
    assertEquals(1, $pubBody['deletedCount'] ?? null, '1 delete published');
    assertEquals(0, $pubBody['remainingDrafts'] ?? null, 'Draft queue cleared after publish');

    // 10. Clients querying incremental /vocabulary/changes?sinceRevision=$revBefore see all 3 changes cleanly!
    $deltaRes = dispatch($router, 'GET', '/api/v1/vocabulary/changes', null, [], ['sinceRevision' => $revBefore]);
    assertEquals(200, $deltaRes->status(), 'Incremental changes -> 200');
    $changes = $deltaRes->jsonBody()['changes'] ?? [];
    assertEquals(3, count($changes), 'Delta feed contains all 3 published changes from single revision');

    $byId = [];
    foreach ($changes as $ch) {
        $byId[$ch['conceptId']] = $ch;
    }
    assertEquals('upsert', $byId[$editTarget['id']]['operation'] ?? null, 'Edited concept delivered as upsert');
    assertEquals('PHRASE', $byId[$editTarget['id']]['concept']['entryType'] ?? null, 'Edited concept entryType updated');
    assertEquals('upsert', $byId[$newGlobalId]['operation'] ?? null, 'New concept delivered as upsert');
    assertEquals('delete', $byId[$deleteTarget['id']]['operation'] ?? null, 'Archived concept delivered as tombstone delete');

    // 11. Publishing when queue is empty returns 422 (also verifies empty-body POST works cleanly)
    $emptyPub = dispatch($router, 'POST', '/api/v1/admin/vocabulary/drafts/publish', null, $adminHeaders);
    assertEquals(422, $emptyPub->status(), 'Publishing empty draft queue returns 422');

    // 12. Batch draft staging endpoint: RBAC, empty check, atomic private concept rejection, and batch commit
    assertEquals(403, dispatch($router, 'PUT', '/api/v1/admin/vocabulary/drafts/batch', ['concepts' => []], $aliceHeaders)->status(), 'Member PUT batch drafts -> 403');
    assertEquals(422, dispatch($router, 'PUT', '/api/v1/admin/vocabulary/drafts/batch', ['concepts' => []], $adminHeaders)->status(), 'Empty batch concepts -> 422');

    $batchNewId = Uuid::v4();
    // Atomic rollback if any item in batch belongs to a private user
    $atomicPrivateFail = dispatch($router, 'PUT', '/api/v1/admin/vocabulary/drafts/batch', [
        'concepts' => [
            [
                'id' => $batchNewId,
                'entryType' => 'WORD',
                'defaultDifficulty' => 'MEDIUM',
                'contents' => [
                    ['languageCode' => 'es', 'contentType' => 'term', 'text' => 'lote_atomico', 'translationIndex' => 0],
                    ['languageCode' => 'fa', 'contentType' => 'translation', 'text' => 'دسته اتمی', 'translationIndex' => 0],
                ],
            ],
            [
                'id' => $privateId,
                'entryType' => 'WORD',
                'defaultDifficulty' => 'HARD',
                'contents' => [
                    ['languageCode' => 'es', 'contentType' => 'term', 'text' => 'hijack_batch', 'translationIndex' => 0],
                    ['languageCode' => 'fa', 'contentType' => 'translation', 'text' => 'ربودن', 'translationIndex' => 0],
                ],
            ],
        ],
    ], $adminHeaders);
    assertEquals(409, $atomicPrivateFail->status(), 'Batch containing private concept returns 409 CONFLICT');
    assertEquals(0, dispatch($router, 'GET', '/api/v1/admin/vocabulary/drafts', null, $adminHeaders)->jsonBody()['totalCount'] ?? -1, 'Failed batch left 0 partial drafts');

    // Valid batch stage + publish in single revision
    $batchOk = dispatch($router, 'PUT', '/api/v1/admin/vocabulary/drafts/batch', [
        'concepts' => [
            [
                'id' => $editTarget['id'],
                'entryType' => 'PHRASE',
                'defaultDifficulty' => 'HARD',
                'contents' => [
                    ['languageCode' => 'es', 'contentType' => 'term', 'text' => 'palabra_editada_final', 'translationIndex' => 0],
                    ['languageCode' => 'fa', 'contentType' => 'translation', 'text' => 'واژه ویرایش‌شده نهایی', 'translationIndex' => 0],
                ],
            ],
            [
                'id' => $batchNewId,
                'entryType' => 'WORD',
                'defaultDifficulty' => 'VERY_HARD',
                'contents' => [
                    ['languageCode' => 'es', 'contentType' => 'term', 'text' => 'desafuero', 'translationIndex' => 0],
                    ['languageCode' => 'fa', 'contentType' => 'translation', 'text' => 'بی‌قانونی', 'translationIndex' => 0],
                ],
            ],
        ],
    ], $adminHeaders);
    assertEquals(200, $batchOk->status(), 'Valid batch stage -> 200');
    assertEquals(2, $batchOk->jsonBody()['stagedCount'] ?? null, 'stagedCount is 2');
    assertEquals(2, $batchOk->jsonBody()['totalCount'] ?? null, 'totalCount is 2');

    $batchPub = dispatch($router, 'POST', '/api/v1/admin/vocabulary/drafts/publish', [
        'changelogFa' => 'انتشار کالیبراسیون دسته‌ای',
    ], $adminHeaders);
    assertEquals(201, $batchPub->status(), 'Batch publish -> 201');
    assertEquals($revBefore + 2, $batchPub->jsonBody()['revisionNumber'] ?? null, 'Revision incremented atomically');
    assertEquals(2, $batchPub->jsonBody()['upsertedCount'] ?? null, 'Both batch items published');
});

test('Personal categories CRUD and sync push/pull enforce ownership and protect global categories', function () use ($router, &$state): void {
    $adminHeaders = ['Authorization' => 'Bearer ' . $state['adminAccess']];
    dispatch($router, 'POST', '/api/v1/admin/users', [
        'username' => 'cat_alice',
        'email' => 'cat_alice@yadin.test',
        'displayName' => 'Cat Alice',
        'password' => 'CatAlicePass!2026',
        'role' => 'member',
    ], $adminHeaders);
    dispatch($router, 'POST', '/api/v1/admin/users', [
        'username' => 'cat_bob',
        'email' => 'cat_bob@yadin.test',
        'displayName' => 'Cat Bob',
        'password' => 'CatBobPass!2026',
        'role' => 'member',
    ], $adminHeaders);
    $aliceToken = dispatch($router, 'POST', '/api/v1/auth/login', [
        'username' => 'cat_alice',
        'password' => 'CatAlicePass!2026',
        'deviceUuid' => Uuid::v4(),
        'deviceName' => 'Alice Web',
        'platform' => 'web',
    ])->jsonBody()['accessToken'];
    $bobToken = dispatch($router, 'POST', '/api/v1/auth/login', [
        'username' => 'cat_bob',
        'password' => 'CatBobPass!2026',
        'deviceUuid' => Uuid::v4(),
        'deviceName' => 'Bob Web',
        'platform' => 'web',
    ])->jsonBody()['accessToken'];

    $aliceHeaders = ['Authorization' => 'Bearer ' . $aliceToken];
    $bobHeaders = ['Authorization' => 'Bearer ' . $bobToken];

    // 1. Capture global category ID to verify it cannot be modified/deleted
    $snapCats = dispatch($router, 'GET', '/api/v1/me/categories', null, $aliceHeaders)->jsonBody()['items'] ?? [];
    $globalCat = null;
    foreach ($snapCats as $c) {
        if (($c['scope'] ?? '') === 'global') {
            $globalCat = $c;
            break;
        }
    }
    assertTrue($globalCat !== null, 'Global category exists for protection test');

    // 2. Push personal_category upsert via /sync/push
    $catUuid = Uuid::v4();
    $pushCreate = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'personal_category',
                'entityId' => $catUuid,
                'operation' => 'upsert',
                'baseVersion' => 0,
                'payload' => ['id' => $catUuid, 'name' => 'واژگان فنی', 'sortOrder' => 12],
            ],
        ],
    ], $aliceHeaders);
    assertEquals(200, $pushCreate->status(), 'Push personal_category upsert -> 200');
    assertEquals('applied', $pushCreate->jsonBody()['results'][0]['status'] ?? null, 'personal_category upsert applied');

    // 3. Alice sees new category; Bob does NOT
    $aliceCats = dispatch($router, 'GET', '/api/v1/me/categories', null, $aliceHeaders)->jsonBody()['items'] ?? [];
    $bobCats = dispatch($router, 'GET', '/api/v1/me/categories', null, $bobHeaders)->jsonBody()['items'] ?? [];
    assertTrue(in_array($catUuid, array_column($aliceCats, 'id'), true), 'Alice lists synced personal category');
    assertTrue(!in_array($catUuid, array_column($bobCats, 'id'), true), 'Bob does NOT see Alice personal category');

    // 4. IDOR & global protection on REST PATCH/DELETE and sync push
    assertEquals(403, dispatch($router, 'PATCH', '/api/v1/me/categories/' . $catUuid, ['name' => 'هک'], $bobHeaders)->status(), 'Bob cannot PATCH Alice category -> 403');
    assertEquals(403, dispatch($router, 'DELETE', '/api/v1/me/categories/' . $catUuid, null, $bobHeaders)->status(), 'Bob cannot DELETE Alice category -> 403');
    assertEquals(403, dispatch($router, 'PATCH', '/api/v1/me/categories/' . $globalCat['id'], ['name' => 'هک'], $aliceHeaders)->status(), 'Alice cannot PATCH global category -> 403');
    assertEquals(403, dispatch($router, 'DELETE', '/api/v1/me/categories/' . $globalCat['id'], null, $aliceHeaders)->status(), 'Alice cannot DELETE global category -> 403');

    $bobSyncHijack = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'personal_category',
                'entityId' => $catUuid,
                'operation' => 'delete',
                'baseVersion' => 1,
                'payload' => ['id' => $catUuid],
            ],
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'personal_category',
                'entityId' => $globalCat['id'],
                'operation' => 'upsert',
                'baseVersion' => 0,
                'payload' => ['id' => $globalCat['id'], 'name' => 'Override'],
            ],
        ],
    ], $bobHeaders);
    $hijackRes = $bobSyncHijack->jsonBody()['results'] ?? [];
    assertEquals('rejected', $hijackRes[0]['status'] ?? null, 'Foreign category sync delete rejected');
    assertEquals('FORBIDDEN_ENTITY', $hijackRes[0]['code'] ?? null, 'Foreign category code');
    assertEquals('rejected', $hijackRes[1]['status'] ?? null, 'Global category sync upsert rejected');
    assertEquals('FORBIDDEN_ENTITY', $hijackRes[1]['code'] ?? null, 'Global category code');

    // 5. Alice renames via PATCH and deletes via sync push, verifying pull emits personal_category events
    $patchRes = dispatch($router, 'PATCH', '/api/v1/me/categories/' . $catUuid, ['name' => 'واژگان مهندسی', 'sortOrder' => 5], $aliceHeaders);
    assertEquals(200, $patchRes->status(), 'Alice PATCH category -> 200');
    assertEquals('واژگان مهندسی', $patchRes->jsonBody()['category']['name'] ?? null, 'Updated name returned');

    $delSync = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'personal_category',
                'entityId' => $catUuid,
                'operation' => 'delete',
                'baseVersion' => 1,
                'payload' => ['id' => $catUuid],
            ],
        ],
    ], $aliceHeaders);
    assertEquals('applied', $delSync->jsonBody()['results'][0]['status'] ?? null, 'Alice delete personal_category via sync applied');

    $pull = dispatch($router, 'GET', '/api/v1/sync/pull', null, $aliceHeaders, ['cursor' => '0', 'limit' => '200'])->jsonBody()['changes'] ?? [];
    $foundCatDel = false;
    foreach ($pull as $ch) {
        if (($ch['entityType'] ?? '') === 'personal_category' && ($ch['entityId'] ?? '') === $catUuid && ($ch['operation'] ?? '') === 'delete') {
            $foundCatDel = true;
        }
    }
    assertTrue($foundCatDel, 'Sync pull contains personal_category delete event for Alice');
});

test('Concept metadata (grammarRole, isNegative), global relations endpoint, focus_concept, and personal_relation sync', function () use ($router, &$state): void {
    $adminHeaders = ['Authorization' => 'Bearer ' . $state['adminAccess']];

    dispatch($router, 'POST', '/api/v1/admin/users', [
        'username' => 'rel_alice',
        'email' => 'rel_alice@yadin.test',
        'displayName' => 'Rel Alice',
        'password' => 'RelAlicePass!2026',
        'role' => 'member',
    ], $adminHeaders);
    dispatch($router, 'POST', '/api/v1/admin/users', [
        'username' => 'rel_bob',
        'email' => 'rel_bob@yadin.test',
        'displayName' => 'Rel Bob',
        'password' => 'RelBobPass!2026',
        'role' => 'member',
    ], $adminHeaders);

    $aliceToken = dispatch($router, 'POST', '/api/v1/auth/login', [
        'username' => 'rel_alice',
        'password' => 'RelAlicePass!2026',
        'deviceUuid' => Uuid::v4(),
        'deviceName' => 'Rel Alice Web',
        'platform' => 'web',
    ])->jsonBody()['accessToken'];
    $bobToken = dispatch($router, 'POST', '/api/v1/auth/login', [
        'username' => 'rel_bob',
        'password' => 'RelBobPass!2026',
        'deviceUuid' => Uuid::v4(),
        'deviceName' => 'Rel Bob Web',
        'platform' => 'web',
    ])->jsonBody()['accessToken'];

    $aliceHeaders = ['Authorization' => 'Bearer ' . $aliceToken];
    $bobHeaders = ['Authorization' => 'Bearer ' . $bobToken];

    // 1. Personal vocabulary REST CRUD persists grammarRole & isNegative and validates invalid grammarRole
    $badRoleRes = dispatch($router, 'POST', '/api/v1/me/vocabulary', [
        'entryType' => 'WORD',
        'grammarRole' => 'INVALID_ROLE',
        'defaultDifficulty' => 'EASY',
        'contents' => [
            ['languageCode' => 'es', 'contentType' => 'term', 'text' => 'nunca', 'translationIndex' => 0],
            ['languageCode' => 'fa', 'contentType' => 'translation', 'text' => 'هرگز', 'translationIndex' => 0],
        ],
    ], $aliceHeaders);
    assertEquals(422, $badRoleRes->status(), 'Invalid grammarRole returns 422');

    $pCreate = dispatch($router, 'POST', '/api/v1/me/vocabulary', [
        'entryType' => 'SENTENCE',
        'grammarRole' => 'EXPRESSION',
        'isNegative' => true,
        'defaultDifficulty' => 'MEDIUM',
        'contents' => [
            ['languageCode' => 'es', 'contentType' => 'term', 'text' => 'No tengo prisa', 'translationIndex' => 0],
            ['languageCode' => 'fa', 'contentType' => 'translation', 'text' => 'عجله‌ای ندارم', 'translationIndex' => 0],
        ],
    ], $aliceHeaders);
    assertEquals(201, $pCreate->status(), 'Create personal concept with grammarRole & isNegative -> 201');
    $pConcept = $pCreate->jsonBody()['concept'];
    $personalCid = $pConcept['id'];
    assertEquals('EXPRESSION', $pConcept['grammarRole'] ?? null, 'grammarRole persisted on personal concept');
    assertEquals(true, $pConcept['isNegative'] ?? null, 'isNegative persisted on personal concept');

    $pPatch = dispatch($router, 'PATCH', '/api/v1/me/vocabulary/' . $personalCid, [
        'grammarRole' => 'VERB',
        'isNegative' => false,
    ], $aliceHeaders);
    assertEquals(200, $pPatch->status(), 'Patch grammarRole & isNegative -> 200');
    assertEquals('VERB', $pPatch->jsonBody()['concept']['grammarRole'] ?? null, 'Patched grammarRole updated');
    assertEquals(false, $pPatch->jsonBody()['concept']['isNegative'] ?? null, 'Patched isNegative updated');

    // 2. Global publish with grammarRole, isNegative, and concept_relations + /api/v1/vocabulary/relations
    $snap = dispatch($router, 'GET', '/api/v1/vocabulary/snapshot', null, [], ['limit' => 5])->jsonBody()['items'] ?? [];
    assertTrue(count($snap) >= 2, 'Need at least 2 existing global concepts');
    $globalTargetId = $snap[1]['id'];
    $globalNewId = Uuid::v4();
    $globalRelId = Uuid::v4();

    $pubGlobal = dispatch($router, 'POST', '/api/v1/admin/vocabulary/publish', [
        'changelogFa' => 'افزودن متادیتای دستوری و روابط معنایی',
        'upserts' => [
            [
                'id' => $globalNewId,
                'entryType' => 'WORD',
                'grammarRole' => 'ADJECTIVE',
                'isNegative' => true,
                'defaultDifficulty' => 'HARD',
                'contents' => [
                    ['languageCode' => 'es', 'contentType' => 'term', 'text' => 'imposible', 'translationIndex' => 0],
                    ['languageCode' => 'fa', 'contentType' => 'translation', 'text' => 'غیرممکن', 'translationIndex' => 0],
                ],
                'relations' => [
                    [
                        'id' => $globalRelId,
                        'targetConceptId' => $globalTargetId,
                        'relationType' => 'ANTONYM',
                        'isBidirectional' => true,
                        'confidence' => 0.95,
                        'note' => 'متضاد مفهومی',
                    ],
                ],
            ],
        ],
    ], $adminHeaders);
    assertEquals(201, $pubGlobal->status(), 'Global publish with grammarRole, isNegative, and relations -> 201');

    $relsEndpoint = dispatch($router, 'GET', '/api/v1/vocabulary/relations', null, [], ['conceptId' => $globalNewId]);
    assertEquals(200, $relsEndpoint->status(), 'GET /api/v1/vocabulary/relations?conceptId=... -> 200');
    $relItems = $relsEndpoint->jsonBody()['items'] ?? [];
    $foundGlobalRel = false;
    foreach ($relItems as $r) {
        if (($r['id'] ?? '') !== $globalRelId) {
            continue;
        }
        $relSrc = $r['sourceConceptId'] ?? '';
        $relTgt = $r['targetConceptId'] ?? '';
        $matchesPair = ($relSrc === $globalNewId && $relTgt === $globalTargetId)
            || ($relSrc === $globalTargetId && $relTgt === $globalNewId);
        if ($matchesPair && $relSrc !== $relTgt) {
            $foundGlobalRel = true;
            assertEquals('ANTONYM', $r['relationType'] ?? null, 'Global relationType returned');
            assertEquals(true, $r['isBidirectional'] ?? null, 'Global isBidirectional returned');
        }
    }
    assertTrue($foundGlobalRel, 'Published global relation appears in /api/v1/vocabulary/relations');

    // 3. focus_concept sync push, conflict guard, delete, and pull isolation
    $focusPush = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'focus_concept',
                'entityId' => $globalNewId,
                'operation' => 'upsert',
                'baseVersion' => 0,
                'payload' => [
                    'conceptId' => $globalNewId,
                    'isFocused' => true,
                    'priority' => 4,
                    'note' => 'برای آزمون رانندگی مهم است',
                    'clientUpdatedAt' => 2000,
                ],
            ],
        ],
    ], $aliceHeaders);
    assertEquals(200, $focusPush->status(), 'focus_concept push -> 200');
    assertEquals('applied', $focusPush->jsonBody()['results'][0]['status'] ?? null, 'focus_concept upsert applied');
    assertEquals(1, $focusPush->jsonBody()['results'][0]['version'] ?? null, 'focus_concept v1');

    // Stale clientUpdatedAt conflict check + unstar delete
    $focusStale = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'focus_concept',
                'entityId' => $globalNewId,
                'operation' => 'upsert',
                'baseVersion' => 1,
                'payload' => [
                    'conceptId' => $globalNewId,
                    'isFocused' => true,
                    'priority' => 2,
                    'clientUpdatedAt' => 1000,
                ],
            ],
        ],
    ], $aliceHeaders);
    assertEquals('conflict', $focusStale->jsonBody()['results'][0]['status'] ?? null, 'Stale clientUpdatedAt on focus_concept returns conflict');

    // Bob cannot star Alice's private concept
    $bobFocusHijack = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'focus_concept',
                'entityId' => $personalCid,
                'operation' => 'upsert',
                'baseVersion' => 0,
                'payload' => ['conceptId' => $personalCid, 'isFocused' => true],
            ],
        ],
    ], $bobHeaders);
    assertEquals('CONCEPT_NOT_ACCESSIBLE', $bobFocusHijack->jsonBody()['results'][0]['code'] ?? null, 'Bob cannot star Alice private concept');

    // 4. personal_relation sync push, self-link guard, IDOR guard, and delete
    $pRelId = Uuid::v4();
    $selfRelId = Uuid::v4();
    $relPush = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'personal_relation',
                'entityId' => $pRelId,
                'operation' => 'upsert',
                'baseVersion' => 0,
                'payload' => [
                    'id' => $pRelId,
                    'sourceConceptId' => $personalCid,
                    'targetConceptId' => $globalNewId,
                    'relationType' => 'USED_IN',
                    'isBidirectional' => false,
                    'note' => 'ارتباط شخصی آزمایشی',
                    'clientUpdatedAt' => 2500,
                ],
            ],
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'personal_relation',
                'entityId' => $selfRelId,
                'operation' => 'upsert',
                'baseVersion' => 0,
                'payload' => [
                    'id' => $selfRelId,
                    'sourceConceptId' => $personalCid,
                    'targetConceptId' => $personalCid,
                    'relationType' => 'SYNONYM',
                    'isBidirectional' => true,
                ],
            ],
        ],
    ], $aliceHeaders);
    $relRes = $relPush->jsonBody()['results'] ?? [];
    assertEquals('applied', $relRes[0]['status'] ?? null, 'Valid personal_relation applied');
    assertEquals('rejected', $relRes[1]['status'] ?? null, 'Self-referential personal_relation rejected');
    assertEquals('VALIDATION_ERROR', $relRes[1]['code'] ?? null, 'Self-relation code is VALIDATION_ERROR');

    // Bob cannot delete Alice's personal_relation
    $bobRelHijack = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'personal_relation',
                'entityId' => $pRelId,
                'operation' => 'delete',
                'baseVersion' => 1,
                'payload' => ['id' => $pRelId],
            ],
        ],
    ], $bobHeaders);
    assertEquals('FORBIDDEN_ENTITY', $bobRelHijack->jsonBody()['results'][0]['code'] ?? null, 'Bob cannot delete Alice personal_relation');

    // Alice deletes both focus_concept and personal_relation and verifies sync/pull changelog
    $cleanupPush = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'focus_concept',
                'entityId' => $globalNewId,
                'operation' => 'delete',
                'baseVersion' => 1,
                'payload' => ['conceptId' => $globalNewId, 'isFocused' => false, 'clientUpdatedAt' => 3000],
            ],
            [
                'operationId' => Uuid::v4(),
                'entityType' => 'personal_relation',
                'entityId' => $pRelId,
                'operation' => 'delete',
                'baseVersion' => 1,
                'payload' => ['id' => $pRelId, 'clientUpdatedAt' => 3000],
            ],
        ],
    ], $aliceHeaders);
    assertEquals('applied', $cleanupPush->jsonBody()['results'][0]['status'] ?? null, 'Alice unstars focus_concept');
    assertEquals('applied', $cleanupPush->jsonBody()['results'][1]['status'] ?? null, 'Alice deletes personal_relation');

    $alicePull = dispatch($router, 'GET', '/api/v1/sync/pull', null, $aliceHeaders, ['cursor' => '0', 'limit' => '100'])->jsonBody()['changes'] ?? [];
    $bobPull = dispatch($router, 'GET', '/api/v1/sync/pull', null, $bobHeaders, ['cursor' => '0', 'limit' => '100'])->jsonBody()['changes'] ?? [];
    $sawFocus = false;
    $sawRel = false;
    foreach ($alicePull as $ch) {
        if (($ch['entityType'] ?? '') === 'focus_concept' && ($ch['entityId'] ?? '') === $globalNewId) {
            $sawFocus = true;
        }
        if (($ch['entityType'] ?? '') === 'personal_relation' && ($ch['entityId'] ?? '') === $pRelId) {
            $sawRel = true;
        }
    }
    assertTrue($sawFocus, 'Alice sync pull includes focus_concept change');
    assertTrue($sawRel, 'Alice sync pull includes personal_relation change');
    assertEquals(0, count($bobPull), 'Bob sync pull stays completely isolated');
});

test('Android OTA AppVersion endpoint & service: public read, admin-only publish, validation, auto APK hash/size', function (): void {
    $tmpRoot = sys_get_temp_dir() . '/yadin_app_ver_test_' . bin2hex(random_bytes(4));
    $tmpStorage = $tmpRoot . '/storage';
    mkdir($tmpStorage, 0700, true);

    $pdo = TestDatabase::createPdo();
    $bootstrapToken = str_repeat('b1c2d3e4', 8);
    putenv('ADMIN_BOOTSTRAP_TOKEN=' . $bootstrapToken);
    $_ENV['ADMIN_BOOTSTRAP_TOKEN'] = $bootstrapToken;
    $prevEnvStorage = $_ENV['STORAGE_PATH'] ?? null;
    $prevGetEnvStorage = getenv('STORAGE_PATH');
    $_ENV['STORAGE_PATH'] = $tmpStorage;
    putenv('STORAGE_PATH=' . $tmpStorage);

    try {
        $router = App::createRouter(static fn(): PDO => $pdo, ['https://yadin.manico.es']);

        // Bootstrap admin & create member
        dispatch($router, 'POST', '/api/v1/admin/bootstrap', [
            'username' => 'admin',
            'email' => 'admin@yadin.test',
            'displayName' => 'Admin',
            'password' => 'StrongAdminPass!2026',
        ], ['X-Bootstrap-Token' => $bootstrapToken]);

        $adminAccess = dispatch($router, 'POST', '/api/v1/auth/login', [
            'email' => 'admin@yadin.test',
            'password' => 'StrongAdminPass!2026',
            'deviceUuid' => Uuid::v4(),
            'platform' => 'web',
        ])->jsonBody()['accessToken'];

        dispatch($router, 'POST', '/api/v1/admin/users', [
            'username' => 'member1',
            'email' => 'member1@yadin.test',
            'displayName' => 'Member',
            'password' => 'MemberSecretPass123!',
            'role' => 'member',
        ], ['Authorization' => 'Bearer ' . $adminAccess]);

        $memberAccess = dispatch($router, 'POST', '/api/v1/auth/login', [
            'email' => 'member1@yadin.test',
            'password' => 'MemberSecretPass123!',
            'deviceUuid' => Uuid::v4(),
            'platform' => 'android',
        ])->jsonBody()['accessToken'];

        // 1. Public GET /api/v1/app/version works without auth (even when DB is unreachable)
        $brokenRouter = App::createRouter(static function (): PDO {
            throw new RuntimeException('DB offline');
        }, ['https://yadin.manico.es']);
        $pubGet = dispatch($brokenRouter, 'GET', '/api/v1/app/version');
        assertEquals(200, $pubGet->status(), 'GET /api/v1/app/version returns 200 without DB or auth');
        assertEquals('com.manidigit.yadin', $pubGet->jsonBody()['packageId'] ?? null, 'Default packageId matches Android');
        assertTrue(($pubGet->jsonBody()['versionCode'] ?? 0) >= 126, 'Default versionCode >= 126');

        // 2. Member cannot update app version manifest -> 403
        $forbidden = dispatch($router, 'PUT', '/api/v1/admin/app/version', [
            'versionCode' => 127,
            'versionName' => '2.6.0',
            'apkUrl' => 'https://yadin.manico.es/Yadin.apk',
        ], ['Authorization' => 'Bearer ' . $memberAccess]);
        assertEquals(403, $forbidden->status(), 'Non-admin cannot publish app version');

        // 3. Reject non-HTTPS apkUrl and invalid SHA-256
        $badUrl = dispatch($router, 'PUT', '/api/v1/admin/app/version', [
            'versionCode' => 127,
            'versionName' => '2.6.0',
            'apkUrl' => 'http://yadin.manico.es/Yadin.apk',
        ], ['Authorization' => 'Bearer ' . $adminAccess]);
        assertEquals(422, $badUrl->status(), 'HTTP apkUrl rejected with 422');

        $badSha = dispatch($router, 'PUT', '/api/v1/admin/app/version', [
            'versionCode' => 127,
            'versionName' => '2.6.0',
            'apkUrl' => 'https://yadin.manico.es/Yadin.apk',
            'sha256' => 'not-64-hex',
        ], ['Authorization' => 'Bearer ' . $adminAccess]);
        assertEquals(422, $badSha->status(), 'Invalid sha256 rejected with 422');

        // 4. Admin publishes valid release manifest and it persists across reads
        $validSha = str_repeat('a1b2c3d4', 8);
        $pubOk = dispatch($router, 'PUT', '/api/v1/admin/app/version', [
            'versionCode' => 128,
            'versionName' => '2.6.1',
            'minSupportedVersionCode' => 126,
            'mandatory' => true,
            'apkUrl' => 'https://yadin.manico.es/Yadin.apk',
            'sha256' => strtoupper($validSha),
            'sizeBytes' => 19500000,
            'releaseNotesFa' => 'نسخه آزمایشی ۲.۶.۱',
            'releaseNotesEn' => 'Release 2.6.1',
        ], ['Authorization' => 'Bearer ' . $adminAccess]);
        assertEquals(200, $pubOk->status(), 'Admin app version publish -> 200');
        assertEquals(128, $pubOk->jsonBody()['versionCode'] ?? null, 'versionCode updated');
        assertEquals('2.6.1', $pubOk->jsonBody()['versionName'] ?? null, 'versionName updated');
        assertEquals(true, $pubOk->jsonBody()['mandatory'] ?? null, 'mandatory flag persisted');
        assertEquals($validSha, $pubOk->jsonBody()['sha256'] ?? null, 'sha256 normalized lowercase');

        $afterGet = dispatch($router, 'GET', '/api/v1/app/version');
        assertEquals(200, $afterGet->status(), 'Public GET reflects updated version');
        assertEquals(128, $afterGet->jsonBody()['versionCode'] ?? null, 'Persisted versionCode served');

        // 5. Service auto-computes sizeBytes and sha256 from local Yadin.apk when omitted
        $fakeApk = $tmpRoot . '/Yadin.apk';
        $apkBytes = "PK\x03\x04fake-apk-payload-for-hash-check";
        file_put_contents($fakeApk, $apkBytes);
        $expectedApkSha = hash('sha256', $apkBytes);

        $svc = new \Yadin\Services\AppVersionService($tmpRoot, $tmpStorage);
        $auto = $svc->updateManifest([
            'versionCode' => 129,
            'versionName' => '2.6.2',
            'apkUrl' => 'https://yadin.manico.es/Yadin.apk',
            'sha256' => '',
            'sizeBytes' => 0,
        ]);
        assertEquals('', $auto['releaseNotesFa'], 'New build does not inherit Persian notes');
        assertEquals('', $auto['releaseNotesEn'], 'New build does not inherit English notes');
        $svc->updateManifest(['releaseNotesFa'=>'manual 129']);
        assertEquals('manual 129', $svc->getLatestManifest()['releaseNotesFa'], 'Same build keeps manual notes');
        assertEquals(strlen($apkBytes), $auto['sizeBytes'], 'Auto-computed APK sizeBytes from local disk');
        assertEquals($expectedApkSha, $auto['sha256'], 'Auto-computed APK sha256 from local disk');

        // 6. Automatic AXML parsing reads versionCode, versionName, sizeBytes & sha256 straight from uploaded Yadin.apk
        $buildAxmlManifest = static function (string $pkg, int $vCode, string $vName): string {
            $strings = ['android', 'versionCode', 'versionName', 'package', 'manifest', $pkg, $vName];
            $poolBody = '';
            $offsets = [];
            $curOffset = 0;
            foreach ($strings as $s) {
                $offsets[] = $curOffset;
                $utf16 = mb_convert_encoding($s, 'UTF-16LE', 'UTF-8');
                $charLen = (int) (strlen($utf16) / 2);
                $entry = pack('v', $charLen) . $utf16 . "\x00\x00";
                $poolBody .= $entry;
                $curOffset += strlen($entry);
            }
            while ((strlen($poolBody) % 4) !== 0) {
                $poolBody .= "\x00";
            }
            $stringCount = count($strings);
            $stringsStart = 28 + ($stringCount * 4);
            $poolChunkSize = $stringsStart + strlen($poolBody);
            $poolChunk = pack('vvVVVVVV', 0x0001, 28, $poolChunkSize, $stringCount, 0, 0, $stringsStart, 0);
            foreach ($offsets as $off) {
                $poolChunk .= pack('V', $off);
            }
            $poolChunk .= $poolBody;

            // Resource ID map matching indices: [0='android', 1='versionCode', 2='versionName', 3='package']
            $resIds = [0, 0x0101021b, 0x0101021c, 0];
            $resMapChunk = pack('vvV', 0x0180, 8, 8 + (count($resIds) * 4));
            foreach ($resIds as $rid) {
                $resMapChunk .= pack('V', $rid);
            }

            // StartElement <manifest package="..." android:versionCode="..." android:versionName="...">
            $attrs = '';
            // attr 0: versionCode (INT_DEC 0x10)
            $attrs .= pack('VVVvCCV', 0, 1, 0xFFFFFFFF, 8, 0, 0x10, $vCode);
            // attr 1: versionName (STRING 0x03 -> idx 6)
            $attrs .= pack('VVVvCCV', 0, 2, 6, 8, 0, 0x03, 6);
            // attr 2: package (STRING 0x03 -> idx 5)
            $attrs .= pack('VVVvCCV', 0xFFFFFFFF, 3, 5, 8, 0, 0x03, 5);

            // 16-byte ResXMLTree_node + 20-byte ResXMLTree_attrExt (13 fields)
            $elemChunkSize = 16 + 20 + strlen($attrs);
            $elemChunk = pack('vvVVVVVvvvvvv', 0x0102, 16, $elemChunkSize, 1, 0xFFFFFFFF, 0xFFFFFFFF, 4, 20, 20, 3, 0, 0, 0) . $attrs;

            $inner = $poolChunk . $resMapChunk . $elemChunk;
            return pack('vvV', 0x0003, 8, 8 + strlen($inner)) . $inner;
        };

        $createTestApk = static function (string $targetZip, string $manifestBytes): void {
            if (class_exists(ZipArchive::class)) {
                $zip = new ZipArchive();
                if ($zip->open($targetZip, ZipArchive::CREATE | ZipArchive::OVERWRITE) === true) {
                    $zip->addFromString('AndroidManifest.xml', $manifestBytes);
                    $zip->close();
                    return;
                }
            }
            // Minimal stored ZIP fallback
            $name = 'AndroidManifest.xml';
            $crc = crc32($manifestBytes) & 0xFFFFFFFF;
            $len = strlen($manifestBytes);
            $lfh = "\x50\x4b\x03\x04" . pack('vvvvvVVVvv', 20, 0, 0, 0, 0, $crc, $len, $len, strlen($name), 0) . $name;
            $cdOffset = strlen($lfh) + $len;
            $cd = "\x50\x4b\x01\x02" . pack('vvvvvvVVVvvvvvVV', 20, 20, 0, 0, 0, 0, $crc, $len, $len, strlen($name), 0, 0, 0, 0, 0, 0) . $name;
            $eocd = "\x50\x4b\x05\x06" . pack('vvvvVVv', 0, 0, 1, 1, strlen($cd), $cdOffset, 0);
            file_put_contents($targetZip, $lfh . $manifestBytes . $cd . $eocd);
        };

        $axml145 = $buildAxmlManifest('com.manidigit.yadin', 145, '2.5.5.18');
        $createTestApk($fakeApk, $axml145);
        $olderApkTime = time() - 300;
        touch($fakeApk, $olderApkTime);
        clearstatcache(true, $fakeApk);

        if (!is_dir($tmpRoot . '/downloads')) mkdir($tmpRoot . '/downloads', 0755, true);
        file_put_contents($tmpRoot . '/downloads/android-notes.json', json_encode([
            '145:2.5.5.18'=>['releaseNotesFa'=>'specific 145']
        ]));
        $detected = $svc->getLatestManifest();
        assertEquals(gmdate('Y-m-d\\TH:i:s\\Z', $olderApkTime), $detected['publishedAt'], 'New build ignores timestamp of redeployed baseline');
        assertEquals('specific 145', $detected['releaseNotesFa'], 'APK metadata selects matching notes');
        $svc->updateManifest(['releaseNotesFa'=>'custom 145']);
        assertEquals('custom 145', $svc->getLatestManifest()['releaseNotesFa'], 'Manual override wins');
        assertEquals(145, $detected['versionCode'] ?? null, 'Auto-detected versionCode 145 from Yadin.apk');
        assertEquals('2.5.5.18', $detected['versionName'] ?? null, 'Auto-detected versionName from Yadin.apk');
        assertEquals(filesize($fakeApk), $detected['sizeBytes'] ?? null, 'Auto-refreshed APK sizeBytes');
        assertEquals(hash_file('sha256', $fakeApk), $detected['sha256'] ?? null, 'Auto-refreshed APK sha256');

        // Replace APK with newer build 146 -> cache invalidates and updates immediately
        $axml146 = $buildAxmlManifest('com.manidigit.yadin', 146, '2.5.5.19');
        $createTestApk($fakeApk, $axml146);
        touch($fakeApk, time() + 20);
        clearstatcache(true, $fakeApk);

        $detectedNext = $svc->getLatestManifest();
        assertEquals('', $detectedNext['releaseNotesFa'], 'APK replacement drops stale override');
        assertEquals(146, $detectedNext['versionCode'] ?? null, 'Auto-detected bumped versionCode 146 after APK replacement');
        assertEquals('2.5.5.19', $detectedNext['versionName'] ?? null, 'Auto-detected bumped versionName after APK replacement');
        assertEquals(hash_file('sha256', $fakeApk), $detectedNext['sha256'] ?? null, 'Auto-refreshed sha256 after APK replacement');
    } finally {
        if ($prevEnvStorage === null) {
            unset($_ENV['STORAGE_PATH']);
        } else {
            $_ENV['STORAGE_PATH'] = $prevEnvStorage;
        }
        if ($prevGetEnvStorage === false) {
            putenv('STORAGE_PATH');
        } else {
            putenv('STORAGE_PATH=' . $prevGetEnvStorage);
        }
        @unlink($tmpStorage . '/app/version.json');
        @unlink($tmpStorage . '/app/apk_meta_cache.json');
        @rmdir($tmpStorage . '/app');
        @rmdir($tmpStorage);
        @unlink($tmpRoot . '/downloads/android-notes.json');
        @rmdir($tmpRoot . '/downloads');
        @unlink($tmpRoot . '/Yadin.apk');
        @rmdir($tmpRoot);
    }
});

test('Subscriptions: evaluator boundaries, admin idempotency/concurrency, pause/resume, central policy, open sync, and batch gating', function (): void {
    $db = TestDatabase::createPdo();
    $bootstrapToken = str_repeat('c1d2e3f4', 8);
    putenv('ADMIN_BOOTSTRAP_TOKEN=' . $bootstrapToken);
    $_ENV['ADMIN_BOOTSTRAP_TOKEN'] = $bootstrapToken;
    $router = App::createRouter(static fn(): PDO => $db, ['https://yadin.manico.es']);

    // 1. Bootstrap admin -> UNLIMITED
    $boot = dispatch($router, 'POST', '/api/v1/admin/bootstrap', [
        'username' => 'subadmin',
        'email' => 'subadmin@yadin.test',
        'displayName' => 'Sub Admin',
        'password' => 'StrongAdminPass!2026',
    ], ['X-Bootstrap-Token' => $bootstrapToken]);
    assertEquals(201, $boot->status(), 'Bootstrap admin succeeds');
    assertEquals('UNLIMITED', $boot->jsonBody()['user']['subscription']['status'] ?? null, 'Admin bootstrapped as UNLIMITED');

    $adminLogin = dispatch($router, 'POST', '/api/v1/auth/login', [
        'username' => 'subadmin',
        'password' => 'StrongAdminPass!2026',
        'deviceUuid' => Uuid::v4(),
        'platform' => 'web',
    ])->jsonBody();
    $adminHeaders = ['Authorization' => 'Bearer ' . $adminLogin['accessToken']];

    // 2. Create member without explicit plan -> defaults to 7-day trial
    $cTrial = dispatch($router, 'POST', '/api/v1/admin/users', [
        'username' => 'trialuser',
        'email' => 'trial@yadin.test',
        'displayName' => 'Trial User',
        'password' => 'TrialPass123!',
        'subscriptionNote' => 'یادداشت محرمانه مدیر',
        'timeZone' => 'Asia/Tehran',
    ], $adminHeaders);
    assertEquals(201, $cTrial->status(), 'Create default trial member -> 201');
    $trialUser = $cTrial->jsonBody()['user'];
    $trialId = $trialUser['id'];
    assertEquals('trial', $trialUser['subscription']['plan'] ?? null, 'Default plan is trial');
    assertEquals('ACTIVE', $trialUser['subscription']['status'] ?? null, 'Fresh 7d trial is ACTIVE');
    assertEquals(7, $trialUser['subscription']['daysRemaining'] ?? null, '7 days remaining');
    assertEquals('یادداشت محرمانه مدیر', $trialUser['subscriptionNote'] ?? null, 'Admin endpoint sees subscriptionNote');

    // 3. Login / Refresh / Me unified contract without leaking admin notes
    $uLogin = dispatch($router, 'POST', '/api/v1/auth/login', [
        'username' => 'trialuser',
        'password' => 'TrialPass123!',
        'deviceUuid' => Uuid::v4(),
        'platform' => 'android',
    ]);
    assertEquals(200, $uLogin->status(), 'Trial user login -> 200');
    $uLoginBody = $uLogin->jsonBody();
    assertTrue(!array_key_exists('subscriptionNote', $uLoginBody['user']), 'Login must not leak subscriptionNote');
    assertEquals('trial', $uLoginBody['user']['subscription']['plan'] ?? null, 'Login includes subscription');

    $uMe = dispatch($router, 'GET', '/api/v1/auth/me', null, ['Authorization' => 'Bearer ' . $uLoginBody['accessToken']]);
    assertEquals(200, $uMe->status(), '/auth/me -> 200');
    assertTrue(!array_key_exists('subscriptionNote', $uMe->jsonBody()['user']), '/auth/me must not leak subscriptionNote');
    assertEquals('Asia/Tehran', $uMe->jsonBody()['user']['subscription']['timeZone'] ?? null, '/auth/me includes timeZone');

    $uRefresh = dispatch($router, 'POST', '/api/v1/auth/refresh', ['refreshToken' => $uLoginBody['refreshToken']]);
    assertEquals(200, $uRefresh->status(), '/auth/refresh -> 200');
    assertEquals('trial', $uRefresh->jsonBody()['user']['subscription']['plan'] ?? null, '/auth/refresh includes subscription');
    $userHeaders = ['Authorization' => 'Bearer ' . $uRefresh->jsonBody()['accessToken']];

    // 4. Exact second boundaries in SubscriptionEvaluator
    $eval = new \Yadin\Services\SubscriptionEvaluator($db);
    $baseNow = 1800000000;
    $res72h = $eval->evaluateUserRow([
        'public_id' => $trialId,
        'role' => 'member',
        'status' => 'active',
        'subscription_plan' => '1m',
        'subscription_started_at' => gmdate('Y-m-d H:i:s', $baseNow - 27 * 86400),
        'subscription_expires_at' => gmdate('Y-m-d H:i:s', $baseNow + 72 * 3600),
    ], $baseNow);
    assertEquals('EXPIRING_SOON', $res72h['status'], 'Exactly 72h remaining -> EXPIRING_SOON');
    assertEquals(true, $res72h['isActive'], 'EXPIRING_SOON is still active');
    assertEquals(3, $res72h['daysRemaining'], '72h -> 3 daysRemaining');

    $res72hPlus1 = $eval->evaluateUserRow([
        'public_id' => $trialId,
        'role' => 'member',
        'status' => 'active',
        'subscription_plan' => '1m',
        'subscription_started_at' => gmdate('Y-m-d H:i:s', $baseNow - 27 * 86400),
        'subscription_expires_at' => gmdate('Y-m-d H:i:s', $baseNow + 72 * 3600 + 1),
    ], $baseNow);
    assertEquals('ACTIVE', $res72hPlus1['status'], '72h+1s remaining -> ACTIVE');
    assertEquals(4, $res72hPlus1['daysRemaining'], 'daysRemaining rounds up with ceil');

    $resZero = $eval->evaluateUserRow([
        'public_id' => $trialId,
        'role' => 'member',
        'status' => 'active',
        'subscription_plan' => '1m',
        'subscription_started_at' => gmdate('Y-m-d H:i:s', $baseNow - 30 * 86400),
        'subscription_expires_at' => gmdate('Y-m-d H:i:s', $baseNow),
    ], $baseNow);
    assertEquals('EXPIRED', $resZero['status'], 'Exactly 0 remaining seconds -> EXPIRED');
    assertEquals(false, $resZero['isActive'], 'EXPIRED is not active');
    assertEquals(20, $resZero['entitlements']['maxDailyReviews'], 'EXPIRED gets Basic cap 20');
    assertEquals(3, $resZero['entitlements']['maxNewPublicStage'], 'EXPIRED gets stage cap 3');
    assertEquals(true, $resZero['entitlements']['canContinueFsrs'], 'EXPIRED keeps canContinueFsrs=true');
    assertEquals(false, $resZero['entitlements']['canActivateFsrs'], 'EXPIRED sets canActivateFsrs=false');
    assertEquals(true, $resZero['entitlements']['canSync'], 'EXPIRED keeps canSync=true');
    assertEquals(false, $resZero['entitlements']['canBatchImport'], 'EXPIRED disables canBatchImport');

    $resInvalid = $eval->evaluateUserRow([
        'public_id' => $trialId,
        'role' => 'member',
        'status' => 'active',
        'subscription_plan' => '3m',
        'subscription_expires_at' => null,
    ], $baseNow);
    assertEquals('INVALID', $resInvalid['status'], 'Timed plan without expires_at -> INVALID');
    assertEquals(false, $resInvalid['isActive'], 'INVALID is not active');

    // 5. General PATCH /admin/users/{id} cannot bypass subscription endpoint
    $bypass = dispatch($router, 'PATCH', '/api/v1/admin/users/' . $trialId, [
        'subscriptionPlan' => 'unlimited',
    ], $adminHeaders);
    assertEquals(422, $bypass->status(), 'General edit rejects subscriptionPlan');
    assertEquals('USE_SUBSCRIPTION_ENDPOINT', $bypass->jsonBody()['error']['code'] ?? null, 'Bypass code is USE_SUBSCRIPTION_ENDPOINT');

    // 6. Idempotent extend_days, conflict checks, pause/resume
    $reqKey1 = Uuid::v4();
    $ext1 = dispatch($router, 'POST', '/api/v1/admin/users/' . $trialId . '/subscription', [
        'action' => 'extend_days',
        'days' => 10,
        'expectedVersion' => 1,
        'idempotencyKey' => $reqKey1,
        'reason' => 'تمدید ده روزه بابت خرید',
    ], $adminHeaders);
    assertEquals(200, $ext1->status(), 'extend_days succeeds');
    assertEquals(2, $ext1->jsonBody()['user']['subscriptionVersion'] ?? null, 'Version bumped to 2');
    $ext1Expires = $ext1->jsonBody()['user']['subscription']['expiresAt'];

    // Replay same idempotencyKey + identical payload -> same response, no second extension
    $ext1Replay = dispatch($router, 'POST', '/api/v1/admin/users/' . $trialId . '/subscription', [
        'action' => 'extend_days',
        'days' => 10,
        'expectedVersion' => 1,
        'idempotencyKey' => $reqKey1,
        'reason' => 'تمدید ده روزه بابت خرید',
    ], $adminHeaders);
    assertEquals(200, $ext1Replay->status(), 'Idempotent replay returns 200');
    assertEquals(2, $ext1Replay->jsonBody()['user']['subscriptionVersion'] ?? null, 'Version unchanged on replay');
    assertEquals($ext1Expires, $ext1Replay->jsonBody()['user']['subscription']['expiresAt'] ?? null, 'ExpiresAt unchanged on replay');

    // Reuse same idempotencyKey with different days -> 409 IDEMPOTENCY_CONFLICT
    $extConflict = dispatch($router, 'POST', '/api/v1/admin/users/' . $trialId . '/subscription', [
        'action' => 'extend_days',
        'days' => 99,
        'expectedVersion' => 1,
        'idempotencyKey' => $reqKey1,
        'reason' => 'تمدید متفاوت',
    ], $adminHeaders);
    assertEquals(409, $extConflict->status(), 'Idempotency conflict -> 409');

    // Stale expectedVersion -> 409 VERSION_CONFLICT
    $staleVer = dispatch($router, 'POST', '/api/v1/admin/users/' . $trialId . '/subscription', [
        'action' => 'pause',
        'expectedVersion' => 1,
        'idempotencyKey' => Uuid::v4(),
        'reason' => 'تعلیق آزمایشی',
    ], $adminHeaders);
    assertEquals(409, $staleVer->status(), 'Stale expectedVersion -> 409');

    // Pause -> gift while paused -> resume
    $paused = dispatch($router, 'POST', '/api/v1/admin/users/' . $trialId . '/subscription', [
        'action' => 'pause',
        'expectedVersion' => 2,
        'idempotencyKey' => Uuid::v4(),
        'reason' => 'سفر کاربر',
    ], $adminHeaders);
    assertEquals(200, $paused->status(), 'Pause succeeds');
    assertEquals('PAUSED', $paused->jsonBody()['user']['subscription']['status'] ?? null, 'Status is PAUSED');
    $remBeforeGift = (int) $paused->jsonBody()['user']['subscription']['pausedRemainingSeconds'];
    assertTrue($remBeforeGift > 16 * 86400, 'Remaining seconds saved (>16d)');

    $gifted = dispatch($router, 'POST', '/api/v1/admin/users/' . $trialId . '/subscription', [
        'action' => 'gift_days',
        'days' => 5,
        'expectedVersion' => 3,
        'idempotencyKey' => Uuid::v4(),
        'reason' => 'هدیه ۵ روزه حین تعلیق',
    ], $adminHeaders);
    assertEquals(200, $gifted->status(), 'Gift while paused succeeds');
    assertEquals($remBeforeGift + 5 * 86400, (int) $gifted->jsonBody()['user']['subscription']['pausedRemainingSeconds'], 'Gift stacked on paused remaining seconds');

    $resumed = dispatch($router, 'POST', '/api/v1/admin/users/' . $trialId . '/subscription', [
        'action' => 'resume',
        'expectedVersion' => 4,
        'idempotencyKey' => Uuid::v4(),
        'reason' => 'ادامه اشتراک',
    ], $adminHeaders);
    assertEquals(200, $resumed->status(), 'Resume succeeds');
    assertEquals('ACTIVE', $resumed->jsonBody()['user']['subscription']['status'] ?? null, 'Resumed status is ACTIVE');

    // Paid active user CAN batch import personal vocabulary
    $batchOk = dispatch($router, 'POST', '/api/v1/me/vocabulary/import', [
        'items' => [[
            'entryType' => 'WORD',
            'contents' => [
                ['languageCode' => 'es', 'text' => 'suscripción', 'translationIndex' => 0],
                ['languageCode' => 'fa', 'text' => 'اشتراک', 'translationIndex' => 0],
            ],
        ]],
    ], $userHeaders);
    assertEquals(201, $batchOk->status(), 'Active user can use batch import');

    // Expire_now without confirmDowngrade -> 409; with confirmDowngrade -> 200 EXPIRED
    $expNoConf = dispatch($router, 'POST', '/api/v1/admin/users/' . $trialId . '/subscription', [
        'action' => 'expire_now',
        'expectedVersion' => 5,
        'idempotencyKey' => Uuid::v4(),
        'reason' => 'تست انقضا',
    ], $adminHeaders);
    assertEquals(409, $expNoConf->status(), 'expire_now requires confirmDowngrade');

    $expConf = dispatch($router, 'POST', '/api/v1/admin/users/' . $trialId . '/subscription', [
        'action' => 'expire_now',
        'expectedVersion' => 5,
        'idempotencyKey' => Uuid::v4(),
        'reason' => 'تست انقضا با تایید',
        'confirmDowngrade' => true,
    ], $adminHeaders);
    assertEquals(200, $expConf->status(), 'expire_now with confirmDowngrade -> 200');
    assertEquals('EXPIRED', $expConf->jsonBody()['user']['subscription']['status'] ?? null, 'User is now EXPIRED');

    // Admin list filter by EXPIRED
    $listExp = dispatch($router, 'GET', '/api/v1/admin/users', null, $adminHeaders, ['subscriptionFilter' => 'EXPIRED']);
    assertEquals(1, count($listExp->jsonBody()['items'] ?? []), 'Admin filter EXPIRED returns 1 user');
    assertEquals($trialId, $listExp->jsonBody()['items'][0]['id'] ?? null, 'Matched user is trialuser');

    // Admin subscription history contains recorded actions
    $histRes = dispatch($router, 'GET', '/api/v1/admin/users/' . $trialId . '/subscription/history', null, $adminHeaders);
    assertEquals(200, $histRes->status(), 'Subscription history -> 200');
    assertEquals(5, count($histRes->jsonBody()['items'] ?? []), 'Exactly 5 distinct mutations audited (replay excluded)');

    // 7. Expired user: batch import blocked (403 FEATURE_REQUIRES_SUBSCRIPTION), but personal sync/pull/push stay OPEN!
    $batchBlocked = dispatch($router, 'POST', '/api/v1/me/vocabulary/import', [
        'items' => [[
            'entryType' => 'WORD',
            'contents' => [
                ['languageCode' => 'es', 'text' => 'bloqueado', 'translationIndex' => 0],
                ['languageCode' => 'fa', 'text' => 'مسدود', 'translationIndex' => 0],
            ],
        ]],
    ], $userHeaders);
    assertEquals(403, $batchBlocked->status(), 'Expired user batch import -> 403');
    assertEquals('FEATURE_REQUIRES_SUBSCRIPTION', $batchBlocked->jsonBody()['error']['code'] ?? null, 'Error code FEATURE_REQUIRES_SUBSCRIPTION');

    // Expired user CAN still sync pull & push review_history with quotaDay & entitlementTier + create personal word
    $personalOk = dispatch($router, 'POST', '/api/v1/me/vocabulary', [
        'entryType' => 'WORD',
        'contents' => [
            ['languageCode' => 'es', 'text' => 'libre', 'translationIndex' => 0],
            ['languageCode' => 'fa', 'text' => 'آزاد', 'translationIndex' => 0],
        ],
    ], $userHeaders);
    assertEquals(201, $personalOk->status(), 'Expired user can still add single personal word');
    $pCid = $personalOk->jsonBody()['concept']['id'];

    $syncPushOpen = dispatch($router, 'POST', '/api/v1/sync/push', [
        'operations' => [[
            'operationId' => Uuid::v4(),
            'entityType' => 'review_history',
            'entityId' => Uuid::v4(),
            'operation' => 'append',
            'payload' => [
                'sessionId' => Uuid::v4(),
                'reviewAttemptId' => Uuid::v4(),
                'conceptId' => $pCid,
                'direction' => 'NORMAL',
                'reviewedAt' => 1800000100,
                'reviewedDay' => '2026-12-12',
                'quotaDay' => '2026-12-12',
                'entitlementTier' => 'BASIC',
                'isCorrect' => true,
                'reviewType' => 'DAILY',
                'mode' => 'FLASHCARD',
                'stageBefore' => 'DAILY',
            ],
        ]],
    ], $userHeaders);
    assertEquals(200, $syncPushOpen->status(), 'Expired user sync/push stays open -> 200');
    assertEquals('applied', $syncPushOpen->jsonBody()['results'][0]['status'] ?? null, 'Review history applied while expired');

    $syncPullOpen = dispatch($router, 'GET', '/api/v1/sync/pull', null, $userHeaders, ['cursor' => '0']);
    assertEquals(200, $syncPullOpen->status(), 'Expired user sync/pull stays open -> 200');

    // Verify quotaDay & entitlementTier persisted in sync_change_log
    $pulledHist = array_values(array_filter(
        $syncPullOpen->jsonBody()['changes'] ?? [],
        static fn(array $c): bool => ($c['entityType'] ?? '') === 'review_history'
    ));
    assertEquals(1, count($pulledHist), '1 review_history entry pulled');
    assertEquals('2026-12-12', $pulledHist[0]['payload']['quotaDay'] ?? null, 'quotaDay preserved across sync');
    assertEquals('BASIC', $pulledHist[0]['payload']['entitlementTier'] ?? null, 'entitlementTier preserved across sync');

    // 8. Central policy validation + kill switch
    $badStage = dispatch($router, 'PUT', '/api/v1/admin/subscription/policy', [
        'maxFreeStage' => 25,
    ], $adminHeaders);
    assertEquals(422, $badStage->status(), 'maxFreeStage > 20 rejected');

    $killOff = dispatch($router, 'PUT', '/api/v1/admin/subscription/policy', [
        'enforcementEnabled' => false,
        'dailyFreeCap' => 30,
        'maxFreeStage' => 4,
    ], $adminHeaders);
    assertEquals(200, $killOff->status(), 'Policy update -> 200');
    assertEquals(false, $killOff->jsonBody()['policy']['enforcementEnabled'] ?? null, 'Kill switch turned off');

    // With enforcementEnabled=false, expired user regains full capabilities immediately
    $batchAfterKill = dispatch($router, 'POST', '/api/v1/me/vocabulary/import', [
        'items' => [[
            'entryType' => 'WORD',
            'contents' => [
                ['languageCode' => 'es', 'text' => 'abierto', 'translationIndex' => 0],
                ['languageCode' => 'fa', 'text' => 'باز', 'translationIndex' => 0],
            ],
        ]],
    ], $userHeaders);
    assertEquals(201, $batchAfterKill->status(), 'Batch import allowed when enforcementEnabled=false');

    // Turn enforcement back on and test admin protection
    dispatch($router, 'PUT', '/api/v1/admin/subscription/policy', [
        'enforcementEnabled' => true,
    ], $adminHeaders);

    $adminProtect = dispatch($router, 'POST', '/api/v1/admin/users/' . $boot->jsonBody()['user']['id'] . '/subscription', [
        'action' => 'make_free',
        'expectedVersion' => 1,
        'idempotencyKey' => Uuid::v4(),
        'reason' => 'نباید مدیر را محدود کرد',
        'confirmDowngrade' => true,
    ], $adminHeaders);
    assertEquals(409, $adminProtect->status(), 'Cannot restrict active admin account');

    // Last-active-admin protection on PATCH /api/v1/admin/users/{id} (demotion & disable)
    $bootAdminId = (string) ($boot->jsonBody()['user']['id'] ?? '');
    $demoteLast = dispatch($router, 'PATCH', '/api/v1/admin/users/' . $bootAdminId, [
        'role' => 'member',
    ], $adminHeaders);
    assertEquals(409, $demoteLast->status(), 'Cannot demote the last active admin');
    assertEquals('LAST_ADMIN_PROTECTED', $demoteLast->jsonBody()['error']['code'] ?? null, 'Demoting last admin returns LAST_ADMIN_PROTECTED');

    $disableLast = dispatch($router, 'PATCH', '/api/v1/admin/users/' . $bootAdminId, [
        'status' => 'disabled',
    ], $adminHeaders);
    assertEquals(409, $disableLast->status(), 'Cannot disable the last active admin');
    assertEquals('LAST_ADMIN_PROTECTED', $disableLast->jsonBody()['error']['code'] ?? null, 'Disabling last admin returns LAST_ADMIN_PROTECTED');
});

// -----------------------------------------------------------------------------
// 11. Google Sign-In OIDC verification & automatic Free self-signup
// -----------------------------------------------------------------------------
test('Google Sign-In & automatic Free self-signup: config, RS256 OIDC verification, new free user, returning login, email linking, conflict & disabled checks', function () use ($router, $pdo): void {
    // 1. Public /auth/config reflects disabled -> enabled when GOOGLE_WEB_CLIENT_ID is configured
    putenv('GOOGLE_WEB_CLIENT_ID');
    unset($_ENV['GOOGLE_WEB_CLIENT_ID'], $_SERVER['GOOGLE_WEB_CLIENT_ID']);
    $cfgOff = dispatch($router, 'GET', '/api/v1/auth/config');
    assertEquals(200, $cfgOff->status(), 'GET /auth/config returns 200 when disabled');
    assertEquals(false, $cfgOff->jsonBody()['googleEnabled'] ?? null, 'googleEnabled false when env unset');
    assertEquals(null, $cfgOff->jsonBody()['googleClientId'] ?? null, 'googleClientId null when env unset');

    $testClientId = 'yadin-test-web-12345.apps.googleusercontent.com';
    putenv('GOOGLE_WEB_CLIENT_ID=' . $testClientId);
    $_ENV['GOOGLE_WEB_CLIENT_ID'] = $testClientId;

    $cfgOn = dispatch($router, 'GET', '/api/v1/auth/config');
    assertEquals(200, $cfgOn->status(), 'GET /auth/config returns 200 when enabled');
    assertEquals(true, $cfgOn->jsonBody()['googleEnabled'] ?? null, 'googleEnabled true when configured');
    assertEquals($testClientId, $cfgOn->jsonBody()['googleClientId'] ?? null, 'googleClientId matches env');

    // Malformed token via HTTP router fails with 401 INVALID_GOOGLE_TOKEN
    $badHttp = dispatch($router, 'POST', '/api/v1/auth/google', [
        'idToken' => 'not-a-valid-jwt-token-at-all',
        'deviceUuid' => Uuid::v4(),
        'platform' => 'web',
    ]);
    assertEquals(401, $badHttp->status(), 'Malformed Google token returns 401');
    assertEquals('INVALID_GOOGLE_TOKEN', $badHttp->jsonBody()['error']['code'] ?? null, 'Error code INVALID_GOOGLE_TOKEN');

    // 2. Generate ephemeral 2048-bit RSA keypair & build offline JWKS + signed OIDC JWTs
    $privKey = openssl_pkey_new([
        'private_key_bits' => 2048,
        'private_key_type' => OPENSSL_KEYTYPE_RSA,
    ]);
    assertTrue($privKey !== false, 'OpenSSL RSA key generation succeeds');
    $details = openssl_pkey_get_details($privKey);
    assertTrue(is_array($details) && isset($details['rsa']['n'], $details['rsa']['e']), 'RSA public details available');

    $b64u = static fn(string $bin): string => rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
    $kid = 'test-key-2026-12';
    $jwk = [
        'kid' => $kid,
        'kty' => 'RSA',
        'alg' => 'RS256',
        'use' => 'sig',
        'n' => $b64u($details['rsa']['n']),
        'e' => $b64u($details['rsa']['e']),
    ];

    $now = 1800000000;
    $jwksRefreshCount = 0;
    $jwksProvider = static function (bool $forceRefresh) use ($jwk, &$jwksRefreshCount): array {
        $jwksRefreshCount++;
        // First non-forced lookup returns a stale/other key so kid-miss refresh is also exercised!
        if (!$forceRefresh && $jwksRefreshCount === 1) {
            return ['keys' => [['kid' => 'old-key', 'kty' => 'RSA', 'n' => $jwk['n'], 'e' => $jwk['e']]]];
        }
        return ['keys' => [$jwk]];
    };

    $verifier = new GoogleIdTokenVerifier(
        jwksProvider: $jwksProvider,
        clock: static fn(): int => $now,
        allowedClientIdsOverride: [$testClientId]
    );

    $signJwt = static function (array $header, array $payload) use ($privKey, $b64u): string {
        $h = $b64u(json_encode($header, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
        $p = $b64u(json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
        $sig = '';
        openssl_sign($h . '.' . $p, $sig, $privKey, OPENSSL_ALGO_SHA256);
        return $h . '.' . $p . '.' . $b64u($sig);
    };

    $validPayload = [
        'iss' => 'https://accounts.google.com',
        'aud' => $testClientId,
        'sub' => 'g_sub_sara_1',
        'email' => 'Sara.Test@Gmail.com',
        'email_verified' => true,
        'name' => 'سارا تست',
        'iat' => $now - 30,
        'exp' => $now + 3600,
    ];
    $validToken = $signJwt(['alg' => 'RS256', 'typ' => 'JWT', 'kid' => $kid], $validPayload);

    // First verify exercises kid-miss refresh and normalizes email/name
    $claims = $verifier->verify($validToken);
    assertEquals(2, $jwksRefreshCount, 'Verifier refreshes JWKS once on kid miss');
    assertEquals('g_sub_sara_1', $claims['sub'], 'Claim sub preserved');
    assertEquals('sara.test@gmail.com', $claims['email'], 'Claim email normalized lowercase');
    assertEquals('سارا تست', $claims['name'], 'Claim name preserved');

    // Negative verifier checks: expired, wrong aud, unverified email, tampered signature, alg=none
    $invalidTokens = [
        'expired' => $signJwt(['alg' => 'RS256', 'kid' => $kid], array_merge($validPayload, ['exp' => $now - 120])),
        'wrong_aud' => $signJwt(['alg' => 'RS256', 'kid' => $kid], array_merge($validPayload, ['aud' => 'other-client.apps.googleusercontent.com'])),
        'unverified' => $signJwt(['alg' => 'RS256', 'kid' => $kid], array_merge($validPayload, ['email_verified' => false])),
        'wrong_iss' => $signJwt(['alg' => 'RS256', 'kid' => $kid], array_merge($validPayload, ['iss' => 'https://evil.example'])),
        'alg_none' => $signJwt(['alg' => 'none', 'kid' => $kid], $validPayload),
        'tampered_sig' => substr($validToken, 0, -4) . 'AAAA',
    ];
    foreach ($invalidTokens as $case => $badTok) {
        $rejected = false;
        try {
            $verifier->verify($badTok);
        } catch (ApiException $e) {
            $rejected = $e->errorCode === 'INVALID_GOOGLE_TOKEN' && $e->statusCode === 401;
        }
        assertTrue($rejected, "Verifier must reject {$case} token with 401 INVALID_GOOGLE_TOKEN");
    }

    // 3. AuthService::loginWithGoogle creates free member user with NULL password_hash
    $audit = new AuditLogger($pdo);
    $tokens = new TokenService($pdo, $audit);
    $authService = new AuthService($pdo, $tokens, $audit, null, $verifier);

    $devWeb = Uuid::v4();
    $signupRes = $authService->loginWithGoogle($validToken, $devWeb, 'Chrome (Linux)', 'web', '127.0.0.1', 'Asia/Tehran');
    assertEquals(true, $signupRes['isNewUser'] ?? null, 'First Google sign-in marks isNewUser=true');
    assertEquals('member', $signupRes['user']['role'] ?? null, 'New Google user has role=member');
    assertEquals('free', $signupRes['user']['subscription']['plan'] ?? null, 'New Google user gets free plan');
    assertEquals('FREE', $signupRes['user']['subscription']['status'] ?? null, 'New Google user gets FREE status');
    $saraId = (string) $signupRes['user']['id'];

    $saraRow = $pdo->query("SELECT password_hash, google_sub FROM users WHERE public_id = " . $pdo->quote($saraId))->fetch(PDO::FETCH_ASSOC);
    assertEquals(null, $saraRow['password_hash'] ?? null, 'Google-only account stores password_hash = NULL');
    assertEquals('g_sub_sara_1', $saraRow['google_sub'] ?? null, 'Google sub saved');

    // Password login on passwordless Google user must fail cleanly with 401
    $pwRejected = false;
    try {
        $authService->login('sara.test@gmail.com', 'anypassword', $devWeb, 'Chrome', 'web', '127.0.0.1');
    } catch (ApiException $e) {
        $pwRejected = $e->errorCode === 'INVALID_CREDENTIALS' && $e->statusCode === 401;
    }
    assertTrue($pwRejected, 'Passwordless Google user cannot log in with password endpoint');

    // 4. Returning Google login matches existing user and sets isNewUser=false
    $devAndroid = Uuid::v4();
    $returnRes = $authService->loginWithGoogle($validToken, $devAndroid, 'Pixel', 'android', '127.0.0.1', 'Asia/Tehran');
    assertEquals(false, $returnRes['isNewUser'] ?? null, 'Second Google sign-in marks isNewUser=false');
    assertEquals($saraId, $returnRes['user']['id'] ?? null, 'Same user profile returned');

    // 5. Existing admin-created email user links google_sub without duplicating account
    $existingPubId = Uuid::v4();
    $pdo->prepare(
        "INSERT INTO users (public_id, username, email, google_sub, password_hash, display_name, role, status, subscription_plan, subscription_started_at, subscription_expires_at, subscription_version, created_at, updated_at)
         VALUES (:pub, 'aliexisting', 'ali.existing@gmail.com', NULL, :pw, 'Ali Existing', 'member', 'active', '1y', '2026-01-01 00:00:00', '2030-01-01 00:00:00', 1, '2026-01-01 00:00:00', '2026-01-01 00:00:00')"
    )->execute([
        'pub' => $existingPubId,
        'pw' => AuthService::hashPassword('ExistingStrongPass!1'),
    ]);

    $linkToken = $signJwt(['alg' => 'RS256', 'kid' => $kid], array_merge($validPayload, [
        'sub' => 'g_sub_ali_1',
        'email' => 'ALI.EXISTING@gmail.com',
        'name' => 'Ali Google',
    ]));
    $linkRes = $authService->loginWithGoogle($linkToken, Uuid::v4(), 'Chrome', 'web', '127.0.0.1');
    assertEquals(false, $linkRes['isNewUser'] ?? null, 'Linked existing user returns isNewUser=false');
    assertEquals($existingPubId, $linkRes['user']['id'] ?? null, 'Existing account ID preserved');
    assertEquals('1y', $linkRes['user']['subscription']['plan'] ?? null, 'Existing subscription preserved after Google link');

    // 6. Conflicting google_sub for an already-linked email returns 409 GOOGLE_ACCOUNT_CONFLICT
    $conflictToken = $signJwt(['alg' => 'RS256', 'kid' => $kid], array_merge($validPayload, [
        'sub' => 'g_sub_other_999',
        'email' => 'ali.existing@gmail.com',
    ]));
    $conflictCaught = false;
    try {
        $authService->loginWithGoogle($conflictToken, Uuid::v4(), 'Chrome', 'web', '127.0.0.1');
    } catch (ApiException $e) {
        $conflictCaught = $e->errorCode === 'GOOGLE_ACCOUNT_CONFLICT' && $e->statusCode === 409;
    }
    assertTrue($conflictCaught, 'Different google_sub with already-linked email throws 409 GOOGLE_ACCOUNT_CONFLICT');

    // 7. Disabled user cannot log in via Google -> 403 ACCOUNT_DISABLED
    $pdo->prepare("UPDATE users SET status = 'disabled' WHERE public_id = :pub")->execute(['pub' => $saraId]);
    $disabledCaught = false;
    try {
        $authService->loginWithGoogle($validToken, $devWeb, 'Chrome', 'web', '127.0.0.1');
    } catch (ApiException $e) {
        $disabledCaught = $e->errorCode === 'ACCOUNT_DISABLED' && $e->statusCode === 403;
    }
    assertTrue($disabledCaught, 'Disabled Google account blocked with 403 ACCOUNT_DISABLED');

    // 8. Multi-endpoint JWKS fallback (HTML error skipped -> v1 X.509 PEM cert parsed -> stale cache served on total outage)
    assertEquals(null, GoogleIdTokenVerifier::parseGoogleCertsPayload('<html><body>403 Forbidden</body></html>'), 'HTML error page rejected by JWKS parser');

    $csr = openssl_csr_new(['commonName' => 'Yadin Test Cert'], $privKey);
    assertTrue($csr !== false, 'CSR creation succeeds for X.509 cert fallback test');
    $x509 = openssl_csr_sign($csr, null, $privKey, 1);
    assertTrue($x509 !== false, 'Self-signed X.509 cert creation succeeds');
    $pemCert = '';
    assertTrue(openssl_x509_export($x509, $pemCert) && $pemCert !== '', 'X.509 PEM export succeeds');

    $tmpJwksDir = sys_get_temp_dir() . '/yadin-jwks-test-' . bin2hex(random_bytes(4));
    $fallbackNow = $now;
    $simulateOutage = false;
    $fetcherCalls = [];
    $fallbackVerifier = new GoogleIdTokenVerifier(
        clock: static function () use (&$fallbackNow): int {
            return $fallbackNow;
        },
        allowedClientIdsOverride: [$testClientId],
        storagePath: $tmpJwksDir,
        urlFetcher: static function (string $url) use ($kid, $pemCert, &$simulateOutage, &$fetcherCalls): ?string {
            $fetcherCalls[] = $url;
            if ($simulateOutage) {
                return null;
            }
            if (str_contains($url, 'oauth2/v3/certs')) {
                return '<html>403 Forbidden</html>';
            }
            if (str_contains($url, 'oauth2.googleapis.com/certs')) {
                return null;
            }
            if (str_contains($url, 'oauth2/v1/certs')) {
                return json_encode([$kid => $pemCert], JSON_UNESCAPED_SLASHES);
            }
            return null;
        }
    );

    $fallbackClaims = $fallbackVerifier->verify($validToken);
    assertEquals('sara.test@gmail.com', $fallbackClaims['email'], 'Fallback X.509 v1 cert verifies Google ID token');
    assertEquals(3, count($fetcherCalls), 'Tried all 3 Google endpoints until valid cert payload found');
    assertTrue(is_file($tmpJwksDir . '/cache/google_jwks.json'), 'JWKS cache persisted to storage/cache/google_jwks.json');

    // Advance past TTL and simulate complete outbound outage -> stale cache still verifies matching kid
    $fallbackNow = $now + 7200;
    $simulateOutage = true;
    $freshTimePayload = array_merge($validPayload, ['iat' => $fallbackNow - 30, 'exp' => $fallbackNow + 3600]);
    $freshTimeToken = $signJwt(['alg' => 'RS256', 'typ' => 'JWT', 'kid' => $kid], $freshTimePayload);
    $staleClaims = $fallbackVerifier->verify($freshTimeToken);
    assertEquals('sara.test@gmail.com', $staleClaims['email'], 'Stale JWKS cache verifies token when live endpoints fail');

    // Unknown kid during total outage must throw 503 GOOGLE_AUTH_UNAVAILABLE
    $unknownKidTok = $signJwt(['alg' => 'RS256', 'kid' => 'brand-new-unknown-kid'], $freshTimePayload);
    $outage503 = false;
    try {
        $fallbackVerifier->verify($unknownKidTok);
    } catch (ApiException $e) {
        $outage503 = $e->errorCode === 'GOOGLE_AUTH_UNAVAILABLE' && $e->statusCode === 503;
    }
    assertTrue($outage503, 'Total outage on uncached kid throws 503 GOOGLE_AUTH_UNAVAILABLE');

    @unlink($tmpJwksDir . '/cache/google_jwks.json');
    @rmdir($tmpJwksDir . '/cache');
    @rmdir($tmpJwksDir);

    putenv('GOOGLE_WEB_CLIENT_ID');
    unset($_ENV['GOOGLE_WEB_CLIENT_ID'], $_SERVER['GOOGLE_WEB_CLIENT_ID']);
});

// -----------------------------------------------------------------------------
// 13. Read-only Admin Storage Diagnostics endpoint, metrics & PII/content safety
// -----------------------------------------------------------------------------
test('Admin storage diagnostics: RBAC (401/403), accurate bloat metrics, and zero PII/content leak', function (): void {
    $db = TestDatabase::createPdo();
    $bootstrapToken = str_repeat('d9e8f7a6', 8);
    putenv('ADMIN_BOOTSTRAP_TOKEN=' . $bootstrapToken);
    $_ENV['ADMIN_BOOTSTRAP_TOKEN'] = $bootstrapToken;
    $router = App::createRouter(static fn(): PDO => $db, ['https://yadin.manico.es']);

    // Unauthenticated request -> 401
    $unauth = dispatch($router, 'GET', '/api/v1/admin/diagnostics/storage');
    assertEquals(401, $unauth->status(), 'Unauthenticated storage diagnostics rejected with 401');

    // Bootstrap admin & create member
    $boot = dispatch($router, 'POST', '/api/v1/admin/bootstrap', [
        'username' => 'diagadmin',
        'email' => 'diagadmin@yadin.test',
        'displayName' => 'SecretAdminName',
        'password' => 'StrongAdminPass!2026',
    ], ['X-Bootstrap-Token' => $bootstrapToken]);
    assertEquals(201, $boot->status(), 'Bootstrap admin succeeds');

    $adminDevUuid = Uuid::v4();
    $adminLogin = dispatch($router, 'POST', '/api/v1/auth/login', [
        'username' => 'diagadmin',
        'password' => 'StrongAdminPass!2026',
        'deviceUuid' => $adminDevUuid,
        'deviceName' => 'SecretAdminPhoneName',
        'platform' => 'web',
    ])->jsonBody();
    $adminHeaders = ['Authorization' => 'Bearer ' . $adminLogin['accessToken']];

    $createMember = dispatch($router, 'POST', '/api/v1/admin/users', [
        'username' => 'diagmember',
        'email' => 'diagmember@yadin.test',
        'displayName' => 'SecretMemberName',
        'password' => 'MemberPass!2026',
    ], $adminHeaders);
    assertEquals(201, $createMember->status(), 'Create member succeeds');

    $memberDevUuid = Uuid::v4();
    $memberLogin = dispatch($router, 'POST', '/api/v1/auth/login', [
        'username' => 'diagmember',
        'password' => 'MemberPass!2026',
        'deviceUuid' => $memberDevUuid,
        'deviceName' => 'SecretMemberPixel9',
        'platform' => 'android',
    ])->jsonBody();
    $memberHeaders = ['Authorization' => 'Bearer ' . $memberLogin['accessToken']];

    // Non-admin member -> 403
    $forbidden = dispatch($router, 'GET', '/api/v1/admin/diagnostics/storage', null, $memberHeaders);
    assertEquals(403, $forbidden->status(), 'Member blocked from admin storage diagnostics with 403');

    // Seed diagnostic test rows (vocabulary, states, sessions, history, sync logs, expired token)
    $memberRowId = (int) $db->query("SELECT id FROM users WHERE username = 'diagmember'")->fetchColumn();
    $memberDevRowId = (int) $db->query("SELECT id FROM devices WHERE user_id = {$memberRowId}")->fetchColumn();
    $c1Pub = Uuid::v4();
    $c2Pub = Uuid::v4();
    $db->prepare("INSERT INTO concepts (public_id, status, active) VALUES (?, 'published', 1), (?, 'published', 1)")
        ->execute([$c1Pub, $c2Pub]);
    $c1Id = (int) $db->query("SELECT id FROM concepts WHERE public_id = '{$c1Pub}'")->fetchColumn();
    $c2Id = (int) $db->query("SELECT id FROM concepts WHERE public_id = '{$c2Pub}'")->fetchColumn();

    $db->prepare("INSERT INTO contents (public_id, concept_id, language_code, content_type, content_text, canonical_key, translation_index) VALUES (?, ?, 'es', 'source', 'SECRET_CONCEPT_TEXT_991', 'secret_concept_text_991', 0)")
        ->execute([Uuid::v4(), $c1Id]);

    // 1 untouched learning state + 1 practiced learning state
    $db->prepare("INSERT INTO user_learning_states (public_id, user_id, concept_id, concept_public_id, direction, stage, last_reviewed_day, sm2_repetitions, fsrs_reps, fsrs_lapses)
                  VALUES (?, ?, ?, ?, 'NORMAL', 'DAILY', NULL, 0, 0, 0),
                         (?, ?, ?, ?, 'REVERSE', 'WEEKLY', '2026-12-10', 2, 2, 0)")
        ->execute([Uuid::v4(), $memberRowId, $c1Id, $c1Pub, Uuid::v4(), $memberRowId, $c2Id, $c2Pub]);

    // 1 zero-streak difficulty state + 1 active difficulty state
    $db->prepare("INSERT INTO user_difficulty_states (public_id, user_id, concept_id, concept_public_id, direction, consecutive_correct, consecutive_wrong)
                  VALUES (?, ?, ?, ?, 'NORMAL', 0, 0),
                         (?, ?, ?, ?, 'REVERSE', 3, 0)")
        ->execute([Uuid::v4(), $memberRowId, $c1Id, $c1Pub, Uuid::v4(), $memberRowId, $c2Id, $c2Pub]);

    // 1 completed session + 1 item + 1 review history with options_json
    $sessPub = Uuid::v4();
    $db->prepare("INSERT INTO user_review_sessions (public_id, user_id, started_at, ended_at, review_type, mode, direction, status, current_position, total_items)
                  VALUES (?, ?, 1700000000, 1700000100, 'FLASHCARD', 'NORMAL', 'NORMAL', 'COMPLETED', 1, 1)")
        ->execute([$sessPub, $memberRowId]);
    $sessId = (int) $db->query("SELECT id FROM user_review_sessions WHERE public_id = '{$sessPub}'")->fetchColumn();

    $db->prepare("INSERT INTO user_review_session_items (public_id, user_id, session_id, session_public_id, position, concept_id, concept_public_id, direction, state)
                  VALUES (?, ?, ?, ?, 0, ?, ?, 'NORMAL', 'ANSWERED')")
        ->execute([Uuid::v4(), $memberRowId, $sessId, $sessPub, $c1Id, $c1Pub]);

    $db->prepare("INSERT INTO user_review_history (public_id, user_id, session_id, session_public_id, review_attempt_id, concept_id, concept_public_id, direction, reviewed_at, reviewed_day, is_correct, review_type, mode, stage_before, options_json)
                  VALUES (?, ?, ?, ?, ?, ?, ?, 'NORMAL', 1700000050, '2026-12-14', 1, 'QUIZ', 'QUIZ', 'DAILY', '[\"SECRET_OPT_A\",\"SECRET_OPT_B\"]')")
        ->execute([Uuid::v4(), $memberRowId, $sessId, $sessPub, Uuid::v4(), $c2Id, $c2Pub]);

    // Duplicate sync_change_log versions for same entity_id + sync_operations
    $db->prepare("INSERT INTO sync_operations (user_id, device_id, operation_id, entity_type, entity_id, operation, status, result_json)
                  VALUES (?, ?, ?, 'review_session', ?, 'upsert', 'applied', '{\"ok\":true}')")
        ->execute([$memberRowId, $memberDevRowId, Uuid::v4(), $sessPub]);

    $db->prepare("INSERT INTO sync_change_log (user_id, entity_type, entity_id, operation, payload_json, version)
                  VALUES (?, 'review_session', ?, 'upsert', '{\"pos\":0}', 1),
                         (?, 'review_session', ?, 'upsert', '{\"pos\":1}', 2)")
        ->execute([$memberRowId, $sessPub, $memberRowId, $sessPub]);

    // Vocabulary revision + change with payload_json
    $db->prepare("INSERT INTO vocabulary_revisions (revision_number, concept_count) VALUES (1, 2)")->execute();
    $revId = (int) $db->query('SELECT MAX(id) FROM vocabulary_revisions')->fetchColumn();
    $db->prepare("INSERT INTO vocabulary_changes (revision_id, concept_id, concept_public_id, operation, payload_json)
                  VALUES (?, ?, ?, 'upsert', '{\"secret\":\"SECRET_VOCAB_PAYLOAD\"}')")
        ->execute([$revId, $c1Id, $c1Pub]);

    // Expired access token
    $db->prepare("INSERT INTO access_tokens (user_id, device_id, token_hash, expires_at)
                  VALUES (?, ?, ?, '2020-01-01 00:00:00')")
        ->execute([$memberRowId, $memberDevRowId, hash('sha256', 'expired-test-token')]);

    $res = dispatch($router, 'GET', '/api/v1/admin/diagnostics/storage', null, $adminHeaders);
    assertEquals(200, $res->status(), 'Admin storage diagnostics returns 200');
    $body = $res->jsonBody();
    $rawJson = $res->body();

    assertEquals(true, $body['readOnly'] ?? null, 'Response declares readOnly=true');
    assertEquals('sqlite', $body['databaseEngine'] ?? null, 'SQLite engine reported in test environment');
    assertEquals(2, $body['accountCounts']['totalUsers'] ?? null, 'Total users count accurate');
    assertEquals(2, $body['accountCounts']['totalDevices'] ?? null, 'Total devices count accurate');
    assertEquals(2, $body['stateBloat']['learningStates']['totalRows'] ?? null, 'Learning states total accurate');
    assertEquals(1, $body['stateBloat']['learningStates']['untouchedRows'] ?? null, 'Learning states untouched count accurate');
    assertEquals(2, $body['stateBloat']['difficultyStates']['totalRows'] ?? null, 'Difficulty states total accurate');
    assertEquals(1, $body['stateBloat']['difficultyStates']['zeroStreakRows'] ?? null, 'Difficulty states zero-streak count accurate');
    assertEquals(1, $body['stateBloat']['reviewHistory']['rowsWithOptions'] ?? null, 'Review history rowsWithOptions accurate');
    assertEquals(1, $body['stateBloat']['vocabularyChanges']['rowsWithPayload'] ?? null, 'Vocabulary changes rowsWithPayload accurate');
    assertTrue(($body['operationalTables']['accessTokens']['expiredOrRevoked'] ?? 0) >= 1, 'Expired access token counted');
    assertTrue(($body['aggregateCheck']['available'] ?? false) === true, 'Aggregate check available');
    assertTrue(array_key_exists('reviewedDifference', $body['aggregateCheck'] ?? []), 'Aggregate check reports reviewedDifference');
    assertTrue(array_key_exists('attemptRows', $body['aggregateCheck'] ?? []), 'Aggregate check reports attemptRows');

    $changeRows = $body['syncChangeLogBreakdown'] ?? [];
    assertEquals(1, count($changeRows), 'One grouped sync_change_log entry');
    assertEquals(2, $changeRows[0]['totalRows'] ?? null, '2 change_log versions counted');
    assertEquals(1, $changeRows[0]['distinctEntities'] ?? null, '1 distinct entity counted');

    // Privacy & content isolation assertions: zero PII, zero UUIDs, zero raw content
    foreach ([
        'diagadmin',
        'diagmember',
        'SecretAdminName',
        'SecretMemberName',
        'SecretAdminPhoneName',
        'SecretMemberPixel9',
        $adminDevUuid,
        $memberDevUuid,
        'SECRET_CONCEPT_TEXT_991',
        'SECRET_OPT_A',
        'SECRET_VOCAB_PAYLOAD',
    ] as $forbidden) {
        assertTrue(!str_contains($rawJson, $forbidden), "Diagnostics JSON must never leak '{$forbidden}'");
    }
});

// -----------------------------------------------------------------------------
// 14. Database Maintenance Service & Admin Storage Optimization (Non-destructive)
// -----------------------------------------------------------------------------
test('Database maintenance: RBAC (401/403), safe pruning of dead logs/tokens, preserving 100% of vocabulary and active sessions', function (): void {
    $db = TestDatabase::createPdo();
    $bootstrapToken = str_repeat('b2a4c6e8', 8);
    putenv('ADMIN_BOOTSTRAP_TOKEN=' . $bootstrapToken);
    $_ENV['ADMIN_BOOTSTRAP_TOKEN'] = $bootstrapToken;
    $router = App::createRouter(static fn(): PDO => $db, ['https://yadin.manico.es']);

    // 1. Unauthenticated -> 401
    $unauth = dispatch($router, 'POST', '/api/v1/admin/maintenance/optimize-storage', ['retentionDays' => 30]);
    assertEquals(401, $unauth->status(), 'Unauthenticated optimize-storage rejected with 401');

    // Bootstrap admin & member
    $boot = dispatch($router, 'POST', '/api/v1/admin/bootstrap', [
        'username' => 'maintadmin',
        'email' => 'maintadmin@yadin.test',
        'displayName' => 'Maint Admin',
        'password' => 'StrongAdminPass!2026',
    ], ['X-Bootstrap-Token' => $bootstrapToken]);
    assertEquals(201, $boot->status(), 'Bootstrap admin succeeds');

    $adminLogin = dispatch($router, 'POST', '/api/v1/auth/login', [
        'username' => 'maintadmin',
        'password' => 'StrongAdminPass!2026',
        'deviceUuid' => Uuid::v4(),
        'platform' => 'web',
    ])->jsonBody();
    $adminHeaders = ['Authorization' => 'Bearer ' . $adminLogin['accessToken']];

    $createMember = dispatch($router, 'POST', '/api/v1/admin/users', [
        'username' => 'maintmember',
        'email' => 'maintmember@yadin.test',
        'displayName' => 'Maint Member',
        'password' => 'MemberPass!2026',
    ], $adminHeaders);
    assertEquals(201, $createMember->status(), 'Create member succeeds');

    $memberLogin = dispatch($router, 'POST', '/api/v1/auth/login', [
        'username' => 'maintmember',
        'password' => 'MemberPass!2026',
        'deviceUuid' => Uuid::v4(),
        'platform' => 'android',
    ])->jsonBody();
    $memberHeaders = ['Authorization' => 'Bearer ' . $memberLogin['accessToken']];

    // 2. Member -> 403
    $forbidden = dispatch($router, 'POST', '/api/v1/admin/maintenance/optimize-storage', ['retentionDays' => 30], $memberHeaders);
    assertEquals(403, $forbidden->status(), 'Member forbidden from optimize-storage with 403');

    // 3. Seed test data
    $memberId = (int) $db->query("SELECT id FROM users WHERE username = 'maintmember'")->fetchColumn();
    $devId = (int) $db->query("SELECT id FROM devices WHERE user_id = {$memberId}")->fetchColumn();

    // Expired token (past) + Active token (future)
    $db->prepare("INSERT INTO access_tokens (user_id, device_id, token_hash, expires_at)
                  VALUES (?, ?, ?, '2020-01-01 00:00:00'),
                         (?, ?, ?, '2030-01-01 00:00:00')")
        ->execute([$memberId, $devId, hash('sha256', 'old-tok'), $memberId, $devId, hash('sha256', 'active-tok')]);

    $db->prepare("INSERT INTO refresh_tokens (user_id, device_id, family_id, token_hash, expires_at)
                  VALUES (?, ?, 'fam1', ?, '2020-01-01 00:00:00'),
                         (?, ?, 'fam2', ?, '2030-01-01 00:00:00')")
        ->execute([$memberId, $devId, hash('sha256', 'old-ref'), $memberId, $devId, hash('sha256', 'active-ref')]);

    // Old sync_operation (40 days ago) + Recent sync_operation (1 day ago)
    $db->prepare("INSERT INTO sync_operations (user_id, device_id, operation_id, entity_type, entity_id, operation, status, result_json, created_at)
                  VALUES (?, ?, ?, 'setting', '1', 'upsert', 'applied', '{}', datetime('now', '-40 days')),
                         (?, ?, ?, 'setting', '2', 'upsert', 'applied', '{}', datetime('now', '-1 day'))")
        ->execute([$memberId, $devId, Uuid::v4(), $memberId, $devId, Uuid::v4()]);

    // sync_change_log: 3 versions for entity 'E1' (v1 and v2 old, v3 recent), plus review_history which must NEVER be deleted
    $db->prepare("INSERT INTO sync_change_log (user_id, entity_type, entity_id, operation, payload_json, version, created_at)
                  VALUES (?, 'learning_state', 'E1', 'upsert', '{\"v\":1}', 1, datetime('now', '-45 days')),
                         (?, 'learning_state', 'E1', 'upsert', '{\"v\":2}', 2, datetime('now', '-35 days')),
                         (?, 'learning_state', 'E1', 'upsert', '{\"v\":3}', 3, datetime('now', '-2 days')),
                         (?, 'review_history', 'H1', 'append', '{\"score\":1}', 1, datetime('now', '-50 days'))")
        ->execute([$memberId, $memberId, $memberId, $memberId]);

    // Review session: old COMPLETED session (40 days ago) with items + recent ACTIVE session (1 day ago) with items
    $cPub = Uuid::v4();
    $db->prepare("INSERT INTO concepts (public_id, status, active) VALUES (?, 'published', 1)")->execute([$cPub]);
    $cId = (int) $db->query("SELECT id FROM concepts WHERE public_id = '{$cPub}'")->fetchColumn();

    $oldSessPub = Uuid::v4();
    $db->prepare("INSERT INTO user_review_sessions (public_id, user_id, started_at, ended_at, review_type, mode, direction, status, current_position, total_items, created_at)
                  VALUES (?, ?, 1600000000, 1600000100, 'FLASHCARD', 'NORMAL', 'NORMAL', 'COMPLETED', 1, 1, datetime('now', '-40 days'))")
        ->execute([$oldSessPub, $memberId]);
    $oldSessId = (int) $db->query("SELECT id FROM user_review_sessions WHERE public_id = '{$oldSessPub}'")->fetchColumn();

    $db->prepare("INSERT INTO user_review_session_items (public_id, user_id, session_id, session_public_id, position, concept_id, concept_public_id, direction, state, created_at)
                  VALUES (?, ?, ?, ?, 0, ?, ?, 'NORMAL', 'ANSWERED', datetime('now', '-40 days'))")
        ->execute([Uuid::v4(), $memberId, $oldSessId, $oldSessPub, $cId, $cPub]);

    $activeSessPub = Uuid::v4();
    $db->prepare("INSERT INTO user_review_sessions (public_id, user_id, started_at, ended_at, review_type, mode, direction, status, current_position, total_items, created_at)
                  VALUES (?, ?, 1700000000, NULL, 'FLASHCARD', 'NORMAL', 'NORMAL', 'ACTIVE', 0, 1, datetime('now', '-1 day'))")
        ->execute([$activeSessPub, $memberId]);
    $activeSessId = (int) $db->query("SELECT id FROM user_review_sessions WHERE public_id = '{$activeSessPub}'")->fetchColumn();

    $db->prepare("INSERT INTO user_review_session_items (public_id, user_id, session_id, session_public_id, position, concept_id, concept_public_id, direction, state, created_at)
                  VALUES (?, ?, ?, ?, 0, ?, ?, 'NORMAL', 'PENDING', datetime('now', '-1 day'))")
        ->execute([Uuid::v4(), $memberId, $activeSessId, $activeSessPub, $cId, $cPub]);

    // Vocabulary changes: old change with payload + recent change with payload
    $db->prepare("INSERT INTO vocabulary_revisions (revision_number, concept_count) VALUES (10, 1), (11, 1)")->execute();
    $rev10Id = (int) $db->query('SELECT id FROM vocabulary_revisions WHERE revision_number = 10')->fetchColumn();
    $rev11Id = (int) $db->query('SELECT id FROM vocabulary_revisions WHERE revision_number = 11')->fetchColumn();
    $db->prepare("INSERT INTO vocabulary_changes (revision_id, concept_id, concept_public_id, operation, payload_json, created_at)
                  VALUES (?, ?, ?, 'upsert', '{\"full_concept\":1}', datetime('now', '-45 days')),
                         (?, ?, ?, 'upsert', '{\"full_concept\":2}', datetime('now', '-2 days'))")
        ->execute([$rev10Id, $cId, $cPub, $rev11Id, $cId, $cPub]);

    // 4. Execute optimization as admin
    $opt = dispatch($router, 'POST', '/api/v1/admin/maintenance/optimize-storage', ['retentionDays' => 30], $adminHeaders);
    assertEquals(200, $opt->status(), 'Optimize storage returned 200');
    $res = $opt->jsonBody();

    assertEquals(1, $res['tokens']['accessTokensDeleted'] ?? null, '1 expired access token deleted');
    assertEquals(1, $res['tokens']['refreshTokensDeleted'] ?? null, '1 expired refresh token deleted');
    assertEquals(1, $res['syncLogs']['syncOperationsDeleted'] ?? null, '1 old sync_operation deleted');
    assertEquals(1, $res['syncLogs']['operationResultJsonCleared'] ?? null, '1 applied result_json cleared');
    assertEquals(2, $res['syncLogs']['intermediateChangeLogsDeleted'] ?? null, '2 intermediate change_log versions deleted');
    assertEquals(1, $res['reviewSessions']['completedSessionItemsDeleted'] ?? null, '1 item from old completed session deleted');
    assertEquals(2, $res['vocabulary']['payloadJsonCleared'] ?? null, '2 old payload_json cleared in vocabulary_changes');

    // 5. Verify integrity of preserved active data
    // Active token still in DB
    $activeTokCount = (int) $db->query("SELECT COUNT(*) FROM access_tokens WHERE expires_at > datetime('now')")->fetchColumn();
    assertTrue($activeTokCount >= 1, 'Active access token preserved');

    // Recent sync_operation preserved with NULL result_json
    $recentOpCount = (int) $db->query("SELECT COUNT(*) FROM sync_operations WHERE created_at > datetime('now', '-2 days')")->fetchColumn();
    assertEquals(1, $recentOpCount, 'Recent sync_operation preserved');
    $remainingResultJson = $db->query("SELECT result_json FROM sync_operations WHERE status = 'applied' LIMIT 1")->fetchColumn();
    assertEquals(null, $remainingResultJson, 'Applied sync_operations result_json cleared to NULL');

    // latest seq for E1 preserved and review_history preserved
    $remainingChanges = $db->query("SELECT entity_type, version FROM sync_change_log ORDER BY seq ASC")->fetchAll();
    assertEquals(2, count($remainingChanges), 'Exactly latest version of E1 and review_history remain');
    assertEquals('learning_state', $remainingChanges[0]['entity_type'], 'Remaining first change is learning_state');
    assertEquals(3, (int) $remainingChanges[0]['version'], 'Latest version 3 of E1 preserved');
    assertEquals('review_history', $remainingChanges[1]['entity_type'], 'review_history preserved');

    // Active session item preserved
    $activeItemCount = (int) $db->query("SELECT COUNT(*) FROM user_review_session_items WHERE session_id = {$activeSessId}")->fetchColumn();
    assertEquals(1, $activeItemCount, 'Active review session item strictly preserved');

    // Old completed session item deleted, but session header preserved
    $oldItemCount = (int) $db->query("SELECT COUNT(*) FROM user_review_session_items WHERE session_id = {$oldSessId}")->fetchColumn();
    assertEquals(0, $oldItemCount, 'Old completed session item safely deleted');
    $oldSessionHeaderExists = (bool) $db->query("SELECT COUNT(*) FROM user_review_sessions WHERE id = {$oldSessId}")->fetchColumn();
    assertTrue($oldSessionHeaderExists, 'Old review session header strictly preserved for user stats');

    // Idempotent: running again deletes 0
    $opt2 = dispatch($router, 'POST', '/api/v1/admin/maintenance/optimize-storage', ['retentionDays' => 30], $adminHeaders)->jsonBody();
    assertEquals(0, $opt2['tokens']['accessTokensDeleted'] ?? null, 'Idempotent run deletes 0 access tokens');
    assertEquals(0, $opt2['syncLogs']['syncOperationsDeleted'] ?? null, 'Idempotent run deletes 0 sync operations');
    assertEquals(0, $opt2['syncLogs']['operationResultJsonCleared'] ?? null, 'Idempotent run clears 0 result_json');
    assertEquals(0, $opt2['syncLogs']['intermediateChangeLogsDeleted'] ?? null, 'Idempotent run deletes 0 intermediate change logs');
    assertEquals(0, $opt2['reviewSessions']['completedSessionItemsDeleted'] ?? null, 'Idempotent run deletes 0 completed session items');

    // 6. Verify immediate (0-day) root-cause cleanup:
    // - 1-day-old intermediate change log deleted
    // - 3-day-old sync_operation deleted (>48h)
    // - Same-day COMPLETED session items + their change logs deleted immediately
    // - Untouched default learning_state and difficulty_state deleted while practiced states remain
    $db->prepare("INSERT INTO sync_operations (user_id, device_id, operation_id, entity_type, entity_id, operation, status, result_json, created_at)
                  VALUES (?, ?, ?, 'learning_state', 'op3d', 'upsert', 'applied', NULL, datetime('now', '-3 days'))")
        ->execute([$memberId, $devId, Uuid::v4()]);

    $db->prepare("INSERT INTO sync_change_log (user_id, entity_type, entity_id, operation, payload_json, version, created_at)
                  VALUES (?, 'user_setting', 'S1', 'upsert', '{\"v\":1}', 1, datetime('now', '-1 day')),
                         (?, 'user_setting', 'S1', 'upsert', '{\"v\":2}', 2, datetime('now'))")
        ->execute([$memberId, $memberId]);

    $freshDoneSessPub = Uuid::v4();
    $db->prepare("INSERT INTO user_review_sessions (public_id, user_id, started_at, ended_at, review_type, mode, direction, status, current_position, total_items, created_at)
                  VALUES (?, ?, 1700001000, 1700001100, 'FLASHCARD', 'NORMAL', 'NORMAL', 'COMPLETED', 1, 1, datetime('now'))")
        ->execute([$freshDoneSessPub, $memberId]);
    $freshDoneSessId = (int) $db->query("SELECT id FROM user_review_sessions WHERE public_id = '{$freshDoneSessPub}'")->fetchColumn();
    $freshDoneItemPub = Uuid::v4();
    $db->prepare("INSERT INTO user_review_session_items (public_id, user_id, session_id, session_public_id, position, concept_id, concept_public_id, direction, state, created_at)
                  VALUES (?, ?, ?, ?, 0, ?, ?, 'NORMAL', 'ANSWERED', datetime('now'))")
        ->execute([$freshDoneItemPub, $memberId, $freshDoneSessId, $freshDoneSessPub, $cId, $cPub]);
    $db->prepare("INSERT INTO sync_change_log (user_id, entity_type, entity_id, operation, payload_json, version, created_at)
                  VALUES (?, 'review_session_item', ?, 'upsert', '{}', 1, datetime('now'))")
        ->execute([$memberId, $freshDoneItemPub]);

    $untouchedLsPub = Uuid::v4();
    $untouchedDsPub = Uuid::v4();
    $practicedLsPub = Uuid::v4();
    $practicedDsPub = Uuid::v4();
    $db->prepare("INSERT INTO user_learning_states (public_id, user_id, concept_id, concept_public_id, direction, stage, last_reviewed_day, sm2_repetitions, fsrs_reps, fsrs_lapses)
                  VALUES (?, ?, ?, ?, 'NORMAL', 'DAILY', NULL, 0, 0, 0),
                         (?, ?, ?, ?, 'REVERSE', 'WEEKLY', '2026-12-01', 1, 1, 0)")
        ->execute([$untouchedLsPub, $memberId, $cId, $cPub, $practicedLsPub, $memberId, $cId, $cPub]);
    $db->prepare("INSERT INTO user_difficulty_states (public_id, user_id, concept_id, concept_public_id, direction, current_difficulty, consecutive_correct, consecutive_wrong, has_reached_very_hard)
                  VALUES (?, ?, ?, ?, 'NORMAL', 'EASY', 0, 0, 0),
                         (?, ?, ?, ?, 'REVERSE', 'EASY', 0, 0, 0)")
        ->execute([$untouchedDsPub, $memberId, $cId, $cPub, $practicedDsPub, $memberId, $cId, $cPub]);

    $opt3 = dispatch($router, 'POST', '/api/v1/admin/maintenance/optimize-storage', ['retentionDays' => 30], $adminHeaders)->jsonBody();
    assertEquals(1, $opt3['syncLogs']['syncOperationsDeleted'] ?? null, '3-day-old sync_operation deleted immediately under 48h TTL');
    assertEquals(1, $opt3['syncLogs']['intermediateChangeLogsDeleted'] ?? null, '1-day-old intermediate change_log deleted immediately');
    assertEquals(1, $opt3['syncLogs']['finishedSessionChangeLogsDeleted'] ?? null, 'Finished session item change_log deleted immediately');
    assertEquals(1, $opt3['reviewSessions']['completedSessionItemsDeleted'] ?? null, 'Same-day completed session item purged immediately');
    assertEquals(1, $opt3['stateBloatCleaned']['untouchedLearningStatesDeleted'] ?? null, 'Untouched default learning_state removed');
    assertEquals(1, $opt3['stateBloatCleaned']['untouchedDifficultyStatesDeleted'] ?? null, 'Untouched orphan default difficulty_state removed');

    $practicedLsRemaining = (int) $db->query("SELECT COUNT(*) FROM user_learning_states WHERE public_id = '{$practicedLsPub}'")->fetchColumn();
    $practicedDsRemaining = (int) $db->query("SELECT COUNT(*) FROM user_difficulty_states WHERE public_id = '{$practicedDsPub}'")->fetchColumn();
    assertEquals(1, $practicedLsRemaining, 'Practiced learning_state preserved');
    assertEquals(1, $practicedDsRemaining, 'Difficulty_state paired with practiced learning_state preserved');
});

test('Storage retention: attempts, audit logs, admin requests and rate limits pruned by age, recent rows kept', function (): void {
    $db = TestDatabase::createPdo();
    $db->exec("INSERT INTO users (public_id, username, display_name) VALUES ('" . Uuid::v4() . "', 'retuser', 'Ret User')");
    $uid = (int) $db->lastInsertId();
    $old = date('Y-m-d H:i:s', time() - 200 * 86400);
    $new = date('Y-m-d H:i:s', time() - 5 * 86400);
    foreach ([[Uuid::v4(), $old], [Uuid::v4(), $new]] as [$aid, $at]) {
        $db->prepare('INSERT INTO user_review_attempts (user_id, attempt_id, reviewed_at, created_at) VALUES (?, ?, 1, ?)')->execute([$uid, $aid, $at]);
        $db->prepare("INSERT INTO audit_logs (event_type, created_at) VALUES ('x', ?)")->execute([$at]);
        $db->prepare('INSERT INTO subscription_admin_requests (target_user_id, request_id, request_hash, response_json, created_at) VALUES (?, ?, ?, ?, ?)')
            ->execute([$uid, Uuid::v4(), 'h', '{}', $at]);
        $db->prepare('INSERT INTO rate_limits (rate_key, attempts, window_started_at) VALUES (?, 1, ?)')->execute([bin2hex(random_bytes(8)), $at === $old ? $old : date('Y-m-d H:i:s', time() - 3600)]);
    }
    $service = new \Yadin\Services\DatabaseMaintenanceService($db);
    foreach (['attempts' => 'user_review_attempts', 'audit' => 'audit_logs', 'adminRequests' => 'subscription_admin_requests', 'rateLimits' => 'rate_limits'] as $step => $table) {
        $result = $service->runBatch($step, 0);
        assertEquals(1, $result['affected'], "Step {$step} removed exactly the old row");
        assertTrue($result['done'], "Step {$step} finished in one batch");
        assertEquals(1, (int) $db->query("SELECT COUNT(*) FROM {$table}")->fetchColumn(), "Step {$step} kept the recent row");
    }
});

test('Priority stage: migration 019, publish validation/auto-classification, snapshot/changes, update preservation, and personal NULL', function (): void {
    $m019 = file_get_contents(YADIN_ROOT . '/database/migrations/019_priority_stage_column.sql');
    assertTrue(is_string($m019) && str_contains($m019, 'ADD COLUMN IF NOT EXISTS priority_stage TINYINT UNSIGNED NULL'), '019 must add priority_stage column');
    assertTrue(str_contains($m019, 'idx_concepts_priority_stage'), '019 must index priority_stage');
    assertTrue(str_contains($m019, 'owner_user_id IS NULL AND priority_stage IS NULL'), '019 must only backfill global concepts');

    $db = TestDatabase::createPdo();
    $bootstrapToken = str_repeat('e3f4a5b6', 8);
    putenv('ADMIN_BOOTSTRAP_TOKEN=' . $bootstrapToken);
    $_ENV['ADMIN_BOOTSTRAP_TOKEN'] = $bootstrapToken;
    $router = App::createRouter(static fn(): PDO => $db, ['https://yadin.manico.es']);

    $boot = dispatch($router, 'POST', '/api/v1/admin/bootstrap', [
        'username' => 'stage_admin',
        'email' => 'stage_admin@yadin.test',
        'displayName' => 'Stage Admin',
        'password' => 'StageAdminPass!2026',
    ], ['X-Bootstrap-Token' => $bootstrapToken]);
    assertEquals(201, $boot->status(), 'Admin bootstrap succeeds for priority stage test');

    $adminLogin = dispatch($router, 'POST', '/api/v1/auth/login', [
        'email' => 'stage_admin@yadin.test',
        'password' => 'StageAdminPass!2026',
        'deviceUuid' => Uuid::v4(),
        'deviceName' => 'Stage Admin Web',
        'platform' => 'web',
    ]);
    assertEquals(200, $adminLogin->status(), 'Stage admin login succeeds');
    $adminHeaders = ['Authorization' => 'Bearer ' . $adminLogin->jsonBody()['accessToken']];

    $createMember = dispatch($router, 'POST', '/api/v1/admin/users', [
        'username' => 'stage_member',
        'email' => 'stage_member@yadin.test',
        'displayName' => 'Stage Member',
        'password' => 'StageMemberPass!2026',
        'role' => 'member',
    ], $adminHeaders);
    assertEquals(201, $createMember->status(), 'Stage member account created');

    $memberLogin = dispatch($router, 'POST', '/api/v1/auth/login', [
        'email' => 'stage_member@yadin.test',
        'password' => 'StageMemberPass!2026',
        'deviceUuid' => Uuid::v4(),
        'deviceName' => 'Stage Member Web',
        'platform' => 'web',
    ]);
    assertEquals(200, $memberLogin->status(), 'Stage member login succeeds');
    $memberHeaders = ['Authorization' => 'Bearer ' . $memberLogin->jsonBody()['accessToken']];

    // Out-of-range, non-integer, and boolean priorityStage values must fail validation
    foreach ([21, 0, 1.5, true] as $invalidStage) {
        $badResp = dispatch($router, 'POST', '/api/v1/admin/vocabulary/publish', [
            'upserts' => [[
                'id' => Uuid::v4(),
                'entryType' => 'WORD',
                'defaultDifficulty' => 'EASY',
                'priorityStage' => $invalidStage,
                'contents' => [
                    ['languageCode' => 'es', 'text' => 'prueba'],
                    ['languageCode' => 'fa', 'text' => 'آزمایش'],
                ],
            ]],
        ], $adminHeaders);
        assertEquals(422, $badResp->status(), 'Invalid priorityStage must be rejected with 422');
    }

    // Publish one concept with explicit stage and one without (auto-classified)
    $explicitId = Uuid::v4();
    $autoId = Uuid::v4();
    $pubResp = dispatch($router, 'POST', '/api/v1/admin/vocabulary/publish', [
        'upserts' => [
            [
                'id' => $explicitId,
                'entryType' => 'WORD',
                'defaultDifficulty' => 'MEDIUM',
                'priorityStage' => 7,
                'contents' => [
                    ['languageCode' => 'es', 'text' => 'ejemplo'],
                    ['languageCode' => 'fa', 'text' => 'مثال'],
                ],
            ],
            [
                'id' => $autoId,
                'entryType' => 'WORD',
                'defaultDifficulty' => 'EASY',
                'contents' => [
                    ['languageCode' => 'es', 'text' => 'hola'],
                    ['languageCode' => 'fa', 'text' => 'سلام'],
                ],
            ],
        ],
    ], $adminHeaders);
    assertEquals(201, $pubResp->status(), 'Publish with priorityStage must return 201');
    $pubRev = (int) ($pubResp->jsonBody()['revisionNumber'] ?? 0);

    $snapResp = dispatch($router, 'GET', '/api/v1/vocabulary/snapshot', null, [], ['cursor' => '0', 'limit' => '50']);
    assertEquals(200, $snapResp->status(), 'Snapshot returns 200');
    $byId = [];
    foreach ($snapResp->jsonBody()['items'] ?? [] as $it) {
        $byId[$it['id']] = $it;
    }
    assertEquals(7, $byId[$explicitId]['priorityStage'] ?? null, 'Explicit priorityStage preserved in snapshot');
    assertEquals(1, $byId[$autoId]['priorityStage'] ?? null, 'Auto-classified priorityStage assigned for hola');

    $changesResp = dispatch($router, 'GET', '/api/v1/vocabulary/changes', null, [], ['sinceRevision' => (string) ($pubRev - 1), 'limit' => '50']);
    assertEquals(200, $changesResp->status(), 'Changes endpoint returns 200');
    $changesById = [];
    foreach ($changesResp->jsonBody()['changes'] ?? [] as $ch) {
        if (($ch['operation'] ?? null) === 'upsert' && is_array($ch['concept'] ?? null)) {
            $changesById[$ch['conceptId']] = $ch['concept'];
        }
    }
    assertEquals(7, $changesById[$explicitId]['priorityStage'] ?? null, 'Explicit priorityStage preserved in changes');
    assertEquals(1, $changesById[$autoId]['priorityStage'] ?? null, 'Auto-classified priorityStage preserved in changes');

    // Updating an existing global concept without priorityStage must preserve its stored stage
    $preserveResp = dispatch($router, 'POST', '/api/v1/admin/vocabulary/publish', [
        'upserts' => [[
            'id' => $explicitId,
            'entryType' => 'WORD',
            'defaultDifficulty' => 'MEDIUM',
            'contents' => [
                ['languageCode' => 'es', 'text' => 'ejemplo actualizado'],
                ['languageCode' => 'fa', 'text' => 'مثال به‌روزشده'],
            ],
        ]],
    ], $adminHeaders);
    assertEquals(201, $preserveResp->status(), 'Update without priorityStage must succeed');
    $storedStage = $db->prepare('SELECT priority_stage FROM concepts WHERE public_id = ?');
    $storedStage->execute([$explicitId]);
    assertEquals(7, (int) $storedStage->fetchColumn(), 'Update without priorityStage must preserve existing stage');

    // Explicit override on update must apply the new priorityStage
    $overrideResp = dispatch($router, 'POST', '/api/v1/admin/vocabulary/publish', [
        'upserts' => [[
            'id' => $explicitId,
            'entryType' => 'WORD',
            'defaultDifficulty' => 'MEDIUM',
            'priorityStage' => 12,
            'contents' => [
                ['languageCode' => 'es', 'text' => 'ejemplo actualizado'],
                ['languageCode' => 'fa', 'text' => 'مثال به‌روزشده'],
            ],
        ]],
    ], $adminHeaders);
    assertEquals(201, $overrideResp->status(), 'Update with explicit priorityStage must succeed');
    $storedStage->execute([$explicitId]);
    assertEquals(12, (int) $storedStage->fetchColumn(), 'Explicit priorityStage override must update stored stage');

    // Personal concept must keep priorityStage = null
    $personalResp = dispatch($router, 'POST', '/api/v1/me/vocabulary', [
        'entryType' => 'WORD',
        'defaultDifficulty' => 'EASY',
        'contents' => [
            ['languageCode' => 'es', 'text' => 'hola'],
            ['languageCode' => 'fa', 'text' => 'سلام شخصی'],
        ],
    ], $memberHeaders);
    assertEquals(201, $personalResp->status(), 'Personal concept creation succeeds');
    $pBody = $personalResp->jsonBody();
    $pItem = $pBody['concept'] ?? $pBody;
    assertEquals(null, $pItem['priorityStage'] ?? null, 'Personal concept must keep priorityStage NULL');
    $storedStage->execute([$pItem['id']]);
    assertEquals(null, $storedStage->fetchColumn(), 'Personal concept DB column priority_stage must stay NULL');
});

echo "\nSummary: {$passed} passed, {$failed} failed.\n";
exit($failed === 0 ? 0 : 1);
