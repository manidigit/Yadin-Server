package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.ReviewCard
import com.manidigit.yadin.domain.model.VocabularyRelationEntry
import com.manidigit.yadin.domain.model.otherConceptId
import com.manidigit.yadin.domain.model.toStringRes
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.ui.components.FocusStarButton
import com.manidigit.yadin.ui.components.SpeakButton
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.YadinColors
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

@Composable
internal fun Sm2QualityButton(
    title: String,
    intervalLabel: String,
    containerColor: Color,
    contentColor: Color,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    Button(
        onClick = onClick,
        modifier = modifier.height(52.dp),
        shape = RoundedCornerShape(10.dp),
        contentPadding = PaddingValues(horizontal = 4.dp, vertical = 4.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = containerColor,
            contentColor = contentColor
        )
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Text(
                text = title,
                fontWeight = FontWeight.Bold,
                fontSize = 11.5.sp,
                maxLines = 1
            )
            Text(
                text = intervalLabel,
                fontWeight = FontWeight.Medium,
                fontSize = 9.5.sp,
                color = contentColor.copy(alpha = 0.85f),
                maxLines = 1
            )
        }
    }
}

@Composable
internal fun FlashcardFrontFace(
    card: ReviewCard,
    showCategory: Boolean,
    ttsEnabled: Boolean,
    frontScrollState: ScrollState,
    colors: YadinColors,
    inlineHintText: String? = null,
    onShowHint: () -> Unit = {},
    onToggleFocus: () -> Unit = {}
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(18.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                if (showCategory && card.categoryName != null) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(colors.surfaceVariant)
                            .padding(horizontal = 8.dp, vertical = 4.dp)
                    ) {
                        Text(
                            text = card.categoryName,
                            style = MaterialTheme.typography.labelMedium,
                            color = colors.onSurfaceVariant
                        )
                    }
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                FocusStarButton(
                    isFocused = card.isFocused,
                    onToggle = onToggleFocus,
                    modifier = Modifier.testTag("flashcard_front_focus_button")
                )

                IconButton(
                    onClick = onShowHint,
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(colors.surfaceVariant)
                        .testTag("flashcard_front_help_button")
                ) {
                    Icon(
                        imageVector = YadinIcons.helpGuide,
                        contentDescription = stringResource(R.string.flashcard_hint_tooltip),
                        tint = colors.primary,
                        modifier = Modifier.size(20.dp)
                    )
                }

                val frontLang = if (card.direction == CardDirection.NORMAL) "es" else "fa"
                SpeakButton(text = card.sourceText, languageCode = frontLang, enabled = ttsEnabled)
            }
        }

        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier
                .weight(1f, fill = false)
                .verticalScroll(frontScrollState)
        ) {
            val promptStyle = when {
                card.sourceText.length > 90 -> MaterialTheme.typography.titleMedium
                card.sourceText.length > 45 -> MaterialTheme.typography.titleLarge
                card.sourceText.length > 25 -> MaterialTheme.typography.headlineSmall
                else -> MaterialTheme.typography.headlineLarge
            }

            val isFrontLtr = (card.direction == CardDirection.NORMAL) || !TextUtilities.isRtlText(card.sourceText)
            CompositionLocalProvider(LocalLayoutDirection provides (if (isFrontLtr) LayoutDirection.Ltr else LayoutDirection.Rtl)) {
                Text(
                    text = card.sourceText,
                    style = promptStyle.copy(textDirection = if (isFrontLtr) TextDirection.Ltr else TextDirection.Rtl),
                    fontWeight = FontWeight.Bold,
                    color = colors.onSurface,
                    textAlign = TextAlign.Center
                )
            }

            if (!inlineHintText.isNullOrBlank()) {
                val isHintLtr = (card.direction == CardDirection.REVERSE) || !TextUtilities.isRtlText(inlineHintText)
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(colors.warning.copy(alpha = 0.12f))
                        .border(1.dp, colors.warning.copy(alpha = 0.35f), RoundedCornerShape(10.dp))
                        .clickable { onShowHint() }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(
                        imageVector = YadinIcons.hintLightbulb,
                        contentDescription = null,
                        tint = colors.warning,
                        modifier = Modifier.size(16.dp)
                    )
                    CompositionLocalProvider(LocalLayoutDirection provides (if (isHintLtr) LayoutDirection.Ltr else LayoutDirection.Rtl)) {
                        Text(
                            text = stringResource(R.string.flashcard_hint_inline_prefix, inlineHintText),
                            style = MaterialTheme.typography.bodyMedium.copy(
                                textDirection = if (isHintLtr) TextDirection.Ltr else TextDirection.Rtl
                            ),
                            fontWeight = FontWeight.Bold,
                            color = colors.onSurface
                        )
                    }
                }
            }
        }

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Icon(
                imageVector = YadinIcons.flipCard,
                contentDescription = null,
                tint = colors.onSurfaceVariant,
                modifier = Modifier.size(16.dp)
            )
            Text(
                text = stringResource(R.string.flashcard_flip_hint),
                style = MaterialTheme.typography.bodySmall,
                color = colors.onSurfaceVariant
            )
        }
    }
}

