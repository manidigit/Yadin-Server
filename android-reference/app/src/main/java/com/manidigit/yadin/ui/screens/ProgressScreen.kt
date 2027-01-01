package com.manidigit.yadin.ui.screens

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.manidigit.yadin.R
import com.manidigit.yadin.data.local.dao.DayCountRaw
import com.manidigit.yadin.domain.algorithm.AchievementTierEvaluator
import com.manidigit.yadin.domain.model.AchievementId
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.CategoryMasteryItem
import com.manidigit.yadin.domain.model.RetentionMetrics
import com.manidigit.yadin.domain.model.ReviewForecastItem
import com.manidigit.yadin.domain.model.StatisticsSummary
import com.manidigit.yadin.domain.model.StudyHourBucket
import com.manidigit.yadin.domain.time.ClockAndDayMath
import com.manidigit.yadin.ui.components.CategoryMasteryCard
import com.manidigit.yadin.ui.components.DailyReviewChart
import com.manidigit.yadin.ui.components.RetentionGaugeCard
import com.manidigit.yadin.ui.components.StudyHabitsCard
import com.manidigit.yadin.ui.components.UpcomingForecastCard
import com.manidigit.yadin.ui.components.YadinScreenHeader
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons

@Composable
fun ProgressScreen(
    progressPercent: Double,
    statistics: StatisticsSummary,
    dailyStats: List<DayCountRaw>,
    practicedCount: Int,
    activeDirection: CardDirection,
    achievements: List<com.manidigit.yadin.data.local.entity.AchievementEntity> = emptyList(),
    totalCorrectCount: Int = 0,
    retentionMetrics: RetentionMetrics? = null,
    upcomingForecast: List<ReviewForecastItem> = emptyList(),
    studyHourBuckets: List<StudyHourBucket> = emptyList(),
    categoryMastery: List<CategoryMasteryItem> = emptyList(),
    directionDailyStats: List<DayCountRaw> = dailyStats,
    onRefresh: () -> Unit = {},
    onBack: () -> Unit
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current
    val context = LocalContext.current

    var selectedTabName by rememberSaveable { mutableStateOf(ProgressTab.SUMMARY.name) }
    val selectedTab = runCatching { ProgressTab.valueOf(selectedTabName) }.getOrDefault(ProgressTab.SUMMARY)

    var selectedScopeName by rememberSaveable { mutableStateOf(ProgressScope.ACCOUNT.name) }
    val selectedScope = runCatching { ProgressScope.valueOf(selectedScopeName) }.getOrDefault(ProgressScope.ACCOUNT)

    var selectedAchievementCategoryName by rememberSaveable { mutableStateOf<String?>(null) }

    val isCatalogReady = !statistics.isLoaded || statistics.isCatalogReadyForDirection
    val hasDirectionHistory = statistics.hasDirectionHistory && statistics.totalReviewsCount > 0
    val totalReviewed = statistics.totalReviewsCount
    val totalAccuracy = if (hasDirectionHistory && totalReviewed > 0) {
        ((totalCorrectCount.toFloat() / totalReviewed) * 100).toInt().coerceIn(0, 100)
    } else 0

    val today = ClockAndDayMath.todayDayString()
    val statMap = directionDailyStats.associateBy { it.reviewedDay }

    val todayStat = statMap[today]
    val todayCorrect = todayStat?.correctCount ?: 0
    val todayTotal = todayStat?.totalCount ?: 0
    val todayPercent = if (todayTotal > 0) ((todayCorrect.toFloat() / todayTotal) * 100).toInt().coerceIn(0, 100) else 0

    val weekDays = (0..6).map { ClockAndDayMath.addDays(today, -it) }
    val weekCorrect = weekDays.sumOf { statMap[it]?.correctCount ?: 0 }
    val weekTotal = weekDays.sumOf { statMap[it]?.totalCount ?: 0 }
    val weekPercent = if (weekTotal > 0) ((weekCorrect.toFloat() / weekTotal) * 100).toInt().coerceIn(0, 100) else 0

    val monthDays = (0..29).map { ClockAndDayMath.addDays(today, -it) }
    val monthCorrect = monthDays.sumOf { statMap[it]?.correctCount ?: 0 }
    val monthTotal = monthDays.sumOf { statMap[it]?.totalCount ?: 0 }
    val monthPercent = if (monthTotal > 0) ((monthCorrect.toFloat() / monthTotal) * 100).toInt().coerceIn(0, 100) else 0

    val totalAchievements = AchievementId.values().size
    val unlockedCount = AchievementId.values().count { ach ->
        achievements.any { it.id == ach.name && it.unlockedAt != null }
    }
    val unlockedPercent = if (totalAchievements > 0) ((unlockedCount.toFloat() / totalAchievements) * 100).toInt() else 0

    val tieredGroups = remember(achievements) {
        AchievementTierEvaluator.getTieredGroups(achievements)
    }
    val achievementRows = remember(tieredGroups) { tieredGroups.chunked(2) }
    val selectedAchievementGroup = tieredGroups.firstOrNull { it.category.name == selectedAchievementCategoryName }

    val dirText = when (activeDirection) {
        CardDirection.NORMAL -> stringResource(R.string.settings_lang_normal)
        CardDirection.REVERSE -> stringResource(R.string.settings_lang_reverse)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(horizontal = dimensions.screenPadding)
    ) {
        Spacer(modifier = Modifier.height(8.dp))

        YadinScreenHeader(
            title = stringResource(R.string.progress_title),
            subtitle = "${stringResource(R.string.progress_subtitle)} ($dirText)",
            onBack = onBack,
            trailingContent = {
                IconButton(
                    onClick = {
                        onRefresh()
                        Toast.makeText(
                            context,
                            context.getString(R.string.progress_stats_refreshed_toast),
                            Toast.LENGTH_SHORT
                        ).show()
                    },
                    modifier = Modifier.testTag("progress_refresh_btn")
                ) {
                    Icon(
                        imageVector = YadinIcons.refresh,
                        contentDescription = stringResource(R.string.progress_btn_refresh),
                        tint = colors.primary,
                        modifier = Modifier.size(22.dp)
                    )
                }
            }
        )

        Spacer(modifier = Modifier.height(10.dp))

        ProgressSegmentedTabs(
            selectedTab = selectedTab,
            onSelectTab = { selectedTabName = it.name }
        )

        Spacer(modifier = Modifier.height(10.dp))

        LazyColumn(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            contentPadding = PaddingValues(bottom = 20.dp)
        ) {
            when (selectedTab) {
                ProgressTab.SUMMARY -> {
                    item(key = "scope_toggle") {
                        ProgressScopeToggle(
                            selectedScope = selectedScope,
                            onSelectScope = { selectedScopeName = it.name }
                        )
                    }

                    if (selectedScope == ProgressScope.ACCOUNT) {
                        item(key = "account_stats") {
                            AccountWideStatsCard(statistics = statistics)
                        }
                    } else {
                        item(key = "direction_stats") {
                            ActiveDirectionStatsCard(
                                activeDirection = activeDirection,
                                statistics = statistics,
                                isCatalogReady = isCatalogReady,
                                hasDirectionHistory = hasDirectionHistory,
                                totalAccuracy = totalAccuracy,
                                practicedCount = practicedCount,
                                totalReviewed = totalReviewed
                            )
                        }
                    }

                    if (upcomingForecast.isNotEmpty()) {
                        item(key = "upcoming_forecast") {
                            UpcomingForecastCard(forecastItems = upcomingForecast)
                        }
                    }

                    if (retentionMetrics != null) {
                        item(key = "retention_gauge") {
                            RetentionGaugeCard(metrics = retentionMetrics)
                        }
                    } else {
                        item(key = "retention_fallback") {
                            DeepRetentionFallbackCard(
                                isCatalogReady = isCatalogReady,
                                hasDirectionHistory = hasDirectionHistory,
                                totalCorrectCount = totalCorrectCount,
                                totalReviewed = totalReviewed,
                                totalAccuracy = totalAccuracy
                            )
                        }
                    }
                }

                ProgressTab.ACTIVITY -> {
                    item(key = "daily_chart") {
                        DailyReviewChart(dailyStats = dailyStats)
                    }

                    item(key = "review_accuracy") {
                        ReviewAccuracyCard(
                            todayCorrect = todayCorrect,
                            todayTotal = todayTotal,
                            todayPercent = todayPercent,
                            weekCorrect = weekCorrect,
                            weekTotal = weekTotal,
                            weekPercent = weekPercent,
                            monthCorrect = monthCorrect,
                            monthTotal = monthTotal,
                            monthPercent = monthPercent,
                            allTimeCorrect = totalCorrectCount,
                            allTimeTotal = totalReviewed,
                            allTimePercent = totalAccuracy
                        )
                    }

                    if (studyHourBuckets.isNotEmpty()) {
                        item(key = "study_habits") {
                            StudyHabitsCard(buckets = studyHourBuckets)
                        }
                    }
                }

                ProgressTab.MASTERY -> {
                    item(key = "leitner_stages") {
                        LeitnerStagesProgressCard(statistics = statistics)
                    }

                    item(key = "difficulty_profile") {
                        DifficultyProfileProgressCard(statistics = statistics)
                    }

                    if (categoryMastery.isNotEmpty()) {
                        item(key = "category_mastery") {
                            CategoryMasteryCard(
                                categoryItems = categoryMastery,
                                initialVisibleCount = 4
                            )
                        }
                    }
                }

                ProgressTab.ACHIEVEMENTS -> {
                    item(key = "achievements_summary") {
                        TieredAchievementsSummaryCard(
                            unlockedCount = unlockedCount,
                            totalAchievements = totalAchievements,
                            unlockedPercent = unlockedPercent
                        )
                    }

                    items(
                        items = achievementRows,
                        key = { row -> row.joinToString("_") { it.category.name } }
                    ) { rowGroups ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            rowGroups.forEach { group ->
                                TieredAchievementGridTile(
                                    group = group,
                                    onClick = { selectedAchievementCategoryName = group.category.name },
                                    modifier = Modifier.weight(1f)
                                )
                            }
                            if (rowGroups.size == 1) {
                                Spacer(modifier = Modifier.weight(1f))
                            }
                        }
                    }
                }
            }
        }
    }

    if (selectedAchievementGroup != null) {
        TieredAchievementDetailDialog(
            group = selectedAchievementGroup,
            onDismiss = { selectedAchievementCategoryName = null }
        )
    }
}

