package com.manidigit.yadin.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.YadinIcons

@Composable
fun ExposedEntryTypeDropdown(
    selectedEntryType: EntryType?,
    onSelectEntryType: (EntryType?) -> Unit,
    modifier: Modifier = Modifier,
    label: String? = null
) {
    val colors = LocalYadinColors.current
    var expanded by remember { mutableStateOf(false) }

    val resolvedLabel = label ?: stringResource(R.string.review_setup_entry_type_label)
    val defaultAllText = stringResource(R.string.entry_type_all)

    val entryOptions = listOf(
        Triple(
            EntryType.WORD,
            stringResource(R.string.entry_type_word),
            YadinIcons.categoryBook
        ),
        Triple(
            EntryType.PHRASE,
            stringResource(R.string.entry_type_phrase),
            YadinIcons.hintLightbulb
        ),
        Triple(
            EntryType.SENTENCE,
            stringResource(R.string.entry_type_sentence),
            YadinIcons.contactSupport
        )
    )

    val selectedOption = entryOptions.firstOrNull { it.first == selectedEntryType }
    val displayText = selectedOption?.second ?: defaultAllText
    val icon = selectedOption?.third ?: YadinIcons.vocabTotal
    val isFilterActive = selectedEntryType != null

    val shape = RoundedCornerShape(12.dp)
    val bgColor = if (isFilterActive) colors.primary.copy(alpha = 0.10f) else colors.surface
    val borderColor = if (isFilterActive) colors.primary.copy(alpha = 0.55f) else colors.outline.copy(alpha = 0.25f)
    val accentColor = if (isFilterActive) colors.primary else colors.onSurfaceVariant

    Box(modifier = modifier) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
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
                        text = resolvedLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.onSurfaceVariant,
                        fontSize = 9.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = displayText,
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Bold,
                        color = if (isFilterActive) colors.primary else colors.onSurface,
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
                if (isFilterActive) {
                    Box(
                        modifier = Modifier
                            .size(22.dp)
                            .clip(RoundedCornerShape(6.dp))
                            .clickable { onSelectEntryType(null) },
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = YadinIcons.clear,
                            contentDescription = stringResource(R.string.category_clear_selection),
                            tint = colors.primary,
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
            DropdownMenuItem(
                text = {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(
                            imageVector = YadinIcons.vocabTotal,
                            contentDescription = null,
                            tint = colors.onSurfaceVariant,
                            modifier = Modifier.size(18.dp)
                        )
                        Text(
                            text = defaultAllText,
                            fontWeight = if (selectedEntryType == null) FontWeight.Bold else FontWeight.Normal,
                            color = if (selectedEntryType == null) colors.primary else colors.onSurface
                        )
                    }
                },
                onClick = {
                    onSelectEntryType(null)
                    expanded = false
                }
            )

            entryOptions.forEach { (type, typeLabel, typeIcon) ->
                val isSelected = type == selectedEntryType
                DropdownMenuItem(
                    text = {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                Icon(
                                    imageVector = typeIcon,
                                    contentDescription = null,
                                    tint = if (isSelected) colors.primary else colors.onSurfaceVariant,
                                    modifier = Modifier.size(18.dp)
                                )
                                Text(
                                    text = typeLabel,
                                    color = if (isSelected) colors.primary else colors.onSurface,
                                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal
                                )
                            }
                            if (isSelected) {
                                Icon(
                                    imageVector = YadinIcons.check,
                                    contentDescription = null,
                                    tint = colors.primary,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    },
                    onClick = {
                        onSelectEntryType(type)
                        expanded = false
                    }
                )
            }
        }
    }
}

@Composable
fun ExposedDifficultyDropdown(
    selectedDifficulty: VocabularyDifficulty,
    onSelectDifficulty: (VocabularyDifficulty) -> Unit,
    modifier: Modifier = Modifier,
    label: String? = null
) {
    val colors = LocalYadinColors.current
    var expanded by remember { mutableStateOf(false) }

    val resolvedLabel = label ?: stringResource(R.string.import_default_difficulty_label)

    val difficultyOptions = listOf(
        VocabularyDifficulty.EASY to stringResource(R.string.difficulty_easy),
        VocabularyDifficulty.MEDIUM to stringResource(R.string.difficulty_medium),
        VocabularyDifficulty.HARD to stringResource(R.string.difficulty_hard),
        VocabularyDifficulty.VERY_HARD to stringResource(R.string.difficulty_very_hard)
    )

    val displayText = difficultyOptions.firstOrNull { it.first == selectedDifficulty }?.second
        ?: stringResource(R.string.difficulty_easy)
    val icon = getDifficultyIcon(selectedDifficulty)
    val accentColor = getDifficultyColor(selectedDifficulty, colors)

    val shape = RoundedCornerShape(12.dp)
    val bgColor = accentColor.copy(alpha = 0.10f)
    val borderColor = accentColor.copy(alpha = 0.55f)

    Box(modifier = modifier) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .clip(shape)
                .background(bgColor)
                .border(1.2.dp, borderColor, shape)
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
                        text = resolvedLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.onSurfaceVariant,
                        fontSize = 9.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = displayText,
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Bold,
                        color = accentColor,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        fontSize = 11.5.sp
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

        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
            modifier = Modifier.background(colors.surface)
        ) {
            difficultyOptions.forEach { (diff, diffLabel) ->
                val isSelected = diff == selectedDifficulty
                val itemColor = getDifficultyColor(diff, colors)
                val itemIcon = getDifficultyIcon(diff)
                DropdownMenuItem(
                    text = {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                Icon(
                                    imageVector = itemIcon,
                                    contentDescription = null,
                                    tint = itemColor,
                                    modifier = Modifier.size(18.dp)
                                )
                                Text(
                                    text = diffLabel,
                                    color = if (isSelected) itemColor else colors.onSurface,
                                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal
                                )
                            }
                            if (isSelected) {
                                Icon(
                                    imageVector = YadinIcons.check,
                                    contentDescription = null,
                                    tint = itemColor,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    },
                    onClick = {
                        onSelectDifficulty(diff)
                        expanded = false
                    }
                )
            }
        }
    }
}
