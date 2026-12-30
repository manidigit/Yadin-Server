package com.manidigit.yadin.ui.components

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.ModalBottomSheetProperties
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.SheetValue
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.SecureFlagPolicy
import com.manidigit.yadin.BuildConfig
import com.manidigit.yadin.R
import com.manidigit.yadin.data.repository.AppUpdateState
import com.manidigit.yadin.data.repository.AppVersionParser
import com.manidigit.yadin.data.repository.RemoteAppVersionInfo
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

/**
 * آیا وضعیت کنونی نیازمند اطلاع‌رسانی غیرمزاحم (Badge / Top Pill) به کاربر است؟
 */
fun AppUpdateState.hasActionableUpdate(): Boolean = when (this) {
    is AppUpdateState.Available,
    is AppUpdateState.Downloading,
    is AppUpdateState.Verifying,
    is AppUpdateState.ReadyToInstall,
    is AppUpdateState.PermissionRequired -> true
    else -> false
}

/**
 * کپسول ظریف و غیرمزاحم بالای صفحه خانه برای اطلاع‌رسانی وضعیت به‌روزرسانی خودکار نسخه اندروید.
 */
@Composable
fun AppUpdateTopPill(
    state: AppUpdateState,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val colors = LocalYadinColors.current
    val visible = state.hasActionableUpdate()

    AnimatedVisibility(
        visible = visible,
        enter = fadeIn() + expandVertically(),
        exit = fadeOut() + shrinkVertically()
    ) {
        val accent = when (state) {
            is AppUpdateState.ReadyToInstall -> colors.success
            is AppUpdateState.PermissionRequired -> colors.warning
            is AppUpdateState.Available -> if (state.isMandatoryEffective) colors.warning else colors.primary
            else -> colors.primary
        }

        val icon = when (state) {
            is AppUpdateState.ReadyToInstall -> YadinIcons.statusSuccess
            is AppUpdateState.PermissionRequired -> YadinIcons.statusWarning
            else -> YadinIcons.systemUpdate
        }

        val title = when (state) {
            is AppUpdateState.Available -> if (state.isMandatoryEffective) {
                stringResource(R.string.app_update_home_mandatory_title, state.info.versionName)
            } else {
                stringResource(R.string.app_update_home_available_title, state.info.versionName)
            }
            is AppUpdateState.Downloading -> {
                val pct = (state.progress * 100f).toInt().coerceIn(0, 100)
                stringResource(R.string.app_update_home_downloading_title, state.info.versionName, pct.formatDigits())
            }
            is AppUpdateState.Verifying -> stringResource(R.string.app_update_home_verifying_title)
            is AppUpdateState.ReadyToInstall -> stringResource(R.string.app_update_home_ready_title, state.info.versionName)
            is AppUpdateState.PermissionRequired -> stringResource(R.string.app_update_home_permission_title, state.info.versionName)
            else -> ""
        }

        val ctaText = if (state is AppUpdateState.ReadyToInstall) {
            stringResource(R.string.app_update_home_action_install)
        } else {
            stringResource(R.string.app_update_home_action_view)
        }

        Surface(
            modifier = modifier
                .fillMaxWidth()
                .minimumInteractiveComponentSize()
                .clip(RoundedCornerShape(16.dp))
                .clickable(onClick = onClick)
                .testTag("home_app_update_pill"),
            shape = RoundedCornerShape(16.dp),
            color = colors.surface,
            border = BorderStroke(1.dp, accent.copy(alpha = 0.42f)),
            tonalElevation = 2.dp
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(accent.copy(alpha = 0.08f))
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(34.dp)
                                .clip(CircleShape)
                                .background(accent.copy(alpha = 0.16f)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = icon,
                                contentDescription = title,
                                tint = accent,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                        Text(
                            text = title,
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Bold,
                            color = colors.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }

                    Spacer(modifier = Modifier.width(8.dp))

                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(accent)
                            .padding(horizontal = 12.dp, vertical = 6.dp)
                    ) {
                        Text(
                            text = ctaText,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = colors.onPrimary
                        )
                    }
                }

                if (state is AppUpdateState.Downloading) {
                    LinearProgressIndicator(
                        progress = { state.progress.coerceIn(0f, 1f) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(4.dp)
                            .clip(RoundedCornerShape(2.dp)),
                        color = accent,
                        trackColor = accent.copy(alpha = 0.18f)
                    )
                } else if (state is AppUpdateState.Verifying) {
                    LinearProgressIndicator(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(4.dp)
                            .clip(RoundedCornerShape(2.dp)),
                        color = accent,
                        trackColor = accent.copy(alpha = 0.18f)
                    )
                }
            }
        }
    }
}

