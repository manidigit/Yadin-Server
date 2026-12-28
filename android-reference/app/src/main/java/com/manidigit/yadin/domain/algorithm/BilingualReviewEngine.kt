package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import java.util.UUID

data class BilingualTargetEntry(
    val id: String,
    val text: String,
    val note: String?,
    val order: Int,
    val priorityStage: Int?,
    val inStageFilter: Boolean,
    val scope: String
)

data class BilingualPromptQuestion(
    val promptId: String,
    val promptText: String,
    val promptLanguage: String,
    val targetLanguage: String,
    val direction: CardDirection,
    val catalogRevision: Int,
    val minPriorityStage: Int?,
    val eligibleForPrompt: Boolean,
    val primaryAnswerId: String,
    val primaryAnswer: String,
    val validTargets: List<BilingualTargetEntry>,
    val validAnswerIds: Set<String>,
    val validAnswerNormalized: Set<String>
) {
    val combinedAnswerDisplay: String
        get() = validTargets.map { it.text }.distinct().joinToString("، ")
}

data class BilingualQuizQuestion(
    val promptId: String,
    val promptText: String,
    val primaryAnswer: String,
    val primaryAnswerId: String,
    val catalogRevision: Int,
    val options: List<String>,
    val optionIds: List<String>,
    val correctIndex: Int,
    val validAnswerTexts: List<String>
) {
    val combinedAnswerDisplay: String
        get() = validAnswerTexts.distinct().joinToString("، ")
}

data class BilingualQuizBuildResult(
    val isFallbackFlashcard: Boolean,
    val fallbackReason: String?,
    val question: BilingualPromptQuestion,
    val quizQuestion: BilingualQuizQuestion?
)

data class BilingualAnswerEvaluation(
    val isCorrect: Boolean,
    val promptId: String,
    val direction: CardDirection,
    val targetLanguage: String,
    val updatedPromptOnly: Boolean = true,
    val updatesTargets: Boolean = false,
    val attemptCountDelta: Int = 1,
    val catalogRevision: Int
)

/**
 * Pure Kotlin Architecture v5 Step 3 bilingual review engine (Option A).
 *
 * Parity contract with Web `web/js/domain/bilingualReview.js` and `tests/test_v5_acceptance.py`:
 * - Prompt identity belongs to the prompt language concept (`es` in NORMAL, `fa` in REVERSE).
 * - Answers are read strictly from active, accessible `translations` edges.
 * - Stage filters restrict prompt eligibility while ALL valid equivalents remain blocked from distractors.
 * - Falls back to FLASHCARD without extra attempts if fewer than 3 valid distractors remain.
 * - Updates only the prompt concept's lazy `user_card_state` row; target concepts remain untouched.
 */
object BilingualReviewEngine {

    private fun isScopeAccessible(scope: String, allowedPersonalScopes: Set<String>): Boolean =
        scope == "global" || scope in allowedPersonalScopes

    fun buildPromptQuestion(
        promptId: String,
        direction: CardDirection,
        conceptsById: Map<String, ConceptEntity>,
        translations: List<TranslationEntity>,
        catalogRevision: Int = 0,
        allowedPersonalScopes: Set<String> = setOf("personal"),
        stageFilter: Int? = null,
        maxStage: Int? = null
    ): BilingualPromptQuestion? {
        val isReverse = direction == CardDirection.REVERSE
        val promptConcept = conceptsById[promptId] ?: return null
        if (!promptConcept.active) return null
        if (!isScopeAccessible(promptConcept.scope, allowedPersonalScopes)) return null

        val expectedPromptLang = if (isReverse) "fa" else "es"
        if (!promptConcept.languageCode.equals(expectedPromptLang, ignoreCase = true)) return null

        val relevantLinks = translations.filter { tr ->
            tr.deletedAt == null &&
                isScopeAccessible(tr.scope, allowedPersonalScopes) &&
                (if (isReverse) tr.faId == promptId else tr.esId == promptId)
        }
        return buildPromptQuestionWithRelevantLinks(
            promptConcept = promptConcept,
            direction = direction,
            conceptsById = conceptsById,
            relevantLinks = relevantLinks,
            catalogRevision = catalogRevision,
            allowedPersonalScopes = allowedPersonalScopes,
            stageFilter = stageFilter,
            maxStage = maxStage
        )
    }

