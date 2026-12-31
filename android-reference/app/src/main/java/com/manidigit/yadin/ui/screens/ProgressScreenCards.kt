package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.model.AchievementTier
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.StatisticsSummary
import com.manidigit.yadin.domain.model.TieredGroupState
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.ui.components.VocabStatType
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.components.YadinSectionHeader
import com.manidigit.yadin.ui.components.YadinStatTile
import com.manidigit.yadin.ui.components.getDifficultyColor
import com.manidigit.yadin.ui.components.getDifficultyIcon
import com.manidigit.yadin.ui.components.getReviewModeIcon
import com.manidigit.yadin.ui.components.getReviewTypeIcon
import com.manidigit.yadin.ui.components.getStageColor
import com.manidigit.yadin.ui.components.getStageIcon
import com.manidigit.yadin.ui.components.getVocabStatColor
import com.manidigit.yadin.ui.components.getVocabStatIcon
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

@Composable
internal fun AccountWideStatsCard(statistics: StatisticsSummary) {
    val colors = LocalYadinColors.current
    val streakLoading = !statistics.isLoaded
    val reviewedTodayAccount = statistics.accountReviewedTodayCount > 0
    val streakTint = if (reviewedTodayAccount && !streakLoading) colors.warning else colors.onSurfaceVariant
    val streakValueText = if (streakLoading) {
        stringResource(R.string.stats_streak_loading)
    } else {
        stringResource(R.string.progress_streak_days_fmt, statistics.currentStreakDays.formatDigits())
    }
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.stats_section_account_title),
                subtitle = stringResource(R.string.stats_section_account_subtitle),
                icon = YadinIcons.streakFire,
                iconTint = streakTint,
                trailingContent = {
                    Text(
                        text = streakValueText,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.ExtraBold,
                        color = streakTint
                    )
                }
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                YadinStatTile(
                    title = stringResource(R.string.stats_label_best_streak),
                    value = if (streakLoading) stringResource(R.string.stats_streak_loading) else statistics.bestStreakDays.formatDigits(),
                    icon = YadinIcons.streakFire,
                    accentColor = colors.warning,
                    modifier = Modifier.weight(1f)
                )
                YadinStatTile(
                    title = stringResource(R.string.stats_label_active_days),
                    value = if (streakLoading) stringResource(R.string.stats_streak_loading) else statistics.activeDaysCount.formatDigits(),
                    icon = getStageIcon(Stage.MONTHLY),
                    accentColor = colors.primary,
                    modifier = Modifier.weight(1f)
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                YadinStatTile(
                    title = stringResource(R.string.stats_label_today_attempts),
                    value = if (streakLoading) stringResource(R.string.stats_streak_loading) else statistics.accountReviewedTodayCount.formatDigits(),
                    icon = getStageIcon(Stage.DAILY),
                    accentColor = colors.success,
                    modifier = Modifier.weight(1f)
                )
                YadinStatTile(
                    title = stringResource(R.string.stats_label_total_attempts),
                    value = if (streakLoading) stringResource(R.string.stats_streak_loading) else statistics.accountTotalReviewsCount.formatDigits(),
                    icon = getVocabStatIcon(VocabStatType.PRACTICED),
                    accentColor = colors.accentPurple,
                    modifier = Modifier.weight(1f)
                )
            }
        }
    }
}

