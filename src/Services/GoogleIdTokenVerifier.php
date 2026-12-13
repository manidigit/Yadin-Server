<?php
declare(strict_types=1);

namespace Yadin\Services;

use Closure;
use Yadin\Http\ApiException;
use Yadin\Support\Env;

/**
 * Verifies Google OIDC ID tokens locally using RS256 and Google's JWKS public keys.
 * Zero external dependencies; caches JWKS in STORAGE_PATH with automatic kid-miss refresh.
 */
final class GoogleIdTokenVerifier
{
    private const JWKS_URLS = [
        'https://www.googleapis.com/oauth2/v3/certs',
        'https://oauth2.googleapis.com/certs',
        'https://www.googleapis.com/oauth2/v1/certs',
    ];
    private const JWKS_TTL_SECONDS = 3600;
    private const ALLOWED_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

    /** @var ?Closure(bool): array<string, mixed> */
    private readonly ?Closure $jwksProvider;
    /** @var ?Closure(): int */
    private readonly ?Closure $clock;
    /** @var ?Closure(string): ?string */
    private readonly ?Closure $urlFetcher;

    /**
     * @param ?callable(bool): array<string, mixed> $jwksProvider
     * @param ?callable(): int $clock
     * @param ?list<string> $allowedClientIdsOverride
     * @param ?callable(string): ?string $urlFetcher
     */
    public function __construct(
        ?callable $jwksProvider = null,
        ?callable $clock = null,
        private readonly ?array $allowedClientIdsOverride = null,
        private readonly ?string $storagePath = null,
        ?callable $urlFetcher = null
    ) {
        $this->jwksProvider = $jwksProvider !== null ? Closure::fromCallable($jwksProvider) : null;
        $this->clock = $clock !== null ? Closure::fromCallable($clock) : null;
        $this->urlFetcher = $urlFetcher !== null ? Closure::fromCallable($urlFetcher) : null;
    }

    public function getWebClientId(): ?string
    {
        $val = trim((string) (Env::get('GOOGLE_WEB_CLIENT_ID', '') ?? ''));
        return $val !== '' ? $val : null;
    }

    /**
     * @return list<string>
     */
    public function getAllowedClientIds(): array
    {
        if ($this->allowedClientIdsOverride !== null) {
            return array_values(array_unique(array_filter(array_map('trim', $this->allowedClientIdsOverride), static fn(string $v): bool => $v !== '')));
        }

        $ids = [];
        $webId = $this->getWebClientId();
        if ($webId !== null) {
            $ids[] = $webId;
        }
        $extra = trim((string) (Env::get('GOOGLE_ALLOWED_CLIENT_IDS', '') ?? ''));
        if ($extra !== '') {
            foreach (explode(',', $extra) as $part) {
                $clean = trim($part);
                if ($clean !== '') {
                    $ids[] = $clean;
                }
            }
        }
        return array_values(array_unique($ids));
    }

    public function isConfigured(): bool
    {
        return $this->getAllowedClientIds() !== [];
    }

    /**
     * Verifies a Google ID token and returns normalized claims.
     *
     * @return array{sub: string, email: string, name: string, picture: ?string}
     */
    public function verify(string $idToken): array
    {
        $allowedClientIds = $this->getAllowedClientIds();
        if ($allowedClientIds === []) {
            throw new ApiException('GOOGLE_AUTH_DISABLED', 'Google Sign-In is not configured on this server.', 503);
        }

        $parts = explode('.', trim($idToken));
        if (count($parts) !== 3) {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'Malformed Google ID token.', 401);
        }
        [$headerB64, $payloadB64, $sigB64] = $parts;

