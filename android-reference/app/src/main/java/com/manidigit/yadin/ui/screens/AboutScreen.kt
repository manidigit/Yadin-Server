package com.manidigit.yadin.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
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
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.data.repository.AppUpdateState
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.components.YadinScreenHeader
import com.manidigit.yadin.ui.components.YadinSectionHeader
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

@Composable
fun AboutScreen(
    appUpdateState: AppUpdateState = AppUpdateState.Idle,
    onCheckAppUpdate: () -> Unit = {},
    onOpenAppUpdateSheet: () -> Unit = {},
    onStartOrInstallAppUpdate: () -> Unit = {},
    onBack: () -> Unit
) {
    BackHandler { onBack() }

    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current
    val context = LocalContext.current

    val currentVersionName = com.manidigit.yadin.BuildConfig.VERSION_NAME
    val currentVersionCode = com.manidigit.yadin.BuildConfig.VERSION_CODE.toString()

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
            // Header
            YadinScreenHeader(
                title = stringResource(R.string.about_title),
                subtitle = stringResource(R.string.about_subtitle),
                onBack = onBack
            )

            // Hero Brand Banner Card
            YadinCard(
                modifier = Modifier.fillMaxWidth(),
                backgroundColor = colors.surface
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    // Logo Box with Monogram and Sparkle Badge
                    Box(
                        contentAlignment = Alignment.TopEnd
                    ) {
                        Box(
                            modifier = Modifier
                                .size(80.dp)
                                .clip(RoundedCornerShape(dimensions.cornerMedium))
                                .background(colors.heroGradient),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = stringResource(R.string.app_monogram),
                                color = colors.onHero,
                                fontWeight = FontWeight.Black,
                                fontSize = 36.sp
                            )
                        }

                        // Sparkle badge overlay
                        Box(
                            modifier = Modifier
                                .size(24.dp)
                                .clip(CircleShape)
                                .background(colors.surface)
                                .padding(2.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clip(CircleShape)
                                    .background(colors.primary),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = YadinIcons.brandSparkle,
                                    contentDescription = null,
                                    tint = colors.onPrimary,
                                    modifier = Modifier.size(12.dp)
                                )
                            }
                        }
                    }

                    Text(
                        text = stringResource(R.string.about_app_full_name),
                        style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.Bold,
                        color = colors.onSurface
                    )

                    // Version Status Chip
                    Surface(
                        shape = CircleShape,
                        color = colors.primary.copy(alpha = 0.1f),
                        border = androidx.compose.foundation.BorderStroke(
                            1.dp,
                            colors.primary.copy(alpha = 0.25f)
                        )
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(colors.success)
                            )
                            Text(
                                text = stringResource(
                                    R.string.about_version_build,
                                    currentVersionName,
                                    currentVersionCode.formatDigits()
                                ) + " • " + stringResource(R.string.about_stable_build),
                                style = MaterialTheme.typography.labelMedium,
                                color = colors.primary,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }

                    Text(
                        text = stringResource(R.string.about_summary_text),
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurfaceVariant,
                        textAlign = TextAlign.Center,
                        lineHeight = 22.sp
                    )
                }
            }

            // Interactive OTA Update Status & Check Card
            AboutAppUpdateCard(
                currentVersionName = currentVersionName,
                currentVersionCode = currentVersionCode,
                state = appUpdateState,
                onCheckAppUpdate = onCheckAppUpdate,
                onOpenAppUpdateSheet = onOpenAppUpdateSheet,
                onStartOrInstallAppUpdate = onStartOrInstallAppUpdate
            )

            // Technical Specs Card
            YadinCard(
                modifier = Modifier.fillMaxWidth(),
                backgroundColor = colors.surface
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    YadinSectionHeader(
                        title = stringResource(R.string.about_tech_specs_title),
                        icon = YadinIcons.aboutInfo,
                        iconTint = colors.primary
                    )

                    TechRow(
                        label = stringResource(R.string.about_developer_label),
                        value = stringResource(R.string.about_developer_name)
                    )
                    HorizontalDivider(color = colors.outline.copy(alpha = 0.2f))

                    TechRow(
                        label = stringResource(R.string.about_version_label),
                        value = "$currentVersionName (${currentVersionCode.formatDigits()})"
                    )
                    HorizontalDivider(color = colors.outline.copy(alpha = 0.2f))

                    TechRow(
                        label = stringResource(R.string.about_vocab_count_label),
                        value = stringResource(R.string.about_vocab_count_val)
                    )
                    HorizontalDivider(color = colors.outline.copy(alpha = 0.2f))

                    TechRow(
                        label = stringResource(R.string.about_cloud_sync_label),
                        value = stringResource(R.string.about_cloud_sync_val)
                    )
                    HorizontalDivider(color = colors.outline.copy(alpha = 0.2f))

                    TechRow(
                        label = stringResource(R.string.about_leitner_engine_label),
                        value = stringResource(R.string.about_tech_engine_val)
                    )
                    HorizontalDivider(color = colors.outline.copy(alpha = 0.2f))

                    TechRow(
                        label = stringResource(R.string.about_difficulty_algo_label),
                        value = stringResource(R.string.about_tech_diff_val)
                    )
                    HorizontalDivider(color = colors.outline.copy(alpha = 0.2f))

                    TechRow(
                        label = stringResource(R.string.about_tech_direction_label),
                        value = stringResource(R.string.about_tech_direction_val)
                    )
                    HorizontalDivider(color = colors.outline.copy(alpha = 0.2f))

                    TechRow(
                        label = stringResource(R.string.about_local_db_label),
                        value = stringResource(R.string.about_tech_db_val)
                    )
                    HorizontalDivider(color = colors.outline.copy(alpha = 0.2f))

                    TechRow(
                        label = stringResource(R.string.about_theme_system_label),
                        value = stringResource(R.string.about_theme_system_value)
                    )
                }
            }

            // External Links & Actions (GitHub, WhatsApp, Web App, Share)
            Column(
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    // GitHub Button
                    ActionLinkCard(
                        modifier = Modifier.weight(1f),
                        icon = YadinIcons.developerCode,
                        title = stringResource(R.string.about_github_btn),
                        subtitle = stringResource(R.string.about_github_sub),
                        accentColor = colors.primary,
                        onClick = {
                            val intent = Intent(
                                Intent.ACTION_VIEW,
                                Uri.parse("https://github.com/manidigit/Yadin-Server")
                            )
                            context.startActivity(intent)
                        }
                    )

                    // WhatsApp Support Button
                    ActionLinkCard(
                        modifier = Modifier.weight(1f),
                        icon = YadinIcons.contactSupport,
                        title = stringResource(R.string.about_whatsapp_btn),
                        subtitle = stringResource(R.string.about_whatsapp_sub),
                        accentColor = colors.success,
                        onClick = {
                            val intent = Intent(
                                Intent.ACTION_VIEW,
                                Uri.parse("https://wa.me/34685644444")
                            )
                            context.startActivity(intent)
                        }
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    // Web App Button
                    ActionLinkCard(
                        modifier = Modifier.weight(1f),
                        icon = YadinIcons.languageDirection,
                        title = stringResource(R.string.about_web_app_btn),
                        subtitle = stringResource(R.string.about_web_app_sub),
                        accentColor = colors.accentPurple,
                        onClick = {
                            val intent = Intent(
                                Intent.ACTION_VIEW,
                                Uri.parse("https://yadin.manico.es")
                            )
                            context.startActivity(intent)
                        }
                    )

                    // Share Button
                    val shareSubject = stringResource(R.string.about_share_subject)
                    val shareText = stringResource(R.string.about_share_text)
                    ActionLinkCard(
                        modifier = Modifier.weight(1f),
                        icon = YadinIcons.share,
                        title = stringResource(R.string.about_share_btn),
                        subtitle = stringResource(R.string.about_share_sub),
                        accentColor = colors.info,
                        onClick = {
                            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_SUBJECT, shareSubject)
                                putExtra(Intent.EXTRA_TEXT, shareText)
                            }
                            context.startActivity(Intent.createChooser(shareIntent, shareSubject))
                        }
                    )
                }
            }

            // Core Pillars & Features
            YadinSectionHeader(
                title = stringResource(R.string.about_features_header_title),
                icon = YadinIcons.brandSparkle,
                iconTint = colors.primary
            )

            // Scientific Repetition
            AboutFeatureCard(
                icon = YadinIcons.retentionBrain,
                title = stringResource(R.string.about_feature1_title),
                description = stringResource(R.string.about_feature1_desc),
                color = colors.info
            )

            // Scheduling Engines
            AboutFeatureCard(
                icon = YadinIcons.leitnerBox,
                title = stringResource(R.string.about_feature2_title),
                description = stringResource(R.string.about_feature2_desc),
                color = colors.warning
            )

            // Dynamic Difficulty & Smart Quiz
            AboutFeatureCard(
                icon = YadinIcons.difficultySpectrum,
                title = stringResource(R.string.about_feature3_title),
                description = stringResource(R.string.about_feature3_desc),
                color = colors.primary
            )

            // Standard Word Bank & Backup
            AboutFeatureCard(
                icon = YadinIcons.databaseStorage,
                title = stringResource(R.string.about_feature4_title),
                description = stringResource(R.string.about_feature4_desc),
                color = colors.success
            )

            // Two-Way Cloud Sync & Web App
            AboutFeatureCard(
                icon = YadinIcons.brandSparkle,
                title = stringResource(R.string.about_feature5_title),
                description = stringResource(R.string.about_feature5_desc),
                color = colors.accentPurple
            )

            // Focus Pool & Linguistic Semantic Relations
            AboutFeatureCard(
                icon = YadinIcons.starFilled,
                title = stringResource(R.string.about_feature6_title),
                description = stringResource(R.string.about_feature6_desc),
                color = colors.secondary
            )

            // Footer & Copyright
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 12.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text(
                    text = stringResource(R.string.about_footer_prefix),
                    fontSize = 12.sp,
                    color = colors.onSurfaceVariant,
                    textAlign = TextAlign.Center
                )

                Text(
                    text = stringResource(R.string.about_copyright),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = colors.onSurfaceVariant.copy(alpha = 0.8f)
                )
            }

            Spacer(modifier = Modifier.height(16.dp))
        }

        // Back Button
        Button(
            onClick = onBack,
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp),
            shape = RoundedCornerShape(dimensions.cornerMedium),
            colors = ButtonDefaults.buttonColors(
                containerColor = colors.primary,
                contentColor = colors.onPrimary
            )
        ) {
            Text(stringResource(R.string.action_back), fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun AboutAppUpdateCard(
    currentVersionName: String,
    currentVersionCode: String,
    state: AppUpdateState,
    onCheckAppUpdate: () -> Unit,
    onOpenAppUpdateSheet: () -> Unit,
    onStartOrInstallAppUpdate: () -> Unit
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current

    val accent = when (state) {
        is AppUpdateState.ReadyToInstall,
        is AppUpdateState.UpToDate -> colors.success
        is AppUpdateState.PermissionRequired,
        is AppUpdateState.VersionCodeMismatch -> colors.warning
        is AppUpdateState.Available -> if (state.isMandatoryEffective) colors.warning else colors.primary
        is AppUpdateState.Error -> colors.error
        else -> colors.primary
    }

    val titleText = when (state) {
        is AppUpdateState.Available -> if (state.isMandatoryEffective) {
            stringResource(R.string.app_update_home_mandatory_title, state.info.versionName)
        } else {
            stringResource(R.string.app_update_home_available_title, state.info.versionName)
        }
        is AppUpdateState.VersionCodeMismatch -> stringResource(
            R.string.app_update_version_code_mismatch_title_fmt,
            state.info.versionName
        )
        is AppUpdateState.Downloading -> {
            val pct = (state.progress * 100f).toInt().coerceIn(0, 100)
            stringResource(R.string.app_update_home_downloading_title, state.info.versionName, pct.formatDigits())
        }
        is AppUpdateState.Verifying -> stringResource(R.string.app_update_home_verifying_title)
        is AppUpdateState.ReadyToInstall -> stringResource(R.string.app_update_home_ready_title, state.info.versionName)
        is AppUpdateState.PermissionRequired -> stringResource(R.string.app_update_home_permission_title, state.info.versionName)
        is AppUpdateState.Checking -> stringResource(R.string.app_update_checking)
        is AppUpdateState.UpToDate -> stringResource(R.string.app_update_up_to_date)
        is AppUpdateState.Error -> state.message
        AppUpdateState.Idle -> stringResource(
            R.string.about_version_build,
            currentVersionName,
            currentVersionCode.formatDigits()
        )
    }

    val subtitleText = when (state) {
        is AppUpdateState.Available -> stringResource(R.string.app_update_about_row_sub_available, state.info.versionName)
        is AppUpdateState.VersionCodeMismatch -> stringResource(
            R.string.app_update_version_code_mismatch_sub_fmt,
            state.info.versionCode.formatDigits(),
            state.currentVersionCode.formatDigits()
        )
        is AppUpdateState.ReadyToInstall -> stringResource(R.string.app_update_about_row_sub_ready)
        is AppUpdateState.Downloading -> stringResource(R.string.app_update_home_action_view)
        is AppUpdateState.Verifying -> stringResource(R.string.app_update_verifying_desc)
        is AppUpdateState.PermissionRequired -> stringResource(R.string.app_update_permission_title)
        is AppUpdateState.Error -> stringResource(R.string.app_update_btn_retry)
        is AppUpdateState.UpToDate -> stringResource(R.string.app_update_about_row_sub_check)
        is AppUpdateState.Checking -> stringResource(R.string.about_version_build, currentVersionName, currentVersionCode.formatDigits())
        AppUpdateState.Idle -> stringResource(R.string.app_update_about_row_sub_check)
    }

    val cardClickAction: () -> Unit = when (state) {
        is AppUpdateState.Available,
        is AppUpdateState.Downloading,
        is AppUpdateState.Verifying,
        is AppUpdateState.PermissionRequired,
        is AppUpdateState.VersionCodeMismatch -> onOpenAppUpdateSheet
        is AppUpdateState.ReadyToInstall -> onStartOrInstallAppUpdate
        is AppUpdateState.Error -> if (state.info != null) onOpenAppUpdateSheet else onCheckAppUpdate
        is AppUpdateState.Checking -> ({})
        is AppUpdateState.UpToDate,
        AppUpdateState.Idle -> onCheckAppUpdate
    }

    val cardShape = RoundedCornerShape(dimensions.cornerMedium)
    YadinCard(
        modifier = Modifier
            .fillMaxWidth()
            .minimumInteractiveComponentSize()
            .testTag("about_check_update_card"),
        shape = cardShape,
        backgroundColor = colors.surface,
        borderStroke = BorderStroke(1.dp, accent.copy(alpha = 0.35f)),
        onClick = if (state is AppUpdateState.Checking) null else cardClickAction
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(accent.copy(alpha = 0.06f))
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(CircleShape)
                        .background(accent.copy(alpha = 0.14f)),
                    contentAlignment = Alignment.Center
                ) {
                    if (state is AppUpdateState.Checking) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(20.dp),
                            strokeWidth = 2.dp,
                            color = accent
                        )
                    } else {
                        Icon(
                            imageVector = when (state) {
                                is AppUpdateState.ReadyToInstall,
                                is AppUpdateState.UpToDate -> YadinIcons.statusSuccess
                                is AppUpdateState.PermissionRequired,
                                is AppUpdateState.VersionCodeMismatch -> YadinIcons.statusWarning
                                is AppUpdateState.Error -> YadinIcons.statusError
                                else -> YadinIcons.systemUpdate
                            },
                            contentDescription = titleText,
                            tint = accent,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp)
                ) {
                    Text(
                        text = titleText,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = colors.onSurface,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = subtitleText,
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }

                val pillLabel = when (state) {
                    is AppUpdateState.ReadyToInstall -> stringResource(R.string.app_update_home_action_install)
                    is AppUpdateState.Available,
                    is AppUpdateState.PermissionRequired,
                    is AppUpdateState.VersionCodeMismatch,
                    is AppUpdateState.Downloading -> stringResource(R.string.app_update_home_action_view)
                    is AppUpdateState.Error -> stringResource(R.string.app_update_btn_retry)
                    else -> null
                }
                if (pillLabel != null) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(accent)
                            .padding(horizontal = 12.dp, vertical = 6.dp)
                    ) {
                        Text(
                            text = pillLabel,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = colors.onPrimary
                        )
                    }
                }
            }

            if (state is AppUpdateState.Downloading) {
                LinearProgressIndicator(
                    progress = { state.progress.coerceIn(0f, 1f) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(5.dp)
                        .clip(RoundedCornerShape(3.dp)),
                    color = accent,
                    trackColor = accent.copy(alpha = 0.18f)
                )
            } else if (state is AppUpdateState.Verifying) {
                LinearProgressIndicator(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(5.dp)
                        .clip(RoundedCornerShape(3.dp)),
                    color = accent,
                    trackColor = accent.copy(alpha = 0.18f)
                )
            }
        }
    }
}

