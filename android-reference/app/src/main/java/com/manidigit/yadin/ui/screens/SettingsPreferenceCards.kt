package com.manidigit.yadin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.SpacedRepetitionAlgorithm
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.model.toStringRes
import com.manidigit.yadin.domain.model.toSubtitleRes
import com.manidigit.yadin.domain.model.toTitleRes
import com.manidigit.yadin.domain.subscription.SubscriptionUiState
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.components.YadinSectionHeader
import com.manidigit.yadin.ui.components.YadinSelectableChip
import com.manidigit.yadin.ui.components.getDifficultyIcon
import com.manidigit.yadin.ui.components.getReviewModeIcon
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.YadinIcons
import com.manidigit.yadin.ui.util.formatDigits

@Composable
internal fun SettingsAppearanceCard(
    currentThemeId: String,
    isDark: Boolean,
    uiLanguage: String,
    onSelectTheme: (String) -> Unit,
    onToggleDarkMode: (Boolean) -> Unit
) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.settings_appearance_section),
                icon = YadinIcons.themePalette,
                iconTint = colors.primary
            )

            val availableThemes = remember { com.manidigit.yadin.ui.theme.YadinThemeRegistry.allThemes() }
            val activeTheme = remember(currentThemeId) {
                com.manidigit.yadin.ui.theme.YadinThemeRegistry.getTheme(currentThemeId)
            }
            val activeThemeTitle = activeTheme.titleRes?.let { stringResource(it) }
                ?: activeTheme.localizedTitle(uiLanguage)

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(colors.surfaceVariant)
                        .clickable(enabled = availableThemes.size > 1) {
                            val currentIndex = availableThemes.indexOfFirst { it.id == activeTheme.id }
                            val nextTheme = availableThemes[(currentIndex + 1).coerceAtLeast(0) % availableThemes.size]
                            onSelectTheme(nextTheme.id)
                        }
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = stringResource(R.string.settings_theme_label),
                            style = MaterialTheme.typography.labelSmall,
                            color = colors.onSurfaceVariant,
                            fontSize = 10.sp
                        )
                        Text(
                            text = activeThemeTitle,
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Bold,
                            color = colors.onSurface
                        )
                    }
                }

                Spacer(modifier = Modifier.width(10.dp))

                IconButton(
                    onClick = { onToggleDarkMode(!isDark) },
                    modifier = Modifier
                        .size(46.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(colors.surfaceVariant)
                ) {
                    Icon(
                        imageVector = if (isDark) YadinIcons.lightMode else YadinIcons.darkMode,
                        contentDescription = stringResource(R.string.settings_toggle_dark_mode),
                        tint = if (isDark) colors.warning else colors.primary,
                        modifier = Modifier.size(22.dp)
                    )
                }
            }

            if (availableThemes.size > 1) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    availableThemes.forEach { themeSpec ->
                        val isSelected = themeSpec.id.equals(activeTheme.id, ignoreCase = true)
                        val label = themeSpec.titleRes?.let { stringResource(it) }
                            ?: themeSpec.localizedTitle(uiLanguage)
                        YadinSelectableChip(
                            text = label,
                            isSelected = isSelected,
                            icon = themeSpec.Icons.brandSparkle,
                            accentColor = colors.primary,
                            modifier = Modifier.weight(1f),
                            onClick = { onSelectTheme(themeSpec.id) }
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun SettingsDifficultyThresholdCard(
    difficultyThreshold: Int,
    onSetDifficultyThreshold: (Int) -> Unit
) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.settings_diff_threshold_title),
                icon = getDifficultyIcon(VocabularyDifficulty.MEDIUM),
                iconTint = colors.warning
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf(1, 2, 3, 4, 5).forEach { thresholdValue ->
                    val isSelected = (difficultyThreshold == thresholdValue)
                    val label = thresholdValue.formatDigits()

                    YadinSelectableChip(
                        text = label,
                        isSelected = isSelected,
                        accentColor = colors.warning,
                        preserveAccentWhenUnselected = true,
                        fontSize = 13.sp,
                        modifier = Modifier.weight(1f),
                        onClick = { onSetDifficultyThreshold(thresholdValue) }
                    )
                }
            }
        }
    }
}

