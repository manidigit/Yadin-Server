<?php
declare(strict_types=1);

namespace Yadin\Services;

use Yadin\Http\ApiException;
use Yadin\Support\Env;

/**
 * Manages the published Android APK version manifest for self-hosted OTA updates.
 *
 * Resolution order:
 * 1. Explicit manifest path / <STORAGE_PATH>/app/version.json
 * 2. <YADIN_ROOT>/downloads/version.json
 * 3. <YADIN_ROOT>/app-version.json
 * 4. Built-in canonical baseline defaults
 *
 * When a matching APK file exists on disk (<YADIN_ROOT>/Yadin.apk or <YADIN_ROOT>/downloads/<name>),
 * file size and SHA-256 checksum are dynamically computed if not overridden in the manifest.
 */
final class AppVersionService
{
    public const DEFAULT_PACKAGE_ID = 'com.manidigit.yadin';
    public const DEFAULT_VERSION_CODE = 126;
    public const DEFAULT_VERSION_NAME = '2.5.4';
    public const DEFAULT_APK_URL = 'https://yadin.manico.es/Yadin.apk';

    private readonly string $rootDir;
    private readonly ?string $explicitStoragePath;

    public function __construct(?string $rootDir = null, ?string $storagePath = null)
    {
        $this->rootDir = $rootDir
            ?? (defined('YADIN_ROOT') ? YADIN_ROOT : dirname(__DIR__, 2));
        $this->explicitStoragePath = $storagePath;
    }

    /**
     * @return array<string, mixed>
     */
    public function getLatestManifest(): array
    {
        $defaults = [
            'schemaVersion' => 1,
            'platform' => 'android',
            'packageId' => self::DEFAULT_PACKAGE_ID,
            'versionCode' => self::DEFAULT_VERSION_CODE,
            'versionName' => self::DEFAULT_VERSION_NAME,
            'minSupportedVersionCode' => 1,
            'mandatory' => false,
            'apkUrl' => Env::get('ANDROID_APK_URL', self::DEFAULT_APK_URL) ?? self::DEFAULT_APK_URL,
            'sha256' => '',
            'sizeBytes' => 0,
            'publishedAt' => '2026-12-08T00:00:00Z',
            'releaseNotesFa' => 'بهبود عملکرد مرور، پشتیبانی از خوشه‌های واژگان مرتبط و به‌روزرسانی خودکار درون‌برنامه‌ای.',
            'releaseNotesEn' => 'Improved study performance, related-word review groups, and seamless in-app updates.',
        ];

        $raw = [];
        $manifestPath = $this->findExistingManifestPath();
        if ($manifestPath !== null) {
            $content = @file_get_contents($manifestPath);
            if (is_string($content) && $content !== '') {
                $decoded = json_decode($content, true);
                if (is_array($decoded)) {
                    $raw = $decoded;
                }
            }
        }

        $merged = $this->normalizeManifest(array_merge($defaults, $raw));

        // Inspect matching APK file on server disk if present so size/SHA-256 stay accurate automatically
        $localApk = $this->findLocalApkForUrl((string) $merged['apkUrl']);
        if ($localApk !== null) {
            $actualSize = @filesize($localApk);
            if (is_int($actualSize) && $actualSize > 0 && ((int) $merged['sizeBytes'] <= 0 || $merged['sha256'] === '')) {
                $merged['sizeBytes'] = $actualSize;
            }
            if ($merged['sha256'] === '') {
                $computedHash = @hash_file('sha256', $localApk);
                if (is_string($computedHash) && preg_match('/^[0-9a-f]{64}$/i', $computedHash) === 1) {
                    $merged['sha256'] = strtolower($computedHash);
                }
            }
        }

        return $merged;
    }

