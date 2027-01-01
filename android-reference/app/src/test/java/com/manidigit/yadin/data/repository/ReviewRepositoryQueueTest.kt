package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.CandidateMetaRaw
import com.manidigit.yadin.data.local.dao.ConceptClassificationMeta
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.ConceptScopeRaw
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.LearningEligibilityQueryBuilder
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SmartPracticeFilter
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.lang.reflect.Proxy

class ReviewRepositoryQueueTest {

    private class InMemoryQueueStore(
        val concepts: List<ConceptEntity>,
        val states: List<LearningStateEntity>,
        val difficulties: Map<Pair<String, CardDirection>, VocabularyDifficulty> = emptyMap(),
        val spanishTexts: Map<String, String> = emptyMap(),
        val categoryNames: Map<String, String> = emptyMap(),
        val practicedSessionConceptIds: Set<String> = emptySet(),
        val focusedIds: Set<String> = emptySet()
    ) {
        val insertedSessions = mutableListOf<ReviewSessionEntity>()
        val insertedItems = mutableListOf<ReviewSessionItemEntity>()

        private fun isPracticedState(ls: LearningStateEntity?): Boolean =
            ls != null && (ls.lastReviewedDay != null || ls.stage != Stage.DAILY || ls.sm2Repetitions > 0 || ls.fsrsReps > 0)

        fun queryCandidateIds(
            direction: CardDirection,
            reviewType: String,
            todayDayString: String,
            hasDifficultyFilter: Int,
            difficultiesFilter: List<String>,
            hasCategoryFilter: Int,
            categoryIds: List<String>,
            limit: Int,
            hasEntryTypeFilter: Int,
            entryTypes: List<String>,
            practiceFilter: String,
            onlyFocused: Int,
            freePracticeFocus: Int,
            hasGrammarRoleFilter: Int,
            grammarRoles: List<String>,
            onlyNegatives: Int,
            pilotBucket: Int,
            pilotIds: List<String>,
            allowGlobalFreshFallback: Int,
            oppositeDirection: CardDirection? = null,
            priorityTier: Int? = null
        ): List<String> {
            return states.asSequence()
                .filter { it.direction == direction }
                .mapNotNull { ls ->
                    val concept = concepts.firstOrNull { it.id == ls.conceptId && it.active } ?: return@mapNotNull null
                    val dueOk = if (freePracticeFocus == 1) {
                        concept.id in focusedIds
                    } else {
                        val notToday = ls.lastReviewedDay == null || ls.lastReviewedDay != todayDayString
                        val nextDay = ls.nextReviewDay
                        val practiced = isPracticedState(ls)
                        val nonLearnedDue = if (practiced) {
                            nextDay != null && nextDay <= todayDayString
                        } else {
                            nextDay == null || nextDay <= todayDayString
                        }
                        when (reviewType) {
                            "DAILY" -> ls.stage == Stage.DAILY && notToday && nonLearnedDue
                            "WEEKLY" -> ls.stage == Stage.WEEKLY && notToday && nonLearnedDue
                            "MONTHLY" -> ls.stage == Stage.MONTHLY && notToday && nonLearnedDue
                            "LEARNED" -> ls.stage == Stage.LEARNED && notToday && ((nextDay == null && ls.sm2Repetitions == 0 && ls.fsrsReps == 0) || (nextDay != null && nextDay <= todayDayString))
                            "RANDOM" -> ls.stage != Stage.LEARNED && notToday && nonLearnedDue
                            "SM2", "FSRS" -> {
                                val scheduleOk = notToday && (
                                    (ls.stage != Stage.LEARNED && nonLearnedDue) ||
                                        (ls.stage == Stage.LEARNED && (ls.sm2Repetitions > 0 || ls.fsrsReps > 0) && nextDay != null && nextDay <= todayDayString)
                                    )
                                val practiceOk = when (practiceFilter) {
                                    "PRACTICED" -> ls.lastReviewedDay != null
                                    "UNPRACTICED" -> ls.lastReviewedDay == null
                                    else -> practiceFilter == "ALL"
                                }
                                scheduleOk && practiceOk
                            }
                            else -> false
                        }
                    }
                    if (!dueOk) return@mapNotNull null
                    if (onlyFocused != 0 && concept.id !in focusedIds) return@mapNotNull null
                    if (hasGrammarRoleFilter != 0 && (concept.grammarRole?.name !in grammarRoles)) return@mapNotNull null
                    if (onlyNegatives != 0 && !concept.isNegative) return@mapNotNull null
                    val effDiff = difficulties[concept.id to direction] ?: VocabularyDifficulty.EASY
                    if (hasDifficultyFilter != 0 && effDiff.name !in difficultiesFilter) return@mapNotNull null
                    if (hasCategoryFilter != 0 && concept.categoryId !in categoryIds) return@mapNotNull null
                    if (hasEntryTypeFilter != 0 && concept.entryType.name !in entryTypes) return@mapNotNull null

                    if (priorityTier != null && oppositeDirection != null) {
                        val opp = states.firstOrNull { it.conceptId == concept.id && it.direction == oppositeDirection }
                        val tierMatches = when (priorityTier) {
                            1 -> opp?.stage == Stage.LEARNED
                            2 -> opp != null && opp.stage != Stage.LEARNED && opp.lastReviewedDay != null
                            3 -> opp == null || (opp.stage != Stage.LEARNED && opp.lastReviewedDay == null)
                            else -> false
                        }
                        if (!tierMatches) return@mapNotNull null
                    }

                    val practiced = isPracticedState(ls)
                    val pilotMatches = when (pilotBucket) {
                        0 -> true
                        1 -> practiced && concept.id in pilotIds
                        2 -> !practiced && concept.id in pilotIds
                        3 -> practiced
                        4 -> (allowGlobalFreshFallback == 1 || concept.scope == "personal") && !practiced
                        5 -> concept.id in pilotIds
                        else -> false
                    }
                    if (!pilotMatches) return@mapNotNull null

                    concept.id
                }
                .distinct()
                .take(limit)
                .toList()
        }

        fun buildRepository(): ReviewRepository {
            val conceptDao = Proxy.newProxyInstance(
                ConceptDao::class.java.classLoader,
                arrayOf(ConceptDao::class.java)
            ) { _, method, args ->
                when (method.name) {
                    "getActiveGlobalConceptIds" -> concepts.filter { it.active && it.scope == "global" }.map { it.id }
                    "getClassificationMetaByIds" -> {
                        @Suppress("UNCHECKED_CAST")
                        val ids = (args?.getOrNull(0) as? List<String>)?.toSet().orEmpty()
                        concepts.filter { it.id in ids }.map { c ->
                            ConceptClassificationMeta(
                                id = c.id,
                                scope = c.scope,
                                entryType = c.entryType.name,
                                grammarRole = c.grammarRole?.name,
                                categoryName = c.categoryId?.let { categoryNames[it] },
                                spanishText = spanishTexts[c.id],
                                defaultDifficulty = difficulties[c.id to CardDirection.NORMAL]?.name ?: "MEDIUM",
                                priorityStage = c.priorityStage
                            )
                        }
                    }
                    "getConceptsByIds" -> {
                        @Suppress("UNCHECKED_CAST")
                        val ids = (args?.getOrNull(0) as? List<String>)?.toSet().orEmpty()
                        concepts.filter { it.id in ids }
                    }
                    "getCategoriesForConcepts" -> emptyList<Any>()
                    "getConceptScopes" -> {
                        @Suppress("UNCHECKED_CAST")
                        val ids = (args?.getOrNull(0) as? List<String>)?.toSet().orEmpty()
                        concepts.filter { it.id in ids }.map { ConceptScopeRaw(it.id, it.scope) }
                    }
                    else -> error("Unexpected ConceptDao call: ${method.name}")
                }
            } as ConceptDao

            val learningDao = Proxy.newProxyInstance(
                LearningDao::class.java.classLoader,
                arrayOf(LearningDao::class.java)
            ) { _, method, args ->
                when (method.name) {
                    "getFilteredCandidateMetas" -> {
                        val dir = args[0] as CardDirection
                        val reviewType = args[1] as String
                        val today = args[2] as String
                        val hasCat = args[3] as Int
                        @Suppress("UNCHECKED_CAST")
                        val catIds = args[4] as List<String>
                        val hasType = args[5] as Int
                        @Suppress("UNCHECKED_CAST")
                        val types = args[6] as List<String>
                        val practiceFilter = args[7] as String
                        val onlyFocused = args[8] as Int
                        val freeFocus = args[9] as Int
                        val hasRole = args[10] as Int
                        @Suppress("UNCHECKED_CAST")
                        val roles = args[11] as List<String>
                        val onlyNeg = args[12] as Int
                        val ids = queryCandidateIds(
                            direction = dir,
                            reviewType = reviewType,
                            todayDayString = today,
                            hasDifficultyFilter = 0,
                            difficultiesFilter = emptyList(),
                            hasCategoryFilter = hasCat,
                            categoryIds = catIds,
                            limit = Int.MAX_VALUE,
                            hasEntryTypeFilter = hasType,
                            entryTypes = types,
                            practiceFilter = practiceFilter,
                            onlyFocused = onlyFocused,
                            freePracticeFocus = freeFocus,
                            hasGrammarRoleFilter = hasRole,
                            grammarRoles = roles,
                            onlyNegatives = onlyNeg,
                            pilotBucket = 0,
                            pilotIds = emptyList(),
                            allowGlobalFreshFallback = 1
                        )
                        ids.map { cid ->
                            val concept = concepts.first { it.id == cid }
                            val ls = states.firstOrNull { it.conceptId == cid && it.direction == dir }
                            val diff = difficulties[cid to dir] ?: VocabularyDifficulty.EASY
                            CandidateMetaRaw(
                                conceptId = cid,
                                scope = concept.scope,
                                current = diff,
                                priorityStage = concept.priorityStage,
                                nextReviewDay = ls?.nextReviewDay,
                                isPracticed = if (isPracticedState(ls)) 1 else 0,
                                oppositeTier = 3
                            )
                        }
                    }

                    "getFilteredCandidateMetasByOppositeTier" -> {
                        val dir = args[0] as CardDirection
                        val oppDir = args[1] as CardDirection
                        val reviewType = args[2] as String
                        val today = args[3] as String
                        val hasCat = args[4] as Int
                        @Suppress("UNCHECKED_CAST")
                        val catIds = args[5] as List<String>
                        val hasType = args[6] as Int
                        @Suppress("UNCHECKED_CAST")
                        val types = args[7] as List<String>
                        val practiceFilter = args[8] as String
                        val onlyFocused = args[9] as Int
                        val freeFocus = args[10] as Int
                        val hasRole = args[11] as Int
                        @Suppress("UNCHECKED_CAST")
                        val roles = args[12] as List<String>
                        val onlyNeg = args[13] as Int
                        val ids = queryCandidateIds(
                            direction = dir,
                            reviewType = reviewType,
                            todayDayString = today,
                            hasDifficultyFilter = 0,
                            difficultiesFilter = emptyList(),
                            hasCategoryFilter = hasCat,
                            categoryIds = catIds,
                            limit = Int.MAX_VALUE,
                            hasEntryTypeFilter = hasType,
                            entryTypes = types,
                            practiceFilter = practiceFilter,
                            onlyFocused = onlyFocused,
                            freePracticeFocus = freeFocus,
                            hasGrammarRoleFilter = hasRole,
                            grammarRoles = roles,
                            onlyNegatives = onlyNeg,
                            pilotBucket = 0,
                            pilotIds = emptyList(),
                            allowGlobalFreshFallback = 1
                        )
                        ids.map { cid ->
                            val concept = concepts.first { it.id == cid }
                            val ls = states.firstOrNull { it.conceptId == cid && it.direction == dir }
                            val opp = states.firstOrNull { it.conceptId == cid && it.direction == oppDir }
                            val tier = when {
                                opp?.stage == Stage.LEARNED -> 1
                                opp != null && opp.stage != Stage.LEARNED && opp.lastReviewedDay != null -> 2
                                else -> 3
                            }
                            val diff = difficulties[cid to dir] ?: VocabularyDifficulty.EASY
                            CandidateMetaRaw(
                                conceptId = cid,
                                scope = concept.scope,
                                current = diff,
                                priorityStage = concept.priorityStage,
                                nextReviewDay = ls?.nextReviewDay,
                                isPracticed = if (isPracticedState(ls)) 1 else 0,
                                oppositeTier = tier
                            )
                        }
                    }

                    "getFilteredCandidateConceptIds" -> {
                        @Suppress("UNCHECKED_CAST")
                        queryCandidateIds(
                            direction = args[0] as CardDirection,
                            reviewType = args[1] as String,
                            todayDayString = args[2] as String,
                            hasDifficultyFilter = args[3] as Int,
                            difficultiesFilter = args[4] as List<String>,
                            hasCategoryFilter = args[5] as Int,
                            categoryIds = args[6] as List<String>,
                            limit = args[7] as Int,
                            hasEntryTypeFilter = args[8] as Int,
                            entryTypes = args[9] as List<String>,
                            practiceFilter = args[10] as String,
                            onlyFocused = args[11] as Int,
                            freePracticeFocus = args[12] as Int,
                            hasGrammarRoleFilter = args[13] as Int,
                            grammarRoles = args[14] as List<String>,
                            onlyNegatives = args[15] as Int,
                            pilotBucket = args[16] as Int,
                            pilotIds = args[17] as List<String>,
                            allowGlobalFreshFallback = args[18] as Int
                        )
                    }

                    "getFilteredCandidateConceptIdsByOppositeTier" -> {
                        @Suppress("UNCHECKED_CAST")
                        queryCandidateIds(
                            direction = args[0] as CardDirection,
                            oppositeDirection = args[1] as CardDirection,
                            priorityTier = args[2] as Int,
                            reviewType = args[3] as String,
                            todayDayString = args[4] as String,
                            hasDifficultyFilter = args[5] as Int,
                            difficultiesFilter = args[6] as List<String>,
                            hasCategoryFilter = args[7] as Int,
                            categoryIds = args[8] as List<String>,
                            limit = args[9] as Int,
                            hasEntryTypeFilter = args[10] as Int,
                            entryTypes = args[11] as List<String>,
                            practiceFilter = args[12] as String,
                            onlyFocused = args[13] as Int,
                            freePracticeFocus = args[14] as Int,
                            hasGrammarRoleFilter = args[15] as Int,
                            grammarRoles = args[16] as List<String>,
                            onlyNegatives = args[17] as Int,
                            pilotBucket = args[18] as Int,
                            pilotIds = args[19] as List<String>,
                            allowGlobalFreshFallback = args[20] as Int
                        )
                    }

                    "getLearningStatesForConceptsByDirection" -> emptyList<LearningStateEntity>()
                    else -> error("Unexpected LearningDao call: ${method.name}")
                }
            } as LearningDao

            val reviewSessionDao = Proxy.newProxyInstance(
                ReviewSessionDao::class.java.classLoader,
                arrayOf(ReviewSessionDao::class.java)
            ) { _, method, args ->
                when (method.name) {
                    "getActiveSessions" -> emptyList<ReviewSessionEntity>()
                    "getPracticedConceptIds" -> practicedSessionConceptIds.toList()
                    "insertSession" -> {
                        insertedSessions.add(args[0] as ReviewSessionEntity)
                        Unit
                    }
                    "insertSessionItems" -> {
                        @Suppress("UNCHECKED_CAST")
                        insertedItems.addAll(args[0] as List<ReviewSessionItemEntity>)
                        Unit
                    }
                    else -> error("Unexpected ReviewSessionDao call: ${method.name}")
                }
            } as ReviewSessionDao

            val achievementDao = Proxy.newProxyInstance(
                AchievementDao::class.java.classLoader,
                arrayOf(AchievementDao::class.java)
            ) { _, _, _ -> emptyList<Any>() } as AchievementDao

            return ReviewRepository(
                conceptDao = conceptDao,
                learningDao = learningDao,
                reviewSessionDao = reviewSessionDao,
                achievementDao = achievementDao
            )
        }
    }

