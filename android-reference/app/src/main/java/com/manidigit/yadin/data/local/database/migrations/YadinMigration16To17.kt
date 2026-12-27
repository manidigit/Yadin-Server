package com.manidigit.yadin.data.local.database.migrations

import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.domain.text.TextUtilities

val MIGRATION_16_17 = object : Migration(16, 17) {
    override fun migrate(db: SupportSQLiteDatabase) {
        val now = System.currentTimeMillis()

        // 1. Add languageCode & fullText to concepts + Room-aligned indices
        db.execSQL("ALTER TABLE `concepts` ADD COLUMN `languageCode` TEXT NOT NULL DEFAULT 'es'")
        db.execSQL("ALTER TABLE `concepts` ADD COLUMN `fullText` TEXT")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_concepts_languageCode` ON `concepts` (`languageCode`)")
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_concepts_languageCode_active_scope` ON `concepts` (`languageCode`, `active`, `scope`)"
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_concepts_scope_languageCode_fullText` ON `concepts` (`scope`, `languageCode`, `fullText`)"
        )

        // 2. Add (targetConceptId, relationType) index on concept_relations
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_concept_relations_targetConceptId_relationType` ON `concept_relations` (`targetConceptId`, `relationType`)"
        )

        // 3. Create translations table + exact Room indices
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `translations` (
                `id` TEXT NOT NULL,
                `esId` TEXT NOT NULL,
                `faId` TEXT NOT NULL,
                `esOrder` INTEGER NOT NULL,
                `faOrder` INTEGER NOT NULL,
                `note` TEXT,
                `example` TEXT,
                `source` TEXT NOT NULL,
                `scope` TEXT NOT NULL,
                `createdAt` INTEGER NOT NULL,
                `updatedAt` INTEGER NOT NULL,
                `deletedAt` INTEGER,
                PRIMARY KEY(`id`),
                FOREIGN KEY(`esId`) REFERENCES `concepts`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE,
                FOREIGN KEY(`faId`) REFERENCES `concepts`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_translations_esId` ON `translations` (`esId`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_translations_faId` ON `translations` (`faId`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_translations_scope` ON `translations` (`scope`)")
        db.execSQL(
            "CREATE UNIQUE INDEX IF NOT EXISTS `index_translations_scope_esId_faId` ON `translations` (`scope`, `esId`, `faId`)"
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_translations_esId_deletedAt_esOrder_faId` ON `translations` (`esId`, `deletedAt`, `esOrder`, `faId`)"
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_translations_faId_deletedAt_faOrder_esId` ON `translations` (`faId`, `deletedAt`, `faOrder`, `esId`)"
        )

        // 4. Create catalog_migration_audit table + exact Room indices
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `catalog_migration_audit` (
                `id` TEXT NOT NULL,
                `mappingType` TEXT NOT NULL,
                `scope` TEXT NOT NULL,
                `legacyContentId` TEXT,
                `esConceptId` TEXT,
                `faConceptId` TEXT,
                `translationId` TEXT,
                `rawText` TEXT,
                `createdAt` INTEGER NOT NULL,
                PRIMARY KEY(`id`)
            )
            """.trimIndent()
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_catalog_migration_audit_mappingType` ON `catalog_migration_audit` (`mappingType`)"
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_catalog_migration_audit_esConceptId` ON `catalog_migration_audit` (`esConceptId`)"
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_catalog_migration_audit_faConceptId` ON `catalog_migration_audit` (`faConceptId`)"
        )

        // 5. Collect existing concept IDs to avoid any collision
        val existingConceptIds = HashSet<String>()
        db.query("SELECT `id` FROM `concepts`").use { cursor ->
            while (cursor.moveToNext()) {
                existingConceptIds.add(cursor.getString(0))
            }
        }

        // 6. Backfill fullText on ES concepts from contents
        val esFullTextById = LinkedHashMap<String, String>()
        db.query(
            """
            SELECT `conceptId`, `text`
            FROM `contents`
            WHERE LOWER(`languageCode`) != 'fa'
            ORDER BY `conceptId` ASC, `translationIndex` ASC, `id` ASC
            """.trimIndent()
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val conceptId = cursor.getString(0)
                if (esFullTextById.containsKey(conceptId)) continue
                val cleaned = TextUtilities.cleanText(cursor.getString(1) ?: "").take(1024)
                if (cleaned.isNotEmpty()) {
                    esFullTextById[conceptId] = cleaned
                }
            }
        }
        if (esFullTextById.isNotEmpty()) {
            val updateEsStmt = db.compileStatement("UPDATE `concepts` SET `fullText` = ? WHERE `id` = ?")
            try {
                for ((conceptId, fullText) in esFullTextById) {
                    updateEsStmt.clearBindings()
                    updateEsStmt.bindString(1, fullText)
                    updateEsStmt.bindString(2, conceptId)
                    updateEsStmt.executeUpdateDelete()
                }
            } finally {
                updateEsStmt.close()
            }
        }

        // 7. Backfill deduplicated FA concepts, translations (preserving notes & ordering), and migration audit
        data class MigratedFaNode(
            val id: String,
            val scope: String,
            val fullText: String,
            var active: Boolean,
            var createdAt: Long,
            var updatedAt: Long
        )

        data class MigratedTranslation(
            val id: String,
            val esId: String,
            val faId: String,
            val scope: String,
            var esOrder: Int,
            var note: String?,
            val source: String,
            val createdAt: Long,
            val updatedAt: Long,
            var deletedAt: Long?
        )

        data class AuditRow(
            val id: String,
            val scope: String,
            val legacyContentId: String,
            val esConceptId: String,
            val faConceptId: String,
            val translationId: String,
            val rawText: String
        )

        val faNodesByKey = LinkedHashMap<Pair<String, String>, MigratedFaNode>()
        val translationsByKey = LinkedHashMap<Triple<String, String, String>, MigratedTranslation>()
        val auditRows = ArrayList<AuditRow>()

        db.query(
            """
            SELECT
                cnt.`id`,
                cnt.`conceptId`,
                cnt.`text`,
                cnt.`note`,
                cnt.`translationIndex`,
                c.`scope`,
                c.`active`,
                c.`createdAt`,
                c.`updatedAt`
            FROM `contents` cnt
            INNER JOIN `concepts` c ON c.`id` = cnt.`conceptId`
            WHERE LOWER(cnt.`languageCode`) = 'fa'
            ORDER BY cnt.`conceptId` ASC, cnt.`translationIndex` ASC, cnt.`id` ASC
            """.trimIndent()
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val contentId = cursor.getString(0)
                val esId = cursor.getString(1)
                val rawText = cursor.getString(2) ?: ""
                val rawNote = if (cursor.isNull(3)) null else cursor.getString(3)
                val translationIndex = cursor.getInt(4)
                val rawScope = cursor.getString(5) ?: "personal"
                val esActive = cursor.getInt(6) == 1
                val cCreatedAt = cursor.getLong(7)
                val cUpdatedAt = cursor.getLong(8)

                val cleanedFa = TextUtilities.cleanText(rawText).take(1024)
                if (cleanedFa.isEmpty()) continue

                val scope = if (rawScope == "global") "global" else "personal"
                val cleanNote = rawNote?.trim()?.takeIf { it.isNotEmpty() }

                val faKey = scope to cleanedFa
                val faNode = faNodesByKey.getOrPut(faKey) {
                    var candidateId = BilingualCatalogSupport.deterministicFaConceptId(scope, cleanedFa)
                    if (existingConceptIds.contains(candidateId)) {
                        val scopeSeed = BilingualCatalogSupport.scopeSeedKey(scope)
                        candidateId = BilingualCatalogSupport.deterministicUuidV5(
                            "yadin:deterministic:fa-alt:$scopeSeed:$cleanedFa"
                        )
                    }
                    existingConceptIds.add(candidateId)
                    MigratedFaNode(
                        id = candidateId,
                        scope = scope,
                        fullText = cleanedFa,
                        active = esActive,
                        createdAt = cCreatedAt,
                        updatedAt = cUpdatedAt
                    )
                }
                if (esActive) faNode.active = true
                if (cCreatedAt < faNode.createdAt) faNode.createdAt = cCreatedAt
                if (cUpdatedAt > faNode.updatedAt) faNode.updatedAt = cUpdatedAt

                val trKey = Triple(scope, esId, faNode.id)
                val existingTr = translationsByKey[trKey]
                val trId = if (existingTr == null) {
                    val id = BilingualCatalogSupport.deterministicTranslationId(scope, esId, faNode.id)
                    translationsByKey[trKey] = MigratedTranslation(
                        id = id,
                        esId = esId,
                        faId = faNode.id,
                        scope = scope,
                        esOrder = translationIndex,
                        note = cleanNote,
                        source = if (scope == "global") "SEED" else "USER",
                        createdAt = cCreatedAt,
                        updatedAt = cUpdatedAt,
                        deletedAt = if (esActive) null else now
                    )
                    id
                } else {
                    existingTr.esOrder = minOf(existingTr.esOrder, translationIndex)
                    if (existingTr.note == null && cleanNote != null) {
                        existingTr.note = cleanNote
                    }
                    if (esActive) {
                        existingTr.deletedAt = null
                    }
                    existingTr.id
                }

                auditRows.add(
                    AuditRow(
                        id = BilingualCatalogSupport.deterministicUuidV5("yadin:audit:content:$contentId"),
                        scope = scope,
                        legacyContentId = contentId,
                        esConceptId = esId,
                        faConceptId = faNode.id,
                        translationId = trId,
                        rawText = cleanedFa
                    )
                )
            }
        }

        if (faNodesByKey.isNotEmpty()) {
            val insertFaStmt = db.compileStatement(
                """
                INSERT OR IGNORE INTO `concepts` (
                    `id`, `entryType`, `categoryId`, `active`, `createdAt`, `updatedAt`,
                    `grammarRole`, `isNegative`, `scope`, `priorityStage`, `languageCode`, `fullText`
                ) VALUES (?, 'WORD', NULL, ?, ?, ?, NULL, 0, ?, NULL, 'fa', ?)
                """.trimIndent()
            )
            try {
                for (node in faNodesByKey.values) {
                    insertFaStmt.clearBindings()
                    insertFaStmt.bindString(1, node.id)
                    insertFaStmt.bindLong(2, if (node.active) 1L else 0L)
                    insertFaStmt.bindLong(3, node.createdAt)
                    insertFaStmt.bindLong(4, node.updatedAt)
                    insertFaStmt.bindString(5, node.scope)
                    insertFaStmt.bindString(6, node.fullText)
                    insertFaStmt.executeInsert()
                }
            } finally {
                insertFaStmt.close()
            }
        }

        if (translationsByKey.isNotEmpty()) {
            val insertTrStmt = db.compileStatement(
                """
                INSERT OR IGNORE INTO `translations` (
                    `id`, `esId`, `faId`, `esOrder`, `faOrder`, `note`, `example`,
                    `source`, `scope`, `createdAt`, `updatedAt`, `deletedAt`
                ) VALUES (?, ?, ?, ?, 0, ?, NULL, ?, ?, ?, ?, ?)
                """.trimIndent()
            )
            try {
                for (tr in translationsByKey.values) {
                    insertTrStmt.clearBindings()
                    insertTrStmt.bindString(1, tr.id)
                    insertTrStmt.bindString(2, tr.esId)
                    insertTrStmt.bindString(3, tr.faId)
                    insertTrStmt.bindLong(4, tr.esOrder.toLong())
                    val note = tr.note
                    if (note != null) {
                        insertTrStmt.bindString(5, note)
                    } else {
                        insertTrStmt.bindNull(5)
                    }
                    insertTrStmt.bindString(6, tr.source)
                    insertTrStmt.bindString(7, tr.scope)
                    insertTrStmt.bindLong(8, tr.createdAt)
                    insertTrStmt.bindLong(9, tr.updatedAt)
                    val deletedAt = tr.deletedAt
                    if (deletedAt != null) {
                        insertTrStmt.bindLong(10, deletedAt)
                    } else {
                        insertTrStmt.bindNull(10)
                    }
                    insertTrStmt.executeInsert()
                }
            } finally {
                insertTrStmt.close()
            }
        }

        if (auditRows.isNotEmpty()) {
            val insertAuditStmt = db.compileStatement(
                """
                INSERT OR IGNORE INTO `catalog_migration_audit` (
                    `id`, `mappingType`, `scope`, `legacyContentId`, `esConceptId`,
                    `faConceptId`, `translationId`, `rawText`, `createdAt`
                ) VALUES (?, 'LEGACY_CONTENT_TO_TRANSLATION', ?, ?, ?, ?, ?, ?, ?)
                """.trimIndent()
            )
            try {
                for (audit in auditRows) {
                    insertAuditStmt.clearBindings()
                    insertAuditStmt.bindString(1, audit.id)
                    insertAuditStmt.bindString(2, audit.scope)
                    insertAuditStmt.bindString(3, audit.legacyContentId)
                    insertAuditStmt.bindString(4, audit.esConceptId)
                    insertAuditStmt.bindString(5, audit.faConceptId)
                    insertAuditStmt.bindString(6, audit.translationId)
                    insertAuditStmt.bindString(7, audit.rawText)
                    insertAuditStmt.bindLong(8, now)
                    insertAuditStmt.executeInsert()
                }
            } finally {
                insertAuditStmt.close()
            }
        }

        // 8. Canonicalize symmetric concept_relations (sourceConceptId < targetConceptId, isBidirectional = 1)
        data class RelRow(
            val id: String,
            val sourceId: String,
            val targetId: String,
            val relationType: String,
            val isBidirectional: Boolean,
            val note: String?
        )

        val symRows = ArrayList<RelRow>()
        db.query(
            """
            SELECT `id`, `sourceConceptId`, `targetConceptId`, `relationType`, `isBidirectional`, `note`
            FROM `concept_relations`
            WHERE `relationType` IN ('SYNONYM', 'ANTONYM', 'CONTRAST', 'RELATED_TO')
            """.trimIndent()
        ).use { cursor ->
            while (cursor.moveToNext()) {
                symRows.add(
                    RelRow(
                        id = cursor.getString(0),
                        sourceId = cursor.getString(1),
                        targetId = cursor.getString(2),
                        relationType = cursor.getString(3),
                        isBidirectional = cursor.getInt(4) == 1,
                        note = if (cursor.isNull(5)) null else cursor.getString(5)
                    )
                )
            }
        }

        val canonicalMap = HashMap<Triple<String, String, String>, RelRow>()
        for (row in symRows) {
            if (row.sourceId <= row.targetId) {
                canonicalMap[Triple(row.sourceId, row.targetId, row.relationType)] = row
            }
        }
        for (row in symRows) {
            if (row.sourceId <= row.targetId) {
                if (!row.isBidirectional) {
                    db.execSQL(
                        "UPDATE `concept_relations` SET `isBidirectional` = 1 WHERE `id` = ?",
                        arrayOf<Any>(row.id)
                    )
                }
                continue
            }
            val canonicalKey = Triple(row.targetId, row.sourceId, row.relationType)
            val existingCanonical = canonicalMap[canonicalKey]
            if (existingCanonical != null) {
                val mergedNote = if (existingCanonical.note.isNullOrBlank() && !row.note.isNullOrBlank()) {
                    row.note
                } else {
                    existingCanonical.note
                }
                if (!existingCanonical.isBidirectional || mergedNote != existingCanonical.note) {
                    db.execSQL(
                        "UPDATE `concept_relations` SET `isBidirectional` = 1, `note` = ? WHERE `id` = ?",
                        arrayOf<Any?>(mergedNote, existingCanonical.id)
                    )
                }
                db.execSQL(
                    "DELETE FROM `concept_relations` WHERE `id` = ?",
                    arrayOf<Any>(row.id)
                )
            } else {
                db.execSQL(
                    "UPDATE `concept_relations` SET `sourceConceptId` = ?, `targetConceptId` = ?, `isBidirectional` = 1 WHERE `id` = ?",
                    arrayOf<Any>(row.targetId, row.sourceId, row.id)
                )
                canonicalMap[canonicalKey] = row.copy(
                    sourceId = row.targetId,
                    targetId = row.sourceId,
                    isBidirectional = true
                )
            }
        }
    }
}
