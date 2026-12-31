package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.domain.model.AuditActionDetail
import com.manidigit.yadin.domain.model.AuditActionType
import com.manidigit.yadin.domain.model.AuditReviewItem
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.text.TextUtilities
import java.util.Locale

/**
 * In-app Persian (`fa`) library audit, hygiene cleanup, and scope-isolated deduplication helper.
 * Operates alongside Spanish (`es`) audit without crossing `global`/`personal` boundaries or
 * auto-merging/auto-splitting ambiguous ZWNJ or multi-meaning entries.
 */
internal object PersianLibraryAuditHelper {

    data class PersianScanOutcome(
        val totalScanned: Int,
        val mergedCount: Int,
        val cleanedCount: Int,
        val actions: List<AuditActionDetail>,
        val reviewItems: List<AuditReviewItem>
    )

    data class PersianFixOutcome(
        val totalScanned: Int,
        val mergedCount: Int,
        val cleanedCount: Int,
        val actions: List<AuditActionDetail>
    )

    internal data class FaWorkingItem(
        val concept: ConceptEntity,
        val rawText: String,
        val prep: PersianHygieneEngine.PreprocessedPersian,
        val esLinks: List<TranslationEntity>,
        val esPreview: String,
        val learningStates: List<LearningStateEntity>,
        val difficultyStates: List<DifficultyStateEntity>
    )

    internal fun isEnglish(): Boolean =
        Locale.getDefault().language.equals("en", ignoreCase = true)

    internal fun tr(fa: String, en: String): String =
        if (isEnglish()) en else fa

    internal fun stageRank(stage: Stage?): Int = when (stage) {
        Stage.LEARNED -> 4
        Stage.MONTHLY -> 3
        Stage.WEEKLY -> 2
        Stage.DAILY -> 1
        null -> 0
    }

    private fun isSignatureDismissed(conceptId: String, rawText: String, dismissedSet: Set<String>): Boolean {
        val sig = "$conceptId:${TextUtilities.cleanText(rawText).hashCode()}"
        return conceptId in dismissedSet || sig in dismissedSet
    }

    internal fun selectPrimaryFa(items: List<FaWorkingItem>): FaWorkingItem {
        return items.maxWithOrNull(
            compareBy<FaWorkingItem> { item ->
                val rev = item.learningStates.firstOrNull { it.direction == CardDirection.REVERSE }
                stageRank(rev?.stage)
            }
                .thenBy { item ->
                    val rev = item.learningStates.firstOrNull { it.direction == CardDirection.REVERSE }
                    (rev?.sm2Repetitions ?: 0) + (rev?.fsrsReps ?: 0)
                }
                .thenBy { PersianHygieneEngine.orthographyQualityScore(it.rawText) }
                .thenBy { it.esLinks.size }
                .thenBy { -it.concept.createdAt }
        ) ?: items.first()
    }

    private fun buildReason(prep: PersianHygieneEngine.PreprocessedPersian): String {
        return when (prep.rejectionReason) {
            PersianHygieneEngine.RejectionReason.EMPTY_OR_PUNCT_ONLY ->
                tr("کلمه فارسی خالی یا فقط علامت نگارشی است", "Persian word is empty or punctuation-only")
            PersianHygieneEngine.RejectionReason.SQL_FRAGMENT ->
                tr("متن فارسی شامل علامت یا عبارت ناقص از مهاجرت داده است", "Persian text contains broken markup or fragment characters")
            PersianHygieneEngine.RejectionReason.SPANISH_PROSE_OR_LATIN ->
                tr("در فیلد فارسی حروف لاتین یا توضیح غیرفارسی دیده می‌شود", "Persian field contains Latin characters or non-Persian text")
            PersianHygieneEngine.RejectionReason.GRAMMAR_META_EXPLANATION ->
                tr("متن شبیه توضیح دستوری یا یادداشت آموزشی است؛ بهتر است متن کوتاه کلمه اصلاح شود", "Text looks like a grammar explanation rather than a concise word")
            null ->
                if (prep.hasCompoundDelimiter) {
                    tr("چند معنی یا جداکننده در یک مدخل فارسی وجود دارد — در صورت نیاز ویرایش یا با یادداشت تفکیک کنید", "Multiple meanings/delimiters in Persian entry — edit or separate cleanly")
                } else {
                    tr("پرانتز توضیحی فارسی نیازمند بازبینی دستی است", "Persian parenthetical note needs manual review")
                }
        }
    }

