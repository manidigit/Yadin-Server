<?php
declare(strict_types=1);

namespace Yadin\Services;

/**
 * Binary APK and AndroidManifest.xml (AXML) inspection utilities for AppVersionService.
 */
final class AppVersionApkInspectorHelper
{
    /**
     * Reads & caches packageId, versionCode, versionName, and SHA-256 directly from an APK file.
     *
     * @return array{packageId: ?string, versionCode: ?int, versionName: ?string, sha256: ?string}
     */
    public static function resolveApkMetadata(
        string $apkPath,
        int $sizeBytes,
        int $mtime,
        ?string $cachePath
    ): array {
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

        $manifestInfo = self::parseApkManifestInfo($apkPath);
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
    public static function parseApkManifestInfo(string $apkPath): ?array
    {
        $xmlBytes = self::readManifestBytesFromApk($apkPath);
        if ($xmlBytes === null || strlen($xmlBytes) < 8) {
            return null;
        }
        return self::parseBinaryAndroidManifest($xmlBytes);
    }

    public static function readManifestBytesFromApk(string $apkPath): ?string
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

        return self::readZipEntryPurePhp($apkPath, 'AndroidManifest.xml');
    }

    /**
     * Pure-PHP ZIP central-directory fallback reader in case ext-zip is disabled.
     */
    private static function readZipEntryPurePhp(string $zipPath, string $entryName): ?string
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
                $b0 = ord($bytes[$pos]);
                $pos += (($b0 & 0x80) !== 0) ? 2 : 1;
                if ($pos >= $chunkEnd) {
                    $result[] = '';
                    continue;
                }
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

    public static function findLocalApkForUrl(string $rootDir, string $apkUrl): ?string
    {
        $urlPath = parse_url($apkUrl, PHP_URL_PATH);
        $urlPathStr = is_string($urlPath) ? $urlPath : '/Yadin.apk';
        $basename = basename($urlPathStr);
        if ($basename === '' || !str_ends_with(strtolower($basename), '.apk')) {
            $basename = 'Yadin.apk';
        }

        $parentDir = dirname($rootDir);
        $rootBaseName = basename($rootDir);
        $urlTargetsSubdir = $rootBaseName !== '' && str_starts_with(strtolower($urlPathStr), '/' . strtolower($rootBaseName) . '/');

        $ordered = $urlTargetsSubdir
            ? [
                $rootDir . '/' . $basename,
                $rootDir . '/downloads/' . $basename,
                $rootDir . '/Yadin.apk',
                $rootDir . '/downloads/Yadin.apk',
                $parentDir . '/' . $basename,
                $parentDir . '/Yadin.apk',
            ]
            : [
                $parentDir . '/' . $basename,
                $parentDir . '/Yadin.apk',
                $rootDir . '/' . $basename,
                $rootDir . '/downloads/' . $basename,
                $rootDir . '/Yadin.apk',
                $rootDir . '/downloads/Yadin.apk',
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
