package com.manidigit.yadin.data.local.database.migrations

import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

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
