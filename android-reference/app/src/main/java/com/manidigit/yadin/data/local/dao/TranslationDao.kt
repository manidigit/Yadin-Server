package com.manidigit.yadin.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.domain.model.GrammarRole
import kotlinx.coroutines.flow.Flow

data class LinkedTranslationText(
    val translationId: String,
    val linkedConceptId: String,
    val linkedText: String,
    val orderIndex: Int,
    val note: String?,
    val example: String?,
    val source: String,
    val scope: String
)

data class LinkedTranslationTextWithPrompt(
    val promptId: String,
    val translationId: String,
    val linkedConceptId: String,
    val linkedText: String,
    val orderIndex: Int,
    val note: String?,
    val example: String?,
    val source: String,
    val scope: String
)

@Dao
interface TranslationDao {

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertTranslation(translation: TranslationEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertTranslations(translations: List<TranslationEntity>)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertTranslationsIgnore(translations: List<TranslationEntity>)

    @Query("SELECT * FROM translations WHERE scope = :scope AND esId = :esId AND faId = :faId LIMIT 1")
    suspend fun findByEndpoints(scope: String, esId: String, faId: String): TranslationEntity?

    @Query("SELECT * FROM translations WHERE esId = :esId")
    suspend fun getAllLinksForEs(esId: String): List<TranslationEntity>

    @Query(
        """
        SELECT
            t.id AS translationId,
            fc.id AS linkedConceptId,
            COALESCE(fc.fullText, '') AS linkedText,
            t.esOrder AS orderIndex,
            t.note AS note,
            t.example AS example,
            t.source AS source,
            t.scope AS scope
        FROM translations t
        INNER JOIN concepts fc ON fc.id = t.faId
        WHERE t.esId = :esId
          AND t.deletedAt IS NULL
          AND fc.languageCode = 'fa'
          AND fc.active = 1
        ORDER BY t.esOrder ASC, t.id ASC
        """
    )
    suspend fun getActiveFaForEs(esId: String): List<LinkedTranslationText>

    @Query(
        """
        SELECT
            t.id AS translationId,
            ec.id AS linkedConceptId,
            COALESCE(ec.fullText, '') AS linkedText,
            t.faOrder AS orderIndex,
            t.note AS note,
            t.example AS example,
            t.source AS source,
            t.scope AS scope
        FROM translations t
        INNER JOIN concepts ec ON ec.id = t.esId
        WHERE t.faId = :faId
          AND t.deletedAt IS NULL
          AND ec.languageCode = 'es'
          AND ec.active = 1
        ORDER BY t.faOrder ASC, t.id ASC
        """
    )
    suspend fun getActiveEsForFa(faId: String): List<LinkedTranslationText>

    @Query(
        """
        SELECT
            t.esId AS promptId,
            t.id AS translationId,
            fc.id AS linkedConceptId,
            COALESCE(fc.fullText, '') AS linkedText,
            t.esOrder AS orderIndex,
            t.note AS note,
            t.example AS example,
            t.source AS source,
            t.scope AS scope
        FROM translations t
        INNER JOIN concepts fc ON fc.id = t.faId
        WHERE t.esId IN (:esIds)
          AND t.deletedAt IS NULL
          AND fc.languageCode = 'fa'
          AND fc.active = 1
        ORDER BY t.esId ASC, t.esOrder ASC, t.id ASC
        """
    )
    suspend fun getActiveFaForEsBatch(esIds: List<String>): List<LinkedTranslationTextWithPrompt>

    @Query(
        """
        SELECT
            t.faId AS promptId,
            t.id AS translationId,
            ec.id AS linkedConceptId,
            COALESCE(ec.fullText, '') AS linkedText,
            t.faOrder AS orderIndex,
            t.note AS note,
            t.example AS example,
            t.source AS source,
            t.scope AS scope
        FROM translations t
        INNER JOIN concepts ec ON ec.id = t.esId
        WHERE t.faId IN (:faIds)
          AND t.deletedAt IS NULL
          AND ec.languageCode = 'es'
          AND ec.active = 1
        ORDER BY t.faId ASC, t.faOrder ASC, t.id ASC
        """
    )
    suspend fun getActiveEsForFaBatch(faIds: List<String>): List<LinkedTranslationTextWithPrompt>

    @Query(
        """
        SELECT COUNT(DISTINCT fc.id)
        FROM concepts fc
        INNER JOIN translations t ON t.faId = fc.id
        INNER JOIN concepts ec ON ec.id = t.esId
        WHERE fc.active = 1
          AND fc.languageCode = 'fa'
          AND t.deletedAt IS NULL
          AND ec.active = 1
          AND ec.languageCode = 'es'
        """
    )
    suspend fun getActiveFaPromptCount(): Int

    @Query(
        """
        SELECT COUNT(DISTINCT fc.id)
        FROM concepts fc
        INNER JOIN translations t ON t.faId = fc.id
        INNER JOIN concepts ec ON ec.id = t.esId
        WHERE fc.active = 1
          AND fc.languageCode = 'fa'
          AND t.deletedAt IS NULL
          AND ec.active = 1
          AND ec.languageCode = 'es'
        """
    )
    fun getActiveFaPromptCountFlow(): Flow<Int>

    @Query(
        """
        SELECT COUNT(*) FROM translations
        WHERE deletedAt IS NULL
        """
    )
    suspend fun getActiveTranslationCount(): Int

    @Query("SELECT * FROM translations WHERE deletedAt IS NULL ORDER BY faId ASC, faOrder ASC, id ASC")
    suspend fun getAllActiveTranslations(): List<TranslationEntity>

    @Query(
        """
        UPDATE translations
        SET deletedAt = :deletedAt, updatedAt = :deletedAt
        WHERE esId = :esId AND deletedAt IS NULL
        """
    )
    suspend fun softDeleteByEsId(esId: String, deletedAt: Long = System.currentTimeMillis())

    @Query(
        """
        UPDATE translations
        SET deletedAt = :deletedAt, updatedAt = :deletedAt
        WHERE esId IN (:esIds) AND deletedAt IS NULL
        """
    )
    suspend fun softDeleteByEsIds(esIds: List<String>, deletedAt: Long = System.currentTimeMillis())

    @Query(
        """
        UPDATE translations
        SET deletedAt = :deletedAt, updatedAt = :deletedAt
        WHERE scope = :scope AND esId = :esId AND deletedAt IS NULL AND faId NOT IN (:keepFaIds)
        """
    )
    suspend fun softDeleteRemovedForEs(
        scope: String,
        esId: String,
        keepFaIds: List<String>,
        deletedAt: Long = System.currentTimeMillis()
    )

    @Query("DELETE FROM translations WHERE esId IN (:conceptIds) OR faId IN (:conceptIds)")
    suspend fun deleteTranslationsForConcepts(conceptIds: List<String>)

    @Query("DELETE FROM translations")
    suspend fun clearAllTranslations()

    @Query(
        """
        SELECT * FROM concepts
        WHERE scope = :scope AND languageCode = 'fa' AND fullText = :fullText
        LIMIT 1
        """
    )
    suspend fun findFaConceptByExactText(scope: String, fullText: String): ConceptEntity?

    @Query("SELECT * FROM concepts WHERE scope = :scope AND languageCode = 'fa'")
    suspend fun getFaConceptsByScope(scope: String): List<ConceptEntity>

    @Query("SELECT COUNT(*) FROM catalog_migration_audit")
    suspend fun getMigrationAuditCount(): Int

    @Query(
        """
        UPDATE concepts
        SET priorityStage = :priorityStage,
            grammarRole = :grammarRole,
            isNegative = :isNegative,
            categoryId = :categoryId,
            updatedAt = :updatedAt
        WHERE id = :id
          AND scope = 'global'
          AND languageCode = 'fa'
        """
    )
    suspend fun updateGlobalFaMetadataById(
        id: String,
        priorityStage: Int?,
        grammarRole: GrammarRole?,
        isNegative: Boolean,
        categoryId: String?,
        updatedAt: Long = System.currentTimeMillis()
    ): Int

    @Query(
        """
        UPDATE concepts
        SET priorityStage = NULL,
            grammarRole = NULL,
            isNegative = 0,
            categoryId = NULL
        WHERE scope = 'global'
          AND languageCode = 'fa'
          AND (
              priorityStage IS NOT NULL
              OR grammarRole IS NOT NULL
              OR isNegative = 1
              OR categoryId IS NOT NULL
          )
        """
    )
    suspend fun clearCustomizedGlobalFaMetadata(): Int

    @Query(
        """
        UPDATE concepts
        SET priorityStage = :priorityStage,
            grammarRole = :grammarRole,
            isNegative = :isNegative,
            categoryId = :categoryId,
            updatedAt = :updatedAt
        WHERE scope = 'global'
          AND languageCode = 'fa'
          AND fullText = :fullText
        """
    )
    suspend fun updateGlobalFaMetadataByText(
        fullText: String,
        priorityStage: Int?,
        grammarRole: GrammarRole?,
        isNegative: Boolean,
        categoryId: String?,
        updatedAt: Long = System.currentTimeMillis()
    ): Int

    @Query(
        """
        SELECT id FROM concepts
        WHERE scope = 'global'
          AND languageCode = 'fa'
          AND fullText = :fullText
        LIMIT 1
        """
    )
    suspend fun findGlobalFaIdByExactText(fullText: String): String?

    @Query("SELECT * FROM translations WHERE faId = :faId")
    suspend fun getTranslationsByFaId(faId: String): List<TranslationEntity>

    @Query("SELECT * FROM translations WHERE faId IN (:faIds)")
    suspend fun getTranslationsByFaIds(faIds: List<String>): List<TranslationEntity>

    @Query("DELETE FROM translations WHERE id IN (:ids)")
    suspend fun deleteTranslationsByIds(ids: List<String>)
}
