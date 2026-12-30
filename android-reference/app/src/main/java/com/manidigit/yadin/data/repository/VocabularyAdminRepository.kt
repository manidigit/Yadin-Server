package com.manidigit.yadin.data.repository

import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.TranslationDao
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.LanguageConstants
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import java.util.UUID

internal class VocabularyAdminRepository(
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val translationDao: TranslationDao,
    private val cloudApiClient: com.manidigit.yadin.data.remote.CloudApiClient?
) {
    suspend fun saveAdminGlobalEsWord(
        conceptId: String,
        sourceText: String,
        translations: List<String>,
        categoryId: String?,
        note: String?,
        categoryIds: List<String> = emptyList(),
        grammarRole: GrammarRole? = null,
        isNegative: Boolean = false,
        defaultDifficulty: VocabularyDifficulty? = null,
        priorityStage: Int? = null,
        clearPriorityStage: Boolean = false
    ): Result<Unit> {
        val client = cloudApiClient ?: return Result.failure(
            IllegalStateException("ارتباط ابری برای ذخیره پیش‌نویس مدیر در دسترس نیست.")
        )
        val existing = conceptDao.getConceptById(conceptId) ?: return Result.failure(
            IllegalArgumentException("مفهوم یافت نشد")
        )
        if (!existing.scope.equals("global", ignoreCase = true) ||
            existing.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)
        ) {
            return Result.failure(IllegalArgumentException("این مدخل یک مدخل عمومی اسپانیایی نیست."))
        }

        val cleanSource = sourceText.trim()
        val cleanTranslations = translations.map { it.trim() }.filter { it.isNotEmpty() }
        if (cleanSource.isEmpty() || cleanTranslations.isEmpty()) {
            return Result.failure(IllegalArgumentException("عبارت اسپانیایی و حداقل یک معادل فارسی الزامی است."))
        }

        val finalSourceText = TextUtilities.normalizeSpanishPunctuation(cleanSource).first
        val finalTranslations = TextUtilities.deduplicatePersianTranslations(
            cleanTranslations.map { TextUtilities.normalizePersianTranslation(it, finalSourceText).first }
        ).ifEmpty { cleanTranslations }.distinct()

        val allCatsToInsert = (categoryIds + listOfNotNull(categoryId)).distinct()
        val effectivePrimaryCategory = categoryIds.firstOrNull() ?: categoryId ?: existing.categoryId
        val existingDiff = learningDao.getDifficultyState(conceptId, CardDirection.NORMAL)?.current
            ?: VocabularyDifficulty.EASY
        val effectiveDiff = defaultDifficulty ?: existingDiff
        val effectiveStage = if (clearPriorityStage) null else (priorityStage ?: existing.priorityStage)
        val cleanNote = note?.trim()?.ifEmpty { null }

        val existingContents = conceptDao.getContentsForConcept(conceptId)
        val existingSource = existingContents.firstOrNull { !it.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true) }
        val existingTargets = existingContents.filter { it.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true) }
            .sortedBy { it.translationIndex }

        val sourceId = existingSource?.id?.takeIf { it.isNotBlank() } ?: UUID.randomUUID().toString()
        val sourceContent = ContentEntity(
            id = sourceId,
            conceptId = conceptId,
            languageCode = LanguageConstants.DEFAULT_SOURCE_LANGUAGE,
            text = finalSourceText,
            canonicalKey = TextUtilities.toCanonicalKey(finalSourceText),
            note = cleanNote,
            translationIndex = 0
        )
        val targetContents = finalTranslations.mapIndexed { idx, trans ->
            val targetId = if (idx < existingTargets.size) existingTargets[idx].id else UUID.randomUUID().toString()
            ContentEntity(
                id = targetId,
                conceptId = conceptId,
                languageCode = LanguageConstants.DEFAULT_TARGET_LANGUAGE,
                text = trans,
                canonicalKey = TextUtilities.toCanonicalKey(trans),
                note = existingTargets.getOrNull(idx)?.note,
                translationIndex = idx
            )
        }
        val finalContents = listOf(sourceContent) + targetContents

        val payloadContents = buildList {
            add(
                linkedMapOf<String, Any?>(
                    "id" to sourceContent.id,
                    "languageCode" to "es",
                    "contentType" to "term",
                    "text" to sourceContent.text,
                    "canonicalKey" to sourceContent.canonicalKey,
                    "note" to sourceContent.note,
                    "translationIndex" to 0
                )
            )
            targetContents.forEachIndexed { idx, tc ->
                add(
                    linkedMapOf<String, Any?>(
                        "id" to tc.id,
                        "languageCode" to "fa",
                        "contentType" to "translation",
                        "text" to tc.text,
                        "canonicalKey" to tc.canonicalKey,
                        "note" to tc.note,
                        "translationIndex" to idx
                    )
                )
            }
        }
        val conceptPayload = linkedMapOf<String, Any?>(
            "id" to conceptId,
            "entryType" to existing.entryType.name,
            "defaultDifficulty" to effectiveDiff.name,
            "priorityStage" to effectiveStage,
            "categoryId" to effectivePrimaryCategory,
            "categoryIds" to allCatsToInsert,
            "grammarRole" to grammarRole?.name,
            "isNegative" to isNegative,
            "contents" to payloadContents
        )

        return try {
            client.stageAdminDraftUpsert(conceptPayload)
            database.withTransaction {
                val now = System.currentTimeMillis()
                val updatedConcept = existing.copy(
                    categoryId = effectivePrimaryCategory,
                    priorityStage = effectiveStage,
                    grammarRole = grammarRole,
                    isNegative = isNegative,
                    active = true,
                    updatedAt = now,
                    languageCode = "es",
                    fullText = TextUtilities.cleanText(finalSourceText).take(1024)
                )
                conceptDao.updateConcept(updatedConcept)
                conceptDao.deleteConceptCategories(conceptId)
                allCatsToInsert.forEach { cid ->
                    conceptDao.insertConceptCategory(ConceptCategoryEntity(conceptId, cid))
                }
                if (existingTargets.size > targetContents.size) {
                    conceptDao.deleteContents(existingTargets.drop(targetContents.size).map { it.id })
                }
                conceptDao.insertContents(finalContents)
                BilingualCatalogSupport.syncConceptTranslations(
                    conceptDao = conceptDao,
                    translationDao = translationDao,
                    esConcept = updatedConcept,
                    contents = finalContents,
                    source = "SEED",
                    now = now,
                    learningDao = learningDao
                )

                val existingDiffState = learningDao.getDifficultyState(conceptId, CardDirection.NORMAL)
                if (existingDiffState != null) {
                    learningDao.updateDifficultyState(
                        existingDiffState.copy(
                            current = effectiveDiff,
                            hasReachedVeryHard = existingDiffState.hasReachedVeryHard || effectiveDiff == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                } else {
                    learningDao.insertDifficultyState(
                        DifficultyStateEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = conceptId,
                            direction = CardDirection.NORMAL,
                            current = effectiveDiff,
                            hasReachedVeryHard = effectiveDiff == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                }
                val ucsDao = database.userCardStateDao()
                val existingUcs = ucsDao.getState(conceptId, CardDirection.NORMAL)
                if (existingUcs != null) {
                    ucsDao.upsert(
                        existingUcs.copy(
                            difficulty = effectiveDiff,
                            hasReachedVeryHard = existingUcs.hasReachedVeryHard || effectiveDiff == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                }
            }
            Result.success(Unit)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun saveAdminGlobalFaMetadata(
        faConceptId: String,
        defaultDifficulty: VocabularyDifficulty,
        priorityStage: Int?,
        grammarRole: GrammarRole?,
        isNegative: Boolean,
        primaryCategoryId: String?
    ): Result<Unit> {
        val client = cloudApiClient ?: return Result.failure(
            IllegalStateException("ارتباط ابری برای به‌روزرسانی مدخل فارسی در دسترس نیست.")
        )
        val existing = conceptDao.getConceptById(faConceptId) ?: return Result.failure(
            IllegalArgumentException("مفهوم یافت نشد")
        )
        if (!existing.scope.equals("global", ignoreCase = true) ||
            !existing.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)
        ) {
            return Result.failure(IllegalArgumentException("این مدخل یک مدخل عمومی فارسی نیست."))
        }

        val itemPayload = linkedMapOf<String, Any?>(
            "id" to faConceptId,
            "priorityStage" to priorityStage,
            "defaultDifficulty" to defaultDifficulty.name,
            "grammarRole" to grammarRole?.name,
            "isNegative" to isNegative,
            "primaryCategoryId" to primaryCategoryId
        )

        return try {
            client.updateAdminPersianCatalog(items = listOf(itemPayload), note = "android-admin-edit")
            database.withTransaction {
                val now = System.currentTimeMillis()
                translationDao.updateGlobalFaMetadataById(
                    id = faConceptId,
                    priorityStage = priorityStage,
                    grammarRole = grammarRole,
                    isNegative = isNegative,
                    categoryId = primaryCategoryId,
                    updatedAt = now
                )
                conceptDao.deleteConceptCategories(faConceptId)
                if (!primaryCategoryId.isNullOrBlank()) {
                    conceptDao.insertConceptCategory(ConceptCategoryEntity(faConceptId, primaryCategoryId))
                }

                val existingDiff = learningDao.getDifficultyState(faConceptId, CardDirection.REVERSE)
                if (existingDiff != null) {
                    learningDao.updateDifficultyState(
                        existingDiff.copy(
                            current = defaultDifficulty,
                            hasReachedVeryHard = existingDiff.hasReachedVeryHard || defaultDifficulty == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                } else {
                    learningDao.insertDifficultyState(
                        DifficultyStateEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = faConceptId,
                            direction = CardDirection.REVERSE,
                            current = defaultDifficulty,
                            hasReachedVeryHard = defaultDifficulty == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                }

                val ucsDao = database.userCardStateDao()
                val existingUcs = ucsDao.getState(faConceptId, CardDirection.REVERSE)
                if (existingUcs != null) {
                    ucsDao.upsert(
                        existingUcs.copy(
                            difficulty = defaultDifficulty,
                            hasReachedVeryHard = existingUcs.hasReachedVeryHard || defaultDifficulty == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                }
            }
            Result.success(Unit)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }
}