@Composable
internal fun ActiveDirectionStatsCard(
    activeDirection: CardDirection,
    statistics: StatisticsSummary,
    isCatalogReady: Boolean,
    hasDirectionHistory: Boolean,
    totalAccuracy: Int,
    practicedCount: Int,
    totalReviewed: Int
) {
    val colors = LocalYadinColors.current
    val dirText = when (activeDirection) {
        CardDirection.NORMAL -> stringResource(R.string.settings_lang_normal)
        CardDirection.REVERSE -> stringResource(R.string.settings_lang_reverse)
    }
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.stats_section_direction_title),
                subtitle = if (isCatalogReady) {
                    "$dirText • ${stringResource(R.string.stats_learned_ratio_fmt, statistics.learnedStageCount.formatDigits(), statistics.totalWords.formatDigits())}"
                } else {
                    "$dirText • ${stringResource(R.string.stats_catalog_preparing_title)}"
                },
                icon = YadinIcons.languageDirection,
                iconTint = colors.primary
            )

            if (!isCatalogReady) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(colors.warning.copy(alpha = 0.12f))
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = stringResource(R.string.stats_catalog_preparing_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.warning,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }

            val accuracyDisplay = when {
                !isCatalogReady -> stringResource(R.string.stats_catalog_empty)
                !hasDirectionHistory -> stringResource(R.string.stats_no_history)
                else -> "${totalAccuracy.formatDigits()}%"
            }
            val learnedDisplay = if (!isCatalogReady) {
                "—"
            } else {
                "${statistics.learnedStageCount.formatDigits()} / ${statistics.totalWords.formatDigits()}"
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                YadinStatTile(
                    title = stringResource(R.string.progress_total_accuracy),
                    value = accuracyDisplay,
                    icon = getReviewModeIcon(ReviewMode.QUIZ),
                    accentColor = colors.success,
                    modifier = Modifier.weight(1f)
                )
                YadinStatTile(
                    title = stringResource(R.string.progress_mastered_words),
                    value = learnedDisplay,
                    icon = getVocabStatIcon(VocabStatType.MASTERED),
                    accentColor = getVocabStatColor(VocabStatType.MASTERED, colors),
                    modifier = Modifier.weight(1f)
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                YadinStatTile(
                    title = stringResource(R.string.stats_label_practiced_words),
                    value = if (!isCatalogReady) "—" else practicedCount.formatDigits(),
                    icon = getVocabStatIcon(VocabStatType.PRACTICED),
                    accentColor = getVocabStatColor(VocabStatType.PRACTICED, colors),
                    modifier = Modifier.weight(1f)
                )
                YadinStatTile(
                    title = stringResource(R.string.stats_label_direction_attempts),
                    value = if (!isCatalogReady) "—" else totalReviewed.formatDigits(),
                    icon = getReviewTypeIcon(ReviewType.RANDOM),
                    accentColor = colors.secondary,
                    modifier = Modifier.weight(1f)
                )
            }
        }
    }
}

@Composable
internal fun DeepRetentionFallbackCard(
    isCatalogReady: Boolean,
    hasDirectionHistory: Boolean,
    totalCorrectCount: Int,
    totalReviewed: Int,
    totalAccuracy: Int
) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.progress_deep_retention),
                subtitle = when {
                    !isCatalogReady -> stringResource(R.string.stats_catalog_empty)
                    !hasDirectionHistory -> stringResource(R.string.stats_no_history)
                    else -> stringResource(
                        R.string.progress_retention_ratio,
                        totalCorrectCount.formatDigits(),
                        totalReviewed.formatDigits()
                    )
                },
                icon = getStageIcon(Stage.LEARNED),
                iconTint = colors.success,
                trailingContent = {
                    Text(
                        text = if (hasDirectionHistory) "${totalAccuracy.formatDigits()}%" else stringResource(R.string.stats_no_history),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Black,
                        color = if (hasDirectionHistory) colors.success else colors.onSurfaceVariant
                    )
                }
            )

            LinearProgressIndicator(
                progress = { if (hasDirectionHistory) (totalAccuracy / 100f).coerceIn(0f, 1f) else 0f },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(8.dp)
                    .clip(RoundedCornerShape(4.dp)),
                color = colors.success,
                trackColor = colors.success.copy(alpha = 0.18f)
            )
        }
    }
}

@Composable
internal fun LeitnerStagesProgressCard(statistics: StatisticsSummary) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.progress_leitner_stages),
                icon = getStageIcon(Stage.DAILY),
                iconTint = colors.primary
            )

            val total = statistics.totalWords.coerceAtLeast(1)

            ProgressRow(
                title = stringResource(R.string.stage_daily),
                count = statistics.dailyStageCount,
                total = total,
                color = getStageColor(Stage.DAILY, colors),
                icon = getStageIcon(Stage.DAILY)
            )
            ProgressRow(
                title = stringResource(R.string.stage_weekly),
                count = statistics.weeklyStageCount,
                total = total,
                color = getStageColor(Stage.WEEKLY, colors),
                icon = getStageIcon(Stage.WEEKLY)
            )
            ProgressRow(
                title = stringResource(R.string.stage_monthly),
                count = statistics.monthlyStageCount,
                total = total,
                color = getStageColor(Stage.MONTHLY, colors),
                icon = getStageIcon(Stage.MONTHLY)
            )
            ProgressRow(
                title = stringResource(R.string.stage_learned),
                count = statistics.learnedStageCount,
                total = total,
                color = getStageColor(Stage.LEARNED, colors),
                icon = getStageIcon(Stage.LEARNED)
            )
        }
    }
}

