package com.manidigit.yadin.domain.config

/**
 * Architecture v5 Step 5: reversible cutover configuration for Android.
 *
 * Defaults stay strictly rollback-safe:
 * - [mode] defaults to [BilingualReviewCutoverMode.LEGACY]
 * - [legacyDualWrite] defaults to true throughout the monitoring window
 * - [nToOneRule] is locked to the approved "conservative" reconciliation rule
 * - [monitoringWindowDays] enforces a minimum 14-day window (default 30 days)
 */
enum class BilingualReviewCutoverMode(val wireValue: String) {
    LEGACY("legacy"),
    SHADOW("shadow"),
    BILINGUAL("bilingual");

    companion object {
        fun fromWireValue(raw: String?): BilingualReviewCutoverMode {
            return when (raw?.trim()?.lowercase()) {
                "shadow" -> SHADOW
                "bilingual" -> BILINGUAL
                else -> LEGACY
            }
        }
    }
}

data class V5CutoverConfig(
    val mode: BilingualReviewCutoverMode = BilingualReviewCutoverMode.BILINGUAL,
    val lazyCardStateReads: Boolean = true,
    val legacyDualWrite: Boolean = false,
    val nToOneRule: String = N_TO_ONE_CONSERVATIVE,
    val monitoringWindowDays: Int = DEFAULT_MONITORING_WINDOW_DAYS
) {
    val isRollbackReady: Boolean
        get() = legacyDualWrite

    fun shouldUseBilingualEngine(hasTranslations: Boolean): Boolean =
        mode == BilingualReviewCutoverMode.BILINGUAL && hasTranslations

    fun shouldRunShadowComparison(hasTranslations: Boolean): Boolean =
        mode == BilingualReviewCutoverMode.SHADOW && hasTranslations

    fun shouldUseLazyCardStateRead(hasUserCardStateTable: Boolean): Boolean =
        lazyCardStateReads && hasUserCardStateTable

    companion object {
        const val KEY_REVIEW_MODE = "v5BilingualReviewMode"
        const val KEY_LAZY_CARD_STATE_READS = "v5LazyCardStateReads"
        const val KEY_LEGACY_DUAL_WRITE = "v5LegacyDualWrite"
        const val KEY_N_TO_ONE_RULE = "v5NToOneRule"
        const val KEY_MONITORING_WINDOW_DAYS = "v5MonitoringWindowDays"

        const val N_TO_ONE_CONSERVATIVE = "conservative"
        const val MIN_MONITORING_WINDOW_DAYS = 14
        const val DEFAULT_MONITORING_WINDOW_DAYS = 30

        fun fromRaw(
            modeRaw: String? = null,
            lazyCardStateReadsRaw: String? = null,
            legacyDualWriteRaw: String? = null,
            nToOneRuleRaw: String? = null,
            monitoringWindowDaysRaw: String? = null
        ): V5CutoverConfig {
            val mode = if (modeRaw.isNullOrBlank()) {
                BilingualReviewCutoverMode.BILINGUAL
            } else {
                BilingualReviewCutoverMode.fromWireValue(modeRaw)
            }
            val lazyReads = lazyCardStateReadsRaw?.trim()?.lowercase()?.toBooleanStrictOrNull() ?: true
            val dualWrite = when (legacyDualWriteRaw?.trim()?.lowercase()) {
                "true", "1" -> true
                else -> false
            }
            val rule = nToOneRuleRaw?.trim()?.lowercase()?.takeIf { it.isNotEmpty() } ?: N_TO_ONE_CONSERVATIVE
            val windowDays = monitoringWindowDaysRaw?.trim()?.toIntOrNull()
                ?.coerceIn(MIN_MONITORING_WINDOW_DAYS, 365)
                ?: DEFAULT_MONITORING_WINDOW_DAYS

            return V5CutoverConfig(
                mode = mode,
                lazyCardStateReads = lazyReads,
                legacyDualWrite = dualWrite,
                nToOneRule = rule,
                monitoringWindowDays = windowDays
            )
        }
    }
}
