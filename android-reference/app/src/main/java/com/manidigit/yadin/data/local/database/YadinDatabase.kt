package com.manidigit.yadin.data.local.database

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.TypeConverters
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.ConceptRelationDao
import com.manidigit.yadin.data.local.dao.FocusConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.dao.SettingsDao
import com.manidigit.yadin.data.local.dao.SyncDao
import com.manidigit.yadin.data.local.dao.TranslationDao
import com.manidigit.yadin.data.local.dao.UserCardStateDao
import com.manidigit.yadin.data.local.entity.AchievementEntity
import com.manidigit.yadin.data.local.entity.CatalogMigrationAuditEntity
import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ConceptRelationEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.data.local.entity.SyncMetadataEntity
import com.manidigit.yadin.data.local.entity.SyncOutboxEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
import com.manidigit.yadin.domain.algorithm.PriorityPilot
import com.manidigit.yadin.domain.text.TextUtilities

@Database(
    entities = [
        ConceptEntity::class,
        ContentEntity::class,
        CategoryEntity::class,
        ConceptCategoryEntity::class,
        LearningStateEntity::class,
        DifficultyStateEntity::class,
        ReviewSessionEntity::class,
        ReviewSessionItemEntity::class,
        ReviewHistoryEntity::class,
        SettingEntity::class,
        AchievementEntity::class,
        SyncOutboxEntity::class,
        SyncMetadataEntity::class,
        ConceptRelationEntity::class,
        FocusConceptEntity::class,
        TranslationEntity::class,
        CatalogMigrationAuditEntity::class,
        UserCardStateEntity::class
    ],
    version = 18,
    exportSchema = false
)
@TypeConverters(Converters::class)
abstract class YadinDatabase : RoomDatabase() {

    abstract fun conceptDao(): ConceptDao
    abstract fun learningDao(): LearningDao
    abstract fun reviewSessionDao(): ReviewSessionDao
    abstract fun settingsDao(): SettingsDao
    abstract fun achievementDao(): AchievementDao
    abstract fun syncDao(): SyncDao
    abstract fun conceptRelationDao(): ConceptRelationDao
    abstract fun focusConceptDao(): FocusConceptDao
    abstract fun translationDao(): TranslationDao
    abstract fun userCardStateDao(): UserCardStateDao

