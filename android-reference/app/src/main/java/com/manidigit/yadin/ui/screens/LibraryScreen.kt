package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.model.AuditReviewItem
import com.manidigit.yadin.domain.model.Category
import com.manidigit.yadin.domain.model.LibraryAuditReport
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.model.WordDetail
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.ui.components.DifficultyBadge
import com.manidigit.yadin.ui.components.ExposedCategoryDropdown
import com.manidigit.yadin.ui.components.FocusStarButton
import com.manidigit.yadin.ui.components.SpeakButton
import com.manidigit.yadin.ui.components.StageBadge
import com.manidigit.yadin.ui.components.VocabStatType
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.components.YadinScreenHeader
import com.manidigit.yadin.ui.components.YadinSelectableChip
import com.manidigit.yadin.ui.components.getDifficultyColor
import com.manidigit.yadin.ui.components.getDifficultyIcon
import com.manidigit.yadin.ui.components.getStageColor
import com.manidigit.yadin.ui.components.getStageIcon
import com.manidigit.yadin.ui.components.getVocabStatIcon
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

@Composable
fun LibraryScreen(
    words: List<WordDetail>,
    searchQuery: String,
    categories: List<Category>,
    selectedCategory: String?,
    selectedStage: Stage?,
    selectedDifficulty: com.manidigit.yadin.domain.model.VocabularyDifficulty? = null,
    showOnlyInactive: Boolean = false,
    focusedCount: Int = 0,
    onlyFocusedFilter: Boolean = false,
    hasMoreResults: Boolean = false,
    isLoadingMore: Boolean = false,
    isCatalogReady: Boolean = true,
    appLanguageDirection: com.manidigit.yadin.domain.model.CardDirection = com.manidigit.yadin.domain.model.CardDirection.NORMAL,
    onSearchChange: (String) -> Unit,
    onCategoryFilterChange: (String?) -> Unit,
    onStageFilterChange: (Stage?) -> Unit,
    onDifficultyFilterChange: (com.manidigit.yadin.domain.model.VocabularyDifficulty?) -> Unit = {},
    onInactiveFilterToggle: (Boolean) -> Unit = {},
    onFocusedFilterToggle: (Boolean) -> Unit = {},
    onToggleFocus: (String) -> Unit = {},
    onLoadMore: () -> Unit = {},
    onReactivateWord: ((String) -> Unit)? = null,
    onAddNewCategory: ((String) -> Unit)? = null,
    onEditCategory: ((String, String) -> Unit)? = null,
    onDeleteCategory: ((String) -> Unit)? = null,
    onSelectWord: (String) -> Unit,
    onAddWord: () -> Unit,
    onBatchImport: () -> Unit = {},
    canBatchImport: Boolean = true,
    isAuditing: Boolean = false,
    auditProgress: Float = 0f,
    auditReport: LibraryAuditReport? = null,
    onScanLibrary: () -> Unit = {},
    onApplyAuditFixes: ((List<AuditReviewItem>) -> Unit)? = null,
    onRunAuditAndMerge: () -> Unit = {},
    onClearAuditReport: () -> Unit = {},
    onBack: () -> Unit
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current

    var showAddOptionsDialog by remember { mutableStateOf(false) }
    var showAuditDialog by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = dimensions.screenPadding)
        ) {
            Spacer(modifier = Modifier.height(12.dp))

            // Standardized Header
            YadinScreenHeader(
                title = if (showOnlyInactive) stringResource(R.string.library_trash_title) else stringResource(R.string.library_title),
                subtitle = stringResource(R.string.library_loaded_words_count, words.size.formatDigits()),
                onBack = onBack,
                trailingContent = if (!showOnlyInactive) {
                    {
                        FilledTonalButton(
                            onClick = { showAuditDialog = true },
                            contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Icon(
                                imageVector = YadinIcons.smartAudit,
                                contentDescription = stringResource(R.string.library_audit_btn),
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = stringResource(R.string.library_audit_btn_text),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                } else null
            )

            Spacer(modifier = Modifier.height(10.dp))

            // Search Bar
            OutlinedTextField(
                value = searchQuery,
                onValueChange = onSearchChange,
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text(stringResource(R.string.library_search_placeholder)) },
                leadingIcon = {
                    Icon(YadinIcons.search, contentDescription = null, tint = colors.onSurfaceVariant)
                },
                trailingIcon = {
                    if (searchQuery.isNotEmpty()) {
                        IconButton(onClick = { onSearchChange("") }) {
                            Icon(YadinIcons.clear, contentDescription = stringResource(R.string.action_clear), tint = colors.onSurfaceVariant)
                        }
                    }
                },
                singleLine = true,
                shape = RoundedCornerShape(dimensions.cornerMedium)
            )

            Spacer(modifier = Modifier.height(8.dp))

            // Unified 2x2 Filter Grid (وضعیت، مرحله مرور، سطح سختی، دسته‌بندی موضوعی)
            val statusActiveLabel = stringResource(R.string.filter_status_active)
            val statusTrashLabel = stringResource(R.string.filter_status_trash)
            val stageAllLabel = stringResource(R.string.stage_all)
            val stageDailyLabel = stringResource(R.string.stage_daily)
            val stageWeeklyLabel = stringResource(R.string.stage_weekly)
            val stageMonthlyLabel = stringResource(R.string.stage_monthly)
            val stageLearnedLabel = stringResource(R.string.stage_learned)
            val diffAllLabel = stringResource(R.string.difficulty_all)
            val diffEasyLabel = stringResource(R.string.diff_easy)
            val diffMedLabel = stringResource(R.string.diff_medium)
            val diffHardLabel = stringResource(R.string.diff_hard)
            val diffVeryHardLabel = stringResource(R.string.diff_very_hard)

            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    // Filter 1: Status (وضعیت)
                    LibraryFilterDropdown(
                        label = stringResource(R.string.filter_status),
                        selectedOption = if (showOnlyInactive) statusTrashLabel else statusActiveLabel,
                        icon = if (showOnlyInactive) YadinIcons.delete else YadinIcons.statusSuccess,
                        isFilterActive = showOnlyInactive,
                        activeAccentColor = colors.error,
                        onClearFilter = if (showOnlyInactive) ({ onInactiveFilterToggle(false) }) else null,
                        options = listOf(
                            LibraryFilterOption(statusActiveLabel, YadinIcons.statusSuccess, colors.primary) { onInactiveFilterToggle(false) },
                            LibraryFilterOption(statusTrashLabel, YadinIcons.delete, colors.error) { onInactiveFilterToggle(true) }
                        ),
                        modifier = Modifier.weight(1f)
                    )

                    // Filter 2: Stage (مرحله مرور)
                    val currentStageLabel = when (selectedStage) {
                        Stage.DAILY -> stageDailyLabel
                        Stage.WEEKLY -> stageWeeklyLabel
                        Stage.MONTHLY -> stageMonthlyLabel
                        Stage.LEARNED -> stageLearnedLabel
                        null -> stageAllLabel
                    }
                    val stageIcon = if (selectedStage != null) getStageIcon(selectedStage) else getVocabStatIcon(VocabStatType.MASTERED)
                    val stageAccentColor = if (selectedStage != null) getStageColor(selectedStage, colors) else colors.primary

                    LibraryFilterDropdown(
                        label = stringResource(R.string.filter_stage),
                        selectedOption = currentStageLabel,
                        icon = stageIcon,
                        isFilterActive = selectedStage != null,
                        activeAccentColor = stageAccentColor,
                        onClearFilter = if (selectedStage != null) ({ onStageFilterChange(null) }) else null,
                        options = listOf(
                            LibraryFilterOption(stageAllLabel, getVocabStatIcon(VocabStatType.MASTERED), colors.primary) { onStageFilterChange(null) },
                            LibraryFilterOption(stageDailyLabel, getStageIcon(Stage.DAILY), getStageColor(Stage.DAILY, colors)) { onStageFilterChange(Stage.DAILY) },
                            LibraryFilterOption(stageWeeklyLabel, getStageIcon(Stage.WEEKLY), getStageColor(Stage.WEEKLY, colors)) { onStageFilterChange(Stage.WEEKLY) },
                            LibraryFilterOption(stageMonthlyLabel, getStageIcon(Stage.MONTHLY), getStageColor(Stage.MONTHLY, colors)) { onStageFilterChange(Stage.MONTHLY) },
                            LibraryFilterOption(stageLearnedLabel, getStageIcon(Stage.LEARNED), getStageColor(Stage.LEARNED, colors)) { onStageFilterChange(Stage.LEARNED) }
                        ),
                        modifier = Modifier.weight(1f)
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    // Filter 3: Difficulty (سطح سختی)
                    val currentDiffLabel = when (selectedDifficulty) {
                        com.manidigit.yadin.domain.model.VocabularyDifficulty.EASY -> diffEasyLabel
                        com.manidigit.yadin.domain.model.VocabularyDifficulty.MEDIUM -> diffMedLabel
                        com.manidigit.yadin.domain.model.VocabularyDifficulty.HARD -> diffHardLabel
                        com.manidigit.yadin.domain.model.VocabularyDifficulty.VERY_HARD -> diffVeryHardLabel
                        null -> diffAllLabel
                    }
                    val diffIcon = if (selectedDifficulty != null) getDifficultyIcon(selectedDifficulty) else getDifficultyIcon(VocabularyDifficulty.MEDIUM)
                    val diffAccentColor = if (selectedDifficulty != null) getDifficultyColor(selectedDifficulty, colors) else colors.primary

                    LibraryFilterDropdown(
                        label = stringResource(R.string.filter_difficulty),
                        selectedOption = currentDiffLabel,
                        icon = diffIcon,
                        isFilterActive = selectedDifficulty != null,
                        activeAccentColor = diffAccentColor,
                        onClearFilter = if (selectedDifficulty != null) ({ onDifficultyFilterChange(null) }) else null,
                        options = listOf(
                            LibraryFilterOption(
                                diffAllLabel,
                                getDifficultyIcon(VocabularyDifficulty.MEDIUM),
                                colors.primary
                            ) { onDifficultyFilterChange(null) },
                            LibraryFilterOption(
                                diffEasyLabel,
                                getDifficultyIcon(com.manidigit.yadin.domain.model.VocabularyDifficulty.EASY),
                                getDifficultyColor(com.manidigit.yadin.domain.model.VocabularyDifficulty.EASY, colors)
                            ) { onDifficultyFilterChange(com.manidigit.yadin.domain.model.VocabularyDifficulty.EASY) },
                            LibraryFilterOption(
                                diffMedLabel,
                                getDifficultyIcon(com.manidigit.yadin.domain.model.VocabularyDifficulty.MEDIUM),
                                getDifficultyColor(com.manidigit.yadin.domain.model.VocabularyDifficulty.MEDIUM, colors)
                            ) { onDifficultyFilterChange(com.manidigit.yadin.domain.model.VocabularyDifficulty.MEDIUM) },
                            LibraryFilterOption(
                                diffHardLabel,
                                getDifficultyIcon(com.manidigit.yadin.domain.model.VocabularyDifficulty.HARD),
                                getDifficultyColor(com.manidigit.yadin.domain.model.VocabularyDifficulty.HARD, colors)
                            ) { onDifficultyFilterChange(com.manidigit.yadin.domain.model.VocabularyDifficulty.HARD) },
                            LibraryFilterOption(
                                diffVeryHardLabel,
                                getDifficultyIcon(com.manidigit.yadin.domain.model.VocabularyDifficulty.VERY_HARD),
                                getDifficultyColor(com.manidigit.yadin.domain.model.VocabularyDifficulty.VERY_HARD, colors)
                            ) { onDifficultyFilterChange(com.manidigit.yadin.domain.model.VocabularyDifficulty.VERY_HARD) }
                        ),
                        modifier = Modifier.weight(1f)
                    )

                    // Filter 4: Category (دسته‌بندی موضوعی)
                    ExposedCategoryDropdown(
                        categories = categories,
                        selectedCategoryId = selectedCategory,
                        onSelectCategory = { onCategoryFilterChange(it) },
                        label = stringResource(R.string.category_label),
                        onAddNewCategory = onAddNewCategory,
                        onEditCategory = onEditCategory,
                        onDeleteCategory = onDeleteCategory,
                        modifier = Modifier.weight(1f)
                    )
                }

                // Quick Focus Pool Chip
                LazyRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    item {
                        YadinSelectableChip(
                            text = stringResource(R.string.focus_pool_chip_count_fmt, focusedCount.formatDigits()),
                            icon = if (onlyFocusedFilter) YadinIcons.starFilled else YadinIcons.starOutline,
                            isSelected = onlyFocusedFilter,
                            accentColor = colors.warning,
                            preserveAccentWhenUnselected = true,
                            highContrastSelection = true,
                            minHeight = 34.dp,
                            fontSize = 11.sp,
                            modifier = Modifier.testTag("library_filter_focus_chip"),
                            onClick = { onFocusedFilterToggle(!onlyFocusedFilter) }
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            // Word List
            if (words.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .weight(1f),
                    contentAlignment = Alignment.Center
                ) {
                    if (!showOnlyInactive && !isCatalogReady) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                            modifier = Modifier.padding(horizontal = 24.dp)
                        ) {
                            Text(
                                text = stringResource(R.string.stats_catalog_preparing_title),
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = colors.warning
                            )
                            Text(
                                text = stringResource(R.string.stats_catalog_preparing_desc),
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.onSurfaceVariant
                            )
                        }
                    } else {
                        Text(
                            text = if (showOnlyInactive) stringResource(R.string.library_empty_trash) else stringResource(R.string.library_empty_search),
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.onSurfaceVariant
                        )
                    }
                }
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(words, key = { it.concept.id }) { word ->
                        WordItemCard(
                            word = word,
                            direction = appLanguageDirection,
                            onClick = { onSelectWord(word.concept.id) },
                            onToggleFocus = { onToggleFocus(word.concept.id) },
                            onReactivate = if (!word.concept.active && onReactivateWord != null) {
                                { onReactivateWord(word.concept.id) }
                            } else null
                        )
                    }

                    if (hasMoreResults) {
                        item {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 12.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                if (isLoadingMore) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(28.dp),
                                        color = colors.primary,
                                        strokeWidth = 3.dp
                                    )
                                } else {
                                    androidx.compose.material3.OutlinedButton(
                                        onClick = onLoadMore,
                                        shape = RoundedCornerShape(dimensions.cornerMedium)
                                    ) {
                                        Text(stringResource(R.string.library_load_more))
                                    }
                                }
                            }
                        }
                    }

                    item {
                        Spacer(modifier = Modifier.height(76.dp))
                    }
                }
            }
        }

        // Floating Action Button
        FloatingActionButton(
            onClick = { showAddOptionsDialog = true },
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(20.dp),
            containerColor = colors.primary,
            contentColor = colors.onPrimary,
            shape = CircleShape
        ) {
            Icon(YadinIcons.add, contentDescription = stringResource(R.string.library_add_word))
        }

        // Dialog for adding single or batch
        if (showAddOptionsDialog) {
            AddWordChoiceDialog(
                onDismiss = { showAddOptionsDialog = false },
                onAddSingle = {
                    showAddOptionsDialog = false
                    onAddWord()
                },
                onAddBatch = {
                    showAddOptionsDialog = false
                    onBatchImport()
                },
                canBatchImport = canBatchImport
            )
        }

        // Dialog for audit & merge
        if (showAuditDialog) {
            LibraryAuditDialog(
                isAuditing = isAuditing,
                auditProgress = auditProgress,
                auditReport = auditReport,
                onDismiss = {
                    showAuditDialog = false
                    onClearAuditReport()
                },
                onScanLibrary = onScanLibrary,
                onApplyAuditFixes = { items ->
                    if (onApplyAuditFixes != null) {
                        onApplyAuditFixes(items)
                    } else {
                        onRunAuditAndMerge()
                    }
                }
            )
        }
    }
}

