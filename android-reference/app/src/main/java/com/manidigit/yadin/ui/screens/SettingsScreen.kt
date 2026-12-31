package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.data.remote.CloudAccountSession
import com.manidigit.yadin.data.remote.CloudSyncState
import com.manidigit.yadin.data.repository.AppUpdateState
import com.manidigit.yadin.data.repository.SeedImporter
import com.manidigit.yadin.data.repository.SeedUpdateState
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.model.toStringRes
import com.manidigit.yadin.domain.model.toSubtitleRes
import com.manidigit.yadin.domain.model.toTitleRes
import com.manidigit.yadin.domain.subscription.SubscriptionPlan
import com.manidigit.yadin.domain.subscription.SubscriptionUiState
import com.manidigit.yadin.ui.components.AppUpdateSettingsBadge
import com.manidigit.yadin.ui.components.YadinScreenHeader
import com.manidigit.yadin.ui.components.getDifficultyIcon
import com.manidigit.yadin.ui.components.getReviewModeIcon
import com.manidigit.yadin.ui.components.hasActionableUpdate
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.theme.YadinThemeRegistry
import com.manidigit.yadin.ui.util.formatDigits
import kotlin.math.abs

/**
 * صفحه تنظیمات یادین با چیدمان فشرده، بخش‌های تاشوی تک‌باز، منوهای بازشو و کلیدهای روشن/خاموش.
 * تمام رنگ‌ها، توکن‌ها و منطق داخلی تم فعال برنامه دست‌نخورده حفظ شده‌اند.
 */
