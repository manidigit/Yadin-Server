package com.manidigit.yadin.data.repository

import android.content.Context
import com.manidigit.yadin.R
import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.dao.SettingsDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

class BackupRepository(
    private val context: Context,
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val settingsDao: SettingsDao,
    private val achievementDao: AchievementDao
) {

    private val csvExporter by lazy {
        BackupCsvExporter(
            context = context,
            conceptDao = conceptDao,
            learningDao = learningDao,
            reviewSessionDao = reviewSessionDao,
            settingsDao = settingsDao,
            achievementDao = achievementDao,
            tr = ::tr,
            formatStageName = ::formatStageName,
            formatDiffName = ::formatDiffName
        )
    }

    private val isEn: Boolean
        get() = java.util.Locale.getDefault().language.startsWith("en", ignoreCase = true)

    private fun tr(fa: String, en: String): String = if (isEn) en else fa

    private val jsonExporter by lazy {
        BackupJsonExporter(
            database = database,
            conceptDao = conceptDao,
            learningDao = learningDao,
            reviewSessionDao = reviewSessionDao,
            settingsDao = settingsDao,
            achievementDao = achievementDao,
            tr = ::tr,
            context = context
        )
    }

    private val fileStorage by lazy {
        BackupFileStorage(
            context = context,
            writeFullBackupJson = { writer ->
                jsonExporter.writeBackupJsonWithOptions(writer, BackupOptions(fullBackup = true))
            },
            maxSafetyBackups = MAX_SAFETY_BACKUPS
        )
    }

    private val jsonRestorer by lazy {
        BackupJsonRestorer(
            database = database,
            conceptDao = conceptDao,
            learningDao = learningDao,
            reviewSessionDao = reviewSessionDao,
            settingsDao = settingsDao,
            achievementDao = achievementDao,
            createSafetyBackup = { createSafetyBackup() },
            tr = ::tr,
            context = context
        )
    }

    suspend fun createBackupJson(
        type: BackupType = BackupType.FULL,
        onProgress: (Float, String) -> Unit
    ): String = withContext(Dispatchers.IO) {
        val options = when (type) {
            BackupType.VOCABULARY -> BackupOptions(
                fullBackup = false,
                includeVocabulary = true,
                includeCategories = true,
                includeDifficulty = false,
                includeStreakAndProgress = false,
                includeReviewStats = false,
                includeProcessHistory = false,
                includeSettings = false,
                includeFocusWords = false
            )
            BackupType.PROGRESS -> BackupOptions(
                fullBackup = false,
                includeVocabulary = false,
                includeCategories = false,
                includeDifficulty = true,
                includeStreakAndProgress = true,
                includeReviewStats = true,
                includeProcessHistory = true,
                includeSettings = true,
                includeFocusWords = true
            )
            else -> BackupOptions(fullBackup = true)
        }
        createBackupJsonWithOptions(options, onProgress)
    }

    suspend fun writeBackupJsonWithOptions(
        writer: java.io.Writer,
        options: BackupOptions,
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ) = jsonExporter.writeBackupJsonWithOptions(writer, options, onProgress)

    suspend fun createBackupJsonWithOptions(
        options: BackupOptions,
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ): String = jsonExporter.createBackupJsonWithOptions(options, onProgress)

    suspend fun createBackupString(
        type: BackupType = BackupType.FULL,
        onProgress: (Float, String) -> Unit
    ): String = withContext(Dispatchers.IO) {
        when (type) {
            BackupType.VOCABULARY_EXCEL -> createVocabularyExcelCsv(onProgress = onProgress)
            BackupType.PROGRESS_EXCEL -> createProgressExcelCsv(onProgress = onProgress)
            else -> createBackupJson(type, onProgress)
        }
    }

    suspend fun createBackupByFormat(
        format: BackupExportFormat,
        options: BackupOptions,
        onProgress: (Float, String) -> Unit
    ): String = withContext(Dispatchers.IO) {
        when (format) {
            BackupExportFormat.JSON -> createBackupJsonWithOptions(options, onProgress)
            BackupExportFormat.EXCEL_CSV_VOCABULARY -> createVocabularyExcelCsv(options, onProgress)
            BackupExportFormat.EXCEL_CSV_PROGRESS -> createProgressExcelCsv(onProgress)
            BackupExportFormat.EXCEL_CSV_COMPLETE -> createCompleteExcelCsv(options, onProgress)
        }
    }

    suspend fun writeVocabularyExcelCsv(
        writer: java.io.Writer,
        options: BackupOptions = BackupOptions(),
        writeBom: Boolean = true,
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ) = csvExporter.writeVocabularyExcelCsv(writer, options, writeBom, onProgress)

    suspend fun createVocabularyExcelCsv(
        options: BackupOptions = BackupOptions(),
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ): String = csvExporter.createVocabularyExcelCsv(options, onProgress)

    suspend fun writeBackupByFormat(
        format: BackupExportFormat,
        options: BackupOptions,
        outputStream: java.io.OutputStream,
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ) = withContext(Dispatchers.IO) {
        val writer = java.io.BufferedWriter(java.io.OutputStreamWriter(outputStream, Charsets.UTF_8))
        when (format) {
            BackupExportFormat.JSON -> writeBackupJsonWithOptions(writer, options, onProgress)
            BackupExportFormat.EXCEL_CSV_VOCABULARY -> csvExporter.writeVocabularyExcelCsv(writer, options, writeBom = true, onProgress = onProgress)
            BackupExportFormat.EXCEL_CSV_PROGRESS -> csvExporter.writeProgressExcelCsv(writer, writeBom = true, onProgress = onProgress)
            BackupExportFormat.EXCEL_CSV_COMPLETE -> csvExporter.writeCompleteExcelCsv(writer, options, onProgress = onProgress)
        }
        writer.flush()
    }

    suspend fun writeCompleteExcelCsv(
        writer: java.io.Writer,
        options: BackupOptions = BackupOptions(),
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ) = csvExporter.writeCompleteExcelCsv(writer, options, onProgress)

    suspend fun createCompleteExcelCsv(
        options: BackupOptions = BackupOptions(),
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ): String = csvExporter.createCompleteExcelCsv(options, onProgress)

    suspend fun writeProgressExcelCsv(
        writer: java.io.Writer,
        writeBom: Boolean = true,
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ) = csvExporter.writeProgressExcelCsv(writer, writeBom, onProgress)

    suspend fun createProgressExcelCsv(
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ): String = csvExporter.createProgressExcelCsv(onProgress)

    private fun escapeCsv(value: String): String = BackupCsvExporter.escapeCsv(value)

    companion object {
        const val MAX_SAFETY_BACKUPS = 3
        const val CURRENT_SUPPORTED_SCHEMA_VERSION = 3
    }

    suspend fun saveBackupToFile(jsonString: String, filename: String): File =
        fileStorage.saveBackupToFile(jsonString, filename)

    suspend fun createSafetyBackup(): File = fileStorage.createSafetyBackup()

    suspend fun getSafetyBackups(): List<File> = fileStorage.getSafetyBackups()

    suspend fun getInternalBackups(): List<File> = fileStorage.getInternalBackups()

    /**
     * بازیابی بانک اطلاعاتی از رشته JSON بر اساس الگوریتم ۶.۱۴ سند مشخصات و رفع نواقص ISS-17.
     */
    suspend fun restoreFromJson(
        jsonString: String,
        isReplace: Boolean = false,
        onProgress: (Float, String) -> Unit
    ): Result<String> = jsonRestorer.restoreFromJson(
        jsonString = jsonString,
        isReplace = isReplace,
        maxSupportedSchemaVersion = CURRENT_SUPPORTED_SCHEMA_VERSION,
        onProgress = onProgress
    )

    private fun formatStageName(stage: Stage): String {
        return when (stage) {
            Stage.DAILY -> context.getString(R.string.stage_daily)
            Stage.WEEKLY -> context.getString(R.string.stage_weekly)
            Stage.MONTHLY -> context.getString(R.string.stage_monthly)
            Stage.LEARNED -> context.getString(R.string.stage_learned)
        }
    }

    private fun formatDiffName(diff: VocabularyDifficulty): String {
        return when (diff) {
            VocabularyDifficulty.EASY -> context.getString(R.string.difficulty_easy)
            VocabularyDifficulty.MEDIUM -> context.getString(R.string.difficulty_medium)
            VocabularyDifficulty.HARD -> context.getString(R.string.difficulty_hard)
            VocabularyDifficulty.VERY_HARD -> context.getString(R.string.difficulty_very_hard)
        }
    }
}
