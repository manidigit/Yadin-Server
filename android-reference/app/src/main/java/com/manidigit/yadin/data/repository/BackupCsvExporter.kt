package com.manidigit.yadin.data.repository

import android.content.Context
import com.manidigit.yadin.R
import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.dao.SettingsDao
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.StringWriter
import java.io.Writer
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Dedicated Excel-compatible CSV backup exporter extracted from BackupRepository.kt.
 * Keeps spreadsheet formula-injection sanitization and UTF-8 BOM handling in one place.
 */
internal class BackupCsvExporter(
    private val context: Context,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val settingsDao: SettingsDao,
    private val achievementDao: AchievementDao,
    private val tr: (fa: String, en: String) -> String,
    private val formatStageName: (Stage) -> String,
    private val formatDiffName: (VocabularyDifficulty) -> String
) {

    suspend fun writeVocabularyExcelCsv(
        writer: Writer,
        options: BackupOptions = BackupOptions(),
        writeBom: Boolean = true,
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ) = withContext(Dispatchers.IO) {
        onProgress(0.1f, tr("در حال بارگذاری کلمات و دسته‌بندی‌ها...", "Loading words and categories..."))
        val categories = conceptDao.getAllCategories().associateBy { it.id }
        val allConcepts = conceptDao.getAllConcepts().filter { it.active }
        val allContentsByConcept = conceptDao.getAllContents().groupBy { it.conceptId }
        val learningMap = learningDao.getAllLearningStates().associateBy { it.conceptId to it.direction }
        val diffMap = learningDao.getAllDifficultyStates().associateBy { it.conceptId to it.direction }

        onProgress(0.5f, tr("در حال ساخت سطرهای اکسل...", "Building Excel rows..."))
        // Prepend UTF-8 BOM so Microsoft Excel seamlessly opens Persian & Spanish characters without corruption
        if (writeBom) {
            writer.write("\uFEFF")
        }

        val headers = mutableListOf<String>()
        headers.add(context.getString(R.string.csv_col_row))
        headers.add(context.getString(R.string.csv_col_source_word))
        headers.add(context.getString(R.string.csv_col_target_translations))
        if (options.includeCategories) headers.add(context.getString(R.string.csv_col_category))
        if (options.includeReviewStats) {
            headers.add(context.getString(R.string.csv_col_stage_normal))
            headers.add(context.getString(R.string.csv_col_stage_reverse))
        }
        if (options.includeDifficulty) {
            headers.add(context.getString(R.string.csv_col_diff_normal))
            headers.add(context.getString(R.string.csv_col_diff_reverse))
        }
        headers.add(context.getString(R.string.csv_col_notes))
        headers.add(context.getString(R.string.csv_col_concept_id))

        writer.write(headers.joinToString(",") { escapeCsv(it) } + "\n")

        val defaultCategoryLabel = context.getString(R.string.csv_default_category)
        val readyToLearnLabel = context.getString(R.string.csv_stage_ready)
        val defaultDiffLabel = formatDiffName(VocabularyDifficulty.EASY)

        allConcepts.forEachIndexed { index, concept ->
            val contents = allContentsByConcept[concept.id] ?: emptyList()
            val esText = contents.firstOrNull { it.languageCode == "es" }?.text ?: ""
            val faTranslations = contents.filter { it.languageCode == "fa" }.map { it.text }.joinToString(" ، ")
            val catName = categories[concept.categoryId]?.name ?: defaultCategoryLabel

            val stageNormal = learningMap[concept.id to CardDirection.NORMAL]?.stage?.let { formatStageName(it) } ?: readyToLearnLabel
            val stageReverse = learningMap[concept.id to CardDirection.REVERSE]?.stage?.let { formatStageName(it) } ?: readyToLearnLabel

            val diffNormal = diffMap[concept.id to CardDirection.NORMAL]?.current?.let { formatDiffName(it) } ?: defaultDiffLabel
            val diffReverse = diffMap[concept.id to CardDirection.REVERSE]?.current?.let { formatDiffName(it) } ?: defaultDiffLabel

            val note = contents.firstOrNull { it.languageCode == "es" }?.note ?: ""

            val row = mutableListOf<String>()
            row.add((index + 1).toString())
            row.add(esText)
            row.add(faTranslations)
            if (options.includeCategories) row.add(catName)
            if (options.includeReviewStats) {
                row.add(stageNormal)
                row.add(stageReverse)
            }
            if (options.includeDifficulty) {
                row.add(diffNormal)
                row.add(diffReverse)
            }
            row.add(note)
            row.add(concept.id)

            writer.write(row.joinToString(",") { escapeCsv(it) } + "\n")
        }

        writer.flush()
        onProgress(1f, context.getString(R.string.backup_action_success))
    }

    suspend fun createVocabularyExcelCsv(
        options: BackupOptions = BackupOptions(),
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ): String = withContext(Dispatchers.IO) {
        val sw = StringWriter()
        writeVocabularyExcelCsv(sw, options, writeBom = true, onProgress = onProgress)
        sw.toString()
    }

    suspend fun writeCompleteExcelCsv(
        writer: Writer,
        options: BackupOptions = BackupOptions(),
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ) = withContext(Dispatchers.IO) {
        onProgress(0.1f, tr("در حال آماده‌سازی خروجی جامع اکسل...", "Preparing complete Excel export..."))
        writer.write("\uFEFF") // UTF-8 BOM

        writer.write(escapeCsv("=========================================") + "\n")
        writer.write(escapeCsv(context.getString(R.string.csv_master_export_title)) + "\n")
        writer.write(escapeCsv(context.getString(R.string.csv_export_date_fmt, SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(Date()))) + "\n")
        writer.write(escapeCsv("=========================================") + "\n\n")

        if (options.includeVocabulary) {
            onProgress(0.3f, context.getString(R.string.backup_generating_excel))
            writer.write(escapeCsv(context.getString(R.string.csv_section_vocabulary)) + "\n")
            writeVocabularyExcelCsv(writer, options, writeBom = false) { _, _ -> }
            writer.write("\n\n")
        }

        if (options.includeStreakAndProgress || options.includeProcessHistory) {
            onProgress(0.6f, context.getString(R.string.backup_generating_excel))
            writeProgressExcelCsv(writer, writeBom = false) { _, _ -> }
            writer.write("\n\n")
        }

        if (options.includeSettings) {
            onProgress(0.85f, context.getString(R.string.backup_generating_excel))
            writer.write(escapeCsv(context.getString(R.string.csv_section_settings_achievements)) + "\n")
            writer.write(listOf(context.getString(R.string.csv_col_setting_key), context.getString(R.string.csv_col_setting_value)).joinToString(",") { escapeCsv(it) } + "\n")
            val settings = settingsDao.getAllSettings()
            settings.forEach { s ->
                writer.write(listOf(s.key, s.value).joinToString(",") { escapeCsv(it) } + "\n")
            }
            writer.write("\n")

            writer.write(listOf(context.getString(R.string.csv_col_ach_id), context.getString(R.string.csv_col_ach_progress), context.getString(R.string.csv_col_ach_unlocked_at)).joinToString(",") { escapeCsv(it) } + "\n")
            val achs = achievementDao.getAllAchievements()
            achs.forEach { a ->
                writer.write(listOf(a.id, a.progress.toString(), a.unlockedAt?.toString() ?: "-").joinToString(",") { escapeCsv(it) } + "\n")
            }
            writer.write("\n")
        }

        writer.flush()
        onProgress(1.0f, context.getString(R.string.backup_action_success))
    }

    suspend fun createCompleteExcelCsv(
        options: BackupOptions = BackupOptions(),
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ): String = withContext(Dispatchers.IO) {
        val sw = StringWriter()
        writeCompleteExcelCsv(sw, options, onProgress)
        sw.toString()
    }

    suspend fun writeProgressExcelCsv(
        writer: Writer,
        writeBom: Boolean = true,
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ) = withContext(Dispatchers.IO) {
        onProgress(0.1f, context.getString(R.string.backup_generating_excel))
        val today = ClockAndDayMath.todayDayString()
        val distinctDays = reviewSessionDao.getDistinctReviewedDays()
        val streak = ClockAndDayMath.calculateStreakDays(distinctDays, today)
        val dailyStats = reviewSessionDao.getRecentDailyStats(365)
        val allHistory = reviewSessionDao.getAllHistory()
        val allSessions = reviewSessionDao.getAllSessions()
        val learningStates = learningDao.getAllLearningStates()
        val difficultyStates = learningDao.getAllDifficultyStates()

        val totalReviews = allHistory.size
        val correctReviews = allHistory.count { it.isCorrect }
        val wrongReviews = totalReviews - correctReviews
        val accuracyPct = if (totalReviews > 0) String.format(Locale.US, "%.1f", (correctReviews.toDouble() / totalReviews) * 100) else "0.0"

        val normalLearned = learningStates.count { it.direction == CardDirection.NORMAL && it.stage == Stage.LEARNED }
        val reverseLearned = learningStates.count { it.direction == CardDirection.REVERSE && it.stage == Stage.LEARNED }
        val normalMonthly = learningStates.count { it.direction == CardDirection.NORMAL && it.stage == Stage.MONTHLY }
        val reverseMonthly = learningStates.count { it.direction == CardDirection.REVERSE && it.stage == Stage.MONTHLY }
        val normalWeekly = learningStates.count { it.direction == CardDirection.NORMAL && it.stage == Stage.WEEKLY }
        val reverseWeekly = learningStates.count { it.direction == CardDirection.REVERSE && it.stage == Stage.WEEKLY }
        val normalDaily = learningStates.count { it.direction == CardDirection.NORMAL && it.stage == Stage.DAILY }
        val reverseDaily = learningStates.count { it.direction == CardDirection.REVERSE && it.stage == Stage.DAILY }

        val normalEasy = difficultyStates.count { it.direction == CardDirection.NORMAL && it.current == VocabularyDifficulty.EASY }
        val reverseEasy = difficultyStates.count { it.direction == CardDirection.REVERSE && it.current == VocabularyDifficulty.EASY }
        val normalMedium = difficultyStates.count { it.direction == CardDirection.NORMAL && it.current == VocabularyDifficulty.MEDIUM }
        val reverseMedium = difficultyStates.count { it.direction == CardDirection.REVERSE && it.current == VocabularyDifficulty.MEDIUM }
        val normalHard = difficultyStates.count { it.direction == CardDirection.NORMAL && it.current == VocabularyDifficulty.HARD }
        val reverseHard = difficultyStates.count { it.direction == CardDirection.REVERSE && it.current == VocabularyDifficulty.HARD }
        val normalVeryHard = difficultyStates.count { it.direction == CardDirection.NORMAL && it.current == VocabularyDifficulty.VERY_HARD }
        val reverseVeryHard = difficultyStates.count { it.direction == CardDirection.REVERSE && it.current == VocabularyDifficulty.VERY_HARD }

        val contentsMap = conceptDao.getAllContents().groupBy { it.conceptId }

        onProgress(0.5f, context.getString(R.string.backup_generating_excel))
        if (writeBom) {
            writer.write("\uFEFF") // UTF-8 BOM
        }

        // SECTION 1: خلاصه شاخص‌ها و رگبار متوالی
        writer.write(escapeCsv(context.getString(R.string.csv_section_progress_title)) + "\n")
        writer.write(listOf(context.getString(R.string.csv_col_metric), context.getString(R.string.csv_col_value), context.getString(R.string.csv_col_desc)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_streak), context.getString(R.string.csv_val_days_fmt, streak), context.getString(R.string.csv_desc_streak)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_total_reviews), context.getString(R.string.csv_val_times_fmt, totalReviews), context.getString(R.string.csv_desc_total_reviews)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_correct_reviews), context.getString(R.string.csv_val_times_fmt, correctReviews), context.getString(R.string.csv_desc_correct_reviews)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_wrong_reviews), context.getString(R.string.csv_val_times_fmt, wrongReviews), context.getString(R.string.csv_desc_wrong_reviews)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_accuracy), "$accuracyPct%", context.getString(R.string.csv_desc_accuracy)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_sessions), context.getString(R.string.csv_val_sessions_fmt, allSessions.size), context.getString(R.string.csv_desc_sessions)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_learned_normal), context.getString(R.string.csv_val_words_fmt, normalLearned), context.getString(R.string.csv_desc_stage_4)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_learned_reverse), context.getString(R.string.csv_val_words_fmt, reverseLearned), context.getString(R.string.csv_desc_stage_4)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_monthly), context.getString(R.string.csv_val_words_pair_fmt, normalMonthly, reverseMonthly), context.getString(R.string.csv_desc_monthly)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_weekly), context.getString(R.string.csv_val_words_pair_fmt, normalWeekly, reverseWeekly), context.getString(R.string.csv_desc_weekly)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_daily), context.getString(R.string.csv_val_words_pair_fmt, normalDaily, reverseDaily), context.getString(R.string.csv_desc_daily)).joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_diff_easy), context.getString(R.string.csv_val_words_pair_fmt, normalEasy, reverseEasy), "EASY").joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_diff_medium), context.getString(R.string.csv_val_words_pair_fmt, normalMedium, reverseMedium), "MEDIUM").joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_diff_hard), context.getString(R.string.csv_val_words_pair_fmt, normalHard, reverseHard), "HARD").joinToString(",") { escapeCsv(it) } + "\n")
        writer.write(listOf(context.getString(R.string.csv_metric_diff_very_hard), context.getString(R.string.csv_val_words_pair_fmt, normalVeryHard, reverseVeryHard), "VERY_HARD").joinToString(",") { escapeCsv(it) } + "\n")
        writer.write("\n")

        // SECTION 2: آمار حجم مرور تمرین‌های روزانه
        writer.write(escapeCsv(context.getString(R.string.csv_section_daily_volume)) + "\n")
        writer.write(listOf(
            context.getString(R.string.csv_col_row),
            context.getString(R.string.csv_col_date),
            context.getString(R.string.csv_col_weekday),
            context.getString(R.string.csv_col_review_volume),
            context.getString(R.string.csv_col_correct),
            context.getString(R.string.csv_col_wrong),
            context.getString(R.string.csv_col_daily_accuracy)
        ).joinToString(",") { escapeCsv(it) } + "\n")
        dailyStats.forEachIndexed { idx, dayStat ->
            val dayOfWeek = try {
                val d = java.time.LocalDate.parse(dayStat.reviewedDay)
                d.dayOfWeek.getDisplayName(java.time.format.TextStyle.FULL, Locale.getDefault())
            } catch (_: Exception) { "" }
            val wrongCount = dayStat.totalCount - dayStat.correctCount
            val dayPct = if (dayStat.totalCount > 0) String.format(Locale.US, "%.1f", (dayStat.correctCount.toDouble() / dayStat.totalCount) * 100) else "0.0"
            writer.write(listOf(
                (idx + 1).toString(),
                dayStat.reviewedDay,
                dayOfWeek,
                dayStat.totalCount.toString(),
                dayStat.correctCount.toString(),
                wrongCount.toString(),
                "$dayPct%"
            ).joinToString(",") { escapeCsv(it) } + "\n")
        }
        writer.write("\n")

        // SECTION 3: تاریخچه آخرین تمرین‌ها (Recent Item History - last 200 items)
        writer.write(escapeCsv(context.getString(R.string.csv_section_recent_history)) + "\n")
        writer.write(listOf(
            context.getString(R.string.csv_col_row),
            context.getString(R.string.csv_col_datetime),
            context.getString(R.string.csv_col_word_es),
            context.getString(R.string.csv_col_direction),
            context.getString(R.string.csv_col_mode),
            context.getString(R.string.csv_col_result),
            context.getString(R.string.csv_col_stage_before)
        ).joinToString(",") { escapeCsv(it) } + "\n")
        allHistory.takeLast(200).reversed().forEachIndexed { idx, h ->
            val wordText = contentsMap[h.conceptId]?.firstOrNull { it.languageCode == "es" }?.text ?: ""
            val dirText = if (h.direction == CardDirection.NORMAL) context.getString(R.string.csv_dir_normal) else context.getString(R.string.csv_dir_reverse)
            val modeText = if (h.mode == ReviewMode.QUIZ) context.getString(R.string.csv_mode_quiz) else context.getString(R.string.csv_mode_flashcard)
            val resultText = if (h.isCorrect) context.getString(R.string.csv_res_correct) else context.getString(R.string.csv_res_wrong)
            val stageText = formatStageName(h.stageBefore)
            val formattedDate = try {
                SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(Date(h.reviewedAt))
            } catch (_: Exception) {
                h.reviewedAt.toString()
            }
            writer.write(listOf(
                (idx + 1).toString(),
                formattedDate,
                wordText,
                dirText,
                modeText,
                resultText,
                stageText
            ).joinToString(",") { escapeCsv(it) } + "\n")
        }

        writer.flush()
        onProgress(1f, context.getString(R.string.backup_action_success))
    }

    suspend fun createProgressExcelCsv(
        onProgress: (Float, String) -> Unit = { _, _ -> }
    ): String = withContext(Dispatchers.IO) {
        val sw = StringWriter()
        writeProgressExcelCsv(sw, writeBom = true, onProgress)
        sw.toString()
    }

    companion object {
        fun escapeCsv(value: String): String {
            val trimmed = value.trimStart()
            val safeValue = if (
                (trimmed.startsWith("=") && !trimmed.startsWith("===")) ||
                trimmed.startsWith("@") ||
                ((trimmed.startsWith("+") || trimmed.startsWith("-")) &&
                    !trimmed.startsWith("---") &&
                    trimmed.drop(1).trimStart().let { rest -> rest.isNotEmpty() && rest.toDoubleOrNull() == null })
            ) {
                "'$value"
            } else {
                value
            }
            return "\"" + safeValue.replace("\"", "\"\"") + "\""
        }
    }
}
