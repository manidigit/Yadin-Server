package com.manidigit.yadin.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
import com.manidigit.yadin.domain.model.CardDirection
import kotlinx.coroutines.flow.Flow

@Dao
interface UserCardStateDao {

    @Query(
        """
        SELECT * FROM user_card_state
        WHERE conceptId = :conceptId AND direction = :direction AND deletedAt IS NULL
        LIMIT 1
        """
    )
    suspend fun getState(conceptId: String, direction: CardDirection): UserCardStateEntity?

    @Query("SELECT * FROM user_card_state WHERE deletedAt IS NULL")
    fun observeAllActiveStates(): Flow<List<UserCardStateEntity>>

    @Query("SELECT * FROM user_card_state WHERE deletedAt IS NULL")
    suspend fun getAllActiveStates(): List<UserCardStateEntity>

    @Query("SELECT * FROM user_card_state")
    suspend fun getAllStates(): List<UserCardStateEntity>

    @Query("SELECT COUNT(*) FROM user_card_state WHERE deletedAt IS NULL")
    suspend fun getActiveStateCount(): Int

    @Query(
        """
        SELECT COUNT(*) FROM user_card_state
        WHERE direction = :direction AND deletedAt IS NULL AND stage = 'LEARNED'
        """
    )
    suspend fun getLearnedCountByDirection(direction: CardDirection): Int

    @Query(
        """
        SELECT * FROM user_card_state
        WHERE conceptId IN (:conceptIds) AND direction = :direction AND deletedAt IS NULL
        """
    )
    suspend fun getStatesForConcepts(
        conceptIds: List<String>,
        direction: CardDirection
    ): List<UserCardStateEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(state: UserCardStateEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(states: List<UserCardStateEntity>)

    @Query("SELECT * FROM user_card_state WHERE direction = :direction AND deletedAt IS NULL")
    suspend fun getStatesByDirection(direction: CardDirection): List<UserCardStateEntity>

    @Query("DELETE FROM user_card_state WHERE id = :id")
    suspend fun deleteById(id: String)

    @Query("UPDATE user_card_state SET deletedAt = :deletedAt, updatedAt = :deletedAt, rev = rev + 1 WHERE conceptId = :conceptId")
    suspend fun softDeleteForConcept(conceptId: String, deletedAt: Long = System.currentTimeMillis())

    @Query("DELETE FROM user_card_state")
    suspend fun clearAll()
}