@Composable
internal fun SettingsAlgorithmCard(
    reviewAlgorithm: SpacedRepetitionAlgorithm,
    fsrsDesiredRetention: Double,
    subscriptionUiState: SubscriptionUiState?,
    onRequestReviewAlgorithmChange: (SpacedRepetitionAlgorithm) -> Unit,
    onSetFsrsDesiredRetention: (Double) -> Unit
) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.settings_algo_section_title),
                subtitle = stringResource(R.string.settings_algo_section_desc),
                icon = YadinIcons.retentionBrain,
                iconTint = colors.info
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                SpacedRepetitionAlgorithm.entries.forEach { algo ->
                    val isSelected = (reviewAlgorithm == algo)
                    val algoIcon = when (algo) {
                        SpacedRepetitionAlgorithm.YADIN -> YadinIcons.leitnerBox
                        SpacedRepetitionAlgorithm.SM2 -> YadinIcons.retentionBrain
                        SpacedRepetitionAlgorithm.FSRS -> YadinIcons.brandSparkle
                    }
                    val algoAccent = when (algo) {
                        SpacedRepetitionAlgorithm.YADIN -> colors.primary
                        SpacedRepetitionAlgorithm.SM2 -> colors.info
                        SpacedRepetitionAlgorithm.FSRS -> colors.accentPurple
                    }
                    val isFsrsLocked = (algo == SpacedRepetitionAlgorithm.FSRS &&
                        subscriptionUiState != null &&
                        !subscriptionUiState.canActivateFsrs &&
                        reviewAlgorithm != SpacedRepetitionAlgorithm.FSRS)
                    val subtitleText = if (isFsrsLocked) {
                        stringResource(R.string.sub_fsrs_locked_badge)
                    } else {
                        stringResource(algo.toSubtitleRes())
                    }
                    YadinSelectableChip(
                        text = stringResource(algo.toTitleRes()),
                        subtitle = subtitleText,
                        icon = algoIcon,
                        isSelected = isSelected,
                        accentColor = if (isFsrsLocked) colors.onSurfaceVariant else algoAccent,
                        preserveAccentWhenUnselected = true,
                        highContrastSelection = true,
                        verticalLayout = true,
                        minHeight = 56.dp,
                        fontSize = 11.sp,
                        modifier = Modifier.weight(1f),
                        onClick = { onRequestReviewAlgorithmChange(algo) }
                    )
                }
            }

            if (reviewAlgorithm == SpacedRepetitionAlgorithm.FSRS) {
                Text(
                    text = stringResource(R.string.settings_fsrs_retention_title),
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = colors.onSurfaceVariant,
                    fontSize = 11.sp
                )
                val retentionOptions = listOf(
                    0.85 to R.string.settings_fsrs_retention_85,
                    0.90 to R.string.settings_fsrs_retention_90,
                    0.95 to R.string.settings_fsrs_retention_95
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    retentionOptions.forEach { (retVal, labelRes) ->
                        val isRetSelected = kotlin.math.abs(fsrsDesiredRetention - retVal) < 0.02
                        YadinSelectableChip(
                            text = stringResource(labelRes),
                            isSelected = isRetSelected,
                            accentColor = colors.accentPurple,
                            preserveAccentWhenUnselected = true,
                            highContrastSelection = true,
                            fontSize = 11.sp,
                            modifier = Modifier.weight(1f),
                            onClick = { onSetFsrsDesiredRetention(retVal) }
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun SettingsLanguageDirectionCard(
    languageDirection: CardDirection,
    onSetLanguageDirection: (CardDirection) -> Unit
) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.settings_language_direction_title),
                icon = YadinIcons.languageDirection,
                iconTint = colors.primary
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                val isNormal = (languageDirection == CardDirection.NORMAL)
                LanguageDirectionPill(
                    title = stringResource(R.string.settings_lang_normal),
                    subtitle = "es → fa",
                    isSelected = isNormal,
                    modifier = Modifier.weight(1f),
                    onClick = { onSetLanguageDirection(CardDirection.NORMAL) }
                )
                LanguageDirectionPill(
                    title = stringResource(R.string.settings_lang_reverse),
                    subtitle = "fa → es",
                    isSelected = !isNormal,
                    modifier = Modifier.weight(1f),
                    onClick = { onSetLanguageDirection(CardDirection.REVERSE) }
                )
            }
        }
    }
}

