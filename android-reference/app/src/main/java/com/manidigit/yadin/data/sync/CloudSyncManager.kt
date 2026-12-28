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

    private val outboxRecovery by lazy {
        CloudSyncOutboxRecovery(
            database = database,
            syncDao = syncDao,
            conceptDao = conceptDao,
            learningDao = learningDao,
            reviewSessionDao = reviewSessionDao,
            settingsDao = settingsDao,
            achievementDao = achievementDao,
            focusConceptDao = focusConceptDao,
            conceptRelationDao = conceptRelationDao
        )
    }

    private val changeApplier by lazy {
        CloudSyncChangeApplier(
            database = database,
            conceptDao = conceptDao,
            learningDao = learningDao,
            reviewSessionDao = reviewSessionDao,
            settingsDao = settingsDao,
            achievementDao = achievementDao,
            focusConceptDao = focusConceptDao,
            conceptRelationDao = conceptRelationDao
        )
    }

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
                    outboxRecovery.seedInitialOfflineSnapshotIntoOutbox(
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
     * بازیابی خودکار تاریخچه مرور و نشست‌هایی که به دلیل خطای CASCADE در نسخه قبلی از جدول محلی حذف شده
     * اما کپی کامل آن‌ها هنوز در صف `sync_outbox` موجود است، به‌همراه پاک‌سازی رکوردهای تمرین‌نشده بذر اولیه.
     */
    suspend fun cleanUpOutboxQueue(
        userId: String = authStore.currentSession?.user?.id.orEmpty().trim()
    ) = withContext(Dispatchers.IO) {
        outboxRecovery.cleanUpOutboxQueue(userId.trim())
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
        var resyncAttempted = false

        var page = 0
        while (page < MAX_PULL_PAGES) {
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
            if (resp.cursorExpired && !resyncAttempted) {
                resyncAttempted = true
                // حفظ کامل داده‌های محلی و صف outbox؛ فقط همگام‌سازی مجدد افزایشی با قواعد ادغام امن
                try {
                    pullInitialSettingsFromServer()
                } catch (_: Exception) {
                }
                try {
                    pullInitialPersonalVocabularyFromServer()
                } catch (_: Exception) {
                }
                cursor = (resp.recommendedResetCursor ?: 0L).coerceAtLeast(0L)
                syncDao.setMeta(SyncMetadataEntity(cursorKey, cursor.toString()))
                page = 0
                continue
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
            page++
        }

        return PullOutcome(totalApplied, lastServerTime)
    }

    private suspend fun applyServerChangesTransactionally(changes: List<SyncPullChange>): Int =
        changeApplier.applyServerChangesTransactionally(changes)

    /**
     * درج یا به‌روزرسانی ایمن یک مفهوم دریافتی از سرور (چه شخصی و چه سراسری) بدون هیچ آسیبی به پیشرفت کاربر.
     */
    suspend fun upsertServerConceptInTransaction(dto: ServerConceptDto, scope: String = "personal") =
        changeApplier.upsertServerConceptInTransaction(dto, scope)
}
