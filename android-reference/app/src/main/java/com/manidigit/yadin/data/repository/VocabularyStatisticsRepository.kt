package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.DayCountRaw
import com.manidigit.yadin.data.local.dao.DifficultyCount
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.dao.TranslationDao
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.StatisticsSummary
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map

internal class VocabularyStatisticsRepository(
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val translationDao: TranslationDao,
    private val currentDateFlow: Flow<String>,
    private val isBilingualReverseFlow: (CardDirection) -> Flow<Boolean>
) {
    fun getTotalCorrectReviewsCountFlow(direction: CardDirection? = null): Flow<Int> {
        return if (direction != null) {
            reviewSessionDao.getTotalCorrectReviewsCountFlow(direction)
        } else {
            reviewSessionDao.getTotalCorrectReviewsCountFlow()
        }
    }

    suspend fun getRecentDailyStats(days: Int = 14, direction: CardDirection? = null): List<DayCountRaw> {
        return if (direction != null) {
            reviewSessionDao.getRecentDailyStats(days, direction)
        } else {
            reviewSessionDao.getRecentDailyStats(days)
        }
    }

    fun getDifficultyBreakdownFlow(direction: CardDirection = CardDirection.NORMAL): Flow<Map<VocabularyDifficulty, Int>> {
        return combine(
            isBilingualReverseFlow(direction),
            translationDao.getActiveFaPromptCountFlow()
        ) { bilingualReverse, faCount -> bilingualReverse to faCount }
            .flatMapLatest { (bilingualReverse, faCount) ->
                if (bilingualReverse && faCount == 0) {
                    flowOf(VocabularyDifficulty.entries.associateWith { 0 })
                } else {
                    learningDao.getDifficultyBreakdownForPromptFlow(
                        direction = direction,
                        promptLanguage = if (bilingualReverse) "fa" else "es",
                        requireEsLink = if (bilingualReverse) 1 else 0
                    ).map { list ->
                        val map = list.associate { it.current to it.count }.toMutableMap()
                        VocabularyDifficulty.values().forEach { diff ->
                            if (!map.containsKey(diff)) map[diff] = 0
                        }
                        map
                    }
                }
            }
    }

    fun getStatisticsSummary(direction: CardDirection = CardDirection.NORMAL): Flow<StatisticsSummary> {
        return combine(
            currentDateFlow,
            isBilingualReverseFlow(direction),
            translationDao.getActiveFaPromptCountFlow()
        ) { today, bilingualReverse, faCount ->
            Triple(today, bilingualReverse, faCount)
        }.flatMapLatest { (today, bilingualReverse, faCount) ->
            data class AccountStatsHolder(
                val reviewedToday: Int,
                val totalReviews: Int,
                val currentStreak: Int,
                val bestStreak: Int,
                val activeDays: Int
            )
            // Account-wide stats (invariant to direction toggle, deduped by unique reviewAttemptId, independent of active concepts)
            val accountFlow: Flow<AccountStatsHolder> = combine(
                reviewSessionDao.getReviewCountForDayFlow(today),
                reviewSessionDao.getTotalReviewsCountFlow()
            ) { accountReviewedToday, accountTotalReviews ->
                val distinctDays = reviewSessionDao.getDistinctReviewedDays()
                AccountStatsHolder(
                    reviewedToday = accountReviewedToday,
                    totalReviews = accountTotalReviews,
                    currentStreak = ClockAndDayMath.calculateStreakDays(distinctDays, today),
                    bestStreak = ClockAndDayMath.calculateBestStreakDays(distinctDays, today),
                    activeDays = ClockAndDayMath.countDistinctActiveDays(distinctDays, today)
                )
            }

            if (bilingualReverse && faCount == 0) {
                return@flatMapLatest accountFlow.map { account ->
                    StatisticsSummary(
                        totalWords = 0,
                        activeWords = 0,
                        dailyStageCount = 0,
                        weeklyStageCount = 0,
                        monthlyStageCount = 0,
                        learnedStageCount = 0,
                        dueTodayCount = 0,
                        reviewedTodayCount = 0,
                        currentStreakDays = account.currentStreak,
                        totalReviewsCount = 0,
                        easyCount = 0,
                        mediumCount = 0,
                        hardCount = 0,
                        veryHardCount = 0,
                        dueDailyCount = 0,
                        dueWeeklyCount = 0,
                        dueMonthlyCount = 0,
                        availableLearnedCount = 0,
                        unpracticedCount = 0,
                        duePracticedCount = 0,
                        accountReviewedTodayCount = account.reviewedToday,
                        accountTotalReviewsCount = account.totalReviews,
                        bestStreakDays = account.bestStreak,
                        activeDaysCount = account.activeDays,
                        hasDirectionHistory = false,
                        isLoaded = true,
                        isCatalogReadyForDirection = false
                    )
                }
            }

            val promptLang = if (bilingualReverse) "fa" else "es"
            val requireEsLinkInt = if (bilingualReverse) 1 else 0

            data class StageCountsHolder(val daily: Int, val weekly: Int, val monthly: Int, val learned: Int)
            val stageCountsFlow: Flow<StageCountsHolder> = combine(
                learningDao.getCountByStageForPromptFlow(direction, Stage.DAILY, promptLang, requireEsLinkInt),
                learningDao.getCountByStageForPromptFlow(direction, Stage.WEEKLY, promptLang, requireEsLinkInt),
                learningDao.getCountByStageForPromptFlow(direction, Stage.MONTHLY, promptLang, requireEsLinkInt),
                learningDao.getCountByStageForPromptFlow(direction, Stage.LEARNED, promptLang, requireEsLinkInt)
            ) { daily, weekly, monthly, learned ->
                StageCountsHolder(daily, weekly, monthly, learned)
            }

            data class StageDuesHolder(val dueDaily: Int, val dueWeekly: Int, val dueMonthly: Int, val availLearned: Int)
            val stageDueFlow: Flow<StageDuesHolder> = combine(
                learningDao.getDueCountByStageFlow(direction, Stage.DAILY, today, promptLang, bilingualReverse),
                learningDao.getDueCountByStageFlow(direction, Stage.WEEKLY, today, promptLang, bilingualReverse),
                learningDao.getDueCountByStageFlow(direction, Stage.MONTHLY, today, promptLang, bilingualReverse),
                learningDao.getLearnedAvailableCountFlow(direction, today, promptLang, bilingualReverse)
            ) { dueDaily, dueWeekly, dueMonthly, availLearned ->
                StageDuesHolder(dueDaily, dueWeekly, dueMonthly, availLearned)
            }

            data class ReviewsHolder(
                val dueToday: Int,
                val duePracticed: Int,
                val reviewedToday: Int,
                val totalReviews: Int
            )
            val reviewsFlow: Flow<ReviewsHolder> = combine(
                learningDao.getDueCountFlow(direction, today, promptLang, bilingualReverse),
                learningDao.getPracticedDueCountFlow(direction, today, promptLang, bilingualReverse),
                reviewSessionDao.getReviewCountForDayFlow(today, direction),
                reviewSessionDao.getTotalReviewsCountFlow(direction)
            ) { dueToday, duePracticed, reviewedToday, totalReviews ->
                ReviewsHolder(dueToday, duePracticed, reviewedToday, totalReviews)
            }

            data class DirectionBundle(
                val stageCounts: StageCountsHolder,
                val stageDues: StageDuesHolder,
                val reviews: ReviewsHolder,
                val diffList: List<DifficultyCount>,
                val unstarted: Int
            )
            val directionFlow: Flow<DirectionBundle> = combine(
                stageCountsFlow,
                stageDueFlow,
                reviewsFlow,
                learningDao.getDifficultyBreakdownForPromptFlow(direction, promptLang, requireEsLinkInt),
                learningDao.getUnstartedCountForPromptFlow(direction, promptLang, requireEsLinkInt)
            ) { stageCounts, stageDues, reviews, diffList, unstarted ->
                DirectionBundle(stageCounts, stageDues, reviews, diffList, unstarted)
            }

            combine(accountFlow, directionFlow) { account, dir ->
                val daily = dir.stageCounts.daily
                val weekly = dir.stageCounts.weekly
                val monthly = dir.stageCounts.monthly
                val learned = dir.stageCounts.learned
                val totalWords = daily + weekly + monthly + learned
                val diffBreakdown = dir.diffList.associate { it.current to it.count }

                StatisticsSummary(
                    totalWords = totalWords,
                    activeWords = totalWords,
                    dailyStageCount = daily,
                    weeklyStageCount = weekly,
                    monthlyStageCount = monthly,
                    learnedStageCount = learned,
                    dueTodayCount = dir.reviews.dueToday,
                    reviewedTodayCount = dir.reviews.reviewedToday,
                    currentStreakDays = account.currentStreak,
                    totalReviewsCount = dir.reviews.totalReviews,
                    easyCount = diffBreakdown[VocabularyDifficulty.EASY] ?: 0,
                    mediumCount = diffBreakdown[VocabularyDifficulty.MEDIUM] ?: 0,
                    hardCount = diffBreakdown[VocabularyDifficulty.HARD] ?: 0,
                    veryHardCount = diffBreakdown[VocabularyDifficulty.VERY_HARD] ?: 0,
                    dueDailyCount = dir.stageDues.dueDaily,
                    dueWeeklyCount = dir.stageDues.dueWeekly,
                    dueMonthlyCount = dir.stageDues.dueMonthly,
                    availableLearnedCount = dir.stageDues.availLearned,
                    unpracticedCount = dir.unstarted,
                    duePracticedCount = dir.reviews.duePracticed,
                    accountReviewedTodayCount = account.reviewedToday,
                    accountTotalReviewsCount = account.totalReviews,
                    bestStreakDays = account.bestStreak,
                    activeDaysCount = account.activeDays,
                    hasDirectionHistory = dir.reviews.totalReviews > 0,
                    isLoaded = true,
                    isCatalogReadyForDirection = true
                )
            }
        }
    }

    fun getProgressScoreFlow(direction: CardDirection): Flow<Double> {
        return combine(
            isBilingualReverseFlow(direction),
            translationDao.getActiveFaPromptCountFlow()
        ) { bilingualReverse, faCount -> bilingualReverse to faCount }
            .flatMapLatest { (bilingualReverse, faCount) ->
                if (bilingualReverse && faCount == 0) {
                    flowOf(0.0)
                } else {
                    learningDao.getProgressScoreForPromptFlow(
                        direction = direction,
                        promptLanguage = if (bilingualReverse) "fa" else "es",
                        requireEsLink = if (bilingualReverse) 1 else 0
                    ).map { raw ->
                        if (raw.totalActive <= 0 || raw.totalScore == null) {
                            0.0
                        } else {
                            val score = raw.totalScore / raw.totalActive.toDouble()
                            Math.round(score * 10.0) / 10.0
                        }
                    }
                }
            }
    }

    fun getRecentDailyStatsFlow(direction: CardDirection? = null): Flow<List<DayCountRaw>> {
        return if (direction != null) {
            reviewSessionDao.getRecentDailyStatsFlow(90, direction)
        } else {
            reviewSessionDao.getRecentDailyStatsFlow(90)
        }
    }

    fun getPracticedWordsCountFlow(direction: CardDirection): Flow<Int> {
        return combine(
            isBilingualReverseFlow(direction),
            translationDao.getActiveFaPromptCountFlow()
        ) { bilingualReverse, faCount -> bilingualReverse to faCount }
            .flatMapLatest { (bilingualReverse, faCount) ->
                if (bilingualReverse && faCount == 0) {
                    flowOf(0)
                } else {
                    learningDao.getPracticedWordsCountForPromptFlow(
                        direction = direction,
                        promptLanguage = if (bilingualReverse) "fa" else "es",
                        requireEsLink = if (bilingualReverse) 1 else 0
                    )
                }
            }
    }
}
