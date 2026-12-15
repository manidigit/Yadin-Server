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
 * When a matching APK file exists on disk (<parent>/Yadin.apk, <YADIN_ROOT>/Yadin.apk,
 * or <YADIN_ROOT>/downloads/<name>), versionCode, versionName, sizeBytes, and SHA-256
 * are automatically inspected from the APK's binary AndroidManifest.xml and cached by
 * file size & mtime so uploading a new Yadin.apk immediately updates OTA responses without
 * manual Admin Panel entry.
 */
final class AppVersionService
{
    public const DEFAULT_PACKAGE_ID = 'com.manidigit.yadin';
    public const DEFAULT_VERSION_CODE = 127;
    public const DEFAULT_VERSION_NAME = '2.5.5';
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
            'publishedAt' => '2026-12-10T00:00:00Z',
            'releaseNotesFa' => '',
            'releaseNotesEn' => '',
        ];

        $raw = [];
        $manifestPath = $this->findExistingManifestPath();
        $manifestMtime = 0;
        if ($manifestPath !== null) {
            $manifestMtime = @filemtime($manifestPath) ?: 0;
            $content = @file_get_contents($manifestPath);
            if (is_string($content) && $content !== '') {
                $decoded = json_decode($content, true);
                if (is_array($decoded)) {
                    $raw = $decoded;
                }
            }
        }

        $merged = $this->normalizeManifest(array_merge($defaults, $raw));

        // Inspect matching APK file on server disk so versionCode, versionName, size & SHA-256 stay accurate automatically
        $localApk = $this->findLocalApkForUrl((string) $merged['apkUrl']);
        if ($localApk !== null) {
            $actualSize = @filesize($localApk);
            $apkMtime = @filemtime($localApk) ?: 0;
            $apkMeta = $this->resolveApkMetadata(
                $localApk,
                is_int($actualSize) ? $actualSize : 0,
                $apkMtime
            );

            $apkNewerThanManifest = ($manifestPath === null)
                || ($apkMtime > 0 && $manifestMtime > 0 && $apkMtime > $manifestMtime);
            $sizeMismatch = is_int($actualSize) && $actualSize > 0 && $actualSize !== (int) $merged['sizeBytes'];

            $parsedPackage = $apkMeta['packageId'] ?? null;
            $parsedCode = $apkMeta['versionCode'] ?? null;
            $parsedName = $apkMeta['versionName'] ?? null;
            $packageMatches = $parsedPackage === null
                || $parsedPackage === ''
                || $parsedPackage === $merged['packageId'];

            if (is_int($parsedCode) && $parsedCode >= 1 && $packageMatches) {
                if ($parsedCode > (int) $merged['versionCode'] || $apkNewerThanManifest) {
                    // A redeployed baseline may be newer on disk than the actual APK.
                    $differentBuild = $parsedCode !== (int)$merged['versionCode'];
                    $merged['versionCode'] = $parsedCode;
                    if (is_string($parsedName) && $parsedName !== '') {
                        $merged['versionName'] = $parsedName;
                    }
                    if ((int) $merged['minSupportedVersionCode'] > $parsedCode) {
                        $merged['minSupportedVersionCode'] = $parsedCode;
                    }
                    if ($apkMtime > 0 && ($differentBuild || $apkNewerThanManifest)) {
                        $merged['publishedAt'] = gmdate('Y-m-d\TH:i:s\Z', $apkMtime);
                    }
                }
            }

            if (
                is_int($actualSize) && $actualSize > 0 &&
                ((int) $merged['sizeBytes'] <= 0 || $merged['sha256'] === '' || $sizeMismatch || $apkNewerThanManifest)
            ) {
                $merged['sizeBytes'] = $actualSize;
                $computedHash = $apkMeta['sha256'] ?? null;
                if (!is_string($computedHash) || preg_match('/^[0-9a-f]{64}$/i', $computedHash) !== 1) {
                    $computedHash = @hash_file('sha256', $localApk);
                }
                if (is_string($computedHash) && preg_match('/^[0-9a-f]{64}$/i', $computedHash) === 1) {
                    $merged['sha256'] = strtolower($computedHash);
                }
            }
        }

        $notes = $this->notesFor($merged, $raw);
        return array_replace($merged, $notes);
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

        // Missing fields on a new release must not inherit the previous build.
        $fallback = $this->notesFor($normalized, $current);
        foreach ($fallback as $key => $note) {
            if (!array_key_exists($key, $patch)) {
                $normalized[$key] = $note;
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
     * Reads & caches packageId, versionCode, versionName, and SHA-256 directly from an APK file.
     *
     * @return array{packageId: ?string, versionCode: ?int, versionName: ?string, sha256: ?string}
     */
    private function resolveApkMetadata(string $apkPath, int $sizeBytes, int $mtime): array
    {
        $cachePath = $this->resolveApkCachePath();
        if ($cachePath !== null && @is_file($cachePath) && @is_readable($cachePath)) {
            $cachedRaw = @file_get_contents($cachePath);
            if (is_string($cachedRaw) && $cachedRaw !== '') {
                $cached = json_decode($cachedRaw, true);
                if (
                    is_array($cached) &&
                    ($cached['path'] ?? null) === $apkPath &&
                    ($cached['sizeBytes'] ?? null) === $sizeBytes &&
                    ($cached['mtime'] ?? null) === $mtime &&
                    is_string($cached['sha256'] ?? null) &&
                    preg_match('/^[0-9a-f]{64}$/i', $cached['sha256']) === 1
                ) {
                    return [
                        'packageId' => is_string($cached['packageId'] ?? null) ? $cached['packageId'] : null,
                        'versionCode' => is_int($cached['versionCode'] ?? null) ? $cached['versionCode'] : null,
                        'versionName' => is_string($cached['versionName'] ?? null) ? $cached['versionName'] : null,
                        'sha256' => strtolower($cached['sha256']),
                    ];
                }
            }
        }

        $manifestInfo = $this->parseApkManifestInfo($apkPath);
        $computedHash = @hash_file('sha256', $apkPath);
        $sha256 = (is_string($computedHash) && preg_match('/^[0-9a-f]{64}$/i', $computedHash) === 1)
            ? strtolower($computedHash)
            : null;

        $result = [
            'packageId' => $manifestInfo['packageId'] ?? null,
            'versionCode' => $manifestInfo['versionCode'] ?? null,
            'versionName' => $manifestInfo['versionName'] ?? null,
            'sha256' => $sha256,
        ];

        if ($cachePath !== null && $sizeBytes > 0 && $sha256 !== null) {
            $cacheDir = dirname($cachePath);
            if (is_dir($cacheDir) || @mkdir($cacheDir, 0755, true)) {
                $payload = json_encode([
                    'path' => $apkPath,
                    'sizeBytes' => $sizeBytes,
                    'mtime' => $mtime,
                    'packageId' => $result['packageId'],
                    'versionCode' => $result['versionCode'],
                    'versionName' => $result['versionName'],
                    'sha256' => $result['sha256'],
                ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                if (is_string($payload)) {
                    @file_put_contents($cachePath, $payload);
                }
            }
        }

        return $result;
    }

    /**
     * Extracts packageId, versionCode, and versionName from AndroidManifest.xml inside an APK.
     *
     * @return array{packageId: ?string, versionCode: ?int, versionName: ?string}|null
     */
    public function parseApkManifestInfo(string $apkPath): ?array
    {
        $xmlBytes = $this->readManifestBytesFromApk($apkPath);
        if ($xmlBytes === null || strlen($xmlBytes) < 8) {
            return null;
        }
        return self::parseBinaryAndroidManifest($xmlBytes);
    }

    private function readManifestBytesFromApk(string $apkPath): ?string
    {
        if (class_exists(\ZipArchive::class)) {
            $zip = new \ZipArchive();
            if ($zip->open($apkPath) === true) {
                $data = $zip->getFromName('AndroidManifest.xml');
                $zip->close();
                if (is_string($data) && $data !== '') {
                    return $data;
                }
            }
        }

        return $this->readZipEntryPurePhp($apkPath, 'AndroidManifest.xml');
    }

    /**
     * Pure-PHP ZIP central-directory fallback reader in case ext-zip is disabled.
     */
    private function readZipEntryPurePhp(string $zipPath, string $entryName): ?string
    {
        $fp = @fopen($zipPath, 'rb');
        if ($fp === false) {
            return null;
        }

        try {
            $fileSize = @filesize($zipPath);
            if (!is_int($fileSize) || $fileSize < 22) {
                return null;
            }

            $tailLen = min(65557, $fileSize);
            if (@fseek($fp, $fileSize - $tailLen) !== 0) {
                return null;
            }
            $tail = @fread($fp, $tailLen);
            if (!is_string($tail) || strlen($tail) < 22) {
                return null;
            }

            $eocdPos = strrpos($tail, "\x50\x4b\x05\x06");
            if ($eocdPos === false || $eocdPos + 22 > strlen($tail)) {
                return null;
            }

            $eocd = unpack('VcdSize/VcdOffset', substr($tail, $eocdPos + 12, 8));
            if (!is_array($eocd)) {
                return null;
            }
            $cdSize = (int) $eocd['cdSize'];
            $cdOffset = (int) $eocd['cdOffset'];
            if ($cdSize <= 0 || $cdOffset < 0 || $cdOffset + $cdSize > $fileSize) {
                return null;
            }

            if (@fseek($fp, $cdOffset) !== 0) {
                return null;
            }
            $cd = @fread($fp, $cdSize);
            if (!is_string($cd) || strlen($cd) < 46) {
                return null;
            }

            $pos = 0;
            $cdLen = strlen($cd);
            while ($pos + 46 <= $cdLen) {
                if (substr($cd, $pos, 4) !== "\x50\x4b\x01\x02") {
                    break;
                }
                $hdr = unpack(
                    'vmethod/VcompSize/VuncompSize/vnameLen/vextraLen/vcommentLen',
                    substr($cd, $pos + 10, 2) .
                    substr($cd, $pos + 20, 8) .
                    substr($cd, $pos + 28, 6)
                );
                $localHeaderRel = unpack('Voffset', substr($cd, $pos + 42, 4));
                if (!is_array($hdr) || !is_array($localHeaderRel)) {
                    break;
                }
                $nameLen = (int) $hdr['nameLen'];
                $extraLen = (int) $hdr['extraLen'];
                $commentLen = (int) $hdr['commentLen'];
                if ($pos + 46 + $nameLen > $cdLen) {
                    break;
                }

                $name = substr($cd, $pos + 46, $nameLen);
                if ($name === $entryName) {
                    $localOffset = (int) $localHeaderRel['offset'];
                    if (@fseek($fp, $localOffset) !== 0) {
                        return null;
                    }
                    $lfh = @fread($fp, 30);
                    if (!is_string($lfh) || strlen($lfh) < 30 || substr($lfh, 0, 4) !== "\x50\x4b\x03\x04") {
                        return null;
                    }
                    $lfhLengths = unpack('vnameLen/vextraLen', substr($lfh, 26, 4));
                    if (!is_array($lfhLengths)) {
                        return null;
                    }
                    $dataOffset = $localOffset + 30 + (int) $lfhLengths['nameLen'] + (int) $lfhLengths['extraLen'];
                    $compSize = (int) $hdr['compSize'];
                    if ($compSize <= 0 || @fseek($fp, $dataOffset) !== 0) {
                        return null;
                    }
                    $rawData = @fread($fp, $compSize);
                    if (!is_string($rawData)) {
                        return null;
                    }
                    $method = (int) $hdr['method'];
                    if ($method === 0) {
                        return $rawData;
                    }
                    if ($method === 8) {
                        $inflated = @gzinflate($rawData);
                        return is_string($inflated) ? $inflated : null;
                    }
                    return null;
                }

                $pos += 46 + $nameLen + $extraLen + $commentLen;
            }
        } finally {
            fclose($fp);
        }

        return null;
    }

    /**
     * Parses Android Binary XML (AXML) bytes to extract manifest package, versionCode, and versionName.
     *
     * @return array{packageId: ?string, versionCode: ?int, versionName: ?string}|null
     */
    public static function parseBinaryAndroidManifest(string $bytes): ?array
    {
        $totalLen = strlen($bytes);
        if ($totalLen < 16) {
            return null;
        }

        $rootHdr = unpack('vtype/vheaderSize/Vsize', substr($bytes, 0, 8));
        if (!is_array($rootHdr) || (int) $rootHdr['type'] !== 0x0003) {
            return null;
        }

        $offset = max(8, (int) $rootHdr['headerSize']);
        $endLimit = min($totalLen, (int) $rootHdr['size']);
        if ($endLimit < $offset) {
            $endLimit = $totalLen;
        }

        $strings = [];
        $resourceIds = [];

        while ($offset + 8 <= $endLimit) {
            $chunkHdr = unpack('vtype/vheaderSize/Vsize', substr($bytes, $offset, 8));
            if (!is_array($chunkHdr)) {
                break;
            }
            $chunkType = (int) $chunkHdr['type'];
            $chunkHeaderSize = (int) $chunkHdr['headerSize'];
            $chunkSize = (int) $chunkHdr['size'];

            if ($chunkSize < 8 || $offset + $chunkSize > $endLimit) {
                break;
            }

            if ($chunkType === 0x0001 && $chunkSize >= 28) {
                $strings = self::parseAxmlStringPool($bytes, $offset, $chunkHeaderSize, $chunkSize);
            } elseif ($chunkType === 0x0180 && $chunkSize > $chunkHeaderSize) {
                $mapBytes = substr($bytes, $offset + $chunkHeaderSize, $chunkSize - $chunkHeaderSize);
                $count = intdiv(strlen($mapBytes), 4);
                if ($count > 0) {
                    $unpacked = unpack('V' . $count, $mapBytes);
                    if (is_array($unpacked)) {
                        $resourceIds = array_values($unpacked);
                    }
                }
            } elseif ($chunkType === 0x0102 && $chunkSize >= $chunkHeaderSize + 20) {
                $attrExtOffset = $offset + $chunkHeaderSize;
                $attrExt = unpack(
                    'Vns/Vname/vattrStart/vattrSize/vattrCount',
                    substr($bytes, $attrExtOffset, 14)
                );
                if (is_array($attrExt)) {
                    $elemNameIdx = (int) $attrExt['name'];
                    $elemName = $strings[$elemNameIdx] ?? '';
                    if ($elemName === 'manifest') {
                        $attrStart = $attrExtOffset + (int) $attrExt['attrStart'];
                        $attrSize = max(20, (int) $attrExt['attrSize']);
                        $attrCount = (int) $attrExt['attrCount'];

                        $packageId = null;
                        $versionCode = null;
                        $versionName = null;

                        for ($i = 0; $i < $attrCount; $i++) {
                            $aOff = $attrStart + ($i * $attrSize);
                            if ($aOff + 20 > $offset + $chunkSize) {
                                break;
                            }
                            $attr = unpack(
                                'Vns/Vname/VrawValue/vvalSize/Cres0/CdataType/Vdata',
                                substr($bytes, $aOff, 20)
                            );
                            if (!is_array($attr)) {
                                continue;
                            }
                            $nameIdx = (int) $attr['name'];
                            $attrName = $strings[$nameIdx] ?? '';
                            $resId = $resourceIds[$nameIdx] ?? null;
                            $rawValueIdx = (int) $attr['rawValue'];
                            $dataType = (int) $attr['dataType'];
                            $data = (int) $attr['data'];

                            if ($attrName === 'package') {
                                if ($dataType === 0x03 && isset($strings[$data])) {
                                    $packageId = trim($strings[$data]);
                                } elseif ($rawValueIdx >= 0 && isset($strings[$rawValueIdx])) {
                                    $packageId = trim($strings[$rawValueIdx]);
                                }
                            } elseif ($resId === 0x0101021b || $attrName === 'versionCode') {
                                if ($dataType === 0x10 || $dataType === 0x11) {
                                    $versionCode = $data;
                                } elseif ($rawValueIdx >= 0 && isset($strings[$rawValueIdx]) && is_numeric($strings[$rawValueIdx])) {
                                    $versionCode = (int) $strings[$rawValueIdx];
                                }
                            } elseif ($resId === 0x0101021c || $attrName === 'versionName') {
                                if ($dataType === 0x03 && isset($strings[$data])) {
                                    $versionName = trim($strings[$data]);
                                } elseif ($rawValueIdx >= 0 && isset($strings[$rawValueIdx])) {
                                    $versionName = trim($strings[$rawValueIdx]);
                                } elseif ($dataType === 0x10 || $dataType === 0x11) {
                                    $versionName = (string) $data;
                                }
                            }
                        }

                        if ($versionCode !== null || $versionName !== null || $packageId !== null) {
                            return [
                                'packageId' => $packageId,
                                'versionCode' => $versionCode,
                                'versionName' => $versionName,
                            ];
                        }
                    }
                }
            }

            $offset += $chunkSize;
        }

        return null;
    }

    /**
     * @return list<string>
     */
    private static function parseAxmlStringPool(string $bytes, int $chunkStart, int $headerSize, int $chunkSize): array
    {
        $hdr = unpack(
            'VstringCount/VstyleCount/Vflags/VstringsStart/VstylesStart',
            substr($bytes, $chunkStart + 8, 20)
        );
        if (!is_array($hdr)) {
            return [];
        }

        $stringCount = (int) $hdr['stringCount'];
        if ($stringCount <= 0) {
            return [];
        }

        $isUtf8 = (((int) $hdr['flags']) & 0x0100) !== 0;
        $offsetsStart = $chunkStart + max(28, $headerSize);
        $stringsDataStart = $chunkStart + (int) $hdr['stringsStart'];
        $chunkEnd = $chunkStart + $chunkSize;

        if ($offsetsStart + ($stringCount * 4) > $chunkEnd || $stringsDataStart > $chunkEnd) {
            return [];
        }

        $unpackedOffsets = unpack('V' . $stringCount, substr($bytes, $offsetsStart, $stringCount * 4));
        if (!is_array($unpackedOffsets)) {
            return [];
        }
        $offsets = array_values($unpackedOffsets);

        $result = [];
        for ($i = 0; $i < $stringCount; $i++) {
            $pos = $stringsDataStart + (int) $offsets[$i];
            if ($pos >= $chunkEnd) {
                $result[] = '';
                continue;
            }

            if ($isUtf8) {
                // Skip UTF-16 char length (1 or 2 bytes)
                $b0 = ord($bytes[$pos]);
                $pos += (($b0 & 0x80) !== 0) ? 2 : 1;
                if ($pos >= $chunkEnd) {
                    $result[] = '';
                    continue;
                }
                // Read UTF-8 byte length (1 or 2 bytes)
                $l0 = ord($bytes[$pos]);
                if (($l0 & 0x80) !== 0) {
                    if ($pos + 1 >= $chunkEnd) {
                        $result[] = '';
                        continue;
                    }
                    $byteLen = (($l0 & 0x7f) << 8) | ord($bytes[$pos + 1]);
                    $pos += 2;
                } else {
                    $byteLen = $l0;
                    $pos += 1;
                }
                $available = max(0, $chunkEnd - $pos);
                $result[] = substr($bytes, $pos, min($byteLen, $available));
            } else {
                if ($pos + 2 > $chunkEnd) {
                    $result[] = '';
                    continue;
                }
                $u0 = ord($bytes[$pos]) | (ord($bytes[$pos + 1]) << 8);
                if (($u0 & 0x8000) !== 0) {
                    if ($pos + 4 > $chunkEnd) {
                        $result[] = '';
                        continue;
                    }
                    $u1 = ord($bytes[$pos + 2]) | (ord($bytes[$pos + 3]) << 8);
                    $charLen = (($u0 & 0x7fff) << 16) | $u1;
                    $pos += 4;
                } else {
                    $charLen = $u0;
                    $pos += 2;
                }
                $byteLen = min($charLen * 2, max(0, $chunkEnd - $pos));
                $rawUtf16 = substr($bytes, $pos, $byteLen);
                $result[] = self::utf16LeToUtf8($rawUtf16);
            }
        }

        return $result;
    }

    private static function utf16LeToUtf8(string $raw): string
    {
        if ($raw === '') {
            return '';
        }
        if (function_exists('mb_convert_encoding')) {
            $converted = @mb_convert_encoding($raw, 'UTF-8', 'UTF-16LE');
            if (is_string($converted)) {
                return $converted;
            }
        }

        $out = '';
        $len = strlen($raw);
        for ($i = 0; $i + 1 < $len; $i += 2) {
            $code = ord($raw[$i]) | (ord($raw[$i + 1]) << 8);
            if ($code >= 0xD800 && $code <= 0xDBFF && $i + 3 < $len) {
                $low = ord($raw[$i + 2]) | (ord($raw[$i + 3]) << 8);
                if ($low >= 0xDC00 && $low <= 0xDFFF) {
                    $cp = 0x10000 + (($code - 0xD800) << 10) + ($low - 0xDC00);
                    $out .= chr(0xF0 | ($cp >> 18))
                        . chr(0x80 | (($cp >> 12) & 0x3F))
                        . chr(0x80 | (($cp >> 6) & 0x3F))
                        . chr(0x80 | ($cp & 0x3F));
                    $i += 2;
                    continue;
                }
            }
            if ($code < 0x80) {
                $out .= chr($code);
            } elseif ($code < 0x800) {
                $out .= chr(0xC0 | ($code >> 6)) . chr(0x80 | ($code & 0x3F));
            } else {
                $out .= chr(0xE0 | ($code >> 12))
                    . chr(0x80 | (($code >> 6) & 0x3F))
                    . chr(0x80 | ($code & 0x3F));
            }
        }
        return $out;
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

    /** Resolve notes only after APK inspection. Explicit empty strings clear the matching note. */
    private function notesFor(array $release, array $saved): array
    {
        $key = $release['versionCode'] . ':' . $release['versionName'];
        $file = $this->rootDir . '/downloads/android-notes.json';
        $catalog = is_readable($file) ? json_decode((string)@file_get_contents($file), true) : [];
        $notes = ['releaseNotesFa'=>'', 'releaseNotesEn'=>''];
        $matches = (int)($saved['versionCode'] ?? 0) === (int)$release['versionCode']
            && trim((string)($saved['versionName'] ?? '')) === $release['versionName'];
        foreach ($notes as $field => $_) {
            $value = ($matches ? ($saved[$field] ?? null) : null)
                ?? ($catalog[$key][$field] ?? $catalog[$release['versionName']][$field] ?? '');
            $notes[$field] = is_string($value) ? trim($value) : '';
        }
        return $notes;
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
        if ($this->explicitStoragePath !== null || count($candidates) === 1 || $candidates[0] === $this->resolveWritableManifestPath()) {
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

    private function resolveApkCachePath(): ?string
    {
        $storage = $this->resolvedStoragePath();
        if ($storage !== null) {
            return $storage . '/app/apk_meta_cache.json';
        }
        return null;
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
        $urlPathStr = is_string($urlPath) ? $urlPath : '/Yadin.apk';
        $basename = basename($urlPathStr);
        if ($basename === '' || !str_ends_with(strtolower($basename), '.apk')) {
            $basename = 'Yadin.apk';
        }

        $parentDir = dirname($this->rootDir);
        $rootBaseName = basename($this->rootDir);
        $urlTargetsSubdir = $rootBaseName !== '' && str_starts_with(strtolower($urlPathStr), '/' . strtolower($rootBaseName) . '/');

        // Match exact URL hosting path first:
        // e.g. https://yadin.manico.es/Yadin.apk resolves to parentDir/Yadin.apk (public_html/Yadin.apk) before yadin/Yadin.apk.
        $ordered = $urlTargetsSubdir
            ? [
                $this->rootDir . '/' . $basename,
                $this->rootDir . '/downloads/' . $basename,
                $this->rootDir . '/Yadin.apk',
                $this->rootDir . '/downloads/Yadin.apk',
                $parentDir . '/' . $basename,
                $parentDir . '/Yadin.apk',
            ]
            : [
                $parentDir . '/' . $basename,
                $parentDir . '/Yadin.apk',
                $this->rootDir . '/' . $basename,
                $this->rootDir . '/downloads/' . $basename,
                $this->rootDir . '/Yadin.apk',
                $this->rootDir . '/downloads/Yadin.apk',
            ];

        $candidates = array_unique($ordered);
        foreach ($candidates as $path) {
            if (@is_file($path) && @is_readable($path)) {
                return $path;
            }
        }
        return null;
    }
}