    @Test
    fun `LearningEligibilityQueryBuilder produces consistent SQL across count, breakdown, and selection`() {
        val countFlowSpec = LearningEligibilityQueryBuilder.buildDueCountSpec(
            direction = CardDirection.NORMAL,
            reviewType = "FSRS",
            todayDayString = "2026-12-19",
            practiceFilter = "PRACTICED"
        )
        assertTrue(countFlowSpec.sql.contains("ls.lastReviewedDay IS NOT NULL"))
        assertTrue(countFlowSpec.sql.contains("ls.stage = 'LEARNED'"))

        val candidateSpec = LearningEligibilityQueryBuilder.buildFilteredCandidateIdsSpec(
            direction = CardDirection.REVERSE,
            reviewType = "RANDOM",
            todayDayString = "2026-12-19",
            hasDifficultyFilter = 1,
            difficulties = listOf("HARD", "VERY_HARD"),
            hasCategoryFilter = 1,
            categoryIds = listOf("cat_1"),
            limit = 20,
            pilotBucket = 2,
            pilotIds = listOf("c1", "c2")
        )
        val countSpec = LearningEligibilityQueryBuilder.buildCountFilteredCandidatesSpec(
            direction = CardDirection.REVERSE,
            reviewType = "RANDOM",
            todayDayString = "2026-12-19",
            hasDifficultyFilter = 1,
            difficulties = listOf("HARD", "VERY_HARD"),
            hasCategoryFilter = 1,
            categoryIds = listOf("cat_1")
        )
        val metaSpec = LearningEligibilityQueryBuilder.buildFilteredCandidateMetasSpec(
            direction = CardDirection.REVERSE,
            reviewType = "RANDOM",
            todayDayString = "2026-12-19",
            hasCategoryFilter = 1,
            categoryIds = listOf("cat_1"),
            oppositeDirection = CardDirection.NORMAL
        )

        val expectedCore = "ls.stage != 'LEARNED' AND (ls.lastReviewedDay IS NULL OR ls.lastReviewedDay != ?) AND " +
            "((NOT (ls.lastReviewedDay IS NOT NULL OR ls.stage != 'DAILY' OR ls.sm2Repetitions > 0 OR ls.fsrsReps > 0) AND (ls.nextReviewDay IS NULL OR ls.nextReviewDay <= ?)) " +
            "OR ((ls.lastReviewedDay IS NOT NULL OR ls.stage != 'DAILY' OR ls.sm2Repetitions > 0 OR ls.fsrsReps > 0) AND ls.nextReviewDay IS NOT NULL AND ls.nextReviewDay <= ?))"
        assertTrue(candidateSpec.sql.contains(expectedCore))
        assertTrue(countSpec.sql.contains(expectedCore))
        assertTrue(metaSpec.sql.contains(expectedCore))
        assertTrue(metaSpec.sql.contains("c.priorityStage AS priorityStage"))
        assertTrue(metaSpec.sql.contains("ls.nextReviewDay AS nextReviewDay"))
        assertTrue(metaSpec.sql.contains("AS isPracticed"))
        assertTrue(metaSpec.sql.contains("AS oppositeTier"))

        // Empty IN list guard must never emit invalid SQL `IN ()`
        val emptyListSpec = LearningEligibilityQueryBuilder.buildFilteredCandidateIdsByOppositeTierSpec(
            direction = CardDirection.REVERSE,
            oppositeDirection = CardDirection.NORMAL,
            priorityTier = 1,
            reviewType = "DAILY",
            todayDayString = "2026-12-19",
            hasDifficultyFilter = 1,
            difficulties = emptyList(),
            hasCategoryFilter = 0,
            categoryIds = emptyList(),
            limit = 10,
            pilotBucket = 5,
            pilotIds = emptyList()
        )
        assertFalse(emptyListSpec.sql.contains("IN ()"))
        assertTrue(emptyListSpec.sql.contains("1 = 0"))
        assertTrue(emptyListSpec.sql.contains("ls_opp.stage = 'LEARNED'"))
    }

