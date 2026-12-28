package com.manidigit.yadin.data.repository

import android.content.Context
import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.dao.SettingsDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Streaming JSON backup serializer extracted from BackupRepository.kt.
 * Keeps bilingual persianConcepts/translations export and schema versioning in one place.
 */
internal class BackupJsonExporter(
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val settingsDao: SettingsDao,
    private val achievementDao: AchievementDao,
    private val tr: (fa: String, en: String) -> String,
    private val context: Context? = null
) {

    suspend fun writeBackupJsonWithOptions(
        writer: java.io.Writer,
        options: BackupOptions,
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ) = withContext(Dispatchers.IO) {
        onProgress(0.1f, tr("در حال آماده‌سازی داده‌های پشتیبان...", "Preparing backup data..."))

        val jsonWriter = JsonStreamWriter(writer)
        jsonWriter.beginObject()
        jsonWriter.name("format").value("yadin-backup")
        jsonWriter.name("schemaVersion").value(BackupRepository.CURRENT_SUPPORTED_SCHEMA_VERSION.toLong())
        val utcFormat = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
            timeZone = java.util.TimeZone.getTimeZone("UTC")
        }
        jsonWriter.name("exportedAt").value(utcFormat.format(Date()))
        jsonWriter.name("backupType").value(if (options.fullBackup) "FULL" else "CUSTOM")

        jsonWriter.name("options").beginObject()
        jsonWriter.name("includeVocabulary").value(options.includeVocabulary)
        jsonWriter.name("includeCategories").value(options.includeCategories)
        jsonWriter.name("includeFocusWords").value(options.includeFocusWords)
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
            val userCardStates = database.userCardStateDao().getAllStates()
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
                if (ucs.deletedAt != null) {
                    jsonWriter.name("deletedAt").value(ucs.deletedAt)
                } else {
                    jsonWriter.name("deletedAt").nullValue()
                }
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
                jsonWriter.name("createdAt").value(ls.createdAt)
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

        if (options.includeProcessHistory || options.includeStreakAndProgress) {
            onProgress(0.75f, tr("استخراج تاریخچه جلسات و آمار روزانه...", "Exporting session history and daily progress..."))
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

            if (options.includeProcessHistory) {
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
        }

        if (options.includeSettings || options.includeStreakAndProgress) {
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

        if (options.includeFocusWords) {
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

            val relatedEntries = context
                ?.getSharedPreferences("related_review", Context.MODE_PRIVATE)
                ?.all
                ?.mapNotNull { (k, v) -> (v as? Boolean)?.let { k to it } }
                ?: emptyList()
            if (relatedEntries.isNotEmpty()) {
                jsonWriter.name("localPreferences").beginObject()
                jsonWriter.name("relatedReview").beginObject()
                relatedEntries.forEach { (k, v) ->
                    jsonWriter.name(k).value(v)
                }
                jsonWriter.endObject()
                jsonWriter.endObject()
            }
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
}
