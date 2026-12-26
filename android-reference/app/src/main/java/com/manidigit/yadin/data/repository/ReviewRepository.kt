package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import androidx.room.withTransaction
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ConceptRelationEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import com.manidigit.yadin.domain.algorithm.DifficultyCalculator
import com.manidigit.yadin.domain.algorithm.PriorityPilot
import com.manidigit.yadin.domain.algorithm.RelatedReview
import com.manidigit.yadin.domain.model.LearningGroups
import com.manidigit.yadin.domain.algorithm.FsrsAlgorithm
import com.manidigit.yadin.domain.algorithm.FsrsRating
import com.manidigit.yadin.domain.algorithm.FsrsState
import com.manidigit.yadin.domain.algorithm.LearningTransition
import com.manidigit.yadin.domain.algorithm.QuizDistractorScorer
import com.manidigit.yadin.domain.algorithm.Sm2Algorithm
import com.manidigit.yadin.domain.algorithm.Sm2Quality
import com.manidigit.yadin.domain.algorithm.Sm2State
import com.manidigit.yadin.domain.model.AchievementId
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.LanguageConstants
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.QuizOption
import com.manidigit.yadin.domain.model.QuizQuestion
import com.manidigit.yadin.domain.model.ReviewCard
import com.manidigit.yadin.domain.model.ReviewLearningGroup
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewSession
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SessionItemState
import com.manidigit.yadin.domain.model.SessionStatus
import com.manidigit.yadin.domain.model.SmartPracticeFilter
import com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.model.VocabularyRelationEntry
import com.manidigit.yadin.domain.model.deduplicateByRelatedConcept
import com.manidigit.yadin.domain.subscription.SubscriptionEntitlement
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import java.util.UUID

