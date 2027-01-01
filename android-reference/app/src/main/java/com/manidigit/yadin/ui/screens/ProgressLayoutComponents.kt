package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.model.AchievementTier
import com.manidigit.yadin.domain.model.TieredGroupState
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

internal enum class ProgressTab(val labelRes: Int) {
    SUMMARY(R.string.progress_tab_summary),
    ACTIVITY(R.string.progress_tab_activity),
    MASTERY(R.string.progress_tab_mastery),
    ACHIEVEMENTS(R.string.progress_tab_achievements)
}

internal enum class ProgressScope(val labelRes: Int) {
    ACCOUNT(R.string.progress_scope_account),
    DIRECTION(R.string.progress_scope_direction)
}

/**
 * نوار ۴ زبانهٔ صفحهٔ پیشرفت با حفظ کامل توکن‌های رنگی، قلم و جهت راست‌به‌چپ/چپ‌به‌راست.
 */
@Composable
internal fun ProgressSegmentedTabs(
    selectedTab: ProgressTab,
    onSelectTab: (ProgressTab) -> Unit,
    modifier: Modifier = Modifier
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current
    val outerShape = RoundedCornerShape(dimensions.cornerMedium)
    val itemShape = RoundedCornerShape(dimensions.cornerSmall)

    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(outerShape)
            .background(colors.surfaceVariant.copy(alpha = 0.72f))
            .border(1.dp, colors.outline.copy(alpha = 0.35f), outerShape)
            .padding(4.dp)
            .selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        ProgressTab.entries.forEach { tab ->
            val selected = tab == selectedTab
            Box(
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 48.dp)
                    .clip(itemShape)
                    .background(if (selected) colors.surface else Color.Transparent)
                    .then(
                        if (selected) {
                            Modifier.border(1.dp, colors.primary.copy(alpha = 0.25f), itemShape)
                        } else {
                            Modifier
                        }
                    )
                    .selectable(
                        selected = selected,
                        role = Role.Tab,
                        onClick = { onSelectTab(tab) }
                    )
                    .testTag("progress_tab_${tab.name.lowercase()}")
                    .padding(horizontal = 4.dp, vertical = 8.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = stringResource(tab.labelRes),
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                    color = if (selected) colors.primary else colors.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.Center
                )
            }
        }
    }
}

/**
 * کلید دوحالتهٔ نمایش آمار «کل حساب» یا «جهت فعال» در زبانهٔ خلاصه.
 */
@Composable
internal fun ProgressScopeToggle(
    selectedScope: ProgressScope,
    onSelectScope: (ProgressScope) -> Unit,
    modifier: Modifier = Modifier
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current
    val outerShape = RoundedCornerShape(dimensions.cornerMedium)
    val itemShape = RoundedCornerShape(dimensions.cornerSmall)

    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(outerShape)
            .background(colors.surface)
            .border(1.dp, colors.outline.copy(alpha = 0.4f), outerShape)
            .padding(4.dp)
            .selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        ProgressScope.entries.forEach { scope ->
            val selected = scope == selectedScope
            Box(
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 48.dp)
                    .clip(itemShape)
                    .background(if (selected) colors.primary.copy(alpha = 0.14f) else Color.Transparent)
                    .then(
                        if (selected) {
                            Modifier.border(1.dp, colors.primary.copy(alpha = 0.35f), itemShape)
                        } else {
                            Modifier
                        }
                    )
                    .selectable(
                        selected = selected,
                        role = Role.Tab,
                        onClick = { onSelectScope(scope) }
                    )
                    .testTag("progress_scope_${scope.name.lowercase()}")
                    .padding(horizontal = 8.dp, vertical = 8.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = stringResource(scope.labelRes),
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                    color = if (selected) colors.primary else colors.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.Center
                )
            }
        }
    }
}

@Composable
private fun achievementTierColor(tier: AchievementTier): Color {
    val colors = LocalYadinColors.current
    return when (tier) {
        AchievementTier.BRONZE -> colors.tierBronze
        AchievementTier.SILVER -> colors.tierSilver
        AchievementTier.GOLD -> colors.tierGold
        AchievementTier.PLATINUM -> colors.tierPlatinum
    }
}

