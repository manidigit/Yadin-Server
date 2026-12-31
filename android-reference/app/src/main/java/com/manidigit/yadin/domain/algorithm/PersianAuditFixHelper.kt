package com.manidigit.yadin.domain.algorithm

import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.dao.TranslationDao
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
import com.manidigit.yadin.domain.model.AuditActionDetail
import com.manidigit.yadin.domain.model.AuditActionType
import com.manidigit.yadin.domain.model.AuditReviewItem
import com.manidigit.yadin.domain.model.AuditUserDecision
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import java.util.UUID

/**
 * Transactional fix and merge applier for in-app Persian (`fa`) library audit.
 * Preserves progress across merged duplicates, cleans non-duplicate entries, and repoints
 * translations, review history, and concept relations safely.
 */
internal object PersianAuditFixHelper {

    suspend fun applyModifiedFaReviewItems(
        database: YadinDatabase,
        conceptDao: ConceptDao,
        learningDao: LearningDao,
        modifiedFaItems: List<AuditReviewItem>,
        explicitMergeTargets: Map<String, String>
    ): Pair<Int, List<AuditActionDetail>> {
        val actions = mutableListOf<AuditActionDetail>()
        var cleanedCount = 0
        val toEdit = modifiedFaItems.filter { it.conceptId !in explicitMergeTargets }
        if (toEdit.isEmpty()) return 0 to emptyList()

        val now = System.currentTimeMillis()
        val translationDao = database.translationDao()
        database.withTransaction {
            for (item in toEdit) {
                val fa = conceptDao.getConceptById(item.conceptId) ?: continue
                if (!fa.languageCode.equals("fa", ignoreCase = true)) continue
                val cleanWord = PersianHygieneEngine.normalizePersianDisplay(item.suggestedWord).take(1024)
                if (cleanWord.isEmpty()) continue
                val classified = PersianDifficultyClassifier.classify(
                    text = cleanWord,
                    entryType = fa.entryType,
                    grammarRole = fa.grammarRole,
                    isNegative = fa.isNegative
                )
                val newType = runCatching { EntryType.valueOf(classified.entryType) }.getOrDefault(fa.entryType)
                conceptDao.updateConcept(
                    fa.copy(
                        fullText = cleanWord,
                        entryType = if (fa.entryType == EntryType.WORD && newType != EntryType.WORD) newType else fa.entryType,
                        priorityStage = fa.priorityStage ?: classified.priorityStage,
                        updatedAt = now
                    )
                )
                refreshUnpracticedFaDifficulty(learningDao, fa.id, classified.defaultDifficulty, now)

                val extraNote = item.suggestedNote?.trim()?.takeIf { it.isNotEmpty() }
                if (extraNote != null) {
                    val links = translationDao.getTranslationsByFaId(fa.id).filter { it.deletedAt == null }
                    if (links.isNotEmpty()) {
                        val updatedLinks = links.map { tr ->
                            val mergedNote = TextUtilities.mergeNotesWithPluralSupport(tr.note, extraNote)
                            tr.copy(note = mergedNote, updatedAt = now)
                        }
                        translationDao.upsertTranslations(updatedLinks)
                    }
                }
                cleanedCount++
                actions.add(
                    AuditActionDetail(
                        originalText = item.originalWord,
                        cleanedText = cleanWord,
                        actionType = if (extraNote != null || item.userDecision == AuditUserDecision.MOVE_TO_NOTE) {
                            AuditActionType.NOTE_EXTRACTED
                        } else {
                            AuditActionType.CLEANED
                        },
                        description = PersianLibraryAuditHelper.tr(
                            "اصلاح دستی کلمه فارسی: ${item.reason}",
                            "Manual Persian word edit: ${item.reason}"
                        )
                    )
                )
            }
        }
        return cleanedCount to actions
    }