/**
 * نشانگر کوچک کنار ردیف «درباره یادین» در تنظیمات هنگام وجود نسخه جدید.
 */
@Composable
fun AppUpdateSettingsBadge(state: AppUpdateState) {
    val colors = LocalYadinColors.current
    val (label, accent) = when (state) {
        is AppUpdateState.Available -> stringResource(R.string.app_update_available_badge, state.info.versionName) to
            (if (state.isMandatoryEffective) colors.warning else colors.primary)
        is AppUpdateState.Downloading -> {
            val pct = (state.progress * 100f).toInt().coerceIn(0, 100)
            "${pct.formatDigits()}%" to colors.primary
        }
        is AppUpdateState.Verifying -> stringResource(R.string.app_update_ready_badge) to colors.primary
        is AppUpdateState.ReadyToInstall -> stringResource(R.string.app_update_ready_badge) to colors.success
        is AppUpdateState.PermissionRequired -> stringResource(R.string.app_update_ready_badge) to colors.warning
        else -> return
    }

    Box(
        modifier = Modifier
            .clip(CircleShape)
            .background(accent.copy(alpha = 0.16f))
            .border(1.dp, accent.copy(alpha = 0.45f), CircleShape)
            .padding(horizontal = 10.dp, vertical = 4.dp)
            .testTag("settings_about_update_badge")
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.Bold,
            color = accent,
            maxLines = 1
        )
    }
}

/**
 * برگ پایینی (ModalBottomSheet) حرفه‌ای برای جزئیات نسخه جدید، پیشرفت دانلود زنده،
 * راهنمای مجوز نصب اندروید و شروع نصب خودکار نسخه جدید یادین.
 */
