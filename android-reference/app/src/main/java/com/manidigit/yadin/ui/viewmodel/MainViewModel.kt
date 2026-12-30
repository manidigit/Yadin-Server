package com.manidigit.yadin.ui.viewmodel

import android.app.Application
import android.content.Context
import android.content.Intent
import android.net.Uri
import com.manidigit.yadin.BuildConfig
import com.manidigit.yadin.R
import java.io.File
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.manidigit.yadin.data.local.dao.DayCountRaw
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.AchievementEntity
import com.manidigit.yadin.data.remote.CloudAccountSession
import com.manidigit.yadin.data.remote.CloudApiClient
import com.manidigit.yadin.data.remote.CloudAuthStore
import com.manidigit.yadin.data.remote.CloudSyncState
import com.manidigit.yadin.data.repository.AppUpdateState
import com.manidigit.yadin.data.repository.BackupExportFormat
import com.manidigit.yadin.data.repository.BackupOptions
import com.manidigit.yadin.data.repository.BackupRepository
import com.manidigit.yadin.data.repository.BackupType
import com.manidigit.yadin.data.repository.RemoteAppUpdateRepository
import com.manidigit.yadin.data.repository.RemoteSeedUpdateRepository
import com.manidigit.yadin.data.repository.ReviewFilters
import com.manidigit.yadin.data.repository.ReviewRepository
import com.manidigit.yadin.data.repository.SeedImporter
import com.manidigit.yadin.data.repository.SeedUpdateState
import com.manidigit.yadin.data.repository.SettingsRepository
import com.manidigit.yadin.data.repository.VocabularyCorrectionRepository
import com.manidigit.yadin.data.repository.VocabularyRepository
import com.manidigit.yadin.data.sync.CloudSyncManager
import com.manidigit.yadin.data.sync.SyncOutboxRecorder
import com.manidigit.yadin.domain.algorithm.Sm2Quality
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Category
import com.manidigit.yadin.domain.model.DuplicatePolicy
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.ImportSummary
import com.manidigit.yadin.domain.model.ParseResult
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.QuizQuestion
import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.ReviewCard
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewSession
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.StatisticsSummary
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.model.WordDetail
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * نمایشگرهای مختلف برنامه در ساختار درختی ناوبری
 */
sealed class Screen {
    object Splash : Screen()
    object Home : Screen()
    data class ReviewSetup(
        val initialType: ReviewType = ReviewType.RANDOM,
        val initialDifficulties: Set<VocabularyDifficulty> = emptySet(),
        val initialOnlyFocused: Boolean = false,
        val initialFreePracticeFocus: Boolean = false
    ) : Screen()
    object Flashcard : Screen()
    object Quiz : Screen()
    object SessionSummary : Screen()
    object Library : Screen()
    data class WordDetailScreen(val conceptId: String) : Screen()
    data class EditWordScreen(val conceptId: String? = null) : Screen()
    object ImportPreview : Screen()
    object ImportReview : Screen()
    object ProgressStats : Screen()
    object Settings : Screen()
    object Backup : Screen()
    object Help : Screen()
    object About : Screen()
}

/**
 * هماهنگ‌کننده اصلی و نمای بیرونی معماری (Composite Facade & Root ViewModel)
 *
 * حل مسئله ساختاری ISS-27 (شکستن God ViewModel به ماژول‌های مجزا):
 * این ویومدل به عنوان هماهنگ‌کننده ارشد (Root Coordinator) عمل کرده و مسئولیت‌های تخصصی را
 * به ۴ ویومدل/نماینده زیر تفویض می‌کند تا اصل مسئولیت واحد (Single Responsibility Principle)
 * و پایداری در تست‌ها حفظ شود:
 * 1. [ReviewViewModel]: چرخه حیات آزمون و فلش‌کارت، نمره‌دهی و محاسبات نشست‌ها.
 * 2. [LibraryViewModel]: جستجو، فیلترها، مدیریت کلمات (CRUD) و فرآیند ورود گروهی (Import).
 * 3. [StatisticsViewModel]: آمار سررسید، مراحل لایتنر، دستاوردها و نمودار فعالیت روزانه.
 * 4. [SettingsViewModel]: مدیریت اولویت‌ها، تم، جهت زبان و فرآیند پشتیبان‌گیری و بازیابی.
 *
 * حل نقص بحرانی ISS-16:
 * ارزیابی پاسخ‌های آزمون ۴گزینه‌ای به طور قطعی بر اساس انطباق شاخص (`optionIndex == q.correctIndex`)
 * انجام شده و شرط برخورد معنایی کاذب که باعث ارتقای اشتباه کارت‌های پاسخ‌داده‌شده می‌شد حذف گردیده است.
 *
 * حل نقص بحرانی ISS-22:
 * تمامی استثناهای کورتین در عملیات حیاتی (مانند ذخیره کلمه، ورود گروهی و ثبت پاسخ) با مدیریت کامل
 * و بلوک‌های try/catch/finally کنترل شده و وضعیت رابط کاربری هرگز قفل نمی‌شود.
 */
class MainViewModel(application: Application) : AndroidViewModel(application) {

    // --- زیرساخت داده، همگام‌سازی ابری و مخازن ---
    private val db = YadinDatabase.getInstance(application)
    private val cloudAuthStore = CloudAuthStore(application)
    private val syncOutboxRecorder = SyncOutboxRecorder(db.syncDao()) {
        cloudAuthStore.currentSession?.user?.id.orEmpty().trim()
    }
    private val cloudApiClient = CloudApiClient(cloudAuthStore)