    suspend fun applyPersianAuditFixes(
        database: YadinDatabase,
        conceptDao: ConceptDao,
        learningDao: LearningDao,
        reviewSessionDao: ReviewSessionDao,
        explicitMergeTargets: Map<String, String>,
        skippedReviewEditIds: Set<String>
    ): PersianLibraryAuditHelper.PersianFixOutcome {
        val faConcepts = conceptDao.getConceptsByLanguage("fa").filter { it.active }
        if (faConcepts.isEmpty()) {
            return PersianLibraryAuditHelper.PersianFixOutcome(0, 0, 0, emptyList())
        }

        val translationDao = database.translationDao()
        val allTranslations = translationDao.getAllActiveTranslations()
        val esConceptsById = conceptDao.getAllConcepts().filter { it.active }.associateBy { it.id }
        val activeTrByFa = allTranslations
            .filter { esConceptsById.containsKey(it.esId) }
            .groupBy { it.faId }
        val learningByConcept = learningDao.getAllLearningStates().groupBy { it.conceptId }
        val diffByConcept = learningDao.getAllDifficultyStates().groupBy { it.conceptId }
        val userCardStatesByConcept = database.userCardStateDao().getAllActiveStates().groupBy { it.conceptId }
        val focusByConcept = database.focusConceptDao().getAllFocusConcepts().associateBy { it.conceptId }

        val working = faConcepts.map { fa ->
            val raw = fa.fullText.orEmpty()
            val prep = PersianHygieneEngine.preprocess(raw, fa.entryType)
            val links = activeTrByFa[fa.id].orEmpty()
            val esPreview = links.mapNotNull { esConceptsById[it.esId]?.fullText }.distinct().take(3).joinToString("، ")
            PersianLibraryAuditHelper.FaWorkingItem(
                concept = fa,
                rawText = raw,
                prep = prep,
                esLinks = links,
                esPreview = esPreview,
                learningStates = learningByConcept[fa.id].orEmpty(),
                difficultyStates = diffByConcept[fa.id].orEmpty()
            )
        }
        val workingById = working.associateBy { it.concept.id }

        val combinedGroups = working
            .filter { it.prep.normalizedKey.isNotEmpty() && it.prep.status != PersianHygieneEngine.Status.REJECTED_NOISE }
            .groupBy { it.concept.scope to it.prep.normalizedKey }
            .values
            .filter { it.size > 1 }
            .map { it.toMutableList() }
            .toMutableList()

        val groupIdxById = HashMap<String, Int>()
        combinedGroups.forEachIndexed { idx, grp ->
            grp.forEach { groupIdxById[it.concept.id] = idx }
        }

        val autoMergeCanonicalByGroupPrimary = collectZwnjMergeGroups(
            working = working,
            esConceptsById = esConceptsById,
            combinedGroups = combinedGroups,
            groupIdxById = groupIdxById
        )

        val explicitPrimaries = collectExplicitMergeTargets(
            explicitMergeTargets = explicitMergeTargets,
            workingById = workingById,
            combinedGroups = combinedGroups,
            groupIdxById = groupIdxById
        )

        val mergeGroups = combinedGroups.filter { it.size > 1 }
        val mergedMemberIds = groupIdxById.keys.toSet()

        val actions = mutableListOf<AuditActionDetail>()
        var mergedCount = 0
        var cleanedCount = 0

        val now = System.currentTimeMillis()
        val conceptsToUpdate = mutableListOf<ConceptEntity>()
        val learningToUpsert = mutableListOf<LearningStateEntity>()
        val diffToUpsert = mutableListOf<DifficultyStateEntity>()
        val ucsToUpsert = mutableListOf<UserCardStateEntity>()
        val focusToUpsert = mutableListOf<FocusConceptEntity>()
        val redirectPairs = mutableListOf<Pair<List<String>, String>>()
        val dupFaIdsToDelete = mutableListOf<String>()
        val extractedNoteByPrimaryFa = HashMap<String, String>()

        for (group in mergeGroups) {
            val primary = group.firstOrNull { it.concept.id in explicitPrimaries }
                ?: PersianLibraryAuditHelper.selectPrimaryFa(group)
            val duplicates = group.filter { it.concept.id != primary.concept.id }
            val dupIds = duplicates.map { it.concept.id }

            val targetText = (autoMergeCanonicalByGroupPrimary[primary.concept.id]
                ?: primary.prep.headword.ifBlank { PersianHygieneEngine.normalizePersianDisplay(primary.rawText) })
                .ifBlank { primary.rawText }.take(1024)
            val classified = PersianDifficultyClassifier.classify(
                text = targetText,
                entryType = primary.concept.entryType,
                grammarRole = primary.concept.grammarRole,
                isNegative = primary.concept.isNegative
            )
            val resolvedType = runCatching { EntryType.valueOf(classified.entryType) }
                .getOrDefault(primary.concept.entryType)

            conceptsToUpdate.add(
                primary.concept.copy(
                    fullText = targetText,
                    entryType = if (primary.concept.entryType == EntryType.WORD && resolvedType != EntryType.WORD) resolvedType else primary.concept.entryType,
                    priorityStage = primary.concept.priorityStage ?: classified.priorityStage,
                    grammarRole = primary.concept.grammarRole ?: group.firstNotNullOfOrNull { it.concept.grammarRole },
                    isNegative = primary.concept.isNegative || group.any { it.concept.isNegative },
                    updatedAt = now
                )
            )

            val combinedNotes = group.mapNotNull { it.prep.extractedNote?.takeIf(String::isNotBlank) }.distinct()
            if (combinedNotes.isNotEmpty()) {
                extractedNoteByPrimaryFa[primary.concept.id] = combinedNotes.joinToString("؛ ")
            }

            mergeDirectionStatesForGroup(
                group = group,
                primary = primary,
                defaultDifficulty = classified.defaultDifficulty,
                userCardStatesByConcept = userCardStatesByConcept,
                learningToUpsert = learningToUpsert,
                diffToUpsert = diffToUpsert,
                ucsToUpsert = ucsToUpsert,
                now = now
            )

            val focusEntries = group.mapNotNull { focusByConcept[it.concept.id] }.filter { it.isFocused }
            if (focusEntries.isNotEmpty()) {
                val primFocus = focusByConcept[primary.concept.id]
                focusToUpsert.add(
                    FocusConceptEntity(
                        conceptId = primary.concept.id,
                        isFocused = true,
                        priority = maxOf(focusEntries.maxOf { it.priority }, primFocus?.priority ?: 1),
                        note = primFocus?.note?.takeIf { it.isNotBlank() }
                            ?: focusEntries.firstNotNullOfOrNull { it.note?.takeIf { n -> n.isNotBlank() } },
                        createdAt = primFocus?.createdAt ?: now,
                        updatedAt = now
                    )
                )
            }

            redirectPairs.add(dupIds to primary.concept.id)
            dupFaIdsToDelete.addAll(dupIds)
            mergedCount += dupIds.size

            val originalForms = PersianHygieneEngine.formatDuplicateGroupLabel(
                group.map { it.rawText },
                english = PersianLibraryAuditHelper.isEnglish()
            )
            actions.add(
                AuditActionDetail(
                    originalText = originalForms,
                    cleanedText = targetText,
                    actionType = AuditActionType.MERGED,
                    description = PersianLibraryAuditHelper.tr(
                        "ادغام ${dupIds.size + 1} کلمه فارسی تکراری به «$targetText» و تجمیع لینک‌ها",
                        "Merged ${dupIds.size + 1} duplicate Persian words into «$targetText»"
                    )
                )
            )
        }

        cleanedCount = collectSingleConceptCleans(
            working = working,
            mergedMemberIds = mergedMemberIds,
            skippedReviewEditIds = skippedReviewEditIds,
            conceptsToUpdate = conceptsToUpdate,
            extractedNoteByPrimaryFa = extractedNoteByPrimaryFa,
            diffToUpsert = diffToUpsert,
            actions = actions,
            now = now
        )

        if (conceptsToUpdate.isEmpty() && dupFaIdsToDelete.isEmpty() && extractedNoteByPrimaryFa.isEmpty()) {
            return PersianLibraryAuditHelper.PersianFixOutcome(faConcepts.size, 0, 0, emptyList())
        }

        persistFixesInTransaction(
            database = database,
            conceptDao = conceptDao,
            learningDao = learningDao,
            reviewSessionDao = reviewSessionDao,
            translationDao = translationDao,
            redirectPairs = redirectPairs,
            extractedNoteByPrimaryFa = extractedNoteByPrimaryFa,
            conceptsToUpdate = conceptsToUpdate,
            learningToUpsert = learningToUpsert,
            diffToUpsert = diffToUpsert,
            ucsToUpsert = ucsToUpsert,
            focusToUpsert = focusToUpsert,
            dupFaIdsToDelete = dupFaIdsToDelete,
            now = now
        )

        return PersianLibraryAuditHelper.PersianFixOutcome(
            totalScanned = faConcepts.size,
            mergedCount = mergedCount,
            cleanedCount = cleanedCount,
            actions = actions
        )
    }

