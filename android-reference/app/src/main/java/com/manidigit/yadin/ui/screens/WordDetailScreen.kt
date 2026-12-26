package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import com.manidigit.yadin.ui.components.YadinSectionHeader
import com.manidigit.yadin.ui.theme.YadinIcons
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.model.WordDetail
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.ui.components.DifficultyBadge
import com.manidigit.yadin.ui.components.SpeakButton
import com.manidigit.yadin.ui.components.StageBadge
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.components.YadinScreenHeader
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.util.formatDigits
import androidx.compose.foundation.border

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.platform.testTag
import com.manidigit.yadin.domain.model.displaySpecificityRank
import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.VocabularyRelationEntry
import com.manidigit.yadin.domain.model.isTypicallyBidirectional
import com.manidigit.yadin.domain.model.toStringRes
import com.manidigit.yadin.ui.components.FocusStarButton
import com.manidigit.yadin.ui.components.YadinSelectableChip

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun WordDetailScreen(
    word: WordDetail?,
    onBack: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
    onReactivate: (() -> Unit)? = null,
    onToggleFocus: (String) -> Unit = {},
    onSelectRelatedWord: (String) -> Unit = {},
    onSearchRelationCandidates: suspend (String, String) -> List<WordDetail> = { _, _ -> emptyList() },
    onAddUserRelation: (String, RelationType, Boolean, String?) -> Unit = { _, _, _, _ -> },
    onDeleteRelation: (String) -> Unit = {},
    studyPreview: Boolean = false,
    isAdmin: Boolean = false
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current
    var showDeleteDialog by remember { mutableStateOf(false) }
    var showAddRelationDialog by remember { mutableStateOf(false) }

    if (showDeleteDialog) {
        AlertDialog(
            onDismissRequest = { showDeleteDialog = false },
            title = { Text(stringResource(R.string.word_delete_dialog_title), fontWeight = FontWeight.Bold) },
            text = { Text(stringResource(R.string.word_delete_dialog_msg)) },
            confirmButton = {
                TextButton(
                    onClick = {
                        showDeleteDialog = false
                        onDelete()
                    }
                ) {
                    Text(stringResource(R.string.word_btn_delete), color = colors.error, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteDialog = false }) {
                    Text(stringResource(R.string.action_cancel))
                }
            }
        )
    }

    if (word == null) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(colors.background),
            contentAlignment = Alignment.Center
        ) {
            Text(stringResource(R.string.word_not_found), color = colors.onSurface)
        }
        return
    }

    if (showAddRelationDialog) {
        AddWordRelationDialog(
            currentConceptId = word.concept.id,
            onDismiss = { showAddRelationDialog = false },
            onSearchCandidates = onSearchRelationCandidates,
            onConfirm = { targetId, type, bidirectional, note ->
                showAddRelationDialog = false
                onAddUserRelation(targetId, type, bidirectional, note)
            }
        )
    }

    val isFaSourceConcept = word.sourceContent.languageCode.equals("fa", ignoreCase = true)
    val isGlobalOrFaConcept = word.concept.scope.equals("global", ignoreCase = true) || isFaSourceConcept
    val isReadOnlyConcept = isGlobalOrFaConcept && !isAdmin
    val isEditableWord = !studyPreview && (!isGlobalOrFaConcept || isAdmin)
    val isDeletableWord = !studyPreview && !isGlobalOrFaConcept

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(dimensions.screenPadding),
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Standardized Header
            YadinScreenHeader(
                title = stringResource(R.string.word_detail_title),
                onBack = onBack,
                trailingContent = {
                    if (!word.concept.active) {
                        Text(
                            text = stringResource(R.string.word_status_inactive),
                            color = colors.error,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .background(colors.error.copy(alpha = 0.15f))
                                .border(1.dp, colors.error.copy(alpha = 0.35f), RoundedCornerShape(6.dp))
                                .padding(horizontal = 8.dp, vertical = 4.dp)
                        )
                    }
                    FocusStarButton(
                        isFocused = word.isFocused,
                        onToggle = { onToggleFocus(word.concept.id) },
                        modifier = Modifier.testTag("word_detail_focus_button")
                    )
                    if (isDeletableWord) IconButton(
                        onClick = { showDeleteDialog = true },
                        modifier = Modifier
                            .size(48.dp)
                            .clip(CircleShape)
                            .background(colors.error.copy(alpha = 0.12f))
                            .border(1.dp, colors.error.copy(alpha = 0.3f), CircleShape)
                    ) {
                        Icon(
                            imageVector = YadinIcons.delete,
                            contentDescription = stringResource(R.string.action_delete),
                            tint = colors.error,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
            )

            // Inactive Word Alert Banner
            if (!word.concept.active) {
                YadinCard(
                    modifier = Modifier.fillMaxWidth(),
                    backgroundColor = colors.error.copy(alpha = 0.1f)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = stringResource(R.string.word_trash_banner_title),
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                                color = colors.error
                            )
                            Text(
                                text = stringResource(R.string.word_trash_banner_desc),
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.onSurfaceVariant
                            )
                        }
                        if (onReactivate != null) {
                            Button(
                                onClick = onReactivate,
                                shape = RoundedCornerShape(8.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = colors.success,
                                    contentColor = colors.onSuccess
                                )
                            ) {
                                Text(stringResource(R.string.word_btn_restore_activate), fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            // Word Hero Card
            YadinCard(
                modifier = Modifier.fillMaxWidth(),
                backgroundColor = colors.surface
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        val isSourceLtr = (word.sourceContent.languageCode != "fa") && !TextUtilities.isRtlText(word.sourceContent.text)
                        CompositionLocalProvider(LocalLayoutDirection provides (if (isSourceLtr) LayoutDirection.Ltr else LayoutDirection.Rtl)) {
                            Text(
                                text = word.sourceContent.text,
                                style = MaterialTheme.typography.headlineLarge.copy(textDirection = if (isSourceLtr) TextDirection.Ltr else TextDirection.Rtl),
                                fontWeight = FontWeight.Bold,
                                color = colors.onSurface
                            )
                        }
                        val isFaSource = word.sourceContent.languageCode.equals("fa", ignoreCase = true)
                        val heroSpeakText = if (isFaSource) {
                            word.targetContents.firstOrNull { !it.languageCode.equals("fa", ignoreCase = true) && it.text.isNotBlank() }?.text.orEmpty()
                        } else {
                            word.sourceContent.text
                        }
                        val heroSpeakLang = if (isFaSource) {
                            com.manidigit.yadin.domain.model.LanguageConstants.DEFAULT_SOURCE_LANGUAGE
                        } else {
                            word.sourceContent.languageCode
                        }
                        if (heroSpeakText.isNotBlank()) {
                            SpeakButton(
                                text = heroSpeakText,
                                languageCode = heroSpeakLang
                            )
                        }
                    }

                    if (!studyPreview && isGlobalOrFaConcept) {
                        Text(
                            text = stringResource(
                                if (isReadOnlyConcept) R.string.word_readonly_bilingual_badge
                                else R.string.word_readonly_admin_global_hint
                            ),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = if (isReadOnlyConcept) colors.onSurfaceVariant else colors.primary,
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(
                                    if (isReadOnlyConcept) colors.surfaceVariant.copy(alpha = 0.5f)
                                    else colors.primary.copy(alpha = 0.12f)
                                )
                                .padding(horizontal = 8.dp, vertical = 3.dp)
                        )
                    }

                    if (word.isFocused || word.categories.isNotEmpty()) {
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            if (word.isFocused) {
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(colors.warning.copy(alpha = 0.14f))
                                        .border(1.dp, colors.warning.copy(alpha = 0.38f), RoundedCornerShape(8.dp))
                                        .padding(horizontal = 8.dp, vertical = 3.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Icon(
                                        imageVector = YadinIcons.starFilled,
                                        contentDescription = null,
                                        tint = colors.warning,
                                        modifier = Modifier.size(12.dp)
                                    )
                                    Text(
                                        text = stringResource(R.string.focus_pool_active_badge),
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Bold,
                                        color = colors.warning
                                    )
                                }
                            }
                            word.categories.forEach { cat ->
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(colors.primary.copy(alpha = 0.12f))
                                        .border(1.dp, colors.primary.copy(alpha = 0.30f), RoundedCornerShape(8.dp))
                                        .padding(horizontal = 10.dp, vertical = 4.dp)
                                ) {
                                    Text(
                                        text = cat.name,
                                        style = MaterialTheme.typography.bodySmall,
                                        fontWeight = FontWeight.SemiBold,
                                        color = colors.primary
                                    )
                                }
                            }
                        }
                    }

                    if (!word.focusNote.isNullOrBlank()) {
                        Text(
                            text = "${stringResource(R.string.word_focus_note_label)}: ${word.focusNote}",
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.warning
                        )
                    }
                }
            }

            // Translations Card
            YadinCard(
                modifier = Modifier.fillMaxWidth(),
                backgroundColor = colors.surface
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    YadinSectionHeader(
                        title = stringResource(
                            if (isFaSourceConcept) R.string.word_target_translations_header_es
                            else R.string.word_target_translations_header
                        ),
                        icon = YadinIcons.languageDirection,
                        iconTint = colors.primary
                    )
                    word.targetContents.forEach { content ->
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(2.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Row(
                                    modifier = Modifier.weight(1f),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(6.dp)
                                            .clip(CircleShape)
                                            .background(colors.primary)
                                    )
                                    val isTargetLtr = (content.languageCode != "fa") && !TextUtilities.isRtlText(content.text)
                                    CompositionLocalProvider(LocalLayoutDirection provides (if (isTargetLtr) LayoutDirection.Ltr else LayoutDirection.Rtl)) {
                                        Text(
                                            text = content.text,
                                            style = MaterialTheme.typography.bodyLarge.copy(textDirection = if (isTargetLtr) TextDirection.Ltr else TextDirection.Rtl),
                                            fontWeight = FontWeight.SemiBold,
                                            color = colors.onSurface
                                        )
                                    }
                                }
                                SpeakButton(
                                    text = content.text,
                                    languageCode = content.languageCode.ifBlank { "fa" }
                                )
                            }
                            val perItemNote = content.note?.trim()?.takeIf { it.isNotEmpty() }
                            if (perItemNote != null && (isFaSourceConcept || perItemNote != word.sourceContent.note?.trim())) {
                                val isNoteLtr = !TextUtilities.isRtlText(perItemNote)
                                Text(
                                    text = perItemNote,
                                    style = MaterialTheme.typography.bodySmall.copy(
                                        textDirection = if (isNoteLtr) TextDirection.Ltr else TextDirection.Rtl
                                    ),
                                    color = colors.onSurfaceVariant,
                                    modifier = Modifier.padding(start = 14.dp)
                                )
                            }
                        }
                    }

                    if (!isFaSourceConcept && !word.sourceContent.note.isNullOrBlank()) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = stringResource(R.string.word_notes_header),
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.onSurfaceVariant
                        )
                        Text(
                            text = word.sourceContent.note,
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.onSurface
                        )
                    }
                }
            }

            // Related Words & Concept Relations Card
            YadinCard(
                modifier = Modifier.fillMaxWidth(),
                backgroundColor = colors.surface
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    YadinSectionHeader(
                        title = if (word.relations.isNotEmpty()) {
                            stringResource(R.string.relation_section_count_fmt, word.relations.size.formatDigits())
                        } else {
                            stringResource(R.string.relation_section_title)
                        },
                        icon = YadinIcons.linkRelation,
                        iconTint = colors.accentPurple,
                        trailingContent = {
                            if (!studyPreview) TextButton(
                                onClick = { showAddRelationDialog = true },
                                modifier = Modifier.testTag("word_detail_add_relation_button")
                            ) {
                                Icon(YadinIcons.add, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(
                                    text = stringResource(R.string.relation_add_btn),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    )

                    if (word.relations.isEmpty()) {
                        Text(
                            text = stringResource(R.string.relation_empty_desc),
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.onSurfaceVariant
                        )
                    } else {
                        word.relations.sortedBy { it.relationType.displaySpecificityRank() }.forEach { rel ->
                            val relatedConceptId = if (rel.isIncoming) rel.sourceConceptId else rel.targetConceptId
                            RelationItemRow(
                                relation = rel,
                                onOpenRelated = {
                                    if (relatedConceptId.isNotBlank()) {
                                        onSelectRelatedWord(relatedConceptId)
                                    }
                                },
                                onDelete = if (!studyPreview && rel.source.equals("USER", ignoreCase = true) && rel.id.isNotBlank()) {
                                    { onDeleteRelation(rel.id) }
                                } else null
                            )
                        }
                    }
                }
            }

            // Learning State (Normal Direction: es -> fa) — hidden for standalone FA prompts
            if (!isFaSourceConcept) YadinCard(
                modifier = Modifier.fillMaxWidth(),
                backgroundColor = colors.surface
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    YadinSectionHeader(
                        title = stringResource(R.string.word_learning_normal_header),
                        icon = YadinIcons.leitnerBox,
                        iconTint = colors.primary
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(stringResource(R.string.word_stat_current_stage), color = colors.onSurfaceVariant)
                        word.normalLearning?.stage?.let { StageBadge(stage = it) }
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(stringResource(R.string.word_stat_difficulty_level), color = colors.onSurfaceVariant)
                        word.normalDifficulty?.current?.let { DifficultyBadge(difficulty = it) }
                    }
                    val normCorrect = word.normalDifficulty?.consecutiveCorrect ?: 0
                    val normWrong = word.normalDifficulty?.consecutiveWrong ?: 0
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(stringResource(R.string.word_stat_streak_counter), color = colors.onSurfaceVariant)
                        val text = when {
                            normCorrect > 0 -> stringResource(R.string.word_streak_correct_fmt, normCorrect.formatDigits())
                            normWrong > 0 -> stringResource(R.string.word_streak_wrong_fmt, normWrong.formatDigits())
                            else -> stringResource(R.string.word_streak_none)
                        }
                        Text(
                            text = text,
                            fontWeight = FontWeight.Bold,
                            color = if (normCorrect > 0) colors.success else if (normWrong > 0) colors.error else colors.onSurfaceVariant
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(stringResource(R.string.word_stat_due_date), color = colors.onSurfaceVariant)
                        val normalHasAlgoSchedule = word.normalLearning?.nextReviewDay != null &&
                            ((word.normalLearning.sm2Repetitions > 0) || (word.normalLearning.fsrsReps > 0))
                        val normalDueText = when {
                            normalHasAlgoSchedule -> word.normalLearning?.nextReviewDay ?: ""
                            word.normalLearning?.stage == com.manidigit.yadin.domain.model.Stage.LEARNED -> stringResource(R.string.word_due_permanent_memory)
                            word.normalLearning?.nextReviewDay != null -> word.normalLearning.nextReviewDay
                            word.normalLearning != null -> stringResource(R.string.word_due_today)
                            else -> stringResource(R.string.word_not_in_review)
                        }
                        Text(
                            text = normalDueText,
                            fontWeight = FontWeight.Bold,
                            color = if (word.normalLearning?.stage == com.manidigit.yadin.domain.model.Stage.LEARNED && !normalHasAlgoSchedule) colors.success else colors.primary
                        )
                    }
                }
            }

            // Learning State (Reverse Direction: fa -> es)
            YadinCard(
                modifier = Modifier.fillMaxWidth(),
                backgroundColor = colors.surface
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    YadinSectionHeader(
                        title = stringResource(R.string.word_learning_reverse_header),
                        icon = YadinIcons.leitnerBox,
                        iconTint = colors.accentPurple
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(stringResource(R.string.word_stat_current_stage), color = colors.onSurfaceVariant)
                        word.reverseLearning?.stage?.let { StageBadge(stage = it) }
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(stringResource(R.string.word_stat_difficulty_level), color = colors.onSurfaceVariant)
                        word.reverseDifficulty?.current?.let { DifficultyBadge(difficulty = it) }
                    }
                    val revCorrect = word.reverseDifficulty?.consecutiveCorrect ?: 0
                    val revWrong = word.reverseDifficulty?.consecutiveWrong ?: 0
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(stringResource(R.string.word_stat_streak_counter), color = colors.onSurfaceVariant)
                        val text = when {
                            revCorrect > 0 -> stringResource(R.string.word_streak_correct_fmt, revCorrect.formatDigits())
                            revWrong > 0 -> stringResource(R.string.word_streak_wrong_fmt, revWrong.formatDigits())
                            else -> stringResource(R.string.word_streak_none)
                        }
                        Text(
                            text = text,
                            fontWeight = FontWeight.Bold,
                            color = if (revCorrect > 0) colors.success else if (revWrong > 0) colors.error else colors.onSurfaceVariant
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(stringResource(R.string.word_stat_due_date), color = colors.onSurfaceVariant)
                        val reverseHasAlgoSchedule = word.reverseLearning?.nextReviewDay != null &&
                            ((word.reverseLearning.sm2Repetitions > 0) || (word.reverseLearning.fsrsReps > 0))
                        val reverseDueText = when {
                            reverseHasAlgoSchedule -> word.reverseLearning?.nextReviewDay ?: ""
                            word.reverseLearning?.stage == com.manidigit.yadin.domain.model.Stage.LEARNED -> stringResource(R.string.word_due_permanent_memory)
                            word.reverseLearning?.nextReviewDay != null -> word.reverseLearning.nextReviewDay
                            word.reverseLearning != null -> stringResource(R.string.word_due_today)
                            else -> stringResource(R.string.word_not_in_review)
                        }
                        Text(
                            text = reverseDueText,
                            fontWeight = FontWeight.Bold,
                            color = if (word.reverseLearning?.stage == com.manidigit.yadin.domain.model.Stage.LEARNED && !reverseHasAlgoSchedule) colors.success else colors.primary
                        )
                    }
                }
            }
        }

        // Edit Button (for personal words or admin editing global catalog entries)
        if (isEditableWord) Button(
            onClick = onEdit,
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp)
                .testTag("word_detail_edit_button"),
            shape = RoundedCornerShape(dimensions.cornerMedium),
            colors = ButtonDefaults.buttonColors(
                containerColor = colors.primary,
                contentColor = colors.onPrimary
            )
        ) {
            Icon(YadinIcons.edit, contentDescription = null, modifier = Modifier.size(20.dp))
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = stringResource(
                    if (isGlobalOrFaConcept && isAdmin) R.string.word_btn_edit_admin_draft
                    else R.string.word_btn_edit
                ),
                fontWeight = FontWeight.Bold
            )
        }
    }
}

@Composable
private fun RelationItemRow(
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
private fun AddWordRelationDialog(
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