@Composable
internal fun DifficultyProfileProgressCard(statistics: StatisticsSummary) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.progress_difficulty_profile),
                icon = getDifficultyIcon(VocabularyDifficulty.MEDIUM),
                iconTint = colors.warning
            )

            val diffTotal = (statistics.easyCount + statistics.mediumCount + statistics.hardCount + statistics.veryHardCount).coerceAtLeast(1)

            ProgressRow(
                title = stringResource(R.string.diff_easy),
                count = statistics.easyCount,
                total = diffTotal,
                color = getDifficultyColor(VocabularyDifficulty.EASY, colors),
                icon = getDifficultyIcon(VocabularyDifficulty.EASY)
            )
            ProgressRow(
                title = stringResource(R.string.diff_medium),
                count = statistics.mediumCount,
                total = diffTotal,
                color = getDifficultyColor(VocabularyDifficulty.MEDIUM, colors),
                icon = getDifficultyIcon(VocabularyDifficulty.MEDIUM)
            )
            ProgressRow(
                title = stringResource(R.string.diff_hard),
                count = statistics.hardCount,
                total = diffTotal,
                color = getDifficultyColor(VocabularyDifficulty.HARD, colors),
                icon = getDifficultyIcon(VocabularyDifficulty.HARD)
            )
            ProgressRow(
                title = stringResource(R.string.diff_very_hard),
                count = statistics.veryHardCount,
                total = diffTotal,
                color = getDifficultyColor(VocabularyDifficulty.VERY_HARD, colors),
                icon = getDifficultyIcon(VocabularyDifficulty.VERY_HARD)
            )
        }
    }
}

@Composable
internal fun ReviewAccuracyCard(
    todayCorrect: Int,
    todayTotal: Int,
    todayPercent: Int,
    weekCorrect: Int,
    weekTotal: Int,
    weekPercent: Int,
    monthCorrect: Int,
    monthTotal: Int,
    monthPercent: Int,
    allTimeCorrect: Int,
    allTimeTotal: Int,
    allTimePercent: Int
) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.progress_review_accuracy_title),
                icon = getReviewModeIcon(ReviewMode.QUIZ),
                iconTint = colors.success
            )
            AccuracyRow(
                label = stringResource(R.string.progress_acc_today),
                correct = todayCorrect,
                total = todayTotal,
                percentage = todayPercent,
                color = getStageColor(Stage.DAILY, colors)
            )
            AccuracyRow(
                label = stringResource(R.string.progress_acc_week),
                correct = weekCorrect,
                total = weekTotal,
                percentage = weekPercent,
                color = getStageColor(Stage.WEEKLY, colors)
            )
            AccuracyRow(
                label = stringResource(R.string.progress_acc_month),
                correct = monthCorrect,
                total = monthTotal,
                percentage = monthPercent,
                color = getStageColor(Stage.MONTHLY, colors)
            )
            AccuracyRow(
                label = stringResource(R.string.progress_acc_all_time),
                correct = allTimeCorrect,
                total = allTimeTotal,
                percentage = allTimePercent,
                color = getStageColor(Stage.LEARNED, colors)
            )
        }
    }
}

@Composable
internal fun TieredAchievementsSummaryCard(
    unlockedCount: Int,
    totalAchievements: Int,
    unlockedPercent: Int
) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.progress_tiered_achievements),
                subtitle = stringResource(
                    R.string.progress_achievements_count,
                    unlockedCount.formatDigits(),
                    totalAchievements.formatDigits()
                ),
                icon = YadinIcons.achievementTrophy,
                iconTint = colors.warning,
                trailingContent = {
                    Text(
                        text = "${unlockedPercent.formatDigits()}%",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Black,
                        color = colors.primary
                    )
                }
            )

            LinearProgressIndicator(
                progress = { (unlockedPercent / 100f).coerceIn(0f, 1f) },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(RoundedCornerShape(3.dp)),
                color = colors.primary,
                trackColor = colors.primary.copy(alpha = 0.2f)
            )
        }
    }
}

@Composable
internal fun ProgressRow(
    title: String,
    count: Int,
    total: Int,
    color: Color,
    icon: ImageVector? = null
) {
    val fraction = if (total > 0) (count.toFloat() / total).coerceIn(0f, 1f) else 0f
    val percent = (fraction * 100).toInt()

    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                if (icon != null) {
                    Icon(
                        imageVector = icon,
                        contentDescription = null,
                        tint = color,
                        modifier = Modifier.size(16.dp)
                    )
                } else {
                    Box(
                        modifier = Modifier
                            .size(8.dp)
                            .clip(CircleShape)
                            .background(color)
                    )
                }
                Text(title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
            }
            Text(
                text = stringResource(
                    R.string.progress_words_count_percent,
                    count.formatDigits(),
                    percent.formatDigits()
                ),
                style = MaterialTheme.typography.bodySmall,
                fontWeight = FontWeight.Bold,
                color = color
            )
        }
        LinearProgressIndicator(
            progress = { fraction },
            modifier = Modifier
                .fillMaxWidth()
                .height(8.dp)
                .clip(RoundedCornerShape(4.dp)),
            color = color,
            trackColor = color.copy(alpha = 0.15f)
        )
    }
}

