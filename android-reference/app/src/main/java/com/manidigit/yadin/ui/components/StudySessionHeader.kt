package com.manidigit.yadin.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

/**
 * وضعیت هر آیتم در نوار شماره‌دار بالای جلسه مرور (مشترک بین فلش‌کارت و آزمون در هر دو جهت).
 */
enum class StudyNavItemStatus {
    PENDING,
    CORRECT,
    WRONG
}

/**
 * محاسبه اندیس هدف برای اسکرول خودکار نوار شماره‌دار تا آیتم جاری همیشه در دید کاربر باقی بماند.
 */
internal fun computeNavScrollTargetIndex(currentIndex: Int, totalCount: Int): Int {
    if (totalCount <= 0) return 0
    return (currentIndex.coerceIn(0, totalCount - 1) - 2).coerceAtLeast(0)
}

/**
 * محاسبه نسبت پیشرفت خطی جلسه مرور بین ۰ تا ۱.
 */
internal fun resolveStudyProgress(currentIndex: Int, totalCount: Int): Float {
    if (totalCount <= 0) return 0f
    return (currentIndex.coerceIn(0, totalCount - 1) + 1).toFloat() / totalCount.toFloat()
}

/**
 * هدر استاندارد و یکپارچه برای تمامی جلسات مرور (فلش‌کارت و آزمون چهارگزینه‌ای در هر دو جهت).
 * شامل ردیف خروج/پیشرفت/نشانگر مرحله و دشواری، نوار پیشرفت خطی و نوار شماره‌دار با اسکرول خودکار.
 */
@Composable
fun StudySessionHeader(
    currentIndex: Int,
    totalCount: Int,
    progressText: String,
    stage: Stage,
    difficulty: VocabularyDifficulty,
    itemStatuses: List<StudyNavItemStatus>,
    exitContentDescription: String,
    onExitClick: () -> Unit,
    onSelectIndex: (Int) -> Unit,
    modifier: Modifier = Modifier,
    navItemTagPrefix: String = "study_nav_item"
) {
    val colors = LocalYadinColors.current

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(
                onClick = onExitClick,
                modifier = Modifier.testTag("study_exit_button")
            ) {
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .clip(CircleShape)
                        .background(colors.surfaceVariant),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = YadinIcons.close,
                        contentDescription = exitContentDescription,
                        tint = colors.onSurface
                    )
                }
            }

            Text(
                text = progressText,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                color = colors.onSurface,
                modifier = Modifier.testTag("study_progress_text")
            )

            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                StageBadge(stage = stage)
                DifficultyBadge(difficulty = difficulty)
            }
        }

        LinearProgressIndicator(
            progress = { resolveStudyProgress(currentIndex = currentIndex, totalCount = totalCount) },
            modifier = Modifier
                .fillMaxWidth()
                .height(6.dp)
                .clip(RoundedCornerShape(3.dp))
                .testTag("study_progress_bar"),
            color = colors.primary,
            trackColor = colors.surfaceVariant
        )

        StudySessionNumberStrip(
            currentIndex = currentIndex,
            itemStatuses = itemStatuses,
            onSelectIndex = onSelectIndex,
            navItemTagPrefix = navItemTagPrefix
        )
    }
}

/**
 * نوار شماره‌دار استاندارد با اسکرول خودکار روی شماره فعال و نمایش وضعیت درست/غلط/پاسخ‌داده‌نشده.
 */
@Composable
fun StudySessionNumberStrip(
    currentIndex: Int,
    itemStatuses: List<StudyNavItemStatus>,
    onSelectIndex: (Int) -> Unit,
    modifier: Modifier = Modifier,
    navItemTagPrefix: String = "study_nav_item"
) {
    val colors = LocalYadinColors.current
    val listState = rememberLazyListState()

    LaunchedEffect(currentIndex, itemStatuses.size) {
        if (itemStatuses.isNotEmpty() && currentIndex in itemStatuses.indices) {
            listState.animateScrollToItem(
                index = computeNavScrollTargetIndex(
                    currentIndex = currentIndex,
                    totalCount = itemStatuses.size
                )
            )
        }
    }

    LazyRow(
        state = listState,
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 2.dp)
            .testTag("study_nav_strip"),
        horizontalArrangement = Arrangement.spacedBy(2.dp)
    ) {
        items(itemStatuses.size, key = { idx -> idx }) { idx ->
            val status = itemStatuses[idx]
            val isCurrent = idx == currentIndex

            val bgColor = when {
                isCurrent -> colors.primary
                status == StudyNavItemStatus.CORRECT -> colors.success.copy(alpha = 0.2f)
                status == StudyNavItemStatus.WRONG -> colors.error.copy(alpha = 0.2f)
                else -> colors.surfaceVariant
            }
            val textColor = when {
                isCurrent -> colors.onPrimary
                status == StudyNavItemStatus.CORRECT -> colors.success
                status == StudyNavItemStatus.WRONG -> colors.error
                else -> colors.onSurfaceVariant
            }
            val borderColor = when {
                isCurrent -> colors.primary
                status == StudyNavItemStatus.CORRECT -> colors.success.copy(alpha = 0.6f)
                status == StudyNavItemStatus.WRONG -> colors.error.copy(alpha = 0.6f)
                else -> Color.Transparent
            }
            val borderWidth = if (isCurrent) 2.dp else 1.dp

            Box(
                modifier = Modifier
                    .minimumInteractiveComponentSize()
                    .clip(RoundedCornerShape(10.dp))
                    .clickable { onSelectIndex(idx) }
                    .testTag("${navItemTagPrefix}_$idx"),
                contentAlignment = Alignment.Center
            ) {
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(bgColor)
                        .border(borderWidth, borderColor, RoundedCornerShape(8.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = (idx + 1).formatDigits(),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = textColor
                    )
                }
            }
        }
    }
}