@Composable
internal fun SettingsUiLanguageCard(
    uiLanguage: String,
    onSetUiLanguage: (String) -> Unit
) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.settings_ui_lang_title),
                icon = YadinIcons.uiLanguage,
                iconTint = colors.accentPurple
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                val isFa = (uiLanguage == "fa")
                LanguageDirectionPill(
                    title = stringResource(R.string.settings_ui_lang_fa),
                    subtitle = stringResource(R.string.settings_ui_lang_fa_sub),
                    isSelected = isFa,
                    modifier = Modifier.weight(1f),
                    onClick = { onSetUiLanguage("fa") }
                )
                LanguageDirectionPill(
                    title = stringResource(R.string.settings_ui_lang_en),
                    subtitle = stringResource(R.string.settings_ui_lang_en_sub),
                    isSelected = !isFa,
                    modifier = Modifier.weight(1f),
                    onClick = { onSetUiLanguage("en") }
                )
            }
        }
    }
}

@Composable
internal fun SettingsTtsCard(
    ttsEnabled: Boolean,
    ttsAutoPlay: Boolean,
    ttsSpeechRate: Float,
    onSetTtsEnabled: (Boolean) -> Unit,
    onSetTtsAutoPlay: (Boolean) -> Unit,
    onSetTtsSpeechRate: (Float) -> Unit
) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.settings_tts_section_title),
                icon = YadinIcons.speakAudio,
                iconTint = colors.primary
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                YadinSelectableChip(
                    text = stringResource(R.string.settings_tts_enabled),
                    isSelected = ttsEnabled,
                    accentColor = colors.primary,
                    preserveAccentWhenUnselected = true,
                    modifier = Modifier.weight(1f),
                    onClick = { onSetTtsEnabled(!ttsEnabled) }
                )
                YadinSelectableChip(
                    text = stringResource(R.string.settings_tts_auto_play),
                    isSelected = ttsAutoPlay,
                    accentColor = colors.info,
                    preserveAccentWhenUnselected = true,
                    modifier = Modifier.weight(1f),
                    onClick = { onSetTtsAutoPlay(!ttsAutoPlay) }
                )
            }

            Text(
                text = stringResource(R.string.settings_tts_rate_label),
                style = MaterialTheme.typography.labelMedium,
                color = colors.onSurfaceVariant,
                fontSize = 11.sp
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf(0.75f to "0.75x", 0.9f to "0.9x", 1.0f to "1.0x", 1.25f to "1.25x").forEach { (rateVal, rateLabel) ->
                    val isSelected = kotlin.math.abs(ttsSpeechRate - rateVal) < 0.05f
                    YadinSelectableChip(
                        text = rateLabel.formatDigits(),
                        isSelected = isSelected,
                        accentColor = colors.primary,
                        preserveAccentWhenUnselected = true,
                        modifier = Modifier.weight(1f),
                        onClick = { onSetTtsSpeechRate(rateVal) }
                    )
                }
            }
        }
    }
}