class ReviewRepository(
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val achievementDao: AchievementDao,
    private val database: YadinDatabase? = null,
    private val settingsDao: com.manidigit.yadin.data.local.dao.SettingsDao? = database?.settingsDao(),
    private val syncOutboxRecorder: com.manidigit.yadin.data.sync.SyncOutboxRecorder? = null
) {

    private suspend fun <T> runInTransaction(block: suspend () -> T): T {
        val db = database
        return if (db != null) {
            db.withTransaction { block() }
        } else {
            block()
        }
    }

    /**
     * Architecture v5 Step 5: reads the active reversible cutover configuration from settingsDao.
     * Defaults to LEGACY with legacyDualWrite = true if unset or unavailable.
     */
    suspend fun resolveV5CutoverConfig(): com.manidigit.yadin.domain.config.V5CutoverConfig {
        val dao = settingsDao ?: return com.manidigit.yadin.domain.config.V5CutoverConfig()
        val rawMode = dao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_REVIEW_MODE)
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
            ?: com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL.wireValue
        return com.manidigit.yadin.domain.config.V5CutoverConfig.fromRaw(
            modeRaw = rawMode,
            lazyCardStateReadsRaw = dao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_LAZY_CARD_STATE_READS),
            legacyDualWriteRaw = dao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_LEGACY_DUAL_WRITE),
            nToOneRuleRaw = dao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_N_TO_ONE_RULE),
            monitoringWindowDaysRaw = dao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_MONITORING_WINDOW_DAYS)
        )
    }

    private data class BilingualCatalogSnapshot(
        val conceptsById: Map<String, ConceptEntity>,
        val translations: List<com.manidigit.yadin.data.local.entity.TranslationEntity>
    )

    private suspend fun loadBilingualCatalogSnapshot(
        trDao: com.manidigit.yadin.data.local.dao.TranslationDao
    ): BilingualCatalogSnapshot {
        currentCoroutineContext().ensureActive()
        val translations = trDao.getAllActiveTranslations()
        if (translations.isEmpty()) {
            return BilingualCatalogSnapshot(emptyMap(), emptyList())
        }
        currentCoroutineContext().ensureActive()
        val esConcepts = conceptDao.getConceptsByLanguage("es")
        currentCoroutineContext().ensureActive()
        val faConcepts = conceptDao.getConceptsByLanguage("fa")
        val conceptsById = HashMap<String, ConceptEntity>(esConcepts.size + faConcepts.size + 16)
        for (concept in esConcepts) conceptsById[concept.id] = concept
        for (concept in faConcepts) conceptsById[concept.id] = concept
        return BilingualCatalogSnapshot(conceptsById, translations)
    }

    private suspend fun loadDeduplicatedReversePromptQueueWithSnapshot(
        trDao: com.manidigit.yadin.data.local.dao.TranslationDao,
        stageFilter: Int? = null,
        maxStage: Int? = null
    ): Pair<BilingualCatalogSnapshot, List<com.manidigit.yadin.domain.algorithm.BilingualPromptQuestion>> {
        val snapshot = loadBilingualCatalogSnapshot(trDao)
        if (snapshot.translations.isEmpty()) {
            return snapshot to emptyList()
        }
        currentCoroutineContext().ensureActive()
        val queue = com.manidigit.yadin.domain.algorithm.BilingualReviewEngine.buildReversePromptQueue(
            conceptsById = snapshot.conceptsById,
            translations = snapshot.translations,
            stageFilter = stageFilter,
            maxStage = maxStage
        )
        return snapshot to queue
    }

    /**
     * Architecture v5: loads the deduplicated Persian (`fa`) prompt queue for REVERSE sessions
     * strictly when V5CutoverConfig.mode == BILINGUAL and translations exist.
     */
    suspend fun loadDeduplicatedReversePromptQueue(
        stageFilter: Int? = null,
        maxStage: Int? = null
    ): List<com.manidigit.yadin.domain.algorithm.BilingualPromptQuestion> = withContext(Dispatchers.IO) {
        val cutover = resolveV5CutoverConfig()
        val trDao = database?.translationDao() ?: return@withContext emptyList()
        if (cutover.mode != com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL) {
            return@withContext emptyList()
        }
        loadDeduplicatedReversePromptQueueWithSnapshot(trDao, stageFilter, maxStage).second
    }

    private data class FilteredBilingualReverseResult(
        val ordered: List<com.manidigit.yadin.domain.algorithm.BilingualPromptQuestion>,
        val preEntitlementCount: Int,
        val difficultyByPromptId: Map<String, VocabularyDifficulty>
    )

    private fun isLearningStatePracticed(ls: LearningStateEntity?): Boolean = ls != null && (
        !ls.lastReviewedDay.isNullOrBlank() ||
            ls.stage != Stage.DAILY ||
            ls.sm2Repetitions > 0 ||
            ls.fsrsReps > 0
        )

    private fun isLearningStateUrgentDue(ls: LearningStateEntity?, today: String): Boolean {
        if (ls == null) return false
        val due = ls.nextReviewDay ?: return false
        return isLearningStatePracticed(ls) && due <= today
    }

    private suspend fun evaluateBilingualReverseQueue(
        queue: List<com.manidigit.yadin.domain.algorithm.BilingualPromptQuestion>,
        filters: ReviewFilters,
        today: String,
        isFullAccess: Boolean,
        maxNewPublicStage: Int,
        practicedIds: Set<String>,
        snapshot: BilingualCatalogSnapshot? = null
    ): FilteredBilingualReverseResult {
        val trDao = database?.translationDao()
            ?: return FilteredBilingualReverseResult(emptyList(), 0, emptyMap())
        if (queue.isEmpty()) {
            return FilteredBilingualReverseResult(emptyList(), 0, emptyMap())
        }
        val resolvedSnapshot = snapshot ?: loadBilingualCatalogSnapshot(trDao)
        val translations = resolvedSnapshot.translations
        if (translations.isEmpty()) {
            return FilteredBilingualReverseResult(emptyList(), 0, emptyMap())
        }
        val conceptsById = resolvedSnapshot.conceptsById

        val expandedTypes = expandEntryTypes(filters.entryTypes).toSet()
        val hasDiffFilter = filters.difficulties.isNotEmpty() && filters.difficulties.size < VocabularyDifficulty.entries.size
        val hasCatFilter = filters.categoryIds.isNotEmpty()
        val hasTypeFilter = expandedTypes.isNotEmpty()
        val hasRoleFilter = filters.grammarRoles.isNotEmpty()

        val learningReverseById = HashMap<String, LearningStateEntity>()
        val learningNormalById = HashMap<String, LearningStateEntity>()
        val difficultyReverseById = HashMap<String, DifficultyStateEntity>()

        currentCoroutineContext().ensureActive()
        for (ls in learningDao.getAllLearningStates()) {
            when (ls.direction) {
                CardDirection.REVERSE -> learningReverseById[ls.conceptId] = ls
                CardDirection.NORMAL -> learningNormalById[ls.conceptId] = ls
            }
        }
        currentCoroutineContext().ensureActive()
        for (ds in learningDao.getAllDifficultyStates()) {
            if (ds.direction == CardDirection.REVERSE) {
                difficultyReverseById[ds.conceptId] = ds
            }
        }

        val focusedIds = if (filters.onlyFocused || filters.freePracticeFocus) {
            database.focusConceptDao().getFocusedConceptIds().toHashSet()
        } else {
            emptySet()
        }

        val categoriesByConcept = HashMap<String, MutableSet<String>>()
        if (hasCatFilter) {
            conceptDao.getAllConceptCategories().forEach { join ->
                categoriesByConcept.getOrPut(join.conceptId) { mutableSetOf() }.add(join.categoryId)
            }
        }

        // Req #3: FA metadata must belong strictly to FA concepts — never inherit ES entryType/grammarRole/negative/categories/focus
        val preEntitlement = queue.filter { q ->
            val fa = conceptsById[q.promptId] ?: return@filter false
            val ls = learningReverseById[fa.id]
            val ds = difficultyReverseById[fa.id]
            val practiced = isLearningStatePracticed(ls)

            if ((filters.onlyFocused || filters.freePracticeFocus) && fa.id !in focusedIds) {
                return@filter false
            }
            if (hasTypeFilter && fa.entryType.name !in expandedTypes) {
                return@filter false
            }
            if (hasRoleFilter && (fa.grammarRole !in filters.grammarRoles)) {
                return@filter false
            }
            if (filters.onlyNegatives && !fa.isNegative) {
                return@filter false
            }
            if (hasCatFilter) {
                val faCats = buildSet {
                    fa.categoryId?.let { add(it) }
                    categoriesByConcept[fa.id]?.let { addAll(it) }
                }
                if (faCats.none { it in filters.categoryIds }) {
                    return@filter false
                }
            }
            if (hasDiffFilter) {
                val currentDiff = ds?.current ?: com.manidigit.yadin.domain.algorithm.PersianDifficultyClassifier.classify(
                    text = fa.fullText,
                    entryType = fa.entryType,
                    grammarRole = fa.grammarRole,
                    isNegative = fa.isNegative
                ).defaultDifficulty
                if (currentDiff !in filters.difficulties) return@filter false
            }
            if (!filters.freePracticeFocus) {
                when (filters.practiceFilter) {
                    SmartPracticeFilter.UNPRACTICED -> if (practiced) return@filter false
                    SmartPracticeFilter.PRACTICED -> if (!practiced) return@filter false
                    SmartPracticeFilter.ALL -> Unit
                }
                if (filters.reviewType == ReviewType.DAILY ||
                    filters.reviewType == ReviewType.SM2 ||
                    filters.reviewType == ReviewType.FSRS
                ) {
                    val due = ls?.nextReviewDay
                    if (practiced && due != null && due > today) {
                        return@filter false
                    }
                }
            }
            true
        }

        val eligible = if (isFullAccess) {
            preEntitlement
        } else {
            preEntitlement.filter { q ->
                val fa = conceptsById[q.promptId] ?: return@filter false
                SubscriptionEntitlement.isConceptEntitled(
                    conceptId = fa.id,
                    scope = fa.scope,
                    isFullAccess = false,
                    maxNewPublicStage = maxNewPublicStage,
                    practicedConceptIds = practicedIds,
                    stageResolver = { fa.priorityStage }
                )
            }
        }

        val oppositePracticedIds = com.manidigit.yadin.domain.algorithm.BilingualReviewEngine.collectOppositePracticedPromptIds(
            conceptsById = conceptsById,
            translations = translations,
            activeDirection = CardDirection.REVERSE,
            isPracticed = { id, oppDir ->
                if (oppDir == CardDirection.NORMAL) {
                    isLearningStatePracticed(learningNormalById[id])
                } else {
                    isLearningStatePracticed(learningReverseById[id])
                }
            }
        )

        val ordered = com.manidigit.yadin.domain.algorithm.BilingualReviewEngine.partitionByOppositeDirectionPriority(
            candidates = eligible,
            isUrgentDue = { q -> isLearningStateUrgentDue(learningReverseById[q.promptId], today) },
            idOf = { it.promptId },
            oppositePracticedIds = oppositePracticedIds
        )

        val diffByPrompt = HashMap<String, VocabularyDifficulty>(ordered.size)
        for (q in ordered) {
            val fa = conceptsById[q.promptId]
            diffByPrompt[q.promptId] = difficultyReverseById[q.promptId]?.current
                ?: com.manidigit.yadin.domain.algorithm.PersianDifficultyClassifier.classify(
                    text = fa?.fullText,
                    entryType = fa?.entryType,
                    grammarRole = fa?.grammarRole,
                    isNegative = fa?.isNegative ?: false
                ).defaultDifficulty
        }

        return FilteredBilingualReverseResult(
            ordered = ordered,
            preEntitlementCount = preEntitlement.size,
            difficultyByPromptId = diffByPrompt
        )
    }

    private fun expandEntryTypes(types: Set<EntryType>): List<String> {
        if (types.isEmpty()) return emptyList()
        val expanded = mutableSetOf<String>()
        for (t in types) {
            expanded.add(t.name)
            if (t == EntryType.PHRASE || t == EntryType.IDIOM) {
                expanded.add(EntryType.PHRASE.name)
                expanded.add(EntryType.IDIOM.name)
                expanded.add(EntryType.COLLOCATION.name)
                expanded.add(EntryType.STRUCTURE.name)
            }
        }
        return expanded.toList()
    }

    private suspend fun resolveUserStage(): Int {
        val achievements = achievementDao.getAllAchievements()
        return resolveUserStage(achievements)
    }

    /**
     * Resolves 1..20 stages for global concepts from DB `priorityStage` first,
     * falling back to [StageClassifier] only when a global concept has `priorityStage == null`.
     * When backed by Room (`database != null`), uses flat indexed bulk queries and backfills
     * computed `priorityStage` values in-place so future reviews avoid repeating classification.
     * Personal concepts are intentionally omitted (always treated as `null` for tolerance/entitlement,
     * and placed at `userStage` inside [selectCandidatesWithPrioritySplit]).
     */
    private suspend fun resolveDynamicStageMap(conceptIds: Collection<String>): Map<String, Int> = withContext(Dispatchers.IO) {
        val ids = conceptIds.asSequence().distinct().toList()
        if (ids.isEmpty()) return@withContext emptyMap()

        if (database == null) {
            val result = HashMap<String, Int>(ids.size)
            ids.chunked(300).forEach { chunk ->
                conceptDao.getClassificationMetaByIds(chunk).forEach { meta ->
                    val stage = PriorityPilot.resolveStage(
                        priorityStage = meta.priorityStage,
                        scope = meta.scope,
                        spanishText = meta.spanishText,
                        entryType = meta.entryType,
                        defaultDifficulty = meta.defaultDifficulty ?: "MEDIUM",
                        categoryName = meta.categoryName,
                        grammarRole = meta.grammarRole
                    )
                    if (stage != null) {
                        result[meta.id] = stage
                    }
                }
            }
            return@withContext result
        }

        val categoryNamesById = conceptDao.getAllCategories().associate { it.id to it.name }
        val result = HashMap<String, Int>(ids.size)
        val backfillByStage = HashMap<Int, MutableList<String>>(MAX_STAGE)

        ids.chunked(500).forEach { chunk ->
            val concepts = conceptDao.getConceptsByIds(chunk)
            if (concepts.isEmpty()) return@forEach

            val spanishByConcept = HashMap<String, String>(chunk.size)
            conceptDao.getContentsForConceptsByLanguage(chunk, LanguageConstants.DEFAULT_SOURCE_LANGUAGE)
                .forEach { cnt ->
                    if (!spanishByConcept.containsKey(cnt.conceptId)) {
                        spanishByConcept[cnt.conceptId] = cnt.text
                    }
                }

            val diffByConcept = HashMap<String, String>(chunk.size)
            learningDao.getDifficultyStatesForConcepts(chunk, CardDirection.NORMAL).forEach { ds ->
                if (!diffByConcept.containsKey(ds.conceptId)) {
                    diffByConcept[ds.conceptId] = ds.current.name
                }
            }

            val needJoinedCatIds = concepts.mapNotNull { c ->
                if (c.categoryId == null || !categoryNamesById.containsKey(c.categoryId)) c.id else null
            }
            val joinedCategoryByConcept = if (needJoinedCatIds.isNotEmpty()) {
                val map = HashMap<String, String>(needJoinedCatIds.size)
                conceptDao.getCategoriesForConcepts(needJoinedCatIds).forEach { join ->
                    if (!map.containsKey(join.conceptId)) {
                        map[join.conceptId] = join.name
                    }
                }
                map
            } else {
                emptyMap()
            }

            withContext(Dispatchers.Default) {
                for (c in concepts) {
                    val catName = c.categoryId?.let { categoryNamesById[it] }
                        ?: joinedCategoryByConcept[c.id]
                    val stage = PriorityPilot.resolveStage(
                        priorityStage = c.priorityStage,
                        scope = c.scope,
                        spanishText = spanishByConcept[c.id],
                        entryType = c.entryType.name,
                        defaultDifficulty = diffByConcept[c.id] ?: "MEDIUM",
                        categoryName = catName,
                        grammarRole = c.grammarRole?.name
                    )
                    if (stage != null) {
                        result[c.id] = stage
                        if (c.scope == "global" && c.priorityStage == null) {
                            backfillByStage.getOrPut(stage) { ArrayList() }.add(c.id)
                        }
                    }
                }
            }
        }

        if (backfillByStage.isNotEmpty()) {
            try {
                runInTransaction {
                    for ((stage, stageIds) in backfillByStage) {
                        stageIds.chunked(500).forEach { subChunk ->
                            conceptDao.backfillGlobalPriorityStages(stage, subChunk)
                        }
                    }
                }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (_: Exception) {
                // Non-fatal: stage map is already resolved in memory for this request
            }
        }

        result
    }

    private suspend fun resolveGlobalStageMapFromMetas(
        metas: List<com.manidigit.yadin.data.local.dao.CandidateMetaRaw>
    ): Map<String, Int> {
        val result = HashMap<String, Int>(metas.size)
        val missingIds = ArrayList<String>()
        for (meta in metas) {
            if (meta.scope == "personal") continue
            val stored = meta.priorityStage
            if (stored != null && stored in 1..MAX_STAGE) {
                result[meta.conceptId] = stored
            } else {
                missingIds.add(meta.conceptId)
            }
        }
        if (missingIds.isNotEmpty()) {
            result.putAll(resolveDynamicStageMap(missingIds))
        }
        return result
    }

    suspend fun evaluateCandidateAvailability(
        filters: ReviewFilters,
        isFullAccess: Boolean = true,
        maxNewPublicStage: Int = 3
    ): CandidateCountResult = withContext(Dispatchers.IO) {
        val today = ClockAndDayMath.todayDayString()
        val cutover = resolveV5CutoverConfig()
        val trDao = database?.translationDao()
        if (filters.direction == CardDirection.REVERSE &&
            cutover.mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL &&
            trDao != null
        ) {
            val (snapshot, reverseQueue) = loadDeduplicatedReversePromptQueueWithSnapshot(trDao)
            if (reverseQueue.isEmpty()) {
                return@withContext CandidateCountResult(
                    entitledCount = 0,
                    preEntitlementCount = 0,
                    difficultyCounts = VocabularyDifficulty.entries.associateWith { 0 }
                )
            }
            val practicedIds = if (isFullAccess) emptySet() else reviewSessionDao.getPracticedConceptIds().toHashSet()
            val evaluated = evaluateBilingualReverseQueue(
                queue = reverseQueue,
                filters = filters,
                today = today,
                isFullAccess = isFullAccess,
                maxNewPublicStage = maxNewPublicStage,
                practicedIds = practicedIds,
                snapshot = snapshot
            )
            val difficultyMap = VocabularyDifficulty.entries.associateWith { 0 }.toMutableMap()
            for (q in evaluated.ordered) {
                val diff = evaluated.difficultyByPromptId[q.promptId] ?: VocabularyDifficulty.EASY
                difficultyMap[diff] = (difficultyMap[diff] ?: 0) + 1
            }
            return@withContext CandidateCountResult(
                entitledCount = evaluated.ordered.size,
                preEntitlementCount = evaluated.preEntitlementCount,
                difficultyCounts = difficultyMap
            )
        }

        val expandedTypes = expandEntryTypes(filters.entryTypes)
        val hasDiffFilter = filters.difficulties.isNotEmpty() && filters.difficulties.size < VocabularyDifficulty.entries.size
        val hasCatFilter = filters.categoryIds.isNotEmpty()
        val hasTypeFilter = expandedTypes.isNotEmpty()
        val hasRoleFilter = filters.grammarRoles.isNotEmpty()

        val rawMetas = learningDao.getFilteredCandidateMetas(
            direction = filters.direction,
            reviewType = filters.reviewType.name,
            todayDayString = today,
            hasCategoryFilter = if (hasCatFilter) 1 else 0,
            categoryIds = if (hasCatFilter) filters.categoryIds.toList() else listOf(""),
            hasEntryTypeFilter = if (hasTypeFilter) 1 else 0,
            entryTypes = if (hasTypeFilter) expandedTypes else listOf(""),
            practiceFilter = filters.practiceFilter.name,
            onlyFocused = if (filters.onlyFocused || filters.freePracticeFocus) 1 else 0,
            freePracticeFocus = if (filters.freePracticeFocus) 1 else 0,
            hasGrammarRoleFilter = if (hasRoleFilter) 1 else 0,
            grammarRoles = if (hasRoleFilter) filters.grammarRoles.map { it.name } else listOf(""),
            onlyNegatives = if (filters.onlyNegatives) 1 else 0
        ).distinctBy { it.conceptId }

        val practicedIds = if (isFullAccess) {
            emptySet()
        } else {
            reviewSessionDao.getPracticedConceptIds().toHashSet()
        }

        val preCount = if (hasDiffFilter) {
            rawMetas.count { it.current in filters.difficulties }
        } else {
            rawMetas.size
        }

        val unseenGlobalMetas = if (isFullAccess) {
            emptyList()
        } else {
            rawMetas.filter { it.scope != "personal" && it.conceptId !in practicedIds }
        }
        val stageMap = if (unseenGlobalMetas.isEmpty()) emptyMap() else resolveGlobalStageMapFromMetas(unseenGlobalMetas)

        val entitledMetas = if (isFullAccess) {
            rawMetas
        } else {
            rawMetas.filter { meta ->
                SubscriptionEntitlement.isConceptEntitled(
                    conceptId = meta.conceptId,
                    scope = meta.scope,
                    isFullAccess = false,
                    maxNewPublicStage = maxNewPublicStage,
                    practicedConceptIds = practicedIds,
                    stageResolver = { stageMap[it] }
                )
            }
        }

        val entitledCount = if (hasDiffFilter) {
            entitledMetas.count { it.current in filters.difficulties }
        } else {
            entitledMetas.size
        }

        val difficultyMap = VocabularyDifficulty.entries.associateWith { 0 }.toMutableMap()
        for (meta in entitledMetas) {
            difficultyMap[meta.current] = (difficultyMap[meta.current] ?: 0) + 1
        }

        CandidateCountResult(
            entitledCount = entitledCount,
            preEntitlementCount = preCount,
            difficultyCounts = difficultyMap
        )
    }

    suspend fun countCandidates(
        filters: ReviewFilters,
        isFullAccess: Boolean = true,
        maxNewPublicStage: Int = 3
    ): Int {
        return evaluateCandidateAvailability(
            filters = filters,
            isFullAccess = isFullAccess,
            maxNewPublicStage = maxNewPublicStage
        ).entitledCount
    }

    suspend fun countCandidatesByDifficulty(
        filters: ReviewFilters,
        isFullAccess: Boolean = true,
        maxNewPublicStage: Int = 3
    ): Map<VocabularyDifficulty, Int> {
        return evaluateCandidateAvailability(
            filters = filters,
            isFullAccess = isFullAccess,
            maxNewPublicStage = maxNewPublicStage
        ).difficultyCounts
    }

    suspend fun createFilteredSession(
        filters: ReviewFilters,
        isFullAccess: Boolean = true,
        maxNewPublicStage: Int = 3
    ): ReviewSession = withContext(Dispatchers.IO) {
        val today = ClockAndDayMath.todayDayString()
        val expandedTypes = expandEntryTypes(filters.entryTypes)
        val hasDiffFilter = filters.difficulties.isNotEmpty() && filters.difficulties.size < VocabularyDifficulty.entries.size
        val hasCatFilter = filters.categoryIds.isNotEmpty()
        val hasTypeFilter = expandedTypes.isNotEmpty()
        val hasRoleFilter = filters.grammarRoles.isNotEmpty()
        val userStage = resolveUserStage()
        val applyUserStageSplit = isSplitEligibleReviewType(filters.reviewType) && !hasActiveUserFilters(filters)
        val practicedIds = if (isFullAccess) {
            emptySet()
        } else {
            reviewSessionDao.getPracticedConceptIds().toHashSet()
        }

        val cutover = resolveV5CutoverConfig()
        val trDao = database?.translationDao()
        val isBilingualReverseActive = filters.direction == CardDirection.REVERSE &&
            cutover.mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL &&
            trDao != null

        val bilingualReverseIds = if (isBilingualReverseActive) {
            val (snapshot, reverseQueue) = loadDeduplicatedReversePromptQueueWithSnapshot(trDao!!)
            if (reverseQueue.isEmpty()) {
                emptyList()
            } else {
                evaluateBilingualReverseQueue(
                    queue = reverseQueue,
                    filters = filters,
                    today = today,
                    isFullAccess = isFullAccess,
                    maxNewPublicStage = maxNewPublicStage,
                    practicedIds = practicedIds,
                    snapshot = snapshot
                ).ordered.map { it.promptId }.take(filters.maxCards)
            }
        } else {
            emptyList()
        }

        val rawMetas = if (isBilingualReverseActive) {
            // Req #1 & #3: Never fall back to ES REVERSE rows when independent FA bilingual mode is active
            emptyList()
        } else if (filters.direction == CardDirection.REVERSE) {
            learningDao.getFilteredCandidateMetasByOppositeTier(
                direction = CardDirection.REVERSE,
                oppositeDirection = CardDirection.NORMAL,
                reviewType = filters.reviewType.name,
                todayDayString = today,
                hasCategoryFilter = if (hasCatFilter) 1 else 0,
                categoryIds = if (hasCatFilter) filters.categoryIds.toList() else listOf(""),
                hasEntryTypeFilter = if (hasTypeFilter) 1 else 0,
                entryTypes = if (hasTypeFilter) expandedTypes else listOf(""),
                practiceFilter = filters.practiceFilter.name,
                onlyFocused = if (filters.onlyFocused || filters.freePracticeFocus) 1 else 0,
                freePracticeFocus = if (filters.freePracticeFocus) 1 else 0,
                hasGrammarRoleFilter = if (hasRoleFilter) 1 else 0,
                grammarRoles = if (hasRoleFilter) filters.grammarRoles.map { it.name } else listOf(""),
                onlyNegatives = if (filters.onlyNegatives) 1 else 0
            )
        } else {
            learningDao.getFilteredCandidateMetas(
                direction = filters.direction,
                reviewType = filters.reviewType.name,
                todayDayString = today,
                hasCategoryFilter = if (hasCatFilter) 1 else 0,
                categoryIds = if (hasCatFilter) filters.categoryIds.toList() else listOf(""),
                hasEntryTypeFilter = if (hasTypeFilter) 1 else 0,
                entryTypes = if (hasTypeFilter) expandedTypes else listOf(""),
                practiceFilter = filters.practiceFilter.name,
                onlyFocused = if (filters.onlyFocused || filters.freePracticeFocus) 1 else 0,
                freePracticeFocus = if (filters.freePracticeFocus) 1 else 0,
                hasGrammarRoleFilter = if (hasRoleFilter) 1 else 0,
                grammarRoles = if (hasRoleFilter) filters.grammarRoles.map { it.name } else listOf(""),
                onlyNegatives = if (filters.onlyNegatives) 1 else 0
            )
        }.distinctBy { it.conceptId }

        val filteredMetas = if (hasDiffFilter) {
            rawMetas.filter { it.current in filters.difficulties }
        } else {
            rawMetas
        }

        val stageMap = resolveGlobalStageMapFromMetas(filteredMetas)
        val entitledMetas = if (isFullAccess) {
            filteredMetas
        } else {
            filteredMetas.filter { meta ->
                SubscriptionEntitlement.isConceptEntitled(
                    conceptId = meta.conceptId,
                    scope = meta.scope,
                    isFullAccess = false,
                    maxNewPublicStage = maxNewPublicStage,
                    practicedConceptIds = practicedIds,
                    stageResolver = { stageMap[it] }
                )
            }
        }

        val eligibleIdSet = entitledMetas.mapTo(HashSet(entitledMetas.size)) { it.conceptId }

        val selectedIds = if (isBilingualReverseActive) {
            bilingualReverseIds
        } else if (filters.direction == CardDirection.REVERSE) {
            selectReversePrioritizedConceptIds(
                candidates = entitledMetas,
                stageMap = stageMap,
                userStage = userStage,
                applyUserStageSplit = applyUserStageSplit,
                filters = filters,
                today = today,
                isFullAccess = isFullAccess,
                maxNewPublicStage = maxNewPublicStage,
                practicedIds = practicedIds,
                eligibleIdsByTier = entitledMetas.groupBy({ it.oppositeTier }, { it.conceptId }).mapValues { it.value.toHashSet() }
            )
        } else if (
            cutover.mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL &&
            trDao != null &&
            trDao.getActiveTranslationCount() > 0 &&
            entitledMetas.isNotEmpty()
        ) {
            val translations = trDao.getAllActiveTranslations()
            val conceptsById = HashMap<String, ConceptEntity>()
            conceptDao.getConceptsByLanguage("es").forEach { conceptsById[it.id] = it }
            conceptDao.getConceptsByLanguage("fa").forEach { conceptsById[it.id] = it }
            val linkedFaIds = translations.asSequence()
                .filter { it.deletedAt == null }
                .map { it.faId }
                .distinct()
                .toList()
            val reverseLearningById = HashMap<String, LearningStateEntity>()
            linkedFaIds.chunked(300).forEach { chunk ->
                learningDao.getLearningStatesForConceptsByDirection(chunk, CardDirection.REVERSE).forEach {
                    reverseLearningById[it.conceptId] = it
                }
            }
            val oppositePracticedIds = com.manidigit.yadin.domain.algorithm.BilingualReviewEngine.collectOppositePracticedPromptIds(
                conceptsById = conceptsById,
                translations = translations,
                activeDirection = CardDirection.NORMAL,
                isPracticed = { id, _ -> isLearningStatePracticed(reverseLearningById[id]) }
            )
            val bucket1 = ArrayList<com.manidigit.yadin.data.local.dao.CandidateMetaRaw>()
            val bucket2 = ArrayList<com.manidigit.yadin.data.local.dao.CandidateMetaRaw>()
            val bucket3 = ArrayList<com.manidigit.yadin.data.local.dao.CandidateMetaRaw>()
            for (meta in entitledMetas) {
                val urgent = meta.isPracticed != 0 && meta.nextReviewDay != null && meta.nextReviewDay <= today
                when {
                    urgent -> bucket1.add(meta)
                    meta.conceptId in oppositePracticedIds -> bucket2.add(meta)
                    else -> bucket3.add(meta)
                }
            }
            val orderedSelected = ArrayList<String>(filters.maxCards)
            val seenSelected = HashSet<String>(filters.maxCards)
            for (bucket in listOf(bucket1, bucket2, bucket3)) {
                val remaining = filters.maxCards - orderedSelected.size
                if (remaining <= 0) break
                if (bucket.isEmpty()) continue
                val bucketIds = bucket.mapTo(HashSet(bucket.size)) { it.conceptId }
                val baseBucket = selectCandidatesWithPrioritySplit(
                    candidates = bucket.map { meta ->
                        SelectionCandidate(
                            conceptId = meta.conceptId,
                            scope = meta.scope,
                            priorityStage = stageMap[meta.conceptId],
                            isPracticed = meta.isPracticed != 0,
                            nextReviewDay = meta.nextReviewDay
                        )
                    },
                    maxCards = remaining,
                    userStage = userStage,
                    applyUserStageSplit = applyUserStageSplit
                )
                val promotedBucket = promoteRelatedWithTolerance(
                    baseSelected = baseBucket,
                    maxCards = remaining,
                    filters = filters,
                    stageMap = stageMap,
                    isFullAccess = isFullAccess,
                    maxNewPublicStage = maxNewPublicStage,
                    practicedIds = practicedIds
                ) { candidateIds ->
                    candidateIds.filter { it in bucketIds && it !in seenSelected }
                }
                for (cid in orderFlashcards(promotedBucket, filters, today)) {
                    if (seenSelected.add(cid)) {
                        orderedSelected.add(cid)
                    }
                }
            }
            orderedSelected
        } else {
            val baseSelected = selectCandidatesWithPrioritySplit(
                candidates = entitledMetas.map { meta ->
                    SelectionCandidate(
                        conceptId = meta.conceptId,
                        scope = meta.scope,
                        priorityStage = stageMap[meta.conceptId],
                        isPracticed = meta.isPracticed != 0,
                        nextReviewDay = meta.nextReviewDay
                    )
                },
                maxCards = filters.maxCards,
                userStage = userStage,
                applyUserStageSplit = applyUserStageSplit
            )
            promoteRelatedWithTolerance(
                baseSelected = baseSelected,
                maxCards = filters.maxCards,
                filters = filters,
                stageMap = stageMap,
                isFullAccess = isFullAccess,
                maxNewPublicStage = maxNewPublicStage,
                practicedIds = practicedIds
            ) { candidateIds ->
                candidateIds.filter { it in eligibleIdSet }
            }
        }

        val conceptIds = if (filters.direction == CardDirection.NORMAL &&
            !(cutover.mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL && trDao != null)
        ) {
            orderFlashcards(selectedIds, filters, today)
        } else {
            selectedIds
        }
        val sessionId = UUID.randomUUID().toString()
        val now = System.currentTimeMillis()

        runInTransaction {
            // ISS-42: Clean up any prior orphan active sessions before starting a new session
            abandonOrphanActiveSessions()

            // ISS-43: If no candidate words found, do not persist an empty ACTIVE session into database
            if (conceptIds.isEmpty()) {
                return@runInTransaction ReviewSession(
                    id = sessionId,
                    startedAt = now,
                    endedAt = now,
                    reviewType = filters.reviewType,
                    mode = filters.mode,
                    direction = filters.direction,
                    quizLevel = filters.quizLevel,
                    status = SessionStatus.COMPLETED,
                    currentPosition = 0,
                    totalItems = 0
                )
            }

            val sessionEntity = ReviewSessionEntity(
                id = sessionId,
                startedAt = now,
                endedAt = null,
                reviewType = filters.reviewType,
                mode = filters.mode,
                direction = filters.direction,
                quizLevel = filters.quizLevel,
                status = SessionStatus.ACTIVE,
                currentPosition = 0,
                totalItems = conceptIds.size
            )

            val sessionItems = conceptIds.mapIndexed { index, cid ->
                ReviewSessionItemEntity(
                    id = UUID.randomUUID().toString(),
                    sessionId = sessionId,
                    position = index,
                    conceptId = cid,
                    direction = filters.direction,
                    state = SessionItemState.PENDING
                )
            }

            reviewSessionDao.insertSession(sessionEntity)
            reviewSessionDao.insertSessionItems(sessionItems)
            syncOutboxRecorder?.recordReviewSession(sessionEntity)

            ReviewSession(
                id = sessionEntity.id,
                startedAt = sessionEntity.startedAt,
                endedAt = sessionEntity.endedAt,
                reviewType = sessionEntity.reviewType,
                mode = sessionEntity.mode,
                direction = sessionEntity.direction,
                quizLevel = sessionEntity.quizLevel,
                status = sessionEntity.status,
                currentPosition = 0,
                totalItems = conceptIds.size
            )
        }
    }

    suspend fun updateSessionMode(sessionId: String, mode: ReviewMode): ReviewSession? = runInTransaction {
        val current = reviewSessionDao.getSessionById(sessionId) ?: return@runInTransaction null
        val updated = current.copy(mode = mode)
        reviewSessionDao.updateSession(updated)
        syncOutboxRecorder?.recordReviewSession(updated)
        ReviewSession(
            id = updated.id,
            startedAt = updated.startedAt,
            endedAt = updated.endedAt,
            reviewType = updated.reviewType,
            mode = updated.mode,
            direction = updated.direction,
            quizLevel = updated.quizLevel,
            status = updated.status,
            currentPosition = updated.currentPosition,
            totalItems = updated.totalItems
        )
    }

    private suspend fun selectReversePrioritizedConceptIds(
        candidates: List<com.manidigit.yadin.data.local.dao.CandidateMetaRaw>,
        stageMap: Map<String, Int>,
        userStage: Int,
        applyUserStageSplit: Boolean,
        filters: ReviewFilters,
        today: String,
        isFullAccess: Boolean,
        maxNewPublicStage: Int,
        practicedIds: Set<String>,
        eligibleIdsByTier: Map<Int, Set<String>>
    ): List<String> {
        if (filters.maxCards <= 0 || candidates.isEmpty()) return emptyList()

        val selectedIds = ArrayList<String>(filters.maxCards)
        val seenIds = HashSet<String>(filters.maxCards)
        val tiers = listOf(
            REVERSE_PRIORITY_TIER_LEARNED,
            REVERSE_PRIORITY_TIER_PRACTICED,
            REVERSE_PRIORITY_TIER_NEW
        )

        for (tier in tiers) {
            val remaining = filters.maxCards - selectedIds.size
            if (remaining <= 0) break

            val tierCandidates = candidates.filter { it.oppositeTier == tier && it.conceptId !in seenIds }
            if (tierCandidates.isEmpty()) continue

            val baseTierIds = selectCandidatesWithPrioritySplit(
                candidates = tierCandidates.map { meta ->
                    SelectionCandidate(
                        conceptId = meta.conceptId,
                        scope = meta.scope,
                        priorityStage = stageMap[meta.conceptId],
                        isPracticed = meta.isPracticed != 0,
                        nextReviewDay = meta.nextReviewDay
                    )
                },
                maxCards = remaining,
                userStage = userStage,
                applyUserStageSplit = applyUserStageSplit
            )
            val tierEligibleSet = eligibleIdsByTier[tier].orEmpty()
            val promotedTierIds = promoteRelatedWithTolerance(
                baseSelected = baseTierIds,
                maxCards = remaining,
                filters = filters,
                stageMap = stageMap,
                isFullAccess = isFullAccess,
                maxNewPublicStage = maxNewPublicStage,
                practicedIds = practicedIds
            ) { candidateIds ->
                candidateIds.filter { it in tierEligibleSet && it !in seenIds }
            }
            for (cid in orderFlashcards(promotedTierIds, filters, today)) {
                if (seenIds.add(cid)) {
                    selectedIds.add(cid)
                }
            }
        }

        return selectedIds
    }

    private suspend fun filterIdsByEntitlement(
        conceptIds: List<String>,
        isFullAccess: Boolean,
        maxNewPublicStage: Int,
        practicedIds: Set<String>,
        stageMap: Map<String, Int> = emptyMap()
    ): List<String> {
        if (isFullAccess || conceptIds.isEmpty()) return conceptIds
        val scopeMap = HashMap<String, String>(conceptIds.size)
        val knownStages = stageMap.toMutableMap()
        conceptIds.chunked(300).forEach { chunk ->
            conceptDao.getConceptScopes(chunk).forEach { raw ->
                scopeMap[raw.id] = raw.scope
                if (raw.scope != "personal" && raw.priorityStage != null && raw.priorityStage in 1..MAX_STAGE) {
                    knownStages[raw.id] = raw.priorityStage
                }
            }
        }
        val unknownGlobalIds = conceptIds.filter { cid ->
            (scopeMap[cid] ?: "global") != "personal" &&
                cid !in practicedIds &&
                cid !in knownStages
        }
        if (unknownGlobalIds.isNotEmpty()) {
            knownStages.putAll(resolveDynamicStageMap(unknownGlobalIds))
        }
        return conceptIds.filter { cid ->
            SubscriptionEntitlement.isConceptEntitled(
                conceptId = cid,
                scope = scopeMap[cid] ?: "global",
                isFullAccess = false,
                maxNewPublicStage = maxNewPublicStage,
                practicedConceptIds = practicedIds,
                stageResolver = { knownStages[it] }
            )
        }
    }

    private suspend fun promoteRelatedWithTolerance(
        baseSelected: List<String>,
        maxCards: Int,
        filters: ReviewFilters,
        stageMap: Map<String, Int> = emptyMap(),
        isFullAccess: Boolean = true,
        maxNewPublicStage: Int = 3,
        practicedIds: Set<String> = emptySet(),
        fetchEligibleInIds: suspend (List<String>) -> List<String>
    ): List<String> {
        if (!filters.relatedReview || filters.mode != ReviewMode.FLASHCARD || baseSelected.isEmpty() || maxCards <= 0) {
            return baseSelected
        }
        val resolvedStages = stageMap.toMutableMap()
        val missingBaseIds = baseSelected.filter { it !in resolvedStages }
        if (missingBaseIds.isNotEmpty()) {
            resolvedStages.putAll(resolveDynamicStageMap(missingBaseIds))
        }
        fun stageOf(id: String): Int? = resolvedStages[id]

        val stagedAnchors = baseSelected.filter { stageOf(it) != null }
        if (stagedAnchors.isEmpty()) return baseSelected

        val scoresByAnchor = mutableMapOf<String, MutableMap<String, Double>>()
        val blockedByAnchor = mutableMapOf<String, MutableSet<String>>()
        fun addScore(from: String, to: String, score: Double) {
            if (from == to || score <= 0.0) return
            val map = scoresByAnchor.getOrPut(from) { mutableMapOf() }
            map[to] = maxOf(map[to] ?: 0.0, score)
        }
        fun block(from: String, to: String) {
            blockedByAnchor.getOrPut(from) { mutableSetOf() }.add(to)
        }

        val relations = database?.conceptRelationDao()?.let { dao ->
            stagedAnchors.chunked(300).flatMap { dao.getRelationsInvolvingConcepts(it) }
        }.orEmpty()
        for (relation in relations) {
            val score = RelatedReview.relationScore(relation.relationType.name, relation.confidence)
            if (score == 0.0) {
                block(relation.sourceConceptId, relation.targetConceptId)
                block(relation.targetConceptId, relation.sourceConceptId)
            } else {
                addScore(relation.sourceConceptId, relation.targetConceptId, score)
                addScore(relation.targetConceptId, relation.sourceConceptId, score)
            }
        }
        for (anchorId in stagedAnchors) {
            for (group in LearningGroups.forConcept(anchorId)) {
                for (member in group.members) {
                    if (group.requiresSpacing) block(anchorId, member.conceptId)
                    else addScore(anchorId, member.conceptId, group.educationalValue)
                }
            }
        }
        for ((anchorId, blocked) in blockedByAnchor) {
            scoresByAnchor[anchorId]?.keys?.removeAll(blocked)
        }

        val missingRelIds = scoresByAnchor.values
            .asSequence()
            .flatMap { it.keys.asSequence() }
            .filter { it !in resolvedStages }
            .distinct()
            .toList()
        if (missingRelIds.isNotEmpty()) {
            resolvedStages.putAll(resolveDynamicStageMap(missingRelIds))
        }

        val baseSet = baseSelected.toHashSet()
        val candidateIds = LinkedHashSet<String>()
        for (anchorId in stagedAnchors) {
            val anchorStage = stageOf(anchorId) ?: continue
            val map = scoresByAnchor[anchorId] ?: continue
            for ((relId, score) in map) {
                if (score <= 0.0 || relId in baseSet) continue
                val relStage = stageOf(relId) ?: continue
                if (relStage <= anchorStage + RELATED_STAGE_TOLERANCE) {
                    candidateIds.add(relId)
                }
            }
        }
        val entitledCandidateIds = filterIdsByEntitlement(
            conceptIds = candidateIds.toList(),
            isFullAccess = isFullAccess,
            maxNewPublicStage = maxNewPublicStage,
            practicedIds = practicedIds,
            stageMap = resolvedStages
        )
        if (entitledCandidateIds.isEmpty()) return baseSelected

        val eligibleSet = entitledCandidateIds.chunked(250)
            .flatMap { fetchEligibleInIds(it) }
            .toHashSet()
        if (eligibleSet.isEmpty()) return baseSelected

        val result = ArrayList<String>(maxCards)
        val used = HashSet<String>(maxCards)
        for (anchorId in baseSelected) {
            if (result.size >= maxCards) break
            if (used.add(anchorId)) result.add(anchorId)
            if (result.size >= maxCards) break

            val anchorStage = stageOf(anchorId) ?: continue
            val map = scoresByAnchor[anchorId] ?: continue
            val promotable = map.entries
                .asSequence()
                .filter { (relId, score) ->
                    if (score <= 0.0 || relId in used || relId !in eligibleSet) return@filter false
                    val relStage = stageOf(relId) ?: return@filter false
                    relStage <= anchorStage + RELATED_STAGE_TOLERANCE
                }
                .sortedWith(
                    compareByDescending<Map.Entry<String, Double>> { it.value }
                        .thenBy { stageOf(it.key) ?: Int.MAX_VALUE }
                )
                .take(minOf(3, maxCards - result.size))
                .map { it.key }
                .toList()

            for (relId in promotable) {
                if (result.size >= maxCards) break
                if (used.add(relId)) result.add(relId)
            }
        }
        return result
    }

    private suspend fun orderFlashcards(
        ids: List<String>,
        filters: ReviewFilters,
        today: String
    ): List<String> {
        if (!filters.relatedReview || filters.mode != ReviewMode.FLASHCARD || ids.size < 2) return ids
        val eligible = ids.toSet()
        val scores = mutableMapOf<String, MutableMap<String, Double>>()
        fun addScore(from: String, to: String, score: Double) {
            if (from == to || from !in eligible || to !in eligible || score <= 0) return
            val neighbors = scores.getOrPut(from) { mutableMapOf() }
            neighbors[to] = maxOf(neighbors[to] ?: 0.0, score)
        }

        val relations = database?.conceptRelationDao()?.let { dao ->
            ids.chunked(300).flatMap { dao.getRelationsInvolvingConcepts(it) }
        }.orEmpty()
        val blocked = mutableMapOf<String, MutableSet<String>>()
        fun block(from: String, to: String) {
            blocked.getOrPut(from) { mutableSetOf() }.add(to)
        }
        for (relation in relations) {
            val score = RelatedReview.relationScore(relation.relationType.name, relation.confidence)
            if (score == 0.0) {
                block(relation.sourceConceptId, relation.targetConceptId)
                block(relation.targetConceptId, relation.sourceConceptId)
            } else {
                addScore(relation.sourceConceptId, relation.targetConceptId, score)
                addScore(relation.targetConceptId, relation.sourceConceptId, score)
            }
        }
        for (id in ids) {
            for (group in LearningGroups.forConcept(id)) {
                for (member in group.members) {
                    if (group.requiresSpacing) block(id, member.conceptId)
                    else addScore(id, member.conceptId, group.educationalValue)
                }
            }
        }
        for ((id, excluded) in blocked) scores[id]?.keys?.removeAll(excluded)
        if (scores.values.all { it.isEmpty() }) return ids

        val states = ids.chunked(300)
            .flatMap { learningDao.getLearningStatesForConceptsByDirection(it, filters.direction) }
            .associateBy { it.conceptId }
        return RelatedReview.order(ids, scores, priority = { id ->
            val state = states[id]
            val practiced = state != null && (state.lastReviewedDay != null || state.stage != Stage.DAILY ||
                state.sm2Repetitions > 0 || state.fsrsReps > 0)
            if (practiced) RelatedReview.priority(state?.nextReviewDay, today) else 3
        })
    }

    private suspend fun selectAndInterleaveByCategory(
        rawPoolIds: List<String>,
        maxCards: Int
    ): List<String> {
        if (rawPoolIds.isEmpty() || maxCards <= 0) return emptyList()
        val distinctIds = rawPoolIds.distinct()
        if (distinctIds.size <= 1) return distinctIds.take(maxCards)

        val conceptsMap = distinctIds.chunked(300)
            .flatMap { conceptDao.getConceptsByIds(it) }
            .associateBy { it.id }

        val joinedCategoriesMap = distinctIds.chunked(300)
            .flatMap { conceptDao.getCategoriesForConcepts(it) }
            .groupBy { it.conceptId }
            .mapValues { (_, list) -> list.firstOrNull()?.id }

        val candidates = distinctIds.mapIndexed { idx, cid ->
            val concept = conceptsMap[cid]
            val catKey = concept?.categoryId
                ?: joinedCategoriesMap[cid]
                ?: "UNCATEGORIZED_${concept?.entryType?.name ?: idx}"
            val typeKey = concept?.entryType?.name ?: "WORD"
            InterleaveCandidate(
                conceptId = cid,
                categoryKey = catKey,
                entryTypeKey = typeKey
            )
        }

        return interleaveCandidateItems(candidates, maxCards)
    }

    suspend fun abandonOrphanActiveSessions() {
        val now = System.currentTimeMillis()
        val activeSessions = reviewSessionDao.getActiveSessions()
        if (activeSessions.isEmpty()) return
        val abandoned = activeSessions.map { session ->
            session.copy(
                status = SessionStatus.ABANDONED,
                endedAt = session.endedAt ?: now
            )
        }
        reviewSessionDao.updateSessions(abandoned)
        if (syncOutboxRecorder != null) {
            abandoned.forEach { syncOutboxRecorder.recordReviewSession(it) }
        }
    }

    data class InterleaveCandidate(
        val conceptId: String,
        val categoryKey: String,
        val entryTypeKey: String
    )

    data class SelectionCandidate(
        val conceptId: String,
        val scope: String,
        val priorityStage: Int?,
        val isPracticed: Boolean,
        val nextReviewDay: String?
    )

    companion object {
        /** حداکثر تلرانس مرحله‌ای برای افزودن کلمات مرتبط در مرور فلش‌کارت. */
        const val RELATED_STAGE_TOLERANCE = 2

        /** اولویت ۱ در جهت معکوس: کلمات یادگرفته‌شده در جهت عادی (`NORMAL.stage == LEARNED`). */
        const val REVERSE_PRIORITY_TIER_LEARNED = 1

        /** اولویت ۲ در جهت معکوس: کلمات تمرین‌شده در جهت عادی (`NORMAL.stage != LEARNED && NORMAL.lastReviewedDay != null`). */
        const val REVERSE_PRIORITY_TIER_PRACTICED = 2

        /** اولویت ۳ در جهت معکوس: سایر کلمات واجد شرایط (جدید/تمرین‌نشده در جهت عادی). */
        const val REVERSE_PRIORITY_TIER_NEW = 3

        /** تنظیمات قابل‌پیکربندی تقسیم اولویت و تعادل انباشت مرور (هم‌راستا با وب و `REVIEW_SELECTION_SYSTEM.md`). */
        const val PRIORITY_SHARE = 0.70
        const val HIGHER_SHARE = 0.30
        const val MIN_FRESH_ON_BACKLOG = 1
        const val MAX_STAGE = 20

        /**
         * محاسبه `userStage = min(20, max(1, totalUnlockedMedals + 1))`
         * با شمارش همه ۵ شاخه دستاورد (شامل مداومت، جمعاً ۲۰ مدال).
         */
        fun resolveUserStage(achievements: List<com.manidigit.yadin.data.local.entity.AchievementEntity>): Int {
            val unlockedCount = achievements.asSequence()
                .filter { it.unlockedAt != null }
                .map { it.id }
                .distinct()
                .count()
            return (unlockedCount + 1).coerceIn(1, MAX_STAGE)
        }

        fun hasActiveUserFilters(filters: ReviewFilters): Boolean =
            filters.onlyFocused ||
                filters.freePracticeFocus ||
                filters.grammarRoles.isNotEmpty() ||
                filters.onlyNegatives ||
                filters.categoryIds.isNotEmpty() ||
                filters.entryTypes.isNotEmpty() ||
                (filters.difficulties.isNotEmpty() && filters.difficulties.size < VocabularyDifficulty.entries.size) ||
                filters.practiceFilter != SmartPracticeFilter.ALL

        fun isSplitEligibleReviewType(reviewType: ReviewType): Boolean =
            reviewType in setOf(ReviewType.DAILY, ReviewType.RANDOM, ReviewType.FSRS, ReviewType.SM2)

        /**
         * انتخاب خالص و قطعی کارت‌ها مطابق بخش‌های ۱۱ و ۱۳ سند `REVIEW_SELECTION_SYSTEM.md`:
         * - کلمات شخصی (`scope == "personal"`) در سطح `userStage` قرار می‌گیرند.
         * - در هر مرحله، کارت‌های سررسید به‌صورت قدیمی‌ترین معوقه (`nextReviewDay` صعودی) مرتب می‌شوند.
         * - هنگام فعال بودن `applyUserStageSplit`: سهم ~۷۰٪ اولویت (`stage <= userStage`) و ~۳۰٪ بالاتر تمرین‌شده (`stage > userStage`)،
         *   تضمین حداقل `MIN_FRESH_ON_BACKLOG = 1` کارت تازه در انباشت، و جبران کمبود از نوع/بخش بعدی و سپس تازهٔ مرحلهٔ پیوسته بعدی.
         * - هنگام غیرفعال بودن (`WEEKLY`/`MONTHLY`/`LEARNED` یا فیلتر فعال کاربر): بدون سقف `userStage` با همان ترتیب مرحله و معوقه.
         */
        fun selectCandidatesWithPrioritySplit(
            candidates: List<SelectionCandidate>,
            maxCards: Int,
            userStage: Int,
            applyUserStageSplit: Boolean = true,
            priorityShare: Double = PRIORITY_SHARE,
            higherShare: Double = HIGHER_SHARE,
            minFreshOnBacklog: Int = MIN_FRESH_ON_BACKLOG,
            random: kotlin.random.Random = kotlin.random.Random.Default
        ): List<String> {
            if (candidates.isEmpty() || maxCards <= 0) return emptyList()
            val boundedUserStage = userStage.coerceIn(1, MAX_STAGE)

            data class Decorated(
                val conceptId: String,
                val stage: Int,
                val isPracticed: Boolean,
                val overdueKey: String,
                val tieBreak: Int
            )

            val shuffledIndices = candidates.indices.shuffled(random)
            val decorated = candidates.mapIndexed { idx, c ->
                val effectiveStage = if (c.scope == "personal") {
                    boundedUserStage
                } else {
                    c.priorityStage?.takeIf { it in 1..MAX_STAGE } ?: boundedUserStage
                }
                val overdueKey = c.nextReviewDay?.trim()?.takeIf { it.isNotEmpty() } ?: "0000-00-00"
                Decorated(
                    conceptId = c.conceptId,
                    stage = effectiveStage,
                    isPracticed = c.isPracticed,
                    overdueKey = overdueKey,
                    tieBreak = shuffledIndices[idx]
                )
            }

            val dueComparator = compareBy<Decorated>({ it.stage }, { it.overdueKey }, { it.tieBreak })
            val freshComparator = compareBy<Decorated>({ it.stage }, { it.tieBreak })

            if (!applyUserStageSplit) {
                val due = decorated.filter { it.isPracticed }.sortedWith(dueComparator)
                val fresh = decorated.filter { !it.isPracticed }.sortedWith(freshComparator)
                return (due + fresh).take(maxCards).map { it.conceptId }
            }

            val priorityDue = decorated.filter { it.isPracticed && it.stage <= boundedUserStage }.sortedWith(dueComparator)
            val priorityFresh = decorated.filter { !it.isPracticed && it.stage <= boundedUserStage }.sortedWith(freshComparator)
            val higherDue = decorated.filter { it.isPracticed && it.stage > boundedUserStage }.sortedWith(dueComparator)
            val higherFresh = decorated.filter { !it.isPracticed && it.stage > boundedUserStage }.sortedWith(freshComparator)

            val selected = ArrayList<String>(minOf(maxCards, candidates.size))
            val usedIds = HashSet<String>(minOf(maxCards, candidates.size))

            fun takeFrom(list: List<Decorated>, count: Int) {
                var added = 0
                for (item in list) {
                    if (selected.size >= maxCards || added >= count) break
                    if (usedIds.add(item.conceptId)) {
                        selected.add(item.conceptId)
                        added++
                    }
                }
            }

            val hasHigher = higherDue.isNotEmpty()
            val normalizedHigherShare = higherShare.coerceIn(0.0, 1.0)
            val normalizedPriorityShare = priorityShare.coerceIn(0.0, 1.0)
            val shareSum = (normalizedPriorityShare + normalizedHigherShare).takeIf { it > 0.0 } ?: 1.0
            val effectiveHigherRatio = normalizedHigherShare / shareSum

            val targetHigher = if (hasHigher) {
                minOf(higherDue.size, maxOf(1, Math.round(maxCards * effectiveHigherRatio).toInt()))
            } else {
                0
            }
            val targetPriority = maxOf(0, maxCards - targetHigher)

            val minFresh = if (priorityFresh.isNotEmpty() && targetPriority > 0) {
                minOf(minFreshOnBacklog.coerceAtLeast(0), priorityFresh.size, targetPriority)
            } else {
                0
            }
            val dueAllowance = maxOf(0, targetPriority - minFresh)

            // 1. Priority bucket: due (stage asc, overdue first), then fresh (min guarantee + fill gap if due scarce)
            takeFrom(priorityDue, dueAllowance)
            if (minFresh > 0) {
                takeFrom(priorityFresh, minFresh)
            }
            takeFrom(priorityFresh, maxOf(0, targetPriority - selected.size))
            takeFrom(priorityDue, maxOf(0, targetPriority - selected.size))

            // 2. Higher bucket: already-practiced due concepts above userStage
            if (targetHigher > 0) {
                takeFrom(higherDue, targetHigher)
            }

            // 3. Never leave the user empty-handed: extra priority due -> priority fresh -> higher due -> consecutive next-stage fresh
            takeFrom(priorityDue, maxCards - selected.size)
            takeFrom(priorityFresh, maxCards - selected.size)
            takeFrom(higherDue, maxCards - selected.size)
            takeFrom(higherFresh, maxCards - selected.size)

            return selected
        }

        fun interleaveCandidateItems(
            candidates: List<InterleaveCandidate>,
            maxCards: Int,
            random: kotlin.random.Random = kotlin.random.Random.Default
        ): List<String> {
            if (candidates.isEmpty() || maxCards <= 0) return emptyList()
            val shuffled = candidates.shuffled(random)
            if (shuffled.size <= 1) return shuffled.take(maxCards).map { it.conceptId }

            val buckets = shuffled
                .groupBy { it.categoryKey }
                .mapValues { (_, items) -> ArrayDeque(items.shuffled(random)) }
                .toMutableMap()

            val result = ArrayList<InterleaveCandidate>(minOf(maxCards, shuffled.size))
            var lastCategoryKey: String? = null
            var lastEntryTypeKey: String? = null

            while (result.size < maxCards && buckets.isNotEmpty()) {
                val nonRepeatingKeys = buckets.keys.filter { it != lastCategoryKey && buckets[it]?.isNotEmpty() == true }
                val eligibleKeys = if (nonRepeatingKeys.isNotEmpty()) {
                    nonRepeatingKeys
                } else {
                    buckets.keys.filter { buckets[it]?.isNotEmpty() == true }
                }
                if (eligibleKeys.isEmpty()) break

                // Weighted random choice by bucket size so larger categories drain proportionally
                // without bunching up at the end while keeping category order random
                val totalWeight = eligibleKeys.sumOf { buckets[it]?.size ?: 0 }
                val chosenKey = if (totalWeight > 0) {
                    var pick = random.nextInt(totalWeight)
                    var selected = eligibleKeys.first()
                    for (key in eligibleKeys) {
                        val w = buckets[key]?.size ?: 0
                        if (pick < w) {
                            selected = key
                            break
                        }
                        pick -= w
                    }
                    selected
                } else {
                    eligibleKeys.random(random)
                }

                val queue = buckets[chosenKey] ?: break
                val diverseIdx = if (lastEntryTypeKey != null) {
                    queue.indexOfFirst { it.entryTypeKey != lastEntryTypeKey }
                } else {
                    -1
                }
                val item = if (diverseIdx >= 0) {
                    queue.removeAt(diverseIdx)
                } else {
                    queue.removeFirst()
                }

                result.add(item)
                lastCategoryKey = item.categoryKey
                lastEntryTypeKey = item.entryTypeKey

                if (queue.isEmpty()) {
                    buckets.remove(chosenKey)
                }
            }

            return result.map { it.conceptId }
        }
    }


    private data class LoadedSessionCards(
        val cards: List<ReviewCard>,
        val conceptsMap: Map<String, ConceptEntity>,
        val itemIdsByConceptId: Map<String, String>
    )

    private suspend fun loadSessionCardsInternal(sessionId: String, includeLearningGroups: Boolean = false): LoadedSessionCards = withContext(Dispatchers.IO) {
        val items = reviewSessionDao.getItemsForSession(sessionId)
        if (items.isEmpty()) {
            return@withContext LoadedSessionCards(emptyList(), emptyMap(), emptyMap())
        }

        val uniqueConceptIds = items.map { it.conceptId }.distinct()
        val conceptsMap = HashMap<String, ConceptEntity>(uniqueConceptIds.size)
        val contentsByConcept = HashMap<String, MutableList<ContentEntity>>(uniqueConceptIds.size)

        uniqueConceptIds.chunked(300).forEach { chunk ->
            conceptDao.getConceptsByIds(chunk).forEach { concept ->
                conceptsMap[concept.id] = concept
            }
            conceptDao.getContentsForConcepts(chunk).forEach { content ->
                contentsByConcept.getOrPut(content.conceptId) { mutableListOf() }.add(content)
            }
        }

        val learningMap = HashMap<Pair<String, CardDirection>, LearningStateEntity>(items.size)
        val difficultyMap = HashMap<Pair<String, CardDirection>, DifficultyStateEntity>(items.size)

        items.groupBy { it.direction }.forEach { (dir, dirItems) ->
            dirItems.map { it.conceptId }.distinct().chunked(300).forEach { chunk ->
                learningDao.getLearningStatesForConceptsByDirection(chunk, dir).forEach { ls ->
                    learningMap[ls.conceptId to dir] = ls
                }
                learningDao.getDifficultyStatesForConcepts(chunk, dir).forEach { ds ->
                    difficultyMap[ds.conceptId to dir] = ds
                }
            }
        }

        val focusedIds = try {
            database?.focusConceptDao()?.getFocusedConceptIds()?.toHashSet() ?: emptySet()
        } catch (_: Exception) {
            emptySet()
        }

        val rawRelations: List<ConceptRelationEntity> = try {
            database?.conceptRelationDao()?.let { relDao ->
                uniqueConceptIds.chunked(300).flatMap { relDao.getRelationsInvolvingConcepts(it) }
            } ?: emptyList()
        } catch (_: Exception) {
            emptyList()
        }

        val relatedConceptsMap = HashMap<String, ConceptEntity>(conceptsMap)
        val relatedContentsByConcept = HashMap<String, MutableList<ContentEntity>>(contentsByConcept)
        val groupsById = if (includeLearningGroups) uniqueConceptIds.associateWith(LearningGroups::forConcept) else emptyMap()
        val groupMemberIds = groupsById.values.flatten().flatMap { group -> group.members.map { it.conceptId } }
        val missingRelIds = (rawRelations.flatMap { listOf(it.sourceConceptId, it.targetConceptId) } + groupMemberIds)
            .distinct()
            .filter { it !in relatedConceptsMap }
        if (missingRelIds.isNotEmpty()) {
            missingRelIds.chunked(300).forEach { chunk ->
                conceptDao.getConceptsByIds(chunk).forEach { c ->
                    relatedConceptsMap[c.id] = c
                }
                conceptDao.getContentsForConcepts(chunk).forEach { content ->
                    relatedContentsByConcept.getOrPut(content.conceptId) { mutableListOf() }.add(content)
                }
            }
        }

        val sessionIdSet = uniqueConceptIds.toHashSet()
        val relationsByConcept = HashMap<String, MutableList<VocabularyRelationEntry>>()
        for (rel in rawRelations) {
            if (rel.sourceConceptId == rel.targetConceptId) continue
            val endpoints = buildList {
                if (rel.sourceConceptId in sessionIdSet) add(rel.sourceConceptId to false)
                if (rel.targetConceptId in sessionIdSet) add(rel.targetConceptId to true)
            }
            for ((ownerId, isIncoming) in endpoints) {
                val otherId = if (isIncoming) rel.sourceConceptId else rel.targetConceptId
                val otherConcept = relatedConceptsMap[otherId] ?: continue
                if (!otherConcept.active) continue
                val otherContents = relatedContentsByConcept[otherId].orEmpty()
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

                relationsByConcept.getOrPut(ownerId) { mutableListOf() }.add(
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

        val categoryNameMap = conceptDao.getAllCategories().associate { it.id to it.name }
        val cards = ArrayList<ReviewCard>(items.size)
        val itemIdsByConceptId = HashMap<String, String>(items.size)
        val orphanItemIds = mutableListOf<String>()
        val baseTargetLang = LanguageConstants.DEFAULT_TARGET_LANGUAGE

        val trDaoForCards = database?.translationDao()
        val faPromptIdsForBatch = if (trDaoForCards != null) {
            items.mapNotNull { item ->
                val concept = conceptsMap[item.conceptId]
                if (concept != null &&
                    item.direction == CardDirection.REVERSE &&
                    concept.languageCode.equals(baseTargetLang, ignoreCase = true)
                ) {
                    concept.id
                } else {
                    null
                }
            }.distinct()
        } else {
            emptyList()
        }
        val activeEsForFaByPromptId = if (trDaoForCards != null && faPromptIdsForBatch.isNotEmpty()) {
            faPromptIdsForBatch.chunked(900)
                .flatMap { chunk -> trDaoForCards.getActiveEsForFaBatch(chunk) }
                .groupBy { it.promptId }
        } else {
            emptyMap()
        }

        for (item in items) {
            val concept = conceptsMap[item.conceptId]
            if (concept == null) {
                orphanItemIds.add(item.id)
                continue
            }
            val contents = contentsByConcept[item.conceptId].orEmpty().filter { it.text.isNotBlank() }

            val isFaPromptCard = item.direction == CardDirection.REVERSE &&
                concept.languageCode.equals(baseTargetLang, ignoreCase = true)

            val prompt: String
            val answers: List<String>
            val cardNote: String?
            val targetNotesMap = LinkedHashMap<String, String>()

            if (isFaPromptCard) {
                val faPromptText = concept.fullText?.trim()?.takeIf { it.isNotEmpty() }
                    ?: contents.firstOrNull { it.languageCode == baseTargetLang }?.text?.trim()
                val linkedEs = activeEsForFaByPromptId[concept.id].orEmpty()
                val esAnswers = linkedEs.map { it.linkedText.trim() }
                    .filter { it.isNotEmpty() }
                    .distinct()
                if (faPromptText.isNullOrBlank() || esAnswers.isEmpty()) {
                    orphanItemIds.add(item.id)
                    continue
                }
                prompt = faPromptText
                answers = esAnswers
                for (tr in linkedEs) {
                    val key = tr.linkedText.trim()
                    val trNote = tr.note?.trim()?.takeIf { it.isNotEmpty() }
                    if (key.isNotEmpty() && trNote != null && !targetNotesMap.containsKey(key)) {
                        targetNotesMap[key] = trNote
                    }
                }
                cardNote = null
            } else {
                val sourceContents = contents.filter { it.languageCode != baseTargetLang }
                val targetContents = contents.filter { it.languageCode == baseTargetLang }

                val primarySource = sourceContents.firstOrNull()
                val targetTranslations = targetContents.map { it.text.trim() }
                    .filter { it.isNotEmpty() }
                    .distinct()
                if (primarySource == null || targetTranslations.isEmpty()) {
                    orphanItemIds.add(item.id)
                    continue
                }

                val sourceVariants = sourceContents.map { it.text.trim() }
                    .filter { it.isNotEmpty() }
                    .distinct()
                    .ifEmpty { listOf(primarySource.text.trim()) }

                prompt = if (item.direction == CardDirection.NORMAL) {
                    sourceVariants.joinToString(" / ")
                } else {
                    targetTranslations.joinToString("، ")
                }
                answers = if (item.direction == CardDirection.NORMAL) {
                    targetTranslations
                } else {
                    sourceVariants
                }
                val primaryNote = primarySource.note?.trim()?.takeIf { it.isNotEmpty() }
                if (item.direction == CardDirection.NORMAL) {
                    for (tc in targetContents) {
                        val key = tc.text.trim()
                        val tcNote = tc.note?.trim()?.takeIf { it.isNotEmpty() }
                        if (key.isNotEmpty() && tcNote != null && tcNote != primaryNote && !targetNotesMap.containsKey(key)) {
                            targetNotesMap[key] = tcNote
                        }
                    }
                    cardNote = primaryNote ?: if (targetNotesMap.isEmpty()) {
                        targetContents.firstOrNull { !it.note.isNullOrBlank() }?.note?.trim()
                    } else null
                } else {
                    cardNote = primaryNote ?: targetContents.firstOrNull { !it.note.isNullOrBlank() }?.note?.trim()
                }
            }

            val learning = learningMap[item.conceptId to item.direction]
            val stage = learning?.stage ?: Stage.DAILY
            val diffState = difficultyMap[item.conceptId to item.direction]
            val diff = diffState?.current ?: VocabularyDifficulty.EASY
            val category = concept.categoryId?.let { categoryNameMap[it] }

            val cardRelations = relationsByConcept[item.conceptId].orEmpty()
                .deduplicateByRelatedConcept()

            itemIdsByConceptId[item.conceptId] = item.id
            cards.add(
                ReviewCard(
                    conceptId = item.conceptId,
                    direction = item.direction,
                    sourceText = prompt,
                    targetTranslations = answers,
                    note = cardNote,
                    categoryName = category,
                    stage = stage,
                    difficulty = diff,
                    consecutiveCorrect = diffState?.consecutiveCorrect ?: 0,
                    consecutiveWrong = diffState?.consecutiveWrong ?: 0,
                    sm2Repetitions = learning?.sm2Repetitions ?: 0,
                    sm2EasinessFactor = learning?.sm2EasinessFactor ?: Sm2Algorithm.DEFAULT_EASINESS_FACTOR,
                    sm2IntervalDays = learning?.sm2IntervalDays ?: 0,
                    fsrsStability = learning?.fsrsStability ?: 0.0,
                    fsrsDifficulty = learning?.fsrsDifficulty ?: FsrsAlgorithm.DEFAULT_INITIAL_DIFFICULTY,
                    fsrsReps = learning?.fsrsReps ?: 0,
                    fsrsLapses = learning?.fsrsLapses ?: 0,
                    fsrsState = learning?.fsrsState ?: 0,
                    lastReviewedDay = learning?.lastReviewedDay,
                    isFocused = item.conceptId in focusedIds,
                    grammarRole = concept.grammarRole,
                    isNegative = concept.isNegative,
                    relations = cardRelations,
                    displayLinks = relationsByConcept[item.conceptId].orEmpty(),
                    targetTranslationNotes = targetNotesMap,
                    learningGroups = groupsById[item.conceptId].orEmpty().mapNotNull { group ->
                        val links = group.members.mapNotNull memberLink@{ member ->
                            val id = member.conceptId
                            if (id == item.conceptId || relatedConceptsMap[id]?.active != true) {
                                null
                            } else {
                                val contents = relatedContentsByConcept[id].orEmpty()
                                val es = contents.firstOrNull {
                                    it.languageCode == LanguageConstants.DEFAULT_SOURCE_LANGUAGE
                                }?.text ?: return@memberLink null
                                VocabularyRelationEntry(
                                    relatedSourceText = es,
                                    relationType = com.manidigit.yadin.domain.model.RelationType.RELATED_TO,
                                    sourceConceptId = item.conceptId,
                                    targetConceptId = id,
                                    relatedTranslationPreview = contents.firstOrNull {
                                        it.languageCode == LanguageConstants.DEFAULT_TARGET_LANGUAGE
                                    }?.text
                                )
                            }
                        }
                        if (links.isEmpty()) null else ReviewLearningGroup(group, links.map { it.relatedSourceText }, links)
                    }
                )
            )
        }

        if (orphanItemIds.isNotEmpty()) {
            orphanItemIds.chunked(300).forEach { chunk ->
                reviewSessionDao.deleteSessionItemsByIds(chunk)
            }
            val currentSession = reviewSessionDao.getSessionById(sessionId)
            if (currentSession != null) {
                reviewSessionDao.updateSession(
                    currentSession.copy(totalItems = cards.size)
                )
            }
        }

        LoadedSessionCards(
            cards = cards,
            conceptsMap = conceptsMap,
            itemIdsByConceptId = itemIdsByConceptId
        )
    }

    suspend fun fetchCardsForSession(sessionId: String): List<ReviewCard> {
        return loadSessionCardsInternal(sessionId, includeLearningGroups = true).cards
    }

    private fun sampleDistinctIndices(size: Int, count: Int, rng: kotlin.random.Random): List<Int> {
        if (size <= 0 || count <= 0) return emptyList()
        if (size <= count) return (0 until size).toList()
        val picked = HashSet<Int>(count * 2)
        val result = ArrayList<Int>(count)
        while (result.size < count) {
            val idx = rng.nextInt(size)
            if (picked.add(idx)) {
                result.add(idx)
            }
        }
        return result
    }

    suspend fun generateQuizQuestions(sessionId: String): List<QuizQuestion> = withContext(Dispatchers.Default) {
        val session = reviewSessionDao.getSessionById(sessionId)
        val quizLevel = session?.quizLevel ?: QuizLevel.NORMAL
        val loaded = loadSessionCardsInternal(sessionId)
        val cards = loaded.cards
        if (cards.isEmpty()) return@withContext emptyList()

        // Distractor candidate entries (ISS-45: Dynamic target language resolution)
        val targetDirection = session?.direction ?: CardDirection.NORMAL
        val targetLang = targetDirection.targetLanguage()
        val sessionConceptIds = cards.map { it.conceptId }.toHashSet()
        val poolRng = kotlin.random.Random.Default

        // Architecture v5 Step 5: consult reversible cutover config and TranslationDao when active
        val cutoverConfig = resolveV5CutoverConfig()
        val trDao = database?.translationDao()
        val bilingualActive = (cutoverConfig.mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL ||
            cutoverConfig.mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.SHADOW) &&
            trDao != null &&
            trDao.getActiveTranslationCount() > 0
        val bilingualBlockedIdsByCard = HashMap<String, Set<String>>()
        val bilingualBlockedSemanticsByCard = HashMap<String, List<QuizDistractorScorer.PrecomputedSemantic>>()
        if (bilingualActive && trDao != null) {
            val faPromptCardIds = sessionConceptIds.filter { cId ->
                loaded.conceptsMap[cId]?.languageCode.equals("fa", ignoreCase = true)
            }
            val esLinksByFaPromptId = if (faPromptCardIds.isNotEmpty()) {
                faPromptCardIds.chunked(900)
                    .flatMap { chunk -> trDao.getActiveEsForFaBatch(chunk) }
                    .groupBy { it.promptId }
            } else {
                emptyMap()
            }
            for (cId in sessionConceptIds) {
                val isFaPrompt = loaded.conceptsMap[cId]?.languageCode.equals("fa", ignoreCase = true)
                if (isFaPrompt) {
                    val esLinks = esLinksByFaPromptId[cId].orEmpty()
                    if (esLinks.isEmpty()) continue
                    val eqIds = HashSet<String>()
                    val eqTexts = HashSet<String>()
                    for (es in esLinks) {
                        eqIds.add(es.linkedConceptId)
                        if (es.linkedText.isNotBlank()) {
                            eqTexts.add(es.linkedText)
                        }
                    }
                    bilingualBlockedIdsByCard[cId] = eqIds
                    bilingualBlockedSemanticsByCard[cId] = eqTexts.map { QuizDistractorScorer.precomputeSemantic(it) }
                    continue
                }
                val faLinks = trDao.getActiveFaForEs(cId)
                if (faLinks.isEmpty()) continue
                if (targetDirection == CardDirection.REVERSE) {
                    val eqIds = HashSet<String>()
                    val eqTexts = HashSet<String>()
                    for (fa in faLinks) {
                        for (es in trDao.getActiveEsForFa(fa.linkedConceptId)) {
                            if (es.linkedConceptId != cId) {
                                eqIds.add(es.linkedConceptId)
                            }
                            if (es.linkedText.isNotBlank()) {
                                eqTexts.add(es.linkedText)
                            }
                        }
                    }
                    bilingualBlockedIdsByCard[cId] = eqIds
                    bilingualBlockedSemanticsByCard[cId] = eqTexts.map { QuizDistractorScorer.precomputeSemantic(it) }
                } else {
                    val eqIds = HashSet<String>()
                    val eqTexts = HashSet<String>()
                    for (fa in faLinks) {
                        eqIds.add(fa.linkedConceptId)
                        if (fa.linkedText.isNotBlank()) {
                            eqTexts.add(fa.linkedText)
                        }
                    }
                    bilingualBlockedIdsByCard[cId] = eqIds
                    bilingualBlockedSemanticsByCard[cId] = eqTexts.map { QuizDistractorScorer.precomputeSemantic(it) }
                }
            }
        }
        val enforceBilingualBlocks = bilingualActive &&
            cutoverConfig.mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL

        // Fast index-backed pool sampling without ORDER BY RANDOM() over 42,000+ contents rows
        val activeConceptMeta = conceptDao.getActiveConceptCategoryMeta()
        val allJoinedCategories = if (activeConceptMeta.isNotEmpty()) {
            conceptDao.getAllConceptCategories()
        } else {
            emptyList()
        }

        val sessionJoinedByConcept = HashMap<String, MutableSet<String>>(sessionConceptIds.size)
        val sessionCategorySet = HashSet<String>()
        loaded.conceptsMap.values.forEach { c ->
            c.categoryId?.let { sessionCategorySet.add(it) }
        }
        if (allJoinedCategories.isNotEmpty()) {
            for (join in allJoinedCategories) {
                if (join.conceptId in sessionConceptIds) {
                    sessionJoinedByConcept.getOrPut(join.conceptId) { mutableSetOf() }.add(join.categoryId)
                    sessionCategorySet.add(join.categoryId)
                }
            }
        } else {
            sessionConceptIds.chunked(300).flatMap { conceptDao.getCategoriesForConcepts(it) }.forEach { join ->
                sessionJoinedByConcept.getOrPut(join.conceptId) { mutableSetOf() }.add(join.id)
                sessionCategorySet.add(join.id)
            }
        }
        val sessionCategoryIds = sessionCategorySet.toList()

        val allContents: List<ContentEntity>
        val categoryMap = HashMap<String, String?>(1200)
        val multiCategoryMap = HashMap<String, MutableSet<String>>(1200)
        val entryTypeMap = HashMap<String, EntryType>(1200)
        val diffMap = HashMap<String, VocabularyDifficulty>(1200)

        if (activeConceptMeta.isNotEmpty()) {
            val allActiveIds = ArrayList<String>(activeConceptMeta.size)
            val bySessionCat = HashMap<String, MutableList<String>>(sessionCategorySet.size)
            for (meta in activeConceptMeta) {
                allActiveIds.add(meta.id)
                val primaryCat = meta.categoryId
                if (primaryCat != null && primaryCat in sessionCategorySet) {
                    bySessionCat.getOrPut(primaryCat) { mutableListOf() }.add(meta.id)
                }
            }
            for (join in allJoinedCategories) {
                if (join.categoryId in sessionCategorySet) {
                    bySessionCat.getOrPut(join.categoryId) { mutableListOf() }.add(join.conceptId)
                }
                multiCategoryMap.getOrPut(join.conceptId) { mutableSetOf() }.add(join.categoryId)
            }

            // Sample balanced same-category distractors across all session categories + global random coverage
            val sampledCatIds = LinkedHashSet<String>(550)
            if (bySessionCat.isNotEmpty()) {
                val perCategoryTarget = (520 / bySessionCat.size).coerceIn(18, 120)
                for (catList in bySessionCat.values) {
                    val picks = sampleDistinctIndices(catList.size, perCategoryTarget, poolRng)
                    for (idx in picks) {
                        sampledCatIds.add(catList[idx])
                        if (sampledCatIds.size >= 560) break
                    }
                    if (sampledCatIds.size >= 560) break
                }
            }

            val sampledRandomIds = LinkedHashSet<String>(560)
            for (idx in sampleDistinctIndices(allActiveIds.size, 550, poolRng)) {
                sampledRandomIds.add(allActiveIds[idx])
            }

            val candidateConceptIds = (sessionConceptIds + sampledCatIds + sampledRandomIds).distinct()
            allContents = candidateConceptIds.chunked(300)
                .flatMap { chunk -> conceptDao.getContentsForConceptsByLanguage(chunk, targetLang) }
                .filter { it.text.isNotBlank() }
        } else {
            // Fallback path for minimal DAO mocks without active meta
            val categoryCandidateContents = if (sessionCategoryIds.isNotEmpty()) {
                conceptDao.getContentsByCategories(targetLang, sessionCategoryIds, limit = 600)
            } else {
                emptyList()
            }
            val randomCandidateContents = conceptDao.getRandomContents(targetLang, 800)
            val candidateConceptIds = (
                sessionConceptIds +
                    categoryCandidateContents.map { it.conceptId } +
                    randomCandidateContents.map { it.conceptId }
                ).distinct()
            allContents = candidateConceptIds.chunked(300)
                .flatMap { chunk -> conceptDao.getContentsForConcepts(chunk) }
                .filter { it.languageCode == targetLang && it.text.isNotBlank() }
        }

        // Reuse session card metadata already loaded in loadSessionCardsInternal
        for (card in cards) {
            diffMap[card.conceptId] = card.difficulty
            val sessionConcept = loaded.conceptsMap[card.conceptId]
            if (sessionConcept != null) {
                categoryMap[sessionConcept.id] = sessionConcept.categoryId
                entryTypeMap[sessionConcept.id] = sessionConcept.entryType
                val catSet = multiCategoryMap.getOrPut(sessionConcept.id) { mutableSetOf() }
                sessionConcept.categoryId?.let { catSet.add(it) }
            }
            sessionJoinedByConcept[card.conceptId]?.forEach { joinedCatId ->
                multiCategoryMap.getOrPut(card.conceptId) { mutableSetOf() }.add(joinedCatId)
                if (categoryMap[card.conceptId] == null) {
                    categoryMap[card.conceptId] = joinedCatId
                }
            }
        }

        val distractorOnlyIds = allContents.asSequence()
            .map { it.conceptId }
            .filter { it !in sessionConceptIds }
            .distinct()
            .toList()

        distractorOnlyIds.chunked(300).forEach { cIds ->
            conceptDao.getConceptsByIds(cIds).forEach { c ->
                categoryMap[c.id] = c.categoryId
                entryTypeMap[c.id] = c.entryType
                val catSet = multiCategoryMap.getOrPut(c.id) { mutableSetOf() }
                c.categoryId?.let { primaryCat -> catSet.add(primaryCat) }
            }
            if (allJoinedCategories.isEmpty()) {
                conceptDao.getCategoriesForConcepts(cIds).forEach { join ->
                    multiCategoryMap.getOrPut(join.conceptId) { mutableSetOf() }.add(join.id)
                    if (categoryMap[join.conceptId] == null) {
                        categoryMap[join.conceptId] = join.id
                    }
                }
            } else {
                cIds.forEach { cid ->
                    if (categoryMap[cid] == null) {
                        categoryMap[cid] = multiCategoryMap[cid]?.firstOrNull()
                    }
                }
            }
            learningDao.getDifficultyStatesForConcepts(cIds, targetDirection).forEach { ds ->
                diffMap[ds.conceptId] = ds.current
            }
        }

        data class DistractorPoolItem(
            val conceptId: String,
            val text: String,
            val categoryId: String?,
            val categoryIds: Set<String>,
            val entryType: EntryType,
            val difficulty: VocabularyDifficulty,
            val semantic: QuizDistractorScorer.PrecomputedSemantic
        )

        // Precompute semantics ONCE for all unique concept translation entries in pool,
        // prioritizing candidates from session categories before deduplicating by compact key
        val pool = allContents.groupBy { it.conceptId }.mapNotNull { (cId, contentsList) ->
            val combinedText = contentsList.map { it.text.trim() }.filter { it.isNotEmpty() }.distinct().joinToString("، ")
            if (combinedText.isBlank()) null else {
                val semantic = QuizDistractorScorer.precomputeSemantic(combinedText)
                val catSet = multiCategoryMap[cId] ?: emptySet()
                DistractorPoolItem(
                    conceptId = cId,
                    text = combinedText,
                    categoryId = categoryMap[cId],
                    categoryIds = catSet,
                    entryType = entryTypeMap[cId] ?: EntryType.WORD,
                    difficulty = diffMap[cId] ?: VocabularyDifficulty.EASY,
                    semantic = semantic
                )
            }
        }
            .sortedByDescending { it.categoryIds.any { cat -> cat in sessionCategorySet } }
            .distinctBy { it.semantic.compact }

        // Shuffle and bucket pool ONCE before the 100-card loop (eliminates 400+ list shuffles & full-pool filters)
        val shuffledPool = pool.shuffled(poolRng)
        val poolByCategory = HashMap<String, MutableList<DistractorPoolItem>>()
        val poolByEntryType = HashMap<EntryType, MutableList<DistractorPoolItem>>()
        for (item in shuffledPool) {
            for (catId in item.categoryIds) {
                poolByCategory.getOrPut(catId) { mutableListOf() }.add(item)
            }
            poolByEntryType.getOrPut(item.entryType) { mutableListOf() }.add(item)
        }

        val questions = ArrayList<QuizQuestion>(cards.size)
        val usedDistractorCounts = HashMap<String, Int>(cards.size * 3)
        val skippedItemIds = mutableListOf<String>()

        for (card in cards) {
            val distinctTranslations = card.targetTranslations.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
            val isFaPromptReverse = targetDirection == CardDirection.REVERSE &&
                loaded.conceptsMap[card.conceptId]?.languageCode.equals("fa", ignoreCase = true)
            val correctAnswer = if (isFaPromptReverse) {
                distinctTranslations.firstOrNull().orEmpty()
            } else {
                distinctTranslations.joinToString("، ")
            }
            val correctSemantic = QuizDistractorScorer.precomputeSemantic(correctAnswer)
            val partStrings = (distinctTranslations + QuizDistractorScorer.extractSegments(correctAnswer)).distinct()
            val partsSemantics = partStrings.map { seg ->
                if (seg == correctAnswer) correctSemantic else QuizDistractorScorer.precomputeSemantic(seg)
            }

            val cardCategories = multiCategoryMap[card.conceptId] ?: setOfNotNull(categoryMap[card.conceptId])
            val cardEntryType = entryTypeMap[card.conceptId] ?: EntryType.WORD
            val cardPrimaryCategory = categoryMap[card.conceptId]

            val bilingualBlockedIds = if (enforceBilingualBlocks) bilingualBlockedIdsByCard[card.conceptId].orEmpty() else emptySet()
            val bilingualBlockedSems = if (enforceBilingualBlocks) bilingualBlockedSemanticsByCard[card.conceptId].orEmpty() else emptyList()

            fun isCollidingWithCard(item: DistractorPoolItem): Boolean {
                if (item.conceptId == card.conceptId) return true
                if (item.conceptId in bilingualBlockedIds) return true
                if (QuizDistractorScorer.arePrecomputedColliding(item.semantic, correctSemantic)) return true
                for (part in partsSemantics) {
                    if (QuizDistractorScorer.arePrecomputedColliding(item.semantic, part)) return true
                }
                for (eqSem in bilingualBlockedSems) {
                    if (QuizDistractorScorer.arePrecomputedColliding(item.semantic, eqSem)) return true
                }
                return false
            }

            fun sharesCardCategory(item: DistractorPoolItem): Boolean {
                if (cardCategories.isEmpty()) return false
                for (cat in item.categoryIds) {
                    if (cat in cardCategories) return true
                }
                return false
            }

            val candidatesToScore = ArrayList<DistractorPoolItem>(240)
            val seenCandidateIds = HashSet<String>(320)

            fun collectFromList(
                source: List<DistractorPoolItem>,
                quota: Int,
                predicate: (DistractorPoolItem) -> Boolean
            ) {
                if (source.isEmpty() || quota <= 0 || candidatesToScore.size >= 240) return
                var added = 0
                val n = source.size
                val startOffset = poolRng.nextInt(n)
                for (k in 0 until n) {
                    val item = source[(startOffset + k) % n]
                    if (item.conceptId in seenCandidateIds) continue
                    if (!predicate(item)) continue
                    if (isCollidingWithCard(item)) continue
                    seenCandidateIds.add(item.conceptId)
                    candidatesToScore.add(item)
                    added++
                    if (added >= quota || candidatesToScore.size >= 240) break
                }
            }

            // Prioritize same-category & same-entryType candidates using O(1) bucket lookups with rotating offset
            if (cardCategories.isNotEmpty()) {
                val categoryBucket = if (cardCategories.size == 1) {
                    poolByCategory[cardCategories.first()].orEmpty()
                } else {
                    cardCategories.flatMap { poolByCategory[it].orEmpty() }
                }
                collectFromList(categoryBucket, 100) { it.entryType == cardEntryType }
                collectFromList(categoryBucket, 40) { true }
            }
            collectFromList(poolByEntryType[cardEntryType].orEmpty(), 60) { true }
            collectFromList(shuffledPool, 240 - candidatesToScore.size) { item ->
                cardCategories.isEmpty() || !sharesCardCategory(item)
            }
            if (candidatesToScore.size < 240) {
                collectFromList(shuffledPool, 240 - candidatesToScore.size) { true }
            }

            data class ScoredCandidate(
                val poolItem: DistractorPoolItem,
                val confusabilityScore: Double
            )

            val scoredCandidates = candidatesToScore.map { cand ->
                val sharesCategory = sharesCardCategory(cand)
                val confusability = QuizDistractorScorer.calculateConfusability(
                    correctSemantic = correctSemantic,
                    candidateSemantic = cand.semantic,
                    correctCategory = cardPrimaryCategory,
                    candidateCategory = cand.categoryId,
                    correctDifficulty = card.difficulty,
                    candidateDifficulty = cand.difficulty,
                    correctEntryType = cardEntryType,
                    candidateEntryType = cand.entryType,
                    sameCategoryOverride = sharesCategory
                )
                ScoredCandidate(cand, confusability)
            }

            val sortedCandidates = QuizDistractorScorer.rankCandidatesByLevel(
                quizLevel = quizLevel,
                candidates = scoredCandidates,
                scoreSelector = { it.confusabilityScore },
                repeatPenaltySelector = { (usedDistractorCounts[it.poolItem.conceptId] ?: 0) * 0.18 }
            )

            val chosenDistractors = ArrayList<DistractorPoolItem>(3)
            for (cand in sortedCandidates) {
                if (chosenDistractors.size >= 3) break
                val collidesWithChosen = chosenDistractors.any { chosen ->
                    QuizDistractorScorer.arePrecomputedColliding(cand.poolItem.semantic, chosen.semantic)
                }
                if (!collidesWithChosen) {
                    chosenDistractors.add(cand.poolItem)
                }
            }

            // Lazy fallback scan on shuffledPool only if scored subset yielded fewer than 3 distractors
            if (chosenDistractors.size < 3) {
                for (cand in shuffledPool) {
                    if (chosenDistractors.size >= 3) break
                    if (cand.conceptId in seenCandidateIds && chosenDistractors.any { it.conceptId == cand.conceptId }) continue
                    if (isCollidingWithCard(cand)) continue
                    val collidesWithChosen = chosenDistractors.any { chosen ->
                        QuizDistractorScorer.arePrecomputedColliding(cand.semantic, chosen.semantic)
                    }
                    if (!collidesWithChosen) {
                        chosenDistractors.add(cand)
                    }
                }
            }

            // Fallback 1: Relax collision check among chosen distractors if candidate does not collide with correct answer
            if (chosenDistractors.size < 3) {
                for (cand in shuffledPool) {
                    if (chosenDistractors.size >= 3) break
                    if (isCollidingWithCard(cand)) continue
                    val candNorm = cand.semantic.normalized
                    val candCompact = cand.semantic.compact
                    val matchesCorrect = candNorm == correctSemantic.normalized ||
                        (candCompact.isNotEmpty() && candCompact == correctSemantic.compact)
                    val matchesChosen = chosenDistractors.any {
                        it.semantic.normalized == candNorm ||
                            (candCompact.isNotEmpty() && it.semantic.compact == candCompact)
                    }
                    if (!matchesCorrect && !matchesChosen) {
                        chosenDistractors.add(cand)
                    }
                }
            }

            // If after checking pool we have fewer than 3 distractors,
            // according to Spec 6.6 step 5 and Decision D0.2, random filling is prohibited:
            // this question strictly falls back to flashcard and is omitted from 4-option quiz questions.
            if (chosenDistractors.size < 3) {
                loaded.itemIdsByConceptId[card.conceptId]?.let { skippedItemIds.add(it) }
                continue
            }

            chosenDistractors.forEach { d ->
                usedDistractorCounts[d.conceptId] = (usedDistractorCounts[d.conceptId] ?: 0) + 1
            }

            val chosenOptions = chosenDistractors.map { QuizOption(it.text, it.conceptId) }
            val optionsList = (chosenOptions + QuizOption(correctAnswer, card.conceptId)).shuffled(poolRng)
            val distinctNormOptions = optionsList.map { it.text.trim().lowercase() }.distinct()

            // Spec 6.6 step 8 final validation: exactly 4 pairwise-distinct options
            if (optionsList.size != 4 || distinctNormOptions.size != 4) {
                loaded.itemIdsByConceptId[card.conceptId]?.let { skippedItemIds.add(it) }
                continue
            }

            val correctIdx = optionsList.indexOfFirst { it.conceptId == card.conceptId }
                .takeIf { it >= 0 }
                ?: optionsList.indexOfFirst { it.text == correctAnswer }.coerceAtLeast(0)

            questions.add(
                QuizQuestion(
                    conceptId = card.conceptId,
                    direction = card.direction,
                    promptText = card.sourceText,
                    correctAnswer = correctAnswer,
                    options = optionsList,
                    correctIndex = correctIdx,
                    note = card.note,
                    categoryName = card.categoryName,
                    stage = card.stage,
                    difficulty = card.difficulty,
                    consecutiveCorrect = card.consecutiveCorrect,
                    consecutiveWrong = card.consecutiveWrong,
                    isFocused = card.isFocused,
                    grammarRole = card.grammarRole,
                    isNegative = card.isNegative
                )
            )
        }

        if (questions.isEmpty()) {
            // If all questions lacked distractors and session falls back to flashcards, restore items to PENDING
            reviewSessionDao.updateSessionItemsStateWhere(
                sessionId = sessionId,
                currentState = SessionItemState.SKIPPED,
                newState = SessionItemState.PENDING
            )
        } else {
            if (skippedItemIds.isNotEmpty()) {
                skippedItemIds.chunked(300).forEach { chunk ->
                    reviewSessionDao.updateItemsState(chunk, SessionItemState.SKIPPED)
                }
            }
            if (questions.size != cards.size) {
                val currentSession = reviewSessionDao.getSessionById(sessionId)
                if (currentSession != null) {
                    reviewSessionDao.updateSession(
                        currentSession.copy(totalItems = questions.size)
                    )
                }
            }
        }

        questions
    }

    suspend fun submitAnswer(
        sessionId: String,
        conceptId: String,
        direction: CardDirection,
        isCorrect: Boolean,
        mode: ReviewMode,
        selectedIndex: Int? = null,
        correctIndex: Int? = null,
        optionsJson: String? = null,
        difficultyThreshold: Int = 3,
        reviewAttemptId: String = UUID.randomUUID().toString(),
        sm2Quality: Sm2Quality? = null,
        algorithm: SpacedRepetitionAlgorithm = SpacedRepetitionAlgorithm.YADIN,
        fsrsDesiredRetention: Double = FsrsAlgorithm.DEFAULT_DESIRED_RETENTION,
        quotaDay: String? = null,
        entitlementTier: String? = null
    ): SubmitResult {
        val sessionCheck = reviewSessionDao.getSessionById(sessionId)
        val persistedThreshold = settingsDao?.getSetting("difficultyThreshold")?.toIntOrNull()
        val effectiveThreshold = (persistedThreshold ?: difficultyThreshold).coerceIn(1, 5)

        val today = ClockAndDayMath.todayDayString()
        val now = System.currentTimeMillis()
        val useFsrs = algorithm == SpacedRepetitionAlgorithm.FSRS ||
            sessionCheck?.reviewType == ReviewType.FSRS
        val useSm2 = !useFsrs && (
            algorithm == SpacedRepetitionAlgorithm.SM2 ||
                sessionCheck?.reviewType == ReviewType.SM2 ||
                sm2Quality != null
            )

        val submitResult = runInTransaction {
            // Atomic idempotency guard inside transaction: If this exact attempt was already recorded, return latest state with counters
            val existingAttempt = reviewSessionDao.getHistoryByAttemptId(reviewAttemptId)
            if (existingAttempt != null) {
                val curLearning = learningDao.getLearningState(conceptId, direction)
                val curDiff = learningDao.getDifficultyState(conceptId, direction)
                return@runInTransaction SubmitResult(
                    newStage = curLearning?.stage ?: Stage.DAILY,
                    nextReviewDay = curLearning?.nextReviewDay,
                    newDifficulty = curDiff?.current ?: VocabularyDifficulty.EASY,
                    isCorrect = existingAttempt.isCorrect,
                    consecutiveCorrect = curDiff?.consecutiveCorrect ?: 0,
                    consecutiveWrong = curDiff?.consecutiveWrong ?: 0,
                    lastReviewedDay = curLearning?.lastReviewedDay,
                    sm2Repetitions = curLearning?.sm2Repetitions ?: 0,
                    sm2EasinessFactor = curLearning?.sm2EasinessFactor ?: Sm2Algorithm.DEFAULT_EASINESS_FACTOR,
                    sm2IntervalDays = curLearning?.sm2IntervalDays ?: 0,
                    fsrsStability = curLearning?.fsrsStability ?: 0.0,
                    fsrsDifficulty = curLearning?.fsrsDifficulty ?: FsrsAlgorithm.DEFAULT_INITIAL_DIFFICULTY,
                    fsrsReps = curLearning?.fsrsReps ?: 0,
                    fsrsLapses = curLearning?.fsrsLapses ?: 0,
                    fsrsState = curLearning?.fsrsState ?: 0
                )
            }

            val currentLearning = learningDao.getLearningState(conceptId, direction)
            val currentStage = currentLearning?.stage ?: Stage.DAILY

            val finalStage: Stage
            val finalNextReviewDay: String?
            val finalLastReviewedDay: String
            var finalSm2Reps: Int = currentLearning?.sm2Repetitions ?: 0
            var finalSm2Ef: Double = currentLearning?.sm2EasinessFactor ?: Sm2Algorithm.DEFAULT_EASINESS_FACTOR
            var finalSm2Interval: Int = currentLearning?.sm2IntervalDays ?: 0
            var finalFsrsStability: Double = currentLearning?.fsrsStability ?: 0.0
            var finalFsrsDifficulty: Double = currentLearning?.fsrsDifficulty ?: FsrsAlgorithm.DEFAULT_INITIAL_DIFFICULTY
            var finalFsrsReps: Int = currentLearning?.fsrsReps ?: 0
            var finalFsrsLapses: Int = currentLearning?.fsrsLapses ?: 0
            var finalFsrsState: Int = currentLearning?.fsrsState ?: 0

            if (useFsrs) {
                val curFsrs = FsrsAlgorithm.resolveEffectiveState(
                    state = FsrsState(
                        stability = finalFsrsStability,
                        difficulty = finalFsrsDifficulty,
                        reps = finalFsrsReps,
                        lapses = finalFsrsLapses,
                        state = finalFsrsState
                    ),
                    stage = currentStage,
                    lastReviewedDay = currentLearning?.lastReviewedDay,
                    sm2IntervalDays = finalSm2Interval,
                    sm2Repetitions = finalSm2Reps
                )
                val effectiveRating = sm2Quality?.let { FsrsRating.fromSm2Quality(it) }
                    ?: FsrsRating.fromBoolean(isCorrect)
                val fsrsRes = FsrsAlgorithm.calculateNextReview(
                    currentState = curFsrs,
                    rating = effectiveRating,
                    lastReviewedDay = currentLearning?.lastReviewedDay,
                    todayDayString = today,
                    desiredRetention = fsrsDesiredRetention
                )
                finalStage = fsrsRes.mappedStage
                finalNextReviewDay = fsrsRes.nextReviewDay
                finalLastReviewedDay = fsrsRes.lastReviewedDay
                finalFsrsStability = fsrsRes.nextState.stability
                finalFsrsDifficulty = fsrsRes.nextState.difficulty
                finalFsrsReps = fsrsRes.nextState.reps
                finalFsrsLapses = fsrsRes.nextState.lapses
                finalFsrsState = fsrsRes.nextState.state
            } else if (useSm2) {
                val curSm2 = Sm2Algorithm.resolveEffectiveState(
                    state = Sm2State(
                        repetitions = finalSm2Reps,
                        easinessFactor = finalSm2Ef,
                        intervalDays = finalSm2Interval
                    ),
                    stage = currentStage,
                    lastReviewedDay = currentLearning?.lastReviewedDay,
                    fsrsStability = finalFsrsStability
                )
                val effectiveQuality = sm2Quality ?: Sm2Quality.fromBoolean(isCorrect)
                val sm2Res = Sm2Algorithm.calculateNextReview(
                    currentState = curSm2,
                    quality = effectiveQuality,
                    todayDayString = today
                )
                finalStage = sm2Res.mappedStage
                finalNextReviewDay = sm2Res.nextReviewDay
                finalLastReviewedDay = sm2Res.lastReviewedDay
                finalSm2Reps = sm2Res.nextState.repetitions
                finalSm2Ef = sm2Res.nextState.easinessFactor
                finalSm2Interval = sm2Res.nextState.intervalDays
            } else {
                val transition = LearningTransition.calculateNextStage(
                    currentStage = currentStage,
                    isCorrect = isCorrect,
                    todayDayString = today
                )
                finalStage = transition.newStage
                finalNextReviewDay = transition.nextReviewDay
                finalLastReviewedDay = today
            }

            val updatedLearning = (currentLearning ?: com.manidigit.yadin.data.local.entity.LearningStateEntity(
                id = UUID.randomUUID().toString(),
                conceptId = conceptId,
                direction = direction
            )).copy(
                stage = finalStage,
                nextReviewDay = finalNextReviewDay,
                lastReviewedDay = finalLastReviewedDay,
                updatedAt = now,
                sm2Repetitions = finalSm2Reps,
                sm2EasinessFactor = finalSm2Ef,
                sm2IntervalDays = finalSm2Interval,
                fsrsStability = finalFsrsStability,
                fsrsDifficulty = finalFsrsDifficulty,
                fsrsReps = finalFsrsReps,
                fsrsLapses = finalFsrsLapses,
                fsrsState = finalFsrsState
            )
            learningDao.insertLearningState(updatedLearning)
            syncOutboxRecorder?.recordLearningState(updatedLearning)

            val currentDiff = learningDao.getDifficultyState(conceptId, direction)
            val curDifficultyEnum = currentDiff?.current ?: VocabularyDifficulty.EASY
            val consecutiveCorrect = currentDiff?.consecutiveCorrect ?: 0
            val consecutiveWrong = currentDiff?.consecutiveWrong ?: 0
            val hasReachedVeryHard = currentDiff?.hasReachedVeryHard ?: false

            val diffResult = if (sm2Quality == Sm2Quality.HARD) {
                DifficultyCalculator.updateDifficultyForHardRating(
                    current = curDifficultyEnum,
                    consecutiveCorrect = consecutiveCorrect,
                    consecutiveWrong = consecutiveWrong,
                    hasReachedVeryHard = hasReachedVeryHard,
                    threshold = effectiveThreshold
                )
            } else {
                val isCorrectForDifficulty = when (sm2Quality) {
                    Sm2Quality.AGAIN -> false
                    Sm2Quality.GOOD, Sm2Quality.EASY -> true
                    else -> isCorrect
                }
                DifficultyCalculator.updateDifficulty(
                    current = curDifficultyEnum,
                    consecutiveCorrect = consecutiveCorrect,
                    consecutiveWrong = consecutiveWrong,
                    hasReachedVeryHard = hasReachedVeryHard,
                    isCorrect = isCorrectForDifficulty,
                    threshold = effectiveThreshold
                )
            }

            val updatedDiff = (currentDiff ?: com.manidigit.yadin.data.local.entity.DifficultyStateEntity(
                id = UUID.randomUUID().toString(),
                conceptId = conceptId,
                direction = direction
            )).copy(
                current = diffResult.newDifficulty,
                consecutiveCorrect = diffResult.consecutiveCorrect,
                consecutiveWrong = diffResult.consecutiveWrong,
                hasReachedVeryHard = diffResult.hasReachedVeryHard,
                updatedAt = now
            )
            learningDao.insertDifficultyState(updatedDiff)
            syncOutboxRecorder?.recordDifficultyState(updatedDiff)

            // Architecture v5 Step 3: lazy dual-write merged user_card_state (no pre-seeded rows for untouched cards).
            database?.userCardStateDao()?.let { ucsDao ->
                val existingUcs = ucsDao.getState(conceptId, direction)
                val mergedUcs = (existingUcs ?: com.manidigit.yadin.data.local.entity.UserCardStateEntity(
                    id = updatedLearning.id,
                    conceptId = conceptId,
                    direction = direction,
                    targetLanguage = if (direction == CardDirection.REVERSE) "es" else "fa",
                    createdAt = now,
                    updatedAt = now,
                    rev = 0L
                )).copy(
                    stage = updatedLearning.stage,
                    nextReviewDay = updatedLearning.nextReviewDay,
                    lastReviewedDay = updatedLearning.lastReviewedDay,
                    sm2Repetitions = updatedLearning.sm2Repetitions,
                    sm2EasinessFactor = updatedLearning.sm2EasinessFactor,
                    sm2IntervalDays = updatedLearning.sm2IntervalDays,
                    fsrsStability = updatedLearning.fsrsStability,
                    fsrsDifficulty = updatedLearning.fsrsDifficulty,
                    fsrsReps = updatedLearning.fsrsReps,
                    fsrsLapses = updatedLearning.fsrsLapses,
                    fsrsState = updatedLearning.fsrsState,
                    difficulty = updatedDiff.current,
                    difficultyConsecutiveCorrect = updatedDiff.consecutiveCorrect,
                    difficultyConsecutiveWrong = updatedDiff.consecutiveWrong,
                    hasReachedVeryHard = updatedDiff.hasReachedVeryHard,
                    totalReviews = (existingUcs?.totalReviews ?: 0) + 1,
                    totalCorrect = (existingUcs?.totalCorrect ?: 0) + if (isCorrect) 1 else 0,
                    lapses = (existingUcs?.lapses ?: 0) + if (isCorrect) 0 else 1,
                    lastAttemptAt = now,
                    rev = (existingUcs?.rev ?: 0L) + 1L,
                    clientUpdatedAt = now,
                    updatedAt = now,
                    deletedAt = null
                )
                ucsDao.upsert(mergedUcs)
                val cutoverForSync = resolveV5CutoverConfig()
                if (cutoverForSync.mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL &&
                    cutoverForSync.lazyCardStateReads
                ) {
                    syncOutboxRecorder?.recordUserCardState(mergedUcs)
                }
            }

            // Record history
            val session = reviewSessionDao.getSessionById(sessionId)
            val historyItem = ReviewHistoryEntity(
                id = UUID.randomUUID().toString(),
                sessionId = sessionId,
                reviewAttemptId = reviewAttemptId,
                conceptId = conceptId,
                direction = direction,
                reviewedAt = now,
                reviewedDay = today,
                isCorrect = isCorrect,
                reviewType = session?.reviewType ?: ReviewType.DAILY,
                mode = mode,
                stageBefore = currentStage,
                quizLevel = session?.quizLevel,
                optionsJson = optionsJson,
                selectedIndex = selectedIndex,
                correctIndex = correctIndex,
                quotaDay = quotaDay,
                entitlementTier = entitlementTier
            )
            reviewSessionDao.insertHistoryItem(historyItem)
            syncOutboxRecorder?.recordReviewHistory(historyItem)

            // Update item state for this concept in the session
            val matchedItem = reviewSessionDao.getItemForSessionAndConcept(sessionId, conceptId)
            if (matchedItem != null) {
                reviewSessionDao.updateItemState(matchedItem.id, SessionItemState.ANSWERED)
            }

            // Fresh read of session inside transaction to avoid race condition and preserve status
            val currentDbSession = reviewSessionDao.getSessionById(sessionId)
            if (currentDbSession != null) {
                val sessionItems = reviewSessionDao.getItemsForSession(sessionId)
                val answeredCount = sessionItems.count { it.state == SessionItemState.ANSWERED }
                val updatedSession = currentDbSession.copy(
                    currentPosition = answeredCount.coerceAtMost(currentDbSession.totalItems),
                    status = if (currentDbSession.status == SessionStatus.COMPLETED) SessionStatus.COMPLETED else currentDbSession.status
                )
                reviewSessionDao.updateSession(updatedSession)
                syncOutboxRecorder?.recordReviewSession(updatedSession)
            }

            SubmitResult(
                newStage = finalStage,
                nextReviewDay = finalNextReviewDay,
                newDifficulty = diffResult.newDifficulty,
                isCorrect = isCorrect,
                consecutiveCorrect = diffResult.consecutiveCorrect,
                consecutiveWrong = diffResult.consecutiveWrong,
                lastReviewedDay = finalLastReviewedDay,
                sm2Repetitions = finalSm2Reps,
                sm2EasinessFactor = finalSm2Ef,
                sm2IntervalDays = finalSm2Interval,
                fsrsStability = finalFsrsStability,
                fsrsDifficulty = finalFsrsDifficulty,
                fsrsReps = finalFsrsReps,
                fsrsLapses = finalFsrsLapses,
                fsrsState = finalFsrsState
            )
        }

        // Check achievements outside transaction
        checkAchievements(sessionId)

        return submitResult
    }

    suspend fun checkAchievements(sessionId: String = "") {
        val defaultAchievements = AchievementId.values().map {
            com.manidigit.yadin.data.local.entity.AchievementEntity(id = it.name, unlockedAt = null, progress = 0)
        }
        achievementDao.insertAchievements(defaultAchievements)
        val existingMap = achievementDao.getAllAchievements().associateBy { it.id }

        val today = ClockAndDayMath.todayDayString()
        val distinctDays = reviewSessionDao.getDistinctReviewedDays()
        val streak = ClockAndDayMath.calculateStreakDays(distinctDays, today)
        val practicedCount = learningDao.getTotalPracticedWordsCount()
        val learnedCount = learningDao.getTotalLearnedWordsCount()
        val hardMastered = learningDao.getMasteredHardWordsCount()
        val perfectQuizCount = reviewSessionDao.getPerfectQuizSessionsCount(minQuestions = 5)

        suspend fun syncTierGroup(tiers: List<AchievementId>, currentValue: Int) {
            for (ach in tiers) {
                val target = ach.threshold
                val clampedProgress = currentValue.coerceAtMost(target)
                val existing = existingMap[ach.name]
                var changed = false
                if (currentValue >= target) {
                    if (existing?.unlockedAt == null) {
                        achievementDao.unlock(ach.name)
                        changed = true
                    }
                }
                if (existing == null || existing.progress != clampedProgress) {
                    achievementDao.updateProgress(ach.name, clampedProgress)
                    changed = true
                }
                if (changed && syncOutboxRecorder != null) {
                    achievementDao.getAchievement(ach.name)?.let { fresh ->
                        syncOutboxRecorder.recordAchievement(fresh)
                    }
                }
            }
        }

        // ۱. رگبار و مداومت (STREAK: 7, 30, 100, 365 days)
        syncTierGroup(
            listOf(
                AchievementId.STREAK_3_DAYS,
                AchievementId.STREAK_7_DAYS,
                AchievementId.STREAK_30_DAYS,
                AchievementId.STREAK_100_DAYS
            ),
            streak
        )

        // ۲. دایره کلمات (VOCABULARY: 250, 1500, 5000, 10000 words practiced)
        syncTierGroup(
            listOf(
                AchievementId.FIRST_TEN_WORDS,
                AchievementId.VOCABULARY_BUILDER,
                AchievementId.VOCABULARY_MASTER,
                AchievementId.VOCABULARY_LEGEND
            ),
            practicedCount
        )

        // ۳. تثبیت لایتنر و حافظه دائمی (RETENTION: 250, 1500, 5000, 10000 words in LEARNED)
        syncTierGroup(
            listOf(
                AchievementId.LONG_TERM_MEMORY,
                AchievementId.RETENTION_SILVER,
                AchievementId.RETENTION_GOLD,
                AchievementId.RETENTION_PLATINUM
            ),
            learnedCount
        )

        // ۴. کلمات سخت (HARD_WORDS: 10, 50, 150, 500 words mastered)
        syncTierGroup(
            listOf(
                AchievementId.HARD_MASTER,
                AchievementId.HARD_SILVER,
                AchievementId.HARD_GOLD,
                AchievementId.HARD_PLATINUM
            ),
            hardMastered
        )

        // ۵. مهارت کوییز (QUIZ: 5, 20, 50, 100 perfect quiz sessions with >= 5 questions)
        syncTierGroup(
            listOf(
                AchievementId.QUIZ_ACE,
                AchievementId.QUIZ_SILVER,
                AchievementId.QUIZ_GOLD,
                AchievementId.QUIZ_PLATINUM
            ),
            perfectQuizCount
        )
    }

    suspend fun completeSession(sessionId: String) {
        val session = runInTransaction {
            val s = reviewSessionDao.getSessionById(sessionId) ?: return@runInTransaction null
            // Mark any remaining PENDING items (e.g., omitted quiz items) as SKIPPED so no orphan PENDING items remain
            reviewSessionDao.updateSessionItemsStateWhere(
                sessionId = sessionId,
                currentState = SessionItemState.PENDING,
                newState = SessionItemState.SKIPPED
            )
            val answeredCount = reviewSessionDao.getItemsForSession(sessionId)
                .count { it.state == SessionItemState.ANSWERED }
            val updated = s.copy(
                status = SessionStatus.COMPLETED,
                endedAt = s.endedAt ?: System.currentTimeMillis(),
                currentPosition = answeredCount,
                totalItems = if (answeredCount > 0) answeredCount else s.totalItems
            )
            reviewSessionDao.updateSession(updated)
            syncOutboxRecorder?.recordReviewSession(updated)
            updated
        } ?: return

        // Re-check all achievements on session completion
        checkAchievements(session.id)
    }

    suspend fun abandonSession(sessionId: String) {
        runInTransaction {
            val session = reviewSessionDao.getSessionById(sessionId) ?: return@runInTransaction
            if (session.status == SessionStatus.ACTIVE) {
                val updated = session.copy(
                    status = SessionStatus.ABANDONED,
                    endedAt = session.endedAt ?: System.currentTimeMillis()
                )
                reviewSessionDao.updateSession(updated)
                syncOutboxRecorder?.recordReviewSession(updated)
            }
        }
    }

    fun getAllAchievementsFlow() = achievementDao.getAllAchievementsFlow()
}