    private fun buildPromptQuestionWithRelevantLinks(
        promptConcept: ConceptEntity,
        direction: CardDirection,
        conceptsById: Map<String, ConceptEntity>,
        relevantLinks: List<TranslationEntity>,
        catalogRevision: Int,
        allowedPersonalScopes: Set<String>,
        stageFilter: Int?,
        maxStage: Int?
    ): BilingualPromptQuestion? {
        if (relevantLinks.isEmpty()) return null
        val isReverse = direction == CardDirection.REVERSE
        val expectedPromptLang = if (isReverse) "fa" else "es"
        val promptText = promptConcept.fullText?.let { TextUtilities.cleanText(it) }?.takeIf { it.isNotEmpty() }
            ?: return null

        val sortedLinks = if (relevantLinks.size == 1) {
            relevantLinks
        } else {
            relevantLinks.sortedWith(
                compareBy(
                    { if (isReverse) it.faOrder else it.esOrder },
                    { if (isReverse) it.esOrder else it.faOrder },
                    { if (isReverse) it.esId else it.faId }
                )
            )
        }

        val expectedTargetLang = if (isReverse) "es" else "fa"
        val promptStage = promptConcept.priorityStage
        val inStageFilter = (stageFilter == null || (promptStage != null && promptStage == stageFilter)) &&
            (maxStage == null || promptStage == null || promptStage <= maxStage || promptConcept.scope != "global")

        val targets = ArrayList<BilingualTargetEntry>(sortedLinks.size)
        val seenIds = HashSet<String>(sortedLinks.size * 2)

        for (tr in sortedLinks) {
            val targetId = if (isReverse) tr.esId else tr.faId
            if (!seenIds.add(targetId)) continue
            val target = conceptsById[targetId] ?: continue
            if (!target.active) continue
            if (!target.languageCode.equals(expectedTargetLang, ignoreCase = true)) continue
            if (!isScopeAccessible(target.scope, allowedPersonalScopes)) continue
            val targetText = target.fullText?.let { TextUtilities.cleanText(it) }?.takeIf { it.isNotEmpty() }
                ?: continue

            targets.add(
                BilingualTargetEntry(
                    id = target.id,
                    text = targetText,
                    note = tr.note,
                    order = if (isReverse) tr.faOrder else tr.esOrder,
                    priorityStage = target.priorityStage,
                    inStageFilter = inStageFilter,
                    scope = target.scope
                )
            )
        }

        if (targets.isEmpty()) return null

        val primary = targets.first()

        return BilingualPromptQuestion(
            promptId = promptConcept.id,
            promptText = promptText,
            promptLanguage = expectedPromptLang,
            targetLanguage = expectedTargetLang,
            direction = direction,
            catalogRevision = catalogRevision,
            minPriorityStage = promptStage,
            eligibleForPrompt = inStageFilter,
            primaryAnswerId = primary.id,
            primaryAnswer = primary.text,
            validTargets = targets,
            validAnswerIds = targets.mapTo(HashSet(targets.size * 2)) { it.id },
            validAnswerNormalized = targets.mapTo(HashSet(targets.size * 2)) {
                TextUtilities.cleanText(it.text).lowercase()
            }
        )
    }

