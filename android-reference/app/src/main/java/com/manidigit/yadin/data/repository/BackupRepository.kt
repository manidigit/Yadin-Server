package com.manidigit.yadin.data.repository

import android.content.Context
import androidx.room.withTransaction
import com.manidigit.yadin.R
import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.dao.SettingsDao
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ConceptRelationEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
import com.manidigit.yadin.domain.algorithm.PriorityPilot
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SessionItemState
import com.manidigit.yadin.domain.model.SessionStatus
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

enum class BackupType {
    VOCABULARY,
    PROGRESS,
    FULL,
    VOCABULARY_EXCEL,
    PROGRESS_EXCEL,
    CUSTOM
}

data class BackupOptions(
    val fullBackup: Boolean = true,
    val includeVocabulary: Boolean = true,
    val includeCategories: Boolean = true,
    val includeDifficulty: Boolean = true,
    val includeStreakAndProgress: Boolean = true,
    val includeReviewStats: Boolean = true,
    val includeProcessHistory: Boolean = true,
    val includeSettings: Boolean = true
)

enum class BackupExportFormat {
    JSON,
    EXCEL_CSV_VOCABULARY,
    EXCEL_CSV_PROGRESS,
    EXCEL_CSV_COMPLETE
}

/**
 * تشخیص هوشمند نوع خروجی اکسل (CSV) بر اساس تیک‌های انتخاب‌شده توسط کاربر در BackupOptions.
 */
fun BackupOptions.resolveExcelExportFormat(): BackupExportFormat {
    val hasVocab = includeVocabulary
    val hasProgress = includeStreakAndProgress || includeProcessHistory
    val hasSettings = includeSettings
    return when {
        hasVocab && !hasProgress && !hasSettings -> BackupExportFormat.EXCEL_CSV_VOCABULARY
        !hasVocab && hasProgress && !hasSettings -> BackupExportFormat.EXCEL_CSV_PROGRESS
        else -> BackupExportFormat.EXCEL_CSV_COMPLETE
    }
}

/**
 * ساختار نگاشت شناسه‌ها (RestoreContext) برای اتصال یکپارچه کلمات و پیشرفت.
 *
 * طبق الگوریتم ۶.۱۴ سند مشخصات یادین، در حالت ادغام (MERGE):
 * هنگامی که یک مفهوم در فایل پشتیبان با یک مفهوم محلی تطبیق داده می‌شود، شناسه نسخه محلی
 * جایگزین می‌گردد. تمام بخش‌های بازیابی پیشرفت (learning_states، difficulty_states، review_history)
 * شناسه‌ها را صرفاً از طریق RestoreContext بازخوانی می‌کنند تا هیچ رکوردی به شناسه نامعتبر متصل نشود.
 */
class RestoreContext {
    private val conceptIdMap = mutableMapOf<String, String>() // backupConceptId -> localConceptId

    /** بازنگاشت شناسه پشتیبان به شناسه معادل محلی */
    fun remapConceptId(backupId: String): String = conceptIdMap[backupId] ?: backupId

    /** ثبت نگاشت شناسه نسخه پشتیبان به شناسه نسخه محلی */
    fun registerMapping(backupId: String, localId: String) {
        conceptIdMap[backupId] = localId
    }

    /** بررسی وجود نگاشت صریح برای شناسه مورد نظر */
    fun hasMapping(backupId: String): Boolean = conceptIdMap.containsKey(backupId)

    /** تعداد نگاشت‌های ثبت‌شده */
    val mappingCount: Int get() = conceptIdMap.size

    /** استخراج کپی تمامی نگاشت‌ها جهت ارزیابی و تست */
    fun getAllMappings(): Map<String, String> = conceptIdMap.toMap()
}

