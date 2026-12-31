package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.model.Category
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SmartPracticeFilter
import com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.StatisticsSummary
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.model.toStringRes
import com.manidigit.yadin.domain.subscription.SubscriptionUiState
import com.manidigit.yadin.ui.components.ExposedEntryTypeDropdown
import com.manidigit.yadin.ui.components.ExposedMultiCategoryDropdown
import com.manidigit.yadin.ui.components.VocabStatType
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.components.YadinSectionHeader
import com.manidigit.yadin.ui.components.YadinSelectableChip
import com.manidigit.yadin.ui.components.getCategoryIcon
import com.manidigit.yadin.ui.components.getDifficultyColor
import com.manidigit.yadin.ui.components.getDifficultyIcon
import com.manidigit.yadin.ui.components.getQuizLevelColor
import com.manidigit.yadin.ui.components.getQuizLevelIcon
import com.manidigit.yadin.ui.components.getReviewModeColor
import com.manidigit.yadin.ui.components.getReviewModeIcon
import com.manidigit.yadin.ui.components.getReviewTypeColor
import com.manidigit.yadin.ui.components.getReviewTypeIcon
import com.manidigit.yadin.ui.components.getStageColor
import com.manidigit.yadin.ui.components.getStageIcon
import com.manidigit.yadin.ui.components.getVocabStatColor
import com.manidigit.yadin.ui.components.getVocabStatIcon
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

internal data class DiffItem(
    val diff: VocabularyDifficulty,
    val label: String,
    val color: Color,
    val icon: ImageVector
)

@Composable
internal fun ReviewDailyQuotaBanner(subscriptionUiState: SubscriptionUiState) {
    val colors = LocalYadinColors.current
    val quotaColor = if (subscriptionUiState.isQuotaExhausted) colors.error else colors.primary
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .background(quotaColor.copy(alpha = 0.12f))
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(
            text = stringResource(R.string.sub_daily_quota_title),
            style = MaterialTheme.typography.labelMedium,
            color = colors.onSurfaceVariant
        )
        Text(
            text = stringResource(
                R.string.sub_daily_quota_remaining_fmt,
                (subscriptionUiState.remainingDailyQuota ?: 0).toString().formatDigits(),
                subscriptionUiState.dailyQuotaLimit.toString().formatDigits()
            ),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.Bold,
            color = quotaColor
        )
    }
}

