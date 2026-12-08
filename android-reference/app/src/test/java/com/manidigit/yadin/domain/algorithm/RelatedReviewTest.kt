package com.manidigit.yadin.domain.algorithm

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
}