    /**
     * Updates the persisted Android release manifest (used by Admins via API/UI).
     *
     * @param array<string, mixed> $patch
     * @return array<string, mixed>
     */
    public function updateManifest(array $patch): array
    {
        $current = $this->getLatestManifest();

        $next = [
            'schemaVersion' => 1,
            'platform' => 'android',
            'packageId' => self::DEFAULT_PACKAGE_ID,
            'versionCode' => $patch['versionCode'] ?? $current['versionCode'],
            'versionName' => $patch['versionName'] ?? $current['versionName'],
            'minSupportedVersionCode' => $patch['minSupportedVersionCode'] ?? $current['minSupportedVersionCode'],
            'mandatory' => array_key_exists('mandatory', $patch) ? (bool) $patch['mandatory'] : (bool) $current['mandatory'],
            'apkUrl' => $patch['apkUrl'] ?? $current['apkUrl'],
            'sha256' => array_key_exists('sha256', $patch) ? (string) ($patch['sha256'] ?? '') : (string) $current['sha256'],
            'sizeBytes' => array_key_exists('sizeBytes', $patch) ? (int) ($patch['sizeBytes'] ?? 0) : (int) $current['sizeBytes'],
            'publishedAt' => $patch['publishedAt'] ?? gmdate('Y-m-d\TH:i:s\Z'),
            'releaseNotesFa' => array_key_exists('releaseNotesFa', $patch)
                ? (string) ($patch['releaseNotesFa'] ?? '')
                : (string) $current['releaseNotesFa'],
            'releaseNotesEn' => array_key_exists('releaseNotesEn', $patch)
                ? (string) ($patch['releaseNotesEn'] ?? '')
                : (string) $current['releaseNotesEn'],
        ];

        $normalized = $this->normalizeManifest($next, strict: true);

        // If no explicit sha256/sizeBytes was passed for a newly uploaded APK on disk, auto-compute it now
        if ($normalized['sha256'] === '' || $normalized['sizeBytes'] <= 0) {
            $localApk = $this->findLocalApkForUrl((string) $normalized['apkUrl']);
            if ($localApk !== null) {
                $actualSize = @filesize($localApk);
                if ($normalized['sizeBytes'] <= 0 && is_int($actualSize) && $actualSize > 0) {
                    $normalized['sizeBytes'] = $actualSize;
                }
                if ($normalized['sha256'] === '') {
                    $computedHash = @hash_file('sha256', $localApk);
                    if (is_string($computedHash) && preg_match('/^[0-9a-f]{64}$/i', $computedHash) === 1) {
                        $normalized['sha256'] = strtolower($computedHash);
                    }
                }
            }
        }

        $targetPath = $this->resolveWritableManifestPath();
        $targetDir = dirname($targetPath);
        if (!is_dir($targetDir) && !@mkdir($targetDir, 0755, true) && !is_dir($targetDir)) {
            throw new ApiException('STORAGE_WRITE_ERROR', 'Unable to create app manifest directory.', 500);
        }

        $encoded = json_encode($normalized, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if (!is_string($encoded)) {
            throw new ApiException('INTERNAL_ERROR', 'Failed to encode app version manifest.', 500);
        }

        $tmpFile = @tempnam($targetDir, 'yadin_ver_');
        if ($tmpFile === false || @file_put_contents($tmpFile, $encoded . "\n") === false) {
            if (is_string($tmpFile) && is_file($tmpFile)) {
                @unlink($tmpFile);
            }
            throw new ApiException('STORAGE_WRITE_ERROR', 'Unable to write app version manifest.', 500);
        }
        @chmod($tmpFile, 0644);
        if (!@rename($tmpFile, $targetPath)) {
            @unlink($tmpFile);
            throw new ApiException('STORAGE_WRITE_ERROR', 'Unable to finalize app version manifest.', 500);
        }

        return $normalized;
    }

    /**
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    private function normalizeManifest(array $input, bool $strict = false): array
    {
        $versionCode = is_numeric($input['versionCode'] ?? null) ? (int) $input['versionCode'] : 0;
        if ($versionCode < 1) {
            if ($strict) {
                throw new ApiException('VALIDATION_ERROR', 'versionCode must be a positive integer.', 422, ['field' => 'versionCode']);
            }
            $versionCode = self::DEFAULT_VERSION_CODE;
        }

        $versionName = is_string($input['versionName'] ?? null) ? trim($input['versionName']) : '';
        if ($versionName === '') {
            if ($strict) {
                throw new ApiException('VALIDATION_ERROR', 'versionName is required.', 422, ['field' => 'versionName']);
            }
            $versionName = self::DEFAULT_VERSION_NAME;
        }

        $minSupported = is_numeric($input['minSupportedVersionCode'] ?? null)
            ? max(1, (int) $input['minSupportedVersionCode'])
            : 1;
        if ($minSupported > $versionCode) {
            $minSupported = $versionCode;
        }

        $apkUrl = is_string($input['apkUrl'] ?? null) ? trim($input['apkUrl']) : '';
        if ($apkUrl === '' || !str_starts_with(strtolower($apkUrl), 'https://') || filter_var($apkUrl, FILTER_VALIDATE_URL) === false) {
            if ($strict) {
                throw new ApiException('VALIDATION_ERROR', 'apkUrl must be a valid HTTPS URL.', 422, ['field' => 'apkUrl']);
            }
            $apkUrl = self::DEFAULT_APK_URL;
        }

        $sha256 = is_string($input['sha256'] ?? null) ? strtolower(trim($input['sha256'])) : '';
        if ($sha256 !== '' && preg_match('/^[0-9a-f]{64}$/', $sha256) !== 1) {
            if ($strict) {
                throw new ApiException('VALIDATION_ERROR', 'sha256 must be a 64-character hexadecimal string when provided.', 422, ['field' => 'sha256']);
            }
            $sha256 = '';
        }

        $sizeBytes = is_numeric($input['sizeBytes'] ?? null) ? max(0, (int) $input['sizeBytes']) : 0;
        $publishedAt = is_string($input['publishedAt'] ?? null) && trim($input['publishedAt']) !== ''
            ? trim($input['publishedAt'])
            : gmdate('Y-m-d\TH:i:s\Z');

        $notesFa = is_string($input['releaseNotesFa'] ?? null) ? trim($input['releaseNotesFa']) : '';
        $notesEn = is_string($input['releaseNotesEn'] ?? null) ? trim($input['releaseNotesEn']) : '';

        return [
            'schemaVersion' => 1,
            'platform' => 'android',
            'packageId' => self::DEFAULT_PACKAGE_ID,
            'versionCode' => $versionCode,
            'versionName' => $versionName,
            'minSupportedVersionCode' => $minSupported,
            'mandatory' => (bool) ($input['mandatory'] ?? false),
            'apkUrl' => $apkUrl,
            'sha256' => $sha256,
            'sizeBytes' => $sizeBytes,
            'publishedAt' => $publishedAt,
            'releaseNotesFa' => $notesFa,
            'releaseNotesEn' => $notesEn,
        ];
    }

    private function findExistingManifestPath(): ?string
    {
        $candidates = [];
        foreach ($this->candidateManifestPaths() as $candidate) {
            if (@is_file($candidate) && @is_readable($candidate)) {
                $candidates[] = $candidate;
            }
        }
        if ($candidates === []) {
            return null;
        }
        if ($this->explicitStoragePath !== null || count($candidates) === 1) {
            return $candidates[0];
        }

        usort($candidates, static function (string $a, string $b): int {
            $mtimeA = @filemtime($a) ?: 0;
            $mtimeB = @filemtime($b) ?: 0;
            return $mtimeB <=> $mtimeA;
        });
        return $candidates[0];
    }

    private function resolveWritableManifestPath(): string
    {
        $storage = $this->resolvedStoragePath();
        if ($storage !== null) {
            return $storage . '/app/version.json';
        }
        return $this->rootDir . '/downloads/version.json';
    }

    /**
     * @return list<string>
     */
    private function candidateManifestPaths(): array
    {
        $paths = [];
        $storage = $this->resolvedStoragePath();
        if ($storage !== null) {
            $paths[] = $storage . '/app/version.json';
        }
        $paths[] = $this->rootDir . '/downloads/version.json';
        $paths[] = $this->rootDir . '/app-version.json';
        return $paths;
    }

    private function resolvedStoragePath(): ?string
    {
        $raw = $this->explicitStoragePath ?? Env::get('STORAGE_PATH');
        if (is_string($raw)) {
            $trimmed = rtrim(trim($raw), '/\\');
            if ($trimmed !== '') {
                return $trimmed;
            }
        }
        return $this->rootDir . '/storage';
    }

    private function findLocalApkForUrl(string $apkUrl): ?string
    {
        $urlPath = parse_url($apkUrl, PHP_URL_PATH);
        $basename = is_string($urlPath) ? basename($urlPath) : 'Yadin.apk';
        if ($basename === '' || !str_ends_with(strtolower($basename), '.apk')) {
            $basename = 'Yadin.apk';
        }

        $parentDir = dirname($this->rootDir);
        $candidates = array_unique([
            $this->rootDir . '/' . $basename,
            $this->rootDir . '/downloads/' . $basename,
            $this->rootDir . '/Yadin.apk',
            $this->rootDir . '/downloads/Yadin.apk',
            $parentDir . '/' . $basename,
            $parentDir . '/Yadin.apk',
        ]);

        foreach ($candidates as $path) {
            if (@is_file($path) && @is_readable($path)) {
                return $path;
            }
        }
        return null;
    }
}
