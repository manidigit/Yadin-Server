package com.manidigit.yadin.data.local.database

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.TypeConverters
import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.ConceptRelationDao
import com.manidigit.yadin.data.local.dao.FocusConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.dao.SettingsDao
import com.manidigit.yadin.data.local.dao.SyncDao
import com.manidigit.yadin.data.local.dao.TranslationDao
import com.manidigit.yadin.data.local.dao.CatalogIdAliasDao
import com.manidigit.yadin.data.local.dao.UserCardStateDao
import com.manidigit.yadin.data.local.database.migrations.YadinDatabaseMigrations
import com.manidigit.yadin.data.local.entity.AchievementEntity
import com.manidigit.yadin.data.local.entity.CatalogIdAliasEntity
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

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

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
        UserCardStateEntity::class,
        CatalogIdAliasEntity::class
    ],
    version = 20,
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
    abstract fun catalogIdAliasDao(): CatalogIdAliasDao

    /**
     * تخلیه فایل WAL با `PRAGMA wal_checkpoint(TRUNCATE)` و در صورت نیاز `VACUUM`
     * پس از پاک‌سازی یا بازیابی حجیم (همیشه بیرون از تراکنش فعال اجرا می‌شود).
     */
    suspend fun compactStorage(runVacuum: Boolean = false) = withContext(Dispatchers.IO) {
        try {
            if (inTransaction()) return@withContext
            val db = openHelper.writableDatabase
            if (db.inTransaction()) return@withContext
            db.query("PRAGMA wal_checkpoint(TRUNCATE)").use { cursor ->
                cursor.moveToFirst()
            }
            if (runVacuum && !db.inTransaction()) {
                db.execSQL("VACUUM")
            }
        } catch (_: Exception) {
            // در محیط‌های تست یا زمان قفل‌بودن موقت نباید جریان اصلی برنامه متوقف شود
        }
    }

    companion object {
        @Volatile
        private var INSTANCE: YadinDatabase? = null

        val MIGRATION_1_2 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_1_2
        val MIGRATION_2_1 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_2_1
        val MIGRATION_2_3 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_2_3
        val MIGRATION_3_4 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_3_4
        val MIGRATION_4_5 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_4_5
        val MIGRATION_5_6 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_5_6
        val MIGRATION_6_7 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_6_7
        val MIGRATION_6_8 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_6_8
        val MIGRATION_7_8 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_7_8
        val MIGRATION_8_9 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_8_9
        val MIGRATION_8_10 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_8_10
        val MIGRATION_9_10 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_9_10
        val MIGRATION_8_11 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_8_11
        val MIGRATION_9_11 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_9_11
        val MIGRATION_10_11 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_10_11
        val MIGRATION_11_12 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_11_12
        val MIGRATION_12_13 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_12_13
        val MIGRATION_13_14 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_13_14
        val MIGRATION_14_15 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_14_15
        val MIGRATION_15_16 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_15_16
        val MIGRATION_16_17 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_16_17
        val MIGRATION_17_18 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_17_18
        val MIGRATION_18_19 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_18_19
        val MIGRATION_19_20 = com.manidigit.yadin.data.local.database.migrations.MIGRATION_19_20

        fun getInstance(context: Context): YadinDatabase {
            return INSTANCE ?: synchronized(this) {
                val instance = Room.databaseBuilder(
                    context.applicationContext,
                    YadinDatabase::class.java,
                    "yadin_database.db"
                )
                    .addMigrations(*YadinDatabaseMigrations.ALL_MIGRATIONS)
                    .build()
                INSTANCE = instance
                instance
            }
        }
    }
}
