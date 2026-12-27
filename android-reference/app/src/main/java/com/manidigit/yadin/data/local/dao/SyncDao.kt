package com.manidigit.yadin.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import com.manidigit.yadin.data.local.entity.SyncMetadataEntity
import com.manidigit.yadin.data.local.entity.SyncOutboxEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface SyncDao {

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertOutboxItem(item: SyncOutboxEntity): Long

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertOutboxItems(items: List<SyncOutboxEntity>)

    @Query("DELETE FROM sync_outbox WHERE userId = :userId AND entityType = :entityType AND entityId = :entityId")
    suspend fun deletePendingByEntity(userId: String, entityType: String, entityId: String)

    @Transaction
    suspend fun replaceOutboxItemForEntity(entityType: String, entityId: String, item: SyncOutboxEntity) {
        deletePendingByEntity(item.userId, entityType, entityId)
        insertOutboxItem(item)
    }

    @Query("DELETE FROM sync_outbox WHERE userId = :userId AND id NOT IN (SELECT MAX(id) FROM sync_outbox WHERE userId = :userId GROUP BY entityType, entityId)")
    suspend fun deduplicateOutbox(userId: String)

    /**
     * پاک‌سازی فوری رکوردهای تمرین‌نشده بذر اولیه (Seed) که صرفاً به دلیل سختی پیش‌فرض MEDIUM/HARD/VERY_HARD
     * در نسخه قبلی وارد صف ارسال شده بودند اما کاربر هنوز هیچ مروری روی آن‌ها انجام نداده است.
     */
    @Query(
        """
        DELETE FROM sync_outbox
        WHERE userId = :userId AND ((
            entityType = 'difficulty_state'
            AND entityId IN (
                SELECT ds.id FROM difficulty_states ds
                LEFT JOIN learning_states ls ON ls.conceptId = ds.conceptId AND ls.direction = ds.direction
                WHERE ds.consecutiveCorrect = 0
                  AND ds.consecutiveWrong = 0
                  AND (
                      ls.id IS NULL OR (
                          ls.lastReviewedDay IS NULL
                          AND ls.stage = 'DAILY'
                          AND ls.sm2Repetitions = 0
                          AND ls.fsrsReps = 0
                          AND ls.fsrsLapses = 0
                      )
                  )
            )
        ) OR (
            entityType = 'learning_state'
            AND entityId IN (
                SELECT ls.id FROM learning_states ls
                WHERE ls.lastReviewedDay IS NULL
                  AND ls.stage = 'DAILY'
                  AND ls.sm2Repetitions = 0
                  AND ls.fsrsReps = 0
                  AND ls.fsrsLapses = 0
            )
        ))
        """
    )
    suspend fun pruneUntouchedSeedRows(userId: String): Int

    @Query(
        """
        SELECT * FROM sync_outbox
        WHERE userId = :userId AND entityType IN ('review_session', 'review_session_item', 'review_history')
        ORDER BY id ASC
        """
    )
    suspend fun getPendingReviewEntities(userId: String): List<SyncOutboxEntity>

    @Query(
        """
        SELECT * FROM sync_outbox
        WHERE userId = :userId
        ORDER BY CASE entityType
            WHEN 'personal_category' THEN 0
            WHEN 'personal_concept' THEN 1
            WHEN 'user_setting' THEN 2
            WHEN 'focus_concept' THEN 3
            WHEN 'personal_relation' THEN 4
            WHEN 'review_session' THEN 5
            WHEN 'review_session_item' THEN 6
            WHEN 'review_history' THEN 7
            WHEN 'learning_state' THEN 8
            WHEN 'difficulty_state' THEN 9
            WHEN 'achievement' THEN 10
            ELSE 99
        END ASC, id ASC
        LIMIT :limit
        """
    )
    suspend fun getPendingBatch(userId: String, limit: Int = 150): List<SyncOutboxEntity>

    @Query("SELECT COUNT(*) FROM sync_outbox WHERE userId = :userId")
    fun getPendingCountFlow(userId: String): Flow<Int>

    @Query("SELECT COUNT(*) FROM sync_outbox WHERE userId = :userId")
    suspend fun getPendingCount(userId: String): Int

    @Query("UPDATE sync_outbox SET userId = :userId WHERE userId = ''")
    suspend fun claimGuestOutboxItems(userId: String): Int

    @Query("DELETE FROM sync_outbox WHERE id IN (:ids)")
    suspend fun deleteByIds(ids: List<Long>)

    @Query("UPDATE sync_outbox SET retryCount = retryCount + 1, lastError = :error WHERE id = :id")
    suspend fun markRetry(id: Long, error: String)

    @Query("DELETE FROM sync_outbox WHERE userId = :userId")
    suspend fun clearOutboxForUser(userId: String): Int

    @Query("DELETE FROM sync_outbox WHERE userId != :activeUserId")
    suspend fun clearOutboxForOtherUsers(activeUserId: String): Int

    @Query("DELETE FROM sync_outbox")
    suspend fun clearOutbox()

    @Query("SELECT value FROM sync_metadata WHERE `key` = :key LIMIT 1")
    suspend fun getMeta(key: String): String?

    @Query("SELECT value FROM sync_metadata WHERE `key` = :key LIMIT 1")
    fun getMetaFlow(key: String): Flow<String?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun setMeta(meta: SyncMetadataEntity)

    @Query("DELETE FROM sync_metadata WHERE `key` = :key")
    suspend fun deleteMeta(key: String)
}
