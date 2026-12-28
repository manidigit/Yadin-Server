package com.manidigit.yadin.data.remote

import com.manidigit.yadin.data.remote.SimpleJson.arr
import com.manidigit.yadin.data.remote.SimpleJson.boolVal
import com.manidigit.yadin.data.remote.SimpleJson.doubleVal
import com.manidigit.yadin.data.remote.SimpleJson.intOrNull
import com.manidigit.yadin.data.remote.SimpleJson.intVal
import com.manidigit.yadin.data.remote.SimpleJson.longOrNull
import com.manidigit.yadin.data.remote.SimpleJson.longVal
import com.manidigit.yadin.data.remote.SimpleJson.obj
import com.manidigit.yadin.data.remote.SimpleJson.str
import com.manidigit.yadin.domain.subscription.SubscriptionPolicy
import com.manidigit.yadin.domain.subscription.SubscriptionSnapshot

data class CloudUser(
    val id: String,
    val username: String,
    val email: String?,
    val displayName: String,
    val role: String,
    val status: String,
    val timeZone: String? = null,
    val subscription: SubscriptionSnapshot? = null
)

data class CloudAccountSession(
    val user: CloudUser,
    val accessToken: String,
    val refreshToken: String,
    val deviceUuid: String,
    val baseUrl: String
)

data class CloudAuthConfig(
    val googleEnabled: Boolean = false,
    val googleClientId: String? = null
)

data class CloudGoogleLoginResult(
    val session: CloudAccountSession,
    val isNewUser: Boolean
)

sealed class CloudSyncState {
    object Idle : CloudSyncState()
    object Authenticating : CloudSyncState()
    data class Syncing(val message: String = "") : CloudSyncState()
    data class Success(
        val pushedCount: Int = 0,
        val pulledCount: Int = 0,
        val syncedAtIso: String = "",
        val remainingPendingCount: Int = 0
    ) : CloudSyncState()
    data class Error(val message: String, val isAuthExpired: Boolean = false) : CloudSyncState()
}

data class ServerVocabManifest(
    val schemaVersion: Int,
    val revisionNumber: Int,
    val seedRevision: Int,
    val seedVersion: String,
    val bundledBaselineRevision: Int,
    val conceptCount: Int,
    val categoriesCount: Int,
    val sha256: String?,
    val sizeBytes: Long,
    val changelogFa: String,
    val changelogEn: String,
    val publishedAt: String
)

data class ServerCategoryDto(
    val id: String,
    val slug: String,
    val name: String,
    val sortOrder: Int,
    val isDefault: Boolean
)

data class ServerContentDto(
    val id: String,
    val languageCode: String,
    val contentType: String,
    val text: String,
    val canonicalKey: String,
    val note: String?,
    val translationIndex: Int
)

data class ServerRelationDto(
    val id: String,
    val sourceConceptId: String,
    val targetConceptId: String,
    val relationType: String,
    val isBidirectional: Boolean = false,
    val confidence: Double = 1.0,
    val source: String = "SEED",
    val note: String? = null
)

data class ServerGlobalRelationsPage(
    val revisionNumber: Int,
    val items: List<ServerRelationDto>,
    val nextCursor: String?,
    val hasMore: Boolean
)

data class ServerPersianMetadataDto(
    val id: String,
    val fullText: String,
    val entryType: String,
    val grammarRole: String?,
    val isNegative: Boolean,
    val priorityStage: Int?,
    val defaultDifficulty: String,
    val categoryId: String?
)

data class ServerPersianMetadataPage(
    val revisionNumber: Int,
    val schemaReady: Boolean,
    val items: List<ServerPersianMetadataDto>,
    val nextCursor: String?,
    val hasMore: Boolean
)