    private fun collectZwnjMergeGroups(
        working: List<PersianLibraryAuditHelper.FaWorkingItem>,
        esConceptsById: Map<String, ConceptEntity>,
        combinedGroups: MutableList<MutableList<PersianLibraryAuditHelper.FaWorkingItem>>,
        groupIdxById: HashMap<String, Int>
    ): HashMap<String, String> {
        val autoMergeCanonicalByGroupPrimary = HashMap<String, String>()
        val zwnjAutoCandidates = working
            .filter { it.prep.zwnjCollapsedKey.isNotEmpty() && it.prep.status != PersianHygieneEngine.Status.REJECTED_NOISE }
            .groupBy { it.concept.scope to it.prep.zwnjCollapsedKey }
            .values
            .filter { cluster ->
                cluster.size > 1 && cluster.map { it.prep.normalizedKey }.distinct().size > 1
            }

        for (cluster in zwnjAutoCandidates) {
            val primary = PersianLibraryAuditHelper.selectPrimaryFa(cluster)
            val primEsTexts = primary.esLinks.mapNotNull { esConceptsById[it.esId]?.fullText }
            for (secondary in cluster) {
                if (secondary.concept.id == primary.concept.id) continue
                val secEsTexts = secondary.esLinks.mapNotNull { esConceptsById[it.esId]?.fullText }
                val decision = PersianHygieneEngine.resolveZwnjPairVerdict(
                    textA = primary.prep.headword.ifBlank { primary.rawText },
                    esLinksA = primEsTexts,
                    textB = secondary.prep.headword.ifBlank { secondary.rawText },
                    esLinksB = secEsTexts
                )
                if (decision.verdict != PersianHygieneEngine.ZwnjVerdict.AUTO_MERGE) continue
                if (!decision.canonicalForm.isNullOrBlank()) {
                    autoMergeCanonicalByGroupPrimary[primary.concept.id] = decision.canonicalForm
                }
                mergeIntoCombinedGroups(primary, secondary, combinedGroups, groupIdxById)
            }
        }
        return autoMergeCanonicalByGroupPrimary
    }