/**
 * کارت فشردهٔ دستاورد برای شبکهٔ ۲ستونه؛ با لمس، جزئیات کامل باز می‌شود.
 */
@Composable
internal fun TieredAchievementGridTile(
    group: TieredGroupState,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val colors = LocalYadinColors.current
    val ach = group.displayAchievement
    val tierColor = achievementTierColor(ach.tier)
    val tierLabel = stringResource(ach.tier.badgeLabelRes)
    val progressFraction = if (group.isMaxLevel) {
        1f
    } else {
        (group.currentProgress.toFloat() / group.targetThreshold.coerceAtLeast(1)).coerceIn(0f, 1f)
    }
    val barColor = if (group.isMaxLevel) colors.success else tierColor

    YadinCard(
        modifier = modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .testTag("progress_ach_tile_${group.category.name.lowercase()}"),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(CircleShape)
                    .background(tierColor.copy(alpha = 0.18f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = if (group.isMaxLevel) {
                        YadinIcons.statusSuccess
                    } else {
                        YadinIcons.forAchievementCategory(group.category)
                    },
                    contentDescription = null,
                    tint = tierColor,
                    modifier = Modifier.size(24.dp)
                )
            }

            Text(
                text = stringResource(group.category.titleRes),
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                color = colors.onSurface,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center
            )

            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(tierColor.copy(alpha = 0.15f))
                    .padding(horizontal = 8.dp, vertical = 2.dp)
            ) {
                Text(
                    text = tierLabel,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    color = tierColor,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            LinearProgressIndicator(
                progress = { progressFraction },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(RoundedCornerShape(3.dp)),
                color = barColor,
                trackColor = barColor.copy(alpha = 0.18f)
            )

            Text(
                text = if (group.isMaxLevel) {
                    stringResource(R.string.ach_100_percent)
                } else {
                    "${group.currentProgress.formatDigits()} / ${group.targetThreshold.formatDigits()}"
                },
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Bold,
                color = if (group.isMaxLevel) colors.success else colors.primary,
                maxLines = 1
            )

            Text(
                text = stringResource(R.string.progress_tap_for_details),
                fontSize = 10.sp,
                color = colors.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

/**
 * پنجرهٔ جزئیات کامل دستاورد که تمام اطلاعات کارت قبلی را بدون هیچ حذفی نمایش می‌دهد.
 */
@Composable
internal fun TieredAchievementDetailDialog(
    group: TieredGroupState,
    onDismiss: () -> Unit
) {
    val colors = LocalYadinColors.current
    val ach = group.displayAchievement
    val tierColor = achievementTierColor(ach.tier)
    val tierLabel = stringResource(ach.tier.badgeLabelRes)
    val progressFraction = if (group.isMaxLevel) {
        1f
    } else {
        (group.currentProgress.toFloat() / group.targetThreshold.coerceAtLeast(1)).coerceIn(0f, 1f)
    }
    val barColor = if (group.isMaxLevel) colors.success else tierColor

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = colors.surface,
        title = {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(42.dp)
                        .clip(CircleShape)
                        .background(tierColor.copy(alpha = 0.18f)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = if (group.isMaxLevel) {
                            YadinIcons.statusSuccess
                        } else {
                            YadinIcons.forAchievementCategory(group.category)
                        },
                        contentDescription = null,
                        tint = tierColor,
                        modifier = Modifier.size(22.dp)
                    )
                }
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp)
                ) {
                    Text(
                        text = stringResource(group.category.titleRes),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = colors.onSurface
                    )
                    Text(
                        text = tierLabel,
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = tierColor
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
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    text = if (group.isMaxLevel) {
                        stringResource(R.string.ach_all_tiers_cleared)
                    } else {
                        stringResource(ach.descriptionRes)
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.onSurfaceVariant
                )

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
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
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.weight(1f)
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

                    LinearProgressIndicator(
                        progress = { progressFraction },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(7.dp)
                            .clip(RoundedCornerShape(3.5.dp)),
                        color = barColor,
                        trackColor = barColor.copy(alpha = 0.18f)
                    )
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = onDismiss,
                modifier = Modifier.testTag("progress_ach_dialog_close_btn")
            ) {
                Text(
                    text = stringResource(R.string.action_close),
                    fontWeight = FontWeight.Bold,
                    color = colors.primary
                )
            }
        }
    )
}
