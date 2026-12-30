package com.manidigit.yadin

import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.manidigit.yadin.data.repository.AppUpdateState
import com.manidigit.yadin.domain.model.ParseResult
import com.manidigit.yadin.domain.model.ParsedEntry
import com.manidigit.yadin.ui.screens.AddEditWordScreen
import com.manidigit.yadin.ui.screens.BackupScreen
import com.manidigit.yadin.ui.screens.ImportReviewScreen
import com.manidigit.yadin.ui.screens.ImportScreen
import com.manidigit.yadin.ui.screens.ReviewItem
import com.manidigit.yadin.ui.screens.SettingsScreen
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.viewmodel.MainViewModel
import com.manidigit.yadin.ui.viewmodel.Screen

@Composable
fun YadinBottomBar(
    currentScreen: Screen,
    enabled: Boolean = true,
    hasAppUpdateBadge: Boolean = false,
    onNavigate: (Screen) -> Unit
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current

    val items = listOf(
        Triple(Screen.Home, stringResource(R.string.nav_home), YadinIcons.navHome),
        Triple(Screen.ReviewSetup(), stringResource(R.string.nav_review), YadinIcons.navReview),
        Triple(Screen.Library, stringResource(R.string.nav_library), YadinIcons.navLibrary),
        Triple(Screen.ProgressStats, stringResource(R.string.nav_progress), YadinIcons.navProgress),
        Triple(Screen.Settings, stringResource(R.string.nav_settings), YadinIcons.navSettings)
    )

    NavigationBar(
        containerColor = colors.surface,
        tonalElevation = dimensions.cardElevation,
        modifier = Modifier.height(dimensions.navHeight)
    ) {
        items.forEach { (targetScreen, label, icon) ->
            val isSelected = when (targetScreen) {
                is Screen.Home -> currentScreen is Screen.Home
                is Screen.ReviewSetup -> currentScreen is Screen.ReviewSetup
                is Screen.Library -> currentScreen is Screen.Library
                is Screen.ProgressStats -> currentScreen is Screen.ProgressStats
                is Screen.Settings -> currentScreen is Screen.Settings
                else -> false
            }

            NavigationBarItem(
                selected = isSelected,
                enabled = enabled,
                onClick = { if (enabled) onNavigate(targetScreen) },
                icon = {
                    if (targetScreen is Screen.Settings && hasAppUpdateBadge) {
                        Box(contentAlignment = Alignment.TopEnd) {
                            Icon(
                                imageVector = icon,
                                contentDescription = label,
                                modifier = Modifier.size(22.dp)
                            )
                            Box(
                                modifier = Modifier
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(colors.primary)
                                    .border(1.dp, colors.surface, CircleShape)
                            )
                        }
                    } else {
                        Icon(
                            imageVector = icon,
                            contentDescription = label,
                            modifier = Modifier.size(22.dp)
                        )
                    }
                },
                label = {
                    Text(
                        text = label,
                        fontSize = 11.sp,
                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal
                    )
                },
                colors = NavigationBarItemDefaults.colors(
                    selectedIconColor = colors.primary,
                    selectedTextColor = colors.primary,
                    indicatorColor = colors.primary.copy(alpha = 0.15f),
                    unselectedIconColor = colors.onSurfaceVariant,
                    unselectedTextColor = colors.onSurfaceVariant
                )
            )
        }
    }
}

