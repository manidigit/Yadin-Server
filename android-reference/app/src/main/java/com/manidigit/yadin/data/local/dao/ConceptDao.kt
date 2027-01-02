package com.manidigit.yadin.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.domain.model.CardDirection
import kotlinx.coroutines.flow.Flow

data class ConceptWithContents(
    val id: String,
    val entryType: String,
    val categoryId: String?,
    val active: Boolean,
    val createdAt: Long,
    val updatedAt: Long,
    val sourceText: String?,
    val targetTranslations: String?
)

data class ConceptCategoryJoin(
    val conceptId: String,
    val id: String,
    val name: String,
    val sortOrder: Int,
    val isDefault: Boolean
)

data class CategoryMasteryRaw(
    val categoryId: String,
    val categoryName: String,
    val totalWords: Int,
    val learnedWords: Int
)

data class ActiveConceptCategoryMeta(
    val id: String,
    val categoryId: String?
)

data class ConceptScopeRaw(
    val id: String,
    val scope: String,
    val priorityStage: Int? = null
)

data class ConceptClassificationMeta(
    val id: String,
    val scope: String,
    val priorityStage: Int? = null,
    val entryType: String,
    val grammarRole: String?,
    val categoryName: String?,
    val spanishText: String?,
    val defaultDifficulty: String?
)

