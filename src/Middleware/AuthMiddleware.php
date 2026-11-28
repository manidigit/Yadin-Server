<?php
declare(strict_types=1);

namespace Yadin\Middleware;

use Yadin\Http\ApiException;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Services\TokenService;

final class AuthMiddleware
{
    public function __construct(private readonly TokenService $tokenService) {}

    public function __invoke(Request $request, callable $next): Response
    {
        $token = $request->bearerToken();
        if ($token === null || $token === '') {
            throw new ApiException('UNAUTHORIZED', 'Bearer access token is required.', 401);
        }

        $auth = $this->tokenService->validateAccessToken($token);
        return $next($request->withAuth($auth));
    }
}
