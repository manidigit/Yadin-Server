package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.TranslationDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.domain.algorithm.BilingualPromptQuestion
import com.manidigit.yadin.domain.algorithm.BilingualReviewEngine
import com.manidigit.yadin.domain.algorithm.PersianDifficultyClassifier
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SmartPracticeFilter
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.subscription.SubscriptionEntitlement
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive

internal data class BilingualCatalogSnapshot(
    val conceptsById: Map<String, ConceptEntity>,
    val translations: List<TranslationEntity>
)

internal data class FilteredBilingualReverseResult(
    val ordered: List<BilingualPromptQuestion>,
    val preEntitlementCount: Int,
    val difficultyByPromptId: Map<String, VocabularyDifficulty>
)

internal class ReviewBilingualQueueHelper(
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val database: YadinDatabase?
) {
    suspend fun loadBilingualCatalogSnapshot(trDao: TranslationDao): BilingualCatalogSnapshot {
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

    suspend fun loadDeduplicatedReversePromptQueueWithSnapshot(
        trDao: TranslationDao,
        stageFilter: Int? = null,
        maxStage: Int? = null
    ): Pair<BilingualCatalogSnapshot, List<BilingualPromptQuestion>> {
        val snapshot = loadBilingualCatalogSnapshot(trDao)
        if (snapshot.translations.isEmpty()) {
            return snapshot to emptyList()
        }
        currentCoroutineContext().ensureActive()
        val queue = BilingualReviewEngine.buildReversePromptQueue(
            conceptsById = snapshot.conceptsById,
            translations = snapshot.translations,
            stageFilter = stageFilter,
            maxStage = maxStage
        )
        return snapshot to queue
    }

    fun isLearningStatePracticed(ls: LearningStateEntity?): Boolean = ls != null && (
        !ls.lastReviewedDay.isNullOrBlank() ||
            ls.stage != Stage.DAILY ||
            ls.sm2Repetitions > 0 ||
            ls.fsrsReps > 0
        )

    fun isLearningStateUrgentDue(ls: LearningStateEntity?, today: String): Boolean {
        if (ls == null) return false
        val due = ls.nextReviewDay ?: return false
        return isLearningStatePracticed(ls) && due <= today
    }

    suspend fun evaluateBilingualReverseQueue(
        queue: List<BilingualPromptQuestion>,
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
                val currentDiff = ds?.current ?: PersianDifficultyClassifier.classify(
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

        val oppositePracticedIds = BilingualReviewEngine.collectOppositePracticedPromptIds(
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

        val ordered = BilingualReviewEngine.partitionByOppositeDirectionPriority(
            candidates = eligible,
            isUrgentDue = { q -> isLearningStateUrgentDue(learningReverseById[q.promptId], today) },
            idOf = { it.promptId },
            oppositePracticedIds = oppositePracticedIds
        )

        val diffByPrompt = HashMap<String, VocabularyDifficulty>(ordered.size)
        for (q in ordered) {
            val fa = conceptsById[q.promptId]
            diffByPrompt[q.promptId] = difficultyReverseById[q.promptId]?.current
                ?: PersianDifficultyClassifier.classify(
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

    fun expandEntryTypes(types: Set<EntryType>): List<String> {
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
}
