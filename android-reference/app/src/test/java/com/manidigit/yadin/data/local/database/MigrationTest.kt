package com.manidigit.yadin.data.local.database

import android.database.Cursor
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteStatement
import com.manidigit.yadin.data.local.entity.ConceptRelationEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.domain.model.RelationType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.lang.reflect.Proxy

class MigrationTest {

    @Test
    fun testMigrationVersions() {
        assertEquals(1, YadinDatabase.MIGRATION_1_2.startVersion)
        assertEquals(2, YadinDatabase.MIGRATION_1_2.endVersion)
        assertEquals(11, YadinDatabase.MIGRATION_11_12.startVersion)
        assertEquals(12, YadinDatabase.MIGRATION_11_12.endVersion)
        assertEquals(12, YadinDatabase.MIGRATION_12_13.startVersion)
        assertEquals(13, YadinDatabase.MIGRATION_12_13.endVersion)
        assertEquals(15, YadinDatabase.MIGRATION_15_16.startVersion)
        assertEquals(16, YadinDatabase.MIGRATION_15_16.endVersion)
        assertEquals(16, YadinDatabase.MIGRATION_16_17.startVersion)
        assertEquals(17, YadinDatabase.MIGRATION_16_17.endVersion)
        assertEquals(17, YadinDatabase.MIGRATION_17_18.startVersion)
        assertEquals(18, YadinDatabase.MIGRATION_17_18.endVersion)
        assertEquals(18, YadinDatabase.MIGRATION_18_19.startVersion)
        assertEquals(19, YadinDatabase.MIGRATION_18_19.endVersion)
    }

