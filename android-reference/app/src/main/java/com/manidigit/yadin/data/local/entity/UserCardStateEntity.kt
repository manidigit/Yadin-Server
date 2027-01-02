package com.manidigit.yadin.data.local.entity

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty

/**
 * Architecture v5 Step 3: Lazy merged user card state keyed by (conceptId, direction).
 * - Rows exist ONLY for practiced or user-modified cards (lazy creation).
 * - In NORMAL direction, conceptId is the Spanish prompt concept (targetLanguage = "fa").
 * - In REVERSE direction, conceptId is the deduplicated Persian prompt concept (targetLanguage = "es").
 * - Explicitly omits deprecated columns (monthlyWrongCount, hasPathFailure).
 */
@Entity(
    tableName = "user_card_state",
    foreignKeys = [
        ForeignKey(
            entity = ConceptEntity::class,
            parentColumns = ["id"],
            childColumns = ["conceptId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [
        Index(value = ["conceptId", "direction"], unique = true),
        Index(value = ["direction", "deletedAt", "stage", "nextReviewDay"]),
        Index(value = ["rev"])
    ]
)
data class UserCardStateEntity(
    @PrimaryKey val id: String,
    val conceptId: String,
    val direction: CardDirection,
    val targetLanguage: String,
    val stage: Stage = Stage.DAILY,
    val nextReviewDay: String? = null,
    val lastReviewedDay: String? = null,
    val sm2Repetitions: Int = 0,
    val sm2EasinessFactor: Double = 2.5,
    val sm2IntervalDays: Int = 0,
    val fsrsStability: Double = 0.0,
    val fsrsDifficulty: Double = 5.0,
    val fsrsReps: Int = 0,
    val fsrsLapses: Int = 0,
    val fsrsState: Int = 0,
    val difficulty: VocabularyDifficulty = VocabularyDifficulty.EASY,
    val difficultyConsecutiveCorrect: Int = 0,
    val difficultyConsecutiveWrong: Int = 0,
    val hasReachedVeryHard: Boolean = false,
    val totalReviews: Int = 0,
    val totalCorrect: Int = 0,
    val lapses: Int = 0,
    val lastAttemptAt: Long = 0L,
    val lastDeviceId: String = "",
    val rev: Long = 1L,
    val clientUpdatedAt: Long = 0L,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val deletedAt: Long? = null,
    val promptLanguage: String? = null
)
