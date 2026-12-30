package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.ReviewCard
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.ui.components.SpeakButton
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

internal data class FlashcardHintInfo(
    val coreAnswer: String,
    val firstLetter: String,
    val wordCount: Int,
    val letterCount: Int,
    val maskedPreview: String,
    val maxRevealableLetters: Int,
    val parentheticalClue: String?
)

internal fun buildFlashcardHintInfo(
    rawTranslation: String?,
    revealCount: Int
): FlashcardHintInfo? {
    if (rawTranslation.isNullOrBlank()) return null
    val trimmed = rawTranslation.trim()
    val parenRegex = Regex("\\(([^()]+)\\)")
    val parenMatches = parenRegex.findAll(trimmed)
        .map { it.groupValues[1].trim() }
        .filter { it.isNotEmpty() }
        .toList()
    val stripped = parenRegex.replace(trimmed, "").replace(Regex("\\s+"), " ").trim()
    val core = if (stripped.isNotEmpty()) stripped else trimmed
    val parentheticalClue = if (stripped.isNotEmpty() && parenMatches.isNotEmpty()) {
        parenMatches.joinToString(" • ")
    } else {
        null
    }

    val words = core.split(Regex("\\s+")).filter { it.isNotBlank() }
    val wordCount = words.size.coerceAtLeast(1)
    val letterCount = core.count { !it.isWhitespace() }
    val firstChar = core.firstOrNull { !it.isWhitespace() }?.toString() ?: ""
    val maxRevealable = (letterCount - 1).coerceAtLeast(1)
    val effectiveReveal = revealCount.coerceIn(1, maxRevealable)

    var revealedSoFar = 0
    val maskedWords = words.map { word ->
        word.map { ch ->
            if (ch.isLetterOrDigit()) {
                if (revealedSoFar < effectiveReveal) {
                    revealedSoFar++
                    ch.toString()
                } else {
                    "•"
                }
            } else {
                ch.toString()
            }
        }.joinToString(" ")
    }
    val maskedPreview = maskedWords.joinToString("   ")

    return FlashcardHintInfo(
        coreAnswer = core,
        firstLetter = firstChar,
        wordCount = wordCount,
        letterCount = letterCount,
        maskedPreview = maskedPreview,
        maxRevealableLetters = maxRevealable,
        parentheticalClue = parentheticalClue
    )
}

