package com.manidigit.yadin.data.repository

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.AchievementEntity
import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SessionStatus
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class BackupRepositoryRoomIntegrationTest {

    private lateinit var context: Context
    private lateinit var db: YadinDatabase
    private lateinit var backupRepo: BackupRepository

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        db = Room.inMemoryDatabaseBuilder(context, YadinDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        backupRepo = BackupRepository(
            context = context,
            database = db,
            conceptDao = db.conceptDao(),
            learningDao = db.learningDao(),
            reviewSessionDao = db.reviewSessionDao(),
            settingsDao = db.settingsDao(),
            achievementDao = db.achievementDao()
        )
    }

    @After
    fun tearDown() {
        db.close()
    }

    @Test
    fun `vocab-only REPLACE restore preserves progress and user_card_state even when focusConcepts exist`() = runBlocking {
        val now = 1_750_000_000_000L
        val cat = CategoryEntity(id = "cat-1", name = "عمومی", sortOrder = 0, isDefault = true)
        db.conceptDao().insertCategory(cat)

        val retainedEs = ConceptEntity(
            id = "es-retained",
            entryType = EntryType.WORD,
            categoryId = cat.id,
            active = true,
            createdAt = now - 10_000L,
            updatedAt = now - 5_000L,
            scope = "personal",
            languageCode = "es",
            fullText = "casa"
        )
        val removedEs = ConceptEntity(
            id = "es-removed",
            entryType = EntryType.WORD,
            categoryId = cat.id,
            active = true,
            createdAt = now - 10_000L,
            updatedAt = now - 5_000L,
            scope = "personal",
            languageCode = "es",
            fullText = "perro"
        )
        val faRetainedId = BilingualCatalogSupport.deterministicFaConceptId("personal", "خانه")
        val faRetained = ConceptEntity(
            id = faRetainedId,
            entryType = EntryType.WORD,
            active = true,
            createdAt = now - 10_000L,
            updatedAt = now - 5_000L,
            scope = "personal",
            languageCode = "fa",
            fullText = "خانه"
        )
        db.conceptDao().insertConcepts(listOf(retainedEs, removedEs, faRetained))
        db.conceptDao().insertContents(
            listOf(
                ContentEntity("cnt-1", retainedEs.id, "es", "casa", "casa", null, 0),
                ContentEntity("cnt-2", retainedEs.id, "fa", "خانه", "خانه", null, 0),
                ContentEntity("cnt-3", removedEs.id, "es", "perro", "perro", null, 0),
                ContentEntity("cnt-4", removedEs.id, "fa", "سگ", "سگ", null, 0)
            )
        )
        db.focusConceptDao().upsertFocusConcept(
            FocusConceptEntity(conceptId = retainedEs.id, isFocused = true, priority = 2, note = "focus")
        )

        db.learningDao().insertLearningStates(
            listOf(
                LearningStateEntity(
                    id = "ls-retained",
                    conceptId = retainedEs.id,
                    direction = CardDirection.NORMAL,
                    stage = Stage.MONTHLY,
                    nextReviewDay = "2026-12-30",
                    lastReviewedDay = "2026-12-01",
                    sm2Repetitions = 4,
                    updatedAt = now
                ),
                LearningStateEntity(
                    id = "ls-removed",
                    conceptId = removedEs.id,
                    direction = CardDirection.NORMAL,
                    stage = Stage.WEEKLY,
                    nextReviewDay = "2026-12-25",
                    lastReviewedDay = "2026-12-18",
                    sm2Repetitions = 2,
                    updatedAt = now
                )
            )
        )
        db.learningDao().insertDifficultyStates(
            listOf(
                DifficultyStateEntity(
                    id = "ds-retained",
                    conceptId = retainedEs.id,
                    direction = CardDirection.NORMAL,
                    current = VocabularyDifficulty.HARD,
                    consecutiveWrong = 1,
                    hasReachedVeryHard = true,
                    updatedAt = now
                )
            )
        )
        db.userCardStateDao().upsertAll(
            listOf(
                UserCardStateEntity(
                    id = "ucs-normal",
                    conceptId = retainedEs.id,
                    direction = CardDirection.NORMAL,
                    targetLanguage = "fa",
                    stage = Stage.MONTHLY,
                    nextReviewDay = "2026-12-30",
                    lastReviewedDay = "2026-12-01",
                    difficulty = VocabularyDifficulty.HARD,
                    hasReachedVeryHard = true,
                    totalReviews = 9,
                    totalCorrect = 8,
                    rev = 5L
                ),
                UserCardStateEntity(
                    id = "ucs-reverse",
                    conceptId = faRetainedId,
                    direction = CardDirection.REVERSE,
                    targetLanguage = "es",
                    stage = Stage.LEARNED,
                    nextReviewDay = null,
                    lastReviewedDay = "2026-12-10",
                    totalReviews = 12,
                    totalCorrect = 12,
                    rev = 6L
                )
            )
        )
        db.reviewSessionDao().insertSession(
            ReviewSessionEntity(
                id = "sess-1",
                startedAt = now - 5_000L,
                endedAt = now,
                reviewType = ReviewType.DAILY,
                mode = ReviewMode.FLASHCARD,
                direction = CardDirection.NORMAL,
                status = SessionStatus.COMPLETED,
                currentPosition = 1,
                totalItems = 1
            )
        )
        db.reviewSessionDao().insertHistoryItem(
            ReviewHistoryEntity(
                id = "hist-retained",
                sessionId = "sess-1",
                reviewAttemptId = "att-1",
                conceptId = retainedEs.id,
                direction = CardDirection.NORMAL,
                reviewedAt = now,
                reviewedDay = "2026-12-01",
                isCorrect = true,
                reviewType = ReviewType.DAILY,
                mode = ReviewMode.FLASHCARD,
                stageBefore = Stage.WEEKLY
            )
        )

        // Export vocabulary-only backup (includes focusConcepts, excludes learning/difficulty/userCardStates/history)
        val vocabBackupJson = backupRepo.createBackupJson(BackupType.VOCABULARY) { _, _ -> }

        // Remove removedEs from the JSON and add brand-new concept es-new
        val rootObj = org.json.JSONObject(vocabBackupJson)
        val dataObj = rootObj.getJSONObject("data")
        val conceptsArr = dataObj.getJSONArray("concepts")
        val newConceptsArr = org.json.JSONArray()
        for (i in 0 until conceptsArr.length()) {
            val obj = conceptsArr.getJSONObject(i)
            if (obj.getString("id") != removedEs.id) {
                newConceptsArr.put(obj)
            }
        }
        newConceptsArr.put(
            org.json.JSONObject().apply {
                put("id", "es-new")
                put("entryType", "WORD")
                put("categoryId", cat.id)
                put("active", true)
                put("scope", "personal")
                put("createdAt", now)
                put("updatedAt", now)
            }
        )
        dataObj.put("concepts", newConceptsArr)

        val contentsArr = dataObj.getJSONArray("contents")
        val newContentsArr = org.json.JSONArray()
        for (i in 0 until contentsArr.length()) {
            val obj = contentsArr.getJSONObject(i)
            if (obj.getString("conceptId") != removedEs.id) {
                newContentsArr.put(obj)
            }
        }
        newContentsArr.put(
            org.json.JSONObject().apply {
                put("id", "cnt-new-es")
                put("conceptId", "es-new")
                put("languageCode", "es")
                put("text", "libro")
                put("canonicalKey", "libro")
                put("translationIndex", 0)
            }
        )
        newContentsArr.put(
            org.json.JSONObject().apply {
                put("id", "cnt-new-fa")
                put("conceptId", "es-new")
                put("languageCode", "fa")
                put("text", "کتاب")
                put("canonicalKey", "کتاب")
                put("translationIndex", 0)
            }
        )
        dataObj.put("contents", newContentsArr)

        val result = backupRepo.restoreFromJson(rootObj.toString(), isReplace = true) { _, _ -> }
        assertTrue("Vocab-only REPLACE restore should succeed: ${result.exceptionOrNull()}", result.isSuccess)

        val retainedLs = db.learningDao().getLearningState(retainedEs.id, CardDirection.NORMAL)
        assertNotNull("Retained concept learning state must survive vocab-only REPLACE", retainedLs)
        assertEquals(Stage.MONTHLY, retainedLs?.stage)
        assertEquals(4, retainedLs?.sm2Repetitions)

        val retainedDs = db.learningDao().getDifficultyState(retainedEs.id, CardDirection.NORMAL)
        assertNotNull("Retained concept difficulty state must survive vocab-only REPLACE", retainedDs)
        assertEquals(VocabularyDifficulty.HARD, retainedDs?.current)
        assertTrue(retainedDs?.hasReachedVeryHard == true)

        val retainedUcsNormal = db.userCardStateDao().getState(retainedEs.id, CardDirection.NORMAL)
        assertNotNull("Retained NORMAL UserCardState must survive vocab-only REPLACE", retainedUcsNormal)
        assertEquals(Stage.MONTHLY, retainedUcsNormal?.stage)
        assertEquals(9, retainedUcsNormal?.totalReviews)

        val retainedUcsReverse = db.userCardStateDao().getState(faRetainedId, CardDirection.REVERSE)
        assertNotNull("Retained REVERSE UserCardState must survive vocab-only REPLACE", retainedUcsReverse)
        assertEquals(Stage.LEARNED, retainedUcsReverse?.stage)

        val history = db.reviewSessionDao().getAllHistory()
        assertEquals(1, history.size)
        assertEquals("hist-retained", history.first().id)

        // Removed concept's progress was cascaded away cleanly, while brand-new concept got Stage.DAILY
        assertNull(db.learningDao().getLearningState(removedEs.id, CardDirection.NORMAL))
        val newLs = db.learningDao().getLearningState("es-new", CardDirection.NORMAL)
        assertEquals(Stage.DAILY, newLs?.stage)
    }

    @Test
    fun `full backup export and REPLACE restore round-trips user_card_state`() = runBlocking {
        val now = 1_750_000_000_000L
        val cat = CategoryEntity(id = "cat-1", name = "عمومی", sortOrder = 0, isDefault = true)
        db.conceptDao().insertCategory(cat)
        val es = ConceptEntity(
            id = "es-1",
            entryType = EntryType.WORD,
            categoryId = cat.id,
            active = true,
            createdAt = now,
            updatedAt = now,
            scope = "personal",
            languageCode = "es",
            fullText = "agua"
        )
        val faId = BilingualCatalogSupport.deterministicFaConceptId("personal", "آب")
        val fa = ConceptEntity(
            id = faId,
            entryType = EntryType.WORD,
            active = true,
            createdAt = now,
            updatedAt = now,
            scope = "personal",
            languageCode = "fa",
            fullText = "آب"
        )
        db.conceptDao().insertConcepts(listOf(es, fa))
        db.conceptDao().insertContents(
            listOf(
                ContentEntity("c-es", es.id, "es", "agua", "agua", null, 0),
                ContentEntity("c-fa", es.id, "fa", "آب", "آب", null, 0)
            )
        )
        db.userCardStateDao().upsertAll(
            listOf(
                UserCardStateEntity(
                    id = "ucs-n",
                    conceptId = es.id,
                    direction = CardDirection.NORMAL,
                    targetLanguage = "fa",
                    stage = Stage.WEEKLY,
                    nextReviewDay = "2026-12-28",
                    lastReviewedDay = "2026-12-21",
                    difficulty = VocabularyDifficulty.MEDIUM,
                    totalReviews = 3,
                    totalCorrect = 2,
                    rev = 2L
                ),
                UserCardStateEntity(
                    id = "ucs-r",
                    conceptId = faId,
                    direction = CardDirection.REVERSE,
                    targetLanguage = "es",
                    stage = Stage.MONTHLY,
                    nextReviewDay = "2027-01-10",
                    lastReviewedDay = "2026-12-20",
                    totalReviews = 6,
                    totalCorrect = 6,
                    rev = 4L
                )
            )
        )

        val fullJson = backupRepo.createBackupJson(BackupType.FULL) { _, _ -> }

        // Wipe DB completely and restore
        db.userCardStateDao().clearAll()
        db.conceptDao().clearConcepts()

        val result = backupRepo.restoreFromJson(fullJson, isReplace = true) { _, _ -> }
        assertTrue("Full restore should succeed: ${result.exceptionOrNull()}", result.isSuccess)

        val restoredNormal = db.userCardStateDao().getState(es.id, CardDirection.NORMAL)
        assertNotNull(restoredNormal)
        assertEquals(Stage.WEEKLY, restoredNormal?.stage)
        assertEquals(VocabularyDifficulty.MEDIUM, restoredNormal?.difficulty)
        assertEquals(3, restoredNormal?.totalReviews)

        val restoredReverse = db.userCardStateDao().getState(faId, CardDirection.REVERSE)
        assertNotNull(restoredReverse)
        assertEquals(Stage.MONTHLY, restoredReverse?.stage)
        assertEquals(6, restoredReverse?.totalReviews)
    }

    @Test
    fun `export and REPLACE round-trip preserves explicit persianConcepts and translations metadata`() = runBlocking {
        val now = 1_760_000_000_000L
        val cat = CategoryEntity(id = "cat-bilingual", name = "افعال", sortOrder = 1, isDefault = false)
        db.conceptDao().insertCategory(cat)

        val esConcept = ConceptEntity(
            id = "es-morir",
            entryType = EntryType.WORD,
            categoryId = cat.id,
            active = true,
            createdAt = now,
            updatedAt = now,
            grammarRole = GrammarRole.VERB,
            scope = "global",
            priorityStage = 5,
            languageCode = "es",
            fullText = "murió"
        )
        val faConcept = ConceptEntity(
            id = "fa-mord",
            entryType = EntryType.WORD,
            categoryId = cat.id,
            active = true,
            createdAt = now,
            updatedAt = now,
            grammarRole = GrammarRole.VERB,
            scope = "global",
            priorityStage = 5,
            languageCode = "fa",
            fullText = "مُرد"
        )
        db.conceptDao().insertConcepts(listOf(esConcept, faConcept))
        db.conceptDao().insertContents(
            listOf(
                ContentEntity("cnt-es", esConcept.id, "es", "murió", "murio", null, 0),
                ContentEntity("cnt-fa", esConcept.id, "fa", "مُرد", "مرد", null, 0)
            )
        )
        db.translationDao().upsertTranslation(
            TranslationEntity(
                id = "tr-explicit-1",
                esId = esConcept.id,
                faId = faConcept.id,
                esOrder = 0,
                faOrder = 2,
                note = "شخص سوم مفرد گذشته ساده",
                example = "El gato murió ayer.",
                source = "CATALOG_FIX",
                scope = "global",
                createdAt = now,
                updatedAt = now
            )
        )

        val exportedJson = backupRepo.createBackupJson(BackupType.FULL) { _, _ -> }
        val dataObj = org.json.JSONObject(exportedJson).getJSONObject("data")
        assertTrue("Export must include explicit persianConcepts array", dataObj.has("persianConcepts"))
        assertTrue("Export must include explicit translations array", dataObj.has("translations"))
        assertEquals(1, dataObj.getJSONArray("persianConcepts").length())
        assertEquals(1, dataObj.getJSONArray("translations").length())

        // Wipe DB and restore in REPLACE mode
        db.translationDao().clearAllTranslations()
        db.conceptDao().clearConcepts()

        val restoreResult = backupRepo.restoreFromJson(exportedJson, isReplace = true) { _, _ -> }
        assertTrue("Restore should succeed: ${restoreResult.exceptionOrNull()}", restoreResult.isSuccess)

        val restoredFa = db.conceptDao().getConceptById("fa-mord")
        assertNotNull(restoredFa)
        assertEquals("fa", restoredFa?.languageCode)
        assertEquals("مُرد", restoredFa?.fullText)
        assertEquals(5, restoredFa?.priorityStage)
        assertEquals(GrammarRole.VERB, restoredFa?.grammarRole)

        val restoredTr = db.translationDao().findByEndpoints("global", "es-morir", "fa-mord")
        assertNotNull(restoredTr)
        assertEquals("tr-explicit-1", restoredTr?.id)
        assertEquals(2, restoredTr?.faOrder)
        assertEquals("شخص سوم مفرد گذشته ساده", restoredTr?.note)
        assertEquals("El gato murió ayer.", restoredTr?.example)
        assertEquals("CATALOG_FIX", restoredTr?.source)
    }

    @Test
    fun `MERGE restore remaps explicit persianConcepts translations and REVERSE progress by text`() = runBlocking {
        val now = 1_760_100_000_000L
        val localFaId = BilingualCatalogSupport.deterministicFaConceptId("personal", "درخت")
        db.conceptDao().insertConcepts(
            listOf(
                ConceptEntity(
                    id = "local-es-arbol",
                    entryType = EntryType.WORD,
                    active = true,
                    createdAt = now,
                    updatedAt = now,
                    scope = "personal",
                    languageCode = "es",
                    fullText = "el árbol"
                ),
                ConceptEntity(
                    id = localFaId,
                    entryType = EntryType.WORD,
                    active = true,
                    createdAt = now,
                    updatedAt = now,
                    scope = "personal",
                    languageCode = "fa",
                    fullText = "درخت"
                )
            )
        )
        db.conceptDao().insertContents(
            listOf(
                ContentEntity("local-cnt-es", "local-es-arbol", "es", "el árbol", "el arbol", null, 0)
            )
        )
        db.translationDao().upsertTranslation(
            TranslationEntity(
                id = "local-tr-1",
                esId = "local-es-arbol",
                faId = localFaId,
                esOrder = 0,
                faOrder = 0,
                note = null,
                example = null,
                source = "USER",
                scope = "personal",
                createdAt = now,
                updatedAt = now
            )
        )

        val backupJson = """
            {
                "format": "yadin-backup",
                "schemaVersion": 3,
                "backupType": "FULL",
                "data": {
                    "concepts": [
                        {
                            "id": "backup-es-arbol",
                            "languageCode": "es",
                            "fullText": "el árbol",
                            "entryType": "WORD",
                            "active": true,
                            "scope": "personal",
                            "createdAt": ${now + 5000},
                            "updatedAt": ${now + 5000}
                        }
                    ],
                    "contents": [
                        {
                            "id": "backup-cnt-es",
                            "conceptId": "backup-es-arbol",
                            "languageCode": "es",
                            "text": "el árbol",
                            "canonicalKey": "el arbol",
                            "translationIndex": 0
                        }
                    ],
                    "persianConcepts": [
                        {
                            "id": "backup-fa-custom-uuid",
                            "languageCode": "fa",
                            "fullText": "درخت",
                            "entryType": "WORD",
                            "active": true,
                            "scope": "personal",
                            "createdAt": ${now + 5000},
                            "updatedAt": ${now + 5000}
                        }
                    ],
                    "translations": [
                        {
                            "id": "backup-tr-uuid",
                            "esId": "backup-es-arbol",
                            "faId": "backup-fa-custom-uuid",
                            "esOrder": 0,
                            "faOrder": 1,
                            "note": "اسم مذکر",
                            "example": "El árbol es alto.",
                            "source": "USER",
                            "scope": "personal",
                            "createdAt": ${now + 5000},
                            "updatedAt": ${now + 5000},
                            "deletedAt": null
                        }
                    ],
                    "userCardStates": [
                        {
                            "id": "backup-ucs-rev",
                            "conceptId": "backup-fa-custom-uuid",
                            "direction": "REVERSE",
                            "targetLanguage": "es",
                            "stage": "MONTHLY",
                            "nextReviewDay": "2027-02-01",
                            "lastReviewedDay": "2027-01-01",
                            "difficulty": "MEDIUM",
                            "totalReviews": 7,
                            "totalCorrect": 6,
                            "rev": 3
                        }
                    ]
                }
            }
        """.trimIndent()

        val result = backupRepo.restoreFromJson(backupJson, isReplace = false) { _, _ -> }
        assertTrue("MERGE restore should succeed: ${result.exceptionOrNull()}", result.isSuccess)

        val mergedTr = db.translationDao().findByEndpoints("personal", "local-es-arbol", localFaId)
        assertNotNull(mergedTr)
        assertEquals("اسم مذکر", mergedTr?.note)
        assertEquals("El árbol es alto.", mergedTr?.example)

        val mergedReverse = db.userCardStateDao().getState(localFaId, CardDirection.REVERSE)
        assertNotNull("REVERSE progress must remap to localFaId", mergedReverse)
        assertEquals(Stage.MONTHLY, mergedReverse?.stage)
        assertEquals(7, mergedReverse?.totalReviews)
    }

    @Test
    fun `legacy backup without persianConcepts or translations reconstructs bilingual rows from contents`() = runBlocking {
        val now = 1_760_200_000_000L
        val legacyJson = """
            {
                "format": "yadin-backup",
                "schemaVersion": 2,
                "backupType": "FULL",
                "data": {
                    "concepts": [
                        {
                            "id": "legacy-es-1",
                            "entryType": "WORD",
                            "active": true,
                            "scope": "personal",
                            "createdAt": $now,
                            "updatedAt": $now
                        }
                    ],
                    "contents": [
                        {
                            "id": "legacy-cnt-es",
                            "conceptId": "legacy-es-1",
                            "languageCode": "es",
                            "text": "fuego",
                            "canonicalKey": "fuego",
                            "translationIndex": 0
                        },
                        {
                            "id": "legacy-cnt-fa",
                            "conceptId": "legacy-es-1",
                            "languageCode": "fa",
                            "text": "آتش",
                            "canonicalKey": "آتش",
                            "note": "مذکر",
                            "translationIndex": 0
                        }
                    ]
                }
            }
        """.trimIndent()

        val result = backupRepo.restoreFromJson(legacyJson, isReplace = true) { _, _ -> }
        assertTrue("Legacy restore should succeed: ${result.exceptionOrNull()}", result.isSuccess)

        val faLinks = db.translationDao().getActiveFaForEs("legacy-es-1")
        assertEquals(1, faLinks.size)
        assertEquals("آتش", faLinks.first().linkedText)
        assertEquals("مذکر", faLinks.first().note)
    }

    @Test
    fun `selective export respects includeFocusWords and streak includes history sessions and achievements`() = runBlocking {
        val now = 1_765_000_000_000L
        db.conceptDao().insertCategory(CategoryEntity("cat-1", "عمومی", 0, true))
        db.conceptDao().insertConcept(
            ConceptEntity(
                id = "es-focus-1",
                entryType = EntryType.WORD,
                categoryId = "cat-1",
                active = true,
                createdAt = now,
                updatedAt = now,
                scope = "personal",
                languageCode = "es",
                fullText = "brillar"
            )
        )
        db.focusConceptDao().upsertFocusConcept(
            FocusConceptEntity(
                conceptId = "es-focus-1",
                isFocused = true,
                priority = 2,
                note = "تمرکز ویژه",
                createdAt = now - 5000L,
                updatedAt = now
            )
        )
        db.reviewSessionDao().insertSession(
            ReviewSessionEntity(
                id = "sess-streak-1",
                startedAt = now,
                endedAt = now + 60_000L,
                reviewType = ReviewType.DAILY,
                mode = ReviewMode.FLASHCARD,
                direction = CardDirection.NORMAL,
                status = SessionStatus.COMPLETED,
                currentPosition = 1,
                totalItems = 1
            )
        )
        db.reviewSessionDao().insertHistoryItem(
            ReviewHistoryEntity(
                id = "hist-streak-1",
                sessionId = "sess-streak-1",
                reviewAttemptId = "att-streak-1",
                conceptId = "es-focus-1",
                direction = CardDirection.NORMAL,
                reviewedAt = now,
                reviewedDay = "2026-12-28",
                isCorrect = true,
                reviewType = ReviewType.DAILY,
                mode = ReviewMode.FLASHCARD,
                stageBefore = Stage.DAILY
            )
        )
        db.achievementDao().insertAchievement(
            AchievementEntity(id = "ach-first", unlockedAt = now, progress = 1)
        )

        val jsonStr = backupRepo.createBackupJsonWithOptions(
            BackupOptions(
                fullBackup = false,
                includeVocabulary = false,
                includeCategories = false,
                includeFocusWords = true,
                includeDifficulty = false,
                includeStreakAndProgress = true,
                includeReviewStats = false,
                includeProcessHistory = false,
                includeSettings = false
            )
        ) { _, _ -> }

        val dataObj = org.json.JSONObject(jsonStr).getJSONObject("data")
        assertTrue(dataObj.has("focusConcepts"))
        assertEquals(1, dataObj.getJSONArray("focusConcepts").length())
        assertTrue(dataObj.has("reviewHistory"))
        assertTrue(dataObj.has("reviewSessions"))
        assertTrue(dataObj.has("achievements"))
        assertTrue(dataObj.has("userCardStates"))
        assertTrue(!dataObj.has("concepts"))
        assertTrue(!dataObj.has("categories"))
        assertTrue(!dataObj.has("learningStates"))
        assertTrue(!dataObj.has("difficultyStates"))
        assertTrue(!dataObj.has("reviewSessionItems"))
        assertTrue(!dataObj.has("settings"))
    }

    @Test
    fun `full export and REPLACE restore preserves soft deleted UserCardState, LearningState createdAt, relatedReview prefs and skips device seed settings`() = runBlocking {
        val now = 1_766_000_000_000L
        val deletedAt = 1_766_000_999_000L
        db.conceptDao().insertCategory(CategoryEntity("cat-1", "عمومی", 0, true))
        db.conceptDao().insertConcept(
            ConceptEntity(
                id = "es-rt-1",
                entryType = EntryType.WORD,
                categoryId = "cat-1",
                active = true,
                createdAt = now,
                updatedAt = now,
                scope = "personal",
                languageCode = "es",
                fullText = "campo"
            )
        )
        db.learningDao().insertLearningState(
            LearningStateEntity(
                id = "ls-rt-1",
                conceptId = "es-rt-1",
                direction = CardDirection.NORMAL,
                stage = Stage.WEEKLY,
                nextReviewDay = "2027-01-04",
                lastReviewedDay = "2026-12-28",
                createdAt = now - 86_400_000L,
                updatedAt = now
            )
        )
        db.userCardStateDao().upsertAll(
            listOf(
                UserCardStateEntity(
                    id = "ucs-del-1",
                    conceptId = "es-rt-1",
                    direction = CardDirection.NORMAL,
                    targetLanguage = "fa",
                    stage = Stage.WEEKLY,
                    createdAt = now - 86_400_000L,
                    updatedAt = now,
                    deletedAt = deletedAt
                )
            )
        )
        db.settingsDao().setSetting(SettingEntity("themeId", "ocean"))
        db.settingsDao().setSetting(SettingEntity("uiLanguage", "en"))
        db.settingsDao().setSetting(SettingEntity("seedRevision", "135"))
        context.getSharedPreferences("related_review", Context.MODE_PRIVATE)
            .edit()
            .putBoolean("local", false)
            .commit()

        val fullJson = backupRepo.createBackupJson(BackupType.FULL) { _, _ -> }

        db.learningDao().clearLearningStates()
        db.userCardStateDao().clearAll()
        db.openHelper.writableDatabase.execSQL("DELETE FROM settings")
        context.getSharedPreferences("related_review", Context.MODE_PRIVATE).edit().clear().commit()
        context.getSharedPreferences("yadin_settings", Context.MODE_PRIVATE).edit().clear().commit()

        val result = backupRepo.restoreFromJson(fullJson, isReplace = true) { _, _ -> }
        assertTrue("Restore should succeed: ${result.exceptionOrNull()}", result.isSuccess)

        val restoredLs = db.learningDao().getLearningState("es-rt-1", CardDirection.NORMAL)
        assertEquals(now - 86_400_000L, restoredLs?.createdAt)

        val restoredUcs = db.userCardStateDao().getAllStates().firstOrNull { it.id == "ucs-del-1" }
        assertNotNull("Soft-deleted UserCardState must survive export/restore", restoredUcs)
        assertEquals(deletedAt, restoredUcs?.deletedAt)

        assertEquals("ocean", db.settingsDao().getSetting("themeId"))
        assertNull("Device-only seedRevision must not be restored", db.settingsDao().getSetting("seedRevision"))
        assertEquals(
            false,
            context.getSharedPreferences("related_review", Context.MODE_PRIVATE).getBoolean("local", true)
        )
        assertEquals(
            "en",
            context.getSharedPreferences("yadin_settings", Context.MODE_PRIVATE).getString("ui_language", null)
        )
    }

    @Test
    fun `yadin-web v4 JSON backup imports cleanly into Android database`() = runBlocking {
        val webBackupJson = """
            {
                "backupVersion": 4,
                "exportedAt": "2026-12-28T10:00:00.000Z",
                "source": "yadin-web",
                "personalCategories": [
                    {"id": "web-cat-1", "name": "سفر وب", "sortOrder": 10, "isDefault": false}
                ],
                "personalConcepts": [
                    {
                        "id": "web-pc-1",
                        "entryType": "WORD",
                        "categoryId": "web-cat-1",
                        "categoryIds": ["web-cat-1"],
                        "active": true,
                        "clientCreatedAt": 1766000000000,
                        "clientUpdatedAt": 1766000500000,
                        "contents": [
                            {"id": "wc-es", "languageCode": "es", "text": "maleta", "translationIndex": 0},
                            {"id": "wc-fa", "languageCode": "fa", "text": "چمدان", "note": "سفر", "translationIndex": 0}
                        ]
                    }
                ],
                "focusConcepts": [
                    {"conceptId": "web-pc-1", "isFocused": true, "priority": 2, "note": "مهم", "clientUpdatedAt": 1766000500000}
                ],
                "difficultyStates": [
                    {"id": "wds-1", "conceptId": "web-pc-1", "direction": "NORMAL", "currentDifficulty": "HARD", "consecutiveWrong": 2, "clientUpdatedAt": 1766000500000}
                ],
                "achievements": [
                    {"achievementId": "first_review", "progress": 1, "unlockedAt": 1766000500000}
                ],
                "settings": [
                    {"key": "dailyGoal", "value": 30},
                    {"key": "ttsAutoPlay", "value": true}
                ],
                "localPreferences": {
                    "relatedReview": {"default": false}
                }
            }
        """.trimIndent()

        val result = backupRepo.restoreFromJson(webBackupJson, isReplace = true) { _, _ -> }
        assertTrue("yadin-web v4 restore should succeed: ${result.exceptionOrNull()}", result.isSuccess)

        val importedConcept = db.conceptDao().getConceptById("web-pc-1")
        assertNotNull(importedConcept)
        assertEquals("maleta", importedConcept?.fullText)

        val faLinks = db.translationDao().getActiveFaForEs("web-pc-1")
        assertEquals(1, faLinks.size)
        assertEquals("چمدان", faLinks.first().linkedText)

        val focus = db.focusConceptDao().getFocusConcept("web-pc-1")
        assertNotNull(focus)
        assertEquals("مهم", focus?.note)

        val diff = db.learningDao().getDifficultyState("web-pc-1", CardDirection.NORMAL)
        assertEquals(VocabularyDifficulty.HARD, diff?.current)

        val ach = db.achievementDao().getAchievement("first_review")
        assertEquals(1, ach?.progress)

        assertEquals("30", db.settingsDao().getSetting("dailyGoal"))
        assertEquals("true", db.settingsDao().getSetting("ttsAutoPlay"))
        assertEquals(
            false,
            context.getSharedPreferences("related_review", Context.MODE_PRIVATE).getBoolean("default", true)
        )
    }
}