@Composable
private fun TechRow(label: String, value: String) {
    val colors = LocalYadinColors.current
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = label,
            fontSize = 12.sp,
            color = colors.onSurfaceVariant
        )
        Text(
            text = value,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            color = colors.onSurface
        )
    }
}

@Composable
private fun ActionLinkCard(
    modifier: Modifier = Modifier,
    icon: ImageVector,
    title: String,
    subtitle: String,
    accentColor: Color,
    onClick: () -> Unit
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current

    Box(
        modifier = modifier
            .defaultMinSize(minHeight = 52.dp)
            .clip(RoundedCornerShape(dimensions.cornerMedium))
            .background(colors.surface)
            .border(
                1.dp,
                accentColor.copy(alpha = 0.35f),
                RoundedCornerShape(dimensions.cornerMedium)
            )
            .clickable(onClick = onClick)
            .padding(14.dp),
        contentAlignment = Alignment.Center
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(CircleShape)
                    .background(accentColor.copy(alpha = 0.12f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = title,
                    tint = accentColor,
                    modifier = Modifier.size(18.dp)
                )
            }

            Column {
                Text(
                    text = title,
                    fontWeight = FontWeight.Bold,
                    fontSize = 12.sp,
                    color = colors.onSurface
                )
                Text(
                    text = subtitle,
                    fontSize = 10.sp,
                    color = colors.onSurfaceVariant
                )
            }
        }
    }
}

@Composable
fun AboutFeatureCard(
    icon: ImageVector,
    title: String,
    description: String,
    color: Color
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current

    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(RoundedCornerShape(dimensions.cornerSmall))
                    .background(color.copy(alpha = 0.15f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = color,
                    modifier = Modifier.size(24.dp)
                )
            }

            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = colors.onSurface
                )
                Text(
                    text = description,
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.onSurfaceVariant,
                    lineHeight = 21.sp
                )
            }
        }
    }
}
