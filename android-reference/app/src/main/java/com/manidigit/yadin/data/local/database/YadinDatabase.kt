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
import com.manidigit.yadin.data.local.entity.AchievementEntity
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
import com.manidigit.yadin.domain.algorithm.PriorityPilot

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
        FocusConceptEntity::class
    ],
    version = 16,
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
                        MIGRATION_15_16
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