@Composable
fun SettingsScreen(
    currentThemeId: String,
    isDark: Boolean,
    difficultyThreshold: Int = 2,
    languageDirection: CardDirection = CardDirection.NORMAL,
    uiLanguage: String = "fa",
    reviewAlgorithm: SpacedRepetitionAlgorithm = SpacedRepetitionAlgorithm.FSRS,
    fsrsDesiredRetention: Double = 0.90,
    subscriptionUiState: SubscriptionUiState? = null,
    pendingLeaveFsrsAlgorithm: SpacedRepetitionAlgorithm? = null,
    ttsEnabled: Boolean = true,
    ttsAutoPlay: Boolean = true,
    ttsSpeechRate: Float = 1.0f,
    showCategoryInReview: Boolean = false,
    quizAutoAdvanceSeconds: Int = 5,
    dailyGoal: Int = 20,
    defaultSessionLimit: Int = 20,
    defaultReviewMode: ReviewMode = ReviewMode.FLASHCARD,
    defaultQuizLevel: QuizLevel = QuizLevel.BEGINNER,
    installedSeedVersion: String = SeedImporter.CURRENT_SEED_VERSION,
    installedSeedRevision: Int = SeedImporter.CURRENT_BUNDLED_SEED_REVISION,
    seedUpdateState: SeedUpdateState = SeedUpdateState.Idle,
    appUpdateState: AppUpdateState = AppUpdateState.Idle,
    cloudAccount: CloudAccountSession? = null,
    cloudSyncState: CloudSyncState = CloudSyncState.Idle,
    googleClientId: String? = null,
    pendingSyncCount: Int = 0,
    lastSyncedAt: String? = null,
    onSelectTheme: (String) -> Unit,
    onToggleDarkMode: (Boolean) -> Unit,
    onSetDifficultyThreshold: (Int) -> Unit = {},
    onSetLanguageDirection: (CardDirection) -> Unit = {},
    onSetUiLanguage: (String) -> Unit = {},
    onSetReviewAlgorithm: (SpacedRepetitionAlgorithm) -> Unit = {},
    onRequestReviewAlgorithmChange: (SpacedRepetitionAlgorithm) -> Unit = onSetReviewAlgorithm,
    onConfirmLeaveFsrs: () -> Unit = {},
    onDismissLeaveFsrs: () -> Unit = {},
    onRefreshSubscription: () -> Unit = {},
    onSetFsrsDesiredRetention: (Double) -> Unit = {},
    onSetTtsEnabled: (Boolean) -> Unit = {},
    onSetTtsAutoPlay: (Boolean) -> Unit = {},
    onSetTtsSpeechRate: (Float) -> Unit = {},
    onSetShowCategoryInReview: (Boolean) -> Unit = {},
    onSetQuizAutoAdvanceSeconds: (Int) -> Unit = {},
    onSetDailyGoal: (Int) -> Unit = {},
    onSetDefaultSessionLimit: (Int) -> Unit = {},
    onSetDefaultReviewMode: (ReviewMode) -> Unit = {},
    onSetDefaultQuizLevel: (QuizLevel) -> Unit = {},
    onPurgeInactiveWords: (onComplete: (Int) -> Unit) -> Unit = {},
    onCheckSeedUpdate: () -> Unit = {},
    onApplySeedUpdate: () -> Unit = {},
    onDismissSeedUpdate: () -> Unit = {},
    onLoginToCloud: (identifier: String, password: String) -> Unit = { _, _ -> },
    onLoadGoogleAuthConfig: () -> Unit = {},
    onResolveGoogleClientId: suspend () -> Result<String?> = { Result.success(googleClientId) },
    onLoginWithGoogle: (idToken: String) -> Unit = {},
    onGoogleAuthError: (String) -> Unit = {},
    onSyncCloudNow: () -> Unit = {},
    onLogoutFromCloud: () -> Unit = {},
    onDismissCloudSyncState: () -> Unit = {},
    onOpenBackup: () -> Unit,
    onOpenHelp: () -> Unit,
    onOpenAbout: () -> Unit,
    onBack: () -> Unit
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current
    var expandedSectionName by rememberSaveable { mutableStateOf<String?>(null) }
    val expandedSection = expandedSectionName?.let { name ->
        runCatching { SettingsAccordionSection.valueOf(name) }.getOrNull()
    }
    val toggleSection: (SettingsAccordionSection) -> Unit = { target ->
        expandedSectionName = if (expandedSection == target) null else target.name
    }

    var showPurgeConfirmDialog by remember { mutableStateOf(false) }
    var showPurgeReportDialog by remember { mutableStateOf(false) }
    var purgedCountResult by remember { mutableStateOf(0) }

    if (pendingLeaveFsrsAlgorithm != null) {
        AlertDialog(
            onDismissRequest = onDismissLeaveFsrs,
            title = { Text(stringResource(R.string.sub_fsrs_leave_confirm_title), fontWeight = FontWeight.Bold) },
            text = { Text(stringResource(R.string.sub_fsrs_leave_confirm_msg), fontSize = 13.sp) },
            confirmButton = {
                Button(
                    onClick = onConfirmLeaveFsrs,
                    colors = ButtonDefaults.buttonColors(containerColor = colors.warning)
                ) {
                    Text(stringResource(R.string.sub_fsrs_leave_confirm_btn), fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = onDismissLeaveFsrs) {
                    Text(stringResource(R.string.sub_fsrs_leave_cancel_btn))
                }
            }
        )
    }

    if (showPurgeConfirmDialog) {
        AlertDialog(
            onDismissRequest = { showPurgeConfirmDialog = false },
            title = { Text(stringResource(R.string.settings_purge_confirm_title), fontWeight = FontWeight.Bold) },
            text = { Text(stringResource(R.string.settings_purge_confirm_msg)) },
            confirmButton = {
                Button(
                    onClick = {
                        showPurgeConfirmDialog = false
                        onPurgeInactiveWords { count ->
                            purgedCountResult = count
                            showPurgeReportDialog = true
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = colors.error)
                ) {
                    Text(stringResource(R.string.action_yes_purge), fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showPurgeConfirmDialog = false }) {
                    Text(stringResource(R.string.action_cancel))
                }
            }
        )
    }

    if (showPurgeReportDialog) {
        AlertDialog(
            onDismissRequest = { showPurgeReportDialog = false },
            title = { Text(stringResource(R.string.settings_purge_success_title), fontWeight = FontWeight.Bold, color = colors.onSurface) },
            text = {
                Text(
                    text = if (purgedCountResult > 0)
                        stringResource(R.string.settings_purge_success_msg, purgedCountResult.formatDigits())
                    else
                        stringResource(R.string.settings_purge_desc),
                    color = colors.onSurface
                )
            },
            confirmButton = {
                Button(
                    onClick = { showPurgeReportDialog = false },
                    colors = ButtonDefaults.buttonColors(containerColor = colors.primary)
                ) {
                    Text(stringResource(R.string.action_confirm), fontWeight = FontWeight.Bold)
                }
            }
        )
    }

    if (seedUpdateState is SeedUpdateState.Available) {
        SettingsSeedUpdateAvailableDialog(
            state = seedUpdateState,
            uiLanguage = uiLanguage,
            onApplySeedUpdate = onApplySeedUpdate,
            onDismissSeedUpdate = onDismissSeedUpdate
        )
    }

    // Live summaries for collapsed headers
    val accountPlanSummary = subscriptionUiState?.let {
        when (it.evaluation.plan) {
            SubscriptionPlan.FREE -> stringResource(R.string.sub_plan_free)
            SubscriptionPlan.TRIAL -> stringResource(R.string.sub_plan_trial)
            SubscriptionPlan.MONTHLY_1 -> stringResource(R.string.sub_plan_one_month)
            SubscriptionPlan.MONTHLY_3 -> stringResource(R.string.sub_plan_three_months)
            SubscriptionPlan.MONTHLY_6 -> stringResource(R.string.sub_plan_six_months)
            SubscriptionPlan.MONTHLY_12 -> stringResource(R.string.sub_plan_one_year)
            SubscriptionPlan.UNLIMITED -> stringResource(R.string.sub_plan_unlimited)
        }
    }
    val accountSyncSummary = when {
        cloudAccount == null -> stringResource(R.string.settings_account_local_summary)
        pendingSyncCount > 0 -> stringResource(
            R.string.settings_account_sync_pending_fmt,
            pendingSyncCount.formatDigits()
        )
        else -> stringResource(R.string.settings_account_synced_summary)
    }
    val accountSummary = listOfNotNull(
        cloudAccount?.user?.displayName?.takeIf { it.isNotBlank() } ?: cloudAccount?.user?.username,
        accountSyncSummary,
        accountPlanSummary
    ).joinToString(" • ")

    val modeLabel = if (defaultReviewMode == ReviewMode.QUIZ) {
        stringResource(R.string.review_mode_quiz)
    } else {
        stringResource(R.string.review_mode_flashcard)
    }
    val quizLevelLabel = stringResource(defaultQuizLevel.toStringRes())
    val dirShort = if (languageDirection == CardDirection.NORMAL) "es → fa" else "fa → es"
    val reviewSummary = "$dirShort • $modeLabel • $quizLevelLabel • ${stringResource(R.string.settings_cards_count_fmt, dailyGoal.formatDigits())}"

    val rateLabelStr = "${ttsSpeechRate}x".replace(".0x", "x").formatDigits()
    val audioSummary = "${stringResource(if (ttsEnabled) R.string.settings_tts_on_summary else R.string.settings_tts_off_summary)} • $rateLabelStr"

    val availableThemes = remember { YadinThemeRegistry.allThemes() }
    val activeTheme = remember(currentThemeId) { YadinThemeRegistry.getTheme(currentThemeId) }
    val activeThemeTitle = activeTheme.titleRes?.let { stringResource(it) } ?: activeTheme.localizedTitle(uiLanguage)
    val darkLabel = stringResource(if (isDark) R.string.settings_theme_dark_label else R.string.settings_theme_light_label)
    val uiLangShort = if (uiLanguage == "fa") stringResource(R.string.settings_ui_lang_fa) else stringResource(R.string.settings_ui_lang_en)
    val appearanceSummary = "$activeThemeTitle • $darkLabel • $uiLangShort"

    val algoTitle = stringResource(reviewAlgorithm.toTitleRes())
    val retentionPct = (fsrsDesiredRetention * 100).toInt()
    val algoDisplay = if (reviewAlgorithm == SpacedRepetitionAlgorithm.FSRS) {
        "$algoTitle (${retentionPct.formatDigits()}٪)"
    } else {
        algoTitle
    }
    val advancedSummary = "$algoDisplay • ${stringResource(R.string.settings_threshold_summary_fmt, difficultyThreshold.formatDigits())}"

    val dataSummary = stringResource(R.string.settings_seed_summary_fmt, installedSeedRevision.formatDigits())
    val helpSummary = stringResource(R.string.settings_help_desc)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(dimensions.screenPadding)
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        YadinScreenHeader(
            title = stringResource(R.string.settings_title),
            onBack = onBack
        )

        // 1. Account & Subscription
        SettingsAccordionCard(
            title = stringResource(R.string.settings_group_account_title),
            summary = accountSummary,
            icon = Icons.Default.AccountCircle,
            iconTint = if (cloudAccount != null) colors.success else colors.primary,
            expanded = expandedSection == SettingsAccordionSection.ACCOUNT,
            onToggle = { toggleSection(SettingsAccordionSection.ACCOUNT) },
            testTag = "settings_section_account"
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                CloudSyncSection(
                    cloudAccount = cloudAccount,
                    cloudSyncState = cloudSyncState,
                    pendingSyncCount = pendingSyncCount,
                    lastSyncedAt = lastSyncedAt,
                    googleClientId = googleClientId,
                    onLoadGoogleAuthConfig = onLoadGoogleAuthConfig,
                    onResolveGoogleClientId = onResolveGoogleClientId,
                    onLogin = onLoginToCloud,
                    onLoginWithGoogle = onLoginWithGoogle,
                    onGoogleAuthError = onGoogleAuthError,
                    onSyncNow = onSyncCloudNow,
                    onLogout = onLogoutFromCloud,
                    onDismissSyncState = onDismissCloudSyncState,
                    embedded = true
                )
                if (subscriptionUiState != null) {
                    SettingsRowDivider()
                    SubscriptionStatusCard(
                        subscriptionState = subscriptionUiState,
                        onRefresh = onRefreshSubscription,
                        embedded = true
                    )
                }
            }
        }

        // 2. Review & Quiz
        SettingsAccordionCard(
            title = stringResource(R.string.settings_group_review_title),
            summary = reviewSummary,
            icon = getReviewModeIcon(ReviewMode.QUIZ),
            iconTint = colors.accentPurple,
            expanded = expandedSection == SettingsAccordionSection.REVIEW,
            onToggle = { toggleSection(SettingsAccordionSection.REVIEW) },
            testTag = "settings_section_review"
        ) {
            SettingsDropdownRow(
                label = stringResource(R.string.settings_language_direction_title),
                selectedValue = languageDirection,
                options = listOf(
                    SettingsDropdownOption(
                        value = CardDirection.NORMAL,
                        label = stringResource(R.string.settings_lang_normal),
                        subtitle = "es → fa"
                    ),
                    SettingsDropdownOption(
                        value = CardDirection.REVERSE,
                        label = stringResource(R.string.settings_lang_reverse),
                        subtitle = "fa → es"
                    )
                ),
                onSelect = onSetLanguageDirection,
                testTag = "settings_direction_dropdown"
            )
            SettingsRowDivider()

            SettingsDropdownRow(
                label = stringResource(R.string.settings_default_mode_label),
                selectedValue = defaultReviewMode,
                options = listOf(
                    SettingsDropdownOption(ReviewMode.FLASHCARD, stringResource(R.string.review_mode_flashcard)),
                    SettingsDropdownOption(ReviewMode.QUIZ, stringResource(R.string.review_mode_quiz))
                ),
                onSelect = onSetDefaultReviewMode,
                testTag = "settings_default_mode_dropdown"
            )
            SettingsRowDivider()

            SettingsDropdownRow(
                label = stringResource(R.string.settings_default_quiz_level_label),
                selectedValue = defaultQuizLevel,
                options = QuizLevel.entries.map { lvl ->
                    SettingsDropdownOption(lvl, stringResource(lvl.toStringRes()))
                },
                onSelect = onSetDefaultQuizLevel,
                testTag = "settings_quiz_level_dropdown"
            )
            SettingsRowDivider()

            val autoAdvanceValues = remember(quizAutoAdvanceSeconds) {
                (listOf(0, 1, 2, 3, 5) + quizAutoAdvanceSeconds).distinct().sorted()
            }
            SettingsDropdownRow(
                label = stringResource(R.string.settings_auto_advance_label),
                selectedValue = quizAutoAdvanceSeconds,
                options = autoAdvanceValues.map { sec ->
                    val label = if (sec == 0) {
                        stringResource(R.string.settings_auto_advance_off)
                    } else {
                        stringResource(R.string.settings_auto_advance_sec_fmt, sec.formatDigits())
                    }
                    SettingsDropdownOption(sec, label)
                },
                onSelect = onSetQuizAutoAdvanceSeconds,
                testTag = "settings_auto_advance_dropdown"
            )
            SettingsRowDivider()

            val dailyGoalValues = remember(dailyGoal) {
                (listOf(10, 20, 30, 50, 100) + dailyGoal).distinct().sorted()
            }
            SettingsDropdownRow(
                label = stringResource(R.string.settings_daily_goal_row_label),
                selectedValue = dailyGoal,
                options = dailyGoalValues.map { g ->
                    SettingsDropdownOption(g, stringResource(R.string.settings_cards_count_fmt, g.formatDigits()))
                },
                onSelect = onSetDailyGoal,
                testTag = "settings_daily_goal_dropdown"
            )
            SettingsRowDivider()

            val sessionLimitValues = remember(defaultSessionLimit) {
                (listOf(10, 20, 30, 50, 100) + defaultSessionLimit).distinct().sorted()
            }
            SettingsDropdownRow(
                label = stringResource(R.string.settings_session_limit_row_label),
                selectedValue = defaultSessionLimit,
                options = sessionLimitValues.map { lim ->
                    SettingsDropdownOption(lim, stringResource(R.string.settings_cards_count_fmt, lim.formatDigits()))
                },
                onSelect = onSetDefaultSessionLimit,
                testTag = "settings_session_limit_dropdown"
            )
            SettingsRowDivider()

            SettingsSwitchRow(
                label = stringResource(R.string.settings_show_cat_in_review),
                checked = showCategoryInReview,
                onCheckedChange = onSetShowCategoryInReview,
                testTag = "settings_show_category_switch"
            )
        }

        // 3. Audio (TTS)
        SettingsAccordionCard(
            title = stringResource(R.string.settings_group_audio_title),
            summary = audioSummary,
            icon = YadinIcons.speakAudio,
            iconTint = colors.primary,
            expanded = expandedSection == SettingsAccordionSection.AUDIO,
            onToggle = { toggleSection(SettingsAccordionSection.AUDIO) },
            testTag = "settings_section_audio"
        ) {
            SettingsSwitchRow(
                label = stringResource(R.string.settings_tts_enabled),
                checked = ttsEnabled,
                onCheckedChange = onSetTtsEnabled,
                testTag = "settings_tts_enabled_switch"
            )
            SettingsRowDivider()

            SettingsSwitchRow(
                label = stringResource(R.string.settings_tts_auto_play),
                checked = ttsAutoPlay,
                onCheckedChange = onSetTtsAutoPlay,
                testTag = "settings_tts_autoplay_switch"
            )
            SettingsRowDivider()

            val rateOptions = listOf(0.75f to "0.75x", 0.9f to "0.9x", 1.0f to "1.0x", 1.25f to "1.25x")
            val matchedRate = rateOptions.firstOrNull { abs(it.first - ttsSpeechRate) < 0.05f }?.first ?: 1.0f
            SettingsDropdownRow(
                label = stringResource(R.string.settings_tts_rate_label),
                selectedValue = matchedRate,
                options = rateOptions.map { (valFloat, rawLabel) ->
                    SettingsDropdownOption(valFloat, rawLabel.formatDigits())
                },
                onSelect = onSetTtsSpeechRate,
                testTag = "settings_tts_rate_dropdown"
            )
        }

        // 4. Appearance & Language
        SettingsAccordionCard(
            title = stringResource(R.string.settings_group_appearance_title),
            summary = appearanceSummary,
            icon = YadinIcons.themePalette,
            iconTint = colors.info,
            expanded = expandedSection == SettingsAccordionSection.APPEARANCE,
            onToggle = { toggleSection(SettingsAccordionSection.APPEARANCE) },
            testTag = "settings_section_appearance"
        ) {
            if (availableThemes.size > 1) {
                SettingsDropdownRow(
                    label = stringResource(R.string.settings_theme_label),
                    selectedValue = activeTheme.id,
                    options = availableThemes.map { spec ->
                        SettingsDropdownOption(
                            value = spec.id,
                            label = spec.titleRes?.let { stringResource(it) } ?: spec.localizedTitle(uiLanguage)
                        )
                    },
                    onSelect = onSelectTheme,
                    testTag = "settings_theme_dropdown"
                )
                SettingsRowDivider()
            }

            SettingsSwitchRow(
                label = stringResource(R.string.settings_dark_mode_label),
                checked = isDark,
                onCheckedChange = onToggleDarkMode,
                testTag = "settings_dark_mode_switch"
            )
            SettingsRowDivider()

            SettingsDropdownRow(
                label = stringResource(R.string.settings_ui_lang_title),
                selectedValue = if (uiLanguage == "en") "en" else "fa",
                options = listOf(
                    SettingsDropdownOption(
                        value = "fa",
                        label = stringResource(R.string.settings_ui_lang_fa),
                        subtitle = stringResource(R.string.settings_ui_lang_fa_sub)
                    ),
                    SettingsDropdownOption(
                        value = "en",
                        label = stringResource(R.string.settings_ui_lang_en),
                        subtitle = stringResource(R.string.settings_ui_lang_en_sub)
                    )
                ),
                onSelect = onSetUiLanguage,
                testTag = "settings_ui_lang_dropdown"
            )
        }

        // 5. Advanced: Algorithm & Threshold
        SettingsAccordionCard(
            title = stringResource(R.string.settings_group_advanced_title),
            summary = advancedSummary,
            icon = getDifficultyIcon(VocabularyDifficulty.MEDIUM),
            iconTint = colors.warning,
            expanded = expandedSection == SettingsAccordionSection.ADVANCED,
            onToggle = { toggleSection(SettingsAccordionSection.ADVANCED) },
            testTag = "settings_section_advanced"
        ) {
            SettingsDropdownRow(
                label = stringResource(R.string.settings_diff_threshold_title),
                selectedValue = difficultyThreshold,
                options = listOf(1, 2, 3, 4, 5).map { n ->
                    SettingsDropdownOption(n, n.formatDigits())
                },
                onSelect = onSetDifficultyThreshold,
                testTag = "settings_diff_threshold_dropdown",
                helpText = stringResource(R.string.settings_diff_threshold_help)
            )
            SettingsRowDivider()

            SettingsDropdownRow(
                label = stringResource(R.string.settings_algo_section_title),
                selectedValue = reviewAlgorithm,
                options = SpacedRepetitionAlgorithm.entries.map { algo ->
                    val isFsrsLocked = algo == SpacedRepetitionAlgorithm.FSRS &&
                        subscriptionUiState != null &&
                        !subscriptionUiState.canActivateFsrs &&
                        reviewAlgorithm != SpacedRepetitionAlgorithm.FSRS
                    SettingsDropdownOption(
                        value = algo,
                        label = stringResource(algo.toTitleRes()),
                        subtitle = if (isFsrsLocked) {
                            stringResource(R.string.sub_fsrs_locked_badge)
                        } else {
                            stringResource(algo.toSubtitleRes())
                        },
                        isLocked = isFsrsLocked
                    )
                },
                onSelect = onRequestReviewAlgorithmChange,
                testTag = "settings_algorithm_dropdown",
                helpText = stringResource(R.string.settings_algo_help)
            )

            if (reviewAlgorithm == SpacedRepetitionAlgorithm.FSRS) {
                if (subscriptionUiState != null && !subscriptionUiState.canActivateFsrs) {
                    Text(
                        text = stringResource(R.string.sub_fsrs_leave_confirm_msg),
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.warning,
                        modifier = Modifier.padding(vertical = 4.dp)
                    )
                }
                SettingsRowDivider()
                val retentionOptions = listOf(
                    0.85 to R.string.settings_fsrs_retention_85,
                    0.90 to R.string.settings_fsrs_retention_90,
                    0.95 to R.string.settings_fsrs_retention_95
                )
                val selectedRetention = retentionOptions.firstOrNull {
                    abs(fsrsDesiredRetention - it.first) < 0.02
                }?.first ?: 0.90
                SettingsDropdownRow(
                    label = stringResource(R.string.settings_fsrs_retention_title),
                    selectedValue = selectedRetention,
                    options = retentionOptions.map { (retVal, labelRes) ->
                        SettingsDropdownOption(retVal, stringResource(labelRes))
                    },
                    onSelect = onSetFsrsDesiredRetention,
                    testTag = "settings_fsrs_retention_dropdown",
                    helpText = stringResource(R.string.settings_fsrs_retention_help)
                )
            }
        }

        // 6. Data (Backup, Seed Update, Purge Trash)
        SettingsAccordionCard(
            title = stringResource(R.string.settings_group_data_title),
            summary = dataSummary,
            icon = YadinIcons.databaseStorage,
            iconTint = colors.info,
            expanded = expandedSection == SettingsAccordionSection.DATA,
            onToggle = { toggleSection(SettingsAccordionSection.DATA) },
            testTag = "settings_section_data"
        ) {
            SettingsActionRow(
                title = stringResource(R.string.settings_backup_title),
                subtitle = stringResource(R.string.settings_backup_desc),
                icon = YadinIcons.backupRestore,
                iconTint = colors.info,
                onClick = onOpenBackup,
                testTag = "settings_open_backup_row"
            )
            SettingsRowDivider()

            SettingsSeedUpdateCard(
                installedSeedVersion = installedSeedVersion,
                installedSeedRevision = installedSeedRevision,
                seedUpdateState = seedUpdateState,
                onCheckSeedUpdate = onCheckSeedUpdate,
                embedded = true
            )
            SettingsRowDivider()

            SettingsActionRow(
                title = stringResource(R.string.settings_purge_title),
                subtitle = stringResource(R.string.settings_purge_desc),
                icon = YadinIcons.purgeTrash,
                iconTint = colors.error,
                onClick = { showPurgeConfirmDialog = true },
                testTag = "settings_purge_trash_row",
                trailingContent = {
                    Text(
                        text = stringResource(R.string.settings_purge_button),
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                        color = colors.error
                    )
                }
            )
        }

        // 7. Help & About
        SettingsAccordionCard(
            title = stringResource(R.string.settings_group_help_title),
            summary = helpSummary,
            icon = YadinIcons.helpGuide,
            iconTint = colors.accentPurple,
            expanded = expandedSection == SettingsAccordionSection.HELP,
            onToggle = { toggleSection(SettingsAccordionSection.HELP) },
            testTag = "settings_section_help",
            trailingBadge = if (appUpdateState.hasActionableUpdate()) {
                { AppUpdateSettingsBadge(state = appUpdateState) }
            } else null
        ) {
            SettingsActionRow(
                title = stringResource(R.string.settings_help_title),
                subtitle = stringResource(R.string.settings_help_desc),
                icon = YadinIcons.helpGuide,
                iconTint = colors.accentPurple,
                onClick = onOpenHelp,
                testTag = "settings_open_help_row"
            )
            SettingsRowDivider()

            SettingsActionRow(
                title = stringResource(R.string.settings_about_title),
                subtitle = stringResource(R.string.settings_about_desc),
                icon = YadinIcons.aboutInfo,
                iconTint = colors.primary,
                onClick = onOpenAbout,
                testTag = "settings_open_about_row",
                trailingContent = if (appUpdateState.hasActionableUpdate()) {
                    { AppUpdateSettingsBadge(state = appUpdateState) }
                } else null
            )
        }

        Spacer(modifier = Modifier.height(20.dp))
    }
}