@Composable
internal fun SettingsReviewPreferencesCard(
    showCategoryInReview: Boolean,
    defaultReviewMode: ReviewMode,
    defaultQuizLevel: QuizLevel,
    quizAutoAdvanceSeconds: Int,
    dailyGoal: Int = 20,
    defaultSessionLimit: Int = 20,
    onSetShowCategoryInReview: (Boolean) -> Unit,
    onSetDefaultReviewMode: (ReviewMode) -> Unit,
    onSetDefaultQuizLevel: (QuizLevel) -> Unit,
    onSetQuizAutoAdvanceSeconds: (Int) -> Unit,
    onSetDailyGoal: (Int) -> Unit = {},
    onSetDefaultSessionLimit: (Int) -> Unit = {}
) {
    val colors = LocalYadinColors.current
    YadinCard(
        modifier = Modifier.fillMaxWidth(),
        backgroundColor = colors.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            YadinSectionHeader(
                title = stringResource(R.string.settings_review_prefs_title),
                icon = getReviewModeIcon(ReviewMode.QUIZ),
                iconTint = colors.accentPurple
            )

            YadinSelectableChip(
                text = stringResource(R.string.settings_show_cat_in_review),
                isSelected = showCategoryInReview,
                accentColor = colors.accentPurple,
                preserveAccentWhenUnselected = true,
                modifier = Modifier.fillMaxWidth(),
                onClick = { onSetShowCategoryInReview(!showCategoryInReview) }
            )

            Text(
                text = stringResource(R.string.settings_default_mode_label),
                style = MaterialTheme.typography.labelMedium,
                color = colors.onSurfaceVariant,
                fontSize = 11.sp
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                YadinSelectableChip(
                    text = stringResource(R.string.review_mode_quiz),
                    isSelected = (defaultReviewMode == ReviewMode.QUIZ),
                    accentColor = colors.primary,
                    preserveAccentWhenUnselected = true,
                    modifier = Modifier.weight(1f),
                    onClick = { onSetDefaultReviewMode(ReviewMode.QUIZ) }
                )
                YadinSelectableChip(
                    text = stringResource(R.string.review_mode_flashcard),
                    isSelected = (defaultReviewMode == ReviewMode.FLASHCARD),
                    accentColor = colors.primary,
                    preserveAccentWhenUnselected = true,
                    modifier = Modifier.weight(1f),
                    onClick = { onSetDefaultReviewMode(ReviewMode.FLASHCARD) }
                )
            }

            Text(
                text = stringResource(R.string.settings_default_quiz_level_label),
                style = MaterialTheme.typography.labelMedium,
                color = colors.onSurfaceVariant,
                fontSize = 11.sp
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                QuizLevel.entries.forEach { lvl ->
                    YadinSelectableChip(
                        text = stringResource(lvl.toStringRes()),
                        isSelected = (defaultQuizLevel == lvl),
                        accentColor = colors.info,
                        preserveAccentWhenUnselected = true,
                        modifier = Modifier.weight(1f),
                        onClick = { onSetDefaultQuizLevel(lvl) }
                    )
                }
            }

            Text(
                text = stringResource(R.string.settings_auto_advance_label),
                style = MaterialTheme.typography.labelMedium,
                color = colors.onSurfaceVariant,
                fontSize = 11.sp
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf(0, 1, 2, 3, 5).forEach { secVal ->
                    val isSelected = (quizAutoAdvanceSeconds == secVal)
                    val label = if (secVal == 0) {
                        stringResource(R.string.settings_auto_advance_off)
                    } else {
                        stringResource(R.string.settings_auto_advance_sec_fmt, secVal.formatDigits())
                    }
                    YadinSelectableChip(
                        text = label,
                        isSelected = isSelected,
                        accentColor = colors.accentPurple,
                        preserveAccentWhenUnselected = true,
                        modifier = Modifier.weight(1f),
                        onClick = { onSetQuizAutoAdvanceSeconds(secVal) }
                    )
                }
            }

            Text(
                text = stringResource(R.string.settings_daily_goal_label, dailyGoal.formatDigits()),
                style = MaterialTheme.typography.labelMedium,
                color = colors.onSurfaceVariant,
                fontSize = 11.sp
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf(10, 20, 30, 50, 100).forEach { goalVal ->
                    YadinSelectableChip(
                        text = goalVal.formatDigits(),
                        isSelected = (dailyGoal == goalVal),
                        accentColor = colors.primary,
                        preserveAccentWhenUnselected = true,
                        modifier = Modifier.weight(1f),
                        onClick = { onSetDailyGoal(goalVal) }
                    )
                }
            }

            Text(
                text = stringResource(R.string.settings_default_session_limit_label, defaultSessionLimit.formatDigits()),
                style = MaterialTheme.typography.labelMedium,
                color = colors.onSurfaceVariant,
                fontSize = 11.sp
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf(10, 20, 30, 50, 100).forEach { limitVal ->
                    YadinSelectableChip(
                        text = limitVal.formatDigits(),
                        isSelected = (defaultSessionLimit == limitVal),
                        accentColor = colors.info,
                        preserveAccentWhenUnselected = true,
                        modifier = Modifier.weight(1f),
                        onClick = { onSetDefaultSessionLimit(limitVal) }
                    )
                }
            }
        }
    }
}
