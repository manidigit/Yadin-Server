package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CorrectionPlannerTest {
    private var counter = 0
    private val newId = { "id${counter++}" }

    private val source = listOf(
        LearningStateEntity(id = "a", conceptId = "S", direction = CardDirection.NORMAL, sm2Repetitions = 5),
        LearningStateEntity(id = "b", conceptId = "S", direction = CardDirection.REVERSE)
    )

    @Test
    fun copiesOnlyMissingDirections() {
        val existing = listOf(LearningStateEntity(id = "x", conceptId = "T", direction = CardDirection.REVERSE))
        val result = CorrectionPlanner.copyLearning(source, existing, "T", newId, 99L)
        assertEquals(1, result.size)
        assertEquals(CardDirection.NORMAL, result[0].direction)
        assertEquals("T", result[0].conceptId)
        assertEquals(5, result[0].sm2Repetitions)
    }

    @Test
    fun neverOverwritesExistingHistory() {
        val existing = source.map { it.copy(conceptId = "T") }
        assertTrue(CorrectionPlanner.copyLearning(source, existing, "T", newId, 1L).isEmpty())
    }

    @Test
    fun focusIsCopiedOnlyWhenTargetHasNone() {
        val focus = FocusConceptEntity(conceptId = "S", priority = 2)
        assertEquals(2, CorrectionPlanner.copyFocus(focus, null, "T", 5L)?.priority)
        assertNull(CorrectionPlanner.copyFocus(focus, FocusConceptEntity(conceptId = "T"), "T", 5L))
        assertNull(CorrectionPlanner.copyFocus(null, null, "T", 5L))
    }
}
