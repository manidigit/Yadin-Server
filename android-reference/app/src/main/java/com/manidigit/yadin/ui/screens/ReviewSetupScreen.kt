package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.manidigit.yadin.R
import com.manidigit.yadin.data.repository.ReviewFilters
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Category
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SmartPracticeFilter
import com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.ui.components.YadinScreenHeader
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.util.formatDigits

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ReviewSetupScreen(
    initialType: ReviewType = ReviewType.RANDOM,
    initialDifficulties: Set<VocabularyDifficulty> = emptySet(),
    initialOnlyFocused: Boolean = false,
    initialFreePracticeFocus: Boolean = false,
    initialMode: ReviewMode = ReviewMode.FLASHCARD,
    initialQuizLevel: QuizLevel = QuizLevel.BEGINNER,
    initialMaxCards: Int = 20,
    defaultAlgorithm: SpacedRepetitionAlgorithm = SpacedRepetitionAlgorithm.FSRS,
    categories: List<Category>,
    difficultyCounts: Map<VocabularyDifficulty, Int>,
    candidateCount: Int,
    setupPreEntitlementCount: Int = candidateCount,
    setupOverallDueCount: Int = candidateCount,
    sessionStopReason: com.manidigit.yadin.domain.subscription.ReviewStopReason? = null,
    errorMessage: String? = null,
    onDismissError: () -> Unit = {},
    subscriptionUiState: com.manidigit.yadin.domain.subscription.SubscriptionUiState? = null,
    focusedCount: Int = 0,
    statistics: com.manidigit.yadin.domain.model.StatisticsSummary? = null,
    appLanguageDirection: CardDirection = CardDirection.NORMAL,
    isStartingSession: Boolean = false,
    onAddNewCategory: ((String, (String) -> Unit) -> Unit)? = null,
    relatedOwner: String = "local",
    onMaxCardsChanged: (Int) -> Unit = {},
    onFilterChanged: (ReviewFilters) -> Unit,
    onStartReview: (ReviewFilters) -> Unit,
    onBack: () -> Unit
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current

    val effectiveInitialType = when (defaultAlgorithm) {
        SpacedRepetitionAlgorithm.SM2 -> ReviewType.SM2
        SpacedRepetitionAlgorithm.FSRS -> ReviewType.FSRS
        SpacedRepetitionAlgorithm.YADIN -> when (initialType) {
            ReviewType.SM2, ReviewType.FSRS -> ReviewType.RANDOM
            else -> initialType
        }
    }

    var selectedType by remember(effectiveInitialType, defaultAlgorithm) { mutableStateOf(effectiveInitialType) }
    var selectedPracticeFilter by remember(defaultAlgorithm) { mutableStateOf(SmartPracticeFilter.ALL) }
    var selectedMode by remember(initialMode) { mutableStateOf(initialMode) }
    var selectedQuizLevel by remember(initialQuizLevel) { mutableStateOf(initialQuizLevel) }
    var selectedDifficulties by remember(initialDifficulties) {
        mutableStateOf(if (initialDifficulties.isNotEmpty()) initialDifficulties else VocabularyDifficulty.entries.toSet())
    }
    var selectedCategoryIds by remember { mutableStateOf<Set<String>>(emptySet()) }
    var selectedEntryType by remember { mutableStateOf<EntryType?>(null) }
    var onlyFocused by remember(initialOnlyFocused) { mutableStateOf(initialOnlyFocused) }
    var freePracticeFocus by remember(initialFreePracticeFocus) { mutableStateOf(initialFreePracticeFocus) }
    val relatedPrefs = androidx.compose.ui.platform.LocalContext.current
        .getSharedPreferences("related_review", android.content.Context.MODE_PRIVATE)
    var relatedReview by remember(relatedOwner) { mutableStateOf(relatedPrefs.getBoolean(relatedOwner, true)) }
    var selectedMaxCards by remember(initialMaxCards) { mutableStateOf(initialMaxCards) }

    fun buildFilters() = ReviewFilters(
        reviewType = selectedType,
        mode = selectedMode,
        direction = appLanguageDirection,
        quizLevel = if (selectedMode == ReviewMode.QUIZ) selectedQuizLevel else null,
        difficulties = selectedDifficulties,
        categoryIds = selectedCategoryIds,
        entryTypes = if (selectedEntryType != null) setOf(selectedEntryType!!) else emptySet(),
        onlyFocused = onlyFocused,
        freePracticeFocus = onlyFocused && freePracticeFocus,
        grammarRoles = emptySet(),
        onlyNegatives = false,
        maxCards = selectedMaxCards,
        relatedReview = relatedReview,
        algorithm = when (selectedType) {
            ReviewType.SM2 -> SpacedRepetitionAlgorithm.SM2
            ReviewType.FSRS -> SpacedRepetitionAlgorithm.FSRS
            else -> defaultAlgorithm
        },
        practiceFilter = if (defaultAlgorithm == SpacedRepetitionAlgorithm.YADIN) {
            SmartPracticeFilter.ALL
        } else {
            selectedPracticeFilter
        }
    )

    LaunchedEffect(
        relatedReview,
        selectedType,
        selectedPracticeFilter,
        appLanguageDirection,
        selectedDifficulties,
        selectedCategoryIds,
        selectedEntryType,
        onlyFocused,
        freePracticeFocus,
        defaultAlgorithm,
        statistics?.reviewedTodayCount,
        subscriptionUiState?.tier,
        subscriptionUiState?.maxFreeStage,
        subscriptionUiState?.quotaDay
    ) {
        onFilterChanged(buildFilters())
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(horizontal = dimensions.screenPadding, vertical = 10.dp),
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        LazyColumn(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item {
                YadinScreenHeader(
                    title = stringResource(R.string.review_setup_title),
                    onBack = onBack
                )
            }

            if (subscriptionUiState != null && subscriptionUiState.isBasic) {
                item { ReviewDailyQuotaBanner(subscriptionUiState = subscriptionUiState) }
            }

            item {
                ReviewModeCard(
                    selectedMode = selectedMode,
                    onSelectMode = { selectedMode = it }
                )
            }

            item {
                ReviewSourceAndCategoryCard(
                    defaultAlgorithm = defaultAlgorithm,
                    selectedType = selectedType,
                    selectedPracticeFilter = selectedPracticeFilter,
                    statistics = statistics,
                    categories = categories,
                    selectedCategoryIds = selectedCategoryIds,
                    selectedEntryType = selectedEntryType,
                    focusedCount = focusedCount,
                    onlyFocused = onlyFocused,
                    freePracticeFocus = freePracticeFocus,
                    onSelectTypeAndPractice = { nextType, nextPractice ->
                        selectedType = nextType
                        selectedPracticeFilter = nextPractice
                    },
                    onCategorySelectionChanged = { selectedCategoryIds = it },
                    onAddNewCategory = onAddNewCategory,
                    onSelectEntryType = { selectedEntryType = it },
                    onToggleOnlyFocused = { onlyFocused = !onlyFocused },
                    onSelectFreePracticeFocus = { freePracticeFocus = it }
                )
            }

            item {
                ReviewDifficultyAndLimitCard(
                    selectedMode = selectedMode,
                    selectedDifficulties = selectedDifficulties,
                    difficultyCounts = difficultyCounts,
                    selectedQuizLevel = selectedQuizLevel,
                    selectedMaxCards = selectedMaxCards,
                    onUpdateDifficulties = { selectedDifficulties = it },
                    onSelectQuizLevel = { selectedQuizLevel = it },
                    onSelectMaxCards = { limit ->
                        selectedMaxCards = limit
                        onMaxCardsChanged(limit)
                    }
                )
            }
        }

        if (selectedMode == ReviewMode.FLASHCARD) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = stringResource(R.string.related_review_current_queue),
                    modifier = Modifier.weight(1f)
                )
                Switch(
                    checked = relatedReview,
                    onCheckedChange = {
                        relatedReview = it
                        relatedPrefs.edit().putBoolean(relatedOwner, it).apply()
                    },
                    modifier = Modifier.testTag("related_review_switch")
                )
            }
        }

        val isCatalogReady = statistics?.isLoaded != true || statistics.isCatalogReadyForDirection
        val showCatalogPreparing = statistics?.isLoaded == true && !isCatalogReady
        val isQuotaExhausted = subscriptionUiState?.isQuotaExhausted == true
        val isStageLocked = isCatalogReady && !isQuotaExhausted && candidateCount == 0 && setupPreEntitlementCount > 0 &&
            (sessionStopReason == com.manidigit.yadin.domain.subscription.ReviewStopReason.STAGE_LOCKED_NO_NEW ||
                (subscriptionUiState?.isBasic == true))
        val activeFilters = buildFilters()
        val isFilterExcludedAll = isCatalogReady && !isQuotaExhausted && !isStageLocked &&
            candidateCount == 0 && activeFilters.hasActiveNarrowingFilters() && setupOverallDueCount > 0
        val isGenuinelyEmpty = isCatalogReady && !isQuotaExhausted && !isStageLocked &&
            !isFilterExcludedAll && candidateCount == 0
        val isReady = isCatalogReady && candidateCount > 0 && !isQuotaExhausted
        val remainingQuotaCap = subscriptionUiState?.remainingDailyQuota
        val quotaCap = if (subscriptionUiState?.isBasic == true && remainingQuotaCap != null) {
            remainingQuotaCap
        } else {
            selectedMaxCards
        }
        val actualSessionCards = minOf(candidateCount, selectedMaxCards, quotaCap).coerceAtLeast(0)
        val buttonText = if (showCatalogPreparing) {
            stringResource(R.string.stats_catalog_preparing_title)
        } else if (isReady) {
            if (candidateCount > actualSessionCards) {
                stringResource(R.string.review_setup_start_partial, actualSessionCards.formatDigits(), candidateCount.formatDigits())
            } else {
                stringResource(R.string.review_setup_start, actualSessionCards.formatDigits())
            }
        } else if (isQuotaExhausted) {
            stringResource(R.string.sub_stop_quota_title)
        } else if (isFilterExcludedAll) {
            stringResource(R.string.review_setup_filter_excluded)
        } else {
            stringResource(R.string.review_setup_no_cards)
        }

        ReviewSetupBottomBar(
            errorMessage = errorMessage,
            onDismissError = onDismissError,
            showCatalogPreparing = showCatalogPreparing,
            isQuotaExhausted = isQuotaExhausted,
            isStageLocked = isStageLocked,
            isFilterExcludedAll = isFilterExcludedAll,
            isGenuinelyEmpty = isGenuinelyEmpty,
            isReady = isReady,
            isStartingSession = isStartingSession,
            setupOverallDueCount = setupOverallDueCount,
            subscriptionUiState = subscriptionUiState,
            buttonText = buttonText,
            onStartClick = {
                if (isReady && !isStartingSession) onStartReview(buildFilters())
            }
        )
    }
}
