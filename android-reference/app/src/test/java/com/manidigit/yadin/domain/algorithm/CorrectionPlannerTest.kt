package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CorrectionPlannerTest {
    private var counter = 0
    private val newId = { "id${counter++}" }

    private val source = listOf(
        LearningStateEntity(
            id = "a",
            conceptId = "S",
            direction = CardDirection.NORMAL,
            stage = Stage.WEEKLY,
            lastReviewedDay = "2026-12-10",
            sm2Repetitions = 5
        ),
        LearningStateEntity(id = "b", conceptId = "S", direction = CardDirection.REVERSE)
    )

    @Test
    fun copiesOnlyPracticedSourceDirections() {
        val existing = listOf(LearningStateEntity(id = "x", conceptId = "T", direction = CardDirection.REVERSE))
        val result = CorrectionPlanner.copyLearning(source, existing, "T", newId, 99L)
        assertEquals(1, result.size)
        assertEquals(CardDirection.NORMAL, result[0].direction)
        assertEquals("T", result[0].conceptId)
        assertEquals(5, result[0].sm2Repetitions)
    }

    @Test
    fun replacesUnpracticedDefaultRoomRowsKeepingTargetRowId() {
        val existing = listOf(
            LearningStateEntity(
                id = "target-normal-default",
                conceptId = "T",
                direction = CardDirection.NORMAL,
                stage = Stage.DAILY,
                lastReviewedDay = null,
                sm2Repetitions = 0,
                fsrsReps = 0,
                createdAt = 123L
            ),
            LearningStateEntity(
                id = "target-reverse-default",
                conceptId = "T",
                direction = CardDirection.REVERSE,
                stage = Stage.DAILY,
                lastReviewedDay = null
            )
        )
        val result = CorrectionPlanner.copyLearning(source, existing, "T", newId, 999L)
        assertEquals(1, result.size)
        assertEquals("target-normal-default", result[0].id)
        assertEquals("T", result[0].conceptId)
        assertEquals(Stage.WEEKLY, result[0].stage)
        assertEquals(5, result[0].sm2Repetitions)
        assertEquals(123L, result[0].createdAt)
        assertEquals(999L, result[0].updatedAt)
    }

    @Test
    fun neverOverwritesPracticedTargetHistory() {
        val existing = listOf(
            LearningStateEntity(
                id = "t1",
                conceptId = "T",
                direction = CardDirection.NORMAL,
                stage = Stage.MONTHLY,
                lastReviewedDay = "2026-12-12",
                sm2Repetitions = 2
            )
        )
        assertTrue(CorrectionPlanner.copyLearning(source, existing, "T", newId, 1L).isEmpty())
    }

    @Test
    fun difficultyReplacesOnlyUntouchedDefaultAndSkipsUntouchedSource() {
        val srcDiff = listOf(
            DifficultyStateEntity(
                id = "d1",
                conceptId = "S",
                direction = CardDirection.NORMAL,
                current = VocabularyDifficulty.HARD,
                consecutiveWrong = 2,
                hasReachedVeryHard = true
            ),
            DifficultyStateEntity(
                id = "d2",
                conceptId = "S",
                direction = CardDirection.REVERSE,
                current = VocabularyDifficulty.MEDIUM
            )
        )
        val targetDefault = listOf(
            DifficultyStateEntity(
                id = "target-diff-default",
                conceptId = "T",
                direction = CardDirection.NORMAL,
                current = VocabularyDifficulty.EASY
            )
        )
        val copied = CorrectionPlanner.copyDifficulty(
            source = srcDiff,
            existing = targetDefault,
            targetId = "T",
            newId = newId,
            now = 77L,
            practicedSourceDirections = setOf(CardDirection.NORMAL),
            practicedExistingDirections = emptySet()
        )
        assertEquals(1, copied.size)
        assertEquals("target-diff-default", copied[0].id)
        assertEquals(VocabularyDifficulty.HARD, copied[0].current)
        assertTrue(copied[0].hasReachedVeryHard)

        val practicedTarget = listOf(
            DifficultyStateEntity(
                id = "target-diff-practiced",
                conceptId = "T",
                direction = CardDirection.NORMAL,
                current = VocabularyDifficulty.EASY,
                consecutiveCorrect = 1
            )
        )
        assertTrue(
            CorrectionPlanner.copyDifficulty(
                source = srcDiff,
                existing = practicedTarget,
                targetId = "T",
                newId = newId,
                now = 77L,
                practicedSourceDirections = setOf(CardDirection.NORMAL),
                practicedExistingDirections = setOf(CardDirection.NORMAL)
            ).isEmpty()
        )
    }

    @Test
    fun focusIsCopiedOnlyWhenSourceIsFocusedAndTargetHasNone() {
        val focus = FocusConceptEntity(conceptId = "S", isFocused = true, priority = 2)
        val unfocused = FocusConceptEntity(conceptId = "S", isFocused = false, priority = 2)
        assertEquals(2, CorrectionPlanner.copyFocus(focus, null, "T", 5L)?.priority)
        assertNull(CorrectionPlanner.copyFocus(unfocused, null, "T", 5L))
        assertNull(CorrectionPlanner.copyFocus(focus, FocusConceptEntity(conceptId = "T"), "T", 5L))
        assertNull(CorrectionPlanner.copyFocus(null, null, "T", 5L))
    }

    @Test
    fun looseSpanishMatchHandlesPunctuationAndAccents() {
        assertTrue(CorrectionPlanner.looseSpanishMatch("¡Buenos días!", "buenos días"))
        assertTrue(CorrectionPlanner.looseSpanishMatch("la alerta amarilla", "Alerta amarilla / naranja", "la alerta amarilla"))
        assertFalse(CorrectionPlanner.looseSpanishMatch("la manzana", "buenos días"))
    }
}
