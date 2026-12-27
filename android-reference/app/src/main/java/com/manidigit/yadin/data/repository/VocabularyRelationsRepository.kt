package com.manidigit.yadin.data.repository

import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ConceptRelationEntity
import com.manidigit.yadin.data.sync.SyncOutboxRecorder
import com.manidigit.yadin.domain.model.LanguageConstants
import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.VocabularyRelationEntry
import com.manidigit.yadin.domain.model.WordDetail
import com.manidigit.yadin.domain.model.deduplicateByRelatedConcept
import com.manidigit.yadin.domain.model.isTypicallyBidirectional
import com.manidigit.yadin.domain.text.TextUtilities
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import java.util.UUID

internal class VocabularyRelationsRepository(
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val syncOutboxRecorder: SyncOutboxRecorder?,
    private val batchLoadWordDetails: suspend (List<ConceptEntity>) -> List<WordDetail>
) {
    private val conceptRelationDao by lazy { database.conceptRelationDao() }

    suspend fun hydrateRelationsForConcepts(
        conceptIds: List<String>,
        rawRelations: List<ConceptRelationEntity>
    ): Map<String, List<VocabularyRelationEntry>> {
        if (conceptIds.isEmpty() || rawRelations.isEmpty()) return emptyMap()
        val relatedConceptIds = rawRelations
            .flatMap { listOf(it.sourceConceptId, it.targetConceptId) }
            .distinct()

        val conceptsMap = relatedConceptIds.chunked(300)
            .flatMap { conceptDao.getConceptsByIds(it) }
            .associateBy { it.id }

        val contentsMap = relatedConceptIds.chunked(300)
            .flatMap { conceptDao.getContentsForConcepts(it) }
            .groupBy { it.conceptId }

        val targetSet = conceptIds.toHashSet()
        val result = HashMap<String, MutableList<VocabularyRelationEntry>>(conceptIds.size)

        for (rel in rawRelations) {
            if (rel.sourceConceptId == rel.targetConceptId) continue
            val endpoints = buildList {
                if (rel.sourceConceptId in targetSet) add(rel.sourceConceptId to false)
                if (rel.targetConceptId in targetSet) add(rel.targetConceptId to true)
            }
            for ((ownerId, isIncoming) in endpoints) {
                val otherId = if (isIncoming) rel.sourceConceptId else rel.targetConceptId
                val otherConcept = conceptsMap[otherId] ?: continue
                if (!otherConcept.active) continue
                val otherContents = contentsMap[otherId].orEmpty()
                val otherSourceText = otherContents
                    .firstOrNull { it.languageCode != LanguageConstants.DEFAULT_TARGET_LANGUAGE }?.text
                    ?: otherContents.firstOrNull()?.text
                    ?: continue
                if (otherSourceText.isBlank()) continue
                val otherTransPreview = otherContents
                    .filter { it.languageCode == LanguageConstants.DEFAULT_TARGET_LANGUAGE }
                    .map { it.text.trim() }
                    .filter { it.isNotEmpty() }
                    .distinct()
                    .take(2)
                    .joinToString("، ")
                    .ifBlank { null }

                result.getOrPut(ownerId) { mutableListOf() }.add(
                    VocabularyRelationEntry(
                        relatedSourceText = otherSourceText,
                        relationType = rel.relationType,
                        confidence = rel.confidence,
                        id = rel.id,
                        sourceConceptId = rel.sourceConceptId,
                        targetConceptId = rel.targetConceptId,
                        relatedTranslationPreview = otherTransPreview,
                        isIncoming = isIncoming,
                        isBidirectional = rel.isBidirectional,
                        source = rel.source,
                        note = rel.note,
                        targetGrammarRole = otherConcept.grammarRole,
                        targetIsNegative = otherConcept.isNegative
                    )
                )
            }
        }

        return result.mapValues { (_, list) ->
            list.deduplicateByRelatedConcept()
        }
    }

    suspend fun getRelationsForConcept(conceptId: String): List<VocabularyRelationEntry> {
        val raw = conceptRelationDao.getRelationsInvolvingConcept(conceptId)
        if (raw.isEmpty()) return emptyList()
        return hydrateRelationsForConcepts(listOf(conceptId), raw)[conceptId].orEmpty()
    }

    fun getRelationsForConceptFlow(conceptId: String): Flow<List<VocabularyRelationEntry>> {
        return conceptRelationDao.getRelationsInvolvingConceptFlow(conceptId).map { raw ->
            if (raw.isEmpty()) emptyList()
            else hydrateRelationsForConcepts(listOf(conceptId), raw)[conceptId].orEmpty()
        }
    }

    suspend fun searchRelationCandidates(
        query: String,
        excludeConceptId: String,
        limit: Int = 20
    ): List<WordDetail> {
        val trimmed = query.trim()
        if (trimmed.isEmpty()) return emptyList()
        val searchKey = TextUtilities.searchKey(trimmed)
        val entities = conceptDao.searchConcepts(query = trimmed, searchKey = searchKey, limit = limit + 5)
            .filter { it.id != excludeConceptId }
            .take(limit)
        return batchLoadWordDetails(entities)
    }

    suspend fun addUserRelation(
        sourceConceptId: String,
        targetConceptId: String,
        relationType: RelationType,
        isBidirectional: Boolean = relationType.isTypicallyBidirectional(),
        note: String? = null
    ): Result<String> {
        val isEn = java.util.Locale.getDefault().language == "en"
        if (sourceConceptId == targetConceptId) {
            return Result.failure(
                IllegalArgumentException(
                    if (isEn) "A word cannot be linked to itself." else "یک واژه نمی‌تواند به خودش متصل شود."
                )
            )
        }
        return database.withTransaction {
            val sourceExists = conceptDao.getConceptById(sourceConceptId)?.active == true
            val targetExists = conceptDao.getConceptById(targetConceptId)?.active == true
            if (!sourceExists || !targetExists) {
                return@withTransaction Result.failure(
                    IllegalArgumentException(
                        if (isEn) "Selected word not found." else "واژه انتخاب‌شده یافت نشد."
                    )
                )
            }
            val now = System.currentTimeMillis()
            val candidate = BilingualCatalogSupport.canonicalizeRelation(
                ConceptRelationEntity(
                    id = UUID.randomUUID().toString(),
                    sourceConceptId = sourceConceptId,
                    targetConceptId = targetConceptId,
                    relationType = relationType,
                    isBidirectional = isBidirectional,
                    confidence = 1.0,
                    source = "USER",
                    note = note?.trim()?.ifEmpty { null },
                    createdAt = now,
                    updatedAt = now
                )
            )
            val existing = conceptRelationDao.getRelationsInvolvingConcept(candidate.sourceConceptId)
                .firstOrNull {
                    it.sourceConceptId == candidate.sourceConceptId &&
                        it.targetConceptId == candidate.targetConceptId &&
                        it.relationType == candidate.relationType
                }
            val relationId = existing?.id ?: candidate.id
            val entity = candidate.copy(
                id = relationId,
                createdAt = existing?.createdAt ?: now
            )
            conceptRelationDao.upsertRelation(entity)
            syncOutboxRecorder?.recordPersonalRelationUpsert(entity)
            Result.success(relationId)
        }
    }

    suspend fun deleteRelation(relationId: String): Result<Unit> {
        return database.withTransaction {
            val existing = conceptRelationDao.getRelationById(relationId)
                ?: return@withTransaction Result.success(Unit)
            conceptRelationDao.deleteRelationById(relationId)
            if (existing.source == "USER") {
                syncOutboxRecorder?.recordPersonalRelationDelete(relationId)
            }
            Result.success(Unit)
        }
    }
}
