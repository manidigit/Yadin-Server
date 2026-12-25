package com.manidigit.yadin.data.local.database

import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.TranslationDao
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ConceptRelationEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.domain.algorithm.PersianDifficultyClassifier
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.isTypicallyBidirectional
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.domain.time.ClockAndDayMath
import java.security.MessageDigest
import java.util.Locale
import java.util.UUID

/**
 * Shared v5 bilingual catalog utilities for deterministic FA concept IDs, translation edge IDs,
 * exact binary FA deduplication, and canonical symmetric concept relations.
 *
 * Parity contract with MariaDB migration 021 & PHP Uuid::bilingualConceptId / Uuid::translationId:
 * - Global scope uses "0" in hash seeds so global FA/translation IDs are identical across backend and Android.
 * - Personal local concepts use "personal" in local Room hash seeds (never colliding with global "0").
 */
object BilingualCatalogSupport {

    fun scopeSeedKey(scope: String): String =
        if (scope.trim().equals("global", ignoreCase = true)) "0" else "personal"

    fun deterministicUuidV5(seed: String): String {
        val digest = MessageDigest.getInstance("SHA-1").digest(seed.toByteArray(Charsets.UTF_8))
        val bytes = digest.copyOf(16)
        bytes[6] = ((bytes[6].toInt() and 0x0F) or 0x50).toByte()
        bytes[8] = ((bytes[8].toInt() and 0x3F) or 0x80).toByte()
        val hex = bytes.joinToString("") { "%02x".format(it) }
        return "${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20, 32)}"
    }

    fun deterministicFaConceptId(scope: String, cleanedFaText: String): String {
        val key = scopeSeedKey(scope)
        return deterministicUuidV5("yadin:deterministic:fa:$key:$cleanedFaText")
    }

    fun deterministicTranslationId(scope: String, esId: String, faId: String): String {
        val key = scopeSeedKey(scope)
        return deterministicUuidV5(
            "yadin:deterministic:tr:$key:${esId.trim().lowercase(Locale.ROOT)}:${faId.trim().lowercase(Locale.ROOT)}"
        )
    }

    fun extractEsFullText(contents: List<ContentEntity>): String? {
        val candidate = contents
            .asSequence()
            .filter { !it.languageCode.equals("fa", ignoreCase = true) }
            .sortedBy { it.translationIndex }
            .map { TextUtilities.cleanText(it.text) }
            .firstOrNull { it.isNotEmpty() }
            ?: contents
                .asSequence()
                .sortedBy { it.translationIndex }
                .map { TextUtilities.cleanText(it.text) }
                .firstOrNull { it.isNotEmpty() }
        return candidate?.take(1024)
    }

    fun isSymmetricRelation(relationType: RelationType): Boolean =
        relationType.isTypicallyBidirectional()

    fun canonicalizeRelation(relation: ConceptRelationEntity): ConceptRelationEntity {
        if (!isSymmetricRelation(relation.relationType)) {
            return relation
        }
        return if (relation.sourceConceptId > relation.targetConceptId) {
            relation.copy(
                sourceConceptId = relation.targetConceptId,
                targetConceptId = relation.sourceConceptId,
                isBidirectional = true
            )
        } else if (!relation.isBidirectional) {
            relation.copy(isBidirectional = true)
        } else {
            relation
        }
    }

