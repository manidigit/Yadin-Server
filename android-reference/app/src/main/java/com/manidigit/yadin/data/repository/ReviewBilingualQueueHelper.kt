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
        if (ls == null || ls.lastReviewedDay?.trim() == today) return false
        val due = ls.nextReviewDay?.trim()?.takeIf { it.isNotEmpty() } ?: return false
        return isLearningStatePracticed(ls) && due <= today
    }

    /**
     * Exact parity with [LearningEligibilityQueryBuilder] plus strict practiced null-due safety:
     * - Same-day lock: cards reviewed today are never re-queued.
     * - Practiced cards with a null `nextReviewDay` are never treated as due (except legacy
     *   unscheduled `LEARNED` cards with zero SM-2/FSRS reps in `ReviewType.LEARNED`).
     * - `DAILY`/`WEEKLY`/`MONTHLY`/`LEARNED` enforce exact stage matching, and `RANDOM` excludes `LEARNED`.
     */
    fun isLearningStateScheduleEligible(
        ls: LearningStateEntity?,
        reviewType: ReviewType,
        today: String,
        practiceFilter: SmartPracticeFilter
    ): Boolean {
        val lastDay = ls?.lastReviewedDay?.trim()?.takeIf { it.isNotEmpty() }
        if (lastDay == today) return false

        val practiced = isLearningStatePracticed(ls)
        when (practiceFilter) {
            SmartPracticeFilter.UNPRACTICED -> if (practiced) return false
            SmartPracticeFilter.PRACTICED -> if (!practiced) return false
            SmartPracticeFilter.ALL -> Unit
        }

        val stage = ls?.stage ?: Stage.DAILY
        val sm2Reps = ls?.sm2Repetitions ?: 0
        val fsrsReps = ls?.fsrsReps ?: 0
        val due = ls?.nextReviewDay?.trim()?.takeIf { it.isNotEmpty() }
        val nonLearnedDueOk = if (practiced) {
            due != null && due <= today
        } else {
            due == null || due <= today
        }

        return when (reviewType) {
            ReviewType.DAILY -> stage == Stage.DAILY && nonLearnedDueOk
            ReviewType.WEEKLY -> stage == Stage.WEEKLY && nonLearnedDueOk
            ReviewType.MONTHLY -> stage == Stage.MONTHLY && nonLearnedDueOk
            ReviewType.LEARNED -> stage == Stage.LEARNED && (
                (due == null && sm2Reps == 0 && fsrsReps == 0) ||
                    (due != null && due <= today)
                )
            ReviewType.RANDOM -> stage != Stage.LEARNED && nonLearnedDueOk
            ReviewType.SM2, ReviewType.FSRS -> if (stage == Stage.LEARNED) {
                (sm2Reps > 0 || fsrsReps > 0) && due != null && due <= today
            } else {
                nonLearnedDueOk
            }
        }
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
        // Shared Data Contract v2: canonical user_card_state overlays legacy rows.
        for (ucs in database.userCardStateDao().getAllActiveStates()) {
            val mappedLs = LearningStateEntity(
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
            when (ucs.direction) {
                CardDirection.REVERSE -> {
                    learningReverseById[ucs.conceptId] = mappedLs
                    difficultyReverseById[ucs.conceptId] = DifficultyStateEntity(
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
                CardDirection.NORMAL -> learningNormalById[ucs.conceptId] = mappedLs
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
                val currentDiff = ds?.current ?: fa.defaultDifficulty
                if (currentDiff !in filters.difficulties) return@filter false
            }
            if (!filters.freePracticeFocus) {
                if (!isLearningStateScheduleEligible(ls, filters.reviewType, today, filters.practiceFilter)) {
                    return@filter false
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
                ?: fa?.defaultDifficulty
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