    @Test
    fun testMigrationExecutesExpectedSql() {
        val executedSql = mutableListOf<String>()
        val emptyCursor = Proxy.newProxyInstance(
            Cursor::class.java.classLoader,
            arrayOf(Cursor::class.java)
        ) { _, method, _ ->
            when (method.name) {
                "moveToNext" -> false
                "close" -> null
                "getCount" -> 0
                else -> null
            }
        } as Cursor
        val noOpStmt = Proxy.newProxyInstance(
            SupportSQLiteStatement::class.java.classLoader,
            arrayOf(SupportSQLiteStatement::class.java)
        ) { _, method, _ ->
            when (method.name) {
                "executeInsert" -> 0L
                "executeUpdateDelete" -> 0
                else -> null
            }
        } as SupportSQLiteStatement
        val dummyDb = Proxy.newProxyInstance(
            SupportSQLiteDatabase::class.java.classLoader,
            arrayOf(SupportSQLiteDatabase::class.java)
        ) { _, method, args ->
            when (method.name) {
                "execSQL" -> {
                    executedSql.add(args[0] as String)
                    null
                }
                "query" -> emptyCursor
                "compileStatement" -> noOpStmt
                else -> null
            }
        } as SupportSQLiteDatabase

        YadinDatabase.MIGRATION_6_7.migrate(dummyDb)
        assertTrue(executedSql.any { it.contains("CREATE TABLE `contents_new`") })
        assertTrue(executedSql.any { it.contains("CREATE TABLE `concept_categories_new`") })
        assertTrue(executedSql.any { it.contains("FOREIGN KEY(`conceptId`) REFERENCES `concepts`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE") })

        executedSql.clear()
        YadinDatabase.MIGRATION_10_11.migrate(dummyDb)
        assertTrue(executedSql.any { it.contains("CREATE TABLE `learning_states_new`") })
        assertTrue(executedSql.any { it.contains("`fsrsStability` REAL NOT NULL") })

        executedSql.clear()
        YadinDatabase.MIGRATION_12_13.migrate(dummyDb)
        assertTrue(executedSql.any { it.contains("ALTER TABLE `difficulty_states` ADD COLUMN `updatedAt` INTEGER NOT NULL DEFAULT 0") })

        executedSql.clear()
        YadinDatabase.MIGRATION_16_17.migrate(dummyDb)
        assertTrue(executedSql.any { it.contains("ALTER TABLE `concepts` ADD COLUMN `languageCode` TEXT NOT NULL DEFAULT 'es'") })
        assertTrue(executedSql.any { it.contains("ALTER TABLE `concepts` ADD COLUMN `fullText` TEXT") })
        assertTrue(executedSql.any { it.contains("CREATE INDEX IF NOT EXISTS `index_concepts_languageCode` ON `concepts` (`languageCode`)") })
        assertTrue(executedSql.any { it.contains("CREATE INDEX IF NOT EXISTS `index_concepts_languageCode_active_scope` ON `concepts` (`languageCode`, `active`, `scope`)") })
        assertTrue(executedSql.any { it.contains("CREATE INDEX IF NOT EXISTS `index_concepts_scope_languageCode_fullText` ON `concepts` (`scope`, `languageCode`, `fullText`)") })
        assertTrue(executedSql.any { it.contains("CREATE INDEX IF NOT EXISTS `index_concept_relations_targetConceptId_relationType` ON `concept_relations` (`targetConceptId`, `relationType`)") })
        assertTrue(executedSql.any { it.contains("CREATE TABLE IF NOT EXISTS `translations`") })
        assertTrue(executedSql.any { it.contains("CREATE UNIQUE INDEX IF NOT EXISTS `index_translations_scope_esId_faId` ON `translations` (`scope`, `esId`, `faId`)") })
        assertTrue(executedSql.any { it.contains("CREATE INDEX IF NOT EXISTS `index_translations_esId_deletedAt_esOrder_faId` ON `translations` (`esId`, `deletedAt`, `esOrder`, `faId`)") })
        assertTrue(executedSql.any { it.contains("CREATE INDEX IF NOT EXISTS `index_translations_faId_deletedAt_faOrder_esId` ON `translations` (`faId`, `deletedAt`, `faOrder`, `esId`)") })
        assertTrue(executedSql.any { it.contains("CREATE TABLE IF NOT EXISTS `catalog_migration_audit`") })
        assertTrue(executedSql.any { it.contains("CREATE INDEX IF NOT EXISTS `index_catalog_migration_audit_mappingType` ON `catalog_migration_audit` (`mappingType`)") })
        assertTrue(executedSql.any { it.contains("CREATE INDEX IF NOT EXISTS `index_catalog_migration_audit_esConceptId` ON `catalog_migration_audit` (`esConceptId`)") })
        assertTrue(executedSql.any { it.contains("CREATE INDEX IF NOT EXISTS `index_catalog_migration_audit_faConceptId` ON `catalog_migration_audit` (`faConceptId`)") })

        executedSql.clear()
        YadinDatabase.MIGRATION_17_18.migrate(dummyDb)
        assertTrue(executedSql.any { it.contains("CREATE TABLE IF NOT EXISTS `user_card_state`") })
        assertTrue(executedSql.any { it.contains("CREATE UNIQUE INDEX IF NOT EXISTS `index_user_card_state_conceptId_direction` ON `user_card_state` (`conceptId`, `direction`)") })
        assertTrue(executedSql.any { it.contains("CREATE INDEX IF NOT EXISTS `index_user_card_state_direction_deletedAt_stage_nextReviewDay` ON `user_card_state` (`direction`, `deletedAt`, `stage`, `nextReviewDay`)") })
        assertTrue(executedSql.any { it.contains("CREATE INDEX IF NOT EXISTS `index_user_card_state_rev` ON `user_card_state` (`rev`)") })
        assertTrue(executedSql.any { it.contains("INSERT OR IGNORE INTO `user_card_state`") && it.contains("ls.`lastReviewedDay` IS NOT NULL") })
        assertFalse(executedSql.any { it.contains("monthlyWrongCount") || it.contains("hasPathFailure") })

        executedSql.clear()
        YadinDatabase.MIGRATION_18_19.migrate(dummyDb)
        assertTrue(executedSql.any { it.contains("ALTER TABLE `sync_outbox` ADD COLUMN `userId` TEXT NOT NULL DEFAULT ''") })
        assertTrue(executedSql.any { it.contains("CREATE INDEX IF NOT EXISTS `index_sync_outbox_userId_id` ON `sync_outbox` (`userId`, `id`)") })
        assertTrue(executedSql.any { it.contains("CREATE INDEX IF NOT EXISTS `index_sync_outbox_userId_entityType_entityId` ON `sync_outbox` (`userId`, `entityType`, `entityId`)") })
        assertTrue(executedSql.any { it.contains("UPDATE `sync_outbox`") && it.contains("cloud_outbox_owner_user_id") })
    }

