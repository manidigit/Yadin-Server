package com.manidigit.yadin.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface FocusConceptDao {

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertFocusConcept(entity: FocusConceptEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertFocusConcepts(entities: List<FocusConceptEntity>)

    @Query("SELECT * FROM focus_concepts WHERE conceptId = :conceptId LIMIT 1")
    suspend fun getFocusConcept(conceptId: String): FocusConceptEntity?

    @Query("SELECT * FROM focus_concepts WHERE conceptId = :conceptId AND isFocused = 1 LIMIT 1")
    fun observeFocusConceptFlow(conceptId: String): Flow<FocusConceptEntity?>

    @Query(
        """
        SELECT fc.conceptId FROM focus_concepts fc
        INNER JOIN concepts c ON fc.conceptId = c.id
        WHERE fc.isFocused = 1 AND c.active = 1 AND c.languageCode = 'es'
        """
    )
    fun getFocusedConceptIdsFlow(): Flow<List<String>>

    @Query(
        """
        SELECT fc.conceptId FROM focus_concepts fc
        INNER JOIN concepts c ON fc.conceptId = c.id
        WHERE fc.isFocused = 1 AND c.active = 1 AND c.languageCode = 'es'
        """
    )
    suspend fun getFocusedConceptIds(): List<String>

    @Query(
        """
        SELECT COUNT(*) FROM focus_concepts fc
        INNER JOIN concepts c ON fc.conceptId = c.id
        WHERE fc.isFocused = 1 AND c.active = 1 AND c.languageCode = 'es'
        """
    )
    fun getFocusedCountFlow(): Flow<Int>

    @Query(
        """
        SELECT COUNT(*) FROM focus_concepts fc
        INNER JOIN concepts c ON fc.conceptId = c.id
        WHERE fc.isFocused = 1 AND c.active = 1 AND c.languageCode = 'es'
        """
    )
    suspend fun getFocusedCount(): Int

    @Query("SELECT * FROM focus_concepts")
    suspend fun getAllFocusConcepts(): List<FocusConceptEntity>

    @Query("DELETE FROM focus_concepts WHERE conceptId = :conceptId")
    suspend fun deleteFocusConcept(conceptId: String)

    @Query("DELETE FROM focus_concepts WHERE conceptId IN (:conceptIds)")
    suspend fun deleteFocusConceptsForConcepts(conceptIds: List<String>)

    @Query("DELETE FROM focus_concepts")
    suspend fun clearAllFocusConcepts()
}
