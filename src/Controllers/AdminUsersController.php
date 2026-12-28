<?php
declare(strict_types=1);

namespace Yadin\Controllers;

use Yadin\Http\ApiException;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Security\RateLimiter;
use Yadin\Services\AdminSetupService;
use Yadin\Services\AuthService;
use Yadin\Services\DatabaseMaintenanceService;
use Yadin\Services\DatabaseOptimizationDiagnosticsService;
use Yadin\Services\StorageDiagnosticsService;
use Yadin\Services\SubscriptionAdminService;
use Yadin\Services\SubscriptionEvaluator;
use Yadin\Services\UserService;
use Yadin\Validation\Validator;

final class AdminUsersController
{
    public function __construct(
        private readonly AuthService $authService,
        private readonly UserService $userService,
        private readonly RateLimiter $rateLimiter,
        private readonly ?AdminSetupService $setupService = null,
        private readonly ?SubscriptionAdminService $subscriptionAdminService = null,
        private readonly ?SubscriptionEvaluator $subscriptionEvaluator = null,
        private readonly ?StorageDiagnosticsService $storageDiagnosticsService = null,
        private readonly ?DatabaseMaintenanceService $maintenanceService = null,
        private readonly ?DatabaseOptimizationDiagnosticsService $optimizationDiagnosticsService = null
    ) {}

    public function setupStatus(Request $request): Response
    {
        if ($this->setupService === null) {
            return Response::json([
                'setupRequired' => false,
                'adminExists' => true,
                'migrationsReady' => true,
                'bootstrapEnabled' => false,
            ]);
        }

        return Response::json($this->setupService->status());
    }

    public function applyMigrations(Request $request): Response
    {
        if ($this->setupService === null) {
            throw new ApiException('INTERNAL_ERROR', 'Setup service is unavailable.', 500);
        }
        @set_time_limit(300);
        try {
            return Response::json($this->setupService->applyPendingMigrations());
        } catch (\Throwable $error) {
            error_log(sprintf('[Yadin][AdminUsersController::applyMigrations] %s: %s', $error::class, $error->getMessage()));
            throw new ApiException('MIGRATION_FAILED', $error->getMessage(), 409);
        }
    }

    public function setup(Request $request): Response
    {
        if ($this->setupService === null) {
            throw new ApiException('BOOTSTRAP_DISABLED', 'Setup service is unavailable.', 403);
        }

        $providedToken = trim((string) ($request->header('X-Bootstrap-Token') ?? ''));
        $body = $request->json(16384);

        $email = Validator::optionalEmail($body, 'email');
        $username = isset($body['username'])
            ? Validator::requiredUsername($body, 'username')
            : ($email !== null ? strtolower(explode('@', $email)[0]) : throw new ApiException('VALIDATION_ERROR', 'Username or email is required.', 422));
        $displayName = Validator::requiredString($body, 'displayName', 1, 120);
        $password = Validator::requiredString($body, 'password', 12, 256);

        $result = $this->setupService->runOneTimeSetup(
            $providedToken,
            $username,
            $email,
            $password,
            $displayName,
            $request->remoteIp
        );

        return Response::json($result, 201);
    }

    public function bootstrap(Request $request): Response
    {
        $this->rateLimiter->hit('admin_bootstrap', $request->remoteIp, 5, 900, 900);

        $providedToken = trim((string) ($request->header('X-Bootstrap-Token') ?? ''));
        $body = $request->json(16384);

        $email = Validator::optionalEmail($body, 'email');
        $username = isset($body['username'])
            ? Validator::requiredUsername($body, 'username')
            : ($email !== null ? strtolower(explode('@', $email)[0]) : throw new ApiException('VALIDATION_ERROR', 'Username or email is required.', 422));
        $displayName = Validator::requiredString($body, 'displayName', 1, 120);
        $password = Validator::requiredString($body, 'password', 12, 256);

        $admin = $this->authService->bootstrapFirstAdmin(
            $providedToken,
            $username,
            $email,
            $password,
            $displayName,
            $request->remoteIp
        );

        return Response::json(['user' => $admin], 201);
    }

