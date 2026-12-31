package com.manidigit.yadin.data.repository

import android.content.Context
import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.util.Locale

/**
 * بازیابی خودکار پیشرفت مطالعه، نشست‌ها و تاریخچه مرور از فایل‌های پشتیبان داخلی
 * (پوشه‌های `safety_backups` / `backups` / حافظه اختصاصی برنامه) با پشتیبانی از `.json.gz` و `.json`.
 */
internal class SeedBackupRecovery(
    private val context: Context,
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao
) {
    private fun findCandidateBackupFiles(): List<File> {
        val candidateDirs = listOfNotNull(
            File(context.filesDir, "safety_backups"),
            File(context.filesDir, "backups"),
            context.getExternalFilesDir(null)
        )
        return candidateDirs
            .filter { it.exists() && it.isDirectory }
            .flatMap { dir ->
                dir.listFiles { f ->
                    if (!f.isFile) return@listFiles false
                    val lower = f.name.lowercase(Locale.US)
                    lower.endsWith(".json.gz") || lower.endsWith(".json")
                }?.toList() ?: emptyList()
            }
            .sortedByDescending { it.lastModified() }
    }

    private fun buildConceptIdResolver(
        parsed: StreamingBackupRecoveryData,
        existingConceptsMap: Map<String, ConceptEntity>,
        existingContentsByKey: Map<Pair<String, String>, List<ContentEntity>>
    ): (String) -> String? {
        val idMap = HashMap<String, String>(parsed.backupConceptIds.size)
        for (bId in parsed.backupConceptIds) {
            if (existingConceptsMap.containsKey(bId)) {
                idMap[bId] = bId
            } else {
                val pairs = parsed.contentsByConcept[bId] ?: emptyList()
                val esPair = pairs.firstOrNull { it.first == "es" } ?: pairs.firstOrNull()
                val matchedId = esPair?.let { pair ->
                    existingContentsByKey[pair]?.firstOrNull()?.conceptId
                }
                if (matchedId != null) {
                    idMap[bId] = matchedId
                }
            }
        }
        return { rawId ->
            idMap[rawId] ?: if (existingConceptsMap.containsKey(rawId)) rawId else null
        }
    }

    /**
     * بازیابی خودکار پیشرفت مطالعه از فایل‌های پشتیبان داخلی (پوشه safety_backups یا backups)
     * در صورتی که رکوردهای پیشرفت بر اثر خطای CASCADE نسخه قبلی پاک شده باشند.
     */
    suspend fun recoverProgressFromLocalBackupsIfAvailable(
        existingConceptsMap: Map<String, ConceptEntity>
    ) {
        try {
            val backupFiles = findCandidateBackupFiles()
            if (backupFiles.isEmpty()) return

            val existingContentsByKey = conceptDao.getAllContents().groupBy { it.languageCode to it.canonicalKey }
            val reviewSessionDao = database.reviewSessionDao()

            for (file in backupFiles) {
                try {
                    val parsed = SeedBackupRecoveryJsonParser.parseFile(file, includeLearningAndDiff = true)
                    if (parsed.learningStates.isEmpty() && parsed.history.isEmpty()) continue
                    if (!parsed.hasPracticedLearning && parsed.history.isEmpty()) continue

                    val resolveConceptId = buildConceptIdResolver(parsed, existingConceptsMap, existingContentsByKey)
                    val recoveredLearning = parsed.learningStates.mapNotNull { item ->
                        val cid = resolveConceptId(item.rawConceptId) ?: return@mapNotNull null
                        LearningStateEntity(
                            id = item.id,
                            conceptId = cid,
                            direction = item.direction,
                            stage = item.stage,
                            nextReviewDay = item.nextReviewDay,
                            lastReviewedDay = item.lastReviewedDay,
                            updatedAt = item.updatedAt,
                            sm2Repetitions = item.sm2Repetitions,
                            sm2EasinessFactor = item.sm2EasinessFactor,
                            sm2IntervalDays = item.sm2IntervalDays,
                            fsrsStability = item.fsrsStability,
                            fsrsDifficulty = item.fsrsDifficulty,
                            fsrsReps = item.fsrsReps,
                            fsrsLapses = item.fsrsLapses,
                            fsrsState = item.fsrsState
                        )
                    }
                    val recoveredDiff = parsed.difficultyStates.mapNotNull { item ->
                        val cid = resolveConceptId(item.rawConceptId) ?: return@mapNotNull null
                        DifficultyStateEntity(
                            id = item.id,
                            conceptId = cid,
                            direction = item.direction,
                            current = item.current,
                            consecutiveCorrect = item.consecutiveCorrect,
                            consecutiveWrong = item.consecutiveWrong,
                            hasReachedVeryHard = item.hasReachedVeryHard
                        )
                    }
                    val recoveredSessionItems = parsed.sessionItems.mapNotNull { item ->
                        val cid = resolveConceptId(item.rawConceptId) ?: return@mapNotNull null
                        ReviewSessionItemEntity(
                            id = item.id,
                            sessionId = item.sessionId,
                            position = item.position,
                            conceptId = cid,
                            direction = item.direction,
                            state = item.state
                        )
                    }
                    val recoveredHistory = parsed.history.mapNotNull { item ->
                        val cid = resolveConceptId(item.rawConceptId) ?: return@mapNotNull null
                        ReviewHistoryEntity(
                            id = item.id,
                            sessionId = item.sessionId,
                            reviewAttemptId = item.reviewAttemptId,
                            conceptId = cid,
                            direction = item.direction,
                            reviewedAt = item.reviewedAt,
                            reviewedDay = item.reviewedDay,
                            isCorrect = item.isCorrect,
                            reviewType = item.reviewType,
                            mode = item.mode,
                            stageBefore = item.stageBefore,
                            quizLevel = item.quizLevel,
                            optionsJson = item.optionsJson,
                            selectedIndex = item.selectedIndex,
                            correctIndex = item.correctIndex
                        )
                    }

                    database.withTransaction {
                        if (recoveredLearning.isNotEmpty()) {
                            recoveredLearning.chunked(500).forEach { learningDao.insertLearningStates(it) }
                        }
                        if (recoveredDiff.isNotEmpty()) {
                            recoveredDiff.chunked(500).forEach { learningDao.insertDifficultyStates(it) }
                        }
                        if (parsed.sessions.isNotEmpty()) {
                            parsed.sessions.chunked(500).forEach { reviewSessionDao.upsertSessionsSafe(it) }
                        }
                        val validSessionIds = reviewSessionDao.getAllSessions().map { it.id }.toSet()
                        val validSessionItems = recoveredSessionItems.filter { it.sessionId in validSessionIds }
                        if (validSessionItems.isNotEmpty()) {
                            validSessionItems.chunked(500).forEach { reviewSessionDao.insertSessionItems(it) }
                        }
                        val validHistory = recoveredHistory.filter { it.sessionId in validSessionIds }
                        if (validHistory.isNotEmpty()) {
                            validHistory.chunked(500).forEach { reviewSessionDao.insertHistoryItems(it) }
                        }
                    }
                    break
                } catch (_: Exception) {
                    // اگر یک فایل بکاپ نامعتبر بود، فایل بعدی بررسی شود
                }
            }
        } catch (_: Exception) {
            // نادیده گرفتن خطا در بازیابی خودکار
        }
    }

    /**
     * اگر کاربر دارای کلمات تمرین‌شده است اما تاریخچه مرور (review_history) به دلیل خطای CASCADE خالی شده،
     * نشست‌ها و تاریخچه مرور را از فایل‌های پشتیبان داخلی (safety_backups / backups) بدون دست زدن به وضعیت یادگیری فعلی بازیابی می‌کند.
     */
    suspend fun recoverMissingHistoryFromLocalBackupsIfNeeded(): Int = withContext(Dispatchers.IO) {
        try {
            val reviewSessionDao = database.reviewSessionDao()
            if (reviewSessionDao.getAllHistory().isNotEmpty()) return@withContext 0
            if (learningDao.getTotalPracticedWordsCount() == 0) return@withContext 0

            val existingConceptsMap = conceptDao.getAllConcepts().associateBy { it.id }
            if (existingConceptsMap.isEmpty()) return@withContext 0

            val backupFiles = findCandidateBackupFiles()
            if (backupFiles.isEmpty()) return@withContext 0

            val existingContentsByKey = conceptDao.getAllContents().groupBy { it.languageCode to it.canonicalKey }

            for (file in backupFiles) {
                try {
                    val parsed = SeedBackupRecoveryJsonParser.parseFile(file, includeLearningAndDiff = false)
                    if (parsed.history.isEmpty()) continue

                    val resolveConceptId = buildConceptIdResolver(parsed, existingConceptsMap, existingContentsByKey)
                    val recoveredSessionItems = parsed.sessionItems.mapNotNull { item ->
                        val cid = resolveConceptId(item.rawConceptId) ?: return@mapNotNull null
                        ReviewSessionItemEntity(
                            id = item.id,
                            sessionId = item.sessionId,
                            position = item.position,
                            conceptId = cid,
                            direction = item.direction,
                            state = item.state
                        )
                    }
                    val recoveredHistory = parsed.history.mapNotNull { item ->
                        val cid = resolveConceptId(item.rawConceptId) ?: return@mapNotNull null
                        ReviewHistoryEntity(
                            id = item.id,
                            sessionId = item.sessionId,
                            reviewAttemptId = item.reviewAttemptId,
                            conceptId = cid,
                            direction = item.direction,
                            reviewedAt = item.reviewedAt,
                            reviewedDay = item.reviewedDay,
                            isCorrect = item.isCorrect,
                            reviewType = item.reviewType,
                            mode = item.mode,
                            stageBefore = item.stageBefore,
                            quizLevel = item.quizLevel,
                            optionsJson = item.optionsJson,
                            selectedIndex = item.selectedIndex,
                            correctIndex = item.correctIndex
                        )
                    }

                    if (recoveredHistory.isNotEmpty()) {
                        var insertedCount = 0
                        database.withTransaction {
                            if (parsed.sessions.isNotEmpty()) {
                                parsed.sessions.chunked(500).forEach { reviewSessionDao.upsertSessionsSafe(it) }
                            }
                            val validSessionIds = reviewSessionDao.getAllSessions().map { it.id }.toSet()
                            val validSessionItems = recoveredSessionItems.filter { it.sessionId in validSessionIds }
                            if (validSessionItems.isNotEmpty()) {
                                validSessionItems.chunked(500).forEach { reviewSessionDao.insertSessionItems(it) }
                            }
                            val validHistory = recoveredHistory.filter { it.sessionId in validSessionIds }
                            if (validHistory.isNotEmpty()) {
                                validHistory.chunked(500).forEach { reviewSessionDao.insertHistoryItems(it) }
                                insertedCount = validHistory.size
                            }
                        }
                        if (insertedCount > 0) return@withContext insertedCount
                    }
                } catch (_: Exception) {
                }
            }
            0
        } catch (_: Exception) {
            0
        }
    }
}