    private fun collectExplicitMergeTargets(
        explicitMergeTargets: Map<String, String>,
        workingById: Map<String, PersianLibraryAuditHelper.FaWorkingItem>,
        combinedGroups: MutableList<MutableList<PersianLibraryAuditHelper.FaWorkingItem>>,
        groupIdxById: HashMap<String, Int>
    ): HashSet<String> {
        val explicitPrimaries = HashSet<String>()
        for ((secId, primId) in explicitMergeTargets) {
            if (secId == primId) continue
            val secItem = workingById[secId] ?: continue
            val primItem = workingById[primId] ?: continue
            if (secItem.concept.scope != primItem.concept.scope) continue
            explicitPrimaries.add(primId)
            mergeIntoCombinedGroups(primItem, secItem, combinedGroups, groupIdxById)
        }
        return explicitPrimaries
    }

    private fun mergeIntoCombinedGroups(
        primary: PersianLibraryAuditHelper.FaWorkingItem,
        secondary: PersianLibraryAuditHelper.FaWorkingItem,
        combinedGroups: MutableList<MutableList<PersianLibraryAuditHelper.FaWorkingItem>>,
        groupIdxById: HashMap<String, Int>
    ) {
        val secIdx = groupIdxById[secondary.concept.id]
        val primIdx = groupIdxById[primary.concept.id]
        when {
            secIdx == null && primIdx == null -> {
                val newIdx = combinedGroups.size
                combinedGroups.add(mutableListOf(primary, secondary))
                groupIdxById[primary.concept.id] = newIdx
                groupIdxById[secondary.concept.id] = newIdx
            }
            secIdx == null && primIdx != null -> {
                if (combinedGroups[primIdx].none { it.concept.id == secondary.concept.id }) {
                    combinedGroups[primIdx].add(secondary)
                }
                groupIdxById[secondary.concept.id] = primIdx
            }
            secIdx != null && primIdx == null -> {
                if (combinedGroups[secIdx].none { it.concept.id == primary.concept.id }) {
                    combinedGroups[secIdx].add(primary)
                }
                groupIdxById[primary.concept.id] = secIdx
            }
            secIdx != null && primIdx != null && secIdx != primIdx -> {
                val target = combinedGroups[primIdx]
                val source = combinedGroups[secIdx]
                for (m in source) {
                    if (target.none { it.concept.id == m.concept.id }) target.add(m)
                    groupIdxById[m.concept.id] = primIdx
                }
                source.clear()
            }
        }
    }

