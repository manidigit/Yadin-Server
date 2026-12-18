package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity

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
 * فقط چیزی اضافه می‌کند که هدف از قبل ندارد و هرگز چیزی را بازنویسی یا حذف نمی‌کند.
 */
object CorrectionPlanner {

    fun copyLearning(
        source: List<LearningStateEntity>,
        existing: List<LearningStateEntity>,
        targetId: String,
        newId: () -> String,
        now: Long
    ): List<LearningStateEntity> {
        val have = existing.map { it.direction }.toSet()
        return source.filter { it.direction !in have }
            .map { it.copy(id = newId(), conceptId = targetId, updatedAt = now) }
    }

    fun copyDifficulty(
        source: List<DifficultyStateEntity>,
        existing: List<DifficultyStateEntity>,
        targetId: String,
        newId: () -> String,
        now: Long
    ): List<DifficultyStateEntity> {
        val have = existing.map { it.direction }.toSet()
        return source.filter { it.direction !in have }
            .map { it.copy(id = newId(), conceptId = targetId, updatedAt = now) }
    }

    fun copyFocus(
        source: FocusConceptEntity?,
        existing: FocusConceptEntity?,
        targetId: String,
        now: Long
    ): FocusConceptEntity? {
        if (source == null || existing != null) return null
        return source.copy(conceptId = targetId, updatedAt = now)
    }
}
