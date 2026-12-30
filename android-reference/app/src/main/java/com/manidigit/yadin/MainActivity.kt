package com.manidigit.yadin

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivityResultRegistryOwner
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.manidigit.yadin.data.repository.AppUpdateState
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm
import com.manidigit.yadin.domain.model.WordDetail
import com.manidigit.yadin.ui.components.AppUpdateBottomSheet
import com.manidigit.yadin.ui.components.hasActionableUpdate
import com.manidigit.yadin.ui.screens.AboutScreen
import com.manidigit.yadin.ui.screens.FlashcardScreen
import com.manidigit.yadin.ui.screens.HelpScreen
import com.manidigit.yadin.ui.screens.HomeScreen
import com.manidigit.yadin.ui.screens.LibraryScreen
import com.manidigit.yadin.ui.screens.ProgressScreen
import com.manidigit.yadin.ui.screens.QuizScreen
import com.manidigit.yadin.ui.screens.ReviewSetupScreen
import com.manidigit.yadin.ui.screens.SessionSummaryScreen
import com.manidigit.yadin.ui.screens.SplashScreen
import com.manidigit.yadin.ui.screens.WordDetailScreen
import com.manidigit.yadin.ui.theme.YadinTheme
import com.manidigit.yadin.ui.util.TtsManager
import com.manidigit.yadin.ui.viewmodel.MainViewModel
import com.manidigit.yadin.ui.viewmodel.Screen
import kotlinx.coroutines.CancellationException

class MainActivity : ComponentActivity() {

    private val viewModel: MainViewModel by viewModels()

    override fun attachBaseContext(newBase: android.content.Context) {
        val prefs = newBase.getSharedPreferences("yadin_settings", android.content.Context.MODE_PRIVATE)
        val uiLanguage = prefs.getString("ui_language", "fa") ?: "fa"
        val targetLocale = if (uiLanguage == "en") java.util.Locale("en", "US") else java.util.Locale("fa", "IR")
        java.util.Locale.setDefault(targetLocale)
        val config = android.content.res.Configuration(newBase.resources.configuration)
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.N) {
            val list = android.os.LocaleList(targetLocale)
            android.os.LocaleList.setDefault(list)
            config.setLocales(list)
        } else {
            config.setLocale(targetLocale)
        }
        config.setLayoutDirection(targetLocale)
        val context = newBase.createConfigurationContext(config)
        super.attachBaseContext(context)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        setContent {
            val themeId by viewModel.themeId.collectAsStateWithLifecycle()
            val isDark by viewModel.isDark.collectAsStateWithLifecycle()
            val screen by viewModel.currentScreen.collectAsStateWithLifecycle()
            val uiLanguage by viewModel.uiLanguage.collectAsStateWithLifecycle()

            val layoutDirection = if (uiLanguage == "en") LayoutDirection.Ltr else LayoutDirection.Rtl
            val targetLocale = if (uiLanguage == "en") java.util.Locale("en", "US") else java.util.Locale("fa", "IR")

            LaunchedEffect(uiLanguage) {
                java.util.Locale.setDefault(targetLocale)
                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.N) {
                    val list = android.os.LocaleList(targetLocale)
                    android.os.LocaleList.setDefault(list)
                }
            }

