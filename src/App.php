<?php
declare(strict_types=1);

namespace Yadin;

use PDO;
use Yadin\Controllers\AdminUsersController;
use Yadin\Controllers\AppVersionController;
use Yadin\Controllers\AuthController;
use Yadin\Controllers\PersonalVocabularyController;
use Yadin\Controllers\SettingsController;
use Yadin\Controllers\SyncController;
use Yadin\Controllers\VocabularyController;
use Yadin\Database\MigrationRunner;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Http\Router;
use Yadin\Middleware\AdminMiddleware;
use Yadin\Middleware\AuthMiddleware;
use Yadin\Middleware\CorsMiddleware;
use Yadin\Middleware\RateLimitMiddleware;
use Yadin\Security\AuditLogger;
use Yadin\Security\RateLimiter;
use Yadin\Services\AdminSetupService;
use Yadin\Services\AdminVocabularyDraftService;
use Yadin\Services\AppVersionService;
use Yadin\Services\AuthService;
use Yadin\Services\DatabaseMaintenanceService;
use Yadin\Services\DatabaseOptimizationDiagnosticsService;
use Yadin\Services\PersianCatalogAdminService;
use Yadin\Services\PersonalVocabularyService;
use Yadin\Services\SeedImportService;
use Yadin\Services\SettingsService;
use Yadin\Services\StorageDiagnosticsService;
use Yadin\Services\SyncService;
use Yadin\Services\TokenService;
use Yadin\Services\SubscriptionEvaluator;
use Yadin\Services\SubscriptionAdminService;
use Yadin\Services\UserService;
use Yadin\Services\VocabularyPublisherService;
use Yadin\Services\VocabularyQueryService;
use Yadin\Support\SnapshotDiagnosticsLogger;
use Yadin\Support\V5CutoverConfig;