    fun buildQuizQuestion(
        question: BilingualPromptQuestion,
        conceptsById: Map<String, ConceptEntity>,
        allowedPersonalScopes: Set<String> = setOf("personal"),
        quizLevel: QuizLevel = QuizLevel.BEGINNER,
        shuffle: (List<Pair<String, String>>) -> List<Pair<String, String>> = { it }
    ): BilingualQuizBuildResult {
        val promptConcept = conceptsById[question.promptId]
        val validSemantics = question.validTargets.map { QuizDistractorScorer.precomputeSemantic(it.text) }
        val seenCompact = HashSet<String>()

        data class ScoredCandidate(
            val id: String,
            val text: String,
            val semantic: QuizDistractorScorer.PrecomputedSemantic,
            val score: Double
        )

        val candidates = ArrayList<ScoredCandidate>()
        for (cand in conceptsById.values) {
            if (!cand.active) continue
            if (!isScopeAccessible(cand.scope, allowedPersonalScopes)) continue
            if (!cand.languageCode.equals(question.targetLanguage, ignoreCase = true)) continue
            if (cand.id in question.validAnswerIds) continue

            val text = cand.fullText?.let { TextUtilities.cleanText(it) }?.takeIf { it.isNotEmpty() } ?: continue
            if (text.lowercase() in question.validAnswerNormalized) continue

            val candSem = QuizDistractorScorer.precomputeSemantic(text)
            if (candSem.compact.isEmpty() || !seenCompact.add(candSem.compact)) continue

            val collidesWithValid = validSemantics.any { vs ->
                QuizDistractorScorer.arePrecomputedColliding(vs, candSem)
            }
            if (collidesWithValid) continue

            val correctSemanticForScore = QuizDistractorScorer.precomputeSemantic(
                question.combinedAnswerDisplay.ifBlank { question.primaryAnswer }
            )
            val sameCat = promptConcept?.categoryId != null && promptConcept.categoryId == cand.categoryId
            val score = QuizDistractorScorer.calculateConfusability(
                correctSemantic = correctSemanticForScore,
                candidateSemantic = candSem,
                correctCategory = promptConcept?.categoryId,
                candidateCategory = cand.categoryId,
                correctDifficulty = VocabularyDifficulty.EASY,
                candidateDifficulty = VocabularyDifficulty.EASY,
                correctEntryType = promptConcept?.entryType ?: EntryType.WORD,
                candidateEntryType = cand.entryType,
                sameCategoryOverride = sameCat
            )
            candidates.add(ScoredCandidate(cand.id, text, candSem, score))
        }

        val ranked = QuizDistractorScorer.rankCandidatesByLevel(quizLevel, candidates, { it.score })

        val picked = ArrayList<ScoredCandidate>(3)
        for (cand in ranked) {
            if (picked.size >= 3) break
            if (picked.none { QuizDistractorScorer.arePrecomputedColliding(it.semantic, cand.semantic) }) {
                picked.add(cand)
            }
        }

        if (picked.size < 3) {
            return BilingualQuizBuildResult(
                isFallbackFlashcard = true,
                fallbackReason = "INSUFFICIENT_DISTRACTORS",
                question = question,
                quizQuestion = null
            )
        }

        val combinedOptionText = question.combinedAnswerDisplay.ifBlank { question.primaryAnswer }
        val rawOptions = listOf(question.primaryAnswerId to combinedOptionText) +
            picked.map { it.id to it.text }
        val finalOptions = shuffle(rawOptions)
        val correctIndex = finalOptions.indexOfFirst { it.first == question.primaryAnswerId }

        return BilingualQuizBuildResult(
            isFallbackFlashcard = false,
            fallbackReason = null,
            question = question,
            quizQuestion = BilingualQuizQuestion(
                promptId = question.promptId,
                promptText = question.promptText,
                primaryAnswer = question.primaryAnswer,
                primaryAnswerId = question.primaryAnswerId,
                catalogRevision = question.catalogRevision,
                options = finalOptions.map { it.second },
                optionIds = finalOptions.map { it.first },
                correctIndex = correctIndex,
                validAnswerTexts = question.validTargets.map { it.text }
            )
        )
    }

    fun evaluateAnswer(
        question: BilingualPromptQuestion,
        isQuiz: Boolean,
        selectedOptionId: String? = null,
        selectedOptionText: String? = null,
        freeText: String? = null,
        flashcardRecalled: Boolean = false
    ): BilingualAnswerEvaluation {
        val isCorrect = when {
            isQuiz && selectedOptionId != null -> selectedOptionId in question.validAnswerIds
            isQuiz && selectedOptionText != null -> {
                val normSelected = TextUtilities.cleanText(selectedOptionText).lowercase()
                val normCombined = TextUtilities.cleanText(question.combinedAnswerDisplay).lowercase()
                normSelected in question.validAnswerNormalized || (normCombined.isNotEmpty() && normSelected == normCombined)
            }
            !freeText.isNullOrBlank() ->
                TextUtilities.cleanText(freeText).lowercase() in question.validAnswerNormalized
            else -> flashcardRecalled
        }

        return BilingualAnswerEvaluation(
            isCorrect = isCorrect,
            promptId = question.promptId,
            direction = question.direction,
            targetLanguage = question.targetLanguage,
            updatedPromptOnly = true,
            updatesTargets = false,
            attemptCountDelta = 1,
            catalogRevision = question.catalogRevision
        )
    }

