package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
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
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.data.repository.BackupExportFormat
import com.manidigit.yadin.data.repository.BackupOptions
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.ui.components.VocabStatType
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.components.YadinSectionHeader
import com.manidigit.yadin.ui.components.YadinSelectableChip
import com.manidigit.yadin.ui.components.getDifficultyIcon
import com.manidigit.yadin.ui.components.getVocabStatIcon
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits
import java.io.File

@Composable
internal fun BackupExportTabContent(
    totalConcepts: Int,
    totalCategories: Int,
    backupOptions: BackupOptions,
    internalBackups: List<File>,
    isExcelSelected: Boolean,
    selectedFormat: BackupExportFormat,
    onSelectExcel: (Boolean) -> Unit,
    onUpdateBackupOptions: (BackupOptions) -> Unit,
    onToggleFullBackup: (Boolean) -> Unit,
    onToggleOption: (String, Boolean) -> Unit,
    onSaveToDevice: () -> Unit,
    onCreateBackup: () -> Unit,
    onShareBackupFile: ((File) -> Unit)?,
    onDeleteBackupFile: ((File) -> Unit)?
) {
    val colors = LocalYadinColors.current

    // 1. Stats Card
    YadinCard(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.backup_db_status_title),
                icon = YadinIcons.databaseStorage,
                iconTint = colors.primary
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                StatBox(
                    label = stringResource(R.string.backup_db_total_words),
                    value = totalConcepts.formatDigits(),
                    icon = getVocabStatIcon(VocabStatType.TOTAL),
                    modifier = Modifier.weight(1f)
                )
                StatBox(
                    label = stringResource(R.string.backup_db_categories),
                    value = totalCategories.formatDigits(),
                    icon = YadinIcons.categoryDefault,
                    modifier = Modifier.weight(1f)
                )
            }
        }
    }

    // 2. Comprehensive Backup Scope & Checkboxes
    YadinCard(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.backup_scope_title),
                subtitle = stringResource(R.string.backup_scope_subtitle),
                icon = YadinIcons.backupScopeChecklist,
                iconTint = colors.primary
            )

            HorizontalDivider(
                modifier = Modifier.padding(vertical = 4.dp),
                color = colors.outline.copy(alpha = 0.5f)
            )

            // Master Full Backup Switch/Checkbox
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(colors.primary.copy(alpha = 0.08f))
                    .border(1.dp, colors.primary.copy(alpha = 0.25f), RoundedCornerShape(12.dp))
                    .clickable {
                        val nextState = !backupOptions.fullBackup
                        onToggleFullBackup(nextState)
                        onUpdateBackupOptions(backupOptions.copy(fullBackup = nextState))
                    }
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.backup_full_title),
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold,
                        color = colors.primary
                    )
                    Text(
                        text = stringResource(R.string.backup_full_subtitle),
                        fontSize = 11.sp,
                        color = colors.onSurfaceVariant
                    )
                }
                Switch(
                    checked = backupOptions.fullBackup,
                    onCheckedChange = {
                        onToggleFullBackup(it)
                        onUpdateBackupOptions(backupOptions.copy(fullBackup = it))
                    },
                    colors = SwitchDefaults.colors(
                        checkedThumbColor = colors.primary,
                        checkedTrackColor = colors.primary.copy(alpha = 0.4f)
                    )
                )
            }

            // Granular Checkboxes
            BackupOptionCheckboxRow(
                title = stringResource(R.string.backup_vocab_title),
                subtitle = stringResource(R.string.backup_vocab_sub),
                icon = getVocabStatIcon(VocabStatType.TOTAL),
                isChecked = backupOptions.includeVocabulary,
                onCheckedChange = { onToggleOption("vocabulary", it) }
            )

            BackupOptionCheckboxRow(
                title = stringResource(R.string.backup_cat_title),
                subtitle = stringResource(R.string.backup_cat_sub),
                icon = YadinIcons.categoryDefault,
                isChecked = backupOptions.includeCategories,
                onCheckedChange = { onToggleOption("categories", it) }
            )

            BackupOptionCheckboxRow(
                title = stringResource(R.string.backup_focus_title),
                subtitle = stringResource(R.string.backup_focus_sub),
                icon = YadinIcons.starFilled,
                isChecked = backupOptions.includeFocusWords,
                onCheckedChange = { onToggleOption("focus", it) }
            )

            BackupOptionCheckboxRow(
                title = stringResource(R.string.backup_diff_title),
                subtitle = stringResource(R.string.backup_diff_sub),
                icon = getDifficultyIcon(VocabularyDifficulty.MEDIUM),
                isChecked = backupOptions.includeDifficulty,
                onCheckedChange = { onToggleOption("difficulty", it) }
            )

            BackupOptionCheckboxRow(
                title = stringResource(R.string.backup_streak_title),
                subtitle = stringResource(R.string.backup_streak_sub),
                icon = YadinIcons.streakFire,
                isChecked = backupOptions.includeStreakAndProgress,
                onCheckedChange = { onToggleOption("streak", it) }
            )

            BackupOptionCheckboxRow(
                title = stringResource(R.string.backup_leitner_title),
                subtitle = stringResource(R.string.backup_leitner_sub),
                icon = YadinIcons.leitnerBox,
                isChecked = backupOptions.includeReviewStats,
                onCheckedChange = { onToggleOption("reviewStats", it) }
            )

            BackupOptionCheckboxRow(
                title = stringResource(R.string.backup_process_title),
                subtitle = stringResource(R.string.backup_process_sub),
                icon = YadinIcons.processHistory,
                isChecked = backupOptions.includeProcessHistory,
                onCheckedChange = { onToggleOption("process", it) }
            )

            BackupOptionCheckboxRow(
                title = stringResource(R.string.backup_settings_title),
                subtitle = stringResource(R.string.backup_settings_sub),
                icon = YadinIcons.navSettings,
                isChecked = backupOptions.includeSettings,
                onCheckedChange = { onToggleOption("settings", it) }
            )
        }
    }

    // 3. Export Format Choice (2 side-by-side buttons: JSON or Excel CSV based on selected options above)
    YadinCard(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.backup_format_title),
                icon = YadinIcons.formatJson,
                iconTint = colors.primary
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                YadinSelectableChip(
                    text = stringResource(R.string.backup_fmt_json_title),
                    subtitle = ".json",
                    icon = YadinIcons.formatJson,
                    isSelected = !isExcelSelected,
                    accentColor = colors.primary,
                    preserveAccentWhenUnselected = true,
                    verticalLayout = true,
                    minHeight = 64.dp,
                    fontSize = 13.sp,
                    modifier = Modifier.weight(1f),
                    onClick = { onSelectExcel(false) }
                )

                YadinSelectableChip(
                    text = stringResource(R.string.backup_fmt_excel_title),
                    subtitle = ".csv",
                    icon = YadinIcons.formatCsvExcel,
                    isSelected = isExcelSelected,
                    accentColor = colors.secondary,
                    preserveAccentWhenUnselected = true,
                    verticalLayout = true,
                    minHeight = 64.dp,
                    fontSize = 13.sp,
                    modifier = Modifier.weight(1f),
                    onClick = { onSelectExcel(true) }
                )
            }

            Text(
                text = stringResource(
                    if (!isExcelSelected) R.string.backup_fmt_json_sub else R.string.backup_fmt_excel_sub
                ),
                fontSize = 11.sp,
                color = colors.onSurfaceVariant,
                lineHeight = 16.sp
            )
        }
    }

    // Action Buttons for Export
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        OutlinedButton(
            onClick = onSaveToDevice,
            modifier = Modifier.weight(1f),
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = colors.primary),
            border = BorderStroke(1.dp, colors.primary)
        ) {
            Icon(
                imageVector = YadinIcons.folderOpen,
                contentDescription = null,
                modifier = Modifier.size(18.dp)
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(stringResource(R.string.backup_btn_save_to), fontSize = 13.sp)
        }

        Button(
            onClick = onCreateBackup,
            modifier = Modifier.weight(1f),
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.buttonColors(containerColor = colors.primary)
        ) {
            Icon(
                imageVector = YadinIcons.saveFile,
                contentDescription = null,
                tint = colors.onPrimary,
                modifier = Modifier.size(18.dp)
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(
                text = if (selectedFormat == BackupExportFormat.JSON) stringResource(R.string.backup_btn_create_json) else stringResource(R.string.backup_btn_export_excel),
                color = colors.onPrimary,
                fontSize = 13.sp
            )
        }
    }

    // Saved Backups and Reports in internal storage
    YadinCard(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.backup_internal_files_title, internalBackups.size.formatDigits()),
                icon = YadinIcons.folderOpen,
                iconTint = colors.primary
            )

            if (internalBackups.isEmpty()) {
                Text(
                    text = stringResource(R.string.backup_internal_files_empty),
                    fontSize = 12.sp,
                    color = colors.onSurfaceVariant,
                    lineHeight = 18.sp
                )
            } else {
                internalBackups.forEach { file ->
                    SavedBackupItemRow(
                        file = file,
                        onShare = { onShareBackupFile?.invoke(file) },
                        onDelete = { onDeleteBackupFile?.invoke(file) }
                    )
                }
            }
        }
    }
}

