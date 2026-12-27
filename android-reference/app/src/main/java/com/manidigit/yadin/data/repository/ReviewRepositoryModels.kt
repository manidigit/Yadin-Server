package com.manidigit.yadin.data.repository

import com.manidigit.yadin.domain.algorithm.FsrsAlgorithm
import com.manidigit.yadin.domain.algorithm.Sm2Algorithm
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SmartPracticeFilter
import com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty

data class SubmitResult(
    val newStage: Stage,
    val nextReviewDay: String?,
    val newDifficulty: VocabularyDifficulty,
    val isCorrect: Boolean,
    val consecutiveCorrect: Int = 0,
    val consecutiveWrong: Int = 0,
    val lastReviewedDay: String? = null,
    val sm2Repetitions: Int = 0,
    val sm2EasinessFactor: Double = Sm2Algorithm.DEFAULT_EASINESS_FACTOR,
    val sm2IntervalDays: Int = 0,
    val fsrsStability: Double = 0.0,
    val fsrsDifficulty: Double = FsrsAlgorithm.DEFAULT_INITIAL_DIFFICULTY,
    val fsrsReps: Int = 0,
    val fsrsLapses: Int = 0,
    val fsrsState: Int = 0
)

data class ReviewFilters(
    val reviewType: ReviewType = ReviewType.DAILY,
    val mode: ReviewMode = ReviewMode.FLASHCARD,
    val direction: CardDirection = CardDirection.NORMAL,
    val quizLevel: QuizLevel? = null,
    val difficulties: Set<VocabularyDifficulty> = emptySet(),
    val categoryIds: Set<String> = emptySet(),
    val entryTypes: Set<EntryType> = emptySet(),
    val maxCards: Int = 20,
    val algorithm: SpacedRepetitionAlgorithm = SpacedRepetitionAlgorithm.YADIN,
    val fsrsDesiredRetention: Double = FsrsAlgorithm.DEFAULT_DESIRED_RETENTION,
    val practiceFilter: SmartPracticeFilter = SmartPracticeFilter.ALL,
    val onlyFocused: Boolean = false,
    val freePracticeFocus: Boolean = false,
    val grammarRoles: Set<GrammarRole> = emptySet(),
    val onlyNegatives: Boolean = false,
    val relatedReview: Boolean = false
) {
    fun hasActiveNarrowingFilters(): Boolean =
        (difficulties.isNotEmpty() && difficulties.size < VocabularyDifficulty.entries.size) ||
            categoryIds.isNotEmpty() ||
            entryTypes.isNotEmpty() ||
            practiceFilter != SmartPracticeFilter.ALL ||
            onlyFocused ||
            freePracticeFocus ||
            grammarRoles.isNotEmpty() ||
            onlyNegatives
}

data class CandidateCountResult(
    val entitledCount: Int,
    val preEntitlementCount: Int,
    val difficultyCounts: Map<VocabularyDifficulty, Int>,
    val overallDueCount: Int = entitledCount
)

internal data class LoadedSessionCards(
    val cards: List<com.manidigit.yadin.domain.model.ReviewCard>,
    val conceptsMap: Map<String, com.manidigit.yadin.data.local.entity.ConceptEntity>,
    val itemIdsByConceptId: Map<String, String>
)