    private fun mergeDirectionStatesForGroup(
        group: List<PersianLibraryAuditHelper.FaWorkingItem>,
        primary: PersianLibraryAuditHelper.FaWorkingItem,
        defaultDifficulty: VocabularyDifficulty,
        userCardStatesByConcept: Map<String, List<UserCardStateEntity>>,
        learningToUpsert: MutableList<LearningStateEntity>,
        diffToUpsert: MutableList<DifficultyStateEntity>,
        ucsToUpsert: MutableList<UserCardStateEntity>,
        now: Long
    ) {
        for (dir in CardDirection.entries) {
            val lsAll = group.flatMap { it.learningStates }.filter { it.direction == dir }
            val bestLs = lsAll.maxWithOrNull(
                compareBy<LearningStateEntity> { PersianLibraryAuditHelper.stageRank(it.stage) }
                    .thenBy { it.sm2Repetitions }
                    .thenBy { it.fsrsReps }
                    .thenBy { it.updatedAt }
            )
            if (bestLs != null) {
                val existingPrimLs = primary.learningStates.firstOrNull { it.direction == dir }
                learningToUpsert.add(
                    bestLs.copy(
                        id = existingPrimLs?.id ?: UUID.randomUUID().toString(),
                        conceptId = primary.concept.id,
                        updatedAt = now
                    )
                )
            }

            val dsAll = group.flatMap { it.difficultyStates }.filter { it.direction == dir }
            val highestDs = dsAll.maxWithOrNull(
                compareBy<DifficultyStateEntity> { it.current.ordinal }
                    .thenBy { if (it.conceptId == primary.concept.id) 1 else 0 }
            )
            val existingPrimDs = primary.difficultyStates.firstOrNull { it.direction == dir }
            if (highestDs != null) {
                val anyVeryHard = dsAll.any { it.hasReachedVeryHard || it.current == VocabularyDifficulty.VERY_HARD }
                val bestPracticed = lsAll.any { it.lastReviewedDay != null || it.sm2Repetitions > 0 || it.fsrsReps > 0 }
                val finalDiff = if (dir == CardDirection.REVERSE && !bestPracticed && dsAll.all { it.consecutiveCorrect == 0 && it.consecutiveWrong == 0 && !it.hasReachedVeryHard }) {
                    defaultDifficulty
                } else {
                    highestDs.current
                }
                diffToUpsert.add(
                    highestDs.copy(
                        id = existingPrimDs?.id ?: UUID.randomUUID().toString(),
                        conceptId = primary.concept.id,
                        current = finalDiff,
                        hasReachedVeryHard = anyVeryHard || finalDiff == VocabularyDifficulty.VERY_HARD,
                        updatedAt = now
                    )
                )
            } else if (dir == CardDirection.REVERSE) {
                diffToUpsert.add(
                    DifficultyStateEntity(
                        id = UUID.randomUUID().toString(),
                        conceptId = primary.concept.id,
                        direction = CardDirection.REVERSE,
                        current = defaultDifficulty,
                        hasReachedVeryHard = defaultDifficulty == VocabularyDifficulty.VERY_HARD,
                        updatedAt = now
                    )
                )
            }

            val ucsAll = group.flatMap { userCardStatesByConcept[it.concept.id].orEmpty() }.filter { it.direction == dir }
            if (ucsAll.isNotEmpty()) {
                val bestUcs = ucsAll.maxWithOrNull(
                    compareBy<UserCardStateEntity> { PersianLibraryAuditHelper.stageRank(it.stage) }
                        .thenBy { it.sm2Repetitions }
                        .thenBy { it.fsrsReps }
                        .thenBy { it.lastAttemptAt }
                        .thenBy { it.updatedAt }
                )!!
                val primUcs = userCardStatesByConcept[primary.concept.id].orEmpty().firstOrNull { it.direction == dir }
                val anyUcsVH = ucsAll.any { it.hasReachedVeryHard || it.difficulty == VocabularyDifficulty.VERY_HARD }
                val maxUcsDiff = ucsAll.maxBy { it.difficulty.ordinal }.difficulty
                ucsToUpsert.add(
                    bestUcs.copy(
                        id = primUcs?.id ?: bestUcs.id,
                        conceptId = primary.concept.id,
                        difficulty = if (bestUcs.difficulty.ordinal >= maxUcsDiff.ordinal) bestUcs.difficulty else maxUcsDiff,
                        hasReachedVeryHard = anyUcsVH,
                        totalReviews = maxOf(primUcs?.totalReviews ?: 0, ucsAll.maxOf { it.totalReviews }),
                        totalCorrect = maxOf(primUcs?.totalCorrect ?: 0, ucsAll.maxOf { it.totalCorrect }),
                        lapses = maxOf(primUcs?.lapses ?: 0, ucsAll.maxOf { it.lapses }),
                        rev = maxOf(primUcs?.rev ?: 0L, ucsAll.maxOf { it.rev }) + 1L,
                        updatedAt = now,
                        deletedAt = null
                    )
                )
            }
        }
    }

