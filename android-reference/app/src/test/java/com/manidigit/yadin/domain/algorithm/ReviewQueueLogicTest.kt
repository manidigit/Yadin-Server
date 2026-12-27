package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.data.repository.ReviewRepository
import com.manidigit.yadin.domain.model.Stage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

class ReviewQueueLogicTest {

    private fun isEligibleForReview(
        stage: Stage,
        lastReviewedDay: String?,
        nextReviewDay: String?,
        today: String
    ): Boolean {
        // Invariant 1: Same-day lock: A card reviewed today is locked until tomorrow
        if (lastReviewedDay != null && lastReviewedDay == today) {
            return false
        }

        // Invariant 2: Scheduling
        return when (stage) {
            Stage.DAILY -> nextReviewDay == null || nextReviewDay <= today
            Stage.WEEKLY, Stage.MONTHLY -> nextReviewDay == null || nextReviewDay <= today
            Stage.LEARNED -> false // Learned cards do not appear in normal due queue
        }
    }

    @Test
    fun `card reviewed today is locked and ineligible for review`() {
        val today = "2026-10-05"
        val eligible = isEligibleForReview(
            stage = Stage.DAILY,
            lastReviewedDay = today,
            nextReviewDay = today,
            today = today
        )
        assertFalse("Card reviewed today must be locked by same-day lock", eligible)
    }

    @Test
    fun `card reviewed yesterday with nextReviewDay today is eligible`() {
        val today = "2026-10-05"
        val eligible = isEligibleForReview(
            stage = Stage.DAILY,
            lastReviewedDay = "2026-10-04",
            nextReviewDay = "2026-10-05",
            today = today
        )
        assertTrue("Card due today reviewed yesterday must be eligible", eligible)
    }

    @Test
    fun `card with future nextReviewDay is not eligible`() {
        val today = "2026-10-05"
        val eligible = isEligibleForReview(
            stage = Stage.WEEKLY,
            lastReviewedDay = "2026-10-04",
            nextReviewDay = "2026-10-11",
            today = today
        )
        assertFalse("Card with future nextReviewDay must not be in due queue", eligible)
    }

    @Test
    fun `brand new card with no review history is immediately eligible`() {
        val today = "2026-10-05"
        val eligible = isEligibleForReview(
            stage = Stage.DAILY,
            lastReviewedDay = null,
            nextReviewDay = null,
            today = today
        )
        assertTrue("Fresh card must be immediately eligible for review", eligible)
    }

    @Test
    fun `learned card is not in due queue`() {
        val today = "2026-10-05"
        val eligible = isEligibleForReview(
            stage = Stage.LEARNED,
            lastReviewedDay = "2026-09-01",
            nextReviewDay = "2026-10-05",
            today = today
        )
        assertFalse("Learned cards should not be in daily due queue", eligible)
    }

    @Test
    fun `interleaveCandidateItems avoids adjacent categories and respects maxCards`() {
        val candidates = (1..30).map { i ->
            ReviewRepository.InterleaveCandidate("word_$i", "cat_${i % 4}", if (i % 2 == 0) "WORD" else "PHRASE")
        }

        val selected = ReviewRepository.interleaveCandidateItems(
            candidates = candidates,
            maxCards = 20,
            random = Random(42L)
        )

        assertEquals(20, selected.size)
        assertEquals(20, selected.distinct().size)

        val catMap = candidates.associate { it.conceptId to it.categoryKey }
        for (i in 1 until selected.size) {
            assertNotEquals("Adjacent cards should avoid same category", catMap[selected[i - 1]], catMap[selected[i]])
        }

        assertTrue(ReviewRepository.interleaveCandidateItems(candidates, 0).isEmpty())
    }

