<?php
declare(strict_types=1);

namespace Yadin\Middleware;

use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Security\RateLimiter;

final class RateLimitMiddleware
{
    public function __construct(
        private readonly RateLimiter $rateLimiter,
        private readonly string $bucket,
        private readonly int $maxAttempts,
        private readonly int $windowSeconds,
        private readonly int $blockSeconds = 300
    ) {}

    public function __invoke(Request $request, callable $next): Response
    {
        $subject = $request->auth !== null
            ? 'u:' . (string) $request->auth['userId']
            : 'ip:' . $request->remoteIp;
        $this->rateLimiter->hit($this->bucket, $subject, $this->maxAttempts, $this->windowSeconds, $this->blockSeconds);
        return $next($request);
    }
}
