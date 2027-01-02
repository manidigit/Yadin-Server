package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import java.util.UUID

internal data class SeedMigrationPlan(
    val localMergeRedirects: Map<String, String>,
    val duplicateToTargetSeedMap: Map<String, String?>,
    val obsoleteToDelete: List<String>,
    val activeExistingConceptIds: Set<String>,
    val practicedLearningKeys: Set<Pair<String, CardDirection>>,
    val migratedLearningStates: Map<Pair<String, CardDirection>, LearningStateEntity>,
    val migratedDiffStates: Map<Pair<String, CardDirection>, DifficultyStateEntity>,
    val migratedUserCardStates: Map<Pair<String, CardDirection>, UserCardStateEntity>,
    val migratedFocusConcepts: List<FocusConceptEntity>,
    val newConcepts: List<ConceptEntity>,
    val conceptsToUpdateCat: List<ConceptEntity>,
    val mergedSeedContents: List<ContentEntity>
)

internal object SeedConceptMigrationPlanner {

    fun buildPlan(
        existingConceptsMap: Map<String, ConceptEntity>,
        existingLearningStates: List<LearningStateEntity>,
        existingDiffStates: List<DifficultyStateEntity>,
        existingUserCardStates: List<UserCardStateEntity>,
        allExistingContents: List<ContentEntity>,
        existingFocusConcepts: List<FocusConceptEntity>,
        rawLocalMergeRedirectsSetting: String?,
        concepts: MutableList<ConceptEntity>,
        contents: MutableList<ContentEntity>,
        seedDifficultyStates: MutableList<DifficultyStateEntity>,
        seedConceptCategories: MutableList<ConceptCategoryEntity>,
        obsoleteSeedConceptIds: Set<String>,
        stableCatalog: Boolean = false
    ): SeedMigrationPlan {
        val existingConceptIds = existingConceptsMap.keys
        val existingContentsByConceptAll = allExistingContents.groupBy { it.conceptId }

        val localMergeRedirects = VocabularyAuditService.parseMergeRedirects(rawLocalMergeRedirectsSetting)
        val rawSeedIdSet = concepts.map { it.id }.toSet()
        val activeRedirectedDupToPrimary = mutableMapOf<String, String>()
        for (c in concepts) {
            val resolved = VocabularyAuditService.resolveMergeRedirect(c.id, localMergeRedirects)
            if (resolved != c.id && (resolved in existingConceptIds || resolved in rawSeedIdSet)) {
                activeRedirectedDupToPrimary[c.id] = resolved
            }
        }
        val localMergePrimaryIds = (localMergeRedirects.values.filter { it in existingConceptIds } +
            activeRedirectedDupToPrimary.values).toSet()

        val extraSeedFaFromRedirectedDups = applyRedirectRemapping(
            activeRedirectedDupToPrimary = activeRedirectedDupToPrimary,
            concepts = concepts,
            contents = contents,
            seedDifficultyStates = seedDifficultyStates,
            seedConceptCategories = seedConceptCategories
        )

        val seedConceptIds = concepts.map { it.id }.toSet()
        val matcher = buildSpanishMatcher(contents)

        val duplicateToTargetSeedMap = mutableMapOf<String, String?>()
        for (existingId in existingConceptIds) {
            if (stableCatalog || existingId in seedConceptIds) continue
            val existingEsText = existingContentsByConceptAll[existingId]
                ?.firstOrNull { it.languageCode != "fa" }
                ?.text
                .orEmpty()
            val matchedSeedId = matcher.findMatchingSeedConceptId(existingEsText)
            if (existingId in obsoleteSeedConceptIds || matchedSeedId != null) {
                duplicateToTargetSeedMap[existingId] = matchedSeedId
            }
        }

        val obsoleteToDelete = duplicateToTargetSeedMap.keys.toList()
        val activeExistingConceptIds = existingConceptIds - obsoleteToDelete.toSet()

        val practicedLearningKeys = existingLearningStates
            .filter { isPracticedState(it) }
            .map { it.conceptId to it.direction }
            .toMutableSet()

        val migratedLearningStates = mutableMapOf<Pair<String, CardDirection>, LearningStateEntity>()
        val migratedDiffStates = mutableMapOf<Pair<String, CardDirection>, DifficultyStateEntity>()
        val migratedUserCardStates = mutableMapOf<Pair<String, CardDirection>, UserCardStateEntity>()
        migrateDuplicateLearningAndDifficultyStates(
            duplicateToTargetSeedMap = duplicateToTargetSeedMap,
            existingLearningStates = existingLearningStates,
            existingDiffStates = existingDiffStates,
            existingUserCardStates = existingUserCardStates,
            practicedLearningKeys = practicedLearningKeys,
            migratedLearningStates = migratedLearningStates,
            migratedDiffStates = migratedDiffStates,
            migratedUserCardStates = migratedUserCardStates
        )

        val migratedFocusConcepts = migrateDuplicateFocusConcepts(
            duplicateToTargetSeedMap = duplicateToTargetSeedMap,
            existingFocusConcepts = existingFocusConcepts
        )

        val seedEsFullTextById = HashMap<String, String>(concepts.size)
        for (ct in contents) {
            if (ct.languageCode.equals("fa", ignoreCase = true)) continue
            if (seedEsFullTextById.containsKey(ct.conceptId)) continue
            val cleaned = TextUtilities.cleanText(ct.text).take(1024)
            if (cleaned.isNotEmpty()) {
                seedEsFullTextById[ct.conceptId] = cleaned
            }
        }

        val newConcepts = concepts
            .filter { it.id !in activeExistingConceptIds }
            .map { seedConcept ->
                seedConcept.copy(
                    languageCode = "es",
                    fullText = seedEsFullTextById[seedConcept.id] ?: seedConcept.fullText
                )
            }

        val conceptsToUpdateCat = buildConceptsToUpdate(
            concepts = concepts,
            existingConceptsMap = existingConceptsMap,
            activeExistingConceptIds = activeExistingConceptIds,
            localMergePrimaryIds = localMergePrimaryIds,
            seedEsFullTextById = seedEsFullTextById
        )

        val mergedSeedContents = buildMergedSeedContents(
            contents = contents,
            existingContentsByConceptAll = existingContentsByConceptAll,
            activeExistingConceptIds = activeExistingConceptIds,
            localMergePrimaryIds = localMergePrimaryIds,
            extraSeedFaFromRedirectedDups = extraSeedFaFromRedirectedDups,
            seedConceptIds = seedConceptIds
        )

        return SeedMigrationPlan(
            localMergeRedirects = localMergeRedirects,
            duplicateToTargetSeedMap = duplicateToTargetSeedMap,
            obsoleteToDelete = obsoleteToDelete,
            activeExistingConceptIds = activeExistingConceptIds,
            practicedLearningKeys = practicedLearningKeys,
            migratedLearningStates = migratedLearningStates,
            migratedDiffStates = migratedDiffStates,
            migratedUserCardStates = migratedUserCardStates,
            migratedFocusConcepts = migratedFocusConcepts,
            newConcepts = newConcepts,
            conceptsToUpdateCat = conceptsToUpdateCat,
            mergedSeedContents = mergedSeedContents
        )
    }

