package com.manidigit.yadin.data.repository

import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.dao.SettingsDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.AchievementEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import com.manidigit.yadin.data.sync.SyncOutboxRecorder
import com.manidigit.yadin.domain.algorithm.BilingualPromptQuestion
import com.manidigit.yadin.domain.algorithm.FsrsAlgorithm
import com.manidigit.yadin.domain.algorithm.Sm2Quality
import com.manidigit.yadin.domain.config.BilingualReviewCutoverMode
import com.manidigit.yadin.domain.config.V5CutoverConfig
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.QuizQuestion
import com.manidigit.yadin.domain.model.ReviewCard
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewSession
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SessionItemState
import com.manidigit.yadin.domain.model.SessionStatus
import com.manidigit.yadin.domain.model.SmartPracticeFilter
import com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.subscription.SubscriptionEntitlement
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.UUID
import kotlin.random.Random

class ReviewRepository(
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val achievementDao: AchievementDao,
    private val database: YadinDatabase? = null,
    private val settingsDao: SettingsDao? = database?.settingsDao(),
    private val syncOutboxRecorder: SyncOutboxRecorder? = null
) {
    private val bilingualQueueHelper by lazy {
        ReviewBilingualQueueHelper(
            conceptDao = conceptDao,
            learningDao = learningDao,
            database = database
        )
    }

    private val stageResolver by lazy {
        ReviewStageResolver(
            conceptDao = conceptDao,
            learningDao = learningDao,
            achievementDao = achievementDao,
            database = database,
            maxStage = MAX_STAGE
        )
    }

    private val sessionCardLoader by lazy {
        ReviewSessionCardLoader(
            conceptDao = conceptDao,
            learningDao = learningDao,
            reviewSessionDao = reviewSessionDao,
            database = database
        )
    }

    private val quizGenerator by lazy {
        ReviewQuizGenerator(
            conceptDao = conceptDao,
            learningDao = learningDao,
            reviewSessionDao = reviewSessionDao,
            database = database,
            resolveCutoverConfig = ::resolveV5CutoverConfig,
            loadSessionCards = { sessionId -> loadSessionCardsInternal(sessionId) }
        )
    }

    private val achievementEvaluator by lazy {
        ReviewAchievementEvaluator(
            achievementDao = achievementDao,
            learningDao = learningDao,
            reviewSessionDao = reviewSessionDao,
            syncOutboxRecorder = syncOutboxRecorder
        )
    }

    private val selectionHelper by lazy {
        ReviewSessionSelectionHelper(
            conceptDao = conceptDao,
            learningDao = learningDao,
            database = database,
            stageResolver = stageResolver,
            isLearningStatePracticed = ::isLearningStatePracticed,
            maxStage = MAX_STAGE
        )
    }

    private val answerProcessor by lazy {
        ReviewAnswerProcessor(
            learningDao = learningDao,
            reviewSessionDao = reviewSessionDao,
            database = database,
            settingsDao = settingsDao,
            syncOutboxRecorder = syncOutboxRecorder,
            resolveV5CutoverConfig = ::resolveV5CutoverConfig,
            onCheckAchievements = { sessionId -> checkAchievements(sessionId) }
        )
    }

    private suspend fun <T> runInTransaction(block: suspend () -> T): T {
        val db = database
        return if (db != null) {
            db.withTransaction { block() }
        } else {
            block()
        }
    }

    /**
     * Shared Data Contract v2 / Architecture v5: reads the active reversible cutover configuration.
     * Defaults to BILINGUAL, lazyCardStateReads = true, legacyDualWrite = false.
     */
    suspend fun resolveV5CutoverConfig(): V5CutoverConfig {
        val dao = settingsDao ?: return V5CutoverConfig()
        val rawMode = dao.getSetting(V5CutoverConfig.KEY_REVIEW_MODE)
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
            ?: BilingualReviewCutoverMode.BILINGUAL.wireValue
        return V5CutoverConfig.fromRaw(
            modeRaw = rawMode,
            lazyCardStateReadsRaw = dao.getSetting(V5CutoverConfig.KEY_LAZY_CARD_STATE_READS),
            legacyDualWriteRaw = dao.getSetting(V5CutoverConfig.KEY_LEGACY_DUAL_WRITE),
            nToOneRuleRaw = dao.getSetting(V5CutoverConfig.KEY_N_TO_ONE_RULE),
            monitoringWindowDaysRaw = dao.getSetting(V5CutoverConfig.KEY_MONITORING_WINDOW_DAYS)
        )
    }

    /**
     * Architecture v5: loads the deduplicated Persian (`fa`) prompt queue for REVERSE sessions
     * strictly when V5CutoverConfig.mode == BILINGUAL and translations exist.
     */
    suspend fun loadDeduplicatedReversePromptQueue(
        stageFilter: Int? = null,
        maxStage: Int? = null
    ): List<BilingualPromptQuestion> = withContext(Dispatchers.IO) {
        val cutover = resolveV5CutoverConfig()
        val trDao = database?.translationDao() ?: return@withContext emptyList()
        if (cutover.mode != BilingualReviewCutoverMode.BILINGUAL) {
            return@withContext emptyList()
        }
        bilingualQueueHelper.loadDeduplicatedReversePromptQueueWithSnapshot(trDao, stageFilter, maxStage).second
    }

    private fun isLearningStatePracticed(ls: LearningStateEntity?): Boolean =
        bilingualQueueHelper.isLearningStatePracticed(ls)

    private fun expandEntryTypes(types: Set<EntryType>): List<String> =
        bilingualQueueHelper.expandEntryTypes(types)

    private suspend fun resolveUserStage(): Int = stageResolver.resolveUserStage()

    private suspend fun resolveGlobalStageMapFromMetas(
        metas: List<com.manidigit.yadin.data.local.dao.CandidateMetaRaw>
    ): Map<String, Int> = stageResolver.resolveGlobalStageMapFromMetas(metas)

    suspend fun evaluateCandidateAvailability(
        filters: ReviewFilters,
        isFullAccess: Boolean = true,
        maxNewPublicStage: Int = 3
    ): CandidateCountResult = withContext(Dispatchers.IO) {
        val today = ClockAndDayMath.todayDayString()
        val cutover = resolveV5CutoverConfig()
        val trDao = database?.translationDao()
        if (filters.direction == CardDirection.REVERSE &&
            cutover.mode == BilingualReviewCutoverMode.BILINGUAL &&
            trDao != null
        ) {
            val (snapshot, reverseQueue) = bilingualQueueHelper.loadDeduplicatedReversePromptQueueWithSnapshot(trDao)
            if (reverseQueue.isEmpty()) {
                return@withContext CandidateCountResult(
                    entitledCount = 0,
                    preEntitlementCount = 0,
                    difficultyCounts = VocabularyDifficulty.entries.associateWith { 0 }
                )
            }
            val practicedIds = if (isFullAccess) emptySet() else reviewSessionDao.getPracticedConceptIds().toHashSet()
            val evaluated = bilingualQueueHelper.evaluateBilingualReverseQueue(
                queue = reverseQueue,
                filters = filters,
                today = today,
                isFullAccess = isFullAccess,
                maxNewPublicStage = maxNewPublicStage,
                practicedIds = practicedIds,
                snapshot = snapshot
            )
            val diffCounts = VocabularyDifficulty.entries.associateWith { 0 }.toMutableMap()
            for (q in evaluated.ordered) {
                val diff = evaluated.difficultyByPromptId[q.promptId] ?: VocabularyDifficulty.EASY
                diffCounts[diff] = (diffCounts[diff] ?: 0) + 1
            }
            val overallDueCount = if (evaluated.ordered.isEmpty() && filters.hasActiveNarrowingFilters()) {
                bilingualQueueHelper.evaluateBilingualReverseQueue(
                    queue = reverseQueue,
                    filters = filters.copy(
                        difficulties = emptySet(),
                        categoryIds = emptySet(),
                        entryTypes = emptySet(),
                        practiceFilter = SmartPracticeFilter.ALL,
                        onlyFocused = false,
                        freePracticeFocus = false,
                        grammarRoles = emptySet(),
                        onlyNegatives = false
                    ),
                    today = today,
                    isFullAccess = isFullAccess,
                    maxNewPublicStage = maxNewPublicStage,
                    practicedIds = practicedIds,
                    snapshot = snapshot
                ).ordered.size
            } else {
                evaluated.ordered.size
            }
            return@withContext CandidateCountResult(
                entitledCount = evaluated.ordered.size,
                preEntitlementCount = evaluated.preEntitlementCount,
                difficultyCounts = diffCounts,
                overallDueCount = overallDueCount
            )
        }

        val expandedTypes = expandEntryTypes(filters.entryTypes)
        val hasDiffFilter = filters.difficulties.isNotEmpty() && filters.difficulties.size < VocabularyDifficulty.entries.size
        val hasCatFilter = filters.categoryIds.isNotEmpty()
        val hasTypeFilter = expandedTypes.isNotEmpty()
        val hasRoleFilter = filters.grammarRoles.isNotEmpty()

        val rawMetas = learningDao.getFilteredCandidateMetas(
            direction = filters.direction,
            reviewType = filters.reviewType.name,
            todayDayString = today,
            hasCategoryFilter = if (hasCatFilter) 1 else 0,
            categoryIds = if (hasCatFilter) filters.categoryIds.toList() else listOf(""),
            hasEntryTypeFilter = if (hasTypeFilter) 1 else 0,
            entryTypes = if (hasTypeFilter) expandedTypes else listOf(""),
            practiceFilter = filters.practiceFilter.name,
            onlyFocused = if (filters.onlyFocused || filters.freePracticeFocus) 1 else 0,
            freePracticeFocus = if (filters.freePracticeFocus) 1 else 0,
            hasGrammarRoleFilter = if (hasRoleFilter) 1 else 0,
            grammarRoles = if (hasRoleFilter) filters.grammarRoles.map { it.name } else listOf(""),
            onlyNegatives = if (filters.onlyNegatives) 1 else 0
        ).distinctBy { it.conceptId }

        val practicedIds = if (isFullAccess) {
            emptySet()
        } else {
            reviewSessionDao.getPracticedConceptIds().toHashSet()
        }

        val preCount = if (hasDiffFilter) {
            rawMetas.count { it.current in filters.difficulties }
        } else {
            rawMetas.size
        }

        val unseenGlobalMetas = if (isFullAccess) {
            emptyList()
        } else {
            rawMetas.filter { it.scope != "personal" && it.conceptId !in practicedIds }
        }
        val stageMap = if (unseenGlobalMetas.isEmpty()) emptyMap() else resolveGlobalStageMapFromMetas(unseenGlobalMetas)

        val entitledMetas = if (isFullAccess) {
            rawMetas
        } else {
            rawMetas.filter { meta ->
                SubscriptionEntitlement.isConceptEntitled(
                    conceptId = meta.conceptId,
                    scope = meta.scope,
                    isFullAccess = false,
                    maxNewPublicStage = maxNewPublicStage,
                    practicedConceptIds = practicedIds,
                    stageResolver = { stageMap[it] }
                )
            }
        }

        val entitledCount = if (hasDiffFilter) {
            entitledMetas.count { it.current in filters.difficulties }
        } else {
            entitledMetas.size
        }

        val difficultyMap = VocabularyDifficulty.entries.associateWith { 0 }.toMutableMap()
        for (meta in entitledMetas) {
            difficultyMap[meta.current] = (difficultyMap[meta.current] ?: 0) + 1
        }

        val overallDueCount = if (entitledCount == 0 && filters.hasActiveNarrowingFilters()) {
            evaluateCandidateAvailability(
                filters = filters.copy(
                    difficulties = emptySet(),
                    categoryIds = emptySet(),
                    entryTypes = emptySet(),
                    practiceFilter = SmartPracticeFilter.ALL,
                    onlyFocused = false,
                    freePracticeFocus = false,
                    grammarRoles = emptySet(),
                    onlyNegatives = false
                ),
                isFullAccess = isFullAccess,
                maxNewPublicStage = maxNewPublicStage
            ).entitledCount
        } else {
            entitledCount
        }

        CandidateCountResult(
            entitledCount = entitledCount,
            preEntitlementCount = preCount,
            difficultyCounts = difficultyMap,
            overallDueCount = overallDueCount
        )
    }

    suspend fun countCandidates(
        filters: ReviewFilters,
        isFullAccess: Boolean = true,
        maxNewPublicStage: Int = 3
    ): Int {
        return evaluateCandidateAvailability(
            filters = filters,
            isFullAccess = isFullAccess,
            maxNewPublicStage = maxNewPublicStage
        ).entitledCount
    }

    suspend fun countCandidatesByDifficulty(
        filters: ReviewFilters,
        isFullAccess: Boolean = true,
        maxNewPublicStage: Int = 3
    ): Map<VocabularyDifficulty, Int> {
        return evaluateCandidateAvailability(
            filters = filters,
            isFullAccess = isFullAccess,
            maxNewPublicStage = maxNewPublicStage
        ).difficultyCounts
    }

    suspend fun createFilteredSession(
        filters: ReviewFilters,
        isFullAccess: Boolean = true,
        maxNewPublicStage: Int = 3
    ): ReviewSession = withContext(Dispatchers.IO) {
        val today = ClockAndDayMath.todayDayString()
        val expandedTypes = expandEntryTypes(filters.entryTypes)
        val hasDiffFilter = filters.difficulties.isNotEmpty() && filters.difficulties.size < VocabularyDifficulty.entries.size
        val hasCatFilter = filters.categoryIds.isNotEmpty()
        val hasTypeFilter = expandedTypes.isNotEmpty()
        val hasRoleFilter = filters.grammarRoles.isNotEmpty()
        val userStage = resolveUserStage()
        val applyUserStageSplit = isSplitEligibleReviewType(filters.reviewType) && !hasActiveUserFilters(filters)
        val practicedIds = if (isFullAccess) {
            emptySet()
        } else {
            reviewSessionDao.getPracticedConceptIds().toHashSet()
        }

        val cutover = resolveV5CutoverConfig()
        val trDao = database?.translationDao()
        val isBilingualReverseActive = filters.direction == CardDirection.REVERSE &&
            cutover.mode == BilingualReviewCutoverMode.BILINGUAL &&
            trDao != null

        val bilingualReverseIds = if (isBilingualReverseActive) {
            val (snapshot, reverseQueue) = bilingualQueueHelper.loadDeduplicatedReversePromptQueueWithSnapshot(trDao!!)
            if (reverseQueue.isEmpty()) {
                emptyList()
            } else {
                bilingualQueueHelper.evaluateBilingualReverseQueue(
                    queue = reverseQueue,
                    filters = filters,
                    today = today,
                    isFullAccess = isFullAccess,
                    maxNewPublicStage = maxNewPublicStage,
                    practicedIds = practicedIds,
                    snapshot = snapshot
                ).ordered.map { it.promptId }.take(filters.maxCards.coerceAtLeast(0))
            }
        } else {
            emptyList()
        }

        val rawMetas = if (isBilingualReverseActive) {
            // Req #1 & #3: Never fall back to ES REVERSE rows when independent FA bilingual mode is active
            emptyList()
        } else if (filters.direction == CardDirection.REVERSE) {
            learningDao.getFilteredCandidateMetasByOppositeTier(
                direction = CardDirection.REVERSE,
                oppositeDirection = CardDirection.NORMAL,
                reviewType = filters.reviewType.name,
                todayDayString = today,
                hasCategoryFilter = if (hasCatFilter) 1 else 0,
                categoryIds = if (hasCatFilter) filters.categoryIds.toList() else listOf(""),
                hasEntryTypeFilter = if (hasTypeFilter) 1 else 0,
                entryTypes = if (hasTypeFilter) expandedTypes else listOf(""),
                practiceFilter = filters.practiceFilter.name,
                onlyFocused = if (filters.onlyFocused || filters.freePracticeFocus) 1 else 0,
                freePracticeFocus = if (filters.freePracticeFocus) 1 else 0,
                hasGrammarRoleFilter = if (hasRoleFilter) 1 else 0,
                grammarRoles = if (hasRoleFilter) filters.grammarRoles.map { it.name } else listOf(""),
                onlyNegatives = if (filters.onlyNegatives) 1 else 0
            )
        } else {
            learningDao.getFilteredCandidateMetas(
                direction = filters.direction,
                reviewType = filters.reviewType.name,
                todayDayString = today,
                hasCategoryFilter = if (hasCatFilter) 1 else 0,
                categoryIds = if (hasCatFilter) filters.categoryIds.toList() else listOf(""),
                hasEntryTypeFilter = if (hasTypeFilter) 1 else 0,
                entryTypes = if (hasTypeFilter) expandedTypes else listOf(""),
                practiceFilter = filters.practiceFilter.name,
                onlyFocused = if (filters.onlyFocused || filters.freePracticeFocus) 1 else 0,
                freePracticeFocus = if (filters.freePracticeFocus) 1 else 0,
                hasGrammarRoleFilter = if (hasRoleFilter) 1 else 0,
                grammarRoles = if (hasRoleFilter) filters.grammarRoles.map { it.name } else listOf(""),
                onlyNegatives = if (filters.onlyNegatives) 1 else 0
            )
        }.distinctBy { it.conceptId }

        val filteredMetas = if (hasDiffFilter) {
            rawMetas.filter { it.current in filters.difficulties }
        } else {
            rawMetas
        }

        val stageMap = resolveGlobalStageMapFromMetas(filteredMetas)
        val entitledMetas = if (isFullAccess) {
            filteredMetas
        } else {
            filteredMetas.filter { meta ->
                SubscriptionEntitlement.isConceptEntitled(
                    conceptId = meta.conceptId,
                    scope = meta.scope,
                    isFullAccess = false,
                    maxNewPublicStage = maxNewPublicStage,
                    practicedConceptIds = practicedIds,
                    stageResolver = { stageMap[it] }
                )
            }
        }

        val eligibleIdSet = entitledMetas.mapTo(HashSet(entitledMetas.size)) { it.conceptId }

        val selectedIds = if (isBilingualReverseActive) {
            bilingualReverseIds
        } else if (filters.direction == CardDirection.REVERSE) {
            selectionHelper.selectReversePrioritizedConceptIds(
                candidates = entitledMetas,
                stageMap = stageMap,
                userStage = userStage,
                applyUserStageSplit = applyUserStageSplit,
                filters = filters,
                today = today,
                isFullAccess = isFullAccess,
                maxNewPublicStage = maxNewPublicStage,
                practicedIds = practicedIds,
                eligibleIdsByTier = entitledMetas.groupBy({ it.oppositeTier }, { it.conceptId }).mapValues { it.value.toHashSet() }
            )
        } else if (
            cutover.mode == BilingualReviewCutoverMode.BILINGUAL &&
            trDao != null &&
            trDao.getActiveTranslationCount() > 0 &&
            entitledMetas.isNotEmpty()
        ) {
            selectionHelper.selectNormalBilingualConceptIds(
                trDao = trDao,
                entitledMetas = entitledMetas,
                stageMap = stageMap,
                userStage = userStage,
                applyUserStageSplit = applyUserStageSplit,
                filters = filters,
                today = today,
                isFullAccess = isFullAccess,
                maxNewPublicStage = maxNewPublicStage,
                practicedIds = practicedIds
            )
        } else {
            val baseSelected = selectCandidatesWithPrioritySplit(
                candidates = entitledMetas.map { meta ->
                    SelectionCandidate(
                        conceptId = meta.conceptId,
                        scope = meta.scope,
                        priorityStage = stageMap[meta.conceptId],
                        isPracticed = meta.isPracticed != 0,
                        nextReviewDay = meta.nextReviewDay
                    )
                },
                maxCards = filters.maxCards,
                userStage = userStage,
                applyUserStageSplit = applyUserStageSplit
            )
            selectionHelper.promoteRelatedWithTolerance(
                baseSelected = baseSelected,
                maxCards = filters.maxCards,
                filters = filters,
                stageMap = stageMap,
                isFullAccess = isFullAccess,
                maxNewPublicStage = maxNewPublicStage,
                practicedIds = practicedIds
            ) { candidateIds ->
                candidateIds.filter { it in eligibleIdSet }
            }
        }

        val conceptIds = if (filters.direction == CardDirection.NORMAL &&
            !(cutover.mode == BilingualReviewCutoverMode.BILINGUAL && trDao != null)
        ) {
            selectionHelper.orderFlashcards(selectedIds, filters, today)
        } else {
            selectedIds
        }
        val sessionId = UUID.randomUUID().toString()
        val now = System.currentTimeMillis()

        runInTransaction {
            // ISS-42: Clean up any prior orphan active sessions before starting a new session
            abandonOrphanActiveSessions()

            // ISS-43: If no candidate words found, do not persist an empty ACTIVE session into database
            if (conceptIds.isEmpty()) {
                return@runInTransaction ReviewSession(
                    id = sessionId,
                    startedAt = now,
                    endedAt = now,
                    reviewType = filters.reviewType,
                    mode = filters.mode,
                    direction = filters.direction,
                    quizLevel = filters.quizLevel,
                    status = SessionStatus.COMPLETED,
                    currentPosition = 0,
                    totalItems = 0
                )
            }

            val sessionEntity = ReviewSessionEntity(
                id = sessionId,
                startedAt = now,
                endedAt = null,
                reviewType = filters.reviewType,
                mode = filters.mode,
                direction = filters.direction,
                quizLevel = filters.quizLevel,
                status = SessionStatus.ACTIVE,
                currentPosition = 0,
                totalItems = conceptIds.size
            )

            val sessionItems = conceptIds.mapIndexed { index, cid ->
                ReviewSessionItemEntity(
                    id = UUID.randomUUID().toString(),
                    sessionId = sessionId,
                    position = index,
                    conceptId = cid,
                    direction = filters.direction,
                    state = SessionItemState.PENDING
                )
            }

            reviewSessionDao.insertSession(sessionEntity)
            reviewSessionDao.insertSessionItems(sessionItems)
            syncOutboxRecorder?.recordReviewSession(sessionEntity)

            ReviewSession(
                id = sessionEntity.id,
                startedAt = sessionEntity.startedAt,
                endedAt = sessionEntity.endedAt,
                reviewType = sessionEntity.reviewType,
                mode = sessionEntity.mode,
                direction = sessionEntity.direction,
                quizLevel = sessionEntity.quizLevel,
                status = sessionEntity.status,
                currentPosition = 0,
                totalItems = conceptIds.size
            )
        }
    }

    suspend fun updateSessionMode(sessionId: String, mode: ReviewMode): ReviewSession? = runInTransaction {
        val current = reviewSessionDao.getSessionById(sessionId) ?: return@runInTransaction null
        val updated = current.copy(mode = mode)
        reviewSessionDao.updateSession(updated)
        syncOutboxRecorder?.recordReviewSession(updated)
        ReviewSession(
            id = updated.id,
            startedAt = updated.startedAt,
            endedAt = updated.endedAt,
            reviewType = updated.reviewType,
            mode = updated.mode,
            direction = updated.direction,
            quizLevel = updated.quizLevel,
            status = updated.status,
            currentPosition = updated.currentPosition,
            totalItems = updated.totalItems
        )
    }

    suspend fun abandonOrphanActiveSessions() {
        val now = System.currentTimeMillis()
        val activeSessions = reviewSessionDao.getActiveSessions()
        if (activeSessions.isEmpty()) return
        val abandoned = activeSessions.map { session ->
            session.copy(
                status = SessionStatus.ABANDONED,
                endedAt = session.endedAt ?: now
            )
        }
        reviewSessionDao.updateSessions(abandoned)
        if (syncOutboxRecorder != null) {
            abandoned.forEach { syncOutboxRecorder.recordReviewSession(it) }
        }
    }

    data class InterleaveCandidate(
        val conceptId: String,
        val categoryKey: String,
        val entryTypeKey: String
    )

    data class SelectionCandidate(
        val conceptId: String,
        val scope: String,
        val priorityStage: Int?,
        val isPracticed: Boolean,
        val nextReviewDay: String?
    )

    companion object {
        /** حداکثر تلرانس مرحله‌ای برای افزودن کلمات مرتبط در مرور فلش‌کارت. */
        const val RELATED_STAGE_TOLERANCE = 2

        /** اولویت ۱ در جهت معکوس: کلمات یادگرفته‌شده در جهت عادی (`NORMAL.stage == LEARNED`). */
        const val REVERSE_PRIORITY_TIER_LEARNED = 1

        /** اولویت ۲ در جهت معکوس: کلمات تمرین‌شده در جهت عادی (`NORMAL.stage != LEARNED && NORMAL.lastReviewedDay != null`). */
        const val REVERSE_PRIORITY_TIER_PRACTICED = 2

        /** اولویت ۳ در جهت معکوس: سایر کلمات واجد شرایط (جدید/تمرین‌نشده در جهت عادی). */
        const val REVERSE_PRIORITY_TIER_NEW = 3

        /** تنظیمات قابل‌پیکربندی تقسیم اولویت و تعادل انباشت مرور (هم‌راستا با وب و `REVIEW_SELECTION_SYSTEM.md`). */
        const val PRIORITY_SHARE = 0.70
        const val HIGHER_SHARE = 0.30
        const val MIN_FRESH_ON_BACKLOG = 1
        const val MAX_STAGE = 20

        fun resolveUserStage(achievements: List<AchievementEntity>): Int =
            ReviewPrioritySelection.resolveUserStage(achievements)

        fun hasActiveUserFilters(filters: ReviewFilters): Boolean =
            ReviewPrioritySelection.hasActiveUserFilters(filters)

        fun isSplitEligibleReviewType(reviewType: ReviewType): Boolean =
            ReviewPrioritySelection.isSplitEligibleReviewType(reviewType)

        fun selectCandidatesWithPrioritySplit(
            candidates: List<SelectionCandidate>,
            maxCards: Int,
            userStage: Int,
            applyUserStageSplit: Boolean = true,
            priorityShare: Double = PRIORITY_SHARE,
            higherShare: Double = HIGHER_SHARE,
            minFreshOnBacklog: Int = MIN_FRESH_ON_BACKLOG,
            random: Random = Random.Default
        ): List<String> = ReviewPrioritySelection.selectCandidatesWithPrioritySplit(
            candidates = candidates,
            maxCards = maxCards,
            userStage = userStage,
            applyUserStageSplit = applyUserStageSplit,
            priorityShare = priorityShare,
            higherShare = higherShare,
            minFreshOnBacklog = minFreshOnBacklog,
            random = random
        )

        fun interleaveCandidateItems(
            candidates: List<InterleaveCandidate>,
            maxCards: Int,
            random: Random = Random.Default
        ): List<String> = ReviewPrioritySelection.interleaveCandidateItems(
            candidates = candidates,
            maxCards = maxCards,
            random = random
        )
    }

    private suspend fun loadSessionCardsInternal(
        sessionId: String,
        includeLearningGroups: Boolean = false
    ): LoadedSessionCards = sessionCardLoader.loadSessionCardsInternal(sessionId, includeLearningGroups)

    suspend fun fetchCardsForSession(sessionId: String): List<ReviewCard> {
        return loadSessionCardsInternal(sessionId, includeLearningGroups = true).cards
    }

    suspend fun generateQuizQuestions(sessionId: String): List<QuizQuestion> =
        quizGenerator.generateQuizQuestions(sessionId)

    suspend fun submitAnswer(
        sessionId: String,
        conceptId: String,
        direction: CardDirection,
        isCorrect: Boolean,
        mode: ReviewMode,
        selectedIndex: Int? = null,
        correctIndex: Int? = null,
        optionsJson: String? = null,
        difficultyThreshold: Int = 3,
        reviewAttemptId: String = UUID.randomUUID().toString(),
        sm2Quality: Sm2Quality? = null,
        algorithm: SpacedRepetitionAlgorithm = SpacedRepetitionAlgorithm.YADIN,
        fsrsDesiredRetention: Double = FsrsAlgorithm.DEFAULT_DESIRED_RETENTION,
        quotaDay: String? = null,
        entitlementTier: String? = null
    ): SubmitResult = answerProcessor.submitAnswer(
        sessionId = sessionId,
        conceptId = conceptId,
        direction = direction,
        isCorrect = isCorrect,
        mode = mode,
        selectedIndex = selectedIndex,
        correctIndex = correctIndex,
        optionsJson = optionsJson,
        difficultyThreshold = difficultyThreshold,
        reviewAttemptId = reviewAttemptId,
        sm2Quality = sm2Quality,
        algorithm = algorithm,
        fsrsDesiredRetention = fsrsDesiredRetention,
        quotaDay = quotaDay,
        entitlementTier = entitlementTier
    )

    suspend fun checkAchievements(sessionId: String = "") =
        achievementEvaluator.checkAchievements()

    suspend fun completeSession(sessionId: String) {
        val session = runInTransaction {
            val s = reviewSessionDao.getSessionById(sessionId) ?: return@runInTransaction null
            // Mark any remaining PENDING items (e.g., omitted quiz items) as SKIPPED so no orphan PENDING items remain
            reviewSessionDao.updateSessionItemsStateWhere(
                sessionId = sessionId,
                currentState = SessionItemState.PENDING,
                newState = SessionItemState.SKIPPED
            )
            val answeredCount = reviewSessionDao.getItemsForSession(sessionId)
                .count { it.state == SessionItemState.ANSWERED }
            val updated = s.copy(
                status = SessionStatus.COMPLETED,
                endedAt = s.endedAt ?: System.currentTimeMillis(),
                currentPosition = answeredCount,
                totalItems = if (answeredCount > 0) answeredCount else s.totalItems
            )
            reviewSessionDao.updateSession(updated)
            syncOutboxRecorder?.recordReviewSession(updated)
            updated
        } ?: return

        // Re-check all achievements on session completion
        checkAchievements(session.id)
    }

    suspend fun abandonSession(sessionId: String) {
        runInTransaction {
            val session = reviewSessionDao.getSessionById(sessionId) ?: return@runInTransaction
            if (session.status == SessionStatus.ACTIVE) {
                val updated = session.copy(
                    status = SessionStatus.ABANDONED,
                    endedAt = session.endedAt ?: System.currentTimeMillis()
                )
                reviewSessionDao.updateSession(updated)
                syncOutboxRecorder?.recordReviewSession(updated)
            }
        }
    }

    fun getAllAchievementsFlow() = achievementDao.getAllAchievementsFlow()
}