    @Test
    fun `PriorityPilot resolveStage prefers DB priorityStage, falls back to StageClassifier, and skips personal`() {
        assertEquals(
            7,
            PriorityPilot.resolveStage(
                priorityStage = 7,
                scope = "global",
                spanishText = "hola",
                entryType = "WORD",
                defaultDifficulty = "EASY"
            )
        )
        assertEquals(
            13,
            PriorityPilot.resolveStage(
                priorityStage = null,
                scope = "global",
                spanishText = "Mañana viajaré a Madrid",
                entryType = "PHRASE",
                defaultDifficulty = "HARD",
                categoryName = "سفر و ورزش"
            )
        )
        assertEquals(
            14,
            PriorityPilot.resolveStage(
                priorityStage = null,
                scope = "global",
                spanishText = "Yo hablaría español",
                entryType = "PHRASE",
                defaultDifficulty = "MEDIUM"
            )
        )
        assertEquals(
            18,
            StageClassifier.classify(
                spanishText = "el / la alguacil",
                entryType = "WORD",
                defaultDifficulty = "VERY_HARD",
                categoryName = "کار و شغل"
            )
        )
        assertEquals(
            null,
            PriorityPilot.resolveStage(
                priorityStage = 1,
                scope = "personal",
                spanishText = "hola",
                entryType = "WORD",
                defaultDifficulty = "EASY"
            )
        )
        assertTrue(PriorityPilot.historicalGlobalIds.contains("aca38c3c-f6e3-4845-a48d-40b35ebbf2b2"))
    }

    @Test
    fun `resolveUserStage counts distinct unlocked achievements across all branches and clamps to 1 to 20`() {
        val none = ReviewRepository.resolveUserStage(emptyList())
        assertEquals(1, none)

        val fiveDistinctPlusDup = listOf(
            com.manidigit.yadin.data.local.entity.AchievementEntity("words_1", unlockedAt = 100L),
            com.manidigit.yadin.data.local.entity.AchievementEntity("words_1", unlockedAt = 200L),
            com.manidigit.yadin.data.local.entity.AchievementEntity("streak_1", unlockedAt = 100L),
            com.manidigit.yadin.data.local.entity.AchievementEntity("learned_1", unlockedAt = 100L),
            com.manidigit.yadin.data.local.entity.AchievementEntity("progress_1", unlockedAt = 100L),
            com.manidigit.yadin.data.local.entity.AchievementEntity("hard_1", unlockedAt = 100L),
            com.manidigit.yadin.data.local.entity.AchievementEntity("locked_1", unlockedAt = null)
        )
        assertEquals(6, ReviewRepository.resolveUserStage(fiveDistinctPlusDup))

        val twentyFive = (1..25).map {
            com.manidigit.yadin.data.local.entity.AchievementEntity("m_$it", unlockedAt = it.toLong())
        }
        assertEquals(20, ReviewRepository.resolveUserStage(twentyFive))
    }