    private fun applyRedirectRemapping(
        activeRedirectedDupToPrimary: Map<String, String>,
        concepts: MutableList<ConceptEntity>,
        contents: MutableList<ContentEntity>,
        seedDifficultyStates: MutableList<DifficultyStateEntity>,
        seedConceptCategories: MutableList<ConceptCategoryEntity>
    ): Map<String, List<ContentEntity>> {
        val extraSeedFaFromRedirectedDups = mutableMapOf<String, MutableList<ContentEntity>>()
        if (activeRedirectedDupToPrimary.isEmpty()) return extraSeedFaFromRedirectedDups

        val dupIds = activeRedirectedDupToPrimary.keys
        concepts.removeAll { it.id in dupIds }
        val remappedCats = seedConceptCategories.map { cc ->
            val target = activeRedirectedDupToPrimary[cc.conceptId]
            if (target != null) cc.copy(conceptId = target) else cc
        }.distinct()
        seedConceptCategories.clear()
        seedConceptCategories.addAll(remappedCats)
        seedDifficultyStates.removeAll { it.conceptId in dupIds }

        val remainingContents = ArrayList<ContentEntity>(contents.size)
        for (ct in contents) {
            val primaryTarget = activeRedirectedDupToPrimary[ct.conceptId]
            if (primaryTarget != null) {
                if (ct.languageCode.equals("fa", ignoreCase = true) && ct.text.isNotBlank()) {
                    extraSeedFaFromRedirectedDups.getOrPut(primaryTarget) { mutableListOf() }.add(
                        ct.copy(conceptId = primaryTarget)
                    )
                }
            } else {
                remainingContents.add(ct)
            }
        }
        contents.clear()
        contents.addAll(remainingContents)
        return extraSeedFaFromRedirectedDups
    }

