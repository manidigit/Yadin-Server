package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.algorithm.FsrsAlgorithm
import com.manidigit.yadin.domain.algorithm.FsrsState
import com.manidigit.yadin.domain.algorithm.Sm2Algorithm
import com.manidigit.yadin.domain.algorithm.Sm2Quality
import com.manidigit.yadin.domain.algorithm.Sm2State
import com.manidigit.yadin.domain.model.ReviewCard
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits
import com.manidigit.yadin.ui.viewmodel.FlashcardAnswerRecord

@Composable
internal fun FlashcardBottomControls(
    card: ReviewCard,
    currentIndex: Int,
    totalCount: Int,
    isFlipped: Boolean,
    currentAnswerRecord: FlashcardAnswerRecord?,
    isSm2Mode: Boolean,
    isFsrsMode: Boolean,
    fsrsDesiredRetention: Double,
    onFlip: () -> Unit,
    onAnswer: (Boolean) -> Unit,
    onSm2Answer: (Sm2Quality) -> Unit,
    onPreviousCard: () -> Unit,
    onNextCard: () -> Unit,
    onOpenHint: () -> Unit
) {
    val colors = LocalYadinColors.current

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        if (currentAnswerRecord != null) {
            val answerStatusLabel = when (currentAnswerRecord.sm2Quality) {
                Sm2Quality.AGAIN -> stringResource(R.string.flashcard_sm2_again)
                Sm2Quality.HARD -> stringResource(R.string.flashcard_sm2_hard)
                Sm2Quality.GOOD -> stringResource(R.string.flashcard_sm2_good)
                Sm2Quality.EASY -> stringResource(R.string.flashcard_sm2_easy)
                null -> if (currentAnswerRecord.isCorrect) {
                    stringResource(R.string.flashcard_remembered)
                } else {
                    stringResource(R.string.flashcard_forgot)
                }
            }
            val statusColor = when (currentAnswerRecord.sm2Quality) {
                Sm2Quality.HARD -> colors.warning
                else -> if (currentAnswerRecord.isCorrect) colors.success else colors.error
            }

            // Recorded answer badge + flip button
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .height(44.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(statusColor.copy(alpha = 0.14f))
                        .border(1.dp, statusColor.copy(alpha = 0.45f), RoundedCornerShape(10.dp))
                        .padding(horizontal = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center
                ) {
                    Icon(
                        imageVector = if (currentAnswerRecord.isCorrect) YadinIcons.check else YadinIcons.close,
                        contentDescription = null,
                        tint = statusColor,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = stringResource(R.string.flashcard_recorded_answer_fmt, answerStatusLabel),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Bold,
                        color = statusColor,
                        maxLines = 1
                    )
                }

                IconButton(
                    onClick = onFlip,
                    modifier = Modifier
                        .size(44.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(colors.surfaceVariant)
                        .testTag("flashcard_review_flip_button")
                ) {
                    Icon(
                        imageVector = YadinIcons.flipCard,
                        contentDescription = stringResource(R.string.flashcard_flip_back),
                        tint = colors.onSurface,
                        modifier = Modifier.size(20.dp)
                    )
                }
            }

            // Previous / Next Navigation Row (Review Mode)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                OutlinedButton(
                    onClick = onPreviousCard,
                    enabled = currentIndex > 0,
                    modifier = Modifier
                        .weight(0.35f)
                        .height(46.dp)
                        .testTag("flashcard_previous_button"),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.outlinedButtonColors(
                        contentColor = colors.onSurface,
                        disabledContentColor = colors.onSurfaceVariant.copy(alpha = 0.35f)
                    ),
                    border = BorderStroke(
                        1.dp,
                        if (currentIndex > 0) colors.outline.copy(alpha = 0.4f) else colors.outline.copy(alpha = 0.15f)
                    )
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center
                    ) {
                        Icon(
                            imageVector = YadinIcons.back,
                            contentDescription = stringResource(R.string.flashcard_previous_card),
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = stringResource(R.string.quiz_previous),
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp
                        )
                    }
                }

                Button(
                    onClick = onNextCard,
                    modifier = Modifier
                        .weight(0.65f)
                        .height(46.dp)
                        .testTag("flashcard_next_button"),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = colors.secondary,
                        contentColor = colors.onSecondary
                    )
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center
                    ) {
                        Text(
                            text = if (currentIndex + 1 < totalCount) {
                                stringResource(R.string.flashcard_next_card)
                            } else {
                                stringResource(R.string.flashcard_finish_session)
                            },
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Icon(
                            imageVector = YadinIcons.forward,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }
        } else if (isFlipped) {
            if (isSm2Mode || isFsrsMode) {
                val intervalPreview = remember(
                    card.conceptId,
                    card.stage,
                    isFsrsMode,
                    fsrsDesiredRetention,
                    card.sm2Repetitions,
                    card.sm2EasinessFactor,
                    card.sm2IntervalDays,
                    card.fsrsStability,
                    card.fsrsDifficulty,
                    card.fsrsReps,
                    card.fsrsLapses,
                    card.fsrsState,
                    card.lastReviewedDay
                ) {
                    if (isFsrsMode) {
                        val effectiveFsrs = FsrsAlgorithm.resolveEffectiveState(
                            state = FsrsState(
                                stability = card.fsrsStability,
                                difficulty = card.fsrsDifficulty,
                                reps = card.fsrsReps,
                                lapses = card.fsrsLapses,
                                state = card.fsrsState
                            ),
                            stage = card.stage,
                            lastReviewedDay = card.lastReviewedDay,
                            sm2IntervalDays = card.sm2IntervalDays,
                            sm2Repetitions = card.sm2Repetitions
                        )
                        FsrsAlgorithm.previewIntervals(
                            currentState = effectiveFsrs,
                            lastReviewedDay = card.lastReviewedDay,
                            desiredRetention = fsrsDesiredRetention
                        )
                    } else {
                        val effectiveSm2 = Sm2Algorithm.resolveEffectiveState(
                            state = Sm2State(
                                repetitions = card.sm2Repetitions,
                                easinessFactor = card.sm2EasinessFactor,
                                intervalDays = card.sm2IntervalDays
                            ),
                            stage = card.stage,
                            lastReviewedDay = card.lastReviewedDay,
                            fsrsStability = card.fsrsStability
                        )
                        Sm2Algorithm.previewIntervals(effectiveSm2)
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Sm2QualityButton(
                        title = stringResource(R.string.flashcard_sm2_again),
                        intervalLabel = stringResource(R.string.flashcard_sm2_days_format, intervalPreview.againDays.formatDigits()),
                        containerColor = colors.error.copy(alpha = 0.16f),
                        contentColor = colors.error,
                        modifier = Modifier.weight(1f),
                        onClick = { onSm2Answer(Sm2Quality.AGAIN) }
                    )
                    Sm2QualityButton(
                        title = stringResource(R.string.flashcard_sm2_hard),
                        intervalLabel = stringResource(R.string.flashcard_sm2_days_format, intervalPreview.hardDays.formatDigits()),
                        containerColor = colors.warning.copy(alpha = 0.16f),
                        contentColor = colors.warning,
                        modifier = Modifier.weight(1f),
                        onClick = { onSm2Answer(Sm2Quality.HARD) }
                    )
                    Sm2QualityButton(
                        title = stringResource(R.string.flashcard_sm2_good),
                        intervalLabel = stringResource(R.string.flashcard_sm2_days_format, intervalPreview.goodDays.formatDigits()),
                        containerColor = colors.primary.copy(alpha = 0.18f),
                        contentColor = colors.primary,
                        modifier = Modifier.weight(1f),
                        onClick = { onSm2Answer(Sm2Quality.GOOD) }
                    )
                    Sm2QualityButton(
                        title = stringResource(R.string.flashcard_sm2_easy),
                        intervalLabel = stringResource(R.string.flashcard_sm2_days_format, intervalPreview.easyDays.formatDigits()),
                        containerColor = colors.success.copy(alpha = 0.18f),
                        contentColor = colors.success,
                        modifier = Modifier.weight(1f),
                        onClick = { onSm2Answer(Sm2Quality.EASY) }
                    )
                    IconButton(
                        onClick = onFlip,
                        modifier = Modifier
                            .size(44.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(colors.surfaceVariant)
                    ) {
                        Icon(
                            imageVector = YadinIcons.flipCard,
                            contentDescription = stringResource(R.string.flashcard_flip_back),
                            tint = colors.onSurface,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Button(
                        onClick = { onAnswer(false) },
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp),
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = colors.error.copy(alpha = 0.15f),
                            contentColor = colors.error
                        )
                    ) {
                        Icon(YadinIcons.close, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(stringResource(R.string.flashcard_forgot), fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    }

                    IconButton(
                        onClick = onFlip,
                        modifier = Modifier
                            .size(48.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(colors.surfaceVariant)
                    ) {
                        Icon(
                            imageVector = YadinIcons.flipCard,
                            contentDescription = stringResource(R.string.flashcard_flip_back),
                            tint = colors.onSurface,
                            modifier = Modifier.size(20.dp)
                        )
                    }

                    Button(
                        onClick = { onAnswer(true) },
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp),
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = colors.success,
                            contentColor = colors.onSuccess
                        )
                    ) {
                        Icon(YadinIcons.check, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(stringResource(R.string.flashcard_remembered), fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    }
                }
            }

            if (currentIndex > 0) {
                OutlinedButton(
                    onClick = onPreviousCard,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(42.dp)
                        .testTag("flashcard_previous_button"),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = colors.onSurface),
                    border = BorderStroke(1.dp, colors.outline.copy(alpha = 0.35f))
                ) {
                    Icon(
                        imageVector = YadinIcons.back,
                        contentDescription = stringResource(R.string.flashcard_previous_card),
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = stringResource(R.string.flashcard_previous_card),
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp
                    )
                }
            }
        } else {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (currentIndex > 0) {
                    OutlinedButton(
                        onClick = onPreviousCard,
                        modifier = Modifier
                            .weight(0.24f)
                            .height(48.dp)
                            .testTag("flashcard_previous_button"),
                        shape = RoundedCornerShape(10.dp),
                        contentPadding = PaddingValues(horizontal = 6.dp),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = colors.onSurface),
                        border = BorderStroke(1.dp, colors.outline.copy(alpha = 0.4f))
                    ) {
                        Icon(
                            imageVector = YadinIcons.back,
                            contentDescription = stringResource(R.string.flashcard_previous_card),
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(3.dp))
                        Text(
                            text = stringResource(R.string.quiz_previous),
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                            maxLines = 1
                        )
                    }
                }

                OutlinedButton(
                    onClick = onOpenHint,
                    modifier = Modifier
                        .weight(if (currentIndex > 0) 0.30f else 0.36f)
                        .height(48.dp)
                        .testTag("flashcard_hint_button"),
                    shape = RoundedCornerShape(10.dp),
                    contentPadding = PaddingValues(horizontal = 8.dp),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = colors.warning.copy(alpha = 0.10f),
                        contentColor = colors.onSurface
                    ),
                    border = BorderStroke(1.dp, colors.warning.copy(alpha = 0.45f))
                ) {
                    Icon(
                        imageVector = YadinIcons.hintLightbulb,
                        contentDescription = null,
                        tint = colors.warning,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(5.dp))
                    Text(
                        text = stringResource(R.string.flashcard_hint_btn),
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.5.sp,
                        maxLines = 1
                    )
                }

                Button(
                    onClick = onFlip,
                    modifier = Modifier
                        .weight(if (currentIndex > 0) 0.46f else 0.64f)
                        .height(48.dp)
                        .testTag("flashcard_show_answer_button"),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = colors.primary,
                        contentColor = colors.onPrimary
                    )
                ) {
                    Icon(
                        imageVector = YadinIcons.flipCard,
                        contentDescription = null,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = stringResource(R.string.flashcard_show_answer),
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp,
                        maxLines = 1
                    )
                }
            }
        }
    }
}
