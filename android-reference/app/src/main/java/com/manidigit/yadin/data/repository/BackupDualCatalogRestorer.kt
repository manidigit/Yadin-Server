package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.TranslationDao
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.text.TextUtilities

/**
 * همگام‌سازی دوتایی مفاهیم فارسی یکتا (FA Concepts) و یال‌های صریح جدول `translations`
 * در حین تراکنش بازیابی نسخه پشتیبان (بهمراه پشتیبانی عقب‌رو از جدول قدیمی `contents`).
 */
internal object BackupDualCatalogRestorer {

    suspend fun dualMaintainTranslations(
        conceptDao: ConceptDao,
        translationDao: TranslationDao,
        restoreContext: RestoreContext,
        isReplace: Boolean,
        isVocabOnlyReplace: Boolean,
        existingConcepts: Map<String, ConceptEntity>,
        normalizedConceptsToInsert: List<ConceptEntity>,
        incomingFaConcepts: List<ConceptEntity>,
        incomingTranslations: List<TranslationEntity>,
        finalContentsToInsert: List<ContentEntity>
    ) {
        if (
            incomingFaConcepts.isEmpty() &&
            incomingTranslations.isEmpty() &&
            finalContentsToInsert.none { it.languageCode.equals("fa", ignoreCase = true) }
        ) {
            return
        }

        val now = System.currentTimeMillis()
        val conceptsById = HashMap<String, ConceptEntity>(
            (if (isReplace) 0 else existingConcepts.size) + normalizedConceptsToInsert.size
        )
        if (!isReplace) {
            conceptsById.putAll(existingConcepts)
        }
        for (c in normalizedConceptsToInsert) conceptsById[c.id] = c

        val faById = HashMap<String, ConceptEntity>()
        val faByScopeText = HashMap<Pair<String, String>, ConceptEntity>()
        val occupiedIds = HashSet<String>(conceptsById.keys)
        for (sc in listOf("global", "personal")) {
            for (fa in translationDao.getFaConceptsByScope(sc)) {
                faById[fa.id] = fa
                fa.fullText?.let { faByScopeText[sc to it] = fa }
                occupiedIds.add(fa.id)
            }
        }

        val existingFaIds = faById.keys.toSet()
        val seenOrSynthesizedFaIds = HashSet<String>()
        val faToUpdate = mutableListOf<ConceptEntity>()
        val newFaConcepts = LinkedHashMap<String, ConceptEntity>()

        for (bFa in incomingFaConcepts) {
            val mappedFaId = restoreContext.remapConceptId(bFa.id)
            val cleanedFa = bFa.fullText?.let { TextUtilities.cleanText(it).take(1024) } ?: continue
            if (cleanedFa.isEmpty()) continue
            val scope = if (bFa.scope == "global") "global" else "personal"
            val existingFa = faById[mappedFaId]
            if (existingFa != null) {
                seenOrSynthesizedFaIds.add(mappedFaId)
                val resolvedFa = if (isReplace) {
                    bFa.copy(
                        id = mappedFaId,
                        scope = scope,
                        languageCode = "fa",
                        fullText = cleanedFa
                    )
                } else {
                    val updatedActive = if (!existingFa.active && bFa.active) true else existingFa.active
                    if (updatedActive != existingFa.active) {
                        existingFa.copy(active = true, updatedAt = now)
                    } else {
                        existingFa
                    }
                }
                if (resolvedFa != existingFa) {
                    faToUpdate.add(resolvedFa)
                    faById[mappedFaId] = resolvedFa
                    faByScopeText[resolvedFa.scope to cleanedFa] = resolvedFa
                }
            } else if (mappedFaId !in conceptsById) {
                val resolvedId = if (mappedFaId in occupiedIds) {
                    val seedKey = BilingualCatalogSupport.scopeSeedKey(scope)
                    BilingualCatalogSupport.deterministicUuidV5(
                        "yadin:deterministic:fa-alt:$seedKey:$cleanedFa"
                    )
                } else {
                    mappedFaId
                }
                occupiedIds.add(resolvedId)
                seenOrSynthesizedFaIds.add(resolvedId)
                val insertedFa = bFa.copy(
                    id = resolvedId,
                    scope = scope,
                    languageCode = "fa",
                    fullText = cleanedFa
                )
                faById[resolvedId] = insertedFa
                faByScopeText[scope to cleanedFa] = insertedFa
                newFaConcepts[resolvedId] = insertedFa
            }
        }

        val translationsToUpsert = LinkedHashMap<Triple<String, String, String>, TranslationEntity>()
        val explicitTranslationKeys = HashSet<Triple<String, String, String>>()
        val usedTranslationIds = HashSet<String>()

        for (bTr in incomingTranslations) {
            if (bTr.deletedAt != null) continue
            val mappedEsId = restoreContext.remapConceptId(bTr.esId)
            val esConcept = conceptsById[mappedEsId] ?: continue
            val mappedFaId = restoreContext.remapConceptId(bTr.faId)
            val faConcept = faById[mappedFaId] ?: continue
            val scope = if (bTr.scope == "global" || esConcept.scope == "global") "global" else "personal"
            val trKey = Triple(scope, esConcept.id, faConcept.id)
            explicitTranslationKeys.add(trKey)
            val existingTr = if (!isReplace) {
                translationDao.findByEndpoints(scope, esConcept.id, faConcept.id)
            } else {
                null
            }
            val resolvedId = when {
                existingTr != null -> existingTr.id
                usedTranslationIds.add(bTr.id) -> bTr.id
                else -> BilingualCatalogSupport.deterministicTranslationId(scope, esConcept.id, faConcept.id)
            }
            val cleanNote = bTr.note?.trim()?.takeIf { it.isNotEmpty() }
            val cleanExample = bTr.example?.trim()?.takeIf { it.isNotEmpty() }
            if (existingTr == null) {
                translationsToUpsert[trKey] = bTr.copy(
                    id = resolvedId,
                    esId = esConcept.id,
                    faId = faConcept.id,
                    scope = scope,
                    note = cleanNote,
                    example = cleanExample,
                    deletedAt = null
                )
            } else {
                translationsToUpsert[trKey] = existingTr.copy(
                    note = existingTr.note ?: cleanNote,
                    example = existingTr.example ?: cleanExample,
                    updatedAt = maxOf(existingTr.updatedAt, bTr.updatedAt),
                    deletedAt = null
                )
            }
        }

        for (ct in finalContentsToInsert) {
            if (!ct.languageCode.equals("fa", ignoreCase = true)) continue
            val esConcept = conceptsById[ct.conceptId] ?: continue
            val cleanedFa = TextUtilities.cleanText(ct.text).take(1024)
            if (cleanedFa.isEmpty()) continue
            val scope = if (esConcept.scope == "global") "global" else "personal"
            val key = scope to cleanedFa
            val existingFa = faByScopeText[key]
            val faId = if (existingFa != null) {
                seenOrSynthesizedFaIds.add(existingFa.id)
                existingFa.id
            } else {
                var candidateId = BilingualCatalogSupport.deterministicFaConceptId(scope, cleanedFa)
                if (candidateId in occupiedIds) {
                    val seedKey = BilingualCatalogSupport.scopeSeedKey(scope)
                    candidateId = BilingualCatalogSupport.deterministicUuidV5(
                        "yadin:deterministic:fa-alt:$seedKey:$cleanedFa"
                    )
                }
                occupiedIds.add(candidateId)
                seenOrSynthesizedFaIds.add(candidateId)
                val newFa = ConceptEntity(
                    id = candidateId,
                    entryType = EntryType.WORD,
                    categoryId = null,
                    active = esConcept.active,
                    createdAt = esConcept.createdAt,
                    updatedAt = now,
                    grammarRole = null,
                    isNegative = false,
                    scope = scope,
                    priorityStage = null,
                    languageCode = "fa",
                    fullText = cleanedFa
                )
                faById[candidateId] = newFa
                faByScopeText[key] = newFa
                newFaConcepts[candidateId] = newFa
                candidateId
            }
            val trKey = Triple(scope, esConcept.id, faId)
            val cleanNote = ct.note?.trim()?.takeIf { it.isNotEmpty() }
            val prevTr = translationsToUpsert[trKey]
            if (prevTr == null) {
                val existingTr = if (!isReplace) {
                    translationDao.findByEndpoints(scope, esConcept.id, faId)
                } else {
                    null
                }
                if (existingTr == null) {
                    translationsToUpsert[trKey] = TranslationEntity(
                        id = BilingualCatalogSupport.deterministicTranslationId(scope, esConcept.id, faId),
                        esId = esConcept.id,
                        faId = faId,
                        esOrder = ct.translationIndex,
                        faOrder = 0,
                        note = cleanNote,
                        example = null,
                        source = if (scope == "global") "SEED" else "USER",
                        scope = scope,
                        createdAt = esConcept.createdAt,
                        updatedAt = now,
                        deletedAt = if (esConcept.active) null else now
                    )
                } else {
                    translationsToUpsert[trKey] = existingTr.copy(
                        note = existingTr.note ?: cleanNote,
                        deletedAt = if (esConcept.active) null else existingTr.deletedAt
                    )
                }
            } else if (trKey in explicitTranslationKeys) {
                if (prevTr.note == null && cleanNote != null) {
                    translationsToUpsert[trKey] = prevTr.copy(note = cleanNote)
                }
            } else {
                translationsToUpsert[trKey] = prevTr.copy(
                    esOrder = minOf(prevTr.esOrder, ct.translationIndex),
                    note = prevTr.note ?: cleanNote
                )
            }
        }

        if (faToUpdate.isNotEmpty()) {
            faToUpdate.chunked(500).forEach { conceptDao.updateConcepts(it) }
        }
        if (newFaConcepts.isNotEmpty()) {
            newFaConcepts.values.toList().chunked(500).forEach { conceptDao.insertConceptsIgnore(it) }
        }
        if (translationsToUpsert.isNotEmpty()) {
            translationsToUpsert.values.toList().chunked(500).forEach { translationDao.upsertTranslations(it) }
        }
        if (isVocabOnlyReplace && incomingFaConcepts.isNotEmpty()) {
            val removedFaIds = existingFaIds - seenOrSynthesizedFaIds
            if (removedFaIds.isNotEmpty()) {
                removedFaIds.toList().chunked(500).forEach { chunk ->
                    conceptDao.deleteConceptsPermanently(chunk)
                }
            }
        }
    }
}
