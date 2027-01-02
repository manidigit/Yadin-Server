package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.entity.*
import com.manidigit.yadin.domain.model.*
import org.junit.Assert.*
import org.junit.Test

class OfflineCatalogUpgradeTest {
    @Test fun upgradeDoesNotMergePersonalHomonymsOrDiscardPracticedDirections() {
        val word = ConceptEntity("es1", EntryType.WORD, null, true, 1L, 1L, null, false, scope = "global")
        val own = word.copy(id = "mine", scope = "personal")
        val term = ContentEntity("a", "es1", "es", "dar", "dar", null, 0)
        val states = listOf(CardDirection.NORMAL, CardDirection.REVERSE).map {
            LearningStateEntity(id = it.name, conceptId = "es1", direction = it,
                stage = Stage.DAILY, nextReviewDay = "2027-01-09", lastReviewedDay = "2027-01-08", createdAt = 1L, updatedAt = 2L)
        }
        val plan = SeedConceptMigrationPlanner.buildPlan(
            mapOf(word.id to word, own.id to own), states, emptyList(), emptyList(),
            listOf(term, term.copy(id = "b", conceptId = own.id)), emptyList(), null,
            mutableListOf(word.copy(priorityStage = 4)), mutableListOf(term), mutableListOf(),
            mutableListOf(), emptySet(), stableCatalog = true)
        assertTrue(plan.obsoleteToDelete.isEmpty())
        assertTrue(plan.duplicateToTargetSeedMap.isEmpty())
        assertEquals(setOf("mine", "es1"), plan.activeExistingConceptIds)
        assertEquals(states.map { it.conceptId to it.direction }.toSet(), plan.practicedLearningKeys)
        assertTrue(plan.migratedLearningStates.isEmpty())
    }
}
