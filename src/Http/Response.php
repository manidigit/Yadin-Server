<?php
declare(strict_types=1);

namespace Yadin\Http;

final class Response
{
    /**
     * @param array<string, string> $headers
     */
    public function __construct(
        private readonly int $status,
        private readonly array $headers,
        private readonly string $body,
        private readonly ?string $streamFilePath = null
    ) {}

    /**
     * @param array<string, mixed> $data
     * @param array<string, string> $extraHeaders
     */
    public static function json(array $data, int $status = 200, array $extraHeaders = []): self
    {
        $headers = array_merge([
            'Content-Type' => 'application/json; charset=utf-8',
            'Cache-Control' => 'no-store',
            'X-Content-Type-Options' => 'nosniff',
            'X-Frame-Options' => 'DENY',
            'Referrer-Policy' => 'no-referrer',
        ], $extraHeaders);

        $encoded = json_encode(
            $data,
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE
        );

        return new self($status, $headers, $encoded !== false ? $encoded : '{}');
    }

    /**
     * @param array<string, string> $extraHeaders
     */
    public static function html(string $html, int $status = 200, array $extraHeaders = []): self
    {
        $headers = array_merge([
            'Content-Type' => 'text/html; charset=utf-8',
            'Cache-Control' => 'no-cache, no-store, must-revalidate',
            'X-Content-Type-Options' => 'nosniff',
            'X-Frame-Options' => 'DENY',
            'Referrer-Policy' => 'no-referrer',
            'Permissions-Policy' => 'camera=(), microphone=(), geolocation=()',
            'Content-Security-Policy' => "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data: https://*.googleusercontent.com; font-src 'self' data:; connect-src 'self' https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; manifest-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
        ], $extraHeaders);

        return new self($status, $headers, $html);
    }

    /**
     * @param array<string, mixed> $details
     * @param array<string, string> $extraHeaders
     */
    public static function error(
        string $code,
        string $message,
        int $status = 400,
        array $details = [],
        ?string $correlationId = null,
        array $extraHeaders = []
    ): self {
        $error = [
            'code' => $code,
            'message' => $message,
            'details' => $details === [] ? new \stdClass() : $details,
        ];
        if ($correlationId !== null && $correlationId !== '') {
            $error['correlationId'] = $correlationId;
        }
        return self::json(['error' => $error], $status, $extraHeaders);
    }

    /**
     * @param array<string, string> $extraHeaders
     */
    public static function empty(int $status = 204, array $extraHeaders = []): self
    {
        $headers = array_merge([
            'Cache-Control' => 'no-store',
            'X-Content-Type-Options' => 'nosniff',
        ], $extraHeaders);
        return new self($status, $headers, '');
    }

    /**
     * @param array<string, string> $extraHeaders
     */
    public static function fileDownload(
        string $filePath,
        string $contentType,
        string $downloadFilename,
        array $extraHeaders = []
    ): self {
        $size = is_file($filePath) ? (string) filesize($filePath) : '0';
        $headers = array_merge([
            'Content-Type' => $contentType,
            'Content-Disposition' => 'attachment; filename="' . basename($downloadFilename) . '"',
            'Content-Length' => $size,
            'Cache-Control' => 'no-store',
            'X-Content-Type-Options' => 'nosniff',
        ], $extraHeaders);

        return new self(200, $headers, '', $filePath);
    }

    public function status(): int
    {
        return $this->status;
    }

    public function header(string $name): ?string
    {
        foreach ($this->headers as $k => $v) {
            if (strcasecmp($k, $name) === 0) {
                return $v;
            }
        }
        return null;
    }

    /**
     * @param array<string, string> $extraHeaders
     */
    public function withHeaders(array $extraHeaders): self
    {
        if ($extraHeaders === []) {
            return $this;
        }
        $merged = $this->headers;
        foreach ($extraHeaders as $name => $value) {
            foreach (array_keys($merged) as $existing) {
                if (strcasecmp($existing, $name) === 0) {
                    unset($merged[$existing]);
                }
            }
            $merged[$name] = $value;
        }
        return new self($this->status, $merged, $this->body, $this->streamFilePath);
    }

    public function body(): string
    {
        return $this->body;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function jsonBody(): ?array
    {
        if ($this->body === '') {
            return null;
        }
        $decoded = json_decode($this->body, true);
        return is_array($decoded) ? $decoded : null;
    }

    public function send(): void
    {
        $headers = $this->headers;
        $body = $this->body;

        if (
            $this->streamFilePath === null
            && strlen($body) >= 1024
            && $this->header('Content-Encoding') === null
            && function_exists('gzencode')
            && !ini_get('zlib.output_compression')
            && stripos((string) ($_SERVER['HTTP_ACCEPT_ENCODING'] ?? ''), 'gzip') !== false
            && self::isCompressibleContentType($this->header('Content-Type'))
        ) {
            $compressed = gzencode($body, 6);
            if (is_string($compressed) && strlen($compressed) < strlen($body)) {
                $body = $compressed;
                $headers['Content-Encoding'] = 'gzip';
                $headers['Content-Length'] = (string) strlen($compressed);
                $existingVary = $this->header('Vary');
                if ($existingVary === null || $existingVary === '') {
                    $headers['Vary'] = 'Accept-Encoding';
                } elseif (stripos($existingVary, 'Accept-Encoding') === false) {
                    $headers['Vary'] = $existingVary . ', Accept-Encoding';
                }
            }
        }

        http_response_code($this->status);
        foreach ($headers as $name => $value) {
            header($name . ': ' . $value);
        }
        if ($this->streamFilePath !== null) {
            readfile($this->streamFilePath);
            return;
        }
        echo $body;
    }

    private static function isCompressibleContentType(?string $contentType): bool
    {
        if ($contentType === null || $contentType === '') {
            return false;
        }
        $lower = strtolower($contentType);
        foreach (['application/json', 'text/html', 'text/plain', 'text/css', 'application/javascript', 'text/javascript'] as $prefix) {
            if (str_contains($lower, $prefix)) {
                return true;
            }
        }
        return false;
    }
}