            val currentContext = LocalContext.current
            val localizedContext = remember(uiLanguage, currentContext) {
                java.util.Locale.setDefault(targetLocale)
                val config = android.content.res.Configuration(currentContext.resources.configuration)
                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.N) {
                    val list = android.os.LocaleList(targetLocale)
                    android.os.LocaleList.setDefault(list)
                    config.setLocales(list)
                } else {
                    config.setLocale(targetLocale)
                }
                config.setLayoutDirection(targetLocale)
                val configContext = currentContext.createConfigurationContext(config)
                object : android.content.ContextWrapper(this@MainActivity) {
                    override fun getResources(): android.content.res.Resources = configContext.resources
                }
            }

            YadinTheme(themeId = themeId, isDark = isDark) {
                CompositionLocalProvider(
                    LocalContext provides localizedContext,
                    LocalConfiguration provides localizedContext.resources.configuration,
                    LocalLayoutDirection provides layoutDirection,
                    LocalActivityResultRegistryOwner provides this@MainActivity
                ) {
                    val isAuditing by viewModel.isAuditing.collectAsStateWithLifecycle()
                    val isImporting by viewModel.isImporting.collectAsStateWithLifecycle()
                    val appUpdateState by viewModel.appUpdateState.collectAsStateWithLifecycle()
                    val showAppUpdateSheet by viewModel.showAppUpdateSheet.collectAsStateWithLifecycle()
                    val isBottomBarEnabled = !isAuditing && !isImporting

                    val lifecycleOwner = LocalLifecycleOwner.current
                    DisposableEffect(lifecycleOwner) {
                        val observer = LifecycleEventObserver { _, event ->
                            if (event == Lifecycle.Event.ON_RESUME) {
                                viewModel.onAppResumed { intent ->
                                    runCatching { this@MainActivity.startActivity(intent) }
                                }
                            }
                        }
                        lifecycleOwner.lifecycle.addObserver(observer)
                        onDispose {
                            lifecycleOwner.lifecycle.removeObserver(observer)
                        }
                    }

                    val shouldShowBottomBar = screen is Screen.Home ||
                        screen is Screen.ReviewSetup ||
                        screen is Screen.Library ||
                        screen is Screen.ProgressStats ||
                        screen is Screen.Settings

                    Scaffold(
                        modifier = Modifier
                            .fillMaxSize()
                            .systemBarsPadding(),
                        bottomBar = {
                            if (shouldShowBottomBar) {
                                YadinBottomBar(
                                    currentScreen = screen,
                                    enabled = isBottomBarEnabled,
                                    hasAppUpdateBadge = appUpdateState.hasActionableUpdate(),
                                    onNavigate = { target -> viewModel.navigateTo(target) }
                                )
                            }
                        }
                    ) { innerPadding ->
                        Box(modifier = Modifier.padding(innerPadding)) {
                            AppNavigator(
                                viewModel = viewModel,
                                screen = screen,
                                appUpdateState = appUpdateState,
                                onLaunchIntent = { intent ->
                                    runCatching { this@MainActivity.startActivity(intent) }
                                }
                            )
                        }
                    }

                    if (showAppUpdateSheet) {
                        AppUpdateBottomSheet(
                            state = appUpdateState,
                            uiLanguage = uiLanguage,
                            onDownloadOrInstall = {
                                viewModel.startOrInstallAppUpdate { intent ->
                                    runCatching { this@MainActivity.startActivity(intent) }
                                }
                            },
                            onCancelDownload = { viewModel.cancelAppDownload() },
                            onOpenPermissionSettings = {
                                viewModel.openUnknownSourcesSettings { intent ->
                                    runCatching { this@MainActivity.startActivity(intent) }
                                }
                            },
                            onRetryCheck = { viewModel.checkForAppUpdate(silent = false) },
                            onDismiss = { viewModel.dismissAppUpdateSheet() }
                        )
                    }
                }
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        TtsManager.shutdown()
    }
}

