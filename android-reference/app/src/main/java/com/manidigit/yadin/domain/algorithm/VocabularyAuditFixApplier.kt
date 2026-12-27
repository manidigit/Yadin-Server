package com.manidigit.yadin.domain.algorithm

import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
import com.manidigit.yadin.data.sync.SyncOutboxRecorder
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService.CleanedWordResult
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService.Companion.LOCAL_MERGED_REDIRECTS_KEY
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService.Companion.cleanAndExtractWord
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService.Companion.conceptSignature
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService.Companion.isEn
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService.Companion.loadDismissedSignatures
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService.Companion.mergeAndSerializeRedirects
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService.Companion.saveDismissedSignatures
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService.Companion.tr
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService.ConceptWorkingData
import com.manidigit.yadin.domain.model.AuditActionDetail
import com.manidigit.yadin.domain.model.AuditActionType
import com.manidigit.yadin.domain.model.AuditReviewItem
import com.manidigit.yadin.domain.model.AuditUserDecision
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.LibraryAuditReport
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.UUID

/**
 * اجراکننده تراکنشی اصلاحات، پاک‌سازی و ادغام کلمات تکراری کتابخانه.
 */
internal class VocabularyAuditFixApplier(
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val syncOutboxRecorder: SyncOutboxRecorder? = null
) {

    suspend fun applyAuditFixes(
        direction: CardDirection = CardDirection.NORMAL,
        approvedReviewItems: List<AuditReviewItem> = emptyList(),
        onProgress: (Int, Int) -> Unit = { _, _ -> }
    ): LibraryAuditReport = withContext(Dispatchers.Default) {
        val actions = mutableListOf<AuditActionDetail>()
        var mergedCount = 0
        var cleanedCount = 0
        val sourceLang = "es"
        val targetLang = "fa"

        val dismissedSet = withContext(Dispatchers.IO) { loadDismissedSignatures(database).toMutableSet() }
        val explicitMergeTargets = mutableMapOf<String, String>() // secondaryConceptId -> primaryConceptId
        val faExplicitMergeTargets = mutableMapOf<String, String>()
        val conceptLanguagesById = if (approvedReviewItems.isNotEmpty()) {
            withContext(Dispatchers.IO) {
                approvedReviewItems.map { it.conceptId }.distinct().associateWith { cid ->
                    conceptDao.getConceptById(cid)?.languageCode ?: "es"
                }
            }
        } else {
            emptyMap()
        }

        for (item in approvedReviewItems) {
            val isExplicitMerge = item.userDecision == AuditUserDecision.MERGE_WITH_TARGET ||
                (!item.mergeTargetConceptId.isNullOrBlank() &&
                    !item.mergeTargetWord.isNullOrBlank() &&
                    TextUtilities.cleanText(item.suggestedWord).equals(TextUtilities.cleanText(item.mergeTargetWord), ignoreCase = true))

            if (isExplicitMerge && !item.mergeTargetConceptId.isNullOrBlank()) {
                if (conceptLanguagesById[item.conceptId].equals("fa", ignoreCase = true)) {
                    faExplicitMergeTargets[item.conceptId] = item.mergeTargetConceptId
                } else {
                    explicitMergeTargets[item.conceptId] = item.mergeTargetConceptId
                }
            }

            // ثبت در لیست بررسی‌شده‌ها تا در اسکن‌های بعدی مجدداً به عنوان مشکوک نمایش داده نشود
            dismissedSet.add(item.conceptId)
            dismissedSet.add(conceptSignature(item.conceptId, item.originalWord))
            dismissedSet.add(conceptSignature(item.conceptId, item.suggestedWord))
        }

        if (approvedReviewItems.isNotEmpty()) {
            withContext(Dispatchers.IO) {
                saveDismissedSignatures(database, dismissedSet)
            }
        }

        // ۱. اعمال ویرایش‌های تأییدشده در صف بازبینی دستی توسط کاربر (تفکیک ایمن اسپانیایی و فارسی)
        val modifiedReviewItems = approvedReviewItems.filter { item ->
            item.userDecision != AuditUserDecision.KEEP_ORIGINAL_DISMISS && (
                item.userDecision == AuditUserDecision.EDITED ||
                    item.userDecision == AuditUserDecision.MOVE_TO_NOTE ||
                    item.userDecision == AuditUserDecision.MERGE_WITH_TARGET ||
                    TextUtilities.cleanText(item.suggestedWord) != TextUtilities.cleanText(item.originalWord) ||
                    TextUtilities.cleanText(item.suggestedTranslation) != TextUtilities.cleanText(item.originalTranslation) ||
                    !item.suggestedNote.isNullOrBlank()
                )
        }
        val modifiedEsReviewItems = modifiedReviewItems.filter {
            !conceptLanguagesById[it.conceptId].equals("fa", ignoreCase = true)
        }
        val modifiedFaReviewItems = modifiedReviewItems.filter {
            conceptLanguagesById[it.conceptId].equals("fa", ignoreCase = true)
        }
        val reviewMap = modifiedEsReviewItems.associateBy { it.conceptId }
        if (modifiedEsReviewItems.isNotEmpty()) {
            val approvedConceptIds = modifiedEsReviewItems.map { it.conceptId }
            val approvedContentsToInsert = mutableListOf<ContentEntity>()
            for (item in modifiedEsReviewItems) {
                val targetList = TextUtilities.splitTranslations(item.suggestedTranslation)
                    .ifEmpty { listOf(item.suggestedTranslation).filter { it.isNotBlank() } }
                val newSourceContent = ContentEntity(
                    id = UUID.randomUUID().toString(),
                    conceptId = item.conceptId,
                    languageCode = sourceLang,
                    text = item.suggestedWord,
                    canonicalKey = TextUtilities.toCanonicalKey(item.suggestedWord),
                    note = item.suggestedNote?.ifBlank { null },
                    translationIndex = 0
                )
                val newTargets = targetList.mapIndexed { idx, tr ->
                    ContentEntity(
                        id = UUID.randomUUID().toString(),
                        conceptId = item.conceptId,
                        languageCode = targetLang,
                        text = tr,
                        canonicalKey = TextUtilities.toCanonicalKey(tr),
                        note = null,
                        translationIndex = idx
                    )
                }
                approvedContentsToInsert.add(newSourceContent)
                approvedContentsToInsert.addAll(newTargets)
                if (item.conceptId !in explicitMergeTargets) {
                    cleanedCount++
                    actions.add(
                        AuditActionDetail(
                            originalText = item.originalWord,
                            cleanedText = item.suggestedWord,
                            actionType = if (!item.suggestedNote.isNullOrBlank() || item.userDecision == AuditUserDecision.MOVE_TO_NOTE) {
                                AuditActionType.NOTE_EXTRACTED
                            } else {
                                AuditActionType.CLEANED
                            },
                            description = tr("اصلاح دستی کاربر: ${item.reason}", "Manual user edit: ${item.reason}")
                        )
                    )
                }
            }
            withContext(Dispatchers.IO) {
                database.withTransaction {
                    val translationDao = database.translationDao()
                    conceptDao.deleteContentsForConcepts(approvedConceptIds)
                    if (approvedContentsToInsert.isNotEmpty()) {
                        approvedContentsToInsert.chunked(1000).forEach { conceptDao.insertContents(it) }
                        val contentsByConceptId = approvedContentsToInsert.groupBy { it.conceptId }
                        val now = System.currentTimeMillis()
                        for ((cid, cts) in contentsByConceptId) {
                            val esConcept = conceptDao.getConceptById(cid) ?: continue
                            BilingualCatalogSupport.syncConceptTranslations(
                                conceptDao = conceptDao,
                                translationDao = translationDao,
                                esConcept = esConcept,
                                contents = cts,
                                source = if (esConcept.scope == "global") "SEED" else "USER",
                                now = now,
                                learningDao = learningDao
                            )
                        }
                    }
                }
            }
        }
        if (modifiedFaReviewItems.isNotEmpty()) {
            val (faManualCleaned, faManualActions) = withContext(Dispatchers.IO) {
                PersianLibraryAuditHelper.applyModifiedFaReviewItems(
                    database = database,
                    conceptDao = conceptDao,
                    learningDao = learningDao,
                    modifiedFaItems = modifiedFaReviewItems,
                    explicitMergeTargets = faExplicitMergeTargets
                )
            }
            cleanedCount += faManualCleaned
            actions.addAll(faManualActions)
        }
        val skippedFaReviewIds = approvedReviewItems
            .filter { conceptLanguagesById[it.conceptId].equals("fa", ignoreCase = true) }
            .map { it.conceptId }
            .toSet()

        // Unified direction routing:
        // REVERSE -> pure Persian (`fa`) fixes only (never mix or run ES rules on `fa` concepts)
        // NORMAL  -> pure Spanish (`es`) fixes only (exclude `fa` catalog concepts)
        if (direction == CardDirection.REVERSE) {
            val faOnlyOutcome = withContext(Dispatchers.IO) {
                PersianLibraryAuditHelper.applyPersianAuditFixes(
                    database = database,
                    conceptDao = conceptDao,
                    learningDao = learningDao,
                    reviewSessionDao = reviewSessionDao,
                    explicitMergeTargets = faExplicitMergeTargets,
                    skippedReviewEditIds = skippedFaReviewIds
                )
            }
            if (faOnlyOutcome.totalScanned > 0) {
                onProgress(faOnlyOutcome.totalScanned, faOnlyOutcome.totalScanned)
            }
            val finalScanned = faOnlyOutcome.totalScanned
            val finalMerged = mergedCount + faOnlyOutcome.mergedCount
            val finalCleaned = cleanedCount + faOnlyOutcome.cleanedCount
            return@withContext LibraryAuditReport(
                totalScanned = finalScanned,
                mergedCount = finalMerged,
                cleanedCount = finalCleaned,
                totalRemaining = finalScanned - finalMerged,
                actions = actions + faOnlyOutcome.actions
            )
        }

        // ۲. پیش‌فراخوانی دسته‌جمعی داده‌ها خارج از ترنزاکشن (فقط کلمات اسپانیایی)
        val allConcepts = withContext(Dispatchers.IO) {
            conceptDao.getAllConcepts().filter { it.active && !it.languageCode.equals("fa", ignoreCase = true) }
        }
        val totalScanned = allConcepts.size

        if (totalScanned == 0) {
            return@withContext LibraryAuditReport(
                totalScanned = 0,
                mergedCount = mergedCount,
                cleanedCount = cleanedCount,
                totalRemaining = 0,
                actions = actions
            )
        }

        val contentsByConcept = withContext(Dispatchers.IO) { conceptDao.getAllContents().groupBy { it.conceptId } }
        val allLearningByConcept = withContext(Dispatchers.IO) { learningDao.getAllLearningStates().groupBy { it.conceptId } }
        val allDifficultyByConcept = withContext(Dispatchers.IO) { learningDao.getAllDifficultyStates().groupBy { it.conceptId } }
        val conceptCategoriesByConcept = withContext(Dispatchers.IO) { conceptDao.getAllConceptCategories().groupBy { it.conceptId } }
        val focusConceptsByConcept = withContext(Dispatchers.IO) {
            database.focusConceptDao().getAllFocusConcepts().associateBy { it.conceptId }
        }

        val workingList = ArrayList<ConceptWorkingData>(totalScanned)
        var lastReportTime = 0L

        allConcepts.forEachIndexed { idx, concept ->
            val now = System.currentTimeMillis()
            if (now - lastReportTime >= 100 || idx == totalScanned - 1) {
                lastReportTime = now
                onProgress(idx + 1, totalScanned)
            }
            val contents = contentsByConcept[concept.id] ?: emptyList()
            val source = contents.firstOrNull { it.languageCode == sourceLang }
                ?: contents.firstOrNull { it.languageCode != "fa" }
                ?: contents.firstOrNull()
            val targets = contents.filter { it.id != source?.id }
            val conceptLearningStates = allLearningByConcept[concept.id] ?: emptyList()
            val learning = conceptLearningStates.firstOrNull { it.direction == direction }
            val conceptDifficultyStates = allDifficultyByConcept[concept.id] ?: emptyList()
            val catIdsFromJoin = conceptCategoriesByConcept[concept.id]?.map { it.categoryId } ?: emptyList()
            val cats = (catIdsFromJoin + listOfNotNull(concept.categoryId)).distinct()

            val rawSourceText = source?.text ?: ""
            val cleaned = if (reviewMap.containsKey(concept.id)) {
                CleanedWordResult(
                    cleanSourceText = rawSourceText,
                    extractedTranslations = emptyList(),
                    extractedNotes = emptyList(),
                    wasModified = false,
                    modifications = emptyList()
                )
            } else {
                cleanAndExtractWord(rawSourceText)
            }
            val spanishAnalysis = TextUtilities.analyzeSpanishHeadword(cleaned.cleanSourceText)

            workingList.add(
                ConceptWorkingData(
                    concept = concept,
                    sourceContent = source,
                    targetContents = targets,
                    learningState = learning,
                    allLearningStates = conceptLearningStates,
                    allDifficultyStates = conceptDifficultyStates,
                    categoryIds = cats,
                    cleanedResult = cleaned,
                    spanishAnalysis = spanishAnalysis
                )
            )
        }

        val userCardStatesByConcept = withContext(Dispatchers.IO) {
            database.userCardStateDao().getAllActiveStates().groupBy { it.conceptId }
        }

        // ۳. گروه‌بندی و ادغام هوشمند کلمات تکراری در حافظه (با پشتیبانی ادغام انتقالی برای ادغام‌های دستی)
        val partition = VocabularyAuditPartitioner.partitionDuplicateGroups(workingList)
        val workingById = workingList.associateBy { it.concept.id }
        val combinedMergeGroups = partition.definiteMergeGroups.map { it.toMutableList() }.toMutableList()
        val groupIndexByConceptId = HashMap<String, Int>()
        combinedMergeGroups.forEachIndexed { idx, grp ->
            grp.forEach { groupIndexByConceptId[it.concept.id] = idx }
        }

        for ((secId, primId) in explicitMergeTargets) {
            if (secId == primId) continue
            val secData = workingById[secId] ?: continue
            val primData = workingById[primId] ?: continue
            val secGroupIdx = groupIndexByConceptId[secId]
            val primGroupIdx = groupIndexByConceptId[primId]
            when {
                secGroupIdx == null && primGroupIdx == null -> {
                    val newIdx = combinedMergeGroups.size
                    combinedMergeGroups.add(mutableListOf(primData, secData))
                    groupIndexByConceptId[primId] = newIdx
                    groupIndexByConceptId[secId] = newIdx
                }
                secGroupIdx == null && primGroupIdx != null -> {
                    if (combinedMergeGroups[primGroupIdx].none { it.concept.id == secId }) {
                        combinedMergeGroups[primGroupIdx].add(secData)
                    }
                    groupIndexByConceptId[secId] = primGroupIdx
                }
                secGroupIdx != null && primGroupIdx == null -> {
                    if (combinedMergeGroups[secGroupIdx].none { it.concept.id == primId }) {
                        combinedMergeGroups[secGroupIdx].add(primData)
                    }
                    groupIndexByConceptId[primId] = secGroupIdx
                }
                secGroupIdx != null && primGroupIdx != null && secGroupIdx != primGroupIdx -> {
                    val targetGroup = combinedMergeGroups[primGroupIdx]
                    val mergedFromGroup = combinedMergeGroups[secGroupIdx]
                    for (member in mergedFromGroup) {
                        if (targetGroup.none { it.concept.id == member.concept.id }) {
                            targetGroup.add(member)
                        }
                        groupIndexByConceptId[member.concept.id] = primGroupIdx
                    }
                    mergedFromGroup.clear()
                }
            }
        }

        val allMergeGroups = combinedMergeGroups.filter { it.size > 1 }
        val alreadyInDefinite = groupIndexByConceptId.keys.toSet()

        val conceptsToUpdate = mutableListOf<ConceptEntity>()
        val conceptsToDeletePerm = mutableListOf<String>()
        val contentsToDeleteForConcepts = mutableListOf<String>()
        val contentsToInsertAll = mutableListOf<ContentEntity>()
        val conceptCategoriesToDeleteForConcepts = mutableListOf<String>()
        val conceptCategoriesToInsertAll = mutableListOf<ConceptCategoryEntity>()
        val learningStatesToUpdate = mutableListOf<LearningStateEntity>()
        val difficultyStatesToUpdate = mutableListOf<DifficultyStateEntity>()
        val userCardStatesToUpsert = mutableListOf<UserCardStateEntity>()
        val focusConceptsToUpsert = mutableListOf<FocusConceptEntity>()
        val duplicateIdsToRepoint = mutableListOf<Pair<List<String>, String>>()

        allMergeGroups.forEach { items ->
            if (items.size <= 1) return@forEach

            val primary = VocabularyAuditPartitioner.selectPrimaryConcept(items)
            val duplicates = items.filter { it.concept.id != primary.concept.id }
            val duplicateIds = duplicates.map { it.concept.id }

            val pluralItems = items.filter { VocabularyAuditPartitioner.isPluralInGroup(it, items) }
            val nonPluralItems = items.filterNot { VocabularyAuditPartitioner.isPluralInGroup(it, items) }.ifEmpty { items }

            // انتخاب عنوان اسپانیایی برتر (با اولویت فرم مفرد و حفظ حرف تعریف El/La برای یادگیری جنسیت اسم)
            val preferredSourceText = TextUtilities.selectPreferredSpanishHeadword(
                items.map { it.cleanedResult.cleanSourceText }
            ).ifBlank { primary.cleanedResult.cleanSourceText }
            val preferredCanonicalKey = TextUtilities.toCanonicalKey(preferredSourceText)

            // ترکیب ترجمه‌های فرم مفرد و اعمال نرمال‌سازی نگارش فارسی (ترجمه‌های فرم جمع به یادداشت منتقل می‌شوند)
            val existingTrans = mutableListOf<String>()
            nonPluralItems.forEach { item ->
                existingTrans.addAll(item.targetContents.map { it.text })
                existingTrans.addAll(item.cleanedResult.extractedTranslations)
            }
            if (existingTrans.isEmpty()) {
                pluralItems.forEach { dup ->
                    existingTrans.addAll(dup.targetContents.map { it.text })
                    existingTrans.addAll(dup.cleanedResult.extractedTranslations)
                }
            }
            val normalizedTrans = existingTrans
                .map { TextUtilities.normalizePersianTranslation(it, preferredSourceText).first }
                .filter { it.isNotBlank() }
            val mergedTranslations = TextUtilities.deduplicatePersianTranslations(normalizedTrans)
                .ifEmpty {
                    normalizedTrans.distinct()
                }

            // ترکیب یادداشت‌ها (به همراه انتقال فرم‌های جمع و توضیحات پرانتزی به یادداشت)
            val allNotes = mutableListOf<String>()
            primary.sourceContent?.note?.let { if (it.isNotBlank()) allNotes.add(it) }
            allNotes.addAll(primary.cleanedResult.extractedNotes)
            duplicates.forEach { dup ->
                dup.sourceContent?.note?.let { if (it.isNotBlank()) allNotes.add(it) }
                allNotes.addAll(dup.cleanedResult.extractedNotes)
            }
            pluralItems.forEach { pluralItem ->
                val pluralSource = pluralItem.cleanedResult.cleanSourceText
                    .ifBlank { pluralItem.sourceContent?.text.orEmpty() }
                if (pluralSource.isNotBlank()) {
                    val pluralTrans = pluralItem.allPersianTranslations()
                        .map { TextUtilities.normalizePersianTranslation(it, pluralSource).first }
                        .filter { it.isNotBlank() }
                    allNotes.add(TextUtilities.formatPluralFormNote(pluralSource, pluralTrans))
                }
            }
            items.filter { it !in pluralItems }.mapNotNull { it.spanishAnalysis.trailingParenNote }.forEach { parenNote ->
                if (parenNote.isNotBlank() && !preferredSourceText.contains(parenNote, ignoreCase = true)) {
                    allNotes.add(tr("توضیح کلمه: $parenNote", "Word note: $parenNote"))
                }
            }
            var mergedNote: String? = null
            for (noteChunk in allNotes) {
                mergedNote = TextUtilities.mergeNotesWithPluralSupport(mergedNote, noteChunk)
            }

            val allCatIds = (primary.categoryIds + duplicates.flatMap { it.categoryIds }).distinct()

            val bestStage = items.mapNotNull { it.learningState?.stage }.maxByOrNull { VocabularyAuditPartitioner.stageRank(it) }
                ?: (primary.learningState?.stage ?: Stage.DAILY)

            val now = System.currentTimeMillis()

            val mergedGrammarRole = primary.concept.grammarRole
                ?: items.firstNotNullOfOrNull { it.concept.grammarRole }
            val mergedIsNegative = items.any { it.concept.isNegative }

            conceptsToUpdate.add(
                primary.concept.copy(
                    categoryId = allCatIds.firstOrNull() ?: primary.concept.categoryId,
                    grammarRole = mergedGrammarRole,
                    isNegative = mergedIsNegative,
                    updatedAt = now,
                    languageCode = "es",
                    fullText = TextUtilities.cleanText(preferredSourceText).take(1024)
                )
            )

            val focusEntries = items.mapNotNull { focusConceptsByConcept[it.concept.id] }.filter { it.isFocused }
            if (focusEntries.isNotEmpty()) {
                val primaryFocus = focusConceptsByConcept[primary.concept.id]
                val mergedPriority = focusEntries.maxOf { it.priority }
                val mergedFocusNote = primaryFocus?.note?.takeIf { it.isNotBlank() }
                    ?: focusEntries.firstNotNullOfOrNull { it.note?.takeIf { n -> n.isNotBlank() } }
                focusConceptsToUpsert.add(
                    FocusConceptEntity(
                        conceptId = primary.concept.id,
                        isFocused = true,
                        priority = maxOf(mergedPriority, primaryFocus?.priority ?: 1),
                        note = mergedFocusNote,
                        createdAt = primaryFocus?.createdAt ?: now,
                        updatedAt = now
                    )
                )
            }

            contentsToDeleteForConcepts.add(primary.concept.id)
            val newSourceContent = ContentEntity(
                id = primary.sourceContent?.id ?: UUID.randomUUID().toString(),
                conceptId = primary.concept.id,
                languageCode = sourceLang,
                text = preferredSourceText,
                canonicalKey = preferredCanonicalKey,
                note = mergedNote,
                translationIndex = 0
            )
            val newTargetContents = mergedTranslations.mapIndexed { idx, transText ->
                ContentEntity(
                    id = UUID.randomUUID().toString(),
                    conceptId = primary.concept.id,
                    languageCode = targetLang,
                    text = transText,
                    canonicalKey = TextUtilities.toCanonicalKey(transText),
                    note = null,
                    translationIndex = idx
                )
            }
            contentsToInsertAll.add(newSourceContent)
            contentsToInsertAll.addAll(newTargetContents)

            conceptCategoriesToDeleteForConcepts.add(primary.concept.id)
            allCatIds.forEach { catId ->
                conceptCategoriesToInsertAll.add(ConceptCategoryEntity(primary.concept.id, catId))
            }

            // حفظ بالاترین وضعیت یادگیری و بالاترین سطح دشواری در هر دو جهت مرور (NORMAL و REVERSE)
            for (dir in CardDirection.entries) {
                val statesForDir = items.flatMap { it.allLearningStates }.filter { it.direction == dir }
                val bestLearningForDir = statesForDir.maxWithOrNull(
                    compareBy<LearningStateEntity> { VocabularyAuditPartitioner.stageRank(it.stage) }
                        .thenBy { it.sm2Repetitions }
                        .thenBy { it.fsrsReps }
                        .thenBy { it.updatedAt }
                )
                if (bestLearningForDir != null) {
                    val primaryExistingForDir = primary.allLearningStates.firstOrNull { it.direction == dir }
                    learningStatesToUpdate.add(
                        bestLearningForDir.copy(
                            id = primaryExistingForDir?.id ?: UUID.randomUUID().toString(),
                            conceptId = primary.concept.id,
                            updatedAt = now
                        )
                    )
                }

                val diffsForDir = items.flatMap { it.allDifficultyStates }.filter { it.direction == dir }
                val highestDiffForDir = diffsForDir.maxWithOrNull(
                    compareBy<DifficultyStateEntity> { it.current.ordinal }
                        .thenBy { if (it.conceptId == primary.concept.id) 1 else 0 }
                )
                if (highestDiffForDir != null) {
                    val primaryExistingDiffForDir = primary.allDifficultyStates.firstOrNull { it.direction == dir }
                    val anyReachedVeryHard = diffsForDir.any {
                        it.hasReachedVeryHard || it.current == VocabularyDifficulty.VERY_HARD
                    }
                    difficultyStatesToUpdate.add(
                        highestDiffForDir.copy(
                            id = primaryExistingDiffForDir?.id ?: UUID.randomUUID().toString(),
                            conceptId = primary.concept.id,
                            hasReachedVeryHard = anyReachedVeryHard
                        )
                    )
                }

                val ucsForDir = items.flatMap { userCardStatesByConcept[it.concept.id].orEmpty() }
                    .filter { it.direction == dir }
                if (ucsForDir.isNotEmpty()) {
                    val bestUcs = ucsForDir.maxWithOrNull(
                        compareBy<UserCardStateEntity> { VocabularyAuditPartitioner.stageRank(it.stage) }
                            .thenBy { it.sm2Repetitions }
                            .thenBy { it.fsrsReps }
                            .thenBy { it.lastAttemptAt }
                            .thenBy { it.updatedAt }
                    )!!
                    val primaryExistingUcs = userCardStatesByConcept[primary.concept.id]
                        .orEmpty()
                        .firstOrNull { it.direction == dir }
                    val anyUcsVeryHard = ucsForDir.any {
                        it.hasReachedVeryHard || it.difficulty == VocabularyDifficulty.VERY_HARD
                    }
                    val highestDiffUcs = ucsForDir.maxBy { it.difficulty.ordinal }.difficulty
                    userCardStatesToUpsert.add(
                        bestUcs.copy(
                            id = primaryExistingUcs?.id ?: bestUcs.id,
                            conceptId = primary.concept.id,
                            difficulty = if (bestUcs.difficulty.ordinal >= highestDiffUcs.ordinal) bestUcs.difficulty else highestDiffUcs,
                            hasReachedVeryHard = anyUcsVeryHard,
                            totalReviews = maxOf(primaryExistingUcs?.totalReviews ?: 0, ucsForDir.maxOf { it.totalReviews }),
                            totalCorrect = maxOf(primaryExistingUcs?.totalCorrect ?: 0, ucsForDir.maxOf { it.totalCorrect }),
                            lapses = maxOf(primaryExistingUcs?.lapses ?: 0, ucsForDir.maxOf { it.lapses }),
                            rev = maxOf(primaryExistingUcs?.rev ?: 0L, ucsForDir.maxOf { it.rev }) + 1L,
                            updatedAt = now,
                            deletedAt = null
                        )
                    )
                }
            }

            duplicateIdsToRepoint.add(Pair(duplicateIds, primary.concept.id))

            contentsToDeleteForConcepts.addAll(duplicateIds)
            conceptCategoriesToDeleteForConcepts.addAll(duplicateIds)
            conceptsToDeletePerm.addAll(duplicateIds)

            mergedCount += duplicates.size
            val originalForms = PersianHygieneEngine.formatDuplicateGroupLabel(
                items.map { it.sourceContent?.text ?: it.cleanedResult.cleanSourceText },
                english = isEn
            )
            actions.add(
                AuditActionDetail(
                    originalText = originalForms,
                    cleanedText = preferredSourceText,
                    actionType = AuditActionType.MERGED,
                    description = if (pluralItems.isNotEmpty()) {
                        tr(
                            "ادغام فرم مفرد و جمع به «$preferredSourceText» و انتقال فرم جمع به یادداشت (مرحله: $bestStage)",
                            "Merged singular and plural into «$preferredSourceText» and moved plural to note (stage: $bestStage)"
                        )
                    } else {
                        tr(
                            "ادغام ${duplicates.size + 1} کلمه تکراری به «$preferredSourceText» (مرحله: $bestStage، تعداد ترجمه‌ها: ${mergedTranslations.size})",
                            "Merged ${duplicates.size + 1} duplicate words into «$preferredSourceText» (stage: $bestStage, translations: ${mergedTranslations.size})"
                        )
                    }
                )
            )
        }

        // بررسی اصلاحات خودکار برای کلمات غیرتکراری
        partition.singleItems.forEach { single ->
            if (!reviewMap.containsKey(single.concept.id) && single.concept.id !in alreadyInDefinite) {
                val updatedSourceText = single.cleanedResult.cleanSourceText
                val canonicalKey = TextUtilities.toCanonicalKey(updatedSourceText)
                val sourceTextChanged = updatedSourceText != single.sourceContent?.text

                val targetMods = mutableListOf<String>()
                val cleanedTargets = single.targetContents.map { target ->
                    val (norm, mods) = TextUtilities.normalizePersianTranslation(target.text, updatedSourceText)
                    if (mods.isNotEmpty()) targetMods.addAll(mods)
                    TextUtilities.cleanText(norm)
                }.filter { it.isNotBlank() }.distinct()

                val allNotes = mutableListOf<String>()
                single.sourceContent?.note?.let { if (it.isNotBlank()) allNotes.add(it) }
                allNotes.addAll(single.cleanedResult.extractedNotes)
                val mergedNote = allNotes.distinct().joinToString("\n").ifBlank { null }
                val noteChanged = mergedNote != single.sourceContent?.note

                val existingTargetTexts = single.targetContents.map { it.text }
                val extractedNormalized = single.cleanedResult.extractedTranslations.map {
                    TextUtilities.normalizePersianTranslation(it, updatedSourceText).first
                }.filter { it.isNotBlank() }
                val rawCombinedTargets = (cleanedTargets + extractedNormalized).distinct()
                val newCombinedTargets = TextUtilities.deduplicatePersianTranslations(rawCombinedTargets)
                    .ifEmpty { rawCombinedTargets }
                val targetsChanged = newCombinedTargets != existingTargetTexts
                if (targetsChanged && newCombinedTargets.size < existingTargetTexts.size) {
                    targetMods.add(tr("حذف ترجمه‌های فارسی تکراری", "Removed duplicate Persian translations"))
                }

                // فقط در صورت وجود تغییر واقعی دیتابیس آپدیت می‌شود
                if ((sourceTextChanged || targetsChanged || noteChanged) && single.sourceContent != null) {
                    val now = System.currentTimeMillis()

                    contentsToDeleteForConcepts.add(single.concept.id)
                    val updatedSource = ContentEntity(
                        id = single.sourceContent.id,
                        conceptId = single.concept.id,
                        languageCode = sourceLang,
                        text = updatedSourceText,
                        canonicalKey = canonicalKey,
                        note = mergedNote,
                        translationIndex = 0
                    )
                    val updatedTargets = newCombinedTargets.mapIndexed { idx, transText ->
                        ContentEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = single.concept.id,
                            languageCode = targetLang,
                            text = transText,
                            canonicalKey = TextUtilities.toCanonicalKey(transText),
                            note = null,
                            translationIndex = idx
                        )
                    }
                    contentsToInsertAll.add(updatedSource)
                    contentsToInsertAll.addAll(updatedTargets)

                    conceptsToUpdate.add(
                        single.concept.copy(
                            updatedAt = now,
                            languageCode = "es",
                            fullText = TextUtilities.cleanText(updatedSourceText).take(1024)
                        )
                    )
                    cleanedCount++
                    val allModifications = (single.cleanedResult.modifications + targetMods).distinct()
                    actions.add(
                        AuditActionDetail(
                            originalText = single.sourceContent.text,
                            cleanedText = updatedSourceText,
                            actionType = if (single.cleanedResult.extractedNotes.isNotEmpty()) AuditActionType.NOTE_EXTRACTED else AuditActionType.CLEANED,
                            description = tr("پالایش کلمه: ${allModifications.joinToString("، ")}", "Cleaned word: ${allModifications.joinToString(", ")}")
                        )
                    )
                }
            }
        }

        // ۴. اجرای دسته‌جمعی و سریع تغییرات دیتابیس در ترنزاکشن متمرکز
        val conceptRelationDao = database.conceptRelationDao()
        val focusConceptDao = database.focusConceptDao()
        val translationDao = database.translationDao()
        withContext(Dispatchers.IO) {
            database.withTransaction {
                for ((dupIds, primaryId) in duplicateIdsToRepoint) {
                    reviewSessionDao.repointReviewHistory(dupIds, primaryId)
                    reviewSessionDao.repointReviewSessionItems(dupIds, primaryId)
                    conceptRelationDao.repointSourceConcept(dupIds, primaryId)
                    conceptRelationDao.repointTargetConcept(dupIds, primaryId)
                }

                if (conceptsToUpdate.isNotEmpty()) {
                    conceptsToUpdate.chunked(500).forEach { conceptDao.updateConcepts(it) }
                }
                if (contentsToDeleteForConcepts.isNotEmpty()) {
                    contentsToDeleteForConcepts.distinct().chunked(500).forEach { conceptDao.deleteContentsForConcepts(it) }
                }
                if (contentsToInsertAll.isNotEmpty()) {
                    contentsToInsertAll.chunked(1000).forEach { conceptDao.insertContents(it) }
                    val updatedConceptsById = conceptsToUpdate.associateBy { it.id }
                    val insertedByConcept = contentsToInsertAll.groupBy { it.conceptId }
                    val now = System.currentTimeMillis()
                    for ((cid, cts) in insertedByConcept) {
                        if (cts.none { it.languageCode.equals("fa", ignoreCase = true) }) continue
                        val esConcept = updatedConceptsById[cid] ?: conceptDao.getConceptById(cid) ?: continue
                        BilingualCatalogSupport.syncConceptTranslations(
                            conceptDao = conceptDao,
                            translationDao = translationDao,
                            esConcept = esConcept,
                            contents = cts,
                            source = if (esConcept.scope == "global") "SEED" else "USER",
                            now = now,
                            learningDao = learningDao
                        )
                    }
                }
                if (conceptCategoriesToDeleteForConcepts.isNotEmpty()) {
                    conceptCategoriesToDeleteForConcepts.distinct().chunked(500).forEach { conceptDao.deleteConceptCategoriesForConcepts(it) }
                }
                if (conceptCategoriesToInsertAll.isNotEmpty()) {
                    conceptCategoriesToInsertAll.chunked(1000).forEach { conceptDao.insertConceptCategories(it) }
                }
                if (learningStatesToUpdate.isNotEmpty()) {
                    learningStatesToUpdate.chunked(500).forEach { learningDao.insertLearningStates(it) }
                    if (syncOutboxRecorder != null) {
                        for (ls in learningStatesToUpdate) {
                            syncOutboxRecorder.recordLearningState(ls)
                        }
                    }
                }
                if (difficultyStatesToUpdate.isNotEmpty()) {
                    difficultyStatesToUpdate.chunked(500).forEach { learningDao.insertDifficultyStates(it) }
                    if (syncOutboxRecorder != null) {
                        for (ds in difficultyStatesToUpdate) {
                            syncOutboxRecorder.recordDifficultyState(ds)
                        }
                    }
                }
                if (userCardStatesToUpsert.isNotEmpty()) {
                    val userCardStateDao = database.userCardStateDao()
                    userCardStatesToUpsert.chunked(500).forEach { userCardStateDao.upsertAll(it) }
                }
                if (focusConceptsToUpsert.isNotEmpty()) {
                    focusConceptDao.upsertFocusConcepts(focusConceptsToUpsert)
                    if (syncOutboxRecorder != null) {
                        for (fc in focusConceptsToUpsert) {
                            syncOutboxRecorder.recordFocusConcept(fc)
                        }
                    }
                }
                if (duplicateIdsToRepoint.isNotEmpty()) {
                    val settingsDao = database.settingsDao()
                    val existingRedirects = settingsDao.getSetting(LOCAL_MERGED_REDIRECTS_KEY)
                    val updatedRedirects = mergeAndSerializeRedirects(existingRedirects, duplicateIdsToRepoint)
                    settingsDao.setSetting(SettingEntity(LOCAL_MERGED_REDIRECTS_KEY, updatedRedirects))
                }
                if (conceptsToDeletePerm.isNotEmpty()) {
                    val toDelete = conceptsToDeletePerm.distinct()
                    toDelete.chunked(500).forEach { chunk ->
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

        val totalRemaining = totalScanned - mergedCount
        LibraryAuditReport(
            totalScanned = totalScanned,
            mergedCount = mergedCount,
            cleanedCount = cleanedCount,
            totalRemaining = totalRemaining,
            actions = actions,
            needsReviewCount = 0,
            reviewItems = emptyList()
        )
    }
}