    private class SeedSpanishMatcher(
        private val seedByCanonicalKey: Map<String, String>,
        private val seedByDedupeKey: Map<String, String>,
        private val seedByAccentInsensitiveKey: Map<String, String>,
        private val seedBySlashPartKey: Map<String, String>
    ) {
        fun findMatchingSeedConceptId(sourceText: String): String? {
            if (sourceText.isBlank()) return null
            val cKey = TextUtilities.toCanonicalKey(sourceText)
            seedByCanonicalKey[cKey]?.let { return it }
            val dKey = TextUtilities.spanishDedupeKey(sourceText)
            if (dKey.isNotBlank()) {
                seedByDedupeKey[dKey]?.let { return it }
            }
            val analysis = TextUtilities.analyzeSpanishHeadword(sourceText)
            if (analysis.accentInsensitiveKey.isNotBlank()) {
                seedByAccentInsensitiveKey[analysis.accentInsensitiveKey]?.let { return it }
                seedBySlashPartKey[analysis.accentInsensitiveKey]?.let { return it }
                for (singCand in TextUtilities.spanishSingularCandidateKeys(analysis)) {
                    seedByAccentInsensitiveKey[singCand]?.let { return it }
                    seedBySlashPartKey[singCand]?.let { return it }
                }
            }
            for (part in analysis.slashVariantKeys) {
                seedBySlashPartKey[part]?.let { return it }
                seedBySlashPartKey[TextUtilities.spanishDedupeKey(part)]?.let { return it }
            }
            if (analysis.accentInsensitiveKey == "esperana") {
                seedByAccentInsensitiveKey["esperanza"]?.let { return it }
            }
            return null
        }
    }

    private fun buildSpanishMatcher(contents: List<ContentEntity>): SeedSpanishMatcher {
        val seedByCanonicalKey = mutableMapOf<String, String>()
        val seedByDedupeKey = mutableMapOf<String, String>()
        val seedByAccentInsensitiveKey = mutableMapOf<String, String>()
        val seedBySlashPartKey = mutableMapOf<String, String>()

        contents.asSequence().filter { it.languageCode != "fa" }.forEach { seedEs ->
            seedByCanonicalKey.putIfAbsent(seedEs.canonicalKey, seedEs.conceptId)
            val dedupeKey = TextUtilities.spanishDedupeKey(seedEs.text)
            if (dedupeKey.isNotBlank()) {
                seedByDedupeKey.putIfAbsent(dedupeKey, seedEs.conceptId)
            }
            val analysis = TextUtilities.analyzeSpanishHeadword(seedEs.text)
            if (analysis.accentInsensitiveKey.isNotBlank()) {
                seedByAccentInsensitiveKey.putIfAbsent(analysis.accentInsensitiveKey, seedEs.conceptId)
            }
            analysis.slashVariantKeys.forEach { part ->
                if (part.isNotBlank()) {
                    seedBySlashPartKey.putIfAbsent(part, seedEs.conceptId)
                    seedBySlashPartKey.putIfAbsent(TextUtilities.spanishDedupeKey(part), seedEs.conceptId)
                }
            }
        }
        return SeedSpanishMatcher(seedByCanonicalKey, seedByDedupeKey, seedByAccentInsensitiveKey, seedBySlashPartKey)
    }