    @Test
    fun `selectCandidatesWithPrioritySplit enforces 70-30 split, backlog minFresh=1, overdue-first, consecutive fallback, personal, and split-disabled mode`() {
        // 1. Backlog: 8 priority due + 3 priority fresh + 5 higher due, maxCards = 10, userStage = 1
        // Expect: 3 higher due (~30%), 1 fresh (minFreshOnBacklog), 6 oldest-overdue priority due
        val backlogCandidates = buildList {
            for (i in 1..8) {
                add(
                    ReviewRepository.SelectionCandidate(
                        conceptId = "pd_$i",
                        scope = "global",
                        priorityStage = 1,
                        isPracticed = true,
                        nextReviewDay = "2026-12-%02d".format(i)
                    )
                )
            }
            for (i in 1..3) {
                add(
                    ReviewRepository.SelectionCandidate(
                        conceptId = "pf_$i",
                        scope = "global",
                        priorityStage = 1,
                        isPracticed = false,
                        nextReviewDay = null
                    )
                )
            }
            for (i in 1..5) {
                add(
                    ReviewRepository.SelectionCandidate(
                        conceptId = "hd_$i",
                        scope = "global",
                        priorityStage = 4,
                        isPracticed = true,
                        nextReviewDay = "2026-12-%02d".format(i)
                    )
                )
            }
        }
        val backlogSelected = ReviewRepository.selectCandidatesWithPrioritySplit(
            candidates = backlogCandidates,
            maxCards = 10,
            userStage = 1,
            applyUserStageSplit = true,
            random = Random(42L)
        )
        assertEquals(10, backlogSelected.size)
        assertEquals(6, backlogSelected.count { it.startsWith("pd_") })
        assertEquals(1, backlogSelected.count { it.startsWith("pf_") })
        assertEquals(3, backlogSelected.count { it.startsWith("hd_") })
        assertEquals(listOf("pd_1", "pd_2", "pd_3", "pd_4", "pd_5", "pd_6"), backlogSelected.filter { it.startsWith("pd_") })
        assertEquals(listOf("hd_1", "hd_2", "hd_3"), backlogSelected.filter { it.startsWith("hd_") })

        // 2. Scarce due filled by fresh cards
        val scarceDue = listOf(
            ReviewRepository.SelectionCandidate("d1", "global", 1, true, "2026-12-01"),
            ReviewRepository.SelectionCandidate("f1", "global", 1, false, null),
            ReviewRepository.SelectionCandidate("f2", "global", 1, false, null),
            ReviewRepository.SelectionCandidate("f3", "global", 1, false, null)
        )
        val scarceSelected = ReviewRepository.selectCandidatesWithPrioritySplit(
            candidates = scarceDue,
            maxCards = 4,
            userStage = 1,
            applyUserStageSplit = true,
            random = Random(7L)
        )
        assertEquals(4, scarceSelected.size)
        assertEquals("d1", scarceSelected.first())

        // 3. Consecutive next-stage fresh fallback when stages <= userStage are exhausted
        val fallbackCandidates = listOf(
            ReviewRepository.SelectionCandidate("s10", "global", 10, false, null),
            ReviewRepository.SelectionCandidate("s6", "global", 6, false, null),
            ReviewRepository.SelectionCandidate("s2", "global", 2, false, null)
        )
        val fallbackSelected = ReviewRepository.selectCandidatesWithPrioritySplit(
            candidates = fallbackCandidates,
            maxCards = 3,
            userStage = 1,
            applyUserStageSplit = true,
            random = Random(1L)
        )
        assertEquals(listOf("s2", "s6", "s10"), fallbackSelected)

        // 4. Personal concepts placed at userStage (not pushed to end after stage 20)
        val personalMix = listOf(
            ReviewRepository.SelectionCandidate("s20_due", "global", 20, true, "2026-12-01"),
            ReviewRepository.SelectionCandidate("personal_due", "personal", null, true, "2026-12-05"),
            ReviewRepository.SelectionCandidate("s1_due", "global", 1, true, "2026-12-02")
        )
        val personalSelected = ReviewRepository.selectCandidatesWithPrioritySplit(
            candidates = personalMix,
            maxCards = 3,
            userStage = 3,
            applyUserStageSplit = false,
            random = Random(5L)
        )
        assertEquals(listOf("s1_due", "personal_due", "s20_due"), personalSelected)

        // 5. Split-disabled (WEEKLY/MONTHLY/LEARNED or active user filter) keeps stage ASC + overdue-first with no userStage cap
        val filterCandidates = listOf(
            ReviewRepository.SelectionCandidate("s5_new", "global", 5, true, "2026-12-10"),
            ReviewRepository.SelectionCandidate("s5_old", "global", 5, true, "2026-12-01"),
            ReviewRepository.SelectionCandidate("s2_due", "global", 2, true, "2026-12-15"),
            ReviewRepository.SelectionCandidate("s9_fresh", "global", 9, false, null)
        )
        val filterSelected = ReviewRepository.selectCandidatesWithPrioritySplit(
            candidates = filterCandidates,
            maxCards = 4,
            userStage = 1,
            applyUserStageSplit = false,
            random = Random(9L)
        )
        assertEquals(listOf("s2_due", "s5_old", "s5_new", "s9_fresh"), filterSelected)

        // 6. BUG-04 capacity boundaries: 0, 1, 2, 3, 5, 20 and fallback when priority empty
        assertEquals(
            emptyList<String>(),
            ReviewRepository.selectCandidatesWithPrioritySplit(backlogCandidates, maxCards = 0, userStage = 1, applyUserStageSplit = true, random = Random(11L))
        )
        val cap1 = ReviewRepository.selectCandidatesWithPrioritySplit(backlogCandidates, maxCards = 1, userStage = 1, applyUserStageSplit = true, random = Random(11L))
        assertEquals(listOf("pd_1"), cap1)

        val cap2 = ReviewRepository.selectCandidatesWithPrioritySplit(backlogCandidates, maxCards = 2, userStage = 1, applyUserStageSplit = true, random = Random(11L))
        assertEquals(1, cap2.count { it.startsWith("pd_") })
        assertEquals(1, cap2.count { it.startsWith("hd_") })

        val cap3 = ReviewRepository.selectCandidatesWithPrioritySplit(backlogCandidates, maxCards = 3, userStage = 1, applyUserStageSplit = true, random = Random(11L))
        assertEquals(1, cap3.count { it.startsWith("pd_") })
        assertEquals(1, cap3.count { it.startsWith("pf_") })
        assertEquals(1, cap3.count { it.startsWith("hd_") })

        val cap5 = ReviewRepository.selectCandidatesWithPrioritySplit(backlogCandidates, maxCards = 5, userStage = 1, applyUserStageSplit = true, random = Random(11L))
        assertEquals(3, cap5.count { it.startsWith("p") })
        assertEquals(2, cap5.count { it.startsWith("hd_") })

        val cap1HigherFallback = ReviewRepository.selectCandidatesWithPrioritySplit(
            candidates = listOf(ReviewRepository.SelectionCandidate("hd_only", "global", 5, true, "2026-12-01")),
            maxCards = 1,
            userStage = 1,
            applyUserStageSplit = true,
            random = Random(11L)
        )
        assertEquals(listOf("hd_only"), cap1HigherFallback)
    }

