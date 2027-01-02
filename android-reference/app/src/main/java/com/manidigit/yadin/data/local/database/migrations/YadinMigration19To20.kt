package com.manidigit.yadin.data.local.database.migrations

import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

/**
 * مهاجرت ایمن، تکرارپذیر (Idempotent) و غیرمخرب Room از نسخه ۱۹ به ۲۰ (فاز B معماری یکپارچه v2):
 *
 * ۱. افزودن `defaultDifficulty` و `note` به جدول `concepts` و ایندکس ترکیبی برای Lazy Filtering.
 * ۲. افزودن `promptLanguage` به `user_card_state` هم‌راستا با مهاجرت ۰۲۴ سرور.
 * ۳. ایجاد جدول `catalog_id_aliases` برای نگاشت پایدار `faId -> serverFaId`.
 * ۴. انتقال `defaultDifficulty` و یادداشت‌های اسپانیایی از `difficulty_states` و `contents` به `concepts`.
 * ۵. انتقال تنبل (Lazy) رکوردهای واقعاً تمرین‌شده یا دارای تغییر شخصی از `learning_states` و
 *    `difficulty_states` به `user_card_state` بدون بازنویسی رکوردهای جدیدتر و بدون ایجاد رکورد برای
 *    کلمات تمرین‌نشده.
 * ۶. هم‌ترازی شمارنده‌های `totalReviews`، `totalCorrect` و `lapses` از `review_history` صرفاً برای
 *    ردیف‌هایی که قبلاً `totalReviews = 0` داشته‌اند (جلوگیری از دوگانه‌شماری).
 *
 * توجه: در فاز B هیچ جدول قدیمی حذف (DROP) نمی‌شود و هیچ تاریخچه مروری پاک نمی‌شود.
 */