    companion object {
        @Volatile
        private var INSTANCE: YadinDatabase? = null

        private fun migrateContentsTableWithForeignKey(db: SupportSQLiteDatabase) {
            db.execSQL("DROP TABLE IF EXISTS `contents_new` ")
            db.execSQL(
                """
                CREATE TABLE `contents_new` (
                    `id` TEXT NOT NULL,
                    `conceptId` TEXT NOT NULL,
                    `languageCode` TEXT NOT NULL,
                    `text` TEXT NOT NULL,
                    `canonicalKey` TEXT NOT NULL,
                    `note` TEXT,
                    `translationIndex` INTEGER NOT NULL,
                    PRIMARY KEY(`id`),
                    FOREIGN KEY(`conceptId`) REFERENCES `concepts`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
                )
                """.trimIndent()
            )
            db.execSQL(
                """
                INSERT INTO `contents_new` (`id`, `conceptId`, `languageCode`, `text`, `canonicalKey`, `note`, `translationIndex`)
                SELECT `id`, `conceptId`, `languageCode`, `text`, `canonicalKey`, `note`, `translationIndex`
                FROM `contents`
                WHERE `conceptId` IN (SELECT `id` FROM `concepts`)
                """.trimIndent()
            )
            db.execSQL("DROP TABLE IF EXISTS `contents` ")
            db.execSQL("ALTER TABLE `contents_new` RENAME TO `contents` ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_contents_conceptId` ON `contents` (`conceptId`) ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_contents_languageCode` ON `contents` (`languageCode`) ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_contents_canonicalKey` ON `contents` (`canonicalKey`) ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_contents_languageCode_canonicalKey` ON `contents` (`languageCode`, `canonicalKey`) ")
        }

        private fun migrateConceptCategoriesTableWithForeignKey(db: SupportSQLiteDatabase) {
            db.execSQL("DROP TABLE IF EXISTS `concept_categories_new` ")
            db.execSQL(
                """
                CREATE TABLE `concept_categories_new` (
                    `conceptId` TEXT NOT NULL,
                    `categoryId` TEXT NOT NULL,
                    PRIMARY KEY(`conceptId`, `categoryId`),
                    FOREIGN KEY(`conceptId`) REFERENCES `concepts`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE,
                    FOREIGN KEY(`categoryId`) REFERENCES `categories`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
                )
                """.trimIndent()
            )
            db.execSQL(
                """
                INSERT INTO `concept_categories_new` (`conceptId`, `categoryId`)
                SELECT `conceptId`, `categoryId` FROM `concept_categories`
                WHERE `conceptId` IN (SELECT `id` FROM `concepts`)
                  AND `categoryId` IN (SELECT `id` FROM `categories`)
                """.trimIndent()
            )
            db.execSQL("DROP TABLE IF EXISTS `concept_categories` ")
            db.execSQL("ALTER TABLE `concept_categories_new` RENAME TO `concept_categories` ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_concept_categories_conceptId` ON `concept_categories` (`conceptId`) ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_concept_categories_categoryId` ON `concept_categories` (`categoryId`) ")
        }

        private fun migrateLearningStatesTableWithForeignKey(db: SupportSQLiteDatabase) {
            val existingColumns = mutableSetOf<String>()
            try {
                db.query("PRAGMA table_info(`learning_states`)").use { cursor ->
                    val nameIdx = cursor.getColumnIndex("name")
                    while (cursor.moveToNext()) {
                        if (nameIdx >= 0) {
                            existingColumns.add(cursor.getString(nameIdx))
                        }
                    }
                }
            } catch (_: Exception) {
            }
            val hasSm2Columns = existingColumns.containsAll(
                listOf("sm2Repetitions", "sm2EasinessFactor", "sm2IntervalDays")
            )
            val hasFsrsColumns = existingColumns.containsAll(
                listOf("fsrsStability", "fsrsDifficulty", "fsrsReps", "fsrsLapses", "fsrsState")
            )

            db.execSQL("DROP TABLE IF EXISTS `learning_states_new` ")
            db.execSQL(
                """
                CREATE TABLE `learning_states_new` (
                    `id` TEXT NOT NULL,
                    `conceptId` TEXT NOT NULL,
                    `direction` TEXT NOT NULL,
                    `stage` TEXT NOT NULL,
                    `nextReviewDay` TEXT,
                    `lastReviewedDay` TEXT,
                    `createdAt` INTEGER NOT NULL,
                    `updatedAt` INTEGER NOT NULL,
                    `sm2Repetitions` INTEGER NOT NULL,
                    `sm2EasinessFactor` REAL NOT NULL,
                    `sm2IntervalDays` INTEGER NOT NULL,
                    `fsrsStability` REAL NOT NULL,
                    `fsrsDifficulty` REAL NOT NULL,
                    `fsrsReps` INTEGER NOT NULL,
                    `fsrsLapses` INTEGER NOT NULL,
                    `fsrsState` INTEGER NOT NULL,
                    PRIMARY KEY(`id`),
                    FOREIGN KEY(`conceptId`) REFERENCES `concepts`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
                )
                """.trimIndent()
            )
            val sm2Select = if (hasSm2Columns) {
                "COALESCE(`sm2Repetitions`, 0), COALESCE(`sm2EasinessFactor`, 2.5), COALESCE(`sm2IntervalDays`, 0)"
            } else {
                "0, 2.5, 0"
            }
            val fsrsSelect = if (hasFsrsColumns) {
                "COALESCE(`fsrsStability`, 0.0), COALESCE(`fsrsDifficulty`, 5.0), COALESCE(`fsrsReps`, 0), COALESCE(`fsrsLapses`, 0), COALESCE(`fsrsState`, 0)"
            } else {
                "0.0, 5.0, 0, 0, 0"
            }
            db.execSQL(
                """
                INSERT INTO `learning_states_new` (`id`, `conceptId`, `direction`, `stage`, `nextReviewDay`, `lastReviewedDay`, `createdAt`, `updatedAt`, `sm2Repetitions`, `sm2EasinessFactor`, `sm2IntervalDays`, `fsrsStability`, `fsrsDifficulty`, `fsrsReps`, `fsrsLapses`, `fsrsState`)
                SELECT `id`, `conceptId`, `direction`, `stage`, `nextReviewDay`, `lastReviewedDay`, `createdAt`, `updatedAt`, $sm2Select, $fsrsSelect
                FROM `learning_states`
                WHERE `conceptId` IN (SELECT `id` FROM `concepts`)
                """.trimIndent()
            )
            db.execSQL("DROP TABLE IF EXISTS `learning_states` ")
            db.execSQL("ALTER TABLE `learning_states_new` RENAME TO `learning_states` ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_learning_states_conceptId` ON `learning_states` (`conceptId`) ")
            db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_learning_states_conceptId_direction` ON `learning_states` (`conceptId`, `direction`) ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_learning_states_stage` ON `learning_states` (`stage`) ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_learning_states_nextReviewDay` ON `learning_states` (`nextReviewDay`) ")
        }

        private fun migrateDifficultyStatesTableWithForeignKey(db: SupportSQLiteDatabase) {
            val existingColumns = mutableSetOf<String>()
            try {
                db.query("PRAGMA table_info(`difficulty_states`)").use { cursor ->
                    val nameIdx = cursor.getColumnIndex("name")
                    while (cursor.moveToNext()) {
                        if (nameIdx >= 0) {
                            existingColumns.add(cursor.getString(nameIdx))
                        }
                    }
                }
            } catch (_: Exception) {}
            val hasUpdatedAt = existingColumns.contains("updatedAt")
            val updatedAtSelect = if (hasUpdatedAt) "COALESCE(`updatedAt`, 0)" else "0"

            db.execSQL("DROP TABLE IF EXISTS `difficulty_states_new` ")
            db.execSQL(
                """
                CREATE TABLE `difficulty_states_new` (
                    `id` TEXT NOT NULL,
                    `conceptId` TEXT NOT NULL,
                    `direction` TEXT NOT NULL,
                    `current` TEXT NOT NULL,
                    `consecutiveCorrect` INTEGER NOT NULL,
                    `consecutiveWrong` INTEGER NOT NULL,
                    `hasReachedVeryHard` INTEGER NOT NULL,
                    `updatedAt` INTEGER NOT NULL,
                    PRIMARY KEY(`id`),
                    FOREIGN KEY(`conceptId`) REFERENCES `concepts`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
                )
                """.trimIndent()
            )
            db.execSQL(
                """
                INSERT INTO `difficulty_states_new` (`id`, `conceptId`, `direction`, `current`, `consecutiveCorrect`, `consecutiveWrong`, `hasReachedVeryHard`, `updatedAt`)
                SELECT `id`, `conceptId`, `direction`, `current`, `consecutiveCorrect`, `consecutiveWrong`, `hasReachedVeryHard`, $updatedAtSelect
                FROM `difficulty_states`
                WHERE `conceptId` IN (SELECT `id` FROM `concepts`)
                """.trimIndent()
            )
            db.execSQL("DROP TABLE IF EXISTS `difficulty_states` ")
            db.execSQL("ALTER TABLE `difficulty_states_new` RENAME TO `difficulty_states` ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_difficulty_states_conceptId` ON `difficulty_states` (`conceptId`) ")
            db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_difficulty_states_conceptId_direction` ON `difficulty_states` (`conceptId`, `direction`) ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_difficulty_states_current` ON `difficulty_states` (`current`) ")
        }

        private fun migrateReviewSessionItemsTableWithForeignKey(db: SupportSQLiteDatabase) {
            db.execSQL("DROP TABLE IF EXISTS `review_session_items_new` ")
            db.execSQL(
                """
                CREATE TABLE `review_session_items_new` (
                    `id` TEXT NOT NULL,
                    `sessionId` TEXT NOT NULL,
                    `position` INTEGER NOT NULL,
                    `conceptId` TEXT NOT NULL,
                    `direction` TEXT NOT NULL,
                    `state` TEXT NOT NULL,
                    PRIMARY KEY(`id`),
                    FOREIGN KEY(`sessionId`) REFERENCES `review_sessions`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE,
                    FOREIGN KEY(`conceptId`) REFERENCES `concepts`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
                )
                """.trimIndent()
            )
            db.execSQL(
                """
                INSERT INTO `review_session_items_new` (`id`, `sessionId`, `position`, `conceptId`, `direction`, `state`)
                SELECT `id`, `sessionId`, `position`, `conceptId`, `direction`, `state`
                FROM `review_session_items`
                WHERE `sessionId` IN (SELECT `id` FROM `review_sessions`)
                  AND `conceptId` IN (SELECT `id` FROM `concepts`)
                """.trimIndent()
            )
            db.execSQL("DROP TABLE IF EXISTS `review_session_items` ")
            db.execSQL("ALTER TABLE `review_session_items_new` RENAME TO `review_session_items` ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_review_session_items_sessionId` ON `review_session_items` (`sessionId`) ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_review_session_items_conceptId` ON `review_session_items` (`conceptId`) ")
        }

        private fun migrateReviewHistoryTableWithForeignKey(db: SupportSQLiteDatabase) {
            db.execSQL("DROP TABLE IF EXISTS `review_history_new` ")
            db.execSQL(
                """
                CREATE TABLE `review_history_new` (
                    `id` TEXT NOT NULL,
                    `sessionId` TEXT NOT NULL,
                    `reviewAttemptId` TEXT NOT NULL,
                    `conceptId` TEXT NOT NULL,
                    `direction` TEXT NOT NULL,
                    `reviewedAt` INTEGER NOT NULL,
                    `reviewedDay` TEXT NOT NULL,
                    `isCorrect` INTEGER NOT NULL,
                    `reviewType` TEXT NOT NULL,
                    `mode` TEXT NOT NULL,
                    `stageBefore` TEXT NOT NULL,
                    `quizLevel` TEXT,
                    `optionsJson` TEXT,
                    `selectedIndex` INTEGER,
                    `correctIndex` INTEGER,
                    PRIMARY KEY(`id`),
                    FOREIGN KEY(`sessionId`) REFERENCES `review_sessions`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE,
                    FOREIGN KEY(`conceptId`) REFERENCES `concepts`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
                )
                """.trimIndent()
            )
            db.execSQL(
                """
                INSERT INTO `review_history_new` (`id`, `sessionId`, `reviewAttemptId`, `conceptId`, `direction`, `reviewedAt`, `reviewedDay`, `isCorrect`, `reviewType`, `mode`, `stageBefore`, `quizLevel`, `optionsJson`, `selectedIndex`, `correctIndex`)
                SELECT `id`, `sessionId`, `reviewAttemptId`, `conceptId`, `direction`, `reviewedAt`, `reviewedDay`, `isCorrect`, `reviewType`, `mode`, `stageBefore`, `quizLevel`, `optionsJson`, `selectedIndex`, `correctIndex`
                FROM `review_history`
                WHERE `sessionId` IN (SELECT `id` FROM `review_sessions`)
                  AND `conceptId` IN (SELECT `id` FROM `concepts`)
                """.trimIndent()
            )
            db.execSQL("DROP TABLE IF EXISTS `review_history` ")
            db.execSQL("ALTER TABLE `review_history_new` RENAME TO `review_history` ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_review_history_sessionId` ON `review_history` (`sessionId`) ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_review_history_conceptId` ON `review_history` (`conceptId`) ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_review_history_reviewedDay` ON `review_history` (`reviewedDay`) ")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_review_history_reviewedAt` ON `review_history` (`reviewedAt`) ")
        }

        private fun reconcileAllTablesFully(db: SupportSQLiteDatabase) {
            migrateContentsTableWithForeignKey(db)
            migrateConceptCategoriesTableWithForeignKey(db)
            migrateLearningStatesTableWithForeignKey(db)
            migrateDifficultyStatesTableWithForeignKey(db)
            migrateReviewSessionItemsTableWithForeignKey(db)
            migrateReviewHistoryTableWithForeignKey(db)
        }

        val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                reconcileAllTablesFully(db)
            }
        }

        val MIGRATION_2_1 = object : Migration(2, 1) {
            override fun migrate(db: SupportSQLiteDatabase) {
                // MIGRATION_2_1
            }
        }

        val MIGRATION_2_3 = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("DROP TABLE IF EXISTS `tags` ")
                db.execSQL("DROP TABLE IF EXISTS `concept_tags` ")
                db.execSQL("DROP TABLE IF EXISTS `import_review_items` ")
                reconcileAllTablesFully(db)
            }
        }

        val MIGRATION_3_4 = object : Migration(3, 4) {
            override fun migrate(db: SupportSQLiteDatabase) {
                reconcileAllTablesFully(db)
            }
        }

        val MIGRATION_4_5 = object : Migration(4, 5) {
            override fun migrate(db: SupportSQLiteDatabase) {
                reconcileAllTablesFully(db)
            }
        }

        val MIGRATION_5_6 = object : Migration(5, 6) {
            override fun migrate(db: SupportSQLiteDatabase) {
                reconcileAllTablesFully(db)
            }
        }

        val MIGRATION_6_7 = object : Migration(6, 7) {
            override fun migrate(db: SupportSQLiteDatabase) {
                reconcileAllTablesFully(db)
            }
        }

        val MIGRATION_6_8 = object : Migration(6, 8) {
            override fun migrate(db: SupportSQLiteDatabase) {
                reconcileAllTablesFully(db)
            }
        }

        val MIGRATION_7_8 = object : Migration(7, 8) {
            override fun migrate(db: SupportSQLiteDatabase) {
                reconcileAllTablesFully(db)
            }
        }

        val MIGRATION_8_9 = object : Migration(8, 9) {
            override fun migrate(db: SupportSQLiteDatabase) {
                reconcileAllTablesFully(db)
            }
        }

        val MIGRATION_8_10 = object : Migration(8, 10) {
            override fun migrate(db: SupportSQLiteDatabase) {
                reconcileAllTablesFully(db)
            }
        }

        val MIGRATION_9_10 = object : Migration(9, 10) {
            override fun migrate(db: SupportSQLiteDatabase) {
                reconcileAllTablesFully(db)
            }
        }

        val MIGRATION_8_11 = object : Migration(8, 11) {
            override fun migrate(db: SupportSQLiteDatabase) {
                reconcileAllTablesFully(db)
            }
        }

        val MIGRATION_9_11 = object : Migration(9, 11) {
            override fun migrate(db: SupportSQLiteDatabase) {
                reconcileAllTablesFully(db)
            }
        }

        val MIGRATION_10_11 = object : Migration(10, 11) {
            override fun migrate(db: SupportSQLiteDatabase) {
                reconcileAllTablesFully(db)
            }
        }

        /**
         * مهاجرت کاملاً غیرمخرب از نسخه ۱۱ به ۱۲:
         * صرفاً دو جدول کمکی همگام‌سازی ابری (`sync_outbox` و `sync_metadata`) را اضافه می‌کند
         * و کوچک‌ترین تغییری در جداول واژگان، پیشرفت یادگیری، تاریخچه مرور و تنظیمات کاربر ایجاد نمی‌کند.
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

        val MIGRATION_17_18 = object : Migration(17, 18) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `user_card_state` (
                        `id` TEXT NOT NULL,
                        `conceptId` TEXT NOT NULL,
                        `direction` TEXT NOT NULL,
                        `targetLanguage` TEXT NOT NULL,
                        `stage` TEXT NOT NULL,
                        `nextReviewDay` TEXT,
                        `lastReviewedDay` TEXT,
                        `sm2Repetitions` INTEGER NOT NULL,
                        `sm2EasinessFactor` REAL NOT NULL,
                        `sm2IntervalDays` INTEGER NOT NULL,
                        `fsrsStability` REAL NOT NULL,
                        `fsrsDifficulty` REAL NOT NULL,
                        `fsrsReps` INTEGER NOT NULL,
                        `fsrsLapses` INTEGER NOT NULL,
                        `fsrsState` INTEGER NOT NULL,
                        `difficulty` TEXT NOT NULL,
                        `difficultyConsecutiveCorrect` INTEGER NOT NULL,
                        `difficultyConsecutiveWrong` INTEGER NOT NULL,
                        `hasReachedVeryHard` INTEGER NOT NULL,
                        `totalReviews` INTEGER NOT NULL,
                        `totalCorrect` INTEGER NOT NULL,
                        `lapses` INTEGER NOT NULL,
                        `lastAttemptAt` INTEGER NOT NULL,
                        `lastDeviceId` TEXT NOT NULL,
                        `rev` INTEGER NOT NULL,
                        `clientUpdatedAt` INTEGER NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        `deletedAt` INTEGER,
                        PRIMARY KEY(`id`),
                        FOREIGN KEY(`conceptId`) REFERENCES `concepts`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    "CREATE UNIQUE INDEX IF NOT EXISTS `index_user_card_state_conceptId_direction` ON `user_card_state` (`conceptId`, `direction`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_user_card_state_direction_deletedAt_stage_nextReviewDay` ON `user_card_state` (`direction`, `deletedAt`, `stage`, `nextReviewDay`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_user_card_state_rev` ON `user_card_state` (`rev`)"
                )

                // Lazy backfill: copy ONLY practiced or non-default cards; untouched cards stay absent.
                db.execSQL(
                    """
                    INSERT OR IGNORE INTO `user_card_state` (
                        `id`, `conceptId`, `direction`, `targetLanguage`,
                        `stage`, `nextReviewDay`, `lastReviewedDay`,
                        `sm2Repetitions`, `sm2EasinessFactor`, `sm2IntervalDays`,
                        `fsrsStability`, `fsrsDifficulty`, `fsrsReps`, `fsrsLapses`, `fsrsState`,
                        `difficulty`, `difficultyConsecutiveCorrect`, `difficultyConsecutiveWrong`, `hasReachedVeryHard`,
                        `totalReviews`, `totalCorrect`, `lapses`, `lastAttemptAt`, `lastDeviceId`,
                        `rev`, `clientUpdatedAt`, `createdAt`, `updatedAt`, `deletedAt`
                    )
                    SELECT
                        ls.`id`,
                        ls.`conceptId`,
                        ls.`direction`,
                        CASE WHEN ls.`direction` = 'REVERSE' THEN 'es' ELSE 'fa' END,
                        ls.`stage`,
                        ls.`nextReviewDay`,
                        ls.`lastReviewedDay`,
                        ls.`sm2Repetitions`,
                        ls.`sm2EasinessFactor`,
                        ls.`sm2IntervalDays`,
                        ls.`fsrsStability`,
                        ls.`fsrsDifficulty`,
                        ls.`fsrsReps`,
                        ls.`fsrsLapses`,
                        ls.`fsrsState`,
                        COALESCE(ds.`current`, 'EASY'),
                        COALESCE(ds.`consecutiveCorrect`, 0),
                        COALESCE(ds.`consecutiveWrong`, 0),
                        COALESCE(ds.`hasReachedVeryHard`, 0),
                        0,
                        0,
                        ls.`fsrsLapses`,
                        0,
                        '',
                        1,
                        MAX(ls.`updatedAt`, COALESCE(ds.`updatedAt`, 0)),
                        ls.`createdAt`,
                        MAX(ls.`updatedAt`, COALESCE(ds.`updatedAt`, 0)),
                        NULL
                    FROM `learning_states` ls
                    LEFT JOIN `difficulty_states` ds
                        ON ds.`conceptId` = ls.`conceptId` AND ds.`direction` = ls.`direction`
                    WHERE ls.`lastReviewedDay` IS NOT NULL
                       OR ls.`stage` != 'DAILY'
                       OR ls.`sm2Repetitions` > 0
                       OR ls.`fsrsReps` > 0
                       OR COALESCE(ds.`hasReachedVeryHard`, 0) = 1
                       OR COALESCE(ds.`consecutiveCorrect`, 0) > 0
                       OR COALESCE(ds.`consecutiveWrong`, 0) > 0
                       OR COALESCE(ds.`current`, 'EASY') != 'EASY'
                    """.trimIndent()
                )
            }
        }

        fun getInstance(context: Context): YadinDatabase {
            return INSTANCE ?: synchronized(this) {
                val instance = Room.databaseBuilder(
                    context.applicationContext,
                    YadinDatabase::class.java,
                    "yadin_database.db"
                )
                    .addMigrations(
                        MIGRATION_1_2,
                        MIGRATION_2_1,
                        MIGRATION_2_3,
                        MIGRATION_3_4,
                        MIGRATION_4_5,
                        MIGRATION_5_6,
                        MIGRATION_6_7,
                        MIGRATION_6_8,
                        MIGRATION_7_8,
                        MIGRATION_8_9,
                        MIGRATION_8_10,
                        MIGRATION_9_10,
                        MIGRATION_8_11,
                        MIGRATION_9_11,
                        MIGRATION_10_11,
                        MIGRATION_11_12,
                        MIGRATION_12_13,
                        MIGRATION_13_14,
                        MIGRATION_14_15,
                        MIGRATION_15_16,
                        MIGRATION_16_17,
                        MIGRATION_17_18
                    )
                    .fallbackToDestructiveMigration()
                    .fallbackToDestructiveMigrationOnDowngrade()
                    .build()
                INSTANCE = instance
                instance
            }
        }
    }
}