@Composable
internal fun FlashcardEmptyState(onExit: () -> Unit) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(dimensions.screenPadding),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp),
            modifier = Modifier.padding(24.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(68.dp)
                    .clip(CircleShape)
                    .background(colors.surfaceVariant),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = YadinIcons.categoryBook,
                    contentDescription = null,
                    tint = colors.primary,
                    modifier = Modifier.size(34.dp)
                )
            }
            Text(
                text = stringResource(R.string.flashcard_empty_title),
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                color = colors.onSurface
            )
            Text(
                text = stringResource(R.string.flashcard_empty_desc),
                style = MaterialTheme.typography.bodySmall,
                color = colors.onSurfaceVariant,
                textAlign = TextAlign.Center
            )
            Button(
                onClick = onExit,
                colors = ButtonDefaults.buttonColors(containerColor = colors.primary),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.height(44.dp)
            ) {
                Text(stringResource(R.string.summary_back_home), fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
internal fun FlashcardHintDialog(
    card: ReviewCard,
    activeHintInfo: FlashcardHintInfo?,
    hintRevealCount: Int,
    ttsEnabled: Boolean,
    onRevealMore: () -> Unit,
    onDismiss: () -> Unit
) {
    val colors = LocalYadinColors.current
    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text(
                    text = stringResource(R.string.action_close),
                    color = colors.primary,
                    fontWeight = FontWeight.Bold
                )
            }
        },
        title = {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(
                    imageVector = YadinIcons.hintLightbulb,
                    contentDescription = null,
                    tint = colors.warning
                )
                Text(
                    text = stringResource(R.string.flashcard_hint_dialog_title),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = colors.onSurface
                )
            }
        },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                val isHintSourceLtr = (card.direction == CardDirection.NORMAL) || !TextUtilities.isRtlText(card.sourceText)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    CompositionLocalProvider(LocalLayoutDirection provides (if (isHintSourceLtr) LayoutDirection.Ltr else LayoutDirection.Rtl)) {
                        Text(
                            text = card.sourceText,
                            style = MaterialTheme.typography.headlineSmall.copy(
                                textDirection = if (isHintSourceLtr) TextDirection.Ltr else TextDirection.Rtl
                            ),
                            fontWeight = FontWeight.Bold,
                            color = colors.primary,
                            modifier = Modifier.weight(1f)
                        )
                    }
                    val frontLang = if (card.direction == CardDirection.NORMAL) "es" else "fa"
                    SpeakButton(text = card.sourceText, languageCode = frontLang, enabled = ttsEnabled)
                }

                if (activeHintInfo != null) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(colors.warning.copy(alpha = 0.10f))
                            .border(1.dp, colors.warning.copy(alpha = 0.32f), RoundedCornerShape(12.dp))
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            text = stringResource(R.string.flashcard_hint_clue_label),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = colors.warning
                        )
                        Text(
                            text = stringResource(
                                R.string.flashcard_hint_structure_fmt,
                                activeHintInfo.firstLetter,
                                activeHintInfo.wordCount.formatDigits(),
                                activeHintInfo.letterCount.formatDigits()
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.onSurfaceVariant
                        )
                        if (card.targetTranslations.size > 1) {
                            Text(
                                text = stringResource(
                                    R.string.flashcard_hint_meanings_count_fmt,
                                    card.targetTranslations.size.formatDigits()
                                ),
                                style = MaterialTheme.typography.labelSmall,
                                color = colors.onSurfaceVariant
                            )
                        }

                        val isTargetLtr = (card.direction == CardDirection.REVERSE) || !TextUtilities.isRtlText(activeHintInfo.coreAnswer)
                        CompositionLocalProvider(LocalLayoutDirection provides (if (isTargetLtr) LayoutDirection.Ltr else LayoutDirection.Rtl)) {
                            Text(
                                text = activeHintInfo.maskedPreview,
                                style = MaterialTheme.typography.titleMedium.copy(
                                    textDirection = if (isTargetLtr) TextDirection.Ltr else TextDirection.Rtl
                                ),
                                fontWeight = FontWeight.ExtraBold,
                                color = colors.onSurface,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 2.dp)
                            )
                        }

                        if (hintRevealCount < activeHintInfo.maxRevealableLetters) {
                            TextButton(
                                onClick = onRevealMore,
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp),
                                modifier = Modifier.testTag("flashcard_reveal_more_hint_button")
                            ) {
                                Icon(
                                    imageVector = YadinIcons.hintLightbulb,
                                    contentDescription = null,
                                    tint = colors.primary,
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(
                                    text = stringResource(R.string.flashcard_hint_reveal_more),
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = colors.primary
                                )
                            }
                        }
                    }

                    if (!activeHintInfo.parentheticalClue.isNullOrBlank()) {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = stringResource(R.string.flashcard_hint_context_clue_label),
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = colors.onSurfaceVariant
                            )
                            Text(
                                text = activeHintInfo.parentheticalClue,
                                style = MaterialTheme.typography.bodyMedium,
                                color = colors.onSurface
                            )
                        }
                    }
                }

                if (!card.note.isNullOrBlank()) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = stringResource(R.string.quiz_grammar_notes),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = colors.onSurfaceVariant
                        )
                        Text(
                            text = card.note,
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.onSurface
                        )
                    }
                } else {
                    Text(
                        text = stringResource(R.string.quiz_no_notes),
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.onSurfaceVariant
                    )
                }

                if (card.categoryName != null) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = stringResource(R.string.quiz_category_label),
                            style = MaterialTheme.typography.labelSmall,
                            color = colors.onSurfaceVariant
                        )
                        Text(
                            text = card.categoryName,
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = colors.secondary
                        )
                    }
                }
            }
        },
        containerColor = colors.surface,
        shape = RoundedCornerShape(16.dp)
    )
}

@Composable
internal fun FlashcardExitConfirmDialog(
    onConfirmExit: () -> Unit,
    onDismiss: () -> Unit
) {
    val colors = LocalYadinColors.current
    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = stringResource(R.string.flashcard_exit_confirm_title),
                fontWeight = FontWeight.Bold,
                color = colors.onSurface
            )
        },
        text = {
            Text(
                text = stringResource(R.string.flashcard_exit_confirm_msg),
                color = colors.onSurfaceVariant
            )
        },
        confirmButton = {
            Button(
                onClick = onConfirmExit,
                colors = ButtonDefaults.buttonColors(containerColor = colors.error)
            ) {
                Text(stringResource(R.string.action_yes_exit), fontWeight = FontWeight.Bold, color = colors.onError)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(stringResource(R.string.flashcard_continue_session), fontWeight = FontWeight.Bold, color = colors.primary)
            }
        },
        containerColor = colors.surface,
        shape = RoundedCornerShape(16.dp)
    )
}