    private val correctionBundleLoader: () -> List<String> = {
        val am = application.assets
        (am.list("corrections") ?: emptyArray()).filter { it.endsWith(".json") }.sorted().map { name ->
            am.open("corrections/$name").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }
    }
    private val vocabularyCorrections = VocabularyCorrectionRepository(
        db, db.conceptDao(), db.learningDao(), syncOutboxRecorder, correctionBundleLoader
    )

    private val cloudSyncManager = CloudSyncManager(
        database = db,
        authStore = cloudAuthStore,
        apiClient = cloudApiClient,
        vocabularyCorrectionRepository = vocabularyCorrections
    )

    private val settingsRepo = SettingsRepository(db.settingsDao(), syncOutboxRecorder)
    val vocabularyRepo = VocabularyRepository(
        database = db,
        conceptDao = db.conceptDao(),
        learningDao = db.learningDao(),
        reviewSessionDao = db.reviewSessionDao(),
        syncOutboxRecorder = syncOutboxRecorder,
        corrections = vocabularyCorrections,
        correctionBundleLoader = correctionBundleLoader,
        cloudApiClient = cloudApiClient
    )
    val reviewRepo = ReviewRepository(
        conceptDao = db.conceptDao(),
        learningDao = db.learningDao(),
        reviewSessionDao = db.reviewSessionDao(),
        achievementDao = db.achievementDao(),
        database = db,
        settingsDao = db.settingsDao(),
        syncOutboxRecorder = syncOutboxRecorder
    )
    private val seedImporter = SeedImporter(
        context = application,
        database = db,
        conceptDao = db.conceptDao(),
        learningDao = db.learningDao(),
        achievementDao = db.achievementDao(),
        syncOutboxRecorder = syncOutboxRecorder,
        vocabularyCorrectionRepository = vocabularyCorrections
    )
    val backupRepo = BackupRepository(
        application,
        db,
        db.conceptDao(),
        db.learningDao(),
        db.reviewSessionDao(),
        db.settingsDao(),
        db.achievementDao()
    )

    private val remoteSeedUpdateRepo = RemoteSeedUpdateRepository(
        context = application,
        seedImporter = seedImporter,
        backupRepository = backupRepo,
        cloudApiClient = cloudApiClient,
        database = db,
        cloudSyncManager = cloudSyncManager,
        vocabularyCorrectionRepository = vocabularyCorrections
    )

    private val remoteAppUpdateRepo = RemoteAppUpdateRepository(
        context = application,
        authStore = cloudAuthStore
    )

    val subscriptionCoordinator = com.manidigit.yadin.domain.subscription.SubscriptionCoordinator(
        context = application,
        scope = viewModelScope,
        cloudAuthStore = cloudAuthStore,
        cloudApiClient = cloudApiClient,
        reviewSessionDao = db.reviewSessionDao()
    )

    // --- زیر-ویومدل‌های تفکیک‌شده طبق اصول SOLID (ISS-27) ---
    val reviewVm = ReviewViewModel(
        reviewRepo = reviewRepo,
        externalScope = viewModelScope,
        application = application,
        subscriptionProvider = { subscriptionCoordinator.currentEvaluation() }
    )
    val libraryVm = LibraryViewModel(vocabularyRepo, viewModelScope, application)
    val statisticsVm = StatisticsViewModel(vocabularyRepo, reviewRepo, viewModelScope)
    val settingsVm = SettingsViewModel(
        application = application,
        settingsRepo = settingsRepo,
        backupRepo = backupRepo,
        externalScope = viewModelScope,
        seedImporter = seedImporter,
        remoteSeedUpdateRepo = remoteSeedUpdateRepo,
        remoteAppUpdateRepo = remoteAppUpdateRepo,
        cloudAuthStore = cloudAuthStore,
        cloudApiClient = cloudApiClient,
        cloudSyncManager = cloudSyncManager,
        subscriptionCoordinator = subscriptionCoordinator
    )

    // ==========================================
    // ناوبری و وضعیت صفحات
    // ==========================================
    private val _screenStack = MutableStateFlow<List<Screen>>(listOf(Screen.Home))
    val screenStack: StateFlow<List<Screen>> = _screenStack.asStateFlow()

    private val _currentScreen = MutableStateFlow<Screen>(Screen.Splash)
    val currentScreen: StateFlow<Screen> = _currentScreen.asStateFlow()

    // ==========================================
    // بارگذاری اولیه و تزریق بذر داده‌ها
    // ==========================================
    private val _isSeeding = MutableStateFlow(true)
    val isSeeding: StateFlow<Boolean> = _isSeeding.asStateFlow()

    private val _seedProgress = MutableStateFlow(0f)
    val seedProgress: StateFlow<Float> = _seedProgress.asStateFlow()

    private val _seedMessage = MutableStateFlow(application.getString(R.string.seed_checking_database))
    val seedMessage: StateFlow<String> = _seedMessage.asStateFlow()