    /**
     * Computes the next lazy merged `UserCardStateEntity` for `(promptId, direction)`.
     * Never creates rows for untouched cards; enforces timestamp + deviceId tie-breaker.
     */
    fun applyLazyCardStateUpdate(
        existing: UserCardStateEntity?,
        promptId: String,
        direction: CardDirection,
        isCorrect: Boolean,
        reviewedDay: String,
        reviewedAtMs: Long,
        deviceId: String,
        algorithm: SpacedRepetitionAlgorithm = SpacedRepetitionAlgorithm.FSRS,
        desiredRetention: Double = FsrsAlgorithm.DEFAULT_DESIRED_RETENTION,
        fsrsRating: FsrsRating? = null,
        difficultyThreshold: Int = 2
    ): UserCardStateEntity {
        val base = existing ?: UserCardStateEntity(
            id = UUID.randomUUID().toString(),
            conceptId = promptId,
            direction = direction,
            targetLanguage = if (direction == CardDirection.REVERSE) "es" else "fa",
            createdAt = reviewedAtMs,
            updatedAt = reviewedAtMs,
            rev = 0L
        )
        val isNewer = reviewedAtMs > base.lastAttemptAt ||
            (reviewedAtMs == base.lastAttemptAt && deviceId >= base.lastDeviceId)

        var next = base.copy(
            totalReviews = base.totalReviews + 1,
            totalCorrect = base.totalCorrect + if (isCorrect) 1 else 0,
            lapses = base.lapses + if (isCorrect) 0 else 1,
            rev = base.rev + 1L,
            updatedAt = reviewedAtMs,
            clientUpdatedAt = maxOf(base.clientUpdatedAt, reviewedAtMs),
            deletedAt = null
        )

        if (isNewer) {
            next = when (algorithm) {
                SpacedRepetitionAlgorithm.SM2 -> {
                    val quality = if (isCorrect) Sm2Quality.GOOD else Sm2Quality.AGAIN
                    val res = Sm2Algorithm.calculateNextReview(
                        currentState = Sm2State(
                            repetitions = base.sm2Repetitions,
                            easinessFactor = base.sm2EasinessFactor,
                            intervalDays = base.sm2IntervalDays
                        ),
                        quality = quality,
                        todayDayString = reviewedDay
                    )
                    next.copy(
                        stage = res.mappedStage,
                        nextReviewDay = res.nextReviewDay,
                        lastReviewedDay = reviewedDay,
                        sm2Repetitions = res.nextState.repetitions,
                        sm2EasinessFactor = res.nextState.easinessFactor,
                        sm2IntervalDays = res.nextState.intervalDays
                    )
                }

                SpacedRepetitionAlgorithm.FSRS -> {
                    val rating = fsrsRating ?: if (isCorrect) FsrsRating.GOOD else FsrsRating.AGAIN
                    val res = FsrsAlgorithm.calculateNextReview(
                        currentState = FsrsState(
                            stability = base.fsrsStability,
                            difficulty = base.fsrsDifficulty,
                            reps = base.fsrsReps,
                            lapses = base.fsrsLapses,
                            state = base.fsrsState
                        ),
                        rating = rating,
                        lastReviewedDay = base.lastReviewedDay,
                        todayDayString = reviewedDay,
                        desiredRetention = desiredRetention
                    )
                    next.copy(
                        stage = res.mappedStage,
                        nextReviewDay = res.nextReviewDay,
                        lastReviewedDay = reviewedDay,
                        fsrsStability = res.nextState.stability,
                        fsrsDifficulty = res.nextState.difficulty,
                        fsrsReps = res.nextState.reps,
                        fsrsLapses = res.nextState.lapses,
                        fsrsState = res.nextState.state
                    )
                }

                SpacedRepetitionAlgorithm.YADIN -> {
                    val res = LearningTransition.calculateNextStage(base.stage, isCorrect, reviewedDay)
                    next.copy(
                        stage = res.newStage,
                        nextReviewDay = res.nextReviewDay,
                        lastReviewedDay = reviewedDay
                    )
                }
            }

            val diffRes = DifficultyCalculator.updateDifficulty(
                current = base.difficulty,
                consecutiveCorrect = base.difficultyConsecutiveCorrect,
                consecutiveWrong = base.difficultyConsecutiveWrong,
                hasReachedVeryHard = base.hasReachedVeryHard,
                isCorrect = isCorrect,
                threshold = difficultyThreshold
            )
            next = next.copy(
                difficulty = diffRes.newDifficulty,
                difficultyConsecutiveCorrect = diffRes.consecutiveCorrect,
                difficultyConsecutiveWrong = diffRes.consecutiveWrong,
                hasReachedVeryHard = diffRes.hasReachedVeryHard,
                lastAttemptAt = reviewedAtMs,
                lastDeviceId = deviceId
            )
        }

        return next
    }