data class ServerConceptDto(
    val id: String,
    val entryType: String,
    val categoryId: String?,
    val categoryIds: List<String>,
    val defaultDifficulty: String,
    val active: Boolean,
    val version: Int,
    val contents: List<ServerContentDto>,
    val clientCreatedAt: Long?,
    val clientUpdatedAt: Long?,
    val grammarRole: String? = null,
    val isNegative: Boolean = false,
    val priorityStage: Int? = null,
    val relations: List<ServerRelationDto> = emptyList()
)

data class ServerVocabChange(
    val changeId: Long,
    val revisionNumber: Int,
    val conceptId: String,
    val operation: String,
    val concept: ServerConceptDto?
)

data class ServerVocabChangesResponse(
    val sinceRevision: Int,
    val latestRevision: Int,
    val changes: List<ServerVocabChange>,
    val nextCursor: String?,
    val hasMore: Boolean
)

data class ServerPersonalVocabPage(
    val items: List<ServerConceptDto>,
    val nextCursor: String?,
    val hasMore: Boolean
)

data class SyncPushOperationPayload(
    val operationId: String,
    val entityType: String,
    val entityId: String,
    val operation: String,
    val baseVersion: Int?,
    val payload: Map<String, Any?>
)

data class SyncPushResultItem(
    val index: Int,
    val operationId: String?,
    val entityType: String?,
    val entityId: String?,
    val status: String,
    val version: Int?,
    val code: String?,
    val message: String?,
    val serverRecord: Map<String, Any?>?
)

data class SyncPushResponse(
    val results: List<SyncPushResultItem>,
    val latestCursor: Long,
    val serverTime: String,
    val prePushCursor: Long = -1L
)

data class SyncPullChange(
    val seq: Long,
    val entityType: String,
    val entityId: String,
    val operation: String,
    val version: Int,
    val payload: Map<String, Any?>?,
    val createdAt: String
)

data class SyncPullResponse(
    val changes: List<SyncPullChange>,
    val nextCursor: Long,
    val hasMore: Boolean,
    val serverTime: String,
    val cursorExpired: Boolean = false,
    val cursorExpiredReason: String? = null,
    val recommendedResetCursor: Long? = null,
    val earliestAvailableCursor: Long? = null,
    val latestCursor: Long? = null
)

data class ServerSettingEntry(
    val key: String,
    val value: Any?,
    val version: Int
)

class CloudApiException(
    val httpStatus: Int,
    val errorCode: String,
    override val message: String
) : Exception(message)

/**
 * توابع خالص Kotlin برای پارس و تبدیل پاسخ‌های JSON سرور یادین (`api/v1`).
 */
object CloudJsonCodec {

    fun parseAuthConfig(jsonText: String): CloudAuthConfig {
        val map = SimpleJson.parseObject(jsonText)
        val enabled = map.boolVal("googleEnabled", false)
        val clientId = map.str("googleClientId")?.trim()?.takeIf { it.isNotBlank() }
        return CloudAuthConfig(
            googleEnabled = enabled && clientId != null,
            googleClientId = if (enabled) clientId else null
        )
    }

    fun parseUser(obj: Map<String, Any?>): CloudUser = CloudUser(
        id = obj.str("id").orEmpty(),
        username = obj.str("username").orEmpty(),
        email = obj.str("email"),
        displayName = obj.str("displayName").orEmpty().ifBlank { obj.str("username").orEmpty() },
        role = obj.str("role").orEmpty().ifBlank { "user" },
        status = obj.str("status").orEmpty().ifBlank { "active" },
        timeZone = obj.str("timeZone")?.trim()?.takeIf { it.isNotBlank() },
        subscription = obj.obj("subscription")?.let { parseSubscriptionSnapshot(it) }
    )

