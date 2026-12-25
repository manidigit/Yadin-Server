package com.manidigit.yadin.data.repository

import android.content.Context
import android.util.JsonReader
import androidx.room.withTransaction
import com.manidigit.yadin.BuildConfig
import com.manidigit.yadin.R
import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.AchievementEntity
import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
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
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService
import com.manidigit.yadin.domain.model.AchievementId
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
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.io.InputStreamReader
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

class SeedImporter(
    private val context: Context,
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val achievementDao: AchievementDao,
    private val settingsDao: com.manidigit.yadin.data.local.dao.SettingsDao = database.settingsDao(),
    private val syncOutboxRecorder: com.manidigit.yadin.data.sync.SyncOutboxRecorder? = null,
    private val vocabularyCorrectionRepository: VocabularyCorrectionRepository? = null
) {
    private val corrections by lazy {
        vocabularyCorrectionRepository ?: VocabularyCorrectionRepository(
            database,
            conceptDao,
            learningDao,
            syncOutboxRecorder
        ) {
            val am = context.assets
            (am.list("corrections") ?: emptyArray()).filter { it.endsWith(".json") }.sorted().map { name ->
                am.open("corrections/$name").bufferedReader(Charsets.UTF_8).use { it.readText() }
            }
        }
    }

    companion object {
        val CURRENT_SEED_VERSION: String = BuildConfig.BUNDLED_SEED_VERSION
        val CURRENT_BUNDLED_SEED_REVISION: Int = BuildConfig.BUNDLED_SEED_REVISION
        const val SETTING_SEED_IMPORTED = "seedImported"
        const val SETTING_SEED_VERSION = "seedVersion"
        const val SETTING_SEED_REVISION = "seedRevision"
        const val SETTING_FA_INDEPENDENT_DIFF_VERSION = "fa_independent_difficulty_v1"
        private const val TARGET_FA_INDEPENDENT_DIFF_VERSION = "v1"

        /**
         * تعیین نیاز به همگام‌سازی مجدد بذر داخلی:
         * - اگر پایگاه‌داده کاملاً خالی باشد (`totalCount == 0`) یا بازبینی نصب‌شده قدیمی‌تر از بذر داخلی باشد؛
         * - یا اگر کاربر روی بازبینی فعلی است اما `seedVersion` نامنطبق با نسخه بذر داخلی است.
         * در بازبینی‌های بالاتر از بذر داخلی هرگز بازنویسی انجام نمی‌شود و کاهش تعداد کلمات در اثر ادغام/حذف محلی
         * دیگر باعث بارگذاری مجدد بذر نمی‌شود.
         */
        internal fun shouldReimportForSeedUpgrade(
            totalCount: Int,
            installedVersion: String?,
            installedRevision: Int
        ): Boolean {
            if (totalCount == 0) return true
            if (installedRevision < CURRENT_BUNDLED_SEED_REVISION) return true
            if (installedRevision == CURRENT_BUNDLED_SEED_REVISION &&
                installedVersion != CURRENT_SEED_VERSION
            ) {
                return true
            }
            return false
        }
    }

    suspend fun isDatabaseEmpty(): Boolean = withContext(Dispatchers.IO) {
        conceptDao.getTotalConceptCount() == 0
    }

    /**
     * نسخه و شماره بازبینی (Revision) بانک کلمات نصب‌شده را برمی‌گرداند.
     * در دستگاه‌هایی که پیش از افزودن کلید seedRevision نصب شده‌اند، در صورت تطابق نسخه بذر،
     * شماره بازبینی برابر با بذر داخلی فعلی در نظر گرفته می‌شود.
     */
    suspend fun getInstalledSeedInfo(): Pair<String, Int> = withContext(Dispatchers.IO) {
        val storedVersion = settingsDao.getSetting(SETTING_SEED_VERSION)
        val storedRevision = settingsDao.getSetting(SETTING_SEED_REVISION)?.toIntOrNull()
        if (storedRevision != null) {
            return@withContext (storedVersion ?: CURRENT_SEED_VERSION) to storedRevision
        }
        val alreadyImported = settingsDao.getSetting(SETTING_SEED_IMPORTED) == "true"
        if (alreadyImported && storedVersion == CURRENT_SEED_VERSION) {
            return@withContext CURRENT_SEED_VERSION to CURRENT_BUNDLED_SEED_REVISION
        }
        (storedVersion ?: CURRENT_SEED_VERSION) to 0
    }

    suspend fun shouldImportSeed(): Boolean = withContext(Dispatchers.IO) {
        val totalCount = conceptDao.getTotalConceptCount()
        val (installedVersion, installedRevision) = getInstalledSeedInfo()
        if (shouldReimportForSeedUpgrade(totalCount, installedVersion, installedRevision)) {
            return@withContext true
        }
        val alreadyImported = settingsDao.getSetting(SETTING_SEED_IMPORTED) == "true"
        if (alreadyImported) {
            // هم‌ترازسازی یک‌باره کلید seedRevision برای نسخه‌های قدیمی‌تر بدون اجرای مجدد همگام‌سازی
            if (settingsDao.getSetting(SETTING_SEED_REVISION) == null) {
                settingsDao.setSetting(SettingEntity(SETTING_SEED_REVISION, installedRevision.toString()))
            }
            val learningCount = learningDao.getLearningStateCount()
            val difficultyCount = learningDao.getDifficultyStateCount()
            if (learningCount < totalCount * 2 || difficultyCount < totalCount * 2) {
                repairMissingStatesQuickly()
            }
            return@withContext false
        }
        totalCount == 0
    }

    private suspend fun repairMissingStatesQuickly() {
        try {
            val esConceptIds = conceptDao.getAllConcepts().map { it.id }
            val faConcepts = conceptDao.getConceptsByLanguage("fa").filter { it.active }
            val existingLearningKeys = learningDao.getAllLearningStates()
                .map { it.conceptId to it.direction }
                .toSet()
            val existingDiffKeys = learningDao.getAllDifficultyStates()
                .map { it.conceptId to it.direction }
                .toSet()

            val now = System.currentTimeMillis()
            val today = ClockAndDayMath.todayDayString()
            val missingLearningBatch = mutableListOf<LearningStateEntity>()
            val missingDiffBatch = mutableListOf<DifficultyStateEntity>()

            for (cid in esConceptIds) {
                for (dir in listOf(CardDirection.NORMAL, CardDirection.REVERSE)) {
                    val key = cid to dir
                    if (key !in existingLearningKeys) {
                        missingLearningBatch.add(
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
                    if (key !in existingDiffKeys) {
                        missingDiffBatch.add(
                            DifficultyStateEntity(
                                id = UUID.randomUUID().toString(),
                                conceptId = cid,
                                direction = dir,
                                current = VocabularyDifficulty.EASY
                            )
                        )
                    }
                }
            }

            for (fa in faConcepts) {
                val key = fa.id to CardDirection.REVERSE
                if (key !in existingLearningKeys) {
                    missingLearningBatch.add(
                        LearningStateEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = fa.id,
                            direction = CardDirection.REVERSE,
                            stage = Stage.DAILY,
                            nextReviewDay = today,
                            lastReviewedDay = null,
                            createdAt = now,
                            updatedAt = now
                        )
                    )
                }
                if (key !in existingDiffKeys) {
                    val diff = com.manidigit.yadin.domain.algorithm.PersianDifficultyClassifier.classify(
                        text = fa.fullText,
                        entryType = fa.entryType,
                        grammarRole = fa.grammarRole,
                        isNegative = fa.isNegative
                    ).defaultDifficulty
                    missingDiffBatch.add(
                        DifficultyStateEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = fa.id,
                            direction = CardDirection.REVERSE,
                            current = diff,
                            hasReachedVeryHard = diff == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                }
            }

            if (missingLearningBatch.isNotEmpty() || missingDiffBatch.isNotEmpty()) {
                database.withTransaction {
                    missingLearningBatch.chunked(1000).forEach {
                        learningDao.insertLearningStatesIgnore(it)
                    }
                    missingDiffBatch.chunked(1000).forEach {
                        learningDao.insertDifficultyStatesIgnore(it)
                    }
                }
            }
        } catch (_: Exception) {
        }
    }

    /**
     * مقداردهی و هم‌ترازسازی یک‌باره سطح دشواری مستقل کلمات فارسی برای جهت معکوس (فارسی به اسپانیایی)
     * فقط برای ردیف‌های تمرین‌نشده، بدون دست‌زدن به سابقه مطالعه یا داده‌های اسپانیایی.
     */
    suspend fun backfillIndependentPersianDifficultyIfNeeded(force: Boolean = false): Int = withContext(Dispatchers.IO) {
        try {
            if (!force && settingsDao.getSetting(SETTING_FA_INDEPENDENT_DIFF_VERSION) == TARGET_FA_INDEPENDENT_DIFF_VERSION) {
                return@withContext 0
            }
            val faConcepts = conceptDao.getConceptsByLanguage("fa").filter { it.active }
            if (faConcepts.isEmpty()) return@withContext 0

            val reverseLearningByFaId = learningDao.getAllLearningStates()
                .asSequence()
                .filter { it.direction == CardDirection.REVERSE }
                .associateBy { it.conceptId }
            val reverseDiffByFaId = learningDao.getAllDifficultyStates()
                .asSequence()
                .filter { it.direction == CardDirection.REVERSE }
                .associateBy { it.conceptId }

            val now = System.currentTimeMillis()
            val today = ClockAndDayMath.todayDayString()
            val faConceptsToUpdate = mutableListOf<ConceptEntity>()
            val learningToInsert = mutableListOf<LearningStateEntity>()
            val diffToInsert = mutableListOf<DifficultyStateEntity>()
            val diffToUpdate = mutableListOf<DifficultyStateEntity>()

            for (fa in faConcepts) {
                val classified = com.manidigit.yadin.domain.algorithm.PersianDifficultyClassifier.classify(
                    text = fa.fullText,
                    entryType = fa.entryType,
                    grammarRole = fa.grammarRole,
                    isNegative = fa.isNegative
                )
                val targetEntryType = runCatching { EntryType.valueOf(classified.entryType) }
                    .getOrDefault(fa.entryType)
                val needsStageFill = fa.priorityStage == null && classified.priorityStage != null
                val needsTypeFill = fa.entryType == EntryType.WORD && targetEntryType != EntryType.WORD
                if (needsStageFill || needsTypeFill) {
                    faConceptsToUpdate.add(
                        fa.copy(
                            priorityStage = fa.priorityStage ?: classified.priorityStage,
                            entryType = if (needsTypeFill) targetEntryType else fa.entryType,
                            updatedAt = now
                        )
                    )
                }

                val ls = reverseLearningByFaId[fa.id]
                if (ls == null) {
                    learningToInsert.add(
                        LearningStateEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = fa.id,
                            direction = CardDirection.REVERSE,
                            stage = Stage.DAILY,
                            nextReviewDay = today,
                            lastReviewedDay = null,
                            createdAt = now,
                            updatedAt = now
                        )
                    )
                }

                val isUnpracticed = ls == null || (
                    ls.lastReviewedDay == null &&
                        ls.sm2Repetitions == 0 &&
                        ls.fsrsReps == 0 &&
                        ls.stage == Stage.DAILY
                    )
                val ds = reverseDiffByFaId[fa.id]
                val targetDiff = classified.defaultDifficulty
                if (ds == null) {
                    diffToInsert.add(
                        DifficultyStateEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = fa.id,
                            direction = CardDirection.REVERSE,
                            current = targetDiff,
                            hasReachedVeryHard = targetDiff == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                } else if (isUnpracticed &&
                    ds.consecutiveCorrect == 0 &&
                    ds.consecutiveWrong == 0 &&
                    !ds.hasReachedVeryHard &&
                    ds.current == VocabularyDifficulty.EASY &&
                    targetDiff != VocabularyDifficulty.EASY
                ) {
                    diffToUpdate.add(
                        ds.copy(
                            current = targetDiff,
                            hasReachedVeryHard = targetDiff == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                }
            }

            database.withTransaction {
                if (faConceptsToUpdate.isNotEmpty()) {
                    faConceptsToUpdate.chunked(500).forEach { conceptDao.updateConcepts(it) }
                }
                if (learningToInsert.isNotEmpty()) {
                    learningToInsert.chunked(1000).forEach { learningDao.insertLearningStatesIgnore(it) }
                }
                if (diffToInsert.isNotEmpty()) {
                    diffToInsert.chunked(1000).forEach { learningDao.insertDifficultyStatesIgnore(it) }
                }
                if (diffToUpdate.isNotEmpty()) {
                    diffToUpdate.chunked(1000).forEach { learningDao.insertDifficultyStates(it) }
                }
                settingsDao.setSetting(
                    SettingEntity(SETTING_FA_INDEPENDENT_DIFF_VERSION, TARGET_FA_INDEPENDENT_DIFF_VERSION)
                )
            }
            diffToInsert.size + diffToUpdate.size
        } catch (_: Exception) {
            0
        }
    }

    /**
     * ترمیم خودکار کاتالوگ دوزبانه (مفاهیم فارسی و جدول translations) در دستگاه‌هایی که پیش‌تر
     * با نسخه قدیمی‌تر بذر نصب شده‌اند، بدون دست‌زدن به سابقه مطالعه یا داده‌های شخصی کاربر.
     */
    suspend fun repairBilingualCatalogIfNeeded(): Int = withContext(Dispatchers.IO) {
        try {
            val translationDao = database.translationDao()
            if (translationDao.getActiveFaPromptCount() > 0) {
                backfillIndependentPersianDifficultyIfNeeded()
                return@withContext 0
            }

            val esConcepts = conceptDao.getAllConcepts()
            if (esConcepts.isEmpty()) return@withContext 0

            val allContents = conceptDao.getAllContents()
            if (allContents.isEmpty()) return@withContext 0

            val contentsByConcept = allContents.groupBy { it.conceptId }
            val esById = esConcepts.associateBy { it.id }
            val existingFaByKey = HashMap<Pair<String, String>, ConceptEntity>()
            val occupiedIds = HashSet<String>(esConcepts.size + allContents.size)
            for (c in esConcepts) {
                occupiedIds.add(c.id)
            }
            for (fa in conceptDao.getConceptsByLanguage("fa")) {
                occupiedIds.add(fa.id)
                val clean = fa.fullText?.trim()
                if (!clean.isNullOrEmpty()) {
                    existingFaByKey[fa.scope to clean] = fa
                }
            }

            val now = System.currentTimeMillis()
            val esFullTextUpdates = ArrayList<ConceptEntity>()
            for (es in esConcepts) {
                if (es.fullText.isNullOrBlank()) {
                    val derived = BilingualCatalogSupport.extractEsFullText(contentsByConcept[es.id].orEmpty())
                    if (!derived.isNullOrBlank()) {
                        esFullTextUpdates.add(es.copy(fullText = derived))
                    }
                }
            }

            val faToInsert = LinkedHashMap<String, ConceptEntity>()
            val faToReactivate = LinkedHashMap<String, ConceptEntity>()
            val translationsByKey = LinkedHashMap<Triple<String, String, String>, TranslationEntity>()

            val sortedFaContents = allContents
                .asSequence()
                .filter { it.languageCode.equals("fa", ignoreCase = true) }
                .sortedWith(compareBy<ContentEntity>({ it.conceptId }, { it.translationIndex }, { it.id }))
                .toList()

            val localMergeRedirects = com.manidigit.yadin.domain.algorithm.VocabularyAuditService.parseMergeRedirects(
                database.settingsDao().getSetting(com.manidigit.yadin.domain.algorithm.VocabularyAuditService.LOCAL_MERGED_REDIRECTS_KEY)
            )

            for (ct in sortedFaContents) {
                val es = esById[ct.conceptId] ?: continue
                val cleanedFa = TextUtilities.cleanText(ct.text).take(1024)
                if (cleanedFa.isEmpty()) continue
                val scope = if (es.scope == "global") "global" else "personal"
                val cleanNote = ct.note?.trim()?.takeIf { it.isNotEmpty() }

                val faKey = scope to cleanedFa
                var candidateId = BilingualCatalogSupport.deterministicFaConceptId(scope, cleanedFa)
                val redirectedId = com.manidigit.yadin.domain.algorithm.VocabularyAuditService.resolveMergeRedirect(
                    candidateId,
                    localMergeRedirects
                )
                val isRedirected = redirectedId != candidateId
                val existingFa = if (isRedirected) {
                    existingFaByKey.values.firstOrNull { it.id == redirectedId } ?: faToInsert[redirectedId]
                } else {
                    existingFaByKey[faKey]
                }
                if (isRedirected && existingFa == null) continue
                val faId = if (existingFa != null) {
                    if (es.active && !existingFa.active && !faToReactivate.containsKey(existingFa.id)) {
                        val reactivated = existingFa.copy(active = true, updatedAt = now)
                        faToReactivate[existingFa.id] = reactivated
                        existingFaByKey[faKey] = reactivated
                    }
                    existingFa.id
                } else {
                    if (!occupiedIds.add(candidateId)) {
                        val scopeSeed = BilingualCatalogSupport.scopeSeedKey(scope)
                        candidateId = BilingualCatalogSupport.deterministicUuidV5(
                            "yadin:deterministic:fa-alt:$scopeSeed:$cleanedFa"
                        )
                        if (!occupiedIds.add(candidateId)) {
                            candidateId = UUID.randomUUID().toString()
                            occupiedIds.add(candidateId)
                        }
                    }
                    val classified = com.manidigit.yadin.domain.algorithm.PersianDifficultyClassifier.classify(cleanedFa)
                    val newFaType = runCatching { EntryType.valueOf(classified.entryType) }
                        .getOrDefault(EntryType.WORD)
                    val newFa = ConceptEntity(
                        id = candidateId,
                        entryType = newFaType,
                        categoryId = null,
                        active = es.active,
                        createdAt = es.createdAt,
                        updatedAt = now,
                        grammarRole = null,
                        isNegative = false,
                        scope = scope,
                        priorityStage = classified.priorityStage,
                        languageCode = "fa",
                        fullText = cleanedFa
                    )
                    existingFaByKey[faKey] = newFa
                    faToInsert[candidateId] = newFa
                    candidateId
                }

                val trKey = Triple(scope, es.id, faId)
                val prevTr = translationsByKey[trKey]
                if (prevTr == null) {
                    translationsByKey[trKey] = TranslationEntity(
                        id = BilingualCatalogSupport.deterministicTranslationId(scope, es.id, faId),
                        esId = es.id,
                        faId = faId,
                        esOrder = ct.translationIndex,
                        faOrder = 0,
                        note = cleanNote,
                        example = null,
                        source = if (scope == "global") "SEED" else "USER",
                        scope = scope,
                        createdAt = es.createdAt,
                        updatedAt = now,
                        deletedAt = if (es.active) null else now
                    )
                } else {
                    translationsByKey[trKey] = prevTr.copy(
                        esOrder = minOf(prevTr.esOrder, ct.translationIndex),
                        note = prevTr.note ?: cleanNote,
                        deletedAt = if (es.active) null else prevTr.deletedAt
                    )
                }
            }

            if (esFullTextUpdates.isEmpty() &&
                faToInsert.isEmpty() &&
                faToReactivate.isEmpty() &&
                translationsByKey.isEmpty()
            ) {
                backfillIndependentPersianDifficultyIfNeeded()
                return@withContext 0
            }

            database.withTransaction {
                if (esFullTextUpdates.isNotEmpty()) {
                    esFullTextUpdates.chunked(500).forEach { conceptDao.updateConcepts(it) }
                }
                if (faToInsert.isNotEmpty()) {
                    faToInsert.values.toList().chunked(500).forEach { conceptDao.insertConceptsIgnore(it) }
                }
                if (faToReactivate.isNotEmpty()) {
                    faToReactivate.values.toList().chunked(500).forEach { conceptDao.updateConcepts(it) }
                }
                if (translationsByKey.isNotEmpty()) {
                    translationsByKey.values.toList().chunked(500).forEach { translationDao.upsertTranslations(it) }
                }
            }
            backfillIndependentPersianDifficultyIfNeeded()
            translationsByKey.size
        } catch (_: Exception) {
            0
        }
    }

    private fun readBundledSeedMeta(): Pair<String, Int> {
        return try {
            context.assets.open("seed/seed_meta.json").use { metaStream ->
                val raw = metaStream.bufferedReader(Charsets.UTF_8).readText()
                val obj = JSONObject(raw)
                val rev = obj.optInt("seedRevision", CURRENT_BUNDLED_SEED_REVISION)
                    .takeIf { it > 0 } ?: CURRENT_BUNDLED_SEED_REVISION
                val ver = obj.optString("seedVersion", "").trim()
                    .ifBlank { CURRENT_SEED_VERSION }
                ver to rev
            }
        } catch (_: Exception) {
            CURRENT_SEED_VERSION to CURRENT_BUNDLED_SEED_REVISION
        }
    }

    suspend fun importSeedIfNeeded(onProgress: (Float, String) -> Unit) = withContext(Dispatchers.IO) {
        val (targetVersion, targetRevision) = readBundledSeedMeta()
        val result = try {
            context.assets.open("seed/vocabulary_seed.json").use { assetStream ->
                importSeedFromStream(
                    inputStream = assetStream,
                    targetSeedVersion = targetVersion,
                    targetSeedRevision = targetRevision,
                    onProgress = onProgress
                )
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
        if (result.isFailure) {
            result.exceptionOrNull()?.printStackTrace()
            ensureDefaultAchievements()
        }
    }

    /**
     * همگام‌سازی ایمن و بدون تخریب پیشرفت مطالعه از هر جریان ورودی JSON بذر
     * (چه فایل داخلی assets ساخته‌شده از سرور زنده و چه به‌روزرسانی آنلاین دریافت‌شده از سرور یادین).
     *
     * تمامی رکوردهای پیشرفت (learning_states)، تاریخچه مرور، نشست‌ها و کلمات شخصی کاربر
     * حفظ شده و در پایان نسخه و شماره بازبینی جدید در جدول settings ثبت می‌گردد.
     */
    suspend fun importSeedFromStream(
        inputStream: InputStream,
        targetSeedVersion: String,
        targetSeedRevision: Int,
        onProgress: (Float, String) -> Unit
    ): Result<Int> = withContext(Dispatchers.IO) {
        onProgress(0.05f, context.getString(R.string.seed_reading_initial_data))

        try {
            val existingConceptsMap = conceptDao.getAllConcepts().associateBy { it.id }
            val existingConceptIds = existingConceptsMap.keys

            // در صورتی که دیتابیس از قبل دارای کلمات بوده اما به دلیل خطای CASCADE در نسخه قبلی
            // رکوردهای learning_states آسیب دیده باشند، ابتدا از آخرین فایل پشتیبان داخلی (در صورت وجود) بازیابی شود
            if (existingConceptIds.isNotEmpty()) {
                val currentLearningCount = learningDao.getLearningStateCount()
                if (currentLearningCount < existingConceptIds.size * 2) {
                    recoverProgressFromLocalBackupsIfAvailable(existingConceptsMap)
                }
            }

            val reader = JsonReader(InputStreamReader(inputStream, "UTF-8"))

            val categories = mutableListOf<CategoryEntity>()
            val concepts = mutableListOf<ConceptEntity>()
            val contents = mutableListOf<ContentEntity>()
            val seedDifficultyStates = mutableListOf<DifficultyStateEntity>()
            val seedConceptCategories = mutableListOf<ConceptCategoryEntity>()
            val seedRelations = mutableListOf<ConceptRelationEntity>()
            val obsoleteSeedConceptIds = mutableSetOf<String>()

            fun parseVocabularyObject(reader: JsonReader) {
                reader.beginObject()
                while (reader.hasNext()) {
                    when (reader.nextName()) {
                        "categories" -> {
                            reader.beginArray()
                            var sortOrder = 0
                            while (reader.hasNext()) {
                                reader.beginObject()
                                var id = ""
                                var catName = ""
                                while (reader.hasNext()) {
                                    when (reader.nextName()) {
                                        "id" -> id = reader.nextString()
                                        "name" -> catName = reader.nextString()
                                        else -> reader.skipValue()
                                    }
                                }
                                reader.endObject()
                                if (id.isNotEmpty() && catName.isNotEmpty()) {
                                    categories.add(CategoryEntity(id, catName, sortOrder++, false))
                                }
                            }
                            reader.endArray()
                        }
                        "concepts" -> {
                            reader.beginArray()
                            val fallbackNow = System.currentTimeMillis()
                            while (reader.hasNext()) {
                                reader.beginObject()
                                var id = ""
                                var categoryId: String? = null
                                var entryTypeStr = "WORD"
                                var act = true
                                var cAt = fallbackNow
                                var uAt = fallbackNow
                                var grammarRoleStr: String? = null
                                var isNeg = false
                                var priorityStage: Int? = null
                                while (reader.hasNext()) {
                                    when (reader.nextName()) {
                                        "id" -> id = reader.nextString()
                                        "categoryId" -> {
                                            if (reader.peek() == android.util.JsonToken.NULL) {
                                                reader.nextNull()
                                            } else {
                                                categoryId = reader.nextString()
                                            }
                                        }
                                        "entryType" -> entryTypeStr = reader.nextString()
                                        "active" -> act = reader.nextBoolean()
                                        "createdAt" -> cAt = reader.nextLong()
                                        "updatedAt" -> uAt = reader.nextLong()
                                        "grammarRole" -> {
                                            if (reader.peek() == android.util.JsonToken.NULL) {
                                                reader.nextNull()
                                            } else {
                                                grammarRoleStr = reader.nextString()
                                            }
                                        }
                                        "isNegative" -> {
                                            if (reader.peek() == android.util.JsonToken.NULL) {
                                                reader.nextNull()
                                            } else {
                                                isNeg = reader.nextBoolean()
                                            }
                                        }
                                        "priorityStage" -> {
                                            if (reader.peek() == android.util.JsonToken.NULL) {
                                                reader.nextNull()
                                            } else {
                                                val parsed = reader.nextInt()
                                                if (parsed in 1..20) priorityStage = parsed
                                            }
                                        }
                                        else -> reader.skipValue()
                                    }
                                }
                                reader.endObject()
                                if (id.isNotEmpty()) {
                                    val eType = try { EntryType.valueOf(entryTypeStr) } catch (_: Exception) { EntryType.WORD }
                                    val gRole = GrammarRole.fromString(grammarRoleStr)
                                    concepts.add(ConceptEntity(id, eType, categoryId, act, cAt, uAt, gRole, isNeg, scope = "global", priorityStage = priorityStage))
                                }
                            }
                            reader.endArray()
                        }
                        "contents" -> {
                            reader.beginArray()
                            while (reader.hasNext()) {
                                reader.beginObject()
                                var id = ""
                                var conceptId = ""
                                var lang = "es"
                                var text = ""
                                var canonical = ""
                                var notes: String? = null
                                var transIdx = 0
                                while (reader.hasNext()) {
                                    when (reader.nextName()) {
                                        "id" -> id = reader.nextString()
                                        "conceptId" -> conceptId = reader.nextString()
                                        "languageCode" -> lang = reader.nextString()
                                        "text" -> text = reader.nextString()
                                        "canonicalKey" -> canonical = reader.nextString()
                                        "notes", "note" -> {
                                            if (reader.peek() == android.util.JsonToken.NULL) {
                                                reader.nextNull()
                                            } else {
                                                notes = reader.nextString()
                                            }
                                        }
                                        "translationIndex" -> transIdx = reader.nextInt()
                                        else -> reader.skipValue()
                                    }
                                }
                                reader.endObject()
                                if (id.isNotEmpty() && conceptId.isNotEmpty()) {
                                    if (canonical.isEmpty()) {
                                        canonical = TextUtilities.toCanonicalKey(text)
                                    }
                                    contents.add(ContentEntity(id, conceptId, lang, text, canonical, notes, transIdx))
                                }
                            }
                            reader.endArray()
                        }
                        "difficultyStates" -> {
                            reader.beginArray()
                            while (reader.hasNext()) {
                                reader.beginObject()
                                var id = ""
                                var conceptId = ""
                                var dirStr = "NORMAL"
                                var currStr = "EASY"
                                var consCorrect = 0
                                var consWrong = 0
                                var reachedVh = false
                                while (reader.hasNext()) {
                                    when (reader.nextName()) {
                                        "id" -> id = reader.nextString()
                                        "conceptId" -> conceptId = reader.nextString()
                                        "direction" -> dirStr = reader.nextString()
                                        "current" -> currStr = reader.nextString()
                                        "consecutiveCorrect" -> consCorrect = reader.nextInt()
                                        "consecutiveWrong" -> consWrong = reader.nextInt()
                                        "hasReachedVeryHard" -> reachedVh = reader.nextBoolean()
                                        else -> reader.skipValue()
                                    }
                                }
                                reader.endObject()
                                if (id.isNotEmpty() && conceptId.isNotEmpty()) {
                                    val cardDir = try { CardDirection.valueOf(dirStr) } catch (_: Exception) { CardDirection.NORMAL }
                                    val diffVal = try { VocabularyDifficulty.valueOf(currStr) } catch (_: Exception) { VocabularyDifficulty.EASY }
                                    seedDifficultyStates.add(
                                        DifficultyStateEntity(
                                            id = id,
                                            conceptId = conceptId,
                                            direction = cardDir,
                                            current = diffVal,
                                            consecutiveCorrect = consCorrect,
                                            consecutiveWrong = consWrong,
                                            hasReachedVeryHard = reachedVh || diffVal == VocabularyDifficulty.VERY_HARD
                                        )
                                    )
                                }
                            }
                            reader.endArray()
                        }
                        "conceptCategories" -> {
                            reader.beginArray()
                            while (reader.hasNext()) {
                                reader.beginObject()
                                var cId = ""
                                var catId = ""
                                while (reader.hasNext()) {
                                    when (reader.nextName()) {
                                        "conceptId" -> cId = reader.nextString()
                                        "categoryId" -> catId = reader.nextString()
                                        else -> reader.skipValue()
                                    }
                                }
                                reader.endObject()
                                if (cId.isNotEmpty() && catId.isNotEmpty()) {
                                    seedConceptCategories.add(ConceptCategoryEntity(cId, catId))
                                }
                            }
                            reader.endArray()
                        }
                        "obsoleteConceptIds" -> {
                            reader.beginArray()
                            while (reader.hasNext()) {
                                val obsId = reader.nextString()
                                if (obsId.isNotEmpty()) {
                                    obsoleteSeedConceptIds.add(obsId)
                                }
                            }
                            reader.endArray()
                        }
                        "relations" -> {
                            reader.beginArray()
                            while (reader.hasNext()) {
                                reader.beginObject()
                                var id = ""
                                var srcId = ""
                                var tgtId = ""
                                var relTypeStr = "RELATED_TO"
                                var isBi = false
                                var conf = 1.0
                                var srcOrigin = "SEED"
                                var note: String? = null
                                while (reader.hasNext()) {
                                    when (reader.nextName()) {
                                        "id" -> id = reader.nextString()
                                        "sourceConceptId" -> srcId = reader.nextString()
                                        "targetConceptId" -> tgtId = reader.nextString()
                                        "relationType" -> relTypeStr = reader.nextString()
                                        "isBidirectional" -> {
                                            if (reader.peek() == android.util.JsonToken.NULL) reader.nextNull()
                                            else isBi = reader.nextBoolean()
                                        }
                                        "confidence" -> {
                                            if (reader.peek() == android.util.JsonToken.NULL) reader.nextNull()
                                            else conf = reader.nextDouble()
                                        }
                                        "source" -> {
                                            if (reader.peek() == android.util.JsonToken.NULL) reader.nextNull()
                                            else srcOrigin = reader.nextString()
                                        }
                                        "note" -> {
                                            if (reader.peek() == android.util.JsonToken.NULL) reader.nextNull()
                                            else note = reader.nextString().takeIf { it.isNotBlank() }
                                        }
                                        else -> reader.skipValue()
                                    }
                                }
                                reader.endObject()
                                val rType = RelationType.fromString(relTypeStr)
                                if (id.isNotEmpty() && srcId.isNotEmpty() && tgtId.isNotEmpty() && srcId != tgtId && rType != null) {
                                    seedRelations.add(
                                        ConceptRelationEntity(
                                            id = id,
                                            sourceConceptId = srcId,
                                            targetConceptId = tgtId,
                                            relationType = rType,
                                            isBidirectional = isBi,
                                            confidence = conf.coerceIn(0.0, 1.0),
                                            source = srcOrigin.ifBlank { "SEED" },
                                            note = note
                                        )
                                    )
                                }
                            }
                            reader.endArray()
                        }
                        else -> reader.skipValue()
                    }
                }
                reader.endObject()
            }

            reader.beginObject()
            while (reader.hasNext()) {
                when (reader.nextName()) {
                    "data" -> parseVocabularyObject(reader)
                    "payloads" -> {
                        reader.beginObject()
                        while (reader.hasNext()) {
                            val payloadName = reader.nextName()
                            if (payloadName == "VOCABULARY") {
                                parseVocabularyObject(reader)
                            } else {
                                reader.skipValue()
                            }
                        }
                        reader.endObject()
                    }
                    else -> reader.skipValue()
                }
            }
            reader.endObject()
            reader.close()

            if (concepts.isEmpty() || contents.isEmpty()) {
                throw IllegalStateException("Seed payload contains no valid vocabulary concepts")
            }

            onProgress(0.45f, context.getString(R.string.seed_categorizing_topics))

            val existingLearningStates = if (existingConceptIds.isNotEmpty()) {
                learningDao.getAllLearningStates()
            } else {
                emptyList()
            }
            val existingDiffStates = if (existingConceptIds.isNotEmpty()) {
                learningDao.getAllDifficultyStates()
            } else {
                emptyList()
            }
            val existingUserCardStates = if (existingConceptIds.isNotEmpty()) {
                database.userCardStateDao().getAllActiveStates()
            } else {
                emptyList()
            }
            val allExistingContents = if (existingConceptIds.isNotEmpty()) {
                conceptDao.getAllContents()
            } else {
                emptyList()
            }
            val existingContentsByConceptAll = allExistingContents.groupBy { it.conceptId }

            // جلوگیری از بازگشت کلمات ادغام‌شده/حذف‌شده توسط کاربر در Audit هنگام بازسازی بذر
            val localMergeRedirects = VocabularyAuditService.parseMergeRedirects(
                database.settingsDao().getSetting(VocabularyAuditService.LOCAL_MERGED_REDIRECTS_KEY)
            )
            val rawSeedIdSet = concepts.map { it.id }.toSet()
            val activeRedirectedDupToPrimary = mutableMapOf<String, String>()
            for (c in concepts) {
                val resolved = VocabularyAuditService.resolveMergeRedirect(c.id, localMergeRedirects)
                if (resolved != c.id && (resolved in existingConceptIds || resolved in rawSeedIdSet)) {
                    activeRedirectedDupToPrimary[c.id] = resolved
                }
            }
            val localMergePrimaryIds = (localMergeRedirects.values.filter { it in existingConceptIds } +
                activeRedirectedDupToPrimary.values).toSet()
            val extraSeedFaFromRedirectedDups = mutableMapOf<String, MutableList<ContentEntity>>()
            if (activeRedirectedDupToPrimary.isNotEmpty()) {
                val dupIds = activeRedirectedDupToPrimary.keys
                concepts.removeAll { it.id in dupIds }
                val remappedCats = seedConceptCategories.map { cc ->
                    val target = activeRedirectedDupToPrimary[cc.conceptId]
                    if (target != null) cc.copy(conceptId = target) else cc
                }.distinct()
                seedConceptCategories.clear()
                seedConceptCategories.addAll(remappedCats)
                seedDifficultyStates.removeAll { it.conceptId in dupIds }

                val remainingContents = ArrayList<ContentEntity>(contents.size)
                for (ct in contents) {
                    val primaryTarget = activeRedirectedDupToPrimary[ct.conceptId]
                    if (primaryTarget != null) {
                        if (ct.languageCode.equals("fa", ignoreCase = true) && ct.text.isNotBlank()) {
                            extraSeedFaFromRedirectedDups.getOrPut(primaryTarget) { mutableListOf() }.add(
                                ct.copy(conceptId = primaryTarget)
                            )
                        }
                    } else {
                        remainingContents.add(ct)
                    }
                }
                contents.clear()
                contents.addAll(remainingContents)
            }

            val seedConceptIds = concepts.map { it.id }.toSet()
            val seedByCanonicalKey = mutableMapOf<String, String>()
            val seedByDedupeKey = mutableMapOf<String, String>()
            val seedByAccentInsensitiveKey = mutableMapOf<String, String>()
            val seedBySlashPartKey = mutableMapOf<String, String>()

            contents.asSequence().filter { it.languageCode != "fa" }.forEach { seedEs ->
                seedByCanonicalKey.putIfAbsent(seedEs.canonicalKey, seedEs.conceptId)
                val dedupeKey = TextUtilities.spanishDedupeKey(seedEs.text)
                if (dedupeKey.isNotBlank()) {
                    seedByDedupeKey.putIfAbsent(dedupeKey, seedEs.conceptId)
                }
                val analysis = TextUtilities.analyzeSpanishHeadword(seedEs.text)
                if (analysis.accentInsensitiveKey.isNotBlank()) {
                    seedByAccentInsensitiveKey.putIfAbsent(analysis.accentInsensitiveKey, seedEs.conceptId)
                }
                analysis.slashVariantKeys.forEach { part ->
                    if (part.isNotBlank()) {
                        seedBySlashPartKey.putIfAbsent(part, seedEs.conceptId)
                        seedBySlashPartKey.putIfAbsent(TextUtilities.spanishDedupeKey(part), seedEs.conceptId)
                    }
                }
            }

            fun findMatchingSeedConceptId(sourceText: String): String? {
                if (sourceText.isBlank()) return null
                val cKey = TextUtilities.toCanonicalKey(sourceText)
                seedByCanonicalKey[cKey]?.let { return it }
                val dKey = TextUtilities.spanishDedupeKey(sourceText)
                if (dKey.isNotBlank()) {
                    seedByDedupeKey[dKey]?.let { return it }
                }
                val analysis = TextUtilities.analyzeSpanishHeadword(sourceText)
                if (analysis.accentInsensitiveKey.isNotBlank()) {
                    seedByAccentInsensitiveKey[analysis.accentInsensitiveKey]?.let { return it }
                    seedBySlashPartKey[analysis.accentInsensitiveKey]?.let { return it }
                    for (singCand in TextUtilities.spanishSingularCandidateKeys(analysis)) {
                        seedByAccentInsensitiveKey[singCand]?.let { return it }
                        seedBySlashPartKey[singCand]?.let { return it }
                    }
                }
                for (part in analysis.slashVariantKeys) {
                    seedBySlashPartKey[part]?.let { return it }
                    seedBySlashPartKey[TextUtilities.spanishDedupeKey(part)]?.let { return it }
                }
                if (analysis.accentInsensitiveKey == "esperana") {
                    seedByAccentInsensitiveKey["esperanza"]?.let { return it }
                }
                return null
            }

            // شناسایی کلیه مفاهیم منسوخ (obsoleteConceptIds) و مفاهیم غیربذر تکراری که همتای مستقیم در بانک پایه دارند
            val duplicateToTargetSeedMap = mutableMapOf<String, String?>()
            for (existingId in existingConceptIds) {
                if (existingId in seedConceptIds) continue
                val existingEsText = existingContentsByConceptAll[existingId]
                    ?.firstOrNull { it.languageCode != "fa" }
                    ?.text
                    .orEmpty()
                val matchedSeedId = findMatchingSeedConceptId(existingEsText)
                if (existingId in obsoleteSeedConceptIds || matchedSeedId != null) {
                    duplicateToTargetSeedMap[existingId] = matchedSeedId
                }
            }

            val obsoleteToDelete = duplicateToTargetSeedMap.keys.toList()
            val activeExistingConceptIds = existingConceptIds - obsoleteToDelete.toSet()

            fun isPracticedState(state: LearningStateEntity): Boolean =
                state.lastReviewedDay != null || state.stage != Stage.DAILY || state.sm2Repetitions > 0 || state.fsrsReps > 0

            val practicedLearningKeys = existingLearningStates
                .filter { isPracticedState(it) }
                .map { it.conceptId to it.direction }
                .toMutableSet()

            val migratedLearningStates = mutableMapOf<Pair<String, CardDirection>, LearningStateEntity>()
            val migratedDiffStates = mutableMapOf<Pair<String, CardDirection>, DifficultyStateEntity>()
            val existingLearningByKey = existingLearningStates.associateBy { it.conceptId to it.direction }.toMutableMap()
            val existingDiffByKey = existingDiffStates.associateBy { it.conceptId to it.direction }.toMutableMap()

            val migratedUserCardStates = mutableMapOf<Pair<String, CardDirection>, UserCardStateEntity>()
            val existingUcsByKey = existingUserCardStates.associateBy { it.conceptId to it.direction }.toMutableMap()

            for ((dupId, targetSeedId) in duplicateToTargetSeedMap) {
                if (targetSeedId == null) continue
                for (dir in listOf(CardDirection.NORMAL, CardDirection.REVERSE)) {
                    val dupKey = dupId to dir
                    val targetKey = targetSeedId to dir
                    val dupLearning = existingLearningByKey[dupKey]
                    val targetLearning = existingLearningByKey[targetKey]
                    if (dupLearning != null && isPracticedState(dupLearning)) {
                        val shouldReplaceLearning = targetLearning == null ||
                            !isPracticedState(targetLearning) ||
                            dupLearning.updatedAt > targetLearning.updatedAt ||
                            (dupLearning.updatedAt == targetLearning.updatedAt && (
                                dupLearning.stage.ordinal > targetLearning.stage.ordinal ||
                                    dupLearning.sm2Repetitions > targetLearning.sm2Repetitions ||
                                    dupLearning.fsrsReps > targetLearning.fsrsReps
                                ))
                        if (shouldReplaceLearning) {
                            val migrated = dupLearning.copy(
                                id = targetLearning?.id ?: UUID.randomUUID().toString(),
                                conceptId = targetSeedId
                            )
                            existingLearningByKey[targetKey] = migrated
                            migratedLearningStates[targetKey] = migrated
                            practicedLearningKeys.add(targetKey)
                        }
                    }

                    val dupDiff = existingDiffByKey[dupKey]
                    val targetDiff = existingDiffByKey[targetKey]
                    if (dupDiff != null) {
                        if (targetDiff == null || dupDiff.current.ordinal > targetDiff.current.ordinal) {
                            val migratedDiff = dupDiff.copy(
                                id = targetDiff?.id ?: UUID.randomUUID().toString(),
                                conceptId = targetSeedId,
                                hasReachedVeryHard = (targetDiff?.hasReachedVeryHard == true) ||
                                    dupDiff.hasReachedVeryHard ||
                                    dupDiff.current == VocabularyDifficulty.VERY_HARD
                            )
                            existingDiffByKey[targetKey] = migratedDiff
                            migratedDiffStates[targetKey] = migratedDiff
                        }
                    }

                    if (dir == CardDirection.NORMAL) {
                        val dupUcs = existingUcsByKey[dupKey]
                        val targetUcs = existingUcsByKey[targetKey]
                        if (dupUcs != null) {
                            val dupBetter = targetUcs == null ||
                                dupUcs.stage.ordinal > targetUcs.stage.ordinal ||
                                (dupUcs.stage == targetUcs.stage && dupUcs.lastAttemptAt > targetUcs.lastAttemptAt)
                            val baseUcs = if (dupBetter) dupUcs else targetUcs!!
                            val mergedUcs = baseUcs.copy(
                                id = targetUcs?.id ?: dupUcs.id,
                                conceptId = targetSeedId,
                                hasReachedVeryHard = (targetUcs?.hasReachedVeryHard == true) || dupUcs.hasReachedVeryHard,
                                totalReviews = maxOf(targetUcs?.totalReviews ?: 0, dupUcs.totalReviews),
                                totalCorrect = maxOf(targetUcs?.totalCorrect ?: 0, dupUcs.totalCorrect),
                                lapses = maxOf(targetUcs?.lapses ?: 0, dupUcs.lapses),
                                rev = maxOf(targetUcs?.rev ?: 0L, dupUcs.rev) + 1L,
                                updatedAt = maxOf(targetUcs?.updatedAt ?: 0L, dupUcs.updatedAt),
                                deletedAt = null
                            )
                            existingUcsByKey[targetKey] = mergedUcs
                            migratedUserCardStates[targetKey] = mergedUcs
                        }
                    }
                }
            }

            val existingFocusByConcept = if (existingConceptIds.isNotEmpty()) {
                database.focusConceptDao().getAllFocusConcepts().associateBy { it.conceptId }.toMutableMap()
            } else {
                mutableMapOf()
            }
            val migratedFocusConcepts = mutableListOf<FocusConceptEntity>()
            for ((dupId, targetSeedId) in duplicateToTargetSeedMap) {
                if (targetSeedId == null) continue
                val dupFocus = existingFocusByConcept[dupId] ?: continue
                if (dupFocus.isFocused) {
                    val targetFocus = existingFocusByConcept[targetSeedId]
                    if (targetFocus == null || !targetFocus.isFocused || dupFocus.priority > targetFocus.priority) {
                        val merged = dupFocus.copy(
                            conceptId = targetSeedId,
                            isFocused = true,
                            priority = maxOf(dupFocus.priority, targetFocus?.priority ?: 1),
                            note = targetFocus?.note?.takeIf { it.isNotBlank() } ?: dupFocus.note,
                            updatedAt = maxOf(dupFocus.updatedAt, targetFocus?.updatedAt ?: 0L)
                        )
                        existingFocusByConcept[targetSeedId] = merged
                        migratedFocusConcepts.add(merged)
                    }
                }
            }

            val seedEsFullTextById = HashMap<String, String>(concepts.size)
            for (ct in contents) {
                if (ct.languageCode.equals("fa", ignoreCase = true)) continue
                if (seedEsFullTextById.containsKey(ct.conceptId)) continue
                val cleaned = TextUtilities.cleanText(ct.text).take(1024)
                if (cleaned.isNotEmpty()) {
                    seedEsFullTextById[ct.conceptId] = cleaned
                }
            }

            // ۱. تفکیک مفاهیم جدید از مفاهیم موجود:
            // هرگز از REPLACE روی جدول concepts استفاده نمی‌کنیم، زیرا در SQLite دستور INSERT OR REPLACE
            // ابتدا سطر والد را DELETE کرده و باعث فعال شدن ON DELETE CASCADE و پاک شدن کل پیشرفت (learning_states) می‌شود!
            val newConcepts = concepts
                .filter { it.id !in activeExistingConceptIds }
                .map { seedConcept ->
                    seedConcept.copy(
                        languageCode = "es",
                        fullText = seedEsFullTextById[seedConcept.id] ?: seedConcept.fullText
                    )
                }
            val conceptsToUpdateCat = concepts.mapNotNull { seedConcept ->
                val existing = existingConceptsMap[seedConcept.id]
                if (existing != null && seedConcept.id in activeExistingConceptIds) {
                    val preserveMergedPrimary = seedConcept.id in localMergePrimaryIds
                    val newCatId = seedConcept.categoryId ?: existing.categoryId
                    val newPriorityStage = seedConcept.priorityStage ?: existing.priorityStage
                    val newFullText = if (preserveMergedPrimary && !existing.fullText.isNullOrBlank()) {
                        existing.fullText
                    } else {
                        seedEsFullTextById[seedConcept.id] ?: existing.fullText
                    }
                    if (newCatId != existing.categoryId ||
                        existing.entryType != seedConcept.entryType ||
                        existing.grammarRole != seedConcept.grammarRole ||
                        existing.isNegative != seedConcept.isNegative ||
                        existing.scope != "global" ||
                        newPriorityStage != existing.priorityStage ||
                        existing.languageCode != "es" ||
                        newFullText != existing.fullText
                    ) {
                        existing.copy(
                            categoryId = newCatId,
                            entryType = seedConcept.entryType,
                            grammarRole = seedConcept.grammarRole,
                            isNegative = seedConcept.isNegative,
                            scope = "global",
                            priorityStage = newPriorityStage,
                            languageCode = "es",
                            fullText = newFullText
                        )
                    } else {
                        null
                    }
                } else {
                    null
                }
            }

            // ۲. حفظ یادداشت‌های شخصی معتبر کاربر، محتوای ادغام‌شده محلی و پاک‌سازی ترجمه‌های تکراری بدون دست زدن به جدول والد concepts
            val existingContentsByConcept = existingContentsByConceptAll
                .filterKeys { it in activeExistingConceptIds }

            val legacyNoteRegex = Regex("""^[\d۰-۹\s.،؛مترادفابعادزیادماشینحجمموتور]+$""")
            val numberedArtifactRegex = Regex("""[۰-۹0-9]+\.""")
            val mergedSeedContentsBase = contents.map { seedContent ->
                val preserveMergedPrimary = seedContent.conceptId in localMergePrimaryIds
                if (seedContent.languageCode != "fa") {
                    val existingSource = existingContentsByConcept[seedContent.conceptId]?.firstOrNull { it.languageCode != "fa" }
                    if (preserveMergedPrimary && existingSource != null) {
                        existingSource
                    } else {
                        val existingNote = existingSource?.note?.takeIf { it.isNotBlank() }
                        val isCorruptedOrAutoGeneratedNote = existingNote != null && (
                            existingNote.contains("فرم جمع:") ||
                            existingNote.contains("توضیح جداشده") ||
                            existingNote.contains("حرف تعریف el در مفرد") ||
                            existingNote.contains("نقش/توضیح:") ||
                            existingNote.trim() == "صفت" ||
                            existingNote.trim() == "30-35" ||
                            numberedArtifactRegex.containsMatchIn(existingNote) ||
                            legacyNoteRegex.matches(existingNote.trim())
                        )
                        if (existingNote != null && !isCorruptedOrAutoGeneratedNote) {
                            val combinedNote = TextUtilities.mergeNotesWithPluralSupport(existingNote, seedContent.note)
                            seedContent.copy(note = combinedNote)
                        } else {
                            seedContent
                        }
                    }
                } else {
                    seedContent
                }
            }.toMutableList()

            if (localMergePrimaryIds.isNotEmpty() || extraSeedFaFromRedirectedDups.isNotEmpty()) {
                val baseByConcept = mergedSeedContentsBase.groupBy { it.conceptId }.toMutableMap()
                val preservedExtras = mutableListOf<ContentEntity>()
                for (primaryId in (localMergePrimaryIds + extraSeedFaFromRedirectedDups.keys).distinct()) {
                    if (primaryId !in seedConceptIds) continue
                    val currentList = baseByConcept[primaryId]?.toMutableList() ?: continue
                    val existingFaList = existingContentsByConcept[primaryId]
                        .orEmpty()
                        .filter { it.languageCode.equals("fa", ignoreCase = true) }
                    val extraFaList = extraSeedFaFromRedirectedDups[primaryId].orEmpty()
                    val seenFaKeys = currentList
                        .filter { it.languageCode.equals("fa", ignoreCase = true) }
                        .map { TextUtilities.persianDedupeKey(it.text) }
                        .filter { it.isNotBlank() }
                        .toMutableSet()
                    var nextFaIdx = (currentList.filter { it.languageCode.equals("fa", ignoreCase = true) }
                        .maxOfOrNull { it.translationIndex } ?: -1) + 1
                    for (faItem in (existingFaList + extraFaList)) {
                        val fk = TextUtilities.persianDedupeKey(faItem.text)
                        if (fk.isNotBlank() && seenFaKeys.add(fk)) {
                            preservedExtras.add(faItem.copy(conceptId = primaryId, translationIndex = nextFaIdx++))
                        }
                    }
                }
                mergedSeedContentsBase.addAll(preservedExtras)
            }
            val mergedSeedContents: List<ContentEntity> = mergedSeedContentsBase

            val primaryConceptCategories = concepts.mapNotNull { concept ->
                concept.categoryId?.let { catId ->
                    ConceptCategoryEntity(concept.id, catId)
                }
            }
            val allConceptCategories = (primaryConceptCategories + seedConceptCategories).distinct()

            val now = System.currentTimeMillis()
            val today = ClockAndDayMath.todayDayString()
            val seedDiffMap = seedDifficultyStates.associateBy { it.conceptId to it.direction }
            val reviewSessionDao = database.reviewSessionDao()
            val conceptRelationDao = database.conceptRelationDao()
            val focusConceptDao = database.focusConceptDao()

            database.withTransaction {
                if (categories.isNotEmpty()) {
                    conceptDao.insertCategories(categories)
                }

                if (newConcepts.isNotEmpty()) {
                    newConcepts.chunked(500).forEach { chunk ->
                        conceptDao.insertConceptsIgnore(chunk)
                    }
                }

                // انتقال تاریخچه مرور، آیتم‌های جلسات و روابط کلمات از شناسه‌های منسوخ به شناسه اصلی پیش از حذف
                for ((dupId, targetSeedId) in duplicateToTargetSeedMap) {
                    if (targetSeedId != null) {
                        reviewSessionDao.repointReviewHistory(listOf(dupId), targetSeedId)
                        reviewSessionDao.repointReviewSessionItems(listOf(dupId), targetSeedId)
                        conceptRelationDao.repointSourceConcept(listOf(dupId), targetSeedId)
                        conceptRelationDao.repointTargetConcept(listOf(dupId), targetSeedId)
                    }
                }

                if (migratedFocusConcepts.isNotEmpty()) {
                    focusConceptDao.upsertFocusConcepts(migratedFocusConcepts)
                    if (syncOutboxRecorder != null) {
                        for (fc in migratedFocusConcepts) {
                            syncOutboxRecorder.recordFocusConcept(fc)
                        }
                    }
                }

                if (conceptsToUpdateCat.isNotEmpty()) {
                    conceptsToUpdateCat.chunked(500).forEach { chunk ->
                        conceptDao.updateConcepts(chunk)
                    }
                }

                if (activeExistingConceptIds.isNotEmpty()) {
                    // به‌روزرسانی جدول محتوا و دسته‌بندی برای کلمات پایه (بدون دست زدن به جدول والد concepts)
                    concepts.map { it.id }.chunked(500).forEach { chunkIds ->
                        conceptDao.deleteContentsForConcepts(chunkIds)
                        conceptDao.deleteConceptCategoriesForConcepts(chunkIds)
                    }
                }

                onProgress(0.65f, context.getString(R.string.seed_categorizing_topics))

                if (allConceptCategories.isNotEmpty()) {
                    allConceptCategories.chunked(1000).forEach { chunk ->
                        conceptDao.insertConceptCategories(chunk)
                    }
                }

                mergedSeedContents.chunked(1000).forEach { chunk ->
                    conceptDao.insertContents(chunk)
                }

                // Dual-maintain deduplicated global FA concepts and translation edges (Step 2)
                val translationDao = database.translationDao()
                val existingGlobalFaList = translationDao.getFaConceptsByScope("global")
                val existingGlobalFaById = existingGlobalFaList.associateBy { it.id }
                val existingGlobalFaByText = existingGlobalFaList
                    .mapNotNull { fa -> fa.fullText?.let { it to fa } }
                    .toMap()
                    .toMutableMap()
                val seedConceptActiveById = concepts.associate { it.id to it.active }
                val seedConceptCreatedById = concepts.associate { it.id to it.createdAt }
                val faConceptsToInsert = LinkedHashMap<String, ConceptEntity>()
                val faConceptsToReactivate = LinkedHashMap<String, ConceptEntity>()
                val translationsByKey = LinkedHashMap<Pair<String, String>, TranslationEntity>()
                val activeFaIdsByEs = HashMap<String, MutableList<String>>()
                val occupiedIds = (activeExistingConceptIds + concepts.map { it.id } + existingGlobalFaByText.values.map { it.id }).toHashSet()

                for (ct in mergedSeedContents) {
                    if (!ct.languageCode.equals("fa", ignoreCase = true)) continue
                    val cleanedFa = TextUtilities.cleanText(ct.text).take(1024)
                    if (cleanedFa.isEmpty()) continue
                    val esActive = seedConceptActiveById[ct.conceptId] ?: true
                    val esCreatedAt = seedConceptCreatedById[ct.conceptId] ?: now
                    val cleanNote = ct.note?.trim()?.takeIf { it.isNotEmpty() }

                    var candidateDeterministicId = BilingualCatalogSupport.deterministicFaConceptId("global", cleanedFa)
                    val redirectedFaId = VocabularyAuditService.resolveMergeRedirect(candidateDeterministicId, localMergeRedirects)
                    val isRedirected = redirectedFaId != candidateDeterministicId
                    val redirectedFaConcept = if (isRedirected) {
                        existingGlobalFaById[redirectedFaId] ?: faConceptsToInsert[redirectedFaId]
                    } else {
                        null
                    }
                    if (isRedirected && redirectedFaConcept == null) {
                        continue
                    }
                    val existingFa = redirectedFaConcept ?: existingGlobalFaByText[cleanedFa]
                    val faId = if (existingFa != null) {
                        if (esActive && !existingFa.active && !faConceptsToReactivate.containsKey(existingFa.id)) {
                            val updatedFa = existingFa.copy(active = true, updatedAt = now)
                            faConceptsToReactivate[existingFa.id] = updatedFa
                            existingGlobalFaByText[cleanedFa] = updatedFa
                        }
                        existingFa.id
                    } else {
                        if (candidateDeterministicId in occupiedIds) {
                            candidateDeterministicId = BilingualCatalogSupport.deterministicUuidV5(
                                "yadin:deterministic:fa-alt:0:$cleanedFa"
                            )
                        }
                        occupiedIds.add(candidateDeterministicId)
                        val classified = com.manidigit.yadin.domain.algorithm.PersianDifficultyClassifier.classify(cleanedFa)
                        val faType = runCatching { EntryType.valueOf(classified.entryType) }
                            .getOrDefault(EntryType.WORD)
                        val newFa = ConceptEntity(
                            id = candidateDeterministicId,
                            entryType = faType,
                            categoryId = null,
                            active = esActive,
                            createdAt = esCreatedAt,
                            updatedAt = now,
                            grammarRole = null,
                            isNegative = false,
                            scope = "global",
                            priorityStage = classified.priorityStage,
                            languageCode = "fa",
                            fullText = cleanedFa
                        )
                        existingGlobalFaByText[cleanedFa] = newFa
                        faConceptsToInsert[candidateDeterministicId] = newFa
                        candidateDeterministicId
                    }

                    val trKey = ct.conceptId to faId
                    val prevTr = translationsByKey[trKey]
                    if (prevTr == null) {
                        translationsByKey[trKey] = TranslationEntity(
                            id = BilingualCatalogSupport.deterministicTranslationId("global", ct.conceptId, faId),
                            esId = ct.conceptId,
                            faId = faId,
                            esOrder = ct.translationIndex,
                            faOrder = 0,
                            note = cleanNote,
                            example = null,
                            source = "SEED",
                            scope = "global",
                            createdAt = esCreatedAt,
                            updatedAt = now,
                            deletedAt = if (esActive) null else now
                        )
                        activeFaIdsByEs.getOrPut(ct.conceptId) { mutableListOf() }.add(faId)
                    } else {
                        translationsByKey[trKey] = prevTr.copy(
                            esOrder = minOf(prevTr.esOrder, ct.translationIndex),
                            note = prevTr.note ?: cleanNote,
                            deletedAt = if (esActive) null else prevTr.deletedAt
                        )
                    }
                }

                if (faConceptsToInsert.isNotEmpty()) {
                    faConceptsToInsert.values.toList().chunked(500).forEach { chunk ->
                        conceptDao.insertConceptsIgnore(chunk)
                    }
                }
                if (faConceptsToReactivate.isNotEmpty()) {
                    faConceptsToReactivate.values.toList().chunked(500).forEach { chunk ->
                        conceptDao.updateConcepts(chunk)
                    }
                }
                if (translationsByKey.isNotEmpty()) {
                    translationsByKey.values.toList().chunked(500).forEach { chunk ->
                        translationDao.upsertTranslations(chunk)
                    }
                }
                if (activeExistingConceptIds.isNotEmpty()) {
                    for (esId in concepts.map { it.id }) {
                        if (esId !in activeExistingConceptIds) continue
                        val keepFaIds = activeFaIdsByEs[esId].orEmpty()
                        val esActive = seedConceptActiveById[esId] ?: true
                        if (!esActive || keepFaIds.isEmpty()) {
                            translationDao.softDeleteByEsId(esId, now)
                        } else {
                            translationDao.softDeleteRemovedForEs("global", esId, keepFaIds, now)
                        }
                    }
                }

                // کپی تاریخچه کلمات تفکیک‌شده به کلمات جدید بذر پیش از هرگونه پاک‌سازی شناسه‌های منسوخ
                try {
                    corrections.apply()
                } catch (_: Exception) {}

                if (migratedUserCardStates.isNotEmpty()) {
                    database.userCardStateDao().upsertAll(migratedUserCardStates.values.toList())
                }

                if (obsoleteToDelete.isNotEmpty()) {
                    obsoleteToDelete.chunked(500).forEach { chunkIds ->
                        learningDao.deleteLearningStatesForConcepts(chunkIds)
                        learningDao.deleteDifficultyStatesForConcepts(chunkIds)
                        translationDao.deleteTranslationsForConcepts(chunkIds)
                        conceptDao.deleteContentsForConcepts(chunkIds)
                        conceptDao.deleteConceptCategoriesForConcepts(chunkIds)
                        conceptRelationDao.deleteRelationsForConcepts(chunkIds)
                        focusConceptDao.deleteFocusConceptsForConcepts(chunkIds)
                        conceptDao.deleteConceptsPermanently(chunkIds)
                    }
                }

                onProgress(0.85f, context.getString(R.string.seed_categorizing_topics))

                // ۳. تضمین وجود رکوردهای learning_states و difficulty_states برای تمام کلمات (عادی و معکوس)
                // همراه با اعمال وضعیت‌های منتقل‌شده از مفاهیم تکراری ادغام‌شده
                val activeFaIdsForStateInit = (existingGlobalFaById.values.filter { it.active }.map { it.id } +
                    faConceptsToInsert.values.filter { it.active }.map { it.id }).distinct()
                val faConceptByIdForDiff = existingGlobalFaById + faConceptsToInsert
                val allDbConceptIds = (activeExistingConceptIds + concepts.map { it.id } + activeFaIdsForStateInit).distinct()
                val currentLearningKeys = learningDao.getAllLearningStates()
                    .map { it.conceptId to it.direction }
                    .toSet()
                val currentDiffMap = learningDao.getAllDifficultyStates()
                    .associateBy { it.conceptId to it.direction }

                val missingLearningBatch = mutableListOf<LearningStateEntity>()
                val updatedLearningBatch = migratedLearningStates.values.toList()
                val missingDiffBatch = mutableListOf<DifficultyStateEntity>()
                val updatedDiffBatch = mutableListOf<DifficultyStateEntity>()

                for (cid in allDbConceptIds) {
                    val faConcept = faConceptByIdForDiff[cid]
                    val targetDirs = if (faConcept != null) {
                        listOf(CardDirection.REVERSE)
                    } else {
                        listOf(CardDirection.NORMAL, CardDirection.REVERSE)
                    }
                    for (dir in targetDirs) {
                        val key = cid to dir
                        if (key !in currentLearningKeys && key !in migratedLearningStates) {
                            missingLearningBatch.add(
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
                        val existingDiff = migratedDiffStates[key] ?: currentDiffMap[key]
                        val seedDiff = if (faConcept != null) null else seedDiffMap[key]
                        if (existingDiff == null) {
                            val defaultFaDiff = faConcept?.let {
                                com.manidigit.yadin.domain.algorithm.PersianDifficultyClassifier.classify(
                                    text = it.fullText,
                                    entryType = it.entryType,
                                    grammarRole = it.grammarRole,
                                    isNegative = it.isNegative
                                ).defaultDifficulty
                            }
                            missingDiffBatch.add(
                                seedDiff ?: DifficultyStateEntity(
                                    id = UUID.randomUUID().toString(),
                                    conceptId = cid,
                                    direction = dir,
                                    current = defaultFaDiff ?: VocabularyDifficulty.EASY,
                                    hasReachedVeryHard = defaultFaDiff == VocabularyDifficulty.VERY_HARD
                                )
                            )
                        } else if (seedDiff != null) {
                            val maxCurrent = if (seedDiff.current.ordinal >= existingDiff.current.ordinal) {
                                seedDiff.current
                            } else {
                                existingDiff.current
                            }
                            val shouldSyncDiff = if (key !in practicedLearningKeys) {
                                existingDiff.current != seedDiff.current ||
                                    existingDiff.consecutiveCorrect != seedDiff.consecutiveCorrect ||
                                    existingDiff.consecutiveWrong != seedDiff.consecutiveWrong ||
                                    existingDiff.hasReachedVeryHard != seedDiff.hasReachedVeryHard ||
                                    key in migratedDiffStates
                            } else {
                                existingDiff.current != maxCurrent || key in migratedDiffStates
                            }
                            if (shouldSyncDiff) {
                                updatedDiffBatch.add(
                                    existingDiff.copy(
                                        current = if (key !in practicedLearningKeys) seedDiff.current else maxCurrent,
                                        consecutiveCorrect = if (key !in practicedLearningKeys) seedDiff.consecutiveCorrect else existingDiff.consecutiveCorrect,
                                        consecutiveWrong = if (key !in practicedLearningKeys) seedDiff.consecutiveWrong else existingDiff.consecutiveWrong,
                                        hasReachedVeryHard = existingDiff.hasReachedVeryHard || seedDiff.hasReachedVeryHard || maxCurrent == VocabularyDifficulty.VERY_HARD
                                    )
                                )
                            }
                        } else if (key in migratedDiffStates) {
                            updatedDiffBatch.add(existingDiff)
                        }
                    }
                }

                if (missingLearningBatch.isNotEmpty()) {
                    missingLearningBatch.chunked(1000).forEach {
                        learningDao.insertLearningStatesIgnore(it)
                    }
                }
                if (updatedLearningBatch.isNotEmpty()) {
                    updatedLearningBatch.chunked(1000).forEach {
                        learningDao.insertLearningStates(it)
                    }
                    if (syncOutboxRecorder != null) {
                        for (ls in updatedLearningBatch) {
                            syncOutboxRecorder.recordLearningState(ls)
                        }
                    }
                }
                if (missingDiffBatch.isNotEmpty()) {
                    missingDiffBatch.chunked(1000).forEach {
                        learningDao.insertDifficultyStatesIgnore(it)
                    }
                }
                if (updatedDiffBatch.isNotEmpty()) {
                    updatedDiffBatch.chunked(1000).forEach {
                        learningDao.insertDifficultyStates(it)
                    }
                    if (syncOutboxRecorder != null) {
                        for (ds in updatedDiffBatch) {
                            if (ds.consecutiveCorrect > 0 || ds.consecutiveWrong > 0 || ds.hasReachedVeryHard) {
                                syncOutboxRecorder.recordDifficultyState(ds)
                            }
                        }
                    }
                }

                if (seedRelations.isNotEmpty()) {
                    conceptRelationDao.deleteRelationsBySources(listOf("SEED"))
                    val validDbConceptIdSet = allDbConceptIds.toHashSet()
                    val existingNonSeedKeys = conceptRelationDao.getAllRelations()
                        .map { BilingualCatalogSupport.canonicalizeRelation(it) }
                        .map { Triple(it.sourceConceptId, it.targetConceptId, it.relationType) }
                        .toHashSet()
                    val validSeedRelations = seedRelations
                        .map { BilingualCatalogSupport.canonicalizeRelation(it) }
                        .filter { rel ->
                            rel.sourceConceptId in validDbConceptIdSet &&
                                rel.targetConceptId in validDbConceptIdSet &&
                                rel.sourceConceptId != rel.targetConceptId
                        }
                        .distinctBy { Triple(it.sourceConceptId, it.targetConceptId, it.relationType) }
                        .filter { Triple(it.sourceConceptId, it.targetConceptId, it.relationType) !in existingNonSeedKeys }
                    validSeedRelations.chunked(1000).forEach { chunk ->
                        conceptRelationDao.upsertRelations(chunk)
                    }
                }

                ensureDefaultAchievements()
                settingsDao.setSetting(SettingEntity(SETTING_SEED_IMPORTED, "true"))
                settingsDao.setSetting(SettingEntity(SETTING_SEED_VERSION, targetSeedVersion))
                settingsDao.setSetting(SettingEntity(SETTING_SEED_REVISION, targetSeedRevision.toString()))
                settingsDao.setSetting(SettingEntity(SETTING_FA_INDEPENDENT_DIFF_VERSION, TARGET_FA_INDEPENDENT_DIFF_VERSION))
            }

            onProgress(1.0f, context.getString(R.string.seed_import_completed))
            Result.success(concepts.size)
        } catch (e: Exception) {
            e.printStackTrace()
            ensureDefaultAchievements()
            Result.failure(e)
        }
    }

    /**
     * بازیابی خودکار پیشرفت مطالعه از فایل‌های پشتیبان داخلی (پوشه safety_backups یا backups)
     * در صورتی که رکوردهای پیشرفت بر اثر خطای CASCADE نسخه قبلی پاک شده باشند.
     */
    private suspend fun recoverProgressFromLocalBackupsIfAvailable(
        existingConceptsMap: Map<String, ConceptEntity>
    ) {
        try {
            val candidateDirs = listOfNotNull(
                File(context.filesDir, "safety_backups"),
                File(context.filesDir, "backups"),
                context.getExternalFilesDir(null)
            )
            val jsonFiles = candidateDirs
                .filter { it.exists() && it.isDirectory }
                .flatMap { dir ->
                    dir.listFiles { f -> f.isFile && f.name.endsWith(".json", ignoreCase = true) }?.toList() ?: emptyList()
                }
                .sortedByDescending { it.lastModified() }

            if (jsonFiles.isEmpty()) return

            val existingContents = conceptDao.getAllContents()
            val existingContentsByKey = existingContents.groupBy { it.languageCode to it.canonicalKey }
            val reviewSessionDao = database.reviewSessionDao()

            for (file in jsonFiles) {
                try {
                    val jsonString = file.readText(Charsets.UTF_8)
                    val root = JSONObject(jsonString)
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

                    val lsJson = data.optJSONArray("learningStates")
                    val histJson = data.optJSONArray("reviewHistory")
                    if ((lsJson == null || lsJson.length() == 0) && (histJson == null || histJson.length() == 0)) {
                        continue
                    }

                    // نگاشت شناسه‌های کانسپت فایل پشتیبان به شناسه‌های موجود در دیتابیس
                    val idMap = mutableMapOf<String, String>()
                    val bContentsByConcept = mutableMapOf<String, MutableList<Pair<String, String>>>()
                    data.optJSONArray("contents")?.let { arr ->
                        for (i in 0 until arr.length()) {
                            val o = arr.getJSONObject(i)
                            val cid = o.optString("conceptId", "")
                            val lang = o.optString("languageCode", "es")
                            val text = o.optString("text", "")
                            val canon = o.optString("canonicalKey", TextUtilities.toCanonicalKey(text))
                            if (cid.isNotEmpty()) {
                                bContentsByConcept.getOrPut(cid) { mutableListOf() }.add(lang to canon)
                            }
                        }
                    }

                    data.optJSONArray("concepts")?.let { arr ->
                        for (i in 0 until arr.length()) {
                            val o = arr.getJSONObject(i)
                            val bId = o.optString("id", "")
                            if (bId.isNotEmpty()) {
                                if (existingConceptsMap.containsKey(bId)) {
                                    idMap[bId] = bId
                                } else {
                                    val pairs = bContentsByConcept[bId] ?: emptyList()
                                    val esPair = pairs.firstOrNull { it.first == "es" } ?: pairs.firstOrNull()
                                    val matchedId = esPair?.let { pair ->
                                        existingContentsByKey[pair]?.firstOrNull()?.conceptId
                                    }
                                    if (matchedId != null) {
                                        idMap[bId] = matchedId
                                    }
                                }
                            }
                        }
                    }

                    fun resolveConceptId(rawId: String): String? {
                        return idMap[rawId] ?: if (existingConceptsMap.containsKey(rawId)) rawId else null
                    }

                    val recoveredLearning = mutableListOf<LearningStateEntity>()
                    var hasPracticed = false
                    if (lsJson != null) {
                        for (i in 0 until lsJson.length()) {
                            val o = lsJson.getJSONObject(i)
                            val cid = resolveConceptId(o.optString("conceptId", "")) ?: continue
                            val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                            val stage = runCatching { Stage.valueOf(o.optString("stage", "DAILY")) }.getOrDefault(Stage.DAILY)
                            val nextDay = o.optString("nextReviewDay", "").ifEmpty { o.optString("nextReviewAt", "") }.takeIf { it.length >= 10 }?.take(10)
                            val lastDay = o.optString("lastReviewedDay", "").ifEmpty { o.optString("lastReviewedAt", "") }.takeIf { it.length >= 10 }?.take(10)
                            val sm2Reps = o.optInt("sm2Repetitions", 0)
                            val sm2Ef = o.optDouble("sm2EasinessFactor", 2.5).let { if (it.isNaN() || it < 1.3) 2.5 else it }
                            val sm2Interval = o.optInt("sm2IntervalDays", 0)
                            val fsrsStab = o.optDouble("fsrsStability", 0.0).let { if (it.isNaN() || it < 0.0) 0.0 else it }
                            val fsrsDiff = o.optDouble("fsrsDifficulty", 5.0).let { if (it.isNaN() || it < 1.0 || it > 10.0) 5.0 else it }
                            val fsrsReps = o.optInt("fsrsReps", 0)
                            val fsrsLapses = o.optInt("fsrsLapses", 0)
                            val fsrsState = o.optInt("fsrsState", 0)
                            if (lastDay != null || stage != Stage.DAILY || sm2Reps > 0 || fsrsReps > 0) {
                                hasPracticed = true
                            }
                            recoveredLearning.add(
                                LearningStateEntity(
                                    id = o.optString("id", UUID.randomUUID().toString()),
                                    conceptId = cid,
                                    direction = dir,
                                    stage = stage,
                                    nextReviewDay = nextDay,
                                    lastReviewedDay = lastDay,
                                    updatedAt = o.optLong("updatedAt", System.currentTimeMillis()),
                                    sm2Repetitions = sm2Reps,
                                    sm2EasinessFactor = sm2Ef,
                                    sm2IntervalDays = sm2Interval,
                                    fsrsStability = fsrsStab,
                                    fsrsDifficulty = fsrsDiff,
                                    fsrsReps = fsrsReps,
                                    fsrsLapses = fsrsLapses,
                                    fsrsState = fsrsState
                                )
                            )
                        }
                    }

                    if (!hasPracticed && (histJson == null || histJson.length() == 0)) {
                        continue
                    }

                    val recoveredDiff = mutableListOf<DifficultyStateEntity>()
                    data.optJSONArray("difficultyStates")?.let { dsArr ->
                        for (i in 0 until dsArr.length()) {
                            val o = dsArr.getJSONObject(i)
                            val cid = resolveConceptId(o.optString("conceptId", "")) ?: continue
                            val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                            val current = runCatching { VocabularyDifficulty.valueOf(o.optString("current", "EASY")) }.getOrDefault(VocabularyDifficulty.EASY)
                            recoveredDiff.add(
                                DifficultyStateEntity(
                                    id = o.optString("id", UUID.randomUUID().toString()),
                                    conceptId = cid,
                                    direction = dir,
                                    current = current,
                                    consecutiveCorrect = o.optInt("consecutiveCorrect", 0),
                                    consecutiveWrong = o.optInt("consecutiveWrong", 0),
                                    hasReachedVeryHard = o.optBoolean("hasReachedVeryHard", false)
                                )
                            )
                        }
                    }

                    val recoveredSessions = mutableListOf<ReviewSessionEntity>()
                    data.optJSONArray("reviewSessions")?.let { sArr ->
                        for (i in 0 until sArr.length()) {
                            val o = sArr.getJSONObject(i)
                            val sid = o.optString("id", "")
                            if (sid.isNotEmpty()) {
                                val rt = runCatching { ReviewType.valueOf(o.optString("reviewType", "DAILY")) }.getOrDefault(ReviewType.DAILY)
                                val m = runCatching { ReviewMode.valueOf(o.optString("mode", "FLASHCARD")) }.getOrDefault(ReviewMode.FLASHCARD)
                                val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                                val st = runCatching { SessionStatus.valueOf(o.optString("status", "COMPLETED")) }.getOrDefault(SessionStatus.COMPLETED)
                                val qlStr = o.optString("quizLevel", "")
                                val ql = if (qlStr.isNotEmpty()) QuizLevel.fromString(qlStr) else null
                                recoveredSessions.add(
                                    ReviewSessionEntity(
                                        id = sid,
                                        startedAt = o.optLong("startedAt", System.currentTimeMillis()),
                                        endedAt = if (o.has("endedAt") && !o.isNull("endedAt")) o.optLong("endedAt") else null,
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
                    }

                    val recoveredSessionItems = mutableListOf<ReviewSessionItemEntity>()
                    data.optJSONArray("reviewSessionItems")?.let { siArr ->
                        for (i in 0 until siArr.length()) {
                            val o = siArr.getJSONObject(i)
                            val cid = resolveConceptId(o.optString("conceptId", "")) ?: continue
                            val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                            val st = runCatching { SessionItemState.valueOf(o.optString("state", "PENDING")) }.getOrDefault(SessionItemState.PENDING)
                            recoveredSessionItems.add(
                                ReviewSessionItemEntity(
                                    id = o.optString("id", UUID.randomUUID().toString()),
                                    sessionId = o.optString("sessionId", ""),
                                    position = o.optInt("position", i),
                                    conceptId = cid,
                                    direction = dir,
                                    state = st
                                )
                            )
                        }
                    }

                    val recoveredHistory = mutableListOf<ReviewHistoryEntity>()
                    if (histJson != null) {
                        for (i in 0 until histJson.length()) {
                            val o = histJson.getJSONObject(i)
                            val cid = resolveConceptId(o.optString("conceptId", "")) ?: continue
                            val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                            val rt = runCatching { ReviewType.valueOf(o.optString("reviewType", "DAILY")) }.getOrDefault(ReviewType.DAILY)
                            val m = runCatching { ReviewMode.valueOf(o.optString("mode", "FLASHCARD")) }.getOrDefault(ReviewMode.FLASHCARD)
                            val sb = runCatching { Stage.valueOf(o.optString("stageBefore", "DAILY")) }.getOrDefault(Stage.DAILY)
                            val qlStr = o.optString("quizLevel", "")
                            val ql = if (qlStr.isNotEmpty()) QuizLevel.fromString(qlStr) else null
                            val revAt = o.optLong("reviewedAt", System.currentTimeMillis())
                            val revDay = o.optString("reviewedDay", "").takeIf { it.length >= 10 }?.take(10)
                                ?: SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(revAt))
                            recoveredHistory.add(
                                ReviewHistoryEntity(
                                    id = o.optString("id", UUID.randomUUID().toString()),
                                    sessionId = o.optString("sessionId", UUID.randomUUID().toString()),
                                    reviewAttemptId = o.optString("reviewAttemptId", "").ifEmpty { UUID.randomUUID().toString() },
                                    conceptId = cid,
                                    direction = dir,
                                    reviewedAt = revAt,
                                    reviewedDay = revDay,
                                    isCorrect = o.optBoolean("isCorrect", true),
                                    reviewType = rt,
                                    mode = m,
                                    stageBefore = sb,
                                    quizLevel = ql,
                                    optionsJson = if (o.has("optionsJson") && !o.isNull("optionsJson")) o.optString("optionsJson") else null,
                                    selectedIndex = if (o.has("selectedIndex") && !o.isNull("selectedIndex")) o.optInt("selectedIndex") else null,
                                    correctIndex = if (o.has("correctIndex") && !o.isNull("correctIndex")) o.optInt("correctIndex") else null
                                )
                            )
                        }
                    }

                    database.withTransaction {
                        if (recoveredLearning.isNotEmpty()) {
                            recoveredLearning.chunked(500).forEach { learningDao.insertLearningStates(it) }
                        }
                        if (recoveredDiff.isNotEmpty()) {
                            recoveredDiff.chunked(500).forEach { learningDao.insertDifficultyStates(it) }
                        }
                        if (recoveredSessions.isNotEmpty()) {
                            recoveredSessions.chunked(500).forEach { reviewSessionDao.upsertSessionsSafe(it) }
                        }
                        val validSessionIds = reviewSessionDao.getAllSessions().map { it.id }.toSet()
                        val validSessionItems = recoveredSessionItems.filter { it.sessionId in validSessionIds }
                        if (validSessionItems.isNotEmpty()) {
                            validSessionItems.chunked(500).forEach { reviewSessionDao.insertSessionItems(it) }
                        }
                        val validHistory = recoveredHistory.filter { it.sessionId in validSessionIds }
                        if (validHistory.isNotEmpty()) {
                            validHistory.chunked(500).forEach { reviewSessionDao.insertHistoryItems(it) }
                        }
                    }
                    break
                } catch (_: Exception) {
                    // اگر یک فایل بکاپ نامعتبر بود، فایل بعدی بررسی شود
                }
            }
        } catch (_: Exception) {
            // نادیده گرفتن خطا در بازیابی خودکار
        }
    }

    /**
     * اگر کاربر دارای کلمات تمرین‌شده است اما تاریخچه مرور (review_history) به دلیل خطای CASCADE خالی شده،
     * نشست‌ها و تاریخچه مرور را از فایل‌های پشتیبان داخلی (safety_backups / backups) بدون دست زدن به وضعیت یادگیری فعلی بازیابی می‌کند.
     */
    suspend fun recoverMissingHistoryFromLocalBackupsIfNeeded(): Int = withContext(Dispatchers.IO) {
        try {
            val reviewSessionDao = database.reviewSessionDao()
            if (reviewSessionDao.getAllHistory().isNotEmpty()) return@withContext 0
            if (learningDao.getTotalPracticedWordsCount() == 0) return@withContext 0

            val existingConceptsMap = conceptDao.getAllConcepts().associateBy { it.id }
            if (existingConceptsMap.isEmpty()) return@withContext 0

            val candidateDirs = listOfNotNull(
                File(context.filesDir, "safety_backups"),
                File(context.filesDir, "backups"),
                context.getExternalFilesDir(null)
            )
            val jsonFiles = candidateDirs
                .filter { it.exists() && it.isDirectory }
                .flatMap { dir ->
                    dir.listFiles { f -> f.isFile && f.name.endsWith(".json", ignoreCase = true) }?.toList() ?: emptyList()
                }
                .sortedByDescending { it.lastModified() }

            if (jsonFiles.isEmpty()) return@withContext 0

            val existingContentsByKey = conceptDao.getAllContents().groupBy { it.languageCode to it.canonicalKey }

            for (file in jsonFiles) {
                try {
                    val root = JSONObject(file.readText(Charsets.UTF_8))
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
                    val histJson = data.optJSONArray("reviewHistory")
                    if (histJson == null || histJson.length() == 0) continue

                    val idMap = mutableMapOf<String, String>()
                    val bContentsByConcept = mutableMapOf<String, MutableList<Pair<String, String>>>()
                    data.optJSONArray("contents")?.let { arr ->
                        for (i in 0 until arr.length()) {
                            val o = arr.getJSONObject(i)
                            val cid = o.optString("conceptId", "")
                            val lang = o.optString("languageCode", "es")
                            val text = o.optString("text", "")
                            val canon = o.optString("canonicalKey", TextUtilities.toCanonicalKey(text))
                            if (cid.isNotEmpty()) {
                                bContentsByConcept.getOrPut(cid) { mutableListOf() }.add(lang to canon)
                            }
                        }
                    }
                    data.optJSONArray("concepts")?.let { arr ->
                        for (i in 0 until arr.length()) {
                            val o = arr.getJSONObject(i)
                            val bId = o.optString("id", "")
                            if (bId.isNotEmpty()) {
                                if (existingConceptsMap.containsKey(bId)) {
                                    idMap[bId] = bId
                                } else {
                                    val pairs = bContentsByConcept[bId] ?: emptyList()
                                    val esPair = pairs.firstOrNull { it.first == "es" } ?: pairs.firstOrNull()
                                    val matchedId = esPair?.let { pair ->
                                        existingContentsByKey[pair]?.firstOrNull()?.conceptId
                                    }
                                    if (matchedId != null) {
                                        idMap[bId] = matchedId
                                    }
                                }
                            }
                        }
                    }
                    fun resolveConceptId(rawId: String): String? {
                        return idMap[rawId] ?: if (existingConceptsMap.containsKey(rawId)) rawId else null
                    }

                    val recoveredSessions = mutableListOf<ReviewSessionEntity>()
                    data.optJSONArray("reviewSessions")?.let { sArr ->
                        for (i in 0 until sArr.length()) {
                            val o = sArr.getJSONObject(i)
                            val sid = o.optString("id", "")
                            if (sid.isNotEmpty()) {
                                val rt = runCatching { ReviewType.valueOf(o.optString("reviewType", "DAILY")) }.getOrDefault(ReviewType.DAILY)
                                val m = runCatching { ReviewMode.valueOf(o.optString("mode", "FLASHCARD")) }.getOrDefault(ReviewMode.FLASHCARD)
                                val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                                val st = runCatching { SessionStatus.valueOf(o.optString("status", "COMPLETED")) }.getOrDefault(SessionStatus.COMPLETED)
                                val qlStr = o.optString("quizLevel", "")
                                val ql = if (qlStr.isNotEmpty()) QuizLevel.fromString(qlStr) else null
                                recoveredSessions.add(
                                    ReviewSessionEntity(
                                        id = sid,
                                        startedAt = o.optLong("startedAt", System.currentTimeMillis()),
                                        endedAt = if (o.has("endedAt") && !o.isNull("endedAt")) o.optLong("endedAt") else null,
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
                    }

                    val recoveredSessionItems = mutableListOf<ReviewSessionItemEntity>()
                    data.optJSONArray("reviewSessionItems")?.let { siArr ->
                        for (i in 0 until siArr.length()) {
                            val o = siArr.getJSONObject(i)
                            val cid = resolveConceptId(o.optString("conceptId", "")) ?: continue
                            val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                            val st = runCatching { SessionItemState.valueOf(o.optString("state", "PENDING")) }.getOrDefault(SessionItemState.PENDING)
                            recoveredSessionItems.add(
                                ReviewSessionItemEntity(
                                    id = o.optString("id", UUID.randomUUID().toString()),
                                    sessionId = o.optString("sessionId", ""),
                                    position = o.optInt("position", i),
                                    conceptId = cid,
                                    direction = dir,
                                    state = st
                                )
                            )
                        }
                    }

                    val recoveredHistory = mutableListOf<ReviewHistoryEntity>()
                    for (i in 0 until histJson.length()) {
                        val o = histJson.getJSONObject(i)
                        val cid = resolveConceptId(o.optString("conceptId", "")) ?: continue
                        val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                        val rt = runCatching { ReviewType.valueOf(o.optString("reviewType", "DAILY")) }.getOrDefault(ReviewType.DAILY)
                        val m = runCatching { ReviewMode.valueOf(o.optString("mode", "FLASHCARD")) }.getOrDefault(ReviewMode.FLASHCARD)
                        val sb = runCatching { Stage.valueOf(o.optString("stageBefore", "DAILY")) }.getOrDefault(Stage.DAILY)
                        val qlStr = o.optString("quizLevel", "")
                        val ql = if (qlStr.isNotEmpty()) QuizLevel.fromString(qlStr) else null
                        val revAt = o.optLong("reviewedAt", System.currentTimeMillis())
                        val revDay = o.optString("reviewedDay", "").takeIf { it.length >= 10 }?.take(10)
                            ?: SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(revAt))
                        recoveredHistory.add(
                            ReviewHistoryEntity(
                                id = o.optString("id", UUID.randomUUID().toString()),
                                sessionId = o.optString("sessionId", UUID.randomUUID().toString()),
                                reviewAttemptId = o.optString("reviewAttemptId", "").ifEmpty { UUID.randomUUID().toString() },
                                conceptId = cid,
                                direction = dir,
                                reviewedAt = revAt,
                                reviewedDay = revDay,
                                isCorrect = o.optBoolean("isCorrect", true),
                                reviewType = rt,
                                mode = m,
                                stageBefore = sb,
                                quizLevel = ql,
                                optionsJson = if (o.has("optionsJson") && !o.isNull("optionsJson")) o.optString("optionsJson") else null,
                                selectedIndex = if (o.has("selectedIndex") && !o.isNull("selectedIndex")) o.optInt("selectedIndex") else null,
                                correctIndex = if (o.has("correctIndex") && !o.isNull("correctIndex")) o.optInt("correctIndex") else null
                            )
                        )
                    }

                    if (recoveredHistory.isNotEmpty()) {
                        var insertedCount = 0
                        database.withTransaction {
                            if (recoveredSessions.isNotEmpty()) {
                                recoveredSessions.chunked(500).forEach { reviewSessionDao.upsertSessionsSafe(it) }
                            }
                            val validSessionIds = reviewSessionDao.getAllSessions().map { it.id }.toSet()
                            val validSessionItems = recoveredSessionItems.filter { it.sessionId in validSessionIds }
                            if (validSessionItems.isNotEmpty()) {
                                validSessionItems.chunked(500).forEach { reviewSessionDao.insertSessionItems(it) }
                            }
                            val validHistory = recoveredHistory.filter { it.sessionId in validSessionIds }
                            if (validHistory.isNotEmpty()) {
                                validHistory.chunked(500).forEach { reviewSessionDao.insertHistoryItems(it) }
                                insertedCount = validHistory.size
                            }
                        }
                        if (insertedCount > 0) return@withContext insertedCount
                    }
                } catch (_: Exception) {
                }
            }
            0
        } catch (_: Exception) {
            0
        }
    }

    private suspend fun ensureDefaultAchievements() {
        val initialAchievements = AchievementId.values().map {
            AchievementEntity(id = it.name, unlockedAt = null, progress = 0)
        }
        achievementDao.insertAchievements(initialAchievements)
    }
}