    public function create(Request $request): Response
    {
        $actorId = $request->userId();
        $body = $request->json(32768);

        $email = Validator::optionalEmail($body, 'email');
        $username = isset($body['username'])
            ? Validator::requiredUsername($body, 'username')
            : ($email !== null ? strtolower(explode('@', $email)[0]) : throw new ApiException('VALIDATION_ERROR', 'Username or email is required.', 422));
        $displayName = Validator::requiredString($body, 'displayName', 1, 120);
        $password = Validator::requiredString($body, 'password', 10, 256);
        $role = isset($body['role'])
            ? Validator::requiredEnum($body, 'role', ['admin', 'member'], false)
            : 'member';

        $subscriptionPlan = isset($body['subscriptionPlan']) && $body['subscriptionPlan'] !== null && trim((string) $body['subscriptionPlan']) !== ''
            ? strtolower(Validator::requiredEnum($body, 'subscriptionPlan', SubscriptionEvaluator::ALLOWED_PLANS, false))
            : null;
        $subscriptionDays = array_key_exists('subscriptionDays', $body) && $body['subscriptionDays'] !== null
            ? Validator::requiredInt($body, 'subscriptionDays', 1, 36500)
            : null;
        $subscriptionNote = Validator::optionalString($body, 'subscriptionNote', 500);
        $timeZone = Validator::optionalString($body, 'timeZone', 64);

        $create = fn() => $this->userService->createUser(
            $actorId,
            $username,
            $email,
            $password,
            $displayName,
            $role,
            $request->remoteIp,
            $subscriptionPlan,
            $subscriptionDays,
            $subscriptionNote,
            $timeZone
        );

        $user = array_key_exists('profile', $body)
            ? $this->userService->adminTransaction($actorId, fn() => $this->userService->createProfile($create(), $body['profile']))
            : $create();
        return Response::json(['user' => $user], 201);
    }

    public function list(Request $request): Response
    {
        $cursor = Validator::paginationCursor($request->query);
        $limit = Validator::paginationLimit($request->query, 50, 200);
        $subscriptionFilter = isset($request->query['subscriptionFilter']) && is_string($request->query['subscriptionFilter'])
            ? trim($request->query['subscriptionFilter'])
            : (isset($request->query['subscriptionStatus']) && is_string($request->query['subscriptionStatus'])
                ? trim($request->query['subscriptionStatus'])
                : null);

        if (($request->query['mode'] ?? '') === 'directory') {
            return Response::json($this->userService->directory($request->query, $limit));
        }
        $result = $this->userService->listUsers($cursor, $limit, $subscriptionFilter);
        return Response::json($result);
    }

