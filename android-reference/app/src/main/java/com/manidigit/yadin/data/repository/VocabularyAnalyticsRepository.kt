package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.dao.TranslationDao
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.CategoryMasteryItem
import com.manidigit.yadin.domain.model.RetentionMetrics
import com.manidigit.yadin.domain.model.ReviewForecastItem
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.StudyHourBucket
import com.manidigit.yadin.domain.model.StudyHourSlot
import com.manidigit.yadin.domain.time.ClockAndDayMath
import java.time.Instant
import java.time.ZoneId
import kotlin.math.roundToInt

/**
 * Direction-agnostic and language-agnostic vocabulary analytics queries
 * (retention metrics, due forecast, study hour buckets, category mastery).
 */
internal class VocabularyAnalyticsRepository(
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val translationDao: TranslationDao,
    private val isBilingualReverseActive: suspend (CardDirection) -> Boolean
) {
    suspend fun getRetentionMetrics(direction: CardDirection): RetentionMetrics {
        val bilingualReverse = isBilingualReverseActive(direction)
        if (bilingualReverse && translationDao.getActiveFaPromptCount() == 0) {
            return RetentionMetrics(
                retentionScore = 0,
                totalWords = 0,
                practicedWords = 0,
                learnedWords = 0,
                monthlyWords = 0,
                weeklyWords = 0,
                dailyWords = 0,
                unreviewedWords = 0,
                hasSamples = false,
                isCatalogEmpty = true,
                youngRetentionScore = null,
                matureRetentionScore = null
            )
        }
        val promptLang = if (bilingualReverse) "fa" else "es"
        val requireEsLink = if (bilingualReverse) 1 else 0
        val totalActive = conceptDao.getActiveConceptCountForPrompt(promptLang, requireEsLink)
        if (totalActive <= 0) {
            return RetentionMetrics(
                retentionScore = 0,
                totalWords = 0,
                practicedWords = 0,
                learnedWords = 0,
                monthlyWords = 0,
                weeklyWords = 0,
                dailyWords = 0,
                unreviewedWords = 0,
                hasSamples = false,
                isCatalogEmpty = true,
                youngRetentionScore = null,
                matureRetentionScore = null
            )
        }
        val learned = learningDao.getCountByStageForPrompt(direction, Stage.LEARNED, promptLang, requireEsLink)
        val monthly = learningDao.getCountByStageForPrompt(direction, Stage.MONTHLY, promptLang, requireEsLink)
        val weekly = learningDao.getCountByStageForPrompt(direction, Stage.WEEKLY, promptLang, requireEsLink)
        val practicedDaily = learningDao.getPracticedCountByStageForPrompt(direction, Stage.DAILY, promptLang, requireEsLink)
        val practiced = learned + monthly + weekly + practicedDaily
        val unreviewed = (totalActive - practiced).coerceAtLeast(0)

        val weightedScore = if (practiced > 0) {
            val raw = (learned * 100.0 + monthly * 80.0 + weekly * 60.0 + practicedDaily * 35.0) / totalActive
            raw.roundToInt().coerceIn(0, 100)
        } else 0
        val youngCount = weekly + practicedDaily
        val youngScore = if (youngCount > 0) {
            ((weekly * 60.0 + practicedDaily * 35.0) / youngCount).roundToInt().coerceIn(0, 100)
        } else null
        val matureCount = learned + monthly
        val matureScore = if (matureCount > 0) {
            ((learned * 100.0 + monthly * 80.0) / matureCount).roundToInt().coerceIn(0, 100)
        } else null

        return RetentionMetrics(
            retentionScore = weightedScore,
            totalWords = totalActive,
            practicedWords = practiced,
            learnedWords = learned,
            monthlyWords = monthly,
            weeklyWords = weekly,
            dailyWords = practicedDaily,
            unreviewedWords = unreviewed,
            hasSamples = practiced > 0,
            isCatalogEmpty = false,
            youngRetentionScore = youngScore,
            matureRetentionScore = matureScore
        )
    }

    suspend fun getUpcomingDueForecast(direction: CardDirection): List<ReviewForecastItem> {
        val today = ClockAndDayMath.todayDayString()
        val day1 = ClockAndDayMath.addDays(today, 1)
        val day3 = ClockAndDayMath.addDays(today, 3)
        val day7 = ClockAndDayMath.addDays(today, 7)

        val bilingualReverse = isBilingualReverseActive(direction)
        if (bilingualReverse && translationDao.getActiveFaPromptCount() == 0) {
            return listOf(
                ReviewForecastItem(dayOffset = 1, dayString = day1, dueCount = 0),
                ReviewForecastItem(dayOffset = 3, dayString = day3, dueCount = 0),
                ReviewForecastItem(dayOffset = 7, dayString = day7, dueCount = 0)
            )
        }
        val promptLang = if (bilingualReverse) "fa" else "es"
        val requireEsLink = if (bilingualReverse) 1 else 0

        val overdueCount = learningDao.getOverduePracticedCountForPrompt(direction, today, promptLang, requireEsLink)
        val scheduledList = learningDao.getScheduledReviewsByDayForPrompt(direction, day1, day7, promptLang, requireEsLink)
        val scheduledMap = scheduledList.associateBy { it.nextReviewDay }

        val tomorrowCount = overdueCount + (scheduledMap[day1]?.count ?: 0)

        var next3DaysCount = overdueCount
        for (i in 1..3) {
            val d = ClockAndDayMath.addDays(today, i)
            next3DaysCount += scheduledMap[d]?.count ?: 0
        }

        var next7DaysCount = overdueCount
        for (i in 1..7) {
            val d = ClockAndDayMath.addDays(today, i)
            next7DaysCount += scheduledMap[d]?.count ?: 0
        }

        return listOf(
            ReviewForecastItem(dayOffset = 1, dayString = day1, dueCount = tomorrowCount),
            ReviewForecastItem(dayOffset = 3, dayString = day3, dueCount = next3DaysCount),
            ReviewForecastItem(dayOffset = 7, dayString = day7, dueCount = next7DaysCount)
        )
    }

    suspend fun getStudyHourBuckets(direction: CardDirection? = null): List<StudyHourBucket> {
        val history = if (direction != null) {
            reviewSessionDao.getRecentReviewTimestamps(2000, direction)
        } else {
            reviewSessionDao.getRecentReviewTimestamps(2000)
        }
        val zone = ZoneId.systemDefault()

        val buckets = StudyHourSlot.entries.associateWith {
            mutableListOf<Boolean>()
        }

        for (item in history) {
            val hour = try {
                Instant.ofEpochMilli(item.reviewedAt).atZone(zone).hour
            } catch (_: Exception) {
                12
            }
            val slot = when (hour) {
                in 6..11 -> StudyHourSlot.MORNING
                in 12..16 -> StudyHourSlot.AFTERNOON
                in 17..20 -> StudyHourSlot.EVENING
                else -> StudyHourSlot.NIGHT
            }
            buckets[slot]?.add(item.isCorrect)
        }

        return StudyHourSlot.entries.map { slot ->
            val list = buckets[slot] ?: emptyList()
            val total = list.size
            val correct = list.count { it }
            val acc = if (total > 0) ((correct.toFloat() / total) * 100).toInt() else 0
            StudyHourBucket(
                slot = slot,
                reviewCount = total,
                correctCount = correct,
                accuracyPercent = acc
            )
        }
    }

    suspend fun getCategoryMasteryBreakdown(direction: CardDirection): List<CategoryMasteryItem> {
        val bilingualReverse = isBilingualReverseActive(direction)
        if (bilingualReverse && translationDao.getActiveFaPromptCount() == 0) {
            return emptyList()
        }
        val raw = conceptDao.getCategoryMasteryRawForPrompt(
            direction = direction,
            promptLanguage = if (bilingualReverse) "fa" else "es",
            requireEsLink = if (bilingualReverse) 1 else 0
        )
        return raw.map { r ->
            val pct = if (r.totalWords > 0) ((r.learnedWords.toFloat() / r.totalWords) * 100).toInt() else 0
            CategoryMasteryItem(
                categoryId = r.categoryId,
                categoryName = r.categoryName,
                totalWords = r.totalWords,
                learnedWords = r.learnedWords,
                masteryPercent = pct
            )
        }
    }
}