    /**
     * Architecture v5 Step 5: reversible cutover gate for bilingual quiz construction.
     * - In LEGACY mode: returns null so callers execute the legacy quiz path untouched.
     * - In SHADOW mode: returns the v5 result for side-by-side comparison without replacing legacy output.
     * - In BILINGUAL mode: returns the v5 result as authoritative when translations exist; otherwise null for fallback.
     */
    fun resolveQuizWithCutover(
        cutoverConfig: com.manidigit.yadin.domain.config.V5CutoverConfig,
        promptId: String,
        direction: CardDirection,
        conceptsById: Map<String, ConceptEntity>,
        translations: List<TranslationEntity>,
        quizLevel: QuizLevel = QuizLevel.BEGINNER,
        catalogRevision: Int = 0,
        allowedPersonalScopes: Set<String> = setOf("personal"),
        stageFilter: Int? = null,
        maxStage: Int? = null,
        shuffle: (List<Pair<String, String>>) -> List<Pair<String, String>> = { it }
    ): BilingualQuizBuildResult? {
        val hasTranslations = translations.any { it.deletedAt == null }
        val shouldInvoke = cutoverConfig.shouldUseBilingualEngine(hasTranslations) ||
            cutoverConfig.shouldRunShadowComparison(hasTranslations)
        if (!shouldInvoke) {
            return null
        }
        val promptQuestion = buildPromptQuestion(
            promptId = promptId,
            direction = direction,
            conceptsById = conceptsById,
            translations = translations,
            catalogRevision = catalogRevision,
            allowedPersonalScopes = allowedPersonalScopes,
            stageFilter = stageFilter,
            maxStage = maxStage
        ) ?: return null
        return buildQuizQuestion(
            question = promptQuestion,
            conceptsById = conceptsById,
            allowedPersonalScopes = allowedPersonalScopes,
            quizLevel = quizLevel,
            shuffle = shuffle
        )
    }

    /**
     * Architecture v5: builds a deduplicated Persian (`fa`) prompt queue for REVERSE sessions.
     * Each unique active accessible `fa` concept appears ONCE even when linked to multiple `es` concepts.
     */
    fun buildReversePromptQueue(
        conceptsById: Map<String, ConceptEntity>,
        translations: List<TranslationEntity>,
        allowedPersonalScopes: Set<String> = setOf("personal"),
        catalogRevision: Int = 0,
        stageFilter: Int? = null,
        maxStage: Int? = null
    ): List<BilingualPromptQuestion> {
        val linksByFaId = HashMap<String, MutableList<TranslationEntity>>()
        for (tr in translations) {
            if (tr.deletedAt == null && isScopeAccessible(tr.scope, allowedPersonalScopes)) {
                linksByFaId.getOrPut(tr.faId) { ArrayList(2) }.add(tr)
            }
        }
        if (linksByFaId.isEmpty()) return emptyList()

        val questions = ArrayList<BilingualPromptQuestion>(minOf(linksByFaId.size, conceptsById.size))
        for (concept in conceptsById.values) {
            if (!concept.active) continue
            if (!concept.languageCode.equals("fa", ignoreCase = true)) continue
            if (!isScopeAccessible(concept.scope, allowedPersonalScopes)) continue
            val relevantLinks = linksByFaId[concept.id] ?: continue
            val question = buildPromptQuestionWithRelevantLinks(
                promptConcept = concept,
                direction = CardDirection.REVERSE,
                conceptsById = conceptsById,
                relevantLinks = relevantLinks,
                catalogRevision = catalogRevision,
                allowedPersonalScopes = allowedPersonalScopes,
                stageFilter = stageFilter,
                maxStage = maxStage
            ) ?: continue
            if (question.eligibleForPrompt && question.validTargets.isNotEmpty()) {
                questions.add(question)
            }
        }
        if (questions.size <= 1) return questions
        questions.sortWith(compareBy({ it.minPriorityStage ?: Int.MAX_VALUE }, { it.promptId }))
        return questions
    }

