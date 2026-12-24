<?php
declare(strict_types=1);

namespace Yadin\Controllers;

use Yadin\Http\ApiException;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Security\AuditLogger;
use Yadin\Security\RateLimiter;
use Yadin\Services\AuthService;
use Yadin\Services\TokenService;
use Yadin\Validation\Validator;

final class AuthController
{
    public function __construct(
        private readonly AuthService $authService,
        private readonly TokenService $tokenService,
        private readonly RateLimiter $rateLimiter,
        private readonly AuditLogger $auditLogger
    ) {}

    public function login(Request $request): Response
    {
        $this->rateLimiter->hit('auth_login', $request->remoteIp, 15, 300, 300);

        $body = $request->json(32768);
        $identifier = $body['email'] ?? $body['username'] ?? null;
        if (!is_string($identifier) || trim($identifier) === '') {
            throw new ApiException('VALIDATION_ERROR', 'Email or username is required.', 422, ['field' => 'email']);
        }
        $password = Validator::requiredString($body, 'password', 1, 256);
        $deviceUuid = Validator::requiredUuid(
            Validator::requiredString($body, 'deviceUuid', 36, 36),
            'deviceUuid'
        );
        $deviceName = Validator::optionalString($body, 'deviceName', 120);
        $platform = Validator::optionalString($body, 'platform', 40);
        $timeZone = Validator::optionalString($body, 'timeZone', 64);

        $result = $this->authService->login(
            $identifier,
            $password,
            $deviceUuid,
            $deviceName,
            $platform,
            $request->remoteIp,
            $timeZone
        );

        $this->rateLimiter->clear('auth_login', $request->remoteIp);
        return Response::json($result, 200);
    }

    public function config(Request $request): Response
    {
        return Response::json($this->authService->getAuthConfig(), 200);
    }

    public function googleLogin(Request $request): Response
    {
        $this->rateLimiter->hit('auth_google', $request->remoteIp, 20, 300, 300);

        $body = $request->json(32768);
        $idToken = Validator::requiredString($body, 'idToken', 20, 8192);
        $deviceUuid = Validator::requiredUuid(
            Validator::requiredString($body, 'deviceUuid', 36, 36),
            'deviceUuid'
        );
        $deviceName = Validator::optionalString($body, 'deviceName', 120);
        $platform = Validator::optionalString($body, 'platform', 40);
        $timeZone = Validator::optionalString($body, 'timeZone', 64);

        $result = $this->authService->loginWithGoogle(
            $idToken,
            $deviceUuid,
            $deviceName,
            $platform,
            $request->remoteIp,
            $timeZone
        );

        $this->rateLimiter->clear('auth_google', $request->remoteIp);
        return Response::json($result, 200);
    }

    public function refresh(Request $request): Response
    {
        $this->rateLimiter->hit('auth_refresh', $request->remoteIp, 30, 300, 300);

        $body = $request->json(16384);
        $refreshToken = Validator::requiredString($body, 'refreshToken', 32, 512);
        $refreshAttemptIdRaw = Validator::optionalString($body, 'refreshAttemptId', 64);
        $refreshAttemptId = $refreshAttemptIdRaw !== null
            ? Validator::requiredUuid($refreshAttemptIdRaw, 'refreshAttemptId')
            : null;
        $result = $this->tokenService->rotateRefreshToken($refreshToken, $request->remoteIp, $refreshAttemptId);
        return Response::json($result, 200);
    }

    public function logout(Request $request): Response
    {
        $auth = $request->auth ?? throw new ApiException('UNAUTHORIZED', 'Authentication required.', 401);
        $this->tokenService->revokeCurrentSession(
            (int) $auth['userId'],
            (int) $auth['deviceId'],
            (int) $auth['accessTokenId']
        );
        $this->auditLogger->log(
            'logout',
            (int) $auth['userId'],
            (int) $auth['deviceId'],
            'device',
            (string) $auth['deviceUuid'],
            $request->remoteIp
        );
        return Response::empty(204);
    }

    public function logoutAll(Request $request): Response
    {
        $auth = $request->auth ?? throw new ApiException('UNAUTHORIZED', 'Authentication required.', 401);
        $this->tokenService->revokeAllUserSessions((int) $auth['userId']);
        $this->auditLogger->log(
            'logout_all',
            (int) $auth['userId'],
            (int) $auth['deviceId'],
            'user',
            (string) $auth['userPublicId'],
            $request->remoteIp
        );
        return Response::empty(204);
    }

    public function me(Request $request): Response
    {
        $auth = $request->auth ?? throw new ApiException('UNAUTHORIZED', 'Authentication required.', 401);
        $user = $this->authService->getAuthenticatedUserProfile((int) $auth['userId']);
        return Response::json([
            'user' => $user,
            'device' => [
                'id' => $auth['deviceId'],
                'uuid' => $auth['deviceUuid'],
            ],
        ]);
    }

    public function updateTimeZone(Request $request): Response
    {
        $userId = $request->userId();
        $body = $request->json(4096);
        $tz = Validator::requiredString($body, 'timeZone', 1, 64);
        $user = $this->authService->updateOwnTimeZone($userId, $tz);
        return Response::json(['user' => $user]);
    }

    public function devices(Request $request): Response
    {
        $userId = $request->userId();
        $devices = $this->authService->listUserDevices($userId);
        return Response::json(['items' => $devices]);
    }

    public function revokeDevice(Request $request): Response
    {
        $userId = $request->userId();
        $deviceIdRaw = (string) ($request->param('deviceId') ?? '');
        if (!ctype_digit($deviceIdRaw)) {
            throw new ApiException('VALIDATION_ERROR', 'Invalid deviceId.', 422, ['field' => 'deviceId']);
        }
        $deviceId = (int) $deviceIdRaw;

        $revoked = $this->tokenService->revokeDeviceForUser($userId, $deviceId);
        if (!$revoked) {
            throw new ApiException('NOT_FOUND', 'Device not found.', 404);
        }

        $this->auditLogger->log(
            'device_revoked',
            $userId,
            $request->auth['deviceId'] ?? null,
            'device',
            (string) $deviceId,
            $request->remoteIp
        );

        return Response::empty(204);
    }

    public function getProfile(Request $request): Response
    {
        $userId = $request->userId();
        $data = $this->authService->getOwnProfile($userId);
        return Response::json($data, 200);
    }

    public function updateProfile(Request $request): Response
    {
        $userId = $request->userId();
        $body = $request->json(32768);
        $data = $this->authService->updateOwnProfile($userId, $body, $request->remoteIp);
        return Response::json($data, 200);
    }
}