@Composable
internal fun EditWordRoute(
    viewModel: MainViewModel,
    screen: Screen.EditWordScreen,
    isAdmin: Boolean,
    navContext: Context
) {
    val wordDetail by viewModel.selectedWordDetail.collectAsStateWithLifecycle()
    val categories by viewModel.categories.collectAsStateWithLifecycle()
    val appLanguageDirection by viewModel.appLanguageDirection.collectAsStateWithLifecycle()
    val targetWord = if (screen.conceptId != null) wordDetail else null

    AddEditWordScreen(
        initialWord = targetWord,
        categories = categories,
        languageDirection = appLanguageDirection,
        isAdmin = isAdmin,
        onSave = { src, trans, cat, note, catIds, grammarRole, isNegative, onError ->
            viewModel.saveWord(
                conceptId = screen.conceptId,
                sourceText = src,
                translations = trans,
                categoryId = cat,
                note = note,
                direction = appLanguageDirection,
                categoryIds = catIds,
                grammarRole = grammarRole,
                isNegative = isNegative,
                onError = onError
            ) {
                if (!viewModel.navigateBack()) viewModel.navigateTo(Screen.Library)
            }
        },
        onSaveAdminGlobalEsWord = { conceptId, src, trans, cat, note, catIds, grammarRole, isNegative, diff, stage, clearStage, onError ->
            viewModel.saveAdminGlobalEsWord(
                conceptId = conceptId,
                sourceText = src,
                translations = trans,
                categoryId = cat,
                note = note,
                categoryIds = catIds,
                grammarRole = grammarRole,
                isNegative = isNegative,
                defaultDifficulty = diff,
                priorityStage = stage,
                clearPriorityStage = clearStage,
                onError = onError
            ) {
                Toast.makeText(
                    navContext,
                    navContext.getString(R.string.word_admin_save_es_success),
                    Toast.LENGTH_SHORT
                ).show()
                if (!viewModel.navigateBack()) viewModel.navigateTo(Screen.WordDetailScreen(conceptId))
            }
        },
        onSaveAdminGlobalFaMetadata = { faId, diff, stage, grammarRole, isNegative, primaryCatId, onError ->
            viewModel.saveAdminGlobalFaMetadata(
                faConceptId = faId,
                defaultDifficulty = diff,
                priorityStage = stage,
                grammarRole = grammarRole,
                isNegative = isNegative,
                primaryCategoryId = primaryCatId,
                onError = onError
            ) {
                Toast.makeText(
                    navContext,
                    navContext.getString(R.string.word_admin_save_fa_success),
                    Toast.LENGTH_SHORT
                ).show()
                if (!viewModel.navigateBack()) viewModel.navigateTo(Screen.WordDetailScreen(faId))
            }
        },
        onBack = {
            if (!viewModel.navigateBack()) {
                if (screen.conceptId != null) {
                    viewModel.navigateTo(Screen.WordDetailScreen(screen.conceptId))
                } else {
                    viewModel.navigateTo(Screen.Library)
                }
            }
        }
    )
}

@Composable
internal fun ImportPreviewRoute(viewModel: MainViewModel) {
    val parseResult by viewModel.parseResult.collectAsStateWithLifecycle()
    val categories by viewModel.categories.collectAsStateWithLifecycle()
    val isImporting by viewModel.isImporting.collectAsStateWithLifecycle()
    val importProgress by viewModel.importProgress.collectAsStateWithLifecycle()
    val importSummary by viewModel.importSummary.collectAsStateWithLifecycle()
    val libraryErrorMessage by viewModel.libraryErrorMessage.collectAsStateWithLifecycle()

    ImportScreen(
        parseResult = parseResult,
        categories = categories,
        isImporting = isImporting,
        importProgress = importProgress,
        importSummary = importSummary,
        errorMessage = libraryErrorMessage,
        onParseText = { text -> viewModel.parseInputText(text) },
        onParseResult = { result: ParseResult -> viewModel.setParseResult(result) },
        onResetParse = {
            viewModel.clearParseResult()
            viewModel.clearImportSummary()
        },
        onAddNewCategory = { name, onCreated ->
            viewModel.createCategory(name, onCreated)
        },
        onConfirmImport = { policy, categoryId, difficulty ->
            viewModel.executeImport(policy, categoryId, difficulty)
        },
        onNavigateToReview = {
            viewModel.navigateTo(Screen.ImportReview)
        },
        onGoToLibrary = {
            viewModel.clearImportSummary()
            viewModel.navigateTo(Screen.Library)
        },
        onBack = {
            if (importSummary != null) {
                viewModel.clearImportSummary()
            } else if (parseResult != null) {
                viewModel.clearParseResult()
            } else {
                if (!viewModel.navigateBack()) viewModel.navigateTo(Screen.Home)
            }
        }
    )
}

