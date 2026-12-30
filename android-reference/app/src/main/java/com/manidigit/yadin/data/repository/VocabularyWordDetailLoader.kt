package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.FocusConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.TranslationDao
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Category
import com.manidigit.yadin.domain.model.Concept
import com.manidigit.yadin.domain.model.Content
import com.manidigit.yadin.domain.model.DifficultyState
import com.manidigit.yadin.domain.model.LanguageConstants
import com.manidigit.yadin.domain.model.LearningState
import com.manidigit.yadin.domain.model.VocabularyRelationEntry
import com.manidigit.yadin.domain.model.WordDetail
import com.manidigit.yadin.domain.text.TextUtilities

internal class VocabularyWordDetailLoader(
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val focusConceptDao: FocusConceptDao,
    private val translationDao: TranslationDao,
    private val getRelationsForConcept: suspend (String) -> List<VocabularyRelationEntry>
) {
    suspend fun getWordDetail(conceptId: String): WordDetail? {
        val conceptEntity = conceptDao.getConceptById(conceptId) ?: return null
        val contents = conceptDao.getContentsForConcept(conceptId)
        val isFaConcept = conceptEntity.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)

        val sourceContent: Content
        val targetContentsList: List<Content>
        if (isFaConcept) {
            val linkedEs = translationDao.getActiveEsForFa(conceptId)
            val faText = conceptEntity.fullText?.trim()?.takeIf { it.isNotEmpty() }
                ?: contents.firstOrNull { it.languageCode == LanguageConstants.DEFAULT_TARGET_LANGUAGE }?.text?.trim()
                ?: return null
            val faNote = linkedEs.firstOrNull { !it.note.isNullOrBlank() }?.note
                ?: contents.firstOrNull { !it.note.isNullOrBlank() }?.note
            sourceContent = Content(
                id = "fa_prompt_${conceptEntity.id}",
                conceptId = conceptEntity.id,
                languageCode = LanguageConstants.DEFAULT_TARGET_LANGUAGE,
                text = faText,
                canonicalKey = TextUtilities.toCanonicalKey(faText),
                note = faNote,
                translationIndex = 0
            )
            val seenEs = HashSet<String>()
            targetContentsList = linkedEs.mapNotNull { tr ->
                val clean = tr.linkedText.trim()
                if (clean.isEmpty() || !seenEs.add(clean.lowercase())) return@mapNotNull null
                Content(
                    id = tr.translationId,
                    conceptId = conceptEntity.id,
                    languageCode = LanguageConstants.DEFAULT_SOURCE_LANGUAGE,
                    text = clean,
                    canonicalKey = TextUtilities.toCanonicalKey(clean),
                    note = tr.note,
                    translationIndex = tr.orderIndex
                )
            }
        } else {
            val sourceContentEntity = contents.firstOrNull { it.languageCode != "fa" } ?: contents.firstOrNull() ?: return null
            val legacyTargets = contents.filter { it.languageCode == "fa" || it.id != sourceContentEntity.id }
            val trLinks = translationDao.getActiveFaForEs(conceptId)
            sourceContent = Content(
                id = sourceContentEntity.id,
                conceptId = sourceContentEntity.conceptId,
                languageCode = sourceContentEntity.languageCode,
                text = sourceContentEntity.text,
                canonicalKey = sourceContentEntity.canonicalKey,
                note = sourceContentEntity.note,
                translationIndex = sourceContentEntity.translationIndex
            )
            val seenFa = HashSet<String>()
            val merged = mutableListOf<Content>()
            for (item in legacyTargets) {
                val clean = item.text.trim()
                if (clean.isNotEmpty() && seenFa.add(clean.lowercase())) {
                    merged.add(
                        Content(
                            id = item.id,
                            conceptId = item.conceptId,
                            languageCode = item.languageCode,
                            text = clean,
                            canonicalKey = item.canonicalKey,
                            note = item.note,
                            translationIndex = item.translationIndex
                        )
                    )
                }
            }
            for (tr in trLinks) {
                val clean = tr.linkedText.trim()
                if (clean.isNotEmpty() && seenFa.add(clean.lowercase())) {
                    merged.add(
                        Content(
                            id = tr.translationId,
                            conceptId = conceptEntity.id,
                            languageCode = LanguageConstants.DEFAULT_TARGET_LANGUAGE,
                            text = clean,
                            canonicalKey = TextUtilities.toCanonicalKey(clean),
                            note = tr.note,
                            translationIndex = merged.size
                        )
                    )
                }
            }
            targetContentsList = merged
        }

        val normalLearning = learningDao.getLearningState(conceptId, CardDirection.NORMAL)?.let {
            LearningState(
                id = it.id,
                conceptId = it.conceptId,
                direction = it.direction,
                stage = it.stage,
                nextReviewDay = it.nextReviewDay,
                lastReviewedDay = it.lastReviewedDay,
                createdAt = it.createdAt,
                updatedAt = it.updatedAt,
                sm2Repetitions = it.sm2Repetitions,
                sm2EasinessFactor = it.sm2EasinessFactor,
                sm2IntervalDays = it.sm2IntervalDays,
                fsrsStability = it.fsrsStability,
                fsrsDifficulty = it.fsrsDifficulty,
                fsrsReps = it.fsrsReps,
                fsrsLapses = it.fsrsLapses,
                fsrsState = it.fsrsState
            )
        }
        val reverseLearning = learningDao.getLearningState(conceptId, CardDirection.REVERSE)?.let {
            LearningState(
                id = it.id,
                conceptId = it.conceptId,
                direction = it.direction,
                stage = it.stage,
                nextReviewDay = it.nextReviewDay,
                lastReviewedDay = it.lastReviewedDay,
                createdAt = it.createdAt,
                updatedAt = it.updatedAt,
                sm2Repetitions = it.sm2Repetitions,
                sm2EasinessFactor = it.sm2EasinessFactor,
                sm2IntervalDays = it.sm2IntervalDays,
                fsrsStability = it.fsrsStability,
                fsrsDifficulty = it.fsrsDifficulty,
                fsrsReps = it.fsrsReps,
                fsrsLapses = it.fsrsLapses,
                fsrsState = it.fsrsState
            )
        }
        val normalDiff = learningDao.getDifficultyState(conceptId, CardDirection.NORMAL)?.let {
            DifficultyState(
                id = it.id,
                conceptId = it.conceptId,
                direction = it.direction,
                current = it.current,
                consecutiveCorrect = it.consecutiveCorrect,
                consecutiveWrong = it.consecutiveWrong,
                hasReachedVeryHard = it.hasReachedVeryHard
            )
        }
        val reverseDiff = learningDao.getDifficultyState(conceptId, CardDirection.REVERSE)?.let {
            DifficultyState(
                id = it.id,
                conceptId = it.conceptId,
                direction = it.direction,
                current = it.current,
                consecutiveCorrect = it.consecutiveCorrect,
                consecutiveWrong = it.consecutiveWrong,
                hasReachedVeryHard = it.hasReachedVeryHard
            )
        }

        val conceptCategories = conceptDao.getCategoriesForConcept(conceptId)
        val categoriesList = if (conceptCategories.isNotEmpty()) {
            conceptCategories.map { Category(id = it.id, name = it.name, sortOrder = it.sortOrder, isDefault = it.isDefault) }
        } else {
            conceptEntity.categoryId?.let { conceptDao.getCategoryById(it) }?.let {
                listOf(Category(id = it.id, name = it.name, sortOrder = it.sortOrder, isDefault = it.isDefault))
            } ?: emptyList()
        }

        val domainConcept = Concept(
            id = conceptEntity.id,
            entryType = conceptEntity.entryType,
            categoryId = conceptEntity.categoryId,
            active = conceptEntity.active,
            createdAt = conceptEntity.createdAt,
            updatedAt = conceptEntity.updatedAt,
            grammarRole = conceptEntity.grammarRole,
            isNegative = conceptEntity.isNegative,
            scope = conceptEntity.scope,
            priorityStage = conceptEntity.priorityStage
        )

        val focusEntity = focusConceptDao.getFocusConcept(conceptId)
        val relations = getRelationsForConcept(conceptId)

        return WordDetail(
            concept = domainConcept,
            sourceContent = sourceContent,
            targetContents = targetContentsList,
            categories = categoriesList,
            normalLearning = normalLearning,
            reverseLearning = reverseLearning,
            normalDifficulty = normalDiff,
            reverseDifficulty = reverseDiff,
            relations = relations,
            isFocused = focusEntity?.isFocused == true,
            focusPriority = focusEntity?.priority ?: 1,
            focusNote = focusEntity?.note
        )
    }

    suspend fun batchLoadWordDetails(entities: List<ConceptEntity>): List<WordDetail> {
        if (entities.isEmpty()) return emptyList()
        val conceptIds = entities.map { it.id }
        val faIds = entities.filter {
            it.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)
        }.map { it.id }
        val esIds = entities.filter {
            !it.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)
        }.map { it.id }

        // بهینه‌سازی ISS-32: واکشی دسته‌ای (Batch Fetch) جهت حذف کامل مشکل N+1 کوئری
        val contentsMap = conceptDao.getContentsForConcepts(conceptIds).groupBy { it.conceptId }
        val esLinksByFaId = if (faIds.isNotEmpty()) {
            faIds.chunked(300).flatMap { translationDao.getActiveEsForFaBatch(it) }.groupBy { it.promptId }
        } else {
            emptyMap()
        }
        val faLinksByEsId = if (esIds.isNotEmpty()) {
            esIds.chunked(300).flatMap { translationDao.getActiveFaForEsBatch(it) }.groupBy { it.promptId }
        } else {
            emptyMap()
        }
        val learningStatesMap = learningDao.getLearningStatesForConcepts(conceptIds).groupBy { it.conceptId }
        val difficultyStatesMap = learningDao.getAllDifficultyStatesForConcepts(conceptIds).groupBy { it.conceptId }
        val categoriesJoinMap = conceptDao.getCategoriesForConcepts(conceptIds).groupBy { it.conceptId }
        val focusedIdsSet = focusConceptDao.getFocusedConceptIds().toHashSet()

        return entities.mapNotNull { conceptEntity ->
            val contents = contentsMap[conceptEntity.id] ?: emptyList()
            val isFaConcept = conceptEntity.languageCode.equals(LanguageConstants.DEFAULT_TARGET_LANGUAGE, ignoreCase = true)
            val sourceContent: Content
            val targetContentsList: List<Content>
            if (isFaConcept) {
                val linkedEs = esLinksByFaId[conceptEntity.id].orEmpty()
                val faText = conceptEntity.fullText?.trim()?.takeIf { it.isNotEmpty() }
                    ?: contents.firstOrNull { it.languageCode == LanguageConstants.DEFAULT_TARGET_LANGUAGE }?.text?.trim()
                    ?: return@mapNotNull null
                val faNote = linkedEs.firstOrNull { !it.note.isNullOrBlank() }?.note
                    ?: contents.firstOrNull { !it.note.isNullOrBlank() }?.note
                sourceContent = Content(
                    id = "fa_prompt_${conceptEntity.id}",
                    conceptId = conceptEntity.id,
                    languageCode = LanguageConstants.DEFAULT_TARGET_LANGUAGE,
                    text = faText,
                    canonicalKey = TextUtilities.toCanonicalKey(faText),
                    note = faNote,
                    translationIndex = 0
                )
                val seenEs = HashSet<String>()
                targetContentsList = linkedEs.mapNotNull { tr ->
                    val clean = tr.linkedText.trim()
                    if (clean.isEmpty() || !seenEs.add(clean.lowercase())) return@mapNotNull null
                    Content(
                        id = tr.translationId,
                        conceptId = conceptEntity.id,
                        languageCode = LanguageConstants.DEFAULT_SOURCE_LANGUAGE,
                        text = clean,
                        canonicalKey = TextUtilities.toCanonicalKey(clean),
                        note = tr.note,
                        translationIndex = tr.orderIndex
                    )
                }
            } else {
                val sourceContentEntity = contents.firstOrNull { it.languageCode != "fa" } ?: contents.firstOrNull() ?: return@mapNotNull null
                val legacyTargets = contents.filter { it.languageCode == "fa" || it.id != sourceContentEntity.id }
                val trLinks = faLinksByEsId[conceptEntity.id].orEmpty()
                sourceContent = Content(
                    id = sourceContentEntity.id,
                    conceptId = sourceContentEntity.conceptId,
                    languageCode = sourceContentEntity.languageCode,
                    text = sourceContentEntity.text,
                    canonicalKey = sourceContentEntity.canonicalKey,
                    note = sourceContentEntity.note,
                    translationIndex = sourceContentEntity.translationIndex
                )
                val seenFa = HashSet<String>()
                val merged = mutableListOf<Content>()
                for (item in legacyTargets) {
                    val clean = item.text.trim()
                    if (clean.isNotEmpty() && seenFa.add(clean.lowercase())) {
                        merged.add(
                            Content(
                                id = item.id,
                                conceptId = item.conceptId,
                                languageCode = item.languageCode,
                                text = clean,
                                canonicalKey = item.canonicalKey,
                                note = item.note,
                                translationIndex = item.translationIndex
                            )
                        )
                    }
                }
                for (tr in trLinks) {
                    val clean = tr.linkedText.trim()
                    if (clean.isNotEmpty() && seenFa.add(clean.lowercase())) {
                        merged.add(
                            Content(
                                id = tr.translationId,
                                conceptId = conceptEntity.id,
                                languageCode = LanguageConstants.DEFAULT_TARGET_LANGUAGE,
                                text = clean,
                                canonicalKey = TextUtilities.toCanonicalKey(clean),
                                note = tr.note,
                                translationIndex = merged.size
                            )
                        )
                    }
                }
                targetContentsList = merged
            }

            val lStates = learningStatesMap[conceptEntity.id] ?: emptyList()
            val normalLearning = lStates.firstOrNull { it.direction == CardDirection.NORMAL }?.let {
                LearningState(
                    id = it.id,
                    conceptId = it.conceptId,
                    direction = it.direction,
                    stage = it.stage,
                    nextReviewDay = it.nextReviewDay,
                    lastReviewedDay = it.lastReviewedDay,
                    createdAt = it.createdAt,
                    updatedAt = it.updatedAt,
                    sm2Repetitions = it.sm2Repetitions,
                    sm2EasinessFactor = it.sm2EasinessFactor,
                    sm2IntervalDays = it.sm2IntervalDays,
                    fsrsStability = it.fsrsStability,
                    fsrsDifficulty = it.fsrsDifficulty,
                    fsrsReps = it.fsrsReps,
                    fsrsLapses = it.fsrsLapses,
                    fsrsState = it.fsrsState
                )
            }
            val reverseLearning = lStates.firstOrNull { it.direction == CardDirection.REVERSE }?.let {
                LearningState(
                    id = it.id,
                    conceptId = it.conceptId,
                    direction = it.direction,
                    stage = it.stage,
                    nextReviewDay = it.nextReviewDay,
                    lastReviewedDay = it.lastReviewedDay,
                    createdAt = it.createdAt,
                    updatedAt = it.updatedAt,
                    sm2Repetitions = it.sm2Repetitions,
                    sm2EasinessFactor = it.sm2EasinessFactor,
                    sm2IntervalDays = it.sm2IntervalDays,
                    fsrsStability = it.fsrsStability,
                    fsrsDifficulty = it.fsrsDifficulty,
                    fsrsReps = it.fsrsReps,
                    fsrsLapses = it.fsrsLapses,
                    fsrsState = it.fsrsState
                )
            }

            val dStates = difficultyStatesMap[conceptEntity.id] ?: emptyList()
            val normalDiff = dStates.firstOrNull { it.direction == CardDirection.NORMAL }?.let {
                DifficultyState(
                    id = it.id,
                    conceptId = it.conceptId,
                    direction = it.direction,
                    current = it.current,
                    consecutiveCorrect = it.consecutiveCorrect,
                    consecutiveWrong = it.consecutiveWrong,
                    hasReachedVeryHard = it.hasReachedVeryHard
                )
            }
            val reverseDiff = dStates.firstOrNull { it.direction == CardDirection.REVERSE }?.let {
                DifficultyState(
                    id = it.id,
                    conceptId = it.conceptId,
                    direction = it.direction,
                    current = it.current,
                    consecutiveCorrect = it.consecutiveCorrect,
                    consecutiveWrong = it.consecutiveWrong,
                    hasReachedVeryHard = it.hasReachedVeryHard
                )
            }

            val categoriesList = categoriesJoinMap[conceptEntity.id]?.map {
                Category(id = it.id, name = it.name, sortOrder = it.sortOrder, isDefault = it.isDefault)
            } ?: emptyList()

            val domainConcept = Concept(
                id = conceptEntity.id,
                entryType = conceptEntity.entryType,
                categoryId = conceptEntity.categoryId,
                active = conceptEntity.active,
                createdAt = conceptEntity.createdAt,
                updatedAt = conceptEntity.updatedAt,
                grammarRole = conceptEntity.grammarRole,
                isNegative = conceptEntity.isNegative,
                scope = conceptEntity.scope,
                priorityStage = conceptEntity.priorityStage
            )

            WordDetail(
                concept = domainConcept,
                sourceContent = sourceContent,
                targetContents = targetContentsList,
                categories = categoriesList,
                normalLearning = normalLearning,
                reverseLearning = reverseLearning,
                normalDifficulty = normalDiff,
                reverseDifficulty = reverseDiff,
                isFocused = conceptEntity.id in focusedIdsSet
            )
        }
    }
}