    fun parseSubscriptionPolicy(obj: Map<String, Any?>): SubscriptionPolicy = SubscriptionPolicy(
        policyVersion = obj.intVal("policyVersion", 1),
        enforcementEnabled = if (obj.containsKey("enforcementEnabled")) obj.boolVal("enforcementEnabled", true) else true,
        dailyFreeCap = obj.intVal("dailyFreeCap", 20),
        previousDailyFreeCap = obj.intOrNull("previousDailyFreeCap"),
        dailyCapEffectiveFromDay = obj.str("dailyCapEffectiveFromDay")?.trim()?.takeIf { it.isNotBlank() },
        effectiveDailyFreeCap = obj.intOrNull("effectiveDailyFreeCap"),
        maxFreeStage = obj.intVal("maxFreeStage", 3),
        trialDays = obj.intVal("trialDays", 7),
        expiringSoonHours = obj.intVal("expiringSoonHours", 72),
        offlineLeaseDays = obj.intVal("offlineLeaseDays", 7)
    ).normalized()

    fun parseSubscriptionSnapshot(obj: Map<String, Any?>): SubscriptionSnapshot {
        val policy = obj.obj("policy")?.let { parseSubscriptionPolicy(it) }
        val enforcementEnabled = if (obj.containsKey("enforcementEnabled")) {
            obj.boolVal("enforcementEnabled", policy?.enforcementEnabled ?: true)
        } else {
            policy?.enforcementEnabled
        }
        return SubscriptionSnapshot(
            plan = obj.str("plan").orEmpty().ifBlank { "free" }.lowercase(),
            status = obj.str("status").orEmpty().ifBlank { "FREE" }.uppercase(),
            startedAt = obj.str("startedAt")?.trim()?.takeIf { it.isNotBlank() },
            expiresAt = obj.str("expiresAt")?.trim()?.takeIf { it.isNotBlank() },
            pausedAt = obj.str("pausedAt")?.trim()?.takeIf { it.isNotBlank() },
            pausedRemainingSeconds = obj.longOrNull("pausedRemainingSeconds"),
            offlineValidUntil = obj.str("offlineValidUntil")?.trim()?.takeIf { it.isNotBlank() },
            serverNow = obj.str("serverNow")?.trim()?.takeIf { it.isNotBlank() },
            daysRemaining = obj.intOrNull("daysRemaining"),
            remainingSeconds = obj.longOrNull("remainingSeconds"),
            timeZone = obj.str("timeZone")?.trim()?.takeIf { it.isNotBlank() },
            enforcementEnabled = enforcementEnabled,
            policy = policy
        )
    }

    fun serializeSubscriptionPolicy(policy: SubscriptionPolicy): Map<String, Any?> = linkedMapOf(
        "policyVersion" to policy.policyVersion,
        "enforcementEnabled" to policy.enforcementEnabled,
        "dailyFreeCap" to policy.dailyFreeCap,
        "previousDailyFreeCap" to policy.previousDailyFreeCap,
        "dailyCapEffectiveFromDay" to policy.dailyCapEffectiveFromDay,
        "effectiveDailyFreeCap" to policy.effectiveDailyFreeCap,
        "maxFreeStage" to policy.maxFreeStage,
        "trialDays" to policy.trialDays,
        "expiringSoonHours" to policy.expiringSoonHours,
        "offlineLeaseDays" to policy.offlineLeaseDays
    )

    fun serializeSubscriptionSnapshot(snapshot: SubscriptionSnapshot): Map<String, Any?> = linkedMapOf(
        "plan" to snapshot.plan,
        "status" to snapshot.status,
        "startedAt" to snapshot.startedAt,
        "expiresAt" to snapshot.expiresAt,
        "pausedAt" to snapshot.pausedAt,
        "pausedRemainingSeconds" to snapshot.pausedRemainingSeconds,
        "offlineValidUntil" to snapshot.offlineValidUntil,
        "serverNow" to snapshot.serverNow,
        "daysRemaining" to snapshot.daysRemaining,
        "remainingSeconds" to snapshot.remainingSeconds,
        "timeZone" to snapshot.timeZone,
        "enforcementEnabled" to snapshot.enforcementEnabled,
        "policy" to snapshot.policy?.let { serializeSubscriptionPolicy(it) }
    )