@Composable
internal fun ReviewModeCard(
    selectedMode: ReviewMode,
    onSelectMode: (ReviewMode) -> Unit
) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.review_setup_mode),
                icon = getReviewModeIcon(selectedMode),
                iconTint = getReviewModeColor(selectedMode, colors)
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                YadinSelectableChip(
                    text = stringResource(R.string.review_mode_quiz),
                    icon = getReviewModeIcon(ReviewMode.QUIZ),
                    isSelected = selectedMode == ReviewMode.QUIZ,
                    accentColor = getReviewModeColor(ReviewMode.QUIZ, colors),
                    preserveAccentWhenUnselected = true,
                    highContrastSelection = true,
                    modifier = Modifier.weight(1f),
                    onClick = { onSelectMode(ReviewMode.QUIZ) }
                )
                YadinSelectableChip(
                    text = stringResource(R.string.review_mode_flashcard),
                    icon = getReviewModeIcon(ReviewMode.FLASHCARD),
                    isSelected = selectedMode == ReviewMode.FLASHCARD,
                    accentColor = getReviewModeColor(ReviewMode.FLASHCARD, colors),
                    preserveAccentWhenUnselected = true,
                    highContrastSelection = true,
                    modifier = Modifier.weight(1f),
                    onClick = { onSelectMode(ReviewMode.FLASHCARD) }
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ReviewSourceAndCategoryCard(
    defaultAlgorithm: SpacedRepetitionAlgorithm,
    selectedType: ReviewType,
    selectedPracticeFilter: SmartPracticeFilter,
    statistics: StatisticsSummary?,
    categories: List<Category>,
    selectedCategoryIds: Set<String>,
    selectedEntryType: EntryType?,
    focusedCount: Int,
    onlyFocused: Boolean,
    freePracticeFocus: Boolean,
    onSelectTypeAndPractice: (ReviewType, SmartPracticeFilter) -> Unit,
    onCategorySelectionChanged: (Set<String>) -> Unit,
    onAddNewCategory: ((String, (String) -> Unit) -> Unit)?,
    onSelectEntryType: (EntryType?) -> Unit,
    onToggleOnlyFocused: () -> Unit,
    onSelectFreePracticeFocus: (Boolean) -> Unit
) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.review_setup_source_title),
                icon = getVocabStatIcon(VocabStatType.TOTAL),
                iconTint = getReviewTypeColor(selectedType, colors)
            )

            val stats = statistics
            val dueDaily = stats?.dueDailyCount ?: 0
            val totalDaily = stats?.dailyStageCount ?: 0
            val dueWeekly = stats?.dueWeeklyCount ?: 0
            val totalWeekly = stats?.weeklyStageCount ?: 0
            val dueMonthly = stats?.dueMonthlyCount ?: 0
            val totalMonthly = stats?.monthlyStageCount ?: 0
            val dueRandom = dueDaily + dueWeekly + dueMonthly
            val dueAlgorithm = stats?.dueTodayCount ?: dueRandom
            val totalRandom = stats?.totalWords ?: 0
            val dueLearned = stats?.availableLearnedCount ?: 0
            val totalLearned = stats?.learnedStageCount ?: 0

            if (defaultAlgorithm == SpacedRepetitionAlgorithm.YADIN) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    LeitnerSelectableStageBox(
                        title = stringResource(R.string.stage_daily),
                        dueCount = dueDaily,
                        totalCount = totalDaily,
                        accentColor = getStageColor(Stage.DAILY, colors),
                        icon = getStageIcon(Stage.DAILY),
                        isSelected = (selectedType == ReviewType.DAILY),
                        modifier = Modifier.weight(1f),
                        onClick = { onSelectTypeAndPractice(ReviewType.DAILY, selectedPracticeFilter) }
                    )
                    LeitnerSelectableStageBox(
                        title = stringResource(R.string.stage_weekly),
                        dueCount = dueWeekly,
                        totalCount = totalWeekly,
                        accentColor = getStageColor(Stage.WEEKLY, colors),
                        icon = getStageIcon(Stage.WEEKLY),
                        isSelected = (selectedType == ReviewType.WEEKLY),
                        modifier = Modifier.weight(1f),
                        onClick = { onSelectTypeAndPractice(ReviewType.WEEKLY, selectedPracticeFilter) }
                    )
                    LeitnerSelectableStageBox(
                        title = stringResource(R.string.stage_monthly),
                        dueCount = dueMonthly,
                        totalCount = totalMonthly,
                        accentColor = getStageColor(Stage.MONTHLY, colors),
                        icon = getStageIcon(Stage.MONTHLY),
                        isSelected = (selectedType == ReviewType.MONTHLY),
                        modifier = Modifier.weight(1f),
                        onClick = { onSelectTypeAndPractice(ReviewType.MONTHLY, selectedPracticeFilter) }
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    CompactHorizontalSourceBox(
                        title = stringResource(R.string.review_setup_mode_random),
                        dueCount = dueRandom,
                        totalCount = totalRandom,
                        accentColor = getReviewTypeColor(ReviewType.RANDOM, colors),
                        icon = getReviewTypeIcon(ReviewType.RANDOM),
                        isSelected = (selectedType == ReviewType.RANDOM),
                        modifier = Modifier.weight(1f),
                        onClick = { onSelectTypeAndPractice(ReviewType.RANDOM, selectedPracticeFilter) }
                    )
                    CompactHorizontalSourceBox(
                        title = stringResource(R.string.stage_learned),
                        dueCount = dueLearned,
                        totalCount = totalLearned,
                        accentColor = getReviewTypeColor(ReviewType.LEARNED, colors),
                        icon = getReviewTypeIcon(ReviewType.LEARNED),
                        isSelected = (selectedType == ReviewType.LEARNED),
                        modifier = Modifier.weight(1f),
                        onClick = { onSelectTypeAndPractice(ReviewType.LEARNED, selectedPracticeFilter) }
                    )
                }
            } else {
                val smartReviewType = if (defaultAlgorithm == SpacedRepetitionAlgorithm.FSRS) {
                    ReviewType.FSRS
                } else {
                    ReviewType.SM2
                }
                val unpracticedCount = stats?.unpracticedCount ?: 0
                val practicedTotalCount = (totalRandom - unpracticedCount).coerceAtLeast(0)
                val practicedDueCount = (stats?.duePracticedCount ?: (dueAlgorithm - unpracticedCount)).coerceAtLeast(0)

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    LeitnerSelectableStageBox(
                        title = stringResource(R.string.home_total_words),
                        dueCount = dueAlgorithm,
                        totalCount = totalRandom,
                        accentColor = getVocabStatColor(VocabStatType.TOTAL, colors),
                        icon = getVocabStatIcon(VocabStatType.TOTAL),
                        isSelected = (selectedPracticeFilter == SmartPracticeFilter.ALL),
                        modifier = Modifier.weight(1f),
                        onClick = { onSelectTypeAndPractice(smartReviewType, SmartPracticeFilter.ALL) }
                    )
                    LeitnerSelectableStageBox(
                        title = stringResource(R.string.home_practiced_words),
                        dueCount = practicedDueCount,
                        totalCount = practicedTotalCount,
                        accentColor = getVocabStatColor(VocabStatType.PRACTICED, colors),
                        icon = getVocabStatIcon(VocabStatType.PRACTICED),
                        isSelected = (selectedPracticeFilter == SmartPracticeFilter.PRACTICED),
                        modifier = Modifier.weight(1f),
                        onClick = { onSelectTypeAndPractice(smartReviewType, SmartPracticeFilter.PRACTICED) }
                    )
                    LeitnerSelectableStageBox(
                        title = stringResource(R.string.review_setup_filter_unpracticed),
                        dueCount = unpracticedCount,
                        totalCount = unpracticedCount,
                        accentColor = getVocabStatColor(VocabStatType.UNPRACTICED, colors),
                        icon = getVocabStatIcon(VocabStatType.UNPRACTICED),
                        isSelected = (selectedPracticeFilter == SmartPracticeFilter.UNPRACTICED),
                        modifier = Modifier.weight(1f),
                        onClick = { onSelectTypeAndPractice(smartReviewType, SmartPracticeFilter.UNPRACTICED) }
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                ExposedMultiCategoryDropdown(
                    categories = categories,
                    selectedCategoryIds = selectedCategoryIds,
                    onSelectionChanged = onCategorySelectionChanged,
                    onAddNewCategory = onAddNewCategory?.let { callback ->
                        { newName -> callback(newName) { newId -> onCategorySelectionChanged(selectedCategoryIds + newId) } }
                    },
                    label = stringResource(R.string.review_setup_category_label),
                    modifier = Modifier.weight(1f)
                )
                ExposedEntryTypeDropdown(
                    selectedEntryType = selectedEntryType,
                    onSelectEntryType = onSelectEntryType,
                    label = stringResource(R.string.review_setup_entry_type_label),
                    modifier = Modifier.weight(1f)
                )
            }

            val selectedCategoryObjects = categories.filter { it.id in selectedCategoryIds }
            if (selectedCategoryObjects.size > 1) {
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    selectedCategoryObjects.forEach { cat ->
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(colors.primary.copy(alpha = 0.12f))
                                .border(0.8.dp, colors.primary.copy(alpha = 0.45f), RoundedCornerShape(8.dp))
                                .clickable { onCategorySelectionChanged(selectedCategoryIds - cat.id) }
                                .padding(horizontal = 8.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Icon(
                                imageVector = getCategoryIcon(cat.name),
                                contentDescription = null,
                                tint = colors.primary,
                                modifier = Modifier.size(13.dp)
                            )
                            Text(
                                text = cat.name,
                                color = colors.primary,
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1
                            )
                            Icon(
                                imageVector = YadinIcons.clear,
                                contentDescription = stringResource(R.string.category_clear_selection),
                                tint = colors.primary,
                                modifier = Modifier.size(12.dp)
                            )
                        }
                    }
                }
            }

            YadinSectionHeader(
                title = stringResource(R.string.focus_pool_review_section_title),
                icon = YadinIcons.starFilled,
                iconTint = colors.warning
            )

            YadinSelectableChip(
                text = stringResource(R.string.focus_pool_only_toggle, focusedCount.formatDigits()),
                icon = if (onlyFocused) YadinIcons.starFilled else YadinIcons.starOutline,
                isSelected = onlyFocused,
                accentColor = colors.warning,
                preserveAccentWhenUnselected = true,
                highContrastSelection = true,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("review_setup_focus_only_chip"),
                onClick = onToggleOnlyFocused
            )

            if (onlyFocused) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    YadinSelectableChip(
                        text = stringResource(R.string.focus_pool_mode_due),
                        icon = YadinIcons.dueSchedule,
                        isSelected = !freePracticeFocus,
                        accentColor = colors.primary,
                        preserveAccentWhenUnselected = true,
                        highContrastSelection = true,
                        fontSize = 11.sp,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("review_setup_focus_due_chip"),
                        onClick = { onSelectFreePracticeFocus(false) }
                    )
                    YadinSelectableChip(
                        text = stringResource(R.string.focus_pool_mode_free),
                        icon = YadinIcons.brandSparkle,
                        isSelected = freePracticeFocus,
                        accentColor = colors.warning,
                        preserveAccentWhenUnselected = true,
                        highContrastSelection = true,
                        fontSize = 11.sp,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("review_setup_focus_free_chip"),
                        onClick = { onSelectFreePracticeFocus(true) }
                    )
                }
                if (freePracticeFocus) {
                    Text(
                        text = stringResource(R.string.focus_pool_mode_free_hint),
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.onSurfaceVariant,
                        fontSize = 11.sp
                    )
                }
            }
        }
    }
}

