package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.model.LanguageConstants
import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.WordDetail
import com.manidigit.yadin.domain.model.displaySpecificityRank
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.ui.components.FocusStarButton
import com.manidigit.yadin.ui.components.SpeakButton
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.components.YadinScreenHeader
import com.manidigit.yadin.ui.components.YadinSectionHeader
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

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
                            LanguageConstants.DEFAULT_SOURCE_LANGUAGE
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
            if (!isFaSourceConcept) {
                WordLearningStateCard(
                    title = stringResource(R.string.word_learning_normal_header),
                    iconTint = colors.primary,
                    learning = word.normalLearning,
                    difficulty = word.normalDifficulty
                )
            }

            // Learning State (Reverse Direction: fa -> es)
            WordLearningStateCard(
                title = stringResource(R.string.word_learning_reverse_header),
                iconTint = colors.accentPurple,
                learning = word.reverseLearning,
                difficulty = word.reverseDifficulty
            )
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
