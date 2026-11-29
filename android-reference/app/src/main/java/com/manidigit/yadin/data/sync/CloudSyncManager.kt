package com.manidigit.yadin.data.sync

import androidx.room.withTransaction
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.AchievementEntity
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.data.local.entity.SyncMetadataEntity
import com.manidigit.yadin.data.local.entity.SyncOutboxEntity
import com.manidigit.yadin.data.remote.CloudApiClient
import com.manidigit.yadin.data.remote.CloudAuthStore
import com.manidigit.yadin.data.remote.CloudJsonCodec
import com.manidigit.yadin.data.remote.ServerConceptDto
import com.manidigit.yadin.data.remote.SimpleJson
import com.manidigit.yadin.data.remote.SimpleJson.boolVal
import com.manidigit.yadin.data.remote.SimpleJson.doubleVal
import com.manidigit.yadin.data.remote.SimpleJson.intOrNull
import com.manidigit.yadin.data.remote.SimpleJson.intVal
import com.manidigit.yadin.data.remote.SimpleJson.longOrNull
import com.manidigit.yadin.data.remote.SimpleJson.longVal
import com.manidigit.yadin.data.remote.SimpleJson.str
import com.manidigit.yadin.data.remote.SyncPullChange
import com.manidigit.yadin.data.remote.SyncPushOperationPayload
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SessionItemState
import com.manidigit.yadin.domain.model.SessionStatus
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.util.UUID

data class CloudSyncSummary(
    val pushedCount: Int,
    val pulledCount: Int,
    val syncedAtIso: String
)

/**
 * موتور همگام‌سازی دوطرفه (Offline-First Two-Way Cloud Sync) بین Room محلی و سرور یادین.
 *
 * اصول کلیدی:
 * - تمام عملیات خواندن و نوشتن در Room محلی بدون نیاز به اینترنت انجام می‌شود.
 * - هنگام آنلاین بودن و ورود کاربر، ابتدا تغییرات صف `sync_outbox` به سرور ارسال (`POST /sync/push`)
 *   و سپس تغییرات سرور با `GET /sync/pull` دریافت و به‌صورت اتمیک بدون ایجاد حلقه بازخورد در Room اعمال می‌شود.
 * - در نخستین اتصال هر حساب کاربری روی یک دستگاه، تمام پیشرفت آفلاین قبلی کاربر (تنظیمات، تاریخچه مرور،
 *   مراحل لایتنر/SM-2/FSRS، سختی‌ها و دستاوردها) به‌صورت ایمن به صف ارسال اضافه و با سرور ادغام می‌شود.
 */
