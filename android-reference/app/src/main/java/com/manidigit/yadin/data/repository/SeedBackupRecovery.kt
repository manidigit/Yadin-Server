package com.manidigit.yadin.data.repository

import android.content.Context
import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SessionItemState
import com.manidigit.yadin.domain.model.SessionStatus
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

/**
 * بازیابی خودکار پیشرفت مطالعه، نشست‌ها و تاریخچه مرور از فایل‌های پشتیبان داخلی
 * (پوشه‌های `safety_backups` / `backups` / حافظه اختصاصی برنامه).
 */
internal class SeedBackupRecovery(
    private val context: Context,
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao
) {
    /**
     * بازیابی خودکار پیشرفت مطالعه از فایل‌های پشتیبان داخلی (پوشه safety_backups یا backups)
     * در صورتی که رکوردهای پیشرفت بر اثر خطای CASCADE نسخه قبلی پاک شده باشند.
     */
    suspend fun recoverProgressFromLocalBackupsIfAvailable(
        existingConceptsMap: Map<String, ConceptEntity>
    ) {
        try {
            val candidateDirs = listOfNotNull(
                File(context.filesDir, "safety_backups"),
                File(context.filesDir, "backups"),
                context.getExternalFilesDir(null)
            )
            val jsonFiles = candidateDirs
                .filter { it.exists() && it.isDirectory }
                .flatMap { dir ->
                    dir.listFiles { f -> f.isFile && f.name.endsWith(".json", ignoreCase = true) }?.toList() ?: emptyList()
                }
                .sortedByDescending { it.lastModified() }

            if (jsonFiles.isEmpty()) return

            val existingContents = conceptDao.getAllContents()
            val existingContentsByKey = existingContents.groupBy { it.languageCode to it.canonicalKey }
            val reviewSessionDao = database.reviewSessionDao()

            for (file in jsonFiles) {
                try {
                    val jsonString = file.readText(Charsets.UTF_8)
                    val root = JSONObject(jsonString)
                    val data = JSONObject()

                    root.optJSONObject("data")?.let { direct ->
                        val keys = direct.keys()
                        while (keys.hasNext()) {
                            val k = keys.next()
                            data.put(k, direct.get(k))
                        }
                    }
                    root.optJSONObject("payloads")?.let { payloads ->
                        val pKeys = payloads.keys()
                        while (pKeys.hasNext()) {
                            val pKey = pKeys.next()
                            payloads.optJSONObject(pKey)?.let { pObj ->
                                val keys = pObj.keys()
                                while (keys.hasNext()) {
                                    val k = keys.next()
                                    data.put(k, pObj.get(k))
                                }
                            }
                        }
                    }

                    val lsJson = data.optJSONArray("learningStates")
                    val histJson = data.optJSONArray("reviewHistory")
                    if ((lsJson == null || lsJson.length() == 0) && (histJson == null || histJson.length() == 0)) {
                        continue
                    }

                    // نگاشت شناسه‌های کانسپت فایل پشتیبان به شناسه‌های موجود در دیتابیس
                    val idMap = mutableMapOf<String, String>()
                    val bContentsByConcept = mutableMapOf<String, MutableList<Pair<String, String>>>()
                    data.optJSONArray("contents")?.let { arr ->
                        for (i in 0 until arr.length()) {
                            val o = arr.getJSONObject(i)
                            val cid = o.optString("conceptId", "")
                            val lang = o.optString("languageCode", "es")
                            val text = o.optString("text", "")
                            val canon = o.optString("canonicalKey", TextUtilities.toCanonicalKey(text))
                            if (cid.isNotEmpty()) {
                                bContentsByConcept.getOrPut(cid) { mutableListOf() }.add(lang to canon)
                            }
                        }
                    }

                    data.optJSONArray("concepts")?.let { arr ->
                        for (i in 0 until arr.length()) {
                            val o = arr.getJSONObject(i)
                            val bId = o.optString("id", "")
                            if (bId.isNotEmpty()) {
                                if (existingConceptsMap.containsKey(bId)) {
                                    idMap[bId] = bId
                                } else {
                                    val pairs = bContentsByConcept[bId] ?: emptyList()
                                    val esPair = pairs.firstOrNull { it.first == "es" } ?: pairs.firstOrNull()
                                    val matchedId = esPair?.let { pair ->
                                        existingContentsByKey[pair]?.firstOrNull()?.conceptId
                                    }
                                    if (matchedId != null) {
                                        idMap[bId] = matchedId
                                    }
                                }
                            }
                        }
                    }

                    fun resolveConceptId(rawId: String): String? {
                        return idMap[rawId] ?: if (existingConceptsMap.containsKey(rawId)) rawId else null
                    }

                    val recoveredLearning = mutableListOf<LearningStateEntity>()
                    var hasPracticed = false
                    if (lsJson != null) {
                        for (i in 0 until lsJson.length()) {
                            val o = lsJson.getJSONObject(i)
                            val cid = resolveConceptId(o.optString("conceptId", "")) ?: continue
                            val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                            val stage = runCatching { Stage.valueOf(o.optString("stage", "DAILY")) }.getOrDefault(Stage.DAILY)
                            val nextDay = o.optString("nextReviewDay", "").ifEmpty { o.optString("nextReviewAt", "") }.takeIf { it.length >= 10 }?.take(10)
                            val lastDay = o.optString("lastReviewedDay", "").ifEmpty { o.optString("lastReviewedAt", "") }.takeIf { it.length >= 10 }?.take(10)
                            val sm2Reps = o.optInt("sm2Repetitions", 0)
                            val sm2Ef = o.optDouble("sm2EasinessFactor", 2.5).let { if (it.isNaN() || it < 1.3) 2.5 else it }
                            val sm2Interval = o.optInt("sm2IntervalDays", 0)
                            val fsrsStab = o.optDouble("fsrsStability", 0.0).let { if (it.isNaN() || it < 0.0) 0.0 else it }
                            val fsrsDiff = o.optDouble("fsrsDifficulty", 5.0).let { if (it.isNaN() || it < 1.0 || it > 10.0) 5.0 else it }
                            val fsrsReps = o.optInt("fsrsReps", 0)
                            val fsrsLapses = o.optInt("fsrsLapses", 0)
                            val fsrsState = o.optInt("fsrsState", 0)
                            if (lastDay != null || stage != Stage.DAILY || sm2Reps > 0 || fsrsReps > 0) {
                                hasPracticed = true
                            }
                            recoveredLearning.add(
                                LearningStateEntity(
                                    id = o.optString("id", UUID.randomUUID().toString()),
                                    conceptId = cid,
                                    direction = dir,
                                    stage = stage,
                                    nextReviewDay = nextDay,
                                    lastReviewedDay = lastDay,
                                    updatedAt = o.optLong("updatedAt", System.currentTimeMillis()),
                                    sm2Repetitions = sm2Reps,
                                    sm2EasinessFactor = sm2Ef,
                                    sm2IntervalDays = sm2Interval,
                                    fsrsStability = fsrsStab,
                                    fsrsDifficulty = fsrsDiff,
                                    fsrsReps = fsrsReps,
                                    fsrsLapses = fsrsLapses,
                                    fsrsState = fsrsState
                                )
                            )
                        }
                    }

                    if (!hasPracticed && (histJson == null || histJson.length() == 0)) {
                        continue
                    }

                    val recoveredDiff = mutableListOf<DifficultyStateEntity>()
                    data.optJSONArray("difficultyStates")?.let { dsArr ->
                        for (i in 0 until dsArr.length()) {
                            val o = dsArr.getJSONObject(i)
                            val cid = resolveConceptId(o.optString("conceptId", "")) ?: continue
                            val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                            val current = runCatching { VocabularyDifficulty.valueOf(o.optString("current", "EASY")) }.getOrDefault(VocabularyDifficulty.EASY)
                            recoveredDiff.add(
                                DifficultyStateEntity(
                                    id = o.optString("id", UUID.randomUUID().toString()),
                                    conceptId = cid,
                                    direction = dir,
                                    current = current,
                                    consecutiveCorrect = o.optInt("consecutiveCorrect", 0),
                                    consecutiveWrong = o.optInt("consecutiveWrong", 0),
                                    hasReachedVeryHard = o.optBoolean("hasReachedVeryHard", false)
                                )
                            )
                        }
                    }

                    val recoveredSessions = mutableListOf<ReviewSessionEntity>()
                    data.optJSONArray("reviewSessions")?.let { sArr ->
                        for (i in 0 until sArr.length()) {
                            val o = sArr.getJSONObject(i)
                            val sid = o.optString("id", "")
                            if (sid.isNotEmpty()) {
                                val rt = runCatching { ReviewType.valueOf(o.optString("reviewType", "DAILY")) }.getOrDefault(ReviewType.DAILY)
                                val m = runCatching { ReviewMode.valueOf(o.optString("mode", "FLASHCARD")) }.getOrDefault(ReviewMode.FLASHCARD)
                                val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                                val st = runCatching { SessionStatus.valueOf(o.optString("status", "COMPLETED")) }.getOrDefault(SessionStatus.COMPLETED)
                                val qlStr = o.optString("quizLevel", "")
                                val ql = if (qlStr.isNotEmpty()) QuizLevel.fromString(qlStr) else null
                                recoveredSessions.add(
                                    ReviewSessionEntity(
                                        id = sid,
                                        startedAt = o.optLong("startedAt", System.currentTimeMillis()),
                                        endedAt = if (o.has("endedAt") && !o.isNull("endedAt")) o.optLong("endedAt") else null,
                                        reviewType = rt,
                                        mode = m,
                                        direction = dir,
                                        quizLevel = ql,
                                        status = st,
                                        currentPosition = o.optInt("currentPosition", 0),
                                        totalItems = o.optInt("totalItems", 0)
                                    )
                                )
                            }
                        }
                    }

                    val recoveredSessionItems = mutableListOf<ReviewSessionItemEntity>()
                    data.optJSONArray("reviewSessionItems")?.let { siArr ->
                        for (i in 0 until siArr.length()) {
                            val o = siArr.getJSONObject(i)
                            val cid = resolveConceptId(o.optString("conceptId", "")) ?: continue
                            val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                            val st = runCatching { SessionItemState.valueOf(o.optString("state", "PENDING")) }.getOrDefault(SessionItemState.PENDING)
                            recoveredSessionItems.add(
                                ReviewSessionItemEntity(
                                    id = o.optString("id", UUID.randomUUID().toString()),
                                    sessionId = o.optString("sessionId", ""),
                                    position = o.optInt("position", i),
                                    conceptId = cid,
                                    direction = dir,
                                    state = st
                                )
                            )
                        }
                    }

                    val recoveredHistory = mutableListOf<ReviewHistoryEntity>()
                    if (histJson != null) {
                        for (i in 0 until histJson.length()) {
                            val o = histJson.getJSONObject(i)
                            val cid = resolveConceptId(o.optString("conceptId", "")) ?: continue
                            val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                            val rt = runCatching { ReviewType.valueOf(o.optString("reviewType", "DAILY")) }.getOrDefault(ReviewType.DAILY)
                            val m = runCatching { ReviewMode.valueOf(o.optString("mode", "FLASHCARD")) }.getOrDefault(ReviewMode.FLASHCARD)
                            val sb = runCatching { Stage.valueOf(o.optString("stageBefore", "DAILY")) }.getOrDefault(Stage.DAILY)
                            val qlStr = o.optString("quizLevel", "")
                            val ql = if (qlStr.isNotEmpty()) QuizLevel.fromString(qlStr) else null
                            val revAt = o.optLong("reviewedAt", System.currentTimeMillis())
                            val revDay = o.optString("reviewedDay", "").takeIf { it.length >= 10 }?.take(10)
                                ?: SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(revAt))
                            recoveredHistory.add(
                                ReviewHistoryEntity(
                                    id = o.optString("id", UUID.randomUUID().toString()),
                                    sessionId = o.optString("sessionId", UUID.randomUUID().toString()),
                                    reviewAttemptId = o.optString("reviewAttemptId", "").ifEmpty { UUID.randomUUID().toString() },
                                    conceptId = cid,
                                    direction = dir,
                                    reviewedAt = revAt,
                                    reviewedDay = revDay,
                                    isCorrect = o.optBoolean("isCorrect", true),
                                    reviewType = rt,
                                    mode = m,
                                    stageBefore = sb,
                                    quizLevel = ql,
                                    optionsJson = if (o.has("optionsJson") && !o.isNull("optionsJson")) o.optString("optionsJson") else null,
                                    selectedIndex = if (o.has("selectedIndex") && !o.isNull("selectedIndex")) o.optInt("selectedIndex") else null,
                                    correctIndex = if (o.has("correctIndex") && !o.isNull("correctIndex")) o.optInt("correctIndex") else null
                                )
                            )
                        }
                    }

                    database.withTransaction {
                        if (recoveredLearning.isNotEmpty()) {
                            recoveredLearning.chunked(500).forEach { learningDao.insertLearningStates(it) }
                        }
                        if (recoveredDiff.isNotEmpty()) {
                            recoveredDiff.chunked(500).forEach { learningDao.insertDifficultyStates(it) }
                        }
                        if (recoveredSessions.isNotEmpty()) {
                            recoveredSessions.chunked(500).forEach { reviewSessionDao.upsertSessionsSafe(it) }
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

            val candidateDirs = listOfNotNull(
                File(context.filesDir, "safety_backups"),
                File(context.filesDir, "backups"),
                context.getExternalFilesDir(null)
            )
            val jsonFiles = candidateDirs
                .filter { it.exists() && it.isDirectory }
                .flatMap { dir ->
                    dir.listFiles { f -> f.isFile && f.name.endsWith(".json", ignoreCase = true) }?.toList() ?: emptyList()
                }
                .sortedByDescending { it.lastModified() }

            if (jsonFiles.isEmpty()) return@withContext 0

            val existingContentsByKey = conceptDao.getAllContents().groupBy { it.languageCode to it.canonicalKey }

            for (file in jsonFiles) {
                try {
                    val root = JSONObject(file.readText(Charsets.UTF_8))
                    val data = JSONObject()
                    root.optJSONObject("data")?.let { direct ->
                        val keys = direct.keys()
                        while (keys.hasNext()) {
                            val k = keys.next()
                            data.put(k, direct.get(k))
                        }
                    }
                    root.optJSONObject("payloads")?.let { payloads ->
                        val pKeys = payloads.keys()
                        while (pKeys.hasNext()) {
                            val pKey = pKeys.next()
                            payloads.optJSONObject(pKey)?.let { pObj ->
                                val keys = pObj.keys()
                                while (keys.hasNext()) {
                                    val k = keys.next()
                                    data.put(k, pObj.get(k))
                                }
                            }
                        }
                    }
                    val histJson = data.optJSONArray("reviewHistory")
                    if (histJson == null || histJson.length() == 0) continue

                    val idMap = mutableMapOf<String, String>()
                    val bContentsByConcept = mutableMapOf<String, MutableList<Pair<String, String>>>()
                    data.optJSONArray("contents")?.let { arr ->
                        for (i in 0 until arr.length()) {
                            val o = arr.getJSONObject(i)
                            val cid = o.optString("conceptId", "")
                            val lang = o.optString("languageCode", "es")
                            val text = o.optString("text", "")
                            val canon = o.optString("canonicalKey", TextUtilities.toCanonicalKey(text))
                            if (cid.isNotEmpty()) {
                                bContentsByConcept.getOrPut(cid) { mutableListOf() }.add(lang to canon)
                            }
                        }
                    }
                    data.optJSONArray("concepts")?.let { arr ->
                        for (i in 0 until arr.length()) {
                            val o = arr.getJSONObject(i)
                            val bId = o.optString("id", "")
                            if (bId.isNotEmpty()) {
                                if (existingConceptsMap.containsKey(bId)) {
                                    idMap[bId] = bId
                                } else {
                                    val pairs = bContentsByConcept[bId] ?: emptyList()
                                    val esPair = pairs.firstOrNull { it.first == "es" } ?: pairs.firstOrNull()
                                    val matchedId = esPair?.let { pair ->
                                        existingContentsByKey[pair]?.firstOrNull()?.conceptId
                                    }
                                    if (matchedId != null) {
                                        idMap[bId] = matchedId
                                    }
                                }
                            }
                        }
                    }
                    fun resolveConceptId(rawId: String): String? {
                        return idMap[rawId] ?: if (existingConceptsMap.containsKey(rawId)) rawId else null
                    }

                    val recoveredSessions = mutableListOf<ReviewSessionEntity>()
                    data.optJSONArray("reviewSessions")?.let { sArr ->
                        for (i in 0 until sArr.length()) {
                            val o = sArr.getJSONObject(i)
                            val sid = o.optString("id", "")
                            if (sid.isNotEmpty()) {
                                val rt = runCatching { ReviewType.valueOf(o.optString("reviewType", "DAILY")) }.getOrDefault(ReviewType.DAILY)
                                val m = runCatching { ReviewMode.valueOf(o.optString("mode", "FLASHCARD")) }.getOrDefault(ReviewMode.FLASHCARD)
                                val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                                val st = runCatching { SessionStatus.valueOf(o.optString("status", "COMPLETED")) }.getOrDefault(SessionStatus.COMPLETED)
                                val qlStr = o.optString("quizLevel", "")
                                val ql = if (qlStr.isNotEmpty()) QuizLevel.fromString(qlStr) else null
                                recoveredSessions.add(
                                    ReviewSessionEntity(
                                        id = sid,
                                        startedAt = o.optLong("startedAt", System.currentTimeMillis()),
                                        endedAt = if (o.has("endedAt") && !o.isNull("endedAt")) o.optLong("endedAt") else null,
                                        reviewType = rt,
                                        mode = m,
                                        direction = dir,
                                        quizLevel = ql,
                                        status = st,
                                        currentPosition = o.optInt("currentPosition", 0),
                                        totalItems = o.optInt("totalItems", 0)
                                    )
                                )
                            }
                        }
                    }

                    val recoveredSessionItems = mutableListOf<ReviewSessionItemEntity>()
                    data.optJSONArray("reviewSessionItems")?.let { siArr ->
                        for (i in 0 until siArr.length()) {
                            val o = siArr.getJSONObject(i)
                            val cid = resolveConceptId(o.optString("conceptId", "")) ?: continue
                            val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                            val st = runCatching { SessionItemState.valueOf(o.optString("state", "PENDING")) }.getOrDefault(SessionItemState.PENDING)
                            recoveredSessionItems.add(
                                ReviewSessionItemEntity(
                                    id = o.optString("id", UUID.randomUUID().toString()),
                                    sessionId = o.optString("sessionId", ""),
                                    position = o.optInt("position", i),
                                    conceptId = cid,
                                    direction = dir,
                                    state = st
                                )
                            )
                        }
                    }

                    val recoveredHistory = mutableListOf<ReviewHistoryEntity>()
                    for (i in 0 until histJson.length()) {
                        val o = histJson.getJSONObject(i)
                        val cid = resolveConceptId(o.optString("conceptId", "")) ?: continue
                        val dir = runCatching { CardDirection.valueOf(o.optString("direction", "NORMAL")) }.getOrDefault(CardDirection.NORMAL)
                        val rt = runCatching { ReviewType.valueOf(o.optString("reviewType", "DAILY")) }.getOrDefault(ReviewType.DAILY)
                        val m = runCatching { ReviewMode.valueOf(o.optString("mode", "FLASHCARD")) }.getOrDefault(ReviewMode.FLASHCARD)
                        val sb = runCatching { Stage.valueOf(o.optString("stageBefore", "DAILY")) }.getOrDefault(Stage.DAILY)
                        val qlStr = o.optString("quizLevel", "")
                        val ql = if (qlStr.isNotEmpty()) QuizLevel.fromString(qlStr) else null
                        val revAt = o.optLong("reviewedAt", System.currentTimeMillis())
                        val revDay = o.optString("reviewedDay", "").takeIf { it.length >= 10 }?.take(10)
                            ?: SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(revAt))
                        recoveredHistory.add(
                            ReviewHistoryEntity(
                                id = o.optString("id", UUID.randomUUID().toString()),
                                sessionId = o.optString("sessionId", UUID.randomUUID().toString()),
                                reviewAttemptId = o.optString("reviewAttemptId", "").ifEmpty { UUID.randomUUID().toString() },
                                conceptId = cid,
                                direction = dir,
                                reviewedAt = revAt,
                                reviewedDay = revDay,
                                isCorrect = o.optBoolean("isCorrect", true),
                                reviewType = rt,
                                mode = m,
                                stageBefore = sb,
                                quizLevel = ql,
                                optionsJson = if (o.has("optionsJson") && !o.isNull("optionsJson")) o.optString("optionsJson") else null,
                                selectedIndex = if (o.has("selectedIndex") && !o.isNull("selectedIndex")) o.optInt("selectedIndex") else null,
                                correctIndex = if (o.has("correctIndex") && !o.isNull("correctIndex")) o.optInt("correctIndex") else null
                            )
                        )
                    }

                    if (recoveredHistory.isNotEmpty()) {
                        var insertedCount = 0
                        database.withTransaction {
                            if (recoveredSessions.isNotEmpty()) {
                                recoveredSessions.chunked(500).forEach { reviewSessionDao.upsertSessionsSafe(it) }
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
