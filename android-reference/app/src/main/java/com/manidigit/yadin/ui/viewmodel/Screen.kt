package com.manidigit.yadin.ui.viewmodel

import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.VocabularyDifficulty

/**
 * نمایشگرهای مختلف برنامه در ساختار درختی ناوبری
 */
sealed class Screen {
    object Splash : Screen()
    object Home : Screen()
    data class ReviewSetup(
        val initialType: ReviewType = ReviewType.RANDOM,
        val initialDifficulties: Set<VocabularyDifficulty> = emptySet(),
        val initialOnlyFocused: Boolean = false,
        val initialFreePracticeFocus: Boolean = false
    ) : Screen()
    object Flashcard : Screen()
    object Quiz : Screen()
    object SessionSummary : Screen()
    object Library : Screen()
    data class WordDetailScreen(val conceptId: String) : Screen()
    data class EditWordScreen(val conceptId: String? = null) : Screen()
    object ImportPreview : Screen()
    object ImportReview : Screen()
    object ProgressStats : Screen()
    object Settings : Screen()
    object Backup : Screen()
    object Help : Screen()
    object About : Screen()
}