@Composable
internal fun BackupRestoreTabContent(
    loadedFileContent: String?,
    loadedFileName: String?,
    isReplaceMode: Boolean,
    isProcessing: Boolean,
    onPickFile: () -> Unit,
    onSetReplaceMode: (Boolean) -> Unit,
    onRequestConfirmRestore: () -> Unit
) {
    val colors = LocalYadinColors.current

    YadinCard(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.backup_restore_card_title),
                subtitle = stringResource(R.string.backup_restore_card_desc),
                icon = YadinIcons.backupRestore,
                iconTint = colors.primary
            )

            // File picker button
            OutlinedButton(
                onClick = onPickFile,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
                border = BorderStroke(1.dp, if (loadedFileContent != null) colors.success else colors.primary)
            ) {
                Icon(
                    imageVector = if (loadedFileContent != null) YadinIcons.statusSuccess else YadinIcons.folderOpen,
                    contentDescription = null,
                    tint = if (loadedFileContent != null) colors.success else colors.primary,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = loadedFileName ?: stringResource(R.string.backup_restore_select_file),
                    color = if (loadedFileContent != null) colors.success else colors.primary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium
                )
            }

            if (loadedFileContent != null) {
                HorizontalDivider(
                    modifier = Modifier.padding(vertical = 4.dp),
                    color = colors.outline.copy(alpha = 0.5f)
                )

                Text(
                    text = stringResource(R.string.backup_restore_strategy_title),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = colors.onSurface
                )

                // Merge option
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (!isReplaceMode) colors.primary.copy(alpha = 0.08f) else Color.Transparent)
                        .clickable { onSetReplaceMode(false) }
                        .padding(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    RadioButton(
                        selected = !isReplaceMode,
                        onClick = { onSetReplaceMode(false) },
                        colors = RadioButtonDefaults.colors(selectedColor = colors.primary)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Column {
                        Text(
                            text = stringResource(R.string.backup_strategy_merge_title),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = colors.onSurface
                        )
                        Text(
                            text = stringResource(R.string.backup_strategy_merge_desc),
                            fontSize = 11.sp,
                            color = colors.onSurfaceVariant
                        )
                    }
                }

                // Replace option
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (isReplaceMode) colors.error.copy(alpha = 0.08f) else Color.Transparent)
                        .clickable { onSetReplaceMode(true) }
                        .padding(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    RadioButton(
                        selected = isReplaceMode,
                        onClick = { onSetReplaceMode(true) },
                        colors = RadioButtonDefaults.colors(selectedColor = colors.error)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Column {
                        Text(
                            text = stringResource(R.string.backup_strategy_replace_title),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = colors.error
                        )
                        Text(
                            text = stringResource(R.string.backup_strategy_replace_desc),
                            fontSize = 11.sp,
                            color = colors.onSurfaceVariant
                        )
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))

                Button(
                    onClick = onRequestConfirmRestore,
                    enabled = !isProcessing,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (isReplaceMode) colors.error else colors.primary
                    )
                ) {
                    Icon(
                        imageVector = YadinIcons.backupRestore,
                        contentDescription = null,
                        tint = if (isReplaceMode) colors.onError else colors.onPrimary,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = if (isReplaceMode) stringResource(R.string.backup_btn_start_replace) else stringResource(R.string.backup_btn_start_merge),
                        color = if (isReplaceMode) colors.onError else colors.onPrimary,
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp
                    )
                }
            }
        }
    }
}