    // ==========================================
    // تفویض وضعیت تنظیمات (SettingsViewModel)
    // ==========================================
    val themeId: StateFlow<String> get() = settingsVm.themeId
    val isDark: StateFlow<Boolean> get() = settingsVm.isDark
    val activePair: StateFlow<String> get() = settingsVm.activePair
    val uiLanguage: StateFlow<String> get() = settingsVm.uiLanguage
    val difficultyThreshold: StateFlow<Int> get() = settingsVm.difficultyThreshold
    val showCategoryInReview: StateFlow<Boolean> get() = settingsVm.showCategoryInReview
    val appLanguageDirection: StateFlow<CardDirection> get() = settingsVm.appLanguageDirection
    val ttsEnabled: StateFlow<Boolean> get() = settingsVm.ttsEnabled
    val ttsAutoPlay: StateFlow<Boolean> get() = settingsVm.ttsAutoPlay
    val ttsSpeechRate: StateFlow<Float> get() = settingsVm.ttsSpeechRate
    val quizAutoAdvanceSeconds: StateFlow<Int> get() = settingsVm.quizAutoAdvanceSeconds
    val dailyGoal: StateFlow<Int> get() = settingsVm.dailyGoal
    val defaultSessionLimit: StateFlow<Int> get() = settingsVm.defaultSessionLimit
    val defaultQuizLevel: StateFlow<QuizLevel> get() = settingsVm.defaultQuizLevel
    val defaultReviewMode: StateFlow<ReviewMode> get() = settingsVm.defaultReviewMode
    val reviewAlgorithm: StateFlow<SpacedRepetitionAlgorithm> get() = settingsVm.reviewAlgorithm
    val fsrsDesiredRetention: StateFlow<Double> get() = settingsVm.fsrsDesiredRetention
    val subscriptionUiState: StateFlow<com.manidigit.yadin.domain.subscription.SubscriptionUiState> get() = settingsVm.subscriptionUiState
    val pendingLeaveFsrsAlgorithm: StateFlow<SpacedRepetitionAlgorithm?> get() = settingsVm.pendingLeaveFsrsAlgorithm

    // ==========================================
    // تفویض وضعیت آمار و پیشرفت (StatisticsViewModel)
    // ==========================================
    val dueCount: StateFlow<Int> = statisticsVm.getDueCountFlow(settingsVm.appLanguageDirection)
    val statistics: StateFlow<StatisticsSummary> = statisticsVm.getStatisticsFlow(settingsVm.appLanguageDirection)
    val difficultyCounts: StateFlow<Map<VocabularyDifficulty, Int>> = statisticsVm.getDifficultyCountsFlow(settingsVm.appLanguageDirection)

    val progressDirection: StateFlow<CardDirection> get() = settingsVm.appLanguageDirection
    val progressScorePercent: StateFlow<Double> = statisticsVm.getProgressScoreFlow(settingsVm.appLanguageDirection)
    val dailyStats: StateFlow<List<DayCountRaw>> get() = statisticsVm.dailyStats
    val directionDailyStats: StateFlow<List<DayCountRaw>> = statisticsVm.getDirectionDailyStatsFlow(settingsVm.appLanguageDirection)
    val practicedWordsCount: StateFlow<Int> = statisticsVm.getPracticedWordsCountFlow(settingsVm.appLanguageDirection)
    val progressStatistics: StateFlow<StatisticsSummary> get() = statistics
    val achievements: StateFlow<List<AchievementEntity>> get() = statisticsVm.achievements
    val totalCorrectReviewsCount: StateFlow<Int> = statisticsVm.getDirectionTotalCorrectReviewsCountFlow(settingsVm.appLanguageDirection)
    val retentionMetrics: StateFlow<com.manidigit.yadin.domain.model.RetentionMetrics> = statisticsVm.getRetentionMetricsFlow(settingsVm.appLanguageDirection)
    val upcomingForecast: StateFlow<List<com.manidigit.yadin.domain.model.ReviewForecastItem>> = statisticsVm.getUpcomingForecastFlow(settingsVm.appLanguageDirection)
    val studyHourBuckets: StateFlow<List<com.manidigit.yadin.domain.model.StudyHourBucket>> get() = statisticsVm.studyHourBuckets
    val categoryMastery: StateFlow<List<com.manidigit.yadin.domain.model.CategoryMasteryItem>> = statisticsVm.getCategoryMasteryFlow(settingsVm.appLanguageDirection)

    // ==========================================
    // تفویض وضعیت کتابخانه و ورود (LibraryViewModel)
    // ==========================================
    val categories: StateFlow<List<Category>> get() = libraryVm.categories
    val searchQuery: StateFlow<String> get() = libraryVm.searchQuery
    val selectedCategoryFilter: StateFlow<String?> get() = libraryVm.selectedCategoryFilter
    val selectedStageFilter: StateFlow<Stage?> get() = libraryVm.selectedStageFilter
    val selectedDifficultyFilter: StateFlow<VocabularyDifficulty?> get() = libraryVm.selectedDifficultyFilter
    val showOnlyInactiveFilter: StateFlow<Boolean> get() = libraryVm.showOnlyInactiveFilter
    val selectedOnlyFocusedFilter: StateFlow<Boolean> get() = libraryVm.selectedOnlyFocusedFilter
    val selectedGrammarRolesFilter: StateFlow<Set<GrammarRole>> get() = libraryVm.selectedGrammarRolesFilter
    val selectedOnlyNegativesFilter: StateFlow<Boolean> get() = libraryVm.selectedOnlyNegativesFilter
    val focusedCount: StateFlow<Int> get() = libraryVm.focusedCount
    val hasMoreResults: StateFlow<Boolean> get() = libraryVm.hasMoreResults
    val isLoadingMore: StateFlow<Boolean> get() = libraryVm.isLoadingMore
    val searchResults: StateFlow<List<WordDetail>> get() = libraryVm.searchResults
    val selectedWordDetail: StateFlow<WordDetail?> get() = libraryVm.selectedWordDetail
    val parseResult: StateFlow<ParseResult?> get() = libraryVm.parseResult
    val isImporting: StateFlow<Boolean> get() = libraryVm.isImporting
    val importProgress: StateFlow<Float> get() = libraryVm.importProgress
    val importSummary: StateFlow<ImportSummary?> get() = libraryVm.importSummary
    val libraryErrorMessage: StateFlow<String?> get() = libraryVm.libraryErrorMessage
    val isAuditing: StateFlow<Boolean> get() = libraryVm.isAuditing
    val auditProgress: StateFlow<Float> get() = libraryVm.auditProgress
    val auditReport: StateFlow<com.manidigit.yadin.domain.model.LibraryAuditReport?> get() = libraryVm.auditReport