    private fun isPracticedState(state: LearningStateEntity): Boolean =
        state.lastReviewedDay != null || state.stage != Stage.DAILY || state.sm2Repetitions > 0 || state.fsrsReps > 0

    private fun migrateDuplicateLearningAndDifficultyStates(
        duplicateToTargetSeedMap: Map<String, String?>,
        existingLearningStates: List<LearningStateEntity>,
        existingDiffStates: List<DifficultyStateEntity>,
        existingUserCardStates: List<UserCardStateEntity>,
        practicedLearningKeys: MutableSet<Pair<String, CardDirection>>,
        migratedLearningStates: MutableMap<Pair<String, CardDirection>, LearningStateEntity>,
        migratedDiffStates: MutableMap<Pair<String, CardDirection>, DifficultyStateEntity>,
        migratedUserCardStates: MutableMap<Pair<String, CardDirection>, UserCardStateEntity>
    ) {
        val existingLearningByKey = existingLearningStates.associateBy { it.conceptId to it.direction }.toMutableMap()
        val existingDiffByKey = existingDiffStates.associateBy { it.conceptId to it.direction }.toMutableMap()
        val existingUcsByKey = existingUserCardStates.associateBy { it.conceptId to it.direction }.toMutableMap()

        for ((dupId, targetSeedId) in duplicateToTargetSeedMap) {
            if (targetSeedId == null) continue
            for (dir in listOf(CardDirection.NORMAL, CardDirection.REVERSE)) {
                val dupKey = dupId to dir
                val targetKey = targetSeedId to dir
                val dupLearning = existingLearningByKey[dupKey]
                val targetLearning = existingLearningByKey[targetKey]
                if (dupLearning != null && isPracticedState(dupLearning)) {
                    val shouldReplaceLearning = targetLearning == null ||
                        !isPracticedState(targetLearning) ||
                        dupLearning.updatedAt > targetLearning.updatedAt ||
                        (dupLearning.updatedAt == targetLearning.updatedAt && (
                            dupLearning.stage.ordinal > targetLearning.stage.ordinal ||
                                dupLearning.sm2Repetitions > targetLearning.sm2Repetitions ||
                                dupLearning.fsrsReps > targetLearning.fsrsReps
                            ))
                    if (shouldReplaceLearning) {
                        val migrated = dupLearning.copy(
                            id = targetLearning?.id ?: UUID.randomUUID().toString(),
                            conceptId = targetSeedId
                        )
                        existingLearningByKey[targetKey] = migrated
                        migratedLearningStates[targetKey] = migrated
                        practicedLearningKeys.add(targetKey)
                    }
                }

                val dupDiff = existingDiffByKey[dupKey]
                val targetDiff = existingDiffByKey[targetKey]
                if (dupDiff != null && (targetDiff == null || dupDiff.current.ordinal > targetDiff.current.ordinal)) {
                    val migratedDiff = dupDiff.copy(
                        id = targetDiff?.id ?: UUID.randomUUID().toString(),
                        conceptId = targetSeedId,
                        hasReachedVeryHard = (targetDiff?.hasReachedVeryHard == true) ||
                            dupDiff.hasReachedVeryHard ||
                            dupDiff.current == VocabularyDifficulty.VERY_HARD
                    )
                    existingDiffByKey[targetKey] = migratedDiff
                    migratedDiffStates[targetKey] = migratedDiff
                }

                if (dir == CardDirection.NORMAL) {
                    val dupUcs = existingUcsByKey[dupKey]
                    val targetUcs = existingUcsByKey[targetKey]
                    if (dupUcs != null) {
                        val dupBetter = targetUcs == null ||
                            dupUcs.stage.ordinal > targetUcs.stage.ordinal ||
                            (dupUcs.stage == targetUcs.stage && dupUcs.lastAttemptAt > targetUcs.lastAttemptAt)
                        val baseUcs = if (dupBetter) dupUcs else targetUcs!!
                        val mergedUcs = baseUcs.copy(
                            id = targetUcs?.id ?: dupUcs.id,
                            conceptId = targetSeedId,
                            hasReachedVeryHard = (targetUcs?.hasReachedVeryHard == true) || dupUcs.hasReachedVeryHard,
                            totalReviews = maxOf(targetUcs?.totalReviews ?: 0, dupUcs.totalReviews),
                            totalCorrect = maxOf(targetUcs?.totalCorrect ?: 0, dupUcs.totalCorrect),
                            lapses = maxOf(targetUcs?.lapses ?: 0, dupUcs.lapses),
                            rev = maxOf(targetUcs?.rev ?: 0L, dupUcs.rev) + 1L,
                            updatedAt = maxOf(targetUcs?.updatedAt ?: 0L, dupUcs.updatedAt),
                            deletedAt = null
                        )
                        existingUcsByKey[targetKey] = mergedUcs
                        migratedUserCardStates[targetKey] = mergedUcs
                    }
                }
            }
        }
    }

