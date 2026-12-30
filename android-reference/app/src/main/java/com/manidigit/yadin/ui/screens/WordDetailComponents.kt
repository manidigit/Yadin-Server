package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.model.DifficultyState
import com.manidigit.yadin.domain.model.LearningState
import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyRelationEntry
import com.manidigit.yadin.domain.model.WordDetail
import com.manidigit.yadin.domain.model.isTypicallyBidirectional
import com.manidigit.yadin.domain.model.toStringRes
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.ui.components.DifficultyBadge
import com.manidigit.yadin.ui.components.SpeakButton
import com.manidigit.yadin.ui.components.StageBadge
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.components.YadinSectionHeader
import com.manidigit.yadin.ui.components.YadinSelectableChip
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

@Composable
internal fun WordLearningStateCard(
    title: String,
    iconTint: Color,
    learning: LearningState?,
    difficulty: DifficultyState?
) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier.padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            YadinSectionHeader(
                title = title,
                icon = YadinIcons.leitnerBox,
                iconTint = iconTint
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(stringResource(R.string.word_stat_current_stage), color = colors.onSurfaceVariant)
                if (learning != null) {
                    StageBadge(stage = learning.stage)
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(stringResource(R.string.word_stat_difficulty_level), color = colors.onSurfaceVariant)
                if (difficulty != null) {
                    DifficultyBadge(difficulty = difficulty.current)
                }
            }
            val correctCount = difficulty?.consecutiveCorrect ?: 0
            val wrongCount = difficulty?.consecutiveWrong ?: 0
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(stringResource(R.string.word_stat_streak_counter), color = colors.onSurfaceVariant)
                val streakText = when {
                    correctCount > 0 -> stringResource(R.string.word_streak_correct_fmt, correctCount.formatDigits())
                    wrongCount > 0 -> stringResource(R.string.word_streak_wrong_fmt, wrongCount.formatDigits())
                    else -> stringResource(R.string.word_streak_none)
                }
                Text(
                    text = streakText,
                    fontWeight = FontWeight.Bold,
                    color = if (correctCount > 0) colors.success else if (wrongCount > 0) colors.error else colors.onSurfaceVariant
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(stringResource(R.string.word_stat_due_date), color = colors.onSurfaceVariant)
                val hasAlgoSchedule = learning?.nextReviewDay != null &&
                    ((learning.sm2Repetitions > 0) || (learning.fsrsReps > 0))
                val dueText = when {
                    hasAlgoSchedule -> learning?.nextReviewDay ?: ""
                    learning?.stage == Stage.LEARNED -> stringResource(R.string.word_due_permanent_memory)
                    learning?.nextReviewDay != null -> learning.nextReviewDay
                    learning != null -> stringResource(R.string.word_due_today)
                    else -> stringResource(R.string.word_not_in_review)
                }
                Text(
                    text = dueText,
                    fontWeight = FontWeight.Bold,
                    color = if (learning?.stage == Stage.LEARNED && !hasAlgoSchedule) colors.success else colors.primary
                )
            }
        }
    }
}