    private fun collectSingleConceptCleans(
        working: List<PersianLibraryAuditHelper.FaWorkingItem>,
        mergedMemberIds: Set<String>,
        skippedReviewEditIds: Set<String>,
        conceptsToUpdate: MutableList<ConceptEntity>,
        extractedNoteByPrimaryFa: HashMap<String, String>,
        diffToUpsert: MutableList<DifficultyStateEntity>,
        actions: MutableList<AuditActionDetail>,
        now: Long
    ): Int {
        var cleanedCount = 0
        for (item in working) {
            if (item.concept.id in mergedMemberIds || item.concept.id in skippedReviewEditIds) continue
            if (item.prep.status != PersianHygieneEngine.Status.CLEAN || !item.prep.isModified) continue
            val cleanText = item.prep.headword.take(1024)
            if (cleanText.isEmpty()) continue
            val classified = PersianDifficultyClassifier.classify(
                text = cleanText,
                entryType = item.concept.entryType,
                grammarRole = item.concept.grammarRole,
                isNegative = item.concept.isNegative
            )
            val resolvedType = runCatching { EntryType.valueOf(classified.entryType) }
                .getOrDefault(item.concept.entryType)
            conceptsToUpdate.add(
                item.concept.copy(
                    fullText = cleanText,
                    entryType = if (item.concept.entryType == EntryType.WORD && resolvedType != EntryType.WORD) resolvedType else item.concept.entryType,
                    priorityStage = item.concept.priorityStage ?: classified.priorityStage,
                    updatedAt = now
                )
            )
            if (!item.prep.extractedNote.isNullOrBlank()) {
                extractedNoteByPrimaryFa[item.concept.id] = item.prep.extractedNote
            }
            val revLs = item.learningStates.firstOrNull { it.direction == CardDirection.REVERSE }
            val isUnpracticed = revLs == null || (revLs.lastReviewedDay == null && revLs.sm2Repetitions == 0 && revLs.fsrsReps == 0 && revLs.stage == Stage.DAILY)
            val revDs = item.difficultyStates.firstOrNull { it.direction == CardDirection.REVERSE }
            if (revDs == null) {
                diffToUpsert.add(
                    DifficultyStateEntity(
                        id = UUID.randomUUID().toString(),
                        conceptId = item.concept.id,
                        direction = CardDirection.REVERSE,
                        current = classified.defaultDifficulty,
                        hasReachedVeryHard = classified.defaultDifficulty == VocabularyDifficulty.VERY_HARD,
                        updatedAt = now
                    )
                )
            } else if (isUnpracticed && revDs.consecutiveCorrect == 0 && revDs.consecutiveWrong == 0 && !revDs.hasReachedVeryHard) {
                diffToUpsert.add(
                    revDs.copy(
                        current = classified.defaultDifficulty,
                        hasReachedVeryHard = classified.defaultDifficulty == VocabularyDifficulty.VERY_HARD,
                        updatedAt = now
                    )
                )
            }
            cleanedCount++
            actions.add(
                AuditActionDetail(
                    originalText = item.rawText,
                    cleanedText = cleanText,
                    actionType = if (item.prep.extractedNote != null) AuditActionType.NOTE_EXTRACTED else AuditActionType.CLEANED,
                    description = if (item.prep.extractedNote != null) {
                        PersianLibraryAuditHelper.tr(
                            "اصلاح کلمه فارسی و انتقال برچسب «${item.prep.extractedNote}» به یادداشت",
                            "Cleaned Persian word and moved «${item.prep.extractedNote}» to note"
                        )
                    } else {
                        PersianLibraryAuditHelper.tr("پالایش نگارش کلمه فارسی", "Cleaned Persian word orthography")
                    }
                )
            )
        }
        return cleanedCount
    }

