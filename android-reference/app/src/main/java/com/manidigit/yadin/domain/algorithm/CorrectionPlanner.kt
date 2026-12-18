package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Stage
import java.text.Normalizer
import java.util.Locale

/** یک واژهٔ هدف در فهرست اصلاحات سرور. */
data class CorrectionTarget(val id: String, val es: String)

/** یک مدخل ترکیبی که به چند واژه جدا شده است. */
data class CorrectionEntry(
    val sourceId: String,
    val expectedEs: String,
    val targets: List<CorrectionTarget>,
    val deactivated: Boolean
)

/**
 * منطق خالص کپی تاریخچه از مدخل اصلی به واژه‌های جداشده.
 * فقط پیشرفت واقعی مبدأ را به مقصدهای تمرین‌نشده منتقل می‌کند و هرگز تاریخچهٔ تمرین‌شدهٔ مقصد را بازنویسی نمی‌کند.
 */
object CorrectionPlanner {

    private val COMBINING_DIACRITICS = Regex("\\p{M}+")
    private val PUNCT_AND_SLASH = Regex("[¡!¿?.,،:;()\\[\\]{}\"'«»/]+")
    private val MULTISPACE = Regex("\\s+")

    fun isPracticedLearning(state: LearningStateEntity): Boolean {
        return state.lastReviewedDay != null ||
            state.stage != Stage.DAILY ||
            state.sm2Repetitions > 0 ||
            state.fsrsReps > 0 ||
            state.fsrsLapses > 0
    }

    fun isModifiedDifficulty(
        state: DifficultyStateEntity,
        practicedDirections: Set<CardDirection>
    ): Boolean {
        return state.consecutiveCorrect > 0 ||
            state.consecutiveWrong > 0 ||
            state.direction in practicedDirections
    }

    fun normalizeSpanishComparisonKey(text: String?): String {
        if (text.isNullOrBlank()) return ""
        val nfd = Normalizer.normalize(text.trim().lowercase(Locale.ROOT), Normalizer.Form.NFD)
        val noDiacritics = COMBINING_DIACRITICS.replace(nfd, "")
        val noPunct = PUNCT_AND_SLASH.replace(noDiacritics, " ")
        return MULTISPACE.replace(noPunct.trim(), " ")
    }

    fun looseSpanishMatch(actualEs: String?, vararg expectedOptions: String): Boolean {
        val actualKey = normalizeSpanishComparisonKey(actualEs)
        if (actualKey.isEmpty()) return true
        val validExpected = expectedOptions.map(::normalizeSpanishComparisonKey).filter { it.isNotEmpty() }
        if (validExpected.isEmpty()) return true
        return actualKey in validExpected
    }

    fun copyLearning(
        source: List<LearningStateEntity>,
        existing: List<LearningStateEntity>,
        targetId: String,
        newId: () -> String,
        now: Long
    ): List<LearningStateEntity> {
        val existingByDir = existing.associateBy { it.direction }
        return source
            .filter(::isPracticedLearning)
            .mapNotNull { src ->
                val cur = existingByDir[src.direction]
                if (cur != null && isPracticedLearning(cur)) {
                    null
                } else {
                    src.copy(
                        id = cur?.id ?: newId(),
                        conceptId = targetId,
                        createdAt = cur?.createdAt ?: src.createdAt,
                        updatedAt = now
                    )
                }
            }
    }

    fun copyDifficulty(
        source: List<DifficultyStateEntity>,
        existing: List<DifficultyStateEntity>,
        targetId: String,
        newId: () -> String,
        now: Long,
        practicedSourceDirections: Set<CardDirection> = emptySet(),
        practicedExistingDirections: Set<CardDirection> = emptySet()
    ): List<DifficultyStateEntity> {
        val existingByDir = existing.associateBy { it.direction }
        return source
            .filter { isModifiedDifficulty(it, practicedSourceDirections) }
            .mapNotNull { src ->
                val cur = existingByDir[src.direction]
                if (cur != null && isModifiedDifficulty(cur, practicedExistingDirections)) {
                    null
                } else {
                    src.copy(
                        id = cur?.id ?: newId(),
                        conceptId = targetId,
                        updatedAt = now
                    )
                }
            }
    }

    fun copyFocus(
        source: FocusConceptEntity?,
        existing: FocusConceptEntity?,
        targetId: String,
        now: Long
    ): FocusConceptEntity? {
        if (source == null || !source.isFocused || existing != null) return null
        return source.copy(conceptId = targetId, createdAt = now, updatedAt = now)
    }
}