    suspend fun scanPersianConcepts(
        database: YadinDatabase,
        conceptDao: ConceptDao,
        learningDao: LearningDao,
        dismissedSet: Set<String>
    ): PersianScanOutcome {
        val faConcepts = conceptDao.getConceptsByLanguage("fa").filter { it.active }
        if (faConcepts.isEmpty()) {
            return PersianScanOutcome(0, 0, 0, emptyList(), emptyList())
        }

        val translationDao = database.translationDao()
        val allTranslations = translationDao.getAllActiveTranslations()
        val esConceptsById = conceptDao.getAllConcepts().filter { it.active }.associateBy { it.id }
        val activeTrByFa = allTranslations
            .filter { esConceptsById.containsKey(it.esId) }
            .groupBy { it.faId }
        val learningByConcept = learningDao.getAllLearningStates().groupBy { it.conceptId }
        val diffByConcept = learningDao.getAllDifficultyStates().groupBy { it.conceptId }

        val actions = mutableListOf<AuditActionDetail>()
        val pendingCleanActions = mutableListOf<Pair<String, AuditActionDetail>>()
        val reviewItems = mutableListOf<AuditReviewItem>()
        val existingReviewIds = HashSet<String>()
        var autoCleanCount = 0
        var mergedCount = 0

        val working = ArrayList<FaWorkingItem>(faConcepts.size)
        for (fa in faConcepts) {
            val raw = fa.fullText.orEmpty()
            val prep = PersianHygieneEngine.preprocess(raw, fa.entryType)
            val links = activeTrByFa[fa.id].orEmpty()
            val esPreview = links.mapNotNull { esConceptsById[it.esId]?.fullText }.distinct().take(3).joinToString("، ")

            if (prep.status == PersianHygieneEngine.Status.REJECTED_NOISE ||
                prep.status == PersianHygieneEngine.Status.AMBIGUOUS_COMPOUND_HOLD
            ) {
                if (!isSignatureDismissed(fa.id, raw, dismissedSet)) {
                    existingReviewIds.add(fa.id)
                    reviewItems.add(
                        AuditReviewItem(
                            conceptId = fa.id,
                            originalWord = raw,
                            originalTranslation = esPreview,
                            suggestedWord = prep.headword.ifBlank { prep.cleanedText.ifBlank { raw } },
                            suggestedTranslation = esPreview,
                            suggestedNote = prep.extractedNote,
                            reason = buildReason(prep),
                            confidence = if (prep.status == PersianHygieneEngine.Status.REJECTED_NOISE) 0.45 else 0.72,
                            isPersian = true
                        )
                    )
                }
            } else if (prep.isModified) {
                pendingCleanActions.add(
                    fa.id to AuditActionDetail(
                        originalText = raw,
                        cleanedText = prep.headword,
                        actionType = if (prep.extractedNote != null) AuditActionType.NOTE_EXTRACTED else AuditActionType.CLEANED,
                        description = if (prep.extractedNote != null) {
                            tr("اصلاح نگارش فارسی و انتقال برچسب «${prep.extractedNote}» به یادداشت", "Cleaned Persian spelling and moved label «${prep.extractedNote}» to note")
                        } else {
                            tr("اصلاح نگارش و نیم‌فاصله کلمه فارسی", "Cleaned Persian orthography and spacing")
                        }
                    )
                )
            }

            working.add(
                FaWorkingItem(
                    concept = fa,
                    rawText = raw,
                    prep = prep,
                    esLinks = links,
                    esPreview = esPreview,
                    learningStates = learningByConcept[fa.id].orEmpty(),
                    difficultyStates = diffByConcept[fa.id].orEmpty()
                )
            )
        }

        // Exact normalized duplicates within the SAME scope -> auto-merge candidates
        val definiteByScopeAndNorm = working
            .filter { it.prep.normalizedKey.isNotEmpty() && it.prep.status != PersianHygieneEngine.Status.REJECTED_NOISE }
            .groupBy { it.concept.scope to it.prep.normalizedKey }
            .values
            .filter { it.size > 1 }

        val alreadyInDefiniteIds = HashSet<String>()
        for (group in definiteByScopeAndNorm) {
            group.forEach { alreadyInDefiniteIds.add(it.concept.id) }
            val primary = selectPrimaryFa(group)
            mergedCount += (group.size - 1)
            val originalForms = PersianHygieneEngine.formatDuplicateGroupLabel(
                group.map { it.rawText },
                english = isEnglish()
            )
            actions.add(
                AuditActionDetail(
                    originalText = originalForms,
                    cleanedText = primary.prep.headword.ifBlank { primary.rawText },
                    actionType = AuditActionType.MERGED,
                    description = tr(
                        "امکان ادغام ${group.size} کلمه فارسی همسان با حفظ پیشرفت مرور و لینک‌های اسپانیایی",
                        "Can merge ${group.size} identical Persian words keeping review progress and Spanish links"
                    )
                )
            )
        }

        // ZWNJ / spacing orthographic variants within SAME scope -> 3-tier AI-supervised resolution
        val zwnjClusters = working
            .filter {
                it.concept.id !in alreadyInDefiniteIds &&
                    it.prep.zwnjCollapsedKey.isNotEmpty() &&
                    it.prep.status != PersianHygieneEngine.Status.REJECTED_NOISE
            }
            .groupBy { it.concept.scope to it.prep.zwnjCollapsedKey }
            .values
            .filter { cluster ->
                cluster.size > 1 && cluster.map { it.prep.normalizedKey }.distinct().size > 1
            }

        val autoMergedZwnjIds = HashSet<String>()
        for (cluster in zwnjClusters) {
            val primary = selectPrimaryFa(cluster)
            val primEsTexts = primary.esLinks.mapNotNull { esConceptsById[it.esId]?.fullText }
            val autoMergeMembers = mutableListOf<FaWorkingItem>()
            var canonicalTargetWord: String? = null
            var autoMergeReason = ""

            for (secondary in cluster) {
                if (secondary.concept.id == primary.concept.id) continue
                val secEsTexts = secondary.esLinks.mapNotNull { esConceptsById[it.esId]?.fullText }
                val decision = PersianHygieneEngine.resolveZwnjPairVerdict(
                    textA = primary.prep.headword.ifBlank { primary.rawText },
                    esLinksA = primEsTexts,
                    textB = secondary.prep.headword.ifBlank { secondary.rawText },
                    esLinksB = secEsTexts
                )
                when (decision.verdict) {
                    PersianHygieneEngine.ZwnjVerdict.AUTO_MERGE -> {
                        autoMergeMembers.add(secondary)
                        if (canonicalTargetWord == null && !decision.canonicalForm.isNullOrBlank()) {
                            canonicalTargetWord = decision.canonicalForm
                        }
                        if (autoMergeReason.isEmpty()) autoMergeReason = decision.reason
                    }
                    PersianHygieneEngine.ZwnjVerdict.KEEP_SEPARATE -> {
                        // AI-verified distinct meaning (e.g. پاسخگو vs پاسخ‌گو) -> keep separate silently
                    }
                    PersianHygieneEngine.ZwnjVerdict.MANUAL_REVIEW -> {
                        val primaryWord = primary.prep.headword.ifBlank { primary.rawText }
                        if (secondary.concept.id !in existingReviewIds &&
                            !isSignatureDismissed(secondary.concept.id, secondary.rawText, dismissedSet)
                        ) {
                            existingReviewIds.add(secondary.concept.id)
                            reviewItems.add(
                                AuditReviewItem(
                                    conceptId = secondary.concept.id,
                                    originalWord = secondary.rawText,
                                    originalTranslation = secondary.esPreview,
                                    suggestedWord = secondary.prep.headword.ifBlank { secondary.rawText },
                                    suggestedTranslation = secondary.esPreview,
                                    suggestedNote = secondary.prep.extractedNote,
                                    reason = tr(
                                        "${decision.reason} — مشابه «$primaryWord» (${primary.esPreview})",
                                        "Orthographic/ZWNJ variant of «$primaryWord» (${primary.esPreview}) — merge or keep separate"
                                    ),
                                    confidence = 0.75,
                                    mergeTargetConceptId = primary.concept.id,
                                    mergeTargetWord = primaryWord,
                                    mergeTargetTranslation = primary.esPreview,
                                    isPersian = true
                                )
                            )
                        }
                    }
                }
            }

            if (autoMergeMembers.isNotEmpty()) {
                val mergedGroup = listOf(primary) + autoMergeMembers
                mergedGroup.forEach { autoMergedZwnjIds.add(it.concept.id) }
                mergedCount += autoMergeMembers.size
                val targetWord = canonicalTargetWord ?: primary.prep.headword.ifBlank { primary.rawText }
                val originalForms = PersianHygieneEngine.formatDuplicateGroupLabel(
                    mergedGroup.map { it.rawText },
                    english = isEnglish()
                )
                actions.add(
                    AuditActionDetail(
                        originalText = originalForms,
                        cleanedText = targetWord,
                        actionType = AuditActionType.MERGED,
                        description = if (autoMergeReason.isNotEmpty()) {
                            tr("ادغام هوشمند نیم‌فاصله: $autoMergeReason", "Smart ZWNJ merge: $autoMergeReason")
                        } else {
                            tr(
                                "ادغام هوشمند ${mergedGroup.size} صورت هم‌معنای فارسی به «$targetWord»",
                                "Smart merge of ${mergedGroup.size} identical Persian forms into «$targetWord»"
                            )
                        }
                    )
                )
            }
        }

        for ((faId, cleanDetail) in pendingCleanActions) {
            if (faId !in alreadyInDefiniteIds && faId !in autoMergedZwnjIds) {
                autoCleanCount++
                actions.add(cleanDetail)
            }
        }

        return PersianScanOutcome(
            totalScanned = faConcepts.size,
            mergedCount = mergedCount,
            cleanedCount = autoCleanCount,
            actions = actions,
            reviewItems = reviewItems
        )
    }

    suspend fun applyModifiedFaReviewItems(
        database: YadinDatabase,
        conceptDao: ConceptDao,
        learningDao: LearningDao,
        modifiedFaItems: List<AuditReviewItem>,
        explicitMergeTargets: Map<String, String>
    ): Pair<Int, List<AuditActionDetail>> = PersianAuditFixHelper.applyModifiedFaReviewItems(
        database = database,
        conceptDao = conceptDao,
        learningDao = learningDao,
        modifiedFaItems = modifiedFaItems,
        explicitMergeTargets = explicitMergeTargets
    )

    suspend fun applyPersianAuditFixes(
        database: YadinDatabase,
        conceptDao: ConceptDao,
        learningDao: LearningDao,
        reviewSessionDao: ReviewSessionDao,
        explicitMergeTargets: Map<String, String>,
        skippedReviewEditIds: Set<String>
    ): PersianFixOutcome = PersianAuditFixHelper.applyPersianAuditFixes(
        database = database,
        conceptDao = conceptDao,
        learningDao = learningDao,
        reviewSessionDao = reviewSessionDao,
        explicitMergeTargets = explicitMergeTargets,
        skippedReviewEditIds = skippedReviewEditIds
    )
}
