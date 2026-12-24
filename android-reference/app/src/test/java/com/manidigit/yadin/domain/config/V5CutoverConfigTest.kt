package com.manidigit.yadin.domain.config

import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.domain.algorithm.BilingualReviewEngine
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.QuizLevel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class V5CutoverConfigTest {

    @Test
    fun defaultsRemainRollbackSafe() {
        val cfg = V5CutoverConfig()
        assertEquals(BilingualReviewCutoverMode.LEGACY, cfg.mode)
        assertFalse(cfg.lazyCardStateReads)
        assertTrue(cfg.legacyDualWrite)
        assertTrue(cfg.isRollbackReady)
        assertEquals("conservative", cfg.nToOneRule)
        assertEquals(30, cfg.monitoringWindowDays)
    }

    @Test
    fun parsesAndClampsRawFlagsSafely() {
        val invalid = V5CutoverConfig.fromRaw(
            modeRaw = "unknown",
            lazyCardStateReadsRaw = "nope",
            legacyDualWriteRaw = "invalid",
            nToOneRuleRaw = "",
            monitoringWindowDaysRaw = "3"
        )
        assertEquals(BilingualReviewCutoverMode.LEGACY, invalid.mode)
        assertFalse(invalid.lazyCardStateReads)
        assertTrue(invalid.legacyDualWrite)
        assertEquals("conservative", invalid.nToOneRule)
        assertEquals(14, invalid.monitoringWindowDays)

        val active = V5CutoverConfig.fromRaw(
            modeRaw = "BILINGUAL",
            lazyCardStateReadsRaw = "true",
            legacyDualWriteRaw = "true",
            monitoringWindowDaysRaw = "45"
        )
        assertEquals(BilingualReviewCutoverMode.BILINGUAL, active.mode)
        assertTrue(active.shouldUseBilingualEngine(hasTranslations = true))
        assertFalse(active.shouldUseBilingualEngine(hasTranslations = false))
        assertTrue(active.shouldUseLazyCardStateRead(hasUserCardStateTable = true))
        assertEquals(45, active.monitoringWindowDays)
    }

    @Test
    fun resolveQuizWithCutoverGatesModesAndBlocksCrossStageEquivalents() {
        val concepts = mapOf(
            "fa-home" to ConceptEntity(
                id = "fa-home", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "fa", fullText = "خانه", scope = "global", active = true
            ),
            "es-casa" to ConceptEntity(
                id = "es-casa", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "es", fullText = "casa", priorityStage = 1, scope = "global", active = true
            ),
            "es-hogar" to ConceptEntity(
                id = "es-hogar", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "es", fullText = "hogar", priorityStage = 2, scope = "global", active = true
            ),
            "es-libro" to ConceptEntity(
                id = "es-libro", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "es", fullText = "libro", priorityStage = 1, scope = "global", active = true
            ),
            "es-mesa" to ConceptEntity(
                id = "es-mesa", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "es", fullText = "mesa", priorityStage = 1, scope = "global", active = true
            ),
            "es-silla" to ConceptEntity(
                id = "es-silla", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "es", fullText = "silla", priorityStage = 1, scope = "global", active = true
            )
        )
        val translations = listOf(
            TranslationEntity(id = "t1", esId = "es-casa", faId = "fa-home", esOrder = 0, faOrder = 0, scope = "global"),
            TranslationEntity(id = "t2", esId = "es-hogar", faId = "fa-home", esOrder = 0, faOrder = 1, scope = "global")
        )

        val legacyRes = BilingualReviewEngine.resolveQuizWithCutover(
            cutoverConfig = V5CutoverConfig(mode = BilingualReviewCutoverMode.LEGACY),
            promptId = "fa-home",
            direction = CardDirection.REVERSE,
            conceptsById = concepts,
            translations = translations
        )
        assertNull(legacyRes)

        val shadowRes = BilingualReviewEngine.resolveQuizWithCutover(
            cutoverConfig = V5CutoverConfig(mode = BilingualReviewCutoverMode.SHADOW),
            promptId = "fa-home",
            direction = CardDirection.REVERSE,
            conceptsById = concepts,
            translations = translations,
            stageFilter = 1
        )
        assertNotNull(shadowRes)
        assertFalse(shadowRes!!.isFallbackFlashcard)
        assertFalse(shadowRes.quizQuestion!!.options.contains("hogar"))

        val bilingualNoLinks = BilingualReviewEngine.resolveQuizWithCutover(
            cutoverConfig = V5CutoverConfig(mode = BilingualReviewCutoverMode.BILINGUAL),
            promptId = "fa-home",
            direction = CardDirection.REVERSE,
            conceptsById = concepts,
            translations = emptyList(),
            quizLevel = QuizLevel.BEGINNER
        )
        assertNull(bilingualNoLinks)
    }

    @Test
    fun buildReversePromptQueueDeduplicatesAndSyncPayloadOmitsDeprecatedColumns() {
        val concepts = mapOf(
            "fa-home" to ConceptEntity(
                id = "fa-home", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "fa", fullText = "خانه", priorityStage = 1, scope = "global", active = true
            ),
            "fa-book" to ConceptEntity(
                id = "fa-book", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "fa", fullText = "کتاب", priorityStage = 3, scope = "global", active = true
            ),
            // Intentionally assign contrasting Spanish stages to verify REVERSE never inherits ES target stages.
            "es-casa" to ConceptEntity(
                id = "es-casa", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "es", fullText = "casa", priorityStage = 10, scope = "global", active = true
            ),
            "es-hogar" to ConceptEntity(
                id = "es-hogar", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "es", fullText = "hogar", priorityStage = 20, scope = "global", active = true
            ),
            "es-libro" to ConceptEntity(
                id = "es-libro", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "es", fullText = "libro", priorityStage = 1, scope = "global", active = true
            )
        )
        val translations = listOf(
            TranslationEntity(id = "t1", esId = "es-casa", faId = "fa-home", esOrder = 0, faOrder = 0, scope = "global"),
            TranslationEntity(id = "t1-dup", esId = "es-casa", faId = "fa-home", esOrder = 1, faOrder = 2, scope = "global"),
            TranslationEntity(id = "t2", esId = "es-hogar", faId = "fa-home", esOrder = 0, faOrder = 1, scope = "global"),
            TranslationEntity(id = "t3", esId = "es-libro", faId = "fa-book", esOrder = 0, faOrder = 0, scope = "global")
        )
        val queue = BilingualReviewEngine.buildReversePromptQueue(concepts, translations)
        assertEquals(2, queue.size)
        assertEquals("fa-home", queue[0].promptId)
        assertEquals(1, queue[0].minPriorityStage)
        assertEquals(2, queue[0].validTargets.size)
        assertEquals(setOf("es-casa", "es-hogar"), queue[0].validAnswerIds)
        assertEquals("fa-book", queue[1].promptId)
        assertEquals(3, queue[1].minPriorityStage)

        val ucs = com.manidigit.yadin.data.local.entity.UserCardStateEntity(
            id = "ucs-1",
            conceptId = "fa-home",
            direction = CardDirection.REVERSE,
            targetLanguage = "es",
            totalReviews = 3,
            totalCorrect = 2,
            lapses = 1,
            lastAttemptAt = 1234L,
            lastDeviceId = "dev-1",
            rev = 2L
        )
        val payload = com.manidigit.yadin.data.sync.SyncPayloadBuilder.userCardStatePayload(ucs)
        assertEquals("user_card_state", com.manidigit.yadin.data.sync.SyncPayloadBuilder.ENTITY_USER_CARD_STATE)
        assertEquals("fa-home", payload["conceptId"])
        assertEquals("fa-home", payload["promptEntryId"])
        assertEquals("REVERSE", payload["direction"])
        assertEquals("es", payload["targetLanguage"])
        assertEquals(3, payload["totalReviews"])
        assertFalse(payload.containsKey("monthlyWrongCount"))
        assertFalse(payload.containsKey("hasPathFailure"))
    }

    @Test
    fun reverseQueueNeverInheritsSpanishTargetStageWhenPersianStageIsNull() {
        val concepts = mapOf(
            "fa-home" to ConceptEntity(
                id = "fa-home", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "fa", fullText = "خانه", priorityStage = null, scope = "global", active = true
            ),
            "fa-book" to ConceptEntity(
                id = "fa-book", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "fa", fullText = "کتاب", priorityStage = null, scope = "global", active = true
            ),
            "es-casa" to ConceptEntity(
                id = "es-casa", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "es", fullText = "casa", priorityStage = 1, scope = "global", active = true
            ),
            "es-libro" to ConceptEntity(
                id = "es-libro", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "es", fullText = "libro", priorityStage = 3, scope = "global", active = true
            )
        )
        val translations = listOf(
            TranslationEntity(id = "t1", esId = "es-casa", faId = "fa-home", esOrder = 0, faOrder = 0, scope = "global"),
            TranslationEntity(id = "t2", esId = "es-libro", faId = "fa-book", esOrder = 0, faOrder = 0, scope = "global")
        )
        val queue = BilingualReviewEngine.buildReversePromptQueue(concepts, translations)
        assertEquals(2, queue.size)
        // Both null FA stages stay null (no ES stage leak) and tie-break deterministically by promptId.
        assertEquals("fa-book", queue[0].promptId)
        assertNull(queue[0].minPriorityStage)
        assertEquals("fa-home", queue[1].promptId)
        assertNull(queue[1].minPriorityStage)
    }

    @Test
    fun oppositeDirectionPriorityRespectsThreeBucketsAndIgnoresDeletedLinks() {
        val concepts = mapOf(
            "fa-due" to ConceptEntity(
                id = "fa-due", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "fa", fullText = "آب", priorityStage = 5, scope = "global", active = true
            ),
            "fa-opp" to ConceptEntity(
                id = "fa-opp", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "fa", fullText = "خانه", priorityStage = 10, scope = "global", active = true
            ),
            "fa-deleted-link" to ConceptEntity(
                id = "fa-deleted-link", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "fa", fullText = "کتاب", priorityStage = 2, scope = "global", active = true
            ),
            "fa-normal" to ConceptEntity(
                id = "fa-normal", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "fa", fullText = "نان", priorityStage = 3, scope = "global", active = true
            ),
            "es-casa" to ConceptEntity(
                id = "es-casa", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "es", fullText = "casa", priorityStage = 1, scope = "global", active = true
            ),
            "es-hogar" to ConceptEntity(
                id = "es-hogar", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "es", fullText = "hogar", priorityStage = 4, scope = "global", active = true
            ),
            "es-libro" to ConceptEntity(
                id = "es-libro", categoryId = "cat", entryType = EntryType.WORD,
                languageCode = "es", fullText = "libro", priorityStage = 1, scope = "global", active = true
            )
        )
        val translations = listOf(
            TranslationEntity(id = "t1", esId = "es-casa", faId = "fa-opp", esOrder = 0, faOrder = 0, scope = "global"),
            TranslationEntity(id = "t2", esId = "es-hogar", faId = "fa-opp", esOrder = 0, faOrder = 1, scope = "global"),
            TranslationEntity(id = "t3-del", esId = "es-libro", faId = "fa-deleted-link", esOrder = 0, faOrder = 0, scope = "global", deletedAt = 999L)
        )
        val practicedNormal = setOf("es-casa", "es-libro")
        val oppIds = BilingualReviewEngine.collectOppositePracticedPromptIds(
            conceptsById = concepts,
            translations = translations,
            activeDirection = CardDirection.REVERSE,
            isPracticed = { id, dir -> dir == CardDirection.NORMAL && id in practicedNormal }
        )
        assertEquals(setOf("fa-opp"), oppIds)

        val ordered = BilingualReviewEngine.partitionByOppositeDirectionPriority(
            candidates = listOf("fa-normal", "fa-deleted-link", "fa-opp", "fa-due"),
            isUrgentDue = { it == "fa-due" },
            idOf = { it },
            oppositePracticedIds = oppIds
        )
        assertEquals(listOf("fa-due", "fa-opp", "fa-normal", "fa-deleted-link"), ordered)

        val faOppQuestion = BilingualReviewEngine.buildPromptQuestion(
            promptId = "fa-opp",
            direction = CardDirection.REVERSE,
            conceptsById = concepts,
            translations = translations
        )
        assertNotNull(faOppQuestion)
        assertEquals("casa، hogar", faOppQuestion!!.combinedAnswerDisplay)
    }

    @Test
    fun parseReadyCutoverParsesValidPayloadAndFailsSoftWhenMalformed() {
        val serverPayload = """
            {
              "status": "ready",
              "v5Cutover": {
                "reviewMode": "bilingual",
                "lazyCardStateReads": false,
                "legacyDualWrite": true,
                "nToOneRule": "conservative",
                "monitoringWindowDays": 30,
                "userCardStateTableReady": true
              }
            }
        """.trimIndent()
        val parsedServer = com.manidigit.yadin.data.remote.CloudJsonCodec.parseReadyCutover(serverPayload)
        assertNotNull(parsedServer)
        assertEquals("bilingual", parsedServer!!.bilingualReviewMode)
        assertFalse(parsedServer.lazyCardStateReads)
        assertTrue(parsedServer.legacyDualWrite)
        assertEquals("conservative", parsedServer.nToOneRule)
        assertEquals(30, parsedServer.monitoringWindowDays)
        assertTrue(parsedServer.userCardStateTableReady)

        val legacyKeyPayload = """
            {
              "status": "ready",
              "v5Cutover": {
                "bilingualReviewMode": "shadow"
              }
            }
        """.trimIndent()
        val parsedLegacyKey = com.manidigit.yadin.data.remote.CloudJsonCodec.parseReadyCutover(legacyKeyPayload)
        assertNotNull(parsedLegacyKey)
        assertEquals("shadow", parsedLegacyKey!!.bilingualReviewMode)

        val omittedModePayload = """{"status": "ready", "v5Cutover": {"userCardStateTableReady": true}}"""
        val parsedDefault = com.manidigit.yadin.data.remote.CloudJsonCodec.parseReadyCutover(omittedModePayload)
        assertNotNull(parsedDefault)
        assertEquals("bilingual", parsedDefault!!.bilingualReviewMode)

        assertNull(com.manidigit.yadin.data.remote.CloudJsonCodec.parseReadyCutover("{}"))
        assertNull(com.manidigit.yadin.data.remote.CloudJsonCodec.parseReadyCutover("not-json"))
    }
}
