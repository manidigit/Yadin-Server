<?php
declare(strict_types=1);

namespace Yadin\Http;

use Yadin\Support\Uuid;

final class Router
{
    /**
     * @var list<array{
     *   method: string,
     *   pattern: string,
     *   regex: string,
     *   paramNames: list<string>,
     *   handler: callable,
     *   middleware: list<callable>
     * }>
     */
    private array $routes = [];

    /** @var list<callable> */
    private array $globalMiddleware = [];

    /** @var (callable(\Throwable, Request, string, string): void)|null */
    private $unexpectedErrorHandler = null;

    public function use(callable $middleware): void
    {
        $this->globalMiddleware[] = $middleware;
    }

    /**
     * Registers an optional observer invoked on unexpected Throwable errors inside route/global pipelines.
     *
     * @param (callable(\Throwable, Request, string, string): void)|null $handler
     */
    public function setUnexpectedErrorHandler(?callable $handler): void
    {
        $this->unexpectedErrorHandler = $handler;
    }

    /**
     * @param list<callable> $middleware
     */
    public function get(string $path, callable $handler, array $middleware = []): void
    {
        $this->add('GET', $path, $handler, $middleware);
    }

    /**
     * @param list<callable> $middleware
     */
    public function post(string $path, callable $handler, array $middleware = []): void
    {
        $this->add('POST', $path, $handler, $middleware);
    }

    /**
     * @param list<callable> $middleware
     */
    public function put(string $path, callable $handler, array $middleware = []): void
    {
        $this->add('PUT', $path, $handler, $middleware);
    }

    /**
     * @param list<callable> $middleware
     */
    public function patch(string $path, callable $handler, array $middleware = []): void
    {
        $this->add('PATCH', $path, $handler, $middleware);
    }

    /**
     * @param list<callable> $middleware
     */
    public function delete(string $path, callable $handler, array $middleware = []): void
    {
        $this->add('DELETE', $path, $handler, $middleware);
    }

    /**
     * @param list<callable> $middleware
     */
    public function add(string $method, string $path, callable $handler, array $middleware = []): void
    {
        $normalized = $this->normalize($path);
        [$regex, $paramNames] = $this->compilePattern($normalized);
        $this->routes[] = [
            'method' => strtoupper($method),
            'pattern' => $normalized,
            'regex' => $regex,
            'paramNames' => $paramNames,
            'handler' => $handler,
            'middleware' => $middleware,
        ];
    }

    public function dispatch(Request $request): Response
    {
        $path = $this->normalize($request->path);
        $method = strtoupper($request->method);
        $correlationId = Uuid::v4();

        $matchedRoute = null;
        $matchedParams = [];
        $allowedMethods = [];

        foreach ($this->routes as $route) {
            if (preg_match($route['regex'], $path, $matches) === 1) {
                $allowedMethods[$route['method']] = true;
                if ($route['method'] === $method && $matchedRoute === null) {
                    $matchedRoute = $route;
                    foreach ($route['paramNames'] as $name) {
                        $matchedParams[$name] = rawurldecode($matches[$name] ?? '');
                    }
                }
            }
        }

        $errorHandler = $this->unexpectedErrorHandler;
        $coreDispatch = static function (Request $req) use ($matchedRoute, $matchedParams, $allowedMethods, $method, $correlationId, $errorHandler): Response {
            if ($matchedRoute === null) {
                if ($allowedMethods !== []) {
                    if ($method === 'OPTIONS') {
                        return Response::empty(204, [
                            'Allow' => implode(', ', array_keys($allowedMethods)),
                        ]);
                    }
                    return Response::error(
                        'METHOD_NOT_ALLOWED',
                        'HTTP method not allowed for this endpoint.',
                        405,
                        ['allowedMethods' => array_keys($allowedMethods)],
                        $correlationId,
                        ['Allow' => implode(', ', array_keys($allowedMethods))]
                    );
                }
                return Response::error('NOT_FOUND', 'Endpoint not found.', 404, [], $correlationId);
            }

            $boundRequest = $req->withRouteParams($matchedParams)->withCorrelationId($correlationId);
            $coreHandler = $matchedRoute['handler'];

            $next = static function (Request $innerReq) use ($coreHandler): Response {
                $response = $coreHandler($innerReq);
                if (!$response instanceof Response) {
                    throw new \RuntimeException('Route handler did not return a Response instance.');
                }
                return $response;
            };

            foreach (array_reverse($matchedRoute['middleware']) as $mw) {
                $currentNext = $next;
                $next = static function (Request $innerReq) use ($mw, $currentNext): Response {
                    $res = $mw($innerReq, $currentNext);
                    if (!$res instanceof Response) {
                        throw new \RuntimeException('Middleware did not return a Response instance.');
                    }
                    return $res;
                };
            }

            try {
                return $next($boundRequest);
            } catch (ApiException $e) {
                return Response::error($e->errorCode, $e->getMessage(), $e->statusCode, $e->details, $correlationId);
            } catch (\Throwable $e) {
                error_log(sprintf('[Yadin][%s] %s: %s', $correlationId, $e::class, $e->getMessage()));
                if ($errorHandler !== null) {
                    try {
                        $errorHandler($e, $boundRequest, $correlationId, 'router:route_pipeline');
                    } catch (\Throwable $handlerError) {
                        error_log('[Yadin][Router] Unexpected error handler failed: ' . $handlerError::class);
                    }
                }
                return Response::error(
                    'INTERNAL_ERROR',
                    'An unexpected internal error occurred.',
                    500,
                    [],
                    $correlationId
                );
            }
        };

        $pipeline = $coreDispatch;
        foreach (array_reverse($this->globalMiddleware) as $mw) {
            $currentNext = $pipeline;
            $pipeline = static function (Request $req) use ($mw, $currentNext): Response {
                $res = $mw($req, $currentNext);
                if (!$res instanceof Response) {
                    throw new \RuntimeException('Global middleware did not return a Response instance.');
                }
                return $res;
            };
        }

        try {
            return $pipeline($request);
        } catch (ApiException $e) {
            return Response::error($e->errorCode, $e->getMessage(), $e->statusCode, $e->details, $correlationId);
        } catch (\Throwable $e) {
            error_log(sprintf('[Yadin][%s] %s: %s', $correlationId, $e::class, $e->getMessage()));
            if ($errorHandler !== null) {
                try {
                    $errorHandler($e, $request, $correlationId, 'router:global_pipeline');
                } catch (\Throwable $handlerError) {
                    error_log('[Yadin][Router] Unexpected error handler failed: ' . $handlerError::class);
                }
            }
            return Response::error(
                'INTERNAL_ERROR',
                'An unexpected internal error occurred.',
                500,
                [],
                $correlationId
            );
        }
    }

    private function normalize(string $path): string
    {
        $normalized = '/' . trim($path, '/');
        return $normalized === '' ? '/' : $normalized;
    }

    /**
     * @return array{0: string, 1: list<string>}
     */
    private function compilePattern(string $pattern): array
    {
        $paramNames = [];
        $regex = preg_replace_callback(
            '/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/',
            static function (array $m) use (&$paramNames): string {
                $paramNames[] = $m[1];
                return '(?P<' . $m[1] . '>[^/]+)';
            },
            $pattern
        );
        return ['#^' . $regex . '$#', $paramNames];
    }
}
