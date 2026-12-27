package com.manidigit.yadin.ui.viewmodel

import android.app.Application
import android.content.Context
import android.content.Intent
import android.net.Uri
import com.manidigit.yadin.BuildConfig
import com.manidigit.yadin.R
import androidx.core.content.FileProvider
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.manidigit.yadin.data.remote.CloudAccountSession
import com.manidigit.yadin.data.remote.CloudApiClient
import com.manidigit.yadin.data.remote.CloudApiException
import com.manidigit.yadin.data.remote.CloudAuthStore
import com.manidigit.yadin.data.remote.CloudSyncState
import com.manidigit.yadin.data.repository.AppUpdateState
import com.manidigit.yadin.data.repository.AppVersionParser
import com.manidigit.yadin.data.repository.BackupExportFormat
import com.manidigit.yadin.data.repository.BackupOptions
import com.manidigit.yadin.data.repository.BackupRepository
import com.manidigit.yadin.data.repository.BackupType
import com.manidigit.yadin.data.repository.RemoteAppUpdateRepository
import com.manidigit.yadin.data.repository.RemoteSeedUpdateRepository
import com.manidigit.yadin.data.repository.SeedImporter
import com.manidigit.yadin.data.repository.SeedUpdateState
import com.manidigit.yadin.data.repository.SettingsRepository
import com.manidigit.yadin.data.sync.CloudSyncManager
import com.manidigit.yadin.domain.model.CardDirection
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.net.ConnectException
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

/**
 * مدیریت تنظیمات برنامه، تم، جهت مطالعه و پشتیبان‌گیری/بازیابی - SettingsViewModel
 *
 * مسئولیت‌ها (اصل تک‌مسئولیتی - SRP):
 * - مدیریت اولویت‌ها و ترجیحات کاربر (تم، حالت شب، جهت یادگیری زبان، آستانه سختی).
 * - تهیه خروجی‌های پشتیبان JSON و اکسل (CSV) با گزارش پیشرفت زنده.
 * - بازیابی داده‌های پشتیبان با اعتبارسنجی و مدیریت کامل استثناها.
 *
 * @property application شیء Application اندروید جهت دسترسی به فایل‌ها و ContentResolver
 * @property settingsRepo مخزن تنظیمات و ترجیحات دیتابیس
 * @property backupRepo مخزن تولید و بازیابی پشتیبان
 * @property externalScope دامنه کورتین اختیاری
 */