    /**
     * Synchronizes deduplicated FA concepts and active translation links for a single ES concept.
     * Enforces scope isolation (global ES -> global FA only; personal ES -> personal FA only).
     */
    suspend fun syncConceptTranslations(
        conceptDao: ConceptDao,
        translationDao: TranslationDao,
        esConcept: ConceptEntity,
        contents: List<ContentEntity>,
        source: String = if (esConcept.scope == "global") "SEED" else "USER",
        now: Long = System.currentTimeMillis(),
        learningDao: LearningDao? = null
    ) {
        val scope = if (esConcept.scope == "global") "global" else "personal"
        val resolvedEsText = extractEsFullText(contents) ?: esConcept.fullText
        if (esConcept.languageCode != "es" || resolvedEsText != esConcept.fullText) {
            conceptDao.updateConcept(
                esConcept.copy(
                    languageCode = "es",
                    fullText = resolvedEsText
                )
            )
        }

        val orderedFa = linkedMapOf<String, Triple<String, Int, String?>>()
        contents.asSequence()
            .filter { it.languageCode.equals("fa", ignoreCase = true) }
            .forEach { ct ->
                val cleaned = TextUtilities.cleanText(ct.text).take(1024)
                if (cleaned.isEmpty()) return@forEach
                val note = ct.note?.trim()?.takeIf { it.isNotEmpty() }
                val existing = orderedFa[cleaned]
                if (existing == null) {
                    orderedFa[cleaned] = Triple(cleaned, ct.translationIndex, note)
                } else {
                    val bestOrder = minOf(existing.second, ct.translationIndex)
                    val bestNote = existing.third ?: note
                    orderedFa[cleaned] = Triple(cleaned, bestOrder, bestNote)
                }
            }

        val deletedAt = if (esConcept.active) null else now
        if (orderedFa.isEmpty()) {
            translationDao.softDeleteByEsId(esConcept.id, now)
            return
        }

        val faConceptsToInsert = mutableListOf<ConceptEntity>()
        val faConceptsToReactivate = mutableListOf<ConceptEntity>()
        val translationsToUpsert = mutableListOf<TranslationEntity>()
        val activeFaIds = mutableListOf<String>()

        for ((faText, esOrder, note) in orderedFa.values) {
            val existingFa = translationDao.findFaConceptByExactText(scope, faText)
            val faId = if (existingFa != null) {
                if (esConcept.active && !existingFa.active) {
                    faConceptsToReactivate.add(existingFa.copy(active = true, updatedAt = now))
                }
                existingFa.id
            } else {
                val deterministicId = deterministicFaConceptId(scope, faText)
                val byId = conceptDao.getConceptById(deterministicId)
                val finalFaId = if (byId != null && byId.scope == scope && byId.languageCode == "fa" && byId.fullText == faText) {
                    if (esConcept.active && !byId.active) {
                        faConceptsToReactivate.add(byId.copy(active = true, updatedAt = now))
                    }
                    byId.id
                } else {
                    val safeId = if (byId == null) deterministicId else UUID.randomUUID().toString()
                    val faClassification = PersianDifficultyClassifier.classify(faText)
                    val newFaType = runCatching { EntryType.valueOf(faClassification.entryType) }
                        .getOrDefault(EntryType.WORD)
                    faConceptsToInsert.add(
                        ConceptEntity(
                            id = safeId,
                            entryType = newFaType,
                            categoryId = null,
                            active = esConcept.active,
                            createdAt = esConcept.createdAt,
                            updatedAt = now,
                            grammarRole = null,
                            isNegative = false,
                            scope = scope,
                            priorityStage = faClassification.priorityStage,
                            languageCode = "fa",
                            fullText = faText
                        )
                    )
                    safeId
                }
                finalFaId
            }

            activeFaIds.add(faId)
            val existingTr = translationDao.findByEndpoints(scope, esConcept.id, faId)
            val trId = existingTr?.id ?: deterministicTranslationId(scope, esConcept.id, faId)
            translationsToUpsert.add(
                TranslationEntity(
                    id = trId,
                    esId = esConcept.id,
                    faId = faId,
                    esOrder = esOrder,
                    faOrder = existingTr?.faOrder ?: 0,
                    note = note,
                    example = existingTr?.example,
                    source = source,
                    scope = scope,
                    createdAt = existingTr?.createdAt ?: now,
                    updatedAt = now,
                    deletedAt = deletedAt
                )
            )
        }

        if (faConceptsToInsert.isNotEmpty()) {
            conceptDao.insertConceptsIgnore(faConceptsToInsert)
            if (learningDao != null) {
                val today = ClockAndDayMath.todayDayString()
                val newLearningStates = ArrayList<LearningStateEntity>(faConceptsToInsert.size)
                val newDiffStates = ArrayList<DifficultyStateEntity>(faConceptsToInsert.size)
                for (faConcept in faConceptsToInsert) {
                    val diff = PersianDifficultyClassifier.classify(
                        text = faConcept.fullText,
                        entryType = faConcept.entryType,
                        grammarRole = faConcept.grammarRole,
                        isNegative = faConcept.isNegative
                    ).defaultDifficulty
                    newLearningStates.add(
                        LearningStateEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = faConcept.id,
                            direction = CardDirection.REVERSE,
                            stage = Stage.DAILY,
                            nextReviewDay = today,
                            lastReviewedDay = null,
                            createdAt = now,
                            updatedAt = now
                        )
                    )
                    newDiffStates.add(
                        DifficultyStateEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = faConcept.id,
                            direction = CardDirection.REVERSE,
                            current = diff,
                            hasReachedVeryHard = diff == com.manidigit.yadin.domain.model.VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                }
                learningDao.insertLearningStatesIgnore(newLearningStates)
                learningDao.insertDifficultyStatesIgnore(newDiffStates)
            }
        }
        if (faConceptsToReactivate.isNotEmpty()) {
            conceptDao.updateConcepts(faConceptsToReactivate)
        }
        if (translationsToUpsert.isNotEmpty()) {
            translationDao.upsertTranslations(translationsToUpsert)
        }
        if (esConcept.active) {
            translationDao.softDeleteRemovedForEs(
                scope = scope,
                esId = esConcept.id,
                keepFaIds = activeFaIds,
                deletedAt = now
            )
        } else {
            translationDao.softDeleteByEsId(esConcept.id, now)
        }
    }
}