        $headerJson = self::base64UrlDecode($headerB64);
        $payloadJson = self::base64UrlDecode($payloadB64);
        $signature = self::base64UrlDecode($sigB64);
        if ($headerJson === null || $payloadJson === null || $signature === null || $signature === '') {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'Invalid Google ID token encoding.', 401);
        }

        $header = json_decode($headerJson, true);
        $payload = json_decode($payloadJson, true);
        if (!is_array($header) || !is_array($payload)) {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'Invalid Google ID token JSON.', 401);
        }

        if (($header['alg'] ?? null) !== 'RS256') {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'Unsupported Google ID token algorithm.', 401);
        }
        $kid = isset($header['kid']) && is_string($header['kid']) ? trim($header['kid']) : '';
        if ($kid === '') {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'Missing Google key identifier.', 401);
        }

        $jwk = $this->findJwkByKid($kid);
        if ($jwk === null) {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'Unrecognized Google signing key.', 401);
        }

        $pem = self::jwkToPem($jwk);
        $pubKey = openssl_pkey_get_public($pem);
        if ($pubKey === false) {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'Invalid Google verification key.', 401);
        }

        $verified = openssl_verify($headerB64 . '.' . $payloadB64, $signature, $pubKey, OPENSSL_ALGO_SHA256);
        if ($verified !== 1) {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'Google ID token signature verification failed.', 401);
        }

        $now = $this->clock !== null ? (int) ($this->clock)() : time();

        $iss = isset($payload['iss']) && is_string($payload['iss']) ? trim($payload['iss']) : '';
        if (!in_array($iss, self::ALLOWED_ISSUERS, true)) {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'Invalid Google token issuer.', 401);
        }

        $aud = $payload['aud'] ?? null;
        if (!is_string($aud) || !in_array(trim($aud), $allowedClientIds, true)) {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'Google token audience does not match this application.', 401);
        }

        $exp = $payload['exp'] ?? null;
        if (!is_numeric($exp) || (int) $exp < ($now - 60)) {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'Google ID token has expired.', 401);
        }

        if (isset($payload['iat']) && is_numeric($payload['iat']) && (int) $payload['iat'] > ($now + 300)) {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'Google ID token issued-at timestamp is invalid.', 401);
        }

        $sub = isset($payload['sub']) && is_string($payload['sub']) ? trim($payload['sub']) : '';
        if ($sub === '' || strlen($sub) > 64) {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'Missing or invalid Google subject identifier.', 401);
        }

        $emailVerifiedRaw = $payload['email_verified'] ?? false;
        $emailVerified = $emailVerifiedRaw === true || $emailVerifiedRaw === 'true' || $emailVerifiedRaw === 1 || $emailVerifiedRaw === '1';
        $email = isset($payload['email']) && is_string($payload['email']) ? strtolower(trim($payload['email'])) : '';
        if (!$emailVerified || $email === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'A verified Google email address is required.', 401);
        }

        $name = isset($payload['name']) && is_string($payload['name']) ? trim($payload['name']) : '';
        if ($name === '') {
            $name = explode('@', $email, 2)[0] ?: 'Yadin User';
        }
        $picture = isset($payload['picture']) && is_string($payload['picture']) && trim($payload['picture']) !== ''
            ? trim($payload['picture'])
            : null;

        return [
            'sub' => $sub,
            'email' => $email,
            'name' => mb_substr($name, 0, 120, 'UTF-8'),
            'picture' => $picture,
        ];
    }

    /**
     * @return ?array<string, mixed>
     */
    private function findJwkByKid(string $kid): ?array
    {
        $jwks = $this->loadJwks(false);
        $match = self::selectKey($jwks, $kid);
        if ($match !== null) {
            return $match;
        }
        // Key rotation fallback: force refresh once if kid wasn't in cache
        $fresh = $this->loadJwks(true);
        return self::selectKey($fresh, $kid);
    }

    /**
     * @param array<string, mixed> $jwks
     * @return ?array<string, mixed>
     */
    private static function selectKey(array $jwks, string $kid): ?array
    {
        $keys = $jwks['keys'] ?? null;
        if (!is_array($keys)) {
            return null;
        }
        foreach ($keys as $key) {
            if (is_array($key) && ($key['kid'] ?? null) === $kid && ($key['kty'] ?? null) === 'RSA') {
                return $key;
            }
        }
        return null;
    }

    /**
     * @return array<string, mixed>
     */
    private function loadJwks(bool $forceRefresh): array
    {
        if ($this->jwksProvider !== null) {
            $data = ($this->jwksProvider)($forceRefresh);
            return is_array($data) ? $data : ['keys' => []];
        }

        $cacheFile = $this->resolveCacheFile();
        $now = $this->clock !== null ? (int) ($this->clock)() : time();

        $cachedPayload = null;
        if ($cacheFile !== null && is_file($cacheFile) && is_readable($cacheFile)) {
            $raw = @file_get_contents($cacheFile);
            if (is_string($raw) && $raw !== '') {
                $decoded = json_decode($raw, true);
                if (is_array($decoded) && isset($decoded['keys']) && is_array($decoded['keys']) && $decoded['keys'] !== []) {
                    $cachedPayload = $decoded;
                    $fetchedAt = (int) ($decoded['fetchedAt'] ?? 0);
                    if (!$forceRefresh && ($now - $fetchedAt) < self::JWKS_TTL_SECONDS) {
                        return $decoded;
                    }
                }
            }
        }

        $parsed = null;
        foreach (self::JWKS_URLS as $url) {
            $freshRaw = $this->urlFetcher !== null
                ? ($this->urlFetcher)($url)
                : $this->httpGet($url);
            if (!is_string($freshRaw) || $freshRaw === '') {
                continue;
            }
            $candidate = self::parseGoogleCertsPayload($freshRaw);
            if ($candidate !== null) {
                $parsed = $candidate;
                break;
            }
            error_log('GoogleIdTokenVerifier: unexpected non-JWKS payload from ' . $url);
        }

        if ($parsed === null) {
            if (!$forceRefresh && $cachedPayload !== null) {
                error_log('GoogleIdTokenVerifier: serving cached Google JWKS after live refresh failure.');
                return $cachedPayload;
            }
            throw new ApiException('GOOGLE_AUTH_UNAVAILABLE', 'Unable to reach Google authentication keys right now.', 503);
        }

        if ($cacheFile !== null) {
            $dir = dirname($cacheFile);
            if (is_dir($dir) || @mkdir($dir, 0755, true)) {
                @file_put_contents(
                    $cacheFile,
                    json_encode(['fetchedAt' => $now, 'keys' => $parsed['keys']], JSON_UNESCAPED_SLASHES)
                );
            }
        }

        return $parsed;
    }

    /**
     * Parses either Google v3 JWKS (`{"keys": [...]}`) or v1 X.509 PEM certificate map (`{"<kid>": "-----BEGIN CERTIFICATE-----..."}`).
     *
     * @return ?array{keys: list<array<string, mixed>>}
     */
    public static function parseGoogleCertsPayload(string $raw): ?array
    {
        $parsed = json_decode($raw, true);
        if (!is_array($parsed)) {
            return null;
        }

        if (isset($parsed['keys']) && is_array($parsed['keys'])) {
            $validKeys = array_values(array_filter(
                $parsed['keys'],
                static fn(mixed $k): bool => is_array($k) && isset($k['kid'], $k['kty']) && is_string($k['kid']) && $k['kid'] !== ''
            ));
            return $validKeys !== [] ? ['keys' => $validKeys] : null;
        }

        $converted = [];
        foreach ($parsed as $kid => $pem) {
            if (!is_string($kid) || $kid === '' || !is_string($pem) || !str_contains($pem, 'BEGIN CERTIFICATE')) {
                continue;
            }
            $pubKey = @openssl_pkey_get_public($pem);
            if ($pubKey === false) {
                continue;
            }
            $details = openssl_pkey_get_details($pubKey);
            if (!is_array($details) || !isset($details['rsa']['n'], $details['rsa']['e'])) {
                continue;
            }
            $converted[] = [
                'kid' => $kid,
                'kty' => 'RSA',
                'alg' => 'RS256',
                'use' => 'sig',
                'n' => self::base64UrlEncode($details['rsa']['n']),
                'e' => self::base64UrlEncode($details['rsa']['e']),
            ];
        }

        return $converted !== [] ? ['keys' => $converted] : null;
    }

    private function resolveCacheFile(): ?string
    {
        $base = $this->storagePath ?? Env::get('STORAGE_PATH');
        if (!is_string($base) || trim($base) === '') {
            if (!defined('YADIN_ROOT')) {
                return null;
            }
            $base = rtrim((string) YADIN_ROOT, '/\\') . '/storage';
        }
        $clean = rtrim(trim($base), '/\\');
        if (!str_starts_with($clean, '/') && !preg_match('/^[A-Za-z]:[\\\\\\/]/', $clean) && defined('YADIN_ROOT')) {
            $clean = rtrim((string) YADIN_ROOT, '/\\') . '/' . $clean;
        }
        return $clean . '/cache/google_jwks.json';
    }

    private function httpGet(string $url): ?string
    {
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            if ($ch !== false) {
                $opts = [
                    CURLOPT_RETURNTRANSFER => true,
                    CURLOPT_CONNECTTIMEOUT => 5,
                    CURLOPT_TIMEOUT => 8,
                    CURLOPT_FOLLOWLOCATION => true,
                    CURLOPT_MAXREDIRS => 3,
                    CURLOPT_USERAGENT => 'Yadin-Auth/1.0',
                    CURLOPT_HTTPHEADER => ['Accept: application/json'],
                    CURLOPT_SSL_VERIFYPEER => true,
                    CURLOPT_SSL_VERIFYHOST => 2,
                ];
                if (defined('CURLPROTO_HTTPS')) {
                    $opts[CURLOPT_PROTOCOLS] = CURLPROTO_HTTPS;
                }
                if (defined('CURLPROTO_HTTPS') && defined('CURLOPT_REDIR_PROTOCOLS')) {
                    $opts[CURLOPT_REDIR_PROTOCOLS] = CURLPROTO_HTTPS;
                }
                if (defined('CURL_IPRESOLVE_V4')) {
                    $opts[CURLOPT_IPRESOLVE] = CURL_IPRESOLVE_V4;
                }
                curl_setopt_array($ch, $opts);
                $res = curl_exec($ch);
                $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
                $err = curl_error($ch);
                curl_close($ch);
                if (is_string($res) && $res !== '' && $status >= 200 && $status < 300) {
                    return $res;
                }
                error_log(sprintf('GoogleIdTokenVerifier cURL failed (%s): http=%d err=%s', $url, $status, $err !== '' ? $err : 'none'));
            }
        }

        $ctx = stream_context_create([
            'http' => [
                'method' => 'GET',
                'header' => "Accept: application/json\r\nUser-Agent: Yadin-Auth/1.0\r\n",
                'timeout' => 8,
                'follow_location' => 1,
                'max_redirects' => 3,
                'ignore_errors' => true,
            ],
            'ssl' => [
                'verify_peer' => true,
                'verify_peer_name' => true,
            ],
        ]);
        $http_response_header = [];
        $res = @file_get_contents($url, false, $ctx);
        $httpStatus = self::extractHttpStatus($http_response_header);
        if (is_string($res) && $res !== '' && $httpStatus >= 200 && $httpStatus < 300) {
            return $res;
        }
        error_log(sprintf('GoogleIdTokenVerifier stream failed (%s): http=%d', $url, $httpStatus));
        return null;
    }

    /**
     * @param list<string> $headers
     */
    private static function extractHttpStatus(array $headers): int
    {
        $status = 0;
        foreach ($headers as $line) {
            if (is_string($line) && preg_match('/^HTTP\/\S+\s+(\d{3})\b/i', $line, $m) === 1) {
                $status = (int) $m[1];
            }
        }
        return $status;
    }

    /**
     * Converts a Google RSA JWK (n, e) to a PEM SubjectPublicKeyInfo string.
     *
     * @param array<string, mixed> $jwk
     */
    public static function jwkToPem(array $jwk): string
    {
        $nRaw = isset($jwk['n']) && is_string($jwk['n']) ? self::base64UrlDecode($jwk['n']) : null;
        $eRaw = isset($jwk['e']) && is_string($jwk['e']) ? self::base64UrlDecode($jwk['e']) : null;
        if ($nRaw === null || $eRaw === null || $nRaw === '' || $eRaw === '') {
            throw new ApiException('INVALID_GOOGLE_TOKEN', 'Incomplete Google RSA public key.', 401);
        }

        $modulus = self::encodeAsn1Integer($nRaw);
        $exponent = self::encodeAsn1Integer($eRaw);
        $rsaPublicKey = self::encodeAsn1Sequence($modulus . $exponent);

        // rsaEncryption OID 1.2.840.113549.1.1.1 + NULL
        $algId = self::encodeAsn1Sequence("\x06\x09\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01\x05\x00");
        $bitString = "\x03" . self::encodeAsn1Length(strlen($rsaPublicKey) + 1) . "\x00" . $rsaPublicKey;
        $spki = self::encodeAsn1Sequence($algId . $bitString);

        return "-----BEGIN PUBLIC KEY-----\n"
            . chunk_split(base64_encode($spki), 64, "\n")
            . "-----END PUBLIC KEY-----\n";
    }

    private static function encodeAsn1Integer(string $unsignedBigEndian): string
    {
        $bytes = ltrim($unsignedBigEndian, "\x00");
        if ($bytes === '') {
            $bytes = "\x00";
        }
        if (ord($bytes[0]) >= 0x80) {
            $bytes = "\x00" . $bytes;
        }
        return "\x02" . self::encodeAsn1Length(strlen($bytes)) . $bytes;
    }

    private static function encodeAsn1Sequence(string $content): string
    {
        return "\x30" . self::encodeAsn1Length(strlen($content)) . $content;
    }

    private static function encodeAsn1Length(int $length): string
    {
        if ($length < 0x80) {
            return chr($length);
        }
        $octets = '';
        while ($length > 0) {
            $octets = chr($length & 0xFF) . $octets;
            $length >>= 8;
        }
        return chr(0x80 | strlen($octets)) . $octets;
    }

    public static function base64UrlDecode(string $input): ?string
    {
        $remainder = strlen($input) % 4;
        if ($remainder > 0) {
            $input .= str_repeat('=', 4 - $remainder);
        }
        $decoded = base64_decode(strtr($input, '-_', '+/'), true);
        return $decoded === false ? null : $decoded;
    }

    public static function base64UrlEncode(string $binary): string
    {
        return rtrim(strtr(base64_encode($binary), '+/', '-_'), '=');
    }
}