    private fun migrateDuplicateFocusConcepts(
        duplicateToTargetSeedMap: Map<String, String?>,
        existingFocusConcepts: List<FocusConceptEntity>
    ): List<FocusConceptEntity> {
        val existingFocusByConcept = existingFocusConcepts.associateBy { it.conceptId }.toMutableMap()
        val migratedFocusConcepts = mutableListOf<FocusConceptEntity>()
        for ((dupId, targetSeedId) in duplicateToTargetSeedMap) {
            if (targetSeedId == null) continue
            val dupFocus = existingFocusByConcept[dupId] ?: continue
            if (dupFocus.isFocused) {
                val targetFocus = existingFocusByConcept[targetSeedId]
                if (targetFocus == null || !targetFocus.isFocused || dupFocus.priority > targetFocus.priority) {
                    val merged = dupFocus.copy(
                        conceptId = targetSeedId,
                        isFocused = true,
                        priority = maxOf(dupFocus.priority, targetFocus?.priority ?: 1),
                        note = targetFocus?.note?.takeIf { it.isNotBlank() } ?: dupFocus.note,
                        updatedAt = maxOf(dupFocus.updatedAt, targetFocus?.updatedAt ?: 0L)
                    )
                    existingFocusByConcept[targetSeedId] = merged
                    migratedFocusConcepts.add(merged)
                }
            }
        }
        return migratedFocusConcepts
    }

    private fun buildConceptsToUpdate(
        concepts: List<ConceptEntity>,
        existingConceptsMap: Map<String, ConceptEntity>,
        activeExistingConceptIds: Set<String>,
        localMergePrimaryIds: Set<String>,
        seedEsFullTextById: Map<String, String>
    ): List<ConceptEntity> = concepts.mapNotNull { seedConcept ->
        val existing = existingConceptsMap[seedConcept.id]
        if (existing != null && seedConcept.id in activeExistingConceptIds) {
            val preserveMergedPrimary = seedConcept.id in localMergePrimaryIds
            val newCatId = seedConcept.categoryId ?: existing.categoryId
            val newPriorityStage = seedConcept.priorityStage ?: existing.priorityStage
            val newFullText = if (preserveMergedPrimary && !existing.fullText.isNullOrBlank()) {
                existing.fullText
            } else {
                seedEsFullTextById[seedConcept.id] ?: existing.fullText
            }
            if (newCatId != existing.categoryId ||
                existing.entryType != seedConcept.entryType ||
                existing.grammarRole != seedConcept.grammarRole ||
                existing.isNegative != seedConcept.isNegative ||
                existing.scope != "global" ||
                newPriorityStage != existing.priorityStage ||
                existing.languageCode != "es" ||
                newFullText != existing.fullText
            ) {
                existing.copy(
                    categoryId = newCatId,
                    entryType = seedConcept.entryType,
                    grammarRole = seedConcept.grammarRole,
                    isNegative = seedConcept.isNegative,
                    scope = "global",
                    priorityStage = newPriorityStage,
                    languageCode = "es",
                    fullText = newFullText
                )
            } else {
                null
            }
        } else {
            null
        }
    }

