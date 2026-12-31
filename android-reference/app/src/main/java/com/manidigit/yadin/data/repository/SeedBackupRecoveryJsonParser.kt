package com.manidigit.yadin.data.repository

import android.util.JsonReader
import android.util.JsonToken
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
import java.io.BufferedInputStream
import java.io.File
import java.io.InputStreamReader
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import java.util.zip.GZIPInputStream

internal data class RawLearningRecoveryItem(
    val id: String,
    val rawConceptId: String,
    val direction: CardDirection,
    val stage: Stage,
    val nextReviewDay: String?,
    val lastReviewedDay: String?,
    val updatedAt: Long,
    val sm2Repetitions: Int,
    val sm2EasinessFactor: Double,
    val sm2IntervalDays: Int,
    val fsrsStability: Double,
    val fsrsDifficulty: Double,
    val fsrsReps: Int,
    val fsrsLapses: Int,
    val fsrsState: Int,
    val isPracticed: Boolean
)

internal data class RawDifficultyRecoveryItem(
    val id: String,
    val rawConceptId: String,
    val direction: CardDirection,
    val current: VocabularyDifficulty,
    val consecutiveCorrect: Int,
    val consecutiveWrong: Int,
    val hasReachedVeryHard: Boolean
)

internal data class RawSessionItemRecoveryItem(
    val id: String,
    val sessionId: String,
    val position: Int,
    val rawConceptId: String,
    val direction: CardDirection,
    val state: SessionItemState
)

internal data class RawHistoryRecoveryItem(
    val id: String,
    val sessionId: String,
    val reviewAttemptId: String,
    val rawConceptId: String,
    val direction: CardDirection,
    val reviewedAt: Long,
    val reviewedDay: String,
    val isCorrect: Boolean,
    val reviewType: ReviewType,
    val mode: ReviewMode,
    val stageBefore: Stage,
    val quizLevel: QuizLevel?,
    val optionsJson: String?,
    val selectedIndex: Int?,
    val correctIndex: Int?
)

internal class StreamingBackupRecoveryData {
    val backupConceptIds = mutableListOf<String>()
    val contentsByConcept = mutableMapOf<String, MutableList<Pair<String, String>>>()
    val learningStates = mutableListOf<RawLearningRecoveryItem>()
    val difficultyStates = mutableListOf<RawDifficultyRecoveryItem>()
    val sessions = mutableListOf<ReviewSessionEntity>()
    val sessionItems = mutableListOf<RawSessionItemRecoveryItem>()
    val history = mutableListOf<RawHistoryRecoveryItem>()
    var hasPracticedLearning: Boolean = false
}

/**
 * استخراج جریانی (Streaming) داده‌های بازیابی از فایل‌های پشتیبان `.json` و `.json.gz`
 * با `JsonReader` برای جلوگیری از بارگذاری کل فایل در RAM.
 */
internal object SeedBackupRecoveryJsonParser {

    fun parseFile(file: File, includeLearningAndDiff: Boolean): StreamingBackupRecoveryData {
        val result = StreamingBackupRecoveryData()
        BufferedInputStream(file.inputStream()).use { buffered ->
            buffered.mark(2)
            val b1 = buffered.read()
            val b2 = buffered.read()
            buffered.reset()
            val stream = if ((b1 == 0x1f && b2 == 0x8b) || file.name.endsWith(".gz", ignoreCase = true)) {
                GZIPInputStream(buffered)
            } else {
                buffered
            }
            JsonReader(InputStreamReader(stream, Charsets.UTF_8)).apply {
                isLenient = true
            }.use { reader ->
                parseRoot(reader, result, includeLearningAndDiff)
            }
        }
        return result
    }

    private fun parseRoot(
        reader: JsonReader,
        out: StreamingBackupRecoveryData,
        includeLearningAndDiff: Boolean
    ) {
        if (reader.peek() != JsonToken.BEGIN_OBJECT) {
            reader.skipValue()
            return
        }
        reader.beginObject()
        while (reader.hasNext()) {
            when (reader.nextName()) {
                "data" -> parseDataObject(reader, out, includeLearningAndDiff)
                "payloads" -> {
                    if (reader.peek() == JsonToken.BEGIN_OBJECT) {
                        reader.beginObject()
                        while (reader.hasNext()) {
                            reader.nextName()
                            parseDataObject(reader, out, includeLearningAndDiff)
                        }
                        reader.endObject()
                    } else {
                        reader.skipValue()
                    }
                }
                else -> reader.skipValue()
            }
        }
        reader.endObject()
    }