    /**
     * Symmetric read-only lookup of active prompt IDs in [activeDirection] that have at least one
     * directly linked, active, accessible concept practiced in the opposite direction.
     * Never mutates learning state or creates synthetic attempts.
     */
    fun collectOppositePracticedPromptIds(
        conceptsById: Map<String, ConceptEntity>,
        translations: List<TranslationEntity>,
        activeDirection: CardDirection,
        isPracticed: (conceptId: String, oppositeDirection: CardDirection) -> Boolean,
        allowedPersonalScopes: Set<String> = setOf("personal")
    ): Set<String> {
        val isActiveReverse = activeDirection == CardDirection.REVERSE
        val oppositeDirection = if (isActiveReverse) CardDirection.NORMAL else CardDirection.REVERSE
        val expectedOppLang = if (isActiveReverse) "es" else "fa"
        val expectedActiveLang = if (isActiveReverse) "fa" else "es"

        val result = HashSet<String>()
        for (tr in translations) {
            if (tr.deletedAt != null) continue
            if (!isScopeAccessible(tr.scope, allowedPersonalScopes)) continue

            val oppId = if (isActiveReverse) tr.esId else tr.faId
            val activeId = if (isActiveReverse) tr.faId else tr.esId
            val oppNode = conceptsById[oppId] ?: continue
            val activeNode = conceptsById[activeId] ?: continue

            if (!oppNode.active || !activeNode.active) continue
            if (!oppNode.languageCode.equals(expectedOppLang, ignoreCase = true)) continue
            if (!activeNode.languageCode.equals(expectedActiveLang, ignoreCase = true)) continue
            if (!isScopeAccessible(oppNode.scope, allowedPersonalScopes)) continue
            if (!isScopeAccessible(activeNode.scope, allowedPersonalScopes)) continue

            if (isPracticed(oppId, oppositeDirection)) {
                result.add(activeId)
            }
        }
        return result
    }

    /**
     * Approved 3-bucket pre-slice priority ordering for bilingual sessions:
     * 1. Urgent due items in the active direction (always preserved ahead of new/priority items)
     * 2. Eligible items directly linked to a prompt practiced in the opposite direction (no fixed cap)
     * 3. Remaining eligible candidates in their original order
     */
    fun <T> partitionByOppositeDirectionPriority(
        candidates: List<T>,
        isUrgentDue: (T) -> Boolean,
        idOf: (T) -> String,
        oppositePracticedIds: Set<String>
    ): List<T> {
        if (candidates.isEmpty()) return emptyList()
        if (oppositePracticedIds.isEmpty()) {
            val due = ArrayList<T>()
            val rest = ArrayList<T>()
            for (item in candidates) {
                if (isUrgentDue(item)) due.add(item) else rest.add(item)
            }
            return due + rest
        }
        val bucket1Urgent = ArrayList<T>()
        val bucket2Opposite = ArrayList<T>()
        val bucket3Normal = ArrayList<T>()
        for (item in candidates) {
            when {
                isUrgentDue(item) -> bucket1Urgent.add(item)
                idOf(item) in oppositePracticedIds -> bucket2Opposite.add(item)
                else -> bucket3Normal.add(item)
            }
        }
        return bucket1Urgent + bucket2Opposite + bucket3Normal
    }
}
