package com.manidigit.yadin.data.repository

import android.content.Context
import androidx.room.withTransaction
import com.manidigit.yadin.BuildConfig
import com.manidigit.yadin.R
import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.AchievementEntity
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.domain.model.AchievementId
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.InputStream
import java.util.UUID
import java.util.zip.GZIPInputStream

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

    private val catalogRepairer by lazy {
        SeedCatalogRepairer(database, conceptDao, learningDao, settingsDao)
    }

    private val backupRecovery by lazy {
        SeedBackupRecovery(context, database, conceptDao, learningDao)
    }

    private val bilingualCatalogSyncer by lazy {
        SeedBilingualCatalogSyncer(conceptDao, database.translationDao())
    }

    companion object {
        val CURRENT_SEED_VERSION: String = BuildConfig.BUNDLED_SEED_VERSION
        val CURRENT_BUNDLED_SEED_REVISION: Int = BuildConfig.BUNDLED_SEED_REVISION
        const val SETTING_SEED_IMPORTED = "seedImported"
        const val SETTING_SEED_VERSION = "seedVersion"
        const val SETTING_SEED_REVISION = "seedRevision"
        const val SETTING_SCHEMA_VERSION = "catalogSchemaVersion"
        const val SETTING_FA_INDEPENDENT_DIFF_VERSION = "fa_independent_difficulty_v1"
        internal const val TARGET_FA_INDEPENDENT_DIFF_VERSION = "v1"
        internal const val TARGET_SCHEMA_VERSION = 2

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
            if (settingsDao.getSetting(SETTING_SEED_REVISION) == null) {
                settingsDao.setSetting(SettingEntity(SETTING_SEED_REVISION, installedRevision.toString()))
            }
            // Shared Data Contract v2: lazy card state initialization — never pre-seed empty rows.
            return@withContext false
        }
        totalCount == 0
    }

    /**
     * مقداردهی و هم‌ترازسازی یک‌باره سطح دشواری مستقل کلمات فارسی برای جهت معکوس (فارسی به اسپانیایی)
     * فقط برای ردیف‌های تمرین‌نشده، بدون دست‌زدن به سابقه مطالعه یا داده‌های اسپانیایی.
     */
    suspend fun backfillIndependentPersianDifficultyIfNeeded(force: Boolean = false): Int =
        catalogRepairer.backfillIndependentPersianDifficultyIfNeeded(force)

    /**
     * ترمیم خودکار کاتالوگ دوزبانه (مفاهیم فارسی و جدول translations) در دستگاه‌هایی که پیش‌تر
     * با نسخه قدیمی‌تر بذر نصب شده‌اند، بدون دست‌زدن به سابقه مطالعه یا داده‌های شخصی کاربر.
     */
    suspend fun repairBilingualCatalogIfNeeded(): Int =
        catalogRepairer.repairBilingualCatalogIfNeeded()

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
            val gzStream = try {
                GZIPInputStream(context.assets.open("seed/vocabulary_seed.json.gz"))
            } catch (_: Exception) {
                context.assets.open("seed/vocabulary_seed.json")
            }
            gzStream.use { assetStream ->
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
            val (_, installedRevision) = getInstalledSeedInfo()
            val installedSchemaVersion = settingsDao.getSetting(SETTING_SCHEMA_VERSION)?.toIntOrNull() ?: 1

            // Reject catalog downgrades on populated databases.
            if (existingConceptIds.isNotEmpty() && targetSeedRevision > 0 && targetSeedRevision < installedRevision) {
                return@withContext Result.failure(
                    IllegalStateException("Refusing catalog downgrade from rev $installedRevision to rev $targetSeedRevision")
                )
            }

            // Legacy recovery only for pre-v2 databases where learning_states were pre-seeded.
            if (existingConceptIds.isNotEmpty() && installedSchemaVersion < TARGET_SCHEMA_VERSION) {
                val currentLearningCount = learningDao.getLearningStateCount()
                if (currentLearningCount < existingConceptIds.size * 2) {
                    backupRecovery.recoverProgressFromLocalBackupsIfAvailable(existingConceptsMap)
                }
            }

            val parsedPayload = SeedPayloadJsonParser.parse(inputStream)
            if (parsedPayload.schemaVersion >= TARGET_SCHEMA_VERSION) {
                return@withContext importUnifiedV2Catalog(
                    parsedPayload = parsedPayload,
                    targetSeedVersion = targetSeedVersion,
                    targetSeedRevision = targetSeedRevision,
                    onProgress = onProgress
                )
            }

            val linkedSeed = parsedPayload.persianLinks.isNotEmpty()
            val faDefaults = parsedPayload.persianLinks.values.associate { it.faId to it.difficulty }
            if (linkedSeed) {
                require(parsedPayload.contents.count { it.languageCode == "fa" } == parsedPayload.persianLinks.size)
            }
            val categories = parsedPayload.categories
            val concepts = parsedPayload.concepts
            val contents = parsedPayload.contents
            val seedDifficultyStates = parsedPayload.seedDifficultyStates
            val seedConceptCategories = parsedPayload.seedConceptCategories
            val seedRelations = parsedPayload.seedRelations
            val obsoleteSeedConceptIds = parsedPayload.obsoleteSeedConceptIds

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
            val existingFocusConcepts = if (existingConceptIds.isNotEmpty()) {
                database.focusConceptDao().getAllFocusConcepts()
            } else {
                emptyList()
            }
            val rawMergeRedirectsSetting = database.settingsDao().getSetting(
                com.manidigit.yadin.domain.algorithm.VocabularyAuditService.LOCAL_MERGED_REDIRECTS_KEY
            )
            val migrationPlan = SeedConceptMigrationPlanner.buildPlan(
                existingConceptsMap = existingConceptsMap,
                existingLearningStates = existingLearningStates,
                existingDiffStates = existingDiffStates,
                existingUserCardStates = existingUserCardStates,
                allExistingContents = allExistingContents,
                existingFocusConcepts = existingFocusConcepts,
                rawLocalMergeRedirectsSetting = rawMergeRedirectsSetting,
                concepts = concepts,
                contents = contents,
                seedDifficultyStates = seedDifficultyStates,
                seedConceptCategories = seedConceptCategories,
                obsoleteSeedConceptIds = obsoleteSeedConceptIds,
                stableCatalog = linkedSeed
            )
            val localMergeRedirects = migrationPlan.localMergeRedirects
            val duplicateToTargetSeedMap = migrationPlan.duplicateToTargetSeedMap
            val obsoleteToDelete = migrationPlan.obsoleteToDelete
            val activeExistingConceptIds = migrationPlan.activeExistingConceptIds
            val practicedLearningKeys = migrationPlan.practicedLearningKeys
            val migratedLearningStates = migrationPlan.migratedLearningStates
            val migratedDiffStates = migrationPlan.migratedDiffStates
            val migratedUserCardStates = migrationPlan.migratedUserCardStates
            val migratedFocusConcepts = migrationPlan.migratedFocusConcepts
            val newConcepts = migrationPlan.newConcepts
            val conceptsToUpdateCat = migrationPlan.conceptsToUpdateCat
            val mergedSeedContents = migrationPlan.mergedSeedContents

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

                val translationDao = database.translationDao()
                // Retire only explicit global IDs. Never delete their history or match personal words by spelling.
                val retired = parsedPayload.retiredGlobalIds.mapNotNull { existingConceptsMap[it] }
                    .filter { it.scope == "global" && it.active }
                retired.map { it.copy(active = false, updatedAt = now) }.chunked(400).forEach {
                    conceptDao.updateConcepts(it)
                }
                retired.filter { it.languageCode == "es" }.forEach { translationDao.softDeleteByEsId(it.id, now) }
                val faSyncResult = bilingualCatalogSyncer.syncGlobalFaCatalogAndTranslations(
                    linkInfo = parsedPayload.persianLinks,
                    concepts = concepts,
                    mergedSeedContents = mergedSeedContents,
                    activeExistingConceptIds = activeExistingConceptIds,
                    localMergeRedirects = localMergeRedirects,
                    now = now
                )
                val existingGlobalFaById = faSyncResult.existingGlobalFaById
                val faConceptsToInsert = faSyncResult.faConceptsToInsert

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
                        val faDefault = faDefaults[cid]
                        val seedDiff = if (faConcept == null) seedDiffMap[key] else faDefault?.let {
                            DifficultyStateEntity(id = existingDiff?.id ?: UUID.randomUUID().toString(),
                                conceptId = cid, direction = dir, current = it,
                                hasReachedVeryHard = it == VocabularyDifficulty.VERY_HARD)
                        }
                        if (linkedSeed && existingDiff != null && key in practicedLearningKeys) continue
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

            database.compactStorage(runVacuum = obsoleteToDelete.isNotEmpty() || activeExistingConceptIds.isNotEmpty())

            onProgress(1.0f, context.getString(R.string.seed_import_completed))
            Result.success(concepts.size)
        } catch (e: Exception) {
            e.printStackTrace()
            ensureDefaultAchievements()
            Result.failure(e)
        }
    }

    /**
     * اگر کاربر دارای کلمات تمرین‌شده است اما تاریخچه مرور (review_history) به دلیل خطای CASCADE خالی شده،
     * نشست‌ها و تاریخچه مرور را از فایل‌های پشتیبان داخلی (safety_backups / backups) بدون دست زدن به وضعیت یادگیری فعلی بازیابی می‌کند.
     */
    suspend fun recoverMissingHistoryFromLocalBackupsIfNeeded(): Int =
        backupRecovery.recoverMissingHistoryFromLocalBackupsIfNeeded()

    /**
     * Imports a Shared Data Contract v2 catalog (`schemaVersion >= 2`) cleanly without
     * pre-seeding empty `learning_states`, `difficulty_states`, or `user_card_state` rows.
     * Preserves personal concepts, review history, and remaps legacy FA IDs via `catalog_id_aliases`.
     */
    private suspend fun importUnifiedV2Catalog(
        parsedPayload: ParsedSeedPayload,
        targetSeedVersion: String,
        targetSeedRevision: Int,
        onProgress: (Float, String) -> Unit
    ): Result<Int> {
        val concepts = parsedPayload.concepts
        val translations = parsedPayload.translations
        if (concepts.isEmpty() || translations.isEmpty()) {
            throw IllegalStateException("Unified v2 catalog payload contains no concepts or translations")
        }

        val now = System.currentTimeMillis()
        val categories = parsedPayload.categories
        val idAliases = parsedPayload.idAliases
        val aliasMap = idAliases.associate { it.legacyId to it.canonicalId }
        val seedConceptCategories = parsedPayload.seedConceptCategories
        val seedRelations = parsedPayload.seedRelations
        val retiredSet = parsedPayload.retiredGlobalIds.toSet()

        val primaryConceptCategories = concepts.mapNotNull { concept ->
            concept.categoryId?.let { catId -> ConceptCategoryEntity(concept.id, catId) }
        }
        val allConceptCategories = (primaryConceptCategories + seedConceptCategories).distinct()

        val existingEs = conceptDao.getConceptsByLanguage("es")
        val existingFa = conceptDao.getConceptsByLanguage("fa")
        val existingById = (existingEs + existingFa).associateBy { it.id }

        val toInsert = mutableListOf<com.manidigit.yadin.data.local.entity.ConceptEntity>()
        val toUpdate = mutableListOf<com.manidigit.yadin.data.local.entity.ConceptEntity>()
        val globalConceptIds = HashSet<String>(concepts.size)
        for (c in concepts) {
            globalConceptIds.add(c.id)
            val existing = existingById[c.id]
            val normalized = c.copy(
                scope = "global",
                active = if (c.id in retiredSet) false else c.active,
                updatedAt = now
            )
            if (existing == null) {
                toInsert.add(normalized)
            } else if (existing.scope == "global") {
                toUpdate.add(
                    normalized.copy(
                        createdAt = existing.createdAt,
                        note = normalized.note ?: existing.note
                    )
                )
            }
        }

        val retiredToUpdate = existingById.values
            .filter { it.scope == "global" && it.active && it.id in retiredSet && it.id !in globalConceptIds }
            .map { it.copy(active = false, updatedAt = now) }

        val personalConceptIds = existingById.values.filter { it.scope != "global" }.map { it.id }.toSet()
        val validConceptIdSet = HashSet<String>(globalConceptIds.size + personalConceptIds.size).apply {
            addAll(globalConceptIds)
            addAll(personalConceptIds)
        }

        val reviewSessionDao = database.reviewSessionDao()
        val conceptRelationDao = database.conceptRelationDao()
        val focusConceptDao = database.focusConceptDao()
        val translationDao = database.translationDao()
        val ucsDao = database.userCardStateDao()
        val aliasDao = database.catalogIdAliasDao()

        onProgress(0.45f, context.getString(R.string.seed_categorizing_topics))

        database.withTransaction {
            if (categories.isNotEmpty()) {
                conceptDao.insertCategories(categories)
            }

            if (toInsert.isNotEmpty()) {
                toInsert.chunked(500).forEach { conceptDao.insertConceptsIgnore(it) }
            }
            if (toUpdate.isNotEmpty()) {
                toUpdate.chunked(500).forEach { conceptDao.updateConcepts(it) }
            }
            if (retiredToUpdate.isNotEmpty()) {
                retiredToUpdate.chunked(400).forEach { conceptDao.updateConcepts(it) }
                retiredToUpdate.filter { it.languageCode == "es" }.forEach {
                    translationDao.softDeleteByEsId(it.id, now)
                }
            }

            if (idAliases.isNotEmpty()) {
                idAliases.chunked(500).forEach { aliasDao.upsertAll(it) }
                for ((legacyId, canonicalId) in aliasMap) {
                    if (legacyId == canonicalId || canonicalId !in validConceptIdSet) continue
                    // Safely remap review history, session items, focus, and relations.
                    reviewSessionDao.repointReviewHistory(listOf(legacyId), canonicalId)
                    reviewSessionDao.repointReviewSessionItems(listOf(legacyId), canonicalId)
                    conceptRelationDao.repointSourceConcept(listOf(legacyId), canonicalId)
                    conceptRelationDao.repointTargetConcept(listOf(legacyId), canonicalId)

                    val legacyFocus = focusConceptDao.getFocusConcept(legacyId)
                    if (legacyFocus != null) {
                        val existingFocus = focusConceptDao.getFocusConcept(canonicalId)
                        if (existingFocus == null) {
                            focusConceptDao.upsertFocusConcept(legacyFocus.copy(conceptId = canonicalId))
                        }
                        focusConceptDao.deleteFocusConcept(legacyId)
                    }

                    // Remap user_card_state rows only when canonical row is absent or older.
                    for (dir in listOf(CardDirection.NORMAL, CardDirection.REVERSE)) {
                        val legacyUcs = ucsDao.getState(legacyId, dir) ?: continue
                        val canonicalUcs = ucsDao.getState(canonicalId, dir)
                        if (canonicalUcs == null) {
                            ucsDao.deleteById(legacyUcs.id)
                            ucsDao.upsert(legacyUcs.copy(conceptId = canonicalId, rev = legacyUcs.rev + 1L, updatedAt = now))
                        } else if (legacyUcs.updatedAt > canonicalUcs.updatedAt) {
                            ucsDao.deleteById(legacyUcs.id)
                            ucsDao.upsert(
                                legacyUcs.copy(
                                    id = canonicalUcs.id,
                                    conceptId = canonicalId,
                                    totalReviews = maxOf(legacyUcs.totalReviews, canonicalUcs.totalReviews),
                                    totalCorrect = maxOf(legacyUcs.totalCorrect, canonicalUcs.totalCorrect),
                                    lapses = maxOf(legacyUcs.lapses, canonicalUcs.lapses),
                                    rev = maxOf(legacyUcs.rev, canonicalUcs.rev) + 1L,
                                    updatedAt = now
                                )
                            )
                        } else {
                            ucsDao.deleteById(legacyUcs.id)
                        }
                    }

                    // Remap legacy learning/difficulty rows if present without deleting canonical data.
                    val legacyLsList = learningDao.getLearningStatesForConcept(legacyId)
                    for (ls in legacyLsList) {
                        val canonicalLs = learningDao.getLearningState(canonicalId, ls.direction)
                        if (canonicalLs == null) {
                            learningDao.insertLearningState(ls.copy(conceptId = canonicalId))
                        }
                    }
                    if (legacyLsList.isNotEmpty()) {
                        learningDao.deleteLearningStatesForConcepts(listOf(legacyId))
                    }
                    val legacyDsList = learningDao.getDifficultyStatesForConcept(legacyId)
                    for (ds in legacyDsList) {
                        val canonicalDs = learningDao.getDifficultyState(canonicalId, ds.direction)
                        if (canonicalDs == null) {
                            learningDao.insertDifficultyState(ds.copy(conceptId = canonicalId))
                        }
                    }
                    if (legacyDsList.isNotEmpty()) {
                        learningDao.deleteDifficultyStatesForConcepts(listOf(legacyId))
                    }
                }
            }

            onProgress(0.70f, context.getString(R.string.seed_categorizing_topics))

            if (globalConceptIds.isNotEmpty()) {
                globalConceptIds.toList().chunked(500).forEach { chunkIds ->
                    conceptDao.deleteConceptCategoriesForConcepts(chunkIds)
                }
            }
            if (allConceptCategories.isNotEmpty()) {
                allConceptCategories.chunked(1000).forEach { conceptDao.insertConceptCategories(it) }
            }

            val validTranslations = translations.filter { it.esId in validConceptIdSet && it.faId in validConceptIdSet }
            validTranslations.chunked(1000).forEach { translationDao.upsertTranslations(it) }

            onProgress(0.88f, context.getString(R.string.seed_categorizing_topics))

            if (seedRelations.isNotEmpty()) {
                conceptRelationDao.deleteRelationsBySources(listOf("SEED"))
                val existingNonSeedKeys = conceptRelationDao.getAllRelations()
                    .map { BilingualCatalogSupport.canonicalizeRelation(it) }
                    .map { Triple(it.sourceConceptId, it.targetConceptId, it.relationType) }
                    .toHashSet()
                val validSeedRelations = seedRelations
                    .map { rel ->
                        val remappedSrc = aliasMap[rel.sourceConceptId] ?: rel.sourceConceptId
                        val remappedTgt = aliasMap[rel.targetConceptId] ?: rel.targetConceptId
                        BilingualCatalogSupport.canonicalizeRelation(
                            rel.copy(sourceConceptId = remappedSrc, targetConceptId = remappedTgt)
                        )
                    }
                    .filter { rel ->
                        rel.sourceConceptId in validConceptIdSet &&
                            rel.targetConceptId in validConceptIdSet &&
                            rel.sourceConceptId != rel.targetConceptId
                    }
                    .distinctBy { Triple(it.sourceConceptId, it.targetConceptId, it.relationType) }
                    .filter { Triple(it.sourceConceptId, it.targetConceptId, it.relationType) !in existingNonSeedKeys }
                validSeedRelations.chunked(1000).forEach { conceptRelationDao.upsertRelations(it) }
            }

            ensureDefaultAchievements()
            settingsDao.setSetting(SettingEntity(SETTING_SEED_IMPORTED, "true"))
            settingsDao.setSetting(SettingEntity(SETTING_SEED_VERSION, targetSeedVersion))
            settingsDao.setSetting(SettingEntity(SETTING_SEED_REVISION, targetSeedRevision.toString()))
            settingsDao.setSetting(SettingEntity(SETTING_SCHEMA_VERSION, parsedPayload.schemaVersion.toString()))
            settingsDao.setSetting(SettingEntity(SETTING_FA_INDEPENDENT_DIFF_VERSION, TARGET_FA_INDEPENDENT_DIFF_VERSION))
        }

        database.compactStorage(runVacuum = retiredToUpdate.isNotEmpty())
        onProgress(1.0f, context.getString(R.string.seed_import_completed))
        return Result.success(concepts.size)
    }

    private suspend fun ensureDefaultAchievements() {
        val initialAchievements = AchievementId.values().map {
            AchievementEntity(id = it.name, unlockedAt = null, progress = 0)
        }
        achievementDao.insertAchievements(initialAchievements)
    }
}
