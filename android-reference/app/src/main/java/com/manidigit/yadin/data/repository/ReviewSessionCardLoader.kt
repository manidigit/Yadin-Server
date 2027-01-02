package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ConceptRelationEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.domain.algorithm.FsrsAlgorithm
import com.manidigit.yadin.domain.algorithm.Sm2Algorithm
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.LanguageConstants
import com.manidigit.yadin.domain.model.LearningGroups
import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.ReviewCard
import com.manidigit.yadin.domain.model.ReviewLearningGroup
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.model.VocabularyRelationEntry
import com.manidigit.yadin.domain.model.deduplicateByRelatedConcept
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal class ReviewSessionCardLoader(
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val database: YadinDatabase?
) {
    suspend fun loadSessionCardsInternal(
        sessionId: String,
        includeLearningGroups: Boolean = false
    ): LoadedSessionCards = withContext(Dispatchers.IO) {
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
        val ucsDaoForCards = database?.userCardStateDao()

        items.groupBy { it.direction }.forEach { (dir, dirItems) ->
            dirItems.map { it.conceptId }.distinct().chunked(300).forEach { chunk ->
                learningDao.getLearningStatesForConceptsByDirection(chunk, dir).forEach { ls ->
                    learningMap[ls.conceptId to dir] = ls
                }
                learningDao.getDifficultyStatesForConcepts(chunk, dir).forEach { ds ->
                    difficultyMap[ds.conceptId to dir] = ds
                }
                // Shared Data Contract v2: user_card_state is the canonical source.
                ucsDaoForCards?.getStatesForConcepts(chunk, dir)?.forEach { ucs ->
                    learningMap[ucs.conceptId to dir] = LearningStateEntity(
                        id = ucs.id,
                        conceptId = ucs.conceptId,
                        direction = ucs.direction,
                        stage = ucs.stage,
                        nextReviewDay = ucs.nextReviewDay,
                        lastReviewedDay = ucs.lastReviewedDay,
                        createdAt = ucs.createdAt,
                        updatedAt = ucs.updatedAt,
                        sm2Repetitions = ucs.sm2Repetitions,
                        sm2EasinessFactor = ucs.sm2EasinessFactor,
                        sm2IntervalDays = ucs.sm2IntervalDays,
                        fsrsStability = ucs.fsrsStability,
                        fsrsDifficulty = ucs.fsrsDifficulty,
                        fsrsReps = ucs.fsrsReps,
                        fsrsLapses = ucs.fsrsLapses,
                        fsrsState = ucs.fsrsState
                    )
                    difficultyMap[ucs.conceptId to dir] = DifficultyStateEntity(
                        id = ucs.id,
                        conceptId = ucs.conceptId,
                        direction = ucs.direction,
                        current = ucs.difficulty,
                        consecutiveCorrect = ucs.difficultyConsecutiveCorrect,
                        consecutiveWrong = ucs.difficultyConsecutiveWrong,
                        hasReachedVeryHard = ucs.hasReachedVeryHard,
                        updatedAt = ucs.updatedAt
                    )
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
                    ?: otherConcept.fullText?.trim()?.takeIf { it.isNotEmpty() }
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
        val esPromptIdsForBatch = if (trDaoForCards != null) {
            items.mapNotNull { item ->
                val concept = conceptsMap[item.conceptId]
                if (concept != null && !concept.languageCode.equals(baseTargetLang, ignoreCase = true)) {
                    concept.id
                } else {
                    null
                }
            }.distinct()
        } else {
            emptyList()
        }
        val activeFaForEsByPromptId = if (trDaoForCards != null && esPromptIdsForBatch.isNotEmpty()) {
            esPromptIdsForBatch.chunked(900)
                .flatMap { chunk -> trDaoForCards.getActiveFaForEsBatch(chunk) }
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
                val linkedFa = activeFaForEsByPromptId[concept.id].orEmpty()

                val sourceVariants = sourceContents.map { it.text.trim() }
                    .filter { it.isNotEmpty() }
                    .distinct()
                    .ifEmpty {
                        listOfNotNull(concept.fullText?.trim()?.takeIf { it.isNotEmpty() })
                    }
                val targetTranslations = if (linkedFa.isNotEmpty()) {
                    linkedFa.map { it.linkedText.trim() }.filter { it.isNotEmpty() }.distinct()
                } else {
                    targetContents.map { it.text.trim() }.filter { it.isNotEmpty() }.distinct()
                }
                if (sourceVariants.isEmpty() || targetTranslations.isEmpty()) {
                    orphanItemIds.add(item.id)
                    continue
                }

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
                val primaryNote = concept.note?.trim()?.takeIf { it.isNotEmpty() }
                    ?: sourceContents.firstOrNull()?.note?.trim()?.takeIf { it.isNotEmpty() }
                if (item.direction == CardDirection.NORMAL) {
                    for (tr in linkedFa) {
                        val key = tr.linkedText.trim()
                        val trNote = tr.note?.trim()?.takeIf { it.isNotEmpty() }
                        if (key.isNotEmpty() && trNote != null && trNote != primaryNote && !targetNotesMap.containsKey(key)) {
                            targetNotesMap[key] = trNote
                        }
                    }
                    if (targetNotesMap.isEmpty()) {
                        for (tc in targetContents) {
                            val key = tc.text.trim()
                            val tcNote = tc.note?.trim()?.takeIf { it.isNotEmpty() }
                            if (key.isNotEmpty() && tcNote != null && tcNote != primaryNote && !targetNotesMap.containsKey(key)) {
                                targetNotesMap[key] = tcNote
                            }
                        }
                    }
                    cardNote = primaryNote ?: if (targetNotesMap.isEmpty()) {
                        linkedFa.firstOrNull { !it.note.isNullOrBlank() }?.note?.trim()
                            ?: targetContents.firstOrNull { !it.note.isNullOrBlank() }?.note?.trim()
                    } else null
                } else {
                    cardNote = primaryNote
                        ?: linkedFa.firstOrNull { !it.note.isNullOrBlank() }?.note?.trim()
                        ?: targetContents.firstOrNull { !it.note.isNullOrBlank() }?.note?.trim()
                }
            }

            val learning = learningMap[item.conceptId to item.direction]
            val stage = learning?.stage ?: Stage.DAILY
            val diffState = difficultyMap[item.conceptId to item.direction]
            val diff = diffState?.current ?: concept.defaultDifficulty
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
                                    relationType = RelationType.RELATED_TO,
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
}