    // ==========================================
    // تفویض وضعیت مرور و نشست‌ها (ReviewViewModel)
    // ==========================================
    val setupCandidateCount: StateFlow<Int> get() = reviewVm.setupCandidateCount
    val setupPreEntitlementCount: StateFlow<Int> get() = reviewVm.setupPreEntitlementCount
    val setupOverallDueCount: StateFlow<Int> get() = reviewVm.setupOverallDueCount
    val sessionStopReason: StateFlow<com.manidigit.yadin.domain.subscription.ReviewStopReason?> get() = reviewVm.sessionStopReason
    val setupDifficultyCounts: StateFlow<Map<VocabularyDifficulty, Int>> get() = reviewVm.setupDifficultyCounts
    val activeSession: StateFlow<ReviewSession?> get() = reviewVm.activeSession
    val activeAlgorithm: StateFlow<SpacedRepetitionAlgorithm> get() = reviewVm.activeAlgorithm
    val sessionCards: StateFlow<List<ReviewCard>> get() = reviewVm.sessionCards
    val quizQuestions: StateFlow<List<QuizQuestion>> get() = reviewVm.quizQuestions
    val currentCardIndex: StateFlow<Int> get() = reviewVm.currentCardIndex
    val isCardFlipped: StateFlow<Boolean> get() = reviewVm.isCardFlipped
    val quizSelectedOption: StateFlow<Int?> get() = reviewVm.quizSelectedOption
    val quizUserAnswers: StateFlow<Map<Int, Int>> get() = reviewVm.quizUserAnswers
    val flashcardUserAnswers: StateFlow<Map<Int, FlashcardAnswerRecord>> get() = reviewVm.flashcardUserAnswers
    val sessionCorrectCount: StateFlow<Int> get() = reviewVm.sessionCorrectCount
    val sessionWrongCount: StateFlow<Int> get() = reviewVm.sessionWrongCount
    val reviewErrorMessage: StateFlow<String?> get() = reviewVm.reviewErrorMessage
    val isStartingSession: StateFlow<Boolean> get() = reviewVm.isStartingSession

    // ==========================================
    // تفویض وضعیت پشتیبان‌گیری (SettingsViewModel)
    // ==========================================
    val backupOptions: StateFlow<BackupOptions> get() = settingsVm.backupOptions
    val isBackupProcessing: StateFlow<Boolean> get() = settingsVm.isBackupProcessing
    val backupProgress: StateFlow<Float> get() = settingsVm.backupProgress
    val backupProgressMessage: StateFlow<String> get() = settingsVm.backupProgressMessage
    val backupLastResult: StateFlow<String?> get() = settingsVm.backupLastResult
    val isBackupError: StateFlow<Boolean> get() = settingsVm.isBackupError
    val internalBackups: StateFlow<List<File>> get() = settingsVm.internalBackups
    val installedSeedVersion: StateFlow<String> get() = settingsVm.installedSeedVersion
    val installedSeedRevision: StateFlow<Int> get() = settingsVm.installedSeedRevision
    val seedUpdateState: StateFlow<SeedUpdateState> get() = settingsVm.seedUpdateState
    val cloudAccount: StateFlow<CloudAccountSession?> get() = settingsVm.cloudAccount
    val cloudSyncState: StateFlow<CloudSyncState> get() = settingsVm.cloudSyncState
    val googleClientId: StateFlow<String?> get() = settingsVm.googleClientId
    val pendingSyncCount: StateFlow<Int> get() = settingsVm.pendingSyncCount
    val lastSyncedAt: StateFlow<String?> get() = settingsVm.lastSyncedAt
    val appUpdateState: StateFlow<AppUpdateState> get() = settingsVm.appUpdateState
    val showAppUpdateSheet: StateFlow<Boolean> get() = settingsVm.showAppUpdateSheet

    init {
        initializeDatabase()
    }

