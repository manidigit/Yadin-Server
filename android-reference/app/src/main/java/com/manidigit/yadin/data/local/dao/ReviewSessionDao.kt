package com.manidigit.yadin.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.SessionItemState
import kotlinx.coroutines.flow.Flow

data class DayCountRaw(
    val reviewedDay: String,
    val totalCount: Int,
    val correctCount: Int
)

data class ReviewTimestampRaw(
    val reviewedAt: Long,
    val isCorrect: Boolean
)

@Dao
interface ReviewSessionDao {

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSession(session: ReviewSessionEntity)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertSessionIgnore(session: ReviewSessionEntity): Long

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertSessionsIgnore(sessions: List<ReviewSessionEntity>): List<Long>

    @Update
    suspend fun updateSession(session: ReviewSessionEntity)

    @Update
    suspend fun updateSessions(sessions: List<ReviewSessionEntity>)

    /**
     * درج یا به‌روزرسانی ایمن نشست مرور بدون استفاده از INSERT OR REPLACE
     * تا هرگز کلید خارجی ON DELETE CASCADE روی review_history و review_session_items فعال نشود.
     */
    suspend fun upsertSessionSafe(session: ReviewSessionEntity) {
        if (insertSessionIgnore(session) == -1L) {
            updateSession(session)
        }
    }

    suspend fun upsertSessionsSafe(sessions: List<ReviewSessionEntity>) {
        if (sessions.isEmpty()) return
        val results = insertSessionsIgnore(sessions)
        val toUpdate = sessions.filterIndexed { index, _ -> results.getOrNull(index) == -1L }
        if (toUpdate.isNotEmpty()) {
            updateSessions(toUpdate)
        }
    }

    @Query("SELECT * FROM review_sessions WHERE id = :id LIMIT 1")
    suspend fun getSessionById(id: String): ReviewSessionEntity?

    @Query("SELECT * FROM review_sessions WHERE status = 'ACTIVE' ORDER BY startedAt DESC LIMIT 1")
    suspend fun getActiveSession(): ReviewSessionEntity?

    @Query("SELECT * FROM review_sessions WHERE status = 'ACTIVE'")
    suspend fun getActiveSessions(): List<ReviewSessionEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSessionItems(items: List<ReviewSessionItemEntity>)

    @Query("SELECT * FROM review_session_items WHERE sessionId = :sessionId ORDER BY position ASC")
    suspend fun getItemsForSession(sessionId: String): List<ReviewSessionItemEntity>

    @Query("UPDATE review_session_items SET state = :state WHERE id = :itemId")
    suspend fun updateItemState(itemId: String, state: SessionItemState)

    @Query("UPDATE review_session_items SET state = :state WHERE id IN (:itemIds)")
    suspend fun updateItemsState(itemIds: List<String>, state: SessionItemState)

    @Query("UPDATE review_session_items SET state = :newState WHERE sessionId = :sessionId AND state = :currentState")
    suspend fun updateSessionItemsStateWhere(
        sessionId: String,
        currentState: SessionItemState,
        newState: SessionItemState
    )

    @Query("DELETE FROM review_session_items WHERE id = :itemId")
    suspend fun deleteSessionItemById(itemId: String)

