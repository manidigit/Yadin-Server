package com.manidigit.yadin.data.sync

import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.ConceptRelationDao
import com.manidigit.yadin.data.local.dao.FocusConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.dao.SettingsDao
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.AchievementEntity
import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ConceptRelationEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
import com.manidigit.yadin.data.remote.CloudJsonCodec
import com.manidigit.yadin.data.remote.ServerConceptDto
import com.manidigit.yadin.data.remote.SimpleJson.boolVal
import com.manidigit.yadin.data.remote.SimpleJson.doubleVal
import com.manidigit.yadin.data.remote.SimpleJson.intOrNull
import com.manidigit.yadin.data.remote.SimpleJson.intVal
import com.manidigit.yadin.data.remote.SimpleJson.longOrNull
import com.manidigit.yadin.data.remote.SimpleJson.longVal
import com.manidigit.yadin.data.remote.SimpleJson.str
import com.manidigit.yadin.data.remote.SyncPullChange
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SessionItemState
import com.manidigit.yadin.domain.model.SessionStatus
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.model.isTypicallyBidirectional
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.domain.time.ClockAndDayMath
import java.util.UUID

internal inline fun <reified T : Enum<T>> parseEnum(raw: String?, fallback: T): T {
    if (raw.isNullOrBlank()) return fallback
    return enumValues<T>().firstOrNull { it.name.equals(raw.trim(), ignoreCase = true) } ?: fallback
}

/**
 * اعمال تراکنشی تغییرات افزایشی دریافتی از سرور و درج/به‌روزرسانی ایمن مفاهیم سرور در Room
 * بدون آسیب به پیشرفت محلی کاربر یا ایجاد حلقه بازخورد همگام‌سازی.
 */