@Composable
internal fun RelationItemRow(
    relation: VocabularyRelationEntry,
    onOpenRelated: () -> Unit,
    onDelete: (() -> Unit)? = null
) {
    val colors = LocalYadinColors.current
    val sourceLabel = when (relation.source.uppercase()) {
        "ADMIN" -> stringResource(R.string.relation_source_admin)
        "USER" -> stringResource(R.string.relation_source_user)
        else -> stringResource(R.string.relation_source_seed)
    }
    val directionLabel = when {
        relation.isBidirectional -> stringResource(R.string.relation_direction_bidirectional)
        relation.isIncoming -> stringResource(R.string.relation_direction_incoming)
        else -> stringResource(R.string.relation_direction_outgoing)
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(colors.surfaceVariant.copy(alpha = 0.45f))
            .border(1.dp, colors.outline.copy(alpha = 0.25f), RoundedCornerShape(10.dp))
            .clickable { onOpenRelated() }
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Text(
                    text = stringResource(relation.relationType.toStringRes()),
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    color = colors.accentPurple,
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .background(colors.accentPurple.copy(alpha = 0.14f))
                        .padding(horizontal = 6.dp, vertical = 2.dp)
                )
                Text(
                    text = directionLabel,
                    style = MaterialTheme.typography.labelSmall,
                    fontSize = 10.sp,
                    color = colors.onSurfaceVariant
                )
                Text(
                    text = sourceLabel,
                    style = MaterialTheme.typography.labelSmall,
                    fontSize = 10.sp,
                    color = colors.primary
                )
            }

            if (relation.relatedSourceText.isNotBlank()) {
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                    Text(
                        text = relation.relatedSourceText,
                        style = MaterialTheme.typography.bodyLarge.copy(textDirection = TextDirection.Ltr),
                        fontWeight = FontWeight.Bold,
                        color = colors.onSurface
                    )
                }
            }
            val translationPreview = relation.relatedTranslationPreview.orEmpty()
            if (translationPreview.isNotBlank()) {
                Text(
                    text = translationPreview,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.primary
                )
            }
            if (!relation.note.isNullOrBlank()) {
                Text(
                    text = relation.note,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.onSurfaceVariant,
                    fontSize = 11.sp
                )
            }
        }

        Row(verticalAlignment = Alignment.CenterVertically) {
            if (relation.relatedSourceText.isNotBlank() && !TextUtilities.isRtlText(relation.relatedSourceText)) {
                SpeakButton(text = relation.relatedSourceText, languageCode = "es")
            }
            if (onDelete != null) {
                IconButton(
                    onClick = onDelete,
                    modifier = Modifier.testTag("delete_relation_${relation.id}")
                ) {
                    Icon(
                        imageVector = YadinIcons.delete,
                        contentDescription = stringResource(R.string.relation_delete_cd),
                        tint = colors.error,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun AddWordRelationDialog(
    currentConceptId: String,
    onDismiss: () -> Unit,
    onSearchCandidates: suspend (String, String) -> List<WordDetail>,
    onConfirm: (targetConceptId: String, relationType: RelationType, isBidirectional: Boolean, note: String?) -> Unit
) {
    val colors = LocalYadinColors.current
    var searchQuery by remember { mutableStateOf("") }
    var candidates by remember { mutableStateOf<List<WordDetail>>(emptyList()) }
    var selectedCandidate by remember { mutableStateOf<WordDetail?>(null) }
    var selectedType by remember { mutableStateOf(RelationType.SYNONYM) }
    var isBidirectional by remember { mutableStateOf(RelationType.SYNONYM.isTypicallyBidirectional()) }
    var note by remember { mutableStateOf("") }

    LaunchedEffect(searchQuery, currentConceptId) {
        val trimmed = searchQuery.trim()
        candidates = if (trimmed.length >= 2) {
            onSearchCandidates(trimmed, currentConceptId)
        } else {
            emptyList()
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = stringResource(R.string.relation_add_dialog_title),
                fontWeight = FontWeight.Bold,
                style = MaterialTheme.typography.titleMedium
            )
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 430.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = {
                        searchQuery = it
                        selectedCandidate = null
                    },
                    label = { Text(stringResource(R.string.relation_search_target_label)) },
                    placeholder = { Text(stringResource(R.string.relation_search_target_placeholder)) },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("add_relation_search_input")
                )

                if (selectedCandidate != null) {
                    val chosen = selectedCandidate!!
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(colors.primary.copy(alpha = 0.14f))
                            .border(1.dp, colors.primary, RoundedCornerShape(8.dp))
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = chosen.sourceContent.text,
                                fontWeight = FontWeight.Bold,
                                color = colors.onSurface
                            )
                            Text(
                                text = chosen.targetContents.joinToString("، ") { it.text },
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.primary
                            )
                        }
                        IconButton(onClick = { selectedCandidate = null }) {
                            Icon(YadinIcons.clear, contentDescription = stringResource(R.string.action_clear))
                        }
                    }
                } else if (searchQuery.trim().length >= 2) {
                    if (candidates.isEmpty()) {
                        Text(
                            text = stringResource(R.string.relation_no_search_results),
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.onSurfaceVariant
                        )
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            candidates.take(8).forEach { candidate ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(colors.surfaceVariant.copy(alpha = 0.5f))
                                        .clickable { selectedCandidate = candidate }
                                        .padding(horizontal = 10.dp, vertical = 8.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = candidate.sourceContent.text,
                                            fontWeight = FontWeight.SemiBold,
                                            color = colors.onSurface
                                        )
                                        Text(
                                            text = candidate.targetContents.joinToString("، ") { it.text },
                                            style = MaterialTheme.typography.bodySmall,
                                            color = colors.primary,
                                            maxLines = 1
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                Text(
                    text = stringResource(R.string.relation_type_label),
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    RelationType.entries.forEach { relType ->
                        val isSelected = selectedType == relType
                        YadinSelectableChip(
                            text = stringResource(relType.toStringRes()),
                            isSelected = isSelected,
                            accentColor = colors.accentPurple,
                            preserveAccentWhenUnselected = true,
                            fontSize = 11.sp,
                            onClick = {
                                selectedType = relType
                                isBidirectional = relType.isTypicallyBidirectional()
                            }
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = stringResource(R.string.relation_bidirectional_label),
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.weight(1f)
                    )
                    Switch(
                        checked = isBidirectional,
                        onCheckedChange = { isBidirectional = it }
                    )
                }

                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it },
                    label = { Text(stringResource(R.string.relation_note_label)) },
                    placeholder = { Text(stringResource(R.string.relation_note_placeholder)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val target = selectedCandidate ?: return@Button
                    onConfirm(target.concept.id, selectedType, isBidirectional, note.trim().ifEmpty { null })
                },
                enabled = selectedCandidate != null
            ) {
                Text(stringResource(R.string.relation_add_btn), fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(stringResource(R.string.action_cancel))
            }
        }
    )
}