class BackupRepository(
    private val context: Context,
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val settingsDao: SettingsDao,
    private val achievementDao: AchievementDao
) {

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
                includeSettings = false
            )
            BackupType.PROGRESS -> BackupOptions(
                fullBackup = false,
                includeVocabulary = false,
                includeCategories = false,
                includeDifficulty = true,
                includeStreakAndProgress = true,
                includeReviewStats = true,
                includeProcessHistory = true,
                includeSettings = true
            )
            else -> BackupOptions(fullBackup = true)
        }
        createBackupJsonWithOptions(options, onProgress)
    }

    private val isEn: Boolean
        get() = java.util.Locale.getDefault().language.startsWith("en", ignoreCase = true)

    private fun tr(fa: String, en: String): String = if (isEn) en else fa

    suspend fun writeBackupJsonWithOptions(
        writer: java.io.Writer,
        options: BackupOptions,
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ) = withContext(Dispatchers.IO) {
        onProgress(0.1f, tr("در حال آماده‌سازی داده‌های پشتیبان...", "Preparing backup data..."))

        val jsonWriter = JsonStreamWriter(writer)
        jsonWriter.beginObject()
        jsonWriter.name("format").value("yadin-backup")
        jsonWriter.name("schemaVersion").value(CURRENT_SUPPORTED_SCHEMA_VERSION.toLong())
        val utcFormat = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
            timeZone = java.util.TimeZone.getTimeZone("UTC")
        }
        jsonWriter.name("exportedAt").value(utcFormat.format(Date()))
        jsonWriter.name("backupType").value(if (options.fullBackup) "FULL" else "CUSTOM")

        jsonWriter.name("options").beginObject()
        jsonWriter.name("includeVocabulary").value(options.includeVocabulary)
        jsonWriter.name("includeCategories").value(options.includeCategories)
        jsonWriter.name("includeDifficulty").value(options.includeDifficulty)
        jsonWriter.name("includeStreakAndProgress").value(options.includeStreakAndProgress)
        jsonWriter.name("includeReviewStats").value(options.includeReviewStats)
        jsonWriter.name("includeProcessHistory").value(options.includeProcessHistory)
        jsonWriter.name("includeSettings").value(options.includeSettings)
        jsonWriter.endObject()

        jsonWriter.name("data").beginObject()

        if (options.includeCategories || options.includeVocabulary) {
            onProgress(0.2f, tr("استخراج دسته‌بندی‌ها...", "Exporting categories..."))
            val categories = conceptDao.getAllCategories()
            jsonWriter.name("categories").beginArray()
            categories.forEach { cat ->
                jsonWriter.beginObject()
                jsonWriter.name("id").value(cat.id)
                jsonWriter.name("name").value(cat.name)
                jsonWriter.name("sortOrder").value(cat.sortOrder.toLong())
                jsonWriter.name("isDefault").value(cat.isDefault)
                jsonWriter.endObject()
            }
            jsonWriter.endArray()
        }

        if (options.includeReviewStats || options.includeDifficulty || options.includeStreakAndProgress) {
            val userCardStates = database.userCardStateDao().getAllActiveStates()
            jsonWriter.name("userCardStates").beginArray()
            userCardStates.forEach { ucs ->
                jsonWriter.beginObject()
                jsonWriter.name("id").value(ucs.id)
                jsonWriter.name("conceptId").value(ucs.conceptId)
                jsonWriter.name("direction").value(ucs.direction.name)
                jsonWriter.name("targetLanguage").value(ucs.targetLanguage)
                jsonWriter.name("stage").value(ucs.stage.name)
                jsonWriter.name("nextReviewDay").value(ucs.nextReviewDay)
                jsonWriter.name("lastReviewedDay").value(ucs.lastReviewedDay)
                jsonWriter.name("sm2Repetitions").value(ucs.sm2Repetitions.toLong())
                jsonWriter.name("sm2EasinessFactor").value(ucs.sm2EasinessFactor)
                jsonWriter.name("sm2IntervalDays").value(ucs.sm2IntervalDays.toLong())
                jsonWriter.name("fsrsStability").value(ucs.fsrsStability)
                jsonWriter.name("fsrsDifficulty").value(ucs.fsrsDifficulty)
                jsonWriter.name("fsrsReps").value(ucs.fsrsReps.toLong())
                jsonWriter.name("fsrsLapses").value(ucs.fsrsLapses.toLong())
                jsonWriter.name("fsrsState").value(ucs.fsrsState.toLong())
                jsonWriter.name("difficulty").value(ucs.difficulty.name)
                jsonWriter.name("difficultyConsecutiveCorrect").value(ucs.difficultyConsecutiveCorrect.toLong())
                jsonWriter.name("difficultyConsecutiveWrong").value(ucs.difficultyConsecutiveWrong.toLong())
                jsonWriter.name("hasReachedVeryHard").value(ucs.hasReachedVeryHard)
                jsonWriter.name("totalReviews").value(ucs.totalReviews.toLong())
                jsonWriter.name("totalCorrect").value(ucs.totalCorrect.toLong())
                jsonWriter.name("lapses").value(ucs.lapses.toLong())
                jsonWriter.name("lastAttemptAt").value(ucs.lastAttemptAt)
                jsonWriter.name("lastDeviceId").value(ucs.lastDeviceId)
                jsonWriter.name("rev").value(ucs.rev)
                jsonWriter.name("clientUpdatedAt").value(ucs.clientUpdatedAt)
                jsonWriter.name("createdAt").value(ucs.createdAt)
                jsonWriter.name("updatedAt").value(ucs.updatedAt)
                jsonWriter.endObject()
            }
            jsonWriter.endArray()
        }

        if (options.includeVocabulary) {
            onProgress(0.35f, tr("استخراج کلمات و ترجمه‌ها...", "Exporting words and translations..."))
            val allConcepts = conceptDao.getAllConcepts()
            val allContentsByConcept = conceptDao.getAllContents().groupBy { it.conceptId }
            val allFaConcepts = conceptDao.getConceptsByLanguage("fa")
            val allTranslations = database.translationDao().getAllActiveTranslations()
            
            jsonWriter.name("concepts").beginArray()
            allConcepts.forEach { c ->
                jsonWriter.beginObject()
                jsonWriter.name("id").value(c.id)
                jsonWriter.name("languageCode").value(c.languageCode)
                jsonWriter.name("fullText").value(c.fullText)
                jsonWriter.name("entryType").value(c.entryType.name)
                jsonWriter.name("categoryId").value(c.categoryId)
                jsonWriter.name("active").value(c.active)
                jsonWriter.name("grammarRole").value(c.grammarRole?.name)
                jsonWriter.name("isNegative").value(c.isNegative)
                jsonWriter.name("scope").value(c.scope)
                if (c.priorityStage != null) {
                    jsonWriter.name("priorityStage").value(c.priorityStage)
                } else {
                    jsonWriter.name("priorityStage").nullValue()
                }
                jsonWriter.name("createdAt").value(c.createdAt)
                jsonWriter.name("updatedAt").value(c.updatedAt)
                jsonWriter.endObject()
            }
            jsonWriter.endArray()

            jsonWriter.name("contents").beginArray()
            allConcepts.forEach { c ->
                val contents = allContentsByConcept[c.id] ?: emptyList()
                contents.forEach { ct ->
                    jsonWriter.beginObject()
                    jsonWriter.name("id").value(ct.id)
                    jsonWriter.name("conceptId").value(ct.conceptId)
                    jsonWriter.name("languageCode").value(ct.languageCode)
                    jsonWriter.name("text").value(ct.text)
                    jsonWriter.name("canonicalKey").value(ct.canonicalKey)
                    jsonWriter.name("note").value(ct.note)
                    jsonWriter.name("translationIndex").value(ct.translationIndex.toLong())
                    jsonWriter.endObject()
                }
            }
            jsonWriter.endArray()

            val conceptCategories = conceptDao.getAllConceptCategories()
            jsonWriter.name("conceptCategories").beginArray()
            conceptCategories.forEach { cc ->
                jsonWriter.beginObject()
                jsonWriter.name("conceptId").value(cc.conceptId)
                jsonWriter.name("categoryId").value(cc.categoryId)
                jsonWriter.endObject()
            }
            jsonWriter.endArray()

            val conceptRelations = database.conceptRelationDao().getAllRelations()
            jsonWriter.name("conceptRelations").beginArray()
            conceptRelations.forEach { rel ->
                jsonWriter.beginObject()
                jsonWriter.name("id").value(rel.id)
                jsonWriter.name("sourceConceptId").value(rel.sourceConceptId)
                jsonWriter.name("targetConceptId").value(rel.targetConceptId)
                jsonWriter.name("relationType").value(rel.relationType.name)
                jsonWriter.name("isBidirectional").value(rel.isBidirectional)
                jsonWriter.name("confidence").value(rel.confidence)
                jsonWriter.name("source").value(rel.source)
                jsonWriter.name("note").value(rel.note)
                jsonWriter.name("createdAt").value(rel.createdAt)
                jsonWriter.name("updatedAt").value(rel.updatedAt)
                jsonWriter.endObject()
            }
            jsonWriter.endArray()

            jsonWriter.name("persianConcepts").beginArray()
            allFaConcepts.forEach { fa ->
                jsonWriter.beginObject()
                jsonWriter.name("id").value(fa.id)
                jsonWriter.name("languageCode").value(fa.languageCode)
                jsonWriter.name("fullText").value(fa.fullText)
                jsonWriter.name("entryType").value(fa.entryType.name)
                jsonWriter.name("categoryId").value(fa.categoryId)
                jsonWriter.name("active").value(fa.active)
                jsonWriter.name("grammarRole").value(fa.grammarRole?.name)
                jsonWriter.name("isNegative").value(fa.isNegative)
                jsonWriter.name("scope").value(fa.scope)
                if (fa.priorityStage != null) {
                    jsonWriter.name("priorityStage").value(fa.priorityStage)
                } else {
                    jsonWriter.name("priorityStage").nullValue()
                }
                jsonWriter.name("createdAt").value(fa.createdAt)
                jsonWriter.name("updatedAt").value(fa.updatedAt)
                jsonWriter.endObject()
            }
            jsonWriter.endArray()

            jsonWriter.name("translations").beginArray()
            allTranslations.forEach { tr ->
                jsonWriter.beginObject()
                jsonWriter.name("id").value(tr.id)
                jsonWriter.name("esId").value(tr.esId)
                jsonWriter.name("faId").value(tr.faId)
                jsonWriter.name("esOrder").value(tr.esOrder.toLong())
                jsonWriter.name("faOrder").value(tr.faOrder.toLong())
                jsonWriter.name("note").value(tr.note)
                jsonWriter.name("example").value(tr.example)
                jsonWriter.name("source").value(tr.source)
                jsonWriter.name("scope").value(tr.scope)
                jsonWriter.name("createdAt").value(tr.createdAt)
                jsonWriter.name("updatedAt").value(tr.updatedAt)
                if (tr.deletedAt != null) {
                    jsonWriter.name("deletedAt").value(tr.deletedAt)
                } else {
                    jsonWriter.name("deletedAt").nullValue()
                }
                jsonWriter.endObject()
            }
            jsonWriter.endArray()
        }

        if (options.includeReviewStats) {
            onProgress(0.5f, tr("استخراج مراحل جعبه لایتنر...", "Exporting Leitner stages..."))
            val learningStates = learningDao.getAllLearningStates()
            jsonWriter.name("learningStates").beginArray()
            learningStates.forEach { ls ->
                jsonWriter.beginObject()
                jsonWriter.name("id").value(ls.id)
                jsonWriter.name("conceptId").value(ls.conceptId)
                jsonWriter.name("direction").value(ls.direction.name)
                jsonWriter.name("stage").value(ls.stage.name)
                jsonWriter.name("nextReviewDay").value(ls.nextReviewDay)
                jsonWriter.name("lastReviewedDay").value(ls.lastReviewedDay)
                jsonWriter.name("updatedAt").value(ls.updatedAt)
                jsonWriter.name("sm2Repetitions").value(ls.sm2Repetitions.toLong())
                jsonWriter.name("sm2EasinessFactor").value(ls.sm2EasinessFactor)
                jsonWriter.name("sm2IntervalDays").value(ls.sm2IntervalDays.toLong())
                jsonWriter.name("fsrsStability").value(ls.fsrsStability)
                jsonWriter.name("fsrsDifficulty").value(ls.fsrsDifficulty)
                jsonWriter.name("fsrsReps").value(ls.fsrsReps.toLong())
                jsonWriter.name("fsrsLapses").value(ls.fsrsLapses.toLong())
                jsonWriter.name("fsrsState").value(ls.fsrsState.toLong())
                jsonWriter.endObject()
            }
            jsonWriter.endArray()
        }

        if (options.includeDifficulty) {
            onProgress(0.6f, tr("استخراج وضعیت درجه سختی کلمات...", "Exporting word difficulty states..."))
            val diffStates = learningDao.getAllDifficultyStates()
            jsonWriter.name("difficultyStates").beginArray()
            diffStates.forEach { ds ->
                jsonWriter.beginObject()
                jsonWriter.name("id").value(ds.id)
                jsonWriter.name("conceptId").value(ds.conceptId)
                jsonWriter.name("direction").value(ds.direction.name)
                jsonWriter.name("current").value(ds.current.name)
                jsonWriter.name("consecutiveCorrect").value(ds.consecutiveCorrect.toLong())
                jsonWriter.name("consecutiveWrong").value(ds.consecutiveWrong.toLong())
                jsonWriter.name("hasReachedVeryHard").value(ds.hasReachedVeryHard)
                jsonWriter.name("updatedAt").value(ds.updatedAt)
                jsonWriter.endObject()
            }
            jsonWriter.endArray()
        }

        if (options.includeProcessHistory) {
            onProgress(0.75f, tr("استخراج تاریخچه جلسات و آزمون‌ها...", "Exporting session and quiz history..."))
            val history = reviewSessionDao.getAllHistory()
            jsonWriter.name("reviewHistory").beginArray()
            history.forEach { h ->
                jsonWriter.beginObject()
                jsonWriter.name("id").value(h.id)
                jsonWriter.name("sessionId").value(h.sessionId)
                jsonWriter.name("reviewAttemptId").value(h.reviewAttemptId)
                jsonWriter.name("conceptId").value(h.conceptId)
                jsonWriter.name("direction").value(h.direction.name)
                jsonWriter.name("reviewedAt").value(h.reviewedAt)
                jsonWriter.name("reviewedDay").value(h.reviewedDay)
                jsonWriter.name("isCorrect").value(h.isCorrect)
                jsonWriter.name("reviewType").value(h.reviewType.name)
                jsonWriter.name("mode").value(h.mode.name)
                jsonWriter.name("stageBefore").value(h.stageBefore.name)
                jsonWriter.name("quizLevel").value(h.quizLevel?.name)
                if (h.optionsJson != null) {
                    jsonWriter.name("optionsJson").value(h.optionsJson)
                }
                if (h.selectedIndex != null) {
                    jsonWriter.name("selectedIndex").value(h.selectedIndex.toLong())
                }
                if (h.correctIndex != null) {
                    jsonWriter.name("correctIndex").value(h.correctIndex.toLong())
                }
                if (!h.quotaDay.isNullOrBlank()) {
                    jsonWriter.name("quotaDay").value(h.quotaDay)
                }
                if (!h.entitlementTier.isNullOrBlank()) {
                    jsonWriter.name("entitlementTier").value(h.entitlementTier)
                }
                jsonWriter.endObject()
            }
            jsonWriter.endArray()

            val sessions = reviewSessionDao.getAllSessions()
            jsonWriter.name("reviewSessions").beginArray()
            sessions.forEach { s ->
                jsonWriter.beginObject()
                jsonWriter.name("id").value(s.id)
                jsonWriter.name("startedAt").value(s.startedAt)
                jsonWriter.name("endedAt").value(s.endedAt)
                jsonWriter.name("reviewType").value(s.reviewType.name)
                jsonWriter.name("mode").value(s.mode.name)
                jsonWriter.name("direction").value(s.direction.name)
                jsonWriter.name("quizLevel").value(s.quizLevel?.name)
                jsonWriter.name("status").value(s.status.name)
                jsonWriter.name("currentPosition").value(s.currentPosition.toLong())
                jsonWriter.name("totalItems").value(s.totalItems.toLong())
                jsonWriter.endObject()
            }
            jsonWriter.endArray()

            val sessionItems = reviewSessionDao.getAllSessionItems()
            jsonWriter.name("reviewSessionItems").beginArray()
            sessionItems.forEach { si ->
                jsonWriter.beginObject()
                jsonWriter.name("id").value(si.id)
                jsonWriter.name("sessionId").value(si.sessionId)
                jsonWriter.name("conceptId").value(si.conceptId)
                jsonWriter.name("direction").value(si.direction.name)
                jsonWriter.name("position").value(si.position.toLong())
                jsonWriter.name("state").value(si.state.name)
                jsonWriter.endObject()
            }
            jsonWriter.endArray()
        }

        if (options.includeStreakAndProgress) {
            onProgress(0.85f, tr("استخراج نشان‌ها و دستاوردها...", "Exporting badges and achievements..."))
            val achievements = achievementDao.getAllAchievements()
            jsonWriter.name("achievements").beginArray()
            achievements.forEach { a ->
                jsonWriter.beginObject()
                jsonWriter.name("id").value(a.id)
                jsonWriter.name("unlockedAt").value(a.unlockedAt)
                jsonWriter.name("progress").value(a.progress.toLong())
                jsonWriter.endObject()
            }
            jsonWriter.endArray()
        }

        if (options.includeVocabulary || options.includeStreakAndProgress) {
            val focusConcepts = database.focusConceptDao().getAllFocusConcepts()
            jsonWriter.name("focusConcepts").beginArray()
            focusConcepts.forEach { fc ->
                jsonWriter.beginObject()
                jsonWriter.name("conceptId").value(fc.conceptId)
                jsonWriter.name("isFocused").value(fc.isFocused)
                jsonWriter.name("priority").value(fc.priority.toLong())
                jsonWriter.name("note").value(fc.note)
                jsonWriter.name("createdAt").value(fc.createdAt)
                jsonWriter.name("updatedAt").value(fc.updatedAt)
                jsonWriter.endObject()
            }
            jsonWriter.endArray()
        }

        if (options.includeSettings) {
            onProgress(0.9f, tr("استخراج تنظیمات برنامه...", "Exporting app settings..."))
            val settings = settingsDao.getAllSettings()
            jsonWriter.name("settings").beginArray()
            settings.forEach { s ->
                jsonWriter.beginObject()
                jsonWriter.name("key").value(s.key)
                jsonWriter.name("value").value(s.value)
                jsonWriter.endObject()
            }
            jsonWriter.endArray()
        }

        jsonWriter.endObject() // data
        jsonWriter.endObject() // root
        jsonWriter.flush()
        onProgress(1.0f, tr("تهیه پشتیبان با موفقیت انجام شد", "Backup completed successfully"))
    }

    suspend fun createBackupJsonWithOptions(
        options: BackupOptions,
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ): String = withContext(Dispatchers.IO) {
        val stringWriter = java.io.StringWriter()
        writeBackupJsonWithOptions(stringWriter, options, onProgress)
        stringWriter.toString()
    }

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
    ) = withContext(Dispatchers.IO) {
        onProgress(0.1f, tr("در حال بارگذاری کلمات و دسته‌بندی‌ها...", "Loading words and categories..."))
        val categories = conceptDao.getAllCategories().associateBy { it.id }
        val allConcepts = conceptDao.getAllConcepts().filter { it.active }
        val allContentsByConcept = conceptDao.getAllContents().groupBy { it.conceptId }
        val learningMap = learningDao.getAllLearningStates().associateBy { it.conceptId to it.direction }
        val diffMap = learningDao.getAllDifficultyStates().associateBy { it.conceptId to it.direction }

        onProgress(0.5f, tr("در حال ساخت سطرهای اکسل...", "Building Excel rows..."))
        // Prepend UTF-8 BOM so Microsoft Excel seamlessly opens Persian & Spanish characters without corruption
        if (writeBom) {
            writer.write("\uFEFF")
        }

        // Dynamic Header based on options
        val headers = mutableListOf<String>()
        headers.add(context.getString(R.string.csv_col_row))
        headers.add(context.getString(R.string.csv_col_source_word))
        headers.add(context.getString(R.string.csv_col_target_translations))
        if (options.includeCategories) headers.add(context.getString(R.string.csv_col_category))
        if (options.includeReviewStats) {
            headers.add(context.getString(R.string.csv_col_stage_normal))
            headers.add(context.getString(R.string.csv_col_stage_reverse))
        }
        if (options.includeDifficulty) {
            headers.add(context.getString(R.string.csv_col_diff_normal))
            headers.add(context.getString(R.string.csv_col_diff_reverse))
        }
        headers.add(context.getString(R.string.csv_col_notes))
        headers.add(context.getString(R.string.csv_col_concept_id))

        writer.write(headers.joinToString(",") { escapeCsv(it) } + "\n")

        val defaultCategoryLabel = context.getString(R.string.csv_default_category)
        val readyToLearnLabel = context.getString(R.string.csv_stage_ready)
        val defaultDiffLabel = formatDiffName(VocabularyDifficulty.EASY)

        allConcepts.forEachIndexed { index, concept ->
            val contents = allContentsByConcept[concept.id] ?: emptyList()
            val esText = contents.firstOrNull { it.languageCode == "es" }?.text ?: ""
            val faTranslations = contents.filter { it.languageCode == "fa" }.map { it.text }.joinToString(" ، ")
            val catName = categories[concept.categoryId]?.name ?: defaultCategoryLabel
            
            val stageNormal = learningMap[concept.id to CardDirection.NORMAL]?.stage?.let { formatStageName(it) } ?: readyToLearnLabel
            val stageReverse = learningMap[concept.id to CardDirection.REVERSE]?.stage?.let { formatStageName(it) } ?: readyToLearnLabel
            
            val diffNormal = diffMap[concept.id to CardDirection.NORMAL]?.current?.let { formatDiffName(it) } ?: defaultDiffLabel
            val diffReverse = diffMap[concept.id to CardDirection.REVERSE]?.current?.let { formatDiffName(it) } ?: defaultDiffLabel
            
            val note = contents.firstOrNull { it.languageCode == "es" }?.note ?: ""

            val row = mutableListOf<String>()
            row.add((index + 1).toString())
            row.add(esText)
            row.add(faTranslations)
            if (options.includeCategories) row.add(catName)
            if (options.includeReviewStats) {
                row.add(stageNormal)
                row.add(stageReverse)
            }
            if (options.includeDifficulty) {
                row.add(diffNormal)
                row.add(diffReverse)
            }
            row.add(note)
            row.add(concept.id)

            writer.write(row.joinToString(",") { escapeCsv(it) } + "\n")
        }

        writer.flush()
        onProgress(1f, context.getString(R.string.backup_action_success))
    }

    suspend fun createVocabularyExcelCsv(
        options: BackupOptions = BackupOptions(),
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ): String = withContext(Dispatchers.IO) {
        val sw = java.io.StringWriter()
        writeVocabularyExcelCsv(sw, options, writeBom = true, onProgress = onProgress)
        sw.toString()
    }

    suspend fun writeBackupByFormat(
        format: BackupExportFormat,
        options: BackupOptions,
        outputStream: java.io.OutputStream,
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ) = withContext(Dispatchers.IO) {
        val writer = java.io.BufferedWriter(java.io.OutputStreamWriter(outputStream, Charsets.UTF_8))
        when (format) {
            BackupExportFormat.JSON -> writeBackupJsonWithOptions(writer, options, onProgress)
            BackupExportFormat.EXCEL_CSV_VOCABULARY -> writeVocabularyExcelCsv(writer, options, writeBom = true, onProgress = onProgress)
            BackupExportFormat.EXCEL_CSV_PROGRESS -> writeProgressExcelCsv(writer, writeBom = true, onProgress = onProgress)
            BackupExportFormat.EXCEL_CSV_COMPLETE -> writeCompleteExcelCsv(writer, options, onProgress = onProgress)
        }
        writer.flush()
    }

    suspend fun writeCompleteExcelCsv(
        writer: java.io.Writer,
        options: BackupOptions = BackupOptions(),
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ) = withContext(Dispatchers.IO) {
        onProgress(0.1f, tr("در حال آماده‌سازی خروجی جامع اکسل...", "Preparing complete Excel export..."))
        writer.write("\uFEFF") // UTF-8 BOM

        writer.write(escapeCsv("=========================================") + "\n")
        writer.write(escapeCsv(context.getString(R.string.csv_master_export_title)) + "\n")
        writer.write(escapeCsv(context.getString(R.string.csv_export_date_fmt, SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(Date()))) + "\n")
        writer.write(escapeCsv("=========================================") + "\n\n")

        if (options.includeVocabulary) {
            onProgress(0.3f, context.getString(R.string.backup_generating_excel))
            writer.write(escapeCsv(context.getString(R.string.csv_section_vocabulary)) + "\n")
            writeVocabularyExcelCsv(writer, options, writeBom = false) { _, _ -> }
            writer.write("\n\n")
        }

        if (options.includeStreakAndProgress || options.includeProcessHistory) {
            onProgress(0.6f, context.getString(R.string.backup_generating_excel))
            writeProgressExcelCsv(writer, writeBom = false) { _, _ -> }
            writer.write("\n\n")
        }

        if (options.includeSettings) {
            onProgress(0.85f, context.getString(R.string.backup_generating_excel))
            writer.write(escapeCsv(context.getString(R.string.csv_section_settings_achievements)) + "\n")
            writer.write(listOf(context.getString(R.string.csv_col_setting_key), context.getString(R.string.csv_col_setting_value)).joinToString(",") { escapeCsv(it) } + "\n")
            val settings = settingsDao.getAllSettings()
            settings.forEach { s ->
                writer.write(listOf(s.key, s.value).joinToString(",") { escapeCsv(it) } + "\n")
            }
            writer.write("\n")
            
            writer.write(listOf(context.getString(R.string.csv_col_ach_id), context.getString(R.string.csv_col_ach_progress), context.getString(R.string.csv_col_ach_unlocked_at)).joinToString(",") { escapeCsv(it) } + "\n")
            val achs = achievementDao.getAllAchievements()
            achs.forEach { a ->
                writer.write(listOf(a.id, a.progress.toString(), a.unlockedAt?.toString() ?: "-").joinToString(",") { escapeCsv(it) } + "\n")
            }
            writer.write("\n")
        }

        writer.flush()
        onProgress(1.0f, context.getString(R.string.backup_action_success))
    }

    suspend fun createCompleteExcelCsv(
        options: BackupOptions = BackupOptions(),
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ): String = withContext(Dispatchers.IO) {
        val sw = java.io.StringWriter()
        writeCompleteExcelCsv(sw, options, onProgress)
        sw.toString()
    }

    suspend fun writeProgressExcelCsv(
        writer: java.io.Writer,
        writeBom: Boolean = true,
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ) = withContext(Dispatchers.IO) {
        onProgress(0.1f, context.getString(R.string.backup_generating_excel))
        val today = ClockAndDayMath.todayDayString()
        val distinctDays = reviewSessionDao.getDistinctReviewedDays()
        val streak = ClockAndDayMath.calculateStreakDays(distinctDays, today)
        val dailyStats = reviewSessionDao.getRecentDailyStats(365)
        val allHistory = reviewSessionDao.getAllHistory()
        val allSessions = reviewSessionDao.getAllSessions()
        val learningStates = learningDao.getAllLearningStates()
        val difficultyStates = learningDao.getAllDifficultyStates()

        val totalReviews = allHistory.size
        val correctReviews = allHistory.count { it.isCorrect }
        val wrongReviews = totalReviews - correctReviews
        val accuracyPct = if (totalReviews > 0) String.format(Locale.US, "%.1f", (correctReviews.toDouble() / totalReviews) * 100) else "0.0"

        val normalLearned = learningStates.count { it.direction == CardDirection.NORMAL && it.stage == Stage.LEARNED }
        val reverseLearned = learningStates.count { it.direction == CardDirection.REVERSE && it.stage == Stage.LEARNED }
        val normalMonthly = learningStates.count { it.direction == CardDirection.NORMAL && it.stage == Stage.MONTHLY }
        val reverseMonthly = learningStates.count { it.direction == CardDirection.REVERSE && it.stage == Stage.MONTHLY }
        val normalWeekly = learningStates.count { it.direction == CardDirection.NORMAL && it.stage == Stage.WEEKLY }
        val reverseWeekly = learningStates.count { it.direction == CardDirection.REVERSE && it.stage == Stage.WEEKLY }
        val normalDaily = learningStates.count { it.direction == CardDirection.NORMAL && it.stage == Stage.DAILY }
        val reverseDaily = learningStates.count { it.direction == CardDirection.REVERSE && it.stage == Stage.DAILY }

        val normalEasy = difficultyStates.count { it.direction == CardDirection.NORMAL && it.current == VocabularyDifficulty.EASY }
        val reverseEasy = difficultyStates.count { it.direction == CardDirection.REVERSE && it.current == VocabularyDifficulty.EASY }
        val normalMedium = difficultyStates.count { it.direction == CardDirection.NORMAL && it.current == VocabularyDifficulty.MEDIUM }
        val reverseMedium = difficultyStates.count { it.direction == CardDirection.REVERSE && it.current == VocabularyDifficulty.MEDIUM }
        val normalHard = difficultyStates.count { it.direction == CardDirection.NORMAL && it.current == VocabularyDifficulty.HARD }
        val reverseHard = difficultyStates.count { it.direction == CardDirection.REVERSE && it.current == VocabularyDifficulty.HARD }
        val normalVeryHard = difficultyStates.count { it.direction == CardDirection.NORMAL && it.current == VocabularyDifficulty.VERY_HARD }
        val reverseVeryHard = difficultyStates.count { it.direction == CardDirection.REVERSE && it.current == VocabularyDifficulty.VERY_HARD }

        val contentsMap = conceptDao.getAllContents().groupBy { it.conceptId }

        onProgress(0.5f, context.getString(R.string.backup_generating_excel))
        if (writeBom) {
            writer.write("\uFEFF") // UTF-8 BOM
        }

        // SECTION 1: خلاصه شاخص‌ها و رگبار متوالی
        writer.write(escapeCsv(context.getString(R.string.csv_section_progress_title)) + "\n")
        writer.write(listOf(context.getString(R.string.csv_col_metric), context.getString(R.string.csv_col_value), context.getString(R.string.csv_col_desc)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_streak), context.getString(R.string.csv_val_days_fmt, streak), context.getString(R.string.csv_desc_streak)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_total_reviews), context.getString(R.string.csv_val_times_fmt, totalReviews), context.getString(R.string.csv_desc_total_reviews)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_correct_reviews), context.getString(R.string.csv_val_times_fmt, correctReviews), context.getString(R.string.csv_desc_correct_reviews)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_wrong_reviews), context.getString(R.string.csv_val_times_fmt, wrongReviews), context.getString(R.string.csv_desc_wrong_reviews)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_accuracy), "$accuracyPct%", context.getString(R.string.csv_desc_accuracy)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_sessions), context.getString(R.string.csv_val_sessions_fmt, allSessions.size), context.getString(R.string.csv_desc_sessions)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_learned_normal), context.getString(R.string.csv_val_words_fmt, normalLearned), context.getString(R.string.csv_desc_stage_4)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_learned_reverse), context.getString(R.string.csv_val_words_fmt, reverseLearned), context.getString(R.string.csv_desc_stage_4)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_monthly), context.getString(R.string.csv_val_words_pair_fmt, normalMonthly, reverseMonthly), context.getString(R.string.csv_desc_monthly)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_weekly), context.getString(R.string.csv_val_words_pair_fmt, normalWeekly, reverseWeekly), context.getString(R.string.csv_desc_weekly)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_daily), context.getString(R.string.csv_val_words_pair_fmt, normalDaily, reverseDaily), context.getString(R.string.csv_desc_daily)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_diff_easy), context.getString(R.string.csv_val_words_pair_fmt, normalEasy, reverseEasy), "EASY").joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_diff_medium), context.getString(R.string.csv_val_words_pair_fmt, normalMedium, reverseMedium), "MEDIUM").joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_diff_hard), context.getString(R.string.csv_val_words_pair_fmt, normalHard, reverseHard), "HARD").joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_diff_very_hard), context.getString(R.string.csv_val_words_pair_fmt, normalVeryHard, reverseVeryHard), "VERY_HARD").joinToString(",") { escapeCsv(it) } + "\n")
        writer.write("\n")

        // SECTION 2: آمار حجم مرور تمرین‌های روزانه
        writer.write(escapeCsv(context.getString(R.string.csv_section_daily_volume)) + "\n")
        writer.write(listOf(
            context.getString(R.string.csv_col_row),
            context.getString(R.string.csv_col_date),
            context.getString(R.string.csv_col_weekday),
            context.getString(R.string.csv_col_review_volume),
            context.getString(R.string.csv_col_correct),
            context.getString(R.string.csv_col_wrong),
            context.getString(R.string.csv_col_daily_accuracy)
        ).joinToString(",") { escapeCsv(it) } + "\n")
        dailyStats.forEachIndexed { idx, dayStat ->
            val dayOfWeek = try {
                val d = java.time.LocalDate.parse(dayStat.reviewedDay)
                d.dayOfWeek.getDisplayName(java.time.format.TextStyle.FULL, Locale.getDefault())
            } catch (_: Exception) { "" }
            val wrongCount = dayStat.totalCount - dayStat.correctCount
            val dayPct = if (dayStat.totalCount > 0) String.format(Locale.US, "%.1f", (dayStat.correctCount.toDouble() / dayStat.totalCount) * 100) else "0.0"
            writer.write(listOf(
                (idx + 1).toString(),
                dayStat.reviewedDay,
                dayOfWeek,
                dayStat.totalCount.toString(),
                dayStat.correctCount.toString(),
                wrongCount.toString(),
                "$dayPct%"
            ).joinToString(",") { escapeCsv(it) } + "\n")
        }
        writer.write("\n")

        // SECTION 3: تاریخچه آخرین تمرین‌ها (Recent Item History - last 200 items)
        writer.write(escapeCsv(context.getString(R.string.csv_section_recent_history)) + "\n")
        writer.write(listOf(
            context.getString(R.string.csv_col_row),
            context.getString(R.string.csv_col_datetime),
            context.getString(R.string.csv_col_word_es),
            context.getString(R.string.csv_col_direction),
            context.getString(R.string.csv_col_mode),
            context.getString(R.string.csv_col_result),
            context.getString(R.string.csv_col_stage_before)
        ).joinToString(",") { escapeCsv(it) } + "\n")
        allHistory.takeLast(200).reversed().forEachIndexed { idx, h ->
            val wordText = contentsMap[h.conceptId]?.firstOrNull { it.languageCode == "es" }?.text ?: ""
            val dirText = if (h.direction == CardDirection.NORMAL) context.getString(R.string.csv_dir_normal) else context.getString(R.string.csv_dir_reverse)
            val modeText = if (h.mode == ReviewMode.QUIZ) context.getString(R.string.csv_mode_quiz) else context.getString(R.string.csv_mode_flashcard)
            val resultText = if (h.isCorrect) context.getString(R.string.csv_res_correct) else context.getString(R.string.csv_res_wrong)
            val stageText = formatStageName(h.stageBefore)
            val formattedDate = try {
                SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(Date(h.reviewedAt))
            } catch (_: Exception) {
                h.reviewedAt.toString()
            }
            writer.write(listOf(
                (idx + 1).toString(),
                formattedDate,
                wordText,
                dirText,
                modeText,
                resultText,
                stageText
            ).joinToString(",") { escapeCsv(it) } + "\n")
        }

        writer.flush()
        onProgress(1f, context.getString(R.string.backup_action_success))
    }

    suspend fun createProgressExcelCsv(
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ): String = withContext(Dispatchers.IO) {
        val sw = java.io.StringWriter()
        writeProgressExcelCsv(sw, writeBom = true, onProgress)
        sw.toString()
    }

    private fun escapeCsv(value: String): String {
        val trimmed = value.trimStart()
        val safeValue = if (
            (trimmed.startsWith("=") && !trimmed.startsWith("===")) ||
            trimmed.startsWith("@") ||
            ((trimmed.startsWith("+") || trimmed.startsWith("-")) &&
                !trimmed.startsWith("---") &&
                trimmed.drop(1).trimStart().let { rest -> rest.isNotEmpty() && rest.toDoubleOrNull() == null })
        ) {
            "'$value"
        } else {
            value
        }
        return "\"" + safeValue.replace("\"", "\"\"") + "\""
    }

    companion object {
        const val MAX_SAFETY_BACKUPS = 3
        const val CURRENT_SUPPORTED_SCHEMA_VERSION = 3
    }

    suspend fun saveBackupToFile(jsonString: String, filename: String): File = withContext(Dispatchers.IO) {
        val backupsDir = File(context.filesDir, "backups")
        if (!backupsDir.exists()) backupsDir.mkdirs()
        val file = File(backupsDir, filename)
        file.writeText(jsonString, Charsets.UTF_8)
        file
    }

    /**
     * ایجاد نسخه پشتیبان اضطراری ایمن (Safety Backup) قبل از آغاز هرگونه بازیابی داده‌ها.
     * طبق الزام بخش ۶.۱۴ و ISS-17 سند مشخصات، پیش از هرگونه دستکاری در دیتابیس باید
     * یک نسخه پشتیبان کامل اضطراری در پوشه `safety_backups` ذخیره شود و حداکثر ۳ نسخه اخیر نگهداری گردند.
     */
    suspend fun createSafetyBackup(): File = withContext(Dispatchers.IO) {
        val safetyDir = File(context.filesDir, "safety_backups")
        if (!safetyDir.exists()) safetyDir.mkdirs()

        val timestamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
        val safetyFile = File(safetyDir, "safety_backup_${timestamp}_${System.currentTimeMillis()}.json")
        safetyFile.bufferedWriter(Charsets.UTF_8).use { writer ->
            writeBackupJsonWithOptions(writer, BackupOptions(fullBackup = true))
        }

        // سیاست چرخش فایل‌ها: نگهداری حداکثر ۳ فایل اخیر و حذف قدیمی‌ترها
        rotateSafetyBackups(safetyDir)
        safetyFile
    }

    /**
     * اعمال سیاست چرخش و محدودیت حداکثر ۳ نسخه پشتیبان اضطراری.
     */
    private fun rotateSafetyBackups(safetyDir: File) {
        try {
            val files = safetyDir.listFiles { f ->
                f.isFile && f.name.startsWith("safety_backup_") && f.name.endsWith(".json")
            }?.sortedByDescending { it.lastModified() } ?: emptyList()

            if (files.size > MAX_SAFETY_BACKUPS) {
                files.drop(MAX_SAFETY_BACKUPS).forEach { oldFile ->
                    oldFile.delete()
                }
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    /**
     * دریافت لیست فایل‌های پشتیبان اضطراری موجود.
     */
    suspend fun getSafetyBackups(): List<File> = withContext(Dispatchers.IO) {
        val safetyDir = File(context.filesDir, "safety_backups")
        if (!safetyDir.exists()) return@withContext emptyList()
        safetyDir.listFiles { f ->
            f.isFile && f.name.startsWith("safety_backup_") && f.name.endsWith(".json")
        }?.sortedByDescending { it.lastModified() }?.toList() ?: emptyList()
    }

    /**
     * دریافت لیست فایل‌های پشتیبان داخلی ذخیره‌شده در پوشه backups.
     */
    suspend fun getInternalBackups(): List<File> = withContext(Dispatchers.IO) {
        val backupsDir = File(context.filesDir, "backups")
        if (!backupsDir.exists()) return@withContext emptyList()
        backupsDir.listFiles { f -> f.isFile }?.sortedByDescending { it.lastModified() }?.toList() ?: emptyList()
    }

    private fun parseIsoDay(isoOrDay: String?): String? {
        if (isoOrDay.isNullOrBlank()) return null
        if (isoOrDay.length >= 10 && isoOrDay.contains("-")) {
            return isoOrDay.take(10)
        }
        return null
    }

    /**
     * بازیابی بانک اطلاعاتی از رشته JSON بر اساس الگوریتم ۶.۱۴ سند مشخصات و رفع نواقص ISS-17.
     *
     * گام‌های کلیدی:
     * ۰. تهیه خودکار فایل پشتیبان اضطراری ایمن (Safety Backup) با سیاست سقف ۳ نسخه.
     * ۱. اعتبارسنجی ساختار، نسخه (schemaVersion <= 2) و نوع داده‌های پشتیبان.
     * ۲. تجزیه حافظه‌ای کلیه رکوردهای دیتابیس پیش از باز کردن قفل تراکنش SQLite.
     * ۳. ساخت نگاشت RestoreContext برای تطبیق هوشمند شناسه‌های مفاهیم در حالت ادغام (MERGE).
     * ۴. عدم پاک‌سازی جداول پیشرفت در حالت REPLACE چنانچه فایل صرفاً حاوی کلمات باشد (ISS-17).
     * ۵. ادغام هوشمند پیشرفت، سطوح دشواری و حفظ بالاترین رکوردهای مرور بدون رونویسی ناصحیح.
     *
     * @param jsonString رشته محتوای JSON فایل پشتیبان
     * @param isReplace در صورت true جایگزینی کامل، در غیر این صورت ادغام هوشمند
     * @param onProgress گزارش درصد و وضعیت عملیات
     * @return پیام موفقیت یا خطای عملیات
     */
    suspend fun restoreFromJson(
        jsonString: String,
        isReplace: Boolean = false,
        onProgress: (Float, String) -> Unit
    ): Result<String> = withContext(Dispatchers.IO) {
        try {
            // گام ۰: تهیه فایل پشتیبان اضطراری ایمن (Safety Backup) پیش از اعمال هرگونه تغییر
            onProgress(0.02f, tr("ایجاد فایل پشتیبان اضطراری ایمن (Safety Backup)...", "Creating safety backup before restore..."))
            try {
                createSafetyBackup()
            } catch (e: Exception) {
                android.util.Log.e("BackupRepository", "Safety backup creation failed before restore: ${e.message}", e)
                return@withContext Result.failure(
                    IllegalStateException(
                        tr(
                            "خطا در ایجاد نسخه پشتیبان اضطراری پیش از بازیابی: ${e.message ?: "خطای ناشناخته"}. عملیات بازیابی جهت حفظ ایمنی داده‌ها متوقف شد.",
                            "Failed to create safety backup before restore: ${e.message ?: "Unknown error"}. Restore aborted to protect data."
                        )
                    )
                )
            }

            // گام ۱: اعتبارسنجی اولیه ساختار، نسخه و نوع
            onProgress(0.06f, tr("در حال بررسی و اعتبارسنجی ساختار فایل پشتیبان...", "Validating backup file structure..."))
            val root = JSONObject(jsonString)

            val format = root.optString("format", "")
            val isFlashLearn = root.has("payloads") || root.has("payload") ||
                root.optString("app", "").equals("FlashLearn", ignoreCase = true)

            if (format != "yadin-backup" && !isFlashLearn) {
                return@withContext Result.failure(
                    IllegalArgumentException(
                        tr("فایل پشتیبان نامعتبر است (فرمت شناخته‌شده نیست)", "Invalid backup file (unrecognized format)")
                    )
                )
            }

            val schemaVersion = root.optInt("schemaVersion", 1)
            if (format == "yadin-backup" && schemaVersion > CURRENT_SUPPORTED_SCHEMA_VERSION) {
                return@withContext Result.failure(
                    IllegalArgumentException(
                        tr(
                            "نسخه فایل پشتیبان ($schemaVersion) بالاتر از نسخه پشتیبانی‌شده برنامه ($CURRENT_SUPPORTED_SCHEMA_VERSION) است. لطفاً برنامه را بروزرسانی کنید.",
                            "Backup file version ($schemaVersion) is newer than supported app version ($CURRENT_SUPPORTED_SCHEMA_VERSION). Please update the app."
                        )
                    )
                )
            }

            // یکپارچه‌سازی محتوای داده از فرمت استاندارد یادین ("data") یا فرمت بسته‌ای فلش‌لرن ("payloads"/"payload")
            val data = JSONObject()

            root.optJSONObject("data")?.let { direct ->
                val keys = direct.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    data.put(k, direct.get(k))
                }
            }

            root.optJSONObject("payloads")?.let { payloads ->
                val pKeys = payloads.keys()
                while (pKeys.hasNext()) {
                    val pKey = pKeys.next()
                    payloads.optJSONObject(pKey)?.let { pObj ->
                        val keys = pObj.keys()
                        while (keys.hasNext()) {
                            val k = keys.next()
                            data.put(k, pObj.get(k))
                        }
                    }
                }
            }

            // پشتیبانی از آرایه تکی payload در فلش‌لرن
            if (data.length() == 0 && root.has("payload")) {
                val payloadArr = root.optJSONArray("payload")
                val pType = root.optString("type", "")
                if (payloadArr != null) {
                    if (pType.equals("PROGRESS", ignoreCase = true)) {
                        data.put("learningStates", payloadArr)
                    } else if (pType.equals("VOCABULARY", ignoreCase = true)) {
                        data.put("concepts", payloadArr)
                    }
                }
            }

            if (data.length() == 0) {
                return@withContext Result.failure(
                    IllegalArgumentException(tr("فایل پشتیبان نامعتبر است (داده‌ای یافت نشد)", "Invalid backup file (no data found)"))
                )
            }

            // گام ۲: پارس کردن تمامی موجودیت‌ها در حافظه قبل از گشودن تراکنش SQLite
            
            // ۱. دسته‌بندی‌ها (Categories)
            val categoriesJson = data.optJSONArray("categories")
            val categoriesList = mutableListOf<CategoryEntity>()
            if (categoriesJson != null) {
                onProgress(0.12f, tr("پردازش دسته‌بندی‌ها...", "Processing categories..."))
                for (i in 0 until categoriesJson.length()) {
                    val co = categoriesJson.getJSONObject(i)
                    categoriesList.add(
                        CategoryEntity(
                            id = co.getString("id"),
                            name = co.getString("name"),
                            sortOrder = co.optInt("sortOrder", 0),
                            isDefault = co.optBoolean("isDefault", false)
                        )
                    )
                }
            }

            // ۲. مفاهیم و محتواها (Concepts & Contents)
            val conceptsJson = data.optJSONArray("concepts")
            val contentsJson = data.optJSONArray("contents")
            val incomingConcepts = mutableListOf<ConceptEntity>()
            val incomingContents = mutableListOf<ContentEntity>()

            if (conceptsJson != null) {
                onProgress(0.20f, tr("پردازش مفاهیم و کلمات...", "Processing concepts and words..."))
                for (i in 0 until conceptsJson.length()) {
                    val co = conceptsJson.getJSONObject(i)
                    val cid = co.getString("id")
                    val entryTypeStr = co.optString("entryType", "WORD")
                    val entryType = runCatching { EntryType.valueOf(entryTypeStr) }.getOrDefault(EntryType.WORD)
                    val grammarRoleStr = if (co.has("grammarRole") && !co.isNull("grammarRole")) co.optString("grammarRole", "") else ""
                    val grammarRole = GrammarRole.fromString(grammarRoleStr)
                    val scope = co.optString("scope", "")
                        .takeIf { it == "global" || it == "personal" }
                        ?: if (cid in PriorityPilot.historicalGlobalIds) "global" else "personal"
                    val priorityStage = if (scope == "personal") {
                        null
                    } else if (co.has("priorityStage") && !co.isNull("priorityStage")) {
                        co.optInt("priorityStage", 0).takeIf { it in 1..20 }
                    } else {
                        null
                    }
                    incomingConcepts.add(
                        ConceptEntity(
                            id = cid,
                            entryType = entryType,
                            categoryId = co.optString("categoryId", "").ifEmpty { null },
                            active = co.optBoolean("active", true),
                            createdAt = co.optLong("createdAt", System.currentTimeMillis()),
                            updatedAt = co.optLong("updatedAt", System.currentTimeMillis()),
                            grammarRole = grammarRole,
                            isNegative = co.optBoolean("isNegative", false),
                            scope = scope,
                            priorityStage = priorityStage
                        )
                    )
                }
            }

            if (contentsJson != null) {
                onProgress(0.30f, tr("پردازش ترجمه‌ها و معانی...", "Processing translations and meanings..."))
                for (i in 0 until contentsJson.length()) {
                    val cto = contentsJson.getJSONObject(i)
                    incomingContents.add(
                        ContentEntity(
                            id = cto.optString("id", UUID.randomUUID().toString()),
                            conceptId = cto.getString("conceptId"),
                            languageCode = cto.optString("languageCode", "es"),
                            text = cto.getString("text"),
                            canonicalKey = cto.optString("canonicalKey", cto.getString("text").lowercase()),
                            note = cto.optString("note", "").ifEmpty { cto.optString("notes", "").ifEmpty { null } },
                            translationIndex = cto.optInt("translationIndex", 0)
                        )
                    )
                }
            }

            val persianConceptsJson = data.optJSONArray("persianConcepts")
            val incomingFaConcepts = mutableListOf<ConceptEntity>()
            if (persianConceptsJson != null) {
                for (i in 0 until persianConceptsJson.length()) {
                    val fo = persianConceptsJson.optJSONObject(i) ?: continue
                    val fid = fo.optString("id", "").trim()
                    val rawFullText = if (fo.has("fullText") && !fo.isNull("fullText")) fo.optString("fullText", "") else ""
                    val cleanedFullText = TextUtilities.cleanText(rawFullText).take(1024)
                    if (fid.isBlank() || cleanedFullText.isEmpty()) continue
                    val entryTypeStr = fo.optString("entryType", "WORD")
                    val entryType = runCatching { EntryType.valueOf(entryTypeStr) }.getOrDefault(EntryType.WORD)
                    val grammarRoleStr = if (fo.has("grammarRole") && !fo.isNull("grammarRole")) fo.optString("grammarRole", "") else ""
                    val grammarRole = GrammarRole.fromString(grammarRoleStr)
                    val scope = fo.optString("scope", "")
                        .takeIf { it == "global" || it == "personal" }
                        ?: "personal"
                    val priorityStage = if (scope == "personal") {
                        null
                    } else if (fo.has("priorityStage") && !fo.isNull("priorityStage")) {
                        fo.optInt("priorityStage", 0).takeIf { it in 1..20 }
                    } else {
                        null
                    }
                    incomingFaConcepts.add(
                        ConceptEntity(
                            id = fid,
                            entryType = entryType,
                            categoryId = if (fo.has("categoryId") && !fo.isNull("categoryId")) fo.optString("categoryId", "").ifEmpty { null } else null,
                            active = fo.optBoolean("active", true),
                            createdAt = fo.optLong("createdAt", System.currentTimeMillis()),
                            updatedAt = fo.optLong("updatedAt", System.currentTimeMillis()),
                            grammarRole = grammarRole,
                            isNegative = fo.optBoolean("isNegative", false),
                            scope = scope,
                            priorityStage = priorityStage,
                            languageCode = "fa",
                            fullText = cleanedFullText
                        )
                    )
                }
            }

            val translationsJson = data.optJSONArray("translations")
            val incomingTranslations = mutableListOf<TranslationEntity>()
            if (translationsJson != null) {
                for (i in 0 until translationsJson.length()) {
                    val to = translationsJson.optJSONObject(i) ?: continue
                    val esId = to.optString("esId", "").trim()
                    val faId = to.optString("faId", "").trim()
                    if (esId.isBlank() || faId.isBlank()) continue
                    val now = System.currentTimeMillis()
                    val scope = to.optString("scope", "")
                        .takeIf { it == "global" || it == "personal" }
                        ?: "personal"
                    val note = if (to.has("note") && !to.isNull("note")) to.optString("note", "").trim().ifEmpty { null } else null
                    val example = if (to.has("example") && !to.isNull("example")) to.optString("example", "").trim().ifEmpty { null } else null
                    val deletedAt = if (to.has("deletedAt") && !to.isNull("deletedAt")) to.optLong("deletedAt") else null
                    incomingTranslations.add(
                        TranslationEntity(
                            id = to.optString("id", UUID.randomUUID().toString()).ifBlank { UUID.randomUUID().toString() },
                            esId = esId,
                            faId = faId,
                            esOrder = to.optInt("esOrder", 0),
                            faOrder = to.optInt("faOrder", 0),
                            note = note,
                            example = example,
                            source = to.optString("source", if (scope == "global") "SEED" else "USER")
                                .ifBlank { if (scope == "global") "SEED" else "USER" },
                            scope = scope,
                            createdAt = to.optLong("createdAt", now),
                            updatedAt = to.optLong("updatedAt", now),
                            deletedAt = deletedAt
                        )
                    )
                }
            }

            // ۲.۱. جدول واسط دسته‌بندی مفاهیم (Concept Categories - Issue 1.4)
            val ccJson = data.optJSONArray("conceptCategories")
            val incomingConceptCategories = mutableListOf<com.manidigit.yadin.data.local.entity.ConceptCategoryEntity>()
            if (ccJson != null) {
                for (i in 0 until ccJson.length()) {
                    val cco = ccJson.getJSONObject(i)
                    val cid = cco.optString("conceptId", "")
                    val catId = cco.optString("categoryId", "")
                    if (cid.isNotEmpty() && catId.isNotEmpty()) {
                        incomingConceptCategories.add(
                            com.manidigit.yadin.data.local.entity.ConceptCategoryEntity(
                                conceptId = cid,
                                categoryId = catId
                            )
                        )
                    }
                }
            } else {
                for (c in incomingConcepts) {
                    val catId = c.categoryId
                    if (!catId.isNullOrEmpty()) {
                        incomingConceptCategories.add(
                            com.manidigit.yadin.data.local.entity.ConceptCategoryEntity(
                                conceptId = c.id,
                                categoryId = catId
                            )
                        )
                    }
                }
            }

            // ۳. مراحل لایتنر (Learning States)
            val lsJson = data.optJSONArray("learningStates")
            val incomingLearningStates = mutableListOf<LearningStateEntity>()
            if (lsJson != null) {
                onProgress(0.40f, tr("پردازش مراحل یادگیری لایتنر...", "Processing Leitner learning states..."))
                for (i in 0 until lsJson.length()) {
                    val o = lsJson.getJSONObject(i)
                    val dirStr = o.optString("direction", "NORMAL")
                    val dir = runCatching { CardDirection.valueOf(dirStr) }.getOrDefault(CardDirection.NORMAL)
                    val stageStr = o.optString("stage", "DAILY")
                    val stage = runCatching { Stage.valueOf(stageStr) }.getOrDefault(Stage.DAILY)
                    val nextDay = parseIsoDay(o.optString("nextReviewDay", "").ifEmpty { o.optString("nextReviewAt", "") })
                    val lastDay = parseIsoDay(o.optString("lastReviewedDay", "").ifEmpty { o.optString("lastReviewedAt", "") })

                    incomingLearningStates.add(
                        LearningStateEntity(
                            id = o.optString("id", UUID.randomUUID().toString()),
                            conceptId = o.getString("conceptId"),
                            direction = dir,
                            stage = stage,
                            nextReviewDay = nextDay,
                            lastReviewedDay = lastDay,
                            updatedAt = o.optLong("updatedAt", System.currentTimeMillis()),
                            sm2Repetitions = o.optInt("sm2Repetitions", 0),
                            sm2EasinessFactor = o.optDouble("sm2EasinessFactor", 2.5).let { if (it.isNaN() || it < 1.3) 2.5 else it },
                            sm2IntervalDays = o.optInt("sm2IntervalDays", 0),
                            fsrsStability = o.optDouble("fsrsStability", 0.0).let { if (it.isNaN() || it < 0.0) 0.0 else it },
                            fsrsDifficulty = o.optDouble("fsrsDifficulty", 5.0).let { if (it.isNaN() || it < 1.0 || it > 10.0) 5.0 else it },
                            fsrsReps = o.optInt("fsrsReps", 0),
                            fsrsLapses = o.optInt("fsrsLapses", 0),
                            fsrsState = o.optInt("fsrsState", 0)
                        )
                    )
                }
            }

            // ۴. سطوح دشواری (Difficulty States)
            val dsJson = data.optJSONArray("difficultyStates")
            val incomingDifficultyStates = mutableListOf<DifficultyStateEntity>()
            if (dsJson != null) {
                onProgress(0.50f, tr("پردازش سطوح دشواری کارت‌ها...", "Processing card difficulty states..."))
                for (i in 0 until dsJson.length()) {
                    val o = dsJson.getJSONObject(i)
                    val dirStr = o.optString("direction", "NORMAL")
                    val dir = runCatching { CardDirection.valueOf(dirStr) }.getOrDefault(CardDirection.NORMAL)
                    val curStr = o.optString("current", "EASY")
                    val current = runCatching { VocabularyDifficulty.valueOf(curStr) }.getOrDefault(VocabularyDifficulty.EASY)
                    incomingDifficultyStates.add(
                        DifficultyStateEntity(
                            id = o.optString("id", UUID.randomUUID().toString()),
                            conceptId = o.getString("conceptId"),
                            direction = dir,
                            current = current,
                            consecutiveCorrect = o.optInt("consecutiveCorrect", 0),
                            consecutiveWrong = o.optInt("consecutiveWrong", 0),
                            hasReachedVeryHard = o.optBoolean("hasReachedVeryHard", false),
                            updatedAt = o.optLong("updatedAt", 0L)
                        )
                    )
                }
            }

            // ۴.۱. وضعیت یکپارچه کارت‌های کاربر (v5 UserCardStates)
            val ucsJson = data.optJSONArray("userCardStates")
            val incomingUserCardStates = mutableListOf<UserCardStateEntity>()
            if (ucsJson != null) {
                for (i in 0 until ucsJson.length()) {
                    val o = ucsJson.optJSONObject(i) ?: continue
                    val cid = o.optString("conceptId", "")
                    if (cid.isBlank()) continue
                    val dirStr = o.optString("direction", "NORMAL")
                    val dir = runCatching { CardDirection.valueOf(dirStr) }.getOrDefault(CardDirection.NORMAL)
                    val targetLang = o.optString("targetLanguage", if (dir == CardDirection.REVERSE) "es" else "fa")
                        .ifBlank { if (dir == CardDirection.REVERSE) "es" else "fa" }
                    val stageStr = o.optString("stage", "DAILY")
                    val stage = runCatching { Stage.valueOf(stageStr) }.getOrDefault(Stage.DAILY)
                    val diffStr = o.optString("difficulty", "EASY")
                    val difficulty = runCatching { VocabularyDifficulty.valueOf(diffStr) }.getOrDefault(VocabularyDifficulty.EASY)
                    val nextDay = parseIsoDay(o.optString("nextReviewDay", ""))
                    val lastDay = parseIsoDay(o.optString("lastReviewedDay", ""))
                    val now = System.currentTimeMillis()
                    incomingUserCardStates.add(
                        UserCardStateEntity(
                            id = o.optString("id", UUID.randomUUID().toString()).ifBlank { UUID.randomUUID().toString() },
                            conceptId = cid,
                            direction = dir,
                            targetLanguage = targetLang,
                            stage = stage,
                            nextReviewDay = nextDay,
                            lastReviewedDay = lastDay,
                            sm2Repetitions = o.optInt("sm2Repetitions", 0),
                            sm2EasinessFactor = o.optDouble("sm2EasinessFactor", 2.5).let { if (it.isNaN() || it < 1.3) 2.5 else it },
                            sm2IntervalDays = o.optInt("sm2IntervalDays", 0),
                            fsrsStability = o.optDouble("fsrsStability", 0.0).let { if (it.isNaN() || it < 0.0) 0.0 else it },
                            fsrsDifficulty = o.optDouble("fsrsDifficulty", 5.0).let { if (it.isNaN() || it < 1.0 || it > 10.0) 5.0 else it },
                            fsrsReps = o.optInt("fsrsReps", 0),
                            fsrsLapses = o.optInt("fsrsLapses", 0),
                            fsrsState = o.optInt("fsrsState", 0),
                            difficulty = difficulty,
                            difficultyConsecutiveCorrect = o.optInt("difficultyConsecutiveCorrect", 0),
                            difficultyConsecutiveWrong = o.optInt("difficultyConsecutiveWrong", 0),
                            hasReachedVeryHard = o.optBoolean("hasReachedVeryHard", false) || difficulty == VocabularyDifficulty.VERY_HARD,
                            totalReviews = o.optInt("totalReviews", 0),
                            totalCorrect = o.optInt("totalCorrect", 0),
                            lapses = o.optInt("lapses", 0),
                            lastAttemptAt = o.optLong("lastAttemptAt", 0L),
                            lastDeviceId = o.optString("lastDeviceId", ""),
                            rev = o.optLong("rev", 1L).coerceAtLeast(1L),
                            clientUpdatedAt = o.optLong("clientUpdatedAt", 0L),
                            createdAt = o.optLong("createdAt", now),
                            updatedAt = o.optLong("updatedAt", now),
                            deletedAt = null
                        )
                    )
                }
            }

            // ۵. تاریخچه مرورها (Review History)
            val histJson = data.optJSONArray("reviewHistory")
            val incomingHistoryList = mutableListOf<ReviewHistoryEntity>()
            if (histJson != null) {
                onProgress(0.60f, tr("پردازش تاریخچه مرورها و آزمون‌ها...", "Processing review and quiz history..."))
                for (i in 0 until histJson.length()) {
                    val o = histJson.getJSONObject(i)
                    val dirStr = o.optString("direction", "NORMAL")
                    val dir = runCatching { CardDirection.valueOf(dirStr) }.getOrDefault(CardDirection.NORMAL)
                    val rtStr = o.optString("reviewType", "DAILY")
                    val rt = runCatching { ReviewType.valueOf(rtStr) }.getOrDefault(ReviewType.DAILY)
                    val mStr = o.optString("mode", "FLASHCARD")
                    val m = runCatching { ReviewMode.valueOf(mStr) }.getOrDefault(ReviewMode.FLASHCARD)
                    val sbStr = o.optString("stageBefore", "DAILY")
                    val sb = runCatching { Stage.valueOf(sbStr) }.getOrDefault(Stage.DAILY)
                    val qlStr = o.optString("quizLevel", "")
                    val ql = if (qlStr.isNotEmpty()) QuizLevel.fromString(qlStr) else null

                    val revAt = o.optLong("reviewedAt", System.currentTimeMillis())
                    val revDay = parseIsoDay(o.optString("reviewedDay", ""))
                        ?: SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(revAt))

                    val optJson = if (o.has("optionsJson") && !o.isNull("optionsJson")) o.optString("optionsJson") else null
                    val revAttemptId = o.optString("reviewAttemptId", "").ifEmpty { UUID.randomUUID().toString() }

                    incomingHistoryList.add(
                        ReviewHistoryEntity(
                            id = o.optString("id", UUID.randomUUID().toString()),
                            sessionId = o.optString("sessionId", UUID.randomUUID().toString()),
                            reviewAttemptId = revAttemptId,
                            conceptId = o.getString("conceptId"),
                            direction = dir,
                            reviewedAt = revAt,
                            reviewedDay = revDay,
                            isCorrect = o.optBoolean("isCorrect", true),
                            reviewType = rt,
                            mode = m,
                            stageBefore = sb,
                            quizLevel = ql,
                            optionsJson = optJson,
                            selectedIndex = if (o.has("selectedIndex")) o.getInt("selectedIndex") else null,
                            correctIndex = if (o.has("correctIndex")) o.getInt("correctIndex") else null,
                            quotaDay = if (o.has("quotaDay") && !o.isNull("quotaDay")) {
                                o.optString("quotaDay", "").takeIf { it.isNotBlank() }
                            } else null,
                            entitlementTier = if (o.has("entitlementTier") && !o.isNull("entitlementTier")) {
                                o.optString("entitlementTier", "").takeIf { it.isNotBlank() }
                            } else null
                        )
                    )
                }
            }

            // ۶. جلسات مرور (Review Sessions & Items)
            val sessJson = data.optJSONArray("reviewSessions")
            val incomingSessionsList = mutableListOf<ReviewSessionEntity>()
            if (sessJson != null) {
                for (i in 0 until sessJson.length()) {
                    val o = sessJson.getJSONObject(i)
                    val rtStr = o.optString("reviewType", "DAILY")
                    val rt = runCatching { ReviewType.valueOf(rtStr) }.getOrDefault(ReviewType.DAILY)
                    val mStr = o.optString("mode", "FLASHCARD")
                    val m = runCatching { ReviewMode.valueOf(mStr) }.getOrDefault(ReviewMode.FLASHCARD)
                    val dirStr = o.optString("direction", "NORMAL")
                    val dir = runCatching { CardDirection.valueOf(dirStr) }.getOrDefault(CardDirection.NORMAL)
                    val stStr = o.optString("status", "COMPLETED")
                    val st = runCatching { SessionStatus.valueOf(stStr) }.getOrDefault(SessionStatus.COMPLETED)
                    val qlStr = o.optString("quizLevel", "")
                    val ql = if (qlStr.isNotEmpty()) QuizLevel.fromString(qlStr) else null

                    incomingSessionsList.add(
                        ReviewSessionEntity(
                            id = o.getString("id"),
                            startedAt = o.optLong("startedAt", System.currentTimeMillis()),
                            endedAt = if (o.has("endedAt")) o.optLong("endedAt") else null,
                            reviewType = rt,
                            mode = m,
                            direction = dir,
                            quizLevel = ql,
                            status = st,
                            currentPosition = o.optInt("currentPosition", 0),
                            totalItems = o.optInt("totalItems", 0)
                        )
                    )
                }
            }

            val itemsJson = data.optJSONArray("reviewSessionItems")
            val incomingSessionItemsList = mutableListOf<ReviewSessionItemEntity>()
            if (itemsJson != null) {
                for (i in 0 until itemsJson.length()) {
                    val o = itemsJson.getJSONObject(i)
                    val dirStr = o.optString("direction", "NORMAL")
                    val dir = runCatching { CardDirection.valueOf(dirStr) }.getOrDefault(CardDirection.NORMAL)
                    val stStr = o.optString("state", "PENDING")
                    val state = runCatching { SessionItemState.valueOf(stStr) }.getOrDefault(SessionItemState.PENDING)
                    incomingSessionItemsList.add(
                        ReviewSessionItemEntity(
                            id = o.getString("id"),
                            sessionId = o.getString("sessionId"),
                            conceptId = o.getString("conceptId"),
                            direction = dir,
                            position = o.optInt("position", i),
                            state = state
                        )
                    )
                }
            }

            // ۷. نشان‌ها و تنظیمات (Achievements & Settings)
            val achJson = data.optJSONArray("achievements")
            val incomingAchievementsList = mutableListOf<Pair<String, Pair<Long?, Int>>>()
            if (achJson != null) {
                for (i in 0 until achJson.length()) {
                    val o = achJson.getJSONObject(i)
                    val id = o.getString("id")
                    val unlockedAt = if (o.has("unlockedAt") && !o.isNull("unlockedAt")) o.getLong("unlockedAt") else null
                    val progress = o.optInt("progress", 0)
                    incomingAchievementsList.add(id to Pair(unlockedAt, progress))
                }
            }

            val setJson = data.optJSONArray("settings")
            val incomingSettingsList = mutableListOf<SettingEntity>()
            if (setJson != null) {
                for (i in 0 until setJson.length()) {
                    val o = setJson.getJSONObject(i)
                    incomingSettingsList.add(SettingEntity(o.getString("key"), o.getString("value")))
                }
            }

            // ۸. روابط کلمات و مخزن کلمات مهم (v3)
            val relJson = data.optJSONArray("conceptRelations")
            val incomingRelationsList = mutableListOf<ConceptRelationEntity>()
            if (relJson != null) {
                for (i in 0 until relJson.length()) {
                    val o = relJson.optJSONObject(i) ?: continue
                    val srcId = o.optString("sourceConceptId", "")
                    val tgtId = o.optString("targetConceptId", "")
                    val relType = RelationType.fromString(o.optString("relationType", "")) ?: continue
                    if (srcId.isBlank() || tgtId.isBlank()) continue
                    val now = System.currentTimeMillis()
                    incomingRelationsList.add(
                        ConceptRelationEntity(
                            id = o.optString("id", UUID.randomUUID().toString()).ifBlank { UUID.randomUUID().toString() },
                            sourceConceptId = srcId,
                            targetConceptId = tgtId,
                            relationType = relType,
                            isBidirectional = o.optBoolean("isBidirectional", false),
                            confidence = o.optDouble("confidence", 1.0).let { if (it.isNaN()) 1.0 else it.coerceIn(0.0, 1.0) },
                            source = o.optString("source", "USER").ifBlank { "USER" },
                            note = if (o.has("note") && !o.isNull("note")) o.optString("note", "").ifBlank { null } else null,
                            createdAt = o.optLong("createdAt", now),
                            updatedAt = o.optLong("updatedAt", now)
                        )
                    )
                }
            }

            val focusJson = data.optJSONArray("focusConcepts")
            val incomingFocusList = mutableListOf<FocusConceptEntity>()
            if (focusJson != null) {
                for (i in 0 until focusJson.length()) {
                    val o = focusJson.optJSONObject(i) ?: continue
                    val cid = o.optString("conceptId", "")
                    if (cid.isBlank()) continue
                    val now = System.currentTimeMillis()
                    incomingFocusList.add(
                        FocusConceptEntity(
                            conceptId = cid,
                            isFocused = o.optBoolean("isFocused", true),
                            priority = o.optInt("priority", 1).coerceIn(1, 3),
                            note = if (o.has("note") && !o.isNull("note")) o.optString("note", "").ifBlank { null } else null,
                            createdAt = o.optLong("createdAt", now),
                            updatedAt = o.optLong("updatedAt", now)
                        )
                    )
                }
            }

            // بررسی ماهیت محتوای فایل پشتیبان (focusConcepts به‌تنهایی پیشرفت محسوب نمی‌شود تا بکاپ کلمات پیشرفت کاربر را پاک نکند)
            val hasVocabInData = incomingConcepts.isNotEmpty() || incomingFaConcepts.isNotEmpty() || incomingTranslations.isNotEmpty()
            val hasProgressInData = incomingLearningStates.isNotEmpty() ||
                incomingDifficultyStates.isNotEmpty() ||
                incomingUserCardStates.isNotEmpty() ||
                incomingHistoryList.isNotEmpty() ||
                incomingSessionsList.isNotEmpty()

            // گام ۳: ایجاد ساختار RestoreContext و انطباق شناسه‌ها طبق الگوریتم ۶.۱۴
            onProgress(0.70f, tr("تحلیل شناسه‌ها و اتصال RestoreContext...", "Analyzing IDs and RestoreContext mapping..."))
            val restoreContext = RestoreContext()

            // بازخوانی وضعیت فعلی پایگاه داده برای تطبیق
            val existingConcepts = conceptDao.getAllConcepts().associateBy { it.id }
            val existingFaConcepts = conceptDao.getConceptsByLanguage("fa")
            val existingFaById = existingFaConcepts.associateBy { it.id }
            val existingFaByScopeText = existingFaConcepts
                .mapNotNull { fa -> fa.fullText?.let { (fa.scope to it) to fa } }
                .toMap()
            val existingContents = conceptDao.getAllContents()
            val existingContentsByConcept = existingContents.groupBy { it.conceptId }
            val existingContentsByKey = existingContents.groupBy { it.languageCode to it.canonicalKey }

            val incomingContentsByConcept = incomingContents.groupBy { it.conceptId }

            if (!isReplace) {
                // حالت MERGE: منطبق‌سازی مفاهیم بر اساس UUID یا کلید کانونیکال واژه مبدأ
                for (bConcept in incomingConcepts) {
                    if (existingConcepts.containsKey(bConcept.id)) {
                        // تطبیق با همان شناسه یکتا در دیتابیس
                        restoreContext.registerMapping(bConcept.id, bConcept.id)
                    } else {
                        // جستجو بر اساس کلمه مبدأ (اسپانیایی یا اولین محتوا)
                        val bContents = incomingContentsByConcept[bConcept.id] ?: emptyList()
                        val sourceContent = bContents.firstOrNull { it.languageCode == "es" } ?: bContents.firstOrNull()
                        val matchedLocalConceptId = if (sourceContent != null) {
                            val candidates = existingContentsByKey[sourceContent.languageCode to sourceContent.canonicalKey]
                            candidates?.mapNotNull { existingConcepts[it.conceptId] }
                                ?.sortedBy { it.createdAt }
                                ?.firstOrNull()?.id
                        } else null

                        if (matchedLocalConceptId != null) {
                            // مفهوم با شناسه محلی ادغام می‌شود
                            restoreContext.registerMapping(bConcept.id, matchedLocalConceptId)
                        } else {
                            // مفهوم تازه وارد شده با همان شناسه بکاپ درج می‌شود
                            restoreContext.registerMapping(bConcept.id, bConcept.id)
                        }
                    }
                }
                for (bFa in incomingFaConcepts) {
                    val cleanedText = bFa.fullText ?: continue
                    val localById = existingFaById[bFa.id]
                    val localByText = existingFaByScopeText[bFa.scope to cleanedText]
                    when {
                        localById != null -> restoreContext.registerMapping(bFa.id, localById.id)
                        localByText != null -> restoreContext.registerMapping(bFa.id, localByText.id)
                        else -> restoreContext.registerMapping(bFa.id, bFa.id)
                    }
                }
            } else {
                // حالت REPLACE: تمامی شناسه‌های بکاپ مستقیماً استفاده می‌شوند
                for (bConcept in incomingConcepts) {
                    restoreContext.registerMapping(bConcept.id, bConcept.id)
                }
                for (bFa in incomingFaConcepts) {
                    restoreContext.registerMapping(bFa.id, bFa.id)
                }
            }

            // آماده‌سازی لیست مفاهیم و محتواهای نهایی برای درج
            val finalConceptsToInsert = mutableListOf<ConceptEntity>()
            val finalContentsToInsert = mutableListOf<ContentEntity>()
            val reactivatedConceptIds = mutableListOf<String>()

            if (isReplace) {
                finalConceptsToInsert.addAll(incomingConcepts)
                for (ct in incomingContents) {
                    finalContentsToInsert.add(
                        ct.copy(conceptId = restoreContext.remapConceptId(ct.conceptId))
                    )
                }
            } else {
                for (bConcept in incomingConcepts) {
                    val localId = restoreContext.remapConceptId(bConcept.id)
                    val existing = existingConcepts[localId]
                    if (existing == null) {
                        // مفهوم کاملاً جدید
                        finalConceptsToInsert.add(bConcept)
                    } else {
                        // اگر مفهوم محلی غیرفعال بود و مفهوم پشتیبان فعال است، فعال شود
                        if (!existing.active && bConcept.active) {
                            reactivatedConceptIds.add(existing.id)
                        }
                    }

                    // الحاق ترجمه‌ها و محتواهای جدید بدون تکرار (با بررسی کلید نرمال‌شده فارسی)
                    val bContents = incomingContentsByConcept[bConcept.id] ?: emptyList()
                    val existingLocalContents = existingContentsByConcept[localId] ?: emptyList()
                    val existingKeys = existingLocalContents.map { it.languageCode to it.canonicalKey }.toMutableSet()
                    val existingFaDedupeKeys = existingLocalContents
                        .filter { it.languageCode == "fa" }
                        .flatMap { TextUtilities.splitTranslations(it.text).ifEmpty { listOf(it.text) } }
                        .map { TextUtilities.persianDedupeKey(it) }
                        .filter { it.isNotEmpty() }
                        .toMutableSet()
                    var nextIndex = (existingLocalContents.maxOfOrNull { it.translationIndex } ?: -1) + 1

                    for (bc in bContents) {
                        val keyPair = bc.languageCode to bc.canonicalKey
                        if (bc.languageCode == "fa") {
                            val atomicParts = TextUtilities.splitTranslations(bc.text).ifEmpty { listOf(bc.text) }
                            for (part in atomicParts) {
                                val faKey = TextUtilities.persianDedupeKey(part)
                                if (faKey.isNotEmpty() && faKey !in existingFaDedupeKeys) {
                                    existingFaDedupeKeys.add(faKey)
                                    finalContentsToInsert.add(
                                        bc.copy(
                                            id = UUID.randomUUID().toString(),
                                            conceptId = localId,
                                            text = part,
                                            canonicalKey = TextUtilities.toCanonicalKey(part),
                                            translationIndex = nextIndex++
                                        )
                                    )
                                }
                            }
                        } else if (!existingKeys.contains(keyPair)) {
                            existingKeys.add(keyPair)
                            finalContentsToInsert.add(
                                bc.copy(
                                    id = UUID.randomUUID().toString(),
                                    conceptId = localId,
                                    translationIndex = nextIndex++
                                )
                            )
                        }
                    }
                }
            }

            // آماده‌سازی پیشرفت (LearningStates & DifficultyStates) با اعمال کامل RestoreContext
            val existingLearningStates = learningDao.getAllLearningStates().associateBy { it.conceptId to it.direction }
            val existingDifficultyStates = learningDao.getAllDifficultyStates().associateBy { it.conceptId to it.direction }

            val finalLearningStatesToInsert = mutableListOf<LearningStateEntity>()
            val finalDifficultyStatesToInsert = mutableListOf<DifficultyStateEntity>()

            // شناسه‌های معتبر مفاهیم (موجود یا در حال اضافه شدن) جهت جلوگیری از درج رکوردهای بی‌سرپرست
            // ISS-36: در حالت REPLACE، اگر فایل حاوی کلمات نبود (صرفاً پیشرفت)، شناسه‌های معتبر همان مفاهیم محلی موجودند
            val validConceptIds = if (isReplace) {
                if (hasVocabInData) {
                    finalConceptsToInsert.map { it.id }.toSet()
                } else {
                    existingConcepts.keys
                }
            } else {
                existingConcepts.keys + finalConceptsToInsert.map { it.id }.toSet()
            }

            // آماده‌سازی جدول واسط concept_categories با اعمال RestoreContext (Issue 1.4)
            val finalConceptCategoriesToInsert = mutableListOf<com.manidigit.yadin.data.local.entity.ConceptCategoryEntity>()
            for (cc in incomingConceptCategories) {
                val mappedCid = restoreContext.remapConceptId(cc.conceptId)
                if (validConceptIds.contains(mappedCid)) {
                    finalConceptCategoriesToInsert.add(
                        com.manidigit.yadin.data.local.entity.ConceptCategoryEntity(
                            conceptId = mappedCid,
                            categoryId = cc.categoryId
                        )
                    )
                }
            }

            val bDiffMap = incomingDifficultyStates.associateBy { it.conceptId to it.direction }
            val processedDiffKeys = mutableSetOf<Pair<String, CardDirection>>()

            fun mergeDifficultyEntry(
                mappedCid: String,
                bDs: DifficultyStateEntity,
                preferBackupOnEqualTs: Boolean
            ): DifficultyStateEntity {
                val pairKey = mappedCid to bDs.direction
                val localDs = existingDifficultyStates[pairKey]
                if (isReplace || localDs == null) {
                    return bDs.copy(
                        conceptId = mappedCid,
                        hasReachedVeryHard = bDs.hasReachedVeryHard || bDs.current == VocabularyDifficulty.VERY_HARD
                    )
                }
                val useBackup = when {
                    localDs.updatedAt > 0L && bDs.updatedAt > 0L -> bDs.updatedAt > localDs.updatedAt
                    bDs.updatedAt > 0L && localDs.updatedAt <= 0L -> true
                    localDs.updatedAt > 0L && bDs.updatedAt <= 0L -> false
                    else -> preferBackupOnEqualTs
                }
                val chosen = if (useBackup) bDs else localDs
                val permanentVh = localDs.hasReachedVeryHard ||
                    bDs.hasReachedVeryHard ||
                    chosen.current == VocabularyDifficulty.VERY_HARD
                return chosen.copy(
                    id = localDs.id,
                    conceptId = mappedCid,
                    hasReachedVeryHard = permanentVh,
                    updatedAt = maxOf(localDs.updatedAt, bDs.updatedAt)
                )
            }

            for (bLs in incomingLearningStates) {
                val mappedCid = restoreContext.remapConceptId(bLs.conceptId)
                if (!validConceptIds.contains(mappedCid)) {
                    // رکورد بدون مفهوم مرتبط رد می‌شود (طبق بخش ۶.۱۴ سند)
                    continue
                }

                val pairKey = mappedCid to bLs.direction
                val localLs = existingLearningStates[pairKey]
                val bDs = bDiffMap[bLs.conceptId to bLs.direction]

                if (isReplace) {
                    finalLearningStatesToInsert.add(bLs.copy(conceptId = mappedCid))
                    if (bDs != null) {
                        finalDifficultyStatesToInsert.add(mergeDifficultyEntry(mappedCid, bDs, true))
                        processedDiffKeys.add(pairKey)
                    }
                } else {
                    val bReps = maxOf(bLs.fsrsReps, bLs.sm2Repetitions)
                    val lReps = if (localLs != null) maxOf(localLs.fsrsReps, localLs.sm2Repetitions) else -1
                    val shouldUseBackup = when {
                        localLs == null -> true
                        localLs.lastReviewedDay == null && bLs.lastReviewedDay != null -> true
                        localLs.lastReviewedDay == null && bLs.lastReviewedDay == null ->
                            bLs.updatedAt > localLs.updatedAt || bLs.stage.ordinal > localLs.stage.ordinal
                        bLs.lastReviewedDay == null -> false
                        bLs.lastReviewedDay > localLs.lastReviewedDay!! -> true
                        bLs.lastReviewedDay == localLs.lastReviewedDay -> when {
                            bLs.updatedAt != localLs.updatedAt -> bLs.updatedAt > localLs.updatedAt
                            bReps != lReps -> bReps > lReps
                            else -> bLs.stage.ordinal > localLs.stage.ordinal
                        }
                        else -> false
                    }

                    if (shouldUseBackup) {
                        finalLearningStatesToInsert.add(bLs.copy(conceptId = mappedCid))
                    }
                    if (bDs != null) {
                        finalDifficultyStatesToInsert.add(mergeDifficultyEntry(mappedCid, bDs, shouldUseBackup))
                        processedDiffKeys.add(pairKey)
                    }
                }
            }

            // تضمین نگهداری سطوح دشواری در بکاپ‌های سفارشی یا مستقل از مراحل یادگیری
            for (bDs in incomingDifficultyStates) {
                val mappedCid = restoreContext.remapConceptId(bDs.conceptId)
                if (validConceptIds.contains(mappedCid)) {
                    val pairKey = mappedCid to bDs.direction
                    if (!processedDiffKeys.contains(pairKey)) {
                        val localDs = existingDifficultyStates[pairKey]
                        val preferBackup = localDs == null || (localDs.consecutiveCorrect == 0 && localDs.consecutiveWrong == 0)
                        finalDifficultyStatesToInsert.add(mergeDifficultyEntry(mappedCid, bDs, preferBackup))
                        processedDiffKeys.add(pairKey)
                    }
                }
            }

            // آماده‌سازی وضعیت یکپارچه کارت‌های کاربر (v5 UserCardStateEntity)
            val userCardStateDao = database.userCardStateDao()
            val existingUserCardStates = userCardStateDao.getAllActiveStates().associateBy { it.conceptId to it.direction }
            val pendingUserCardStatesToInsert = mutableListOf<UserCardStateEntity>()
            for (bUcs in incomingUserCardStates) {
                val mappedCid = restoreContext.remapConceptId(bUcs.conceptId)
                val pairKey = mappedCid to bUcs.direction
                val localUcs = existingUserCardStates[pairKey]
                if (isReplace || localUcs == null) {
                    pendingUserCardStatesToInsert.add(bUcs.copy(conceptId = mappedCid, deletedAt = null))
                } else {
                    val bReps = maxOf(bUcs.fsrsReps, bUcs.sm2Repetitions)
                    val lReps = maxOf(localUcs.fsrsReps, localUcs.sm2Repetitions)
                    val useBackupProgress = when {
                        localUcs.lastReviewedDay == null && bUcs.lastReviewedDay != null -> true
                        localUcs.lastReviewedDay != null && bUcs.lastReviewedDay == null -> false
                        localUcs.lastReviewedDay != null && bUcs.lastReviewedDay != null &&
                            bUcs.lastReviewedDay != localUcs.lastReviewedDay ->
                            bUcs.lastReviewedDay > localUcs.lastReviewedDay
                        bUcs.lastAttemptAt != localUcs.lastAttemptAt -> bUcs.lastAttemptAt > localUcs.lastAttemptAt
                        bUcs.updatedAt != localUcs.updatedAt -> bUcs.updatedAt > localUcs.updatedAt
                        bReps != lReps -> bReps > lReps
                        bUcs.stage.ordinal != localUcs.stage.ordinal -> bUcs.stage.ordinal > localUcs.stage.ordinal
                        else -> bUcs.rev > localUcs.rev
                    }
                    val chosen = if (useBackupProgress) bUcs else localUcs
                    val permanentVh = localUcs.hasReachedVeryHard ||
                        bUcs.hasReachedVeryHard ||
                        chosen.difficulty == VocabularyDifficulty.VERY_HARD
                    pendingUserCardStatesToInsert.add(
                        chosen.copy(
                            id = localUcs.id,
                            conceptId = mappedCid,
                            hasReachedVeryHard = permanentVh,
                            totalReviews = maxOf(localUcs.totalReviews, bUcs.totalReviews),
                            totalCorrect = maxOf(localUcs.totalCorrect, bUcs.totalCorrect),
                            lapses = maxOf(localUcs.lapses, bUcs.lapses),
                            rev = maxOf(localUcs.rev, bUcs.rev),
                            updatedAt = maxOf(localUcs.updatedAt, bUcs.updatedAt),
                            clientUpdatedAt = maxOf(localUcs.clientUpdatedAt, bUcs.clientUpdatedAt),
                            deletedAt = null
                        )
                    )
                }
            }

            // در صورتی که فایل حاوی کلمات بوده ولی رکوردهای پیشرفت نداشته، مراحل پیش‌فرض لایتنر فقط برای کلمات جدید یا پس از پاک‌سازی پیشرفت ایجاد می‌شوند
            if (incomingLearningStates.isEmpty() && hasVocabInData) {
                val today = ClockAndDayMath.todayDayString()
                val now = System.currentTimeMillis()
                val progressCleared = isReplace && hasProgressInData
                for (cid in validConceptIds) {
                    for (dir in listOf(CardDirection.NORMAL, CardDirection.REVERSE)) {
                        val pairKey = cid to dir
                        if (progressCleared || !existingLearningStates.containsKey(pairKey)) {
                            finalLearningStatesToInsert.add(
                                LearningStateEntity(
                                    id = UUID.randomUUID().toString(),
                                    conceptId = cid,
                                    direction = dir,
                                    stage = Stage.DAILY,
                                    nextReviewDay = today,
                                    lastReviewedDay = null,
                                    createdAt = now,
                                    updatedAt = now
                                )
                            )
                        }
                    }
                }
            }

            // آماده‌سازی تاریخچه و جلسات مرور
            val existingHistory = reviewSessionDao.getAllHistory()
            val existingAttemptIds = existingHistory.map { it.reviewAttemptId }.toSet()
            val existingSessionIds = reviewSessionDao.getAllSessions().map { it.id }.toSet()

            val finalHistoryToInsert = mutableListOf<ReviewHistoryEntity>()
            val finalSessionsToInsert = mutableListOf<ReviewSessionEntity>()
            val finalSessionItemsToInsert = mutableListOf<ReviewSessionItemEntity>()

            for (h in incomingHistoryList) {
                val mappedCid = restoreContext.remapConceptId(h.conceptId)
                if (!validConceptIds.contains(mappedCid)) continue
                if (isReplace || !existingAttemptIds.contains(h.reviewAttemptId)) {
                    finalHistoryToInsert.add(h.copy(conceptId = mappedCid))
                }
            }

            for (s in incomingSessionsList) {
                if (isReplace || !existingSessionIds.contains(s.id)) {
                    finalSessionsToInsert.add(s)
                }
            }

            for (si in incomingSessionItemsList) {
                val mappedCid = restoreContext.remapConceptId(si.conceptId)
                if (!validConceptIds.contains(mappedCid)) continue
                finalSessionItemsToInsert.add(si.copy(conceptId = mappedCid))
            }

            // آماده‌سازی دستاوردها و تنظیمات
            val existingSettings = settingsDao.getAllSettings().associateBy { it.key }
            val finalSettingsToInsert = mutableListOf<SettingEntity>()

            for (st in incomingSettingsList) {
                // کلید seedImported هرگز در بازیابی بازنویسی نمی‌شود
                if (st.key == "seedImported") continue
                if (isReplace || !existingSettings.containsKey(st.key)) {
                    finalSettingsToInsert.add(st)
                }
            }

            // آماده‌سازی روابط کلمات و مخزن کلمات مهم با اعمال RestoreContext
            val relationDao = database.conceptRelationDao()
            val focusDao = database.focusConceptDao()

            val existingRelationTuples = if (!isReplace) {
                relationDao.getAllRelations()
                    .map { BilingualCatalogSupport.canonicalizeRelation(it) }
                    .map { Triple(it.sourceConceptId, it.targetConceptId, it.relationType) }
                    .toHashSet()
            } else {
                mutableSetOf()
            }
            val finalRelationsToInsert = mutableListOf<ConceptRelationEntity>()
            for (rel in incomingRelationsList) {
                val mappedSrc = restoreContext.remapConceptId(rel.sourceConceptId)
                val mappedTgt = restoreContext.remapConceptId(rel.targetConceptId)
                if (mappedSrc == mappedTgt) continue
                if (!validConceptIds.contains(mappedSrc) || !validConceptIds.contains(mappedTgt)) continue
                val canonicalRel = BilingualCatalogSupport.canonicalizeRelation(
                    rel.copy(
                        sourceConceptId = mappedSrc,
                        targetConceptId = mappedTgt
                    )
                )
                val tuple = Triple(canonicalRel.sourceConceptId, canonicalRel.targetConceptId, canonicalRel.relationType)
                if (isReplace || existingRelationTuples.add(tuple)) {
                    finalRelationsToInsert.add(canonicalRel)
                }
            }

            val existingFocusMap = if (!isReplace) {
                focusDao.getAllFocusConcepts().associateBy { it.conceptId }
            } else {
                emptyMap()
            }
            val finalFocusToInsert = mutableListOf<FocusConceptEntity>()
            for (fc in incomingFocusList) {
                val mappedCid = restoreContext.remapConceptId(fc.conceptId)
                if (!validConceptIds.contains(mappedCid)) continue
                val existingFc = existingFocusMap[mappedCid]
                if (isReplace || existingFc == null || fc.updatedAt > existingFc.updatedAt) {
                    finalFocusToInsert.add(fc.copy(conceptId = mappedCid))
                }
            }

            // گام ۴: اعمال دسته‌ای و اتمیک تغییرات درون یک تراکنش واحد دیتابیس
            onProgress(0.85f, tr("در حال ثبت اتمیک اطلاعات در دیتابیس...", "Writing data atomically to database..."))
            database.withTransaction {
                val translationDao = database.translationDao()
                val isVocabOnlyReplace = isReplace && hasVocabInData && !hasProgressInData
                if (isReplace) {
                    // پاک‌سازی کلمات: در حالت کلمه‌محور بدون پیشرفت (isVocabOnlyReplace) از clearConcepts() استفاده نمی‌کنیم
                    // چون ON DELETE CASCADE تمام جداول پیشرفت و تاریخچه را نابود می‌کند!
                    if (hasVocabInData) {
                        relationDao.clearAllRelations()
                        if (incomingFocusList.isNotEmpty() || !isVocabOnlyReplace) {
                            focusDao.clearAllFocusConcepts()
                        }
                        translationDao.clearAllTranslations()
                        conceptDao.clearContents()
                        conceptDao.clearConceptCategories()
                        if (!isVocabOnlyReplace) {
                            conceptDao.clearConcepts()
                        }
                        conceptDao.clearCustomCategories()
                    }
                    // رفع نقص بحرانی ISS-17: پاک‌سازی جداول پیشرفت صرفاً در صورتی مجاز است که
                    // فایل پشتیبان انتخاب‌شده واقعاً حاوی رکوردهای پیشرفت باشد!
                    if (hasProgressInData) {
                        learningDao.clearLearningStates()
                        learningDao.clearDifficultyStates()
                        userCardStateDao.clearAll()
                        reviewSessionDao.clearHistory()
                        reviewSessionDao.clearSessions()
                        reviewSessionDao.clearSessionItems()
                        if (incomingFocusList.isNotEmpty()) {
                            focusDao.clearAllFocusConcepts()
                        }
                    } else if (hasVocabInData) {
                        val incomingEsIds = finalConceptsToInsert.map { it.id }.toSet()
                        val removedEsIds = existingConcepts.keys - incomingEsIds
                        if (removedEsIds.isNotEmpty()) {
                            removedEsIds.toList().chunked(500).forEach { chunk ->
                                conceptDao.deleteConceptsPermanently(chunk)
                            }
                        }
                        learningDao.deleteOrphanLearningStates()
                        learningDao.deleteOrphanDifficultyStates()
                        reviewSessionDao.deleteOrphanHistory()
                        reviewSessionDao.deleteOrphanSessionItems()
                    }
                }

                // فعال‌سازی مجدد مفاهیم غیرفعال
                reactivatedConceptIds.forEach { conceptDao.reactivateConcept(it) }

                // Populate ES fullText before inserting restored concepts
                val restoredEsFullTextById = HashMap<String, String>()
                for (ct in finalContentsToInsert) {
                    if (ct.languageCode.equals("fa", ignoreCase = true)) continue
                    if (restoredEsFullTextById.containsKey(ct.conceptId)) continue
                    val cleaned = TextUtilities.cleanText(ct.text).take(1024)
                    if (cleaned.isNotEmpty()) restoredEsFullTextById[ct.conceptId] = cleaned
                }
                val normalizedConceptsToInsert = finalConceptsToInsert.map { c ->
                    c.copy(
                        languageCode = "es",
                        fullText = restoredEsFullTextById[c.id] ?: c.fullText
                    )
                }

                // درج کلمات و دسته‌ها به صورت دسته‌ای (Batch 500) بدون فعال کردن ON DELETE CASCADE روی کلمات حفظ‌شده
                categoriesList.chunked(500).forEach { conceptDao.insertCategories(it) }
                if (isVocabOnlyReplace) {
                    val existingIds = existingConcepts.keys
                    val conceptsToUpdate = normalizedConceptsToInsert.filter { it.id in existingIds }
                    val newConceptsToInsert = normalizedConceptsToInsert.filter { it.id !in existingIds }
                    conceptsToUpdate.chunked(500).forEach { conceptDao.updateConcepts(it) }
                    newConceptsToInsert.chunked(500).forEach { conceptDao.insertConceptsIgnore(it) }
                } else {
                    normalizedConceptsToInsert.chunked(500).forEach { conceptDao.insertConcepts(it) }
                }
                finalContentsToInsert.chunked(500).forEach { conceptDao.insertContents(it) }

                // Dual-maintain deduplicated FA concepts and explicit translation links (with legacy contents fallback)
                if (
                    incomingFaConcepts.isNotEmpty() ||
                    incomingTranslations.isNotEmpty() ||
                    finalContentsToInsert.any { it.languageCode.equals("fa", ignoreCase = true) }
                ) {
                    val now = System.currentTimeMillis()
                    val conceptsById = HashMap<String, ConceptEntity>(
                        (if (isReplace) 0 else existingConcepts.size) + normalizedConceptsToInsert.size
                    )
                    if (!isReplace) {
                        conceptsById.putAll(existingConcepts)
                    }
                    for (c in normalizedConceptsToInsert) conceptsById[c.id] = c

                    val faById = HashMap<String, ConceptEntity>()
                    val faByScopeText = HashMap<Pair<String, String>, ConceptEntity>()
                    val occupiedIds = HashSet<String>(conceptsById.keys)
                    for (sc in listOf("global", "personal")) {
                        for (fa in translationDao.getFaConceptsByScope(sc)) {
                            faById[fa.id] = fa
                            fa.fullText?.let { faByScopeText[sc to it] = fa }
                            occupiedIds.add(fa.id)
                        }
                    }

                    val existingFaIds = faById.keys.toSet()
                    val seenOrSynthesizedFaIds = HashSet<String>()
                    val faToUpdate = mutableListOf<ConceptEntity>()
                    val newFaConcepts = LinkedHashMap<String, ConceptEntity>()

                    for (bFa in incomingFaConcepts) {
                        val mappedFaId = restoreContext.remapConceptId(bFa.id)
                        val cleanedFa = bFa.fullText?.let { TextUtilities.cleanText(it).take(1024) } ?: continue
                        if (cleanedFa.isEmpty()) continue
                        val scope = if (bFa.scope == "global") "global" else "personal"
                        val existingFa = faById[mappedFaId]
                        if (existingFa != null) {
                            seenOrSynthesizedFaIds.add(mappedFaId)
                            val resolvedFa = if (isReplace) {
                                bFa.copy(
                                    id = mappedFaId,
                                    scope = scope,
                                    languageCode = "fa",
                                    fullText = cleanedFa
                                )
                            } else {
                                val updatedActive = if (!existingFa.active && bFa.active) true else existingFa.active
                                if (updatedActive != existingFa.active) {
                                    existingFa.copy(active = true, updatedAt = now)
                                } else {
                                    existingFa
                                }
                            }
                            if (resolvedFa != existingFa) {
                                faToUpdate.add(resolvedFa)
                                faById[mappedFaId] = resolvedFa
                                faByScopeText[resolvedFa.scope to cleanedFa] = resolvedFa
                            }
                        } else if (mappedFaId !in conceptsById) {
                            val resolvedId = if (mappedFaId in occupiedIds) {
                                val seedKey = BilingualCatalogSupport.scopeSeedKey(scope)
                                BilingualCatalogSupport.deterministicUuidV5(
                                    "yadin:deterministic:fa-alt:$seedKey:$cleanedFa"
                                )
                            } else {
                                mappedFaId
                            }
                            occupiedIds.add(resolvedId)
                            seenOrSynthesizedFaIds.add(resolvedId)
                            val insertedFa = bFa.copy(
                                id = resolvedId,
                                scope = scope,
                                languageCode = "fa",
                                fullText = cleanedFa
                            )
                            faById[resolvedId] = insertedFa
                            faByScopeText[scope to cleanedFa] = insertedFa
                            newFaConcepts[resolvedId] = insertedFa
                        }
                    }

                    val translationsToUpsert = LinkedHashMap<Triple<String, String, String>, TranslationEntity>()
                    val explicitTranslationKeys = HashSet<Triple<String, String, String>>()
                    val usedTranslationIds = HashSet<String>()

                    for (bTr in incomingTranslations) {
                        if (bTr.deletedAt != null) continue
                        val mappedEsId = restoreContext.remapConceptId(bTr.esId)
                        val esConcept = conceptsById[mappedEsId] ?: continue
                        val mappedFaId = restoreContext.remapConceptId(bTr.faId)
                        val faConcept = faById[mappedFaId] ?: continue
                        val scope = if (bTr.scope == "global" || esConcept.scope == "global") "global" else "personal"
                        val trKey = Triple(scope, esConcept.id, faConcept.id)
                        explicitTranslationKeys.add(trKey)
                        val existingTr = if (!isReplace) {
                            translationDao.findByEndpoints(scope, esConcept.id, faConcept.id)
                        } else {
                            null
                        }
                        val resolvedId = when {
                            existingTr != null -> existingTr.id
                            usedTranslationIds.add(bTr.id) -> bTr.id
                            else -> BilingualCatalogSupport.deterministicTranslationId(scope, esConcept.id, faConcept.id)
                        }
                        val cleanNote = bTr.note?.trim()?.takeIf { it.isNotEmpty() }
                        val cleanExample = bTr.example?.trim()?.takeIf { it.isNotEmpty() }
                        if (existingTr == null) {
                            translationsToUpsert[trKey] = bTr.copy(
                                id = resolvedId,
                                esId = esConcept.id,
                                faId = faConcept.id,
                                scope = scope,
                                note = cleanNote,
                                example = cleanExample,
                                deletedAt = null
                            )
                        } else {
                            translationsToUpsert[trKey] = existingTr.copy(
                                note = existingTr.note ?: cleanNote,
                                example = existingTr.example ?: cleanExample,
                                updatedAt = maxOf(existingTr.updatedAt, bTr.updatedAt),
                                deletedAt = null
                            )
                        }
                    }

                    for (ct in finalContentsToInsert) {
                        if (!ct.languageCode.equals("fa", ignoreCase = true)) continue
                        val esConcept = conceptsById[ct.conceptId] ?: continue
                        val cleanedFa = TextUtilities.cleanText(ct.text).take(1024)
                        if (cleanedFa.isEmpty()) continue
                        val scope = if (esConcept.scope == "global") "global" else "personal"
                        val key = scope to cleanedFa
                        val existingFa = faByScopeText[key]
                        val faId = if (existingFa != null) {
                            seenOrSynthesizedFaIds.add(existingFa.id)
                            existingFa.id
                        } else {
                            var candidateId = BilingualCatalogSupport.deterministicFaConceptId(scope, cleanedFa)
                            if (candidateId in occupiedIds) {
                                val seedKey = BilingualCatalogSupport.scopeSeedKey(scope)
                                candidateId = BilingualCatalogSupport.deterministicUuidV5(
                                    "yadin:deterministic:fa-alt:$seedKey:$cleanedFa"
                                )
                            }
                            occupiedIds.add(candidateId)
                            seenOrSynthesizedFaIds.add(candidateId)
                            val newFa = ConceptEntity(
                                id = candidateId,
                                entryType = EntryType.WORD,
                                categoryId = null,
                                active = esConcept.active,
                                createdAt = esConcept.createdAt,
                                updatedAt = now,
                                grammarRole = null,
                                isNegative = false,
                                scope = scope,
                                priorityStage = null,
                                languageCode = "fa",
                                fullText = cleanedFa
                            )
                            faById[candidateId] = newFa
                            faByScopeText[key] = newFa
                            newFaConcepts[candidateId] = newFa
                            candidateId
                        }
                        val trKey = Triple(scope, esConcept.id, faId)
                        val cleanNote = ct.note?.trim()?.takeIf { it.isNotEmpty() }
                        val prevTr = translationsToUpsert[trKey]
                        if (prevTr == null) {
                            val existingTr = if (!isReplace) {
                                translationDao.findByEndpoints(scope, esConcept.id, faId)
                            } else {
                                null
                            }
                            if (existingTr == null) {
                                translationsToUpsert[trKey] = TranslationEntity(
                                    id = BilingualCatalogSupport.deterministicTranslationId(scope, esConcept.id, faId),
                                    esId = esConcept.id,
                                    faId = faId,
                                    esOrder = ct.translationIndex,
                                    faOrder = 0,
                                    note = cleanNote,
                                    example = null,
                                    source = if (scope == "global") "SEED" else "USER",
                                    scope = scope,
                                    createdAt = esConcept.createdAt,
                                    updatedAt = now,
                                    deletedAt = if (esConcept.active) null else now
                                )
                            } else {
                                translationsToUpsert[trKey] = existingTr.copy(
                                    note = existingTr.note ?: cleanNote,
                                    deletedAt = if (esConcept.active) null else existingTr.deletedAt
                                )
                            }
                        } else if (trKey in explicitTranslationKeys) {
                            if (prevTr.note == null && cleanNote != null) {
                                translationsToUpsert[trKey] = prevTr.copy(note = cleanNote)
                            }
                        } else {
                            translationsToUpsert[trKey] = prevTr.copy(
                                esOrder = minOf(prevTr.esOrder, ct.translationIndex),
                                note = prevTr.note ?: cleanNote
                            )
                        }
                    }

                    if (faToUpdate.isNotEmpty()) {
                        faToUpdate.chunked(500).forEach { conceptDao.updateConcepts(it) }
                    }
                    if (newFaConcepts.isNotEmpty()) {
                        newFaConcepts.values.toList().chunked(500).forEach { conceptDao.insertConceptsIgnore(it) }
                    }
                    if (translationsToUpsert.isNotEmpty()) {
                        translationsToUpsert.values.toList().chunked(500).forEach { translationDao.upsertTranslations(it) }
                    }
                    if (isVocabOnlyReplace && incomingFaConcepts.isNotEmpty()) {
                        val removedFaIds = existingFaIds - seenOrSynthesizedFaIds
                        if (removedFaIds.isNotEmpty()) {
                            removedFaIds.toList().chunked(500).forEach { chunk ->
                                conceptDao.deleteConceptsPermanently(chunk)
                            }
                        }
                    }
                }

                finalConceptCategoriesToInsert.distinct().chunked(500).forEach { conceptDao.insertConceptCategories(it) }
                finalRelationsToInsert.distinctBy { Triple(it.sourceConceptId, it.targetConceptId, it.relationType) }
                    .chunked(500)
                    .forEach { relationDao.upsertRelations(it) }

                // درج مراحل لایتنر، دشواری، وضعیت یکپارچه کارت (v5) و مخزن کلمات مهم
                finalLearningStatesToInsert.chunked(500).forEach { learningDao.insertLearningStates(it) }
                finalDifficultyStatesToInsert.chunked(500).forEach { learningDao.insertDifficultyStates(it) }
                if (pendingUserCardStatesToInsert.isNotEmpty()) {
                    val activeFaIds = (translationDao.getFaConceptsByScope("global") +
                        translationDao.getFaConceptsByScope("personal"))
                        .map { it.id }
                        .toSet()
                    val allValidUcsConceptIds = validConceptIds + activeFaIds
                    val finalUserCardStatesToInsert = pendingUserCardStatesToInsert.filter {
                        it.conceptId in allValidUcsConceptIds
                    }
                    finalUserCardStatesToInsert.chunked(500).forEach { userCardStateDao.upsertAll(it) }
                }
                finalFocusToInsert.chunked(500).forEach { focusDao.upsertFocusConcepts(it) }

                // درج تاریخچه و جلسات مرور (با Upsert ایمن بدون فعال کردن CASCADE)
                finalSessionsToInsert.chunked(500).forEach { reviewSessionDao.upsertSessionsSafe(it) }
                finalSessionItemsToInsert.chunked(500).forEach { reviewSessionDao.insertSessionItems(it) }
                finalHistoryToInsert.chunked(500).forEach { reviewSessionDao.insertHistoryItems(it) }

                // به‌روزرسانی دستاوردها به صورت اجتماع (Union) - حل نقص ISS-37
                val existingAchievements = achievementDao.getAllAchievements().associateBy { it.id }
                incomingAchievementsList.forEach { (id, pair) ->
                    val (unlockedAt, progress) = pair
                    val existing = existingAchievements[id]
                    if (unlockedAt != null) {
                        val finalUnlockedAt = if (existing?.unlockedAt != null) minOf(existing.unlockedAt, unlockedAt) else unlockedAt
                        achievementDao.unlock(id, finalUnlockedAt)
                    }
                    val currentLocalProgress = existing?.progress ?: 0
                    val finalProgress = maxOf(currentLocalProgress, progress)
                    if (finalProgress > 0) {
                        achievementDao.updateProgress(id, finalProgress)
                    }
                }

                // ثبت تنظیمات
                finalSettingsToInsert.forEach { settingsDao.setSetting(it) }
            }

            onProgress(1.0f, tr("بازیابی داده‌ها با موفقیت کامل انجام شد", "Data restored successfully"))
            Result.success(tr("اطلاعات پشتیبان با موفقیت بازیابی شدند", "Backup data restored successfully"))
        } catch (e: Exception) {
            e.printStackTrace()
            Result.failure(e)
        }
    }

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
