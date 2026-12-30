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
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService
import com.manidigit.yadin.domain.model.AchievementId
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.InputStream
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
        const val SETTING_FA_INDEPENDENT_DIFF_VERSION = "fa_independent_difficulty_v1"
        internal const val TARGET_FA_INDEPENDENT_DIFF_VERSION = "v1"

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
                catalogRepairer.repairMissingStatesQuickly()
            }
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
                    backupRecovery.recoverProgressFromLocalBackupsIfAvailable(existingConceptsMap)
                }
            }

            val parsedPayload = SeedPayloadJsonParser.parse(inputStream)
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

                val translationDao = database.translationDao()
                val faSyncResult = bilingualCatalogSyncer.syncGlobalFaCatalogAndTranslations(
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
     * اگر کاربر دارای کلمات تمرین‌شده است اما تاریخچه مرور (review_history) به دلیل خطای CASCADE خالی شده،
     * نشست‌ها و تاریخچه مرور را از فایل‌های پشتیبان داخلی (safety_backups / backups) بدون دست زدن به وضعیت یادگیری فعلی بازیابی می‌کند.
     */
    suspend fun recoverMissingHistoryFromLocalBackupsIfNeeded(): Int =
        backupRecovery.recoverMissingHistoryFromLocalBackupsIfNeeded()

    private suspend fun ensureDefaultAchievements() {
        val initialAchievements = AchievementId.values().map {
            AchievementEntity(id = it.name, unlockedAt = null, progress = 0)
        }
        achievementDao.insertAchievements(initialAchievements)
    }
}