    @Test
    fun `createFilteredSession prioritizes NORMAL LEARNED then PRACTICED then NEW in REVERSE direction`() = runBlocking {
        val learnedId = "411923f7-38a2-47ea-bbeb-aa101e76a086" // stage 1
        val practicedId = "71fb6872-6795-493a-a396-a8e41578d2db" // stage 2
        val freshStage1Id = "517d74dd-453b-4eb7-bea7-d361f03346e7" // stage 1 (018)
        val freshPersonalId = "personal_new_reverse"

        val concepts = listOf(
            ConceptEntity(id = learnedId, categoryId = "cat_a", scope = "global", priorityStage = 1),
            ConceptEntity(id = practicedId, categoryId = "cat_b", scope = "global", priorityStage = 2),
            ConceptEntity(id = freshStage1Id, categoryId = "cat_a", scope = "global", priorityStage = 1),
            ConceptEntity(id = freshPersonalId, categoryId = "cat_c", scope = "personal", priorityStage = null)
        )
        val states = listOf(
            // Opposite (NORMAL) progress determines reverse tier
            LearningStateEntity(id = "n1", conceptId = learnedId, direction = CardDirection.NORMAL, stage = Stage.LEARNED, lastReviewedDay = "2026-10-01"),
            LearningStateEntity(id = "n2", conceptId = practicedId, direction = CardDirection.NORMAL, stage = Stage.DAILY, lastReviewedDay = "2026-10-02"),
            LearningStateEntity(id = "n3", conceptId = freshStage1Id, direction = CardDirection.NORMAL, stage = Stage.DAILY, lastReviewedDay = null),
            // Target (REVERSE) all due
            LearningStateEntity(id = "r1", conceptId = learnedId, direction = CardDirection.REVERSE, stage = Stage.DAILY),
            LearningStateEntity(id = "r2", conceptId = practicedId, direction = CardDirection.REVERSE, stage = Stage.DAILY),
            LearningStateEntity(id = "r3", conceptId = freshStage1Id, direction = CardDirection.REVERSE, stage = Stage.DAILY),
            LearningStateEntity(id = "r4", conceptId = freshPersonalId, direction = CardDirection.REVERSE, stage = Stage.DAILY)
        )

        val store = InMemoryQueueStore(concepts = concepts, states = states)
        val repo = store.buildRepository()

        val session = repo.createFilteredSession(
            filters = ReviewFilters(
                reviewType = ReviewType.RANDOM,
                mode = ReviewMode.FLASHCARD,
                direction = CardDirection.REVERSE,
                maxCards = 4,
                relatedReview = false
            ),
            isFullAccess = true
        )

        assertEquals(4, session.totalItems)
        val orderedIds = store.insertedItems.sortedBy { it.position }.map { it.conceptId }
        assertEquals(learnedId, orderedIds[0])
        assertEquals(practicedId, orderedIds[1])
        assertEquals(setOf(freshStage1Id, freshPersonalId), orderedIds.drop(2).toSet())
    }