    private fun parseDataObject(
        reader: JsonReader,
        out: StreamingBackupRecoveryData,
        includeLearningAndDiff: Boolean
    ) {
        if (reader.peek() != JsonToken.BEGIN_OBJECT) {
            reader.skipValue()
            return
        }
        reader.beginObject()
        while (reader.hasNext()) {
            when (reader.nextName()) {
                "contents" -> readArrayObjects(reader) { objReader ->
                    var cid = ""
                    var lang = "es"
                    var text = ""
                    var canon = ""
                    while (objReader.hasNext()) {
                        when (objReader.nextName()) {
                            "conceptId" -> cid = objReader.nextStringOrEmpty()
                            "languageCode" -> lang = objReader.nextStringOrEmpty().ifEmpty { "es" }
                            "text" -> text = objReader.nextStringOrEmpty()
                            "canonicalKey" -> canon = objReader.nextStringOrEmpty()
                            else -> objReader.skipValue()
                        }
                    }
                    if (cid.isNotEmpty()) {
                        val finalCanon = canon.ifEmpty { TextUtilities.toCanonicalKey(text) }
                        out.contentsByConcept.getOrPut(cid) { mutableListOf() }.add(lang to finalCanon)
                    }
                }
                "concepts" -> readArrayObjects(reader) { objReader ->
                    var id = ""
                    while (objReader.hasNext()) {
                        when (objReader.nextName()) {
                            "id" -> id = objReader.nextStringOrEmpty()
                            else -> objReader.skipValue()
                        }
                    }
                    if (id.isNotEmpty()) out.backupConceptIds.add(id)
                }
                "learningStates" -> if (includeLearningAndDiff) {
                    parseLearningStates(reader, out)
                } else {
                    reader.skipValue()
                }
                "difficultyStates" -> if (includeLearningAndDiff) {
                    parseDifficultyStates(reader, out)
                } else {
                    reader.skipValue()
                }
                "reviewSessions" -> parseReviewSessions(reader, out)
                "reviewSessionItems" -> parseReviewSessionItems(reader, out)
                "reviewHistory" -> parseReviewHistory(reader, out)
                else -> reader.skipValue()
            }
        }
        reader.endObject()
    }

    private fun parseLearningStates(reader: JsonReader, out: StreamingBackupRecoveryData) {
        readArrayObjects(reader) { r ->
            var id = ""
            var cid = ""
            var dirStr = "NORMAL"
            var stageStr = "DAILY"
            var nextDay = ""
            var nextAt = ""
            var lastDay = ""
            var lastAt = ""
            var updatedAt = System.currentTimeMillis()
            var sm2Reps = 0
            var sm2Ef = 2.5
            var sm2Interval = 0
            var fsrsStab = 0.0
            var fsrsDiff = 5.0
            var fsrsReps = 0
            var fsrsLapses = 0
            var fsrsState = 0
            while (r.hasNext()) {
                when (r.nextName()) {
                    "id" -> id = r.nextStringOrEmpty()
                    "conceptId" -> cid = r.nextStringOrEmpty()
                    "direction" -> dirStr = r.nextStringOrEmpty().ifEmpty { "NORMAL" }
                    "stage" -> stageStr = r.nextStringOrEmpty().ifEmpty { "DAILY" }
                    "nextReviewDay" -> nextDay = r.nextStringOrEmpty()
                    "nextReviewAt" -> nextAt = r.nextStringOrEmpty()
                    "lastReviewedDay" -> lastDay = r.nextStringOrEmpty()
                    "lastReviewedAt" -> lastAt = r.nextStringOrEmpty()
                    "updatedAt" -> updatedAt = r.nextLongOrDefault(updatedAt)
                    "sm2Repetitions" -> sm2Reps = r.nextIntOrDefault(0)
                    "sm2EasinessFactor" -> sm2Ef = r.nextDoubleOrDefault(2.5)
                    "sm2IntervalDays" -> sm2Interval = r.nextIntOrDefault(0)
                    "fsrsStability" -> fsrsStab = r.nextDoubleOrDefault(0.0)
                    "fsrsDifficulty" -> fsrsDiff = r.nextDoubleOrDefault(5.0)
                    "fsrsReps" -> fsrsReps = r.nextIntOrDefault(0)
                    "fsrsLapses" -> fsrsLapses = r.nextIntOrDefault(0)
                    "fsrsState" -> fsrsState = r.nextIntOrDefault(0)
                    else -> r.skipValue()
                }
            }
            if (cid.isEmpty()) return@readArrayObjects
            val dir = runCatching { CardDirection.valueOf(dirStr) }.getOrDefault(CardDirection.NORMAL)
            val stage = runCatching { Stage.valueOf(stageStr) }.getOrDefault(Stage.DAILY)
            val normNext = nextDay.ifEmpty { nextAt }.takeIf { it.length >= 10 }?.take(10)
            val normLast = lastDay.ifEmpty { lastAt }.takeIf { it.length >= 10 }?.take(10)
            val practiced = normLast != null || stage != Stage.DAILY || sm2Reps > 0 || fsrsReps > 0
            if (practiced) out.hasPracticedLearning = true
            out.learningStates.add(
                RawLearningRecoveryItem(
                    id = id.ifEmpty { UUID.randomUUID().toString() },
                    rawConceptId = cid,
                    direction = dir,
                    stage = stage,
                    nextReviewDay = normNext,
                    lastReviewedDay = normLast,
                    updatedAt = updatedAt,
                    sm2Repetitions = sm2Reps,
                    sm2EasinessFactor = if (sm2Ef.isNaN() || sm2Ef < 1.3) 2.5 else sm2Ef,
                    sm2IntervalDays = sm2Interval,
                    fsrsStability = if (fsrsStab.isNaN() || fsrsStab < 0.0) 0.0 else fsrsStab,
                    fsrsDifficulty = if (fsrsDiff.isNaN() || fsrsDiff < 1.0 || fsrsDiff > 10.0) 5.0 else fsrsDiff,
                    fsrsReps = fsrsReps,
                    fsrsLapses = fsrsLapses,
                    fsrsState = fsrsState,
                    isPracticed = practiced
                )
            )
        }
    }