    public function update(Request $request): Response
    {
        $actorId = $request->userId();
        $targetId = (string) ($request->param('id') ?? '');
        if ($targetId === '') {
            throw new ApiException('VALIDATION_ERROR', 'User identifier is required.', 422);
        }

        $body = $request->json(16384);

        // Guard: general user profile edit must never bypass dedicated subscription lifecycle endpoint
        $forbiddenSubFields = [
            'subscription',
            'subscriptionPlan',
            'subscriptionDays',
            'subscriptionExpiresAt',
            'subscriptionStartedAt',
            'subscriptionPausedAt',
            'subscriptionNote',
            'plan',
        ];
        foreach ($forbiddenSubFields as $field) {
            if (array_key_exists($field, $body)) {
                throw new ApiException(
                    'USE_SUBSCRIPTION_ENDPOINT',
                    'Subscription changes must be submitted via POST /api/v1/admin/users/{id}/subscription.',
                    422,
                    ['field' => $field]
                );
            }
        }

        $displayName = isset($body['displayName']) ? Validator::requiredString($body, 'displayName', 1, 120) : null;
        $status = isset($body['status']) ? Validator::requiredEnum($body, 'status', ['active', 'disabled'], false) : null;
        $role = isset($body['role']) ? Validator::requiredEnum($body, 'role', ['admin', 'member'], false) : null;

        if ($this->userService->profilesReady()) {
            foreach (['displayName'=>$displayName,'status'=>$status,'role'=>$role] as $key=>$value) {
                if (!array_key_exists($key,$body)) continue;
                if ($value === null) throw new ApiException('VALIDATION_ERROR','Missing '.$key,422);
                $body[$key] = $value;
            }
            if (!array_intersect(['displayName','role','status','profile','username','email'],array_keys($body))) {
                throw new ApiException('VALIDATION_ERROR','Empty update.',422);
            }
            $updated = $this->userService->adminTransaction($actorId,
                fn() => $this->userService->editAccount($actorId,$targetId,$body,$request->remoteIp));
            return Response::json(['user'=>$updated]);
        }
        if (array_intersect(['profile','username','email','expectedProfileVersion'],array_keys($body))) {
            throw new ApiException('MIGRATION_REQUIRED','Admin profiles not ready.',503);
        }
        if ($displayName === null && $status === null && $role === null) {
            throw new ApiException('VALIDATION_ERROR', 'At least one updatable field is required.', 422);
        }

        $updated = $this->userService->updateUser(
            $actorId,
            $targetId,
            $displayName,
            $status,
            $role,
            $request->remoteIp
        );

        return Response::json(['user' => $updated]);
    }

    // Keep search terms (email/phone) out of web server URL logs.
    public function searchDirectory(Request $request): Response
    {
        $body = $request->json(4096);
        return Response::json($this->userService->directory($body, Validator::paginationLimit($body,50,200)));
    }

    public function details(Request $request): Response
    {
        return Response::json(['user'=>$this->userService->profileDetails((string)$request->param('id'))]);
    }

    public function devices(Request $request): Response
    {
        return Response::json(['items'=>$this->userService->adminDevices((string)$request->param('id'))]);
    }

    public function revokeDevice(Request $request): Response
    {
        $device = (string)$request->param('deviceId');
        if (!ctype_digit($device)) throw new ApiException('NOT_FOUND','Invalid device.',404);
        $this->userService->removeDevice($request->userId(),(string)$request->param('id'),(int)$device,$request->remoteIp);
        return Response::empty(204);
    }

    public function learning(Request $request): Response
    {
        return Response::json($this->userService->learningSummary((string)$request->param('id'),
            Validator::optionalString($request->query,'direction',10) ?? 'NORMAL'));
    }

    public function learningCompare(Request $request): Response
    {
        return Response::json($this->userService->compareLearningSummary((string)$request->param('id'),
            Validator::optionalString($request->query,'direction',10) ?? 'NORMAL'));
    }

    public function resetPassword(Request $request): Response
    {
        $actorId = $request->userId();
        $targetId = (string) ($request->param('id') ?? '');
        if ($targetId === '') {
            throw new ApiException('VALIDATION_ERROR', 'User identifier is required.', 422);
        }

        $body = $request->json(16384);
        $newPassword = Validator::requiredString($body, 'password', 10, 256);

        $this->userService->resetPassword($actorId, $targetId, $newPassword, $request->remoteIp);
        return Response::empty(204);
    }

    public function mutateSubscription(Request $request): Response
    {
        if ($this->subscriptionAdminService === null) {
            throw new ApiException('INTERNAL_ERROR', 'Subscription admin service is not configured.', 500);
        }
        $actorId = $request->userId();
        $targetId = (string) ($request->param('id') ?? '');
        if ($targetId === '') {
            throw new ApiException('VALIDATION_ERROR', 'User identifier is required.', 422);
        }
        $body = $request->json(32768);
        $result = $this->subscriptionAdminService->mutateUserSubscription(
            $actorId,
            $targetId,
            $body,
            $request->remoteIp
        );
        return Response::json($result, 200);
    }

