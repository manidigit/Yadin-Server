<?php
declare(strict_types=1);

namespace Yadin\Support;

final class Uuid
{
    public static function v4(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);

        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
    }

    public static function isValid(?string $value): bool
    {
        if ($value === null) {
            return false;
        }
        return preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $value) === 1;
    }

    /**
     * Converts any non-empty deterministic client key (such as Android's composite
     * "${sessionId}_${conceptId}_${direction}_${index}" reviewAttemptId) into a valid
     * 36-character lowercase UUID (v5 format) if it is not already a UUID.
     */
    public static function fromDeterministicString(string $value): string
    {
        $trimmed = trim($value);
        if (self::isValid($trimmed)) {
            return strtolower($trimmed);
        }
        $hash = sha1('yadin:deterministic:' . $trimmed, true);
        $bytes = substr($hash, 0, 16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x50);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);

        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
    }

    /**
     * Generates a deterministic v5 UUID for a language-scoped concept (e.g. Persian FA catalog node)
     * bit-for-bit identical across MariaDB migration 021, PHP, Python, and Android Room MIGRATION_16_17.
     */
    public static function bilingualConceptId(int $scopeKey, string $languageCode, string $cleanText): string
    {
        $lang = strtolower(trim($languageCode));
        $seed = "yadin:deterministic:{$lang}:{$scopeKey}:{$cleanText}";
        $hash = sha1($seed, true);
        $bytes = substr($hash, 0, 16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x50);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);

        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
    }

    /**
     * Generates a deterministic v5 UUID for a bidirectional translation edge (es_public_id -> fa_public_id).
     */
    public static function translationId(int $scopeKey, string $esPublicId, string $faPublicId): string
    {
        $seed = 'yadin:deterministic:tr:' . $scopeKey . ':' . strtolower(trim($esPublicId)) . ':' . strtolower(trim($faPublicId));
        $hash = sha1($seed, true);
        $bytes = substr($hash, 0, 16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x50);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);

        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
    }
}
