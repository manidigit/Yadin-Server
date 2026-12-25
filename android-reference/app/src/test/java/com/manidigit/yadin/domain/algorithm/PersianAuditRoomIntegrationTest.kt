package com.manidigit.yadin.domain.algorithm

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.data.repository.SeedImporter
import com.manidigit.yadin.domain.model.AuditUserDecision
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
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
import java.io.ByteArrayInputStream

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PersianAuditRoomIntegrationTest {

    private lateinit var context: Context
    private lateinit var db: YadinDatabase
    private lateinit var auditService: VocabularyAuditService
    private lateinit var seedImporter: SeedImporter

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        db = Room.inMemoryDatabaseBuilder(context, YadinDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        auditService = VocabularyAuditService(
            database = db,
            conceptDao = db.conceptDao(),
            learningDao = db.learningDao(),
            reviewSessionDao = db.reviewSessionDao()
        )
        seedImporter = SeedImporter(
            context = context,
            database = db,
            conceptDao = db.conceptDao(),
            learningDao = db.learningDao(),
            achievementDao = db.achievementDao()
        )
    }

    @After
    fun tearDown() {
        db.close()
    }

    @Test
    fun `persian audit cleans arabic chars, extracts label notes, merges same-scope duplicates, and isolates scopes`() = runBlocking {
        val now = 1_750_000_000_000L
        db.conceptDao().insertCategory(
            CategoryEntity(id = "cat-gen", name = "عمومی", sortOrder = 0, isDefault = true)
        )

        val esId1 = "global-es-libro"
        val esId2 = "global-es-tomo"
        val esPersonalId = "personal-es-libro"

        val faGlobalDup1 = "global-fa-ketab-1"
        val faGlobalDup2 = "global-fa-ketab-2"
        val faPersonalSame = "personal-fa-ketab"

        db.conceptDao().insertConcepts(
            listOf(
                ConceptEntity(id = esId1, entryType = EntryType.WORD, categoryId = "cat-gen", active = true, createdAt = now, updatedAt = now, scope = "global", languageCode = "es", fullText = "libro"),
                ConceptEntity(id = esId2, entryType = EntryType.WORD, categoryId = "cat-gen", active = true, createdAt = now, updatedAt = now, scope = "global", languageCode = "es", fullText = "tomo"),
                ConceptEntity(id = esPersonalId, entryType = EntryType.WORD, categoryId = "cat-gen", active = true, createdAt = now, updatedAt = now, scope = "personal", languageCode = "es", fullText = "mi libro"),
                ConceptEntity(id = faGlobalDup1, entryType = EntryType.WORD, categoryId = "cat-gen", active = true, createdAt = now - 5000, updatedAt = now, scope = "global", languageCode = "fa", fullText = "كِتاب"),
                ConceptEntity(id = faGlobalDup2, entryType = EntryType.WORD, categoryId = "cat-gen", active = true, createdAt = now - 1000, updatedAt = now, scope = "global", languageCode = "fa", fullText = "کتاب (جمع)"),
                ConceptEntity(id = faPersonalSame, entryType = EntryType.WORD, categoryId = "cat-gen", active = true, createdAt = now, updatedAt = now, scope = "personal", languageCode = "fa", fullText = "کتاب")
            )
        )
        db.conceptDao().insertContents(
            listOf(
                ContentEntity("ce1", esId1, "es", "libro", "libro", null, 0),
                ContentEntity("ce2", esId2, "es", "tomo", "tomo", null, 0),
                ContentEntity("ce3", esPersonalId, "es", "mi libro", "mi libro", null, 0)
            )
        )
        db.translationDao().upsertTranslations(
            listOf(
                TranslationEntity(id = "tr-1", esId = esId1, faId = faGlobalDup1, scope = "global", createdAt = now, updatedAt = now),
                TranslationEntity(id = "tr-2", esId = esId2, faId = faGlobalDup2, scope = "global", createdAt = now, updatedAt = now),
                TranslationEntity(id = "tr-3", esId = esPersonalId, faId = faPersonalSame, scope = "personal", createdAt = now, updatedAt = now)
            )
        )
        db.learningDao().insertLearningStates(
            listOf(
                LearningStateEntity(id = "ls-1", conceptId = faGlobalDup1, direction = CardDirection.REVERSE, stage = Stage.DAILY, createdAt = now, updatedAt = now),
                LearningStateEntity(id = "ls-2", conceptId = faGlobalDup2, direction = CardDirection.REVERSE, stage = Stage.MONTHLY, createdAt = now, updatedAt = now, sm2Repetitions = 4, sm2IntervalDays = 30)
            )
        )

        val scan = auditService.scanLibraryForAudit(CardDirection.REVERSE)
        assertTrue("Expected at least 1 Persian duplicate merge detected", scan.mergedCount >= 1)

        val report = auditService.applyAuditFixes(direction = CardDirection.REVERSE)
        assertTrue(report.mergedCount >= 1)

        val remainingGlobalFa = listOf(faGlobalDup1, faGlobalDup2).mapNotNull { db.conceptDao().getConceptById(it) }
        assertEquals("Only one global FA concept should remain after merge", 1, remainingGlobalFa.size)
        val survivor = remainingGlobalFa.first()
        assertEquals("کتاب", survivor.fullText)

        // Personal scope FA must never merge with global scope
        assertNotNull(db.conceptDao().getConceptById(faPersonalSame))

        // Translations from both global ES entries repointed to surviving FA concept with extracted "(جمع)" note
        val repointedLinks = db.translationDao().getTranslationsByFaId(survivor.id).filter { it.deletedAt == null }
        assertEquals(2, repointedLinks.map { it.esId }.distinct().size)
        assertTrue(repointedLinks.any { (it.note ?: "").contains("جمع") })

        // Best REVERSE progress preserved
        val survivorLs = db.learningDao().getLearningState(survivor.id, CardDirection.REVERSE)
        assertEquals(Stage.MONTHLY, survivorLs?.stage)
        assertEquals(4, survivorLs?.sm2Repetitions)

        // Redirect recorded to block resurrection
        val deletedDupId = if (survivor.id == faGlobalDup1) faGlobalDup2 else faGlobalDup1
        val rawRedirects = db.settingsDao().getSetting(VocabularyAuditService.LOCAL_MERGED_REDIRECTS_KEY)
        val parsed = VocabularyAuditService.parseMergeRedirects(rawRedirects)
        assertEquals(survivor.id, VocabularyAuditService.resolveMergeRedirect(deletedDupId, parsed))
    }

    @Test
    fun `zwnj variants require manual review and merge cleanly only when explicitly approved`() = runBlocking {
        val now = 1_750_000_000_000L
        db.conceptDao().insertCategory(CategoryEntity(id = "cat-v", name = "افعال", sortOrder = 0, isDefault = true))

        val esId = "global-es-voy"
        val faZwnj = "global-fa-miravam-zwnj"
        val faPlain = "global-fa-miravam-plain"

        db.conceptDao().insertConcepts(
            listOf(
                ConceptEntity(id = esId, entryType = EntryType.WORD, categoryId = "cat-v", active = true, createdAt = now, updatedAt = now, scope = "global", languageCode = "es", fullText = "voy"),
                ConceptEntity(id = faZwnj, entryType = EntryType.WORD, categoryId = "cat-v", active = true, createdAt = now - 2000, updatedAt = now, scope = "global", languageCode = "fa", fullText = "می‌روم"),
                ConceptEntity(id = faPlain, entryType = EntryType.WORD, categoryId = "cat-v", active = true, createdAt = now - 1000, updatedAt = now, scope = "global", languageCode = "fa", fullText = "میروم")
            )
        )
        db.conceptDao().insertContents(listOf(ContentEntity("c-voy", esId, "es", "voy", "voy", null, 0)))
        db.translationDao().upsertTranslations(
            listOf(
                TranslationEntity(id = "tr-z", esId = esId, faId = faZwnj, scope = "global", esOrder = 0, createdAt = now, updatedAt = now),
                TranslationEntity(id = "tr-p", esId = esId, faId = faPlain, scope = "global", esOrder = 1, createdAt = now, updatedAt = now)
            )
        )

        val scan = auditService.scanLibraryForAudit(CardDirection.REVERSE)
        val zwnjReview = scan.reviewItems.firstOrNull { it.mergeTargetConceptId != null && (it.conceptId == faPlain || it.conceptId == faZwnj) }
        assertNotNull("ZWNJ pair should be queued for manual review rather than silently merged", zwnjReview)

        val unapprovedReport = auditService.applyAuditFixes(direction = CardDirection.REVERSE, approvedReviewItems = emptyList())
        assertEquals(0, unapprovedReport.mergedCount)
        assertNotNull(db.conceptDao().getConceptById(faZwnj))
        assertNotNull(db.conceptDao().getConceptById(faPlain))

        val approved = zwnjReview!!.copy(userDecision = AuditUserDecision.MERGE_WITH_TARGET)
        val approvedReport = auditService.applyAuditFixes(
            direction = CardDirection.REVERSE,
            approvedReviewItems = listOf(approved)
        )
        assertEquals(1, approvedReport.mergedCount)
        val aliveCount = listOf(faZwnj, faPlain).count { db.conceptDao().getConceptById(it) != null }
        assertEquals(1, aliveCount)
    }

    @Test
    fun `seed backfill initializes unpracticed persian difficulty independently without overwriting practiced cards`() = runBlocking {
        val now = 1_750_000_000_000L
        db.conceptDao().insertCategory(CategoryEntity(id = "cat-b", name = "عمومی", sortOrder = 0, isDefault = true))

        val unpracticedIdiomFa = "global-fa-idiom"
        val practicedSimpleFa = "global-fa-practiced"

        db.conceptDao().insertConcepts(
            listOf(
                ConceptEntity(id = unpracticedIdiomFa, entryType = EntryType.PHRASE, categoryId = "cat-b", active = true, createdAt = now, updatedAt = now, scope = "global", priorityStage = null, languageCode = "fa", fullText = "دست به دست دادن"),
                ConceptEntity(id = practicedSimpleFa, entryType = EntryType.WORD, categoryId = "cat-b", active = true, createdAt = now, updatedAt = now, scope = "global", priorityStage = 1, languageCode = "fa", fullText = "سلام")
            )
        )
        db.learningDao().insertLearningStates(
            listOf(
                LearningStateEntity(id = "ls-u", conceptId = unpracticedIdiomFa, direction = CardDirection.REVERSE, stage = Stage.DAILY, createdAt = now, updatedAt = now),
                LearningStateEntity(id = "ls-p", conceptId = practicedSimpleFa, direction = CardDirection.REVERSE, stage = Stage.WEEKLY, nextReviewDay = "2026-12-20", lastReviewedDay = "2026-12-19", createdAt = now, updatedAt = now, sm2Repetitions = 2, sm2IntervalDays = 7, fsrsReps = 2)
            )
        )
        db.learningDao().insertDifficultyStates(
            listOf(
                DifficultyStateEntity(id = "ds-u", conceptId = unpracticedIdiomFa, direction = CardDirection.REVERSE, current = VocabularyDifficulty.EASY, updatedAt = now),
                DifficultyStateEntity(id = "ds-p", conceptId = practicedSimpleFa, direction = CardDirection.REVERSE, current = VocabularyDifficulty.HARD, consecutiveCorrect = 1, consecutiveWrong = 2, updatedAt = now)
            )
        )

        val updated = seedImporter.backfillIndependentPersianDifficultyIfNeeded(force = true)
        assertTrue(updated >= 1)

        val idiomDiff = db.learningDao().getDifficultyState(unpracticedIdiomFa, CardDirection.REVERSE)
        assertEquals(VocabularyDifficulty.VERY_HARD, idiomDiff?.current)
        val idiomConcept = db.conceptDao().getConceptById(unpracticedIdiomFa)
        assertTrue((idiomConcept?.priorityStage ?: 0) >= 16)

        val practicedDiff = db.learningDao().getDifficultyState(practicedSimpleFa, CardDirection.REVERSE)
        assertEquals(VocabularyDifficulty.HARD, practicedDiff?.current)

        val dupDetFaId = BilingualCatalogSupport.deterministicFaConceptId("global", "کلمه حذف‌شده")
        val targetDetFaId = BilingualCatalogSupport.deterministicFaConceptId("global", "کلمه اصلی")
        db.settingsDao().setSetting(
            SettingEntity(
                VocabularyAuditService.LOCAL_MERGED_REDIRECTS_KEY,
                VocabularyAuditService.mergeAndSerializeRedirects(null, listOf(listOf(dupDetFaId) to targetDetFaId))
            )
        )
        val seedJson = """
            {
              "data": {
                "categories": [ { "id": "cat-b", "name": "عمومی" } ],
                "concepts": [
                  { "id": "es-det-test", "categoryId": "cat-b", "entryType": "WORD", "active": true, "createdAt": $now, "updatedAt": $now }
                ],
                "contents": [
                  { "id": "c-es-d", "conceptId": "es-det-test", "languageCode": "es", "text": "prueba", "canonicalKey": "prueba", "note": null, "translationIndex": 0 },
                  { "id": "c-fa-d", "conceptId": "es-det-test", "languageCode": "fa", "text": "کلمه حذف‌شده", "canonicalKey": "کلمه حذف‌شده", "note": null, "translationIndex": 0 }
                ]
              }
            }
        """.trimIndent()
        val seedRes = seedImporter.importSeedFromStream(
            inputStream = ByteArrayInputStream(seedJson.toByteArray(Charsets.UTF_8)),
            targetSeedVersion = "test_fa_redirect_v1",
            targetSeedRevision = 998
        ) { _, _ -> }
        assertTrue(seedRes.isSuccess)
        assertNull("Redirected FA concept should not be resurrected by seed import", db.conceptDao().getConceptById(dupDetFaId))
    }
}
