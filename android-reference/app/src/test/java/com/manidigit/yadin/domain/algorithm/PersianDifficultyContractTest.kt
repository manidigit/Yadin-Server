package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.data.remote.SimpleJson
import com.manidigit.yadin.data.remote.SimpleJson.arr
import com.manidigit.yadin.data.remote.SimpleJson.boolVal
import com.manidigit.yadin.data.remote.SimpleJson.str
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class PersianDifficultyContractTest {

    private fun loadFixture(): Map<String, Any?> {
        val file = listOf(
            File("../tests/fixtures/persian_difficulty_contract.json"),
            File("../../tests/fixtures/persian_difficulty_contract.json"),
            File("tests/fixtures/persian_difficulty_contract.json")
        ).firstOrNull { it.exists() }
        assertTrue("Expected tests/fixtures/persian_difficulty_contract.json to exist", file != null)
        return SimpleJson.parseObject(file!!.readText(Charsets.UTF_8))
    }

    @Suppress("UNCHECKED_CAST")
    @Test
    fun `persian normalization and match keys match shared contract`() {
        val fixture = loadFixture()
        for (raw in fixture.arr("normalizeCases")) {
            val row = raw as Map<String, Any?>
            val input = row.str("input")
            assertEquals(row.str("expectedNormalized"), PersianDifficultyClassifier.normalizePersian(input))
            assertEquals(row.str("expectedMatchKey"), PersianDifficultyClassifier.matchKey(input))
        }
    }

    @Suppress("UNCHECKED_CAST")
    @Test
    fun `persian difficulty classifier matches shared contract across all linguistic cases`() {
        val fixture = loadFixture()
        for (raw in fixture.arr("cases")) {
            val row = raw as Map<String, Any?>
            val id = row.str("id") ?: "unknown"
            val result = PersianDifficultyClassifier.classifyByNames(
                text = row.str("text"),
                entryTypeName = row.str("entryType"),
                isNegative = row.boolVal("isNegative")
            )
            assertEquals("$id: entryType", row.str("expectedEntryType"), result.entryType)
            assertEquals("$id: isClassified", row.boolVal("expectedIsClassified"), result.isClassified)
            val expectedStage = (row["expectedPriorityStage"] as? Number)?.toInt()
            assertEquals("$id: priorityStage", expectedStage, result.priorityStage)
            assertEquals("$id: defaultDifficulty", row.str("expectedDifficulty"), result.defaultDifficulty.name)
            assertEquals("$id: register", row.str("expectedRegister"), result.register)
            assertEquals("$id: isCompoundVerb", row.boolVal("expectedIsCompoundVerb"), result.isCompoundVerb)
            assertEquals("$id: isHomograph", row.boolVal("expectedIsHomograph"), result.isHomograph)
            assertEquals("$id: hasCompoundDelimiter", row.boolVal("expectedHasCompoundDelimiter"), result.hasCompoundDelimiter)
        }
    }

    @Suppress("UNCHECKED_CAST")
    @Test
    fun `difficultyFromWireOrClassify respects explicit wire enum and falls back to classifier`() {
        val fixture = loadFixture()
        for (raw in fixture.arr("wireDifficultyCases")) {
            val row = raw as Map<String, Any?>
            val actual = PersianDifficultyClassifier.difficultyFromWireOrClassify(
                rawDifficulty = row.str("raw"),
                persianText = row.str("text")
            )
            assertEquals(row.str("expected"), actual.name)
        }
    }
}
