package com.manidigit.yadin.data.local.database.migrations

import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import com.manidigit.yadin.domain.algorithm.PriorityPilot

/**
 * مهاجرت کاملاً غیرمخرب از نسخه ۱۱ به ۱۲:
 * صرفاً دو جدول کمکی همگام‌سازی ابری (`sync_outbox` و `sync_metadata`) را اضافه می‌کند
 * و کوچک‌ترین تغییری در جداول کلمات، پیشرفت یادگیری، تاریخچه مرور و تنظیمات کاربر ایجاد نمی‌کند.
 */
val MIGRATION_11_12 = object : Migration(11, 12) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `sync_outbox` (
                `id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                `operationId` TEXT NOT NULL,
                `entityType` TEXT NOT NULL,
                `entityId` TEXT NOT NULL,
                `operation` TEXT NOT NULL,
                `payloadJson` TEXT NOT NULL,
                `createdAt` INTEGER NOT NULL,
                `retryCount` INTEGER NOT NULL,
                `lastError` TEXT
            )
            """.trimIndent()
        )
        db.execSQL(
            "CREATE UNIQUE INDEX IF NOT EXISTS `index_sync_outbox_operationId` ON `sync_outbox` (`operationId`)"
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_sync_outbox_entityType_entityId` ON `sync_outbox` (`entityType`, `entityId`)"
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_sync_outbox_createdAt` ON `sync_outbox` (`createdAt`)"
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `sync_metadata` (
                `key` TEXT NOT NULL,
                `value` TEXT NOT NULL,
                PRIMARY KEY(`key`)
            )
            """.trimIndent()
        )
    }
}

val MIGRATION_12_13 = object : Migration(12, 13) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE `difficulty_states` ADD COLUMN `updatedAt` INTEGER NOT NULL DEFAULT 0")
    }
}

val MIGRATION_13_14 = object : Migration(13, 14) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE `concepts` ADD COLUMN `grammarRole` TEXT")
        db.execSQL("ALTER TABLE `concepts` ADD COLUMN `isNegative` INTEGER NOT NULL DEFAULT 0")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_concepts_grammarRole` ON `concepts` (`grammarRole`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_concepts_isNegative` ON `concepts` (`isNegative`)")

        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `concept_relations` (
                `id` TEXT NOT NULL,
                `sourceConceptId` TEXT NOT NULL,
                `targetConceptId` TEXT NOT NULL,
                `relationType` TEXT NOT NULL,
                `isBidirectional` INTEGER NOT NULL,
                `confidence` REAL NOT NULL,
                `source` TEXT NOT NULL,
                `note` TEXT,
                `createdAt` INTEGER NOT NULL,
                `updatedAt` INTEGER NOT NULL,
                PRIMARY KEY(`id`),
                FOREIGN KEY(`sourceConceptId`) REFERENCES `concepts`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE,
                FOREIGN KEY(`targetConceptId`) REFERENCES `concepts`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_concept_relations_sourceConceptId` ON `concept_relations` (`sourceConceptId`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_concept_relations_targetConceptId` ON `concept_relations` (`targetConceptId`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_concept_relations_relationType` ON `concept_relations` (`relationType`)")
        db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_concept_relations_sourceConceptId_targetConceptId_relationType` ON `concept_relations` (`sourceConceptId`, `targetConceptId`, `relationType`)")

        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `focus_concepts` (
                `conceptId` TEXT NOT NULL,
                `isFocused` INTEGER NOT NULL,
                `priority` INTEGER NOT NULL,
                `note` TEXT,
                `createdAt` INTEGER NOT NULL,
                `updatedAt` INTEGER NOT NULL,
                PRIMARY KEY(`conceptId`),
                FOREIGN KEY(`conceptId`) REFERENCES `concepts`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_focus_concepts_isFocused` ON `focus_concepts` (`isFocused`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_focus_concepts_priority` ON `focus_concepts` (`priority`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_focus_concepts_updatedAt` ON `focus_concepts` (`updatedAt`)")
    }
}

val MIGRATION_14_15 = object : Migration(14, 15) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE `concepts` ADD COLUMN `scope` TEXT NOT NULL DEFAULT 'personal'")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_concepts_scope` ON `concepts` (`scope`)")
        PriorityPilot.historicalGlobalIds.chunked(500).forEach { chunk ->
            val placeholders = chunk.joinToString(",") { "?" }
            db.execSQL(
                "UPDATE `concepts` SET `scope` = 'global' WHERE `id` IN ($placeholders)",
                chunk.toTypedArray()
            )
        }

        db.execSQL("ALTER TABLE `review_history` ADD COLUMN `quotaDay` TEXT")
        db.execSQL("ALTER TABLE `review_history` ADD COLUMN `entitlementTier` TEXT")
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_review_history_entitlementTier_quotaDay` ON `review_history` (`entitlementTier`, `quotaDay`)"
        )
    }
}

val MIGRATION_15_16 = object : Migration(15, 16) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE `concepts` ADD COLUMN `priorityStage` INTEGER DEFAULT NULL")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_concepts_priorityStage` ON `concepts` (`priorityStage`)")
    }
}
