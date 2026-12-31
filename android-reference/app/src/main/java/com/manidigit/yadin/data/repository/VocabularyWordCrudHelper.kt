package com.manidigit.yadin.data.repository

import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.ConceptRelationDao
import com.manidigit.yadin.data.local.dao.FocusConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.sync.SyncOutboxRecorder
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.LanguageConstants
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.domain.time.ClockAndDayMath
import java.util.UUID

internal class VocabularyWordCrudHelper(
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val focusConceptDao: FocusConceptDao,
    private val conceptRelationDao: ConceptRelationDao,
    private val syncOutboxRecorder: SyncOutboxRecorder?
) {
    suspend fun reactivateWord(conceptId: String): Result<Unit> {
        return try {
            database.withTransaction {
                val now = System.currentTimeMillis()
                conceptDao.reactivateConcept(conceptId, now)
                val reactivatedConcept = conceptDao.getConceptById(conceptId)
                if (reactivatedConcept != null) {
                    val contents = conceptDao.getContentsForConcept(conceptId)
                    val categories = conceptDao.getCategoriesForConcept(conceptId).map { it.id }
                    val diff = learningDao.getDifficultyState(conceptId, CardDirection.NORMAL)?.current?.name
                        ?: VocabularyDifficulty.EASY.name
                    syncOutboxRecorder?.recordPersonalConceptUpsert(
                        concept = reactivatedConcept,
                        contents = contents,
                        categoryIds = categories,
                        defaultDifficulty = diff
                    )
                }
            }
            Result.success(Unit)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun purgeInactiveWords(): Int {
        val purgedCount = database.withTransaction {
            val inactives = conceptDao.getInactiveConcepts()
            if (inactives.isEmpty()) return@withTransaction 0
            val ids = inactives.map { it.id }
            ids.chunked(300).forEach { chunk ->
                conceptRelationDao.deleteRelationsForConcepts(chunk)
                focusConceptDao.deleteFocusConceptsForConcepts(chunk)
                database.translationDao().deleteTranslationsForConcepts(chunk)
                conceptDao.deleteContentsForConcepts(chunk)
                conceptDao.deleteConceptCategoriesForConcepts(chunk)
                learningDao.deleteLearningStatesForConcepts(chunk)
                learningDao.deleteDifficultyStatesForConcepts(chunk)
                reviewSessionDao.deleteSessionItemsForConcepts(chunk)
                reviewSessionDao.deleteHistoryForConcepts(chunk)
                conceptDao.deleteConceptsPermanently(chunk)
            }
            reviewSessionDao.deleteEmptySessions()
            inactives.size
        }
        if (purgedCount > 0) {
            database.compactStorage(runVacuum = true)
        }
        return purgedCount
    }

    suspend fun addWord(
        sourceText: String,
        translations: List<String>,
        categoryId: String? = null,
        note: String? = null,
        direction: CardDirection = CardDirection.NORMAL,
        entryType: EntryType = EntryType.WORD,
        categoryIds: List<String> = emptyList(),
        initialDifficulty: VocabularyDifficulty = VocabularyDifficulty.EASY,
        grammarRole: GrammarRole? = null,
        isNegative: Boolean = false
    ): Result<String> {
        val isEn = java.util.Locale.getDefault().language == "en"
        val cleanSource = sourceText.trim()
        if (cleanSource.isEmpty()) {
            return Result.failure(
                IllegalArgumentException(
                    if (isEn) "Source word cannot be empty" else "واژه ورودی نمی‌تواند خالی باشد"
                )
            )
        }
        val cleanTranslations = translations.map { it.trim() }.filter { it.isNotEmpty() }
        if (cleanTranslations.isEmpty()) {
            return Result.failure(
                IllegalArgumentException(
                    if (isEn) "At least one translation must be entered" else "حداقل یک ترجمه باید وارد شود"
                )
            )
        }

        // حفظ نقش اصیل زبان‌ها در پایگاه داده (اسپانیایی: مبدأ، فارسی: مقصد)
        val canonicalSourceLang = LanguageConstants.DEFAULT_SOURCE_LANGUAGE
        val canonicalTargetLang = LanguageConstants.DEFAULT_TARGET_LANGUAGE
        val (rawSourceText, rawFinalTranslations) = if (direction == CardDirection.REVERSE) {
            val spanishWord = cleanTranslations.firstOrNull { it.isNotBlank() } ?: cleanSource
            val sourcePersianList = cleanSource.split("،", ",", "\n").map { it.trim() }.filter { it.isNotEmpty() }
            val extraPersianList = cleanTranslations.drop(1).filter { it.isNotBlank() }
            val persianTranslations = TextUtilities.deduplicatePersianTranslations(sourcePersianList + extraPersianList)
            Pair(spanishWord, persianTranslations.ifEmpty { (sourcePersianList + extraPersianList).distinct() })
        } else {
            val deduped = TextUtilities.deduplicatePersianTranslations(cleanTranslations)
            Pair(cleanSource, deduped.ifEmpty { cleanTranslations.distinct() })
        }
        val finalSourceText = TextUtilities.normalizeSpanishPunctuation(rawSourceText).first
        val finalTranslations = rawFinalTranslations.map {
            TextUtilities.normalizePersianTranslation(it, finalSourceText).first
        }.distinct()

        val sourceCanonicalKey = TextUtilities.toCanonicalKey(finalSourceText)
        val now = System.currentTimeMillis()
        val effectivePrimaryCategory = categoryIds.firstOrNull() ?: categoryId

        return database.withTransaction {
            // بررسی عدم وجود واژه فعال تکراری با همین کلید قانونی (Issue 1.1)
            val existingActive = conceptDao.findActiveContentByCanonicalKey(canonicalSourceLang, sourceCanonicalKey)
            if (existingActive != null) {
                val dupMsg = if (isEn) {
                    "This word («$finalSourceText») is already registered in the dictionary."
                } else {
                    "این واژه («$finalSourceText») قبلاً در واژه‌نامه ثبت شده است."
                }
                return@withTransaction Result.failure(
                    IllegalStateException(dupMsg)
                )
            }

            // در صورت وجود واژه غیرفعال، فعال‌سازی مجدد و به‌روزرسانی آن
            val existingAny = conceptDao.findContentByCanonicalKey(canonicalSourceLang, sourceCanonicalKey)
            if (existingAny != null) {
                val existingConcept = conceptDao.getConceptById(existingAny.conceptId)
                if (existingConcept != null && !existingConcept.active) {
                    val updateRes = updateWord(
                        conceptId = existingConcept.id,
                        sourceText = finalSourceText,
                        translations = finalTranslations,
                        categoryId = effectivePrimaryCategory,
                        note = note,
                        direction = CardDirection.NORMAL,
                        entryType = entryType,
                        categoryIds = categoryIds,
                        updateGrammarMeta = true,
                        grammarRole = grammarRole,
                        isNegative = isNegative
                    )
                    return@withTransaction if (updateRes.isSuccess) {
                        updateConceptDifficulty(existingConcept.id, initialDifficulty)
                        Result.success(existingConcept.id)
                    } else {
                        val fallbackErr = if (isEn) "Error reactivating word" else "خطا در فعال‌سازی مجدد واژه"
                        Result.failure(updateRes.exceptionOrNull() ?: Exception(fallbackErr))
                    }
                }
            }

            val conceptId = UUID.randomUUID().toString()
            val concept = ConceptEntity(
                id = conceptId,
                entryType = entryType,
                categoryId = effectivePrimaryCategory,
                active = true,
                createdAt = now,
                updatedAt = now,
                grammarRole = grammarRole,
                isNegative = isNegative,
                scope = "personal",
                languageCode = "es",
                fullText = TextUtilities.cleanText(finalSourceText).take(1024)
            )

            val contents = mutableListOf<ContentEntity>()
            contents.add(
                ContentEntity(
                    id = UUID.randomUUID().toString(),
                    conceptId = conceptId,
                    languageCode = canonicalSourceLang,
                    text = finalSourceText,
                    canonicalKey = TextUtilities.toCanonicalKey(finalSourceText),
                    note = note?.trim()?.ifEmpty { null },
                    translationIndex = 0
                )
            )

            finalTranslations.forEachIndexed { idx, trans ->
                contents.add(
                    ContentEntity(
                        id = UUID.randomUUID().toString(),
                        conceptId = conceptId,
                        languageCode = canonicalTargetLang,
                        text = trans,
                        canonicalKey = TextUtilities.toCanonicalKey(trans),
                        note = null,
                        translationIndex = idx
                    )
                )
            }

            val today = ClockAndDayMath.todayDayString()
            // Default learning and difficulty states for both directions
            val normalLearning = LearningStateEntity(
                id = UUID.randomUUID().toString(),
                conceptId = conceptId,
                direction = CardDirection.NORMAL,
                stage = Stage.DAILY,
                nextReviewDay = today,
                lastReviewedDay = null,
                createdAt = now,
                updatedAt = now
            )
            val reverseLearning = LearningStateEntity(
                id = UUID.randomUUID().toString(),
                conceptId = conceptId,
                direction = CardDirection.REVERSE,
                stage = Stage.DAILY,
                nextReviewDay = today,
                lastReviewedDay = null,
                createdAt = now,
                updatedAt = now
            )
            val normalDiff = DifficultyStateEntity(
                id = UUID.randomUUID().toString(),
                conceptId = conceptId,
                direction = CardDirection.NORMAL,
                current = initialDifficulty,
                hasReachedVeryHard = initialDifficulty == VocabularyDifficulty.VERY_HARD,
                updatedAt = now
            )
            val reverseDiff = DifficultyStateEntity(
                id = UUID.randomUUID().toString(),
                conceptId = conceptId,
                direction = CardDirection.REVERSE,
                current = initialDifficulty,
                hasReachedVeryHard = initialDifficulty == VocabularyDifficulty.VERY_HARD,
                updatedAt = now
            )

            conceptDao.insertConcept(concept)
            conceptDao.insertContents(contents)
            BilingualCatalogSupport.syncConceptTranslations(
                conceptDao = conceptDao,
                translationDao = database.translationDao(),
                esConcept = concept,
                contents = contents,
                source = "USER",
                now = now,
                learningDao = learningDao
            )

            val allCatsToInsert = (categoryIds + listOfNotNull(categoryId)).distinct()
            allCatsToInsert.forEach { catId ->
                conceptDao.insertConceptCategory(ConceptCategoryEntity(conceptId, catId))
            }

            learningDao.insertLearningStates(listOf(normalLearning, reverseLearning))
            learningDao.insertDifficultyStates(listOf(normalDiff, reverseDiff))

            syncOutboxRecorder?.recordPersonalConceptUpsert(
                concept = concept,
                contents = contents,
                categoryIds = allCatsToInsert,
                defaultDifficulty = initialDifficulty.name
            )
            syncOutboxRecorder?.recordLearningState(normalLearning)
            syncOutboxRecorder?.recordLearningState(reverseLearning)
            syncOutboxRecorder?.recordDifficultyState(normalDiff)
            syncOutboxRecorder?.recordDifficultyState(reverseDiff)

            Result.success(conceptId)
        }
    }

    suspend fun updateWord(
        conceptId: String,
        sourceText: String,
        translations: List<String>,
        categoryId: String?,
        note: String?,
        direction: CardDirection = CardDirection.NORMAL,
        entryType: EntryType? = null,
        categoryIds: List<String> = emptyList(),
        updateGrammarMeta: Boolean = false,
        grammarRole: GrammarRole? = null,
        isNegative: Boolean = false
    ): Result<Unit> {
        return database.withTransaction {
            val existing = conceptDao.getConceptById(conceptId)
                ?: return@withTransaction Result.failure(
                    IllegalArgumentException(
                        if (java.util.Locale.getDefault().language == "en") "Concept not found" else "مفهوم یافت نشد"
                    )
                )
            if (existing.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)) {
                return@withTransaction Result.failure(
                    IllegalStateException("مدخل عمومی مستقل فارسی فقط خواندنی است.")
                )
            }
            if (existing.scope.equals("global", ignoreCase = true)) {
                return@withTransaction Result.failure(
                    IllegalStateException("مدخل عمومی فقط توسط مدیر قابل ویرایش است.")
                )
            }
            val now = System.currentTimeMillis()
            val effectivePrimaryCategory = categoryIds.firstOrNull() ?: categoryId
            val updatedConceptEntity = existing.copy(
                categoryId = effectivePrimaryCategory,
                entryType = entryType ?: existing.entryType,
                active = true,
                updatedAt = now,
                grammarRole = if (updateGrammarMeta) grammarRole else existing.grammarRole,
                isNegative = if (updateGrammarMeta) isNegative else existing.isNegative
            )
            conceptDao.updateConcept(updatedConceptEntity)

            // ISS-21 & ISS-10: Synchronize concept_categories join table
            conceptDao.deleteConceptCategories(conceptId)
            val allCatsToInsert = (categoryIds + listOfNotNull(categoryId)).distinct()
            allCatsToInsert.forEach { catId ->
                conceptDao.insertConceptCategory(ConceptCategoryEntity(conceptId, catId))
            }

            val canonicalSourceLang = LanguageConstants.DEFAULT_SOURCE_LANGUAGE
            val canonicalTargetLang = LanguageConstants.DEFAULT_TARGET_LANGUAGE

            val cleanSource = sourceText.trim()
            val cleanTranslations = translations.map { it.trim() }.filter { it.isNotEmpty() }.distinct()

            // اصلاح جابه‌جایی ناصحیح زبان مبدأ و مقصد در ویرایش از جهت برعکس (REVERSE)
            val (rawSourceText, rawFinalTranslations) = if (direction == CardDirection.REVERSE) {
                val spanishWord = cleanTranslations.firstOrNull { it.isNotBlank() } ?: cleanSource
                val sourcePersianList = cleanSource.split("،", ",", "\n").map { it.trim() }.filter { it.isNotEmpty() }
                val extraPersianList = cleanTranslations.drop(1).filter { it.isNotBlank() }
                val persianTranslations = TextUtilities.deduplicatePersianTranslations(sourcePersianList + extraPersianList)
                Pair(spanishWord, persianTranslations.ifEmpty { (sourcePersianList + extraPersianList).distinct() })
            } else {
                val deduped = TextUtilities.deduplicatePersianTranslations(cleanTranslations)
                Pair(cleanSource, deduped.ifEmpty { cleanTranslations })
            }
            val finalSourceText = TextUtilities.normalizeSpanishPunctuation(rawSourceText).first
            val finalTranslations = rawFinalTranslations.map {
                TextUtilities.normalizePersianTranslation(it, finalSourceText).first
            }.distinct()

            // بررسی عدم تداخل کلید قانونی با واژه‌های فعال دیگر (Issue 1.1)
            val newCanonicalKey = TextUtilities.toCanonicalKey(finalSourceText)
            val conflict = conceptDao.findActiveContentByCanonicalKey(canonicalSourceLang, newCanonicalKey)
            if (conflict != null && conflict.conceptId != conceptId) {
                val msg = if (java.util.Locale.getDefault().language == "en") {
                    "This word («$finalSourceText») is already registered in the dictionary."
                } else {
                    "این واژه («$finalSourceText») قبلاً در واژه‌نامه ثبت شده است."
                }
                return@withTransaction Result.failure(
                    IllegalStateException(msg)
                )
            }

            // ISS-21: Preserve stable IDs instead of deleting all contents and generating random UUIDs
            val existingContents = conceptDao.getContentsForConcept(conceptId)
            val existingSource = existingContents.firstOrNull { it.languageCode != canonicalTargetLang }
                ?: existingContents.firstOrNull { it.languageCode == canonicalSourceLang }
            val existingTargets = existingContents.filter { it.languageCode == canonicalTargetLang }.sortedBy { it.translationIndex }

            val sourceId = existingSource?.id ?: UUID.randomUUID().toString()
            val updatedSource = ContentEntity(
                id = sourceId,
                conceptId = conceptId,
                languageCode = existingSource?.languageCode?.takeIf { it != canonicalTargetLang } ?: canonicalSourceLang,
                text = finalSourceText,
                canonicalKey = TextUtilities.toCanonicalKey(finalSourceText),
                note = note?.trim()?.ifEmpty { null },
                translationIndex = 0
            )

            val updatedTargets = finalTranslations.mapIndexed { idx, trans ->
                val targetId = if (idx < existingTargets.size) existingTargets[idx].id else UUID.randomUUID().toString()
                ContentEntity(
                    id = targetId,
                    conceptId = conceptId,
                    languageCode = canonicalTargetLang,
                    text = trans,
                    canonicalKey = TextUtilities.toCanonicalKey(trans),
                    note = null,
                    translationIndex = idx
                )
            }

            // Remove excess obsolete target translations if count decreased
            if (existingTargets.size > finalTranslations.size) {
                val toDelete = existingTargets.drop(finalTranslations.size).map { it.id }
                conceptDao.deleteContents(toDelete)
            }

            val finalContents = listOf(updatedSource) + updatedTargets
            conceptDao.insertContents(finalContents)
            val updatedConcept = existing.copy(
                categoryId = effectivePrimaryCategory,
                entryType = entryType ?: existing.entryType,
                active = true,
                updatedAt = now,
                grammarRole = if (updateGrammarMeta) grammarRole else existing.grammarRole,
                isNegative = if (updateGrammarMeta) isNegative else existing.isNegative,
                languageCode = "es",
                fullText = TextUtilities.cleanText(finalSourceText).take(1024)
            )
            BilingualCatalogSupport.syncConceptTranslations(
                conceptDao = conceptDao,
                translationDao = database.translationDao(),
                esConcept = updatedConcept,
                contents = finalContents,
                source = if (updatedConcept.scope == "global") "SEED" else "USER",
                now = now,
                learningDao = learningDao
            )
            syncOutboxRecorder?.recordPersonalConceptUpsert(
                concept = updatedConcept,
                contents = finalContents,
                categoryIds = allCatsToInsert
            )
            Result.success(Unit)
        }
    }

    suspend fun updateConceptDifficulty(conceptId: String, difficulty: VocabularyDifficulty) {
        val now = System.currentTimeMillis()
        for (dir in listOf(CardDirection.NORMAL, CardDirection.REVERSE)) {
            val existing = learningDao.getDifficultyState(conceptId, dir)
            val updated = if (existing != null) {
                existing.copy(
                    current = difficulty,
                    hasReachedVeryHard = existing.hasReachedVeryHard || difficulty == VocabularyDifficulty.VERY_HARD,
                    updatedAt = now
                ).also { learningDao.updateDifficultyState(it) }
            } else {
                DifficultyStateEntity(
                    id = UUID.randomUUID().toString(),
                    conceptId = conceptId,
                    direction = dir,
                    current = difficulty,
                    hasReachedVeryHard = difficulty == VocabularyDifficulty.VERY_HARD,
                    updatedAt = now
                ).also { learningDao.insertDifficultyState(it) }
            }
            syncOutboxRecorder?.recordDifficultyState(updated)
        }
    }
}
