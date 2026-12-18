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
            val srcLearning = learningDao.getLearningStatesForConcept(entry.sourceId)
            val srcDifficulty = learningDao.getDifficultyStatesForConcept(entry.sourceId)
            val srcFocus = focusDao.getFocusConcept(entry.sourceId)
            if (srcLearning.isEmpty() && srcDifficulty.isEmpty() && srcFocus == null) continue
            for (target in entry.targets) {
                if (target.id == entry.sourceId) continue
                if (conceptDao.getConceptById(target.id) == null) {
                    waiting++
                    continue
                }
                val plan = Plan(
                    learning = CorrectionPlanner.copyLearning(
                        srcLearning, learningDao.getLearningStatesForConcept(target.id),
                        target.id, { UUID.randomUUID().toString() }, now
                    ),
                    difficulty = CorrectionPlanner.copyDifficulty(
                        srcDifficulty, learningDao.getDifficultyStatesForConcept(target.id),
                        target.id, { UUID.randomUUID().toString() }, now
                    ),
                    focus = CorrectionPlanner.copyFocus(srcFocus, focusDao.getFocusConcept(target.id), target.id, now)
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

    /** اعمال کپی تاریخچه. تعداد واژه‌هایی را برمی‌گرداند که تاریخچه گرفتند. */
    suspend fun apply(): Int {
        val r = buildPlans()
        if (r.plans.isEmpty()) return 0
        database.withTransaction {
            for (p in r.plans) {
                if (p.learning.isNotEmpty()) learningDao.insertLearningStatesIgnore(p.learning)
                if (p.difficulty.isNotEmpty()) learningDao.insertDifficultyStatesIgnore(p.difficulty)
                p.focus?.let { focusDao.upsertFocusConcept(it) }
            }
        }
        // ثبت برای همگام‌سازی؛ خطای آن نباید کپی انجام‌شده را خراب کند
        runCatching {
            for (p in r.plans) {
                p.learning.forEach { syncOutboxRecorder?.recordLearningState(it) }
                p.difficulty.forEach { syncOutboxRecorder?.recordDifficultyState(it) }
                p.focus?.let { syncOutboxRecorder?.recordFocusConcept(it) }
            }
        }
        return r.plans.size
    }
}
