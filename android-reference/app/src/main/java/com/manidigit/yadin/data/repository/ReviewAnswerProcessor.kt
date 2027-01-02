package com.manidigit.yadin.data.repository

import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.dao.SettingsDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
import com.manidigit.yadin.data.sync.SyncOutboxRecorder
import com.manidigit.yadin.domain.algorithm.DifficultyCalculator
import com.manidigit.yadin.domain.algorithm.FsrsAlgorithm
import com.manidigit.yadin.domain.algorithm.FsrsRating
import com.manidigit.yadin.domain.algorithm.FsrsState
import com.manidigit.yadin.domain.algorithm.LearningTransition
import com.manidigit.yadin.domain.algorithm.Sm2Algorithm
import com.manidigit.yadin.domain.algorithm.Sm2Quality
import com.manidigit.yadin.domain.algorithm.Sm2State
import com.manidigit.yadin.domain.config.BilingualReviewCutoverMode
import com.manidigit.yadin.domain.config.V5CutoverConfig
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SessionItemState
import com.manidigit.yadin.domain.model.SessionStatus
import com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.time.ClockAndDayMath
import java.util.UUID

internal class ReviewAnswerProcessor(
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val database: YadinDatabase?,
    private val settingsDao: SettingsDao?,
    private val syncOutboxRecorder: SyncOutboxRecorder?,
    private val resolveV5CutoverConfig: suspend () -> V5CutoverConfig,
    private val onCheckAchievements: suspend (String) -> Unit
) {
    private suspend fun <T> runInTransaction(block: suspend () -> T): T {
        val db = database
        return if (db != null) {
            db.withTransaction { block() }
        } else {
            block()
        }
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
            val cutoverConfig = resolveV5CutoverConfig()
            val promptConcept = database?.conceptDao()?.getConceptById(conceptId)
            val ucsDao = database?.userCardStateDao()
            val existingUcs = ucsDao?.getState(conceptId, direction)
            val currentLearning = learningDao.getLearningState(conceptId, direction)

            // Atomic idempotency guard inside transaction: If this exact attempt was already recorded, return latest state with counters
            val existingAttempt = reviewSessionDao.getHistoryByAttemptId(reviewAttemptId)
            if (existingAttempt != null) {
                val curDiff = if (existingUcs == null) learningDao.getDifficultyState(conceptId, direction) else null
                val defaultDiff = promptConcept?.defaultDifficulty ?: VocabularyDifficulty.MEDIUM
                return@runInTransaction SubmitResult(
                    newStage = existingUcs?.stage ?: currentLearning?.stage ?: Stage.DAILY,
                    nextReviewDay = existingUcs?.nextReviewDay ?: currentLearning?.nextReviewDay,
                    newDifficulty = existingUcs?.difficulty ?: curDiff?.current ?: defaultDiff,
                    isCorrect = existingAttempt.isCorrect,
                    consecutiveCorrect = existingUcs?.difficultyConsecutiveCorrect ?: curDiff?.consecutiveCorrect ?: 0,
                    consecutiveWrong = existingUcs?.difficultyConsecutiveWrong ?: curDiff?.consecutiveWrong ?: 0,
                    lastReviewedDay = existingUcs?.lastReviewedDay ?: currentLearning?.lastReviewedDay,
                    sm2Repetitions = existingUcs?.sm2Repetitions ?: currentLearning?.sm2Repetitions ?: 0,
                    sm2EasinessFactor = existingUcs?.sm2EasinessFactor ?: currentLearning?.sm2EasinessFactor ?: Sm2Algorithm.DEFAULT_EASINESS_FACTOR,
                    sm2IntervalDays = existingUcs?.sm2IntervalDays ?: currentLearning?.sm2IntervalDays ?: 0,
                    fsrsStability = existingUcs?.fsrsStability ?: currentLearning?.fsrsStability ?: 0.0,
                    fsrsDifficulty = existingUcs?.fsrsDifficulty ?: currentLearning?.fsrsDifficulty ?: FsrsAlgorithm.DEFAULT_INITIAL_DIFFICULTY,
                    fsrsReps = existingUcs?.fsrsReps ?: currentLearning?.fsrsReps ?: 0,
                    fsrsLapses = existingUcs?.fsrsLapses ?: currentLearning?.fsrsLapses ?: 0,
                    fsrsState = existingUcs?.fsrsState ?: currentLearning?.fsrsState ?: 0
                )
            }

            val currentStage = existingUcs?.stage ?: currentLearning?.stage ?: Stage.DAILY
            val currentLastReviewedDay = existingUcs?.lastReviewedDay ?: currentLearning?.lastReviewedDay

            val finalStage: Stage
            val finalNextReviewDay: String?
            val finalLastReviewedDay: String
            var finalSm2Reps: Int = existingUcs?.sm2Repetitions ?: currentLearning?.sm2Repetitions ?: 0
            var finalSm2Ef: Double = existingUcs?.sm2EasinessFactor ?: currentLearning?.sm2EasinessFactor ?: Sm2Algorithm.DEFAULT_EASINESS_FACTOR
            var finalSm2Interval: Int = existingUcs?.sm2IntervalDays ?: currentLearning?.sm2IntervalDays ?: 0
            var finalFsrsStability: Double = existingUcs?.fsrsStability ?: currentLearning?.fsrsStability ?: 0.0
            var finalFsrsDifficulty: Double = existingUcs?.fsrsDifficulty ?: currentLearning?.fsrsDifficulty ?: FsrsAlgorithm.DEFAULT_INITIAL_DIFFICULTY
            var finalFsrsReps: Int = existingUcs?.fsrsReps ?: currentLearning?.fsrsReps ?: 0
            var finalFsrsLapses: Int = existingUcs?.fsrsLapses ?: currentLearning?.fsrsLapses ?: 0
            var finalFsrsState: Int = existingUcs?.fsrsState ?: currentLearning?.fsrsState ?: 0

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
                    lastReviewedDay = currentLastReviewedDay,
                    sm2IntervalDays = finalSm2Interval,
                    sm2Repetitions = finalSm2Reps
                )
                val effectiveRating = sm2Quality?.let { FsrsRating.fromSm2Quality(it) }
                    ?: FsrsRating.fromBoolean(isCorrect)
                val fsrsRes = FsrsAlgorithm.calculateNextReview(
                    currentState = curFsrs,
                    rating = effectiveRating,
                    lastReviewedDay = currentLastReviewedDay,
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
                    lastReviewedDay = currentLastReviewedDay,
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

            val updatedLearning = (currentLearning ?: LearningStateEntity(
                id = existingUcs?.id ?: UUID.randomUUID().toString(),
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
            if (cutoverConfig.legacyDualWrite) {
                learningDao.insertLearningState(updatedLearning)
                syncOutboxRecorder?.recordLearningState(updatedLearning)
            }

            val currentDiff = if (cutoverConfig.legacyDualWrite) learningDao.getDifficultyState(conceptId, direction) else null
            val defaultDiff = promptConcept?.defaultDifficulty ?: VocabularyDifficulty.MEDIUM
            val curDifficultyEnum = existingUcs?.difficulty ?: currentDiff?.current ?: defaultDiff
            val consecutiveCorrect = existingUcs?.difficultyConsecutiveCorrect ?: currentDiff?.consecutiveCorrect ?: 0
            val consecutiveWrong = existingUcs?.difficultyConsecutiveWrong ?: currentDiff?.consecutiveWrong ?: 0
            val hasReachedVeryHard = existingUcs?.hasReachedVeryHard
                ?: currentDiff?.hasReachedVeryHard
                ?: (defaultDiff == VocabularyDifficulty.VERY_HARD)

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

            val updatedDiff = (currentDiff ?: DifficultyStateEntity(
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
            if (cutoverConfig.legacyDualWrite) {
                learningDao.insertDifficultyState(updatedDiff)
                syncOutboxRecorder?.recordDifficultyState(updatedDiff)
            }

            // Shared Data Contract v2: canonical lazy single-write to user_card_state.
            ucsDao?.let { dao ->
                val mergedUcs = (existingUcs ?: UserCardStateEntity(
                    id = updatedLearning.id,
                    conceptId = conceptId,
                    direction = direction,
                    targetLanguage = if (direction == CardDirection.REVERSE) "es" else "fa",
                    promptLanguage = promptConcept?.languageCode ?: if (direction == CardDirection.REVERSE) "fa" else "es",
                    createdAt = now,
                    updatedAt = now,
                    rev = 0L
                )).copy(
                    promptLanguage = existingUcs?.promptLanguage
                        ?: promptConcept?.languageCode
                        ?: if (direction == CardDirection.REVERSE) "fa" else "es",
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
                dao.upsert(mergedUcs)
                syncOutboxRecorder?.recordUserCardState(mergedUcs)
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
        onCheckAchievements(sessionId)

        return submitResult
    }
}
