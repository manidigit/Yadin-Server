package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.domain.algorithm.QuizDistractorScorer
import com.manidigit.yadin.domain.config.BilingualReviewCutoverMode
import com.manidigit.yadin.domain.config.V5CutoverConfig
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.QuizOption
import com.manidigit.yadin.domain.model.QuizQuestion
import com.manidigit.yadin.domain.model.SessionItemState
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Generates validated 4-option quiz questions for a review session using balanced category sampling,
 * bilingual equivalence blocking, and strict flashcard fallback when distractors are insufficient.
 * Extracted from ReviewRepository for single-responsibility modularity.
 */
internal class ReviewQuizGenerator(
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val database: YadinDatabase?,
    private val resolveCutoverConfig: suspend () -> V5CutoverConfig,
    private val loadSessionCards: suspend (sessionId: String) -> LoadedSessionCards
) {
    suspend fun generateQuizQuestions(sessionId: String): List<QuizQuestion> = withContext(Dispatchers.Default) {
        val session = reviewSessionDao.getSessionById(sessionId)
        val quizLevel = session?.quizLevel ?: QuizLevel.NORMAL
        val loaded = loadSessionCards(sessionId)
        val cards = loaded.cards
        if (cards.isEmpty()) return@withContext emptyList()

        // Distractor candidate entries (ISS-45: Dynamic target language resolution)
        val targetDirection = session?.direction ?: CardDirection.NORMAL
        val targetLang = targetDirection.targetLanguage()
        val sessionConceptIds = cards.map { it.conceptId }.toHashSet()
        val poolRng = kotlin.random.Random.Default

        // Architecture v5 Step 5: consult reversible cutover config and TranslationDao when active
        val cutoverConfig = resolveCutoverConfig()
        val trDao = database?.translationDao()
        val bilingualActive = (cutoverConfig.mode == BilingualReviewCutoverMode.BILINGUAL ||
            cutoverConfig.mode == BilingualReviewCutoverMode.SHADOW) &&
            trDao != null &&
            trDao.getActiveTranslationCount() > 0
        val bilingualBlockedIdsByCard = HashMap<String, Set<String>>()
        val bilingualBlockedSemanticsByCard = HashMap<String, List<QuizDistractorScorer.PrecomputedSemantic>>()
        if (bilingualActive && trDao != null) {
            val faPromptCardIds = sessionConceptIds.filter { cId ->
                loaded.conceptsMap[cId]?.languageCode.equals("fa", ignoreCase = true)
            }
            val esLinksByFaPromptId = if (faPromptCardIds.isNotEmpty()) {
                faPromptCardIds.chunked(900)
                    .flatMap { chunk -> trDao.getActiveEsForFaBatch(chunk) }
                    .groupBy { it.promptId }
            } else {
                emptyMap()
            }
            for (cId in sessionConceptIds) {
                val isFaPrompt = loaded.conceptsMap[cId]?.languageCode.equals("fa", ignoreCase = true)
                if (isFaPrompt) {
                    val esLinks = esLinksByFaPromptId[cId].orEmpty()
                    if (esLinks.isEmpty()) continue
                    val eqIds = HashSet<String>()
                    val eqTexts = HashSet<String>()
                    for (es in esLinks) {
                        eqIds.add(es.linkedConceptId)
                        if (es.linkedText.isNotBlank()) {
                            eqTexts.add(es.linkedText)
                        }
                    }
                    bilingualBlockedIdsByCard[cId] = eqIds
                    bilingualBlockedSemanticsByCard[cId] = eqTexts.map { QuizDistractorScorer.precomputeSemantic(it) }
                    continue
                }
                val faLinks = trDao.getActiveFaForEs(cId)
                if (faLinks.isEmpty()) continue
                if (targetDirection == CardDirection.REVERSE) {
                    val eqIds = HashSet<String>()
                    val eqTexts = HashSet<String>()
                    for (fa in faLinks) {
                        for (es in trDao.getActiveEsForFa(fa.linkedConceptId)) {
                            if (es.linkedConceptId != cId) {
                                eqIds.add(es.linkedConceptId)
                            }
                            if (es.linkedText.isNotBlank()) {
                                eqTexts.add(es.linkedText)
                            }
                        }
                    }
                    bilingualBlockedIdsByCard[cId] = eqIds
                    bilingualBlockedSemanticsByCard[cId] = eqTexts.map { QuizDistractorScorer.precomputeSemantic(it) }
                } else {
                    val eqIds = HashSet<String>()
                    val eqTexts = HashSet<String>()
                    for (fa in faLinks) {
                        eqIds.add(fa.linkedConceptId)
                        if (fa.linkedText.isNotBlank()) {
                            eqTexts.add(fa.linkedText)
                        }
                    }
                    bilingualBlockedIdsByCard[cId] = eqIds
                    bilingualBlockedSemanticsByCard[cId] = eqTexts.map { QuizDistractorScorer.precomputeSemantic(it) }
                }
            }
        }
        val enforceBilingualBlocks = bilingualActive &&
            cutoverConfig.mode == BilingualReviewCutoverMode.BILINGUAL

        // Fast index-backed pool sampling without ORDER BY RANDOM() over 42,000+ contents rows
        val activeConceptMeta = conceptDao.getActiveConceptCategoryMeta()
        val allJoinedCategories = if (activeConceptMeta.isNotEmpty()) {
            conceptDao.getAllConceptCategories()
        } else {
            emptyList()
        }

        val sessionJoinedByConcept = HashMap<String, MutableSet<String>>(sessionConceptIds.size)
        val sessionCategorySet = HashSet<String>()
        loaded.conceptsMap.values.forEach { c ->
            c.categoryId?.let { sessionCategorySet.add(it) }
        }
        if (allJoinedCategories.isNotEmpty()) {
            for (join in allJoinedCategories) {
                if (join.conceptId in sessionConceptIds) {
                    sessionJoinedByConcept.getOrPut(join.conceptId) { mutableSetOf() }.add(join.categoryId)
                    sessionCategorySet.add(join.categoryId)
                }
            }
        } else {
            sessionConceptIds.chunked(300).flatMap { conceptDao.getCategoriesForConcepts(it) }.forEach { join ->
                sessionJoinedByConcept.getOrPut(join.conceptId) { mutableSetOf() }.add(join.id)
                sessionCategorySet.add(join.id)
            }
        }
        val sessionCategoryIds = sessionCategorySet.toList()

        val allContents: List<ContentEntity>
        val categoryMap = HashMap<String, String?>(1200)
        val multiCategoryMap = HashMap<String, MutableSet<String>>(1200)
        val entryTypeMap = HashMap<String, EntryType>(1200)
        val diffMap = HashMap<String, VocabularyDifficulty>(1200)

        if (activeConceptMeta.isNotEmpty()) {
            val allActiveIds = ArrayList<String>(activeConceptMeta.size)
            val bySessionCat = HashMap<String, MutableList<String>>(sessionCategorySet.size)
            for (meta in activeConceptMeta) {
                allActiveIds.add(meta.id)
                val primaryCat = meta.categoryId
                if (primaryCat != null && primaryCat in sessionCategorySet) {
                    bySessionCat.getOrPut(primaryCat) { mutableListOf() }.add(meta.id)
                }
            }
            for (join in allJoinedCategories) {
                if (join.categoryId in sessionCategorySet) {
                    bySessionCat.getOrPut(join.categoryId) { mutableListOf() }.add(join.conceptId)
                }
                multiCategoryMap.getOrPut(join.conceptId) { mutableSetOf() }.add(join.categoryId)
            }

            // Sample balanced same-category distractors across all session categories + global random coverage
            val sampledCatIds = LinkedHashSet<String>(550)
            if (bySessionCat.isNotEmpty()) {
                val perCategoryTarget = (520 / bySessionCat.size).coerceIn(18, 120)
                for (catList in bySessionCat.values) {
                    val picks = ReviewQuizQuestionBuilder.sampleDistinctIndices(catList.size, perCategoryTarget, poolRng)
                    for (idx in picks) {
                        sampledCatIds.add(catList[idx])
                        if (sampledCatIds.size >= 560) break
                    }
                    if (sampledCatIds.size >= 560) break
                }
            }

            val sampledRandomIds = LinkedHashSet<String>(560)
            for (idx in ReviewQuizQuestionBuilder.sampleDistinctIndices(allActiveIds.size, 550, poolRng)) {
                sampledRandomIds.add(allActiveIds[idx])
            }

            val candidateConceptIds = (sessionConceptIds + sampledCatIds + sampledRandomIds).distinct()
            allContents = candidateConceptIds.chunked(300)
                .flatMap { chunk -> conceptDao.getContentsForConceptsByLanguage(chunk, targetLang) }
                .filter { it.text.isNotBlank() }
        } else {
            // Fallback path for minimal DAO mocks without active meta
            val categoryCandidateContents = if (sessionCategoryIds.isNotEmpty()) {
                conceptDao.getContentsByCategories(targetLang, sessionCategoryIds, limit = 600)
            } else {
                emptyList()
            }
            val randomCandidateContents = conceptDao.getRandomContents(targetLang, 800)
            val candidateConceptIds = (
                sessionConceptIds +
                    categoryCandidateContents.map { it.conceptId } +
                    randomCandidateContents.map { it.conceptId }
                ).distinct()
            allContents = candidateConceptIds.chunked(300)
                .flatMap { chunk -> conceptDao.getContentsForConcepts(chunk) }
                .filter { it.languageCode == targetLang && it.text.isNotBlank() }
        }

        // Reuse session card metadata already loaded in loadSessionCardsInternal
        for (card in cards) {
            diffMap[card.conceptId] = card.difficulty
            val sessionConcept = loaded.conceptsMap[card.conceptId]
            if (sessionConcept != null) {
                categoryMap[sessionConcept.id] = sessionConcept.categoryId
                entryTypeMap[sessionConcept.id] = sessionConcept.entryType
                val catSet = multiCategoryMap.getOrPut(sessionConcept.id) { mutableSetOf() }
                sessionConcept.categoryId?.let { catSet.add(it) }
            }
            sessionJoinedByConcept[card.conceptId]?.forEach { joinedCatId ->
                multiCategoryMap.getOrPut(card.conceptId) { mutableSetOf() }.add(joinedCatId)
                if (categoryMap[card.conceptId] == null) {
                    categoryMap[card.conceptId] = joinedCatId
                }
            }
        }

        val distractorOnlyIds = allContents.asSequence()
            .map { it.conceptId }
            .filter { it !in sessionConceptIds }
            .distinct()
            .toList()

        distractorOnlyIds.chunked(300).forEach { cIds ->
            conceptDao.getConceptsByIds(cIds).forEach { c ->
                categoryMap[c.id] = c.categoryId
                entryTypeMap[c.id] = c.entryType
                val catSet = multiCategoryMap.getOrPut(c.id) { mutableSetOf() }
                c.categoryId?.let { primaryCat -> catSet.add(primaryCat) }
            }
            if (allJoinedCategories.isEmpty()) {
                conceptDao.getCategoriesForConcepts(cIds).forEach { join ->
                    multiCategoryMap.getOrPut(join.conceptId) { mutableSetOf() }.add(join.id)
                    if (categoryMap[join.conceptId] == null) {
                        categoryMap[join.conceptId] = join.id
                    }
                }
            } else {
                cIds.forEach { cid ->
                    if (categoryMap[cid] == null) {
                        categoryMap[cid] = multiCategoryMap[cid]?.firstOrNull()
                    }
                }
            }
            learningDao.getDifficultyStatesForConcepts(cIds, targetDirection).forEach { ds ->
                diffMap[ds.conceptId] = ds.current
            }
        }

        // Precompute semantics ONCE for all unique concept translation entries in pool,
        // prioritizing candidates from session categories before deduplicating by compact key
        val pool = allContents.groupBy { it.conceptId }.mapNotNull { (cId, contentsList) ->
            val combinedText = contentsList.map { it.text.trim() }.filter { it.isNotEmpty() }.distinct().joinToString("، ")
            if (combinedText.isBlank()) null else {
                val semantic = QuizDistractorScorer.precomputeSemantic(combinedText)
                val catSet = multiCategoryMap[cId] ?: emptySet()
                ReviewQuizQuestionBuilder.DistractorPoolItem(
                    conceptId = cId,
                    text = combinedText,
                    categoryId = categoryMap[cId],
                    categoryIds = catSet,
                    entryType = entryTypeMap[cId] ?: EntryType.WORD,
                    difficulty = diffMap[cId] ?: VocabularyDifficulty.EASY,
                    semantic = semantic
                )
            }
        }
            .sortedByDescending { it.categoryIds.any { cat -> cat in sessionCategorySet } }
            .distinctBy { it.semantic.compact }

        // Shuffle and bucket pool ONCE before the 100-card loop (eliminates 400+ list shuffles & full-pool filters)
        val shuffledPool = pool.shuffled(poolRng)
        val poolByCategory = HashMap<String, MutableList<ReviewQuizQuestionBuilder.DistractorPoolItem>>()
        val poolByEntryType = HashMap<EntryType, MutableList<ReviewQuizQuestionBuilder.DistractorPoolItem>>()
        for (item in shuffledPool) {
            for (catId in item.categoryIds) {
                poolByCategory.getOrPut(catId) { mutableListOf() }.add(item)
            }
            poolByEntryType.getOrPut(item.entryType) { mutableListOf() }.add(item)
        }

        val questions = ArrayList<QuizQuestion>(cards.size)
        val usedDistractorCounts = HashMap<String, Int>(cards.size * 3)
        val skippedItemIds = mutableListOf<String>()

        for (card in cards) {
            val distinctTranslations = card.targetTranslations.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
            val isFaPromptReverse = targetDirection == CardDirection.REVERSE &&
                loaded.conceptsMap[card.conceptId]?.languageCode.equals("fa", ignoreCase = true)
            val correctAnswer = if (isFaPromptReverse) {
                distinctTranslations.firstOrNull().orEmpty()
            } else {
                distinctTranslations.joinToString("، ")
            }
            val correctSemantic = QuizDistractorScorer.precomputeSemantic(correctAnswer)
            val partStrings = (distinctTranslations + QuizDistractorScorer.extractSegments(correctAnswer)).distinct()
            val partsSemantics = partStrings.map { seg ->
                if (seg == correctAnswer) correctSemantic else QuizDistractorScorer.precomputeSemantic(seg)
            }

            val cardCategories = multiCategoryMap[card.conceptId] ?: setOfNotNull(categoryMap[card.conceptId])
            val cardEntryType = entryTypeMap[card.conceptId] ?: EntryType.WORD
            val cardPrimaryCategory = categoryMap[card.conceptId]

            val bilingualBlockedIds = if (enforceBilingualBlocks) bilingualBlockedIdsByCard[card.conceptId].orEmpty() else emptySet()
            val bilingualBlockedSems = if (enforceBilingualBlocks) bilingualBlockedSemanticsByCard[card.conceptId].orEmpty() else emptyList()

            fun isCollidingWithCard(item: ReviewQuizQuestionBuilder.DistractorPoolItem): Boolean {
                if (item.conceptId == card.conceptId) return true
                if (item.conceptId in bilingualBlockedIds) return true
                if (QuizDistractorScorer.arePrecomputedColliding(item.semantic, correctSemantic)) return true
                for (part in partsSemantics) {
                    if (QuizDistractorScorer.arePrecomputedColliding(item.semantic, part)) return true
                }
                for (eqSem in bilingualBlockedSems) {
                    if (QuizDistractorScorer.arePrecomputedColliding(item.semantic, eqSem)) return true
                }
                return false
            }

            val chosenDistractors = ReviewQuizQuestionBuilder.selectDistractorsForCard(
                card = card,
                quizLevel = quizLevel,
                correctSemantic = correctSemantic,
                cardCategories = cardCategories,
                cardEntryType = cardEntryType,
                cardPrimaryCategory = cardPrimaryCategory,
                shuffledPool = shuffledPool,
                poolByCategory = poolByCategory,
                poolByEntryType = poolByEntryType,
                usedDistractorCounts = usedDistractorCounts,
                rng = poolRng,
                isCollidingWithCard = ::isCollidingWithCard
            )

            // If after checking pool we have fewer than 3 distractors,
            // according to Spec 6.6 step 5 and Decision D0.2, random filling is prohibited:
            // this question strictly falls back to flashcard and is omitted from 4-option quiz questions.
            if (chosenDistractors.size < 3) {
                loaded.itemIdsByConceptId[card.conceptId]?.let { skippedItemIds.add(it) }
                continue
            }

            chosenDistractors.forEach { d ->
                usedDistractorCounts[d.conceptId] = (usedDistractorCounts[d.conceptId] ?: 0) + 1
            }

            val chosenOptions = chosenDistractors.map { QuizOption(it.text, it.conceptId) }
            val optionsList = (chosenOptions + QuizOption(correctAnswer, card.conceptId)).shuffled(poolRng)
            val distinctNormOptions = optionsList.map { it.text.trim().lowercase() }.distinct()

            // Spec 6.6 step 8 final validation: exactly 4 pairwise-distinct options
            if (optionsList.size != 4 || distinctNormOptions.size != 4) {
                loaded.itemIdsByConceptId[card.conceptId]?.let { skippedItemIds.add(it) }
                continue
            }

            val correctIdx = optionsList.indexOfFirst { it.conceptId == card.conceptId }
                .takeIf { it >= 0 }
                ?: optionsList.indexOfFirst { it.text == correctAnswer }.coerceAtLeast(0)

            questions.add(
                QuizQuestion(
                    conceptId = card.conceptId,
                    direction = card.direction,
                    promptText = card.sourceText,
                    correctAnswer = correctAnswer,
                    options = optionsList,
                    correctIndex = correctIdx,
                    note = card.note,
                    categoryName = card.categoryName,
                    stage = card.stage,
                    difficulty = card.difficulty,
                    consecutiveCorrect = card.consecutiveCorrect,
                    consecutiveWrong = card.consecutiveWrong,
                    isFocused = card.isFocused,
                    grammarRole = card.grammarRole,
                    isNegative = card.isNegative
                )
            )
        }

        if (questions.isEmpty()) {
            // If all questions lacked distractors and session falls back to flashcards, restore items to PENDING
            reviewSessionDao.updateSessionItemsStateWhere(
                sessionId = sessionId,
                currentState = SessionItemState.SKIPPED,
                newState = SessionItemState.PENDING
            )
        } else {
            if (skippedItemIds.isNotEmpty()) {
                skippedItemIds.chunked(300).forEach { chunk ->
                    reviewSessionDao.updateItemsState(chunk, SessionItemState.SKIPPED)
                }
            }
            if (questions.size != cards.size) {
                val currentSession = reviewSessionDao.getSessionById(sessionId)
                if (currentSession != null) {
                    reviewSessionDao.updateSession(
                        currentSession.copy(totalItems = questions.size)
                    )
                }
            }
        }

        questions
    }
}