    private fun parseDifficultyStates(reader: JsonReader, out: StreamingBackupRecoveryData) {
        readArrayObjects(reader) { r ->
            var id = ""
            var cid = ""
            var dirStr = "NORMAL"
            var currStr = "EASY"
            var consCorrect = 0
            var consWrong = 0
            var reachedVh = false
            while (r.hasNext()) {
                when (r.nextName()) {
                    "id" -> id = r.nextStringOrEmpty()
                    "conceptId" -> cid = r.nextStringOrEmpty()
                    "direction" -> dirStr = r.nextStringOrEmpty().ifEmpty { "NORMAL" }
                    "current" -> currStr = r.nextStringOrEmpty().ifEmpty { "EASY" }
                    "consecutiveCorrect" -> consCorrect = r.nextIntOrDefault(0)
                    "consecutiveWrong" -> consWrong = r.nextIntOrDefault(0)
                    "hasReachedVeryHard" -> reachedVh = r.nextBooleanOrDefault(false)
                    else -> r.skipValue()
                }
            }
            if (cid.isEmpty()) return@readArrayObjects
            out.difficultyStates.add(
                RawDifficultyRecoveryItem(
                    id = id.ifEmpty { UUID.randomUUID().toString() },
                    rawConceptId = cid,
                    direction = runCatching { CardDirection.valueOf(dirStr) }.getOrDefault(CardDirection.NORMAL),
                    current = runCatching { VocabularyDifficulty.valueOf(currStr) }.getOrDefault(VocabularyDifficulty.EASY),
                    consecutiveCorrect = consCorrect,
                    consecutiveWrong = consWrong,
                    hasReachedVeryHard = reachedVh
                )
            )
        }
    }

    private fun parseReviewSessions(reader: JsonReader, out: StreamingBackupRecoveryData) {
        readArrayObjects(reader) { r ->
            var sid = ""
            var startedAt = System.currentTimeMillis()
            var endedAt: Long? = null
            var rtStr = "DAILY"
            var mStr = "FLASHCARD"
            var dirStr = "NORMAL"
            var stStr = "COMPLETED"
            var qlStr = ""
            var pos = 0
            var total = 0
            while (r.hasNext()) {
                when (r.nextName()) {
                    "id" -> sid = r.nextStringOrEmpty()
                    "startedAt" -> startedAt = r.nextLongOrDefault(startedAt)
                    "endedAt" -> endedAt = r.nextNullableLong()
                    "reviewType" -> rtStr = r.nextStringOrEmpty().ifEmpty { "DAILY" }
                    "mode" -> mStr = r.nextStringOrEmpty().ifEmpty { "FLASHCARD" }
                    "direction" -> dirStr = r.nextStringOrEmpty().ifEmpty { "NORMAL" }
                    "status" -> stStr = r.nextStringOrEmpty().ifEmpty { "COMPLETED" }
                    "quizLevel" -> qlStr = r.nextStringOrEmpty()
                    "currentPosition" -> pos = r.nextIntOrDefault(0)
                    "totalItems" -> total = r.nextIntOrDefault(0)
                    else -> r.skipValue()
                }
            }
            if (sid.isNotEmpty()) {
                out.sessions.add(
                    ReviewSessionEntity(
                        id = sid,
                        startedAt = startedAt,
                        endedAt = endedAt,
                        reviewType = runCatching { ReviewType.valueOf(rtStr) }.getOrDefault(ReviewType.DAILY),
                        mode = runCatching { ReviewMode.valueOf(mStr) }.getOrDefault(ReviewMode.FLASHCARD),
                        direction = runCatching { CardDirection.valueOf(dirStr) }.getOrDefault(CardDirection.NORMAL),
                        quizLevel = if (qlStr.isNotEmpty()) QuizLevel.fromString(qlStr) else null,
                        status = runCatching { SessionStatus.valueOf(stStr) }.getOrDefault(SessionStatus.COMPLETED),
                        currentPosition = pos,
                        totalItems = total
                    )
                )
            }
        }
    }

