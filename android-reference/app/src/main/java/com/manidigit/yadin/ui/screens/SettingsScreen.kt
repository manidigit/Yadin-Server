package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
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
import com.manidigit.yadin.domain.subscription.SubscriptionUiState
import com.manidigit.yadin.ui.components.AppUpdateSettingsBadge
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.components.YadinScreenHeader
import com.manidigit.yadin.ui.components.YadinSectionHeader
import com.manidigit.yadin.ui.components.hasActionableUpdate
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

/**
 * صفحه تنظیمات اصلی برنامه یادین با طراحی یکپارچه کارت‌ها، هدرها و چیپ‌های M3.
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
    defaultReviewMode: com.manidigit.yadin.domain.model.ReviewMode = com.manidigit.yadin.domain.model.ReviewMode.FLASHCARD,
    defaultQuizLevel: com.manidigit.yadin.domain.model.QuizLevel = com.manidigit.yadin.domain.model.QuizLevel.BEGINNER,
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
    onSetDefaultReviewMode: (com.manidigit.yadin.domain.model.ReviewMode) -> Unit = {},
    onSetDefaultQuizLevel: (com.manidigit.yadin.domain.model.QuizLevel) -> Unit = {},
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

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(dimensions.screenPadding)
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Standardized Screen Header
        YadinScreenHeader(
            title = stringResource(R.string.settings_title),
            onBack = onBack
        )

        // Section: Cloud Account & Two-Way Sync (Offline-First)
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
            onDismissSyncState = onDismissCloudSyncState
        )

        // Section: Subscription Status & Access Entitlement
        if (subscriptionUiState != null) {
            SubscriptionStatusCard(
                subscriptionState = subscriptionUiState,
                onRefresh = onRefreshSubscription
            )
        }

        // Section: Appearance & Theme Hub
        SettingsAppearanceCard(
            currentThemeId = currentThemeId,
            isDark = isDark,
            uiLanguage = uiLanguage,
            onSelectTheme = onSelectTheme,
            onToggleDarkMode = onToggleDarkMode
        )

        // Difficulty Transition Threshold Card
        SettingsDifficultyThresholdCard(
            difficultyThreshold = difficultyThreshold,
            onSetDifficultyThreshold = onSetDifficultyThreshold
        )

        // Spaced Repetition Algorithm Selector Card (Yadin vs SM-2 vs FSRS)
        SettingsAlgorithmCard(
            reviewAlgorithm = reviewAlgorithm,
            fsrsDesiredRetention = fsrsDesiredRetention,
            subscriptionUiState = subscriptionUiState,
            onRequestReviewAlgorithmChange = onRequestReviewAlgorithmChange,
            onSetFsrsDesiredRetention = onSetFsrsDesiredRetention
        )

        // Language Direction Selector Card
        SettingsLanguageDirectionCard(
            languageDirection = languageDirection,
            onSetLanguageDirection = onSetLanguageDirection
        )

        // Section: UI Language
        SettingsUiLanguageCard(
            uiLanguage = uiLanguage,
            onSetUiLanguage = onSetUiLanguage
        )

        // Section: Audio & TTS Settings
        SettingsTtsCard(
            ttsEnabled = ttsEnabled,
            ttsAutoPlay = ttsAutoPlay,
            ttsSpeechRate = ttsSpeechRate,
            onSetTtsEnabled = onSetTtsEnabled,
            onSetTtsAutoPlay = onSetTtsAutoPlay,
            onSetTtsSpeechRate = onSetTtsSpeechRate
        )

        // Section: Review & Quiz Preferences
        SettingsReviewPreferencesCard(
            showCategoryInReview = showCategoryInReview,
            defaultReviewMode = defaultReviewMode,
            defaultQuizLevel = defaultQuizLevel,
            quizAutoAdvanceSeconds = quizAutoAdvanceSeconds,
            dailyGoal = dailyGoal,
            defaultSessionLimit = defaultSessionLimit,
            onSetShowCategoryInReview = onSetShowCategoryInReview,
            onSetDefaultReviewMode = onSetDefaultReviewMode,
            onSetDefaultQuizLevel = onSetDefaultQuizLevel,
            onSetQuizAutoAdvanceSeconds = onSetQuizAutoAdvanceSeconds,
            onSetDailyGoal = onSetDailyGoal,
            onSetDefaultSessionLimit = onSetDefaultSessionLimit
        )

        // Section: Purge Inactive Words
        YadinCard(
            modifier = Modifier.fillMaxWidth(),
            backgroundColor = colors.surface
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                YadinSectionHeader(
                    title = stringResource(R.string.settings_purge_title),
                    subtitle = stringResource(R.string.settings_purge_desc),
                    icon = YadinIcons.purgeTrash,
                    iconTint = colors.error,
                    modifier = Modifier.weight(1f),
                    trailingContent = {
                        androidx.compose.material3.OutlinedButton(
                            onClick = { showPurgeConfirmDialog = true },
                            colors = ButtonDefaults.outlinedButtonColors(contentColor = colors.error)
                        ) {
                            Text(stringResource(R.string.settings_purge_button), fontWeight = FontWeight.Bold)
                        }
                    }
                )
            }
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

        // Online Vocabulary Database Update Card (Live Yadin Server)
        SettingsSeedUpdateCard(
            installedSeedVersion = installedSeedVersion,
            installedSeedRevision = installedSeedRevision,
            seedUpdateState = seedUpdateState,
            onCheckSeedUpdate = onCheckSeedUpdate
        )

        if (seedUpdateState is SeedUpdateState.Available) {
            SettingsSeedUpdateAvailableDialog(
                state = seedUpdateState,
                uiLanguage = uiLanguage,
                onApplySeedUpdate = onApplySeedUpdate,
                onDismissSeedUpdate = onDismissSeedUpdate
            )
        }

        // Backup & Restore Button
        YadinCard(
            modifier = Modifier.fillMaxWidth(),
            backgroundColor = colors.surface,
            onClick = onOpenBackup
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.settings_backup_title),
                subtitle = stringResource(R.string.settings_backup_desc),
                icon = YadinIcons.backupRestore,
                iconTint = colors.info,
                modifier = Modifier.padding(14.dp)
            )
        }

        // About Us Button
        YadinCard(
            modifier = Modifier.fillMaxWidth(),
            backgroundColor = colors.surface,
            onClick = onOpenAbout
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.settings_about_title),
                subtitle = stringResource(R.string.settings_about_desc),
                icon = YadinIcons.aboutInfo,
                iconTint = colors.primary,
                trailingContent = if (appUpdateState.hasActionableUpdate()) {
                    { AppUpdateSettingsBadge(state = appUpdateState) }
                } else null,
                modifier = Modifier.padding(14.dp)
            )
        }

        // Help & Guide Button
        YadinCard(
            modifier = Modifier.fillMaxWidth(),
            backgroundColor = colors.surface,
            onClick = onOpenHelp
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.settings_help_title),
                subtitle = stringResource(R.string.settings_help_desc),
                icon = YadinIcons.helpGuide,
                iconTint = colors.accentPurple,
                modifier = Modifier.padding(14.dp)
            )
        }

        Spacer(modifier = Modifier.height(20.dp))
    }
}