    fun parseManifest(jsonText: String): ServerVocabManifest {
        val map = SimpleJson.parseObject(jsonText)
        val revNum = map.intVal("revisionNumber", map.intVal("seedRevision", 0))
        val seedRev = map.intVal("seedRevision", revNum)
        val seedVer = map.str("seedVersion").orEmpty().ifBlank { "rev_$seedRev" }
        return ServerVocabManifest(
            schemaVersion = map.intVal("schemaVersion", 1),
            revisionNumber = revNum,
            seedRevision = seedRev,
            seedVersion = seedVer,
            bundledBaselineRevision = map.intVal("bundledBaselineRevision", 120),
            conceptCount = map.intVal("conceptCount", 0),
            categoriesCount = map.intVal("categoriesCount", 0),
            sha256 = map.str("sha256")?.takeIf { it.isNotBlank() },
            sizeBytes = map.longVal("sizeBytes", 0L),
            changelogFa = map.str("changelogFa").orEmpty(),
            changelogEn = map.str("changelogEn").orEmpty(),
            publishedAt = map.str("publishedAt").orEmpty()
        )
    }

    @Suppress("UNCHECKED_CAST")
    fun parseCategories(jsonText: String): List<ServerCategoryDto> {
        val map = SimpleJson.parseObject(jsonText)
        return map.arr("items").mapNotNull { raw ->
            val item = raw as? Map<String, Any?> ?: return@mapNotNull null
            val id = item.str("id")?.trim().orEmpty()
            val name = item.str("name")?.trim().orEmpty()
            if (id.isEmpty() || name.isEmpty()) return@mapNotNull null
            ServerCategoryDto(
                id = id,
                slug = item.str("slug").orEmpty(),
                name = name,
                sortOrder = item.intVal("sortOrder", 0),
                isDefault = item.boolVal("isDefault", false)
            )
        }
    }

    fun parseRelation(item: Map<String, Any?>): ServerRelationDto? {
        val id = item.str("id")?.trim().orEmpty()
        val srcId = item.str("sourceConceptId")?.trim().orEmpty()
        val tgtId = item.str("targetConceptId")?.trim().orEmpty()
        val relType = item.str("relationType")?.trim().orEmpty()
        if (id.isEmpty() || srcId.isEmpty() || tgtId.isEmpty() || relType.isEmpty()) return null
        return ServerRelationDto(
            id = id,
            sourceConceptId = srcId,
            targetConceptId = tgtId,
            relationType = relType,
            isBidirectional = item.boolVal("isBidirectional", false),
            confidence = item.doubleVal("confidence", 1.0),
            source = item.str("source")?.trim()?.ifBlank { "SEED" } ?: "SEED",
            note = item.str("note")?.takeIf { it.isNotBlank() }
        )
    }

    @Suppress("UNCHECKED_CAST")
    fun parseGlobalRelationsPage(jsonText: String): ServerGlobalRelationsPage {
        val map = SimpleJson.parseObject(jsonText)
        val items = map.arr("items").mapNotNull { raw ->
            (raw as? Map<String, Any?>)?.let { parseRelation(it) }
        }
        return ServerGlobalRelationsPage(
            revisionNumber = map.intVal("revisionNumber", 0),
            items = items,
            nextCursor = map.str("nextCursor")?.takeIf { it.isNotBlank() },
            hasMore = map.boolVal("hasMore", false)
        )
    }