@Composable
internal fun BackupRestoreConfirmDialog(
    isReplaceMode: Boolean,
    isProcessing: Boolean,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit
) {
    val colors = LocalYadinColors.current
    AlertDialog(
        onDismissRequest = { if (!isProcessing) onDismiss() },
        title = {
            Text(
                text = if (isReplaceMode) stringResource(R.string.backup_dialog_replace_title) else stringResource(R.string.backup_dialog_merge_title),
                fontWeight = FontWeight.Bold,
                color = if (isReplaceMode) colors.error else colors.onSurface
            )
        },
        text = {
            Text(
                text = if (isReplaceMode)
                    stringResource(R.string.backup_dialog_replace_msg)
                else
                    stringResource(R.string.backup_dialog_merge_msg),
                fontSize = 13.sp,
                color = colors.onSurfaceVariant,
                lineHeight = 20.sp
            )
        },
        confirmButton = {
            Button(
                onClick = onConfirm,
                enabled = !isProcessing,
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (isReplaceMode) colors.error else colors.primary
                )
            ) {
                Text(stringResource(R.string.backup_btn_yes_proceed), color = if (isReplaceMode) colors.onError else colors.onPrimary)
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                enabled = !isProcessing
            ) {
                Text(stringResource(R.string.action_cancel), color = colors.onSurfaceVariant)
            }
        },
        containerColor = colors.surfaceVariant
    )
}