    public function subscriptionHistory(Request $request): Response
    {
        if ($this->subscriptionAdminService === null) {
            throw new ApiException('INTERNAL_ERROR', 'Subscription admin service is not configured.', 500);
        }
        $targetId = (string) ($request->param('id') ?? '');
        if ($targetId === '') {
            throw new ApiException('VALIDATION_ERROR', 'User identifier is required.', 422);
        }
        $limit = Validator::paginationLimit($request->query, 50, 200);
        $items = $this->subscriptionAdminService->getUserHistory($targetId, $limit);
        return Response::json(['items' => $items]);
    }

    public function getSubscriptionPolicy(Request $request): Response
    {
        if ($this->subscriptionEvaluator === null) {
            throw new ApiException('INTERNAL_ERROR', 'Subscription evaluator is not configured.', 500);
        }
        return Response::json(['policy' => $this->subscriptionEvaluator->getPolicy()]);
    }

    public function updateSubscriptionPolicy(Request $request): Response
    {
        if ($this->subscriptionAdminService === null) {
            throw new ApiException('INTERNAL_ERROR', 'Subscription admin service is not configured.', 500);
        }
        $actorId = $request->userId();
        $body = $request->json(16384);
        $policy = $this->subscriptionAdminService->updatePolicy($actorId, $body, $request->remoteIp);
        return Response::json(['policy' => $policy]);
    }

    public function storageDiagnostics(Request $request): Response
    {
        if ($this->storageDiagnosticsService === null) {
            throw new ApiException('INTERNAL_ERROR', 'Storage diagnostics service is not configured.', 500);
        }
        return Response::json($this->storageDiagnosticsService->collect());
    }

    public function optimizationDiagnostics(Request $request): Response
    {
        if ($this->optimizationDiagnosticsService === null) {
            throw new ApiException('INTERNAL_ERROR', 'Optimization diagnostics service is not configured.', 500);
        }
        return Response::json($this->optimizationDiagnosticsService->collect());
    }

    public function authCleanupPreview(Request $request): Response
    {
        if ($this->maintenanceService === null) {
            throw new ApiException('INTERNAL_ERROR', 'Database maintenance service is not configured.', 500);
        }
        $batchSize = isset($request->query['batchSize']) && is_numeric($request->query['batchSize'])
            ? (int) $request->query['batchSize']
            : 1000;
        return Response::json($this->maintenanceService->dryRunExpiredAuthAndRateLimits($batchSize));
    }

    public function optimizeStorage(Request $request): Response
    {
        if ($this->maintenanceService === null) {
            throw new ApiException('INTERNAL_ERROR', 'Database maintenance service is not configured.', 500);
        }
        $body = $request->json(4096);
        $step = $body['step'] ?? '';
        $cursor = $body['cursor'] ?? 0;
        if (!is_string($step) || !is_int($cursor) || $cursor < 0) {
            throw new ApiException('INVALID_STEP', 'صفحه را تازه کنید و دوباره تلاش کنید.', 400);
        }
        try {
            if ($step === '' && isset($body['retentionDays'])) {
                return Response::json($this->maintenanceService->legacySummary());
            }
            return Response::json($this->maintenanceService->runBatch($step, $cursor));
        } catch (\InvalidArgumentException $e) {
            throw new ApiException('INVALID_STEP', 'صفحه را تازه کنید تا نسخه مرحله‌ای بارگیری شود.', 400);
        } catch (\Throwable $e) {
            $ref = bin2hex(random_bytes(5));
            $code = $e instanceof \PDOException ? ('SQLSTATE ' . $e->getCode() . ' / ' . ($e->errorInfo[1] ?? '-')) : 'PHP';
            error_log("[Yadin maintenance][{$ref}] {$step} {$cursor} " . $e->getMessage());
            throw new ApiException('MAINTENANCE_FAILED', "خطای پردازش {$code}، شناسه پیگیری {$ref}", 500);
        }
    }
}
