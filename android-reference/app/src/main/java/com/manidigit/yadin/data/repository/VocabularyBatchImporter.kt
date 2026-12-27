package com.manidigit.yadin.data.repository

import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.DuplicatePolicy
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.ImportSummary
import com.manidigit.yadin.domain.model.ParsedEntry
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import java.util.UUID

internal class VocabularyBatchImporter(
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val addWord: suspend (
        sourceText: String,
        translations: List<String>,
        categoryId: String?,
        note: String?,
        entryType: EntryType,
        initialDifficulty: VocabularyDifficulty
    ) -> Result<String>,
    private val updateWord: suspend (
        conceptId: String,
        sourceText: String,
        translations: List<String>,
        categoryId: String?,
        note: String?,
        direction: CardDirection,
        entryType: EntryType
    ) -> Result<Unit>,
    private val updateConceptDifficulty: suspend (conceptId: String, difficulty: VocabularyDifficulty) -> Unit
) {
    suspend fun importParsedEntries(
        entries: List<ParsedEntry>,
        policy: DuplicatePolicy,
        targetCategoryId: String? = null,
        direction: CardDirection = CardDirection.NORMAL,
        targetDifficulty: VocabularyDifficulty = VocabularyDifficulty.EASY,
        onProgress: (Int, Int) -> Unit
    ): ImportSummary {
        val total = entries.size
        var addedCount = 0
        var updatedCount = 0
        var skippedCount = 0

        database.withTransaction {
            val (sourceLang, targetLang) = direction.resolveSourceAndTarget()
            val allCategories = conceptDao.getAllCategories().toMutableList()

            val activeConceptIds = conceptDao.getAllConcepts().filter { it.active }.map { it.id }.toSet()
            val activeSourceContents = conceptDao.getAllContents()
                .filter { it.languageCode == sourceLang && it.conceptId in activeConceptIds }
            val byAccentKey = mutableMapOf<String, MutableList<Pair<ContentEntity, TextUtilities.SpanishHeadwordAnalysis>>>()
            for (sc in activeSourceContents) {
                val analysis = TextUtilities.analyzeSpanishHeadword(sc.text)
                if (analysis.accentInsensitiveKey.isNotBlank()) {
                    byAccentKey.getOrPut(analysis.accentInsensitiveKey) { mutableListOf() }.add(sc to analysis)
                }
            }

            fun registerSourceContentInIndex(conceptId: String, text: String, note: String?) {
                val entity = ContentEntity(
                    id = UUID.randomUUID().toString(),
                    conceptId = conceptId,
                    languageCode = sourceLang,
                    text = text,
                    canonicalKey = TextUtilities.toCanonicalKey(text),
                    note = note,
                    translationIndex = 0
                )
                val analysis = TextUtilities.analyzeSpanishHeadword(text)
                if (analysis.accentInsensitiveKey.isNotBlank()) {
                    val list = byAccentKey.getOrPut(analysis.accentInsensitiveKey) { mutableListOf() }
                    list.removeAll { it.first.conceptId == conceptId }
                    list.add(entity to analysis)
                }
            }

            entries.forEachIndexed { index, entry ->
                val cleanSource = entry.sourceText.trim()
                val canonical = TextUtilities.toCanonicalKey(cleanSource)
                val entryAnalysis = TextUtilities.analyzeSpanishHeadword(cleanSource)

                var existingContent = conceptDao.findActiveContentByCanonicalKey(sourceLang, canonical)
                if (existingContent == null && sourceLang == "es" && policy != DuplicatePolicy.KEEP_SEPARATE) {
                    // ۱. تطبیق بر اساس کلید بدون حرف تعریف (مانند El testigo و Testigo)
                    existingContent = byAccentKey[entryAnalysis.accentInsensitiveKey]
                        ?.firstOrNull()
                        ?.first

                    // ۲. اگر ورودی جدید فرم جمع است، جستجوی فرم مفرد موجود در دیتابیس
                    if (existingContent == null) {
                        val candidateSingKeys = TextUtilities.spanishSingularCandidateKeys(entryAnalysis)
                        existingContent = candidateSingKeys
                            .flatMap { key -> byAccentKey[key].orEmpty() }
                            .firstOrNull { (_, existingAnalysis) ->
                                TextUtilities.isSpanishPhrasePluralOf(
                                    pluralAnalysis = entryAnalysis,
                                    singularAnalysis = existingAnalysis,
                                    pluralPersianTranslations = entry.translations
                                )
                            }?.first
                    }

                    // ۳. اگر ورودی جدید فرم مفرد است، بررسی اینکه آیا فرم جمع آن قبلاً در دیتابیس ثبت شده است
                    if (existingContent == null && entryAnalysis.accentInsensitiveKey.isNotBlank()) {
                        existingContent = byAccentKey.values
                            .asSequence()
                            .flatten()
                            .firstOrNull { (_, existingAnalysis) ->
                                TextUtilities.isSpanishPhrasePluralOf(
                                    pluralAnalysis = existingAnalysis,
                                    singularAnalysis = entryAnalysis
                                )
                            }?.first
                    }

                    // ۴. اگر ورودی جدید فرم مذکر یا مؤنث واژه‌ای است که فرم جفت آن در دیتابیس وجود دارد، ادغام با فرمت اسلش (/)
                    if (existingContent == null) {
                        val partnerKeys = TextUtilities.spanishGenderPartnerCandidateKeys(entryAnalysis)
                        existingContent = partnerKeys
                            .flatMap { key -> byAccentKey[key].orEmpty() }
                            .firstOrNull { (_, existingAnalysis) ->
                                TextUtilities.isSpanishMasculineFemininePair(
                                    firstAnalysis = entryAnalysis,
                                    secondAnalysis = existingAnalysis,
                                    firstTranslations = entry.translations
                                )
                            }?.first
                    }
                }

                val enrichedNote = VocabularyNoteFormatter.formatEnrichedNote(entry)

                // ISS-49: Resolve categories from entry or fallback to targetCategoryId
                val entryCategoryIds = mutableListOf<String>()
                entry.categoryNames.forEach { catName ->
                    val clean = catName.trim()
                    if (clean.isNotBlank()) {
                        val matched = allCategories.find { it.name.equals(clean, ignoreCase = true) }
                        val catId = matched?.id ?: run {
                            val newCatId = UUID.randomUUID().toString()
                            val newCat = CategoryEntity(id = newCatId, name = clean, sortOrder = allCategories.size, isDefault = false)
                            conceptDao.insertCategory(newCat)
                            allCategories.add(newCat)
                            newCatId
                        }
                        entryCategoryIds.add(catId)
                    }
                }
                val primaryCatId = entryCategoryIds.firstOrNull() ?: targetCategoryId

                if (existingContent != null) {
                    val existingConcept = conceptDao.getConceptById(existingContent.conceptId)
                    val effectiveCat = primaryCatId ?: existingConcept?.categoryId
                    when (policy) {
                        DuplicatePolicy.SKIP -> {
                            skippedCount++
                        }
                        DuplicatePolicy.REPLACE -> {
                            val res = updateWord(
                                existingContent.conceptId,
                                cleanSource,
                                entry.translations,
                                effectiveCat,
                                enrichedNote,
                                direction,
                                entry.entryType
                            )
                            if (res.isSuccess) {
                                updatedCount++
                                updateConceptDifficulty(existingContent.conceptId, targetDifficulty)
                                registerSourceContentInIndex(existingContent.conceptId, cleanSource, enrichedNote)
                                if (entryCategoryIds.size > 1) {
                                    entryCategoryIds.drop(1).forEach { extraCat ->
                                        conceptDao.insertConceptCategory(ConceptCategoryEntity(existingContent.conceptId, extraCat))
                                    }
                                }
                            } else skippedCount++
                        }
                        DuplicatePolicy.MERGE -> {
                            val currentContents = conceptDao.getContentsForConcept(existingContent.conceptId)
                            val existingTranslations = currentContents.filter { it.languageCode == targetLang }.map { it.text }
                            val currentSourceContent = currentContents.firstOrNull { it.languageCode == sourceLang }
                            val existingSourceText = currentSourceContent?.text ?: existingContent.text
                            val existingAnalysis = TextUtilities.analyzeSpanishHeadword(existingSourceText)

                            val incomingIsPluralOfExisting = sourceLang == "es" && TextUtilities.isSpanishPhrasePluralOf(
                                pluralAnalysis = entryAnalysis,
                                singularAnalysis = existingAnalysis,
                                pluralPersianTranslations = entry.translations
                            )
                            val existingIsPluralOfIncoming = sourceLang == "es" && TextUtilities.isSpanishPhrasePluralOf(
                                pluralAnalysis = existingAnalysis,
                                singularAnalysis = entryAnalysis,
                                pluralPersianTranslations = existingTranslations
                            )

                            val finalSourceText = if (sourceLang == "es") {
                                TextUtilities.selectPreferredSpanishHeadword(listOf(existingSourceText, cleanSource))
                                    .ifBlank { existingSourceText }
                            } else {
                                cleanSource
                            }

                            val mergedTranslations = when {
                                incomingIsPluralOfExisting -> {
                                    existingTranslations.ifEmpty { entry.translations }
                                }
                                existingIsPluralOfIncoming -> {
                                    entry.translations.ifEmpty { existingTranslations }
                                }
                                else -> {
                                    TextUtilities.deduplicatePersianTranslations(existingTranslations + entry.translations)
                                        .ifEmpty { (existingTranslations + entry.translations).distinct() }
                                }
                            }

                            var mergedNote = TextUtilities.mergeNotesWithPluralSupport(currentSourceContent?.note, enrichedNote)
                            if (incomingIsPluralOfExisting) {
                                val pluralNote = TextUtilities.formatPluralFormNote(cleanSource, entry.translations)
                                mergedNote = TextUtilities.mergeNotesWithPluralSupport(mergedNote, pluralNote)
                            } else if (existingIsPluralOfIncoming) {
                                val pluralNote = TextUtilities.formatPluralFormNote(existingSourceText, existingTranslations)
                                mergedNote = TextUtilities.mergeNotesWithPluralSupport(mergedNote, pluralNote)
                            }

                            val res = updateWord(
                                existingContent.conceptId,
                                finalSourceText,
                                mergedTranslations,
                                effectiveCat,
                                mergedNote,
                                direction,
                                entry.entryType
                            )
                            if (res.isSuccess) {
                                updatedCount++
                                if (targetDifficulty != VocabularyDifficulty.EASY) {
                                    updateConceptDifficulty(existingContent.conceptId, targetDifficulty)
                                }
                                registerSourceContentInIndex(existingContent.conceptId, finalSourceText, mergedNote)
                                if (entryCategoryIds.size > 1) {
                                    entryCategoryIds.drop(1).forEach { extraCat ->
                                        conceptDao.insertConceptCategory(ConceptCategoryEntity(existingContent.conceptId, extraCat))
                                    }
                                }
                            } else skippedCount++
                        }
                        DuplicatePolicy.KEEP_SEPARATE -> {
                            val res = addWord(
                                cleanSource,
                                entry.translations,
                                primaryCatId,
                                enrichedNote,
                                entry.entryType,
                                targetDifficulty
                            )
                            if (res.isSuccess) {
                                addedCount++
                                res.getOrNull()?.let { newConceptId ->
                                    registerSourceContentInIndex(newConceptId, cleanSource, enrichedNote)
                                    if (entryCategoryIds.size > 1) {
                                        entryCategoryIds.drop(1).forEach { extraCat ->
                                            conceptDao.insertConceptCategory(ConceptCategoryEntity(newConceptId, extraCat))
                                        }
                                    }
                                }
                            } else skippedCount++
                        }
                    }
                } else {
                    val res = addWord(
                        cleanSource,
                        entry.translations,
                        primaryCatId,
                        enrichedNote,
                        entry.entryType,
                        targetDifficulty
                    )
                    if (res.isSuccess) {
                        addedCount++
                        res.getOrNull()?.let { newConceptId ->
                            registerSourceContentInIndex(newConceptId, cleanSource, enrichedNote)
                            if (entryCategoryIds.size > 1) {
                                entryCategoryIds.drop(1).forEach { extraCat ->
                                    conceptDao.insertConceptCategory(ConceptCategoryEntity(newConceptId, extraCat))
                                }
                            }
                        }
                    } else skippedCount++
                }
                onProgress(index + 1, total)
            }
        }
        val catName = targetCategoryId?.let { conceptDao.getCategoryById(it)?.name }
        return ImportSummary(
            totalProcessed = total,
            addedCount = addedCount,
            updatedCount = updatedCount,
            skippedCount = skippedCount,
            categoryName = catName,
            difficulty = targetDifficulty
        )
    }
}
