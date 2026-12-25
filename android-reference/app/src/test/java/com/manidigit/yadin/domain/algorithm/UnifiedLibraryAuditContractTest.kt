package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.domain.model.EntryType
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/**
 * Verifies Android's PersianHygieneEngine against the single-source-of-truth
 * cross-platform contract fixture (`tests/fixtures/unified_library_audit_contract.json`),
 * mirrored identically by Web (`tests/unified-library-audit.test.mjs`) and Python.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class UnifiedLibraryAuditContractTest {

    private fun loadFixture(): JSONObject {
        val candidates = listOf(
            File("../../tests/fixtures/unified_library_audit_contract.json"),
            File("../tests/fixtures/unified_library_audit_contract.json"),
            File("tests/fixtures/unified_library_audit_contract.json")
        )
        val file = candidates.firstOrNull { it.exists() }
            ?: error("Could not locate unified_library_audit_contract.json from ${File(".").absolutePath}")
        return JSONObject(file.readText(Charsets.UTF_8))
    }

    @Test
    fun `hygiene cases match shared contract fixture`() {
        val fixture = loadFixture()
        val cases = fixture.getJSONArray("hygieneCases")
        assertTrue(cases.length() >= 10)

        for (i in 0 until cases.length()) {
            val c = cases.getJSONObject(i)
            val id = c.getString("id")
            val text = c.getString("text")
            val entryType = EntryType.valueOf(c.getString("entryType"))
            val expectedStatus = c.getString("expectedStatus")

            val result = PersianHygieneEngine.preprocess(text, entryType)
            assertEquals("[$id] status mismatch", expectedStatus, result.status.name)

            if (c.has("expectedHeadword") && !c.isNull("expectedHeadword")) {
                assertEquals("[$id] headword mismatch", c.getString("expectedHeadword"), result.headword)
            }
            if (c.has("expectedNote")) {
                val expectedNote = if (c.isNull("expectedNote")) null else c.getString("expectedNote")
                assertEquals("[$id] note mismatch", expectedNote, result.extractedNote)
            }
            if (c.has("expectedNormalizedKey") && !c.isNull("expectedNormalizedKey")) {
                assertEquals("[$id] normalizedKey mismatch", c.getString("expectedNormalizedKey"), result.normalizedKey)
            }
            if (c.has("expectedReason") && !c.isNull("expectedReason")) {
                assertEquals("[$id] reason mismatch", c.getString("expectedReason"), result.rejectionReason?.name)
            }
        }
    }

    @Test
    fun `zwnj pair decisions match shared AI-supervised contract fixture`() {
        val fixture = loadFixture()
        val cases = fixture.getJSONArray("zwnjPairCases")
        assertTrue(cases.length() >= 5)

        for (i in 0 until cases.length()) {
            val c = cases.getJSONObject(i)
            val id = c.getString("id")
            val a = c.getString("a")
            val b = c.getString("b")
            val aEsArr = c.getJSONArray("aEs")
            val bEsArr = c.getJSONArray("bEs")
            val aEs = (0 until aEsArr.length()).map { aEsArr.getString(it) }
            val bEs = (0 until bEsArr.length()).map { bEsArr.getString(it) }
            val expectedVerdict = c.getString("expectedVerdict")

            val decision = PersianHygieneEngine.resolveZwnjPairVerdict(a, aEs, b, bEs)
            assertEquals("[$id] verdict mismatch", expectedVerdict, decision.verdict.name)

            if (c.has("expectedCanonical") && !c.isNull("expectedCanonical")) {
                assertNotNull("[$id] expected canonicalForm", decision.canonicalForm)
                assertEquals("[$id] canonicalForm mismatch", c.getString("expectedCanonical"), decision.canonicalForm)
            }
        }
    }

    @Test
    fun `duplicate group label formatting matches shared contract fixture`() {
        val fixture = loadFixture()
        val cases = fixture.getJSONArray("duplicateLabelCases")
        assertTrue(cases.length() >= 2)

        for (i in 0 until cases.length()) {
            val c = cases.getJSONObject(i)
            val arr = c.getJSONArray("rawTexts")
            val rawTexts = (0 until arr.length()).map { arr.getString(it) }

            assertEquals(c.getString("expectedFa"), PersianHygieneEngine.formatDuplicateGroupLabel(rawTexts, english = false))
            assertEquals(c.getString("expectedEn"), PersianHygieneEngine.formatDuplicateGroupLabel(rawTexts, english = true))
        }
    }
}
