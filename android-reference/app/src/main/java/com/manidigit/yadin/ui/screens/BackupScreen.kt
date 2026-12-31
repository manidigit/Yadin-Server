package com.manidigit.yadin.ui.screens

import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.data.repository.BackupExportFormat
import com.manidigit.yadin.data.repository.BackupOptions
import com.manidigit.yadin.data.repository.BackupType
import com.manidigit.yadin.data.repository.resolveExcelExportFormat
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.components.YadinScreenHeader
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

@Composable
fun BackupScreen(
    totalConcepts: Int,
    totalCategories: Int,
    isProcessing: Boolean,
    progress: Float,
    progressMessage: String,
    lastResult: String?,
    isError: Boolean,
    backupOptions: BackupOptions = BackupOptions(),
    internalBackups: List<File> = emptyList(),
    onUpdateBackupOptions: (BackupOptions) -> Unit = {},
    onToggleFullBackup: (Boolean) -> Unit = {},
    onToggleOption: (String, Boolean) -> Unit = { _, _ -> },
    onExportCustomBackup: ((BackupExportFormat, BackupOptions) -> Unit)? = null,
    onExportCustomBackupToUri: ((BackupExportFormat, android.net.Uri, BackupOptions) -> Unit)? = null,
    onExportBackup: (BackupType) -> Unit = {},
    onExportBackupToUri: ((BackupType, android.net.Uri) -> Unit)? = null,
    onShareBackupFile: ((File) -> Unit)? = null,
    onDeleteBackupFile: ((File) -> Unit)? = null,
    onRestoreBackup: (String, Boolean) -> Unit,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current
    val coroutineScope = rememberCoroutineScope()

    var isExcelSelected by remember { mutableStateOf(false) }
    val selectedFormat = if (isExcelSelected) backupOptions.resolveExcelExportFormat() else BackupExportFormat.JSON
    var activeTab by remember { mutableStateOf(0) } // 0 = Export, 1 = Restore

    // Restore state
    var loadedFileContent by remember { mutableStateOf<String?>(null) }
    var loadedFileName by remember { mutableStateOf<String?>(null) }
    var isReplaceMode by remember { mutableStateOf(false) }
    var showConfirmRestoreDialog by remember { mutableStateOf(false) }

    val exportJsonLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("application/json")
    ) { uri ->
        if (uri != null) {
            if (onExportCustomBackupToUri != null) {
                onExportCustomBackupToUri(BackupExportFormat.JSON, uri, backupOptions)
            } else if (onExportBackupToUri != null) {
                onExportBackupToUri(BackupType.FULL, uri)
            }
        }
    }

    val exportCsvLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("text/csv")
    ) { uri ->
        if (uri != null) {
            if (onExportCustomBackupToUri != null) {
                onExportCustomBackupToUri(selectedFormat, uri, backupOptions)
            } else if (onExportBackupToUri != null) {
                val legacyType = when (selectedFormat) {
                    BackupExportFormat.EXCEL_CSV_PROGRESS -> BackupType.PROGRESS_EXCEL
                    else -> BackupType.VOCABULARY_EXCEL
                }
                onExportBackupToUri(legacyType, uri)
            }
        }
    }

    val importFileLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent()
    ) { uri ->
        if (uri != null) {
            coroutineScope.launch(Dispatchers.IO) {
                try {
                    val text = context.contentResolver.openInputStream(uri)?.use { rawStream ->
                        val buffered = java.io.BufferedInputStream(rawStream)
                        buffered.mark(2)
                        val b1 = buffered.read()
                        val b2 = buffered.read()
                        buffered.reset()
                        val decodedStream = if (b1 == 0x1f && b2 == 0x8b) {
                            java.util.zip.GZIPInputStream(buffered)
                        } else {
                            buffered
                        }
                        decodedStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                    }
                    withContext(Dispatchers.Main) {
                        if (!text.isNullOrBlank()) {
                            loadedFileContent = text
                            val kb = (text.length / 1024).coerceAtLeast(1)
                            loadedFileName = context.getString(R.string.backup_file_info_fmt, kb.formatDigits(), "")
                            Toast.makeText(context, context.getString(R.string.backup_file_loaded_toast), Toast.LENGTH_SHORT).show()
                        }
                    }
                } catch (e: Exception) {
                    withContext(Dispatchers.Main) {
                        Toast.makeText(context, context.getString(R.string.backup_file_error_toast, e.message ?: ""), Toast.LENGTH_LONG).show()
                    }
                }
            }
        }
    }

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
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Standardized Header
            YadinScreenHeader(
                title = stringResource(R.string.backup_title),
                subtitle = stringResource(R.string.backup_subtitle),
                onBack = onBack
            )

            // Progress Banner
            AnimatedVisibility(
                visible = isProcessing,
                enter = fadeIn() + expandVertically(),
                exit = fadeOut() + shrinkVertically()
            ) {
                YadinCard(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(
                                imageVector = YadinIcons.backupExport,
                                contentDescription = null,
                                tint = colors.primary,
                                modifier = Modifier.size(20.dp)
                            )
                            Text(
                                text = progressMessage.ifEmpty { stringResource(R.string.backup_progress_default) },
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium,
                                color = colors.onSurface
                            )
                        }
                        LinearProgressIndicator(
                            progress = { progress },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(RoundedCornerShape(3.dp)),
                            color = colors.primary,
                            trackColor = colors.surfaceVariant,
                        )
                    }
                }
            }

            // Result Banner (نمایش نتیجه عملیات پشتیبان‌گیری یا بازیابی)
            AnimatedVisibility(
                visible = !lastResult.isNullOrBlank(),
                enter = fadeIn() + expandVertically(),
                exit = fadeOut() + shrinkVertically()
            ) {
                if (!lastResult.isNullOrBlank()) {
                    val containerColor = if (isError) colors.error.copy(alpha = 0.12f) else colors.success.copy(alpha = 0.12f)
                    val contentColor = if (isError) colors.error else colors.success
                    val borderColor = if (isError) colors.error.copy(alpha = 0.35f) else colors.success.copy(alpha = 0.35f)
                    val icon = if (isError) YadinIcons.statusWarning else YadinIcons.statusSuccess

                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(containerColor)
                            .border(1.dp, borderColor, RoundedCornerShape(12.dp))
                            .padding(14.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(
                                imageVector = icon,
                                contentDescription = null,
                                tint = contentColor,
                                modifier = Modifier.size(20.dp)
                            )
                            Text(
                                text = lastResult,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium,
                                color = contentColor,
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }
            }

            // Tabs Selector (Standardized M3 Segmented Chips)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                TabButton(
                    title = stringResource(R.string.backup_tab_backup),
                    icon = YadinIcons.backupExport,
                    isSelected = activeTab == 0,
                    modifier = Modifier.weight(1f)
                ) {
                    activeTab = 0
                }

                TabButton(
                    title = stringResource(R.string.backup_tab_restore),
                    icon = YadinIcons.backupRestore,
                    isSelected = activeTab == 1,
                    modifier = Modifier.weight(1f)
                ) {
                    activeTab = 1
                }
            }

            if (activeTab == 0) {
                BackupExportTabContent(
                    totalConcepts = totalConcepts,
                    totalCategories = totalCategories,
                    backupOptions = backupOptions,
                    internalBackups = internalBackups,
                    isExcelSelected = isExcelSelected,
                    selectedFormat = selectedFormat,
                    onSelectExcel = { isExcelSelected = it },
                    onUpdateBackupOptions = onUpdateBackupOptions,
                    onToggleFullBackup = onToggleFullBackup,
                    onToggleOption = onToggleOption,
                    onSaveToDevice = {
                        try {
                            if (selectedFormat == BackupExportFormat.JSON) {
                                val fname = if (backupOptions.fullBackup) "yadin-full-backup.json" else "yadin-custom-backup.json"
                                exportJsonLauncher.launch(fname)
                            } else {
                                val fname = when (selectedFormat) {
                                    BackupExportFormat.EXCEL_CSV_PROGRESS -> "yadin-progress-report.csv"
                                    BackupExportFormat.EXCEL_CSV_COMPLETE -> "yadin-master-export.csv"
                                    else -> "yadin-vocabulary.csv"
                                }
                                exportCsvLauncher.launch(fname)
                            }
                        } catch (e: Exception) {
                            Toast.makeText(context, context.getString(R.string.backup_file_manager_error, e.message ?: ""), Toast.LENGTH_LONG).show()
                        }
                    },
                    onCreateBackup = {
                        if (onExportCustomBackup != null) {
                            onExportCustomBackup(selectedFormat, backupOptions)
                        } else {
                            val legacyType = when (selectedFormat) {
                                BackupExportFormat.EXCEL_CSV_VOCABULARY -> BackupType.VOCABULARY_EXCEL
                                BackupExportFormat.EXCEL_CSV_PROGRESS -> BackupType.PROGRESS_EXCEL
                                else -> if (backupOptions.fullBackup) BackupType.FULL else BackupType.VOCABULARY
                            }
                            onExportBackup(legacyType)
                        }
                    },
                    onShareBackupFile = onShareBackupFile,
                    onDeleteBackupFile = onDeleteBackupFile
                )
            } else {
                BackupRestoreTabContent(
                    loadedFileContent = loadedFileContent,
                    loadedFileName = loadedFileName,
                    isReplaceMode = isReplaceMode,
                    isProcessing = isProcessing,
                    onPickFile = {
                        try {
                            importFileLauncher.launch("*/*")
                        } catch (e: Exception) {
                            Toast.makeText(context, context.getString(R.string.import_err_file_picker, e.message ?: ""), Toast.LENGTH_LONG).show()
                        }
                    },
                    onSetReplaceMode = { isReplaceMode = it },
                    onRequestConfirmRestore = { showConfirmRestoreDialog = true }
                )
            }

            Spacer(modifier = Modifier.height(16.dp))
        }
    }

    // Confirmation Dialog for Restore
    if (showConfirmRestoreDialog && loadedFileContent != null) {
        BackupRestoreConfirmDialog(
            isReplaceMode = isReplaceMode,
            isProcessing = isProcessing,
            onDismiss = { showConfirmRestoreDialog = false },
            onConfirm = {
                if (!isProcessing) {
                    showConfirmRestoreDialog = false
                    loadedFileContent?.let { content ->
                        onRestoreBackup(content, isReplaceMode)
                    }
                }
            }
        )
    }
}
