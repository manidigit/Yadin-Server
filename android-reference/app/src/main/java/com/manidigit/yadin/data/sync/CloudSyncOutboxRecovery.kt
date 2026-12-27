package com.manidigit.yadin.data.sync

import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.ConceptRelationDao
import com.manidigit.yadin.data.local.dao.FocusConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.dao.SettingsDao
import com.manidigit.yadin.data.local.dao.SyncDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import com.manidigit.yadin.data.local.entity.SyncOutboxEntity
import com.manidigit.yadin.data.remote.SimpleJson
import com.manidigit.yadin.data.remote.SimpleJson.boolVal
import com.manidigit.yadin.data.remote.SimpleJson.intOrNull
import com.manidigit.yadin.data.remote.SimpleJson.intVal
import com.manidigit.yadin.data.remote.SimpleJson.longOrNull
import com.manidigit.yadin.data.remote.SimpleJson.longVal
import com.manidigit.yadin.data.remote.SimpleJson.str
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SessionItemState
import com.manidigit.yadin.domain.model.SessionStatus
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.time.ClockAndDayMath
import java.util.UUID

/**
 * بازیابی تاریخچه مرور و نشست‌ها از صف `sync_outbox`، بازسازی ردیف‌های مفقود تاریخچه از
 * وضعیت‌های تمرین‌شده، و افزودن اسنپ‌شات اولیه آفلاین با شناسه‌های قطعی به صف ارسال.
 */
