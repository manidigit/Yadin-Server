<?php
declare(strict_types=1);

namespace Yadin\Http;

final class Router
{
    private array $routes = [];

    public function get(string $path, callable $handler): void
    {
        $this->routes['GET'][$this->normalize($path)] = $handler;
    }

    public function dispatch(Request $request): Response
    {
        $handler = $this->routes[$request->method][$this->normalize($request->path)] ?? null;

        if ($handler === null) {
            return Response::json(['error' => [
                'code' => 'NOT_FOUND',
                'message' => 'Endpoint not found',
            ]], 404);
        }

        try {
            $response = $handler($request);
            return $response instanceof Response
                ? $response
                : Response::json(['error' => ['code' => 'INTERNAL_ERROR', 'message' => 'Invalid handler response']], 500);
        } catch (\Throwable $exception) {
            error_log((string) $exception);
            return Response::json(['error' => [
                'code' => 'INTERNAL_ERROR',
                'message' => 'An unexpected error occurred',
            ]], 500);
        }
    }

    private function normalize(string $path): string
    {
        $normalized = '/' . trim($path, '/');
        return $normalized === '' ? '/' : $normalized;
    }
}