@Composable
fun AppNavigator(
    viewModel: MainViewModel,
    screen: Screen,
    appUpdateState: AppUpdateState = AppUpdateState.Idle,
    onLaunchIntent: (Intent) -> Unit = {}
) {
    val subscriptionUiState by viewModel.subscriptionUiState.collectAsStateWithLifecycle()
    val setupPreEntitlementCount by viewModel.setupPreEntitlementCount.collectAsStateWithLifecycle()
    val setupOverallDueCount by viewModel.setupOverallDueCount.collectAsStateWithLifecycle()
    val sessionStopReason by viewModel.sessionStopReason.collectAsStateWithLifecycle()
    val reviewErrorMessage by viewModel.reviewErrorMessage.collectAsStateWithLifecycle()
    val cloudAccount by viewModel.cloudAccount.collectAsStateWithLifecycle()
    val isAdmin = cloudAccount?.user?.role.equals("admin", ignoreCase = true)
    val navContext = LocalContext.current

    // BackHandler for sub-screens (جلسات مرور و آزمون دارای دیالوگ تأیید خروج اختصاصی درون‌صفحه‌ای هستند)
    if (screen !is Screen.Home && screen !is Screen.Splash && screen !is Screen.Flashcard && screen !is Screen.Quiz) {
        BackHandler {
            if (screen is Screen.SessionSummary) {
                // حل نقص ISS-56: بازگشت مستقیم به خانه از خلاصه نشست
                viewModel.navigateTo(Screen.Home)
            } else {
                if (!viewModel.navigateBack()) {
                    viewModel.navigateTo(Screen.Home)
                }
            }
        }
    }

    when (screen) {
        is Screen.Splash -> {
            val progress by viewModel.seedProgress.collectAsStateWithLifecycle()
            val message by viewModel.seedMessage.collectAsStateWithLifecycle()
            SplashScreen(progress = progress, message = message)
        }

        is Screen.Home -> {
            val statistics by viewModel.statistics.collectAsStateWithLifecycle()
            val difficultyCounts by viewModel.difficultyCounts.collectAsStateWithLifecycle()
            val activePair by viewModel.activePair.collectAsStateWithLifecycle()
            val focusedCount by viewModel.focusedCount.collectAsStateWithLifecycle()
            val dailyGoal by viewModel.dailyGoal.collectAsStateWithLifecycle()

            HomeScreen(
                statistics = statistics,
                difficultyCounts = difficultyCounts,
                activePair = activePair,
                focusedCount = focusedCount,
                dailyGoal = dailyGoal,
                appUpdateState = appUpdateState,
                subscriptionUiState = subscriptionUiState,
                onOpenReviewSetup = { type ->
                    viewModel.navigateTo(Screen.ReviewSetup(type))
                },
                onDifficultyFilterClick = { diff ->
                    viewModel.navigateTo(
                        Screen.ReviewSetup(
                            initialType = ReviewType.RANDOM,
                            initialDifficulties = setOf(diff)
                        )
                    )
                },
                onOpenFocusReview = {
                    viewModel.navigateTo(
                        Screen.ReviewSetup(
                            initialType = ReviewType.RANDOM,
                            initialOnlyFocused = true,
                            initialFreePracticeFocus = true
                        )
                    )
                },
                onOpenAppUpdate = { viewModel.openAppUpdateSheet() },
                onOpenSubscriptionSettings = { viewModel.navigateTo(Screen.Settings) }
            )
        }

        is Screen.ReviewSetup -> {
            val categories by viewModel.categories.collectAsStateWithLifecycle()
            val difficultyCounts by viewModel.setupDifficultyCounts.collectAsStateWithLifecycle()
            val candidateCount by viewModel.setupCandidateCount.collectAsStateWithLifecycle()
            val focusedCount by viewModel.focusedCount.collectAsStateWithLifecycle()
            val statistics by viewModel.statistics.collectAsStateWithLifecycle()
            val appLanguageDirection by viewModel.appLanguageDirection.collectAsStateWithLifecycle()
            val defaultReviewMode by viewModel.defaultReviewMode.collectAsStateWithLifecycle()
            val defaultQuizLevel by viewModel.defaultQuizLevel.collectAsStateWithLifecycle()
            val defaultSessionLimit by viewModel.defaultSessionLimit.collectAsStateWithLifecycle()
            val reviewAlgorithm by viewModel.reviewAlgorithm.collectAsStateWithLifecycle()
            val isStartingSession by viewModel.isStartingSession.collectAsStateWithLifecycle()

            val reviewAccount by viewModel.cloudAccount.collectAsStateWithLifecycle()
            ReviewSetupScreen(
                relatedOwner = reviewAccount?.user?.id ?: "local",
                initialType = screen.initialType,
                initialDifficulties = screen.initialDifficulties,
                initialOnlyFocused = screen.initialOnlyFocused,
                initialFreePracticeFocus = screen.initialFreePracticeFocus,
                initialMode = defaultReviewMode,
                initialQuizLevel = defaultQuizLevel,
                initialMaxCards = defaultSessionLimit,
                defaultAlgorithm = reviewAlgorithm,
                categories = categories,
                difficultyCounts = difficultyCounts,
                candidateCount = candidateCount,
                setupPreEntitlementCount = setupPreEntitlementCount,
                setupOverallDueCount = setupOverallDueCount,
                sessionStopReason = sessionStopReason,
                errorMessage = reviewErrorMessage,
                onDismissError = { viewModel.clearReviewErrorMessage() },
                subscriptionUiState = subscriptionUiState,
                focusedCount = focusedCount,
                statistics = statistics,
                appLanguageDirection = appLanguageDirection,
                isStartingSession = isStartingSession,
                onAddNewCategory = { name, onCreated ->
                    viewModel.createCategory(name, onCreated)
                },
                onMaxCardsChanged = { viewModel.setDefaultSessionLimit(it) },
                onFilterChanged = { filters ->
                    viewModel.updateSetupFilters(filters)
                },
                onStartReview = { filters ->
                    viewModel.startFilteredSession(filters)
                },
                onBack = {
                    if (!viewModel.navigateBack()) viewModel.navigateTo(Screen.Home)
                }
            )
        }

        is Screen.Flashcard -> {
            val cards by viewModel.sessionCards.collectAsStateWithLifecycle()
            val currentIndex by viewModel.currentCardIndex.collectAsStateWithLifecycle()
            val isFlipped by viewModel.isCardFlipped.collectAsStateWithLifecycle()
            val userAnswers by viewModel.flashcardUserAnswers.collectAsStateWithLifecycle()
            val showCategory by viewModel.showCategoryInReview.collectAsStateWithLifecycle()
            val ttsEnabled by viewModel.ttsEnabled.collectAsStateWithLifecycle()
            val ttsAutoPlay by viewModel.ttsAutoPlay.collectAsStateWithLifecycle()
            val activeAlgorithm by viewModel.activeAlgorithm.collectAsStateWithLifecycle()
            val activeSession by viewModel.activeSession.collectAsStateWithLifecycle()
            val fsrsDesiredRetention by viewModel.fsrsDesiredRetention.collectAsStateWithLifecycle()
            val isFsrsMode = activeAlgorithm == SpacedRepetitionAlgorithm.FSRS ||
                activeSession?.reviewType == ReviewType.FSRS
            val isSm2Mode = !isFsrsMode && (
                activeAlgorithm == SpacedRepetitionAlgorithm.SM2 ||
                    activeSession?.reviewType == ReviewType.SM2
                )

            val detailPath = remember(currentIndex) { mutableStateListOf<String>() }
            val focusFlow = remember(viewModel) { viewModel.vocabularyRepo.getFocusedConceptIdsFlow() }
            val focused by focusFlow.collectAsStateWithLifecycle(initialValue = emptyList<String>())
            FlashcardScreen(
                relatedFocus = focused.toSet(),
                onOpenRelated = { detailPath.add(it) },
                cards = cards,
                currentIndex = currentIndex,
                isFlipped = isFlipped,
                userAnswers = userAnswers,
                showCategory = showCategory,
                ttsEnabled = ttsEnabled,
                ttsAutoPlay = ttsAutoPlay,
                isSm2Mode = isSm2Mode,
                isFsrsMode = isFsrsMode,
                fsrsDesiredRetention = fsrsDesiredRetention,
                onFlip = { viewModel.flipCard() },
                onAnswer = { isCorrect -> viewModel.submitFlashcardAnswer(isCorrect) },
                onSm2Answer = { quality -> viewModel.submitFlashcardSm2Answer(quality) },
                onToggleFocus = { conceptId -> viewModel.toggleFocus(conceptId) },
                onPreviousCard = { viewModel.previousFlashcard() },
                onNextCard = { viewModel.nextFlashcard() },
                onGoToCard = { targetIdx -> viewModel.goToFlashcard(targetIdx) },
                onExit = { viewModel.exitSession() }
            )
            if (detailPath.isNotEmpty()) {
                val pop: () -> Unit = { if (detailPath.isNotEmpty()) detailPath.removeAt(detailPath.lastIndex) }
                Dialog(
                    onDismissRequest = pop,
                    properties = DialogProperties(usePlatformDefaultWidth = false)
                ) {
                    val id = detailPath.last()
                    key(id) {
                        val detail by produceState<WordDetail?>(null, id) {
                            try {
                                value = viewModel.vocabularyRepo.getWordDetail(id)
                            } catch (cancel: CancellationException) {
                                throw cancel
                            } catch (_: Exception) {
                                value = null
                            }
                        }
                        WordDetailScreen(
                            word = detail?.copy(isFocused = id in focused),
                            onBack = pop,
                            onEdit = {}, onDelete = {},
                            studyPreview = true,
                            isAdmin = isAdmin,
                            onToggleFocus = { viewModel.toggleFocus(it) },
                            onSelectRelatedWord = { detailPath.add(it) }
                        )
                    }
                }
            }
        }

        is Screen.Quiz -> {
            val questions by viewModel.quizQuestions.collectAsStateWithLifecycle()
            val currentIndex by viewModel.currentCardIndex.collectAsStateWithLifecycle()
            val selectedOption by viewModel.quizSelectedOption.collectAsStateWithLifecycle()
            val userAnswers by viewModel.quizUserAnswers.collectAsStateWithLifecycle()
            val showCategory by viewModel.showCategoryInReview.collectAsStateWithLifecycle()
            val ttsEnabled by viewModel.ttsEnabled.collectAsStateWithLifecycle()
            val ttsAutoPlay by viewModel.ttsAutoPlay.collectAsStateWithLifecycle()
            val quizAutoAdvanceSeconds by viewModel.quizAutoAdvanceSeconds.collectAsStateWithLifecycle()

            QuizScreen(
                questions = questions,
                currentIndex = currentIndex,
                selectedOption = selectedOption,
                userAnswers = userAnswers,
                showCategory = showCategory,
                ttsEnabled = ttsEnabled,
                ttsAutoPlay = ttsAutoPlay,
                quizAutoAdvanceSeconds = quizAutoAdvanceSeconds,
                onSelectOption = { optIdx -> viewModel.submitQuizAnswer(optIdx) },
                onToggleFocus = { conceptId -> viewModel.toggleFocus(conceptId) },
                onPreviousQuestion = { viewModel.previousQuizQuestion() },
                onNextQuestion = { viewModel.nextQuizQuestion() },
                onGoToQuestion = { targetIdx -> viewModel.goToQuizQuestion(targetIdx) },
                onExit = { viewModel.exitSession() }
            )
        }

        is Screen.SessionSummary -> {
            val correct by viewModel.sessionCorrectCount.collectAsStateWithLifecycle()
            val wrong by viewModel.sessionWrongCount.collectAsStateWithLifecycle()

            SessionSummaryScreen(
                correctCount = correct,
                wrongCount = wrong,
                stopReason = sessionStopReason,
                overallDueCount = setupOverallDueCount,
                subscriptionUiState = subscriptionUiState,
                onBackHome = { viewModel.navigateTo(Screen.Home) },
                onReviewAgain = { viewModel.navigateTo(Screen.ReviewSetup()) }
            )
        }

        is Screen.Library -> {
            val results by viewModel.searchResults.collectAsStateWithLifecycle()
            val query by viewModel.searchQuery.collectAsStateWithLifecycle()
            val categories by viewModel.categories.collectAsStateWithLifecycle()
            val selectedCat by viewModel.selectedCategoryFilter.collectAsStateWithLifecycle()
            val selectedStage by viewModel.selectedStageFilter.collectAsStateWithLifecycle()
            val selectedDiff by viewModel.selectedDifficultyFilter.collectAsStateWithLifecycle()
            val onlyInactive by viewModel.showOnlyInactiveFilter.collectAsStateWithLifecycle()
            val onlyFocused by viewModel.selectedOnlyFocusedFilter.collectAsStateWithLifecycle()
            val focusedCount by viewModel.focusedCount.collectAsStateWithLifecycle()
            val hasMore by viewModel.hasMoreResults.collectAsStateWithLifecycle()
            val isLoadingMore by viewModel.isLoadingMore.collectAsStateWithLifecycle()
            val isAuditing by viewModel.isAuditing.collectAsStateWithLifecycle()
            val auditProgress by viewModel.auditProgress.collectAsStateWithLifecycle()
            val auditReport by viewModel.auditReport.collectAsStateWithLifecycle()

            val appDir by viewModel.appLanguageDirection.collectAsStateWithLifecycle()
            val libStats by viewModel.statistics.collectAsStateWithLifecycle()

            LibraryScreen(
                words = results,
                searchQuery = query,
                categories = categories,
                selectedCategory = selectedCat,
                selectedStage = selectedStage,
                selectedDifficulty = selectedDiff,
                showOnlyInactive = onlyInactive,
                focusedCount = focusedCount,
                onlyFocusedFilter = onlyFocused,
                hasMoreResults = hasMore,
                isLoadingMore = isLoadingMore,
                isCatalogReady = !libStats.isLoaded || libStats.isCatalogReadyForDirection,
                appLanguageDirection = appDir,
                canBatchImport = subscriptionUiState.canBatchImport,
                isAuditing = isAuditing,
                auditProgress = auditProgress,
                auditReport = auditReport,
                onSearchChange = { viewModel.onSearchQueryChanged(it) },
                onCategoryFilterChange = { viewModel.onCategoryFilterChanged(it) },
                onStageFilterChange = { viewModel.onStageFilterChanged(it) },
                onDifficultyFilterChange = { viewModel.onDifficultyFilterChanged(it) },
                onInactiveFilterToggle = { viewModel.onInactiveFilterToggled(it) },
                onFocusedFilterToggle = { viewModel.onFocusedFilterToggled(it) },
                onToggleFocus = { conceptId -> viewModel.toggleFocus(conceptId) },
                onLoadMore = { viewModel.loadNextLibraryPage() },
                onReactivateWord = { viewModel.reactivateWord(it) },
                onAddNewCategory = { name -> viewModel.createCategory(name) },
                onEditCategory = { id, name -> viewModel.updateCategory(id, name) },
                onDeleteCategory = { id -> viewModel.deleteCategory(id) },
                onSelectWord = { conceptId -> viewModel.selectWordDetail(conceptId) },
                onAddWord = { viewModel.navigateTo(Screen.EditWordScreen(null)) },
                onBatchImport = { viewModel.navigateTo(Screen.ImportPreview) },
                onScanLibrary = { viewModel.scanLibrary() },
                onApplyAuditFixes = { items -> viewModel.applyAuditFixes(approvedReviewItems = items) },
                onRunAuditAndMerge = { viewModel.runLibraryAuditAndMerge() },
                onClearAuditReport = { viewModel.clearAuditReport() },
                onBack = {
                    if (!viewModel.navigateBack()) viewModel.navigateTo(Screen.Home)
                }
            )
        }

        is Screen.WordDetailScreen -> {
            val wordDetail by viewModel.selectedWordDetail.collectAsStateWithLifecycle()

            WordDetailScreen(
                word = wordDetail,
                onBack = {
                    if (!viewModel.navigateBack()) viewModel.navigateTo(Screen.Library)
                },
                onEdit = { viewModel.navigateTo(Screen.EditWordScreen(screen.conceptId)) },
                onDelete = { viewModel.deleteWord(screen.conceptId) },
                onReactivate = { viewModel.reactivateWord(screen.conceptId) },
                onToggleFocus = { conceptId -> viewModel.toggleFocus(conceptId) },
                onSelectRelatedWord = { relatedId -> viewModel.selectWordDetail(relatedId) },
                onSearchRelationCandidates = { q, excludeId ->
                    viewModel.searchRelationCandidates(q, excludeId)
                },
                onAddUserRelation = { targetId, relType, bidirectional, note ->
                    viewModel.addUserRelation(
                        sourceConceptId = screen.conceptId,
                        targetConceptId = targetId,
                        relationType = relType,
                        isBidirectional = bidirectional,
                        note = note
                    )
                },
                onDeleteRelation = { relId ->
                    viewModel.deleteRelation(relId, screen.conceptId)
                },
                isAdmin = isAdmin
            )
        }

        is Screen.EditWordScreen -> EditWordRoute(viewModel, screen, isAdmin, navContext)

        is Screen.ImportPreview -> ImportPreviewRoute(viewModel)

        is Screen.ImportReview -> ImportReviewRoute(viewModel)

        is Screen.ProgressStats -> {
            val progressPercent by viewModel.progressScorePercent.collectAsStateWithLifecycle()
            val statistics by viewModel.progressStatistics.collectAsStateWithLifecycle()
            val dailyStats by viewModel.dailyStats.collectAsStateWithLifecycle()
            val directionDailyStats by viewModel.directionDailyStats.collectAsStateWithLifecycle()
            val practicedCount by viewModel.practicedWordsCount.collectAsStateWithLifecycle()
            val activeDirection by viewModel.progressDirection.collectAsStateWithLifecycle()
            val achievements by viewModel.achievements.collectAsStateWithLifecycle()
            val totalCorrectCount by viewModel.totalCorrectReviewsCount.collectAsStateWithLifecycle()
            val retentionMetrics by viewModel.retentionMetrics.collectAsStateWithLifecycle()
            val upcomingForecast by viewModel.upcomingForecast.collectAsStateWithLifecycle()
            val studyHourBuckets by viewModel.studyHourBuckets.collectAsStateWithLifecycle()
            val categoryMastery by viewModel.categoryMastery.collectAsStateWithLifecycle()

            ProgressScreen(
                progressPercent = progressPercent,
                statistics = statistics,
                dailyStats = dailyStats,
                practicedCount = practicedCount,
                activeDirection = activeDirection,
                achievements = achievements,
                totalCorrectCount = totalCorrectCount,
                retentionMetrics = retentionMetrics,
                upcomingForecast = upcomingForecast,
                studyHourBuckets = studyHourBuckets,
                categoryMastery = categoryMastery,
                directionDailyStats = directionDailyStats,
                onRefresh = { viewModel.refreshStatistics() },
                onBack = {
                    if (!viewModel.navigateBack()) viewModel.navigateTo(Screen.Home)
                }
            )
        }

        is Screen.Settings -> SettingsRoute(viewModel, appUpdateState)

        is Screen.Backup -> BackupRoute(viewModel)

        is Screen.Help -> {
            HelpScreen(onBack = {
                if (!viewModel.navigateBack()) viewModel.navigateTo(Screen.Home)
            })
        }

        is Screen.About -> {
            AboutScreen(
                appUpdateState = appUpdateState,
                onCheckAppUpdate = { viewModel.checkForAppUpdate(silent = false) },
                onOpenAppUpdateSheet = { viewModel.openAppUpdateSheet() },
                onStartOrInstallAppUpdate = { viewModel.startOrInstallAppUpdate(onLaunchIntent) },
                onBack = {
                    if (!viewModel.navigateBack()) viewModel.navigateTo(Screen.Home)
                }
            )
        }
    }
}
