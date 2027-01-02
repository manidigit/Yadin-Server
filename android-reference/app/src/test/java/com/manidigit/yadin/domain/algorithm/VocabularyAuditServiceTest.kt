package com.manidigit.yadin.domain.algorithm

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class VocabularyAuditServiceTest {

    @Test
    fun testStripNumberingAndBullets() {
        assertEquals("hablar", VocabularyAuditService.stripNumberingAndBullets("1. hablar"))
        assertEquals("comer", VocabularyAuditService.stripNumberingAndBullets("12) comer"))
        assertEquals("vivir", VocabularyAuditService.stripNumberingAndBullets("• vivir"))
        assertEquals("dormir", VocabularyAuditService.stripNumberingAndBullets("- dormir"))
        assertEquals("despertar", VocabularyAuditService.stripNumberingAndBullets("➜ despertar"))
    }

    @Test
    fun testStripSurroundingQuotes() {
        assertEquals("casa", VocabularyAuditService.stripSurroundingQuotes("\"casa\""))
        assertEquals("coche", VocabularyAuditService.stripSurroundingQuotes("«coche»"))
        assertEquals("perro", VocabularyAuditService.stripSurroundingQuotes("“perro”"))
        assertEquals("gato", VocabularyAuditService.stripSurroundingQuotes("'gato'"))
    }

    @Test
    fun testCleanWordWithParentheticalNote() {
        val result = VocabularyAuditService.cleanAndExtractWord("apple (n.)")
        assertEquals("apple", result.cleanSourceText)
        assertTrue(result.wasModified)
        assertTrue(result.extractedNotes.any { it.contains("n.") })
    }

    @Test
    fun testCleanWordWithPersianTranslationInParentheses() {
        val result = VocabularyAuditService.cleanAndExtractWord("libro (کتاب)")
        assertEquals("libro", result.cleanSourceText)
        assertTrue(result.wasModified)
        assertTrue(result.extractedTranslations.contains("کتاب"))
    }

    @Test
    fun testCleanWordWithPairDelimiter() {
        val result = VocabularyAuditService.cleanAndExtractWord("casa : خانه")
        assertEquals("casa", result.cleanSourceText)
        assertTrue(result.wasModified)
        assertTrue(result.extractedTranslations.contains("خانه"))
    }

    @Test
    fun testCleanWordWithNumberingAndQuotes() {
        val result = VocabularyAuditService.cleanAndExtractWord("1. \"gracias\"")
        assertEquals("gracias", result.cleanSourceText)
        assertTrue(result.wasModified)
    }

    @Test
    fun testCleanWordAlreadyClean() {
        val result = VocabularyAuditService.cleanAndExtractWord("estudiar")
        assertEquals("estudiar", result.cleanSourceText)
        assertFalse(result.wasModified)
        assertTrue(result.extractedTranslations.isEmpty())
        assertTrue(result.extractedNotes.isEmpty())
    }

    @Test
    fun testCleanSpanishCorruptedQuestionMarks() {
        // Exact user case: "¿Cuánto es la carrera;¿" -> "¿Cuánto es la carrera?"
        val result1 = VocabularyAuditService.cleanAndExtractWord("¿Cuánto es la carrera;¿")
        assertEquals("¿Cuánto es la carrera?", result1.cleanSourceText)
        assertTrue(result1.wasModified)

        // "¿Cuánto cuesta;¿" -> "¿Cuánto cuesta?"
        val result2 = VocabularyAuditService.cleanAndExtractWord("¿Cuánto cuesta;¿")
        assertEquals("¿Cuánto cuesta?", result2.cleanSourceText)
        assertTrue(result2.wasModified)

        // "¿Cuánto cuesta¿" -> "¿Cuánto cuesta?"
        val result3 = VocabularyAuditService.cleanAndExtractWord("¿Cuánto cuesta¿")
        assertEquals("¿Cuánto cuesta?", result3.cleanSourceText)
        assertTrue(result3.wasModified)

        // "Cuánto cuesta;¿" -> "¿Cuánto cuesta?"
        val result4 = VocabularyAuditService.cleanAndExtractWord("Cuánto cuesta;¿")
        assertEquals("¿Cuánto cuesta?", result4.cleanSourceText)
        assertTrue(result4.wasModified)

        // Valid Spanish question: untouched!
        val resultValid = VocabularyAuditService.cleanAndExtractWord("¿Cuánto cuesta?")
        assertEquals("¿Cuánto cuesta?", resultValid.cleanSourceText)
        assertFalse(resultValid.wasModified)

        // Trailing stray semicolon
        val resultTrailing = VocabularyAuditService.cleanAndExtractWord("palabra;")
        assertEquals("palabra", resultTrailing.cleanSourceText)
        assertTrue(resultTrailing.wasModified)
    }

    @Test
    fun testCleanSpanishExclamationAndQuestionMismatches() {
        // 1. Leading regular '!' instead of inverted '¡'
        val r1 = VocabularyAuditService.cleanAndExtractWord("!No respira!")
        assertEquals("¡No respira!", r1.cleanSourceText)
        assertTrue(r1.wasModified)

        // 2. Missing opening '¡' when ending with '!'
        val r2 = VocabularyAuditService.cleanAndExtractWord("Hasta mañana!")
        assertEquals("¡Hasta mañana!", r2.cleanSourceText)
        assertTrue(r2.wasModified)

        // 3. Mismatched opening '¿' with closing '!'
        val r3 = VocabularyAuditService.cleanAndExtractWord("¿qué nervios!")
        assertEquals("¡qué nervios!", r3.cleanSourceText)
        assertTrue(r3.wasModified)

        // 4. Missing opening '¿' when ending with '?'
        val r4 = VocabularyAuditService.cleanAndExtractWord("De dónde eres?")
        assertEquals("¿De dónde eres?", r4.cleanSourceText)
        assertTrue(r4.wasModified)

        // 5. Duplicate opening '¿' before comma clause
        val r5 = VocabularyAuditService.cleanAndExtractWord("¿Por favor, ¿puedes recoger las mancuernas al terminar?")
        assertEquals("Por favor, ¿puedes recoger las mancuernas al terminar?", r5.cleanSourceText)
        assertTrue(r5.wasModified)

        // 6. Valid "¡Hola!" remains untouched
        val r6 = VocabularyAuditService.cleanAndExtractWord("¡Hola!")
        assertEquals("¡Hola!", r6.cleanSourceText)
        assertFalse(r6.wasModified)
    }

    @Test
    fun testFieldValidationRules() {
        // ۱. واژه سالم اسپانیایی و ترجمه معتبر فارسی -> KEEP, confidence 1.0
        val res1 = FieldValidationEngine.validateRecord("Presión de los neumáticos", listOf("فشار باد لاستیک‌ها"))
        assertEquals(com.manidigit.yadin.domain.model.ReviewAction.KEEP, res1.action)
        assertEquals(1.0, res1.confidence, 0.001)

        // ۲. واژه چندخطی شامل مفاهیم مستقل لاتین -> MANUAL_REVIEW, confidence 0.60
        val res2 = FieldValidationEngine.validateRecord("Dispositivo V-16 چراغ هشدار\nPresión de los neumáticos", listOf("چراغ هشدار"))
        assertEquals(com.manidigit.yadin.domain.model.ReviewAction.MANUAL_REVIEW, res2.action)
        assertEquals(0.60, res2.confidence, 0.001)

        // ۳. اختلاط اسپانیایی و فارسی بدون جداکننده مشخص -> MANUAL_REVIEW, confidence 0.70
        val res3 = FieldValidationEngine.validateRecord("Dispositivo V-16 چراغ هشدار V-16", listOf("چراغ هشدار"))
        assertEquals(com.manidigit.yadin.domain.model.ReviewAction.MANUAL_REVIEW, res3.action)
        assertEquals(0.70, res3.confidence, 0.001)

        // ۴. پرانتز توضیحی یا نقش کلمه -> MOVE_TO_NOTE, confidence 0.98
        val res4 = FieldValidationEngine.validateRecord("correr (v.)", listOf("دویدن"))
        assertEquals(com.manidigit.yadin.domain.model.ReviewAction.MOVE_TO_NOTE, res4.action)
        assertEquals(0.98, res4.confidence, 0.001)
        assertEquals("correr", res4.suggestedWord)
        assertTrue(res4.suggestedNote?.contains("v.") == true)

        // ۵. علامت مخدوش پرسشی اسپانیایی -> SUGGEST_CORRECTION, confidence 0.98
        val res5 = FieldValidationEngine.validateRecord("¿Cuánto es la carrera;¿", listOf("کرایه چقدر است؟"))
        assertEquals(com.manidigit.yadin.domain.model.ReviewAction.SUGGEST_CORRECTION, res5.action)
        assertEquals(0.98, res5.confidence, 0.001)
        assertEquals("¿Cuánto es la carrera?", res5.suggestedWord)

        // ۶. فیلد واژه فقط به فارسی -> MANUAL_REVIEW, confidence 0.40
        val res6 = FieldValidationEngine.validateRecord("کتاب", listOf("libro"))
        assertEquals(com.manidigit.yadin.domain.model.ReviewAction.MANUAL_REVIEW, res6.action)
        assertEquals(0.40, res6.confidence, 0.001)
    }

    @Test
    fun testSeedJsonSpanishPunctuationIsNormalized() {
        val candidateFiles = listOf(
            java.io.File("src/main/assets/seed/vocabulary_seed.json"),
            java.io.File("app/src/main/assets/seed/vocabulary_seed.json")
        ).filter { it.exists() && it.isFile }
        assertTrue("Expected offline vocabulary_seed.json to exist for punctuation check", candidateFiles.isNotEmpty())

        val esEntryRegex = Regex(""""languageCode":\s*"es",\s*"text":\s*"([^"\\]*)",\s*"canonicalKey":\s*"([^"\\]*)"""")

        for (file in candidateFiles) {
            val verifyRaw = file.readText(Charsets.UTF_8)
            val remainingUnnormalized = esEntryRegex.findAll(verifyRaw).count { m ->
                val txt = m.groupValues[1]
                com.manidigit.yadin.domain.text.TextUtilities.normalizeSpanishPunctuation(txt).first != txt
            }
            assertEquals("Expected 0 unnormalized Spanish punctuation entries in ${file.path}", 0, remainingUnnormalized)
        }
    }

    private fun unescapeJson(s: String): String {
        return s.replace("\\\"", "\"")
            .replace("\\n", "\n")
            .replace("\\r", "\r")
            .replace("\\t", "\t")
            .replace("\\\\", "\\")
    }

    private fun parseWorkingListFromRawJson(raw: String): List<VocabularyAuditService.ConceptWorkingData> {
        val contentBlockRegex = Regex(
            """\{\s*"id":\s*"([^"]+)",\s*"conceptId":\s*"([^"]+)",\s*"languageCode":\s*"([^"]+)",\s*"text":\s*"((?:[^"\\]|\\.)*)",\s*"canonicalKey":\s*"((?:[^"\\]|\\.)*)",\s*"note":\s*(null|"(?:[^"\\]|\\.)*"),\s*"translationIndex":\s*(\d+)\s*(?=,|\})"""
        )
        val contentsByConcept = mutableMapOf<String, MutableList<com.manidigit.yadin.data.local.entity.ContentEntity>>()
        for (m in contentBlockRegex.findAll(raw)) {
            val id = m.groupValues[1]
            val cid = m.groupValues[2]
            val lang = m.groupValues[3]
            val text = unescapeJson(m.groupValues[4])
            val cKey = unescapeJson(m.groupValues[5])
            val noteRaw = m.groupValues[6]
            val note = if (noteRaw == "null") null else unescapeJson(noteRaw.substring(1, noteRaw.length - 1))
            val tIdx = m.groupValues[7].toIntOrNull() ?: 0
            contentsByConcept.getOrPut(cid) { mutableListOf() }.add(
                com.manidigit.yadin.data.local.entity.ContentEntity(
                    id = id,
                    conceptId = cid,
                    languageCode = lang,
                    text = text,
                    canonicalKey = cKey,
                    note = note,
                    translationIndex = tIdx
                )
            )
        }
        // Extended bilingual rows carry fields after translationIndex. Require full coverage.
        val expected = Regex(""""languageCode":\s*"(?:es|fa)"\s*,""").findAll(raw).count()
        assertEquals("All seed texts must be parsed", expected, contentsByConcept.values.sumOf { it.size })
        assertTrue(contentsByConcept.values.all { group -> group.any { it.languageCode == "fa" } })
        return contentsByConcept.map { (cid, cts) ->
            val source = cts.firstOrNull { it.languageCode == "es" } ?: cts.firstOrNull()
            val targets = cts.filter { it.id != source?.id }.sortedBy { it.translationIndex }
            val rawSource = source?.text.orEmpty()
            val cleaned = VocabularyAuditService.cleanAndExtractWord(rawSource)
            VocabularyAuditService.ConceptWorkingData(
                concept = com.manidigit.yadin.data.local.entity.ConceptEntity(
                    id = cid,
                    categoryId = null,
                    entryType = com.manidigit.yadin.domain.model.EntryType.WORD,
                    active = true,
                    createdAt = 0L,
                    updatedAt = 0L
                ),
                sourceContent = source,
                targetContents = targets,
                learningState = null,
                allLearningStates = emptyList(),
                allDifficultyStates = emptyList(),
                categoryIds = emptyList(),
                cleanedResult = cleaned,
                spanishAnalysis = com.manidigit.yadin.domain.text.TextUtilities.analyzeSpanishHeadword(cleaned.cleanSourceText)
            )
        }
    }

    @Test
    fun testSeedJsonHasNoUntrackedAuditIssues() {
        val seedFile = listOf(
            java.io.File("src/main/assets/seed/vocabulary_seed.json"),
            java.io.File("app/src/main/assets/seed/vocabulary_seed.json")
        ).firstOrNull { it.exists() && it.isFile }
        assertNotNull("Expected offline vocabulary_seed.json to exist for seed audit test", seedFile)
        val workingList = parseWorkingListFromRawJson(seedFile!!.readText(Charsets.UTF_8))
        var manualReviewCount = 0
        var autoCleanCount = 0
        for (item in workingList) {
            val cid = item.concept.id
            val rawSource = item.sourceContent?.text.orEmpty()
            val rawTrans = item.targetContents.map { it.text }
            val validation = FieldValidationEngine.validateRecord(rawSource, rawTrans, item.sourceContent?.note)
            val normTargets = rawTrans.map { com.manidigit.yadin.domain.text.TextUtilities.normalizePersianTranslation(it, item.cleanedResult.cleanSourceText).first }
            val persianOrthographyChanged = normTargets != rawTrans
            if (validation.action == com.manidigit.yadin.domain.model.ReviewAction.MANUAL_REVIEW || validation.confidence < 0.98) {
                manualReviewCount++
                println("MANUAL_REVIEW: $cid | $rawSource -> $rawTrans | reason=${validation.reason}")
            } else if (validation.action == com.manidigit.yadin.domain.model.ReviewAction.MOVE_TO_NOTE || validation.action == com.manidigit.yadin.domain.model.ReviewAction.SUGGEST_CORRECTION || persianOrthographyChanged || item.cleanedResult.wasModified) {
                autoCleanCount++
                println("AUTO_CLEAN: $cid | $rawSource -> $rawTrans | norm=$normTargets | cleanEs=${item.cleanedResult.cleanSourceText} | action=${validation.action}")
            }
        }

        val partition = VocabularyAuditService.partitionDuplicateGroups(workingList)
        println("SEED_AUDIT_SUMMARY: total=${workingList.size}, definite=${partition.definiteMergeGroups.size}, suspicious=${partition.suspiciousGroups.size}, manualReview=$manualReviewCount, autoClean=$autoCleanCount")
        partition.definiteMergeGroups.forEachIndexed { idx, grp ->
            println("DEFINITE[$idx]: " + grp.joinToString(" + ") { "${it.concept.id}(${it.sourceContent?.text} -> ${it.targetContents.map { t -> t.text }})" })
        }
        partition.suspiciousGroups.forEachIndexed { idx, grp ->
            println("SUSPICIOUS[$idx]: " + grp.joinToString(" vs ") { "${it.concept.id}(${it.sourceContent?.text} -> ${it.targetContents.map { t -> t.text }})" })
        }
        assertTrue("Expected non-empty working list in vocabulary_seed.json", workingList.isNotEmpty())
        // Reviewed legacy collisions and post-G23 (rev 149) duplicate pairs.
        // Valid inflectional pairs (singular/plural, masculine/feminine, slash dual variants) with translation overlap are recognized.
        val pending = setOf(
            // Legacy collisions (retired in rev 149)
            setOf("9cabff00-bfe5-4c20-b2c1-60859005a27b:el piso", "1c0feedf-e320-49b2-9335-f690e3c53d51:piso"),
            setOf("5ce81f41-9578-48eb-8015-e6437e035263:la tienda", "707a36e1-5d3e-472e-9ab2-468f91a11cc3:tienda"),
            setOf("836d416e-4d95-43c2-af37-071c751e9d66:el vaso", "fde9fde7-1aac-4056-806d-c70539e0a12a:vaso"),
            setOf("53060c9b-accf-5370-87f1-0200150d8756:el cuchillo", "6be2bcab-4c13-4c65-92f7-e7ee152ba281:cuchillo"),
            setOf("0c0f2ec1-916a-54b5-ae22-b9ebe8a18a5c:la bolsa", "640d1078-9aa0-41c8-80a9-e63eff7c57fa:bolsa"),
            // Post-G23 live collisions in revision 149
            setOf("07ee9264-7881-4183-9363-87fc9c420473:judía verde", "1055afb0-54be-5a5a-aabe-eec41aa589ae:la judía verde"),
            setOf("890cf0a9-65fc-52e2-bd18-796d2dca8f9c:salida de emergencia", "fdf8fd33-ccbc-5ebe-9d5c-9b99ed7811ca:la salida de emergencia")
        )
        val unexpected = partition.definiteMergeGroups.filter { group ->
            val keySet = group.map { it.concept.id + ":" + it.sourceContent?.text.orEmpty().lowercase() }.toSet()
            if (keySet in pending) return@filter false
            val isGrammatical = group.size == 2 && (
                com.manidigit.yadin.domain.text.TextUtilities.isSpanishMasculineFemininePair(
                    group[0].spanishAnalysis, group[1].spanishAnalysis,
                    group[0].allPersianTranslations(), group[1].allPersianTranslations()
                ) ||
                com.manidigit.yadin.domain.text.TextUtilities.isSpanishPhrasePluralOf(
                    group[0].spanishAnalysis, group[1].spanishAnalysis, group[0].allPersianTranslations()
                ) ||
                com.manidigit.yadin.domain.text.TextUtilities.isSpanishPhrasePluralOf(
                    group[1].spanishAnalysis, group[0].spanishAnalysis, group[1].allPersianTranslations()
                ) ||
                (group.any { it.spanishAnalysis.isSlashDualForm } &&
                    VocabularyAuditPartitioner.hasGroupTranslationOverlap(group))
            )
            !isGrammatical
        }
        assertTrue("Unexpected duplicates: " + unexpected.map { g -> g.map { it.concept.id } }, unexpected.isEmpty())
        assertEquals("Expected 0 manual review items in vocabulary_seed.json", 0, manualReviewCount)
        assertTrue(
            "Expected suspicious groups to stay bounded cleanly for advisory review (was ${partition.suspiciousGroups.size})",
            partition.suspiciousGroups.size <= 5
        )
        assertTrue(
            "Expected auto-clean hints on live server vocabulary to stay minimal (was $autoCleanCount)",
            autoCleanCount <= 25
        )
    }

    @Test
    fun testTransitiveMergeForDuplicatePlusFeminineAndPluralGroups() {
        fun makeItem(
            id: String,
            esText: String,
            faTexts: List<String>,
            scope: String = "global"
        ): VocabularyAuditService.ConceptWorkingData {
            val cleaned = VocabularyAuditService.cleanAndExtractWord(esText)
            val source = com.manidigit.yadin.data.local.entity.ContentEntity(
                id = "cnt-es-$id",
                conceptId = id,
                languageCode = "es",
                text = esText,
                canonicalKey = com.manidigit.yadin.domain.text.TextUtilities.toCanonicalKey(esText),
                note = null,
                translationIndex = 0
            )
            val targets = faTexts.mapIndexed { idx, fa ->
                com.manidigit.yadin.data.local.entity.ContentEntity(
                    id = "cnt-fa-$id-$idx",
                    conceptId = id,
                    languageCode = "fa",
                    text = fa,
                    canonicalKey = com.manidigit.yadin.domain.text.TextUtilities.toCanonicalKey(fa),
                    note = null,
                    translationIndex = idx
                )
            }
            return VocabularyAuditService.ConceptWorkingData(
                concept = com.manidigit.yadin.data.local.entity.ConceptEntity(
                    id = id,
                    categoryId = "cat-1",
                    entryType = com.manidigit.yadin.domain.model.EntryType.WORD,
                    active = true,
                    scope = scope,
                    languageCode = "es",
                    fullText = esText,
                    createdAt = 100L,
                    updatedAt = 100L
                ),
                sourceContent = source,
                targetContents = targets,
                learningState = null,
                allLearningStates = emptyList(),
                allDifficultyStates = emptyList(),
                categoryIds = listOf("cat-1"),
                cleanedResult = cleaned,
                spanishAnalysis = com.manidigit.yadin.domain.text.TextUtilities.analyzeSpanishHeadword(cleaned.cleanSourceText)
            )
        }

        // Case 1: (Pesado #1, pesado #2, pesada) -> 1 transitive definite group -> "Pesado / pesada"
        val case1 = listOf(
            makeItem("g-1", "Pesado", listOf("سنگین")),
            makeItem("g-2", "pesado", listOf("دشوار")),
            makeItem("g-3", "pesada", listOf("سنگین"))
        )
        val p1 = VocabularyAuditService.partitionDuplicateGroups(case1)
        assertEquals(1, p1.definiteMergeGroups.size)
        assertEquals(3, p1.definiteMergeGroups[0].size)
        assertEquals(
            "Pesado / pesada",
            com.manidigit.yadin.domain.text.TextUtilities.selectPreferredSpanishHeadword(
                p1.definiteMergeGroups[0].map { it.cleanedResult.cleanSourceText }
            )
        )

        // Case 2: (Pesado, pesados, pesada) -> 1 transitive definite group -> "Pesado / pesada"
        val case2 = listOf(
            makeItem("m-1", "Pesado", listOf("سنگین")),
            makeItem("m-2", "pesados", listOf("سنگین‌ها")),
            makeItem("m-3", "pesada", listOf("سنگین"))
        )
        val p2 = VocabularyAuditService.partitionDuplicateGroups(case2)
        assertEquals(1, p2.definiteMergeGroups.size)
        assertEquals(3, p2.definiteMergeGroups[0].size)
        assertEquals(
            "Pesado / pesada",
            com.manidigit.yadin.domain.text.TextUtilities.selectPreferredSpanishHeadword(
                p2.definiteMergeGroups[0].map { it.cleanedResult.cleanSourceText }
            )
        )
    }

    @Test
    fun testGrammaticalExclusionsAndHomographProtectionsInAuditPartitioner() {
        fun makeConcept(
            id: String,
            esText: String,
            faTexts: List<String>
        ): VocabularyAuditService.ConceptWorkingData {
            val cleaned = VocabularyAuditService.cleanAndExtractWord(esText)
            val source = com.manidigit.yadin.data.local.entity.ContentEntity(
                id = "cnt-es-$id",
                conceptId = id,
                languageCode = "es",
                text = esText,
                canonicalKey = com.manidigit.yadin.domain.text.TextUtilities.toCanonicalKey(esText),
                note = null,
                translationIndex = 0
            )
            val targets = faTexts.mapIndexed { idx, fa ->
                com.manidigit.yadin.data.local.entity.ContentEntity(
                    id = "cnt-fa-$id-$idx",
                    conceptId = id,
                    languageCode = "fa",
                    text = fa,
                    canonicalKey = com.manidigit.yadin.domain.text.TextUtilities.toCanonicalKey(fa),
                    note = null,
                    translationIndex = idx
                )
            }
            return VocabularyAuditService.ConceptWorkingData(
                concept = com.manidigit.yadin.data.local.entity.ConceptEntity(
                    id = id,
                    categoryId = "cat-1",
                    entryType = com.manidigit.yadin.domain.model.EntryType.WORD,
                    active = true,
                    scope = "global",
                    languageCode = "es",
                    fullText = esText,
                    createdAt = 100L,
                    updatedAt = 100L
                ),
                sourceContent = source,
                targetContents = targets,
                learningState = null,
                allLearningStates = emptyList(),
                allDifficultyStates = emptyList(),
                categoryIds = listOf("cat-1"),
                cleanedResult = cleaned,
                spanishAnalysis = com.manidigit.yadin.domain.text.TextUtilities.analyzeSpanishHeadword(cleaned.cleanSourceText)
            )
        }

        // 1. Six grammatical/distinct pairs that must NEVER appear in suspiciousGroups or false definite merges
        val safePairs = listOf(
            makeConcept("s1a", "anda", listOf("بیا، بفرما، برو")),
            makeConcept("s1b", "andar", listOf("راه رفتن", "بیا، بفرما، برو")),
            makeConcept("s2a", "ayuda", listOf("کمک")),
            makeConcept("s2b", "Ayudar", listOf("کمک")),
            makeConcept("s3a", "¡Tranquilo!", listOf("آرام باش!")),
            makeConcept("s3b", "¡Tranquila!", listOf("آرام باش!")),
            makeConcept("s4a", "El perdón", listOf("ببخشید")),
            makeConcept("s4b", "perdone", listOf("ببخشید")),
            makeConcept("s5a", "patinazo", listOf("سُر خوردن")),
            makeConcept("s5b", "Patinar", listOf("سُر خوردن")),
            makeConcept("s6a", "El manual", listOf("راهنما")),
            makeConcept("s6b", "Manuales", listOf("راهنما"))
        )
        val safePartition = VocabularyAuditService.partitionDuplicateGroups(safePairs)
        assertEquals(0, safePartition.definiteMergeGroups.size)
        assertEquals(0, safePartition.suspiciousGroups.size)

        // 2. Bare-vs-definite homographs and lexicalized plurals must NOT auto-merge
        val homographPairs = listOf(
            makeConcept("h1a", "Pasa", listOf("برگزار می‌شود")),
            makeConcept("h1b", "la pasa", listOf("کشمش")),
            makeConcept("h2a", "mañana", listOf("فردا")),
            makeConcept("h2b", "el mañana", listOf("آینده")),
            makeConcept("h3a", "El valor", listOf("شجاعت", "دلیری")),
            makeConcept("h3b", "los valores", listOf("ارزش‌ها", "اصول اخلاقی")),
            makeConcept("h4a", "vero / vera", listOf("راستین")),
            makeConcept("h4b", "la vera", listOf("لبه")),
            makeConcept("h5a", "el músico", listOf("نوازنده", "موسیقی‌دان")),
            makeConcept("h5b", "la música", listOf("موسیقی"))
        )
        val homographPartition = VocabularyAuditService.partitionDuplicateGroups(homographPairs)
        assertEquals(0, homographPartition.definiteMergeGroups.size)

        // 3. Genuine typo with identical Persian translation MUST still be flagged as suspicious
        val typoPartition = VocabularyAuditService.partitionDuplicateGroups(
            listOf(
                makeConcept("t1", "tienes", listOf("داری")),
                makeConcept("t2", "tienen", listOf("داری"))
            )
        )
        assertEquals(1, typoPartition.suspiciousGroups.size)
    }
}