@Composable
fun AppUpdateBottomSheet(
    state: AppUpdateState,
    uiLanguage: String,
    onDownloadOrInstall: () -> Unit,
    onCancelDownload: () -> Unit,
    onOpenPermissionSettings: () -> Unit,
    onRetryCheck: () -> Unit,
    onDismiss: () -> Unit
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current

    val info: RemoteAppVersionInfo? = when (state) {
        is AppUpdateState.Available -> state.info
        is AppUpdateState.Downloading -> state.info
        is AppUpdateState.Verifying -> state.info
        is AppUpdateState.ReadyToInstall -> state.info
        is AppUpdateState.PermissionRequired -> state.info
        is AppUpdateState.VersionCodeMismatch -> state.info
        is AppUpdateState.Error -> state.info
        else -> null
    }
    val isMandatory = info != null && AppVersionParser.isMandatoryUpdate(info, BuildConfig.VERSION_CODE)

    BackHandler(enabled = isMandatory) {
        // به‌روزرسانی اجباری قابل بستن با دکمه بازگشت نیست
    }

    val sheetState = rememberModalBottomSheetState(
        skipPartiallyExpanded = true,
        confirmValueChange = { target ->
            !isMandatory || target != SheetValue.Hidden
        }
    )

    ModalBottomSheet(
        onDismissRequest = { if (!isMandatory) onDismiss() },
        sheetState = sheetState,
        containerColor = colors.surface,
        contentColor = colors.onSurface,
        dragHandle = if (isMandatory) null else {
            { BottomSheetDefaults.DragHandle(color = colors.onSurfaceVariant.copy(alpha = 0.4f)) }
        },
        properties = ModalBottomSheetProperties(
            securePolicy = SecureFlagPolicy.Inherit,
            isFocusable = true,
            shouldDismissOnBackPress = !isMandatory
        )
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = dimensions.screenPadding)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            val accent = when {
                state is AppUpdateState.ReadyToInstall -> colors.success
                isMandatory || state is AppUpdateState.PermissionRequired || state is AppUpdateState.VersionCodeMismatch -> colors.warning
                state is AppUpdateState.Error -> colors.error
                else -> colors.primary
            }

            // Header Row
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(48.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(accent.copy(alpha = 0.14f))
                        .border(1.dp, accent.copy(alpha = 0.35f), RoundedCornerShape(14.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = when (state) {
                            is AppUpdateState.ReadyToInstall -> YadinIcons.statusSuccess
                            is AppUpdateState.PermissionRequired,
                            is AppUpdateState.VersionCodeMismatch -> YadinIcons.statusWarning
                            is AppUpdateState.Error -> YadinIcons.statusError
                            else -> YadinIcons.systemUpdate
                        },
                        contentDescription = null,
                        tint = accent,
                        modifier = Modifier.size(26.dp)
                    )
                }

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(3.dp)
                ) {
                    Text(
                        text = stringResource(
                            if (isMandatory) R.string.app_update_sheet_mandatory_title else R.string.app_update_sheet_title
                        ),
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        color = colors.onSurface
                    )
                    if (info != null) {
                        Text(
                            text = stringResource(
                                R.string.app_update_version_transition_fmt,
                                BuildConfig.VERSION_NAME,
                                info.versionName
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold,
                            color = accent
                        )
                    }
                }
            }

            // Version Metadata Chips
            if (info != null && (info.sizeBytes > 0L || info.publishedAt.isNotBlank())) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    if (info.sizeBytes > 0L) {
                        val sizeMb = AppVersionParser.formatBytesMb(info.sizeBytes).formatDigits()
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = colors.surfaceVariant
                        ) {
                            Text(
                                text = stringResource(R.string.app_update_size_mb_fmt, sizeMb),
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                style = MaterialTheme.typography.labelMedium,
                                color = colors.onSurfaceVariant
                            )
                        }
                    }
                    if (info.publishedAt.isNotBlank()) {
                        val cleanDate = info.publishedAt.substringBefore("T").formatDigits()
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = colors.surfaceVariant
                        ) {
                            Text(
                                text = stringResource(R.string.app_update_published_at_fmt, cleanDate),
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                style = MaterialTheme.typography.labelMedium,
                                color = colors.onSurfaceVariant
                            )
                        }
                    }
                }
            }

            // Release Notes Box
            if (info != null) {
                val notes = if (uiLanguage == "fa") {
                    info.releaseNotesFa.ifBlank { info.releaseNotesEn }
                } else {
                    info.releaseNotesEn.ifBlank { info.releaseNotesFa }
                }.ifBlank { stringResource(R.string.app_update_release_notes_fallback) }

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(colors.surfaceVariant)
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = stringResource(R.string.app_update_release_notes_title),
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                        color = colors.primary
                    )
                    Text(
                        text = notes,
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurface,
                        lineHeight = 21.sp
                    )
                }
            }

            // Interactive Body per State
            when (state) {
                is AppUpdateState.Checking -> {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(22.dp),
                            strokeWidth = 2.5.dp,
                            color = colors.primary
                        )
                        Text(
                            text = stringResource(R.string.app_update_checking),
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.onSurfaceVariant
                        )
                    }
                }

                is AppUpdateState.Available -> {
                    Button(
                        onClick = onDownloadOrInstall,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 50.dp)
                            .testTag("app_update_download_btn"),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = accent,
                            contentColor = colors.onPrimary
                        )
                    ) {
                        Icon(
                            imageVector = YadinIcons.systemUpdate,
                            contentDescription = null,
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = stringResource(R.string.app_update_btn_download_install, state.info.versionName),
                            fontWeight = FontWeight.Bold
                        )
                    }

                    if (!isMandatory) {
                        TextButton(
                            onClick = onDismiss,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .testTag("app_update_later_btn")
                        ) {
                            Text(
                                text = stringResource(R.string.app_update_btn_later),
                                color = colors.onSurfaceVariant
                            )
                        }
                    }
                }

                is AppUpdateState.Downloading -> {
                    val pct = (state.progress * 100f).toInt().coerceIn(0, 100)
                    val dlMb = AppVersionParser.formatBytesMb(state.downloadedBytes).formatDigits()
                    val progressLabel = if (state.totalBytes > 0L) {
                        val totalMb = AppVersionParser.formatBytesMb(state.totalBytes).formatDigits()
                        stringResource(
                            R.string.app_update_downloading_progress_fmt,
                            dlMb,
                            totalMb,
                            pct.formatDigits()
                        )
                    } else {
                        stringResource(R.string.app_update_downloading_unknown_size_fmt, dlMb)
                    }

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(colors.primary.copy(alpha = 0.08f))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        LinearProgressIndicator(
                            progress = { state.progress.coerceIn(0f, 1f) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(8.dp)
                                .clip(RoundedCornerShape(4.dp)),
                            color = colors.primary,
                            trackColor = colors.surfaceVariant
                        )
                        Text(
                            text = progressLabel,
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold,
                            color = colors.onSurface
                        )
                    }

                    if (!isMandatory) {
                        OutlinedButton(
                            onClick = onCancelDownload,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .testTag("app_update_cancel_download_btn"),
                            shape = RoundedCornerShape(14.dp)
                        ) {
                            Text(stringResource(R.string.app_update_btn_cancel_download))
                        }
                    }
                }

                is AppUpdateState.Verifying -> {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(colors.primary.copy(alpha = 0.08f))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        LinearProgressIndicator(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(RoundedCornerShape(3.dp)),
                            color = colors.primary,
                            trackColor = colors.surfaceVariant
                        )
                        Text(
                            text = stringResource(R.string.app_update_verifying_desc),
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.onSurface
                        )
                    }
                }

                is AppUpdateState.PermissionRequired -> {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(colors.warning.copy(alpha = 0.12f))
                            .border(1.dp, colors.warning.copy(alpha = 0.35f), RoundedCornerShape(14.dp))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            text = stringResource(R.string.app_update_permission_title),
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            color = colors.onSurface
                        )
                        Text(
                            text = stringResource(R.string.app_update_permission_desc),
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.onSurfaceVariant,
                            lineHeight = 20.sp
                        )
                    }

                    Button(
                        onClick = onOpenPermissionSettings,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 50.dp)
                            .testTag("app_update_permission_btn"),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = colors.warning,
                            contentColor = colors.onPrimary
                        )
                    ) {
                        Text(
                            text = stringResource(R.string.app_update_btn_grant_permission),
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                is AppUpdateState.ReadyToInstall -> {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(colors.success.copy(alpha = 0.12f))
                            .border(1.dp, colors.success.copy(alpha = 0.35f), RoundedCornerShape(14.dp))
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(
                            imageVector = YadinIcons.statusSuccess,
                            contentDescription = null,
                            tint = colors.success,
                            modifier = Modifier.size(20.dp)
                        )
                        Text(
                            text = stringResource(R.string.app_update_ready_desc),
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.onSurface,
                            lineHeight = 19.sp
                        )
                    }

                    Button(
                        onClick = onDownloadOrInstall,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 50.dp)
                            .testTag("app_update_install_btn"),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = colors.success,
                            contentColor = colors.onPrimary
                        )
                    ) {
                        Text(
                            text = stringResource(R.string.app_update_btn_install_now),
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                is AppUpdateState.Error -> {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(colors.error.copy(alpha = 0.12f))
                            .border(1.dp, colors.error.copy(alpha = 0.35f), RoundedCornerShape(14.dp))
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(
                            imageVector = YadinIcons.statusError,
                            contentDescription = null,
                            tint = colors.error,
                            modifier = Modifier.size(20.dp)
                        )
                        Text(
                            text = state.message,
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.onSurface
                        )
                    }

                    Button(
                        onClick = if (state.info != null) onDownloadOrInstall else onRetryCheck,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .testTag("app_update_retry_btn"),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = colors.primary)
                    ) {
                        Text(
                            text = stringResource(R.string.app_update_btn_retry),
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                is AppUpdateState.VersionCodeMismatch -> {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(colors.warning.copy(alpha = 0.12f))
                                .padding(14.dp),
                            verticalAlignment = Alignment.Top,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(
                                imageVector = YadinIcons.statusWarning,
                                contentDescription = null,
                                tint = colors.warning,
                                modifier = Modifier.size(20.dp)
                            )
                            Text(
                                text = stringResource(
                                    R.string.app_update_version_code_mismatch_desc_fmt,
                                    state.info.versionName,
                                    state.info.versionCode.formatDigits(),
                                    state.currentVersionName,
                                    state.currentVersionCode.formatDigits()
                                ),
                                style = MaterialTheme.typography.bodyMedium,
                                color = colors.onSurface,
                                lineHeight = 21.sp
                            )
                        }
                        Button(
                            onClick = onRetryCheck,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .testTag("app_update_mismatch_retry_btn"),
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = colors.primary)
                        ) {
                            Text(
                                text = stringResource(R.string.app_update_btn_retry),
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }

                is AppUpdateState.UpToDate -> {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(colors.success.copy(alpha = 0.12f))
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(
                            imageVector = YadinIcons.statusSuccess,
                            contentDescription = null,
                            tint = colors.success,
                            modifier = Modifier.size(20.dp)
                        )
                        Text(
                            text = stringResource(R.string.app_update_up_to_date),
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.onSurface
                        )
                    }
                }

                AppUpdateState.Idle -> Unit
            }
        }
    }
}
