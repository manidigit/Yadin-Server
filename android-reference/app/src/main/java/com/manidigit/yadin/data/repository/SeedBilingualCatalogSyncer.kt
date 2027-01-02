package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.TranslationDao
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.domain.algorithm.PersianDifficultyClassifier
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.text.TextUtilities

internal data class SeedBilingualCatalogSyncResult(
    val existingGlobalFaById: Map<String, ConceptEntity>,
    val faConceptsToInsert: Map<String, ConceptEntity>
)

internal class SeedBilingualCatalogSyncer(
    private val conceptDao: ConceptDao,
    private val translationDao: TranslationDao
) {
    suspend fun syncGlobalFaCatalogAndTranslations(
        concepts: List<ConceptEntity>,
        mergedSeedContents: List<ContentEntity>,
        activeExistingConceptIds: Set<String>,
        localMergeRedirects: Map<String, String>,
        now: Long,
        linkInfo: Map<String, SeedPersianLink> = emptyMap()
    ): SeedBilingualCatalogSyncResult {
        // Dual-maintain deduplicated global FA concepts and translation edges (Step 2)
        val existingGlobalFaList = translationDao.getFaConceptsByScope("global")
        val existingGlobalFaById = existingGlobalFaList.associateBy { it.id }
        val existingGlobalFaByText = existingGlobalFaList
            .mapNotNull { fa -> fa.fullText?.let { it to fa } }
            .toMap()
            .toMutableMap()
        val seedConceptActiveById = concepts.associate { it.id to it.active }
        val seedConceptCreatedById = concepts.associate { it.id to it.createdAt }
        val faConceptsToInsert = LinkedHashMap<String, ConceptEntity>()
        val faConceptsToReactivate = LinkedHashMap<String, ConceptEntity>()
        val translationsByKey = LinkedHashMap<Pair<String, String>, TranslationEntity>()
        val activeFaIdsByEs = HashMap<String, MutableList<String>>()
        val occupiedIds = (activeExistingConceptIds + concepts.map { it.id } + existingGlobalFaByText.values.map { it.id }).toHashSet()

        for (ct in mergedSeedContents) {
            if (!ct.languageCode.equals("fa", ignoreCase = true)) continue
            val cleanedFa = TextUtilities.cleanText(ct.text).take(1024)
            if (cleanedFa.isEmpty()) continue
            val esActive = seedConceptActiveById[ct.conceptId] ?: true
            val esCreatedAt = seedConceptCreatedById[ct.conceptId] ?: now
            val cleanNote = ct.note?.trim()?.takeIf { it.isNotEmpty() }

            val info = linkInfo[ct.id]
            var candidateDeterministicId = info?.faId ?: BilingualCatalogSupport.deterministicFaConceptId("global", cleanedFa)
            val redirectedFaId = VocabularyAuditService.resolveMergeRedirect(candidateDeterministicId, localMergeRedirects)
            val isRedirected = redirectedFaId != candidateDeterministicId
            val redirectedFaConcept = if (isRedirected) {
                existingGlobalFaById[redirectedFaId] ?: faConceptsToInsert[redirectedFaId]
            } else {
                null
            }
            if (isRedirected && redirectedFaConcept == null) {
                continue
            }
            val existingFa = redirectedFaConcept ?: if (info != null) {
                faConceptsToInsert[info.faId] ?: faConceptsToReactivate[info.faId] ?: existingGlobalFaById[info.faId]
            } else existingGlobalFaByText[cleanedFa]
            val faId = if (existingFa != null) {
                if (info != null && !isRedirected && existingFa.id in existingGlobalFaById) {
                    val updated = existingFa.copy(fullText = cleanedFa, active = esActive,
                        entryType = info.type, priorityStage = info.stage)
                    if (updated != existingFa) faConceptsToReactivate[existingFa.id] = updated.copy(updatedAt = now)
                } else if (esActive && !existingFa.active && !faConceptsToReactivate.containsKey(existingFa.id)) {
                    val updatedFa = existingFa.copy(active = true, updatedAt = now)
                    faConceptsToReactivate[existingFa.id] = updatedFa
                    existingGlobalFaByText[cleanedFa] = updatedFa
                }
                existingFa.id
            } else {
                if (candidateDeterministicId in occupiedIds) {
                    candidateDeterministicId = BilingualCatalogSupport.deterministicUuidV5(
                        "yadin:deterministic:fa-alt:0:$cleanedFa"
                    )
                }
                occupiedIds.add(candidateDeterministicId)
                val classified = PersianDifficultyClassifier.classify(cleanedFa)
                val faType = runCatching { EntryType.valueOf(classified.entryType) }
                    .getOrDefault(EntryType.WORD)
                val newFa = ConceptEntity(
                    id = candidateDeterministicId,
                    entryType = info?.type ?: faType,
                    categoryId = null,
                    active = esActive,
                    createdAt = esCreatedAt,
                    updatedAt = now,
                    grammarRole = null,
                    isNegative = false,
                    scope = "global",
                    priorityStage = info?.stage ?: classified.priorityStage,
                    languageCode = "fa",
                    fullText = cleanedFa
                )
                existingGlobalFaByText[cleanedFa] = newFa
                faConceptsToInsert[candidateDeterministicId] = newFa
                candidateDeterministicId
            }

            val trKey = ct.conceptId to faId
            val prevTr = translationsByKey[trKey]
            if (prevTr == null) {
                translationsByKey[trKey] = TranslationEntity(
                    id = BilingualCatalogSupport.deterministicTranslationId("global", ct.conceptId, faId),
                    esId = ct.conceptId,
                    faId = faId,
                    esOrder = ct.translationIndex,
                    faOrder = info?.order ?: 0,
                    note = cleanNote,
                    example = info?.example,
                    source = "SEED",
                    scope = "global",
                    createdAt = esCreatedAt,
                    updatedAt = now,
                    deletedAt = if (esActive) null else now
                )
                activeFaIdsByEs.getOrPut(ct.conceptId) { mutableListOf() }.add(faId)
            } else {
                translationsByKey[trKey] = prevTr.copy(
                    esOrder = minOf(prevTr.esOrder, ct.translationIndex),
                    note = prevTr.note ?: cleanNote,
                    deletedAt = if (esActive) null else prevTr.deletedAt
                )
            }
        }

        if (faConceptsToInsert.isNotEmpty()) {
            faConceptsToInsert.values.toList().chunked(500).forEach { chunk ->
                conceptDao.insertConceptsIgnore(chunk)
            }
        }
        if (faConceptsToReactivate.isNotEmpty()) {
            faConceptsToReactivate.values.toList().chunked(500).forEach { chunk ->
                conceptDao.updateConcepts(chunk)
            }
        }
        if (translationsByKey.isNotEmpty()) {
            translationsByKey.values.toList().chunked(500).forEach { chunk ->
                translationDao.upsertTranslations(chunk)
            }
        }
        if (activeExistingConceptIds.isNotEmpty()) {
            for (esId in concepts.map { it.id }) {
                if (esId !in activeExistingConceptIds) continue
                val keepFaIds = activeFaIdsByEs[esId].orEmpty()
                val esActive = seedConceptActiveById[esId] ?: true
                if (!esActive || keepFaIds.isEmpty()) {
                    translationDao.softDeleteByEsId(esId, now)
                } else {
                    translationDao.softDeleteRemovedForEs("global", esId, keepFaIds, now)
                }
            }
        }

        return SeedBilingualCatalogSyncResult(
            existingGlobalFaById = existingGlobalFaById + faConceptsToReactivate,
            faConceptsToInsert = faConceptsToInsert
        )
    }
}
