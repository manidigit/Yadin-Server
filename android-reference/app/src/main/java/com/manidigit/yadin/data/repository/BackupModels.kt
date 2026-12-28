package com.manidigit.yadin.data.repository

/**
 * Pure backup models and ID-remapping context extracted from BackupRepository.kt
 * (same package for full source/binary compatibility).
 */
enum class BackupType {
    VOCABULARY,
    PROGRESS,
    FULL,
    VOCABULARY_EXCEL,
    PROGRESS_EXCEL,
    CUSTOM
}

data class BackupOptions(
    val fullBackup: Boolean = true,
    val includeVocabulary: Boolean = true,
    val includeCategories: Boolean = true,
    val includeDifficulty: Boolean = true,
    val includeStreakAndProgress: Boolean = true,
    val includeReviewStats: Boolean = true,
    val includeProcessHistory: Boolean = true,
    val includeSettings: Boolean = true,
    val includeFocusWords: Boolean = true
)

enum class BackupExportFormat {
    JSON,
    EXCEL_CSV_VOCABULARY,
    EXCEL_CSV_PROGRESS,
    EXCEL_CSV_COMPLETE
}

/**
 * تشخیص هوشمند نوع خروجی اکسل (CSV) بر اساس تیک‌های انتخاب‌شده توسط کاربر در BackupOptions.
 */
fun BackupOptions.resolveExcelExportFormat(): BackupExportFormat {
    val hasVocab = includeVocabulary
    val hasProgress = includeStreakAndProgress || includeProcessHistory
    val hasSettings = includeSettings
    return when {
        hasVocab && !hasProgress && !hasSettings -> BackupExportFormat.EXCEL_CSV_VOCABULARY
        !hasVocab && hasProgress && !hasSettings -> BackupExportFormat.EXCEL_CSV_PROGRESS
        else -> BackupExportFormat.EXCEL_CSV_COMPLETE
    }
}

/**
 * ساختار نگاشت شناسه‌ها (RestoreContext) برای اتصال یکپارچه کلمات و پیشرفت.
 *
 * طبق الگوریتم ۶.۱۴ سند مشخصات یادین، در حالت ادغام (MERGE):
 * هنگامی که یک مفهوم در فایل پشتیبان با یک مفهوم محلی تطبیق داده می‌شود، شناسه نسخه محلی
 * جایگزین می‌گردد. تمام بخش‌های بازیابی پیشرفت (learning_states، difficulty_states، review_history)
 * شناسه‌ها را صرفاً از طریق RestoreContext بازخوانی می‌کنند تا هیچ رکوردی به شناسه نامعتبر متصل نشود.
 */
class RestoreContext {
    private val conceptIdMap = mutableMapOf<String, String>() // backupConceptId -> localConceptId

    /** بازنگاشت شناسه پشتیبان به شناسه معادل محلی */
    fun remapConceptId(backupId: String): String = conceptIdMap[backupId] ?: backupId

    /** ثبت نگاشت شناسه نسخه پشتیبان به شناسه نسخه محلی */
    fun registerMapping(backupId: String, localId: String) {
        conceptIdMap[backupId] = localId
    }

    /** بررسی وجود نگاشت صریح برای شناسه مورد نظر */
    fun hasMapping(backupId: String): Boolean = conceptIdMap.containsKey(backupId)

    /** تعداد نگاشت‌های ثبت‌شده */
    val mappingCount: Int get() = conceptIdMap.size

    /** استخراج کپی تمامی نگاشت‌ها جهت ارزیابی و تست */
    fun getAllMappings(): Map<String, String> = conceptIdMap.toMap()
}