@Composable
internal fun ReviewDifficultyAndLimitCard(
    selectedMode: ReviewMode,
    selectedDifficulties: Set<VocabularyDifficulty>,
    difficultyCounts: Map<VocabularyDifficulty, Int>,
    selectedQuizLevel: QuizLevel,
    selectedMaxCards: Int,
    onUpdateDifficulties: (Set<VocabularyDifficulty>) -> Unit,
    onSelectQuizLevel: (QuizLevel) -> Unit,
    onSelectMaxCards: (Int) -> Unit
) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.review_setup_diff_filter),
                icon = getDifficultyIcon(VocabularyDifficulty.MEDIUM),
                iconTint = colors.warning
            )

            val diffItems = listOf(
                DiffItem(
                    VocabularyDifficulty.EASY,
                    stringResource(R.string.difficulty_easy),
                    getDifficultyColor(VocabularyDifficulty.EASY, colors),
                    getDifficultyIcon(VocabularyDifficulty.EASY)
                ),
                DiffItem(
                    VocabularyDifficulty.MEDIUM,
                    stringResource(R.string.difficulty_medium),
                    getDifficultyColor(VocabularyDifficulty.MEDIUM, colors),
                    getDifficultyIcon(VocabularyDifficulty.MEDIUM)
                ),
                DiffItem(
                    VocabularyDifficulty.HARD,
                    stringResource(R.string.difficulty_hard),
                    getDifficultyColor(VocabularyDifficulty.HARD, colors),
                    getDifficultyIcon(VocabularyDifficulty.HARD)
                ),
                DiffItem(
                    VocabularyDifficulty.VERY_HARD,
                    stringResource(R.string.difficulty_very_hard),
                    getDifficultyColor(VocabularyDifficulty.VERY_HARD, colors),
                    getDifficultyIcon(VocabularyDifficulty.VERY_HARD)
                )
            )

            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                diffItems.forEach { item ->
                    val count = difficultyCounts[item.diff] ?: 0
                    val isSelected = item.diff in selectedDifficulties
                    CompactDiffBadge(
                        label = item.label,
                        count = count,
                        icon = item.icon,
                        isSelected = isSelected,
                        color = item.color,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            onUpdateDifficulties(
                                if (isSelected) {
                                    val remaining = selectedDifficulties - item.diff
                                    if (remaining.isEmpty()) VocabularyDifficulty.entries.toSet() else remaining
                                } else {
                                    selectedDifficulties + item.diff
                                }
                            )
                        }
                    )
                }
            }

            if (selectedMode == ReviewMode.QUIZ) {
                YadinSectionHeader(
                    title = stringResource(R.string.review_setup_quiz_level),
                    icon = getQuizLevelIcon(selectedQuizLevel),
                    iconTint = getQuizLevelColor(selectedQuizLevel, colors)
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    QuizLevel.entries.forEach { lvl ->
                        YadinSelectableChip(
                            text = stringResource(lvl.toStringRes()),
                            icon = getQuizLevelIcon(lvl),
                            isSelected = (selectedQuizLevel == lvl),
                            accentColor = getQuizLevelColor(lvl, colors),
                            preserveAccentWhenUnselected = true,
                            highContrastSelection = true,
                            verticalLayout = true,
                            fontSize = 11.sp,
                            modifier = Modifier.weight(1f),
                            onClick = { onSelectQuizLevel(lvl) }
                        )
                    }
                }
            }

            YadinSectionHeader(
                title = stringResource(R.string.review_setup_count),
                icon = YadinIcons.sessionCardCount,
                iconTint = colors.primary
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf(10, 20, 30, 50, 100).forEach { limit ->
                    YadinSelectableChip(
                        text = limit.formatDigits(),
                        icon = null,
                        isSelected = (selectedMaxCards == limit),
                        accentColor = colors.primary,
                        preserveAccentWhenUnselected = true,
                        highContrastSelection = true,
                        fontSize = 12.sp,
                        modifier = Modifier.weight(1f),
                        onClick = { onSelectMaxCards(limit) }
                    )
                }
            }
        }
    }
}