    private fun parseReviewSessionItems(reader: JsonReader, out: StreamingBackupRecoveryData) {
        var idx = 0
        readArrayObjects(reader) { r ->
            var id = ""
            var sid = ""
            var pos = idx++
            var cid = ""
            var dirStr = "NORMAL"
            var stStr = "PENDING"
            while (r.hasNext()) {
                when (r.nextName()) {
                    "id" -> id = r.nextStringOrEmpty()
                    "sessionId" -> sid = r.nextStringOrEmpty()
                    "position" -> pos = r.nextIntOrDefault(pos)
                    "conceptId" -> cid = r.nextStringOrEmpty()
                    "direction" -> dirStr = r.nextStringOrEmpty().ifEmpty { "NORMAL" }
                    "state" -> stStr = r.nextStringOrEmpty().ifEmpty { "PENDING" }
                    else -> r.skipValue()
                }
            }
            if (cid.isEmpty()) return@readArrayObjects
            out.sessionItems.add(
                RawSessionItemRecoveryItem(
                    id = id.ifEmpty { UUID.randomUUID().toString() },
                    sessionId = sid,
                    position = pos,
                    rawConceptId = cid,
                    direction = runCatching { CardDirection.valueOf(dirStr) }.getOrDefault(CardDirection.NORMAL),
                    state = runCatching { SessionItemState.valueOf(stStr) }.getOrDefault(SessionItemState.PENDING)
                )
            )
        }
    }

    private fun parseReviewHistory(reader: JsonReader, out: StreamingBackupRecoveryData) {
        val dayFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        readArrayObjects(reader) { r ->
            var id = ""
            var sid = ""
            var attemptId = ""
            var cid = ""
            var dirStr = "NORMAL"
            var revAt = System.currentTimeMillis()
            var revDay = ""
            var isCorrect = true
            var rtStr = "DAILY"
            var mStr = "FLASHCARD"
            var sbStr = "DAILY"
            var qlStr = ""
            var optionsJson: String? = null
            var selectedIndex: Int? = null
            var correctIndex: Int? = null
            while (r.hasNext()) {
                when (r.nextName()) {
                    "id" -> id = r.nextStringOrEmpty()
                    "sessionId" -> sid = r.nextStringOrEmpty()
                    "reviewAttemptId" -> attemptId = r.nextStringOrEmpty()
                    "conceptId" -> cid = r.nextStringOrEmpty()
                    "direction" -> dirStr = r.nextStringOrEmpty().ifEmpty { "NORMAL" }
                    "reviewedAt" -> revAt = r.nextLongOrDefault(revAt)
                    "reviewedDay" -> revDay = r.nextStringOrEmpty()
                    "isCorrect" -> isCorrect = r.nextBooleanOrDefault(true)
                    "reviewType" -> rtStr = r.nextStringOrEmpty().ifEmpty { "DAILY" }
                    "mode" -> mStr = r.nextStringOrEmpty().ifEmpty { "FLASHCARD" }
                    "stageBefore" -> sbStr = r.nextStringOrEmpty().ifEmpty { "DAILY" }
                    "quizLevel" -> qlStr = r.nextStringOrEmpty()
                    "optionsJson" -> optionsJson = r.nextNullableString()
                    "selectedIndex" -> selectedIndex = r.nextNullableInt()
                    "correctIndex" -> correctIndex = r.nextNullableInt()
                    else -> r.skipValue()
                }
            }
            if (cid.isEmpty()) return@readArrayObjects
            val finalDay = revDay.takeIf { it.length >= 10 }?.take(10) ?: dayFmt.format(Date(revAt))
            out.history.add(
                RawHistoryRecoveryItem(
                    id = id.ifEmpty { UUID.randomUUID().toString() },
                    sessionId = sid.ifEmpty { UUID.randomUUID().toString() },
                    reviewAttemptId = attemptId.ifEmpty { UUID.randomUUID().toString() },
                    rawConceptId = cid,
                    direction = runCatching { CardDirection.valueOf(dirStr) }.getOrDefault(CardDirection.NORMAL),
                    reviewedAt = revAt,
                    reviewedDay = finalDay,
                    isCorrect = isCorrect,
                    reviewType = runCatching { ReviewType.valueOf(rtStr) }.getOrDefault(ReviewType.DAILY),
                    mode = runCatching { ReviewMode.valueOf(mStr) }.getOrDefault(ReviewMode.FLASHCARD),
                    stageBefore = runCatching { Stage.valueOf(sbStr) }.getOrDefault(Stage.DAILY),
                    quizLevel = if (qlStr.isNotEmpty()) QuizLevel.fromString(qlStr) else null,
                    optionsJson = optionsJson,
                    selectedIndex = selectedIndex,
                    correctIndex = correctIndex
                )
            )
        }
    }

