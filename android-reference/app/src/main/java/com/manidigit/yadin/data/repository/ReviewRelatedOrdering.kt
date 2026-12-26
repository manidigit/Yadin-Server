package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.domain.algorithm.RelatedReview
import com.manidigit.yadin.domain.model.LearningGroups
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.Stage

/**
 * Shared, language-agnostic relation graph builder, related-card tolerance promoter,
 * and flashcard ordering helper extracted from ReviewRepository.
 */
internal object ReviewRelatedOrdering {
    /**
     * Builds concept-to-concept educational relation scores while removing spacing-blocked pairs.
     * Shared by both [promoteRelatedWithTolerance] and [orderFlashcards] to avoid duplicated graph logic.
     */
    suspend fun buildRelationScoreGraph(
        database: YadinDatabase?,
        anchorIds: List<String>,
        allowedEndpoints: Set<String>? = null
    ): Map<String, MutableMap<String, Double>> {
        val scoresByAnchor = mutableMapOf<String, MutableMap<String, Double>>()
        val blockedByAnchor = mutableMapOf<String, MutableSet<String>>()

        fun addScore(from: String, to: String, score: Double) {
            if (from == to || score <= 0.0) return
            if (allowedEndpoints != null && (from !in allowedEndpoints || to !in allowedEndpoints)) return
            val map = scoresByAnchor.getOrPut(from) { mutableMapOf() }
            map[to] = maxOf(map[to] ?: 0.0, score)
        }

        fun block(from: String, to: String) {
            blockedByAnchor.getOrPut(from) { mutableSetOf() }.add(to)
        }

        val relations = database?.conceptRelationDao()?.let { dao ->
            anchorIds.chunked(300).flatMap { dao.getRelationsInvolvingConcepts(it) }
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
        for (anchorId in anchorIds) {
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
        return scoresByAnchor
    }

    suspend fun promoteRelatedWithTolerance(
        database: YadinDatabase?,
        baseSelected: List<String>,
        maxCards: Int,
        filters: ReviewFilters,
        stageMap: Map<String, Int>,
        isFullAccess: Boolean,
        maxNewPublicStage: Int,
        practicedIds: Set<String>,
        stageTolerance: Int,
        resolveDynamicStageMap: suspend (Collection<String>) -> Map<String, Int>,
        filterIdsByEntitlement: suspend (List<String>, Boolean, Int, Set<String>, Map<String, Int>) -> List<String>,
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

        val scoresByAnchor = buildRelationScoreGraph(database, stagedAnchors, allowedEndpoints = null)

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
                if (relStage <= anchorStage + stageTolerance) {
                    candidateIds.add(relId)
                }
            }
        }
        val entitledCandidateIds = filterIdsByEntitlement(
            candidateIds.toList(),
            isFullAccess,
            maxNewPublicStage,
            practicedIds,
            resolvedStages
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
                    relStage <= anchorStage + stageTolerance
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

    suspend fun orderFlashcards(
        database: YadinDatabase?,
        learningDao: LearningDao,
        ids: List<String>,
        filters: ReviewFilters,
        today: String
    ): List<String> {
        if (!filters.relatedReview || filters.mode != ReviewMode.FLASHCARD || ids.size < 2) return ids
        val eligible = ids.toSet()
        val scores = buildRelationScoreGraph(database, ids, allowedEndpoints = eligible)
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
}
