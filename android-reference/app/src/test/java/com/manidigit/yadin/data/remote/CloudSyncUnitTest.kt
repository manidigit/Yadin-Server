package com.manidigit.yadin.data.remote

import com.manidigit.yadin.data.local.entity.AchievementEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.repository.SeedManifestParser
import com.manidigit.yadin.data.sync.SyncPayloadBuilder
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CloudSyncUnitTest {

    @Test
    fun simpleJson_roundTripsUnicodeAndNestedStructures() {
        val original = linkedMapOf<String, Any?>(
            "word" to "el corazón",
            "meaning" to "قلب «دل»\nخط دوم",
            "count" to 42L,
            "retention" to 0.92,
            "active" to true,
            "note" to null,
            "tags" to listOf("A1", "عمومی")
        )
        val encoded = SimpleJson.stringify(original)
        val decoded = SimpleJson.parseObject(encoded)

        assertEquals("el corazón", decoded["word"])
        assertEquals("قلب «دل»\nخط دوم", decoded["meaning"])
        assertEquals(42L, (decoded["count"] as Number).toLong())
        assertEquals(0.92, (decoded["retention"] as Number).toDouble(), 0.0001)
        assertEquals(true, decoded["active"])
        assertNull(decoded["note"])
        assertEquals(listOf("A1", "عمومی"), decoded["tags"])
    }

    @Test
    fun cloudJsonCodec_parsesManifestAndServerDelta() {
        val manifestJson = """
            {
              "schemaVersion": 1,
              "revisionNumber": 124,
              "seedRevision": 124,
              "seedVersion": "seed_v2_rev124",
              "bundledBaselineRevision": 120,
              "conceptCount": 1412,
              "categoriesCount": 18,
              "sizeBytes": 0,
              "changelogFa": "افزودن کلمات جدید سفر",
              "changelogEn": "Added travel words",
              "publishedAt": "2026-11-29T10:00:00Z"
            }
        """.trimIndent()

        val serverManifest = CloudJsonCodec.parseManifest(manifestJson)
        assertEquals(124, serverManifest.revisionNumber)
        assertEquals(1412, serverManifest.conceptCount)
        assertEquals("seed_v2_rev124", serverManifest.seedVersion)

        val remoteManifest = SeedManifestParser.fromServerManifest(serverManifest)
        assertTrue(remoteManifest.isServerIncremental)
        assertEquals(124, remoteManifest.seedRevision)
        assertEquals("افزودن کلمات جدید سفر", remoteManifest.changelogFa)

        val changesJson = """
            {
              "sinceRevision": 120,
              "latestRevision": 124,
              "hasMore": false,
              "nextCursor": null,
              "changes": [
                {
                  "changeId": 99,
                  "revisionNumber": 124,
                  "conceptId": "c_new_1",
                  "operation": "upsert",
                  "concept": {
                    "id": "c_new_1",
                    "entryType": "WORD",
                    "categoryId": "cat_travel",
                    "categoryIds": ["cat_travel"],
                    "defaultDifficulty": "MEDIUM",
                    "active": true,
                    "version": 2,
                    "contents": [
                      {
                        "id": "ct_es_1",
                        "languageCode": "es",
                        "contentType": "term",
                        "text": "el billete",
                        "canonicalKey": "billete",
                        "note": null,
                        "translationIndex": 0
                      },
                      {
                        "id": "ct_fa_1",
                        "languageCode": "fa",
                        "contentType": "translation",
                        "text": "بلیط",
                        "canonicalKey": "بلیط",
                        "note": null,
                        "translationIndex": 0
                      }
                    ]
                  }
                }
              ]
            }
        """.trimIndent()

        val parsedChanges = CloudJsonCodec.parseVocabChanges(changesJson)
        assertEquals(124, parsedChanges.latestRevision)
        assertEquals(1, parsedChanges.changes.size)
        val first = parsedChanges.changes.first()
        assertEquals("c_new_1", first.conceptId)
        assertNotNull(first.concept)
        assertEquals(2, first.concept!!.contents.size)
        assertEquals("بلیط", first.concept!!.contents[1].text)
    }

    @Test
    fun cloudJsonCodec_parsesPushPullSettingsAndErrors() {
        val pushResp = CloudJsonCodec.parseSyncPushResponse(
            """
            {
              "results": [
                {"index": 0, "operationId": "op-1", "entityType": "user_setting", "entityId": "isDark", "status": "applied", "version": 3},
                {"index": 1, "operationId": "op-2", "entityType": "user_setting", "entityId": "seedRevision", "status": "rejected", "code": "DEVICE_ONLY_SETTING", "message": "Device-only"}
              ],
              "latestCursor": 77,
              "serverTime": "2026-11-29T12:00:00Z"
            }
            """.trimIndent()
        )
        assertEquals(2, pushResp.results.size)
        assertEquals("applied", pushResp.results[0].status)
        assertEquals(3, pushResp.results[0].version)
        assertEquals("DEVICE_ONLY_SETTING", pushResp.results[1].code)
        assertEquals(77L, pushResp.latestCursor)

        val pullResp = CloudJsonCodec.parseSyncPullResponse(
            """
            {
              "changes": [
                {
                  "seq": 78,
                  "entityType": "achievement",
                  "entityId": "first_10_reviews",
                  "operation": "upsert",
                  "version": 2,
                  "payload": {"achievementId": "first_10_reviews", "progress": 10, "unlockedAt": 1732872000000},
                  "createdAt": "2026-11-29T12:01:00Z"
                }
              ],
              "nextCursor": 78,
              "hasMore": false,
              "serverTime": "2026-11-29T12:02:00Z"
            }
            """.trimIndent()
        )
        assertEquals(1, pullResp.changes.size)
        assertEquals(78L, pullResp.nextCursor)
        assertFalse(pullResp.hasMore)

        val settings = CloudJsonCodec.parseSettingsResponse(
            """
            {
              "settings": {
                "isDark": {"value": false, "version": 4},
                "themeId": {"value": "emerald", "version": 2}
              }
            }
            """.trimIndent()
        )
        assertEquals(2, settings.size)
        val isDark = settings.first { it.key == "isDark" }
        assertEquals(false, isDark.value)
        assertEquals(4, isDark.version)

        val apiErr = CloudJsonCodec.extractApiError(
            401,
            """{"error":{"code":"INVALID_CREDENTIALS","message":"Wrong password"}}"""
        )
        assertEquals(401, apiErr.httpStatus)
        assertEquals("INVALID_CREDENTIALS", apiErr.errorCode)
        assertEquals("Wrong password", apiErr.message)
    }

    @Test
    fun syncPayloadBuilder_filtersDeviceOnlySettingsAndPreservesPushOrder() {
        assertFalse(SyncPayloadBuilder.isSyncableSettingKey("seedImported"))
        assertFalse(SyncPayloadBuilder.isSyncableSettingKey("seedVersion"))
        assertFalse(SyncPayloadBuilder.isSyncableSettingKey("seedRevision"))
        assertTrue(SyncPayloadBuilder.isSyncableSettingKey("themeId"))
        assertTrue(SyncPayloadBuilder.isSyncableSettingKey("fsrsDesiredRetention"))

        assertTrue(
            SyncPayloadBuilder.entityPushPriority(SyncPayloadBuilder.ENTITY_PERSONAL_CATEGORY) <
                SyncPayloadBuilder.entityPushPriority(SyncPayloadBuilder.ENTITY_PERSONAL_CONCEPT)
        )
        assertTrue(
            SyncPayloadBuilder.entityPushPriority(SyncPayloadBuilder.ENTITY_PERSONAL_CONCEPT) <
                SyncPayloadBuilder.entityPushPriority(SyncPayloadBuilder.ENTITY_LEARNING_STATE)
        )
        assertTrue(
            SyncPayloadBuilder.entityPushPriority(SyncPayloadBuilder.ENTITY_REVIEW_SESSION) <
                SyncPayloadBuilder.entityPushPriority(SyncPayloadBuilder.ENTITY_REVIEW_HISTORY)
        )

        val boolSetting = SyncPayloadBuilder.settingPayload("isDark", "true")
        assertEquals(true, boolSetting["value"])

        val intSetting = SyncPayloadBuilder.settingPayload("difficultyThreshold", "3")
        assertEquals(3, intSetting["value"])

        val doubleSetting = SyncPayloadBuilder.settingPayload("fsrsDesiredRetention", "0.95")
        assertEquals(0.95, doubleSetting["value"] as Double, 0.0001)

        assertEquals("3", SyncPayloadBuilder.settingValueToRoomString(3.0))
        assertEquals("0.95", SyncPayloadBuilder.settingValueToRoomString(0.95))
        assertEquals("false", SyncPayloadBuilder.settingValueToRoomString(false))
    }

    @Test
    fun syncPayloadBuilder_serializesDomainEntitiesCleanly() {
        val catPayload = SyncPayloadBuilder.personalCategoryPayload(
            id = "cat_custom_1",
            name = "سفر و گردشگری",
            sortOrder = 4
        )
        assertEquals("cat_custom_1", catPayload["id"])
        assertEquals("سفر و گردشگری", catPayload["name"])
        assertEquals(4, catPayload["sortOrder"])

        val learning = LearningStateEntity(
            id = "ls_1",
            conceptId = "c_1",
            direction = CardDirection.NORMAL,
            stage = Stage.WEEKLY,
            nextReviewDay = "2026-12-05",
            lastReviewedDay = "2026-11-29",
            sm2Repetitions = 3,
            sm2EasinessFactor = 2.6,
            sm2IntervalDays = 7,
            fsrsStability = 8.5,
            fsrsDifficulty = 4.2,
            fsrsReps = 3,
            fsrsLapses = 0,
            fsrsState = 2,
            createdAt = 1000L,
            updatedAt = 2000L
        )
        val lPayload = SyncPayloadBuilder.learningStatePayload(learning)
        assertEquals("WEEKLY", lPayload["stage"])
        assertEquals("NORMAL", lPayload["direction"])
        assertEquals(8.5, lPayload["fsrsStability"] as Double, 0.0001)

        val diffZeroTs = DifficultyStateEntity(
            id = "ds_1",
            conceptId = "c_1",
            direction = CardDirection.REVERSE,
            current = VocabularyDifficulty.HARD,
            consecutiveCorrect = 0,
            consecutiveWrong = 2,
            hasReachedVeryHard = true,
            updatedAt = 0L
        )
        val dPayload = SyncPayloadBuilder.difficultyStatePayload(diffZeroTs, updatedAtMs = 3000L)
        assertEquals("HARD", dPayload["currentDifficulty"])
        assertEquals(true, dPayload["hasReachedVeryHard"])
        assertEquals(3000L, dPayload["clientUpdatedAt"])

        val diffWithOwnTs = diffZeroTs.copy(updatedAt = 9500L)
        val dPayloadOwnTs = SyncPayloadBuilder.difficultyStatePayload(diffWithOwnTs, updatedAtMs = 3000L)
        assertEquals(9500L, dPayloadOwnTs["clientUpdatedAt"])

        val history = ReviewHistoryEntity(
            id = "rh_1",
            sessionId = "sess_1",
            reviewAttemptId = "att_1",
            conceptId = "c_1",
            direction = CardDirection.NORMAL,
            reviewedAt = 4000L,
            reviewedDay = "2026-11-29",
            isCorrect = true,
            reviewType = ReviewType.FSRS,
            mode = ReviewMode.QUIZ,
            stageBefore = Stage.DAILY,
            quizLevel = QuizLevel.NORMAL,
            optionsJson = "[\"a\",\"b\"]",
            selectedIndex = 0,
            correctIndex = 0
        )
        val hPayload = SyncPayloadBuilder.reviewHistoryPayload(history)
        assertEquals("att_1", hPayload["reviewAttemptId"])
        assertEquals("QUIZ", hPayload["mode"])
        assertEquals("FSRS", hPayload["reviewType"])

        val ach = AchievementEntity(id = "streak_7", progress = 7, unlockedAt = 5000L)
        val aPayload = SyncPayloadBuilder.achievementPayload(ach)
        assertEquals("streak_7", aPayload["achievementId"])
        assertEquals(7, aPayload["progress"])

        val concept = ConceptEntity(
            id = "user_c_1",
            entryType = EntryType.WORD,
            categoryId = "cat_1",
            active = true,
            createdAt = 100L,
            updatedAt = 200L
        )
        val contents = listOf(
            ContentEntity("ct_1", "user_c_1", "es", "hola", "hola", null, 0),
            ContentEntity("ct_2", "user_c_1", "fa", "سلام", "سلام", null, 0)
        )
        val pPayload = SyncPayloadBuilder.personalConceptPayload(concept, contents, listOf("cat_1"))
        assertEquals("user_c_1", pPayload["id"])
        assertEquals(true, pPayload["active"])
        @Suppress("UNCHECKED_CAST")
        val contentList = pPayload["contents"] as List<Map<String, Any?>>
        assertEquals(2, contentList.size)
        assertEquals("term", contentList[0]["contentType"])
        assertEquals("translation", contentList[1]["contentType"])
    }

    @Test
    fun syncPayloadBuilder_excludesUntouchedSeedDifficultyStates() {
        val untouchedLearning = LearningStateEntity(
            id = "ls_untouched",
            conceptId = "seed_hard_word",
            direction = CardDirection.NORMAL,
            stage = Stage.DAILY,
            nextReviewDay = "2026-11-29",
            lastReviewedDay = null
        )
        assertFalse(SyncPayloadBuilder.isPracticedLearningState(untouchedLearning))

        // کلمه‌ای که در فایل Seed از روز اول HARD یا VERY_HARD بوده اما کاربر هیچ تمرینی روی آن انجام نداده است
        val untouchedSeedHardDiff = DifficultyStateEntity(
            id = "ds_untouched_vh",
            conceptId = "seed_hard_word",
            direction = CardDirection.NORMAL,
            current = VocabularyDifficulty.VERY_HARD,
            consecutiveCorrect = 0,
            consecutiveWrong = 0,
            hasReachedVeryHard = true
        )
        assertFalse(
            SyncPayloadBuilder.isPracticedDifficultyState(
                untouchedSeedHardDiff,
                practicedConceptDirections = emptySet()
            )
        )

        // همان کلمه به محض اینکه کاربر حتی یک بار آن را مرور کند، باید در صف سینک قرار بگیرد
        val practicedLearning = untouchedLearning.copy(lastReviewedDay = "2026-11-29", fsrsReps = 1)
        assertTrue(SyncPayloadBuilder.isPracticedLearningState(practicedLearning))
        val practicedSet = setOf(practicedLearning.conceptId to practicedLearning.direction)
        assertTrue(SyncPayloadBuilder.isPracticedDifficultyState(untouchedSeedHardDiff, practicedSet))
    }

    @Test
    fun cloudJsonCodec_parsesAuthConfigCorrectly() {
        val enabled = CloudJsonCodec.parseAuthConfig(
            """{"googleEnabled":true,"googleClientId":"12345.apps.googleusercontent.com"}"""
        )
        assertTrue(enabled.googleEnabled)
        assertEquals("12345.apps.googleusercontent.com", enabled.googleClientId)

        val disabled = CloudJsonCodec.parseAuthConfig(
            """{"googleEnabled":false,"googleClientId":null}"""
        )
        assertFalse(disabled.googleEnabled)
        assertNull(disabled.googleClientId)

        val misconfigured = CloudJsonCodec.parseAuthConfig(
            """{"googleEnabled":true,"googleClientId":"  "}"""
        )
        assertFalse(misconfigured.googleEnabled)
        assertNull(misconfigured.googleClientId)
    }

    @Test
    fun cloudJsonCodec_handlesPhase2CursorExpiredAndLegacyPullResponses() {
        // Legacy server payload without any Phase-2 cursor metadata fields
        val legacyPull = CloudJsonCodec.parseSyncPullResponse(
            """
            {
              "changes": [],
              "nextCursor": 42,
              "hasMore": false,
              "serverTime": "2026-12-20T00:00:00Z"
            }
            """.trimIndent()
        )
        assertEquals(42L, legacyPull.nextCursor)
        assertFalse(legacyPull.cursorExpired)
        assertNull(legacyPull.cursorExpiredReason)
        assertNull(legacyPull.recommendedResetCursor)
        assertNull(legacyPull.earliestAvailableCursor)
        assertNull(legacyPull.latestCursor)

        // Phase-2 server payload with stringified recommendedResetCursor ("0")
        val expiredPull = CloudJsonCodec.parseSyncPullResponse(
            """
            {
              "changes": [],
              "nextCursor": 250,
              "hasMore": false,
              "cursorExpired": true,
              "cursorExpiredReason": "HISTORY_LOG_PRUNED",
              "recommendedResetCursor": "0",
              "earliestAvailableCursor": 100,
              "latestCursor": 250,
              "serverTime": "2026-12-28T10:00:00Z"
            }
            """.trimIndent()
        )
        assertTrue(expiredPull.cursorExpired)
        assertEquals("HISTORY_LOG_PRUNED", expiredPull.cursorExpiredReason)
        assertEquals(0L, expiredPull.recommendedResetCursor)
        assertEquals(100L, expiredPull.earliestAvailableCursor)
        assertEquals(250L, expiredPull.latestCursor)
    }
}
