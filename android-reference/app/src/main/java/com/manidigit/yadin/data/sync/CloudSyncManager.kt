package com.manidigit.yadin.data.sync

import androidx.room.withTransaction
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
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.QuizLevel
import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.isTypicallyBidirectional
import com.manidigit.yadin.domain.model.ReviewMode
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SessionItemState
import com.manidigit.yadin.domain.model.SessionStatus
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.IOException
import java.util.UUID

data class CloudSyncSummary(
    val pushedCount: Int,
    val pulledCount: Int,
    val syncedAtIso: String,
    val remainingPendingCount: Int = 0,
    val isPartial: Boolean = remainingPendingCount > 0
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
    private val apiClient: CloudApiClient,
    private val vocabularyCorrectionRepository: com.manidigit.yadin.data.repository.VocabularyCorrectionRepository? = null
) {

    companion object {
        private const val PUSH_BATCH_SIZE = 150
        private const val PULL_PAGE_LIMIT = 200
        private const val MAX_PULL_PAGES = 150
        private const val MAX_PUSH_LOOPS = 2000
        private const val MAX_RETRY_PER_ITEM = 4
        private const val MAX_DEAD_LETTER_ITEMS = 50

        const val META_LAST_SYNCED_AT = "cloud_last_synced_at"
        private const val META_OUTBOX_OWNER_USER_ID = "cloud_outbox_owner_user_id"
        private const val META_DEAD_LETTER_PREFIX = "cloud_dead_letter_ops_"
        private const val META_CURSOR_PREFIX = "cloud_sync_cursor_"
        private const val META_BOOTSTRAPPED_PREFIX = "cloud_bootstrapped_"
        private const val META_SNAPSHOT_SEEDED_PREFIX = "cloud_snapshot_v2_seeded_"

        private val PERMANENT_REJECT_CODES = setOf(
            "FORBIDDEN_ENTITY",
            "FORBIDDEN_ENTITY_TYPE",
            "DEVICE_ONLY_SETTING",
            "APPEND_ONLY_ENTITY",
            "VALIDATION_ERROR",
            "UNSUPPORTED_ENTITY_TYPE",
            "CONCEPT_NOT_ACCESSIBLE"
        )

        /**
         * در دریافت تغییرات افزایشی از سرور، تنها زمانی سطح سختی پایه کارت را به‌روزرسانی می‌کند که
         * کارت در این جهت هنوز تمرین نشده باشد و سطح جدید از سطح فعلی بالاتر باشد (هرگز نزول نمی‌دهد).
         */
        internal fun resolveCalibratedDifficultyUpdate(
            existingLearning: LearningStateEntity?,
            existingDiff: DifficultyStateEntity,
            serverDefaultDifficulty: VocabularyDifficulty
        ): DifficultyStateEntity? {
            val isPracticed = existingLearning != null && (
                existingLearning.lastReviewedDay != null ||
                    existingLearning.stage != Stage.DAILY ||
                    existingLearning.sm2Repetitions > 0 ||
                    existingLearning.fsrsReps > 0
                )
            if (isPracticed) return null
            if (
                existingDiff.consecutiveCorrect != 0 ||
                existingDiff.consecutiveWrong != 0 ||
                existingDiff.hasReachedVeryHard
            ) {
                return null
            }
            if (serverDefaultDifficulty.ordinal <= existingDiff.current.ordinal) {
                return null
            }
            return existingDiff.copy(
                current = serverDefaultDifficulty,
                hasReachedVeryHard = serverDefaultDifficulty == VocabularyDifficulty.VERY_HARD,
                updatedAt = System.currentTimeMillis()
            )
        }
    }

    private val syncMutex = Mutex()
    private val syncDao = database.syncDao()
    private val conceptDao = database.conceptDao()
    private val learningDao = database.learningDao()
    private val reviewSessionDao = database.reviewSessionDao()
    private val settingsDao = database.settingsDao()
    private val achievementDao = database.achievementDao()
    private val focusConceptDao = database.focusConceptDao()
    private val conceptRelationDao = database.conceptRelationDao()

    @OptIn(ExperimentalCoroutinesApi::class)
    val pendingOutboxCountFlow: Flow<Int> = authStore.sessionFlow.flatMapLatest { session ->
        syncDao.getPendingCountFlow(session?.user?.id.orEmpty().trim())
    }
    val lastSyncedAtFlow: Flow<String?> = syncDao.getMetaFlow(META_LAST_SYNCED_AT)

    /**
     * پاک‌سازی ایمن صف Outbox هنگام خروج از حساب کاربری (AUD-29) تا عملیات حساب قبلی
     * به حساب کاربری بعدی نشت نکند.
     */
    suspend fun onLogout() = withContext(Dispatchers.IO) {
        syncMutex.withLock {
            try {
                val activeOwner = authStore.currentSession?.user?.id?.trim().orEmpty()
                    .ifBlank { syncDao.getMeta(META_OUTBOX_OWNER_USER_ID).orEmpty().trim() }
                if (activeOwner.isNotEmpty()) {
                    syncDao.clearOutboxForUser(activeOwner)
                }
                syncDao.clearOutboxForUser("")
                syncDao.deleteMeta(META_OUTBOX_OWNER_USER_ID)
            } catch (_: Exception) {
            }
        }
    }

    private fun deterministicSnapshotOpId(userId: String, entityType: String, entityId: String): String {
        return UUID.nameUUIDFromBytes(
            "yadin:snapshot:$userId:$entityType:$entityId".toByteArray(Charsets.UTF_8)
        ).toString()
    }

    /**
     * همگام‌سازی کامل دوطرفه برای حساب کاربری فعال (تک‌مسیره با Mutex).
     *
     * @param forceFullProgressEnqueue تنها در صورتی که نیاز به بازشماری کامل اسنپ‌شات اولیه باشد
     * فعال می‌شود (در سینک عادی یا دکمه «همگام‌سازی الان» مقدار پیش‌فرض `false` است تا صف ۴۰هزارتایی بازتولید نشود - AUD-23).
     */
    suspend fun syncNow(forceFullProgressEnqueue: Boolean = false): Result<CloudSyncSummary> = withContext(Dispatchers.IO) {
        val session = authStore.currentSession
            ?: return@withContext Result.success(CloudSyncSummary(0, 0, "", 0))

        syncMutex.withLock {
            try {
                val userId = session.user.id.trim()
                val cursorKey = "$META_CURSOR_PREFIX$userId"
                val bootstrapKey = "$META_BOOTSTRAPPED_PREFIX$userId"
                val snapshotSeededKey = "$META_SNAPSHOT_SEEDED_PREFIX$userId"

                // ایزوله‌سازی صف Outbox بین حساب‌های کاربری مختلف روی یک دستگاه (AUD-29)
                val previousOwner = syncDao.getMeta(META_OUTBOX_OWNER_USER_ID)?.trim()
                if (!previousOwner.isNullOrEmpty() && previousOwner != userId) {
                    syncDao.clearOutboxForOtherUsers(userId)
                    syncDao.clearOutboxForUser("")
                } else if (userId.isNotEmpty()) {
                    syncDao.claimGuestOutboxItems(userId)
                }
                syncDao.setMeta(SyncMetadataEntity(META_OUTBOX_OWNER_USER_ID, userId))

                var totalPushed = 0
                var totalPulled = 0
                var latestServerTime = ""

                // ۱. بازیابی تاریخچه مرور از صف/وضعیت‌های تمرین‌شده و پاک‌سازی رکوردهای تمرین‌نشده بذر اولیه
                cleanUpOutboxQueue(userId)

                val isFirstSyncForAccount = syncDao.getMeta(bootstrapKey) != "1"
                val isSnapshotAlreadySeeded = syncDao.getMeta(snapshotSeededKey) == "1"
                if (!isSnapshotAlreadySeeded || forceFullProgressEnqueue) {
                    seedInitialOfflineSnapshotIntoOutbox(
                        userId = userId,
                        useFreshOperationIds = forceFullProgressEnqueue
                    )
                    syncDao.setMeta(SyncMetadataEntity(snapshotSeededKey, "1"))
                }

                // ۲. ارسال دسته‌ای صف Outbox به سرور (با حفظ ترتیب ارجاعی و پشتیبانی از Echo-Pull Skip)
                var cursor = syncDao.getMeta(cursorKey)?.toLongOrNull() ?: 0L
                val pushRes = drainOutboxToServer(userId = userId, initialCursor = cursor)
                totalPushed += pushRes.pushedCount
                if (pushRes.serverTime.isNotBlank()) {
                    latestServerTime = pushRes.serverTime
                }
                if (pushRes.advancedCursor > cursor) {
                    cursor = pushRes.advancedCursor
                    syncDao.setMeta(SyncMetadataEntity(cursorKey, cursor.toString()))
                }

                // ۳. همگام‌سازی دسته‌بندی‌های سراسری و شخصی پیش از دریافت کلمات و تغییرات (AUD-15, AUD-21, AUD-28)
                syncCategoriesFromServer()
                syncServerV5CutoverSafely()
                syncServerPersianMetadataSafely()

                // ۴. اگر این حساب برای اولین بار روی این دستگاه همگام می‌شود، تنظیمات و کلمات شخصی سرور را دریافت کن
                if (isFirstSyncForAccount) {
                    totalPulled += pullInitialSettingsFromServer()
                    totalPulled += pullInitialPersonalVocabularyFromServer()
                    syncDao.setMeta(SyncMetadataEntity(bootstrapKey, "1"))
                }

                // ۵. دریافت تغییرات افزایشی از /sync/pull
                val pullRes = pullIncrementalChangesFromServer(cursorKey, cursor, alreadyMadeProgress = totalPushed > 0)
                totalPulled += pullRes.pulledCount
                if (pullRes.serverTime.isNotBlank()) {
                    latestServerTime = pullRes.serverTime
                }

                // ۶. اعمال خودکار اصلاحات و تفکیک کلمات بذر و ارسال فوری تغییرات جدید به سرور
                val copiedCount = try {
                    vocabularyCorrectionRepository?.apply() ?: 0
                } catch (_: Exception) {
                    0
                }
                if (copiedCount > 0) {
                    val postPush = drainOutboxToServer(userId = userId, initialCursor = cursor)
                    totalPushed += postPush.pushedCount
                    if (postPush.serverTime.isNotBlank()) {
                        latestServerTime = postPush.serverTime
                    }
                    if (postPush.advancedCursor > cursor) {
                        cursor = postPush.advancedCursor
                        syncDao.setMeta(SyncMetadataEntity(cursorKey, cursor.toString()))
                    }
                }

                val remainingPending = syncDao.getPendingCount(userId)
                val syncedTimestamp = latestServerTime.ifBlank { ClockAndDayMath.todayDayString() }
                syncDao.setMeta(SyncMetadataEntity(META_LAST_SYNCED_AT, syncedTimestamp))

                Result.success(
                    CloudSyncSummary(
                        pushedCount = totalPushed,
                        pulledCount = totalPulled,
                        syncedAtIso = syncedTimestamp,
                        remainingPendingCount = remainingPending
                    )
                )
            } catch (e: Exception) {
                Result.failure(e)
            }
        }
    }

    /**
     * در نخستین اتصال حساب کاربری، داده‌های آفلاین ارزشمند موجود در Room را با شناسه‌های قطعی (Deterministic UUID)
     * به صف Outbox اضافه می‌کند تا هیچ‌یک از مرورها، پیشرفت‌ها، دستاوردها یا تنظیمات پیشین کاربر از دست نروند (AUD-23).
     */
    private suspend fun seedInitialOfflineSnapshotIntoOutbox(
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

    /**
     * بازیابی خودکار تاریخچه مرور و نشست‌هایی که به دلیل خطای CASCADE در نسخه قبلی از جدول محلی حذف شده
     * اما کپی کامل آن‌ها هنوز در صف `sync_outbox` موجود است، به‌همراه پاک‌سازی رکوردهای تمرین‌نشده بذر اولیه.
     */
    suspend fun cleanUpOutboxQueue(
        userId: String = authStore.currentSession?.user?.id.orEmpty().trim()
    ) = withContext(Dispatchers.IO) {
        val scopedUserId = userId.trim()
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

    private data class PushOutcome(
        val pushedCount: Int,
        val serverTime: String,
        val advancedCursor: Long
    )

    private suspend fun drainOutboxToServer(userId: String = "default", initialCursor: Long = 0L): PushOutcome {
        var pushed = 0
        var lastServerTime = ""
        var trackableCursor = initialCursor
        var canAdvanceCursorWithoutEchoPull = true

        val localCategoryNames = try {
            conceptDao.getAllCategories().associate { it.id to it.name }
        } catch (_: Exception) {
            emptyMap()
        }

        val scopedUserId = userId.trim()
        for (loop in 0 until MAX_PUSH_LOOPS) {
            val rawPending = syncDao.getPendingBatch(scopedUserId, PUSH_BATCH_SIZE)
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
                val enrichedMap = if (row.entityType == SyncPayloadBuilder.ENTITY_PERSONAL_CONCEPT && localCategoryNames.isNotEmpty()) {
                    val catId = parsedMap.str("categoryId")?.trim().orEmpty()
                    val mutable = LinkedHashMap<String, Any?>(parsedMap)
                    if (catId.isNotEmpty() && localCategoryNames.containsKey(catId) && !mutable.containsKey("categoryName")) {
                        mutable["categoryName"] = localCategoryNames[catId]
                    }
                    mutable["categoryNames"] = localCategoryNames
                    mutable
                } else {
                    parsedMap
                }

                validRowMapping.add(row)
                payloadList.add(
                    SyncPushOperationPayload(
                        operationId = row.operationId,
                        entityType = row.entityType,
                        entityId = row.entityId,
                        operation = row.operation,
                        baseVersion = null,
                        payload = enrichedMap
                    )
                )
            }

            if (corruptIds.isNotEmpty()) {
                syncDao.deleteByIds(corruptIds)
            }
            if (payloadList.isEmpty()) continue

            if (loop > 0) {
                delay(50)
            }

            val response = try {
                apiClient.pushSyncBatch(payloadList)
            } catch (e: IOException) {
                delay(250)
                try {
                    apiClient.pushSyncBatch(payloadList)
                } catch (retryErr: IOException) {
                    if (pushed > 0) {
                        // پیشرفت دسته‌های قبلی محفوظ است؛ باقیمانده از طریق remainingPendingCount گزارش می‌شود
                        break
                    }
                    throw retryErr
                }
            }
            if (response.serverTime.isNotBlank()) {
                lastServerTime = response.serverTime
            }

            val idsToDelete = mutableListOf<Long>()
            val conflictChangesToApply = mutableListOf<SyncPullChange>()
            val deadLetterEntries = mutableListOf<Map<String, Any?>>()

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
                        canAdvanceCursorWithoutEchoPull = false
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
                        canAdvanceCursorWithoutEchoPull = false
                        val code = res.code.orEmpty()
                        if (code in PERMANENT_REJECT_CODES || row.retryCount >= MAX_RETRY_PER_ITEM) {
                            deadLetterEntries.add(
                                linkedMapOf(
                                    "operationId" to row.operationId,
                                    "entityType" to row.entityType,
                                    "entityId" to row.entityId,
                                    "operation" to row.operation,
                                    "code" to code.ifBlank { "REJECTED" },
                                    "message" to (res.message ?: "Rejected by server"),
                                    "quarantinedAt" to System.currentTimeMillis()
                                )
                            )
                            idsToDelete.add(row.id)
                        } else {
                            syncDao.markRetry(row.id, res.message ?: code.ifBlank { "rejected" })
                        }
                    }
                }
            }

            if (canAdvanceCursorWithoutEchoPull && response.prePushCursor >= 0L) {
                if (response.prePushCursor == trackableCursor && response.latestCursor >= trackableCursor) {
                    trackableCursor = response.latestCursor
                } else {
                    canAdvanceCursorWithoutEchoPull = false
                }
            } else {
                canAdvanceCursorWithoutEchoPull = false
            }

            if (deadLetterEntries.isNotEmpty()) {
                recordDeadLetterOperations(userId, deadLetterEntries)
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

        val finalCursor = if (canAdvanceCursorWithoutEchoPull && trackableCursor > initialCursor) {
            trackableCursor
        } else {
            initialCursor
        }
        return PushOutcome(pushed, lastServerTime, finalCursor)
    }

    /**
     * قرنطینه عملیات ردشده دائمی در `sync_metadata` (AUD-26) تا بدون مسدود کردن صف،
     * سابقه خطا برای عیب‌یابی حفظ شود.
     */
    @Suppress("UNCHECKED_CAST")
    private suspend fun recordDeadLetterOperations(userId: String, newEntries: List<Map<String, Any?>>) {
        try {
            val key = "$META_DEAD_LETTER_PREFIX$userId"
            val existingRaw = syncDao.getMeta(key)
            val existingList = if (!existingRaw.isNullOrBlank()) {
                (SimpleJson.parseObject(existingRaw)["items"] as? List<Map<String, Any?>>).orEmpty()
            } else {
                emptyList()
            }
            val merged = (existingList + newEntries).takeLast(MAX_DEAD_LETTER_ITEMS)
            syncDao.setMeta(
                SyncMetadataEntity(
                    key = key,
                    value = SimpleJson.stringify(mapOf("items" to merged))
                )
            )
        } catch (_: Exception) {
        }
    }

    suspend fun syncPublicV5ConfigSafely() = withContext(Dispatchers.IO) {
        syncServerV5CutoverSafely()
        syncServerPersianMetadataSafely()
    }

    /**
     * همگام‌سازی دسته‌بندی‌های سراسری و شخصی کاربر از سرور پیش از اعمال کلمات (AUD-15, AUD-21).
     */
    private suspend fun syncServerV5CutoverSafely() {
        try {
            val dto = apiClient.fetchReadyCutover() ?: return
            val mode = com.manidigit.yadin.domain.config.BilingualReviewCutoverMode.fromWireValue(dto.bilingualReviewMode)
            val safeWindow = dto.monitoringWindowDays.coerceIn(
                com.manidigit.yadin.domain.config.V5CutoverConfig.MIN_MONITORING_WINDOW_DAYS,
                365
            )
            val safeRule = dto.nToOneRule.trim().lowercase().ifEmpty {
                com.manidigit.yadin.domain.config.V5CutoverConfig.N_TO_ONE_CONSERVATIVE
            }
            settingsDao.setSetting(SettingEntity(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_REVIEW_MODE, mode.wireValue))
            settingsDao.setSetting(SettingEntity(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_LAZY_CARD_STATE_READS, dto.lazyCardStateReads.toString()))
            settingsDao.setSetting(SettingEntity(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_LEGACY_DUAL_WRITE, dto.legacyDualWrite.toString()))
            settingsDao.setSetting(SettingEntity(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_N_TO_ONE_RULE, safeRule))
            settingsDao.setSetting(SettingEntity(com.manidigit.yadin.domain.config.V5CutoverConfig.KEY_MONITORING_WINDOW_DAYS, safeWindow.toString()))
        } catch (_: Exception) {
            // Offline or unreachable /ready must never block sync
        }
    }

    /**
     * همگام‌سازی سبک فراداده مستقل کلمات فارسی (مرحله، نقش دستوری، نفی، دسته اصلی)
     * فقط برای ردیف‌های سفارشی‌شده توسط مدیر و بدون دست‌زدن به مدخل‌های اسپانیایی یا شخصی.
     */
    private suspend fun syncServerPersianMetadataSafely() {
        try {
            val revKey = "global_fa_metadata_rev"
            val diffSyncKey = "global_fa_metadata_diff_v1"
            val cachedRev = syncDao.getMeta(revKey)?.toIntOrNull() ?: 0
            val diffAlreadySynced = syncDao.getMeta(diffSyncKey) == "true"
            val collected = mutableListOf<com.manidigit.yadin.data.remote.ServerPersianMetadataDto>()
            var cursor: String? = "0"
            var serverRev = 0
            var schemaReady = false

            while (true) {
                val requestCursor = cursor
                val page = apiClient.fetchPersianMetadata(cursor = requestCursor, limit = 500)
                if (!page.schemaReady) return
                schemaReady = true
                serverRev = page.revisionNumber
                if (requestCursor == "0" && cachedRev > 0 && cachedRev == serverRev && diffAlreadySynced) {
                    return
                }
                collected.addAll(page.items)
                if (!page.hasMore || page.nextCursor.isNullOrBlank() || page.nextCursor == requestCursor) {
                    break
                }
                cursor = page.nextCursor
            }

            if (!schemaReady) return
            val dao = database.translationDao()
            val now = System.currentTimeMillis()
            database.withTransaction {
                dao.clearCustomizedGlobalFaMetadata()
                val diffToInsert = mutableListOf<DifficultyStateEntity>()
                val diffToUpdate = mutableListOf<DifficultyStateEntity>()
                for (dto in collected) {
                    val role = GrammarRole.fromString(dto.grammarRole)
                    val updatedById = dao.updateGlobalFaMetadataById(
                        id = dto.id,
                        priorityStage = dto.priorityStage,
                        grammarRole = role,
                        isNegative = dto.isNegative,
                        categoryId = dto.categoryId,
                        updatedAt = now
                    )
                    val resolvedFaId = if (updatedById > 0) {
                        dto.id
                    } else {
                        val byTextCount = dao.updateGlobalFaMetadataByText(
                            fullText = dto.fullText,
                            priorityStage = dto.priorityStage,
                            grammarRole = role,
                            isNegative = dto.isNegative,
                            categoryId = dto.categoryId,
                            updatedAt = now
                        )
                        if (byTextCount > 0) dao.findGlobalFaIdByExactText(dto.fullText) else null
                    }
                    if (resolvedFaId != null) {
                        val targetDiff = com.manidigit.yadin.domain.algorithm.PersianDifficultyClassifier
                            .difficultyFromWireOrClassify(
                                rawDifficulty = dto.defaultDifficulty,
                                persianText = dto.fullText,
                                entryType = parseEnum(dto.entryType, EntryType.WORD),
                                grammarRole = role,
                                isNegative = dto.isNegative
                            )
                        val existingLearning = learningDao.getLearningState(resolvedFaId, CardDirection.REVERSE)
                        val isUnpracticed = existingLearning == null || (
                            existingLearning.lastReviewedDay == null &&
                                existingLearning.sm2Repetitions == 0 &&
                                existingLearning.fsrsReps == 0 &&
                                existingLearning.stage == Stage.DAILY
                            )
                        if (isUnpracticed) {
                            val existingDiff = learningDao.getDifficultyState(resolvedFaId, CardDirection.REVERSE)
                            if (existingDiff == null) {
                                diffToInsert.add(
                                    DifficultyStateEntity(
                                        id = UUID.randomUUID().toString(),
                                        conceptId = resolvedFaId,
                                        direction = CardDirection.REVERSE,
                                        current = targetDiff,
                                        hasReachedVeryHard = targetDiff == VocabularyDifficulty.VERY_HARD,
                                        updatedAt = now
                                    )
                                )
                            } else if (existingDiff.consecutiveCorrect == 0 &&
                                existingDiff.consecutiveWrong == 0 &&
                                (!existingDiff.hasReachedVeryHard || targetDiff == VocabularyDifficulty.VERY_HARD) &&
                                existingDiff.current != targetDiff
                            ) {
                                diffToUpdate.add(
                                    existingDiff.copy(
                                        current = targetDiff,
                                        hasReachedVeryHard = existingDiff.hasReachedVeryHard ||
                                            targetDiff == VocabularyDifficulty.VERY_HARD,
                                        updatedAt = now
                                    )
                                )
                            }
                        }
                    }
                }
                if (diffToInsert.isNotEmpty()) {
                    diffToInsert.chunked(500).forEach { learningDao.insertDifficultyStatesIgnore(it) }
                }
                if (diffToUpdate.isNotEmpty()) {
                    diffToUpdate.chunked(500).forEach { learningDao.insertDifficultyStates(it) }
                }
                if (serverRev > 0) {
                    syncDao.setMeta(SyncMetadataEntity(revKey, serverRev.toString()))
                }
                syncDao.setMeta(SyncMetadataEntity(diffSyncKey, "true"))
            }
        } catch (_: Exception) {
            // Offline or older servers without /vocabulary/persian-metadata must never block sync
        }
    }

    private suspend fun syncCategoriesFromServer() {
        try {
            val globalCats = try {
                apiClient.fetchVocabularyCategories()
            } catch (_: Exception) {
                emptyList()
            }
            val personalCats = try {
                apiClient.fetchPersonalCategories()
            } catch (_: Exception) {
                emptyList()
            }
            val allRemote = (globalCats + personalCats).distinctBy { it.id }
            if (allRemote.isEmpty()) return

            database.withTransaction {
                val existingIds = conceptDao.getAllCategories().map { it.id }.toSet()
                val toInsert = mutableListOf<CategoryEntity>()
                for (dto in allRemote) {
                    if (dto.id !in existingIds) {
                        toInsert.add(
                            CategoryEntity(
                                id = dto.id,
                                name = dto.name,
                                sortOrder = dto.sortOrder,
                                isDefault = dto.isDefault
                            )
                        )
                    } else if (!dto.isDefault) {
                        conceptDao.updateCategoryName(dto.id, dto.name)
                    }
                }
                if (toInsert.isNotEmpty()) {
                    conceptDao.insertCategories(toInsert)
                }
            }
        } catch (_: Exception) {
        }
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

    private suspend fun pullIncrementalChangesFromServer(
        cursorKey: String,
        initialCursor: Long,
        alreadyMadeProgress: Boolean = false
    ): PullOutcome {
        var cursor = initialCursor
        var totalApplied = 0
        var lastServerTime = ""

        for (page in 0 until MAX_PULL_PAGES) {
            if (page > 0) {
                delay(50)
            }
            val resp = try {
                apiClient.pullSyncChanges(cursor = cursor, limit = PULL_PAGE_LIMIT)
            } catch (e: IOException) {
                if (page > 0 || alreadyMadeProgress) {
                    // اگر صفحات قبلی یا ارسال داده‌ها انجام شده و سرور اتصال را قطع کرد، کرسر ذخیره‌شده حفظ می‌شود
                    break
                }
                delay(250)
                apiClient.pullSyncChanges(cursor = cursor, limit = PULL_PAGE_LIMIT)
            }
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
                    com.manidigit.yadin.data.local.entity.UserCardStateEntity(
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
                resolveCalibratedDifficultyUpdate(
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

    private inline fun <reified T : Enum<T>> parseEnum(raw: String?, fallback: T): T {
        if (raw.isNullOrBlank()) return fallback
        return enumValues<T>().firstOrNull { it.name.equals(raw.trim(), ignoreCase = true) } ?: fallback
    }
}
