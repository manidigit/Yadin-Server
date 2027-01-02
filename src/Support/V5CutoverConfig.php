<?php
declare(strict_types=1);

namespace Yadin\Support;

/**
 * Shared Data Contract v2 / Architecture v5 reversible cutover configuration.
 *
 * Phase B canonical defaults:
 * - V5_BILINGUAL_REVIEW_MODE=bilingual (unified ES+FA catalog & direction-aware cards)
 * - V5_LAZY_CARD_STATE_READS=true (canonical reads from user_card_state with lazy defaults)
 * - V5_LEGACY_DUAL_WRITE=false (single canonical write to user_card_state; legacy tables frozen for Phase C)
 * - V5_N_TO_ONE_RULE=conservative (lowest stage + earliest due date, never blending FSRS parameters)
 * - V5_MONITORING_WINDOW_DAYS=30 (minimum 14 days before any legacy cleanup is permitted)
 */
final class V5CutoverConfig
{
    public const MODE_LEGACY = 'legacy';
    public const MODE_SHADOW = 'shadow';
    public const MODE_BILINGUAL = 'bilingual';

    public const N_TO_ONE_CONSERVATIVE = 'conservative';
    public const MIN_MONITORING_WINDOW_DAYS = 14;
    public const DEFAULT_MONITORING_WINDOW_DAYS = 30;

    /**
     * @return 'legacy'|'shadow'|'bilingual'
     */
    public static function reviewMode(): string
    {
        $raw = strtolower(trim((string) Env::get('V5_BILINGUAL_REVIEW_MODE', self::MODE_BILINGUAL)));
        return match ($raw) {
            self::MODE_LEGACY => self::MODE_LEGACY,
            self::MODE_SHADOW => self::MODE_SHADOW,
            default => self::MODE_BILINGUAL,
        };
    }

    public static function isLazyCardStateReadsEnabled(): bool
    {
        return Env::bool('V5_LAZY_CARD_STATE_READS', true);
    }

    public static function isLegacyDualWriteEnabled(): bool
    {
        return Env::bool('V5_LEGACY_DUAL_WRITE', false);
    }

    public static function nToOneRule(): string
    {
        $raw = strtolower(trim((string) Env::get('V5_N_TO_ONE_RULE', self::N_TO_ONE_CONSERVATIVE)));
        return $raw === '' ? self::N_TO_ONE_CONSERVATIVE : $raw;
    }

    public static function monitoringWindowDays(): int
    {
        $raw = Env::get('V5_MONITORING_WINDOW_DAYS');
        if ($raw === null || !is_numeric(trim($raw))) {
            return self::DEFAULT_MONITORING_WINDOW_DAYS;
        }
        return max(self::MIN_MONITORING_WINDOW_DAYS, min(365, (int) trim($raw)));
    }

    public static function shouldUseBilingualReview(): bool
    {
        return self::reviewMode() === self::MODE_BILINGUAL;
    }

    public static function isShadowComparisonEnabled(): bool
    {
        return self::reviewMode() === self::MODE_SHADOW;
    }

    /**
     * Public non-sensitive status payload exposed via /api/v1/ready and sync diagnostics.
     *
     * @return array<string, mixed>
     */
    public static function statusSnapshot(bool $userCardStateTableReady = false): array
    {
        return [
            'reviewMode' => self::reviewMode(),
            'lazyCardStateReads' => self::isLazyCardStateReadsEnabled(),
            'legacyDualWrite' => self::isLegacyDualWriteEnabled(),
            'nToOneRule' => self::nToOneRule(),
            'monitoringWindowDays' => self::monitoringWindowDays(),
            'userCardStateTableReady' => $userCardStateTableReady,
            'rollbackReady' => self::isLegacyDualWriteEnabled(),
            'legacyCleanupPermitted' => false,
        ];
    }
}