    @Suppress("UNCHECKED_CAST")
    fun parsePersianMetadataPage(jsonText: String): ServerPersianMetadataPage {
        val map = SimpleJson.parseObject(jsonText)
        val items = map.arr("items").mapNotNull { raw ->
            val obj = raw as? Map<String, Any?> ?: return@mapNotNull null
            val id = obj.str("id")?.trim().orEmpty()
            val fullText = obj.str("fullText")?.trim().orEmpty()
            if (id.isEmpty() || fullText.isEmpty()) return@mapNotNull null
            ServerPersianMetadataDto(
                id = id,
                fullText = fullText,
                entryType = obj.str("entryType").orEmpty().ifBlank { "WORD" },
                grammarRole = obj.str("grammarRole")?.trim()?.takeIf { it.isNotEmpty() },
                isNegative = obj.boolVal("isNegative", false),
                priorityStage = obj.intOrNull("priorityStage")?.takeIf { it in 1..20 },
                defaultDifficulty = obj.str("defaultDifficulty").orEmpty().ifBlank { "EASY" },
                categoryId = obj.str("categoryId")?.trim()?.takeIf { it.isNotEmpty() }
            )
        }
        return ServerPersianMetadataPage(
            revisionNumber = map.intVal("revisionNumber", 0),
            schemaReady = map.boolVal("schemaReady", false),
            items = items,
            nextCursor = map.str("nextCursor")?.takeIf { it.isNotBlank() },
            hasMore = map.boolVal("hasMore", false)
        )
    }

    @Suppress("UNCHECKED_CAST")
    fun parseConcept(item: Map<String, Any?>): ServerConceptDto? {
        val id = item.str("id")?.trim().orEmpty()
        if (id.isEmpty()) return null
        val contents = item.arr("contents").mapNotNull { rawCt ->
            val ct = rawCt as? Map<String, Any?> ?: return@mapNotNull null
            val ctId = ct.str("id")?.trim().orEmpty()
            val lang = ct.str("languageCode")?.trim().orEmpty()
            val text = ct.str("text").orEmpty()
            if (ctId.isEmpty() || lang.isEmpty() || text.isBlank()) return@mapNotNull null
            ServerContentDto(
                id = ctId,
                languageCode = lang,
                contentType = ct.str("contentType").orEmpty().ifBlank { if (lang == "fa") "translation" else "term" },
                text = text,
                canonicalKey = ct.str("canonicalKey").orEmpty(),
                note = ct.str("note")?.takeIf { it.isNotBlank() },
                translationIndex = ct.intVal("translationIndex", 0)
            )
        }
        val catIds = item.arr("categoryIds").mapNotNull { (it as? String)?.trim()?.takeIf { s -> s.isNotEmpty() } }
        val relations = item.arr("relations").mapNotNull { rawRel ->
            (rawRel as? Map<String, Any?>)?.let { parseRelation(it) }
        }
        return ServerConceptDto(
            id = id,
            entryType = item.str("entryType").orEmpty().ifBlank { "WORD" },
            categoryId = item.str("categoryId")?.trim()?.takeIf { it.isNotEmpty() } ?: catIds.firstOrNull(),
            categoryIds = catIds,
            defaultDifficulty = item.str("defaultDifficulty").orEmpty().ifBlank { "EASY" },
            active = item.boolVal("active", true),
            version = item.intVal("version", 1),
            contents = contents,
            clientCreatedAt = item.longOrNull("clientCreatedAt"),
            clientUpdatedAt = item.longOrNull("clientUpdatedAt"),
            grammarRole = item.str("grammarRole")?.trim()?.takeIf { it.isNotBlank() },
            isNegative = item.boolVal("isNegative", false),
            priorityStage = item.intOrNull("priorityStage")?.takeIf { it in 1..20 },
            relations = relations
        )
    }

    @Suppress("UNCHECKED_CAST")
    fun parseVocabChanges(jsonText: String): ServerVocabChangesResponse {
        val map = SimpleJson.parseObject(jsonText)
        val changes = map.arr("changes").mapNotNull { raw ->
            val obj = raw as? Map<String, Any?> ?: return@mapNotNull null
            val conceptId = obj.str("conceptId")?.trim().orEmpty()
            if (conceptId.isEmpty()) return@mapNotNull null
            ServerVocabChange(
                changeId = obj.longVal("changeId", 0L),
                revisionNumber = obj.intVal("revisionNumber", 0),
                conceptId = conceptId,
                operation = obj.str("operation").orEmpty().ifBlank { "upsert" },
                concept = obj.obj("concept")?.let { parseConcept(it) }
            )
        }
        return ServerVocabChangesResponse(
            sinceRevision = map.intVal("sinceRevision", 0),
            latestRevision = map.intVal("latestRevision", 0),
            changes = changes,
            nextCursor = map.str("nextCursor")?.takeIf { it.isNotBlank() },
            hasMore = map.boolVal("hasMore", false)
        )
    }