@Composable
internal fun FlashcardBackFace(
    card: ReviewCard,
    showCategory: Boolean,
    ttsEnabled: Boolean,
    backScrollState: ScrollState,
    onOpenRelated: (String) -> Unit,
    relatedFocus: Set<String>,
    onRelatedFocus: (String) -> Unit,
    colors: YadinColors,
    onShowHint: () -> Unit = {},
    onToggleFocus: () -> Unit = {}
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .graphicsLayer { rotationY = 180f }
            .padding(18.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    if (showCategory && card.categoryName != null) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(colors.surfaceVariant)
                                .padding(horizontal = 8.dp, vertical = 4.dp)
                        ) {
                            Text(
                                text = card.categoryName,
                                style = MaterialTheme.typography.labelMedium,
                                color = colors.onSurfaceVariant
                            )
                        }
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    FocusStarButton(
                        isFocused = card.isFocused,
                        onToggle = onToggleFocus,
                        modifier = Modifier.testTag("flashcard_back_focus_button")
                    )

                    IconButton(
                        onClick = onShowHint,
                        modifier = Modifier
                            .size(36.dp)
                            .clip(CircleShape)
                            .background(colors.surfaceVariant)
                            .testTag("flashcard_back_help_button")
                    ) {
                        Icon(
                            imageVector = YadinIcons.helpGuide,
                            contentDescription = stringResource(R.string.flashcard_hint_tooltip),
                            tint = colors.primary,
                            modifier = Modifier.size(20.dp)
                        )
                    }

                    val frontLang = if (card.direction == CardDirection.NORMAL) "es" else "fa"
                    SpeakButton(text = card.sourceText, languageCode = frontLang, enabled = ttsEnabled)
                }
            }

            val isSourceLtr = (card.direction == CardDirection.NORMAL) || !TextUtilities.isRtlText(card.sourceText)
            CompositionLocalProvider(LocalLayoutDirection provides (if (isSourceLtr) LayoutDirection.Ltr else LayoutDirection.Rtl)) {
                Text(
                    text = card.sourceText,
                    style = MaterialTheme.typography.titleMedium.copy(textDirection = if (isSourceLtr) TextDirection.Ltr else TextDirection.Rtl),
                    color = colors.primary,
                    fontWeight = FontWeight.SemiBold,
                    textAlign = TextAlign.Center
                )
            }
        }

        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier
                .weight(1f, fill = false)
                .verticalScroll(backScrollState)
        ) {
            Text(
                text = if (card.direction == CardDirection.NORMAL) stringResource(R.string.flashcard_target_label_fa) else stringResource(R.string.flashcard_target_label_es),
                style = MaterialTheme.typography.bodySmall,
                color = colors.onSurfaceVariant
            )
            Column(
                verticalArrangement = Arrangement.spacedBy(6.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                for (trans in card.targetTranslations) {
                    val translationStyle = if (trans.length > 50) {
                        MaterialTheme.typography.titleMedium
                    } else {
                        MaterialTheme.typography.titleLarge
                    }
                    val isTransLtr = (card.direction == CardDirection.REVERSE) || !TextUtilities.isRtlText(trans)
                    val transNote = card.targetTranslationNotes[trans]?.trim()?.takeIf { it.isNotEmpty() }
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(2.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(colors.surfaceVariant)
                                    .padding(horizontal = 14.dp, vertical = 6.dp)
                            ) {
                                CompositionLocalProvider(LocalLayoutDirection provides (if (isTransLtr) LayoutDirection.Ltr else LayoutDirection.Rtl)) {
                                    Text(
                                        text = trans,
                                        style = translationStyle.copy(textDirection = if (isTransLtr) TextDirection.Ltr else TextDirection.Rtl),
                                        fontWeight = FontWeight.Bold,
                                        color = colors.onSurface,
                                        textAlign = TextAlign.Center
                                    )
                                }
                            }
                        }
                        if (transNote != null) {
                            val isNoteLtr = !TextUtilities.isRtlText(transNote)
                            Text(
                                text = transNote,
                                style = MaterialTheme.typography.bodySmall.copy(
                                    textDirection = if (isNoteLtr) TextDirection.Ltr else TextDirection.Rtl
                                ),
                                color = colors.onSurfaceVariant,
                                textAlign = TextAlign.Center
                            )
                        }
                    }
                }
            }

            if (!card.note.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = card.note,
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.onSurfaceVariant,
                    textAlign = TextAlign.Center
                )
            }

            RelatedStudyList(card, ttsEnabled, relatedFocus, onOpenRelated, onRelatedFocus)
        }

        Text(
            text = stringResource(R.string.flashcard_did_you_recall),
            style = MaterialTheme.typography.bodySmall,
            color = colors.onSurfaceVariant
        )
    }
}