    private suspend fun persistFixesInTransaction(
        database: YadinDatabase,
        conceptDao: ConceptDao,
        learningDao: LearningDao,
        reviewSessionDao: ReviewSessionDao,
        translationDao: TranslationDao,
        redirectPairs: List<Pair<List<String>, String>>,
        extractedNoteByPrimaryFa: Map<String, String>,
        conceptsToUpdate: List<ConceptEntity>,
        learningToUpsert: List<LearningStateEntity>,
        diffToUpsert: List<DifficultyStateEntity>,
        ucsToUpsert: List<UserCardStateEntity>,
        focusToUpsert: List<FocusConceptEntity>,
        dupFaIdsToDelete: List<String>,
        now: Long
    ) {
        val conceptRelationDao = database.conceptRelationDao()
        val focusConceptDao = database.focusConceptDao()
        database.withTransaction {
            for ((dupIds, primaryId) in redirectPairs) {
                repointFaTranslationsSafely(translationDao, dupIds, primaryId, extractedNoteByPrimaryFa[primaryId], now)
                reviewSessionDao.repointReviewHistory(dupIds, primaryId)
                reviewSessionDao.repointReviewSessionItems(dupIds, primaryId)
                conceptRelationDao.repointSourceConcept(dupIds, primaryId)
                conceptRelationDao.repointTargetConcept(dupIds, primaryId)
            }

            val nonMergedNotes = extractedNoteByPrimaryFa.filterKeys { fid -> redirectPairs.none { it.second == fid } }
            for ((fid, noteChunk) in nonMergedNotes) {
                val links = translationDao.getTranslationsByFaId(fid).filter { it.deletedAt == null }
                if (links.isNotEmpty()) {
                    translationDao.upsertTranslations(
                        links.map { tr ->
                            tr.copy(
                                note = TextUtilities.mergeNotesWithPluralSupport(tr.note, noteChunk),
                                updatedAt = now
                            )
                        }
                    )
                }
            }

            if (conceptsToUpdate.isNotEmpty()) {
                conceptsToUpdate.chunked(500).forEach { conceptDao.updateConcepts(it) }
            }
            if (learningToUpsert.isNotEmpty()) {
                learningToUpsert.chunked(500).forEach { learningDao.insertLearningStates(it) }
            }
            if (diffToUpsert.isNotEmpty()) {
                diffToUpsert.chunked(500).forEach { learningDao.insertDifficultyStates(it) }
            }
            if (ucsToUpsert.isNotEmpty()) {
                val ucsDao = database.userCardStateDao()
                ucsToUpsert.chunked(500).forEach { ucsDao.upsertAll(it) }
            }
            if (focusToUpsert.isNotEmpty()) {
                focusConceptDao.upsertFocusConcepts(focusToUpsert)
            }
            if (redirectPairs.isNotEmpty()) {
                val settingsDao = database.settingsDao()
                val existingRedirects = settingsDao.getSetting(VocabularyAuditService.LOCAL_MERGED_REDIRECTS_KEY)
                val updatedRedirects = VocabularyAuditService.mergeAndSerializeRedirects(existingRedirects, redirectPairs)
                settingsDao.setSetting(SettingEntity(VocabularyAuditService.LOCAL_MERGED_REDIRECTS_KEY, updatedRedirects))
            }
            if (dupFaIdsToDelete.isNotEmpty()) {
                dupFaIdsToDelete.distinct().chunked(500).forEach { chunk ->
                    learningDao.deleteLearningStatesForConcepts(chunk)
                    learningDao.deleteDifficultyStatesForConcepts(chunk)
                    translationDao.deleteTranslationsForConcepts(chunk)
                    conceptDao.deleteConceptCategoriesForConcepts(chunk)
                    conceptRelationDao.deleteRelationsForConcepts(chunk)
                    focusConceptDao.deleteFocusConceptsForConcepts(chunk)
                    conceptDao.deleteConceptsPermanently(chunk)
                }
            }
        }
    }

