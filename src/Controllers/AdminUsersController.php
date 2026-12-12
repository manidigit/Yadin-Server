<?php
declare(strict_types=1);

namespace Yadin\Controllers;

use Yadin\Http\ApiException;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Security\RateLimiter;
use Yadin\Services\AdminSetupService;
use Yadin\Services\AuthService;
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
        private readonly ?SubscriptionEvaluator $subscriptionEvaluator = null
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
        return Response::json($this->setupService->applyPendingMigrations());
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

        $user = $this->userService->createUser(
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
}