    @Test
    fun `evaluateCandidateAvailability and createFilteredSession agree on Basic entitlement and dynamic fallback`() = runBlocking {
        val stage1Id = "411923f7-38a2-47ea-bbeb-aa101e76a086" // static stage 1
        val lockedStage14Id = "5c67ca75-7cfc-5335-ab2a-35460ba29af1" // static stage 14
        val unseenDynamicStage2Id = "unseen_dynamic_stage2" // "arroz" -> stage 2 dynamically
        val unseenDynamicStage18Id = "unseen_dynamic_stage18" // "el / la alguacil" -> stage 18 dynamically

        val concepts = listOf(
            ConceptEntity(id = stage1Id, scope = "global", entryType = EntryType.WORD, priorityStage = 1),
            ConceptEntity(id = lockedStage14Id, scope = "global", entryType = EntryType.PHRASE, priorityStage = 14),
            ConceptEntity(id = unseenDynamicStage2Id, scope = "global", entryType = EntryType.WORD, priorityStage = null),
            ConceptEntity(id = unseenDynamicStage18Id, scope = "global", entryType = EntryType.WORD, priorityStage = null)
        )
        val states = concepts.mapIndexed { idx, c ->
            LearningStateEntity(
                id = "ls_$idx",
                conceptId = c.id,
                direction = CardDirection.NORMAL,
                stage = Stage.DAILY
            )
        }
        val store = InMemoryQueueStore(
            concepts = concepts,
            states = states,
            spanishTexts = mapOf(
                unseenDynamicStage2Id to "arroz",
                unseenDynamicStage18Id to "el / la alguacil"
            ),
            difficulties = mapOf(
                (unseenDynamicStage2Id to CardDirection.NORMAL) to VocabularyDifficulty.EASY,
                (unseenDynamicStage18Id to CardDirection.NORMAL) to VocabularyDifficulty.VERY_HARD
            )
        )
        val repo = store.buildRepository()
        val filters = ReviewFilters(
            reviewType = ReviewType.FSRS,
            mode = ReviewMode.FLASHCARD,
            direction = CardDirection.NORMAL,
            practiceFilter = SmartPracticeFilter.ALL,
            maxCards = 10,
            relatedReview = false
        )

        val basicAvailability = repo.evaluateCandidateAvailability(
            filters = filters,
            isFullAccess = false,
            maxNewPublicStage = 3
        )
        assertEquals(4, basicAvailability.preEntitlementCount)
        assertEquals(2, basicAvailability.entitledCount)

        val basicSession = repo.createFilteredSession(
            filters = filters,
            isFullAccess = false,
            maxNewPublicStage = 3
        )
        val basicSelected = store.insertedItems.map { it.conceptId }.toSet()
        assertEquals(2, basicSession.totalItems)
        assertEquals(setOf(stage1Id, unseenDynamicStage2Id), basicSelected)

        store.insertedItems.clear()
        val fullSession = repo.createFilteredSession(
            filters = filters,
            isFullAccess = true
        )
        assertEquals(4, fullSession.totalItems)
        assertEquals(4, store.insertedItems.size)
    }
}
