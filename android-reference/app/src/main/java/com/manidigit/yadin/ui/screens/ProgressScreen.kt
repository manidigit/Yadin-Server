package com.manidigit.yadin.ui.screens

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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
import com.manidigit.yadin.domain.model.TieredGroupState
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

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(dimensions.screenPadding),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            val dirText = when (activeDirection) {
                CardDirection.NORMAL -> stringResource(R.string.settings_lang_normal)
                CardDirection.REVERSE -> stringResource(R.string.settings_lang_reverse)
            }
            YadinScreenHeader(
                title = stringResource(R.string.progress_title),
                subtitle = "${stringResource(R.string.progress_subtitle)} ($dirText)",
                onBack = onBack
            )
        }

        item { AccountWideStatsCard(statistics = statistics) }

        item {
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

        if (retentionMetrics != null) {
            item { RetentionGaugeCard(metrics = retentionMetrics) }
        } else {
            item {
                DeepRetentionFallbackCard(
                    isCatalogReady = isCatalogReady,
                    hasDirectionHistory = hasDirectionHistory,
                    totalCorrectCount = totalCorrectCount,
                    totalReviewed = totalReviewed,
                    totalAccuracy = totalAccuracy
                )
            }
        }

        item { DailyReviewChart(dailyStats = dailyStats) }

        if (upcomingForecast.isNotEmpty()) {
            item { UpcomingForecastCard(forecastItems = upcomingForecast) }
        }

        item { LeitnerStagesProgressCard(statistics = statistics) }

        item { DifficultyProfileProgressCard(statistics = statistics) }

        if (studyHourBuckets.isNotEmpty()) {
            item { StudyHabitsCard(buckets = studyHourBuckets) }
        }

        if (categoryMastery.isNotEmpty()) {
            item { CategoryMasteryCard(categoryItems = categoryMastery) }
        }

        item {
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

        item {
            TieredAchievementsSummaryCard(
                unlockedCount = unlockedCount,
                totalAchievements = totalAchievements,
                unlockedPercent = unlockedPercent
            )
        }

        items(
            items = tieredGroups,
            key = { it.category.name }
        ) { group: TieredGroupState ->
            TieredAchievementCard(group = group)
        }

        item {
            Button(
                onClick = {
                    onRefresh()
                    Toast.makeText(context, context.getString(R.string.progress_stats_refreshed_toast), Toast.LENGTH_SHORT).show()
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = colors.primary,
                    contentColor = colors.onPrimary
                )
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = YadinIcons.refresh,
                        contentDescription = null,
                        modifier = Modifier.size(20.dp)
                    )
                    Text(
                        text = stringResource(R.string.progress_btn_refresh),
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp
                    )
                }
            }
        }

        item {
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}