final class App
{
    /**
     * Builds the API router with lazy database wiring so /api/v1/health stays database-independent.
     *
     * @param callable(): PDO $pdoProvider
     * @param list<string>|null $allowedCorsOrigins
     */
    public static function createRouter(
        callable $pdoProvider,
        ?array $allowedCorsOrigins = null,
        ?string $migrationsDir = null
    ): Router {
        $router = new Router();
        $router->use(new CorsMiddleware($allowedCorsOrigins));

        $resolvedMigrationsDir = $migrationsDir
            ?? (defined('YADIN_ROOT') ? YADIN_ROOT . '/database/migrations' : dirname(__DIR__) . '/database/migrations');

        // Eager, DB-independent diagnostics logger so even PDO connect / middleware failures are recorded.
        $snapshotDiagnostics = new SnapshotDiagnosticsLogger();

        // Lazy container cache per router instance
        $services = [];
        $router->setUnexpectedErrorHandler(static function (\Throwable $e, Request $req, string $correlationId, string $stage) use (&$services, $snapshotDiagnostics): void {
            $path = '/' . trim($req->path, '/');
            $tracked = [
                '/api/v1/vocabulary/snapshot',
                '/api/v1/vocabulary/changes',
                '/api/v1/vocabulary/relations',
            ];
            if (!in_array($path, $tracked, true)) {
                return;
            }
            $cursorRaw = $req->query['cursor'] ?? null;
            $limitRaw = $req->query['limit'] ?? null;
            $sinceRaw = $req->query['sinceRevision'] ?? $req->query['since_revision'] ?? null;
            $diag = [
                'correlationId' => $correlationId,
                'endpoint' => $path,
                'cursor' => is_numeric($cursorRaw) ? (int) $cursorRaw : null,
                'limit' => is_numeric($limitRaw) ? (int) $limitRaw : null,
                'sinceRevision' => is_numeric($sinceRaw) ? (int) $sinceRaw : null,
                'stage' => $stage,
                'conceptId' => null,
                'conceptPublicId' => null,
                'relatedPublicId' => null,
            ];
            // Never trigger a fresh DB connection inside the error handler.
            $existingPdo = ($services['pdo'] ?? null) instanceof PDO ? $services['pdo'] : null;
            $snapshotDiagnostics->recordFailure($e, $diag, $existingPdo, true);
        });

        $getPdo = static function () use (&$services, $pdoProvider): PDO {
            if (!isset($services['pdo'])) {
                $services['pdo'] = $pdoProvider();
            }
            return $services['pdo'];
        };

        $getContainer = static function () use (&$services, $getPdo, $resolvedMigrationsDir, $snapshotDiagnostics): array {
            if (isset($services['container'])) {
                return $services['container'];
            }
            $pdo = $getPdo();
            $runnerPath = defined('YADIN_ROOT') ? YADIN_ROOT . '/database/MigrationRunner.php' : dirname(__DIR__) . '/database/MigrationRunner.php';
            if (is_file($runnerPath)) {
                require_once $runnerPath;
            }
            $auditLogger = new AuditLogger($pdo);
            $rateLimiter = new RateLimiter($pdo);
            $tokenService = new TokenService($pdo, $auditLogger);
            $authService = new AuthService($pdo, $tokenService, $auditLogger);
            $userService = new UserService($pdo, $tokenService, $auditLogger);
            $subscriptions = new SubscriptionEvaluator($pdo);
            $subscriptionAdmin = new SubscriptionAdminService($pdo, $subscriptions, $userService);
            $setupService = new AdminSetupService($pdo, $authService, $rateLimiter, $resolvedMigrationsDir);
            $vocabQuery = new VocabularyQueryService($pdo);
            $vocabPublisher = new VocabularyPublisherService($pdo, $vocabQuery, $auditLogger);
            $vocabDrafts = new AdminVocabularyDraftService($pdo, $vocabPublisher, $auditLogger, $resolvedMigrationsDir);
            $persianAdmin = new PersianCatalogAdminService($pdo, $auditLogger);
            $seedImporter = new SeedImportService($pdo);
            $personalVocab = new PersonalVocabularyService($pdo, $vocabQuery);
            $settingsService = new SettingsService($pdo);
            $syncService = new SyncService($pdo, $personalVocab);
            $storageDiagnostics = new StorageDiagnosticsService($pdo);
            $maintenanceService = new DatabaseMaintenanceService($pdo);
            $optimizationDiagnostics = new DatabaseOptimizationDiagnosticsService($pdo);

            $appVersionService = new AppVersionService();
            $services['container'] = [
                'rateLimiter' => $rateLimiter,
                'tokenService' => $tokenService,
                'authController' => new AuthController($authService, $tokenService, $rateLimiter, $auditLogger),
                'adminUsersController' => new AdminUsersController($authService, $userService, $rateLimiter, $setupService, $subscriptionAdmin, $subscriptions, $storageDiagnostics, $maintenanceService, $optimizationDiagnostics),
                'appVersionController' => new AppVersionController($appVersionService, $auditLogger),
                'vocabController' => new VocabularyController($vocabQuery, $vocabPublisher, $seedImporter, $auditLogger, $vocabDrafts, $snapshotDiagnostics, $persianAdmin),
                'personalVocabController' => new PersonalVocabularyController($personalVocab, $subscriptions),
                'settingsController' => new SettingsController($settingsService),
                'syncController' => new SyncController($syncService),
            ];
            return $services['container'];
        };

        $authMw = static function (Request $req, callable $next) use ($getContainer): Response {
            $c = $getContainer();
            $mw = new AuthMiddleware($c['tokenService']);
            return $mw($req, $next);
        };

        $adminMw = new AdminMiddleware();

        $rateLimitMw = static function (string $bucket, int $max, int $window, int $block = 300) use ($getContainer): callable {
            return static function (Request $req, callable $next) use ($getContainer, $bucket, $max, $window, $block): Response {
                $c = $getContainer();
                $mw = new RateLimitMiddleware($c['rateLimiter'], $bucket, $max, $window, $block);
                return $mw($req, $next);
            };
        };

        // -----------------------------------------------------------------
        // Web App shell (GET / and GET /index.php; /api/* stays strictly JSON)
        // -----------------------------------------------------------------
        $webShellHandler = static fn(): Response => self::renderWebShell();
        $router->get('/', $webShellHandler);
        $router->get('/index.php', $webShellHandler);

        // -----------------------------------------------------------------
        // System health & readiness (must keep HTTP 200 contract for CI)
        // -----------------------------------------------------------------
        $router->get('/api/v1/health', static function (): Response {
            return Response::json([
                'status' => 'ok',
                'service' => 'yadin-api',
                'version' => '1.1.0',
                'timestamp' => gmdate(DATE_ATOM),
            ]);
        });

        $router->get('/api/v1/ready', static function () use ($getPdo): Response {
            try {
                $pdo = $getPdo();
                $pdo->query('SELECT 1');

                $migrationsState = 'unknown';
                $migrationsDir = defined('YADIN_ROOT') ? YADIN_ROOT . '/database/migrations' : null;
                $runnerPath = defined('YADIN_ROOT') ? YADIN_ROOT . '/database/MigrationRunner.php' : null;
                if ($runnerPath !== null && is_file($runnerPath) && $migrationsDir !== null && is_dir($migrationsDir)) {
                    require_once $runnerPath;
                    try {
                        $runner = new MigrationRunner($pdo, $migrationsDir);
                        $st = $runner->status();
                        $migrationsState = $st['ready'] ? 'up_to_date' : 'pending';
                    } catch (\Throwable) {
                        $migrationsState = 'pending';
                    }
                }

                $hasUserCardState = false;
                try {
                    $pdo->query('SELECT 1 FROM user_card_state LIMIT 0');
                    $hasUserCardState = true;
                } catch (\Throwable) {
                    $hasUserCardState = false;
                }

                return Response::json([
                    'status' => 'ready',
                    'checks' => [
                        'database' => 'ok',
                        'migrations' => $migrationsState,
                    ],
                    'v5Cutover' => V5CutoverConfig::statusSnapshot($hasUserCardState),
                    'timestamp' => gmdate(DATE_ATOM),
                ]);
            } catch (\Throwable $exception) {
                error_log('Yadin readiness check failed: ' . $exception::class);
                return Response::json([
                    'status' => 'not_ready',
                    'checks' => ['database' => 'unavailable'],
                    'timestamp' => gmdate(DATE_ATOM),
                ], 503);
            }
        });

        // -----------------------------------------------------------------
        // Android APK OTA version manifest (public read, DB-independent)
        // -----------------------------------------------------------------
        $router->get('/api/v1/app/version', static function (): Response {
            $svc = new AppVersionService();
            return Response::json(
                $svc->getLatestManifest(),
                200,
                ['Cache-Control' => 'no-cache, must-revalidate']
            );
        });

        // -----------------------------------------------------------------
        // Global vocabulary (read-only for clients; published global only)
        // -----------------------------------------------------------------
        $router->get('/api/v1/vocabulary/manifest', static fn(Request $r): Response => $getContainer()['vocabController']->manifest($r));
        $router->get('/api/v1/vocabulary/categories', static fn(Request $r): Response => $getContainer()['vocabController']->categories($r));
        $router->get('/api/v1/vocabulary/snapshot', static fn(Request $r): Response => $getContainer()['vocabController']->snapshot($r));
        $router->get('/api/v1/vocabulary/relations', static fn(Request $r): Response => $getContainer()['vocabController']->relations($r));
        $router->get('/api/v1/vocabulary/changes', static fn(Request $r): Response => $getContainer()['vocabController']->changes($r));
        $router->get('/api/v1/vocabulary/persian-metadata', static fn(Request $r): Response => $getContainer()['vocabController']->persianMetadata($r));

        // -----------------------------------------------------------------
        // Authentication, Google Sign-In & device session management
        // -----------------------------------------------------------------
        $router->get('/api/v1/auth/config', static fn(Request $r): Response => $getContainer()['authController']->config($r));
        $router->post('/api/v1/auth/login', static fn(Request $r): Response => $getContainer()['authController']->login($r));
        $router->post('/api/v1/auth/google', static fn(Request $r): Response => $getContainer()['authController']->googleLogin($r));
        $router->post('/api/v1/auth/refresh', static fn(Request $r): Response => $getContainer()['authController']->refresh($r));
        $router->post('/api/v1/auth/logout', static fn(Request $r): Response => $getContainer()['authController']->logout($r), [$authMw]);
        $router->post('/api/v1/auth/logout-all', static fn(Request $r): Response => $getContainer()['authController']->logoutAll($r), [$authMw]);
        $router->get('/api/v1/auth/me', static fn(Request $r): Response => $getContainer()['authController']->me($r), [$authMw]);
        $router->get('/api/v1/me', static fn(Request $r): Response => $getContainer()['authController']->me($r), [$authMw]);
        $router->get('/api/v1/me/profile', static fn(Request $r): Response => $getContainer()['authController']->getProfile($r), [$authMw]);
        $router->patch('/api/v1/me/profile', static fn(Request $r): Response => $getContainer()['authController']->updateProfile($r), [$authMw, $rateLimitMw('user_profile_write', 60, 60, 120)]);
        $router->get('/api/v1/auth/devices', static fn(Request $r): Response => $getContainer()['authController']->devices($r), [$authMw]);
        $router->delete('/api/v1/auth/devices/{deviceId}', static fn(Request $r): Response => $getContainer()['authController']->revokeDevice($r), [$authMw]);

        // -----------------------------------------------------------------
        // Admin endpoints (one-time guarded setup/bootstrap + RBAC CRUD)
        // -----------------------------------------------------------------
        $router->get('/api/v1/admin/setup/status', static fn(Request $r): Response => $getContainer()['adminUsersController']->setupStatus($r));
        $router->post('/api/v1/admin/setup', static fn(Request $r): Response => $getContainer()['adminUsersController']->setup($r));
        $router->post('/api/v1/admin/bootstrap', static fn(Request $r): Response => $getContainer()['adminUsersController']->bootstrap($r));

        $adminChain = [$authMw, $adminMw];
        $router->post("/api/v1/admin/g23-merge", static fn(Request $r): Response => Response::json(\Yadin\Services\G23Merge::run($getPdo(), $r->json(2097152), $r->userId())), array_merge($adminChain, [$rateLimitMw("admin_g23_merge", 4, 60, 60)]));
        $router->post('/api/v1/admin/g23-preview/page',
            static fn(Request $r): Response => Response::json(
                \Yadin\Services\G23Preview::page($getPdo(), $r->json(1024))
            ), array_merge($adminChain, [$rateLimitMw('admin_g23_read', 240, 60, 60)]));
        $router->post('/api/v1/admin/migrations/apply', static fn(Request $r): Response => $getContainer()['adminUsersController']->applyMigrations($r), $adminChain);
        $router->post('/api/v1/admin/users', static fn(Request $r): Response => $getContainer()['adminUsersController']->create($r), $adminChain);
        $router->get('/api/v1/admin/users', static fn(Request $r): Response => $getContainer()['adminUsersController']->list($r), $adminChain);
        $router->post('/api/v1/admin/users/search', static fn(Request $r): Response => $getContainer()['adminUsersController']->searchDirectory($r), $adminChain);
        $router->get('/api/v1/admin/users/{id}', static fn(Request $r): Response => $getContainer()['adminUsersController']->details($r), $adminChain);
        $router->get('/api/v1/admin/users/{id}/devices', static fn(Request $r): Response => $getContainer()['adminUsersController']->devices($r), $adminChain);
        $router->delete('/api/v1/admin/users/{id}/devices/{deviceId}', static fn(Request $r): Response => $getContainer()['adminUsersController']->revokeDevice($r), $adminChain);
        $router->get('/api/v1/admin/users/{id}/learning-summary', static fn(Request $r): Response => $getContainer()['adminUsersController']->learning($r), $adminChain);
        $router->get('/api/v1/admin/users/{id}/learning-summary/compare', static fn(Request $r): Response => $getContainer()['adminUsersController']->learningCompare($r), $adminChain);
        $router->patch('/api/v1/admin/users/{id}', static fn(Request $r): Response => $getContainer()['adminUsersController']->update($r), $adminChain);
        $router->put('/api/v1/admin/users/{id}', static fn(Request $r): Response => $getContainer()['adminUsersController']->update($r), $adminChain);
        $router->post('/api/v1/admin/users/{id}/reset-password', static fn(Request $r): Response => $getContainer()['adminUsersController']->resetPassword($r), $adminChain);
        $router->post('/api/v1/admin/users/{id}/subscription', static fn(Request $r): Response => $getContainer()['adminUsersController']->mutateSubscription($r), $adminChain);
        $router->get('/api/v1/admin/users/{id}/subscription/history', static fn(Request $r): Response => $getContainer()['adminUsersController']->subscriptionHistory($r), $adminChain);
        $router->get('/api/v1/admin/subscription/policy', static fn(Request $r): Response => $getContainer()['adminUsersController']->getSubscriptionPolicy($r), $adminChain);
        $router->put('/api/v1/admin/subscription/policy', static fn(Request $r): Response => $getContainer()['adminUsersController']->updateSubscriptionPolicy($r), $adminChain);
        $router->post('/api/v1/admin/vocabulary/publish', static fn(Request $r): Response => $getContainer()['vocabController']->publish($r), array_merge($adminChain, [$rateLimitMw('admin_publish', 30, 300, 300)]));
        $router->get('/api/v1/admin/vocabulary/drafts', static fn(Request $r): Response => $getContainer()['vocabController']->listDrafts($r), $adminChain);
        $router->put('/api/v1/admin/vocabulary/drafts', static fn(Request $r): Response => $getContainer()['vocabController']->stageDraft($r), array_merge($adminChain, [$rateLimitMw('admin_draft_write', 240, 60, 120)]));
        $router->put('/api/v1/admin/vocabulary/drafts/batch', static fn(Request $r): Response => $getContainer()['vocabController']->stageDraftsBatch($r), array_merge($adminChain, [$rateLimitMw('admin_draft_write', 240, 60, 120)]));
        $router->post('/api/v1/admin/vocabulary/drafts/publish', static fn(Request $r): Response => $getContainer()['vocabController']->publishDrafts($r), array_merge($adminChain, [$rateLimitMw('admin_publish', 30, 300, 300)]));
        $router->delete('/api/v1/admin/vocabulary/drafts', static fn(Request $r): Response => $getContainer()['vocabController']->clearDrafts($r), array_merge($adminChain, [$rateLimitMw('admin_draft_write', 60, 60, 120)]));
        $router->delete('/api/v1/admin/vocabulary/drafts/{publicId}', static fn(Request $r): Response => $getContainer()['vocabController']->removeDraft($r), array_merge($adminChain, [$rateLimitMw('admin_draft_write', 240, 60, 120)]));
        $router->post('/api/v1/admin/vocabulary/import-seed', static fn(Request $r): Response => $getContainer()['vocabController']->importSeed($r), array_merge($adminChain, [$rateLimitMw('admin_seed', 5, 300, 300)]));
        $router->get('/api/v1/admin/vocabulary/persian', static fn(Request $r): Response => $getContainer()['vocabController']->listPersianCatalog($r), array_merge($adminChain, [$rateLimitMw('admin_persian_read', 120, 60, 120)]));
        $router->patch('/api/v1/admin/vocabulary/persian', static fn(Request $r): Response => $getContainer()['vocabController']->updatePersianCatalog($r), array_merge($adminChain, [$rateLimitMw('admin_persian_write', 60, 60, 120)]));
        $router->put('/api/v1/admin/app/version', static fn(Request $r): Response => $getContainer()['appVersionController']->update($r), array_merge($adminChain, [$rateLimitMw('admin_app_version', 30, 300, 300)]));
        $router->get('/api/v1/admin/diagnostics/storage', static fn(Request $r): Response => $getContainer()['adminUsersController']->storageDiagnostics($r), array_merge($adminChain, [$rateLimitMw('admin_diagnostics', 30, 300, 300)]));
        $router->get('/api/v1/admin/diagnostics/optimization', static fn(Request $r): Response => $getContainer()['adminUsersController']->optimizationDiagnostics($r), array_merge($adminChain, [$rateLimitMw('admin_diagnostics', 30, 300, 300)]));
        $router->get('/api/v1/admin/diagnostics/auth-cleanup-preview', static fn(Request $r): Response => $getContainer()['adminUsersController']->authCleanupPreview($r), array_merge($adminChain, [$rateLimitMw('admin_diagnostics', 30, 300, 300)]));
        $router->get('/api/v1/admin/diagnostics/snapshot', static fn(Request $r): Response => $getContainer()['vocabController']->snapshotDiagnostics($r), array_merge($adminChain, [$rateLimitMw('admin_diagnostics', 60, 300, 300)]));
        $router->post('/api/v1/admin/diagnostics/snapshot/probe', static fn(Request $r): Response => $getContainer()['vocabController']->probeSnapshot($r), array_merge($adminChain, [$rateLimitMw('admin_diagnostics', 60, 300, 300)]));
        $router->post('/api/v1/admin/diagnostics/snapshot/probe-relations', static fn(Request $r): Response => $getContainer()['vocabController']->probeRelations($r), array_merge($adminChain, [$rateLimitMw('admin_diagnostics', 60, 300, 300)]));
        $router->get('/api/v1/admin/diagnostics/snapshot/relations-audit', static fn(Request $r): Response => $getContainer()['vocabController']->relationsAudit($r), array_merge($adminChain, [$rateLimitMw('admin_diagnostics', 30, 300, 300)]));
        $router->get('/api/v1/admin/diagnostics/snapshot/dual-id-audit', static fn(Request $r): Response => $getContainer()['vocabController']->dualIdAudit($r), array_merge($adminChain, [$rateLimitMw('admin_diagnostics', 30, 300, 300)]));
        $router->delete('/api/v1/admin/diagnostics/snapshot', static fn(Request $r): Response => $getContainer()['vocabController']->clearSnapshotDiagnostics($r), array_merge($adminChain, [$rateLimitMw('admin_diagnostics', 30, 300, 300)]));
        $router->post('/api/v1/admin/maintenance/optimize-storage', static fn(Request $r): Response => $getContainer()['adminUsersController']->optimizeStorage($r), array_merge($adminChain, [$rateLimitMw('admin_maintenance', 120, 60, 30)]));

        // -----------------------------------------------------------------
        // Personal vocabulary & personal categories (strictly user-isolated)
        // NOTE: /changes MUST be registered before /{publicId}
        // -----------------------------------------------------------------
        $router->get('/api/v1/me/vocabulary/changes', static fn(Request $r): Response => $getContainer()['personalVocabController']->changes($r), [$authMw]);
        $router->get('/api/v1/me/vocabulary', static fn(Request $r): Response => $getContainer()['personalVocabController']->list($r), [$authMw]);
        $router->post('/api/v1/me/vocabulary', static fn(Request $r): Response => $getContainer()['personalVocabController']->create($r), [$authMw, $rateLimitMw('personal_vocab_write', 120, 60, 120)]);
        $router->post('/api/v1/me/vocabulary/import', static fn(Request $r): Response => $getContainer()['personalVocabController']->importBatch($r), [$authMw, $rateLimitMw('personal_vocab_write', 120, 60, 120)]);
        $router->get('/api/v1/me/vocabulary/{publicId}', static fn(Request $r): Response => $getContainer()['personalVocabController']->get($r), [$authMw]);
        $router->patch('/api/v1/me/vocabulary/{publicId}', static fn(Request $r): Response => $getContainer()['personalVocabController']->update($r), [$authMw, $rateLimitMw('personal_vocab_write', 120, 60, 120)]);
        $router->delete('/api/v1/me/vocabulary/{publicId}', static fn(Request $r): Response => $getContainer()['personalVocabController']->delete($r), [$authMw, $rateLimitMw('personal_vocab_write', 120, 60, 120)]);
        $router->get('/api/v1/me/categories', static fn(Request $r): Response => $getContainer()['personalVocabController']->listCategories($r), [$authMw]);
        $router->post('/api/v1/me/categories', static fn(Request $r): Response => $getContainer()['personalVocabController']->createCategory($r), [$authMw, $rateLimitMw('personal_cat_write', 60, 60, 120)]);
        $router->patch('/api/v1/me/categories/{publicId}', static fn(Request $r): Response => $getContainer()['personalVocabController']->updateCategory($r), [$authMw, $rateLimitMw('personal_cat_write', 60, 60, 120)]);
        $router->delete('/api/v1/me/categories/{publicId}', static fn(Request $r): Response => $getContainer()['personalVocabController']->deleteCategory($r), [$authMw, $rateLimitMw('personal_cat_write', 60, 60, 120)]);

        // -----------------------------------------------------------------
        // Per-user account settings
        // -----------------------------------------------------------------
        $router->get('/api/v1/me/settings', static fn(Request $r): Response => $getContainer()['settingsController']->get($r), [$authMw]);
        $router->put('/api/v1/me/settings', static fn(Request $r): Response => $getContainer()['settingsController']->put($r), [$authMw, $rateLimitMw('settings_write', 60, 60, 120)]);

        // -----------------------------------------------------------------
        // Multi-device personal learning & progress sync
        // -----------------------------------------------------------------
        $router->get('/api/v1/sync/pull', static fn(Request $r): Response => $getContainer()['syncController']->pull($r), [$authMw]);
        $router->post('/api/v1/sync/push', static fn(Request $r): Response => $getContainer()['syncController']->push($r), [$authMw, $rateLimitMw('sync_push', 60, 60, 120)]);

        return $router;
    }