    @Suppress("UNCHECKED_CAST")
    fun parsePersonalVocabPage(jsonText: String): ServerPersonalVocabPage {
        val map = SimpleJson.parseObject(jsonText)
        val items = map.arr("items").mapNotNull { raw ->
            (raw as? Map<String, Any?>)?.let { parseConcept(it) }
        }
        return ServerPersonalVocabPage(
            items = items,
            nextCursor = map.str("nextCursor")?.takeIf { it.isNotBlank() },
            hasMore = map.boolVal("hasMore", false)
        )
    }

    @Suppress("UNCHECKED_CAST")
    fun parseSyncPushResponse(jsonText: String): SyncPushResponse {
        val map = SimpleJson.parseObject(jsonText)
        val results = map.arr("results").mapIndexedNotNull { idx, raw ->
            val obj = raw as? Map<String, Any?> ?: return@mapIndexedNotNull null
            SyncPushResultItem(
                index = obj.intVal("index", idx),
                operationId = obj.str("operationId"),
                entityType = obj.str("entityType"),
                entityId = obj.str("entityId"),
                status = obj.str("status").orEmpty().ifBlank { "rejected" },
                version = obj.intOrNull("version") ?: obj.intOrNull("serverVersion"),
                code = obj.str("code"),
                message = obj.str("message"),
                serverRecord = obj.obj("serverRecord")
            )
        }
        val prePushCursor = map.longVal("prePushCursor", -1L)
        val latestCursor = map.longVal("latestCursor", 0L)
        return SyncPushResponse(
            results = results,
            latestCursor = latestCursor,
            serverTime = map.str("serverTime").orEmpty(),
            prePushCursor = prePushCursor
        )
    }

    @Suppress("UNCHECKED_CAST")
    fun parseSyncPullResponse(jsonText: String): SyncPullResponse {
        val map = SimpleJson.parseObject(jsonText)
        val changes = map.arr("changes").mapNotNull { raw ->
            val obj = raw as? Map<String, Any?> ?: return@mapNotNull null
            val entityType = obj.str("entityType").orEmpty()
            val entityId = obj.str("entityId").orEmpty()
            if (entityType.isEmpty() || entityId.isEmpty()) return@mapNotNull null
            SyncPullChange(
                seq = obj.longVal("seq", 0L),
                entityType = entityType,
                entityId = entityId,
                operation = obj.str("operation").orEmpty().ifBlank { "upsert" },
                version = obj.intVal("version", 1),
                payload = obj.obj("payload"),
                createdAt = obj.str("createdAt").orEmpty()
            )
        }
        return SyncPullResponse(
            changes = changes,
            nextCursor = map.longVal("nextCursor", 0L),
            hasMore = map.boolVal("hasMore", false),
            serverTime = map.str("serverTime").orEmpty(),
            cursorExpired = map.boolVal("cursorExpired", false),
            cursorExpiredReason = map.str("cursorExpiredReason")?.takeIf { it.isNotBlank() },
            recommendedResetCursor = if (map["recommendedResetCursor"] != null) map.longVal("recommendedResetCursor", 0L) else null,
            earliestAvailableCursor = if (map["earliestAvailableCursor"] != null) map.longVal("earliestAvailableCursor", 0L) else null,
            latestCursor = if (map["latestCursor"] != null) map.longVal("latestCursor", 0L) else null
        )
    }