@Composable
internal fun ImportReviewRoute(viewModel: MainViewModel) {
    val parseResult by viewModel.parseResult.collectAsStateWithLifecycle()
    val currentResult = parseResult
    val defaultManualReason = stringResource(R.string.import_review_manual_needed)
    val defaultAutoReason = stringResource(R.string.import_review_auto_extracted)
    val context = LocalContext.current
    val reviewItems = remember(currentResult) {
        currentResult?.entries?.mapIndexedNotNull { index, entry ->
            if (!entry.needsManualReview()) return@mapIndexedNotNull null
            val lineWarning = currentResult.warnings.firstOrNull { it.lineNumber == entry.lineNumber }?.message
            ReviewItem(
                id = "${index}_${entry.lineNumber}_${entry.sourceText.hashCode()}",
                originalIndex = index,
                sourceText = entry.sourceText,
                translationText = entry.translations.joinToString("، "),
                noteText = entry.note ?: "",
                confidence = (entry.confidence * 100).toInt(),
                reason = entry.possibleCorrection?.let { context.getString(R.string.import_review_suggestion_fmt, it) }
                    ?: lineWarning
                    ?: (entry.note ?: if (entry.confidence < 0.90) defaultManualReason else defaultAutoReason),
                originalEntry = entry
            )
        } ?: emptyList()
    }

    ImportReviewScreen(
        itemsToReview = reviewItems,
        onApproveItems = { approvedByIndex: Map<Int, ParsedEntry> ->
            if (currentResult != null) {
                val reviewedIndices = reviewItems.map { it.originalIndex }.toSet()
                val reviewedLineNumbers = reviewItems.mapNotNull { it.originalEntry?.lineNumber }.toSet()
                val mergedEntries = currentResult.entries.mapIndexedNotNull { index, entry ->
                    if (index in reviewedIndices) {
                        approvedByIndex[index]
                    } else {
                        entry
                    }
                }
                val remainingWarnings = currentResult.warnings.filterNot { it.lineNumber in reviewedLineNumbers }
                viewModel.setParseResult(
                    currentResult.copy(
                        entries = mergedEntries,
                        warnings = remainingWarnings
                    )
                )
            }
            if (!viewModel.navigateBack()) {
                viewModel.navigateTo(Screen.ImportPreview)
            }
        },
        onBack = {
            if (!viewModel.navigateBack()) {
                viewModel.navigateTo(Screen.ImportPreview)
            }
        }
    )
}