@Dao
interface ConceptDao {

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertConcept(concept: ConceptEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertConcepts(concepts: List<ConceptEntity>)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertConceptsIgnore(concepts: List<ConceptEntity>)

    @Update
    suspend fun updateConcept(concept: ConceptEntity)

    @Update
    suspend fun updateConcepts(concepts: List<ConceptEntity>)

    @Query("SELECT * FROM concepts WHERE id = :id LIMIT 1")
    suspend fun getConceptById(id: String): ConceptEntity?

    @Query("SELECT COUNT(*) FROM concepts WHERE active = 1 AND languageCode = 'es'")
    suspend fun getActiveConceptCount(): Int

    @Query("""
        SELECT COUNT(DISTINCT c.id) FROM concepts c
        WHERE c.active = 1
          AND c.languageCode = :promptLanguage
          AND (:requireEsLink = 0 OR EXISTS (
              SELECT 1 FROM translations t
              INNER JOIN concepts ec ON ec.id = t.esId
              WHERE t.faId = c.id
                AND t.deletedAt IS NULL
                AND ec.active = 1
                AND ec.languageCode = 'es'
          ))
    """)
    suspend fun getActiveConceptCountForPrompt(promptLanguage: String, requireEsLink: Int): Int

    @Query("SELECT COUNT(*) FROM concepts WHERE languageCode = 'es'")
    suspend fun getTotalConceptCount(): Int

    @Query("SELECT * FROM concepts WHERE languageCode = 'es'")
    suspend fun getAllConcepts(): List<ConceptEntity>

    @Query("SELECT * FROM concepts WHERE languageCode = :languageCode")
    suspend fun getConceptsByLanguage(languageCode: String): List<ConceptEntity>

    @Query("SELECT id, categoryId FROM concepts WHERE active = 1 AND languageCode = 'es'")
    suspend fun getActiveConceptCategoryMeta(): List<ActiveConceptCategoryMeta>

    @Query("SELECT * FROM concepts WHERE id IN (:conceptIds)")
    suspend fun getConceptsByIds(conceptIds: List<String>): List<ConceptEntity>

    @Query("SELECT id, scope, priorityStage FROM concepts WHERE id IN (:conceptIds)")
    suspend fun getConceptScopes(conceptIds: List<String>): List<ConceptScopeRaw>

    @Query("SELECT id FROM concepts WHERE active = 1 AND scope = 'global' AND languageCode = 'es'")
    suspend fun getActiveGlobalConceptIds(): List<String>

    @Query("""
        SELECT
            c.id AS id,
            c.scope AS scope,
            c.priorityStage AS priorityStage,
            c.entryType AS entryType,
            c.grammarRole AS grammarRole,
            COALESCE(
                cat.name,
                (SELECT cat2.name FROM categories cat2
                 INNER JOIN concept_categories cc ON cc.categoryId = cat2.id
                 WHERE cc.conceptId = c.id
                 ORDER BY cat2.sortOrder ASC, cat2.name ASC
                 LIMIT 1)
            ) AS categoryName,
            COALESCE(
                NULLIF(c.fullText, ''),
                (SELECT cnt.text FROM contents cnt
                 WHERE cnt.conceptId = c.id AND cnt.languageCode = 'es'
                 ORDER BY cnt.translationIndex ASC
                 LIMIT 1)
            ) AS spanishText,
            c.defaultDifficulty AS defaultDifficulty
        FROM concepts c
        LEFT JOIN categories cat ON cat.id = c.categoryId
        WHERE c.id IN (:conceptIds)
    """)
    suspend fun getClassificationMetaByIds(conceptIds: List<String>): List<ConceptClassificationMeta>

    @Query("UPDATE concepts SET priorityStage = :stage WHERE scope = 'global' AND priorityStage IS NULL AND id IN (:conceptIds)")
    suspend fun backfillGlobalPriorityStages(stage: Int, conceptIds: List<String>)

    @Query("SELECT * FROM concepts WHERE active = 1 AND languageCode = 'es' ORDER BY createdAt DESC")
    fun getAllActiveConceptsFlow(): Flow<List<ConceptEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertContent(content: ContentEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertContents(contents: List<ContentEntity>)

    @Update
    suspend fun updateContent(content: ContentEntity)

    @Query("SELECT * FROM contents WHERE conceptId = :conceptId ORDER BY translationIndex ASC")
    suspend fun getContentsForConcept(conceptId: String): List<ContentEntity>

    @Query("SELECT * FROM contents WHERE conceptId IN (:conceptIds) ORDER BY translationIndex ASC")
    suspend fun getContentsForConcepts(conceptIds: List<String>): List<ContentEntity>

    @Query("SELECT * FROM contents WHERE conceptId IN (:conceptIds) AND languageCode = :languageCode ORDER BY translationIndex ASC")
    suspend fun getContentsForConceptsByLanguage(conceptIds: List<String>, languageCode: String): List<ContentEntity>

    @Query("SELECT * FROM contents WHERE conceptId = :conceptId ORDER BY translationIndex ASC")
    fun getContentsForConceptFlow(conceptId: String): Flow<List<ContentEntity>>

    @Query("SELECT * FROM contents WHERE languageCode = :languageCode AND canonicalKey = :canonicalKey LIMIT 1")
    suspend fun findContentByCanonicalKey(languageCode: String, canonicalKey: String): ContentEntity?

    @Query("""
        SELECT cnt.* FROM contents cnt
        INNER JOIN concepts c ON cnt.conceptId = c.id
        WHERE cnt.languageCode = :languageCode 
        AND cnt.canonicalKey = :canonicalKey 
        AND c.active = 1
        LIMIT 1
    """)
    suspend fun findActiveContentByCanonicalKey(languageCode: String, canonicalKey: String): ContentEntity?

    @Query("SELECT * FROM concepts WHERE active = 0 AND languageCode = 'es'")
    suspend fun getInactiveConcepts(): List<ConceptEntity>

    @Query("DELETE FROM concepts WHERE id IN (:conceptIds)")
    suspend fun deleteConceptsPermanently(conceptIds: List<String>)

    @Query("SELECT * FROM contents WHERE languageCode = :languageCode AND canonicalKey IN (:canonicalKeys)")
    suspend fun findContentsByCanonicalKeys(languageCode: String, canonicalKeys: List<String>): List<ContentEntity>

    @Query("SELECT * FROM categories ORDER BY sortOrder ASC, name ASC")
    fun getAllCategoriesFlow(): Flow<List<CategoryEntity>>

    @Query("SELECT * FROM categories ORDER BY sortOrder ASC, name ASC")
    suspend fun getAllCategories(): List<CategoryEntity>

    @Query("SELECT * FROM categories WHERE id = :id LIMIT 1")
    suspend fun getCategoryById(id: String): CategoryEntity?

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertCategory(category: CategoryEntity)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertCategories(categories: List<CategoryEntity>)

    @Query("UPDATE categories SET name = :newName WHERE id = :id")
    suspend fun updateCategoryName(id: String, newName: String)

    @Query("DELETE FROM categories WHERE id = :id AND isDefault = 0")
    suspend fun deleteCategory(id: String)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertConceptCategory(item: ConceptCategoryEntity)

    @Query("""
        SELECT cat.* FROM categories cat
        INNER JOIN concept_categories cc ON cat.id = cc.categoryId
        WHERE cc.conceptId = :conceptId
        ORDER BY cat.sortOrder ASC, cat.name ASC
    """)
    suspend fun getCategoriesForConcept(conceptId: String): List<CategoryEntity>

    @Query("""
        SELECT cc.conceptId, cat.id, cat.name, cat.sortOrder, cat.isDefault 
        FROM categories cat
        INNER JOIN concept_categories cc ON cat.id = cc.categoryId
        WHERE cc.conceptId IN (:conceptIds)
        ORDER BY cat.sortOrder ASC, cat.name ASC
    """)
    suspend fun getCategoriesForConcepts(conceptIds: List<String>): List<ConceptCategoryJoin>

    @Query("UPDATE concepts SET active = 0, updatedAt = :timestamp WHERE id = :conceptId")
    suspend fun softDeleteConcept(conceptId: String, timestamp: Long = System.currentTimeMillis())

    @Query("UPDATE concepts SET active = 1, updatedAt = :timestamp WHERE id = :conceptId")
    suspend fun reactivateConcept(conceptId: String, timestamp: Long = System.currentTimeMillis())

    @Query("DELETE FROM contents WHERE conceptId = :conceptId")
    suspend fun deleteContentsForConcept(conceptId: String)

    @Query("DELETE FROM contents WHERE conceptId IN (:conceptIds)")
    suspend fun deleteContentsForConcepts(conceptIds: List<String>)

    @Query("DELETE FROM contents WHERE id IN (:contentIds)")
    suspend fun deleteContents(contentIds: List<String>)

    @Query("DELETE FROM concept_categories WHERE conceptId = :conceptId")
    suspend fun deleteConceptCategories(conceptId: String)

    @Query("DELETE FROM concept_categories WHERE conceptId IN (:conceptIds)")
    suspend fun deleteConceptCategoriesForConcepts(conceptIds: List<String>)

    @Query("DELETE FROM concepts WHERE id = :conceptId")
    suspend fun deleteConceptPermanently(conceptId: String)

    @Query("""
        SELECT DISTINCT c.* FROM concepts c
        LEFT JOIN contents cnt ON c.id = cnt.conceptId
        LEFT JOIN user_card_state ls ON (c.id = ls.conceptId AND ls.direction = :direction AND ls.deletedAt IS NULL)
        WHERE c.languageCode = :promptLanguage
        AND ((:onlyInactive = 0 AND c.active = 1) OR (:onlyInactive = 1 AND c.active = 0))
        AND (:requireEsLink = 0 OR EXISTS (
            SELECT 1 FROM translations tr_req
            INNER JOIN concepts ec_req ON ec_req.id = tr_req.esId
            WHERE tr_req.faId = c.id
              AND tr_req.deletedAt IS NULL
              AND ec_req.active = 1
              AND ec_req.languageCode = 'es'
        ))
        AND (:query = '' 
             OR c.fullText LIKE '%' || :query || '%'
             OR c.note LIKE '%' || :query || '%'
             OR cnt.text LIKE '%' || :query || '%' 
             OR cnt.canonicalKey LIKE '%' || :query || '%' 
             OR cnt.note LIKE '%' || :query || '%'
             OR (:searchKey != '' AND (
                 c.fullText LIKE '%' || :searchKey || '%'
                 OR REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                     LOWER(COALESCE(c.fullText, '')),
                     'ي', 'ی'), 'ك', 'ک'), 'آ', 'ا'), 'أ', 'ا'), 'إ', 'ا'), '${'\u200C'}', '')
                     LIKE '%' || :searchKey || '%'
                 OR cnt.canonicalKey LIKE '%' || :searchKey || '%'
                 OR cnt.text LIKE '%' || :searchKey || '%'
                 OR REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                    LOWER(cnt.canonicalKey),
                    'á', 'a'), 'é', 'e'), 'í', 'i'), 'ó', 'o'), 'ú', 'u'), 'ü', 'u'), 'ñ', 'n'),
                    'ي', 'ی'), 'ك', 'ک'), 'آ', 'ا'), 'أ', 'ا'), 'إ', 'ا'), '${'\u200C'}', '')
                    LIKE '%' || :searchKey || '%'
             ))
             OR (c.languageCode = 'es' AND EXISTS (
                 SELECT 1 FROM translations t
                 INNER JOIN concepts fc ON fc.id = t.faId
                 WHERE t.esId = c.id
                   AND t.deletedAt IS NULL
                   AND fc.languageCode = 'fa'
                   AND fc.active = 1
                   AND (
                       fc.fullText LIKE '%' || :query || '%'
                       OR t.note LIKE '%' || :query || '%'
                       OR (:searchKey != '' AND (
                           fc.fullText LIKE '%' || :searchKey || '%'
                           OR REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                               LOWER(fc.fullText),
                               'ي', 'ی'), 'ك', 'ک'), 'آ', 'ا'), 'أ', 'ا'), 'إ', 'ا'), '${'\u200C'}', '')
                               LIKE '%' || :searchKey || '%'
                       ))
                   )
             ))
             OR (c.languageCode = 'fa' AND EXISTS (
                 SELECT 1 FROM translations t
                 INNER JOIN concepts ec ON ec.id = t.esId
                 LEFT JOIN contents ec_cnt ON ec_cnt.conceptId = ec.id
                 WHERE t.faId = c.id
                   AND t.deletedAt IS NULL
                   AND ec.languageCode = 'es'
                   AND ec.active = 1
                   AND (
                       ec.fullText LIKE '%' || :query || '%'
                       OR t.note LIKE '%' || :query || '%'
                       OR ec_cnt.text LIKE '%' || :query || '%'
                       OR ec_cnt.canonicalKey LIKE '%' || :query || '%'
                       OR ec_cnt.note LIKE '%' || :query || '%'
                       OR (:searchKey != '' AND (
                           ec.fullText LIKE '%' || :searchKey || '%'
                           OR ec_cnt.canonicalKey LIKE '%' || :searchKey || '%'
                           OR ec_cnt.text LIKE '%' || :searchKey || '%'
                           OR REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                               LOWER(COALESCE(ec_cnt.canonicalKey, ec.fullText, '')),
                               'á', 'a'), 'é', 'e'), 'í', 'i'), 'ó', 'o'), 'ú', 'u'), 'ü', 'u'), 'ñ', 'n'), '${'\u200C'}', '')
                               LIKE '%' || :searchKey || '%'
                       ))
                   )
             ))
        )
        AND (:categoryId IS NULL OR c.categoryId = :categoryId OR EXISTS (SELECT 1 FROM concept_categories cc WHERE cc.conceptId = c.id AND cc.categoryId = :categoryId))
        AND (:stage IS NULL OR COALESCE(ls.stage, 'DAILY') = :stage)
        AND (:difficulty IS NULL OR COALESCE(ls.difficulty, c.defaultDifficulty) = :difficulty)
        AND (:onlyFocused = 0 OR EXISTS (SELECT 1 FROM focus_concepts fc WHERE fc.conceptId = c.id AND fc.isFocused = 1))
        AND (:hasGrammarRoleFilter = 0 OR c.grammarRole IN (:grammarRoles))
        AND (:onlyNegatives = 0 OR c.isNegative = 1)
        ORDER BY c.updatedAt DESC
        LIMIT :limit OFFSET :offset
    """)
    suspend fun searchConceptsFiltered(
        query: String,
        searchKey: String = "",
        categoryId: String?,
        stage: String?,
        direction: CardDirection,
        difficulty: String? = null,
        onlyInactive: Boolean = false,
        onlyFocused: Int = 0,
        hasGrammarRoleFilter: Int = 0,
        grammarRoles: List<String> = listOf(""),
        onlyNegatives: Int = 0,
        limit: Int = 50,
        offset: Int = 0,
        promptLanguage: String = "es",
        requireEsLink: Int = 0
    ): List<ConceptEntity>

    @Query("""
        SELECT DISTINCT c.* FROM concepts c
        LEFT JOIN contents cnt ON c.id = cnt.conceptId
        WHERE c.active = 1 AND c.languageCode = 'es'
        AND (:query = '' 
             OR c.fullText LIKE '%' || :query || '%'
             OR c.note LIKE '%' || :query || '%'
             OR cnt.text LIKE '%' || :query || '%' 
             OR cnt.canonicalKey LIKE '%' || :query || '%' 
             OR cnt.note LIKE '%' || :query || '%'
             OR (:searchKey != '' AND (
                 c.fullText LIKE '%' || :searchKey || '%'
                 OR cnt.canonicalKey LIKE '%' || :searchKey || '%'
                 OR cnt.text LIKE '%' || :searchKey || '%'
                 OR REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                    LOWER(COALESCE(NULLIF(cnt.canonicalKey, ''), c.fullText, '')),
                    'á', 'a'), 'é', 'e'), 'í', 'i'), 'ó', 'o'), 'ú', 'u'), 'ü', 'u'), 'ñ', 'n'),
                    'ي', 'ی'), 'ك', 'ک'), 'آ', 'ا'), 'أ', 'ا'), 'إ', 'ا'), '${'\u200C'}', '')
                    LIKE '%' || :searchKey || '%'
             ))
             OR EXISTS (
                 SELECT 1 FROM translations t
                 INNER JOIN concepts fc ON fc.id = t.faId
                 WHERE t.esId = c.id
                   AND t.deletedAt IS NULL
                   AND fc.languageCode = 'fa'
                   AND fc.active = 1
                   AND (
                       fc.fullText LIKE '%' || :query || '%'
                       OR t.note LIKE '%' || :query || '%'
                       OR (:searchKey != '' AND (
                           fc.fullText LIKE '%' || :searchKey || '%'
                           OR REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                               LOWER(fc.fullText),
                               'ي', 'ی'), 'ك', 'ک'), 'آ', 'ا'), 'أ', 'ا'), 'إ', 'ا'), '${'\u200C'}', '')
                               LIKE '%' || :searchKey || '%'
                       ))
                   )
             )
        )
        ORDER BY c.updatedAt DESC
        LIMIT :limit
    """)
    suspend fun searchConcepts(
        query: String,
        searchKey: String = "",
        limit: Int = 100
    ): List<ConceptEntity>

    @Query("""
        SELECT c.* FROM concepts c
        WHERE c.active = 1 AND c.languageCode = 'es' AND (c.categoryId = :categoryId OR EXISTS (SELECT 1 FROM concept_categories cc WHERE cc.conceptId = c.id AND cc.categoryId = :categoryId))
        ORDER BY c.updatedAt DESC
    """)
    fun getConceptsByCategoryFlow(categoryId: String): Flow<List<ConceptEntity>>

    @Query("""
        SELECT cnt.* FROM contents cnt
        INNER JOIN concepts c ON cnt.conceptId = c.id
        WHERE cnt.languageCode = :languageCode
          AND c.active = 1
        ORDER BY RANDOM()
        LIMIT :limit
    """)
    suspend fun getRandomContents(languageCode: String, limit: Int): List<ContentEntity>

    @Query("""
        SELECT cnt.* FROM contents cnt
        INNER JOIN concepts c ON cnt.conceptId = c.id
        WHERE cnt.languageCode = :languageCode
          AND c.active = 1
          AND (c.categoryId IN (:categoryIds) OR EXISTS (SELECT 1 FROM concept_categories cc WHERE cc.conceptId = c.id AND cc.categoryId IN (:categoryIds)))
        ORDER BY RANDOM()
        LIMIT :limit
    """)
    suspend fun getContentsByCategories(
        languageCode: String,
        categoryIds: List<String>,
        limit: Int = 600
    ): List<ContentEntity>

    @Query("SELECT * FROM contents")
    suspend fun getAllContents(): List<ContentEntity>

    @Query("DELETE FROM contents")
    suspend fun clearContents()

    @Query("DELETE FROM concepts")
    suspend fun clearConcepts()

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertConceptCategories(items: List<ConceptCategoryEntity>)

    @Query("SELECT * FROM concept_categories")
    suspend fun getAllConceptCategories(): List<ConceptCategoryEntity>

    @Query("DELETE FROM concept_categories")
    suspend fun clearConceptCategories()

    @Query("DELETE FROM categories WHERE isDefault = 0")
    suspend fun clearCustomCategories()

    @Query("""
        SELECT 
            cat.id AS categoryId,
            cat.name AS categoryName,
            COUNT(DISTINCT c.id) AS totalWords,
            COUNT(DISTINCT CASE WHEN ls.stage = 'LEARNED' THEN c.id END) AS learnedWords
        FROM categories cat
        INNER JOIN concepts c ON (
            c.active = 1 AND c.languageCode = 'es' AND (
                c.categoryId = cat.id OR
                EXISTS (SELECT 1 FROM concept_categories cc WHERE cc.conceptId = c.id AND cc.categoryId = cat.id)
            )
        )
        LEFT JOIN user_card_state ls ON (ls.conceptId = c.id AND ls.direction = :direction AND ls.deletedAt IS NULL)
        GROUP BY cat.id
        HAVING totalWords > 0
        ORDER BY totalWords DESC
    """)
    suspend fun getCategoryMasteryRaw(direction: CardDirection): List<CategoryMasteryRaw>

    @Query("""
        SELECT 
            cat.id AS categoryId,
            cat.name AS categoryName,
            COUNT(DISTINCT c.id) AS totalWords,
            COUNT(DISTINCT CASE WHEN ls.stage = 'LEARNED' THEN c.id END) AS learnedWords
        FROM categories cat
        INNER JOIN concepts c ON (
            c.active = 1 AND c.languageCode = :promptLanguage
            AND (:requireEsLink = 0 OR EXISTS (
                SELECT 1 FROM translations tr_req
                INNER JOIN concepts ec_req ON ec_req.id = tr_req.esId
                WHERE tr_req.faId = c.id
                  AND tr_req.deletedAt IS NULL
                  AND ec_req.active = 1
                  AND ec_req.languageCode = 'es'
            ))
            AND (
                c.categoryId = cat.id OR
                EXISTS (SELECT 1 FROM concept_categories cc WHERE cc.conceptId = c.id AND cc.categoryId = cat.id)
            )
        )
        LEFT JOIN user_card_state ls ON (ls.conceptId = c.id AND ls.direction = :direction AND ls.deletedAt IS NULL)
        GROUP BY cat.id
        HAVING totalWords > 0
        ORDER BY totalWords DESC
    """)
    suspend fun getCategoryMasteryRawForPrompt(
        direction: CardDirection,
        promptLanguage: String,
        requireEsLink: Int
    ): List<CategoryMasteryRaw>
}