@Composable
internal fun AccuracyRow(
    label: String,
    correct: Int,
    total: Int,
    percentage: Int,
    color: Color
) {
    val colors = LocalYadinColors.current
    val hasSamples = total > 0
    val fraction = if (hasSamples) (percentage / 100f).coerceIn(0f, 1f) else 0f

    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold
            )
            Text(
                text = if (hasSamples) {
                    stringResource(
                        R.string.progress_accuracy_ratio_fmt,
                        correct.formatDigits(),
                        total.formatDigits(),
                        percentage.formatDigits()
                    )
                } else {
                    stringResource(R.string.stats_no_history)
                },
                style = MaterialTheme.typography.bodySmall,
                fontWeight = FontWeight.Bold,
                color = if (hasSamples) color else colors.onSurfaceVariant
            )
        }
        LinearProgressIndicator(
            progress = { fraction },
            modifier = Modifier
                .fillMaxWidth()
                .height(7.dp)
                .clip(RoundedCornerShape(3.5.dp)),
            color = if (hasSamples) color else colors.onSurfaceVariant.copy(alpha = 0.25f),
            trackColor = color.copy(alpha = 0.15f)
        )
    }
}

@Composable
internal fun TieredAchievementCard(group: TieredGroupState) {
    val colors = LocalYadinColors.current
    val ach = group.displayAchievement

    val tierColor = when (ach.tier) {
        AchievementTier.BRONZE -> colors.tierBronze
        AchievementTier.SILVER -> colors.tierSilver
        AchievementTier.GOLD -> colors.tierGold
        AchievementTier.PLATINUM -> colors.tierPlatinum
    }
    val tierLabel = stringResource(ach.tier.badgeLabelRes)

    val progressFraction = if (group.isMaxLevel) 1f else {
        (group.currentProgress.toFloat() / group.targetThreshold.coerceAtLeast(1)).coerceIn(0f, 1f)
    }

    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(46.dp)
                        .clip(CircleShape)
                        .background(tierColor.copy(alpha = 0.18f)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = if (group.isMaxLevel) YadinIcons.statusSuccess else YadinIcons.forAchievementCategory(group.category),
                        contentDescription = null,
                        tint = tierColor,
                        modifier = Modifier.size(26.dp)
                    )
                }

                Column(modifier = Modifier.weight(1f)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            text = stringResource(group.category.titleRes),
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = colors.onSurface
                        )
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(4.dp))
                                .background(tierColor.copy(alpha = 0.15f))
                                .padding(horizontal = 6.dp, vertical = 2.dp)
                        ) {
                            Text(
                                text = tierLabel,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                color = tierColor
                            )
                        }
                    }

                    Text(
                        text = if (group.isMaxLevel) stringResource(R.string.ach_all_tiers_cleared) else stringResource(ach.descriptionRes),
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.onSurfaceVariant,
                        fontSize = 11.sp
                    )
                }

                if (group.isMaxLevel) {
                    Icon(
                        imageVector = YadinIcons.statusSuccess,
                        contentDescription = stringResource(R.string.ach_completed),
                        tint = colors.success,
                        modifier = Modifier.size(22.dp)
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = if (group.isMaxLevel) {
                            stringResource(R.string.ach_final_badge, stringResource(ach.titleRes))
                        } else {
                            stringResource(R.string.ach_next_target, stringResource(ach.titleRes))
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.onSurfaceVariant,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        text = if (group.isMaxLevel) {
                            stringResource(R.string.ach_100_percent)
                        } else {
                            "${group.currentProgress.formatDigits()} / ${group.targetThreshold.formatDigits()}"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = if (group.isMaxLevel) colors.success else colors.primary,
                        fontWeight = FontWeight.Bold
                    )
                }

                val barColor = if (group.isMaxLevel) colors.success else tierColor
                LinearProgressIndicator(
                    progress = { progressFraction },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(RoundedCornerShape(3.dp)),
                    color = barColor,
                    trackColor = barColor.copy(alpha = 0.18f)
                )
            }
        }
    }
}
