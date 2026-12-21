<?php
declare(strict_types=1);

namespace Yadin\Http;

use Yadin\Support\Env;

final class Request
{
    public const DEFAULT_MAX_BODY_BYTES = 2097152; // 2 MiB

    /** @var array<string, string> */
    private array $normalizedHeaders;

    /** @var array<string, mixed>|null */
    private ?array $parsedJson = null;

    /**
     * @param array<string, mixed> $query
     * @param array<string, string> $headers
     * @param array<string, string> $routeParams
     * @param array<string, mixed>|null $auth
     */
    public function __construct(
        public readonly string $method,
        public readonly string $path,
        public readonly array $query,
        public readonly array $headers,
        public readonly string $body,
        public readonly string $remoteIp = '127.0.0.1',
        public readonly array $routeParams = [],
        public readonly ?array $auth = null,
        public readonly string $correlationId = ''
    ) {
        $normalized = [];
        foreach ($headers as $k => $v) {
            $normalized[strtolower((string) $k)] = (string) $v;
        }
        $this->normalizedHeaders = $normalized;
    }

    public static function fromGlobals(): self
    {
        $uri = (string) ($_SERVER['REQUEST_URI'] ?? '/');
        $path = parse_url($uri, PHP_URL_PATH) ?: '/';
        $script = str_replace('\\', '/', dirname((string) ($_SERVER['SCRIPT_NAME'] ?? '/index.php')));

        if ($script !== '/' && str_starts_with($path, $script)) {
            $path = substr($path, strlen($script)) ?: '/';
        }

        $headers = function_exists('getallheaders') ? (getallheaders() ?: []) : [];
        if ($headers === []) {
            foreach ($_SERVER as $key => $value) {
                if (str_starts_with($key, 'HTTP_')) {
                    $name = str_replace('_', '-', strtolower(substr($key, 5)));
                    $headers[$name] = (string) $value;
                }
            }
            if (isset($_SERVER['CONTENT_TYPE'])) {
                $headers['content-type'] = (string) $_SERVER['CONTENT_TYPE'];
            }
        }

        // Apache/cPanel sometimes moves Authorization into REDIRECT_HTTP_AUTHORIZATION
        if (!isset($headers['Authorization']) && !isset($headers['authorization'])) {
            $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? null;
            if (is_string($authHeader) && $authHeader !== '') {
                $headers['authorization'] = $authHeader;
            }
        }

        $remoteIp = self::resolveClientIp();

        return new self(
            strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET')),
            '/' . trim($path, '/'),
            $_GET,
            $headers,
            (string) file_get_contents('php://input'),
            $remoteIp
        );
    }

    private static function resolveClientIp(): string
    {
        $remote = (string) ($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1');
        $trustedRaw = trim((string) (Env::get('TRUSTED_PROXY_IPS', '') ?? ''));
        if ($trustedRaw !== '') {
            $trusted = array_map('trim', explode(',', $trustedRaw));
            if (in_array($remote, $trusted, true)) {
                $xff = (string) ($_SERVER['HTTP_X_FORWARDED_FOR'] ?? '');
                if ($xff !== '') {
                    $first = trim(explode(',', $xff)[0]);
                    if (filter_var($first, FILTER_VALIDATE_IP) !== false) {
                        return $first;
                    }
                }
            }
        }
        return filter_var($remote, FILTER_VALIDATE_IP) !== false ? $remote : '0.0.0.0';
    }

    public function header(string $name): ?string
    {
        return $this->normalizedHeaders[strtolower($name)] ?? null;
    }

    public function bearerToken(): ?string
    {
        $auth = $this->header('authorization');
        if ($auth === null) {
            return null;
        }
        if (preg_match('/^\s*Bearer\s+(\S+)\s*$/i', $auth, $matches) !== 1) {
            return null;
        }
        return $matches[1];
    }

    /**
     * @param array<string, string> $params
     */
    public function withRouteParams(array $params): self
    {
        return new self(
            $this->method,
            $this->path,
            $this->query,
            $this->headers,
            $this->body,
            $this->remoteIp,
            $params,
            $this->auth,
            $this->correlationId
        );
    }

    /**
     * @param array<string, mixed> $auth
     */
    public function withAuth(array $auth): self
    {
        return new self(
            $this->method,
            $this->path,
            $this->query,
            $this->headers,
            $this->body,
            $this->remoteIp,
            $this->routeParams,
            $auth,
            $this->correlationId
        );
    }

    public function withCorrelationId(string $correlationId): self
    {
        return new self(
            $this->method,
            $this->path,
            $this->query,
            $this->headers,
            $this->body,
            $this->remoteIp,
            $this->routeParams,
            $this->auth,
            $correlationId
        );
    }

    public function param(string $name): ?string
    {
        return $this->routeParams[$name] ?? null;
    }

    public function userId(): int
    {
        if ($this->auth === null || !isset($this->auth['userId'])) {
            throw new ApiException('UNAUTHORIZED', 'Authentication is required.', 401);
        }
        return (int) $this->auth['userId'];
    }

    /**
     * @return array<string, mixed>
     */
    public function json(int $maxBytes = self::DEFAULT_MAX_BODY_BYTES, bool $requireJsonContentType = true): array
    {
        if ($this->parsedJson !== null) {
            return $this->parsedJson;
        }

        if (strlen($this->body) > $maxBytes) {
            throw new ApiException('PAYLOAD_TOO_LARGE', 'Request payload exceeds maximum allowed size.', 413);
        }

        if ($requireJsonContentType) {
            $contentType = $this->header('content-type') ?? '';
            $mediaType = strtolower(trim(explode(';', $contentType)[0]));
            if ($mediaType !== 'application/json') {
                throw new ApiException('UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json.', 415);
            }
        }

        if (trim($this->body) === '') {
            throw new ApiException('VALIDATION_ERROR', 'Request JSON body cannot be empty.', 400);
        }

        try {
            $decoded = json_decode($this->body, true, 64, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw new ApiException('MALFORMED_JSON', 'Request body is not valid JSON.', 400);
        }

        $trimmedBody = trim($this->body);
        if (!is_array($decoded) || ($decoded !== [] && array_is_list($decoded)) || !str_starts_with($trimmedBody, '{')) {
            throw new ApiException('VALIDATION_ERROR', 'Request body must be a JSON object.', 400);
        }

        $this->parsedJson = $decoded;
        return $this->parsedJson;
    }
}