@Composable
fun WordItemCard(
    word: WordDetail,
    direction: com.manidigit.yadin.domain.model.CardDirection,
    onClick: () -> Unit,
    onToggleFocus: () -> Unit = {},
    onReactivate: (() -> Unit)? = null
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current

    val isReverse = direction == com.manidigit.yadin.domain.model.CardDirection.REVERSE
    val isFaConcept = word.sourceContent.languageCode.equals("fa", ignoreCase = true)
    val primaryTargetText = word.targetContents.joinToString("، ") { it.text }
    val primaryEsSpeakText = if (isFaConcept) {
        word.targetContents.firstOrNull { !it.languageCode.equals("fa", ignoreCase = true) && it.text.isNotBlank() }?.text
            ?: word.sourceContent.text.takeIf { !TextUtilities.isRtlText(it) }
            .orEmpty()
    } else {
        word.sourceContent.text
    }
    val displayPromptText = when {
        isFaConcept && isReverse -> word.sourceContent.text
        isReverse -> primaryTargetText.ifEmpty { stringResource(R.string.word_no_translation) }
        else -> word.sourceContent.text
    }
    val displayAnswerText = when {
        isFaConcept && isReverse -> primaryTargetText.ifEmpty { stringResource(R.string.word_no_translation) }
        isReverse -> word.sourceContent.text
        else -> primaryTargetText.ifEmpty { stringResource(R.string.word_no_translation) }
    }
    val (sourceFlag, targetFlag) = if (isReverse) {
        "🇮🇷" to "🇪🇸"
    } else {
        "🇪🇸" to "🇮🇷"
    }

    val activeLearning = if (isReverse) {
        word.reverseLearning
    } else {
        word.normalLearning
    }

    val activeDifficulty = if (isReverse) {
        word.reverseDifficulty
    } else {
        word.normalDifficulty
    }

    YadinCard(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(dimensions.cornerMedium))
            .clickable(onClick = onClick),
        backgroundColor = colors.surface
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            text = sourceFlag,
                            fontSize = 14.sp
                        )
                        val isPromptLtr = !TextUtilities.isRtlText(displayPromptText)
                        CompositionLocalProvider(LocalLayoutDirection provides (if (isPromptLtr) LayoutDirection.Ltr else LayoutDirection.Rtl)) {
                            Text(
                                text = displayPromptText,
                                style = MaterialTheme.typography.titleMedium.copy(textDirection = if (isPromptLtr) TextDirection.Ltr else TextDirection.Rtl),
                                fontWeight = FontWeight.Bold,
                                color = colors.onSurface
                            )
                        }
                    }

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (!word.concept.active) {
                            Text(
                                text = stringResource(R.string.word_status_deleted),
                                color = colors.error,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(4.dp))
                                    .background(colors.error.copy(alpha = 0.15f))
                                    .padding(horizontal = 6.dp, vertical = 2.dp)
                            )
                        } else {
                            activeLearning?.stage?.let { StageBadge(stage = it) }
                            activeDifficulty?.current?.let { DifficultyBadge(difficulty = it) }
                        }
                    }
                }

                Spacer(modifier = Modifier.height(4.dp))

                // Target Translation
                val isAnswerLtr = !TextUtilities.isRtlText(displayAnswerText)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = targetFlag,
                        fontSize = 14.sp
                    )
                    CompositionLocalProvider(LocalLayoutDirection provides (if (isAnswerLtr) LayoutDirection.Ltr else LayoutDirection.Rtl)) {
                        Text(
                            text = displayAnswerText,
                            style = MaterialTheme.typography.bodyMedium.copy(textDirection = if (isAnswerLtr) TextDirection.Ltr else TextDirection.Rtl),
                            color = colors.primary,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }

                if (!word.sourceContent.note.isNullOrBlank()) {
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(
                        text = word.sourceContent.note,
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.onSurfaceVariant,
                        fontSize = 11.sp,
                        maxLines = 1
                    )
                }
            }

            Spacer(modifier = Modifier.width(4.dp))

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(0.dp)
            ) {
                if (!word.concept.active && onReactivate != null) {
                    TextButton(
                        onClick = onReactivate,
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 8.dp, vertical = 4.dp)
                    ) {
                        Text(stringResource(R.string.action_restore), color = colors.success, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    }
                }
                FocusStarButton(
                    isFocused = word.isFocused,
                    onToggle = onToggleFocus,
                    modifier = Modifier.testTag("library_focus_${word.concept.id}")
                )
                if (primaryEsSpeakText.isNotBlank()) {
                    SpeakButton(
                        text = primaryEsSpeakText,
                        languageCode = com.manidigit.yadin.domain.model.LanguageConstants.DEFAULT_SOURCE_LANGUAGE
                    )
                }
            }
        }
    }
}