@Composable
internal fun SettingsRoute(
    viewModel: MainViewModel,
    appUpdateState: AppUpdateState
) {
    val themeId by viewModel.themeId.collectAsStateWithLifecycle()
    val isDark by viewModel.isDark.collectAsStateWithLifecycle()
    val diffThreshold by viewModel.difficultyThreshold.collectAsStateWithLifecycle()
    val appLanguageDirection by viewModel.appLanguageDirection.collectAsStateWithLifecycle()
    val uiLanguage by viewModel.uiLanguage.collectAsStateWithLifecycle()
    val reviewAlgorithm by viewModel.reviewAlgorithm.collectAsStateWithLifecycle()
    val fsrsDesiredRetention by viewModel.fsrsDesiredRetention.collectAsStateWithLifecycle()
    val subscriptionUiState by viewModel.subscriptionUiState.collectAsStateWithLifecycle()
    val pendingLeaveFsrsAlgorithm by viewModel.pendingLeaveFsrsAlgorithm.collectAsStateWithLifecycle()
    val ttsEnabled by viewModel.ttsEnabled.collectAsStateWithLifecycle()
    val ttsAutoPlay by viewModel.ttsAutoPlay.collectAsStateWithLifecycle()
    val ttsSpeechRate by viewModel.ttsSpeechRate.collectAsStateWithLifecycle()
    val showCategoryInReview by viewModel.showCategoryInReview.collectAsStateWithLifecycle()
    val quizAutoAdvanceSeconds by viewModel.quizAutoAdvanceSeconds.collectAsStateWithLifecycle()
    val dailyGoal by viewModel.dailyGoal.collectAsStateWithLifecycle()
    val defaultSessionLimit by viewModel.defaultSessionLimit.collectAsStateWithLifecycle()
    val defaultReviewMode by viewModel.defaultReviewMode.collectAsStateWithLifecycle()
    val defaultQuizLevel by viewModel.defaultQuizLevel.collectAsStateWithLifecycle()
    val installedSeedVersion by viewModel.installedSeedVersion.collectAsStateWithLifecycle()
    val installedSeedRevision by viewModel.installedSeedRevision.collectAsStateWithLifecycle()
    val seedUpdateState by viewModel.seedUpdateState.collectAsStateWithLifecycle()
    val cloudAccount by viewModel.cloudAccount.collectAsStateWithLifecycle()
    val cloudSyncState by viewModel.cloudSyncState.collectAsStateWithLifecycle()
    val googleClientId by viewModel.googleClientId.collectAsStateWithLifecycle()
    val pendingSyncCount by viewModel.pendingSyncCount.collectAsStateWithLifecycle()
    val lastSyncedAt by viewModel.lastSyncedAt.collectAsStateWithLifecycle()

    SettingsScreen(
        currentThemeId = themeId,
        isDark = isDark,
        difficultyThreshold = diffThreshold,
        languageDirection = appLanguageDirection,
        uiLanguage = uiLanguage,
        reviewAlgorithm = reviewAlgorithm,
        fsrsDesiredRetention = fsrsDesiredRetention,
        subscriptionUiState = subscriptionUiState,
        pendingLeaveFsrsAlgorithm = pendingLeaveFsrsAlgorithm,
        ttsEnabled = ttsEnabled,
        ttsAutoPlay = ttsAutoPlay,
        ttsSpeechRate = ttsSpeechRate,
        showCategoryInReview = showCategoryInReview,
        quizAutoAdvanceSeconds = quizAutoAdvanceSeconds,
        dailyGoal = dailyGoal,
        defaultSessionLimit = defaultSessionLimit,
        defaultReviewMode = defaultReviewMode,
        defaultQuizLevel = defaultQuizLevel,
        installedSeedVersion = installedSeedVersion,
        installedSeedRevision = installedSeedRevision,
        seedUpdateState = seedUpdateState,
        appUpdateState = appUpdateState,
        cloudAccount = cloudAccount,
        cloudSyncState = cloudSyncState,
        googleClientId = googleClientId,
        pendingSyncCount = pendingSyncCount,
        lastSyncedAt = lastSyncedAt,
        onSelectTheme = { viewModel.setTheme(it) },
        onToggleDarkMode = { viewModel.setDarkMode(it) },
        onSetDifficultyThreshold = { viewModel.setDifficultyThreshold(it) },
        onSetLanguageDirection = { viewModel.setAppLanguageDirection(it) },
        onSetUiLanguage = { viewModel.setUiLanguage(it) },
        onSetReviewAlgorithm = { viewModel.setReviewAlgorithm(it) },
        onRequestReviewAlgorithmChange = { viewModel.requestReviewAlgorithmChange(it) },
        onConfirmLeaveFsrs = { viewModel.confirmLeaveFsrs() },
        onDismissLeaveFsrs = { viewModel.dismissLeaveFsrs() },
        onRefreshSubscription = { viewModel.refreshSubscription() },
        onSetFsrsDesiredRetention = { viewModel.setFsrsDesiredRetention(it) },
        onSetTtsEnabled = { viewModel.setTtsEnabled(it) },
        onSetTtsAutoPlay = { viewModel.setTtsAutoPlay(it) },
        onSetTtsSpeechRate = { viewModel.setTtsSpeechRate(it) },
        onSetShowCategoryInReview = { viewModel.setShowCategoryInReview(it) },
        onSetQuizAutoAdvanceSeconds = { viewModel.setQuizAutoAdvanceSeconds(it) },
        onSetDailyGoal = { viewModel.setDailyGoal(it) },
        onSetDefaultSessionLimit = { viewModel.setDefaultSessionLimit(it) },
        onSetDefaultReviewMode = { viewModel.setDefaultReviewMode(it) },
        onSetDefaultQuizLevel = { viewModel.setDefaultQuizLevel(it) },
        onPurgeInactiveWords = { onComplete -> viewModel.purgeInactiveWords(onComplete) },
        onCheckSeedUpdate = { viewModel.checkForSeedUpdate() },
        onApplySeedUpdate = { viewModel.applyAvailableSeedUpdate() },
        onDismissSeedUpdate = { viewModel.dismissSeedUpdateState() },
        onLoginToCloud = { id, pass -> viewModel.loginToCloud(id, pass) },
        onLoadGoogleAuthConfig = { viewModel.loadCloudAuthConfig() },
        onResolveGoogleClientId = { viewModel.resolveGoogleClientIdForSignIn() },
        onLoginWithGoogle = { token -> viewModel.loginToCloudWithGoogle(token) },
        onGoogleAuthError = { msg -> viewModel.reportCloudAuthError(msg) },
        onSyncCloudNow = { viewModel.syncCloudNow() },
        onLogoutFromCloud = { viewModel.logoutFromCloud() },
        onDismissCloudSyncState = { viewModel.dismissCloudSyncState() },
        onOpenBackup = { viewModel.navigateTo(Screen.Backup) },
        onOpenHelp = { viewModel.navigateTo(Screen.Help) },
        onOpenAbout = { viewModel.navigateTo(Screen.About) },
        onBack = {
            if (!viewModel.navigateBack()) viewModel.navigateTo(Screen.Home)
        }
    )
}