@Composable
internal fun ReviewSetupBottomBar(
    errorMessage: String?,
    onDismissError: () -> Unit,
    showCatalogPreparing: Boolean,
    isQuotaExhausted: Boolean,
    isStageLocked: Boolean,
    isFilterExcludedAll: Boolean,
    isGenuinelyEmpty: Boolean,
    isReady: Boolean,
    isStartingSession: Boolean,
    setupOverallDueCount: Int,
    subscriptionUiState: SubscriptionUiState?,
    buttonText: String,
    onStartClick: () -> Unit
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current

    if (!errorMessage.isNullOrBlank()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 6.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(colors.error.copy(alpha = 0.12f))
                .padding(10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = errorMessage,
                style = MaterialTheme.typography.bodySmall,
                color = colors.error,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f)
            )
            IconButton(onClick = onDismissError) {
                Icon(
                    imageVector = YadinIcons.close,
                    contentDescription = stringResource(R.string.action_close),
                    tint = colors.error,
                    modifier = Modifier.size(18.dp)
                )
            }
        }
    } else if (showCatalogPreparing) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 6.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(colors.warning.copy(alpha = 0.12f))
                .padding(10.dp)
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = stringResource(R.string.stats_catalog_preparing_title),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.warning,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = stringResource(R.string.stats_catalog_preparing_desc),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.onSurfaceVariant,
                    fontSize = 11.sp
                )
            }
        }
    } else if (isQuotaExhausted) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 6.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(colors.error.copy(alpha = 0.12f))
                .padding(10.dp)
        ) {
            Text(
                text = stringResource(
                    R.string.sub_banner_quota_finished,
                    subscriptionUiState!!.dailyQuotaUsed.toString().formatDigits(),
                    subscriptionUiState.dailyQuotaLimit.toString().formatDigits()
                ),
                style = MaterialTheme.typography.bodySmall,
                color = colors.error,
                fontWeight = FontWeight.SemiBold
            )
        }
    } else if (isStageLocked) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 6.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(colors.warning.copy(alpha = 0.12f))
                .padding(10.dp)
        ) {
            Text(
                text = stringResource(
                    R.string.sub_stop_stage_desc,
                    (subscriptionUiState?.maxFreeStage ?: 3).toString().formatDigits()
                ),
                style = MaterialTheme.typography.bodySmall,
                color = colors.warning,
                fontWeight = FontWeight.SemiBold
            )
        }
    } else if (isFilterExcludedAll) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 6.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(colors.warning.copy(alpha = 0.12f))
                .padding(10.dp)
        ) {
            Text(
                text = stringResource(
                    R.string.review_setup_filter_excluded_desc,
                    setupOverallDueCount.formatDigits()
                ),
                style = MaterialTheme.typography.bodySmall,
                color = colors.warning,
                fontWeight = FontWeight.SemiBold
            )
        }
    } else if (isGenuinelyEmpty) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 6.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(colors.surfaceVariant.copy(alpha = 0.45f))
                .padding(10.dp)
        ) {
            Text(
                text = stringResource(R.string.review_setup_queue_empty_desc),
                style = MaterialTheme.typography.bodySmall,
                color = colors.onSurfaceVariant
            )
        }
    }

    Button(
        onClick = onStartClick,
        enabled = isReady && !isStartingSession,
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 8.dp)
            .height(48.dp)
            .testTag("start_review_button"),
        shape = RoundedCornerShape(dimensions.cornerMedium),
        colors = ButtonDefaults.buttonColors(
            containerColor = colors.primary,
            contentColor = colors.onPrimary,
            disabledContainerColor = if (isStartingSession) colors.primary.copy(alpha = 0.72f) else colors.surfaceVariant,
            disabledContentColor = if (isStartingSession) colors.onPrimary else colors.onSurfaceVariant
        )
    ) {
        if (isStartingSession) {
            CircularProgressIndicator(
                modifier = Modifier.size(18.dp),
                strokeWidth = 2.dp,
                color = colors.onPrimary
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = stringResource(R.string.review_setup_starting),
                fontWeight = FontWeight.Bold,
                fontSize = 14.sp
            )
        } else {
            Icon(
                imageVector = if (isReady) YadinIcons.play else YadinIcons.filter,
                contentDescription = null,
                modifier = Modifier.size(20.dp)
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = buttonText,
                fontWeight = FontWeight.Bold,
                fontSize = 14.sp
            )
        }
    }
}
