<?php
declare(strict_types=1);

namespace Yadin\Support;

final class TextNormalizer
{
    /**
     * Exact server-side equivalent of Android TextUtilities.cleanText():
     * - NFC normalization (when ext-intl is available)
     * - Strip zero-width space (\u200B)
     * - Arabic Yeh (\u064A, \u0649) -> Persian Yeh (\u06CC)
     * - Arabic Kaf (\u0643) -> Persian Kaf (\u06A9)
     * - Collapse multiple ZWNJs (\u200C) into single ZWNJ
     * - Trim whitespace / control chars / ZWNJ / ZWSP at boundaries
     * - Collapse whitespace runs into a single ASCII space
     */
    public static function cleanText(?string $text): string
    {
        if ($text === null || trim($text) === '') {
            return '';
        }

        if (class_exists(\Normalizer::class)) {
            $normalized = \Normalizer::normalize($text, \Normalizer::FORM_C);
            if ($normalized !== false) {
                $text = $normalized;
            }
        }

        $text = str_replace(
            ["\u{200B}", "\u{064A}", "\u{0649}", "\u{0643}"],
            ['', "\u{06CC}", "\u{06CC}", "\u{06A9}"],
            $text
        );

        $text = preg_replace('/\x{200C}+/u', "\u{200C}", $text) ?? $text;
        $text = preg_replace('/^[\x00-\x20\x{200B}\x{200C}]+|[\x00-\x20\x{200B}\x{200C}]+$/u', '', $text) ?? trim($text);
        $text = preg_replace('/\s+/u', ' ', $text) ?? $text;

        return $text;
    }

    /**
     * Exact server-side equivalent of Android TextUtilities.canonicalKey():
     * Lowercase + collapse whitespace while preserving Spanish accents (á, é, í, ó, ú, ü, ñ) and punctuation.
     */
    public static function canonicalKey(?string $text): string
    {
        $cleaned = self::cleanText($text);
        if ($cleaned === '') {
            return '';
        }
        return mb_strtolower($cleaned, 'UTF-8');
    }
}
