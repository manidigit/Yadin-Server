package com.manidigit.yadin.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.manidigit.yadin.data.local.entity.ConceptRelationEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface ConceptRelationDao {

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertRelation(relation: ConceptRelationEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertRelations(relations: List<ConceptRelationEntity>)

    @Query("SELECT * FROM concept_relations WHERE id = :id LIMIT 1")
    suspend fun getRelationById(id: String): ConceptRelationEntity?

    @Query("SELECT * FROM concept_relations WHERE sourceConceptId = :conceptId OR targetConceptId = :conceptId")
    suspend fun getRelationsInvolvingConcept(conceptId: String): List<ConceptRelationEntity>

    @Query("SELECT * FROM concept_relations WHERE sourceConceptId = :conceptId OR targetConceptId = :conceptId")
    fun getRelationsInvolvingConceptFlow(conceptId: String): Flow<List<ConceptRelationEntity>>

    @Query("SELECT * FROM concept_relations WHERE sourceConceptId IN (:conceptIds) OR targetConceptId IN (:conceptIds)")
    suspend fun getRelationsInvolvingConcepts(conceptIds: List<String>): List<ConceptRelationEntity>

    @Query("SELECT * FROM concept_relations")
    suspend fun getAllRelations(): List<ConceptRelationEntity>

    @Query("SELECT * FROM concept_relations WHERE source = 'USER'")
    suspend fun getUserRelations(): List<ConceptRelationEntity>

    @Query("DELETE FROM concept_relations WHERE id = :id")
    suspend fun deleteRelationById(id: String)

    @Query("DELETE FROM concept_relations WHERE source IN (:sources)")
    suspend fun deleteRelationsBySources(sources: List<String>)

    @Query("DELETE FROM concept_relations WHERE sourceConceptId IN (:conceptIds) OR targetConceptId IN (:conceptIds)")
    suspend fun deleteRelationsForConcepts(conceptIds: List<String>)

    @Query("DELETE FROM concept_relations WHERE source IN ('SEED', 'ADMIN') AND (sourceConceptId IN (:conceptIds) OR targetConceptId IN (:conceptIds))")
    suspend fun deleteGlobalRelationsForConcepts(conceptIds: List<String>)

    @Query("DELETE FROM concept_relations")
    suspend fun clearAllRelations()

    @Query(
        """
        UPDATE OR IGNORE concept_relations
        SET sourceConceptId = :targetId
        WHERE sourceConceptId IN (:dupIds) AND targetConceptId != :targetId
        """
    )
    suspend fun repointSourceConcept(dupIds: List<String>, targetId: String)

    @Query(
        """
        UPDATE OR IGNORE concept_relations
        SET targetConceptId = :targetId
        WHERE targetConceptId IN (:dupIds) AND sourceConceptId != :targetId
        """
    )
    suspend fun repointTargetConcept(dupIds: List<String>, targetId: String)
}
