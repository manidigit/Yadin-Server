package com.manidigit.yadin.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons

internal enum class SettingsAccordionSection {
    ACCOUNT,
    REVIEW,
    AUDIO,
    APPEARANCE,
    ADVANCED,
    DATA,
    HELP
}

internal data class SettingsDropdownOption<T>(
    val value: T,
    val label: String,
    val subtitle: String? = null,
    val isLocked: Boolean = false
)

/**
 * کارت تاشو (Accordion) تنظیمات با حفظ کامل توکن‌های رنگی تم فعال برنامه.
 */
@Composable
internal fun SettingsAccordionCard(
    title: String,
    summary: String,
    icon: ImageVector,
    iconTint: Color,
    expanded: Boolean,
    onToggle: () -> Unit,
    testTag: String,
    trailingBadge: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current
    val chevronRotation by animateFloatAsState(
        targetValue = if (expanded) 180f else 0f,
        animationSpec = tween(durationMillis = 180),
        label = "settings_accordion_chevron"
    )
    val toggleCd = stringResource(R.string.settings_expand_section_cd, title)

    YadinCard(
        modifier = Modifier
            .fillMaxWidth()
            .testTag(testTag),
        backgroundColor = colors.surface
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 64.dp)
                    .clickable(onClick = onToggle)
                    .semantics { contentDescription = toggleCd }
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(RoundedCornerShape(dimensions.cornerMedium))
                        .background(iconTint.copy(alpha = 0.12f)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = icon,
                        contentDescription = null,
                        tint = iconTint,
                        modifier = Modifier.size(22.dp)
                    )
                }

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp)
                ) {
                    Text(
                        text = title,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = colors.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (summary.isNotBlank()) {
                        Text(
                            text = summary,
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                if (trailingBadge != null) {
                    trailingBadge()
                }

                Icon(
                    imageVector = YadinIcons.dropdown,
                    contentDescription = null,
                    tint = if (expanded) colors.primary else colors.onSurfaceVariant,
                    modifier = Modifier
                        .size(24.dp)
                        .rotate(chevronRotation)
                )
            }

            AnimatedVisibility(
                visible = expanded,
                enter = expandVertically(animationSpec = tween(180)) + fadeIn(animationSpec = tween(150)),
                exit = shrinkVertically(animationSpec = tween(150)) + fadeOut(animationSpec = tween(120))
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    HorizontalDivider(
                        color = colors.outlineVariant.copy(alpha = 0.65f),
                        thickness = 1.dp
                    )
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                        content = content
                    )
                }
            }
        }
    }
}

@Composable
internal fun SettingsRowDivider() {
    val colors = LocalYadinColors.current
    HorizontalDivider(
        modifier = Modifier.padding(vertical = 2.dp),
        color = colors.outlineVariant.copy(alpha = 0.5f),
        thickness = 1.dp
    )
}

@Composable
internal fun SettingsHelpIconButton(
    title: String,
    helpText: String,
    testTag: String? = null
) {
    val colors = LocalYadinColors.current
    var showDialog by remember { mutableStateOf(false) }

    IconButton(
        onClick = { showDialog = true },
        modifier = if (testTag != null) Modifier.testTag(testTag) else Modifier
    ) {
        Icon(
            imageVector = YadinIcons.helpGuide,
            contentDescription = stringResource(R.string.settings_help_action_cd, title),
            tint = colors.onSurfaceVariant,
            modifier = Modifier.size(18.dp)
        )
    }

    if (showDialog) {
        AlertDialog(
            onDismissRequest = { showDialog = false },
            containerColor = colors.surface,
            title = {
                Text(
                    text = title,
                    fontWeight = FontWeight.Bold,
                    color = colors.onSurface
                )
            },
            text = {
                Text(
                    text = helpText,
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.onSurfaceVariant
                )
            },
            confirmButton = {
                TextButton(onClick = { showDialog = false }) {
                    Text(
                        text = stringResource(R.string.action_confirm),
                        fontWeight = FontWeight.Bold,
                        color = colors.primary
                    )
                }
            }
        )
    }
}

/**
 * ردیف منوی بازشو (Combobox) فشرده و یکدست با حداقل ارتفاع لمس 48.dp.
 */
