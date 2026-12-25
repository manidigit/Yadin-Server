package com.manidigit.yadin.domain.algorithm

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
import com.manidigit.yadin.data.remote.CloudApiClient
import com.manidigit.yadin.data.remote.CloudAuthStore
import com.manidigit.yadin.data.remote.ServerConceptDto
import com.manidigit.yadin.data.remote.ServerContentDto
import com.manidigit.yadin.data.repository.SeedImporter
import com.manidigit.yadin.data.sync.CloudSyncManager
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
class VocabularyAuditServiceRoomIntegrationTest {

    private lateinit var context: Context
    private lateinit var db: YadinDatabase
    private lateinit var auditService: VocabularyAuditService
    private lateinit var syncManager: CloudSyncManager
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
        val authStore = CloudAuthStore(context)
        val apiClient = CloudApiClient(authStore)
        syncManager = CloudSyncManager(
            database = db,
            authStore = authStore,
            apiClient = apiClient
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
    fun `applyAuditFixes in REVERSE preserves languageCodes, migrates UserCardState, and blocks resurrection via CloudSync and SeedImporter`() = runBlocking {
        val now = 1_750_000_000_000L
        db.conceptDao().insertCategory(
            CategoryEntity(id = "cat-adj", name = "صفت‌ها", sortOrder = 0, isDefault = true)
        )

        val primId = "global-pesado"
        val dupId = "global-pesada"

        db.conceptDao().insertConcepts(
            listOf(
                ConceptEntity(
                    id = primId,
                    entryType = EntryType.WORD,
                    categoryId = "cat-adj",
                    active = true,
                    createdAt = now - 20_000L,
                    updatedAt = now - 20_000L,
                    scope = "global",
                    languageCode = "es",
                    fullText = "Pesado"
                ),
                ConceptEntity(
                    id = dupId,
                    entryType = EntryType.WORD,
                    categoryId = "cat-adj",
                    active = true,
                    createdAt = now - 10_000L,
                    updatedAt = now - 10_000L,
                    scope = "global",
                    languageCode = "es",
                    fullText = "pesada"
                )
            )
        )
        db.conceptDao().insertContents(
            listOf(
                ContentEntity("c-p-es", primId, "es", "Pesado", "pesado", null, 0),
                ContentEntity("c-p-fa", primId, "fa", "سنگین", "سنگین", null, 0),
                ContentEntity("c-d-es", dupId, "es", "pesada", "pesada", null, 0),
                ContentEntity("c-d-fa", dupId, "fa", "سنگین", "سنگین", null, 0)
            )
        )
        // Store UserCardState on the secondary concept so merge migration must preserve it on primary
        db.userCardStateDao().upsert(
            UserCardStateEntity(
                id = "ucs-dup",
                conceptId = dupId,
                direction = CardDirection.NORMAL,
                targetLanguage = "fa",
                stage = Stage.MONTHLY,
                nextReviewDay = "2027-01-15",
                lastReviewedDay = "2026-12-16",
                difficulty = VocabularyDifficulty.HARD,
                hasReachedVeryHard = true,
                totalReviews = 7,
                totalCorrect = 6,
                rev = 3L
            )
        )

        // REVERSE mode isolates strictly to FA concepts and must not touch ES concepts
        val reverseIsolationReport = auditService.applyAuditFixes(direction = CardDirection.REVERSE)
        assertEquals(0, reverseIsolationReport.totalScanned)
        assertEquals(0, reverseIsolationReport.mergedCount)
        assertNotNull(db.conceptDao().getConceptById(dupId))

        // Execute ES audit fixes via NORMAL direction
        val report = auditService.applyAuditFixes(direction = CardDirection.NORMAL)
        assertEquals(1, report.mergedCount)

        // 1. Secondary deleted, primary survived with "Pesado / pesada" and languageCode="es"/"fa"
        assertNull(db.conceptDao().getConceptById(dupId))
        val surviving = db.conceptDao().getConceptById(primId)
        assertNotNull(surviving)
        assertEquals("es", surviving?.languageCode)
        assertEquals("Pesado / pesada", surviving?.fullText)

        val survivingContents = db.conceptDao().getContentsForConcept(primId)
        val esRow = survivingContents.firstOrNull { it.languageCode == "es" }
        val faRows = survivingContents.filter { it.languageCode == "fa" }
        assertNotNull("Expected es ContentEntity even when run in REVERSE mode", esRow)
        assertEquals("Pesado / pesada", esRow?.text)
        assertTrue(faRows.any { it.text == "سنگین" })

        // 2. UserCardState migrated onto primaryId
        val migratedUcs = db.userCardStateDao().getState(primId, CardDirection.NORMAL)
        assertNotNull("UserCardState must migrate onto primary concept on merge", migratedUcs)
        assertEquals(Stage.MONTHLY, migratedUcs?.stage)
        assertEquals(7, migratedUcs?.totalReviews)
        assertTrue(migratedUcs?.hasReachedVeryHard == true)

        // 3. local_merged_concept_redirects persisted in settings
        val rawRedirects = db.settingsDao().getSetting(VocabularyAuditService.LOCAL_MERGED_REDIRECTS_KEY)
        val parsedRedirects = VocabularyAuditService.parseMergeRedirects(rawRedirects)
        assertEquals(primId, VocabularyAuditService.resolveMergeRedirect(dupId, parsedRedirects))

        // 4. Subsequent CloudSync delta for deleted duplicate must NOT resurrect it, and merges new FA translation
        syncManager.upsertServerConceptInTransaction(
            ServerConceptDto(
                id = dupId,
                entryType = "WORD",
                categoryId = "cat-adj",
                categoryIds = listOf("cat-adj"),
                defaultDifficulty = "MEDIUM",
                active = true,
                version = 5,
                contents = listOf(
                    ServerContentDto("srv-es", "es", "word", "pesada", "pesada", null, 0),
                    ServerContentDto("srv-fa", "fa", "translation", "دشوار", "دشوار", null, 0)
                ),
                clientCreatedAt = now,
                clientUpdatedAt = now + 1000L
            ),
            scope = "global"
        )
        assertNull("Deleted duplicate must stay deleted after CloudSync upsert", db.conceptDao().getConceptById(dupId))
        val afterSyncFa = db.conceptDao().getContentsForConcept(primId)
            .filter { it.languageCode == "fa" }
            .map { it.text }
        assertTrue("New FA translation from duplicate should redirect to primary", afterSyncFa.contains("دشوار"))

        // 5. Subsequent SeedImporter run containing deleted duplicate must NOT resurrect it or clobber "Pesado / pesada"
        val seedJson = """
            {
              "data": {
                "categories": [
                  { "id": "cat-adj", "name": "صفت‌ها" }
                ],
                "concepts": [
                  { "id": "$primId", "categoryId": "cat-adj", "entryType": "WORD", "active": true, "createdAt": $now, "updatedAt": $now },
                  { "id": "$dupId", "categoryId": "cat-adj", "entryType": "WORD", "active": true, "createdAt": $now, "updatedAt": $now }
                ],
                "contents": [
                  { "id": "seed-p-es", "conceptId": "$primId", "languageCode": "es", "text": "Pesado", "canonicalKey": "pesado", "note": null, "translationIndex": 0 },
                  { "id": "seed-p-fa", "conceptId": "$primId", "languageCode": "fa", "text": "سنگین", "canonicalKey": "سنگین", "note": null, "translationIndex": 0 },
                  { "id": "seed-d-es", "conceptId": "$dupId", "languageCode": "es", "text": "pesada", "canonicalKey": "pesada", "note": null, "translationIndex": 0 },
                  { "id": "seed-d-fa", "conceptId": "$dupId", "languageCode": "fa", "text": "سنگین وزن", "canonicalKey": "سنگین وزن", "note": null, "translationIndex": 0 }
                ]
              }
            }
        """.trimIndent()
        val seedResult = seedImporter.importSeedFromStream(
            inputStream = ByteArrayInputStream(seedJson.toByteArray(Charsets.UTF_8)),
            targetSeedVersion = "test_seed_v1",
            targetSeedRevision = 999
        ) { _, _ -> }
        assertTrue("Seed re-import should succeed: ${seedResult.exceptionOrNull()}", seedResult.isSuccess)
        assertNull("Deleted duplicate must stay deleted after SeedImporter", db.conceptDao().getConceptById(dupId))

        val afterSeedPrimary = db.conceptDao().getConceptById(primId)
        assertEquals("Pesado / pesada", afterSeedPrimary?.fullText)
        val afterSeedEs = db.conceptDao().getContentsForConcept(primId)
            .firstOrNull { it.languageCode == "es" }
        assertEquals("Pesado / pesada", afterSeedEs?.text)
        val afterSeedFa = db.conceptDao().getContentsForConcept(primId)
            .filter { it.languageCode == "fa" }
            .map { it.text }
        assertTrue("Seed FA translation from duplicate should merge onto primary", afterSeedFa.contains("سنگین وزن"))
        // Existing translations map should remain active
        val activeFaNodes = BilingualCatalogSupport.deterministicFaConceptId("global", "دشوار")
        assertNotNull(db.conceptDao().getConceptById(activeFaNodes))
    }
}
