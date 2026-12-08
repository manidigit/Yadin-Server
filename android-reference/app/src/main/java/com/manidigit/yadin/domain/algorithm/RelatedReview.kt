package com.manidigit.yadin.domain.algorithm

object RelatedReview {
    private const val MAX_RELATED = 5
    private const val LOOK_AHEAD = 8

    fun priority(nextReviewDay: String?, today: String): Int = when {
        nextReviewDay.isNullOrEmpty() -> 2
        nextReviewDay < today -> 0
        nextReviewDay == today -> 1
        else -> 2
    }

    fun relationScore(type: String, confidence: Double): Double {
        if (type in setOf("SYNONYM", "CONTRAST", "HOMOPHONE", "PARONYM_CONTRAST")) return 0.0
        val certainty = if (confidence.isFinite()) confidence.coerceIn(0.0, 1.0) else 0.5
        return when (type) {
            "DERIVED_FROM", "INFLECTED_FORM", "USED_IN" -> 0.6 + 0.3 * certainty
            else -> 0.4 + 0.3 * certainty
        }
    }

    private data class Candidate(val id: String, val position: Int, val score: Double)

    fun order(
        queue: List<String>,
        scores: Map<String, Map<String, Double>>,
        priority: (String) -> Int,
        count: Int = 3
    ): List<String> {
        val size = count.coerceIn(0, MAX_RELATED)
        if (queue.size < 2 || size == 0) return queue
        val pending = queue.toMutableList()
        return buildList(queue.size) {
            while (pending.isNotEmpty()) {
                val anchor = pending.removeAt(0)
                add(anchor)
                val neighbors = scores[anchor] ?: continue
                val tier = priority(anchor)
                val candidates = pending.take(LOOK_AHEAD)
                    .takeWhile { priority(it) == tier }
                    .mapIndexedNotNull { index, id ->
                        neighbors[id]?.takeIf { it > 0 }?.let { Candidate(id, index, it) }
                    }
                    .sortedWith(compareByDescending<Candidate> { it.score }.thenBy { it.position })
                    .take(size)
                for (candidate in candidates) {
                    pending.remove(candidate.id)
                    add(candidate.id)
                }
            }
        }
    }
}