val MIGRATION_19_20 = object : Migration(19, 20) {
    override fun migrate(db: SupportSQLiteDatabase) {
        // 1. Extend concepts with canonical defaultDifficulty and note
        db.execSQL("ALTER TABLE `concepts` ADD COLUMN `defaultDifficulty` TEXT NOT NULL DEFAULT 'MEDIUM'")
        db.execSQL("ALTER TABLE `concepts` ADD COLUMN `note` TEXT")
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_concepts_languageCode_active_defaultDifficulty` " +
                "ON `concepts` (`languageCode`, `active`, `defaultDifficulty`)"
        )

        // 2. Extend user_card_state with promptLanguage (matches MariaDB migration 024)
        db.execSQL("ALTER TABLE `user_card_state` ADD COLUMN `promptLanguage` TEXT")

        // 3. Create stable legacyId -> canonicalId alias ledger
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS `catalog_id_aliases` (
                `legacyId` TEXT NOT NULL,
                `canonicalId` TEXT NOT NULL,
                `languageCode` TEXT NOT NULL,
                `reason` TEXT NOT NULL,
                `createdAt` INTEGER NOT NULL,
                PRIMARY KEY(`legacyId`)
            )
            """.trimIndent()
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_catalog_id_aliases_canonicalId` " +
                "ON `catalog_id_aliases` (`canonicalId`)"
        )

        // 4. Backfill concepts.defaultDifficulty from existing difficulty_states (before lazy cutover)
        db.execSQL(
            """
            UPDATE `concepts`
            SET `defaultDifficulty` = COALESCE(
                (
                    SELECT ds.`current`
                    FROM `difficulty_states` ds
                    WHERE ds.`conceptId` = `concepts`.`id`
                      AND (
                          (`concepts`.`languageCode` = 'es' AND ds.`direction` = 'NORMAL')
                          OR (`concepts`.`languageCode` = 'fa' AND ds.`direction` = 'REVERSE')
                      )
                    LIMIT 1
                ),
                `defaultDifficulty`
            )
            WHERE EXISTS (
                SELECT 1
                FROM `difficulty_states` ds
                WHERE ds.`conceptId` = `concepts`.`id`
                  AND (
                      (`concepts`.`languageCode` = 'es' AND ds.`direction` = 'NORMAL')
                      OR (`concepts`.`languageCode` = 'fa' AND ds.`direction` = 'REVERSE')
                  )
            )
            """.trimIndent()
        )

        // 5. Preserve unique Spanish concept notes from legacy contents into concepts.note
        db.execSQL(
            """
            UPDATE `concepts`
            SET `note` = (
                SELECT TRIM(ct.`note`)
                FROM `contents` ct
                WHERE ct.`conceptId` = `concepts`.`id`
                  AND LOWER(ct.`languageCode`) = 'es'
                  AND ct.`note` IS NOT NULL
                  AND TRIM(ct.`note`) <> ''
                ORDER BY ct.`translationIndex` ASC
                LIMIT 1
            )
            WHERE `languageCode` = 'es'
              AND (`note` IS NULL OR TRIM(`note`) = '')
              AND EXISTS (
                  SELECT 1
                  FROM `contents` ct
                  WHERE ct.`conceptId` = `concepts`.`id`
                    AND LOWER(ct.`languageCode`) = 'es'
                    AND ct.`note` IS NOT NULL
                    AND TRIM(ct.`note`) <> ''
              )
            """.trimIndent()
        )

        // 6. Lazy idempotent consolidation of REAL practiced or user-modified cards into user_card_state.
        //    Skips untouched default rows so clean/unpracticed cards never bloat user_card_state.
        db.execSQL(
            """
            INSERT OR IGNORE INTO `user_card_state` (
                `id`, `conceptId`, `direction`, `targetLanguage`, `promptLanguage`,
                `stage`, `nextReviewDay`, `lastReviewedDay`,
                `sm2Repetitions`, `sm2EasinessFactor`, `sm2IntervalDays`,
                `fsrsStability`, `fsrsDifficulty`, `fsrsReps`, `fsrsLapses`, `fsrsState`,
                `difficulty`, `difficultyConsecutiveCorrect`, `difficultyConsecutiveWrong`, `hasReachedVeryHard`,
                `totalReviews`, `totalCorrect`, `lapses`,
                `lastAttemptAt`, `lastDeviceId`, `rev`, `clientUpdatedAt`, `createdAt`, `updatedAt`, `deletedAt`
            )
            SELECT
                ls.`id`,
                ls.`conceptId`,
                ls.`direction`,
                CASE WHEN ls.`direction` = 'REVERSE' THEN 'es' ELSE 'fa' END,
                c.`languageCode`,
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
                COALESCE(ds.`current`, c.`defaultDifficulty`),
                COALESCE(ds.`consecutiveCorrect`, 0),
                COALESCE(ds.`consecutiveWrong`, 0),
                CASE
                    WHEN COALESCE(ds.`hasReachedVeryHard`, 0) = 1 OR COALESCE(ds.`current`, c.`defaultDifficulty`) = 'VERY_HARD' THEN 1
                    ELSE 0
                END,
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
            INNER JOIN `concepts` c ON c.`id` = ls.`conceptId`
            LEFT JOIN `difficulty_states` ds
                ON ds.`conceptId` = ls.`conceptId` AND ds.`direction` = ls.`direction`
            WHERE (
                ls.`lastReviewedDay` IS NOT NULL
                OR ls.`stage` <> 'DAILY'
                OR ls.`sm2Repetitions` > 0
                OR ls.`fsrsReps` > 0
                OR ls.`fsrsLapses` > 0
                OR COALESCE(ds.`consecutiveCorrect`, 0) > 0
                OR COALESCE(ds.`consecutiveWrong`, 0) > 0
                OR (ds.`current` IS NOT NULL AND ds.`current` <> c.`defaultDifficulty`)
                OR (COALESCE(ds.`hasReachedVeryHard`, 0) = 1 AND c.`defaultDifficulty` <> 'VERY_HARD')
            )
            """.trimIndent()
        )

        // 7. Capture rare modified difficulty_states that have no matching learning_states row
        db.execSQL(
            """
            INSERT OR IGNORE INTO `user_card_state` (
                `id`, `conceptId`, `direction`, `targetLanguage`, `promptLanguage`,
                `stage`, `nextReviewDay`, `lastReviewedDay`,
                `sm2Repetitions`, `sm2EasinessFactor`, `sm2IntervalDays`,
                `fsrsStability`, `fsrsDifficulty`, `fsrsReps`, `fsrsLapses`, `fsrsState`,
                `difficulty`, `difficultyConsecutiveCorrect`, `difficultyConsecutiveWrong`, `hasReachedVeryHard`,
                `totalReviews`, `totalCorrect`, `lapses`,
                `lastAttemptAt`, `lastDeviceId`, `rev`, `clientUpdatedAt`, `createdAt`, `updatedAt`, `deletedAt`
            )
            SELECT
                ds.`id`,
                ds.`conceptId`,
                ds.`direction`,
                CASE WHEN ds.`direction` = 'REVERSE' THEN 'es' ELSE 'fa' END,
                c.`languageCode`,
                'DAILY',
                NULL,
                NULL,
                0, 2.5, 0,
                0.0, 5.0, 0, 0, 0,
                ds.`current`,
                ds.`consecutiveCorrect`,
                ds.`consecutiveWrong`,
                ds.`hasReachedVeryHard`,
                0, 0, 0,
                0, '', 1, ds.`updatedAt`, ds.`updatedAt`, ds.`updatedAt`, NULL
            FROM `difficulty_states` ds
            INNER JOIN `concepts` c ON c.`id` = ds.`conceptId`
            WHERE (
                ds.`consecutiveCorrect` > 0
                OR ds.`consecutiveWrong` > 0
                OR ds.`current` <> c.`defaultDifficulty`
                OR (ds.`hasReachedVeryHard` = 1 AND c.`defaultDifficulty` <> 'VERY_HARD')
            )
            """.trimIndent()
        )

        // 8. Backfill promptLanguage for pre-existing user_card_state rows
        db.execSQL(
            """
            UPDATE `user_card_state`
            SET `promptLanguage` = (
                SELECT c.`languageCode` FROM `concepts` c WHERE c.`id` = `user_card_state`.`conceptId` LIMIT 1
            )
            WHERE `promptLanguage` IS NULL
            """.trimIndent()
        )

        // 9. Reconcile totalReviews / totalCorrect / lapses from review_history where totalReviews is still 0
        db.execSQL(
            """
            UPDATE `user_card_state`
            SET
                `totalReviews` = COALESCE((
                    SELECT COUNT(*) FROM `review_history` h
                    WHERE h.`conceptId` = `user_card_state`.`conceptId`
                      AND h.`direction` = `user_card_state`.`direction`
                ), 0),
                `totalCorrect` = COALESCE((
                    SELECT SUM(CASE WHEN h.`isCorrect` = 1 THEN 1 ELSE 0 END) FROM `review_history` h
                    WHERE h.`conceptId` = `user_card_state`.`conceptId`
                      AND h.`direction` = `user_card_state`.`direction`
                ), 0),
                `lapses` = MAX(
                    `lapses`,
                    COALESCE((
                        SELECT SUM(CASE WHEN h.`isCorrect` = 0 THEN 1 ELSE 0 END) FROM `review_history` h
                        WHERE h.`conceptId` = `user_card_state`.`conceptId`
                          AND h.`direction` = `user_card_state`.`direction`
                    ), 0)
                )
            WHERE `totalReviews` = 0
              AND EXISTS (
                  SELECT 1 FROM `review_history` h
                  WHERE h.`conceptId` = `user_card_state`.`conceptId`
                    AND h.`direction` = `user_card_state`.`direction`
              )
            """.trimIndent()
        )
    }
}