    private fun initializeDatabase() {
        viewModelScope.launch {
            try {
                if (seedImporter.shouldImportSeed()) {
                    _isSeeding.value = true
                    seedImporter.importSeedIfNeeded { progress, msg ->
                        _seedProgress.value = progress
                        _seedMessage.value = msg
                    }
                }
                seedImporter.repairBilingualCatalogIfNeeded()
                val cutoverFixedKey = "v5CutoverReadyKeyFixed"
                if (db.settingsDao().getSetting(cutoverFixedKey) != "true") {
                    val existingMode = db.settingsDao().getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_REVIEW_MODE)
                    if (existingMode.isNullOrBlank() || existingMode.equals("legacy", ignoreCase = true)) {
                        db.settingsDao().setSetting(
                            com.manidigit.yadin.data.local.entity.SettingEntity(
                                com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_REVIEW_MODE,
                                com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL.wireValue
                            )
                        )
                    }
                    db.settingsDao().setSetting(
                        com.manidigit.yadin.data.local.entity.SettingEntity(cutoverFixedKey, "true")
                    )
                }
                reviewRepo.abandonOrphanActiveSessions()
                cloudSyncManager.cleanUpOutboxQueue()
                val recoveredFromBackup = seedImporter.recoverMissingHistoryFromLocalBackupsIfNeeded()
                if (recoveredFromBackup > 0) {
                    cloudSyncManager.cleanUpOutboxQueue()
                }
                try {
                    val copied = vocabularyRepo.applyPendingVocabularyCorrections()
                    if (copied > 0) {
                        cloudSyncManager.cleanUpOutboxQueue()
                    }
                } catch (_: Exception) {}
            } catch (e: Exception) {
                e.printStackTrace()
            } finally {
                _isSeeding.value = false
                _currentScreen.value = Screen.Home
            }
            statisticsVm.refreshStatistics()
            settingsVm.refreshInstalledSeedInfo()
            loadRecentWords()
            viewModelScope.launch {
                cloudSyncManager.syncPublicV5ConfigSafely()
                statisticsVm.refreshStatistics()
                loadRecentWords()
            }
            triggerSilentCloudSync()
            remoteAppUpdateRepo.cleanupStaleApks(BuildConfig.VERSION_CODE)
            settingsVm.checkForAppUpdate(silent = true)
            viewModelScope.launch {
                settingsVm.appLanguageDirection.collect { dir ->
                    statisticsVm.syncDirection(dir)
                    libraryVm.loadRecentWords(dir)
                }
            }
            viewModelScope.launch {
                settingsVm.ttsSpeechRate.collect { rate ->
                    com.manidigit.yadin.ui.util.TtsManager.setSpeechRate(rate)
                }
            }
        }
    }

    // ==========================================
    // متدهای ناوبری (Navigation Stack)
    // ==========================================

    /**
     * ناوبری به صفحه مقصد با مدیریت پشته تاریخچه.
     */
    fun navigateTo(screen: Screen, replaceCurrent: Boolean = false) {
        val currentList = _screenStack.value
        val newList = if (replaceCurrent && currentList.isNotEmpty()) {
            currentList.dropLast(1) + screen
        } else if (screen is Screen.Home) {
            listOf(Screen.Home)
        } else {
            if (currentList.lastOrNull() == screen) currentList else currentList + screen
        }
        _screenStack.value = newList
        _currentScreen.value = screen
    }

    /**
     * بازگشت به صفحه قبلی پشته تاریخچه.
     */
    fun navigateBack(): Boolean {
        val currentList = _screenStack.value
        if (currentList.size > 1) {
            val newList = currentList.dropLast(1)
            _screenStack.value = newList
            _currentScreen.value = newList.last()
            return true
        }
        return false
    }

    /**
     * بررسی امکان بازگشت در پشته فعلی.
     */
    fun canNavigateBack(): Boolean = _screenStack.value.size > 1

    // ==========================================
    // متدهای تنظیمات
    // ==========================================
    fun toggleTheme() = settingsVm.toggleTheme()
    fun setTheme(id: String) = settingsVm.setTheme(id)
    fun toggleDarkMode() = settingsVm.toggleDarkMode()
    fun setDarkMode(dark: Boolean) = settingsVm.setDarkMode(dark)
    fun setDifficultyThreshold(threshold: Int) = settingsVm.setDifficultyThreshold(threshold)
    fun setUiLanguage(lang: String) = settingsVm.setUiLanguage(lang)
    fun setTtsEnabled(enabled: Boolean) = settingsVm.setTtsEnabled(enabled)
    fun setTtsAutoPlay(autoPlay: Boolean) = settingsVm.setTtsAutoPlay(autoPlay)
    fun setTtsSpeechRate(rate: Float) = settingsVm.setTtsSpeechRate(rate)
    fun setQuizAutoAdvanceSeconds(seconds: Int) = settingsVm.setQuizAutoAdvanceSeconds(seconds)
    fun setDailyGoal(goal: Int) = settingsVm.setDailyGoal(goal)
    fun setDefaultSessionLimit(limit: Int) = settingsVm.setDefaultSessionLimit(limit)
    fun setDefaultQuizLevel(level: QuizLevel) = settingsVm.setDefaultQuizLevel(level)
    fun setDefaultReviewMode(mode: ReviewMode) = settingsVm.setDefaultReviewMode(mode)
    fun setReviewAlgorithm(algorithm: SpacedRepetitionAlgorithm) = settingsVm.setReviewAlgorithm(algorithm)
    fun requestReviewAlgorithmChange(target: SpacedRepetitionAlgorithm) = settingsVm.requestReviewAlgorithmChange(target)
    fun confirmLeaveFsrs() = settingsVm.confirmLeaveFsrs()
    fun dismissLeaveFsrs() = settingsVm.dismissLeaveFsrs()
    fun refreshSubscription() = settingsVm.refreshSubscription()
    fun setFsrsDesiredRetention(retention: Double) = settingsVm.setFsrsDesiredRetention(retention)
    fun purgeInactiveWords(onComplete: (Int) -> Unit = {}) {
        viewModelScope.launch {
            val count = vocabularyRepo.purgeInactiveWords()
            loadRecentWords()
            onComplete(count)
        }
    }
    fun setAppLanguageDirection(direction: CardDirection) {
        settingsVm.setAppLanguageDirection(direction) {
            statisticsVm.setProgressDirection(it)
        }
    }
    fun setShowCategoryInReview(show: Boolean) = settingsVm.setShowCategoryInReview(show)

    // ==========================================
    // متدهای نشست مرور و فلش‌کارت / آزمون
    // ==========================================
    fun updateSetupFilters(filters: ReviewFilters) = reviewVm.updateSetupFilters(filters)

    fun startFilteredSession(filters: ReviewFilters) {
        // تضمین همخوانی قطعی با جهت سراسری تنظیمات برنامه (ISS-58) و نرخ ماندگاری FSRS
        val unifiedFilters = filters.copy(
            direction = appLanguageDirection.value,
            fsrsDesiredRetention = fsrsDesiredRetention.value
        )
        reviewVm.startFilteredSession(
            filters = unifiedFilters,
            onSessionStarted = { mode ->
                val targetScreen = if (mode == ReviewMode.FLASHCARD) Screen.Flashcard else Screen.Quiz
                navigateTo(targetScreen)
            },
            onSessionStopped = {
                navigateTo(Screen.SessionSummary)
            }
        )
    }

    fun startSession(
        type: ReviewType,
        mode: ReviewMode,
        direction: CardDirection = appLanguageDirection.value,
        quizLevel: QuizLevel = defaultQuizLevel.value,
        limit: Int = defaultSessionLimit.value
    ) {
        startFilteredSession(
            ReviewFilters(
                reviewType = type,
                mode = mode,
                direction = direction,
                quizLevel = quizLevel,
                maxCards = limit,
                algorithm = reviewAlgorithm.value
            )
        )
    }

    fun flipCard() = reviewVm.flipCard()

    fun submitFlashcardAnswer(isCorrect: Boolean) {
        reviewVm.submitFlashcardAnswer(
            isCorrect = isCorrect,
            difficultyThreshold = difficultyThreshold.value,
            onAnswerRecorded = {
                statisticsVm.refreshStatistics()
                libraryVm.refreshSelectedWordDetailIfOpen()
            },
            onSessionCompleted = {
                statisticsVm.refreshStatistics()
                libraryVm.refreshSelectedWordDetailIfOpen()
                triggerSilentCloudSync()
                // حل نقص ISS-56: انتقال استاندارد به خلاصه نشست و هماهنگ‌سازی پشته ناوبری
                navigateTo(Screen.SessionSummary)
            }
        )
    }

    fun submitFlashcardSm2Answer(quality: Sm2Quality) {
        reviewVm.submitFlashcardAnswer(
            isCorrect = quality.isCorrect,
            difficultyThreshold = difficultyThreshold.value,
            sm2Quality = quality,
            onAnswerRecorded = {
                statisticsVm.refreshStatistics()
                libraryVm.refreshSelectedWordDetailIfOpen()
            },
            onSessionCompleted = {
                statisticsVm.refreshStatistics()
                libraryVm.refreshSelectedWordDetailIfOpen()
                triggerSilentCloudSync()
                navigateTo(Screen.SessionSummary)
            }
        )
    }

    fun nextFlashcard() {
        reviewVm.nextFlashcard {
            statisticsVm.refreshStatistics()
            triggerSilentCloudSync()
            navigateTo(Screen.SessionSummary)
        }
    }

    fun previousFlashcard() = reviewVm.previousFlashcard()

    fun goToFlashcard(targetIndex: Int) = reviewVm.goToFlashcard(targetIndex)

    fun exitSession() {
        reviewVm.exitSession {
            statisticsVm.refreshStatistics()
            triggerSilentCloudSync()
            if (!navigateBack()) {
                _currentScreen.value = Screen.Home
            }
        }
    }

    /**
     * ثبت پاسخ آزمون ۴گزینه‌ای (حل نقص ISS-16 با ارزیابی دقیق شاخص انتخابی).
     */
    fun submitQuizAnswer(optionIndex: Int) {
        reviewVm.submitQuizAnswer(
            optionIndex = optionIndex,
            difficultyThreshold = difficultyThreshold.value,
            onAnswerRecorded = {
                statisticsVm.refreshStatistics()
            }
        )
    }

    fun nextQuizQuestion() {
        reviewVm.nextQuizQuestion {
            statisticsVm.refreshStatistics()
            triggerSilentCloudSync()
            // حل نقص ISS-56: انتقال استاندارد به خلاصه نشست و هماهنگ‌سازی پشته ناوبری
            navigateTo(Screen.SessionSummary)
        }
    }

    fun previousQuizQuestion() = reviewVm.previousQuizQuestion()

    fun goToQuizQuestion(targetIndex: Int) = reviewVm.goToQuizQuestion(targetIndex)

    // ==========================================
    // متدهای کتابخانه و جستجو
    // ==========================================
    fun onSearchQueryChanged(q: String) = libraryVm.onSearchQueryChanged(q, appLanguageDirection.value)
    fun onCategoryFilterChanged(catId: String?) = libraryVm.onCategoryFilterChanged(catId, appLanguageDirection.value)
    fun onStageFilterChanged(stage: Stage?) = libraryVm.onStageFilterChanged(stage, appLanguageDirection.value)
    fun onDifficultyFilterChanged(difficulty: VocabularyDifficulty?) = libraryVm.onDifficultyFilterChanged(difficulty, appLanguageDirection.value)
    fun onInactiveFilterToggled(onlyInactive: Boolean) = libraryVm.onInactiveFilterToggled(onlyInactive, appLanguageDirection.value)
    fun onFocusedFilterToggled(onlyFocused: Boolean) = libraryVm.onFocusedFilterToggled(onlyFocused, appLanguageDirection.value)
    fun onGrammarRoleFilterToggled(role: GrammarRole) = libraryVm.onGrammarRoleFilterToggled(role, appLanguageDirection.value)
    fun clearGrammarRolesFilter() = libraryVm.clearGrammarRolesFilter(appLanguageDirection.value)
    fun onNegativeFilterToggled(onlyNegatives: Boolean) = libraryVm.onNegativeFilterToggled(onlyNegatives, appLanguageDirection.value)
    fun loadNextLibraryPage() = libraryVm.loadNextPage(appLanguageDirection.value)
    fun reactivateWord(conceptId: String) = libraryVm.reactivateWord(conceptId, appLanguageDirection.value)
    fun loadRecentWords() = libraryVm.loadRecentWords(appLanguageDirection.value)

    fun toggleFocus(conceptId: String, explicitFocused: Boolean? = null) {
        viewModelScope.launch {
            val newState = libraryVm.toggleFocusConcept(conceptId, explicitFocused)
            reviewVm.updateCardFocusState(conceptId, newState)
            triggerSilentCloudSync()
        }
    }

    suspend fun searchRelationCandidates(query: String, excludeConceptId: String): List<WordDetail> {
        return libraryVm.searchRelationCandidates(query, excludeConceptId)
    }

    fun addUserRelation(
        sourceConceptId: String,
        targetConceptId: String,
        relationType: RelationType,
        isBidirectional: Boolean,
        note: String?
    ) {
        libraryVm.addUserRelation(
            sourceConceptId = sourceConceptId,
            targetConceptId = targetConceptId,
            relationType = relationType,
            isBidirectional = isBidirectional,
            note = note
        ) {
            triggerSilentCloudSync()
        }
    }

    fun deleteRelation(relationId: String, currentConceptId: String) {
        libraryVm.deleteRelation(relationId, currentConceptId) {
            triggerSilentCloudSync()
        }
    }

    fun scanLibrary() = libraryVm.scanLibrary(appLanguageDirection.value)
    fun applyAuditFixes(approvedReviewItems: List<com.manidigit.yadin.domain.model.AuditReviewItem>) =
        libraryVm.applyAuditFixes(appLanguageDirection.value, approvedReviewItems) {
            statisticsVm.refreshStatistics()
            triggerSilentCloudSync()
        }
    fun runLibraryAuditAndMerge() =
        libraryVm.runLibraryAuditAndMerge(appLanguageDirection.value) {
            statisticsVm.refreshStatistics()
            triggerSilentCloudSync()
        }
    fun clearAuditReport() = libraryVm.clearAuditReport()

    fun selectWordDetail(conceptId: String) {
        libraryVm.selectWordDetail(conceptId) {
            navigateTo(Screen.WordDetailScreen(conceptId))
        }
    }

    fun deleteWord(conceptId: String) {
        libraryVm.deleteWord(conceptId, appLanguageDirection.value) {
            triggerSilentCloudSync()
            if (!navigateBack()) {
                navigateTo(Screen.Library)
            }
        }
    }

    /**
     * ذخیره یا ویرایش واژه با کنترل و اعتبارسنجی خروجی Result (حل ISS-22).
     */
    fun saveWord(
        conceptId: String?,
        sourceText: String,
        translations: List<String>,
        categoryId: String?,
        note: String?,
        direction: CardDirection = appLanguageDirection.value,
        categoryIds: List<String> = emptyList(),
        grammarRole: GrammarRole? = null,
        isNegative: Boolean = false,
        onError: ((String) -> Unit)? = null,
        onSuccess: () -> Unit
    ) {
        libraryVm.saveWord(
            conceptId = conceptId,
            sourceText = sourceText,
            translations = translations,
            categoryId = categoryId,
            note = note,
            direction = direction,
            categoryIds = categoryIds,
            grammarRole = grammarRole,
            isNegative = isNegative,
            onError = onError,
            onSuccess = {
                triggerSilentCloudSync()
                onSuccess()
            }
        )
    }

    fun saveAdminGlobalEsWord(
        conceptId: String,
        sourceText: String,
        translations: List<String>,
        categoryId: String?,
        note: String?,
        categoryIds: List<String> = emptyList(),
        grammarRole: GrammarRole? = null,
        isNegative: Boolean = false,
        defaultDifficulty: VocabularyDifficulty? = null,
        priorityStage: Int? = null,
        clearPriorityStage: Boolean = false,
        onError: ((String) -> Unit)? = null,
        onSuccess: () -> Unit
    ) {
        libraryVm.saveAdminGlobalEsWord(
            conceptId = conceptId,
            sourceText = sourceText,
            translations = translations,
            categoryId = categoryId,
            note = note,
            direction = appLanguageDirection.value,
            categoryIds = categoryIds,
            grammarRole = grammarRole,
            isNegative = isNegative,
            defaultDifficulty = defaultDifficulty,
            priorityStage = priorityStage,
            clearPriorityStage = clearPriorityStage,
            onError = onError,
            onSuccess = {
                statisticsVm.refreshStatistics()
                onSuccess()
            }
        )
    }

    fun saveAdminGlobalFaMetadata(
        faConceptId: String,
        defaultDifficulty: VocabularyDifficulty,
        priorityStage: Int?,
        grammarRole: GrammarRole?,
        isNegative: Boolean,
        primaryCategoryId: String?,
        onError: ((String) -> Unit)? = null,
        onSuccess: () -> Unit
    ) {
        libraryVm.saveAdminGlobalFaMetadata(
            faConceptId = faConceptId,
            defaultDifficulty = defaultDifficulty,
            priorityStage = priorityStage,
            grammarRole = grammarRole,
            isNegative = isNegative,
            primaryCategoryId = primaryCategoryId,
            direction = appLanguageDirection.value,
            onError = onError,
            onSuccess = {
                statisticsVm.refreshStatistics()
                onSuccess()
            }
        )
    }

    fun clearLibraryErrorMessage() = libraryVm.clearErrorMessage()
    fun clearReviewErrorMessage() = reviewVm.clearErrorMessage()

    // ==========================================
    // متدهای ورود داده‌ها (Import)
    // ==========================================
    fun parseInputText(text: String) = libraryVm.parseInputText(text)
    fun setParseResult(result: ParseResult) = libraryVm.setParseResult(result)
    fun clearParseResult() = libraryVm.clearParseResult()
    fun createCategory(name: String, onCreated: (String) -> Unit = {}) = libraryVm.createCategory(name, onCreated)
    fun updateCategory(id: String, name: String) = libraryVm.updateCategory(id, name)
    fun deleteCategory(id: String) = libraryVm.deleteCategory(id)
    fun clearImportSummary() = libraryVm.clearImportSummary()

    /**
     * اجرای ورود گروهی با تضمین ریست وضعیت در بلوک finally (حل ISS-22).
     */
    fun executeImport(
        policy: DuplicatePolicy,
        categoryId: String? = null,
        difficulty: com.manidigit.yadin.domain.model.VocabularyDifficulty = com.manidigit.yadin.domain.model.VocabularyDifficulty.EASY,
        onComplete: () -> Unit = {}
    ) {
        libraryVm.executeImport(
            policy = policy,
            categoryId = categoryId,
            direction = appLanguageDirection.value,
            difficulty = difficulty,
            canBatchImport = subscriptionUiState.value.canBatchImport,
            onComplete = onComplete
        )
    }

    // ==========================================
    // متدهای آمار و پیشرفت
    // ==========================================
    fun setProgressDirection(direction: CardDirection) {
        settingsVm.setAppLanguageDirection(direction)
    }
    fun refreshStatistics() = statisticsVm.refreshStatistics()

    // ==========================================
    // متدهای پشتیبان‌گیری و بازیابی
    // ==========================================
    fun updateBackupOptions(options: BackupOptions) = settingsVm.updateBackupOptions(options)
    fun setFullBackup(enabled: Boolean) = settingsVm.setFullBackup(enabled)
    fun toggleBackupOption(key: String, value: Boolean) = settingsVm.toggleBackupOption(key, value)
    fun exportCustomBackupToUri(format: BackupExportFormat, uri: Uri, options: BackupOptions = backupOptions.value) =
        settingsVm.exportCustomBackupToUri(format, uri, options)
    fun exportCustomBackup(format: BackupExportFormat, options: BackupOptions = backupOptions.value) =
        settingsVm.exportCustomBackup(format, options)
    fun exportBackupToUri(type: BackupType, uri: Uri) = settingsVm.exportBackupToUri(type, uri)
    fun exportBackup(type: BackupType) = settingsVm.exportBackup(type)
    fun shareBackupFile(file: File, context: Context) = settingsVm.shareBackupFile(file, context)
    fun deleteInternalBackup(file: File) = settingsVm.deleteInternalBackup(file)
    fun loadInternalBackups() = settingsVm.loadInternalBackups()
    fun restoreBackup(jsonString: String, isReplace: Boolean) {
        settingsVm.restoreBackup(jsonString, isReplace) {
            settingsVm.refreshInstalledSeedInfo()
            statisticsVm.refreshStatistics()
            loadRecentWords()
            settingsVm.syncCloudAfterRestore {
                statisticsVm.refreshStatistics()
                loadRecentWords()
                libraryVm.refreshSelectedWordDetailIfOpen()
            }
        }
    }

    // ==========================================
    // متدهای به‌روزرسانی آنلاین بانک کلمات
    // ==========================================
    fun checkForSeedUpdate() = settingsVm.checkForSeedUpdate()

    fun applyAvailableSeedUpdate() {
        settingsVm.applyAvailableSeedUpdate {
            statisticsVm.refreshStatistics()
            loadRecentWords()
        }
    }

    fun dismissSeedUpdateState() = settingsVm.dismissSeedUpdateState()

    // ==========================================
    // متدهای حساب کاربری و همگام‌سازی ابری
    // ==========================================
    fun loadCloudAuthConfig() = settingsVm.loadCloudAuthConfig()

    suspend fun resolveGoogleClientIdForSignIn(): Result<String?> =
        settingsVm.resolveGoogleClientIdForSignIn()

    fun loginToCloud(identifier: String, password: String) {
        settingsVm.loginToCloud(identifier, password) {
            statisticsVm.refreshStatistics()
            loadRecentWords()
            subscriptionCoordinator.refreshAndSyncOnResume()
        }
    }

    fun loginToCloudWithGoogle(idToken: String) {
        settingsVm.loginToCloudWithGoogle(idToken) {
            statisticsVm.refreshStatistics()
            loadRecentWords()
            subscriptionCoordinator.refreshAndSyncOnResume()
        }
    }

    fun reportCloudAuthError(message: String) = settingsVm.reportCloudAuthError(message)

    fun syncCloudNow() {
        settingsVm.syncCloudNow {
            statisticsVm.refreshStatistics()
            loadRecentWords()
            libraryVm.refreshSelectedWordDetailIfOpen()
            subscriptionCoordinator.refreshAndSyncOnResume()
        }
    }

    fun triggerSilentCloudSync() {
        settingsVm.syncCloudSilently {
            statisticsVm.refreshStatistics()
            loadRecentWords()
            libraryVm.refreshSelectedWordDetailIfOpen()
        }
    }

    fun logoutFromCloud() = settingsVm.logoutFromCloud()

    fun dismissCloudSyncState() = settingsVm.dismissCloudSyncState()

    // ==========================================
    // متدهای به‌روزرسانی خودکار نسخه اندروید (OTA)
    // ==========================================
    fun checkForAppUpdate(silent: Boolean = false) = settingsVm.checkForAppUpdate(silent)
    fun openAppUpdateSheet() = settingsVm.openAppUpdateSheet()
    fun dismissAppUpdateSheet() = settingsVm.dismissAppUpdateSheet()
    fun startOrInstallAppUpdate(onLaunchIntent: (Intent) -> Unit) = settingsVm.startOrInstallAppUpdate(onLaunchIntent)
    fun cancelAppDownload() = settingsVm.cancelAppDownload()
    fun openUnknownSourcesSettings(onLaunchIntent: (Intent) -> Unit) = settingsVm.openUnknownSourcesSettings(onLaunchIntent)
    fun onAppResumed(onLaunchIntent: (Intent) -> Unit) {
        settingsVm.onAppResumed(onLaunchIntent)
        subscriptionCoordinator.refreshAndSyncOnResume()
    }
}
