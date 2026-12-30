package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.SettingsDao
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.data.sync.SyncOutboxRecorder
import com.manidigit.yadin.domain.model.CardDirection
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

class SettingsRepository(
    private val settingsDao: SettingsDao,
    private val syncOutboxRecorder: SyncOutboxRecorder? = null
) {

    private suspend fun saveSetting(key: String, value: String) {
        settingsDao.setSetting(SettingEntity(key, value))
        syncOutboxRecorder?.recordSetting(key, value)
    }

    val themeIdFlow: Flow<String> = settingsDao.getSettingFlow("themeId")
        .map { it ?: "gemini" }

    val isDarkFlow: Flow<Boolean> = settingsDao.getSettingFlow("isDark")
        .map { it?.toBooleanStrictOrNull() ?: true }

    val uiLanguageFlow: Flow<String> = settingsDao.getSettingFlow("uiLanguage")
        .map { it ?: "fa" }

    val activePairFlow: Flow<String> = settingsDao.getSettingFlow("activePair")
        .map { it ?: "es-fa" }

    val appLanguageDirectionFlow: Flow<CardDirection> = settingsDao.getSettingFlow("appLanguageDirection")
        .map { if (it == "REVERSE") CardDirection.REVERSE else CardDirection.NORMAL }

    val difficultyThresholdFlow: Flow<Int> = settingsDao.getSettingFlow("difficultyThreshold")
        .map { it?.toIntOrNull()?.coerceIn(1, 5) ?: 2 }

    val showCategoryInReviewFlow: Flow<Boolean> = settingsDao.getSettingFlow("showCategoryInReview")
        .map { it?.toBooleanStrictOrNull() ?: false }

    val ttsEnabledFlow: Flow<Boolean> = settingsDao.getSettingFlow("ttsEnabled")
        .map { it?.toBooleanStrictOrNull() ?: true }

    val ttsAutoPlayFlow: Flow<Boolean> = settingsDao.getSettingFlow("ttsAutoPlay")
        .map { it?.toBooleanStrictOrNull() ?: true }

    val ttsSpeechRateFlow: Flow<Float> = settingsDao.getSettingFlow("ttsSpeechRate")
        .map { it?.toFloatOrNull()?.coerceIn(0.5f, 2.0f) ?: 1.0f }

    val quizAutoAdvanceSecondsFlow: Flow<Int> = settingsDao.getSettingFlow("quizAutoAdvanceSeconds")
        .map { it?.toIntOrNull()?.coerceIn(0, 10) ?: 5 }

    val dailyGoalFlow: Flow<Int> = settingsDao.getSettingFlow("dailyGoal")
        .map { it?.toIntOrNull()?.coerceIn(5, 500) ?: 20 }

    val defaultSessionLimitFlow: Flow<Int> = settingsDao.getSettingFlow("defaultSessionLimit")
        .map { it?.toIntOrNull()?.coerceIn(1, 100) ?: 20 }

    val defaultQuizLevelFlow: Flow<com.manidigit.yadin.domain.model.QuizLevel> = settingsDao.getSettingFlow("defaultQuizLevel")
        .map {
            com.manidigit.yadin.domain.model.QuizLevel.fromString(it) ?: com.manidigit.yadin.domain.model.QuizLevel.BEGINNER
        }

    /**
     * جریان داده حالت پیش‌فرض مرور کلمات برنامه.
     * به صورت پیش‌فرض روی فلش‌کارت تعاملی ([com.manidigit.yadin.domain.model.ReviewMode.FLASHCARD]) تنظیم شده است.
     */
    val defaultReviewModeFlow: Flow<com.manidigit.yadin.domain.model.ReviewMode> = settingsDao.getSettingFlow("defaultReviewMode")
        .map {
            try {
                if (it != null) com.manidigit.yadin.domain.model.ReviewMode.valueOf(it) else com.manidigit.yadin.domain.model.ReviewMode.FLASHCARD
            } catch (e: Exception) {
                com.manidigit.yadin.domain.model.ReviewMode.FLASHCARD
            }
        }

    val reviewAlgorithmFlow: Flow<com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm> = settingsDao.getSettingFlow("reviewAlgorithm")
        .map { com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm.fromString(it) }

    val fsrsDesiredRetentionFlow: Flow<Double> = settingsDao.getSettingFlow("fsrsDesiredRetention")
        .map { it?.toDoubleOrNull()?.coerceIn(0.75, 0.97) ?: 0.90 }

    suspend fun setThemeId(themeId: String) {
        saveSetting("themeId", themeId.ifBlank { "gemini" })
    }

    suspend fun setDarkMode(isDark: Boolean) {
        saveSetting("isDark", isDark.toString())
    }

    suspend fun setUiLanguage(language: String) {
        saveSetting("uiLanguage", language)
    }

    suspend fun setActivePair(pair: String) {
        saveSetting("activePair", pair)
    }

    suspend fun setAppLanguageDirection(direction: CardDirection) {
        saveSetting("appLanguageDirection", direction.name)
        val pair = if (direction == CardDirection.NORMAL) "es-fa" else "fa-es"
        saveSetting("activePair", pair)
    }

    suspend fun setDifficultyThreshold(threshold: Int) {
        val clamped = threshold.coerceIn(1, 5)
        saveSetting("difficultyThreshold", clamped.toString())
    }

    suspend fun setShowCategoryInReview(show: Boolean) {
        saveSetting("showCategoryInReview", show.toString())
    }

    suspend fun setTtsEnabled(enabled: Boolean) {
        saveSetting("ttsEnabled", enabled.toString())
    }

    suspend fun setTtsAutoPlay(autoPlay: Boolean) {
        saveSetting("ttsAutoPlay", autoPlay.toString())
    }

    suspend fun setTtsSpeechRate(rate: Float) {
        val clamped = rate.coerceIn(0.5f, 2.0f)
        saveSetting("ttsSpeechRate", clamped.toString())
    }

    suspend fun setQuizAutoAdvanceSeconds(seconds: Int) {
        val clamped = seconds.coerceIn(0, 10)
        saveSetting("quizAutoAdvanceSeconds", clamped.toString())
    }

    suspend fun setDailyGoal(goal: Int) {
        val clamped = goal.coerceIn(5, 500)
        saveSetting("dailyGoal", clamped.toString())
    }

    suspend fun setDefaultSessionLimit(limit: Int) {
        val clamped = limit.coerceIn(1, 100)
        saveSetting("defaultSessionLimit", clamped.toString())
    }

    suspend fun setDefaultQuizLevel(level: com.manidigit.yadin.domain.model.QuizLevel) {
        saveSetting("defaultQuizLevel", level.name)
    }

    suspend fun setDefaultReviewMode(mode: com.manidigit.yadin.domain.model.ReviewMode) {
        saveSetting("defaultReviewMode", mode.name)
    }

    suspend fun setReviewAlgorithm(algorithm: com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm) {
        saveSetting("reviewAlgorithm", algorithm.name)
    }

    suspend fun setFsrsDesiredRetention(retention: Double) {
        val clamped = retention.coerceIn(0.75, 0.97)
        saveSetting("fsrsDesiredRetention", String.format(java.util.Locale.US, "%.2f", clamped))
    }

    val v5BilingualReviewModeFlow: Flow<com.manidigit.yadin.domain.config.BilingualReviewCutoverMode> =
        settingsDao.getSettingFlow(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_REVIEW_MODE)
            .map { com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.fromWireValue(it) }

    val v5LazyCardStateReadsFlow: Flow<Boolean> =
        settingsDao.getSettingFlow(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_LAZY_CARD_STATE_READS)
            .map { it?.toBooleanStrictOrNull() ?: false }

    val v5LegacyDualWriteFlow: Flow<Boolean> =
        settingsDao.getSettingFlow(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_LEGACY_DUAL_WRITE)
            .map { raw ->
                when (raw?.trim()?.lowercase()) {
                    "false", "0" -> false
                    else -> true
                }
            }

    suspend fun getV5CutoverConfig(): com.manidigit.yadin.domain.config.V5CutoverConfig =
        com.manidigit.yadin.domain.config.V5CutoverConfig.fromRaw(
            modeRaw = settingsDao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_REVIEW_MODE),
            lazyCardStateReadsRaw = settingsDao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_LAZY_CARD_STATE_READS),
            legacyDualWriteRaw = settingsDao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_LEGACY_DUAL_WRITE),
            nToOneRuleRaw = settingsDao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_N_TO_ONE_RULE),
            monitoringWindowDaysRaw = settingsDao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_MONITORING_WINDOW_DAYS)
        )

    suspend fun setV5BilingualReviewMode(mode: com.manidigit.yadin.domain.config.BilingualReviewCutoverMode) {
        saveSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_REVIEW_MODE, mode.wireValue)
    }

    suspend fun setV5LazyCardStateReads(enabled: Boolean) {
        saveSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_LAZY_CARD_STATE_READS, enabled.toString())
    }

    suspend fun setV5LegacyDualWrite(enabled: Boolean) {
        saveSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_LEGACY_DUAL_WRITE, enabled.toString())
    }

    suspend fun applyServerV5Cutover(dto: com.manidigit.yadin.data.remote.ServerV5CutoverDto) {
        val mode = com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.fromWireValue(dto.bilingualReviewMode)
        val safeWindow = dto.monitoringWindowDays.coerceIn(
            com.manidigit.yadin.domain.config.V5CutoverConfig.MIN_MONITORING_WINDOW_DAYS,
            365
        )
        val safeRule = dto.nToOneRule.trim().lowercase().ifEmpty {
            com.manidigit.yadin.domain.config.V5CutoverConfig.N_TO_ONE_CONSERVATIVE
        }
        saveSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_REVIEW_MODE, mode.wireValue)
        saveSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_LAZY_CARD_STATE_READS, dto.lazyCardStateReads.toString())
        saveSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_LEGACY_DUAL_WRITE, dto.legacyDualWrite.toString())
        saveSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_N_TO_ONE_RULE, safeRule)
        saveSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_MONITORING_WINDOW_DAYS, safeWindow.toString())
    }
}
