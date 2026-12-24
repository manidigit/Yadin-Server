package com.manidigit.yadin.data.repository

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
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
}
