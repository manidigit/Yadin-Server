package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.entity.AchievementEntity
import com.manidigit.yadin.data.sync.SyncOutboxRecorder
import com.manidigit.yadin.domain.model.AchievementId
import com.manidigit.yadin.domain.time.ClockAndDayMath

/**
 * Evaluates and persists achievement progress and unlocks across all five tier groups,
 * recording changed entries in the sync outbox when available.
 * Extracted from ReviewRepository for single-responsibility modularity.
 */
internal class ReviewAchievementEvaluator(
    private val achievementDao: AchievementDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val syncOutboxRecorder: SyncOutboxRecorder?
) {
    suspend fun checkAchievements() {
        val defaultAchievements = AchievementId.values().map {
            AchievementEntity(id = it.name, unlockedAt = null, progress = 0)
        }
        achievementDao.insertAchievements(defaultAchievements)
        val existingMap = achievementDao.getAllAchievements().associateBy { it.id }

        val today = ClockAndDayMath.todayDayString()
        val distinctDays = reviewSessionDao.getDistinctReviewedDays()
        val streak = ClockAndDayMath.calculateStreakDays(distinctDays, today)
        val practicedCount = learningDao.getTotalPracticedWordsCount()
        val learnedCount = learningDao.getTotalLearnedWordsCount()
        val hardMastered = learningDao.getMasteredHardWordsCount()
        val perfectQuizCount = reviewSessionDao.getPerfectQuizSessionsCount(minQuestions = 5)

        suspend fun syncTierGroup(tiers: List<AchievementId>, currentValue: Int) {
            for (ach in tiers) {
                val target = ach.threshold
                val clampedProgress = currentValue.coerceAtMost(target)
                val existing = existingMap[ach.name]
                var changed = false
                if (currentValue >= target) {
                    if (existing?.unlockedAt == null) {
                        achievementDao.unlock(ach.name)
                        changed = true
                    }
                }
                if (existing == null || existing.progress != clampedProgress) {
                    achievementDao.updateProgress(ach.name, clampedProgress)
                    changed = true
                }
                if (changed && syncOutboxRecorder != null) {
                    achievementDao.getAchievement(ach.name)?.let { fresh ->
                        syncOutboxRecorder.recordAchievement(fresh)
                    }
                }
            }
        }

        // ۱. رگبار و مداومت (STREAK)
        syncTierGroup(
            listOf(
                AchievementId.STREAK_3_DAYS,
                AchievementId.STREAK_7_DAYS,
                AchievementId.STREAK_30_DAYS,
                AchievementId.STREAK_100_DAYS
            ),
            streak
        )

        // ۲. دایره کلمات (VOCABULARY)
        syncTierGroup(
            listOf(
                AchievementId.FIRST_TEN_WORDS,
                AchievementId.VOCABULARY_BUILDER,
                AchievementId.VOCABULARY_MASTER,
                AchievementId.VOCABULARY_LEGEND
            ),
            practicedCount
        )

        // ۳. تثبیت لایتنر و حافظه دائمی (RETENTION)
        syncTierGroup(
            listOf(
                AchievementId.LONG_TERM_MEMORY,
                AchievementId.RETENTION_SILVER,
                AchievementId.RETENTION_GOLD,
                AchievementId.RETENTION_PLATINUM
            ),
            learnedCount
        )

        // ۴. کلمات سخت (HARD_WORDS)
        syncTierGroup(
            listOf(
                AchievementId.HARD_MASTER,
                AchievementId.HARD_SILVER,
                AchievementId.HARD_GOLD,
                AchievementId.HARD_PLATINUM
            ),
            hardMastered
        )

        // ۵. مهارت کوییز (QUIZ)
        syncTierGroup(
            listOf(
                AchievementId.QUIZ_ACE,
                AchievementId.QUIZ_SILVER,
                AchievementId.QUIZ_GOLD,
                AchievementId.QUIZ_PLATINUM
            ),
            perfectQuizCount
        )
    }
}
