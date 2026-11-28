<?php
declare(strict_types=1);

namespace Yadin\Middleware;

use Yadin\Http\ApiException;
use Yadin\Http\Request;
use Yadin\Http\Response;

final class AdminMiddleware
{
    public function __invoke(Request $request, callable $next): Response
    {
        if ($request->auth === null) {
            throw new ApiException('UNAUTHORIZED', 'Authentication is required.', 401);
        }
        if (($request->auth['role'] ?? '') !== 'admin') {
            throw new ApiException('FORBIDDEN', 'Administrator privileges are required.', 403);
        }
        return $next($request);
    }
}