@Composable
internal fun BackupRoute(viewModel: MainViewModel) {
    val statistics by viewModel.statistics.collectAsStateWithLifecycle()
    val categories by viewModel.categories.collectAsStateWithLifecycle()
    val isProcessing by viewModel.isBackupProcessing.collectAsStateWithLifecycle()
    val progress by viewModel.backupProgress.collectAsStateWithLifecycle()
    val message by viewModel.backupProgressMessage.collectAsStateWithLifecycle()
    val lastResult by viewModel.backupLastResult.collectAsStateWithLifecycle()
    val isError by viewModel.isBackupError.collectAsStateWithLifecycle()
    val backupOptions by viewModel.backupOptions.collectAsStateWithLifecycle()
    val internalBackups by viewModel.internalBackups.collectAsStateWithLifecycle()
    val context = LocalContext.current

    BackupScreen(
        totalConcepts = statistics.totalWords,
        totalCategories = categories.size,
        isProcessing = isProcessing,
        progress = progress,
        progressMessage = message,
        lastResult = lastResult,
        isError = isError,
        backupOptions = backupOptions,
        internalBackups = internalBackups,
        onUpdateBackupOptions = { viewModel.updateBackupOptions(it) },
        onToggleFullBackup = { viewModel.setFullBackup(it) },
        onToggleOption = { key, value -> viewModel.toggleBackupOption(key, value) },
        onExportCustomBackup = { format, options -> viewModel.exportCustomBackup(format, options) },
        onExportCustomBackupToUri = { format, uri, options -> viewModel.exportCustomBackupToUri(format, uri, options) },
        onExportBackup = { type -> viewModel.exportBackup(type) },
        onExportBackupToUri = { type, uri -> viewModel.exportBackupToUri(type, uri) },
        onShareBackupFile = { file -> viewModel.shareBackupFile(file, context) },
        onDeleteBackupFile = { file -> viewModel.deleteInternalBackup(file) },
        onRestoreBackup = { json, replace -> viewModel.restoreBackup(json, replace) },
        onBack = {
            if (!viewModel.navigateBack()) viewModel.navigateTo(Screen.Settings)
        }
    )
}