    private inline fun readArrayObjects(reader: JsonReader, onObject: (JsonReader) -> Unit) {
        if (reader.peek() != JsonToken.BEGIN_ARRAY) {
            reader.skipValue()
            return
        }
        reader.beginArray()
        while (reader.hasNext()) {
            if (reader.peek() == JsonToken.BEGIN_OBJECT) {
                reader.beginObject()
                onObject(reader)
                reader.endObject()
            } else {
                reader.skipValue()
            }
        }
        reader.endArray()
    }

    private fun JsonReader.nextStringOrEmpty(): String = when (peek()) {
        JsonToken.NULL -> { nextNull(); "" }
        JsonToken.STRING -> nextString()
        JsonToken.NUMBER -> nextString()
        JsonToken.BOOLEAN -> nextBoolean().toString()
        else -> { skipValue(); "" }
    }

    private fun JsonReader.nextNullableString(): String? = when (peek()) {
        JsonToken.NULL -> { nextNull(); null }
        JsonToken.STRING -> nextString()
        JsonToken.NUMBER -> nextString()
        else -> { skipValue(); null }
    }

    private fun JsonReader.nextIntOrDefault(default: Int): Int = when (peek()) {
        JsonToken.NULL -> { nextNull(); default }
        JsonToken.NUMBER -> runCatching { nextInt() }.getOrElse { nextDouble().toInt() }
        JsonToken.STRING -> nextString().toIntOrNull() ?: default
        else -> { skipValue(); default }
    }

    private fun JsonReader.nextNullableInt(): Int? = when (peek()) {
        JsonToken.NULL -> { nextNull(); null }
        JsonToken.NUMBER -> runCatching { nextInt() }.getOrElse { nextDouble().toInt() }
        JsonToken.STRING -> nextString().toIntOrNull()
        else -> { skipValue(); null }
    }

    private fun JsonReader.nextLongOrDefault(default: Long): Long = when (peek()) {
        JsonToken.NULL -> { nextNull(); default }
        JsonToken.NUMBER -> runCatching { nextLong() }.getOrElse { nextDouble().toLong() }
        JsonToken.STRING -> nextString().toLongOrNull() ?: default
        else -> { skipValue(); default }
    }

    private fun JsonReader.nextNullableLong(): Long? = when (peek()) {
        JsonToken.NULL -> { nextNull(); null }
        JsonToken.NUMBER -> runCatching { nextLong() }.getOrElse { nextDouble().toLong() }
        JsonToken.STRING -> nextString().toLongOrNull()
        else -> { skipValue(); null }
    }

    private fun JsonReader.nextDoubleOrDefault(default: Double): Double = when (peek()) {
        JsonToken.NULL -> { nextNull(); default }
        JsonToken.NUMBER -> runCatching { nextDouble() }.getOrDefault(default)
        JsonToken.STRING -> nextString().toDoubleOrNull() ?: default
        else -> { skipValue(); default }
    }

    private fun JsonReader.nextBooleanOrDefault(default: Boolean): Boolean = when (peek()) {
        JsonToken.NULL -> { nextNull(); default }
        JsonToken.BOOLEAN -> nextBoolean()
        JsonToken.NUMBER -> nextInt() != 0
        JsonToken.STRING -> nextString().toBooleanStrictOrNull() ?: default
        else -> { skipValue(); default }
    }
}
