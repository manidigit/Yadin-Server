package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Category
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.model.WordDetail
import com.manidigit.yadin.domain.model.toStringRes
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.components.YadinScreenHeader
import com.manidigit.yadin.ui.components.YadinSelectableChip
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AddEditWordScreen(
    initialWord: WordDetail? = null,
    categories: List<Category>,
    languageDirection: CardDirection = CardDirection.NORMAL,
    isAdmin: Boolean = false,
    onSave: (sourceText: String, translations: List<String>, categoryId: String?, note: String?, categoryIds: List<String>, grammarRole: GrammarRole?, isNegative: Boolean, onError: (String) -> Unit) -> Unit,
    onSaveAdminGlobalEsWord: ((conceptId: String, sourceText: String, translations: List<String>, categoryId: String?, note: String?, categoryIds: List<String>, grammarRole: GrammarRole?, isNegative: Boolean, defaultDifficulty: VocabularyDifficulty?, priorityStage: Int?, clearPriorityStage: Boolean, onError: (String) -> Unit) -> Unit)? = null,
    onSaveAdminGlobalFaMetadata: ((faConceptId: String, defaultDifficulty: VocabularyDifficulty, priorityStage: Int?, grammarRole: GrammarRole?, isNegative: Boolean, primaryCategoryId: String?, onError: (String) -> Unit) -> Unit)? = null,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current

    val isFaConcept = initialWord?.sourceContent?.languageCode.equals("fa", ignoreCase = true)
    val isGlobalConcept = initialWord?.concept?.scope.equals("global", ignoreCase = true)
    val isAdminFaMode = isAdmin && initialWord != null && isFaConcept && isGlobalConcept
    val isAdminEsMode = isAdmin && initialWord != null && !isFaConcept && isGlobalConcept

    val isNormal = (languageDirection == CardDirection.NORMAL)

    var sourceText by remember(initialWord, languageDirection, isAdminEsMode) {
        mutableStateOf(
            when {
                isAdminEsMode -> initialWord?.sourceContent?.text ?: ""
                isNormal -> initialWord?.sourceContent?.text ?: ""
                else -> initialWord?.targetContents?.joinToString("، ") { it.text } ?: ""
            }
        )
    }
    var translationsText by remember(initialWord, languageDirection, isAdminEsMode) {
        mutableStateOf(
            when {
                isAdminEsMode -> initialWord?.targetContents?.joinToString("، ") { it.text } ?: ""
                isNormal -> initialWord?.targetContents?.joinToString("، ") { it.text } ?: ""
                else -> initialWord?.sourceContent?.text ?: ""
            }
        )
    }
    var note by remember(initialWord, languageDirection, isAdminEsMode) {
        mutableStateOf(
            when {
                isAdminEsMode -> initialWord?.sourceContent?.note ?: ""
                isNormal -> initialWord?.sourceContent?.note ?: ""
                else -> initialWord?.targetContents?.firstOrNull { !it.note.isNullOrBlank() }?.note
                    ?: initialWord?.sourceContent?.note ?: ""
            }
        )
    }
    var selectedCategoryIds by remember(initialWord) {
        mutableStateOf(
            if (initialWord != null && initialWord.categories.isNotEmpty()) {
                initialWord.categories.map { it.id }.toSet()
            } else if (initialWord?.concept?.categoryId != null) {
                setOf(initialWord.concept.categoryId)
            } else {
                emptySet()
            }
        )
    }

    var selectedDifficulty by remember(initialWord, isAdminFaMode, isAdminEsMode) {
        mutableStateOf(
            if (isAdminFaMode) {
                initialWord?.reverseDifficulty?.current ?: VocabularyDifficulty.EASY
            } else {
                initialWord?.normalDifficulty?.current ?: VocabularyDifficulty.EASY
            }
        )
    }
    var stageText by remember(initialWord) {
        mutableStateOf(initialWord?.concept?.priorityStage?.toString() ?: "")
    }
    var selectedGrammarRole by remember(initialWord) {
        mutableStateOf(initialWord?.concept?.grammarRole)
    }
    var isNegative by remember(initialWord) {
        mutableStateOf(initialWord?.concept?.isNegative ?: false)
    }

    var errorMessage by remember { mutableStateOf<String?>(null) }
    var isSaving by remember { mutableStateOf(false) }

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
            YadinScreenHeader(
                title = when {
                    isAdminFaMode -> stringResource(R.string.word_edit_admin_fa_title)
                    isAdminEsMode -> stringResource(R.string.word_edit_admin_es_title)
                    initialWord != null -> stringResource(R.string.word_edit_title)
                    else -> stringResource(R.string.word_add_title)
                },
                onBack = onBack
            )

            if (isAdminFaMode && initialWord != null) {
                YadinCard(
                    modifier = Modifier.fillMaxWidth(),
                    backgroundColor = colors.surface
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = initialWord.sourceContent.text,
                            style = MaterialTheme.typography.headlineSmall.copy(textDirection = TextDirection.Rtl),
                            fontWeight = FontWeight.Bold,
                            color = colors.onSurface
                        )
                        val equivalentsText = initialWord.targetContents.joinToString(" / ") { it.text }
                        if (equivalentsText.isNotBlank()) {
                            Text(
                                text = equivalentsText,
                                style = MaterialTheme.typography.bodyMedium.copy(textDirection = TextDirection.Ltr),
                                color = colors.onSurfaceVariant
                            )
                        }
                        Text(
                            text = stringResource(R.string.word_admin_fa_readonly_text_hint),
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.primary,
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(colors.primary.copy(alpha = 0.08f))
                                .padding(horizontal = 10.dp, vertical = 6.dp)
                        )
                    }
                }
            } else {
                val useEsFirst = isAdminEsMode || isNormal
                val sourceLabel = if (useEsFirst) stringResource(R.string.word_source_label_es) else stringResource(R.string.word_source_label_fa)
                val sourcePlaceholder = if (useEsFirst) stringResource(R.string.word_source_placeholder_es) else stringResource(R.string.word_source_placeholder_fa)
                val targetLabel = if (useEsFirst) stringResource(R.string.word_target_label_fa) else stringResource(R.string.word_target_label_es)
                val targetPlaceholder = if (useEsFirst) stringResource(R.string.word_target_placeholder_fa) else stringResource(R.string.word_target_placeholder_es)

                OutlinedTextField(
                    value = sourceText,
                    onValueChange = {
                        sourceText = it
                        errorMessage = null
                    },
                    modifier = Modifier.fillMaxWidth(),
                    textStyle = LocalTextStyle.current.copy(textDirection = if (useEsFirst) TextDirection.Ltr else TextDirection.Rtl),
                    label = { Text(sourceLabel) },
                    placeholder = { Text(sourcePlaceholder) },
                    singleLine = true,
                    shape = RoundedCornerShape(dimensions.cornerMedium)
                )

                OutlinedTextField(
                    value = translationsText,
                    onValueChange = {
                        translationsText = it
                        errorMessage = null
                    },
                    modifier = Modifier.fillMaxWidth(),
                    textStyle = LocalTextStyle.current.copy(textDirection = if (useEsFirst) TextDirection.Rtl else TextDirection.Ltr),
                    label = { Text(targetLabel) },
                    placeholder = { Text(targetPlaceholder) },
                    shape = RoundedCornerShape(dimensions.cornerMedium)
                )
            }

            // Category chips (single selection for Admin FA, multi-selection otherwise)
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = stringResource(R.string.word_categories_label),
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.Bold,
                    color = colors.onSurface
                )
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    items(categories, key = { it.id }) { cat ->
                        val isSelected = selectedCategoryIds.contains(cat.id)
                        YadinSelectableChip(
                            text = cat.name,
                            isSelected = isSelected,
                            accentColor = colors.primary,
                            preserveAccentWhenUnselected = true,
                            fontSize = 12.sp,
                            onClick = {
                                selectedCategoryIds = if (isAdminFaMode) {
                                    if (isSelected) emptySet() else setOf(cat.id)
                                } else {
                                    if (isSelected) selectedCategoryIds - cat.id else selectedCategoryIds + cat.id
                                }
                            }
                        )
                    }
                }
            }

            if (isAdminFaMode || isAdminEsMode) {
                // Difficulty level selector
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = stringResource(R.string.word_admin_difficulty_label),
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Bold,
                        color = colors.onSurface
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        VocabularyDifficulty.entries.forEach { diff ->
                            val diffLabel = when (diff) {
                                VocabularyDifficulty.EASY -> stringResource(R.string.diff_easy)
                                VocabularyDifficulty.MEDIUM -> stringResource(R.string.diff_medium)
                                VocabularyDifficulty.HARD -> stringResource(R.string.diff_hard)
                                VocabularyDifficulty.VERY_HARD -> stringResource(R.string.diff_very_hard)
                            }
                            YadinSelectableChip(
                                text = diffLabel,
                                isSelected = selectedDifficulty == diff,
                                accentColor = colors.primary,
                                preserveAccentWhenUnselected = true,
                                fontSize = 12.sp,
                                onClick = { selectedDifficulty = diff }
                            )
                        }
                    }
                }

                // Priority stage (1..20)
                OutlinedTextField(
                    value = stageText,
                    onValueChange = { raw ->
                        stageText = raw.filter { it.isDigit() }.take(2)
                        errorMessage = null
                    },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text(stringResource(R.string.word_admin_stage_label)) },
                    placeholder = { Text(stringResource(R.string.word_admin_stage_placeholder)) },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    singleLine = true,
                    shape = RoundedCornerShape(dimensions.cornerMedium)
                )

                // Grammar Role selector
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = stringResource(R.string.word_admin_grammar_role_label),
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Bold,
                        color = colors.onSurface
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        GrammarRole.entries.forEach { role ->
                            YadinSelectableChip(
                                text = stringResource(role.toStringRes()),
                                isSelected = selectedGrammarRole == role,
                                accentColor = colors.accentPurple,
                                preserveAccentWhenUnselected = true,
                                fontSize = 12.sp,
                                onClick = {
                                    selectedGrammarRole = if (selectedGrammarRole == role) null else role
                                }
                            )
                        }
                    }
                }

                // Negative Toggle
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = stringResource(R.string.word_admin_is_negative_label),
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurface
                    )
                    Switch(
                        checked = isNegative,
                        onCheckedChange = { isNegative = it }
                    )
                }
            }

            if (!isAdminFaMode) {
                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text(stringResource(R.string.word_note_label)) },
                    placeholder = { Text(stringResource(R.string.word_note_placeholder)) },
                    minLines = 2,
                    shape = RoundedCornerShape(dimensions.cornerMedium)
                )
            }

            if (errorMessage != null) {
                Text(
                    text = errorMessage!!,
                    color = colors.error,
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.Bold
                )
            }
        }

        Button(
            onClick = {
                if (isSaving) return@Button
                if (isAdminFaMode && initialWord != null) {
                    val parsedStage = stageText.trim().takeIf { it.isNotEmpty() }?.toIntOrNull()
                    if (stageText.isNotBlank() && (parsedStage == null || parsedStage !in 1..20)) {
                        errorMessage = context.getString(R.string.word_admin_stage_placeholder)
                        return@Button
                    }
                    val handler = onSaveAdminGlobalFaMetadata
                    if (handler == null) {
                        errorMessage = context.getString(R.string.err_library_save_word)
                        return@Button
                    }
                    isSaving = true
                    errorMessage = null
                    handler(
                        initialWord.concept.id,
                        selectedDifficulty,
                        parsedStage,
                        selectedGrammarRole,
                        isNegative,
                        selectedCategoryIds.firstOrNull()
                    ) { err ->
                        isSaving = false
                        errorMessage = err
                    }
                } else {
                    val useEsFirst = isAdminEsMode || isNormal
                    val cleanSrc = sourceText.trim()
                    val translationsList = if (useEsFirst) {
                        translationsText.split("،", ",", "\n")
                            .map { it.trim() }
                            .filter { it.isNotEmpty() }
                    } else {
                        listOf(translationsText.trim()).filter { it.isNotEmpty() }
                    }

                    if (cleanSrc.isEmpty()) {
                        errorMessage = context.getString(R.string.word_error_empty_source)
                    } else if (translationsList.isEmpty()) {
                        errorMessage = context.getString(R.string.word_error_empty_target)
                    } else if (isAdminEsMode && initialWord != null) {
                        val parsedStage = stageText.trim().takeIf { it.isNotEmpty() }?.toIntOrNull()
                        if (stageText.isNotBlank() && (parsedStage == null || parsedStage !in 1..20)) {
                            errorMessage = context.getString(R.string.word_admin_stage_placeholder)
                            return@Button
                        }
                        val handler = onSaveAdminGlobalEsWord
                        if (handler == null) {
                            errorMessage = context.getString(R.string.err_library_save_word)
                            return@Button
                        }
                        isSaving = true
                        errorMessage = null
                        val finalSrc = TextUtilities.normalizeSpanishPunctuation(cleanSrc).first
                        handler(
                            initialWord.concept.id,
                            finalSrc,
                            translationsList,
                            selectedCategoryIds.firstOrNull(),
                            note.trim().ifEmpty { null },
                            selectedCategoryIds.toList(),
                            selectedGrammarRole,
                            isNegative,
                            selectedDifficulty,
                            parsedStage,
                            stageText.isBlank()
                        ) { err ->
                            isSaving = false
                            errorMessage = err
                        }
                    } else {
                        isSaving = true
                        errorMessage = null
                        val finalSrc = if (isNormal) TextUtilities.normalizeSpanishPunctuation(cleanSrc).first else cleanSrc
                        val finalTrans = translationsList.map { trans ->
                            if (!isNormal) TextUtilities.normalizeSpanishPunctuation(trans).first else trans
                        }
                        onSave(
                            finalSrc,
                            finalTrans,
                            selectedCategoryIds.firstOrNull(),
                            note.trim().ifEmpty { null },
                            selectedCategoryIds.toList(),
                            initialWord?.concept?.grammarRole,
                            initialWord?.concept?.isNegative ?: false
                        ) { err ->
                            isSaving = false
                            errorMessage = err
                        }
                    }
                }
            },
            enabled = !isSaving,
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp)
                .testTag("add_edit_save_button"),
            shape = RoundedCornerShape(dimensions.cornerMedium),
            colors = ButtonDefaults.buttonColors(
                containerColor = colors.primary,
                contentColor = colors.onPrimary
            )
        ) {
            Icon(YadinIcons.save, contentDescription = null, modifier = Modifier.size(20.dp))
            Spacer(modifier = Modifier.width(8.dp))
            Text(stringResource(R.string.word_save_leitner), fontWeight = FontWeight.Bold)
        }
    }
}