    @Suppress("UNCHECKED_CAST")
    fun parseSettingsResponse(jsonText: String): List<ServerSettingEntry> {
        val map = SimpleJson.parseObject(jsonText)
        val settingsObj = map.obj("settings") ?: return emptyList()
        return settingsObj.entries.mapNotNull { (key, rawVal) ->
            val entry = rawVal as? Map<String, Any?>
            if (entry != null && entry.containsKey("value")) {
                ServerSettingEntry(
                    key = key,
                    value = entry["value"],
                    version = entry.intVal("version", 1)
                )
            } else {
                ServerSettingEntry(key = key, value = rawVal, version = 1)
            }
        }
    }

    fun serializePushRequest(operations: List<SyncPushOperationPayload>): String {
        val opMaps = operations.map { op ->
            linkedMapOf<String, Any?>(
                "operationId" to op.operationId,
                "entityType" to op.entityType,
                "entityId" to op.entityId,
                "operation" to op.operation,
                "baseVersion" to op.baseVersion,
                "payload" to op.payload
            )
        }
        return SimpleJson.stringify(mapOf("operations" to opMaps))
    }

    fun parseReadyCutover(jsonText: String): ServerV5CutoverDto? {
        return try {
            val map = SimpleJson.parseObject(jsonText)
            val cutover = map.obj("v5Cutover") ?: return null
            ServerV5CutoverDto(
                bilingualReviewMode = cutover.str("reviewMode")
                    ?: cutover.str("bilingualReviewMode")
                    ?: "bilingual",
                lazyCardStateReads = cutover.boolVal("lazyCardStateReads", false),
                legacyDualWrite = cutover.boolVal("legacyDualWrite", true),
                nToOneRule = cutover.str("nToOneRule") ?: "conservative",
                monitoringWindowDays = cutover.intVal("monitoringWindowDays", 30),
                userCardStateTableReady = cutover.boolVal("userCardStateTableReady", false)
            )
        } catch (_: Exception) {
            null
        }
    }

    fun extractApiError(httpStatus: Int, body: String): CloudApiException {
        return try {
            val map = SimpleJson.parseObject(body)
            val errObj = map.obj("error")
            val code = errObj?.str("code") ?: map.str("code") ?: "HTTP_$httpStatus"
            val msg = errObj?.str("message") ?: map.str("message") ?: "Server error (HTTP $httpStatus)"
            CloudApiException(httpStatus, code, msg)
        } catch (_: Exception) {
            CloudApiException(httpStatus, "HTTP_$httpStatus", "Server error (HTTP $httpStatus)")
        }
    }
}

data class ServerV5CutoverDto(
    val bilingualReviewMode: String,
    val lazyCardStateReads: Boolean,
    val legacyDualWrite: Boolean,
    val nToOneRule: String,
    val monitoringWindowDays: Int,
    val userCardStateTableReady: Boolean
)

data class AdminDraftSaveResult(
    val conceptId: String,
    val operation: String,
    val totalDraftCount: Int,
    val updatedAt: String
)

data class AdminPersianUpdateResult(
    val ok: Boolean,
    val updatedCount: Int,
    val revisionNumber: Int
)

fun CloudJsonCodec.parseAdminDraftSaveResult(jsonText: String): AdminDraftSaveResult {
    val map = SimpleJson.parseObject(jsonText)
    val draft = map.obj("draft") ?: emptyMap()
    return AdminDraftSaveResult(
        conceptId = draft.str("conceptId").orEmpty(),
        operation = draft.str("operation").orEmpty().ifBlank { "upsert" },
        totalDraftCount = map.intVal("totalCount", 0),
        updatedAt = draft.str("updatedAt").orEmpty()
    )
}

fun CloudJsonCodec.parseAdminPersianUpdateResult(jsonText: String): AdminPersianUpdateResult {
    val map = SimpleJson.parseObject(jsonText)
    return AdminPersianUpdateResult(
        ok = map.boolVal("ok", true),
        updatedCount = map.intVal("updatedCount", 0),
        revisionNumber = map.intVal("revisionNumber", 0)
    )
}