@Composable
internal fun <T> SettingsDropdownRow(
    label: String,
    selectedValue: T,
    options: List<SettingsDropdownOption<T>>,
    onSelect: (T) -> Unit,
    testTag: String,
    helpText: String? = null,
    selectedDisplayText: String? = null
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current
    var menuExpanded by remember { mutableStateOf(false) }

    val activeOption = options.firstOrNull { it.value == selectedValue }
    val displayText = selectedDisplayText ?: activeOption?.label ?: selectedValue.toString()

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .padding(vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Row(
            modifier = Modifier.weight(1f),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium,
                color = colors.onSurface,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false)
            )
            if (!helpText.isNullOrBlank()) {
                SettingsHelpIconButton(
                    title = label,
                    helpText = helpText,
                    testTag = "${testTag}_help_btn"
                )
            }
        }

        Box {
            Row(
                modifier = Modifier
                    .widthIn(min = 108.dp, max = 188.dp)
                    .heightIn(min = 48.dp)
                    .clip(RoundedCornerShape(dimensions.cornerMedium))
                    .background(colors.surfaceVariant.copy(alpha = 0.7f))
                    .border(
                        width = 1.dp,
                        color = colors.outline.copy(alpha = 0.45f),
                        shape = RoundedCornerShape(dimensions.cornerMedium)
                    )
                    .clickable(enabled = options.isNotEmpty()) { menuExpanded = true }
                    .testTag(testTag)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = displayText,
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.SemiBold,
                    color = colors.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false)
                )
                Spacer(modifier = Modifier.width(4.dp))
                Icon(
                    imageVector = YadinIcons.dropdown,
                    contentDescription = null,
                    tint = colors.onSurfaceVariant,
                    modifier = Modifier.size(20.dp)
                )
            }

            DropdownMenu(
                expanded = menuExpanded,
                onDismissRequest = { menuExpanded = false },
                modifier = Modifier
                    .background(colors.surface)
                    .widthIn(min = 190.dp, max = 280.dp)
            ) {
                options.forEach { option ->
                    val isSelected = option.value == selectedValue
                    DropdownMenuItem(
                        text = {
                            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    text = option.label,
                                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                                    fontSize = 13.sp,
                                    color = when {
                                        option.isLocked -> colors.onSurfaceVariant
                                        isSelected -> colors.primary
                                        else -> colors.onSurface
                                    }
                                )
                                if (!option.subtitle.isNullOrBlank()) {
                                    Text(
                                        text = option.subtitle,
                                        fontSize = 11.sp,
                                        color = if (option.isLocked) colors.warning else colors.onSurfaceVariant
                                    )
                                }
                            }
                        },
                        trailingIcon = when {
                            isSelected -> {
                                {
                                    Icon(
                                        imageVector = YadinIcons.check,
                                        contentDescription = null,
                                        tint = colors.primary,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                            }
                            option.isLocked -> {
                                {
                                    Icon(
                                        imageVector = YadinIcons.statusWarning,
                                        contentDescription = null,
                                        tint = colors.warning,
                                        modifier = Modifier.size(16.dp)
                                    )
                                }
                            }
                            else -> null
                        },
                        onClick = {
                            menuExpanded = false
                            onSelect(option.value)
                        }
                    )
                }
            }
        }
    }
}

/**
 * ردیف کلید روشن و خاموش استاندارد M3 با حفظ رنگ‌های تم فعلی.
 */
@Composable
internal fun SettingsSwitchRow(
    label: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    testTag: String,
    helpText: String? = null
) {
    val colors = LocalYadinColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .testTag(testTag)
            .toggleable(
                value = checked,
                role = Role.Switch,
                onValueChange = onCheckedChange
            )
            .padding(vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Row(
            modifier = Modifier.weight(1f),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium,
                color = colors.onSurface,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false)
            )
            if (!helpText.isNullOrBlank()) {
                SettingsHelpIconButton(
                    title = label,
                    helpText = helpText,
                    testTag = "${testTag}_help_btn"
                )
            }
        }

        Switch(
            checked = checked,
            onCheckedChange = null,
            colors = SwitchDefaults.colors(
                checkedThumbColor = colors.onPrimary,
                checkedTrackColor = colors.primary,
                uncheckedThumbColor = colors.onSurfaceVariant,
                uncheckedTrackColor = colors.surfaceVariant,
                uncheckedBorderColor = colors.outline
            )
        )
    }
}

/**
 * ردیف اقدام یا ناوبری فشرده برای گروه‌بندی داده‌ها، راهنما و درباره.
 */
@Composable
internal fun SettingsActionRow(
    title: String,
    subtitle: String? = null,
    icon: ImageVector,
    iconTint: Color,
    onClick: () -> Unit,
    testTag: String,
    trailingContent: (@Composable () -> Unit)? = null
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .clip(RoundedCornerShape(dimensions.cornerMedium))
            .clickable(onClick = onClick)
            .testTag(testTag)
            .padding(horizontal = 6.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(RoundedCornerShape(dimensions.cornerSmall))
                .background(iconTint.copy(alpha = 0.12f)),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = iconTint,
                modifier = Modifier.size(20.dp)
            )
        }

        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold,
                color = colors.onSurface
            )
            if (!subtitle.isNullOrBlank()) {
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }

        if (trailingContent != null) {
            trailingContent()
        } else {
            Icon(
                imageVector = YadinIcons.forward,
                contentDescription = null,
                tint = colors.onSurfaceVariant,
                modifier = Modifier.size(18.dp)
            )
        }
    }
}
