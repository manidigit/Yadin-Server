package com.manidigit.yadin.data.local.dao

import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty

data class StageCount(
    val stage: Stage,
    val count: Int
)

data class DifficultyCount(
    val current: VocabularyDifficulty,
    val count: Int
)

data class ProgressCalculationRaw(
    val totalScore: Double?,
    val totalActive: Int
)

data class DayScheduledRaw(
    val nextReviewDay: String,
    val count: Int
)

data class CandidateMetaRaw(
    val conceptId: String,
    val scope: String,
    val current: VocabularyDifficulty,
    val priorityStage: Int? = null,
    val nextReviewDay: String? = null,
    val isPracticed: Int = 0,
    val oppositeTier: Int = 3
)
