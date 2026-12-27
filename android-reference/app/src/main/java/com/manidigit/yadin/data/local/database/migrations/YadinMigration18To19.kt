package com.manidigit.yadin.data.local.database.migrations

import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

/**
 * مهاجرت ایمن و غیرمخرب Room از نسخه ۱۸ به ۱۹:
 * افزودن ستون `userId` و اندیس‌های ترکیبی به `sync_outbox` برای ایزوله‌سازی صف ارسال بین حساب‌های کاربری.
 */
val MIGRATION_18_19 = object : Migration(18, 19) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE `sync_outbox` ADD COLUMN `userId` TEXT NOT NULL DEFAULT ''")
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_sync_outbox_userId_id` ON `sync_outbox` (`userId`, `id`)"
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS `index_sync_outbox_userId_entityType_entityId` ON `sync_outbox` (`userId`, `entityType`, `entityId`)"
        )
        db.execSQL(
            """
            UPDATE `sync_outbox`
            SET `userId` = COALESCE(
                (SELECT `value` FROM `sync_metadata` WHERE `key` = 'cloud_outbox_owner_user_id' LIMIT 1),
                ''
            )
            WHERE `userId` = ''
            """.trimIndent()
        )
    }
}
