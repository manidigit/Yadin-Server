<?php
declare(strict_types=1);

namespace Yadin\Controllers;

use Yadin\Http\ApiException;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Security\RateLimiter;
use Yadin\Services\AdminSetupService;
use Yadin\Services\AuthService;
use Yadin\Services\UserService;
use Yadin\Validation\Validator;

final class AdminUsersController
{
    public function __construct(
        private readonly AuthService $authService,
        private readonly UserService $userService,
        private readonly RateLimiter $rateLimiter,
        private readonly ?AdminSetupService $setupService = null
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

        $user = $this->userService->createUser(
            $actorId,
            $username,
            $email,
            $password,
            $displayName,
            $role,
            $request->remoteIp
        );

        return Response::json(['user' => $user], 201);
    }

    public function list(Request $request): Response
    {
        $cursor = Validator::paginationCursor($request->query);
        $limit = Validator::paginationLimit($request->query, 50, 200);
        $result = $this->userService->listUsers($cursor, $limit);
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
}
