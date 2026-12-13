package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.VocabularyRelationEntry
import com.manidigit.yadin.domain.model.deduplicateByRelatedConcept
import org.junit.Assert.assertEquals
import org.junit.Test

class RelatedReviewTest {
    @Test
    fun preservesQueueAndPriorityTiersWithoutUsingMembersAsAnchors() {
        val queue = listOf("a", "b", "c", "d", "e")
        val edges = mapOf(
            "a" to mapOf("c" to 0.9, "e" to 0.9, "outside" to 1.0),
            "c" to mapOf("d" to 1.0)
        )
        val priority: (String) -> Int = { if (it == "e") 1 else 0 }
        assertEquals(listOf("a", "c", "b", "d", "e"), RelatedReview.order(queue, edges, priority))
        assertEquals(queue, RelatedReview.order(queue, edges, priority, count = 0))
    }

    @Test
    fun capsClusterSizeAndKeepsEveryCard() {
        val queue = listOf("a", "b", "c", "d", "e", "f", "g", "h")
        val edges = mapOf("a" to queue.drop(2).associateWith { 0.8 })
        assertEquals(
            listOf("a", "c", "d", "e", "f", "g", "b", "h"),
            RelatedReview.order(queue, edges, { 0 }, count = 7)
        )
    }

    @Test
    fun deduplicatesMultipleEdgesToSameRelatedConceptBySpecificityAndSource() {
        val entries = listOf(
            VocabularyRelationEntry(
                id = "rel-used",
                relatedSourceText = "Hacer",
                relationType = RelationType.USED_IN,
                confidence = 0.88,
                sourceConceptId = "haces-id",
                targetConceptId = "hacer-id",
                isIncoming = false,
                source = "SEED"
            ),
            VocabularyRelationEntry(
                id = "rel-inflected",
                relatedSourceText = "Hacer",
                relationType = RelationType.INFLECTED_FORM,
                confidence = 0.94,
                sourceConceptId = "haces-id",
                targetConceptId = "hacer-id",
                isIncoming = false,
                source = "SEED",
                note = "صرف فعل"
            ),
            VocabularyRelationEntry(
                id = "rel-seed-poder",
                relatedSourceText = "Poder",
                relationType = RelationType.RELATED_TO,
                confidence = 0.90,
                sourceConceptId = "haces-id",
                targetConceptId = "poder-id",
                isIncoming = false,
                source = "SEED"
            ),
            VocabularyRelationEntry(
                id = "rel-user-poder",
                relatedSourceText = "Poder",
                relationType = RelationType.CONTRAST,
                confidence = 1.0,
                sourceConceptId = "poder-id",
                targetConceptId = "haces-id",
                isIncoming = true,
                source = "USER"
            )
        )

        val deduped = entries.deduplicateByRelatedConcept()
        assertEquals(2, deduped.size)
        val hacerRel = deduped.first { it.targetConceptId == "hacer-id" }
        assertEquals(RelationType.INFLECTED_FORM, hacerRel.relationType)
        val poderRel = deduped.first { it.sourceConceptId == "poder-id" || it.targetConceptId == "poder-id" }
        assertEquals("USER", poderRel.source)
        assertEquals(RelationType.CONTRAST, poderRel.relationType)
    }
}
