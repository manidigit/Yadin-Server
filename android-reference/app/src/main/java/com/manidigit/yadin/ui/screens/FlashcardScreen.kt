package com.manidigit.yadin.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.manidigit.yadin.R
import com.manidigit.yadin.domain.algorithm.FsrsAlgorithm
import com.manidigit.yadin.domain.algorithm.Sm2Quality
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.ReviewCard
import com.manidigit.yadin.ui.components.StudyNavItemStatus
import com.manidigit.yadin.ui.components.StudySessionHeader
import com.manidigit.yadin.ui.components.YadinCard
import com.manidigit.yadin.ui.theme.LocalYadinColors
import com.manidigit.yadin.ui.theme.LocalYadinDimensions
import com.manidigit.yadin.ui.util.TtsManager
import com.manidigit.yadin.ui.util.formatDigits
import com.manidigit.yadin.ui.viewmodel.FlashcardAnswerRecord

@Composable
fun FlashcardScreen(
    cards: List<ReviewCard>,
    currentIndex: Int,
    isFlipped: Boolean,
    userAnswers: Map<Int, FlashcardAnswerRecord> = emptyMap(),
    showCategory: Boolean = false,
    ttsEnabled: Boolean = true,
    ttsAutoPlay: Boolean = false,
    isSm2Mode: Boolean = false,
    isFsrsMode: Boolean = false,
    fsrsDesiredRetention: Double = FsrsAlgorithm.DEFAULT_DESIRED_RETENTION,
    onFlip: () -> Unit,
    onAnswer: (Boolean) -> Unit,
    onSm2Answer: (Sm2Quality) -> Unit = { onAnswer(it.isCorrect) },
    onToggleFocus: (String) -> Unit = {},
    onPreviousCard: () -> Unit = {},
    onNextCard: () -> Unit = {},
    onGoToCard: (Int) -> Unit = {},
    onOpenRelated: (String) -> Unit = {},
    relatedFocus: Set<String> = emptySet(),
    onExit: () -> Unit
) {
    val colors = LocalYadinColors.current
    val dimensions = LocalYadinDimensions.current
    val context = LocalContext.current

    var showExitConfirmDialog by remember { mutableStateOf(false) }
    var showHelpDialog by remember { mutableStateOf(false) }
    var hintRevealCount by remember { mutableStateOf(0) }

    if (cards.isEmpty() || currentIndex >= cards.size) {
        FlashcardEmptyState(onExit = onExit)
        return
    }

    BackHandler {
        showExitConfirmDialog = true
    }

    val card = cards[currentIndex]
    val currentAnswerRecord = userAnswers[currentIndex]
    val navItemStatuses = remember(cards.size, userAnswers) {
        List(cards.size) { idx ->
            val recorded = userAnswers[idx]
            when {
                recorded == null -> StudyNavItemStatus.PENDING
                recorded.isCorrect -> StudyNavItemStatus.CORRECT
                else -> StudyNavItemStatus.WRONG
            }
        }
    }

    val frontScrollState = rememberScrollState()
    val backScrollState = rememberScrollState()

    val rotationAnimatable = remember { Animatable(0f) }

    LaunchedEffect(currentIndex) {
        showHelpDialog = false
        hintRevealCount = 0
        frontScrollState.scrollTo(0)
        backScrollState.scrollTo(0)
        rotationAnimatable.snapTo(if (isFlipped) 180f else 0f)
    }

    val activeHintInfo = remember(card.conceptId, card.targetTranslations, hintRevealCount) {
        buildFlashcardHintInfo(
            rawTranslation = card.targetTranslations.firstOrNull(),
            revealCount = hintRevealCount.coerceAtLeast(1)
        )
    }

    val openHintDialog = {
        if (hintRevealCount == 0) {
            hintRevealCount = 1
        }
        showHelpDialog = true
    }

    LaunchedEffect(isFlipped) {
        val target = if (isFlipped) 180f else 0f
        if (rotationAnimatable.targetValue != target) {
            rotationAnimatable.animateTo(
                targetValue = target,
                animationSpec = tween(durationMillis = 300)
            )
        }
    }

    LaunchedEffect(card.conceptId, currentIndex, ttsEnabled, ttsAutoPlay) {
        if (ttsEnabled && ttsAutoPlay) {
            val frontLang = if (card.direction == CardDirection.NORMAL) "es" else "fa"
            TtsManager.speak(context, card.sourceText, frontLang, isAutoPlay = true)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(dimensions.screenPadding),
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        StudySessionHeader(
            currentIndex = currentIndex,
            totalCount = cards.size,
            progressText = stringResource(
                R.string.flashcard_card_progress,
                (currentIndex + 1).formatDigits(),
                cards.size.formatDigits()
            ),
            stage = card.stage,
            difficulty = card.difficulty,
            itemStatuses = navItemStatuses,
            exitContentDescription = stringResource(R.string.flashcard_exit_confirm_title),
            onExitClick = { showExitConfirmDialog = true },
            onSelectIndex = onGoToCard,
            navItemTagPrefix = "flashcard_nav_item"
        )

        // Flippable Flashcard
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .padding(vertical = 10.dp),
            contentAlignment = Alignment.Center
        ) {
            YadinCard(
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer {
                        rotationY = rotationAnimatable.value
                        cameraDistance = 16f * density
                    }
                    .clickable(enabled = !rotationAnimatable.isRunning) { onFlip() },
                shape = RoundedCornerShape(dimensions.cornerLarge),
                backgroundColor = colors.surface
            ) {
                val isShowingFront by remember { derivedStateOf { rotationAnimatable.value <= 90f } }
                if (isShowingFront) {
                    FlashcardFrontFace(
                        card = card,
                        showCategory = showCategory,
                        ttsEnabled = ttsEnabled,
                        frontScrollState = frontScrollState,
                        colors = colors,
                        inlineHintText = if (hintRevealCount > 0) activeHintInfo?.maskedPreview else null,
                        onShowHint = openHintDialog,
                        onToggleFocus = { onToggleFocus(card.conceptId) }
                    )
                } else {
                    FlashcardBackFace(
                        card = card,
                        showCategory = showCategory,
                        ttsEnabled = ttsEnabled,
                        backScrollState = backScrollState,
                        onOpenRelated = onOpenRelated,
                        relatedFocus = relatedFocus,
                        onRelatedFocus = onToggleFocus,
                        colors = colors,
                        onShowHint = openHintDialog,
                        onToggleFocus = { onToggleFocus(card.conceptId) }
                    )
                }
            }
        }

        FlashcardBottomControls(
            card = card,
            currentIndex = currentIndex,
            totalCount = cards.size,
            isFlipped = isFlipped,
            currentAnswerRecord = currentAnswerRecord,
            isSm2Mode = isSm2Mode,
            isFsrsMode = isFsrsMode,
            fsrsDesiredRetention = fsrsDesiredRetention,
            onFlip = onFlip,
            onAnswer = onAnswer,
            onSm2Answer = onSm2Answer,
            onPreviousCard = onPreviousCard,
            onNextCard = onNextCard,
            onOpenHint = openHintDialog
        )
    }

    if (showHelpDialog) {
        FlashcardHintDialog(
            card = card,
            activeHintInfo = activeHintInfo,
            hintRevealCount = hintRevealCount,
            ttsEnabled = ttsEnabled,
            onRevealMore = { hintRevealCount++ },
            onDismiss = { showHelpDialog = false }
        )
    }

    if (showExitConfirmDialog) {
        FlashcardExitConfirmDialog(
            onConfirmExit = {
                showExitConfirmDialog = false
                onExit()
            },
            onDismiss = { showExitConfirmDialog = false }
        )
    }
}
