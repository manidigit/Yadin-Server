<?php
declare(strict_types=1);

namespace Yadin\Http;

final class Request
{
    public function __construct(
        public readonly string $method,
        public readonly string $path,
        public readonly array $query,
        public readonly array $headers,
        public readonly string $body
    ) {}

    public static function fromGlobals(): self
    {
        $uri = (string) ($_SERVER['REQUEST_URI'] ?? '/');
        $path = parse_url($uri, PHP_URL_PATH) ?: '/';
        $script = str_replace('\\', '/', dirname((string) ($_SERVER['SCRIPT_NAME'] ?? '/index.php')));

        if ($script !== '/' && str_starts_with($path, $script)) {
            $path = substr($path, strlen($script)) ?: '/';
        }

        $headers = function_exists('getallheaders') ? (getallheaders() ?: []) : [];

        return new self(
            strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET')),
            '/' . trim($path, '/'),
            $_GET,
            $headers,
            (string) file_get_contents('php://input')
        );
    }
}