    @Query("DELETE FROM review_session_items WHERE id IN (:itemIds)")
    suspend fun deleteSessionItemsByIds(itemIds: List<String>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertHistoryItem(item: ReviewHistoryEntity)

    @Query("SELECT * FROM review_history WHERE id = :id LIMIT 1")
    suspend fun getHistoryById(id: String): ReviewHistoryEntity?

    @Query("SELECT * FROM review_history WHERE sessionId = :sessionId ORDER BY reviewedAt ASC")
    suspend fun getHistoryForSession(sessionId: String): List<ReviewHistoryEntity>

    @Query("SELECT * FROM review_history WHERE reviewAttemptId = :attemptId LIMIT 1")
    suspend fun getHistoryByAttemptId(attemptId: String): ReviewHistoryEntity?

    @Query("SELECT * FROM review_session_items WHERE sessionId = :sessionId AND conceptId = :conceptId LIMIT 1")
    suspend fun getItemForSessionAndConcept(sessionId: String, conceptId: String): ReviewSessionItemEntity?

    @Query("UPDATE review_history SET conceptId = :newConceptId WHERE conceptId IN (:oldConceptIds)")
    suspend fun repointReviewHistory(oldConceptIds: List<String>, newConceptId: String)

    @Query("UPDATE review_session_items SET conceptId = :newConceptId WHERE conceptId IN (:oldConceptIds)")
    suspend fun repointReviewSessionItems(oldConceptIds: List<String>, newConceptId: String)

    @Query("""
        SELECT COUNT(DISTINCT COALESCE(NULLIF(rh.reviewAttemptId, ''), rh.id))
        FROM review_history rh
        WHERE rh.reviewedDay = :dayString
    """)
    fun getReviewCountForDayFlow(dayString: String): Flow<Int>

    @Query("""
        SELECT COUNT(DISTINCT COALESCE(NULLIF(rh.reviewAttemptId, ''), rh.id))
        FROM review_history rh
        WHERE rh.reviewedDay = :dayString AND rh.direction = :direction
    """)
    fun getReviewCountForDayFlow(dayString: String, direction: CardDirection): Flow<Int>

    @Query("""
        SELECT COUNT(DISTINCT COALESCE(NULLIF(rh.reviewAttemptId, ''), rh.id))
        FROM review_history rh
        WHERE rh.reviewedDay = :dayString
    """)
    suspend fun getReviewCountForDay(dayString: String): Int

    @Query("""
        SELECT COUNT(DISTINCT COALESCE(NULLIF(rh.reviewAttemptId, ''), rh.id))
        FROM review_history rh
    """)
    fun getTotalReviewsCountFlow(): Flow<Int>

    @Query("""
        SELECT COUNT(DISTINCT COALESCE(NULLIF(rh.reviewAttemptId, ''), rh.id))
        FROM review_history rh
        WHERE rh.direction = :direction
    """)
    fun getTotalReviewsCountFlow(direction: CardDirection): Flow<Int>

    @Query("""
        SELECT COUNT(DISTINCT COALESCE(NULLIF(rh.reviewAttemptId, ''), rh.id))
        FROM review_history rh
        WHERE rh.isCorrect = 1
    """)
    fun getTotalCorrectReviewsCountFlow(): Flow<Int>

    @Query("""
        SELECT COUNT(DISTINCT COALESCE(NULLIF(rh.reviewAttemptId, ''), rh.id))
        FROM review_history rh
        WHERE rh.isCorrect = 1 AND rh.direction = :direction
    """)
    fun getTotalCorrectReviewsCountFlow(direction: CardDirection): Flow<Int>

    @Query("""
        SELECT DISTINCT rh.reviewedDay FROM review_history rh
        WHERE rh.reviewedDay IS NOT NULL AND rh.reviewedDay != ''
        ORDER BY rh.reviewedDay DESC
    """)
    suspend fun getDistinctReviewedDays(): List<String>

    @Query("""
        SELECT DISTINCT rh.reviewedDay FROM review_history rh
        WHERE rh.reviewedDay IS NOT NULL AND rh.reviewedDay != '' AND rh.direction = :direction
        ORDER BY rh.reviewedDay DESC
    """)
    suspend fun getDistinctReviewedDays(direction: CardDirection): List<String>

    @Query("""
        SELECT
            sub.reviewedDay AS reviewedDay,
            COUNT(*) AS totalCount,
            SUM(sub.isCorrect) AS correctCount
        FROM (
            SELECT
                rh.reviewedDay AS reviewedDay,
                COALESCE(NULLIF(rh.reviewAttemptId, ''), rh.id) AS attemptKey,
                MAX(CASE WHEN rh.isCorrect = 1 THEN 1 ELSE 0 END) AS isCorrect
            FROM review_history rh
            WHERE rh.reviewedDay IS NOT NULL AND rh.reviewedDay != ''
            GROUP BY rh.reviewedDay, attemptKey
        ) sub
        GROUP BY sub.reviewedDay
        ORDER BY sub.reviewedDay DESC
        LIMIT :limit
    """)
    suspend fun getRecentDailyStats(limit: Int = 90): List<DayCountRaw>

    @Query("""
        SELECT
            sub.reviewedDay AS reviewedDay,
            COUNT(*) AS totalCount,
            SUM(sub.isCorrect) AS correctCount
        FROM (
            SELECT
                rh.reviewedDay AS reviewedDay,
                COALESCE(NULLIF(rh.reviewAttemptId, ''), rh.id) AS attemptKey,
                MAX(CASE WHEN rh.isCorrect = 1 THEN 1 ELSE 0 END) AS isCorrect
            FROM review_history rh
            WHERE rh.reviewedDay IS NOT NULL AND rh.reviewedDay != '' AND rh.direction = :direction
            GROUP BY rh.reviewedDay, attemptKey
        ) sub
        GROUP BY sub.reviewedDay
        ORDER BY sub.reviewedDay DESC
        LIMIT :limit
    """)
    suspend fun getRecentDailyStats(limit: Int = 90, direction: CardDirection): List<DayCountRaw>

    @Query("""
        SELECT
            sub.reviewedDay AS reviewedDay,
            COUNT(*) AS totalCount,
            SUM(sub.isCorrect) AS correctCount
        FROM (
            SELECT
                rh.reviewedDay AS reviewedDay,
                COALESCE(NULLIF(rh.reviewAttemptId, ''), rh.id) AS attemptKey,
                MAX(CASE WHEN rh.isCorrect = 1 THEN 1 ELSE 0 END) AS isCorrect
            FROM review_history rh
            WHERE rh.reviewedDay IS NOT NULL AND rh.reviewedDay != ''
            GROUP BY rh.reviewedDay, attemptKey
        ) sub
        GROUP BY sub.reviewedDay
        ORDER BY sub.reviewedDay DESC
        LIMIT :limit
    """)
    fun getRecentDailyStatsFlow(limit: Int = 90): Flow<List<DayCountRaw>>

    @Query("""
        SELECT
            sub.reviewedDay AS reviewedDay,
            COUNT(*) AS totalCount,
            SUM(sub.isCorrect) AS correctCount
        FROM (
            SELECT
                rh.reviewedDay AS reviewedDay,
                COALESCE(NULLIF(rh.reviewAttemptId, ''), rh.id) AS attemptKey,
                MAX(CASE WHEN rh.isCorrect = 1 THEN 1 ELSE 0 END) AS isCorrect
            FROM review_history rh
            WHERE rh.reviewedDay IS NOT NULL AND rh.reviewedDay != '' AND rh.direction = :direction
            GROUP BY rh.reviewedDay, attemptKey
        ) sub
        GROUP BY sub.reviewedDay
        ORDER BY sub.reviewedDay DESC
        LIMIT :limit
    """)
    fun getRecentDailyStatsFlow(limit: Int = 90, direction: CardDirection): Flow<List<DayCountRaw>>

    @Query("SELECT * FROM review_history")
    suspend fun getAllHistory(): List<ReviewHistoryEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertHistoryItems(items: List<ReviewHistoryEntity>)

    @Query("SELECT * FROM review_sessions")
    suspend fun getAllSessions(): List<ReviewSessionEntity>

    @Query("SELECT * FROM review_session_items")
    suspend fun getAllSessionItems(): List<ReviewSessionItemEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSessions(sessions: List<ReviewSessionEntity>)

    @Query("DELETE FROM review_history")
    suspend fun clearHistory()

    @Query("DELETE FROM review_sessions")
    suspend fun clearSessions()

    @Query("DELETE FROM review_session_items")
    suspend fun clearSessionItems()

    @Query("DELETE FROM review_session_items WHERE conceptId IN (:conceptIds)")
    suspend fun deleteSessionItemsForConcepts(conceptIds: List<String>)

    @Query("DELETE FROM review_history WHERE conceptId IN (:conceptIds)")
    suspend fun deleteHistoryForConcepts(conceptIds: List<String>)

    @Query("UPDATE review_sessions SET status = 'ABANDONED', endedAt = :now WHERE status = 'ACTIVE'")
    suspend fun abandonAllActiveSessions(now: Long = System.currentTimeMillis())

    @Query("DELETE FROM review_session_items WHERE conceptId NOT IN (SELECT id FROM concepts)")
    suspend fun deleteOrphanSessionItems()

    @Query("DELETE FROM review_history WHERE conceptId NOT IN (SELECT id FROM concepts)")
    suspend fun deleteOrphanHistory()

    @Query("DELETE FROM review_sessions WHERE id NOT IN (SELECT DISTINCT sessionId FROM review_session_items)")
    suspend fun deleteEmptySessions()

    @Query("""
        SELECT
            MAX(rh.reviewedAt) AS reviewedAt,
            MAX(CASE WHEN rh.isCorrect = 1 THEN 1 ELSE 0 END) AS isCorrect
        FROM review_history rh
        GROUP BY COALESCE(NULLIF(rh.reviewAttemptId, ''), rh.id)
        ORDER BY reviewedAt DESC
        LIMIT :limit
    """)
    suspend fun getRecentReviewTimestamps(limit: Int = 2000): List<ReviewTimestampRaw>

    @Query("""
        SELECT
            MAX(rh.reviewedAt) AS reviewedAt,
            MAX(CASE WHEN rh.isCorrect = 1 THEN 1 ELSE 0 END) AS isCorrect
        FROM review_history rh
        WHERE rh.direction = :direction
        GROUP BY COALESCE(NULLIF(rh.reviewAttemptId, ''), rh.id)
        ORDER BY reviewedAt DESC
        LIMIT :limit
    """)
    suspend fun getRecentReviewTimestamps(limit: Int = 2000, direction: CardDirection): List<ReviewTimestampRaw>

    @Query("""
        SELECT
            MAX(rh.reviewedAt) AS reviewedAt,
            MAX(CASE WHEN rh.isCorrect = 1 THEN 1 ELSE 0 END) AS isCorrect
        FROM review_history rh
        GROUP BY COALESCE(NULLIF(rh.reviewAttemptId, ''), rh.id)
        ORDER BY reviewedAt DESC
        LIMIT :limit
    """)
    fun getRecentReviewTimestampsFlow(limit: Int = 2000): Flow<List<ReviewTimestampRaw>>

    @Query("""
        SELECT COUNT(*) FROM (
            SELECT rh.sessionId
            FROM review_history rh
            INNER JOIN review_sessions rs ON rh.sessionId = rs.id
            WHERE rh.mode = 'QUIZ'
              AND rh.sessionId IS NOT NULL AND rh.sessionId != ''
              AND rs.status = 'COMPLETED'
            GROUP BY rh.sessionId
            HAVING COUNT(*) >= :minQuestions
               AND COUNT(*) >= rs.totalItems
               AND SUM(CASE WHEN rh.isCorrect = 1 THEN 1 ELSE 0 END) = COUNT(*)
        )
    """)
    suspend fun getPerfectQuizSessionsCount(minQuestions: Int = 5): Int

    @Query("""
        SELECT COUNT(DISTINCT COALESCE(NULLIF(reviewAttemptId, ''), id))
        FROM review_history
        WHERE entitlementTier = 'BASIC'
          AND quotaDay = :quotaDay
    """)
    suspend fun countUniqueBasicReviewsForQuotaDay(quotaDay: String): Int

    @Query("""
        SELECT COUNT(DISTINCT COALESCE(NULLIF(reviewAttemptId, ''), id))
        FROM review_history
        WHERE entitlementTier = 'BASIC'
          AND quotaDay = :quotaDay
    """)
    fun countUniqueBasicReviewsForQuotaDayFlow(quotaDay: String): Flow<Int>

    @Query("""
        SELECT DISTINCT conceptId FROM review_history
        UNION
        SELECT DISTINCT conceptId FROM user_card_state
        WHERE deletedAt IS NULL
          AND (
              lastReviewedDay IS NOT NULL
              OR stage != 'DAILY'
              OR sm2Repetitions > 0
              OR fsrsReps > 0
              OR totalReviews > 0
          )
        UNION
        SELECT DISTINCT conceptId FROM learning_states
        WHERE lastReviewedDay IS NOT NULL
           OR stage != 'DAILY'
           OR sm2Repetitions > 0
           OR fsrsReps > 0
    """)
    suspend fun getPracticedConceptIds(): List<String>
}
