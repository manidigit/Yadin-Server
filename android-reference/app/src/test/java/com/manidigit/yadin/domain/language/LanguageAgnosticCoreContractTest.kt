package com.manidigit.yadin.domain.language

import com.manidigit.yadin.data.remote.SimpleJson
import com.manidigit.yadin.data.remote.SimpleJson.arr
import com.manidigit.yadin.data.remote.SimpleJson.boolVal
import com.manidigit.yadin.data.remote.SimpleJson.doubleVal
import com.manidigit.yadin.data.remote.SimpleJson.intVal
import com.manidigit.yadin.data.remote.SimpleJson.str
import com.manidigit.yadin.domain.algorithm.DifficultyCalculator
import com.manidigit.yadin.domain.algorithm.LearningTransition
import com.manidigit.yadin.domain.algorithm.Sm2Algorithm
import com.manidigit.yadin.domain.algorithm.Sm2Quality
import com.manidigit.yadin.domain.algorithm.Sm2State
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class LanguageAgnosticCoreContractTest {

    @Suppress("UNCHECKED_CAST")
    private fun loadFixture(): Map<String, Any?> {
        val file = listOf(
            File("../tests/fixtures/language_agnostic_core_contract.json"),
            File("../../tests/fixtures/language_agnostic_core_contract.json"),
            File("tests/fixtures/language_agnostic_core_contract.json")
        ).firstOrNull { it.exists() }
        assertTrue("Expected tests/fixtures/language_agnostic_core_contract.json to exist", file != null)
        return SimpleJson.parseObject(file!!.readText(Charsets.UTF_8))
    }

    @Suppress("UNCHECKED_CAST")
    @Test
    fun `language profiles normalize es, fa, and future languages uniformly`() {
        val fixture = loadFixture()
        val items = fixture.arr("languageProfiles")
        assertTrue(items.isNotEmpty())
        for (raw in items) {
            val row = raw as Map<String, Any?>
            val profile = LanguageRegistry.get(row.str("code"))
            assertEquals(row.str("script"), profile.script)
            assertEquals(row.boolVal("rtl"), profile.rtl)
            val input = row.str("normalizeInput")!!
            assertEquals(row.str("expectedLowerTrimmed"), profile.normalizeLowerTrimmed(input))
            assertEquals(row.str("expectedFolded"), profile.foldForComparison(input))
        }
    }

    @Suppress("UNCHECKED_CAST")
    @Test
    fun `direction pair resolver works for any primary and secondary language`() {
        val fixture = loadFixture()
        for (raw in fixture.arr("directionPairs")) {
            val row = raw as Map<String, Any?>
            val pair = LanguageRegistry.resolveDirectionPair(
                mode = CardDirection.valueOf(row.str("mode")!!),
                primaryLang = row.str("primaryLang")!!,
                secondaryLang = row.str("secondaryLang")!!
            )
            assertEquals(row.str("expectedPromptLang"), pair.promptLang)
            assertEquals(row.str("expectedAnswerLang"), pair.answerLang)
        }
    }

    @Suppress("UNCHECKED_CAST")
    @Test
    fun `learning, sm2, and difficulty transitions match shared contract`() {
        val fixture = loadFixture()
        for (raw in fixture.arr("learningTransitions")) {
            val row = raw as Map<String, Any?>
            val result = LearningTransition.calculateNextStage(
                currentStage = Stage.valueOf(row.str("stage")!!),
                isCorrect = row.boolVal("isCorrect"),
                todayDayString = row.str("today")!!
            )
            assertEquals(row.str("expectedStage"), result.newStage.name)
            assertEquals(row.str("expectedNextReviewDay"), result.nextReviewDay)
        }
        for (raw in fixture.arr("sm2Transitions")) {
            val row = raw as Map<String, Any?>
            val result = Sm2Algorithm.calculateNextReview(
                currentState = Sm2State(
                    repetitions = row.intVal("repetitions"),
                    easinessFactor = row.doubleVal("easinessFactor"),
                    intervalDays = row.intVal("intervalDays")
                ),
                quality = Sm2Quality.valueOf(row.str("quality")!!),
                todayDayString = row.str("today")!!
            )
            assertEquals(row.intVal("expectedReps"), result.nextState.repetitions)
            assertEquals(row.intVal("expectedInterval"), result.nextState.intervalDays)
            assertEquals(row.str("expectedStage"), result.mappedStage.name)
            assertEquals(row.str("expectedNextReviewDay"), result.nextReviewDay)
        }
        for (raw in fixture.arr("difficultyTransitions")) {
            val row = raw as Map<String, Any?>
            val result = DifficultyCalculator.updateDifficulty(
                current = VocabularyDifficulty.valueOf(row.str("current")!!),
                consecutiveCorrect = row.intVal("correct"),
                consecutiveWrong = row.intVal("wrong"),
                hasReachedVeryHard = row.boolVal("hasReachedVeryHard"),
                isCorrect = row.boolVal("isCorrect"),
                threshold = row.intVal("threshold")
            )
            assertEquals(row.str("expectedDifficulty"), result.newDifficulty.name)
            assertEquals(row.intVal("expectedCorrect"), result.consecutiveCorrect)
            assertEquals(row.intVal("expectedWrong"), result.consecutiveWrong)
            assertEquals(row.boolVal("expectedHasReachedVeryHard"), result.hasReachedVeryHard)
        }
    }

    @Suppress("UNCHECKED_CAST")
    @Test
    fun `generic word edit merge preserves untouched languages and blank notes`() {
        val fixture = loadFixture()
        for (raw in fixture.arr("wordEditMergeRules")) {
            val row = raw as Map<String, Any?>
            fun toDrafts(key: String): List<ConceptContentDraft> =
                row.arr(key).map { item ->
                    val m = item as Map<String, Any?>
                    ConceptContentDraft(
                        languageCode = m.str("languageCode")!!,
                        text = m.str("text")!!,
                        note = m.str("note"),
                        translationIndex = m.intVal("translationIndex")
                    )
                }
            val merged = LanguageRegistry.mergeConceptContents(toDrafts("existing"), toDrafts("incoming"))
            assertEquals(row.intVal("expectedCount"), merged.size)
            val expectedLangs = row.arr("expectedPreservedLangs").map { it.toString() }.toSet()
            assertEquals(expectedLangs, merged.map { it.languageCode }.toSet())
            assertEquals(row.str("expectedEsNote"), merged.first { it.languageCode == "es" }.note)
            assertEquals(row.str("expectedFaNote"), merged.first { it.languageCode == "fa" }.note)
        }
    }
}
