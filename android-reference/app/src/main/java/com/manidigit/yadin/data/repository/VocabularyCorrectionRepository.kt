package com.manidigit.yadin.data.repository

import androidx.room.withTransaction
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.sync.SyncOutboxRecorder
import com.manidigit.yadin.domain.algorithm.CorrectionEntry
import com.manidigit.yadin.domain.algorithm.CorrectionPlanner
import com.manidigit.yadin.domain.algorithm.CorrectionTarget
import org.json.JSONObject
import java.util.UUID

/** خلاصهٔ اصلاحات واژگان که هنوز روی گوشی اعمال نشده‌اند. */
data class CorrectionSummary(
    val pendingTargets: Int = 0,
    val waitingForSync: Int = 0
)

/**
 * کپی تاریخچهٔ یادگیری از مدخل ترکیبی قدیمی به واژه‌های جداشده.
 * متن واژه‌ها را سرور تغییر می‌دهد؛ این کلاس فقط وضعیت یادگیری، سختی و تمرکز را اضافه می‌کند.
 * هیچ چیزی حذف یا بازنویسی نمی‌شود و اجرای دوباره اثری ندارد.
 */
class VocabularyCorrectionRepository(
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val syncOutboxRecorder: SyncOutboxRecorder?,
    private val bundleLoader: () -> List<String>
) {
    private val focusDao by lazy { database.focusConceptDao() }

    private class Plan(
        val learning: List<LearningStateEntity>,
        val difficulty: List<DifficultyStateEntity>,
        val focus: FocusConceptEntity?
    ) {
        val isEmpty get() = learning.isEmpty() && difficulty.isEmpty() && focus == null
    }

    private class Result(val plans: List<Plan>, val waitingForSync: Int)

    private fun parseEntries(): List<CorrectionEntry> {
        val out = mutableListOf<CorrectionEntry>()
        for (text in bundleLoader()) {
            val arr = JSONObject(text).optJSONArray("entries") ?: continue
            for (i in 0 until arr.length()) {
                val e = arr.getJSONObject(i)
                val ts = e.getJSONArray("targets")
                out += CorrectionEntry(
                    sourceId = e.getString("sourceId"),
                    expectedEs = e.optString("expectedEs"),
                    targets = (0 until ts.length()).map {
                        val t = ts.getJSONObject(it)
                        CorrectionTarget(t.getString("id"), t.optString("es"))
                    },
                    deactivated = e.optBoolean("deactivated", false)
                )
            }
        }
        return out
    }

    private suspend fun buildPlans(): Result {
        val plans = mutableListOf<Plan>()
        var waiting = 0
        val now = System.currentTimeMillis()
        for (entry in parseEntries()) {
            if (conceptDao.getConceptById(entry.sourceId) == null) continue
            val srcEs = conceptDao.getContentsForConcept(entry.sourceId)
                .firstOrNull { it.languageCode == "es" && it.contentType == "term" }
                ?.text
            val selfTargetEs = entry.targets.firstOrNull { it.id == entry.sourceId }?.es.orEmpty()
            if (!CorrectionPlanner.looseSpanishMatch(srcEs, entry.expectedEs, selfTargetEs)) continue

            val srcLearning = learningDao.getLearningStatesForConcept(entry.sourceId)
            val srcDifficulty = learningDao.getDifficultyStatesForConcept(entry.sourceId)
            val srcFocus = focusDao.getFocusConcept(entry.sourceId)
            val practicedSrcDirs = srcLearning
                .filter { CorrectionPlanner.isPracticedLearning(it) }
                .map { it.direction }
                .toSet()
            val hasCopyableSrc = practicedSrcDirs.isNotEmpty() ||
                srcDifficulty.any { CorrectionPlanner.isModifiedDifficulty(it, practicedSrcDirs) } ||
                srcFocus?.isFocused == true
            if (!hasCopyableSrc) continue

            for (target in entry.targets) {
                if (target.id == entry.sourceId) continue
                val targetConcept = conceptDao.getConceptById(target.id)
                if (targetConcept == null) {
                    waiting++
                    continue
                }
                if (!targetConcept.active) continue
                val targetEs = conceptDao.getContentsForConcept(target.id)
                    .firstOrNull { it.languageCode == "es" && it.contentType == "term" }
                    ?.text
                if (!CorrectionPlanner.looseSpanishMatch(targetEs, target.es)) continue

                val targetLearning = learningDao.getLearningStatesForConcept(target.id)
                val targetDifficulty = learningDao.getDifficultyStatesForConcept(target.id)
                val practicedTargetDirs = targetLearning
                    .filter { CorrectionPlanner.isPracticedLearning(it) }
                    .map { it.direction }
                    .toSet()

                val learningNow = maxOf(
                    now,
                    (targetLearning.maxOfOrNull { it.updatedAt } ?: 0L) + 1L,
                    (srcLearning.maxOfOrNull { it.updatedAt } ?: 0L) + 1L
                )
                val difficultyNow = maxOf(
                    now,
                    (targetDifficulty.maxOfOrNull { it.updatedAt } ?: 0L) + 1L,
                    (srcDifficulty.maxOfOrNull { it.updatedAt } ?: 0L) + 1L
                )
                val focusNow = maxOf(now, (srcFocus?.updatedAt ?: 0L) + 1L)

                val plan = Plan(
                    learning = CorrectionPlanner.copyLearning(
                        srcLearning, targetLearning,
                        target.id, { UUID.randomUUID().toString() }, learningNow
                    ),
                    difficulty = CorrectionPlanner.copyDifficulty(
                        srcDifficulty, targetDifficulty,
                        target.id, { UUID.randomUUID().toString() }, difficultyNow,
                        practicedSourceDirections = practicedSrcDirs,
                        practicedExistingDirections = practicedTargetDirs
                    ),
                    focus = CorrectionPlanner.copyFocus(srcFocus, focusDao.getFocusConcept(target.id), target.id, focusNow)
                )
                if (!plan.isEmpty) plans += plan
            }
        }
        return Result(plans, waiting)
    }

    /** پیش‌نمایش بدون هیچ تغییری. */
    suspend fun preview(): CorrectionSummary {
        val r = buildPlans()
        return CorrectionSummary(pendingTargets = r.plans.size, waitingForSync = r.waitingForSync)
    }

    /** اعمال کپی تاریخچه و ثبت هم‌زمان در صف همگام‌سازی. تعداد واژه‌هایی را برمی‌گرداند که تاریخچه گرفتند. */
    suspend fun apply(): Int {
        val r = buildPlans()
        if (r.plans.isEmpty()) return 0
        database.withTransaction {
            for (p in r.plans) {
                if (p.learning.isNotEmpty()) learningDao.insertLearningStates(p.learning)
                if (p.difficulty.isNotEmpty()) learningDao.insertDifficultyStates(p.difficulty)
                p.focus?.let { focusDao.upsertFocusConcept(it) }
            }
            for (p in r.plans) {
                p.learning.forEach { syncOutboxRecorder?.recordLearningState(it) }
                p.difficulty.forEach { syncOutboxRecorder?.recordDifficultyState(it) }
                p.focus?.let { syncOutboxRecorder?.recordFocusConcept(it) }
            }
        }
        return r.plans.size
    }
}
