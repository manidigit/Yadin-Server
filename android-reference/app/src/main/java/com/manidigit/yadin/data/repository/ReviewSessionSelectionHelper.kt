package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.CandidateMetaRaw
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.TranslationDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.domain.algorithm.BilingualReviewEngine
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.subscription.SubscriptionEntitlement

internal class ReviewSessionSelectionHelper(
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val database: YadinDatabase?,
    private val stageResolver: ReviewStageResolver,
    private val isLearningStatePracticed: (LearningStateEntity?) -> Boolean,
    private val maxStage: Int
) {
    suspend fun selectNormalBilingualConceptIds(
        trDao: TranslationDao,
        entitledMetas: List<CandidateMetaRaw>,
        stageMap: Map<String, Int>,
        userStage: Int,
        applyUserStageSplit: Boolean,
        filters: ReviewFilters,
        today: String,
        isFullAccess: Boolean,
        maxNewPublicStage: Int,
        practicedIds: Set<String>
    ): List<String> {
        if (filters.maxCards <= 0 || entitledMetas.isEmpty()) return emptyList()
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
        val oppositePracticedIds = BilingualReviewEngine.collectOppositePracticedPromptIds(
            conceptsById = conceptsById,
            translations = translations,
            activeDirection = CardDirection.NORMAL,
            isPracticed = { id, _ -> isLearningStatePracticed(reverseLearningById[id]) }
        )
        val bucket1 = ArrayList<CandidateMetaRaw>()
        val bucket2 = ArrayList<CandidateMetaRaw>()
        val bucket3 = ArrayList<CandidateMetaRaw>()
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
            val baseBucket = ReviewPrioritySelection.selectCandidatesWithPrioritySplit(
                candidates = bucket.map { meta ->
                    ReviewRepository.SelectionCandidate(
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
        return orderedSelected
    }

    suspend fun selectReversePrioritizedConceptIds(
        candidates: List<CandidateMetaRaw>,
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
            ReviewRepository.REVERSE_PRIORITY_TIER_LEARNED,
            ReviewRepository.REVERSE_PRIORITY_TIER_PRACTICED,
            ReviewRepository.REVERSE_PRIORITY_TIER_NEW
        )

        for (tier in tiers) {
            val remaining = filters.maxCards - selectedIds.size
            if (remaining <= 0) break

            val tierCandidates = candidates.filter { it.oppositeTier == tier && it.conceptId !in seenIds }
            if (tierCandidates.isEmpty()) continue

            val baseTierIds = ReviewPrioritySelection.selectCandidatesWithPrioritySplit(
                candidates = tierCandidates.map { meta ->
                    ReviewRepository.SelectionCandidate(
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

    suspend fun filterIdsByEntitlement(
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
                if (raw.scope != "personal" && raw.priorityStage != null && raw.priorityStage in 1..maxStage) {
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
            knownStages.putAll(stageResolver.resolveDynamicStageMap(unknownGlobalIds))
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

    suspend fun promoteRelatedWithTolerance(
        baseSelected: List<String>,
        maxCards: Int,
        filters: ReviewFilters,
        stageMap: Map<String, Int> = emptyMap(),
        isFullAccess: Boolean = true,
        maxNewPublicStage: Int = 3,
        practicedIds: Set<String> = emptySet(),
        fetchEligibleInIds: suspend (List<String>) -> List<String>
    ): List<String> = ReviewRelatedOrdering.promoteRelatedWithTolerance(
        database = database,
        baseSelected = baseSelected,
        maxCards = maxCards,
        filters = filters,
        stageMap = stageMap,
        isFullAccess = isFullAccess,
        maxNewPublicStage = maxNewPublicStage,
        practicedIds = practicedIds,
        stageTolerance = ReviewRepository.RELATED_STAGE_TOLERANCE,
        resolveDynamicStageMap = { ids -> stageResolver.resolveDynamicStageMap(ids) },
        filterIdsByEntitlement = { ids, full, maxStageLimit, practiced, stages ->
            filterIdsByEntitlement(ids, full, maxStageLimit, practiced, stages)
        },
        fetchEligibleInIds = fetchEligibleInIds
    )

    suspend fun orderFlashcards(
        ids: List<String>,
        filters: ReviewFilters,
        today: String
    ): List<String> = ReviewRelatedOrdering.orderFlashcards(
        database = database,
        learningDao = learningDao,
        ids = ids,
        filters = filters,
        today = today
    )

    suspend fun selectAndInterleaveByCategory(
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
            ReviewRepository.InterleaveCandidate(
                conceptId = cid,
                categoryKey = catKey,
                entryTypeKey = typeKey
            )
        }

        return ReviewRepository.interleaveCandidateItems(candidates, maxCards)
    }
}