    private suspend fun repointFaTranslationsSafely(
        translationDao: TranslationDao,
        dupFaIds: List<String>,
        primaryFaId: String,
        extraNote: String?,
        now: Long
    ) {
        val primaryRows = translationDao.getTranslationsByFaId(primaryFaId)
        val dupRows = translationDao.getTranslationsByFaIds(dupFaIds)
        val byKey = LinkedHashMap<Pair<String, String>, TranslationEntity>()
        for (row in primaryRows) {
            val updated = if (!extraNote.isNullOrBlank() && row.deletedAt == null) {
                row.copy(note = TextUtilities.mergeNotesWithPluralSupport(row.note, extraNote), updatedAt = now)
            } else {
                row
            }
            byKey[row.scope to row.esId] = updated
        }

        val dupIdsToRemove = mutableListOf<String>()
        val repointedRows = mutableListOf<TranslationEntity>()
        for (row in dupRows) {
            val key = row.scope to row.esId
            val existing = byKey[key]
            if (existing == null) {
                dupIdsToRemove.add(row.id)
                val mergedNote = if (!extraNote.isNullOrBlank() && row.deletedAt == null) {
                    TextUtilities.mergeNotesWithPluralSupport(row.note, extraNote)
                } else {
                    row.note
                }
                val newId = BilingualCatalogSupport.deterministicTranslationId(row.scope, row.esId, primaryFaId)
                val created = row.copy(
                    id = newId,
                    faId = primaryFaId,
                    note = mergedNote,
                    updatedAt = now
                )
                byKey[key] = created
                repointedRows.add(created)
            } else {
                dupIdsToRemove.add(row.id)
                var mergedNote = TextUtilities.mergeNotesWithPluralSupport(existing.note, row.note)
                if (!extraNote.isNullOrBlank() && (existing.deletedAt == null || row.deletedAt == null)) {
                    mergedNote = TextUtilities.mergeNotesWithPluralSupport(mergedNote, extraNote)
                }
                val combined = existing.copy(
                    esOrder = minOf(existing.esOrder, row.esOrder),
                    faOrder = minOf(existing.faOrder, row.faOrder),
                    note = mergedNote,
                    example = existing.example ?: row.example,
                    deletedAt = if (existing.deletedAt == null || row.deletedAt == null) null else existing.deletedAt,
                    updatedAt = now
                )
                byKey[key] = combined
                repointedRows.add(combined)
            }
        }

        if (dupIdsToRemove.isNotEmpty()) {
            dupIdsToRemove.chunked(500).forEach { translationDao.deleteTranslationsByIds(it) }
        }
        val toUpsert = (repointedRows + byKey.values).distinctBy { it.id }
        if (toUpsert.isNotEmpty()) {
            toUpsert.chunked(500).forEach { translationDao.upsertTranslations(it) }
        }
    }

    private suspend fun refreshUnpracticedFaDifficulty(
        learningDao: LearningDao,
        faId: String,
        newDifficulty: VocabularyDifficulty,
        now: Long
    ) {
        val ls = learningDao.getLearningState(faId, CardDirection.REVERSE)
        val unpracticed = ls == null || (
            ls.lastReviewedDay == null &&
                ls.sm2Repetitions == 0 &&
                ls.fsrsReps == 0 &&
                ls.stage == Stage.DAILY
            )
        if (!unpracticed) return
        val existingDiff = learningDao.getDifficultyState(faId, CardDirection.REVERSE)
        if (existingDiff == null) {
            learningDao.insertDifficultyStatesIgnore(
                listOf(
                    DifficultyStateEntity(
                        id = UUID.randomUUID().toString(),
                        conceptId = faId,
                        direction = CardDirection.REVERSE,
                        current = newDifficulty,
                        hasReachedVeryHard = newDifficulty == VocabularyDifficulty.VERY_HARD,
                        updatedAt = now
                    )
                )
            )
        } else if (existingDiff.consecutiveCorrect == 0 && existingDiff.consecutiveWrong == 0 && !existingDiff.hasReachedVeryHard) {
            learningDao.insertDifficultyStates(
                listOf(
                    existingDiff.copy(
                        current = newDifficulty,
                        hasReachedVeryHard = newDifficulty == VocabularyDifficulty.VERY_HARD,
                        updatedAt = now
                    )
                )
            )
        }
    }
}
