<?php
declare(strict_types=1);

namespace Yadin\Middleware;

use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Support\Env;

/**
 * Strict CORS middleware:
 * - Only reflects origins explicitly listed in CORS_ALLOWED_ORIGIN (comma-separated).
 * - Never emits wildcard '*' on authenticated endpoints or when Authorization is present.
 * - Always adds Vary: Origin when CORS headers are attached.
 */
final class CorsMiddleware
{
    /** @var list<string> */
    private readonly array $allowedOrigins;

    /**
     * @param list<string>|null $allowedOriginsOverride
     */
    public function __construct(?array $allowedOriginsOverride = null)
    {
        if ($allowedOriginsOverride !== null) {
            $rawList = $allowedOriginsOverride;
        } else {
            $raw = trim((string) (Env::get('CORS_ALLOWED_ORIGIN', '') ?? ''));
            $rawList = $raw === '' ? [] : explode(',', $raw);
        }

        $clean = [];
        foreach ($rawList as $item) {
            $origin = rtrim(trim($item), '/');
            // Never permit wildcard '*' in allowlist for an authenticated API
            if ($origin !== '' && $origin !== '*' && preg_match('#^https?://[a-zA-Z0-9.-]+(:\d+)?$#', $origin) === 1) {
                $clean[] = $origin;
            }
        }
        $this->allowedOrigins = array_values(array_unique($clean));
    }

    public function __invoke(Request $request, callable $next): Response
    {
        $origin = $request->header('origin');
        $normalizedOrigin = $origin !== null ? rtrim(trim($origin), '/') : null;
        $isAllowed = $normalizedOrigin !== null && in_array($normalizedOrigin, $this->allowedOrigins, true);

        $response = $next($request);

        if (!$isAllowed || $normalizedOrigin === null) {
            return $response;
        }

        $corsHeaders = [
            'Access-Control-Allow-Origin' => $normalizedOrigin,
            'Vary' => 'Origin',
            'Access-Control-Allow-Methods' => 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
            'Access-Control-Allow-Headers' => 'Authorization, Content-Type, X-Bootstrap-Token',
            'Access-Control-Max-Age' => '600',
        ];

        return $response->withHeaders($corsHeaders);
    }
}