private data class StudyLink(
    val link: VocabularyRelationEntry,
    val type: String,
    val title: String? = null,
    val explanation: String? = null
)

internal fun studyRank(type: String): Int = when (type) {
    "CONTRAST", "HOMOPHONE", "PARONYM_CONTRAST", "ORTHOGRAPHY" -> 0
    "SYNONYM" -> 1
    "ANTONYM" -> 2
    "DERIVED_FROM", "ROOT_FAMILY", "MORPHOLOGY" -> 3
    "INFLECTED_FORM", "INFLECTION" -> 4
    "NEGATIVE_FORM" -> 5
    "USED_IN", "COLLOCATION", "IDIOM" -> 6
    "EXAMPLE_OF" -> 7
    "GRAMMAR", "USAGE" -> 8
    else -> 9
}

@Composable
private fun RelatedStudyList(
    card: ReviewCard,
    tts: Boolean,
    focused: Set<String>,
    open: (String) -> Unit,
    toggle: (String) -> Unit
) {
    val english = LocalConfiguration.current.locales[0].language == "en"
    val colors = LocalYadinColors.current
    val rows = remember(card, english) {
        val direct = card.displayLinks.map { StudyLink(it, it.relationType.name) }
        val grouped = card.learningGroups.flatMap { preview ->
            val g = preview.group
            preview.links.map {
                StudyLink(
                    it,
                    g.type,
                    if (english) g.titleEn else g.titleFa,
                    if (english) g.noteEn else g.noteFa
                )
            }
        }
        (direct + grouped).filter { it.link.otherConceptId() != card.conceptId }
            .groupBy { it.link.otherConceptId().ifBlank { it.link.relatedSourceText } }
            .values.map { links -> links.sortedBy { studyRank(it.type) } }
    }
    val titles = stringArrayResource(R.array.study_sections)
    val sections = rows.groupBy { studyRank(it.first().type) }.toSortedMap()
    for ((rank, entries) in sections) {
        var expanded by remember(card.conceptId, rank) { mutableStateOf(rows.size <= 3 || rank < 3) }
        var all by remember(card.conceptId, rank) { mutableStateOf(false) }
        Column(Modifier.fillMaxWidth()) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .clickable { expanded = !expanded }
                    .testTag("flashcard_related_toggle_" + rank)
                    .padding(vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    titles[rank] + " (" + entries.size.formatDigits() + ")",
                    Modifier.weight(1f),
                    color = if (rank == 0) colors.error else colors.primary,
                    fontWeight = FontWeight.Bold
                )
                Text(if (expanded) "−" else "+", color = colors.primary)
            }
            if (expanded) {
                for (links in if (all) entries else entries.take(3)) {
                    val rel = links.first().link
                    val id = rel.otherConceptId()
                    val tags = mutableSetOf<String>()
                    for (entry in links) {
                        tags.add(entry.title ?: stringResource(entry.link.relationType.toStringRes()))
                    }
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clickable(enabled = id.isNotBlank()) { open(id) }
                            .padding(vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                rel.relatedSourceText,
                                color = colors.primary,
                                fontWeight = FontWeight.Bold,
                                style = MaterialTheme.typography.bodyMedium.copy(textDirection = TextDirection.Ltr)
                            )
                            val fa = links.firstNotNullOfOrNull { it.link.relatedTranslationPreview }
                            if (!fa.isNullOrBlank()) Text(fa, color = colors.onSurface)
                            if (tags.size > 1 || links.first().title != null) {
                                Text(
                                    tags.joinToString(" · "),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.onSurfaceVariant
                                )
                            }
                            for (note in links.mapNotNull { it.explanation ?: it.link.note }.distinct()) {
                                if (note.isNotBlank()) {
                                    Text(
                                        note,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = colors.onSurfaceVariant
                                    )
                                }
                            }
                        }
                        SpeakButton(text = rel.relatedSourceText, languageCode = "es", enabled = tts)
                        if (id.isNotBlank()) {
                            FocusStarButton(
                                isFocused = id in focused,
                                onToggle = { toggle(id) },
                                modifier = Modifier.testTag("related_focus_" + id)
                            )
                        }
                    }
                }
                if (entries.size > 3) {
                    TextButton(onClick = { all = !all }) {
                        Text(
                            if (all) stringResource(R.string.related_less)
                            else stringResource(R.string.related_more, (entries.size - 3).formatDigits())
                        )
                    }
                }
            }
        }
    }
}
