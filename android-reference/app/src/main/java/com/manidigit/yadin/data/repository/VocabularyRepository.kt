package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.DayCountRaw
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Category
import com.manidigit.yadin.domain.model.DuplicatePolicy
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.LanguageConstants
import com.manidigit.yadin.domain.model.ParsedEntry
import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.StatisticsSummary
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.model.VocabularyRelationEntry
import com.manidigit.yadin.domain.model.WordDetail
import com.manidigit.yadin.domain.model.isTypicallyBidirectional
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import androidx.room.withTransaction
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import java.util.UUID

class VocabularyRepository(
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val syncOutboxRecorder: com.manidigit.yadin.data.sync.SyncOutboxRecorder? = null,
    private val corrections: VocabularyCorrectionRepository? = null,
    private val correctionBundleLoader: () -> List<String> = { emptyList() },
    private val cloudApiClient: com.manidigit.yadin.data.remote.CloudApiClient? = null
) {
    private val effectiveCorrections by lazy {
        corrections ?: VocabularyCorrectionRepository(database, conceptDao, learningDao, syncOutboxRecorder, correctionBundleLoader)
    }


    private val focusConceptDao by lazy { database.focusConceptDao() }
    private val conceptRelationDao by lazy { database.conceptRelationDao() }
    private val translationDao by lazy { database.translationDao() }
    private val settingsDao by lazy { database.settingsDao() }
    // ISS-23: Dynamic current date ticker flow so day transition across midnight updates due and streak queries reactively
    private val currentDateFlow: Flow<String> = flow {
        while (true) {
            emit(ClockAndDayMath.todayDayString())
            delay(30_000)
        }
    }.distinctUntilChanged()

    private val analyticsRepository by lazy {
        VocabularyAnalyticsRepository(
            conceptDao = conceptDao,
            learningDao = learningDao,
            reviewSessionDao = reviewSessionDao,
            translationDao = translationDao,
            isBilingualReverseActive = { dir -> isBilingualReverseActive(dir) }
        )
    }

    private val relationsRepository by lazy {
        VocabularyRelationsRepository(
            database = database,
            conceptDao = conceptDao,
            syncOutboxRecorder = syncOutboxRecorder,
            batchLoadWordDetails = ::batchLoadWordDetails
        )
    }

    private val wordDetailLoader by lazy {
        VocabularyWordDetailLoader(
            conceptDao = conceptDao,
            learningDao = learningDao,
            focusConceptDao = focusConceptDao,
            translationDao = translationDao,
            getRelationsForConcept = ::getRelationsForConcept
        )
    }

    private val adminRepository by lazy {
        VocabularyAdminRepository(
            database = database,
            conceptDao = conceptDao,
            learningDao = learningDao,
            translationDao = translationDao,
            cloudApiClient = cloudApiClient
        )
    }

    private val statisticsRepository by lazy {
        VocabularyStatisticsRepository(
            learningDao = learningDao,
            reviewSessionDao = reviewSessionDao,
            translationDao = translationDao,
            currentDateFlow = currentDateFlow,
            isBilingualReverseFlow = ::isBilingualReverseFlow
        )
    }

    private val batchImporter by lazy {
        VocabularyBatchImporter(
            database = database,
            conceptDao = conceptDao,
            addWord = { sourceText, translations, categoryId, note, entryType, initialDifficulty ->
                addWord(
                    sourceText = sourceText,
                    translations = translations,
                    categoryId = categoryId,
                    note = note,
                    entryType = entryType,
                    initialDifficulty = initialDifficulty
                )
            },
            updateWord = { conceptId, sourceText, translations, categoryId, note, direction, entryType ->
                updateWord(
                    conceptId = conceptId,
                    sourceText = sourceText,
                    translations = translations,
                    categoryId = categoryId,
                    note = note,
                    direction = direction,
                    entryType = entryType
                )
            },
            updateConceptDifficulty = ::updateConceptDifficulty
        )
    }

    private fun isBilingualReverseFlow(direction: CardDirection): Flow<Boolean> {
        if (direction != CardDirection.REVERSE) return flowOf(false)
        return settingsDao.getSettingFlow(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_REVIEW_MODE)
            .map { raw ->
                val mode = if (raw.isNullOrBlank()) {
                    com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL
                } else {
                    com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.fromWireValue(raw)
                }
                mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL
            }
            .distinctUntilChanged()
    }

    private suspend fun isBilingualReverseActive(direction: CardDirection): Boolean {
        if (direction != CardDirection.REVERSE) return false
        val raw = settingsDao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_REVIEW_MODE)
        val mode = if (raw.isNullOrBlank()) {
            com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL
        } else {
            com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.fromWireValue(raw)
        }
        return mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL
    }

    fun getDueCountFlow(direction: CardDirection = CardDirection.NORMAL): Flow<Int> {
        return combine(
            currentDateFlow,
            isBilingualReverseFlow(direction),
            translationDao.getActiveFaPromptCountFlow()
        ) { today, bilingualReverse, faCount ->
            Triple(today, bilingualReverse, faCount)
        }.flatMapLatest { (today, bilingualReverse, faCount) ->
            if (bilingualReverse && faCount == 0) {
                flowOf(0)
            } else {
                learningDao.getDueCountFlow(
                    direction = direction,
                    todayDayString = today,
                    promptLanguage = if (bilingualReverse) "fa" else "es",
                    requireActiveEsLink = bilingualReverse
                )
            }
        }
    }

    fun getAllCategoriesFlow(): Flow<List<Category>> {
        return conceptDao.getAllCategoriesFlow().map { list ->
            list.map { Category(id = it.id, name = it.name, sortOrder = it.sortOrder, isDefault = it.isDefault) }
        }
    }

    suspend fun getAllCategories(): List<Category> {
        return conceptDao.getAllCategories().map {
            Category(id = it.id, name = it.name, sortOrder = it.sortOrder, isDefault = it.isDefault)
        }
    }

    suspend fun addCategory(name: String): Category {
        val cleanName = name.trim()
        val all = conceptDao.getAllCategories()
        val existing = all.firstOrNull { it.name.equals(cleanName, ignoreCase = true) }
        if (existing != null) {
            return Category(id = existing.id, name = existing.name, sortOrder = existing.sortOrder, isDefault = existing.isDefault)
        }
        val id = UUID.randomUUID().toString()
        val maxSort = all.maxOfOrNull { it.sortOrder } ?: 0
        val sortOrder = maxSort + 1
        val entity = CategoryEntity(id = id, name = cleanName, sortOrder = sortOrder, isDefault = false)
        database.withTransaction {
            conceptDao.insertCategory(entity)
            syncOutboxRecorder?.recordPersonalCategoryUpsert(id = id, name = cleanName, sortOrder = sortOrder)
        }
        return Category(id = id, name = cleanName, sortOrder = sortOrder, isDefault = false)
    }

    suspend fun updateCategory(id: String, name: String) {
        val cleanName = name.trim()
        if (cleanName.isNotBlank()) {
            database.withTransaction {
                val existing = conceptDao.getCategoryById(id)
                conceptDao.updateCategoryName(id, cleanName)
                if (existing != null && !existing.isDefault) {
                    syncOutboxRecorder?.recordPersonalCategoryUpsert(
                        id = id,
                        name = cleanName,
                        sortOrder = existing.sortOrder
                    )
                }
            }
        }
    }

    suspend fun deleteCategory(id: String) {
        database.withTransaction {
            val existing = conceptDao.getCategoryById(id)
            conceptDao.deleteCategory(id)
            if (existing != null && !existing.isDefault) {
                syncOutboxRecorder?.recordPersonalCategoryDelete(id)
            }
        }
    }

    fun getAllActiveConceptsFlow(): Flow<List<ConceptEntity>> {
        return conceptDao.getAllActiveConceptsFlow()
    }

    // --- Focus / Priority Pool ("مخزن کلمات مهم") ---

    fun getFocusedConceptIdsFlow(): Flow<List<String>> = focusConceptDao.getFocusedConceptIdsFlow()

    fun getFocusedCountFlow(): Flow<Int> = focusConceptDao.getFocusedCountFlow()

    suspend fun getFocusedCount(): Int = focusConceptDao.getFocusedCount()

    fun observeIsFocusedFlow(conceptId: String): Flow<Boolean> =
        focusConceptDao.observeFocusConceptFlow(conceptId).map { it?.isFocused == true }

    suspend fun toggleFocusConcept(
        conceptId: String,
        explicitFocused: Boolean? = null,
        priority: Int? = null,
        note: String? = null
    ): Boolean = database.withTransaction {
        val now = System.currentTimeMillis()
        val existing = focusConceptDao.getFocusConcept(conceptId)
        val newFocused = explicitFocused ?: !(existing?.isFocused == true)
        val entity = FocusConceptEntity(
            conceptId = conceptId,
            isFocused = newFocused,
            priority = (priority ?: existing?.priority ?: 1).coerceIn(1, 3),
            note = note ?: existing?.note,
            createdAt = existing?.createdAt ?: now,
            updatedAt = now
        )
        focusConceptDao.upsertFocusConcept(entity)
        syncOutboxRecorder?.recordFocusConcept(entity)
        newFocused
    }

    suspend fun updateFocusMetadata(conceptId: String, priority: Int, note: String?) = database.withTransaction {
        val now = System.currentTimeMillis()
        val existing = focusConceptDao.getFocusConcept(conceptId)
        val entity = FocusConceptEntity(
            conceptId = conceptId,
            isFocused = existing?.isFocused ?: true,
            priority = priority.coerceIn(1, 3),
            note = note?.trim()?.ifEmpty { null },
            createdAt = existing?.createdAt ?: now,
            updatedAt = now
        )
        focusConceptDao.upsertFocusConcept(entity)
        syncOutboxRecorder?.recordFocusConcept(entity)
    }

    // --- Concept Relations ("روابط کلمات") ---

    suspend fun getRelationsForConcept(conceptId: String): List<VocabularyRelationEntry> =
        relationsRepository.getRelationsForConcept(conceptId)

    fun getRelationsForConceptFlow(conceptId: String): Flow<List<VocabularyRelationEntry>> =
        relationsRepository.getRelationsForConceptFlow(conceptId)

    suspend fun searchRelationCandidates(
        query: String,
        excludeConceptId: String,
        limit: Int = 20
    ): List<WordDetail> =
        relationsRepository.searchRelationCandidates(query, excludeConceptId, limit)

    suspend fun addUserRelation(
        sourceConceptId: String,
        targetConceptId: String,
        relationType: RelationType,
        isBidirectional: Boolean = relationType.isTypicallyBidirectional(),
        note: String? = null
    ): Result<String> =
        relationsRepository.addUserRelation(sourceConceptId, targetConceptId, relationType, isBidirectional, note)

    suspend fun deleteRelation(relationId: String): Result<Unit> =
        relationsRepository.deleteRelation(relationId)

    suspend fun getWordDetail(conceptId: String): WordDetail? =
        wordDetailLoader.getWordDetail(conceptId)

    suspend fun searchFilteredPaged(
        query: String = "",
        categoryId: String? = null,
        stage: Stage? = null,
        direction: CardDirection = CardDirection.NORMAL,
        difficulty: com.manidigit.yadin.domain.model.VocabularyDifficulty? = null,
        onlyInactive: Boolean = false,
        onlyFocused: Boolean = false,
        grammarRoles: Set<GrammarRole> = emptySet(),
        onlyNegatives: Boolean = false,
        limit: Int = 50,
        offset: Int = 0
    ): Pair<List<WordDetail>, Boolean> {
        val bilingualReverse = isBilingualReverseActive(direction)
        if (bilingualReverse && translationDao.getActiveFaPromptCount() == 0) {
            return Pair(emptyList(), false)
        }
        val trimmed = query.trim()
        val searchQuery = if (trimmed.isEmpty()) "" else TextUtilities.searchKey(trimmed)
        val hasRoleFilter = grammarRoles.isNotEmpty()
        val entities = conceptDao.searchConceptsFiltered(
            query = trimmed,
            searchKey = searchQuery,
            categoryId = categoryId,
            stage = stage?.name,
            direction = direction,
            difficulty = difficulty?.name,
            onlyInactive = onlyInactive,
            onlyFocused = if (onlyFocused) 1 else 0,
            hasGrammarRoleFilter = if (hasRoleFilter) 1 else 0,
            grammarRoles = if (hasRoleFilter) grammarRoles.map { it.name } else listOf(""),
            onlyNegatives = if (onlyNegatives) 1 else 0,
            limit = limit,
            offset = offset,
            promptLanguage = if (bilingualReverse) "fa" else "es",
            requireEsLink = if (bilingualReverse) 1 else 0
        )
        if (entities.isEmpty()) return Pair(emptyList(), false)
        val details = batchLoadWordDetails(entities)
        val hasMore = entities.size >= limit
        return Pair(details, hasMore)
    }

    private suspend fun batchLoadWordDetails(entities: List<ConceptEntity>): List<WordDetail> =
        wordDetailLoader.batchLoadWordDetails(entities)

    suspend fun searchFiltered(
        query: String = "",
        categoryId: String? = null,
        stage: Stage? = null,
        direction: CardDirection = CardDirection.NORMAL,
        difficulty: com.manidigit.yadin.domain.model.VocabularyDifficulty? = null,
        onlyInactive: Boolean = false,
        onlyFocused: Boolean = false,
        grammarRoles: Set<GrammarRole> = emptySet(),
        onlyNegatives: Boolean = false,
        limit: Int = 50,
        offset: Int = 0
    ): List<WordDetail> {
        return searchFilteredPaged(
            query = query,
            categoryId = categoryId,
            stage = stage,
            direction = direction,
            difficulty = difficulty,
            onlyInactive = onlyInactive,
            onlyFocused = onlyFocused,
            grammarRoles = grammarRoles,
            onlyNegatives = onlyNegatives,
            limit = limit,
            offset = offset
        ).first
    }

    suspend fun reactivateWord(conceptId: String): Result<Unit> {
        return try {
            database.withTransaction {
                val now = System.currentTimeMillis()
                conceptDao.reactivateConcept(conceptId, now)
                val reactivatedConcept = conceptDao.getConceptById(conceptId)
                if (reactivatedConcept != null) {
                    val contents = conceptDao.getContentsForConcept(conceptId)
                    val categories = conceptDao.getCategoriesForConcept(conceptId).map { it.id }
                    val diff = learningDao.getDifficultyState(conceptId, CardDirection.NORMAL)?.current?.name
                        ?: VocabularyDifficulty.EASY.name
                    syncOutboxRecorder?.recordPersonalConceptUpsert(
                        concept = reactivatedConcept,
                        contents = contents,
                        categoryIds = categories,
                        defaultDifficulty = diff
                    )
                }
            }
            Result.success(Unit)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun purgeInactiveWords(): Int = database.withTransaction {
        val inactives = conceptDao.getInactiveConcepts()
        if (inactives.isEmpty()) return@withTransaction 0
        val ids = inactives.map { it.id }
        ids.chunked(300).forEach { chunk ->
            conceptRelationDao.deleteRelationsForConcepts(chunk)
            focusConceptDao.deleteFocusConceptsForConcepts(chunk)
            database.translationDao().deleteTranslationsForConcepts(chunk)
            conceptDao.deleteContentsForConcepts(chunk)
            conceptDao.deleteConceptCategoriesForConcepts(chunk)
            learningDao.deleteLearningStatesForConcepts(chunk)
            learningDao.deleteDifficultyStatesForConcepts(chunk)
            reviewSessionDao.deleteSessionItemsForConcepts(chunk)
            reviewSessionDao.deleteHistoryForConcepts(chunk)
            conceptDao.deleteConceptsPermanently(chunk)
        }
        reviewSessionDao.deleteEmptySessions()
        inactives.size
    }

    suspend fun search(query: String, limit: Int = 100): List<WordDetail> {
        val trimmed = query.trim()
        val entities = if (trimmed.isEmpty()) {
            emptyList()
        } else {
            val searchKey = TextUtilities.searchKey(trimmed)
            conceptDao.searchConcepts(query = trimmed, searchKey = searchKey, limit = limit)
        }
        return batchLoadWordDetails(entities)
    }

    suspend fun getRecentWords(limit: Int = 50): List<WordDetail> {
        val entities = conceptDao.searchConcepts(query = "", searchKey = "", limit = limit)
        return batchLoadWordDetails(entities)
    }

    suspend fun addWord(
        sourceText: String,
        translations: List<String>,
        categoryId: String? = null,
        note: String? = null,
        direction: CardDirection = CardDirection.NORMAL,
        entryType: EntryType = EntryType.WORD,
        categoryIds: List<String> = emptyList(),
        initialDifficulty: VocabularyDifficulty = VocabularyDifficulty.EASY,
        grammarRole: GrammarRole? = null,
        isNegative: Boolean = false
    ): Result<String> {
        val isEn = java.util.Locale.getDefault().language == "en"
        val cleanSource = sourceText.trim()
        if (cleanSource.isEmpty()) {
            return Result.failure(
                IllegalArgumentException(
                    if (isEn) "Source word cannot be empty" else "واژه ورودی نمی‌تواند خالی باشد"
                )
            )
        }
        val cleanTranslations = translations.map { it.trim() }.filter { it.isNotEmpty() }
        if (cleanTranslations.isEmpty()) {
            return Result.failure(
                IllegalArgumentException(
                    if (isEn) "At least one translation must be entered" else "حداقل یک ترجمه باید وارد شود"
                )
            )
        }

        // حفظ نقش اصیل زبان‌ها در پایگاه داده (اسپانیایی: مبدأ، فارسی: مقصد)
        val canonicalSourceLang = LanguageConstants.DEFAULT_SOURCE_LANGUAGE
        val canonicalTargetLang = LanguageConstants.DEFAULT_TARGET_LANGUAGE
        val (rawSourceText, rawFinalTranslations) = if (direction == CardDirection.REVERSE) {
            val spanishWord = cleanTranslations.firstOrNull { it.isNotBlank() } ?: cleanSource
            val sourcePersianList = cleanSource.split("،", ",", "\n").map { it.trim() }.filter { it.isNotEmpty() }
            val extraPersianList = cleanTranslations.drop(1).filter { it.isNotBlank() }
            val persianTranslations = TextUtilities.deduplicatePersianTranslations(sourcePersianList + extraPersianList)
            Pair(spanishWord, persianTranslations.ifEmpty { (sourcePersianList + extraPersianList).distinct() })
        } else {
            val deduped = TextUtilities.deduplicatePersianTranslations(cleanTranslations)
            Pair(cleanSource, deduped.ifEmpty { cleanTranslations.distinct() })
        }
        val finalSourceText = TextUtilities.normalizeSpanishPunctuation(rawSourceText).first
        val finalTranslations = rawFinalTranslations.map {
            TextUtilities.normalizePersianTranslation(it, finalSourceText).first
        }.distinct()

        val sourceCanonicalKey = TextUtilities.toCanonicalKey(finalSourceText)
        val now = System.currentTimeMillis()
        val effectivePrimaryCategory = categoryIds.firstOrNull() ?: categoryId

        return database.withTransaction {
            // بررسی عدم وجود واژه فعال تکراری با همین کلید قانونی (Issue 1.1)
            val existingActive = conceptDao.findActiveContentByCanonicalKey(canonicalSourceLang, sourceCanonicalKey)
            if (existingActive != null) {
                val dupMsg = if (isEn) {
                    "This word («$finalSourceText») is already registered in the dictionary."
                } else {
                    "این واژه («$finalSourceText») قبلاً در واژه‌نامه ثبت شده است."
                }
                return@withTransaction Result.failure(
                    IllegalStateException(dupMsg)
                )
            }

            // در صورت وجود واژه غیرفعال، فعال‌سازی مجدد و به‌روزرسانی آن
            val existingAny = conceptDao.findContentByCanonicalKey(canonicalSourceLang, sourceCanonicalKey)
            if (existingAny != null) {
                val existingConcept = conceptDao.getConceptById(existingAny.conceptId)
                if (existingConcept != null && !existingConcept.active) {
                    val updateRes = updateWord(
                        conceptId = existingConcept.id,
                        sourceText = finalSourceText,
                        translations = finalTranslations,
                        categoryId = effectivePrimaryCategory,
                        note = note,
                        direction = CardDirection.NORMAL,
                        entryType = entryType,
                        categoryIds = categoryIds,
                        updateGrammarMeta = true,
                        grammarRole = grammarRole,
                        isNegative = isNegative
                    )
                    return@withTransaction if (updateRes.isSuccess) {
                        updateConceptDifficulty(existingConcept.id, initialDifficulty)
                        Result.success(existingConcept.id)
                    } else {
                        val fallbackErr = if (isEn) "Error reactivating word" else "خطا در فعال‌سازی مجدد واژه"
                        Result.failure(updateRes.exceptionOrNull() ?: Exception(fallbackErr))
                    }
                }
            }

            val conceptId = UUID.randomUUID().toString()
            val concept = ConceptEntity(
                id = conceptId,
                entryType = entryType,
                categoryId = effectivePrimaryCategory,
                active = true,
                createdAt = now,
                updatedAt = now,
                grammarRole = grammarRole,
                isNegative = isNegative,
                scope = "personal",
                languageCode = "es",
                fullText = TextUtilities.cleanText(finalSourceText).take(1024)
            )

            val contents = mutableListOf<ContentEntity>()
            contents.add(
                ContentEntity(
                    id = UUID.randomUUID().toString(),
                    conceptId = conceptId,
                    languageCode = canonicalSourceLang,
                    text = finalSourceText,
                    canonicalKey = TextUtilities.toCanonicalKey(finalSourceText),
                    note = note?.trim()?.ifEmpty { null },
                    translationIndex = 0
                )
            )

            finalTranslations.forEachIndexed { idx, trans ->
                contents.add(
                    ContentEntity(
                        id = UUID.randomUUID().toString(),
                        conceptId = conceptId,
                        languageCode = canonicalTargetLang,
                        text = trans,
                        canonicalKey = TextUtilities.toCanonicalKey(trans),
                        note = null,
                        translationIndex = idx
                    )
                )
            }

            val today = ClockAndDayMath.todayDayString()
            // Default learning and difficulty states for both directions
            val normalLearning = LearningStateEntity(
                id = UUID.randomUUID().toString(),
                conceptId = conceptId,
                direction = CardDirection.NORMAL,
                stage = Stage.DAILY,
                nextReviewDay = today,
                lastReviewedDay = null,
                createdAt = now,
                updatedAt = now
            )
            val reverseLearning = LearningStateEntity(
                id = UUID.randomUUID().toString(),
                conceptId = conceptId,
                direction = CardDirection.REVERSE,
                stage = Stage.DAILY,
                nextReviewDay = today,
                lastReviewedDay = null,
                createdAt = now,
                updatedAt = now
            )
            val normalDiff = DifficultyStateEntity(
                id = UUID.randomUUID().toString(),
                conceptId = conceptId,
                direction = CardDirection.NORMAL,
                current = initialDifficulty,
                hasReachedVeryHard = initialDifficulty == VocabularyDifficulty.VERY_HARD,
                updatedAt = now
            )
            val reverseDiff = DifficultyStateEntity(
                id = UUID.randomUUID().toString(),
                conceptId = conceptId,
                direction = CardDirection.REVERSE,
                current = initialDifficulty,
                hasReachedVeryHard = initialDifficulty == VocabularyDifficulty.VERY_HARD,
                updatedAt = now
            )

            conceptDao.insertConcept(concept)
            conceptDao.insertContents(contents)
            BilingualCatalogSupport.syncConceptTranslations(
                conceptDao = conceptDao,
                translationDao = database.translationDao(),
                esConcept = concept,
                contents = contents,
                source = "USER",
                now = now,
                learningDao = learningDao
            )

            val allCatsToInsert = (categoryIds + listOfNotNull(categoryId)).distinct()
            allCatsToInsert.forEach { catId ->
                conceptDao.insertConceptCategory(ConceptCategoryEntity(conceptId, catId))
            }

            learningDao.insertLearningStates(listOf(normalLearning, reverseLearning))
            learningDao.insertDifficultyStates(listOf(normalDiff, reverseDiff))

            syncOutboxRecorder?.recordPersonalConceptUpsert(
                concept = concept,
                contents = contents,
                categoryIds = allCatsToInsert,
                defaultDifficulty = initialDifficulty.name
            )
            syncOutboxRecorder?.recordLearningState(normalLearning)
            syncOutboxRecorder?.recordLearningState(reverseLearning)
            syncOutboxRecorder?.recordDifficultyState(normalDiff)
            syncOutboxRecorder?.recordDifficultyState(reverseDiff)

            Result.success(conceptId)
        }
    }

    suspend fun updateWord(
        conceptId: String,
        sourceText: String,
        translations: List<String>,
        categoryId: String?,
        note: String?,
        direction: CardDirection = CardDirection.NORMAL,
        entryType: EntryType? = null,
        categoryIds: List<String> = emptyList(),
        updateGrammarMeta: Boolean = false,
        grammarRole: GrammarRole? = null,
        isNegative: Boolean = false
    ): Result<Unit> {
        return database.withTransaction {
            val existing = conceptDao.getConceptById(conceptId)
                ?: return@withTransaction Result.failure(
                    IllegalArgumentException(
                        if (java.util.Locale.getDefault().language == "en") "Concept not found" else "مفهوم یافت نشد"
                    )
                )
            if (existing.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)) {
                return@withTransaction Result.failure(
                    IllegalStateException("مدخل عمومی مستقل فارسی فقط خواندنی است.")
                )
            }
            if (existing.scope.equals("global", ignoreCase = true)) {
                return@withTransaction Result.failure(
                    IllegalStateException("مدخل عمومی فقط توسط مدیر قابل ویرایش است.")
                )
            }
            val now = System.currentTimeMillis()
            val effectivePrimaryCategory = categoryIds.firstOrNull() ?: categoryId
            val updatedConceptEntity = existing.copy(
                categoryId = effectivePrimaryCategory,
                entryType = entryType ?: existing.entryType,
                active = true,
                updatedAt = now,
                grammarRole = if (updateGrammarMeta) grammarRole else existing.grammarRole,
                isNegative = if (updateGrammarMeta) isNegative else existing.isNegative
            )
            conceptDao.updateConcept(updatedConceptEntity)

            // ISS-21 & ISS-10: Synchronize concept_categories join table
            conceptDao.deleteConceptCategories(conceptId)
            val allCatsToInsert = (categoryIds + listOfNotNull(categoryId)).distinct()
            allCatsToInsert.forEach { catId ->
                conceptDao.insertConceptCategory(ConceptCategoryEntity(conceptId, catId))
            }

            val canonicalSourceLang = LanguageConstants.DEFAULT_SOURCE_LANGUAGE
            val canonicalTargetLang = LanguageConstants.DEFAULT_TARGET_LANGUAGE

            val cleanSource = sourceText.trim()
            val cleanTranslations = translations.map { it.trim() }.filter { it.isNotEmpty() }.distinct()

            // اصلاح جابه‌جایی ناصحیح زبان مبدأ و مقصد در ویرایش از جهت برعکس (REVERSE)
            val (rawSourceText, rawFinalTranslations) = if (direction == CardDirection.REVERSE) {
                val spanishWord = cleanTranslations.firstOrNull { it.isNotBlank() } ?: cleanSource
                val sourcePersianList = cleanSource.split("،", ",", "\n").map { it.trim() }.filter { it.isNotEmpty() }
                val extraPersianList = cleanTranslations.drop(1).filter { it.isNotBlank() }
                val persianTranslations = TextUtilities.deduplicatePersianTranslations(sourcePersianList + extraPersianList)
                Pair(spanishWord, persianTranslations.ifEmpty { (sourcePersianList + extraPersianList).distinct() })
            } else {
                val deduped = TextUtilities.deduplicatePersianTranslations(cleanTranslations)
                Pair(cleanSource, deduped.ifEmpty { cleanTranslations })
            }
            val finalSourceText = TextUtilities.normalizeSpanishPunctuation(rawSourceText).first
            val finalTranslations = rawFinalTranslations.map {
                TextUtilities.normalizePersianTranslation(it, finalSourceText).first
            }.distinct()

            // بررسی عدم تداخل کلید قانونی با واژه‌های فعال دیگر (Issue 1.1)
            val newCanonicalKey = TextUtilities.toCanonicalKey(finalSourceText)
            val conflict = conceptDao.findActiveContentByCanonicalKey(canonicalSourceLang, newCanonicalKey)
            if (conflict != null && conflict.conceptId != conceptId) {
                val msg = if (java.util.Locale.getDefault().language == "en") {
                    "This word («$finalSourceText») is already registered in the dictionary."
                } else {
                    "این واژه («$finalSourceText») قبلاً در واژه‌نامه ثبت شده است."
                }
                return@withTransaction Result.failure(
                    IllegalStateException(msg)
                )
            }

            // ISS-21: Preserve stable IDs instead of deleting all contents and generating random UUIDs
            val existingContents = conceptDao.getContentsForConcept(conceptId)
            val existingSource = existingContents.firstOrNull { it.languageCode != canonicalTargetLang }
                ?: existingContents.firstOrNull { it.languageCode == canonicalSourceLang }
            val existingTargets = existingContents.filter { it.languageCode == canonicalTargetLang }.sortedBy { it.translationIndex }

            val sourceId = existingSource?.id ?: UUID.randomUUID().toString()
            val updatedSource = ContentEntity(
                id = sourceId,
                conceptId = conceptId,
                languageCode = existingSource?.languageCode?.takeIf { it != canonicalTargetLang } ?: canonicalSourceLang,
                text = finalSourceText,
                canonicalKey = TextUtilities.toCanonicalKey(finalSourceText),
                note = note?.trim()?.ifEmpty { null },
                translationIndex = 0
            )

            val updatedTargets = finalTranslations.mapIndexed { idx, trans ->
                val targetId = if (idx < existingTargets.size) existingTargets[idx].id else UUID.randomUUID().toString()
                ContentEntity(
                    id = targetId,
                    conceptId = conceptId,
                    languageCode = canonicalTargetLang,
                    text = trans,
                    canonicalKey = TextUtilities.toCanonicalKey(trans),
                    note = null,
                    translationIndex = idx
                )
            }

            // Remove excess obsolete target translations if count decreased
            if (existingTargets.size > finalTranslations.size) {
                val toDelete = existingTargets.drop(finalTranslations.size).map { it.id }
                conceptDao.deleteContents(toDelete)
            }

            val finalContents = listOf(updatedSource) + updatedTargets
            conceptDao.insertContents(finalContents)
            val updatedConcept = existing.copy(
                categoryId = effectivePrimaryCategory,
                entryType = entryType ?: existing.entryType,
                active = true,
                updatedAt = now,
                grammarRole = if (updateGrammarMeta) grammarRole else existing.grammarRole,
                isNegative = if (updateGrammarMeta) isNegative else existing.isNegative,
                languageCode = "es",
                fullText = TextUtilities.cleanText(finalSourceText).take(1024)
            )
            BilingualCatalogSupport.syncConceptTranslations(
                conceptDao = conceptDao,
                translationDao = database.translationDao(),
                esConcept = updatedConcept,
                contents = finalContents,
                source = if (updatedConcept.scope == "global") "SEED" else "USER",
                now = now,
                learningDao = learningDao
            )
            syncOutboxRecorder?.recordPersonalConceptUpsert(
                concept = updatedConcept,
                contents = finalContents,
                categoryIds = allCatsToInsert
            )
            Result.success(Unit)
        }
    }

    suspend fun saveAdminGlobalEsWord(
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
        clearPriorityStage: Boolean = false
    ): Result<Unit> = adminRepository.saveAdminGlobalEsWord(
        conceptId = conceptId,
        sourceText = sourceText,
        translations = translations,
        categoryId = categoryId,
        note = note,
        categoryIds = categoryIds,
        grammarRole = grammarRole,
        isNegative = isNegative,
        defaultDifficulty = defaultDifficulty,
        priorityStage = priorityStage,
        clearPriorityStage = clearPriorityStage
    )

    suspend fun saveAdminGlobalFaMetadata(
        faConceptId: String,
        defaultDifficulty: VocabularyDifficulty,
        priorityStage: Int?,
        grammarRole: GrammarRole?,
        isNegative: Boolean,
        primaryCategoryId: String?
    ): Result<Unit> = adminRepository.saveAdminGlobalFaMetadata(
        faConceptId = faConceptId,
        defaultDifficulty = defaultDifficulty,
        priorityStage = priorityStage,
        grammarRole = grammarRole,
        isNegative = isNegative,
        primaryCategoryId = primaryCategoryId
    )

    suspend fun deleteWord(conceptId: String) {
        database.withTransaction {
            val existing = conceptDao.getConceptById(conceptId) ?: return@withTransaction
            if (existing.scope == "global" ||
                existing.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)
            ) {
                return@withTransaction
            }
            conceptDao.softDeleteConcept(conceptId)
            database.translationDao().softDeleteByEsId(conceptId)
            syncOutboxRecorder?.recordPersonalConceptDelete(conceptId)
        }
    }

    fun getTotalCorrectReviewsCountFlow(direction: CardDirection? = null): Flow<Int> =
        statisticsRepository.getTotalCorrectReviewsCountFlow(direction)

    suspend fun getRecentDailyStats(days: Int = 14, direction: CardDirection? = null): List<DayCountRaw> =
        statisticsRepository.getRecentDailyStats(days, direction)

    fun getDifficultyBreakdownFlow(direction: CardDirection = CardDirection.NORMAL): Flow<Map<VocabularyDifficulty, Int>> =
        statisticsRepository.getDifficultyBreakdownFlow(direction)

    fun getStatisticsSummary(direction: CardDirection = CardDirection.NORMAL): Flow<StatisticsSummary> =
        statisticsRepository.getStatisticsSummary(direction)

    private suspend fun updateConceptDifficulty(conceptId: String, difficulty: VocabularyDifficulty) {
        val now = System.currentTimeMillis()
        for (dir in listOf(CardDirection.NORMAL, CardDirection.REVERSE)) {
            val existing = learningDao.getDifficultyState(conceptId, dir)
            val updated = if (existing != null) {
                existing.copy(
                    current = difficulty,
                    hasReachedVeryHard = existing.hasReachedVeryHard || difficulty == VocabularyDifficulty.VERY_HARD,
                    updatedAt = now
                ).also { learningDao.updateDifficultyState(it) }
            } else {
                DifficultyStateEntity(
                    id = UUID.randomUUID().toString(),
                    conceptId = conceptId,
                    direction = dir,
                    current = difficulty,
                    hasReachedVeryHard = difficulty == VocabularyDifficulty.VERY_HARD,
                    updatedAt = now
                ).also { learningDao.insertDifficultyState(it) }
            }
            syncOutboxRecorder?.recordDifficultyState(updated)
        }
    }

    suspend fun importParsedEntries(
        entries: List<ParsedEntry>,
        policy: DuplicatePolicy,
        targetCategoryId: String? = null,
        direction: CardDirection = CardDirection.NORMAL,
        targetDifficulty: VocabularyDifficulty = VocabularyDifficulty.EASY,
        onProgress: (Int, Int) -> Unit
    ): com.manidigit.yadin.domain.model.ImportSummary =
        batchImporter.importParsedEntries(
            entries = entries,
            policy = policy,
            targetCategoryId = targetCategoryId,
            direction = direction,
            targetDifficulty = targetDifficulty,
            onProgress = onProgress
        )

    fun getProgressScoreFlow(direction: CardDirection): Flow<Double> =
        statisticsRepository.getProgressScoreFlow(direction)

    fun getRecentDailyStatsFlow(direction: CardDirection? = null): Flow<List<DayCountRaw>> =
        statisticsRepository.getRecentDailyStatsFlow(direction)

    fun getPracticedWordsCountFlow(direction: CardDirection): Flow<Int> =
        statisticsRepository.getPracticedWordsCountFlow(direction)

    private val auditService by lazy {
        com.manidigit.yadin.domain.algorithm.VocabularyAuditService(
            database = database,
            conceptDao = conceptDao,
            learningDao = learningDao,
            reviewSessionDao = reviewSessionDao,
            syncOutboxRecorder = syncOutboxRecorder
        )
    }

    suspend fun scanLibraryForAudit(
        direction: CardDirection = CardDirection.NORMAL,
        onProgress: (Int, Int) -> Unit = { _, _ -> }
    ): com.manidigit.yadin.domain.model.LibraryAuditReport {
        val report = auditService.scanLibraryForAudit(direction, onProgress)
        val summary = effectiveCorrections.preview()
        return report.copy(
            pendingHistoryCopies = summary.pendingTargets,
            waitingForSyncHistoryCount = summary.waitingForSync
        )
    }

    suspend fun applyAuditFixes(
        direction: CardDirection = CardDirection.NORMAL,
        approvedReviewItems: List<com.manidigit.yadin.domain.model.AuditReviewItem> = emptyList(),
        onProgress: (Int, Int) -> Unit = { _, _ -> }
    ): com.manidigit.yadin.domain.model.LibraryAuditReport {
        // کپی تاریخچهٔ واژه‌های جداشده، قبل از ادغام‌های معمول؛ فقط پیشرفت واقعی را کپی می‌کند و تاریخچهٔ مقصد را بازنویسی نمی‌کند
        val copied = effectiveCorrections.apply()
        val report = auditService.applyAuditFixes(direction, approvedReviewItems, onProgress)
        return report.copy(copiedHistoryCount = copied)
    }

    suspend fun auditAndMergeLibrary(
        direction: CardDirection = CardDirection.NORMAL,
        onProgress: (Int, Int) -> Unit = { _, _ -> }
    ): com.manidigit.yadin.domain.model.LibraryAuditReport {
        val copied = effectiveCorrections.apply()
        val report = auditService.auditAndMergeLibrary(direction, onProgress)
        return report.copy(copiedHistoryCount = copied)
    }

    /**
     * کپی مستقل و خودکار پیشرفت کلمات تفکیک‌شده بدون نیاز به اجرای بازرسی کامل کتابخانه.
     */
    suspend fun applyPendingVocabularyCorrections(): Int {
        return effectiveCorrections.apply()
    }

    suspend fun getRetentionMetrics(direction: CardDirection): com.manidigit.yadin.domain.model.RetentionMetrics =
        analyticsRepository.getRetentionMetrics(direction)

    suspend fun getUpcomingDueForecast(direction: CardDirection): List<com.manidigit.yadin.domain.model.ReviewForecastItem> =
        analyticsRepository.getUpcomingDueForecast(direction)

    suspend fun getStudyHourBuckets(direction: CardDirection? = null): List<com.manidigit.yadin.domain.model.StudyHourBucket> =
        analyticsRepository.getStudyHourBuckets(direction)

    suspend fun getCategoryMasteryBreakdown(direction: CardDirection): List<com.manidigit.yadin.domain.model.CategoryMasteryItem> =
        analyticsRepository.getCategoryMasteryBreakdown(direction)
}