class SettingsViewModel(
    application: Application,
    val settingsRepo: SettingsRepository,
    val backupRepo: BackupRepository,
    private val externalScope: CoroutineScope? = null,
    private val seedImporter: SeedImporter? = null,
    private val remoteSeedUpdateRepo: RemoteSeedUpdateRepository? = null,
    private val remoteAppUpdateRepo: RemoteAppUpdateRepository? = null,
    private val cloudAuthStore: CloudAuthStore? = null,
    private val cloudApiClient: CloudApiClient? = null,
    private val cloudSyncManager: CloudSyncManager? = null,
    private val subscriptionCoordinator: com.manidigit.yadin.domain.subscription.SubscriptionCoordinator? = null
) : AndroidViewModel(application) {

    private val scope: CoroutineScope
        get() = externalScope ?: viewModelScope

    // --- تنظیمات رابط کاربری و یادگیری ---
    val themeId: StateFlow<String> = settingsRepo.themeIdFlow
        .stateIn(scope, SharingStarted.Eagerly, "gemini")

    val isDark: StateFlow<Boolean> = settingsRepo.isDarkFlow
        .stateIn(scope, SharingStarted.Eagerly, true)

    val activePair: StateFlow<String> = settingsRepo.activePairFlow
        .stateIn(scope, SharingStarted.Eagerly, "es-fa")

    val uiLanguage: StateFlow<String> = settingsRepo.uiLanguageFlow
        .stateIn(scope, SharingStarted.Eagerly, "fa")

    val difficultyThreshold: StateFlow<Int> = settingsRepo.difficultyThresholdFlow
        .stateIn(scope, SharingStarted.Eagerly, 2)

    val showCategoryInReview: StateFlow<Boolean> = settingsRepo.showCategoryInReviewFlow
        .stateIn(scope, SharingStarted.Eagerly, false)

    val ttsEnabled: StateFlow<Boolean> = settingsRepo.ttsEnabledFlow
        .stateIn(scope, SharingStarted.Eagerly, true)

    val ttsAutoPlay: StateFlow<Boolean> = settingsRepo.ttsAutoPlayFlow
        .stateIn(scope, SharingStarted.Eagerly, true)

    val ttsSpeechRate: StateFlow<Float> = settingsRepo.ttsSpeechRateFlow
        .stateIn(scope, SharingStarted.Eagerly, 1.0f)

    val quizAutoAdvanceSeconds: StateFlow<Int> = settingsRepo.quizAutoAdvanceSecondsFlow
        .stateIn(scope, SharingStarted.Eagerly, 5)

    val defaultQuizLevel: StateFlow<com.manidigit.yadin.domain.model.QuizLevel> = settingsRepo.defaultQuizLevelFlow
        .stateIn(scope, SharingStarted.Eagerly, com.manidigit.yadin.domain.model.QuizLevel.BEGINNER)

    val defaultReviewMode: StateFlow<com.manidigit.yadin.domain.model.ReviewMode> = settingsRepo.defaultReviewModeFlow
        .stateIn(scope, SharingStarted.Eagerly, com.manidigit.yadin.domain.model.ReviewMode.FLASHCARD)

    val appLanguageDirection: StateFlow<CardDirection> = settingsRepo.appLanguageDirectionFlow
        .stateIn(scope, SharingStarted.Eagerly, CardDirection.NORMAL)

    val reviewAlgorithm: StateFlow<com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm> = settingsRepo.reviewAlgorithmFlow
        .stateIn(scope, SharingStarted.Eagerly, com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm.FSRS)

    val fsrsDesiredRetention: StateFlow<Double> = settingsRepo.fsrsDesiredRetentionFlow
        .stateIn(scope, SharingStarted.Eagerly, 0.90)

    val subscriptionUiState: StateFlow<com.manidigit.yadin.domain.subscription.SubscriptionUiState> =
        (subscriptionCoordinator?.uiState ?: emptyFlow())
            .stateIn(scope, SharingStarted.Eagerly, com.manidigit.yadin.domain.subscription.SubscriptionUiState.unrestrictedDefault())

    private val _pendingLeaveFsrsAlgorithm = MutableStateFlow<com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm?>(null)
    val pendingLeaveFsrsAlgorithm: StateFlow<com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm?> = _pendingLeaveFsrsAlgorithm.asStateFlow()

    // --- وضعیت پشتیبان‌گیری و بازیابی ---
    private val _backupOptions = MutableStateFlow(BackupOptions())
    /** گزینه‌های انتخابی کاربر برای تهیه فایل پشتیبان */
    val backupOptions: StateFlow<BackupOptions> = _backupOptions.asStateFlow()

    private val _isBackupProcessing = MutableStateFlow(false)
    /** وضعیت در حال انجام عملیات پردازش فایل بکاپ */
    val isBackupProcessing: StateFlow<Boolean> = _isBackupProcessing.asStateFlow()

    private val _backupProgress = MutableStateFlow(0f)
    /** درصد پیشرفت عملیات پشتیبان‌گیری یا بازیابی (از ۰ تا ۱) */
    val backupProgress: StateFlow<Float> = _backupProgress.asStateFlow()

    private val _backupProgressMessage = MutableStateFlow("")
    /** پیام گام جاری عملیات پشتیبان‌گیری */
    val backupProgressMessage: StateFlow<String> = _backupProgressMessage.asStateFlow()

    private val _backupLastResult = MutableStateFlow<String?>(null)
    /** نتیجه آخرین عملیات پشتیبان‌گیری یا بازیابی */
    val backupLastResult: StateFlow<String?> = _backupLastResult.asStateFlow()

    private val _isBackupError = MutableStateFlow(false)
    /** آیا آخرین عملیات با خطا متوقف شده است */
    val isBackupError: StateFlow<Boolean> = _isBackupError.asStateFlow()

    private val _internalBackups = MutableStateFlow<List<File>>(emptyList())
    /** لیست فایل‌های پشتیبان و خروجی ذخیره‌شده در پوشه backups برنامه */
    val internalBackups: StateFlow<List<File>> = _internalBackups.asStateFlow()

    // --- وضعیت به‌روزرسانی آنلاین دیتابیس کلمات از سرور زنده یادین ---
    private val _installedSeedVersion = MutableStateFlow(SeedImporter.CURRENT_SEED_VERSION)
    val installedSeedVersion: StateFlow<String> = _installedSeedVersion.asStateFlow()

    private val _installedSeedRevision = MutableStateFlow(SeedImporter.CURRENT_BUNDLED_SEED_REVISION)
    val installedSeedRevision: StateFlow<Int> = _installedSeedRevision.asStateFlow()

    private val _seedUpdateState = MutableStateFlow<SeedUpdateState>(SeedUpdateState.Idle)
    val seedUpdateState: StateFlow<SeedUpdateState> = _seedUpdateState.asStateFlow()

    // --- وضعیت حساب کاربری و همگام‌سازی ابری ---
    val cloudAccount: StateFlow<CloudAccountSession?> =
        (cloudAuthStore?.sessionFlow ?: emptyFlow())
            .stateIn(scope, SharingStarted.Eagerly, cloudAuthStore?.currentSession)

    val pendingSyncCount: StateFlow<Int> =
        (cloudSyncManager?.pendingOutboxCountFlow ?: emptyFlow())
            .stateIn(scope, SharingStarted.Eagerly, 0)

    val lastSyncedAt: StateFlow<String?> =
        (cloudSyncManager?.lastSyncedAtFlow ?: emptyFlow())
            .stateIn(scope, SharingStarted.Eagerly, null)

    private val _cloudSyncState = MutableStateFlow<CloudSyncState>(CloudSyncState.Idle)
    val cloudSyncState: StateFlow<CloudSyncState> = _cloudSyncState.asStateFlow()

    private val _googleClientId = MutableStateFlow<String?>(null)
    val googleClientId: StateFlow<String?> = _googleClientId.asStateFlow()

    // --- وضعیت به‌روزرسانی خودکار نسخه اندروید (Self-Hosted OTA) ---
    private val _appUpdateState = MutableStateFlow<AppUpdateState>(AppUpdateState.Idle)
    val appUpdateState: StateFlow<AppUpdateState> = _appUpdateState.asStateFlow()

    private val _showAppUpdateSheet = MutableStateFlow(false)
    val showAppUpdateSheet: StateFlow<Boolean> = _showAppUpdateSheet.asStateFlow()

    private var appDownloadJob: Job? = null

    init {
        loadInternalBackups()
        refreshInstalledSeedInfo()
        scope.launch {
            settingsRepo.uiLanguageFlow.collect { lang ->
                getApplication<Application>()
                    .getSharedPreferences("yadin_settings", Context.MODE_PRIVATE)
                    .edit()
                    .putString("ui_language", lang)
                    .apply()
            }
        }
    }

    /** بارگذاری و بروزرسانی لیست فایل‌های پشتیبان داخلی */
    fun loadInternalBackups() {
        scope.launch {
            val list = backupRepo.getInternalBackups()
            _internalBackups.value = list
        }
    }

    /** حذف یک فایل پشتیبان داخلی */
    fun deleteInternalBackup(file: File) {
        scope.launch(Dispatchers.IO) {
            try {
                if (file.exists()) {
                    file.delete()
                }
            } catch (_: Exception) {}
            loadInternalBackups()
        }
    }

    /** اشتراک‌گذاری عمومی فایل خروجی/بکاپ با استفاده از FileProvider */
    fun shareBackupFile(file: File, context: Context) {
        try {
            val uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                file
            )
            val mimeType = if (file.name.endsWith(".csv", ignoreCase = true)) "text/csv" else "application/json"
            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                type = mimeType
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(Intent.createChooser(shareIntent, context.getString(R.string.backup_share_title)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            })
        } catch (e: Exception) {
            _backupLastResult.value = context.getString(R.string.backup_share_error, e.message ?: "")
            _isBackupError.value = true
        }
    }

    /**
     * چرخش بین تم‌های ثبت‌شده در [com.manidigit.yadin.ui.theme.YadinThemeRegistry].
     */
    fun toggleTheme() {
        scope.launch {
            val themes = com.manidigit.yadin.ui.theme.YadinThemeRegistry.allThemes()
            if (themes.isNotEmpty()) {
                val currentIdx = themes.indexOfFirst { it.id.equals(themeId.value, ignoreCase = true) }
                val nextTheme = themes[(currentIdx + 1).coerceAtLeast(0) % themes.size]
                settingsRepo.setThemeId(nextTheme.id)
            }
        }
    }

    /**
     * تعیین شناسه تم دلخواه.
     */
    fun setTheme(id: String) {
        scope.launch {
            settingsRepo.setThemeId(id)
        }
    }

    /**
     * سوئیچ وضعیت حالت شب/روز.
     */
    fun toggleDarkMode() {
        scope.launch {
            settingsRepo.setDarkMode(!isDark.value)
        }
    }

    /**
     * تنظیم مستقیم حالت شب/روز.
     */
    fun setDarkMode(dark: Boolean) {
        scope.launch {
            settingsRepo.setDarkMode(dark)
        }
    }

    /**
     * تعیین آستانه سختی کلمات (تعداد دفعات فراموشی پیش از برچسب سخت).
     */
    fun setDifficultyThreshold(threshold: Int) {
        scope.launch {
            settingsRepo.setDifficultyThreshold(threshold)
        }
    }

    /**
     * تغییر جهت پیش‌فرض زبان مطالعه در سراسر برنامه (اسپانیایی-فارسی یا برعکس).
     */
    fun setAppLanguageDirection(direction: CardDirection, onDirectionChanged: ((CardDirection) -> Unit)? = null) {
        scope.launch {
            settingsRepo.setAppLanguageDirection(direction)
            onDirectionChanged?.invoke(direction)
        }
    }

    /**
     * فعال/غیرفعال‌سازی نمایش نشان دسته در کارت‌های مرور.
     */
    fun setShowCategoryInReview(show: Boolean) {
        scope.launch {
            settingsRepo.setShowCategoryInReview(show)
        }
    }

    fun setUiLanguage(language: String) {
        getApplication<Application>()
            .getSharedPreferences("yadin_settings", Context.MODE_PRIVATE)
            .edit()
            .putString("ui_language", language)
            .apply()
        scope.launch {
            settingsRepo.setUiLanguage(language)
        }
    }

    fun setTtsEnabled(enabled: Boolean) {
        scope.launch {
            settingsRepo.setTtsEnabled(enabled)
        }
    }

    fun setTtsAutoPlay(autoPlay: Boolean) {
        scope.launch {
            settingsRepo.setTtsAutoPlay(autoPlay)
        }
    }

    fun setTtsSpeechRate(rate: Float) {
        scope.launch {
            settingsRepo.setTtsSpeechRate(rate)
        }
    }

    fun setQuizAutoAdvanceSeconds(seconds: Int) {
        scope.launch {
            settingsRepo.setQuizAutoAdvanceSeconds(seconds)
        }
    }

    fun setDefaultQuizLevel(level: com.manidigit.yadin.domain.model.QuizLevel) {
        scope.launch {
            settingsRepo.setDefaultQuizLevel(level)
        }
    }

    fun setDefaultReviewMode(mode: com.manidigit.yadin.domain.model.ReviewMode) {
        scope.launch {
            settingsRepo.setDefaultReviewMode(mode)
        }
    }

    fun setReviewAlgorithm(algorithm: com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm) {
        scope.launch {
            settingsRepo.setReviewAlgorithm(algorithm)
        }
    }

    fun requestReviewAlgorithmChange(target: com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm) {
        val sub = subscriptionUiState.value
        val current = reviewAlgorithm.value
        if (target == com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm.FSRS && !sub.canActivateFsrs && current != com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm.FSRS) {
            return
        }
        if (current == com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm.FSRS && target != com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm.FSRS && !sub.isFullAccess) {
            _pendingLeaveFsrsAlgorithm.value = target
            return
        }
        setReviewAlgorithm(target)
    }

    fun confirmLeaveFsrs() {
        val target = _pendingLeaveFsrsAlgorithm.value ?: return
        _pendingLeaveFsrsAlgorithm.value = null
        setReviewAlgorithm(target)
    }

    fun dismissLeaveFsrs() {
        _pendingLeaveFsrsAlgorithm.value = null
    }

    fun refreshSubscription(onFinished: ((Boolean) -> Unit)? = null) {
        subscriptionCoordinator?.refreshSubscriptionManual(onFinished)
    }

    fun setFsrsDesiredRetention(retention: Double) {
        scope.launch {
            settingsRepo.setFsrsDesiredRetention(retention)
        }
    }

    // --- متدهای مدیریت پشتیبان‌گیری ---
    fun updateBackupOptions(options: BackupOptions) {
        _backupOptions.value = options
    }

    fun setFullBackup(enabled: Boolean) {
        _backupOptions.value = if (enabled) {
            BackupOptions(
                fullBackup = true,
                includeVocabulary = true,
                includeCategories = true,
                includeDifficulty = true,
                includeStreakAndProgress = true,
                includeReviewStats = true,
                includeProcessHistory = true,
                includeSettings = true
            )
        } else {
            _backupOptions.value.copy(fullBackup = false)
        }
    }

    fun toggleBackupOption(key: String, value: Boolean) {
        val cur = _backupOptions.value
        val updated = when (key) {
            "vocabulary" -> cur.copy(includeVocabulary = value)
            "categories" -> cur.copy(includeCategories = value)
            "difficulty" -> cur.copy(includeDifficulty = value)
            "streak" -> cur.copy(includeStreakAndProgress = value)
            "reviewStats" -> cur.copy(includeReviewStats = value)
            "process" -> cur.copy(includeProcessHistory = value)
            "settings" -> cur.copy(includeSettings = value)
            else -> cur
        }
        val isAll = updated.includeVocabulary && updated.includeCategories &&
                updated.includeDifficulty && updated.includeStreakAndProgress &&
                updated.includeReviewStats && updated.includeProcessHistory &&
                updated.includeSettings
        _backupOptions.value = updated.copy(fullBackup = isAll)
    }

    /**
     * ذخیره خروجی پشتیبان سفارشی در مسیر انتخابی سیستم فایل (SAF Uri).
     */
    fun exportCustomBackupToUri(
        format: BackupExportFormat,
        uri: Uri,
        options: BackupOptions = _backupOptions.value
    ) {
        val context = getApplication<Application>()
        scope.launch {
            _isBackupProcessing.value = true
            _isBackupError.value = false
            _backupProgress.value = 0f
            val isExcel = (format != BackupExportFormat.JSON)
            _backupProgressMessage.value = if (isExcel) {
                context.getString(R.string.backup_generating_excel)
            } else {
                context.getString(R.string.backup_creating_backup)
            }
            try {
                withContext(Dispatchers.IO) {
                    context.contentResolver.openOutputStream(uri)?.use { outputStream ->
                        backupRepo.writeBackupByFormat(format, options, outputStream) { p, msg ->
                            _backupProgress.value = p
                            _backupProgressMessage.value = msg
                        }
                    }
                }
                _backupLastResult.value = if (isExcel) {
                    context.getString(R.string.backup_excel_saved_path)
                } else {
                    context.getString(R.string.backup_saved_path)
                }
                _isBackupError.value = false
            } catch (e: Exception) {
                _backupLastResult.value = context.getString(R.string.backup_save_error, e.message ?: "")
                _isBackupError.value = true
            } finally {
                _isBackupProcessing.value = false
            }
        }
    }

    /**
     * ذخیره فایل خروجی پشتیبان در حافظه محلی برنامه.
     */
    fun exportCustomBackup(
        format: BackupExportFormat,
        options: BackupOptions = _backupOptions.value
    ) {
        val context = getApplication<Application>()
        scope.launch {
            _isBackupProcessing.value = true
            _isBackupError.value = false
            _backupProgress.value = 0f
            val isExcel = (format != BackupExportFormat.JSON)
            _backupProgressMessage.value = if (isExcel) {
                context.getString(R.string.backup_generating_excel)
            } else {
                context.getString(R.string.backup_creating_backup)
            }
            try {
                val ext = if (isExcel) "csv" else "json"
                val prefix = when (format) {
                    BackupExportFormat.JSON -> if (options.fullBackup) "yadin-full-backup" else "yadin-custom-backup"
                    BackupExportFormat.EXCEL_CSV_VOCABULARY -> "yadin-vocabulary"
                    BackupExportFormat.EXCEL_CSV_PROGRESS -> "yadin-progress-report"
                    BackupExportFormat.EXCEL_CSV_COMPLETE -> "yadin-master-export"
                }
                val fileName = "$prefix-${System.currentTimeMillis()}.$ext"
                val file = withContext(Dispatchers.IO) {
                    val backupsDir = File(context.filesDir, "backups")
                    if (!backupsDir.exists()) backupsDir.mkdirs()
                    val targetFile = File(backupsDir, fileName)
                    targetFile.outputStream().use { os ->
                        backupRepo.writeBackupByFormat(format, options, os) { p, msg ->
                            _backupProgress.value = p
                            _backupProgressMessage.value = msg
                        }
                    }
                    targetFile
                }
                _backupLastResult.value = context.getString(R.string.backup_file_saved_fmt, file.name)
                _isBackupError.value = false
            } catch (e: Exception) {
                _backupLastResult.value = context.getString(R.string.backup_export_error, e.message ?: "")
                _isBackupError.value = true
            } finally {
                _isBackupProcessing.value = false
                loadInternalBackups()
            }
        }
    }

    /**
     * تهیه نسخه پشتیبان بر اساس نوع عمومی در Uri مشخص‌شده.
     */
    fun exportBackupToUri(type: BackupType, uri: Uri) {
        val context = getApplication<Application>()
        scope.launch {
            _isBackupProcessing.value = true
            _isBackupError.value = false
            _backupProgress.value = 0f
            val isExcel = (type == BackupType.VOCABULARY_EXCEL || type == BackupType.PROGRESS_EXCEL)
            _backupProgressMessage.value = if (isExcel) {
                context.getString(R.string.backup_generating_excel)
            } else {
                context.getString(R.string.backup_creating_backup)
            }
            try {
                val opt = when (type) {
                    BackupType.VOCABULARY -> BackupOptions(fullBackup = false, includeVocabulary = true, includeCategories = true, includeDifficulty = false, includeStreakAndProgress = false, includeReviewStats = false, includeProcessHistory = false, includeSettings = false)
                    BackupType.PROGRESS -> BackupOptions(fullBackup = false, includeVocabulary = false, includeCategories = false, includeDifficulty = true, includeStreakAndProgress = true, includeReviewStats = true, includeProcessHistory = true, includeSettings = true)
                    else -> BackupOptions(fullBackup = true)
                }
                val fmt = when (type) {
                    BackupType.VOCABULARY_EXCEL -> BackupExportFormat.EXCEL_CSV_VOCABULARY
                    BackupType.PROGRESS_EXCEL -> BackupExportFormat.EXCEL_CSV_PROGRESS
                    else -> BackupExportFormat.JSON
                }
                withContext(Dispatchers.IO) {
                    context.contentResolver.openOutputStream(uri)?.use { outputStream ->
                        backupRepo.writeBackupByFormat(fmt, opt, outputStream) { p, msg ->
                            _backupProgress.value = p
                            _backupProgressMessage.value = msg
                        }
                    }
                }
                _backupLastResult.value = if (isExcel) {
                    context.getString(R.string.backup_excel_saved_path)
                } else {
                    context.getString(R.string.backup_saved_path)
                }
                _isBackupError.value = false
            } catch (e: Exception) {
                _backupLastResult.value = context.getString(R.string.backup_save_error, e.message ?: "")
                _isBackupError.value = true
            } finally {
                _isBackupProcessing.value = false
            }
        }
    }

    /**
     * ذخیره فایل پشتیبان بر اساس نوع عمومی در حافظه برنامه.
     */
    fun exportBackup(type: BackupType) {
        val context = getApplication<Application>()
        scope.launch {
            _isBackupProcessing.value = true
            _isBackupError.value = false
            _backupProgress.value = 0f
            val isExcel = (type == BackupType.VOCABULARY_EXCEL || type == BackupType.PROGRESS_EXCEL)
            _backupProgressMessage.value = if (isExcel) {
                context.getString(R.string.backup_generating_excel)
            } else {
                context.getString(R.string.backup_creating_backup)
            }
            try {
                val opt = when (type) {
                    BackupType.VOCABULARY -> BackupOptions(fullBackup = false, includeVocabulary = true, includeCategories = true, includeDifficulty = false, includeStreakAndProgress = false, includeReviewStats = false, includeProcessHistory = false, includeSettings = false)
                    BackupType.PROGRESS -> BackupOptions(fullBackup = false, includeVocabulary = false, includeCategories = false, includeDifficulty = true, includeStreakAndProgress = true, includeReviewStats = true, includeProcessHistory = true, includeSettings = true)
                    else -> BackupOptions(fullBackup = true)
                }
                val fmt = when (type) {
                    BackupType.VOCABULARY_EXCEL -> BackupExportFormat.EXCEL_CSV_VOCABULARY
                    BackupType.PROGRESS_EXCEL -> BackupExportFormat.EXCEL_CSV_PROGRESS
                    else -> BackupExportFormat.JSON
                }
                val ext = if (isExcel) "csv" else "json"
                val fileName = "yadin-${type.name.lowercase()}-${System.currentTimeMillis()}.$ext"
                val file = withContext(Dispatchers.IO) {
                    val backupsDir = File(context.filesDir, "backups")
                    if (!backupsDir.exists()) backupsDir.mkdirs()
                    val targetFile = File(backupsDir, fileName)
                    targetFile.outputStream().use { os ->
                        backupRepo.writeBackupByFormat(fmt, opt, os) { p, msg ->
                            _backupProgress.value = p
                            _backupProgressMessage.value = msg
                        }
                    }
                    targetFile
                }
                _backupLastResult.value = context.getString(R.string.backup_file_saved_fmt, file.name)
                _isBackupError.value = false
            } catch (e: Exception) {
                _backupLastResult.value = context.getString(R.string.backup_export_error, e.message ?: "")
                _isBackupError.value = true
            } finally {
                _isBackupProcessing.value = false
                loadInternalBackups()
            }
        }
    }

    /**
     * بازیابی نسخه پشتیبان از رشته JSON.
     *
     * @param jsonString محتوای متنی فایل پشتیبان
     * @param isReplace جایگزینی کامل یا ادغام هوشمند
     * @param onRestoreCompleted کالبک اعلام موفقیت جهت بارگذاری مجدد کتابخانه
     */
    fun restoreBackup(
        jsonString: String,
        isReplace: Boolean,
        onRestoreCompleted: (() -> Unit)? = null
    ) {
        val context = getApplication<Application>()
        scope.launch {
            _isBackupProcessing.value = true
            _isBackupError.value = false
            _backupProgress.value = 0f
            _backupProgressMessage.value = context.getString(R.string.backup_validating_restoring)
            val result = backupRepo.restoreFromJson(jsonString, isReplace) { p, msg ->
                _backupProgress.value = p
                _backupProgressMessage.value = msg
            }
            if (result.isSuccess) {
                _backupLastResult.value = result.getOrNull() ?: context.getString(R.string.backup_action_success)
                _isBackupError.value = false
                onRestoreCompleted?.invoke()
            } else {
                _backupLastResult.value = context.getString(R.string.backup_restore_error_fmt, result.exceptionOrNull()?.message ?: "")
                _isBackupError.value = true
            }
            _isBackupProcessing.value = false
        }
    }

    // ==========================================
    // به‌روزرسانی آنلاین دیتابیس کلمات از سرور زنده یادین
    // ==========================================

    fun refreshInstalledSeedInfo() {
        val importer = seedImporter ?: return
        scope.launch {
            try {
                val (version, revision) = importer.getInstalledSeedInfo()
                _installedSeedVersion.value = version
                _installedSeedRevision.value = revision
            } catch (_: Exception) {
            }
        }
    }

    fun checkForSeedUpdate() {
        val repo = remoteSeedUpdateRepo ?: return
        val importer = seedImporter ?: return
        val currentState = _seedUpdateState.value
        if (currentState is SeedUpdateState.Checking ||
            currentState is SeedUpdateState.Downloading ||
            currentState is SeedUpdateState.Applying
        ) {
            return
        }
        val context = getApplication<Application>()
        scope.launch {
            _seedUpdateState.value = SeedUpdateState.Checking
            try {
                val (localVersion, localRevision) = importer.getInstalledSeedInfo()
                _installedSeedVersion.value = localVersion
                _installedSeedRevision.value = localRevision

                val result = repo.checkForUpdate(localRevision)
                result.fold(
                    onSuccess = { manifest ->
                        if (manifest != null) {
                            _seedUpdateState.value = SeedUpdateState.Available(manifest)
                        } else {
                            _seedUpdateState.value = SeedUpdateState.UpToDate(localVersion, localRevision)
                        }
                    },
                    onFailure = { error ->
                        _seedUpdateState.value = SeedUpdateState.Error(mapSeedUpdateError(context, error))
                    }
                )
            } catch (e: Exception) {
                _seedUpdateState.value = SeedUpdateState.Error(mapSeedUpdateError(context, e))
            }
        }
    }

    fun applyAvailableSeedUpdate(onUpdateCompleted: (() -> Unit)? = null) {
        val repo = remoteSeedUpdateRepo ?: return
        val available = _seedUpdateState.value as? SeedUpdateState.Available ?: return
        val manifest = available.manifest
        val context = getApplication<Application>()

        scope.launch {
            _seedUpdateState.value = SeedUpdateState.Downloading(
                progress = 0.02f,
                message = context.getString(R.string.seed_update_downloading)
            )
            try {
                val result = repo.downloadAndApplyUpdate(
                    manifest = manifest,
                    localRevision = _installedSeedRevision.value,
                    onDownloading = { p, msg ->
                        _seedUpdateState.value = SeedUpdateState.Downloading(p, msg)
                    },
                    onApplying = { p, msg ->
                        _seedUpdateState.value = SeedUpdateState.Applying(p, msg)
                    }
                )
                result.fold(
                    onSuccess = { syncedCount ->
                        _installedSeedVersion.value = manifest.seedVersion
                        _installedSeedRevision.value = manifest.seedRevision
                        _seedUpdateState.value = SeedUpdateState.Success(
                            newVersion = manifest.seedVersion,
                            newRevision = manifest.seedRevision,
                            conceptCount = syncedCount
                        )
                        loadInternalBackups()
                        onUpdateCompleted?.invoke()
                    },
                    onFailure = { error ->
                        _seedUpdateState.value = SeedUpdateState.Error(mapSeedUpdateError(context, error))
                    }
                )
            } catch (e: Exception) {
                _seedUpdateState.value = SeedUpdateState.Error(mapSeedUpdateError(context, e))
            }
        }
    }

    fun dismissSeedUpdateState() {
        val current = _seedUpdateState.value
        if (current !is SeedUpdateState.Downloading && current !is SeedUpdateState.Applying) {
            _seedUpdateState.value = SeedUpdateState.Idle
        }
    }

    private fun mapSeedUpdateError(context: Context, error: Throwable): String {
        return when (error) {
            is UnknownHostException, is SocketTimeoutException ->
                context.getString(R.string.seed_update_err_offline)
            is SecurityException ->
                error.message ?: context.getString(R.string.seed_update_err_checksum)
            else ->
                context.getString(R.string.seed_update_err_network_fmt, error.message ?: "Unknown")
        }
    }

    // ==========================================
    // حساب کاربری و همگام‌سازی ابری دوطرفه
    // ==========================================

    fun loadCloudAuthConfig() {
        val api = cloudApiClient ?: return
        scope.launch {
            runCatching { api.fetchAuthConfig() }
                .onSuccess { cfg ->
                    _googleClientId.value = if (cfg.googleEnabled) cfg.googleClientId else null
                }
        }
    }

    suspend fun resolveGoogleClientIdForSignIn(): Result<String?> {
        val cached = _googleClientId.value?.takeIf { it.isNotBlank() }
        if (cached != null) {
            return Result.success(cached)
        }
        val api = cloudApiClient ?: return Result.success(null)
        return runCatching {
            val cfg = api.fetchAuthConfig()
            val resolved = if (cfg.googleEnabled) cfg.googleClientId else null
            _googleClientId.value = resolved
            resolved
        }
    }

    fun loginToCloud(
        identifier: String,
        password: String,
        onSyncDataChanged: (() -> Unit)? = null
    ) {
        val api = cloudApiClient ?: return
        authenticateAndSync(onSyncDataChanged) {
            api.login(identifier, password)
        }
    }

    fun loginToCloudWithGoogle(
        idToken: String,
        onSyncDataChanged: (() -> Unit)? = null
    ) {
        val api = cloudApiClient ?: return
        authenticateAndSync(onSyncDataChanged) {
            api.loginWithGoogle(idToken)
        }
    }

    fun reportCloudAuthError(message: String) {
        val current = _cloudSyncState.value
        if (current !is CloudSyncState.Authenticating && current !is CloudSyncState.Syncing) {
            _cloudSyncState.value = CloudSyncState.Error(message = message)
        }
    }

    private fun authenticateAndSync(
        onSyncDataChanged: (() -> Unit)?,
        authenticate: suspend () -> Unit
    ) {
        val syncManager = cloudSyncManager
        val current = _cloudSyncState.value
        if (current is CloudSyncState.Authenticating || current is CloudSyncState.Syncing) return

        val context = getApplication<Application>()
        scope.launch {
            _cloudSyncState.value = CloudSyncState.Authenticating
            try {
                authenticate()
                if (syncManager != null) {
                    _cloudSyncState.value = CloudSyncState.Syncing()
                    val syncResult = syncManager.syncNow()
                    syncResult.fold(
                        onSuccess = { summary ->
                            _cloudSyncState.value = CloudSyncState.Success(
                                pushedCount = summary.pushedCount,
                                pulledCount = summary.pulledCount,
                                syncedAtIso = summary.syncedAtIso,
                                remainingPendingCount = summary.remainingPendingCount
                            )
                            onSyncDataChanged?.invoke()
                        },
                        onFailure = { err ->
                            _cloudSyncState.value = CloudSyncState.Error(
                                message = mapCloudSyncError(context, err),
                                isAuthExpired = (err as? CloudApiException)?.httpStatus == 401
                            )
                        }
                    )
                } else {
                    _cloudSyncState.value = CloudSyncState.Success(0, 0)
                    onSyncDataChanged?.invoke()
                }
            } catch (e: Exception) {
                _cloudSyncState.value = CloudSyncState.Error(
                    message = mapCloudSyncError(context, e),
                    isAuthExpired = (e as? CloudApiException)?.httpStatus == 401
                )
            }
        }
    }

    fun syncCloudNow(onSyncDataChanged: (() -> Unit)? = null) {
        val syncManager = cloudSyncManager ?: return
        if (cloudAuthStore?.currentSession == null) return
        val current = _cloudSyncState.value
        if (current is CloudSyncState.Authenticating || current is CloudSyncState.Syncing) return

        val context = getApplication<Application>()
        scope.launch {
            _cloudSyncState.value = CloudSyncState.Syncing()
            val result = syncManager.syncNow(forceFullProgressEnqueue = false)
            result.fold(
                onSuccess = { summary ->
                    _cloudSyncState.value = CloudSyncState.Success(
                        pushedCount = summary.pushedCount,
                        pulledCount = summary.pulledCount,
                        syncedAtIso = summary.syncedAtIso,
                        remainingPendingCount = summary.remainingPendingCount
                    )
                    onSyncDataChanged?.invoke()
                },
                onFailure = { err ->
                    _cloudSyncState.value = CloudSyncState.Error(
                        message = mapCloudSyncError(context, err),
                        isAuthExpired = (err as? CloudApiException)?.httpStatus == 401
                    )
                }
            )
        }
    }

    /**
     * همگام‌سازی بی‌صدا در پس‌زمینه (بدون نمایش خطای آفلاین به کاربر).
     */
    fun syncCloudSilently(onSyncDataChanged: (() -> Unit)? = null) {
        val syncManager = cloudSyncManager ?: return
        if (cloudAuthStore?.currentSession == null) return
        val current = _cloudSyncState.value
        if (current is CloudSyncState.Authenticating || current is CloudSyncState.Syncing) return

        scope.launch {
            val result = syncManager.syncNow(forceFullProgressEnqueue = false)
            result.onSuccess {
                onSyncDataChanged?.invoke()
            }
        }
    }

    fun syncCloudAfterRestore(onSyncDataChanged: (() -> Unit)? = null) {
        val syncManager = cloudSyncManager ?: return
        if (cloudAuthStore?.currentSession == null) return
        val current = _cloudSyncState.value
        if (current is CloudSyncState.Authenticating || current is CloudSyncState.Syncing) return

        scope.launch {
            val result = syncManager.syncNow(forceFullProgressEnqueue = true)
            result.onSuccess {
                onSyncDataChanged?.invoke()
            }
        }
    }

    fun logoutFromCloud() {
        val api = cloudApiClient ?: return
        scope.launch {
            cloudSyncManager?.onLogout()
            api.logout()
            runCatching {
                CredentialManager.create(getApplication()).clearCredentialState(ClearCredentialStateRequest())
            }
            _cloudSyncState.value = CloudSyncState.Idle
        }
    }

    fun dismissCloudSyncState() {
        val current = _cloudSyncState.value
        if (current !is CloudSyncState.Authenticating && current !is CloudSyncState.Syncing) {
            _cloudSyncState.value = CloudSyncState.Idle
        }
    }

    private fun mapCloudSyncError(context: Context, error: Throwable): String {
        return when (error) {
            is UnknownHostException, is SocketTimeoutException, is SocketException, is IOException ->
                context.getString(R.string.cloud_sync_err_offline)
            is CloudApiException -> when {
                error.errorCode.equals("INVALID_CREDENTIALS", ignoreCase = true) ->
                    context.getString(R.string.cloud_sync_err_invalid_credentials)
                error.errorCode.equals("ACCOUNT_DISABLED", ignoreCase = true) ->
                    context.getString(R.string.cloud_sync_err_account_disabled)
                error.errorCode.equals("GOOGLE_ACCOUNT_CONFLICT", ignoreCase = true) ->
                    context.getString(R.string.cloud_google_err_conflict)
                error.errorCode.equals("INVALID_GOOGLE_TOKEN", ignoreCase = true) ->
                    context.getString(R.string.cloud_google_err_invalid_token)
                error.errorCode.equals("GOOGLE_AUTH_DISABLED", ignoreCase = true) ||
                    error.errorCode.equals("MIGRATION_REQUIRED", ignoreCase = true) ->
                    context.getString(R.string.cloud_google_err_disabled)
                error.httpStatus == 401 ->
                    context.getString(R.string.cloud_sync_err_session_expired)
                error.httpStatus == 429 ->
                    context.getString(R.string.cloud_sync_err_rate_limited)
                else ->
                    context.getString(R.string.cloud_sync_err_generic_fmt, error.message.ifBlank { error.errorCode })
            }
            else ->
                context.getString(R.string.cloud_sync_err_generic_fmt, error.message ?: "Unknown")
        }
    }

    // ==========================================
    // به‌روزرسانی خودکار نسخه اندروید (Self-Hosted OTA)
    // ==========================================

    fun checkForAppUpdate(silent: Boolean = false) {
        val repo = remoteAppUpdateRepo ?: return
        val current = _appUpdateState.value
        if (current is AppUpdateState.Downloading || current is AppUpdateState.Verifying) {
            if (!silent) _showAppUpdateSheet.value = true
            return
        }
        if (current is AppUpdateState.Checking) return

        val context = getApplication<Application>()
        scope.launch {
            if (!silent) {
                _appUpdateState.value = AppUpdateState.Checking
            }
            val result = repo.checkForUpdate(BuildConfig.VERSION_CODE)
            result.fold(
                onSuccess = { info ->
                    if (info == null) {
                        if (!silent) {
                            _appUpdateState.value = AppUpdateState.UpToDate(
                                currentVersionName = BuildConfig.VERSION_NAME,
                                currentVersionCode = BuildConfig.VERSION_CODE
                            )
                        }
                    } else {
                        val cachedApk = repo.getCachedApkIfValid(info)
                        val isMandatory = AppVersionParser.isMandatoryUpdate(info, BuildConfig.VERSION_CODE)
                        _appUpdateState.value = if (cachedApk != null) {
                            AppUpdateState.ReadyToInstall(info, cachedApk)
                        } else {
                            AppUpdateState.Available(info, isMandatory)
                        }
                        if (!silent || isMandatory || !repo.hasDismissedVersion(info.versionCode)) {
                            _showAppUpdateSheet.value = true
                        }
                    }
                },
                onFailure = { error ->
                    if (!silent) {
                        _appUpdateState.value = AppUpdateState.Error(mapAppUpdateError(context, error))
                    }
                }
            )
        }
    }

    fun openAppUpdateSheet() {
        when (val current = _appUpdateState.value) {
            is AppUpdateState.Available,
            is AppUpdateState.Downloading,
            is AppUpdateState.Verifying,
            is AppUpdateState.ReadyToInstall,
            is AppUpdateState.PermissionRequired -> {
                _showAppUpdateSheet.value = true
            }
            is AppUpdateState.Error -> {
                if (current.info != null) {
                    _showAppUpdateSheet.value = true
                } else {
                    checkForAppUpdate(silent = false)
                }
            }
            else -> checkForAppUpdate(silent = false)
        }
    }

    fun dismissAppUpdateSheet() {
        val current = _appUpdateState.value
        val info = when (current) {
            is AppUpdateState.Available -> current.info
            is AppUpdateState.Downloading -> current.info
            is AppUpdateState.Verifying -> current.info
            is AppUpdateState.ReadyToInstall -> current.info
            is AppUpdateState.PermissionRequired -> current.info
            is AppUpdateState.Error -> current.info
            else -> null
        }
        val isMandatory = info != null && AppVersionParser.isMandatoryUpdate(info, BuildConfig.VERSION_CODE)
        if (isMandatory) return
        if (info != null && current is AppUpdateState.Available) {
            remoteAppUpdateRepo?.markVersionDismissed(info.versionCode)
        }
        _showAppUpdateSheet.value = false
    }

    fun startOrInstallAppUpdate(onLaunchIntent: (Intent) -> Unit) {
        val repo = remoteAppUpdateRepo ?: return
        val context = getApplication<Application>()
        val current = _appUpdateState.value

        if (current is AppUpdateState.ReadyToInstall && current.apkFile.exists()) {
            if (repo.canInstallApk()) {
                onLaunchIntent(repo.buildInstallApkIntent(current.apkFile))
            } else {
                _appUpdateState.value = AppUpdateState.PermissionRequired(current.info, current.apkFile)
            }
            return
        }

        if (current is AppUpdateState.PermissionRequired) {
            if (current.apkFile.exists() && repo.canInstallApk()) {
                _appUpdateState.value = AppUpdateState.ReadyToInstall(current.info, current.apkFile)
                onLaunchIntent(repo.buildInstallApkIntent(current.apkFile))
            } else if (current.apkFile.exists()) {
                onLaunchIntent(repo.buildUnknownSourcesSettingsIntent())
            } else {
                _appUpdateState.value = AppUpdateState.Available(
                    current.info,
                    AppVersionParser.isMandatoryUpdate(current.info, BuildConfig.VERSION_CODE)
                )
            }
            return
        }

        val targetInfo = when (current) {
            is AppUpdateState.Available -> current.info
            is AppUpdateState.ReadyToInstall -> current.info
            is AppUpdateState.Error -> current.info
            else -> null
        } ?: return

        if (appDownloadJob?.isActive == true) return
        _showAppUpdateSheet.value = true

        appDownloadJob = scope.launch {
            _appUpdateState.value = AppUpdateState.Downloading(
                info = targetInfo,
                progress = 0f,
                downloadedBytes = 0L,
                totalBytes = targetInfo.sizeBytes
            )
            val result = repo.downloadAndVerifyApk(
                info = targetInfo,
                isCancelled = { !isActive },
                onProgress = { progress, downloaded, total ->
                    _appUpdateState.value = AppUpdateState.Downloading(
                        info = targetInfo,
                        progress = progress,
                        downloadedBytes = downloaded,
                        totalBytes = total
                    )
                },
                onVerifying = {
                    _appUpdateState.value = AppUpdateState.Verifying(targetInfo)
                }
            )
            result.fold(
                onSuccess = { apkFile ->
                    if (repo.canInstallApk()) {
                        _appUpdateState.value = AppUpdateState.ReadyToInstall(targetInfo, apkFile)
                        onLaunchIntent(repo.buildInstallApkIntent(apkFile))
                    } else {
                        _appUpdateState.value = AppUpdateState.PermissionRequired(targetInfo, apkFile)
                    }
                },
                onFailure = { error ->
                    if (error is CancellationException || error is InterruptedException) {
                        _appUpdateState.value = AppUpdateState.Available(
                            targetInfo,
                            AppVersionParser.isMandatoryUpdate(targetInfo, BuildConfig.VERSION_CODE)
                        )
                    } else {
                        _appUpdateState.value = AppUpdateState.Error(
                            message = mapAppUpdateError(context, error),
                            info = targetInfo
                        )
                    }
                }
            )
        }
    }

    fun cancelAppDownload() {
        val current = _appUpdateState.value
        appDownloadJob?.cancel()
        appDownloadJob = null
        if (current is AppUpdateState.Downloading) {
            _appUpdateState.value = AppUpdateState.Available(
                info = current.info,
                isMandatoryEffective = AppVersionParser.isMandatoryUpdate(current.info, BuildConfig.VERSION_CODE)
            )
        }
    }

    fun openUnknownSourcesSettings(onLaunchIntent: (Intent) -> Unit) {
        val repo = remoteAppUpdateRepo ?: return
        onLaunchIntent(repo.buildUnknownSourcesSettingsIntent())
    }

    fun onAppResumed(onLaunchIntent: (Intent) -> Unit) {
        val repo = remoteAppUpdateRepo ?: return
        val current = _appUpdateState.value
        if (current is AppUpdateState.PermissionRequired && current.apkFile.exists() && repo.canInstallApk()) {
            _appUpdateState.value = AppUpdateState.ReadyToInstall(current.info, current.apkFile)
            onLaunchIntent(repo.buildInstallApkIntent(current.apkFile))
        }
    }

    private fun mapAppUpdateError(context: Context, error: Throwable): String {
        return when (error) {
            is UnknownHostException, is SocketTimeoutException, is ConnectException ->
                context.getString(R.string.app_update_err_offline)
            is SecurityException ->
                context.getString(R.string.app_update_err_security)
            else ->
                context.getString(R.string.app_update_err_generic_fmt, error.message ?: "Unknown")
        }
    }
}
