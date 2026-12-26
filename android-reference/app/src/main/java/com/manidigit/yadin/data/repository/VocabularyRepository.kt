package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.DayCountRaw
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ConceptRelationEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Category
import com.manidigit.yadin.domain.model.Concept
import com.manidigit.yadin.domain.model.Content
import com.manidigit.yadin.domain.model.DifficultyState
import com.manidigit.yadin.domain.model.DuplicatePolicy
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.LanguageConstants
import com.manidigit.yadin.domain.model.LearningState
import com.manidigit.yadin.domain.model.ParsedEntry
import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.StatisticsSummary
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.model.VocabularyRelationEntry
import com.manidigit.yadin.domain.model.WordDetail
import com.manidigit.yadin.domain.model.deduplicateByRelatedConcept
import com.manidigit.yadin.domain.model.isTypicallyBidirectional
import com.manidigit.yadin.domain.model.toPersianLabel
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
import kotlin.math.roundToInt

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

    private suspend fun hydrateRelationsForConcepts(
        conceptIds: List<String>,
        rawRelations: List<ConceptRelationEntity>
    ): Map<String, List<VocabularyRelationEntry>> {
        if (conceptIds.isEmpty() || rawRelations.isEmpty()) return emptyMap()
        val relatedConceptIds = rawRelations
            .flatMap { listOf(it.sourceConceptId, it.targetConceptId) }
            .distinct()

        val conceptsMap = relatedConceptIds.chunked(300)
            .flatMap { conceptDao.getConceptsByIds(it) }
            .associateBy { it.id }

        val contentsMap = relatedConceptIds.chunked(300)
            .flatMap { conceptDao.getContentsForConcepts(it) }
            .groupBy { it.conceptId }

        val targetSet = conceptIds.toHashSet()
        val result = HashMap<String, MutableList<VocabularyRelationEntry>>(conceptIds.size)

        for (rel in rawRelations) {
            if (rel.sourceConceptId == rel.targetConceptId) continue
            val endpoints = buildList {
                if (rel.sourceConceptId in targetSet) add(rel.sourceConceptId to false)
                if (rel.targetConceptId in targetSet) add(rel.targetConceptId to true)
            }
            for ((ownerId, isIncoming) in endpoints) {
                val otherId = if (isIncoming) rel.sourceConceptId else rel.targetConceptId
                val otherConcept = conceptsMap[otherId] ?: continue
                if (!otherConcept.active) continue
                val otherContents = contentsMap[otherId].orEmpty()
                val otherSourceText = otherContents
                    .firstOrNull { it.languageCode != LanguageConstants.DEFAULT_TARGET_LANGUAGE }?.text
                    ?: otherContents.firstOrNull()?.text
                    ?: continue
                if (otherSourceText.isBlank()) continue
                val otherTransPreview = otherContents
                    .filter { it.languageCode == LanguageConstants.DEFAULT_TARGET_LANGUAGE }
                    .map { it.text.trim() }
                    .filter { it.isNotEmpty() }
                    .distinct()
                    .take(2)
                    .joinToString("، ")
                    .ifBlank { null }

                result.getOrPut(ownerId) { mutableListOf() }.add(
                    VocabularyRelationEntry(
                        relatedSourceText = otherSourceText,
                        relationType = rel.relationType,
                        confidence = rel.confidence,
                        id = rel.id,
                        sourceConceptId = rel.sourceConceptId,
                        targetConceptId = rel.targetConceptId,
                        relatedTranslationPreview = otherTransPreview,
                        isIncoming = isIncoming,
                        isBidirectional = rel.isBidirectional,
                        source = rel.source,
                        note = rel.note,
                        targetGrammarRole = otherConcept.grammarRole,
                        targetIsNegative = otherConcept.isNegative
                    )
                )
            }
        }

        return result.mapValues { (_, list) ->
            list.deduplicateByRelatedConcept()
        }
    }

    suspend fun getRelationsForConcept(conceptId: String): List<VocabularyRelationEntry> {
        val raw = conceptRelationDao.getRelationsInvolvingConcept(conceptId)
        if (raw.isEmpty()) return emptyList()
        return hydrateRelationsForConcepts(listOf(conceptId), raw)[conceptId].orEmpty()
    }

    fun getRelationsForConceptFlow(conceptId: String): Flow<List<VocabularyRelationEntry>> {
        return conceptRelationDao.getRelationsInvolvingConceptFlow(conceptId).map { raw ->
            if (raw.isEmpty()) emptyList()
            else hydrateRelationsForConcepts(listOf(conceptId), raw)[conceptId].orEmpty()
        }
    }

    suspend fun searchRelationCandidates(
        query: String,
        excludeConceptId: String,
        limit: Int = 20
    ): List<WordDetail> {
        val trimmed = query.trim()
        if (trimmed.isEmpty()) return emptyList()
        val searchKey = TextUtilities.searchKey(trimmed)
        val entities = conceptDao.searchConcepts(query = trimmed, searchKey = searchKey, limit = limit + 5)
            .filter { it.id != excludeConceptId }
            .take(limit)
        return batchLoadWordDetails(entities)
    }

    suspend fun addUserRelation(
        sourceConceptId: String,
        targetConceptId: String,
        relationType: RelationType,
        isBidirectional: Boolean = relationType.isTypicallyBidirectional(),
        note: String? = null
    ): Result<String> {
        val isEn = java.util.Locale.getDefault().language == "en"
        if (sourceConceptId == targetConceptId) {
            return Result.failure(
                IllegalArgumentException(
                    if (isEn) "A word cannot be linked to itself." else "یک واژه نمی‌تواند به خودش متصل شود."
                )
            )
        }
        return database.withTransaction {
            val sourceExists = conceptDao.getConceptById(sourceConceptId)?.active == true
            val targetExists = conceptDao.getConceptById(targetConceptId)?.active == true
            if (!sourceExists || !targetExists) {
                return@withTransaction Result.failure(
                    IllegalArgumentException(
                        if (isEn) "Selected word not found." else "واژه انتخاب‌شده یافت نشد."
                    )
                )
            }
            val now = System.currentTimeMillis()
            val candidate = BilingualCatalogSupport.canonicalizeRelation(
                ConceptRelationEntity(
                    id = UUID.randomUUID().toString(),
                    sourceConceptId = sourceConceptId,
                    targetConceptId = targetConceptId,
                    relationType = relationType,
                    isBidirectional = isBidirectional,
                    confidence = 1.0,
                    source = "USER",
                    note = note?.trim()?.ifEmpty { null },
                    createdAt = now,
                    updatedAt = now
                )
            )
            val existing = conceptRelationDao.getRelationsInvolvingConcept(candidate.sourceConceptId)
                .firstOrNull {
                    it.sourceConceptId == candidate.sourceConceptId &&
                        it.targetConceptId == candidate.targetConceptId &&
                        it.relationType == candidate.relationType
                }
            val relationId = existing?.id ?: candidate.id
            val entity = candidate.copy(
                id = relationId,
                createdAt = existing?.createdAt ?: now
            )
            conceptRelationDao.upsertRelation(entity)
            syncOutboxRecorder?.recordPersonalRelationUpsert(entity)
            Result.success(relationId)
        }
    }

    suspend fun deleteRelation(relationId: String): Result<Unit> {
        return database.withTransaction {
            val existing = conceptRelationDao.getRelationById(relationId)
                ?: return@withTransaction Result.success(Unit)
            conceptRelationDao.deleteRelationById(relationId)
            if (existing.source == "USER") {
                syncOutboxRecorder?.recordPersonalRelationDelete(relationId)
            }
            Result.success(Unit)
        }
    }

    suspend fun getWordDetail(conceptId: String): WordDetail? {
        val conceptEntity = conceptDao.getConceptById(conceptId) ?: return null
        val contents = conceptDao.getContentsForConcept(conceptId)
        val isFaConcept = conceptEntity.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)

        val sourceContent: Content
        val targetContentsList: List<Content>
        if (isFaConcept) {
            val linkedEs = translationDao.getActiveEsForFa(conceptId)
            val faText = conceptEntity.fullText?.trim()?.takeIf { it.isNotEmpty() }
                ?: contents.firstOrNull { it.languageCode == LanguageConstants.DEFAULT_TARGET_LANGUAGE }?.text?.trim()
                ?: return null
            val faNote = linkedEs.firstOrNull { !it.note.isNullOrBlank() }?.note
                ?: contents.firstOrNull { !it.note.isNullOrBlank() }?.note
            sourceContent = Content(
                id = "fa_prompt_${conceptEntity.id}",
                conceptId = conceptEntity.id,
                languageCode = LanguageConstants.DEFAULT_TARGET_LANGUAGE,
                text = faText,
                canonicalKey = TextUtilities.toCanonicalKey(faText),
                note = faNote,
                translationIndex = 0
            )
            val seenEs = HashSet<String>()
            targetContentsList = linkedEs.mapNotNull { tr ->
                val clean = tr.linkedText.trim()
                if (clean.isEmpty() || !seenEs.add(clean.lowercase())) return@mapNotNull null
                Content(
                    id = tr.translationId,
                    conceptId = conceptEntity.id,
                    languageCode = LanguageConstants.DEFAULT_SOURCE_LANGUAGE,
                    text = clean,
                    canonicalKey = TextUtilities.toCanonicalKey(clean),
                    note = tr.note,
                    translationIndex = tr.orderIndex
                )
            }
        } else {
            val sourceContentEntity = contents.firstOrNull { it.languageCode != "fa" } ?: contents.firstOrNull() ?: return null
            val legacyTargets = contents.filter { it.languageCode == "fa" || it.id != sourceContentEntity.id }
            val trLinks = translationDao.getActiveFaForEs(conceptId)
            sourceContent = Content(
                id = sourceContentEntity.id,
                conceptId = sourceContentEntity.conceptId,
                languageCode = sourceContentEntity.languageCode,
                text = sourceContentEntity.text,
                canonicalKey = sourceContentEntity.canonicalKey,
                note = sourceContentEntity.note,
                translationIndex = sourceContentEntity.translationIndex
            )
            val seenFa = HashSet<String>()
            val merged = mutableListOf<Content>()
            for (item in legacyTargets) {
                val clean = item.text.trim()
                if (clean.isNotEmpty() && seenFa.add(clean.lowercase())) {
                    merged.add(
                        Content(
                            id = item.id,
                            conceptId = item.conceptId,
                            languageCode = item.languageCode,
                            text = clean,
                            canonicalKey = item.canonicalKey,
                            note = item.note,
                            translationIndex = item.translationIndex
                        )
                    )
                }
            }
            for (tr in trLinks) {
                val clean = tr.linkedText.trim()
                if (clean.isNotEmpty() && seenFa.add(clean.lowercase())) {
                    merged.add(
                        Content(
                            id = tr.translationId,
                            conceptId = conceptEntity.id,
                            languageCode = LanguageConstants.DEFAULT_TARGET_LANGUAGE,
                            text = clean,
                            canonicalKey = TextUtilities.toCanonicalKey(clean),
                            note = tr.note,
                            translationIndex = merged.size
                        )
                    )
                }
            }
            targetContentsList = merged
        }

        val normalLearning = learningDao.getLearningState(conceptId, CardDirection.NORMAL)?.let {
            LearningState(
                id = it.id,
                conceptId = it.conceptId,
                direction = it.direction,
                stage = it.stage,
                nextReviewDay = it.nextReviewDay,
                lastReviewedDay = it.lastReviewedDay,
                createdAt = it.createdAt,
                updatedAt = it.updatedAt,
                sm2Repetitions = it.sm2Repetitions,
                sm2EasinessFactor = it.sm2EasinessFactor,
                sm2IntervalDays = it.sm2IntervalDays,
                fsrsStability = it.fsrsStability,
                fsrsDifficulty = it.fsrsDifficulty,
                fsrsReps = it.fsrsReps,
                fsrsLapses = it.fsrsLapses,
                fsrsState = it.fsrsState
            )
        }
        val reverseLearning = learningDao.getLearningState(conceptId, CardDirection.REVERSE)?.let {
            LearningState(
                id = it.id,
                conceptId = it.conceptId,
                direction = it.direction,
                stage = it.stage,
                nextReviewDay = it.nextReviewDay,
                lastReviewedDay = it.lastReviewedDay,
                createdAt = it.createdAt,
                updatedAt = it.updatedAt,
                sm2Repetitions = it.sm2Repetitions,
                sm2EasinessFactor = it.sm2EasinessFactor,
                sm2IntervalDays = it.sm2IntervalDays,
                fsrsStability = it.fsrsStability,
                fsrsDifficulty = it.fsrsDifficulty,
                fsrsReps = it.fsrsReps,
                fsrsLapses = it.fsrsLapses,
                fsrsState = it.fsrsState
            )
        }
        val normalDiff = learningDao.getDifficultyState(conceptId, CardDirection.NORMAL)?.let {
            DifficultyState(
                id = it.id,
                conceptId = it.conceptId,
                direction = it.direction,
                current = it.current,
                consecutiveCorrect = it.consecutiveCorrect,
                consecutiveWrong = it.consecutiveWrong,
                hasReachedVeryHard = it.hasReachedVeryHard
            )
        }
        val reverseDiff = learningDao.getDifficultyState(conceptId, CardDirection.REVERSE)?.let {
            DifficultyState(
                id = it.id,
                conceptId = it.conceptId,
                direction = it.direction,
                current = it.current,
                consecutiveCorrect = it.consecutiveCorrect,
                consecutiveWrong = it.consecutiveWrong,
                hasReachedVeryHard = it.hasReachedVeryHard
            )
        }

        val conceptCategories = conceptDao.getCategoriesForConcept(conceptId)
        val categoriesList = if (conceptCategories.isNotEmpty()) {
            conceptCategories.map { Category(id = it.id, name = it.name, sortOrder = it.sortOrder, isDefault = it.isDefault) }
        } else {
            conceptEntity.categoryId?.let { conceptDao.getCategoryById(it) }?.let {
                listOf(Category(id = it.id, name = it.name, sortOrder = it.sortOrder, isDefault = it.isDefault))
            } ?: emptyList()
        }

        val domainConcept = Concept(
            id = conceptEntity.id,
            entryType = conceptEntity.entryType,
            categoryId = conceptEntity.categoryId,
            active = conceptEntity.active,
            createdAt = conceptEntity.createdAt,
            updatedAt = conceptEntity.updatedAt,
            grammarRole = conceptEntity.grammarRole,
            isNegative = conceptEntity.isNegative,
            scope = conceptEntity.scope,
            priorityStage = conceptEntity.priorityStage
        )

        val focusEntity = focusConceptDao.getFocusConcept(conceptId)
        val relations = getRelationsForConcept(conceptId)

        return WordDetail(
            concept = domainConcept,
            sourceContent = sourceContent,
            targetContents = targetContentsList,
            categories = categoriesList,
            normalLearning = normalLearning,
            reverseLearning = reverseLearning,
            normalDifficulty = normalDiff,
            reverseDifficulty = reverseDiff,
            relations = relations,
            isFocused = focusEntity?.isFocused == true,
            focusPriority = focusEntity?.priority ?: 1,
            focusNote = focusEntity?.note
        )
    }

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

    private suspend fun batchLoadWordDetails(entities: List<ConceptEntity>): List<WordDetail> {
        if (entities.isEmpty()) return emptyList()
        val conceptIds = entities.map { it.id }
        val faIds = entities.filter {
            it.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)
        }.map { it.id }
        val esIds = entities.filter {
            !it.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)
        }.map { it.id }

        // بهینه‌سازی ISS-32: واکشی دسته‌ای (Batch Fetch) جهت حذف کامل مشکل N+1 کوئری
        val contentsMap = conceptDao.getContentsForConcepts(conceptIds).groupBy { it.conceptId }
        val esLinksByFaId = if (faIds.isNotEmpty()) {
            faIds.chunked(300).flatMap { translationDao.getActiveEsForFaBatch(it) }.groupBy { it.promptId }
        } else {
            emptyMap()
        }
        val faLinksByEsId = if (esIds.isNotEmpty()) {
            esIds.chunked(300).flatMap { translationDao.getActiveFaForEsBatch(it) }.groupBy { it.promptId }
        } else {
            emptyMap()
        }
        val learningStatesMap = learningDao.getLearningStatesForConcepts(conceptIds).groupBy { it.conceptId }
        val difficultyStatesMap = learningDao.getAllDifficultyStatesForConcepts(conceptIds).groupBy { it.conceptId }
        val categoriesJoinMap = conceptDao.getCategoriesForConcepts(conceptIds).groupBy { it.conceptId }
        val focusedIdsSet = focusConceptDao.getFocusedConceptIds().toHashSet()

        return entities.mapNotNull { conceptEntity ->
            val contents = contentsMap[conceptEntity.id] ?: emptyList()
            val isFaConcept = conceptEntity.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)
            val sourceContent: Content
            val targetContentsList: List<Content>
            if (isFaConcept) {
                val linkedEs = esLinksByFaId[conceptEntity.id].orEmpty()
                val faText = conceptEntity.fullText?.trim()?.takeIf { it.isNotEmpty() }
                    ?: contents.firstOrNull { it.languageCode == LanguageConstants.DEFAULT_TARGET_LANGUAGE }?.text?.trim()
                    ?: return@mapNotNull null
                val faNote = linkedEs.firstOrNull { !it.note.isNullOrBlank() }?.note
                    ?: contents.firstOrNull { !it.note.isNullOrBlank() }?.note
                sourceContent = Content(
                    id = "fa_prompt_${conceptEntity.id}",
                    conceptId = conceptEntity.id,
                    languageCode = LanguageConstants.DEFAULT_TARGET_LANGUAGE,
                    text = faText,
                    canonicalKey = TextUtilities.toCanonicalKey(faText),
                    note = faNote,
                    translationIndex = 0
                )
                val seenEs = HashSet<String>()
                targetContentsList = linkedEs.mapNotNull { tr ->
                    val clean = tr.linkedText.trim()
                    if (clean.isEmpty() || !seenEs.add(clean.lowercase())) return@mapNotNull null
                    Content(
                        id = tr.translationId,
                        conceptId = conceptEntity.id,
                        languageCode = LanguageConstants.DEFAULT_SOURCE_LANGUAGE,
                        text = clean,
                        canonicalKey = TextUtilities.toCanonicalKey(clean),
                        note = tr.note,
                        translationIndex = tr.orderIndex
                    )
                }
            } else {
                val sourceContentEntity = contents.firstOrNull { it.languageCode != "fa" } ?: contents.firstOrNull() ?: return@mapNotNull null
                val legacyTargets = contents.filter { it.languageCode == "fa" || it.id != sourceContentEntity.id }
                val trLinks = faLinksByEsId[conceptEntity.id].orEmpty()
                sourceContent = Content(
                    id = sourceContentEntity.id,
                    conceptId = sourceContentEntity.conceptId,
                    languageCode = sourceContentEntity.languageCode,
                    text = sourceContentEntity.text,
                    canonicalKey = sourceContentEntity.canonicalKey,
                    note = sourceContentEntity.note,
                    translationIndex = sourceContentEntity.translationIndex
                )
                val seenFa = HashSet<String>()
                val merged = mutableListOf<Content>()
                for (item in legacyTargets) {
                    val clean = item.text.trim()
                    if (clean.isNotEmpty() && seenFa.add(clean.lowercase())) {
                        merged.add(
                            Content(
                                id = item.id,
                                conceptId = item.conceptId,
                                languageCode = item.languageCode,
                                text = clean,
                                canonicalKey = item.canonicalKey,
                                note = item.note,
                                translationIndex = item.translationIndex
                            )
                        )
                    }
                }
                for (tr in trLinks) {
                    val clean = tr.linkedText.trim()
                    if (clean.isNotEmpty() && seenFa.add(clean.lowercase())) {
                        merged.add(
                            Content(
                                id = tr.translationId,
                                conceptId = conceptEntity.id,
                                languageCode = LanguageConstants.DEFAULT_TARGET_LANGUAGE,
                                text = clean,
                                canonicalKey = TextUtilities.toCanonicalKey(clean),
                                note = tr.note,
                                translationIndex = merged.size
                            )
                        )
                    }
                }
                targetContentsList = merged
            }

            val lStates = learningStatesMap[conceptEntity.id] ?: emptyList()
            val normalLearning = lStates.firstOrNull { it.direction == CardDirection.NORMAL }?.let {
                LearningState(
                    id = it.id,
                    conceptId = it.conceptId,
                    direction = it.direction,
                    stage = it.stage,
                    nextReviewDay = it.nextReviewDay,
                    lastReviewedDay = it.lastReviewedDay,
                    createdAt = it.createdAt,
                    updatedAt = it.updatedAt,
                    sm2Repetitions = it.sm2Repetitions,
                    sm2EasinessFactor = it.sm2EasinessFactor,
                    sm2IntervalDays = it.sm2IntervalDays,
                    fsrsStability = it.fsrsStability,
                    fsrsDifficulty = it.fsrsDifficulty,
                    fsrsReps = it.fsrsReps,
                    fsrsLapses = it.fsrsLapses,
                    fsrsState = it.fsrsState
                )
            }
            val reverseLearning = lStates.firstOrNull { it.direction == CardDirection.REVERSE }?.let {
                LearningState(
                    id = it.id,
                    conceptId = it.conceptId,
                    direction = it.direction,
                    stage = it.stage,
                    nextReviewDay = it.nextReviewDay,
                    lastReviewedDay = it.lastReviewedDay,
                    createdAt = it.createdAt,
                    updatedAt = it.updatedAt,
                    sm2Repetitions = it.sm2Repetitions,
                    sm2EasinessFactor = it.sm2EasinessFactor,
                    sm2IntervalDays = it.sm2IntervalDays,
                    fsrsStability = it.fsrsStability,
                    fsrsDifficulty = it.fsrsDifficulty,
                    fsrsReps = it.fsrsReps,
                    fsrsLapses = it.fsrsLapses,
                    fsrsState = it.fsrsState
                )
            }

            val dStates = difficultyStatesMap[conceptEntity.id] ?: emptyList()
            val normalDiff = dStates.firstOrNull { it.direction == CardDirection.NORMAL }?.let {
                DifficultyState(
                    id = it.id,
                    conceptId = it.conceptId,
                    direction = it.direction,
                    current = it.current,
                    consecutiveCorrect = it.consecutiveCorrect,
                    consecutiveWrong = it.consecutiveWrong,
                    hasReachedVeryHard = it.hasReachedVeryHard
                )
            }
            val reverseDiff = dStates.firstOrNull { it.direction == CardDirection.REVERSE }?.let {
                DifficultyState(
                    id = it.id,
                    conceptId = it.conceptId,
                    direction = it.direction,
                    current = it.current,
                    consecutiveCorrect = it.consecutiveCorrect,
                    consecutiveWrong = it.consecutiveWrong,
                    hasReachedVeryHard = it.hasReachedVeryHard
                )
            }

            val categoriesList = categoriesJoinMap[conceptEntity.id]?.map {
                Category(id = it.id, name = it.name, sortOrder = it.sortOrder, isDefault = it.isDefault)
            } ?: emptyList()

            val domainConcept = Concept(
                id = conceptEntity.id,
                entryType = conceptEntity.entryType,
                categoryId = conceptEntity.categoryId,
                active = conceptEntity.active,
                createdAt = conceptEntity.createdAt,
                updatedAt = conceptEntity.updatedAt,
                grammarRole = conceptEntity.grammarRole,
                isNegative = conceptEntity.isNegative,
                scope = conceptEntity.scope,
                priorityStage = conceptEntity.priorityStage
            )

            WordDetail(
                concept = domainConcept,
                sourceContent = sourceContent,
                targetContents = targetContentsList,
                categories = categoriesList,
                normalLearning = normalLearning,
                reverseLearning = reverseLearning,
                normalDifficulty = normalDiff,
                reverseDifficulty = reverseDiff,
                isFocused = conceptEntity.id in focusedIdsSet
            )
        }
    }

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
    ): Result<Unit> {
        val client = cloudApiClient ?: return Result.failure(
            IllegalStateException("ارتباط ابری برای ذخیره پیش‌نویس مدیر در دسترس نیست.")
        )
        val existing = conceptDao.getConceptById(conceptId) ?: return Result.failure(
            IllegalArgumentException("مفهوم یافت نشد")
        )
        if (!existing.scope.equals("global", ignoreCase = true) ||
            existing.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)
        ) {
            return Result.failure(IllegalArgumentException("این مدخل یک مدخل عمومی اسپانیایی نیست."))
        }

        val cleanSource = sourceText.trim()
        val cleanTranslations = translations.map { it.trim() }.filter { it.isNotEmpty() }
        if (cleanSource.isEmpty() || cleanTranslations.isEmpty()) {
            return Result.failure(IllegalArgumentException("عبارت اسپانیایی و حداقل یک معادل فارسی الزامی است."))
        }

        val finalSourceText = TextUtilities.normalizeSpanishPunctuation(cleanSource).first
        val finalTranslations = TextUtilities.deduplicatePersianTranslations(
            cleanTranslations.map { TextUtilities.normalizePersianTranslation(it, finalSourceText).first }
        ).ifEmpty { cleanTranslations }.distinct()

        val allCatsToInsert = (categoryIds + listOfNotNull(categoryId)).distinct()
        val effectivePrimaryCategory = categoryIds.firstOrNull() ?: categoryId ?: existing.categoryId
        val existingDiff = learningDao.getDifficultyState(conceptId, CardDirection.NORMAL)?.current
            ?: VocabularyDifficulty.EASY
        val effectiveDiff = defaultDifficulty ?: existingDiff
        val effectiveStage = if (clearPriorityStage) null else (priorityStage ?: existing.priorityStage)
        val cleanNote = note?.trim()?.ifEmpty { null }

        val existingContents = conceptDao.getContentsForConcept(conceptId)
        val existingSource = existingContents.firstOrNull { !it.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true) }
        val existingTargets = existingContents.filter { it.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true) }
            .sortedBy { it.translationIndex }

        val sourceId = existingSource?.id?.takeIf { it.isNotBlank() } ?: UUID.randomUUID().toString()
        val sourceContent = ContentEntity(
            id = sourceId,
            conceptId = conceptId,
            languageCode = LanguageConstants.DEFAULT_SOURCE_LANGUAGE,
            text = finalSourceText,
            canonicalKey = TextUtilities.toCanonicalKey(finalSourceText),
            note = cleanNote,
            translationIndex = 0
        )
        val targetContents = finalTranslations.mapIndexed { idx, trans ->
            val targetId = if (idx < existingTargets.size) existingTargets[idx].id else UUID.randomUUID().toString()
            ContentEntity(
                id = targetId,
                conceptId = conceptId,
                languageCode = LanguageConstants.DEFAULT_TARGET_LANGUAGE,
                text = trans,
                canonicalKey = TextUtilities.toCanonicalKey(trans),
                note = existingTargets.getOrNull(idx)?.note,
                translationIndex = idx
            )
        }
        val finalContents = listOf(sourceContent) + targetContents

        val payloadContents = buildList {
            add(
                linkedMapOf<String, Any?>(
                    "id" to sourceContent.id,
                    "languageCode" to "es",
                    "contentType" to "term",
                    "text" to sourceContent.text,
                    "canonicalKey" to sourceContent.canonicalKey,
                    "note" to sourceContent.note,
                    "translationIndex" to 0
                )
            )
            targetContents.forEachIndexed { idx, tc ->
                add(
                    linkedMapOf<String, Any?>(
                        "id" to tc.id,
                        "languageCode" to "fa",
                        "contentType" to "translation",
                        "text" to tc.text,
                        "canonicalKey" to tc.canonicalKey,
                        "note" to tc.note,
                        "translationIndex" to idx
                    )
                )
            }
        }
        val conceptPayload = linkedMapOf<String, Any?>(
            "id" to conceptId,
            "entryType" to existing.entryType.name,
            "defaultDifficulty" to effectiveDiff.name,
            "priorityStage" to effectiveStage,
            "categoryId" to effectivePrimaryCategory,
            "categoryIds" to allCatsToInsert,
            "grammarRole" to grammarRole?.name,
            "isNegative" to isNegative,
            "contents" to payloadContents
        )

        return try {
            client.stageAdminDraftUpsert(conceptPayload)
            database.withTransaction {
                val now = System.currentTimeMillis()
                val updatedConcept = existing.copy(
                    categoryId = effectivePrimaryCategory,
                    priorityStage = effectiveStage,
                    grammarRole = grammarRole,
                    isNegative = isNegative,
                    active = true,
                    updatedAt = now,
                    languageCode = "es",
                    fullText = TextUtilities.cleanText(finalSourceText).take(1024)
                )
                conceptDao.updateConcept(updatedConcept)
                conceptDao.deleteConceptCategories(conceptId)
                allCatsToInsert.forEach { cid ->
                    conceptDao.insertConceptCategory(ConceptCategoryEntity(conceptId, cid))
                }
                if (existingTargets.size > targetContents.size) {
                    conceptDao.deleteContents(existingTargets.drop(targetContents.size).map { it.id })
                }
                conceptDao.insertContents(finalContents)
                BilingualCatalogSupport.syncConceptTranslations(
                    conceptDao = conceptDao,
                    translationDao = translationDao,
                    esConcept = updatedConcept,
                    contents = finalContents,
                    source = "SEED",
                    now = now,
                    learningDao = learningDao
                )

                val existingDiffState = learningDao.getDifficultyState(conceptId, CardDirection.NORMAL)
                if (existingDiffState != null) {
                    learningDao.updateDifficultyState(
                        existingDiffState.copy(
                            current = effectiveDiff,
                            hasReachedVeryHard = existingDiffState.hasReachedVeryHard || effectiveDiff == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                } else {
                    learningDao.insertDifficultyState(
                        DifficultyStateEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = conceptId,
                            direction = CardDirection.NORMAL,
                            current = effectiveDiff,
                            hasReachedVeryHard = effectiveDiff == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                }
                val ucsDao = database.userCardStateDao()
                val existingUcs = ucsDao.getState(conceptId, CardDirection.NORMAL)
                if (existingUcs != null) {
                    ucsDao.upsert(
                        existingUcs.copy(
                            difficulty = effectiveDiff,
                            hasReachedVeryHard = existingUcs.hasReachedVeryHard || effectiveDiff == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                }
            }
            Result.success(Unit)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun saveAdminGlobalFaMetadata(
        faConceptId: String,
        defaultDifficulty: VocabularyDifficulty,
        priorityStage: Int?,
        grammarRole: GrammarRole?,
        isNegative: Boolean,
        primaryCategoryId: String?
    ): Result<Unit> {
        val client = cloudApiClient ?: return Result.failure(
            IllegalStateException("ارتباط ابری برای به‌روزرسانی مدخل فارسی در دسترس نیست.")
        )
        val existing = conceptDao.getConceptById(faConceptId) ?: return Result.failure(
            IllegalArgumentException("مفهوم یافت نشد")
        )
        if (!existing.scope.equals("global", ignoreCase = true) ||
            !existing.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)
        ) {
            return Result.failure(IllegalArgumentException("این مدخل یک مدخل عمومی فارسی نیست."))
        }

        val itemPayload = linkedMapOf<String, Any?>(
            "id" to faConceptId,
            "priorityStage" to priorityStage,
            "defaultDifficulty" to defaultDifficulty.name,
            "grammarRole" to grammarRole?.name,
            "isNegative" to isNegative,
            "primaryCategoryId" to primaryCategoryId
        )

        return try {
            client.updateAdminPersianCatalog(items = listOf(itemPayload), note = "android-admin-edit")
            database.withTransaction {
                val now = System.currentTimeMillis()
                translationDao.updateGlobalFaMetadataById(
                    id = faConceptId,
                    priorityStage = priorityStage,
                    grammarRole = grammarRole,
                    isNegative = isNegative,
                    categoryId = primaryCategoryId,
                    updatedAt = now
                )
                conceptDao.deleteConceptCategories(faConceptId)
                if (!primaryCategoryId.isNullOrBlank()) {
                    conceptDao.insertConceptCategory(ConceptCategoryEntity(faConceptId, primaryCategoryId))
                }

                val existingDiff = learningDao.getDifficultyState(faConceptId, CardDirection.REVERSE)
                if (existingDiff != null) {
                    learningDao.updateDifficultyState(
                        existingDiff.copy(
                            current = defaultDifficulty,
                            hasReachedVeryHard = existingDiff.hasReachedVeryHard || defaultDifficulty == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                } else {
                    learningDao.insertDifficultyState(
                        DifficultyStateEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = faConceptId,
                            direction = CardDirection.REVERSE,
                            current = defaultDifficulty,
                            hasReachedVeryHard = defaultDifficulty == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                }

                val ucsDao = database.userCardStateDao()
                val existingUcs = ucsDao.getState(faConceptId, CardDirection.REVERSE)
                if (existingUcs != null) {
                    ucsDao.upsert(
                        existingUcs.copy(
                            difficulty = defaultDifficulty,
                            hasReachedVeryHard = existingUcs.hasReachedVeryHard || defaultDifficulty == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                }
            }
            Result.success(Unit)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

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

    fun getTotalCorrectReviewsCountFlow(direction: CardDirection? = null): Flow<Int> {
        return if (direction != null) {
            reviewSessionDao.getTotalCorrectReviewsCountFlow(direction)
        } else {
            reviewSessionDao.getTotalCorrectReviewsCountFlow()
        }
    }

    suspend fun getRecentDailyStats(days: Int = 14, direction: CardDirection? = null): List<DayCountRaw> {
        return if (direction != null) {
            reviewSessionDao.getRecentDailyStats(days, direction)
        } else {
            reviewSessionDao.getRecentDailyStats(days)
        }
    }

    fun getDifficultyBreakdownFlow(direction: CardDirection = CardDirection.NORMAL): Flow<Map<VocabularyDifficulty, Int>> {
        return combine(
            isBilingualReverseFlow(direction),
            translationDao.getActiveFaPromptCountFlow()
        ) { bilingualReverse, faCount -> bilingualReverse to faCount }
            .flatMapLatest { (bilingualReverse, faCount) ->
                if (bilingualReverse && faCount == 0) {
                    flowOf(VocabularyDifficulty.entries.associateWith { 0 })
                } else {
                    learningDao.getDifficultyBreakdownForPromptFlow(
                        direction = direction,
                        promptLanguage = if (bilingualReverse) "fa" else "es",
                        requireEsLink = if (bilingualReverse) 1 else 0
                    ).map { list ->
                        val map = list.associate { it.current to it.count }.toMutableMap()
                        VocabularyDifficulty.values().forEach { diff ->
                            if (!map.containsKey(diff)) map[diff] = 0
                        }
                        map
                    }
                }
            }
    }

    // ISS-23: Dynamic current date ticker flow so day transition across midnight updates due and streak queries reactively
    private val currentDateFlow: Flow<String> = flow {
        while (true) {
            emit(ClockAndDayMath.todayDayString())
            delay(30_000)
        }
    }.distinctUntilChanged()

    fun getStatisticsSummary(direction: CardDirection = CardDirection.NORMAL): Flow<StatisticsSummary> {
        return combine(
            currentDateFlow,
            isBilingualReverseFlow(direction),
            translationDao.getActiveFaPromptCountFlow()
        ) { today, bilingualReverse, faCount ->
            Triple(today, bilingualReverse, faCount)
        }.flatMapLatest { (today, bilingualReverse, faCount) ->
            data class AccountStatsHolder(
                val reviewedToday: Int,
                val totalReviews: Int,
                val currentStreak: Int,
                val bestStreak: Int,
                val activeDays: Int
            )
            // Account-wide stats (invariant to direction toggle, deduped by unique reviewAttemptId, independent of active concepts)
            val accountFlow: Flow<AccountStatsHolder> = combine(
                reviewSessionDao.getReviewCountForDayFlow(today),
                reviewSessionDao.getTotalReviewsCountFlow()
            ) { accountReviewedToday, accountTotalReviews ->
                val distinctDays = reviewSessionDao.getDistinctReviewedDays()
                AccountStatsHolder(
                    reviewedToday = accountReviewedToday,
                    totalReviews = accountTotalReviews,
                    currentStreak = ClockAndDayMath.calculateStreakDays(distinctDays, today),
                    bestStreak = ClockAndDayMath.calculateBestStreakDays(distinctDays, today),
                    activeDays = ClockAndDayMath.countDistinctActiveDays(distinctDays, today)
                )
            }

            if (bilingualReverse && faCount == 0) {
                return@flatMapLatest accountFlow.map { account ->
                    StatisticsSummary(
                        totalWords = 0,
                        activeWords = 0,
                        dailyStageCount = 0,
                        weeklyStageCount = 0,
                        monthlyStageCount = 0,
                        learnedStageCount = 0,
                        dueTodayCount = 0,
                        reviewedTodayCount = 0,
                        currentStreakDays = account.currentStreak,
                        totalReviewsCount = 0,
                        easyCount = 0,
                        mediumCount = 0,
                        hardCount = 0,
                        veryHardCount = 0,
                        dueDailyCount = 0,
                        dueWeeklyCount = 0,
                        dueMonthlyCount = 0,
                        availableLearnedCount = 0,
                        unpracticedCount = 0,
                        duePracticedCount = 0,
                        accountReviewedTodayCount = account.reviewedToday,
                        accountTotalReviewsCount = account.totalReviews,
                        bestStreakDays = account.bestStreak,
                        activeDaysCount = account.activeDays,
                        hasDirectionHistory = false,
                        isLoaded = true,
                        isCatalogReadyForDirection = false
                    )
                }
            }

            val promptLang = if (bilingualReverse) "fa" else "es"
            val requireEsLinkInt = if (bilingualReverse) 1 else 0

            data class StageCountsHolder(val daily: Int, val weekly: Int, val monthly: Int, val learned: Int)
            val stageCountsFlow: Flow<StageCountsHolder> = combine(
                learningDao.getCountByStageForPromptFlow(direction, Stage.DAILY, promptLang, requireEsLinkInt),
                learningDao.getCountByStageForPromptFlow(direction, Stage.WEEKLY, promptLang, requireEsLinkInt),
                learningDao.getCountByStageForPromptFlow(direction, Stage.MONTHLY, promptLang, requireEsLinkInt),
                learningDao.getCountByStageForPromptFlow(direction, Stage.LEARNED, promptLang, requireEsLinkInt)
            ) { daily, weekly, monthly, learned ->
                StageCountsHolder(daily, weekly, monthly, learned)
            }

            data class StageDuesHolder(val dueDaily: Int, val dueWeekly: Int, val dueMonthly: Int, val availLearned: Int)
            val stageDueFlow: Flow<StageDuesHolder> = combine(
                learningDao.getDueCountByStageFlow(direction, Stage.DAILY, today, promptLang, bilingualReverse),
                learningDao.getDueCountByStageFlow(direction, Stage.WEEKLY, today, promptLang, bilingualReverse),
                learningDao.getDueCountByStageFlow(direction, Stage.MONTHLY, today, promptLang, bilingualReverse),
                learningDao.getLearnedAvailableCountFlow(direction, today, promptLang, bilingualReverse)
            ) { dueDaily, dueWeekly, dueMonthly, availLearned ->
                StageDuesHolder(dueDaily, dueWeekly, dueMonthly, availLearned)
            }

            data class ReviewsHolder(
                val dueToday: Int,
                val duePracticed: Int,
                val reviewedToday: Int,
                val totalReviews: Int
            )
            val reviewsFlow: Flow<ReviewsHolder> = combine(
                learningDao.getDueCountFlow(direction, today, promptLang, bilingualReverse),
                learningDao.getPracticedDueCountFlow(direction, today, promptLang, bilingualReverse),
                reviewSessionDao.getReviewCountForDayFlow(today, direction),
                reviewSessionDao.getTotalReviewsCountFlow(direction)
            ) { dueToday, duePracticed, reviewedToday, totalReviews ->
                ReviewsHolder(dueToday, duePracticed, reviewedToday, totalReviews)
            }

            data class DirectionBundle(
                val stageCounts: StageCountsHolder,
                val stageDues: StageDuesHolder,
                val reviews: ReviewsHolder,
                val diffList: List<com.manidigit.yadin.data.local.dao.DifficultyCount>,
                val unstarted: Int
            )
            val directionFlow: Flow<DirectionBundle> = combine(
                stageCountsFlow,
                stageDueFlow,
                reviewsFlow,
                learningDao.getDifficultyBreakdownForPromptFlow(direction, promptLang, requireEsLinkInt),
                learningDao.getUnstartedCountForPromptFlow(direction, promptLang, requireEsLinkInt)
            ) { stageCounts, stageDues, reviews, diffList, unstarted ->
                DirectionBundle(stageCounts, stageDues, reviews, diffList, unstarted)
            }

            combine(accountFlow, directionFlow) { account, dir ->
                val daily = dir.stageCounts.daily
                val weekly = dir.stageCounts.weekly
                val monthly = dir.stageCounts.monthly
                val learned = dir.stageCounts.learned
                val totalWords = daily + weekly + monthly + learned
                val diffBreakdown = dir.diffList.associate { it.current to it.count }

                StatisticsSummary(
                    totalWords = totalWords,
                    activeWords = totalWords,
                    dailyStageCount = daily,
                    weeklyStageCount = weekly,
                    monthlyStageCount = monthly,
                    learnedStageCount = learned,
                    dueTodayCount = dir.reviews.dueToday,
                    reviewedTodayCount = dir.reviews.reviewedToday,
                    currentStreakDays = account.currentStreak,
                    totalReviewsCount = dir.reviews.totalReviews,
                    easyCount = diffBreakdown[VocabularyDifficulty.EASY] ?: 0,
                    mediumCount = diffBreakdown[VocabularyDifficulty.MEDIUM] ?: 0,
                    hardCount = diffBreakdown[VocabularyDifficulty.HARD] ?: 0,
                    veryHardCount = diffBreakdown[VocabularyDifficulty.VERY_HARD] ?: 0,
                    dueDailyCount = dir.stageDues.dueDaily,
                    dueWeeklyCount = dir.stageDues.dueWeekly,
                    dueMonthlyCount = dir.stageDues.dueMonthly,
                    availableLearnedCount = dir.stageDues.availLearned,
                    unpracticedCount = dir.unstarted,
                    duePracticedCount = dir.reviews.duePracticed,
                    accountReviewedTodayCount = account.reviewedToday,
                    accountTotalReviewsCount = account.totalReviews,
                    bestStreakDays = account.bestStreak,
                    activeDaysCount = account.activeDays,
                    hasDirectionHistory = dir.reviews.totalReviews > 0,
                    isLoaded = true,
                    isCatalogReadyForDirection = true
                )
            }
        }
    }

    private fun calculateStreakDays(days: List<String>, today: String): Int {
        return ClockAndDayMath.calculateStreakDays(days, today)
    }

    private fun formatEnrichedNote(entry: ParsedEntry): String? {
        val isEn = java.util.Locale.getDefault().language == "en"
        val sep = if (isEn) ", " else "، "
        val parts = mutableListOf<String>()
        entry.note?.takeIf { it.isNotBlank() }?.let { parts.add(it.trim()) }
        entry.grammarNotes?.takeIf { it.isNotBlank() }?.let {
            parts.add(if (isEn) "Grammar notes: ${it.trim()}" else "نکات گرامری: ${it.trim()}")
        }
        if (entry.variants.isNotEmpty()) {
            val vText = entry.variants.joinToString(sep) {
                if (it.translationText.isNullOrBlank()) it.sourceText else "${it.sourceText} (${it.translationText})"
            }
            parts.add(if (isEn) "Forms & variants: $vText" else "اشکال و گونه‌ها: $vText")
        }
        if (entry.breakdowns.isNotEmpty()) {
            val bText = entry.breakdowns.joinToString(" + ") { "${it.sourcePart}: ${it.translationPart}" }
            parts.add(if (isEn) "Component breakdown: $bText" else "تحلیل اجزاء: $bText")
        }
        if (entry.relations.isNotEmpty()) {
            val rText = entry.relations.joinToString(sep) { "${it.relationType.toPersianLabel()}: ${it.relatedSourceText}" }
            parts.add(if (isEn) "Lexical relations: $rText" else "روابط کلمات: $rText")
        }
        entry.possibleCorrection?.takeIf { it.isNotBlank() }?.let {
            parts.add(if (isEn) "Suggested correction: ${it.trim()}" else "اصلاح پیشنهادی: ${it.trim()}")
        }
        return parts.joinToString("\n").ifBlank { null }
    }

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
    ): com.manidigit.yadin.domain.model.ImportSummary {
        val total = entries.size
        var addedCount = 0
        var updatedCount = 0
        var skippedCount = 0

        database.withTransaction {
            val (sourceLang, targetLang) = direction.resolveSourceAndTarget()
            val allCategories = conceptDao.getAllCategories().toMutableList()

            val activeConceptIds = conceptDao.getAllConcepts().filter { it.active }.map { it.id }.toSet()
            val activeSourceContents = conceptDao.getAllContents()
                .filter { it.languageCode == sourceLang && it.conceptId in activeConceptIds }
            val byAccentKey = mutableMapOf<String, MutableList<Pair<ContentEntity, TextUtilities.SpanishHeadwordAnalysis>>>()
            for (sc in activeSourceContents) {
                val analysis = TextUtilities.analyzeSpanishHeadword(sc.text)
                if (analysis.accentInsensitiveKey.isNotBlank()) {
                    byAccentKey.getOrPut(analysis.accentInsensitiveKey) { mutableListOf() }.add(sc to analysis)
                }
            }

            fun registerSourceContentInIndex(conceptId: String, text: String, note: String?) {
                val entity = ContentEntity(
                    id = UUID.randomUUID().toString(),
                    conceptId = conceptId,
                    languageCode = sourceLang,
                    text = text,
                    canonicalKey = TextUtilities.toCanonicalKey(text),
                    note = note,
                    translationIndex = 0
                )
                val analysis = TextUtilities.analyzeSpanishHeadword(text)
                if (analysis.accentInsensitiveKey.isNotBlank()) {
                    val list = byAccentKey.getOrPut(analysis.accentInsensitiveKey) { mutableListOf() }
                    list.removeAll { it.first.conceptId == conceptId }
                    list.add(entity to analysis)
                }
            }

            entries.forEachIndexed { index, entry ->
                val cleanSource = entry.sourceText.trim()
                val canonical = TextUtilities.toCanonicalKey(cleanSource)
                val entryAnalysis = TextUtilities.analyzeSpanishHeadword(cleanSource)

                var existingContent = conceptDao.findActiveContentByCanonicalKey(sourceLang, canonical)
                if (existingContent == null && sourceLang == "es" && policy != DuplicatePolicy.KEEP_SEPARATE) {
                    // ۱. تطبیق بر اساس کلید بدون حرف تعریف (مانند El testigo و Testigo)
                    existingContent = byAccentKey[entryAnalysis.accentInsensitiveKey]
                        ?.firstOrNull()
                        ?.first

                    // ۲. اگر ورودی جدید فرم جمع است، جستجوی فرم مفرد موجود در دیتابیس
                    if (existingContent == null) {
                        val candidateSingKeys = TextUtilities.spanishSingularCandidateKeys(entryAnalysis)
                        existingContent = candidateSingKeys
                            .flatMap { key -> byAccentKey[key].orEmpty() }
                            .firstOrNull { (_, existingAnalysis) ->
                                TextUtilities.isSpanishPhrasePluralOf(
                                    pluralAnalysis = entryAnalysis,
                                    singularAnalysis = existingAnalysis,
                                    pluralPersianTranslations = entry.translations
                                )
                            }?.first
                    }

                    // ۳. اگر ورودی جدید فرم مفرد است، بررسی اینکه آیا فرم جمع آن قبلاً در دیتابیس ثبت شده است
                    if (existingContent == null && entryAnalysis.accentInsensitiveKey.isNotBlank()) {
                        existingContent = byAccentKey.values
                            .asSequence()
                            .flatten()
                            .firstOrNull { (_, existingAnalysis) ->
                                TextUtilities.isSpanishPhrasePluralOf(
                                    pluralAnalysis = existingAnalysis,
                                    singularAnalysis = entryAnalysis
                                )
                            }?.first
                    }

                    // ۴. اگر ورودی جدید فرم مذکر یا مؤنث واژه‌ای است که فرم جفت آن در دیتابیس وجود دارد، ادغام با فرمت اسلش (/)
                    if (existingContent == null) {
                        val partnerKeys = TextUtilities.spanishGenderPartnerCandidateKeys(entryAnalysis)
                        existingContent = partnerKeys
                            .flatMap { key -> byAccentKey[key].orEmpty() }
                            .firstOrNull { (_, existingAnalysis) ->
                                TextUtilities.isSpanishMasculineFemininePair(
                                    firstAnalysis = entryAnalysis,
                                    secondAnalysis = existingAnalysis,
                                    firstTranslations = entry.translations
                                )
                            }?.first
                    }
                }

                val enrichedNote = formatEnrichedNote(entry)

                // ISS-49: Resolve categories from entry or fallback to targetCategoryId
                val entryCategoryIds = mutableListOf<String>()
                entry.categoryNames.forEach { catName ->
                    val clean = catName.trim()
                    if (clean.isNotBlank()) {
                        val matched = allCategories.find { it.name.equals(clean, ignoreCase = true) }
                        val catId = matched?.id ?: run {
                            val newCatId = UUID.randomUUID().toString()
                            val newCat = CategoryEntity(id = newCatId, name = clean, sortOrder = allCategories.size, isDefault = false)
                            conceptDao.insertCategory(newCat)
                            allCategories.add(newCat)
                            newCatId
                        }
                        entryCategoryIds.add(catId)
                    }
                }
                val primaryCatId = entryCategoryIds.firstOrNull() ?: targetCategoryId

                if (existingContent != null) {
                    val existingConcept = conceptDao.getConceptById(existingContent.conceptId)
                    val effectiveCat = primaryCatId ?: existingConcept?.categoryId
                    when (policy) {
                        DuplicatePolicy.SKIP -> {
                            skippedCount++
                        }
                        DuplicatePolicy.REPLACE -> {
                            val res = updateWord(
                                conceptId = existingContent.conceptId,
                                sourceText = cleanSource,
                                translations = entry.translations,
                                categoryId = effectiveCat,
                                note = enrichedNote,
                                direction = direction,
                                entryType = entry.entryType
                            )
                            if (res.isSuccess) {
                                updatedCount++
                                updateConceptDifficulty(existingContent.conceptId, targetDifficulty)
                                registerSourceContentInIndex(existingContent.conceptId, cleanSource, enrichedNote)
                                if (entryCategoryIds.size > 1) {
                                    entryCategoryIds.drop(1).forEach { extraCat ->
                                        conceptDao.insertConceptCategory(ConceptCategoryEntity(existingContent.conceptId, extraCat))
                                    }
                                }
                            } else skippedCount++
                        }
                        DuplicatePolicy.MERGE -> {
                            val currentContents = conceptDao.getContentsForConcept(existingContent.conceptId)
                            val existingTranslations = currentContents.filter { it.languageCode == targetLang }.map { it.text }
                            val currentSourceContent = currentContents.firstOrNull { it.languageCode == sourceLang }
                            val existingSourceText = currentSourceContent?.text ?: existingContent.text
                            val existingAnalysis = TextUtilities.analyzeSpanishHeadword(existingSourceText)

                            val incomingIsPluralOfExisting = sourceLang == "es" && TextUtilities.isSpanishPhrasePluralOf(
                                pluralAnalysis = entryAnalysis,
                                singularAnalysis = existingAnalysis,
                                pluralPersianTranslations = entry.translations
                            )
                            val existingIsPluralOfIncoming = sourceLang == "es" && TextUtilities.isSpanishPhrasePluralOf(
                                pluralAnalysis = existingAnalysis,
                                singularAnalysis = entryAnalysis,
                                pluralPersianTranslations = existingTranslations
                            )

                            val finalSourceText = if (sourceLang == "es") {
                                TextUtilities.selectPreferredSpanishHeadword(listOf(existingSourceText, cleanSource))
                                    .ifBlank { existingSourceText }
                            } else {
                                cleanSource
                            }

                            val mergedTranslations = when {
                                incomingIsPluralOfExisting -> {
                                    existingTranslations.ifEmpty { entry.translations }
                                }
                                existingIsPluralOfIncoming -> {
                                    entry.translations.ifEmpty { existingTranslations }
                                }
                                else -> {
                                    TextUtilities.deduplicatePersianTranslations(existingTranslations + entry.translations)
                                        .ifEmpty { (existingTranslations + entry.translations).distinct() }
                                }
                            }

                            var mergedNote = TextUtilities.mergeNotesWithPluralSupport(currentSourceContent?.note, enrichedNote)
                            if (incomingIsPluralOfExisting) {
                                val pluralNote = TextUtilities.formatPluralFormNote(cleanSource, entry.translations)
                                mergedNote = TextUtilities.mergeNotesWithPluralSupport(mergedNote, pluralNote)
                            } else if (existingIsPluralOfIncoming) {
                                val pluralNote = TextUtilities.formatPluralFormNote(existingSourceText, existingTranslations)
                                mergedNote = TextUtilities.mergeNotesWithPluralSupport(mergedNote, pluralNote)
                            }

                            val res = updateWord(
                                conceptId = existingContent.conceptId,
                                sourceText = finalSourceText,
                                translations = mergedTranslations,
                                categoryId = effectiveCat,
                                note = mergedNote,
                                direction = direction,
                                entryType = entry.entryType
                            )
                            if (res.isSuccess) {
                                updatedCount++
                                if (targetDifficulty != VocabularyDifficulty.EASY) {
                                    updateConceptDifficulty(existingContent.conceptId, targetDifficulty)
                                }
                                registerSourceContentInIndex(existingContent.conceptId, finalSourceText, mergedNote)
                                if (entryCategoryIds.size > 1) {
                                    entryCategoryIds.drop(1).forEach { extraCat ->
                                        conceptDao.insertConceptCategory(ConceptCategoryEntity(existingContent.conceptId, extraCat))
                                    }
                                }
                            } else skippedCount++
                        }
                        DuplicatePolicy.KEEP_SEPARATE -> {
                            val res = addWord(
                                sourceText = cleanSource,
                                translations = entry.translations,
                                categoryId = primaryCatId,
                                note = enrichedNote,
                                entryType = entry.entryType,
                                initialDifficulty = targetDifficulty
                            )
                            if (res.isSuccess) {
                                addedCount++
                                res.getOrNull()?.let { newConceptId ->
                                    registerSourceContentInIndex(newConceptId, cleanSource, enrichedNote)
                                    if (entryCategoryIds.size > 1) {
                                        entryCategoryIds.drop(1).forEach { extraCat ->
                                            conceptDao.insertConceptCategory(ConceptCategoryEntity(newConceptId, extraCat))
                                        }
                                    }
                                }
                            } else skippedCount++
                        }
                    }
                } else {
                    val res = addWord(
                        sourceText = cleanSource,
                        translations = entry.translations,
                        categoryId = primaryCatId,
                        note = enrichedNote,
                        entryType = entry.entryType,
                        initialDifficulty = targetDifficulty
                    )
                    if (res.isSuccess) {
                        addedCount++
                        res.getOrNull()?.let { newConceptId ->
                            registerSourceContentInIndex(newConceptId, cleanSource, enrichedNote)
                            if (entryCategoryIds.size > 1) {
                                entryCategoryIds.drop(1).forEach { extraCat ->
                                    conceptDao.insertConceptCategory(ConceptCategoryEntity(newConceptId, extraCat))
                                }
                            }
                        }
                    } else skippedCount++
                }
                onProgress(index + 1, total)
            }
        }
        val catName = targetCategoryId?.let { conceptDao.getCategoryById(it)?.name }
        return com.manidigit.yadin.domain.model.ImportSummary(
            totalProcessed = total,
            addedCount = addedCount,
            updatedCount = updatedCount,
            skippedCount = skippedCount,
            categoryName = catName,
            difficulty = targetDifficulty
        )
    }

    fun getProgressScoreFlow(direction: CardDirection): Flow<Double> {
        return combine(
            isBilingualReverseFlow(direction),
            translationDao.getActiveFaPromptCountFlow()
        ) { bilingualReverse, faCount -> bilingualReverse to faCount }
            .flatMapLatest { (bilingualReverse, faCount) ->
                if (bilingualReverse && faCount == 0) {
                    flowOf(0.0)
                } else {
                    learningDao.getProgressScoreForPromptFlow(
                        direction = direction,
                        promptLanguage = if (bilingualReverse) "fa" else "es",
                        requireEsLink = if (bilingualReverse) 1 else 0
                    ).map { raw ->
                        if (raw.totalActive <= 0 || raw.totalScore == null) {
                            0.0
                        } else {
                            val score = raw.totalScore / raw.totalActive.toDouble()
                            Math.round(score * 10.0) / 10.0
                        }
                    }
                }
            }
    }

    fun getRecentDailyStatsFlow(direction: CardDirection? = null): Flow<List<DayCountRaw>> {
        return if (direction != null) {
            reviewSessionDao.getRecentDailyStatsFlow(90, direction)
        } else {
            reviewSessionDao.getRecentDailyStatsFlow(90)
        }
    }

    fun getPracticedWordsCountFlow(direction: CardDirection): Flow<Int> {
        return combine(
            isBilingualReverseFlow(direction),
            translationDao.getActiveFaPromptCountFlow()
        ) { bilingualReverse, faCount -> bilingualReverse to faCount }
            .flatMapLatest { (bilingualReverse, faCount) ->
                if (bilingualReverse && faCount == 0) {
                    flowOf(0)
                } else {
                    learningDao.getPracticedWordsCountForPromptFlow(
                        direction = direction,
                        promptLanguage = if (bilingualReverse) "fa" else "es",
                        requireEsLink = if (bilingualReverse) 1 else 0
                    )
                }
            }
    }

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

    suspend fun getRetentionMetrics(direction: CardDirection): com.manidigit.yadin.domain.model.RetentionMetrics {
        val bilingualReverse = isBilingualReverseActive(direction)
        if (bilingualReverse && translationDao.getActiveFaPromptCount() == 0) {
            return com.manidigit.yadin.domain.model.RetentionMetrics(
                retentionScore = 0,
                totalWords = 0,
                practicedWords = 0,
                learnedWords = 0,
                monthlyWords = 0,
                weeklyWords = 0,
                dailyWords = 0,
                unreviewedWords = 0,
                hasSamples = false,
                isCatalogEmpty = true,
                youngRetentionScore = null,
                matureRetentionScore = null
            )
        }
        val promptLang = if (bilingualReverse) "fa" else "es"
        val requireEsLink = if (bilingualReverse) 1 else 0
        val totalActive = conceptDao.getActiveConceptCountForPrompt(promptLang, requireEsLink)
        if (totalActive <= 0) {
            return com.manidigit.yadin.domain.model.RetentionMetrics(
                retentionScore = 0,
                totalWords = 0,
                practicedWords = 0,
                learnedWords = 0,
                monthlyWords = 0,
                weeklyWords = 0,
                dailyWords = 0,
                unreviewedWords = 0,
                hasSamples = false,
                isCatalogEmpty = true,
                youngRetentionScore = null,
                matureRetentionScore = null
            )
        }
        val learned = learningDao.getCountByStageForPrompt(direction, Stage.LEARNED, promptLang, requireEsLink)
        val monthly = learningDao.getCountByStageForPrompt(direction, Stage.MONTHLY, promptLang, requireEsLink)
        val weekly = learningDao.getCountByStageForPrompt(direction, Stage.WEEKLY, promptLang, requireEsLink)
        val practicedDaily = learningDao.getPracticedCountByStageForPrompt(direction, Stage.DAILY, promptLang, requireEsLink)
        val practiced = learned + monthly + weekly + practicedDaily
        val unreviewed = (totalActive - practiced).coerceAtLeast(0)

        val weightedScore = if (practiced > 0) {
            val raw = (learned * 100.0 + monthly * 80.0 + weekly * 60.0 + practicedDaily * 35.0) / totalActive
            raw.roundToInt().coerceIn(0, 100)
        } else 0
        val youngCount = weekly + practicedDaily
        val youngScore = if (youngCount > 0) {
            ((weekly * 60.0 + practicedDaily * 35.0) / youngCount).roundToInt().coerceIn(0, 100)
        } else null
        val matureCount = learned + monthly
        val matureScore = if (matureCount > 0) {
            ((learned * 100.0 + monthly * 80.0) / matureCount).roundToInt().coerceIn(0, 100)
        } else null

        return com.manidigit.yadin.domain.model.RetentionMetrics(
            retentionScore = weightedScore,
            totalWords = totalActive,
            practicedWords = practiced,
            learnedWords = learned,
            monthlyWords = monthly,
            weeklyWords = weekly,
            dailyWords = practicedDaily,
            unreviewedWords = unreviewed,
            hasSamples = practiced > 0,
            isCatalogEmpty = false,
            youngRetentionScore = youngScore,
            matureRetentionScore = matureScore
        )
    }

    suspend fun getUpcomingDueForecast(direction: CardDirection): List<com.manidigit.yadin.domain.model.ReviewForecastItem> {
        val today = ClockAndDayMath.todayDayString()
        val day1 = ClockAndDayMath.addDays(today, 1)
        val day3 = ClockAndDayMath.addDays(today, 3)
        val day7 = ClockAndDayMath.addDays(today, 7)

        val bilingualReverse = isBilingualReverseActive(direction)
        if (bilingualReverse && translationDao.getActiveFaPromptCount() == 0) {
            return listOf(
                com.manidigit.yadin.domain.model.ReviewForecastItem(dayOffset = 1, dayString = day1, dueCount = 0),
                com.manidigit.yadin.domain.model.ReviewForecastItem(dayOffset = 3, dayString = day3, dueCount = 0),
                com.manidigit.yadin.domain.model.ReviewForecastItem(dayOffset = 7, dayString = day7, dueCount = 0)
            )
        }
        val promptLang = if (bilingualReverse) "fa" else "es"
        val requireEsLink = if (bilingualReverse) 1 else 0

        val overdueCount = learningDao.getOverduePracticedCountForPrompt(direction, today, promptLang, requireEsLink)
        val scheduledList = learningDao.getScheduledReviewsByDayForPrompt(direction, day1, day7, promptLang, requireEsLink)
        val scheduledMap = scheduledList.associateBy { it.nextReviewDay }

        val tomorrowCount = overdueCount + (scheduledMap[day1]?.count ?: 0)

        var next3DaysCount = overdueCount
        for (i in 1..3) {
            val d = ClockAndDayMath.addDays(today, i)
            next3DaysCount += scheduledMap[d]?.count ?: 0
        }

        var next7DaysCount = overdueCount
        for (i in 1..7) {
            val d = ClockAndDayMath.addDays(today, i)
            next7DaysCount += scheduledMap[d]?.count ?: 0
        }

        return listOf(
            com.manidigit.yadin.domain.model.ReviewForecastItem(dayOffset = 1, dayString = day1, dueCount = tomorrowCount),
            com.manidigit.yadin.domain.model.ReviewForecastItem(dayOffset = 3, dayString = day3, dueCount = next3DaysCount),
            com.manidigit.yadin.domain.model.ReviewForecastItem(dayOffset = 7, dayString = day7, dueCount = next7DaysCount)
        )
    }

    suspend fun getStudyHourBuckets(direction: CardDirection? = null): List<com.manidigit.yadin.domain.model.StudyHourBucket> {
        val history = if (direction != null) {
            reviewSessionDao.getRecentReviewTimestamps(2000, direction)
        } else {
            reviewSessionDao.getRecentReviewTimestamps(2000)
        }
        val zone = java.time.ZoneId.systemDefault()

        val buckets = com.manidigit.yadin.domain.model.StudyHourSlot.entries.associateWith {
            mutableListOf<Boolean>()
        }

        for (item in history) {
            val hour = try {
                java.time.Instant.ofEpochMilli(item.reviewedAt).atZone(zone).hour
            } catch (_: Exception) {
                12
            }
            val slot = when (hour) {
                in 6..11 -> com.manidigit.yadin.domain.model.StudyHourSlot.MORNING
                in 12..16 -> com.manidigit.yadin.domain.model.StudyHourSlot.AFTERNOON
                in 17..20 -> com.manidigit.yadin.domain.model.StudyHourSlot.EVENING
                else -> com.manidigit.yadin.domain.model.StudyHourSlot.NIGHT
            }
            buckets[slot]?.add(item.isCorrect)
        }

        return com.manidigit.yadin.domain.model.StudyHourSlot.entries.map { slot ->
            val list = buckets[slot] ?: emptyList()
            val total = list.size
            val correct = list.count { it }
            val acc = if (total > 0) ((correct.toFloat() / total) * 100).toInt() else 0
            com.manidigit.yadin.domain.model.StudyHourBucket(
                slot = slot,
                reviewCount = total,
                correctCount = correct,
                accuracyPercent = acc
            )
        }
    }

    suspend fun getCategoryMasteryBreakdown(direction: CardDirection): List<com.manidigit.yadin.domain.model.CategoryMasteryItem> {
        val bilingualReverse = isBilingualReverseActive(direction)
        if (bilingualReverse && translationDao.getActiveFaPromptCount() == 0) {
            return emptyList()
        }
        val raw = conceptDao.getCategoryMasteryRawForPrompt(
            direction = direction,
            promptLanguage = if (bilingualReverse) "fa" else "es",
            requireEsLink = if (bilingualReverse) 1 else 0
        )
        return raw.map { r ->
            val pct = if (r.totalWords > 0) ((r.learnedWords.toFloat() / r.totalWords) * 100).toInt() else 0
            com.manidigit.yadin.domain.model.CategoryMasteryItem(
                categoryId = r.categoryId,
                categoryName = r.categoryName,
                totalWords = r.totalWords,
                learnedWords = r.learnedWords,
                masteryPercent = pct
            )
        }
    }
}
