package com.manidigit.yadin.data.repository

import com.manidigit.yadin.domain.algorithm.QuizDistractorScorer
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.ReviewCard
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import kotlin.random.Random

/**
 * Pure, language-agnostic distractor candidate pooling, sampling, confusability scoring,
 * and collision-relaxed 3-distractor selection helper for 4-option quizzes.
 */
internal object ReviewQuizQuestionBuilder {
    data class DistractorPoolItem(
        val conceptId: String,
        val text: String,
        val categoryId: String?,
        val categoryIds: Set<String>,
        val entryType: EntryType,
        val difficulty: VocabularyDifficulty,
        val semantic: QuizDistractorScorer.PrecomputedSemantic
    )

    data class ScoredCandidate(
        val poolItem: DistractorPoolItem,
        val confusabilityScore: Double
    )

    fun sampleDistinctIndices(size: Int, count: Int, rng: Random): List<Int> {
        if (size <= 0 || count <= 0) return emptyList()
        if (size <= count) return (0 until size).toList()
        val picked = HashSet<Int>(count * 2)
        val result = ArrayList<Int>(count)
        while (result.size < count) {
            val idx = rng.nextInt(size)
            if (picked.add(idx)) {
                result.add(idx)
            }
        }
        return result
    }

    fun selectDistractorsForCard(
        card: ReviewCard,
        quizLevel: QuizLevel,
        correctSemantic: QuizDistractorScorer.PrecomputedSemantic,
        cardCategories: Set<String>,
        cardEntryType: EntryType,
        cardPrimaryCategory: String?,
        shuffledPool: List<DistractorPoolItem>,
        poolByCategory: Map<String, List<DistractorPoolItem>>,
        poolByEntryType: Map<EntryType, List<DistractorPoolItem>>,
        usedDistractorCounts: Map<String, Int>,
        rng: Random,
        isCollidingWithCard: (DistractorPoolItem) -> Boolean
    ): List<DistractorPoolItem> {
        fun sharesCardCategory(item: DistractorPoolItem): Boolean {
            if (cardCategories.isEmpty()) return false
            for (cat in item.categoryIds) {
                if (cat in cardCategories) return true
            }
            return false
        }

        val candidatesToScore = ArrayList<DistractorPoolItem>(240)
        val seenCandidateIds = HashSet<String>(320)

        fun collectFromList(
            source: List<DistractorPoolItem>,
            quota: Int,
            predicate: (DistractorPoolItem) -> Boolean
        ) {
            if (source.isEmpty() || quota <= 0 || candidatesToScore.size >= 240) return
            var added = 0
            val n = source.size
            val startOffset = rng.nextInt(n)
            for (k in 0 until n) {
                val item = source[(startOffset + k) % n]
                if (item.conceptId in seenCandidateIds) continue
                if (!predicate(item)) continue
                if (isCollidingWithCard(item)) continue
                seenCandidateIds.add(item.conceptId)
                candidatesToScore.add(item)
                added++
                if (added >= quota || candidatesToScore.size >= 240) break
            }
        }

        // Prioritize same-category & same-entryType candidates using O(1) bucket lookups with rotating offset
        if (cardCategories.isNotEmpty()) {
            val categoryBucket = if (cardCategories.size == 1) {
                poolByCategory[cardCategories.first()].orEmpty()
            } else {
                cardCategories.flatMap { poolByCategory[it].orEmpty() }
            }
            collectFromList(categoryBucket, 100) { it.entryType == cardEntryType }
            collectFromList(categoryBucket, 40) { true }
        }
        collectFromList(poolByEntryType[cardEntryType].orEmpty(), 60) { true }
        collectFromList(shuffledPool, 240 - candidatesToScore.size) { item ->
            cardCategories.isEmpty() || !sharesCardCategory(item)
        }
        if (candidatesToScore.size < 240) {
            collectFromList(shuffledPool, 240 - candidatesToScore.size) { true }
        }

        val scoredCandidates = candidatesToScore.map { cand ->
            val sharesCategory = sharesCardCategory(cand)
            val confusability = QuizDistractorScorer.calculateConfusability(
                correctSemantic = correctSemantic,
                candidateSemantic = cand.semantic,
                correctCategory = cardPrimaryCategory,
                candidateCategory = cand.categoryId,
                correctDifficulty = card.difficulty,
                candidateDifficulty = cand.difficulty,
                correctEntryType = cardEntryType,
                candidateEntryType = cand.entryType,
                sameCategoryOverride = sharesCategory
            )
            ScoredCandidate(cand, confusability)
        }

        val sortedCandidates = QuizDistractorScorer.rankCandidatesByLevel(
            quizLevel = quizLevel,
            candidates = scoredCandidates,
            scoreSelector = { it.confusabilityScore },
            repeatPenaltySelector = { (usedDistractorCounts[it.poolItem.conceptId] ?: 0) * 0.18 }
        )

        val chosenDistractors = ArrayList<DistractorPoolItem>(3)
        for (cand in sortedCandidates) {
            if (chosenDistractors.size >= 3) break
            val collidesWithChosen = chosenDistractors.any { chosen ->
                QuizDistractorScorer.arePrecomputedColliding(cand.poolItem.semantic, chosen.semantic)
            }
            if (!collidesWithChosen) {
                chosenDistractors.add(cand.poolItem)
            }
        }

        // Lazy fallback scan on shuffledPool only if scored subset yielded fewer than 3 distractors
        if (chosenDistractors.size < 3) {
            for (cand in shuffledPool) {
                if (chosenDistractors.size >= 3) break
                if (cand.conceptId in seenCandidateIds && chosenDistractors.any { it.conceptId == cand.conceptId }) continue
                if (isCollidingWithCard(cand)) continue
                val collidesWithChosen = chosenDistractors.any { chosen ->
                    QuizDistractorScorer.arePrecomputedColliding(cand.semantic, chosen.semantic)
                }
                if (!collidesWithChosen) {
                    chosenDistractors.add(cand)
                }
            }
        }

        // Fallback 1: Relax collision check among chosen distractors if candidate does not collide with correct answer
        if (chosenDistractors.size < 3) {
            for (cand in shuffledPool) {
                if (chosenDistractors.size >= 3) break
                if (isCollidingWithCard(cand)) continue
                val candNorm = cand.semantic.normalized
                val candCompact = cand.semantic.compact
                val matchesCorrect = candNorm == correctSemantic.normalized ||
                    (candCompact.isNotEmpty() && candCompact == correctSemantic.compact)
                val matchesChosen = chosenDistractors.any {
                    it.semantic.normalized == candNorm ||
                        (candCompact.isNotEmpty() && it.semantic.compact == candCompact)
                }
                if (!matchesCorrect && !matchesChosen) {
                    chosenDistractors.add(cand)
                }
            }
        }

        return chosenDistractors
    }
}
