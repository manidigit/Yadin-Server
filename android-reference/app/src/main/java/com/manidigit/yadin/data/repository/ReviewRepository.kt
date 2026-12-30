package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import androidx.room.withTransaction
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import com.manidigit.yadin.domain.algorithm.DifficultyCalculator
import com.manidigit.yadin.domain.algorithm.FsrsAlgorithm
import com.manidigit.yadin.domain.algorithm.FsrsRating
import com.manidigit.yadin.domain.algorithm.FsrsState
import com.manidigit.yadin.domain.algorithm.LearningTransition
import com.manidigit.yadin.domain.algorithm.Sm2Algorithm
import com.manidigit.yadin.domain.algorithm.Sm2Quality
import com.manidigit.yadin.domain.algorithm.Sm2State
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.QuizQuestion
import com.manidigit.yadin.domain.model.ReviewCard
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewSession
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SessionItemState
import com.manidigit.yadin.domain.model.SessionStatus
import com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.subscription.SubscriptionEntitlement
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.UUID

class ReviewRepository(
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val achievementDao: AchievementDao,
    private val database: YadinDatabase? = null,
    private val settingsDao: com.manidigit.yadin.data.local.dao.SettingsDao? = database?.settingsDao(),
    private val syncOutboxRecorder: com.manidigit.yadin.data.sync.SyncOutboxRecorder? = null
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

    private suspend fun <T> runInTransaction(block: suspend () -> T): T {
        val db = database
        return if (db != null) {
            db.withTransaction { block() }
        } else {
            block()
        }
    }

    /**
     * Architecture v5 Step 5: reads the active reversible cutover configuration from settingsDao.
     * Defaults to LEGACY with legacyDualWrite = true if unset or unavailable.
     */
    suspend fun resolveV5CutoverConfig(): com.manidigit.yadin.domain.config.V5CutoverConfig {
        val dao = settingsDao ?: return com.manidigit.yadin.domain.config.V5CutoverConfig()
        val rawMode = dao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_REVIEW_MODE)
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
            ?: com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL.wireValue
        return com.manidigit.yadin.domain.config.V5CutoverConfig.fromRaw(
            modeRaw = rawMode,
            lazyCardStateReadsRaw = dao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_LAZY_CARD_STATE_READS),
            legacyDualWriteRaw = dao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_LEGACY_DUAL_WRITE),
            nToOneRuleRaw = dao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_N_TO_ONE_RULE),
            monitoringWindowDaysRaw = dao.getSetting(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_MONITORING_WINDOW_DAYS)
        )
    }

    /**
     * Architecture v5: loads the deduplicated Persian (`fa`) prompt queue for REVERSE sessions
     * strictly when V5CutoverConfig.mode == BILINGUAL and translations exist.
     */
    suspend fun loadDeduplicatedReversePromptQueue(
        stageFilter: Int? = null,
        maxStage: Int? = null
    ): List<com.manidigit.yadin.domain.algorithm.BilingualPromptQuestion> = withContext(Dispatchers.IO) {
        val cutover = resolveV5CutoverConfig()
        val trDao = database?.translationDao() ?: return@withContext emptyList()
        if (cutover.mode != com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL) {
            return@withContext emptyList()
        }
        bilingualQueueHelper.loadDeduplicatedReversePromptQueueWithSnapshot(trDao, stageFilter, maxStage).second
    }

    private fun isLearningStatePracticed(ls: LearningStateEntity?): Boolean =
        bilingualQueueHelper.isLearningStatePracticed(ls)

    private fun expandEntryTypes(types: Set<EntryType>): List<String> =
        bilingualQueueHelper.expandEntryTypes(types)

    private suspend fun resolveUserStage(): Int = stageResolver.resolveUserStage()

    private suspend fun resolveDynamicStageMap(conceptIds: Collection<String>): Map<String, Int> =
        stageResolver.resolveDynamicStageMap(conceptIds)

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
            cutover.mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL &&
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
                        practiceFilter = com.manidigit.yadin.domain.model.SmartPracticeFilter.ALL,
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
                    practiceFilter = com.manidigit.yadin.domain.model.SmartPracticeFilter.ALL,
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
            cutover.mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL &&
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
                ).ordered.map { it.promptId }.take(filters.maxCards)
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
            selectReversePrioritizedConceptIds(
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
            cutover.mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL &&
            trDao != null &&
            trDao.getActiveTranslationCount() > 0 &&
            entitledMetas.isNotEmpty()
        ) {
            val translations = trDao.getAllActiveTranslations()
            val conceptsById = HashMap<String, ConceptEntity>()
            conceptDao.getConceptsByLanguage("es").forEach { conceptsById[it.id] = it }
            conceptDao.getConceptsByLanguage("fa").forEach { conceptsById[it.id] = it }
            val linkedFaIds = translations.asSequence()
                .filter { it.deletedAt == null }
                .map { it.faId }
                .distinct()
                .toList()
            val reverseLearningById = HashMap<String, LearningStateEntity>()
            linkedFaIds.chunked(300).forEach { chunk ->
                learningDao.getLearningStatesForConceptsByDirection(chunk, CardDirection.REVERSE).forEach {
                    reverseLearningById[it.conceptId] = it
                }
            }
            val oppositePracticedIds = com.manidigit.yadin.domain.algorithm.BilingualReviewEngine.collectOppositePracticedPromptIds(
                conceptsById = conceptsById,
                translations = translations,
                activeDirection = CardDirection.NORMAL,
                isPracticed = { id, _ -> isLearningStatePracticed(reverseLearningById[id]) }
            )
            val bucket1 = ArrayList<com.manidigit.yadin.data.local.dao.CandidateMetaRaw>()
            val bucket2 = ArrayList<com.manidigit.yadin.data.local.dao.CandidateMetaRaw>()
            val bucket3 = ArrayList<com.manidigit.yadin.data.local.dao.CandidateMetaRaw>()
            for (meta in entitledMetas) {
                val urgent = meta.isPracticed != 0 && meta.nextReviewDay != null && meta.nextReviewDay <= today
                when {
                    urgent -> bucket1.add(meta)
                    meta.conceptId in oppositePracticedIds -> bucket2.add(meta)
                    else -> bucket3.add(meta)
                }
            }
            val orderedSelected = ArrayList<String>(filters.maxCards)
            val seenSelected = HashSet<String>(filters.maxCards)
            for (bucket in listOf(bucket1, bucket2, bucket3)) {
                val remaining = filters.maxCards - orderedSelected.size
                if (remaining <= 0) break
                if (bucket.isEmpty()) continue
                val bucketIds = bucket.mapTo(HashSet(bucket.size)) { it.conceptId }
                val baseBucket = selectCandidatesWithPrioritySplit(
                    candidates = bucket.map { meta ->
                        SelectionCandidate(
                            conceptId = meta.conceptId,
                            scope = meta.scope,
                            priorityStage = stageMap[meta.conceptId],
                            isPracticed = meta.isPracticed != 0,
                            nextReviewDay = meta.nextReviewDay
                        )
                    },
                    maxCards = remaining,
                    userStage = userStage,
                    applyUserStageSplit = applyUserStageSplit
                )
                val promotedBucket = promoteRelatedWithTolerance(
                    baseSelected = baseBucket,
                    maxCards = remaining,
                    filters = filters,
                    stageMap = stageMap,
                    isFullAccess = isFullAccess,
                    maxNewPublicStage = maxNewPublicStage,
                    practicedIds = practicedIds
                ) { candidateIds ->
                    candidateIds.filter { it in bucketIds && it !in seenSelected }
                }
                for (cid in orderFlashcards(promotedBucket, filters, today)) {
                    if (seenSelected.add(cid)) {
                        orderedSelected.add(cid)
                    }
                }
            }
            orderedSelected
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
            promoteRelatedWithTolerance(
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
            !(cutover.mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL && trDao != null)
        ) {
            orderFlashcards(selectedIds, filters, today)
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

    private suspend fun selectReversePrioritizedConceptIds(
        candidates: List<com.manidigit.yadin.data.local.dao.CandidateMetaRaw>,
        stageMap: Map<String, Int>,
        userStage: Int,
        applyUserStageSplit: Boolean,
        filters: ReviewFilters,
        today: String,
        isFullAccess: Boolean,
        maxNewPublicStage: Int,
        practicedIds: Set<String>,
        eligibleIdsByTier: Map<Int, Set<String>>
    ): List<String> {
        if (filters.maxCards <= 0 || candidates.isEmpty()) return emptyList()

        val selectedIds = ArrayList<String>(filters.maxCards)
        val seenIds = HashSet<String>(filters.maxCards)
        val tiers = listOf(
            REVERSE_PRIORITY_TIER_LEARNED,
            REVERSE_PRIORITY_TIER_PRACTICED,
            REVERSE_PRIORITY_TIER_NEW
        )

        for (tier in tiers) {
            val remaining = filters.maxCards - selectedIds.size
            if (remaining <= 0) break

            val tierCandidates = candidates.filter { it.oppositeTier == tier && it.conceptId !in seenIds }
            if (tierCandidates.isEmpty()) continue

            val baseTierIds = selectCandidatesWithPrioritySplit(
                candidates = tierCandidates.map { meta ->
                    SelectionCandidate(
                        conceptId = meta.conceptId,
                        scope = meta.scope,
                        priorityStage = stageMap[meta.conceptId],
                        isPracticed = meta.isPracticed != 0,
                        nextReviewDay = meta.nextReviewDay
                    )
                },
                maxCards = remaining,
                userStage = userStage,
                applyUserStageSplit = applyUserStageSplit
            )
            val tierEligibleSet = eligibleIdsByTier[tier].orEmpty()
            val promotedTierIds = promoteRelatedWithTolerance(
                baseSelected = baseTierIds,
                maxCards = remaining,
                filters = filters,
                stageMap = stageMap,
                isFullAccess = isFullAccess,
                maxNewPublicStage = maxNewPublicStage,
                practicedIds = practicedIds
            ) { candidateIds ->
                candidateIds.filter { it in tierEligibleSet && it !in seenIds }
            }
            for (cid in orderFlashcards(promotedTierIds, filters, today)) {
                if (seenIds.add(cid)) {
                    selectedIds.add(cid)
                }
            }
        }

        return selectedIds
    }

    private suspend fun filterIdsByEntitlement(
        conceptIds: List<String>,
        isFullAccess: Boolean,
        maxNewPublicStage: Int,
        practicedIds: Set<String>,
        stageMap: Map<String, Int> = emptyMap()
    ): List<String> {
        if (isFullAccess || conceptIds.isEmpty()) return conceptIds
        val scopeMap = HashMap<String, String>(conceptIds.size)
        val knownStages = stageMap.toMutableMap()
        conceptIds.chunked(300).forEach { chunk ->
            conceptDao.getConceptScopes(chunk).forEach { raw ->
                scopeMap[raw.id] = raw.scope
                if (raw.scope != "personal" && raw.priorityStage != null && raw.priorityStage in 1..MAX_STAGE) {
                    knownStages[raw.id] = raw.priorityStage
                }
            }
        }
        val unknownGlobalIds = conceptIds.filter { cid ->
            (scopeMap[cid] ?: "global") != "personal" &&
                cid !in practicedIds &&
                cid !in knownStages
        }
        if (unknownGlobalIds.isNotEmpty()) {
            knownStages.putAll(resolveDynamicStageMap(unknownGlobalIds))
        }
        return conceptIds.filter { cid ->
            SubscriptionEntitlement.isConceptEntitled(
                conceptId = cid,
                scope = scopeMap[cid] ?: "global",
                isFullAccess = false,
                maxNewPublicStage = maxNewPublicStage,
                practicedConceptIds = practicedIds,
                stageResolver = { knownStages[it] }
            )
        }
    }

    private suspend fun promoteRelatedWithTolerance(
        baseSelected: List<String>,
        maxCards: Int,
        filters: ReviewFilters,
        stageMap: Map<String, Int> = emptyMap(),
        isFullAccess: Boolean = true,
        maxNewPublicStage: Int = 3,
        practicedIds: Set<String> = emptySet(),
        fetchEligibleInIds: suspend (List<String>) -> List<String>
    ): List<String> = ReviewRelatedOrdering.promoteRelatedWithTolerance(
        database = database,
        baseSelected = baseSelected,
        maxCards = maxCards,
        filters = filters,
        stageMap = stageMap,
        isFullAccess = isFullAccess,
        maxNewPublicStage = maxNewPublicStage,
        practicedIds = practicedIds,
        stageTolerance = RELATED_STAGE_TOLERANCE,
        resolveDynamicStageMap = { ids -> resolveDynamicStageMap(ids) },
        filterIdsByEntitlement = { ids, full, maxStage, practiced, stages ->
            filterIdsByEntitlement(ids, full, maxStage, practiced, stages)
        },
        fetchEligibleInIds = fetchEligibleInIds
    )

    private suspend fun orderFlashcards(
        ids: List<String>,
        filters: ReviewFilters,
        today: String
    ): List<String> = ReviewRelatedOrdering.orderFlashcards(
        database = database,
        learningDao = learningDao,
        ids = ids,
        filters = filters,
        today = today
    )

    private suspend fun selectAndInterleaveByCategory(
        rawPoolIds: List<String>,
        maxCards: Int
    ): List<String> {
        if (rawPoolIds.isEmpty() || maxCards <= 0) return emptyList()
        val distinctIds = rawPoolIds.distinct()
        if (distinctIds.size <= 1) return distinctIds.take(maxCards)

        val conceptsMap = distinctIds.chunked(300)
            .flatMap { conceptDao.getConceptsByIds(it) }
            .associateBy { it.id }

        val joinedCategoriesMap = distinctIds.chunked(300)
            .flatMap { conceptDao.getCategoriesForConcepts(it) }
            .groupBy { it.conceptId }
            .mapValues { (_, list) -> list.firstOrNull()?.id }

        val candidates = distinctIds.mapIndexed { idx, cid ->
            val concept = conceptsMap[cid]
            val catKey = concept?.categoryId
                ?: joinedCategoriesMap[cid]
                ?: "UNCATEGORIZED_${concept?.entryType?.name ?: idx}"
            val typeKey = concept?.entryType?.name ?: "WORD"
            InterleaveCandidate(
                conceptId = cid,
                categoryKey = catKey,
                entryTypeKey = typeKey
            )
        }

        return interleaveCandidateItems(candidates, maxCards)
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

        fun resolveUserStage(achievements: List<com.manidigit.yadin.data.local.entity.AchievementEntity>): Int =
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
            random: kotlin.random.Random = kotlin.random.Random.Default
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
            random: kotlin.random.Random = kotlin.random.Random.Default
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
    ): SubmitResult {
        val sessionCheck = reviewSessionDao.getSessionById(sessionId)
        val persistedThreshold = settingsDao?.getSetting("difficultyThreshold")?.toIntOrNull()
        val effectiveThreshold = (persistedThreshold ?: difficultyThreshold).coerceIn(1, 5)

        val today = ClockAndDayMath.todayDayString()
        val now = System.currentTimeMillis()
        val useFsrs = algorithm == SpacedRepetitionAlgorithm.FSRS ||
            sessionCheck?.reviewType == ReviewType.FSRS
        val useSm2 = !useFsrs && (
            algorithm == SpacedRepetitionAlgorithm.SM2 ||
                sessionCheck?.reviewType == ReviewType.SM2 ||
                sm2Quality != null
            )

        val submitResult = runInTransaction {
            // Atomic idempotency guard inside transaction: If this exact attempt was already recorded, return latest state with counters
            val existingAttempt = reviewSessionDao.getHistoryByAttemptId(reviewAttemptId)
            if (existingAttempt != null) {
                val curLearning = learningDao.getLearningState(conceptId, direction)
                val curDiff = learningDao.getDifficultyState(conceptId, direction)
                return@runInTransaction SubmitResult(
                    newStage = curLearning?.stage ?: Stage.DAILY,
                    nextReviewDay = curLearning?.nextReviewDay,
                    newDifficulty = curDiff?.current ?: VocabularyDifficulty.EASY,
                    isCorrect = existingAttempt.isCorrect,
                    consecutiveCorrect = curDiff?.consecutiveCorrect ?: 0,
                    consecutiveWrong = curDiff?.consecutiveWrong ?: 0,
                    lastReviewedDay = curLearning?.lastReviewedDay,
                    sm2Repetitions = curLearning?.sm2Repetitions ?: 0,
                    sm2EasinessFactor = curLearning?.sm2EasinessFactor ?: Sm2Algorithm.DEFAULT_EASINESS_FACTOR,
                    sm2IntervalDays = curLearning?.sm2IntervalDays ?: 0,
                    fsrsStability = curLearning?.fsrsStability ?: 0.0,
                    fsrsDifficulty = curLearning?.fsrsDifficulty ?: FsrsAlgorithm.DEFAULT_INITIAL_DIFFICULTY,
                    fsrsReps = curLearning?.fsrsReps ?: 0,
                    fsrsLapses = curLearning?.fsrsLapses ?: 0,
                    fsrsState = curLearning?.fsrsState ?: 0
                )
            }

            val currentLearning = learningDao.getLearningState(conceptId, direction)
            val currentStage = currentLearning?.stage ?: Stage.DAILY

            val finalStage: Stage
            val finalNextReviewDay: String?
            val finalLastReviewedDay: String
            var finalSm2Reps: Int = currentLearning?.sm2Repetitions ?: 0
            var finalSm2Ef: Double = currentLearning?.sm2EasinessFactor ?: Sm2Algorithm.DEFAULT_EASINESS_FACTOR
            var finalSm2Interval: Int = currentLearning?.sm2IntervalDays ?: 0
            var finalFsrsStability: Double = currentLearning?.fsrsStability ?: 0.0
            var finalFsrsDifficulty: Double = currentLearning?.fsrsDifficulty ?: FsrsAlgorithm.DEFAULT_INITIAL_DIFFICULTY
            var finalFsrsReps: Int = currentLearning?.fsrsReps ?: 0
            var finalFsrsLapses: Int = currentLearning?.fsrsLapses ?: 0
            var finalFsrsState: Int = currentLearning?.fsrsState ?: 0

            if (useFsrs) {
                val curFsrs = FsrsAlgorithm.resolveEffectiveState(
                    state = FsrsState(
                        stability = finalFsrsStability,
                        difficulty = finalFsrsDifficulty,
                        reps = finalFsrsReps,
                        lapses = finalFsrsLapses,
                        state = finalFsrsState
                    ),
                    stage = currentStage,
                    lastReviewedDay = currentLearning?.lastReviewedDay,
                    sm2IntervalDays = finalSm2Interval,
                    sm2Repetitions = finalSm2Reps
                )
                val effectiveRating = sm2Quality?.let { FsrsRating.fromSm2Quality(it) }
                    ?: FsrsRating.fromBoolean(isCorrect)
                val fsrsRes = FsrsAlgorithm.calculateNextReview(
                    currentState = curFsrs,
                    rating = effectiveRating,
                    lastReviewedDay = currentLearning?.lastReviewedDay,
                    todayDayString = today,
                    desiredRetention = fsrsDesiredRetention
                )
                finalStage = fsrsRes.mappedStage
                finalNextReviewDay = fsrsRes.nextReviewDay
                finalLastReviewedDay = fsrsRes.lastReviewedDay
                finalFsrsStability = fsrsRes.nextState.stability
                finalFsrsDifficulty = fsrsRes.nextState.difficulty
                finalFsrsReps = fsrsRes.nextState.reps
                finalFsrsLapses = fsrsRes.nextState.lapses
                finalFsrsState = fsrsRes.nextState.state
            } else if (useSm2) {
                val curSm2 = Sm2Algorithm.resolveEffectiveState(
                    state = Sm2State(
                        repetitions = finalSm2Reps,
                        easinessFactor = finalSm2Ef,
                        intervalDays = finalSm2Interval
                    ),
                    stage = currentStage,
                    lastReviewedDay = currentLearning?.lastReviewedDay,
                    fsrsStability = finalFsrsStability
                )
                val effectiveQuality = sm2Quality ?: Sm2Quality.fromBoolean(isCorrect)
                val sm2Res = Sm2Algorithm.calculateNextReview(
                    currentState = curSm2,
                    quality = effectiveQuality,
                    todayDayString = today
                )
                finalStage = sm2Res.mappedStage
                finalNextReviewDay = sm2Res.nextReviewDay
                finalLastReviewedDay = sm2Res.lastReviewedDay
                finalSm2Reps = sm2Res.nextState.repetitions
                finalSm2Ef = sm2Res.nextState.easinessFactor
                finalSm2Interval = sm2Res.nextState.intervalDays
            } else {
                val transition = LearningTransition.calculateNextStage(
                    currentStage = currentStage,
                    isCorrect = isCorrect,
                    todayDayString = today
                )
                finalStage = transition.newStage
                finalNextReviewDay = transition.nextReviewDay
                finalLastReviewedDay = today
            }

            val updatedLearning = (currentLearning ?: com.manidigit.yadin.data.local.entity.LearningStateEntity(
                id = UUID.randomUUID().toString(),
                conceptId = conceptId,
                direction = direction
            )).copy(
                stage = finalStage,
                nextReviewDay = finalNextReviewDay,
                lastReviewedDay = finalLastReviewedDay,
                updatedAt = now,
                sm2Repetitions = finalSm2Reps,
                sm2EasinessFactor = finalSm2Ef,
                sm2IntervalDays = finalSm2Interval,
                fsrsStability = finalFsrsStability,
                fsrsDifficulty = finalFsrsDifficulty,
                fsrsReps = finalFsrsReps,
                fsrsLapses = finalFsrsLapses,
                fsrsState = finalFsrsState
            )
            learningDao.insertLearningState(updatedLearning)
            syncOutboxRecorder?.recordLearningState(updatedLearning)

            val currentDiff = learningDao.getDifficultyState(conceptId, direction)
            val curDifficultyEnum = currentDiff?.current ?: VocabularyDifficulty.EASY
            val consecutiveCorrect = currentDiff?.consecutiveCorrect ?: 0
            val consecutiveWrong = currentDiff?.consecutiveWrong ?: 0
            val hasReachedVeryHard = currentDiff?.hasReachedVeryHard ?: false

            val diffResult = if (sm2Quality == Sm2Quality.HARD) {
                DifficultyCalculator.updateDifficultyForHardRating(
                    current = curDifficultyEnum,
                    consecutiveCorrect = consecutiveCorrect,
                    consecutiveWrong = consecutiveWrong,
                    hasReachedVeryHard = hasReachedVeryHard,
                    threshold = effectiveThreshold
                )
            } else {
                val isCorrectForDifficulty = when (sm2Quality) {
                    Sm2Quality.AGAIN -> false
                    Sm2Quality.GOOD, Sm2Quality.EASY -> true
                    else -> isCorrect
                }
                DifficultyCalculator.updateDifficulty(
                    current = curDifficultyEnum,
                    consecutiveCorrect = consecutiveCorrect,
                    consecutiveWrong = consecutiveWrong,
                    hasReachedVeryHard = hasReachedVeryHard,
                    isCorrect = isCorrectForDifficulty,
                    threshold = effectiveThreshold
                )
            }

            val updatedDiff = (currentDiff ?: com.manidigit.yadin.data.local.entity.DifficultyStateEntity(
                id = UUID.randomUUID().toString(),
                conceptId = conceptId,
                direction = direction
            )).copy(
                current = diffResult.newDifficulty,
                consecutiveCorrect = diffResult.consecutiveCorrect,
                consecutiveWrong = diffResult.consecutiveWrong,
                hasReachedVeryHard = diffResult.hasReachedVeryHard,
                updatedAt = now
            )
            learningDao.insertDifficultyState(updatedDiff)
            syncOutboxRecorder?.recordDifficultyState(updatedDiff)

            // Architecture v5 Step 3: lazy dual-write merged user_card_state (no pre-seeded rows for untouched cards).
            database?.userCardStateDao()?.let { ucsDao ->
                val existingUcs = ucsDao.getState(conceptId, direction)
                val mergedUcs = (existingUcs ?: com.manidigit.yadin.data.local.entity.UserCardStateEntity(
                    id = updatedLearning.id,
                    conceptId = conceptId,
                    direction = direction,
                    targetLanguage = if (direction == CardDirection.REVERSE) "es" else "fa",
                    createdAt = now,
                    updatedAt = now,
                    rev = 0L
                )).copy(
                    stage = updatedLearning.stage,
                    nextReviewDay = updatedLearning.nextReviewDay,
                    lastReviewedDay = updatedLearning.lastReviewedDay,
                    sm2Repetitions = updatedLearning.sm2Repetitions,
                    sm2EasinessFactor = updatedLearning.sm2EasinessFactor,
                    sm2IntervalDays = updatedLearning.sm2IntervalDays,
                    fsrsStability = updatedLearning.fsrsStability,
                    fsrsDifficulty = updatedLearning.fsrsDifficulty,
                    fsrsReps = updatedLearning.fsrsReps,
                    fsrsLapses = updatedLearning.fsrsLapses,
                    fsrsState = updatedLearning.fsrsState,
                    difficulty = updatedDiff.current,
                    difficultyConsecutiveCorrect = updatedDiff.consecutiveCorrect,
                    difficultyConsecutiveWrong = updatedDiff.consecutiveWrong,
                    hasReachedVeryHard = updatedDiff.hasReachedVeryHard,
                    totalReviews = (existingUcs?.totalReviews ?: 0) + 1,
                    totalCorrect = (existingUcs?.totalCorrect ?: 0) + if (isCorrect) 1 else 0,
                    lapses = (existingUcs?.lapses ?: 0) + if (isCorrect) 0 else 1,
                    lastAttemptAt = now,
                    rev = (existingUcs?.rev ?: 0L) + 1L,
                    clientUpdatedAt = now,
                    updatedAt = now,
                    deletedAt = null
                )
                ucsDao.upsert(mergedUcs)
                val cutoverForSync = resolveV5CutoverConfig()
                if (cutoverForSync.mode == com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.BILINGUAL &&
                    cutoverForSync.lazyCardStateReads
                ) {
                    syncOutboxRecorder?.recordUserCardState(mergedUcs)
                }
            }

            // Record history
            val session = reviewSessionDao.getSessionById(sessionId)
            val historyItem = ReviewHistoryEntity(
                id = UUID.randomUUID().toString(),
                sessionId = sessionId,
                reviewAttemptId = reviewAttemptId,
                conceptId = conceptId,
                direction = direction,
                reviewedAt = now,
                reviewedDay = today,
                isCorrect = isCorrect,
                reviewType = session?.reviewType ?: ReviewType.DAILY,
                mode = mode,
                stageBefore = currentStage,
                quizLevel = session?.quizLevel,
                optionsJson = optionsJson,
                selectedIndex = selectedIndex,
                correctIndex = correctIndex,
                quotaDay = quotaDay,
                entitlementTier = entitlementTier
            )
            reviewSessionDao.insertHistoryItem(historyItem)
            syncOutboxRecorder?.recordReviewHistory(historyItem)

            // Update item state for this concept in the session
            val matchedItem = reviewSessionDao.getItemForSessionAndConcept(sessionId, conceptId)
            if (matchedItem != null) {
                reviewSessionDao.updateItemState(matchedItem.id, SessionItemState.ANSWERED)
            }

            // Fresh read of session inside transaction to avoid race condition and preserve status
            val currentDbSession = reviewSessionDao.getSessionById(sessionId)
            if (currentDbSession != null) {
                val sessionItems = reviewSessionDao.getItemsForSession(sessionId)
                val answeredCount = sessionItems.count { it.state == SessionItemState.ANSWERED }
                val updatedSession = currentDbSession.copy(
                    currentPosition = answeredCount.coerceAtMost(currentDbSession.totalItems),
                    status = if (currentDbSession.status == SessionStatus.COMPLETED) SessionStatus.COMPLETED else currentDbSession.status
                )
                reviewSessionDao.updateSession(updatedSession)
                syncOutboxRecorder?.recordReviewSession(updatedSession)
            }

            SubmitResult(
                newStage = finalStage,
                nextReviewDay = finalNextReviewDay,
                newDifficulty = diffResult.newDifficulty,
                isCorrect = isCorrect,
                consecutiveCorrect = diffResult.consecutiveCorrect,
                consecutiveWrong = diffResult.consecutiveWrong,
                lastReviewedDay = finalLastReviewedDay,
                sm2Repetitions = finalSm2Reps,
                sm2EasinessFactor = finalSm2Ef,
                sm2IntervalDays = finalSm2Interval,
                fsrsStability = finalFsrsStability,
                fsrsDifficulty = finalFsrsDifficulty,
                fsrsReps = finalFsrsReps,
                fsrsLapses = finalFsrsLapses,
                fsrsState = finalFsrsState
            )
        }

        // Check achievements outside transaction
        checkAchievements(sessionId)

        return submitResult
    }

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