class CloudSyncManager(
    private val database: YadinDatabase,
    private val authStore: CloudAuthStore,
    private val apiClient: CloudApiClient
) {

    companion object {
        private const val PUSH_BATCH_SIZE = 150
        private const val PULL_PAGE_LIMIT = 200
        private const val MAX_PULL_PAGES = 100
        private const val MAX_PUSH_LOOPS = 250
        private const val MAX_RETRY_PER_ITEM = 4

        const val META_LAST_SYNCED_AT = "cloud_last_synced_at"
        private const val META_CURSOR_PREFIX = "cloud_sync_cursor_"
        private const val META_BOOTSTRAPPED_PREFIX = "cloud_bootstrapped_"
        private const val META_SNAPSHOT_SEEDED_PREFIX = "cloud_snapshot_seeded_"

        private val PERMANENT_REJECT_CODES = setOf(
            "FORBIDDEN_ENTITY",
            "FORBIDDEN_ENTITY_TYPE",
            "DEVICE_ONLY_SETTING",
            "APPEND_ONLY_ENTITY",
            "VALIDATION_ERROR",
            "UNSUPPORTED_ENTITY_TYPE",
            "CONCEPT_NOT_ACCESSIBLE"
        )
    }

    private val syncMutex = Mutex()
    private val syncDao = database.syncDao()
    private val conceptDao = database.conceptDao()
    private val learningDao = database.learningDao()
    private val reviewSessionDao = database.reviewSessionDao()
    private val settingsDao = database.settingsDao()
    private val achievementDao = database.achievementDao()

    val pendingOutboxCountFlow: Flow<Int> = syncDao.getPendingCountFlow()
    val lastSyncedAtFlow: Flow<String?> = syncDao.getMetaFlow(META_LAST_SYNCED_AT)

    /**
     * همگام‌سازی کامل دوطرفه برای حساب کاربری فعال (تک‌مسیره با Mutex).
     */
    suspend fun syncNow(): Result<CloudSyncSummary> = withContext(Dispatchers.IO) {
        val session = authStore.currentSession
            ?: return@withContext Result.success(CloudSyncSummary(0, 0, ""))

        syncMutex.withLock {
            try {
                val userId = session.user.id
                val cursorKey = "$META_CURSOR_PREFIX$userId"
                val bootstrapKey = "$META_BOOTSTRAPPED_PREFIX$userId"
                val snapshotSeededKey = "$META_SNAPSHOT_SEEDED_PREFIX$userId"

                var totalPushed = 0
                var totalPulled = 0
                var latestServerTime = ""

                val isFirstSyncForAccount = syncDao.getMeta(bootstrapKey) != "1"
                val isSnapshotAlreadySeeded = syncDao.getMeta(snapshotSeededKey) == "1"
                if (isFirstSyncForAccount && !isSnapshotAlreadySeeded) {
                    // ۱. فقط یک‌بار در اولین ورود این حساب، داده‌های آفلاین واقعاً تمرین‌شده کاربر را به صف اضافه کن
                    seedInitialOfflineSnapshotIntoOutbox()
                    syncDao.setMeta(SyncMetadataEntity(snapshotSeededKey, "1"))
                }
                // پاک‌سازی فوری هرگونه رکورد تمرین‌نشده بذر اولیه یا آیتم تکراری از صف ارسال
                cleanUpOutboxQueue()

                // ۲. ارسال دسته‌ای صف Outbox به سرور (با حفظ ترتیب ارجاعی)
                val pushRes = drainOutboxToServer()
                totalPushed += pushRes.pushedCount
                if (pushRes.serverTime.isNotBlank()) {
                    latestServerTime = pushRes.serverTime
                }

                // ۳. اگر این حساب برای اولین بار روی این دستگاه همگام می‌شود، تنظیمات و واژگان شخصی سرور را دریافت کن
                var cursor = syncDao.getMeta(cursorKey)?.toLongOrNull() ?: 0L
                if (isFirstSyncForAccount) {
                    totalPulled += pullInitialSettingsFromServer()
                    totalPulled += pullInitialPersonalVocabularyFromServer()
                    syncDao.setMeta(SyncMetadataEntity(bootstrapKey, "1"))
                }

                // ۴. دریافت تغییرات افزایشی از /sync/pull
                val pullRes = pullIncrementalChangesFromServer(cursorKey, cursor)
                totalPulled += pullRes.pulledCount
                if (pullRes.serverTime.isNotBlank()) {
                    latestServerTime = pullRes.serverTime
                }

                val syncedTimestamp = latestServerTime.ifBlank { ClockAndDayMath.todayDayString() }
                syncDao.setMeta(SyncMetadataEntity(META_LAST_SYNCED_AT, syncedTimestamp))

                Result.success(
                    CloudSyncSummary(
                        pushedCount = totalPushed,
                        pulledCount = totalPulled,
                        syncedAtIso = syncedTimestamp
                    )
                )
            } catch (e: Exception) {
                Result.failure(e)
            }
        }
    }

    /**
     * در نخستین اتصال حساب کاربری، داده‌های آفلاین ارزشمند موجود در Room را به صف Outbox اضافه می‌کند
     * تا هیچ‌یک از مرورها، پیشرفت‌ها، دستاوردها یا تنظیمات پیشین کاربر از دست نروند.
     */
    private suspend fun seedInitialOfflineSnapshotIntoOutbox() {
        val now = System.currentTimeMillis()
        val batch = mutableListOf<SyncOutboxEntity>()

        // ۱. تنظیمات غیرمختص دستگاه
        val allSettings = settingsDao.getAllSettings()
        for (s in allSettings) {
            if (!SyncPayloadBuilder.isSyncableSettingKey(s.key)) continue
            batch.add(
                SyncOutboxEntity(
                    operationId = UUID.randomUUID().toString(),
                    entityType = SyncPayloadBuilder.ENTITY_USER_SETTING,
                    entityId = s.key,
                    operation = "upsert",
                    payloadJson = SimpleJson.stringify(SyncPayloadBuilder.settingPayload(s.key, s.value)),
                    createdAt = now
                )
            )
        }

        // ۲. نشست‌های مرور و آیتم‌های آن‌ها
        val sessions = reviewSessionDao.getAllSessions()
        for (sess in sessions) {
            batch.add(
                SyncOutboxEntity(
                    operationId = UUID.randomUUID().toString(),
                    entityType = SyncPayloadBuilder.ENTITY_REVIEW_SESSION,
                    entityId = sess.id,
                    operation = "upsert",
                    payloadJson = SimpleJson.stringify(SyncPayloadBuilder.reviewSessionPayload(sess)),
                    createdAt = now
                )
            )
        }

        val sessionItems = reviewSessionDao.getAllSessionItems()
        for (item in sessionItems) {
            batch.add(
                SyncOutboxEntity(
                    operationId = UUID.randomUUID().toString(),
                    entityType = SyncPayloadBuilder.ENTITY_REVIEW_SESSION_ITEM,
                    entityId = item.id,
                    operation = "upsert",
                    payloadJson = SimpleJson.stringify(SyncPayloadBuilder.reviewSessionItemPayload(item)),
                    createdAt = now
                )
            )
        }

        // ۳. تاریخچه کامل مرورها (Append-Only)
        val history = reviewSessionDao.getAllHistory()
        for (h in history) {
            batch.add(
                SyncOutboxEntity(
                    operationId = UUID.randomUUID().toString(),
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
                    operationId = UUID.randomUUID().toString(),
                    entityType = SyncPayloadBuilder.ENTITY_LEARNING_STATE,
                    entityId = ls.id,
                    operation = "upsert",
                    payloadJson = SimpleJson.stringify(SyncPayloadBuilder.learningStatePayload(ls)),
                    createdAt = now
                )
            )
        }

        // ۵. وضعیت‌های سختی که کاربر واقعاً روی آن‌ها تمرین انجام داده است
        // (توجه: بذر اولیه دارای کلمات پیش‌فرض MEDIUM/HARD/VERY_HARD است که تا زمان تمرین شدن نباید در صف قرار گیرند)
        val modifiedDifficulties = learningDao.getAllDifficultyStates().filter { ds ->
            SyncPayloadBuilder.isPracticedDifficultyState(ds, practicedKeys)
        }
        for (ds in modifiedDifficulties) {
            batch.add(
                SyncOutboxEntity(
                    operationId = UUID.randomUUID().toString(),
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
                    operationId = UUID.randomUUID().toString(),
                    entityType = SyncPayloadBuilder.ENTITY_ACHIEVEMENT,
                    entityId = ach.id,
                    operation = "upsert",
                    payloadJson = SimpleJson.stringify(SyncPayloadBuilder.achievementPayload(ach)),
                    createdAt = now
                )
            )
        }

        if (batch.isNotEmpty()) {
            batch.chunked(300).forEach { chunk ->
                syncDao.insertOutboxItems(chunk)
            }
            cleanUpOutboxQueue()
        }
    }

    /**
     * پاک‌سازی فوری رکوردهای تمرین‌نشده بذر اولیه و حذف رکوردهای تکراری از صف Outbox.
     */
    suspend fun cleanUpOutboxQueue() = withContext(Dispatchers.IO) {
        try {
            syncDao.pruneUntouchedSeedRows()
            syncDao.deduplicateOutbox()
        } catch (_: Exception) {
        }
    }

    private data class PushOutcome(val pushedCount: Int, val serverTime: String)

    private suspend fun drainOutboxToServer(): PushOutcome {
        var pushed = 0
        var lastServerTime = ""

        for (loop in 0 until MAX_PUSH_LOOPS) {
            val rawPending = syncDao.getPendingBatch(PUSH_BATCH_SIZE)
            if (rawPending.isEmpty()) break

            // مرتب‌سازی هوشمند برای اطمینان از ارسال نشست/مفهوم پیش از تاریخچه و وضعیت یادگیری
            val pending = rawPending.sortedWith(
                compareBy<SyncOutboxEntity> { SyncPayloadBuilder.entityPushPriority(it.entityType) }
                    .thenBy { it.id }
            )

            val payloadList = ArrayList<SyncPushOperationPayload>(pending.size)
            val validRowMapping = ArrayList<SyncOutboxEntity>(pending.size)
            val corruptIds = mutableListOf<Long>()

            for (row in pending) {
                val parsedMap = try {
                    SimpleJson.parseObject(row.payloadJson)
                } catch (_: Exception) {
                    null
                }
                if (parsedMap == null) {
                    corruptIds.add(row.id)
                    continue
                }
                validRowMapping.add(row)
                payloadList.add(
                    SyncPushOperationPayload(
                        operationId = row.operationId,
                        entityType = row.entityType,
                        entityId = row.entityId,
                        operation = row.operation,
                        baseVersion = null,
                        payload = parsedMap
                    )
                )
            }

            if (corruptIds.isNotEmpty()) {
                syncDao.deleteByIds(corruptIds)
            }
            if (payloadList.isEmpty()) continue

            val response = apiClient.pushSyncBatch(payloadList)
            if (response.serverTime.isNotBlank()) {
                lastServerTime = response.serverTime
            }

            val idsToDelete = mutableListOf<Long>()
            val conflictChangesToApply = mutableListOf<SyncPullChange>()

            for (res in response.results) {
                val row = validRowMapping.getOrNull(res.index) ?: continue
                when (res.status.lowercase()) {
                    "applied", "duplicate" -> {
                        idsToDelete.add(row.id)
                        if (res.status.equals("applied", ignoreCase = true)) {
                            pushed++
                        }
                    }
                    "conflict" -> {
                        // در تعارض نسخه، رکورد سرور را به‌صورت محلی اعمال می‌کنیم و آیتم صف را می‌بندیم
                        if (res.serverRecord != null) {
                            conflictChangesToApply.add(
                                SyncPullChange(
                                    seq = 0L,
                                    entityType = res.entityType ?: row.entityType,
                                    entityId = res.entityId ?: row.entityId,
                                    operation = "upsert",
                                    version = res.version ?: 1,
                                    payload = res.serverRecord,
                                    createdAt = response.serverTime
                                )
                            )
                        }
                        idsToDelete.add(row.id)
                    }
                    else -> {
                        val code = res.code.orEmpty()
                        if (code in PERMANENT_REJECT_CODES || row.retryCount >= MAX_RETRY_PER_ITEM) {
                            idsToDelete.add(row.id)
                        } else {
                            syncDao.markRetry(row.id, res.message ?: code.ifBlank { "rejected" })
                        }
                    }
                }
            }

            if (conflictChangesToApply.isNotEmpty()) {
                applyServerChangesTransactionally(conflictChangesToApply)
            }
            if (idsToDelete.isNotEmpty()) {
                syncDao.deleteByIds(idsToDelete)
            }

            // اگر هیچ آیتمی در این چرخه پاک نشد، برای جلوگیری از حلقه بی‌نهایت متوقف شو
            if (idsToDelete.isEmpty() && corruptIds.isEmpty()) {
                break
            }
        }

        return PushOutcome(pushed, lastServerTime)
    }

    private suspend fun pullInitialSettingsFromServer(): Int {
        val remoteSettings = apiClient.fetchSettings()
        if (remoteSettings.isEmpty()) return 0
        var applied = 0
        database.withTransaction {
            for (entry in remoteSettings) {
                if (!SyncPayloadBuilder.isSyncableSettingKey(entry.key)) continue
                val strVal = SyncPayloadBuilder.settingValueToRoomString(entry.value) ?: continue
                settingsDao.setSetting(SettingEntity(entry.key, strVal))
                applied++
            }
        }
        return applied
    }

    private suspend fun pullInitialPersonalVocabularyFromServer(): Int {
        var cursor: String? = null
        var applied = 0
        for (pageIdx in 0 until 25) {
            val page = apiClient.fetchPersonalVocabulary(cursor = cursor, limit = PULL_PAGE_LIMIT)
            if (page.items.isNotEmpty()) {
                database.withTransaction {
                    for (concept in page.items) {
                        upsertServerConceptInTransaction(concept)
                        applied++
                    }
                }
            }
            if (!page.hasMore || page.nextCursor.isNullOrBlank()) break
            cursor = page.nextCursor
        }
        return applied
    }

    private data class PullOutcome(val pulledCount: Int, val serverTime: String)

    private suspend fun pullIncrementalChangesFromServer(cursorKey: String, initialCursor: Long): PullOutcome {
        var cursor = initialCursor
        var totalApplied = 0
        var lastServerTime = ""

        for (page in 0 until MAX_PULL_PAGES) {
            val resp = apiClient.pullSyncChanges(cursor = cursor, limit = PULL_PAGE_LIMIT)
            if (resp.serverTime.isNotBlank()) {
                lastServerTime = resp.serverTime
            }
            if (resp.changes.isNotEmpty()) {
                totalApplied += applyServerChangesTransactionally(resp.changes)
            }
            if (resp.nextCursor > cursor) {
                cursor = resp.nextCursor
                syncDao.setMeta(SyncMetadataEntity(cursorKey, cursor.toString()))
            }
            if (!resp.hasMore || resp.changes.isEmpty()) {
                break
            }
        }

        return PullOutcome(totalApplied, lastServerTime)
    }

    private suspend fun applyServerChangesTransactionally(changes: List<SyncPullChange>): Int {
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

            SyncPayloadBuilder.ENTITY_PERSONAL_CONCEPT -> {
                if (change.operation == "delete" || payload.boolVal("deleted", false)) {
                    conceptDao.softDeleteConcept(change.entityId)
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
                val entity = LearningStateEntity(
                    id = existing?.id ?: payload.str("id")?.takeIf { it.isNotBlank() } ?: change.entityId,
                    conceptId = conceptId,
                    direction = dir,
                    stage = stage,
                    nextReviewDay = payload.str("nextReviewDay")?.takeIf { it.isNotBlank() },
                    lastReviewedDay = payload.str("lastReviewedDay")?.takeIf { it.isNotBlank() },
                    createdAt = existing?.createdAt ?: payload.longVal("clientCreatedAt", now).let { if (it > 0) it else now },
                    updatedAt = payload.longVal("clientUpdatedAt", now).let { if (it > 0) it else now },
                    sm2Repetitions = payload.intVal("sm2Repetitions", 0),
                    sm2EasinessFactor = payload.doubleVal("sm2EasinessFactor", 2.5),
                    sm2IntervalDays = payload.intVal("sm2IntervalDays", 0),
                    fsrsStability = payload.doubleVal("fsrsStability", 0.0),
                    fsrsDifficulty = payload.doubleVal("fsrsDifficulty", 5.0),
                    fsrsReps = payload.intVal("fsrsReps", 0),
                    fsrsLapses = payload.intVal("fsrsLapses", 0),
                    fsrsState = payload.intVal("fsrsState", 0)
                )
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
                val reachedVh = (existing?.hasReachedVeryHard == true) ||
                    payload.boolVal("hasReachedVeryHard", false) ||
                    diff == VocabularyDifficulty.VERY_HARD
                val entity = DifficultyStateEntity(
                    id = existing?.id ?: payload.str("id")?.takeIf { it.isNotBlank() } ?: change.entityId,
                    conceptId = conceptId,
                    direction = dir,
                    current = diff,
                    consecutiveCorrect = payload.intVal("consecutiveCorrect", 0),
                    consecutiveWrong = payload.intVal("consecutiveWrong", 0),
                    hasReachedVeryHard = reachedVh
                )
                learningDao.insertDifficultyState(entity)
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
                reviewSessionDao.insertSession(entity)
                true
            }

            SyncPayloadBuilder.ENTITY_REVIEW_SESSION_ITEM -> {
                val sessionId = payload.str("sessionId")?.trim().orEmpty()
                val conceptId = payload.str("conceptId")?.trim().orEmpty()
                if (sessionId.isEmpty() || conceptId.isEmpty()) return false
                if (reviewSessionDao.getSessionById(sessionId) == null) return false
                if (conceptDao.getConceptById(conceptId) == null) return false
                val entity = ReviewSessionItemEntity(
                    id = payload.str("id")?.takeIf { it.isNotBlank() } ?: change.entityId,
                    sessionId = sessionId,
                    position = payload.intVal("position", 0),
                    conceptId = conceptId,
                    direction = parseEnum(payload.str("direction"), CardDirection.NORMAL),
                    state = parseEnum(payload.str("state"), SessionItemState.ANSWERED)
                )
                reviewSessionDao.insertSessionItems(listOf(entity))
                true
            }

            SyncPayloadBuilder.ENTITY_REVIEW_HISTORY -> {
                val id = payload.str("id")?.takeIf { it.isNotBlank() } ?: change.entityId
                val attemptId = payload.str("reviewAttemptId")?.takeIf { it.isNotBlank() } ?: id
                if (reviewSessionDao.getHistoryByAttemptId(attemptId) != null) {
                    return false // Strictly deduplicated append-only
                }
                val sessionId = payload.str("sessionId")?.trim().orEmpty()
                val conceptId = payload.str("conceptId")?.trim().orEmpty()
                if (sessionId.isEmpty() || conceptId.isEmpty()) return false
                if (reviewSessionDao.getSessionById(sessionId) == null) return false
                if (conceptDao.getConceptById(conceptId) == null) return false
                val reviewedDay = payload.str("reviewedDay")?.takeIf { it.isNotBlank() }
                    ?: ClockAndDayMath.todayDayString()
                val entity = ReviewHistoryEntity(
                    id = id,
                    sessionId = sessionId,
                    reviewAttemptId = attemptId,
                    conceptId = conceptId,
                    direction = parseEnum(payload.str("direction"), CardDirection.NORMAL),
                    reviewedAt = payload.longVal("reviewedAt", System.currentTimeMillis()),
                    reviewedDay = reviewedDay,
                    isCorrect = payload.boolVal("isCorrect", false),
                    reviewType = parseEnum(payload.str("reviewType"), ReviewType.DAILY),
                    mode = parseEnum(payload.str("mode"), ReviewMode.FLASHCARD),
                    stageBefore = parseEnum(payload.str("stageBefore"), Stage.DAILY),
                    quizLevel = payload.str("quizLevel")?.let { QuizLevel.fromString(it) },
                    optionsJson = payload.str("optionsJson"),
                    selectedIndex = payload.intOrNull("selectedIndex"),
                    correctIndex = payload.intOrNull("correctIndex")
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

            else -> false
        }
    }

    /**
     * درج یا به‌روزرسانی ایمن یک مفهوم دریافتی از سرور (چه شخصی و چه سراسری) بدون هیچ آسیبی به پیشرفت کاربر.
     */
    suspend fun upsertServerConceptInTransaction(dto: ServerConceptDto) {
        val now = System.currentTimeMillis()
        val existingConcept = conceptDao.getConceptById(dto.id)
        val entryType = parseEnum(dto.entryType, EntryType.WORD)

        // فقط دسته‌بندی‌هایی که در جدول categories محلی موجودند را متصل کن (حفظ کلید خارجی)
        val existingCatIds = conceptDao.getAllCategories().map { it.id }.toSet()
        val validCategoryIds = (dto.categoryIds + listOfNotNull(dto.categoryId))
            .distinct()
            .filter { it in existingCatIds }
        val safePrimaryCategory = dto.categoryId?.takeIf { it in existingCatIds } ?: validCategoryIds.firstOrNull()

        val conceptEntity = ConceptEntity(
            id = dto.id,
            entryType = entryType,
            categoryId = safePrimaryCategory,
            active = dto.active,
            createdAt = existingConcept?.createdAt ?: dto.clientCreatedAt?.takeIf { it > 0L } ?: now,
            updatedAt = dto.clientUpdatedAt?.takeIf { it > 0L } ?: now
        )
        if (existingConcept == null) {
            conceptDao.insertConcept(conceptEntity)
        } else {
            conceptDao.updateConcept(conceptEntity)
        }

        if (dto.contents.isNotEmpty()) {
            conceptDao.deleteContentsForConcept(dto.id)
            val contentEntities = dto.contents.map { ct ->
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
            conceptDao.insertContents(contentEntities)
        }

        conceptDao.deleteConceptCategories(dto.id)
        if (validCategoryIds.isNotEmpty()) {
            conceptDao.insertConceptCategories(
                validCategoryIds.map { catId -> ConceptCategoryEntity(dto.id, catId) }
            )
        }

        // تضمین وجود رکوردهای یادگیری و سختی برای هر دو جهت بدون بازنویسی پیشرفت فعلی کاربر!
        val today = ClockAndDayMath.todayDayString()
        val defaultDiff = parseEnum(dto.defaultDifficulty, VocabularyDifficulty.EASY)
        val missingLearning = mutableListOf<LearningStateEntity>()
        val missingDifficulty = mutableListOf<DifficultyStateEntity>()
        for (dir in listOf(CardDirection.NORMAL, CardDirection.REVERSE)) {
            if (learningDao.getLearningState(dto.id, dir) == null) {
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
            if (learningDao.getDifficultyState(dto.id, dir) == null) {
                missingDifficulty.add(
                    DifficultyStateEntity(
                        id = UUID.randomUUID().toString(),
                        conceptId = dto.id,
                        direction = dir,
                        current = defaultDiff,
                        hasReachedVeryHard = defaultDiff == VocabularyDifficulty.VERY_HARD
                    )
                )
            }
        }
        if (missingLearning.isNotEmpty()) {
            learningDao.insertLearningStatesIgnore(missingLearning)
        }
        if (missingDifficulty.isNotEmpty()) {
            learningDao.insertDifficultyStatesIgnore(missingDifficulty)
        }
    }

    private inline fun <reified T : Enum<T>> parseEnum(raw: String?, fallback: T): T {
        if (raw.isNullOrBlank()) return fallback
        return enumValues<T>().firstOrNull { it.name.equals(raw.trim(), ignoreCase = true) } ?: fallback
    }
}
