package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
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
import com.manidigit.yadin.ui.components.YadinSelectableChip
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.util.formatDigits

@Composable
internal fun LeitnerSelectableStageBox(
    title: String,
    dueCount: Int,
    totalCount: Int,
    accentColor: Color,
    icon: ImageVector,
    isSelected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val colors = LocalYadinColors.current
    val shape = RoundedCornerShape(10.dp)

    val containerBg = if (isSelected) {
        accentColor.copy(alpha = 0.28f)
    } else {
        colors.surfaceVariant.copy(alpha = 0.22f)
    }

    val borderColor = if (isSelected) {
        accentColor
    } else {
        accentColor.copy(alpha = 0.16f)
    }

    val iconTint = if (isSelected) {
        accentColor
    } else {
        accentColor.copy(alpha = 0.42f)
    }

    val titleColor = if (isSelected) {
        accentColor
    } else {
        colors.onSurfaceVariant.copy(alpha = 0.50f)
    }

    val dueColor = when {
        isSelected && dueCount > 0 -> accentColor
        isSelected -> colors.onSurfaceVariant.copy(alpha = 0.80f)
        dueCount > 0 -> accentColor.copy(alpha = 0.45f)
        else -> colors.onSurfaceVariant.copy(alpha = 0.38f)
    }

    val totalColor = if (isSelected) {
        colors.onSurfaceVariant.copy(alpha = 0.85f)
    } else {
        colors.onSurfaceVariant.copy(alpha = 0.42f)
    }

    Box(
        modifier = modifier
            .clip(shape)
            .background(containerBg)
            .border(
                width = if (isSelected) 2.dp else 0.8.dp,
                color = borderColor,
                shape = shape
            )
            .clickable { onClick() }
            .padding(vertical = 7.dp, horizontal = 4.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = iconTint,
                    modifier = Modifier.size(14.dp)
                )
                Text(
                    text = title,
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                    color = titleColor,
                    fontSize = 11.sp,
                    maxLines = 1
                )
            }
            Text(
                text = if (dueCount > 0) stringResource(R.string.home_due_ready, dueCount.formatDigits()) else stringResource(R.string.home_reviewed_done),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = if (isSelected) FontWeight.ExtraBold else FontWeight.SemiBold,
                color = dueColor,
                fontSize = 10.5.sp,
                maxLines = 1
            )
            Text(
                text = stringResource(R.string.home_of_total_words, totalCount.formatDigits()),
                style = MaterialTheme.typography.labelSmall,
                color = totalColor,
                fontSize = 9.sp,
                maxLines = 1
            )
        }
    }
}

@Composable
internal fun CompactHorizontalSourceBox(
    title: String,
    dueCount: Int,
    totalCount: Int,
    accentColor: Color,
    icon: ImageVector,
    isSelected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val colors = LocalYadinColors.current
    val shape = RoundedCornerShape(10.dp)
    val containerBg = if (isSelected) accentColor.copy(alpha = 0.28f) else colors.surfaceVariant.copy(alpha = 0.22f)
    val borderColor = if (isSelected) accentColor else accentColor.copy(alpha = 0.16f)
    val iconTint = if (isSelected) accentColor else accentColor.copy(alpha = 0.42f)
    val titleColor = if (isSelected) accentColor else colors.onSurfaceVariant.copy(alpha = 0.50f)
    val totalColor = if (isSelected) colors.onSurfaceVariant.copy(alpha = 0.85f) else colors.onSurfaceVariant.copy(alpha = 0.42f)
    val dueColor = if (isSelected) accentColor else accentColor.copy(alpha = 0.45f)

    Box(
        modifier = modifier
            .clip(shape)
            .background(containerBg)
            .border(
                width = if (isSelected) 2.dp else 0.8.dp,
                color = borderColor,
                shape = shape
            )
            .clickable { onClick() }
            .padding(vertical = 7.dp, horizontal = 8.dp),
        contentAlignment = Alignment.Center
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
                modifier = Modifier.weight(1f)
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = iconTint,
                    modifier = Modifier.size(16.dp)
                )
                Column {
                    Text(
                        text = title,
                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                        color = titleColor,
                        fontSize = 10.5.sp,
                        maxLines = 1
                    )
                    Text(
                        text = stringResource(R.string.home_of_total_words, totalCount.formatDigits()),
                        color = totalColor,
                        fontSize = 9.sp,
                        maxLines = 1
                    )
                }
            }
            Text(
                text = dueCount.formatDigits(),
                fontWeight = if (isSelected) FontWeight.ExtraBold else FontWeight.SemiBold,
                color = dueColor,
                fontSize = 12.sp
            )
        }
    }
}

@Composable
fun CompactDiffBadge(
    label: String,
    count: Int,
    icon: ImageVector,
    isSelected: Boolean,
    color: Color,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    YadinSelectableChip(
        text = label,
        icon = icon,
        badgeText = count.formatDigits(),
        isSelected = isSelected,
        accentColor = color,
        preserveAccentWhenUnselected = true,
        highContrastSelection = true,
        verticalLayout = true,
        fontSize = 10.5.sp,
        modifier = modifier,
        onClick = onClick
    )
}