    @Test
    fun testDeterministicUuidParityMatchesBackendContract() {
        val houseId = BilingualCatalogSupport.deterministicFaConceptId("global", "خانه")
        assertEquals(36, houseId.length)
        assertEquals('5', houseId[14])
        assertTrue(houseId[19] in setOf('8', '9', 'a', 'b'))

        // Personal scope must never collide with global scope
        val personalHouseId = BilingualCatalogSupport.deterministicFaConceptId("personal", "خانه")
        assertNotEquals(houseId, personalHouseId)

        // ZWNJ-sensitive exact identity
        val zwnjWith = BilingualCatalogSupport.deterministicFaConceptId("global", "می\u200Cروم")
        val zwnjWithout = BilingualCatalogSupport.deterministicFaConceptId("global", "میروم")
        assertNotEquals(zwnjWith, zwnjWithout)

        val trId = BilingualCatalogSupport.deterministicTranslationId(
            "global",
            "11111111-2222-3333-4444-555555555555",
            houseId
        )
        assertEquals(36, trId.length)
        assertEquals('5', trId[14])
        assertTrue(trId[19] in setOf('8', '9', 'a', 'b'))

        // Case-insensitive ES/FA UUID normalization matches PHP/MariaDB contract
        val trIdUpper = BilingualCatalogSupport.deterministicTranslationId(
            "global",
            "11111111-2222-3333-4444-555555555555".uppercase(),
            houseId.uppercase()
        )
        assertEquals(trId, trIdUpper)
    }

    @Test
    fun testSymmetricRelationCanonicalizationAndFullText() {
        assertTrue(BilingualCatalogSupport.isSymmetricRelation(RelationType.SYNONYM))
        assertTrue(BilingualCatalogSupport.isSymmetricRelation(RelationType.RELATED_TO))
        assertFalse(BilingualCatalogSupport.isSymmetricRelation(RelationType.DERIVED_FROM))

        val symRel = BilingualCatalogSupport.canonicalizeRelation(
            ConceptRelationEntity(
                id = "r1",
                sourceConceptId = "b-id",
                targetConceptId = "a-id",
                relationType = RelationType.SYNONYM,
                isBidirectional = false,
                confidence = 1.0,
                source = "SEED",
                note = null,
                createdAt = 1L,
                updatedAt = 1L
            )
        )
        assertEquals("a-id", symRel.sourceConceptId)
        assertEquals("b-id", symRel.targetConceptId)
        assertTrue(symRel.isBidirectional)

        val asymRel = BilingualCatalogSupport.canonicalizeRelation(
            ConceptRelationEntity(
                id = "r2",
                sourceConceptId = "b-id",
                targetConceptId = "a-id",
                relationType = RelationType.DERIVED_FROM,
                isBidirectional = false,
                confidence = 1.0,
                source = "SEED",
                note = null,
                createdAt = 1L,
                updatedAt = 1L
            )
        )
        assertEquals("b-id", asymRel.sourceConceptId)
        assertEquals("a-id", asymRel.targetConceptId)
        assertFalse(asymRel.isBidirectional)

        val contents = listOf(
            ContentEntity("1", "c1", "fa", "خانه", "خانه", null, 0),
            ContentEntity("2", "c1", "es", "  la   casa  ", "la casa", null, 0)
        )
        assertEquals("la casa", BilingualCatalogSupport.extractEsFullText(contents))
    }

    @Test
    fun testMigrationGraphCoversContinuousUpgradePathToCurrentVersion() {
        val migrations = com.manidigit.yadin.data.local.database.migrations.YadinDatabaseMigrations.ALL_MIGRATIONS
        val adj = mutableMapOf<Int, MutableList<Int>>()
        for (m in migrations) {
            adj.getOrPut(m.startVersion) { mutableListOf() }.add(m.endVersion)
        }
        val targetVersion = 19
        for (start in 1 until targetVersion) {
            val visited = mutableSetOf(start)
            val queue = ArrayDeque<Int>()
            queue.add(start)
            var reached = false
            while (queue.isNotEmpty()) {
                val cur = queue.removeFirst()
                if (cur == targetVersion) {
                    reached = true
                    break
                }
                for (next in adj[cur].orEmpty()) {
                    if (next > cur && visited.add(next)) {
                        queue.add(next)
                    }
                }
            }
            assertTrue("Missing non-destructive Room migration path from v$start to v$targetVersion", reached)
        }
    }
}