    @Test
    fun `StageClassifier indexed phrase lexicons, fallbacks, and cached lookups preserve exact stages`() {
        val cases = listOf(
            // Proverbs (stage 19): interior anchor & 2-word fallback
            Triple("Más vale pájaro en mano que ciento volando", "PHRASE", "MEDIUM") to 19,
            Triple("Cría cuervos y te sacarán los ojos", "PHRASE", "HARD") to 19,
            // Tech driving & medical (stage 20)
            Triple("La luz de gálibo", "PHRASE", "HARD") to 20,
            Triple("Sufrió un paro cardíaco", "PHRASE", "HARD") to 20,
            // Idioms (17) and collocations (16)
            Triple("Esto es pan comido, ser pan comido", "PHRASE", "MEDIUM") to 17,
            Triple("Darse cuenta del error", "PHRASE", "MEDIUM") to 16,
            // Subjunctive triggers (15)
            Triple("Ojalá tengas suerte", "PHRASE", "MEDIUM") to 15,
            // Infinitive non-regression check
            Triple("caminar", "WORD", "EASY") to 2,
            Triple("el lugar", "WORD", "EASY") to 1
        )
        for ((input, expected) in cases) {
            val (text, type, diff) = input
            val first = StageClassifier.classify(text, entryType = type, defaultDifficulty = diff)
            val second = StageClassifier.classify(text, entryType = type, defaultDifficulty = diff)
            assertEquals("Unexpected stage for '$text'", expected, first)
            assertEquals("Cached stage mismatch for '$text'", first, second)
        }
    }
}