internal class CloudSyncChangeApplier(
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val settingsDao: SettingsDao,
    private val achievementDao: AchievementDao,
    private val focusConceptDao: FocusConceptDao,
    private val conceptRelationDao: ConceptRelationDao
) {
    suspend fun applyServerChangesTransactionally(changes: List<SyncPullChange>): Int {
        if (changes.isEmpty()) return 0
        var applied = 0
        database.withTransaction {
            // اعمال تغییرات با ترتیب ایمن جهت حفظ کلیدهای خارجی
            val ordered = changes.sortedWith(
                compareBy<SyncPullChange> { SyncPayloadBuilder.entityPushPriority(it.entityType) }
                    .thenBy { it.seq }
            )
            for (change in ordered) {
                if (applySingleChangeInTransaction(change)) {
                    applied++
                }
            }
        }
        return applied
    }

    private suspend fun applySingleChangeInTransaction(change: SyncPullChange): Boolean {
        val payload = change.payload ?: return false
        return when (change.entityType) {
            SyncPayloadBuilder.ENTITY_USER_SETTING -> {
                val key = payload.str("key")?.trim().orEmpty().ifBlank { change.entityId }
                if (!SyncPayloadBuilder.isSyncableSettingKey(key)) return false
                if (change.operation == "delete" || payload.boolVal("deleted", false)) return false
                val strVal = SyncPayloadBuilder.settingValueToRoomString(payload["value"]) ?: return false
                settingsDao.setSetting(SettingEntity(key, strVal))
                true
            }

            SyncPayloadBuilder.ENTITY_PERSONAL_CATEGORY -> {
                val catId = payload.str("id")?.trim().orEmpty().ifBlank { change.entityId }
                if (catId.isEmpty()) return false
                if (change.operation == "delete" || payload.boolVal("deleted", false)) {
                    val existingCat = conceptDao.getCategoryById(catId) ?: return false
                    if (!existingCat.isDefault) {
                        conceptDao.deleteCategory(catId)
                    }
                    return true
                }
                val name = payload.str("name")?.trim().orEmpty()
                if (name.isEmpty()) return false
                val sortOrder = payload.intVal("sortOrder", 100)
                val existingCat = conceptDao.getCategoryById(catId)
                if (existingCat == null) {
                    conceptDao.insertCategory(
                        CategoryEntity(
                            id = catId,
                            name = name,
                            sortOrder = sortOrder,
                            isDefault = false
                        )
                    )
                } else if (!existingCat.isDefault) {
                    conceptDao.updateCategoryName(catId, name)
                }
                true
            }

            SyncPayloadBuilder.ENTITY_PERSONAL_CONCEPT -> {
                if (change.operation == "delete" || payload.boolVal("deleted", false)) {
                    conceptDao.softDeleteConcept(change.entityId)
                    database.translationDao().softDeleteByEsId(change.entityId)
                    return true
                }
                val dto = CloudJsonCodec.parseConcept(payload) ?: return false
                upsertServerConceptInTransaction(dto)
                true
            }

            SyncPayloadBuilder.ENTITY_LEARNING_STATE -> {
                val conceptId = payload.str("conceptId")?.trim().orEmpty()
                if (conceptId.isEmpty() || conceptDao.getConceptById(conceptId) == null) return false
                val dir = parseEnum(payload.str("direction"), CardDirection.NORMAL)
                val stage = parseEnum(payload.str("stage"), Stage.DAILY)
                val existing = learningDao.getLearningState(conceptId, dir)
                val now = System.currentTimeMillis()
                val incomingUpdatedAt = payload.longVal("clientUpdatedAt", 0L)
                val incomingSm2Reps = payload.intVal("sm2Repetitions", 0)
                val incomingSm2Interval = payload.intVal("sm2IntervalDays", 0)
                val incomingFsrsReps = payload.intVal("fsrsReps", 0)
                val incomingLastDay = payload.str("lastReviewedDay")?.takeIf { it.isNotBlank() }
                val rawNextDay = payload.str("nextReviewDay")?.takeIf { it.isNotBlank() }
                val safeNextDay = when {
                    rawNextDay != null -> rawNextDay
                    stage != Stage.LEARNED && (incomingSm2Reps > 0 || incomingFsrsReps > 0 || incomingLastDay != null) -> {
                        existing?.nextReviewDay
                            ?: ClockAndDayMath.addDays(
                                incomingLastDay ?: ClockAndDayMath.todayDayString(),
                                maxOf(1, incomingSm2Interval)
                            )
                    }
                    stage != Stage.LEARNED -> ClockAndDayMath.todayDayString()
                    else -> null
                }
                val entity = LearningStateEntity(
                    id = existing?.id ?: payload.str("id")?.takeIf { it.isNotBlank() } ?: change.entityId,
                    conceptId = conceptId,
                    direction = dir,
                    stage = stage,
                    nextReviewDay = safeNextDay,
                    lastReviewedDay = incomingLastDay,
                    createdAt = existing?.createdAt ?: payload.longVal("clientCreatedAt", now).let { if (it > 0) it else now },
                    updatedAt = if (incomingUpdatedAt > 0L) incomingUpdatedAt else now,
                    sm2Repetitions = incomingSm2Reps,
                    sm2EasinessFactor = payload.doubleVal("sm2EasinessFactor", 2.5),
                    sm2IntervalDays = incomingSm2Interval,
                    fsrsStability = payload.doubleVal("fsrsStability", 0.0),
                    fsrsDifficulty = payload.doubleVal("fsrsDifficulty", 5.0),
                    fsrsReps = incomingFsrsReps,
                    fsrsLapses = payload.intVal("fsrsLapses", 0),
                    fsrsState = payload.intVal("fsrsState", 0)
                )
                // محافظت از وضعیت تمرین‌شده محلی در برابر رکوردهای خام، بدون زمان‌بندی معتبر یا قدیمی‌تر سرور
                if (existing != null && SyncPayloadBuilder.isPracticedLearningState(existing)) {
                    if (!SyncPayloadBuilder.isPracticedLearningState(entity)) {
                        return false
                    }
                    if (incomingUpdatedAt <= 0L) {
                        return false
                    }
                    if (existing.updatedAt > incomingUpdatedAt) {
                        return false
                    }
                    if (existing.updatedAt == incomingUpdatedAt &&
                        existing.nextReviewDay != null &&
                        (entity.nextReviewDay == null || entity.nextReviewDay < existing.nextReviewDay)
                    ) {
                        return false
                    }
                }
                learningDao.insertLearningState(entity)
                true
            }

            SyncPayloadBuilder.ENTITY_DIFFICULTY_STATE -> {
                val conceptId = payload.str("conceptId")?.trim().orEmpty()
                if (conceptId.isEmpty() || conceptDao.getConceptById(conceptId) == null) return false
                val dir = parseEnum(payload.str("direction"), CardDirection.NORMAL)
                val diffStr = payload.str("currentDifficulty") ?: payload.str("current")
                val diff = parseEnum(diffStr, VocabularyDifficulty.EASY)
                val existing = learningDao.getDifficultyState(conceptId, dir)
                val incomingUpdatedAt = payload.longVal("clientUpdatedAt", 0L)
                val reachedVh = (existing?.hasReachedVeryHard == true) ||
                    payload.boolVal("hasReachedVeryHard", false) ||
                    diff == VocabularyDifficulty.VERY_HARD

                if (existing != null && existing.updatedAt > 0L && (incomingUpdatedAt <= 0L || existing.updatedAt > incomingUpdatedAt)) {
                    if (reachedVh && !existing.hasReachedVeryHard) {
                        learningDao.updateDifficultyState(existing.copy(hasReachedVeryHard = true))
                        return true
                    }
                    return false
                }

                val effectiveUpdatedAt = if (incomingUpdatedAt > 0L) incomingUpdatedAt else System.currentTimeMillis()
                val entity = DifficultyStateEntity(
                    id = existing?.id ?: payload.str("id")?.takeIf { it.isNotBlank() } ?: change.entityId,
                    conceptId = conceptId,
                    direction = dir,
                    current = diff,
                    consecutiveCorrect = payload.intVal("consecutiveCorrect", 0),
                    consecutiveWrong = payload.intVal("consecutiveWrong", 0),
                    hasReachedVeryHard = reachedVh,
                    updatedAt = effectiveUpdatedAt
                )
                learningDao.insertDifficultyState(entity)
                true
            }

            SyncPayloadBuilder.ENTITY_USER_CARD_STATE -> {
                val ucsDao = database.userCardStateDao()
                val conceptId = payload.str("promptEntryId")?.trim()?.takeIf { it.isNotEmpty() }
                    ?: payload.str("conceptId")?.trim().orEmpty()
                if (conceptId.isEmpty() || conceptDao.getConceptById(conceptId) == null) return false
                val dir = parseEnum(payload.str("direction"), CardDirection.NORMAL)
                val existing = ucsDao.getState(conceptId, dir)
                val now = System.currentTimeMillis()
                if (change.operation == "delete") {
                    if (existing != null) {
                        ucsDao.upsert(existing.copy(deletedAt = now, updatedAt = now, rev = existing.rev + 1L))
                        return true
                    }
                    return false
                }
                val incomingAt = payload.longVal("lastAttemptAt", payload.longVal("clientUpdatedAt", 0L))
                val existingAt = existing?.lastAttemptAt?.takeIf { it > 0L } ?: (existing?.clientUpdatedAt ?: 0L)
                val incomingDev = payload.str("lastDeviceId").orEmpty()
                val existingDev = existing?.lastDeviceId.orEmpty()
                val incomingWins = existing == null ||
                    existingAt == 0L ||
                    incomingAt > existingAt ||
                    (incomingAt == existingAt && incomingDev >= existingDev)
                val diff = parseEnum(payload.str("difficulty"), existing?.difficulty ?: VocabularyDifficulty.EASY)
                val reachedVh = (existing?.hasReachedVeryHard == true) ||
                    payload.boolVal("hasReachedVeryHard", false) ||
                    diff == VocabularyDifficulty.VERY_HARD
                val totalReviews = maxOf(existing?.totalReviews ?: 0, payload.intVal("totalReviews", 0))
                val totalCorrect = maxOf(existing?.totalCorrect ?: 0, payload.intVal("totalCorrect", 0))
                val lapses = maxOf(existing?.lapses ?: 0, payload.intVal("lapses", 0))
                val incomingRev = maxOf(change.version.toLong(), payload.longVal("rev", 1L))

                val merged = if (incomingWins) {
                    UserCardStateEntity(
                        id = existing?.id ?: payload.str("id")?.takeIf { it.isNotBlank() } ?: change.entityId,
                        conceptId = conceptId,
                        direction = dir,
                        targetLanguage = payload.str("targetLanguage")?.takeIf { it.isNotBlank() }
                            ?: if (dir == CardDirection.REVERSE) "es" else "fa",
                        stage = parseEnum(payload.str("stage"), Stage.DAILY),
                        nextReviewDay = payload.str("nextReviewDay")?.takeIf { it.isNotBlank() },
                        lastReviewedDay = payload.str("lastReviewedDay")?.takeIf { it.isNotBlank() },
                        sm2Repetitions = payload.intVal("sm2Repetitions", 0),
                        sm2EasinessFactor = payload.doubleVal("sm2EasinessFactor", 2.5),
                        sm2IntervalDays = payload.intVal("sm2IntervalDays", 0),
                        fsrsStability = payload.doubleVal("fsrsStability", 0.0),
                        fsrsDifficulty = payload.doubleVal("fsrsDifficulty", 5.0),
                        fsrsReps = payload.intVal("fsrsReps", 0),
                        fsrsLapses = payload.intVal("fsrsLapses", 0),
                        fsrsState = payload.intVal("fsrsState", 0),
                        difficulty = diff,
                        difficultyConsecutiveCorrect = payload.intVal("difficultyConsecutiveCorrect", 0),
                        difficultyConsecutiveWrong = payload.intVal("difficultyConsecutiveWrong", 0),
                        hasReachedVeryHard = reachedVh,
                        totalReviews = totalReviews,
                        totalCorrect = totalCorrect,
                        lapses = lapses,
                        lastAttemptAt = incomingAt,
                        lastDeviceId = incomingDev,
                        rev = maxOf(existing?.rev ?: 0L, incomingRev),
                        clientUpdatedAt = maxOf(existing?.clientUpdatedAt ?: 0L, payload.longVal("clientUpdatedAt", incomingAt)),
                        createdAt = existing?.createdAt ?: now,
                        updatedAt = now,
                        deletedAt = null
                    )
                } else {
                    existing!!.copy(
                        hasReachedVeryHard = reachedVh,
                        totalReviews = totalReviews,
                        totalCorrect = totalCorrect,
                        lapses = lapses,
                        rev = maxOf(existing.rev, incomingRev),
                        updatedAt = now
                    )
                }
                ucsDao.upsert(merged)
                if (incomingWins) {
                    val existingLs = learningDao.getLearningState(conceptId, dir)
                    val safeNextDay = when {
                        merged.nextReviewDay != null -> merged.nextReviewDay
                        merged.stage != Stage.LEARNED && (
                            merged.sm2Repetitions > 0 ||
                                merged.fsrsReps > 0 ||
                                merged.fsrsLapses > 0 ||
                                merged.lastReviewedDay != null
                            ) -> {
                            existingLs?.nextReviewDay
                                ?: ClockAndDayMath.addDays(
                                    merged.lastReviewedDay ?: ClockAndDayMath.todayDayString(),
                                    maxOf(1, merged.sm2IntervalDays)
                                )
                        }
                        merged.stage != Stage.LEARNED -> ClockAndDayMath.todayDayString()
                        else -> null
                    }
                    val mirroredLs = LearningStateEntity(
                        id = existingLs?.id ?: merged.id,
                        conceptId = conceptId,
                        direction = dir,
                        stage = merged.stage,
                        nextReviewDay = safeNextDay,
                        lastReviewedDay = merged.lastReviewedDay,
                        createdAt = existingLs?.createdAt ?: merged.createdAt,
                        updatedAt = if (incomingAt > 0L) incomingAt else now,
                        sm2Repetitions = merged.sm2Repetitions,
                        sm2EasinessFactor = merged.sm2EasinessFactor,
                        sm2IntervalDays = merged.sm2IntervalDays,
                        fsrsStability = merged.fsrsStability,
                        fsrsDifficulty = merged.fsrsDifficulty,
                        fsrsReps = merged.fsrsReps,
                        fsrsLapses = merged.fsrsLapses,
                        fsrsState = merged.fsrsState
                    )
                    val incomingPracticed = SyncPayloadBuilder.isPracticedLearningState(mirroredLs)
                    val canMirror = when {
                        !incomingPracticed -> false
                        existingLs == null -> true
                        !SyncPayloadBuilder.isPracticedLearningState(existingLs) -> true
                        incomingAt <= 0L -> false
                        existingLs.updatedAt > incomingAt -> false
                        existingLs.updatedAt == incomingAt &&
                            existingLs.nextReviewDay != null &&
                            (mirroredLs.nextReviewDay == null || mirroredLs.nextReviewDay < existingLs.nextReviewDay) -> false
                        else -> true
                    }
                    if (canMirror) {
                        learningDao.insertLearningState(mirroredLs)
                    }
                }
                true
            }

            SyncPayloadBuilder.ENTITY_REVIEW_SESSION -> {
                val id = payload.str("id")?.takeIf { it.isNotBlank() } ?: change.entityId
                val entity = ReviewSessionEntity(
                    id = id,
                    startedAt = payload.longVal("startedAt", System.currentTimeMillis()),
                    endedAt = payload.longOrNull("endedAt"),
                    reviewType = parseEnum(payload.str("reviewType"), ReviewType.DAILY),
                    mode = parseEnum(payload.str("mode"), ReviewMode.FLASHCARD),
                    direction = parseEnum(payload.str("direction"), CardDirection.NORMAL),
                    quizLevel = payload.str("quizLevel")?.let { QuizLevel.fromString(it) },
                    status = parseEnum(payload.str("status"), SessionStatus.COMPLETED),
                    currentPosition = payload.intVal("currentPosition", 0),
                    totalItems = payload.intVal("totalItems", 0)
                )
                // استفاده از Upsert ایمن بدون DELETE تا هرگز ON DELETE CASCADE روی review_history فعال نشود
                reviewSessionDao.upsertSessionSafe(entity)
                true
            }

            SyncPayloadBuilder.ENTITY_REVIEW_SESSION_ITEM -> {
                val sessionId = payload.str("sessionId")?.trim().orEmpty()
                val conceptId = payload.str("conceptId")?.trim().orEmpty()
                if (sessionId.isEmpty() || conceptId.isEmpty()) return false
                if (conceptDao.getConceptById(conceptId) == null) return false
                val dir = parseEnum(payload.str("direction"), CardDirection.NORMAL)
                val pos = payload.intVal("position", 0)
                if (reviewSessionDao.getSessionById(sessionId) == null) {
                    val now = System.currentTimeMillis()
                    reviewSessionDao.upsertSessionSafe(
                        ReviewSessionEntity(
                            id = sessionId,
                            startedAt = now,
                            endedAt = now,
                            reviewType = ReviewType.DAILY,
                            mode = ReviewMode.FLASHCARD,
                            direction = dir,
                            quizLevel = null,
                            status = SessionStatus.COMPLETED,
                            currentPosition = pos + 1,
                            totalItems = pos + 1
                        )
                    )
                }
                val entity = ReviewSessionItemEntity(
                    id = payload.str("id")?.takeIf { it.isNotBlank() } ?: change.entityId,
                    sessionId = sessionId,
                    position = pos,
                    conceptId = conceptId,
                    direction = dir,
                    state = parseEnum(payload.str("state"), SessionItemState.ANSWERED)
                )
                reviewSessionDao.insertSessionItems(listOf(entity))
                true
            }

            SyncPayloadBuilder.ENTITY_REVIEW_HISTORY -> {
                val id = payload.str("id")?.takeIf { it.isNotBlank() } ?: change.entityId
                val attemptId = payload.str("reviewAttemptId")?.takeIf { it.isNotBlank() } ?: id
                if (reviewSessionDao.getHistoryById(id) != null || reviewSessionDao.getHistoryByAttemptId(attemptId) != null) {
                    return false // Strictly deduplicated append-only
                }
                val sessionId = payload.str("sessionId")?.trim().orEmpty()
                val conceptId = payload.str("conceptId")?.trim().orEmpty()
                if (sessionId.isEmpty() || conceptId.isEmpty()) return false
                if (conceptDao.getConceptById(conceptId) == null) return false
                val dir = parseEnum(payload.str("direction"), CardDirection.NORMAL)
                val revAt = payload.longVal("reviewedAt", System.currentTimeMillis())
                val revType = parseEnum(payload.str("reviewType"), ReviewType.DAILY)
                val revMode = parseEnum(payload.str("mode"), ReviewMode.FLASHCARD)
                val qLevel = payload.str("quizLevel")?.let { QuizLevel.fromString(it) }
                if (reviewSessionDao.getSessionById(sessionId) == null) {
                    reviewSessionDao.upsertSessionSafe(
                        ReviewSessionEntity(
                            id = sessionId,
                            startedAt = revAt,
                            endedAt = revAt,
                            reviewType = revType,
                            mode = revMode,
                            direction = dir,
                            quizLevel = qLevel,
                            status = SessionStatus.COMPLETED,
                            currentPosition = 1,
                            totalItems = 1
                        )
                    )
                }
                val reviewedDay = payload.str("reviewedDay")?.takeIf { it.isNotBlank() }
                    ?: ClockAndDayMath.todayDayString()
                val entity = ReviewHistoryEntity(
                    id = id,
                    sessionId = sessionId,
                    reviewAttemptId = attemptId,
                    conceptId = conceptId,
                    direction = dir,
                    reviewedAt = revAt,
                    reviewedDay = reviewedDay,
                    isCorrect = payload.boolVal("isCorrect", false),
                    reviewType = revType,
                    mode = revMode,
                    stageBefore = parseEnum(payload.str("stageBefore"), Stage.DAILY),
                    quizLevel = qLevel,
                    optionsJson = payload.str("optionsJson"),
                    selectedIndex = payload.intOrNull("selectedIndex"),
                    correctIndex = payload.intOrNull("correctIndex"),
                    quotaDay = payload.str("quotaDay")?.takeIf { it.isNotBlank() },
                    entitlementTier = payload.str("entitlementTier")?.takeIf { it.isNotBlank() }
                )
                reviewSessionDao.insertHistoryItem(entity)
                true
            }

            SyncPayloadBuilder.ENTITY_ACHIEVEMENT -> {
                val achId = payload.str("achievementId")?.trim().orEmpty().ifBlank { change.entityId }
                if (achId.isEmpty()) return false
                val incomingProgress = payload.intVal("progress", 0)
                val incomingUnlocked = payload.longOrNull("unlockedAt")
                val existing = achievementDao.getAchievement(achId)
                val mergedProgress = maxOf(existing?.progress ?: 0, incomingProgress)
                val mergedUnlocked = when {
                    existing?.unlockedAt != null && incomingUnlocked != null -> minOf(existing.unlockedAt, incomingUnlocked)
                    else -> existing?.unlockedAt ?: incomingUnlocked
                }
                achievementDao.insertAchievement(
                    AchievementEntity(
                        id = achId,
                        unlockedAt = mergedUnlocked,
                        progress = mergedProgress
                    )
                )
                true
            }

            SyncPayloadBuilder.ENTITY_FOCUS_CONCEPT -> {
                val conceptId = payload.str("conceptId")?.trim()?.takeIf { it.isNotEmpty() }
                    ?: change.entityId.trim()
                if (conceptId.isEmpty() || conceptDao.getConceptById(conceptId) == null) return false
                val incomingUpdatedAt = payload.longVal("clientUpdatedAt", 0L)
                val existing = focusConceptDao.getFocusConcept(conceptId)
                if (existing != null && existing.updatedAt > 0L && (incomingUpdatedAt <= 0L || existing.updatedAt > incomingUpdatedAt)) {
                    return false
                }
                val isFocused = change.operation != "delete" &&
                    payload.boolVal("isFocused", true) &&
                    !payload.boolVal("deleted", false)
                val now = System.currentTimeMillis()
                val effectiveUpdatedAt = if (incomingUpdatedAt > 0L) incomingUpdatedAt else now
                focusConceptDao.upsertFocusConcept(
                    FocusConceptEntity(
                        conceptId = conceptId,
                        isFocused = isFocused,
                        priority = payload.intVal("priority", existing?.priority ?: 1).coerceIn(1, 5),
                        note = payload.str("note")?.takeIf { it.isNotBlank() },
                        createdAt = existing?.createdAt ?: now,
                        updatedAt = effectiveUpdatedAt
                    )
                )
                true
            }

            SyncPayloadBuilder.ENTITY_PERSONAL_RELATION -> {
                val relId = payload.str("id")?.trim()?.takeIf { it.isNotEmpty() } ?: change.entityId
                if (relId.isEmpty()) return false
                if (change.operation == "delete" || payload.boolVal("deleted", false)) {
                    conceptRelationDao.deleteRelationById(relId)
                    return true
                }
                val srcId = payload.str("sourceConceptId")?.trim().orEmpty()
                val tgtId = payload.str("targetConceptId")?.trim().orEmpty()
                val relType = RelationType.fromString(payload.str("relationType"))
                if (srcId.isEmpty() || tgtId.isEmpty() || srcId == tgtId || relType == null) return false
                if (conceptDao.getConceptById(srcId) == null || conceptDao.getConceptById(tgtId) == null) return false
                val now = System.currentTimeMillis()
                val incomingUpdatedAt = payload.longVal("clientUpdatedAt", 0L).let { if (it > 0L) it else now }
                val existing = conceptRelationDao.getRelationById(relId)
                if (existing != null && existing.updatedAt > incomingUpdatedAt) {
                    return false
                }
                val canonicalEntity = BilingualCatalogSupport.canonicalizeRelation(
                    ConceptRelationEntity(
                        id = relId,
                        sourceConceptId = srcId,
                        targetConceptId = tgtId,
                        relationType = relType,
                        isBidirectional = payload.boolVal("isBidirectional", relType.isTypicallyBidirectional()),
                        confidence = payload.doubleVal("confidence", 1.0).coerceIn(0.0, 1.0),
                        source = "USER",
                        note = payload.str("note")?.takeIf { it.isNotBlank() },
                        createdAt = existing?.createdAt ?: now,
                        updatedAt = incomingUpdatedAt
                    )
                )
                val existingByEndpoints = conceptRelationDao.getRelationsInvolvingConcept(canonicalEntity.sourceConceptId)
                    .firstOrNull {
                        it.id != canonicalEntity.id &&
                            it.relationType == canonicalEntity.relationType &&
                            it.sourceConceptId == canonicalEntity.sourceConceptId &&
                            it.targetConceptId == canonicalEntity.targetConceptId
                    }
                if (existingByEndpoints != null) {
                    if (existingByEndpoints.updatedAt > incomingUpdatedAt) {
                        return false
                    }
                    conceptRelationDao.upsertRelation(
                        canonicalEntity.copy(
                            id = existingByEndpoints.id,
                            createdAt = existingByEndpoints.createdAt
                        )
                    )
                } else {
                    conceptRelationDao.upsertRelation(canonicalEntity)
                }
                true
            }

            else -> false
        }
    }

    /**
     * درج یا به‌روزرسانی ایمن یک مفهوم دریافتی از سرور (چه شخصی و چه سراسری) بدون هیچ آسیبی به پیشرفت کاربر.
     */
    suspend fun upsertServerConceptInTransaction(dto: ServerConceptDto, scope: String = "personal") {
        val now = System.currentTimeMillis()
        val mergeRedirects = VocabularyAuditService.parseMergeRedirects(
            database.settingsDao().getSetting(VocabularyAuditService.LOCAL_MERGED_REDIRECTS_KEY)
        )
        val redirectedPrimaryId = VocabularyAuditService.resolveMergeRedirect(dto.id, mergeRedirects)
        if (redirectedPrimaryId != dto.id) {
            val primaryConcept = conceptDao.getConceptById(redirectedPrimaryId)
            if (primaryConcept != null && primaryConcept.active) {
                // واژه تکراری قبلاً توسط کاربر با primaryConcept ادغام و حذف شده است؛ از بازگشت آن جلوگیری می‌کنیم
                // و فقط ترجمه‌های جدید فارسی آن را بدون تخریب متن اسپانیایی ادغام‌شده اضافه می‌کنیم.
                if (dto.active && dto.contents.isNotEmpty()) {
                    val existingPrimaryContents = conceptDao.getContentsForConcept(redirectedPrimaryId)
                    val existingFaKeys = existingPrimaryContents
                        .filter { it.languageCode.equals("fa", ignoreCase = true) }
                        .map { TextUtilities.persianDedupeKey(it.text) }
                        .filter { it.isNotBlank() }
                        .toMutableSet()
                    var nextFaIdx = (existingPrimaryContents.filter { it.languageCode.equals("fa", ignoreCase = true) }
                        .maxOfOrNull { it.translationIndex } ?: -1) + 1
                    val newFaContents = dto.contents
                        .filter { it.languageCode.equals("fa", ignoreCase = true) && it.text.isNotBlank() }
                        .mapNotNull { ct ->
                            val fk = TextUtilities.persianDedupeKey(ct.text)
                            if (fk.isBlank() || !existingFaKeys.add(fk)) {
                                null
                            } else {
                                ContentEntity(
                                    id = UUID.randomUUID().toString(),
                                    conceptId = redirectedPrimaryId,
                                    languageCode = "fa",
                                    text = ct.text,
                                    canonicalKey = ct.canonicalKey.ifBlank { TextUtilities.toCanonicalKey(ct.text) },
                                    note = ct.note,
                                    translationIndex = nextFaIdx++
                                )
                            }
                        }
                    if (newFaContents.isNotEmpty()) {
                        conceptDao.insertContents(newFaContents)
                        BilingualCatalogSupport.syncConceptTranslations(
                            conceptDao = conceptDao,
                            translationDao = database.translationDao(),
                            esConcept = primaryConcept,
                            contents = existingPrimaryContents + newFaContents,
                            source = if (primaryConcept.scope == "global") "SEED" else "USER",
                            now = now,
                            learningDao = learningDao
                        )
                    }
                }
                return
            }
        }

        val existingConcept = conceptDao.getConceptById(dto.id)
        val entryType = parseEnum(dto.entryType, EntryType.WORD)

        // اگر دسته‌بندی شخصی واژه هنوز در جدول categories محلی وجود نداشت، آن را به‌صورت خودکار ایجاد کن (AUD-15, AUD-21)
        val candidateCatIds = (dto.categoryIds + listOfNotNull(dto.categoryId))
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinct()
        val existingCatIds = conceptDao.getAllCategories().map { it.id }.toMutableSet()
        for (catId in candidateCatIds) {
            if (catId !in existingCatIds) {
                conceptDao.insertCategory(
                    CategoryEntity(
                        id = catId,
                        name = "دسته‌بندی شخصی",
                        sortOrder = 999,
                        isDefault = false
                    )
                )
                existingCatIds.add(catId)
            }
        }
        val validCategoryIds = candidateCatIds.filter { it in existingCatIds }
        val safePrimaryCategory = dto.categoryId?.takeIf { it in existingCatIds } ?: validCategoryIds.firstOrNull()
        val resolvedScope = if (scope == "global") "global" else (existingConcept?.scope ?: "personal")

        val isMergePrimary = existingConcept != null && existingConcept.active &&
            mergeRedirects.values.any { it == dto.id }
        val existingContentsForPrimary = if (isMergePrimary) {
            conceptDao.getContentsForConcept(dto.id)
        } else {
            emptyList()
        }

        val rawContentEntities = dto.contents.map { ct ->
            ContentEntity(
                id = ct.id,
                conceptId = dto.id,
                languageCode = ct.languageCode,
                text = ct.text,
                canonicalKey = ct.canonicalKey.ifBlank { TextUtilities.toCanonicalKey(ct.text) },
                note = ct.note,
                translationIndex = ct.translationIndex
            )
        }
        val contentEntities = if (isMergePrimary && dto.active && rawContentEntities.isNotEmpty()) {
            val mergedList = mutableListOf<ContentEntity>()
            val existingEs = existingContentsForPrimary.firstOrNull { !it.languageCode.equals("fa", ignoreCase = true) }
            val incomingEs = rawContentEntities.firstOrNull { !it.languageCode.equals("fa", ignoreCase = true) }
            val keepExistingEs = existingEs != null && (
                TextUtilities.analyzeSpanishHeadword(existingEs.text).isSlashDualForm ||
                    existingEs.note?.contains("فرم جمع:") == true
                )
            if (keepExistingEs && existingEs != null) {
                val mergedNote = TextUtilities.mergeNotesWithPluralSupport(existingEs.note, incomingEs?.note)
                mergedList.add(existingEs.copy(note = mergedNote))
            } else if (incomingEs != null) {
                val mergedNote = TextUtilities.mergeNotesWithPluralSupport(existingEs?.note, incomingEs.note)
                mergedList.add(incomingEs.copy(note = mergedNote))
            } else if (existingEs != null) {
                mergedList.add(existingEs)
            }
            val seenFaKeys = mutableSetOf<String>()
            var faIdx = 0
            for (faCt in (existingContentsForPrimary.filter { it.languageCode.equals("fa", ignoreCase = true) } +
                rawContentEntities.filter { it.languageCode.equals("fa", ignoreCase = true) })) {
                val fk = TextUtilities.persianDedupeKey(faCt.text)
                if (fk.isNotBlank() && seenFaKeys.add(fk)) {
                    mergedList.add(faCt.copy(translationIndex = faIdx++))
                }
            }
            mergedList
        } else {
            rawContentEntities
        }

        val resolvedFullText = if (isMergePrimary && dto.active && !existingConcept?.fullText.isNullOrBlank()) {
            val incomingEs = rawContentEntities.firstOrNull { !it.languageCode.equals("fa", ignoreCase = true) }?.text
            if (TextUtilities.analyzeSpanishHeadword(existingConcept?.fullText.orEmpty()).isSlashDualForm ||
                incomingEs == null
            ) {
                existingConcept?.fullText
            } else {
                BilingualCatalogSupport.extractEsFullText(contentEntities) ?: existingConcept?.fullText
            }
        } else if (contentEntities.isNotEmpty()) {
            BilingualCatalogSupport.extractEsFullText(contentEntities) ?: existingConcept?.fullText
        } else {
            existingConcept?.fullText
        }
        val conceptEntity = ConceptEntity(
            id = dto.id,
            entryType = entryType,
            categoryId = safePrimaryCategory,
            active = dto.active,
            createdAt = existingConcept?.createdAt ?: dto.clientCreatedAt?.takeIf { it > 0L } ?: now,
            updatedAt = dto.clientUpdatedAt?.takeIf { it > 0L } ?: now,
            grammarRole = GrammarRole.fromString(dto.grammarRole),
            isNegative = dto.isNegative,
            scope = resolvedScope,
            priorityStage = if (resolvedScope == "personal") null else dto.priorityStage?.takeIf { it in 1..20 } ?: existingConcept?.priorityStage,
            languageCode = "es",
            fullText = resolvedFullText
        )
        if (existingConcept == null) {
            conceptDao.insertConcept(conceptEntity)
        } else {
            conceptDao.updateConcept(conceptEntity)
        }

        if (contentEntities.isNotEmpty()) {
            conceptDao.deleteContentsForConcept(dto.id)
            conceptDao.insertContents(contentEntities)
            BilingualCatalogSupport.syncConceptTranslations(
                conceptDao = conceptDao,
                translationDao = database.translationDao(),
                esConcept = conceptEntity,
                contents = contentEntities,
                source = if (resolvedScope == "global") "SEED" else "USER",
                now = now,
                learningDao = learningDao
            )
        } else if (!dto.active) {
            database.translationDao().softDeleteByEsId(dto.id, now)
        }

        conceptDao.deleteConceptCategories(dto.id)
        if (validCategoryIds.isNotEmpty()) {
            conceptDao.insertConceptCategories(
                validCategoryIds.map { catId -> ConceptCategoryEntity(dto.id, catId) }
            )
        }

        // تضمین وجود رکوردهای یادگیری و سختی برای هر دو جهت و ارتقای کالیبراسیون کارت‌های تمرین‌نشده بدون آسیب به پیشرفت کاربر
        val today = ClockAndDayMath.todayDayString()
        val defaultDiff = parseEnum(dto.defaultDifficulty, VocabularyDifficulty.EASY)
        val missingLearning = mutableListOf<LearningStateEntity>()
        val missingDifficulty = mutableListOf<DifficultyStateEntity>()
        val updatedDifficulty = mutableListOf<DifficultyStateEntity>()
        for (dir in listOf(CardDirection.NORMAL, CardDirection.REVERSE)) {
            val existingLearning = learningDao.getLearningState(dto.id, dir)
            if (existingLearning == null) {
                missingLearning.add(
                    LearningStateEntity(
                        id = UUID.randomUUID().toString(),
                        conceptId = dto.id,
                        direction = dir,
                        stage = Stage.DAILY,
                        nextReviewDay = today,
                        lastReviewedDay = null,
                        createdAt = now,
                        updatedAt = now
                    )
                )
            }
            val existingDiff = learningDao.getDifficultyState(dto.id, dir)
            if (existingDiff == null) {
                missingDifficulty.add(
                    DifficultyStateEntity(
                        id = UUID.randomUUID().toString(),
                        conceptId = dto.id,
                        direction = dir,
                        current = defaultDiff,
                        hasReachedVeryHard = defaultDiff == VocabularyDifficulty.VERY_HARD
                    )
                )
            } else {
                CloudSyncManager.resolveCalibratedDifficultyUpdate(
                    existingLearning = existingLearning,
                    existingDiff = existingDiff,
                    serverDefaultDifficulty = defaultDiff
                )?.let { updatedDifficulty.add(it) }
            }
        }
        if (missingLearning.isNotEmpty()) {
            learningDao.insertLearningStatesIgnore(missingLearning)
        }
        if (missingDifficulty.isNotEmpty()) {
            learningDao.insertDifficultyStatesIgnore(missingDifficulty)
        }
        for (diffToUpdate in updatedDifficulty) {
            learningDao.updateDifficultyState(diffToUpdate)
        }

        if (dto.relations.isNotEmpty()) {
            val validRelations = mutableListOf<ConceptRelationEntity>()
            for (relDto in dto.relations) {
                val rType = RelationType.fromString(relDto.relationType) ?: continue
                if (relDto.sourceConceptId != relDto.targetConceptId &&
                    conceptDao.getConceptById(relDto.sourceConceptId) != null &&
                    conceptDao.getConceptById(relDto.targetConceptId) != null
                ) {
                    validRelations.add(
                        BilingualCatalogSupport.canonicalizeRelation(
                            ConceptRelationEntity(
                                id = relDto.id,
                                sourceConceptId = relDto.sourceConceptId,
                                targetConceptId = relDto.targetConceptId,
                                relationType = rType,
                                isBidirectional = relDto.isBidirectional,
                                confidence = relDto.confidence.coerceIn(0.0, 1.0),
                                source = relDto.source.ifBlank { "SEED" },
                                note = relDto.note,
                                createdAt = now,
                                updatedAt = now
                            )
                        )
                    )
                }
            }
            if (validRelations.isNotEmpty()) {
                conceptRelationDao.upsertRelations(
                    validRelations.distinctBy { Triple(it.sourceConceptId, it.targetConceptId, it.relationType) }
                )
            }
        }
    }
}