    /**
     * Renders the static SPA shell (/web/index.html) with the resolved deployment base path
     * (e.g. "/" at root or "/yadin" under a subdirectory) without exposing any inline scripts.
     */
    public static function renderWebShell(?string $explicitBasePath = null): Response
    {
        $root = defined('YADIN_ROOT') ? YADIN_ROOT : dirname(__DIR__);
        $indexPath = $root . '/web/index.html';
        if (!is_file($indexPath) || !is_readable($indexPath)) {
            return Response::error('WEB_SHELL_MISSING', 'Web interface files are unavailable.', 503);
        }

        $html = file_get_contents($indexPath);
        if (!is_string($html) || $html === '') {
            return Response::error('WEB_SHELL_MISSING', 'Web interface files are unavailable.', 503);
        }

        if ($explicitBasePath !== null) {
            $rawBase = $explicitBasePath;
        } else {
            $scriptName = (string) ($_SERVER['SCRIPT_NAME'] ?? '/index.php');
            $rawBase = str_replace('\\', '/', dirname($scriptName));
        }

        $rawBase = trim($rawBase);
        if ($rawBase === '' || $rawBase === '.' || $rawBase === '/') {
            $metaBase = '/';
            $assetBase = '';
        } else {
            $clean = '/' . trim($rawBase, '/');
            $clean = preg_replace('/[^A-Za-z0-9._\/-]/', '', $clean) ?? '';
            $clean = rtrim($clean, '/');
            if ($clean === '' || $clean === '/') {
                $metaBase = '/';
                $assetBase = '';
            } else {
                $metaBase = $clean;
                $assetBase = $clean;
            }
        }

        $safeMetaBase = htmlspecialchars($metaBase, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $safeAssetBase = htmlspecialchars($assetBase, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');

        $discoveredJs = [];
        $jsDir = $root . '/web/js';
        if (is_dir($jsDir) && is_readable($jsDir)) {
            try {
                $iterator = new \RecursiveIteratorIterator(
                    new \RecursiveDirectoryIterator($jsDir, \FilesystemIterator::SKIP_DOTS)
                );
                $rootNorm = rtrim(str_replace('\\', '/', $root), '/');
                foreach ($iterator as $fileInfo) {
                    if ($fileInfo instanceof \SplFileInfo && $fileInfo->isFile() && strtolower($fileInfo->getExtension()) === 'js') {
                        $fullPath = str_replace('\\', '/', $fileInfo->getPathname());
                        if (str_starts_with($fullPath, $rootNorm . '/web/js/')) {
                            $discoveredJs[] = substr($fullPath, strlen($rootNorm));
                        }
                    }
                }
                sort($discoveredJs, SORT_STRING);
            } catch (\Throwable) {
                $discoveredJs = [];
            }
        }

        $assetPaths = array_merge(['/web/css/app.css'], $discoveredJs);
        $hashCtx = hash_init('sha256');
        foreach ($assetPaths as $relAsset) {
            $assetFile = $root . $relAsset;
            if (is_file($assetFile) && is_readable($assetFile)) {
                hash_update($hashCtx, $relAsset . ':' . (string) filesize($assetFile) . ':' . (string) filemtime($assetFile) . ';');
            }
        }
        $assetVer = substr(hash_final($hashCtx), 0, 12);

        $imports = [];
        foreach ($discoveredJs as $relJs) {
            $imports[$assetBase . $relJs] = $assetBase . $relJs . '?v=' . $assetVer;
        }
        $importMapJson = json_encode(
            ['imports' => $imports],
            JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_THROW_ON_ERROR
        );
        $importMapTag = '<script type="importmap">' . $importMapJson . '</script>';
        $importMapHash = 'sha256-' . base64_encode(hash('sha256', $importMapJson, true));
        $csp = "default-src 'self'; script-src 'self' '{$importMapHash}' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data: https://*.googleusercontent.com; font-src 'self' data:; connect-src 'self' https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; manifest-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";

        $rendered = str_replace(
            ['__YADIN_BASE__', '__YADIN_ASSET_BASE__', '__YADIN_ASSET_VER__', '<!-- __YADIN_IMPORT_MAP__ -->', '__YADIN_IMPORT_MAP__'],
            [$safeMetaBase, $safeAssetBase, $assetVer, $importMapTag, $importMapTag],
            $html
        );

        return Response::html($rendered, 200, ['Content-Security-Policy' => $csp]);
    }
}