private data class LibraryFilterOption(
    val title: String,
    val icon: ImageVector,
    val tint: Color,
    val onSelect: () -> Unit
)

@Composable
private fun LibraryFilterDropdown(
    label: String,
    selectedOption: String,
    icon: ImageVector,
    isFilterActive: Boolean,
    activeAccentColor: Color,
    onClearFilter: (() -> Unit)? = null,
    options: List<LibraryFilterOption>,
    modifier: Modifier = Modifier
) {
    var expanded by remember { mutableStateOf(false) }
    val colors = LocalYadinColors.current

    val shape = RoundedCornerShape(12.dp)
    val bgColor = if (isFilterActive) activeAccentColor.copy(alpha = 0.10f) else colors.surface
    val borderColor = if (isFilterActive) activeAccentColor.copy(alpha = 0.55f) else colors.outline.copy(alpha = 0.25f)
    val accentColor = if (isFilterActive) activeAccentColor else colors.onSurfaceVariant

    Box(modifier = modifier) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(shape)
                .background(bgColor)
                .border(if (isFilterActive) 1.2.dp else 1.dp, borderColor, shape)
                .clickable { expanded = true }
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(
                modifier = Modifier.weight(1f),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = accentColor,
                    modifier = Modifier.size(18.dp)
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = label,
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.onSurfaceVariant,
                        fontSize = 9.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = selectedOption,
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Bold,
                        color = if (isFilterActive) activeAccentColor else colors.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        fontSize = 11.5.sp
                    )
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp)
            ) {
                if (isFilterActive && onClearFilter != null) {
                    Box(
                        modifier = Modifier
                            .size(22.dp)
                            .clip(RoundedCornerShape(6.dp))
                            .clickable { onClearFilter() },
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = YadinIcons.clear,
                            contentDescription = stringResource(R.string.action_clear),
                            tint = activeAccentColor,
                            modifier = Modifier.size(14.dp)
                        )
                    }
                }
                Icon(
                    imageVector = YadinIcons.dropdown,
                    contentDescription = null,
                    tint = accentColor,
                    modifier = Modifier.size(18.dp)
                )
            }
        }

        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
            modifier = Modifier.background(colors.surface)
        ) {
            options.forEach { option ->
                val isSelected = option.title == selectedOption
                DropdownMenuItem(
                    text = {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Icon(
                                    imageVector = option.icon,
                                    contentDescription = null,
                                    tint = if (isSelected) option.tint else colors.onSurfaceVariant,
                                    modifier = Modifier.size(18.dp)
                                )
                                Text(
                                    text = option.title,
                                    fontSize = 12.sp,
                                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                                    color = if (isSelected) option.tint else colors.onSurface
                                )
                            }
                            if (isSelected) {
                                Spacer(modifier = Modifier.width(8.dp))
                                Icon(
                                    imageVector = YadinIcons.check,
                                    contentDescription = null,
                                    tint = option.tint,
                                    modifier = Modifier.size(16.dp)
                                )
                            }
                        }
                    },
                    onClick = {
                        option.onSelect()
                        expanded = false
                    }
                )
            }
        }
    }
}