    private fun buildMergedSeedContents(
        contents: List<ContentEntity>,
        existingContentsByConceptAll: Map<String, List<ContentEntity>>,
        activeExistingConceptIds: Set<String>,
        localMergePrimaryIds: Set<String>,
        extraSeedFaFromRedirectedDups: Map<String, List<ContentEntity>>,
        seedConceptIds: Set<String>
    ): List<ContentEntity> {
        val existingContentsByConcept = existingContentsByConceptAll.filterKeys { it in activeExistingConceptIds }
        val legacyNoteRegex = Regex("""^[\d۰-۹\s.،؛مترادفابعادزیادماشینحجمموتور]+$""")
        val numberedArtifactRegex = Regex("""[۰-۹0-9]+\.""")

        val mergedSeedContentsBase = contents.map { seedContent ->
            val preserveMergedPrimary = seedContent.conceptId in localMergePrimaryIds
            if (seedContent.languageCode != "fa") {
                val existingSource = existingContentsByConcept[seedContent.conceptId]?.firstOrNull { it.languageCode != "fa" }
                if (preserveMergedPrimary && existingSource != null) {
                    existingSource
                } else {
                    val existingNote = existingSource?.note?.takeIf { it.isNotBlank() }
                    val isCorruptedOrAutoGeneratedNote = existingNote != null && (
                        existingNote.contains("فرم جمع:") ||
                        existingNote.contains("توضیح جداشده") ||
                        existingNote.contains("حرف تعریف el در مفرد") ||
                        existingNote.contains("نقش/توضیح:") ||
                        existingNote.trim() == "صفت" ||
                        existingNote.trim() == "30-35" ||
                        numberedArtifactRegex.containsMatchIn(existingNote) ||
                        legacyNoteRegex.matches(existingNote.trim())
                    )
                    if (existingNote != null && !isCorruptedOrAutoGeneratedNote) {
                        val combinedNote = TextUtilities.mergeNotesWithPluralSupport(existingNote, seedContent.note)
                        seedContent.copy(note = combinedNote)
                    } else {
                        seedContent
                    }
                }
            } else {
                seedContent
            }
        }.toMutableList()

        if (localMergePrimaryIds.isNotEmpty() || extraSeedFaFromRedirectedDups.isNotEmpty()) {
            val baseByConcept = mergedSeedContentsBase.groupBy { it.conceptId }.toMutableMap()
            val preservedExtras = mutableListOf<ContentEntity>()
            for (primaryId in (localMergePrimaryIds + extraSeedFaFromRedirectedDups.keys).distinct()) {
                if (primaryId !in seedConceptIds) continue
                val currentList = baseByConcept[primaryId]?.toMutableList() ?: continue
                val existingFaList = existingContentsByConcept[primaryId]
                    .orEmpty()
                    .filter { it.languageCode.equals("fa", ignoreCase = true) }
                val extraFaList = extraSeedFaFromRedirectedDups[primaryId].orEmpty()
                val seenFaKeys = currentList
                    .filter { it.languageCode.equals("fa", ignoreCase = true) }
                    .map { TextUtilities.persianDedupeKey(it.text) }
                    .filter { it.isNotBlank() }
                    .toMutableSet()
                var nextFaIdx = (currentList.filter { it.languageCode.equals("fa", ignoreCase = true) }
                    .maxOfOrNull { it.translationIndex } ?: -1) + 1
                for (faItem in (existingFaList + extraFaList)) {
                    val fk = TextUtilities.persianDedupeKey(faItem.text)
                    if (fk.isNotBlank() && seenFaKeys.add(fk)) {
                        preservedExtras.add(faItem.copy(conceptId = primaryId, translationIndex = nextFaIdx++))
                    }
                }
            }
            mergedSeedContentsBase.addAll(preservedExtras)
        }
        return mergedSeedContentsBase
    }
}
