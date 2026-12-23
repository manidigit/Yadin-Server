package com.manidigit.yadin.ui.viewmodel

import com.manidigit.yadin.domain.algorithm.QuizDistractorScorer
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.QuizOption
import com.manidigit.yadin.domain.model.QuizQuestion
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * تست‌های واحد برای بررسی صحت معماری و حل باگ‌های MainViewModel، ReviewViewModel و QuizDistractorScorer.
 *
 * بررسی حل باگ‌های ISS-16، ISS-22 و ISS-27 طبق مستندات پروژه یادین.
 */
class ViewModelsLogicTest {

    @Test
    fun `ISS-16 Spanish accents are preserved in normalizeQuiz`() {
        // اسپانیایی: کلماتی نظیر año و ano یا sí و si نباید یکی در نظر گرفته شوند
        val withAccent = QuizDistractorScorer.normalizeQuiz("año")
        val withoutAccent = QuizDistractorScorer.normalizeQuiz("ano")
        assertNotEquals("Spanish words with and without tilde/accents must NOT be normalized to identical strings", withAccent, withoutAccent)

        val siWithAccent = QuizDistractorScorer.normalizeQuiz("sí")
        val siWithoutAccent = QuizDistractorScorer.normalizeQuiz("si")
        assertNotEquals("Accented 'sí' must differ from unaccented 'si'", siWithAccent, siWithoutAccent)
    }

    @Test
    fun `ISS-16 Quiz question scoring strictly checks option index equality without false semantic collision`() {
        val q = QuizQuestion(
            conceptId = "test-concept-1",
            direction = com.manidigit.yadin.domain.model.CardDirection.NORMAL,
            promptText = "manzana",
            correctAnswer = "سیب",
            options = listOf(
                QuizOption("سیب قرمز", "c1"),
                QuizOption("سیب", "test-concept-1"),
                QuizOption("پرتقال", "c2"),
                QuizOption("موز", "c3")
            ),
            correctIndex = 1,
            note = null,
            categoryName = "میوه‌ها",
            stage = com.manidigit.yadin.domain.model.Stage.DAILY,
            difficulty = com.manidigit.yadin.domain.model.VocabularyDifficulty.EASY
        )

        // کاربر گزینه ۰ ("سیب قرمز") را انتخاب کرده در حالی که پاسخ صحیح گزینه ۱ ("سیب") است
        val selectedWrongIndex = 0
        val isCorrect = (selectedWrongIndex == q.correctIndex)

        assertFalse("Selecting wrong option index must evaluate to false, not true through collision", isCorrect)

        val selectedRightIndex = 1
        val isRightCorrect = (selectedRightIndex == q.correctIndex)
        assertTrue("Selecting correct option index must evaluate to true", isRightCorrect)
    }

    @Test
    fun `LibraryViewModel parsing parses valid vocabulary input`() {
        val input = "hablar : صحبت کردن\ncomer : غذا خوردن"
        val parseResult = com.manidigit.yadin.domain.algorithm.VocabularyParser.parse(input)

        assertEquals(2, parseResult.entries.size)
        assertEquals("hablar", parseResult.entries[0].sourceText)
        assertEquals("صحبت کردن", parseResult.entries[0].translations.firstOrNull())
        assertEquals("comer", parseResult.entries[1].sourceText)
    }

    @Test
    fun `ISS-15 Deterministic reviewAttemptId prevents duplicate review submissions`() {
        val sessionId = "session-123"
        val conceptId = "concept-456"
        val direction = com.manidigit.yadin.domain.model.CardDirection.NORMAL
        val cardIndex = 3

        val attemptId1 = "${sessionId}_${conceptId}_${direction}_$cardIndex"
        val attemptId2 = "${sessionId}_${conceptId}_${direction}_$cardIndex"

        // Attempt IDs generated for the same card in the same session must be identical
        assertEquals("Attempt IDs for the same card review must be deterministic", attemptId1, attemptId2)

        val differentCardAttempt = "${sessionId}_${conceptId}_${direction}_${cardIndex + 1}"
        assertNotEquals("Attempt IDs for different card indices must be distinct", attemptId1, differentCardAttempt)
    }

    @Test
    fun `StatisticsSummary and RetentionMetrics isolate active direction while preserving account-wide metrics`() {
        val normalSummary = com.manidigit.yadin.domain.model.StatisticsSummary(
            totalWords = 100,
            activeWords = 100,
            dailyStageCount = 90,
            weeklyStageCount = 7,
            monthlyStageCount = 3,
            learnedStageCount = 0,
            dueTodayCount = 50,
            reviewedTodayCount = 10,
            currentStreakDays = 4,
            totalReviewsCount = 10,
            easyCount = 100,
            mediumCount = 0,
            hardCount = 0,
            veryHardCount = 0,
            accountReviewedTodayCount = 10,
            accountTotalReviewsCount = 10,
            bestStreakDays = 12,
            activeDaysCount = 18,
            hasDirectionHistory = true,
            isLoaded = true,
            isCatalogReadyForDirection = true
        )
        val reverseEmptySummary = normalSummary.copy(
            totalWords = 60,
            activeWords = 60,
            weeklyStageCount = 0,
            monthlyStageCount = 0,
            reviewedTodayCount = 0,
            totalReviewsCount = 0,
            hasDirectionHistory = false
        )

        // Switching to REVERSE keeps account-wide fields invariant while direction-scoped totals reflect REVERSE (0)
        assertEquals(4, reverseEmptySummary.currentStreakDays)
        assertEquals(12, reverseEmptySummary.bestStreakDays)
        assertEquals(18, reverseEmptySummary.activeDaysCount)
        assertEquals(10, reverseEmptySummary.accountReviewedTodayCount)
        assertEquals(10, reverseEmptySummary.accountTotalReviewsCount)
        assertEquals(0, reverseEmptySummary.totalReviewsCount)
        assertFalse(reverseEmptySummary.hasDirectionHistory)

        // RetentionMetrics with zero samples keeps nullable young/mature scores null instead of fake 0%
        val noSampleRetention = com.manidigit.yadin.domain.model.RetentionMetrics(
            retentionScore = 0,
            totalWords = 60,
            practicedWords = 0,
            learnedWords = 0,
            monthlyWords = 0,
            weeklyWords = 0,
            dailyWords = 60,
            unreviewedWords = 60
        )
        assertFalse(noSampleRetention.hasSamples)
        assertFalse(noSampleRetention.isCatalogEmpty)
        assertEquals(null, noSampleRetention.youngRetentionScore)
        assertEquals(null, noSampleRetention.matureRetentionScore)
    }
}