@Composable
private fun BackupOptionCheckboxRow(
    title: String,
    subtitle: String,
    icon: ImageVector,
    isChecked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    val colors = LocalYadinColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .clickable { onCheckedChange(!isChecked) }
            .padding(vertical = 4.dp, horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Checkbox(
            checked = isChecked,
            onCheckedChange = onCheckedChange,
            colors = CheckboxDefaults.colors(
                checkedColor = colors.primary,
                checkmarkColor = colors.onPrimary
            )
        )
        Spacer(modifier = Modifier.width(6.dp))
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (isChecked) colors.primary else colors.onSurfaceVariant,
            modifier = Modifier.size(18.dp)
        )
        Spacer(modifier = Modifier.width(8.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = colors.onSurface
            )
            Text(
                text = subtitle,
                fontSize = 11.sp,
                color = colors.onSurfaceVariant
            )
        }
    }
}

@Composable
internal fun TabButton(
    title: String,
    icon: ImageVector,
    isSelected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val colors = LocalYadinColors.current
    YadinSelectableChip(
        text = title,
        icon = icon,
        isSelected = isSelected,
        accentColor = colors.primary,
        preserveAccentWhenUnselected = true,
        minHeight = 42.dp,
        fontSize = 13.sp,
        modifier = modifier,
        onClick = onClick
    )
}

@Composable
private fun StatBox(
    label: String,
    value: String,
    icon: ImageVector,
    modifier: Modifier = Modifier
) {
    val colors = LocalYadinColors.current
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(colors.primary.copy(alpha = 0.08f))
            .border(1.dp, colors.primary.copy(alpha = 0.28f), RoundedCornerShape(10.dp))
            .padding(10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = colors.primary,
            modifier = Modifier.size(20.dp)
        )
        Column {
            Text(
                text = value,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = colors.onSurface
            )
            Text(
                text = label,
                fontSize = 11.sp,
                color = colors.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun SavedBackupItemRow(
    file: File,
    onShare: () -> Unit,
    onDelete: () -> Unit
) {
    val colors = LocalYadinColors.current
    val isCsv = file.name.endsWith(".csv", ignoreCase = true)
    val sizeKb = (file.length() / 1024).coerceAtLeast(1)
    val dateStr = try {
        java.text.SimpleDateFormat("yyyy/MM/dd HH:mm", java.util.Locale.getDefault()).format(java.util.Date(file.lastModified()))
    } catch (_: Exception) {
        ""
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(colors.surfaceVariant.copy(alpha = 0.6f))
            .padding(10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(CircleShape)
                .background(if (isCsv) colors.secondary.copy(alpha = 0.15f) else colors.primary.copy(alpha = 0.15f)),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = if (isCsv) YadinIcons.formatCsvExcel else YadinIcons.formatJson,
                contentDescription = null,
                tint = if (isCsv) colors.secondary else colors.primary,
                modifier = Modifier.size(20.dp)
            )
        }
        Spacer(modifier = Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = file.name,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = colors.onSurface,
                maxLines = 1
            )
            Text(
                text = stringResource(R.string.backup_file_info_fmt, sizeKb.formatDigits(), dateStr),
                fontSize = 10.sp,
                color = colors.onSurfaceVariant
            )
        }
        IconButton(
            onClick = onShare,
            modifier = Modifier.size(34.dp)
        ) {
            Icon(
                imageVector = YadinIcons.share,
                contentDescription = stringResource(R.string.action_share),
                tint = colors.primary,
                modifier = Modifier.size(18.dp)
            )
        }
        IconButton(
            onClick = onDelete,
            modifier = Modifier.size(34.dp)
        ) {
            Icon(
                imageVector = YadinIcons.delete,
                contentDescription = stringResource(R.string.action_delete),
                tint = colors.error,
                modifier = Modifier.size(18.dp)
            )
        }
    }
}
