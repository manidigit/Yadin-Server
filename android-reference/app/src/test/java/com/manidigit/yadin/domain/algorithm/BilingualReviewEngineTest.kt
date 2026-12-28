package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm
import com.manidigit.yadin.domain.model.Stage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BilingualReviewEngineTest {

    private fun es(id: String, text: String, stage: Int? = 1, scope: String = "global") = ConceptEntity(
        id = id,
        entryType = EntryType.WORD,
        categoryId = "cat-1",
        active = true,
        scope = scope,
        priorityStage = stage,
        languageCode = "es",
        fullText = text
    )

    private fun fa(id: String, text: String, scope: String = "global", stage: Int? = null) = ConceptEntity(
        id = id,
        entryType = EntryType.WORD,
        categoryId = "cat-1",
        active = true,
        scope = scope,
        priorityStage = stage,
        languageCode = "fa",
        fullText = text
    )

    private fun tr(id: String, esId: String, faId: String, esOrder: Int = 0, faOrder: Int = 0, scope: String = "global") = TranslationEntity(
        id = id,
        esId = esId,
        faId = faId,
        esOrder = esOrder,
        faOrder = faOrder,
        note = null,
        example = null,
        source = "SEED",
        scope = scope,
        createdAt = 1L,
        updatedAt = 1L,
        deletedAt = null
    )

    @Test
    fun testReversePromptReachesAllEquivalentsEvenSecondTranslation() {
        val concepts = listOf(
            es("es-casa", "casa"),
            es("es-hogar", "hogar"),
            es("es-vivienda", "vivienda"),
            fa("fa-khane", "خانه"),
            fa("fa-manzel", "منزل"),
            fa("fa-kanoon", "کانون خانواده"),
            fa("fa-maskan", "مسکن")
        ).associateBy { it.id }

        val links = listOf(
            tr("t1", "es-casa", "fa-khane", 0, 0),
            tr("t2", "es-casa", "fa-manzel", 1, 0),
            tr("t3", "es-hogar", "fa-khane", 0, 1),
            tr("t4", "es-hogar", "fa-manzel", 1, 1),
            tr("t5", "es-hogar", "fa-kanoon", 2, 0),
            tr("t6", "es-vivienda", "fa-khane", 0, 2),
            tr("t7", "es-vivienda", "fa-maskan", 1, 0)
        )

        val qKhane = BilingualReviewEngine.buildPromptQuestion("fa-khane", CardDirection.REVERSE, concepts, links, catalogRevision = 144)
        assertNotNull(qKhane)
        assertEquals(setOf("es-casa", "es-hogar", "es-vivienda"), qKhane!!.validAnswerIds)

        val qManzel = BilingualReviewEngine.buildPromptQuestion("fa-manzel", CardDirection.REVERSE, concepts, links, catalogRevision = 144)
        assertNotNull(qManzel)
        assertEquals(setOf("es-casa", "es-hogar"), qManzel!!.validAnswerIds)
    }

    @Test
    fun testCrossStageBlockingAndFlashcardFallback() {
        val concepts = listOf(
            es("es-casa", "casa", stage = 1),
            es("es-mansion", "mansión", stage = 10),
            es("es-libro", "libro", stage = 1),
            es("es-mesa", "mesa", stage = 1),
            es("es-silla", "silla", stage = 1),
            fa("fa-khane", "خانه", stage = 1)
        ).associateBy { it.id }
        val links = listOf(
            tr("t1", "es-casa", "fa-khane"),
            tr("t2", "es-mansion", "fa-khane")
        )

        val q = BilingualReviewEngine.buildPromptQuestion("fa-khane", CardDirection.REVERSE, concepts, links, stageFilter = 1)!!
        assertTrue(q.eligibleForPrompt)
        val built = BilingualReviewEngine.buildQuizQuestion(q, concepts, quizLevel = QuizLevel.BEGINNER)
        assertFalse(built.isFallbackFlashcard)
        assertNotNull(built.quizQuestion)
        val quiz = built.quizQuestion!!
        assertFalse(quiz.options.contains("mansión"))
        assertEquals(4, quiz.options.size)
        assertEquals("casa، mansión", quiz.options[quiz.correctIndex])
        assertTrue(quiz.options.withIndex().none { (idx, opt) -> idx != quiz.correctIndex && opt.contains("mansión") })

        // Fewer than 3 valid distractors -> clean flashcard fallback
        val tinyConcepts = concepts.filterKeys { it != "es-silla" }
        val fallback = BilingualReviewEngine.buildQuizQuestion(q, tinyConcepts)
        assertTrue(fallback.isFallbackFlashcard)
        assertEquals("INSUFFICIENT_DISTRACTORS", fallback.fallbackReason)
        assertNull(fallback.quizQuestion)
    }

    @Test
    fun testOptionAEvaluationAndLazyCardStateTieBreaker() {
        val concepts = listOf(
            es("es-casa", "casa"),
            es("es-hogar", "hogar"),
            fa("fa-khane", "خانه")
        ).associateBy { it.id }
        val links = listOf(
            tr("t1", "es-casa", "fa-khane"),
            tr("t2", "es-hogar", "fa-khane")
        )
        val q = BilingualReviewEngine.buildPromptQuestion("fa-khane", CardDirection.REVERSE, concepts, links)!!
        val eval = BilingualReviewEngine.evaluateAnswer(q, isQuiz = true, selectedOptionId = "es-hogar")
        assertTrue(eval.isCorrect)
        val evalCombined = BilingualReviewEngine.evaluateAnswer(q, isQuiz = true, selectedOptionText = q.combinedAnswerDisplay)
        assertTrue(evalCombined.isCorrect)
        assertTrue(eval.updatedPromptOnly)
        assertFalse(eval.updatesTargets)
        assertEquals(1, eval.attemptCountDelta)

        val s1 = BilingualReviewEngine.applyLazyCardStateUpdate(
            existing = null,
            promptId = "fa-khane",
            direction = CardDirection.REVERSE,
            isCorrect = true,
            reviewedDay = "2026-12-20",
            reviewedAtMs = 2000L,
            deviceId = "dev-a",
            algorithm = SpacedRepetitionAlgorithm.YADIN
        )
        assertEquals(Stage.WEEKLY, s1.stage)
        assertEquals(1, s1.totalReviews)
        assertEquals(1, s1.totalCorrect)

        // Older out-of-order attempt increments counters without regressing schedule
        val s2 = BilingualReviewEngine.applyLazyCardStateUpdate(
            existing = s1,
            promptId = "fa-khane",
            direction = CardDirection.REVERSE,
            isCorrect = false,
            reviewedDay = "2026-12-19",
            reviewedAtMs = 1000L,
            deviceId = "dev-b",
            algorithm = SpacedRepetitionAlgorithm.YADIN
        )
        assertEquals(2, s2.totalReviews)
        assertEquals(1, s2.lapses)
        assertEquals(Stage.WEEKLY, s2.stage)
    }

    @Test
    fun testPersonalScopeIsolation() {
        val concepts = listOf(
            es("es-g", "casa", scope = "global"),
            es("es-p", "choza", scope = "personal-u1"),
            fa("fa-p", "خانه", scope = "personal-u1")
        ).associateBy { it.id }
        val links = listOf(tr("t1", "es-p", "fa-p", scope = "personal-u1"))

        assertNull(
            BilingualReviewEngine.buildPromptQuestion(
                "fa-p", CardDirection.REVERSE, concepts, links, allowedPersonalScopes = setOf("personal-u2")
            )
        )
        assertNotNull(
            BilingualReviewEngine.buildPromptQuestion(
                "fa-p", CardDirection.REVERSE, concepts, links, allowedPersonalScopes = setOf("personal-u1")
            )
        )
    }

    @Test
    fun testReversePromptDedupAcceptsEveryValidSpanishTranslation() {
        val concepts = listOf(
            es("es-casa", "casa", stage = 1),
            es("es-hogar", "hogar", stage = 4),
            es("es-vivienda", "vivienda", stage = 9),
            fa("fa-khane", "خانه", stage = 1)
        ).associateBy { it.id }
        val links = listOf(
            tr("t1", "es-casa", "fa-khane", 0, 0),
            tr("t2", "es-hogar", "fa-khane", 0, 1),
            tr("t3", "es-vivienda", "fa-khane", 0, 2)
        )

        val queue = BilingualReviewEngine.buildReversePromptQueue(concepts, links)
        assertEquals(1, queue.size)
        val prompt = queue.first()
        assertEquals("fa-khane", prompt.promptId)
        assertEquals(setOf("es-casa", "es-hogar", "es-vivienda"), prompt.validAnswerIds)

        // Evaluating against third-order Spanish equivalent ("es-vivienda") succeeds and targets only FA prompt state
        val eval = BilingualReviewEngine.evaluateAnswer(prompt, isQuiz = true, selectedOptionId = "es-vivienda")
        assertTrue(eval.isCorrect)
        assertTrue(eval.updatedPromptOnly)
        assertFalse(eval.updatesTargets)
        assertEquals(1, eval.attemptCountDelta)
    }

    @Test
    fun testLargeScaleReversePromptQueueCompletesQuicklyAndDeduplicates() {
        val faCount = 8_000
        val esCount = 14_000
        val concepts = HashMap<String, ConceptEntity>(faCount + esCount)
        val links = ArrayList<TranslationEntity>(18_000)

        for (i in 0 until esCount) {
            val id = "es-$i"
            concepts[id] = es(id, "palabra_$i", stage = (i % 10) + 1)
        }
        for (i in 0 until faCount) {
            val id = "fa-$i"
            concepts[id] = fa(id, "واژه_$i", stage = (i % 10) + 1)
            links.add(tr("t-$i-0", "es-$i", id, esOrder = 0, faOrder = 0))
            if (i < 4_000) {
                links.add(tr("t-$i-1", "es-${i + 8_000}", id, esOrder = 0, faOrder = 1))
            }
            if (i < 2_000) {
                links.add(tr("t-$i-2", "es-${i + 12_000}", id, esOrder = 0, faOrder = 2))
            }
        }

        val startNs = System.nanoTime()
        val queue = BilingualReviewEngine.buildReversePromptQueue(concepts, links)
        val elapsedMs = (System.nanoTime() - startNs) / 1_000_000L

        assertEquals(faCount, queue.size)
        assertTrue("Expected indexed buildReversePromptQueue on 22k concepts / 14k links to finish under 2000ms, took ${elapsedMs}ms", elapsedMs < 2_000L)

        val sample = queue.first { it.promptId == "fa-0" }
        val single = BilingualReviewEngine.buildPromptQuestion("fa-0", CardDirection.REVERSE, concepts, links)
        assertNotNull(single)
        assertEquals(single!!.validAnswerIds, sample.validAnswerIds)
        assertEquals(listOf("es-0", "es-8000", "es-12000"), sample.validTargets.map { it.id })
    }
}