internal class CloudSyncOutboxRecovery(
    private val database: YadinDatabase,
    private val syncDao: SyncDao,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val settingsDao: SettingsDao,
    private val achievementDao: AchievementDao,
    private val focusConceptDao: FocusConceptDao,
    private val conceptRelationDao: ConceptRelationDao
) {
    private fun deterministicSnapshotOpId(userId: String, entityType: String, entityId: String): String {
        return UUID.nameUUIDFromBytes(
            "yadin:snapshot:$userId:$entityType:$entityId".toByteArray(Charsets.UTF_8)
        ).toString()
    }

    /**
     * در نخستین اتصال حساب کاربری، داده‌های آفلاین ارزشمند موجود در Room را با شناسه‌های قطعی (Deterministic UUID)
     * به صف Outbox اضافه می‌کند تا هیچ‌یک از مرورها، پیشرفت‌ها، دستاوردها یا تنظیمات پیشین کاربر از دست نروند (AUD-23).
     */
    suspend fun seedInitialOfflineSnapshotIntoOutbox(
        userId: String = "default",
        useFreshOperationIds: Boolean = false
    ) {
        val now = System.currentTimeMillis()
        val batch = mutableListOf<SyncOutboxEntity>()
        fun opIdFor(entityType: String, entityId: String): String =
            if (useFreshOperationIds) UUID.randomUUID().toString()
            else deterministicSnapshotOpId(userId, entityType, entityId)

        val scopedUserId = userId.trim()
        // ۰. دسته‌بندی‌های شخصی (غیر پیش‌فرض)
        val customCategories = conceptDao.getAllCategories().filter { !it.isDefault }
        for (cat in customCategories) {
            batch.add(
                SyncOutboxEntity(
                    userId = scopedUserId,
                    operationId = opIdFor(SyncPayloadBuilder.ENTITY_PERSONAL_CATEGORY, cat.id),
                    entityType = SyncPayloadBuilder.ENTITY_PERSONAL_CATEGORY,
                    entityId = cat.id,
                    operation = "upsert",
                    payloadJson = SimpleJson.stringify(
                        SyncPayloadBuilder.personalCategoryPayload(cat.id, cat.name, cat.sortOrder)
                    ),
                    createdAt = now
                )
            )
        }

        // ۱. تنظیمات غیرمختص دستگاه
        val allSettings = settingsDao.getAllSettings()
        for (s in allSettings) {
            if (!SyncPayloadBuilder.isSyncableSettingKey(s.key)) continue
            batch.add(
                SyncOutboxEntity(
                    userId = scopedUserId,
                    operationId = opIdFor(SyncPayloadBuilder.ENTITY_USER_SETTING, s.key),
                    entityType = SyncPayloadBuilder.ENTITY_USER_SETTING,
                    entityId = s.key,
                    operation = "upsert",
                    payloadJson = SimpleJson.stringify(SyncPayloadBuilder.settingPayload(s.key, s.value)),
                    createdAt = now
                )
            )
        }

        // ۲. خلاصه نشست‌های مرور (آیتم‌های موقت صف جلسه همگام‌سازی نمی‌شوند؛ review_history تاریخچه کامل پاسخ‌ها را نگه می‌دارد)
        val sessions = reviewSessionDao.getAllSessions()
        for (sess in sessions) {
            batch.add(
                SyncOutboxEntity(
                    userId = scopedUserId,
                    operationId = opIdFor(SyncPayloadBuilder.ENTITY_REVIEW_SESSION, sess.id),
                    entityType = SyncPayloadBuilder.ENTITY_REVIEW_SESSION,
                    entityId = sess.id,
                    operation = "upsert",
                    payloadJson = SimpleJson.stringify(SyncPayloadBuilder.reviewSessionPayload(sess)),
                    createdAt = now
                )
            )
        }

        // ۳. تاریخچه کامل مرورها (Append-Only)
        val history = reviewSessionDao.getAllHistory()
        for (h in history) {
            batch.add(
                SyncOutboxEntity(
                    userId = scopedUserId,
                    operationId = deterministicSnapshotOpId(userId, SyncPayloadBuilder.ENTITY_REVIEW_HISTORY, h.id),
                    entityType = SyncPayloadBuilder.ENTITY_REVIEW_HISTORY,
                    entityId = h.id,
                    operation = "append",
                    payloadJson = SimpleJson.stringify(SyncPayloadBuilder.reviewHistoryPayload(h)),
                    createdAt = now
                )
            )
        }

        // ۴. وضعیت‌های یادگیری که کاربر واقعاً آن‌ها را تمرین کرده است (جلوگیری از آپلود ۲۶هزار رکورد دست‌نخورده)
        val practicedLearning = learningDao.getAllLearningStates().filter { ls ->
            SyncPayloadBuilder.isPracticedLearningState(ls)
        }
        val practicedKeys = practicedLearning.map { it.conceptId to it.direction }.toHashSet()
        for (ls in practicedLearning) {
            batch.add(
                SyncOutboxEntity(
                    userId = scopedUserId,
                    operationId = opIdFor(SyncPayloadBuilder.ENTITY_LEARNING_STATE, ls.id),
                    entityType = SyncPayloadBuilder.ENTITY_LEARNING_STATE,
                    entityId = ls.id,
                    operation = "upsert",
                    payloadJson = SimpleJson.stringify(SyncPayloadBuilder.learningStatePayload(ls)),
                    createdAt = now
                )
            )
        }

        // ۵. وضعیت‌های سختی که کاربر واقعاً روی آن‌ها تمرین انجام داده است
        val modifiedDifficulties = learningDao.getAllDifficultyStates().filter { ds ->
            SyncPayloadBuilder.isPracticedDifficultyState(ds, practicedKeys)
        }
        for (ds in modifiedDifficulties) {
            batch.add(
                SyncOutboxEntity(
                    userId = scopedUserId,
                    operationId = opIdFor(SyncPayloadBuilder.ENTITY_DIFFICULTY_STATE, ds.id),
                    entityType = SyncPayloadBuilder.ENTITY_DIFFICULTY_STATE,
                    entityId = ds.id,
                    operation = "upsert",
                    payloadJson = SimpleJson.stringify(SyncPayloadBuilder.difficultyStatePayload(ds, now)),
                    createdAt = now
                )
            )
        }

        // ۶. دستاوردهای دارای پیشرفت یا بازشده
        val achievements = achievementDao.getAllAchievements().filter { a ->
            a.progress > 0 || a.unlockedAt != null
        }
        for (ach in achievements) {
            batch.add(
                SyncOutboxEntity(
                    userId = scopedUserId,
                    operationId = opIdFor(SyncPayloadBuilder.ENTITY_ACHIEVEMENT, ach.id),
                    entityType = SyncPayloadBuilder.ENTITY_ACHIEVEMENT,
                    entityId = ach.id,
                    operation = "upsert",
                    payloadJson = SimpleJson.stringify(SyncPayloadBuilder.achievementPayload(ach)),
                    createdAt = now
                )
            )
        }

        // ۷. مخزن کلمات اولویت‌دار (فوکوس)
        val focusList = focusConceptDao.getAllFocusConcepts().filter { it.isFocused }
        for (fc in focusList) {
            batch.add(
                SyncOutboxEntity(
                    userId = scopedUserId,
                    operationId = opIdFor(SyncPayloadBuilder.ENTITY_FOCUS_CONCEPT, fc.conceptId),
                    entityType = SyncPayloadBuilder.ENTITY_FOCUS_CONCEPT,
                    entityId = fc.conceptId,
                    operation = "upsert",
                    payloadJson = SimpleJson.stringify(SyncPayloadBuilder.focusConceptPayload(fc)),
                    createdAt = now
                )
            )
        }

        // ۸. روابط شخصی ساخته‌شده توسط کاربر
        val userRelations = conceptRelationDao.getUserRelations()
        for (rel in userRelations) {
            batch.add(
                SyncOutboxEntity(
                    userId = scopedUserId,
                    operationId = opIdFor(SyncPayloadBuilder.ENTITY_PERSONAL_RELATION, rel.id),
                    entityType = SyncPayloadBuilder.ENTITY_PERSONAL_RELATION,
                    entityId = rel.id,
                    operation = "upsert",
                    payloadJson = SimpleJson.stringify(SyncPayloadBuilder.personalRelationPayload(rel)),
                    createdAt = now
                )
            )
        }

        if (batch.isNotEmpty()) {
            batch.chunked(300).forEach { chunk ->
                syncDao.insertOutboxItems(chunk)
            }
            cleanUpOutboxQueue(scopedUserId)
        }
    }

    suspend fun cleanUpOutboxQueue(scopedUserId: String) {
        try {
            recoverHistoryAndSessionsFromOutbox(scopedUserId)
            syncDao.pruneUntouchedSeedRows(scopedUserId)
            syncDao.deduplicateOutbox(scopedUserId)
            backfillMissingHistoryFromPracticedLearningStates(scopedUserId)
        } catch (_: Exception) {
        }
    }

    /**
     * استخراج و بازگردانی ایمن تمام رکوردهای `review_session`، `review_session_item` و `review_history`
     * موجود در `sync_outbox` به جداول Room (بدون فعال کردن `ON DELETE CASCADE`) تا رگبار متوالی و آمار روزهای اخیر
     * که در همگام‌سازی ناقص قبلی پاک شده بودند، به‌طور کامل بازیابی شوند.
     */
    private suspend fun recoverHistoryAndSessionsFromOutbox(userId: String) {
        val pendingReviewRows = syncDao.getPendingReviewEntities(userId)
        if (pendingReviewRows.isEmpty()) return

        database.withTransaction {
            // ۱. ابتدا تمام نشست‌های موجود در صف را با Upsert ایمن (بدون DELETE/CASCADE) بازگردانی کن
            for (row in pendingReviewRows) {
                if (row.entityType != SyncPayloadBuilder.ENTITY_REVIEW_SESSION) continue
                val payload = try {
                    SimpleJson.parseObject(row.payloadJson)
                } catch (_: Exception) {
                    null
                } ?: continue
                val id = payload.str("id")?.takeIf { it.isNotBlank() } ?: row.entityId
                if (id.isBlank()) continue
                val sessionEntity = ReviewSessionEntity(
                    id = id,
                    startedAt = payload.longVal("startedAt", row.createdAt),
                    endedAt = payload.longOrNull("endedAt"),
                    reviewType = parseEnum(payload.str("reviewType"), ReviewType.DAILY),
                    mode = parseEnum(payload.str("mode"), ReviewMode.FLASHCARD),
                    direction = parseEnum(payload.str("direction"), CardDirection.NORMAL),
                    quizLevel = payload.str("quizLevel")?.let { QuizLevel.fromString(it) },
                    status = parseEnum(payload.str("status"), SessionStatus.COMPLETED),
                    currentPosition = payload.intVal("currentPosition", 0),
                    totalItems = payload.intVal("totalItems", 0)
                )
                reviewSessionDao.upsertSessionSafe(sessionEntity)
            }

            // ۲. بازگردانی تمام رکوردهای تاریخچه مرور (همراه با ساخت خودکار نشست والد در صورت عدم وجود)
            for (row in pendingReviewRows) {
                if (row.entityType != SyncPayloadBuilder.ENTITY_REVIEW_HISTORY) continue
                val payload = try {
                    SimpleJson.parseObject(row.payloadJson)
                } catch (_: Exception) {
                    null
                } ?: continue
                val id = payload.str("id")?.takeIf { it.isNotBlank() } ?: row.entityId
                val attemptId = payload.str("reviewAttemptId")?.takeIf { it.isNotBlank() } ?: id
                if (id.isBlank()) continue
                if (reviewSessionDao.getHistoryById(id) != null || reviewSessionDao.getHistoryByAttemptId(attemptId) != null) {
                    continue
                }
                val sessionId = payload.str("sessionId")?.trim().orEmpty()
                val conceptId = payload.str("conceptId")?.trim().orEmpty()
                if (sessionId.isEmpty() || conceptId.isEmpty()) continue
                if (conceptDao.getConceptById(conceptId) == null) continue

                val dir = parseEnum(payload.str("direction"), CardDirection.NORMAL)
                val revAt = payload.longVal("reviewedAt", row.createdAt)
                val revDay = payload.str("reviewedDay")?.takeIf { it.isNotBlank() }
                    ?: ClockAndDayMath.todayDayString()
                val revType = parseEnum(payload.str("reviewType"), ReviewType.DAILY)
                val revMode = parseEnum(payload.str("mode"), ReviewMode.FLASHCARD)
                val qLevel = payload.str("quizLevel")?.let { QuizLevel.fromString(it) }

                if (reviewSessionDao.getSessionById(sessionId) == null) {
                    val autoSession = ReviewSessionEntity(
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
                    reviewSessionDao.upsertSessionSafe(autoSession)
                }

                val historyEntity = ReviewHistoryEntity(
                    id = id,
                    sessionId = sessionId,
                    reviewAttemptId = attemptId,
                    conceptId = conceptId,
                    direction = dir,
                    reviewedAt = revAt,
                    reviewedDay = revDay,
                    isCorrect = payload.boolVal("isCorrect", true),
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
                reviewSessionDao.insertHistoryItem(historyEntity)
            }

            // ۳. بازگردانی آیتم‌های نشست‌ها
            for (row in pendingReviewRows) {
                if (row.entityType != SyncPayloadBuilder.ENTITY_REVIEW_SESSION_ITEM) continue
                val payload = try {
                    SimpleJson.parseObject(row.payloadJson)
                } catch (_: Exception) {
                    null
                } ?: continue
                val sessionId = payload.str("sessionId")?.trim().orEmpty()
                val conceptId = payload.str("conceptId")?.trim().orEmpty()
                if (sessionId.isEmpty() || conceptId.isEmpty()) continue
                if (reviewSessionDao.getSessionById(sessionId) == null) continue
                if (conceptDao.getConceptById(conceptId) == null) continue
                val itemEntity = ReviewSessionItemEntity(
                    id = payload.str("id")?.takeIf { it.isNotBlank() } ?: row.entityId,
                    sessionId = sessionId,
                    position = payload.intVal("position", 0),
                    conceptId = conceptId,
                    direction = parseEnum(payload.str("direction"), CardDirection.NORMAL),
                    state = parseEnum(payload.str("state"), SessionItemState.ANSWERED)
                )
                reviewSessionDao.insertSessionItems(listOf(itemEntity))
            }
        }
    }

    /**
     * لایه حفاظتی سوم: اگر برای هر واژه تمرین‌شده در `learning_states` (دارای `lastReviewedDay != null`)،
     * رکورد متناظری در جدول `review_history` برای همان `(conceptId, direction, lastReviewedDay)` وجود نداشته باشد
     * (مثلاً اگر بخشی از تاریخچه پیش از اسنپ‌شات دوم از صف حذف شده باشد)، رکورد تاریخچه و نشست متناظر را بازسازی
     * و به صف همگام‌سازی اضافه می‌کند تا هیچ روز مروری از رگبار یا نمودار کاربر کم نشود.
     */
    private suspend fun backfillMissingHistoryFromPracticedLearningStates(userId: String) {
        val practicedStates = learningDao.getAllLearningStates().filter { !it.lastReviewedDay.isNullOrBlank() }
        if (practicedStates.isEmpty()) return

        val existingHistory = reviewSessionDao.getAllHistory()
        val coveredKeys = existingHistory
            .map { Triple(it.conceptId, it.direction, it.reviewedDay) }
            .toHashSet()

        val missingStates = practicedStates.filter { ls ->
            Triple(ls.conceptId, ls.direction, ls.lastReviewedDay!!) !in coveredKeys
        }
        if (missingStates.isEmpty()) return

        val now = System.currentTimeMillis()
        val sessionsByDayDir = mutableMapOf<Pair<String, CardDirection>, ReviewSessionEntity>()
        val historyToInsert = mutableListOf<ReviewHistoryEntity>()
        val outboxToInsert = mutableListOf<SyncOutboxEntity>()

        for (ls in missingStates) {
            val day = ls.lastReviewedDay ?: continue
            val sessionKey = day to ls.direction
            val revAt = ls.updatedAt.takeIf { it > 0L } ?: now
            val session = sessionsByDayDir.getOrPut(sessionKey) {
                val deterministicSessionId = UUID.nameUUIDFromBytes(
                    "yadin:recovered_session:$day:${ls.direction.name}".toByteArray(Charsets.UTF_8)
                ).toString()
                ReviewSessionEntity(
                    id = deterministicSessionId,
                    startedAt = revAt,
                    endedAt = revAt,
                    reviewType = ReviewType.DAILY,
                    mode = ReviewMode.FLASHCARD,
                    direction = ls.direction,
                    quizLevel = null,
                    status = SessionStatus.COMPLETED,
                    currentPosition = 1,
                    totalItems = 1
                )
            }

            val deterministicHistoryId = UUID.nameUUIDFromBytes(
                "yadin:recovered_history:${ls.conceptId}:${ls.direction.name}:$day".toByteArray(Charsets.UTF_8)
            ).toString()
            val hist = ReviewHistoryEntity(
                id = deterministicHistoryId,
                sessionId = session.id,
                reviewAttemptId = deterministicHistoryId,
                conceptId = ls.conceptId,
                direction = ls.direction,
                reviewedAt = revAt,
                reviewedDay = day,
                isCorrect = ls.stage != Stage.DAILY || ls.sm2Repetitions > 0 || ls.fsrsReps > 0,
                reviewType = ReviewType.DAILY,
                mode = ReviewMode.FLASHCARD,
                stageBefore = Stage.DAILY
            )
            historyToInsert.add(hist)
        }

        if (historyToInsert.isNotEmpty()) {
            val sessionsList = sessionsByDayDir.values.toList()
            database.withTransaction {
                reviewSessionDao.upsertSessionsSafe(sessionsList)
                historyToInsert.chunked(500).forEach { chunk ->
                    reviewSessionDao.insertHistoryItems(chunk)
                }
            }
            val scopedUserId = userId.trim()
            for (sess in sessionsList) {
                outboxToInsert.add(
                    SyncOutboxEntity(
                        userId = scopedUserId,
                        operationId = UUID.randomUUID().toString(),
                        entityType = SyncPayloadBuilder.ENTITY_REVIEW_SESSION,
                        entityId = sess.id,
                        operation = "upsert",
                        payloadJson = SimpleJson.stringify(SyncPayloadBuilder.reviewSessionPayload(sess)),
                        createdAt = now
                    )
                )
            }
            for (h in historyToInsert) {
                outboxToInsert.add(
                    SyncOutboxEntity(
                        userId = scopedUserId,
                        operationId = UUID.randomUUID().toString(),
                        entityType = SyncPayloadBuilder.ENTITY_REVIEW_HISTORY,
                        entityId = h.id,
                        operation = "append",
                        payloadJson = SimpleJson.stringify(SyncPayloadBuilder.reviewHistoryPayload(h)),
                        createdAt = now
                    )
                )
            }
            outboxToInsert.chunked(300).forEach { chunk ->
                syncDao.insertOutboxItems(chunk)
            }
            syncDao.deduplicateOutbox(scopedUserId)
        }
    }
}
