package com.manidigit.yadin.data.sync

import com.manidigit.yadin.data.local.dao.SyncDao
import com.manidigit.yadin.data.local.entity.AchievementEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ConceptRelationEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import com.manidigit.yadin.data.local.entity.SyncOutboxEntity
import com.manidigit.yadin.data.remote.SimpleJson
import java.util.UUID

/**
 * ثبت‌کننده سبک و آفلاین تغییرات محلی در صف Outbox (`sync_outbox`).
 *
 * - برای موجودیت‌های قابل ویرایش (تنظیمات، وضعیت یادگیری، سختی، نشست، دستاورد، واژه شخصی)،
 *   تغییرات قبلی ارسال‌نشده همان موجودیت را ادغام (coalesce) می‌کند تا صف کوچک و سریع بماند.
 * - برای `review_history` به‌صورت کاملاً افزایشی (Append-Only) عمل می‌کند و هرگز رکورد قبلی را حذف نمی‌کند.
 * - کلیدهای مختص دستگاه (`seedImported`, `seedVersion`, `seedRevision`) را هرگز وارد صف نمی‌کند.
 */
class SyncOutboxRecorder(
    private val syncDao: SyncDao,
    private val userIdProvider: () -> String = { "" }
) {
    private fun currentUserId(): String = try {
        userIdProvider().trim()
    } catch (_: Exception) {
        ""
    }

    suspend fun recordSetting(key: String, rawValue: String) {
        if (!SyncPayloadBuilder.isSyncableSettingKey(key)) return
        enqueueCoalesced(
            entityType = SyncPayloadBuilder.ENTITY_USER_SETTING,
            entityId = key.trim(),
            operation = "upsert",
            payload = SyncPayloadBuilder.settingPayload(key.trim(), rawValue)
        )
    }

    suspend fun recordLearningState(entity: LearningStateEntity) {
        enqueueCoalesced(
            entityType = SyncPayloadBuilder.ENTITY_LEARNING_STATE,
            entityId = entity.id,
            operation = "upsert",
            payload = SyncPayloadBuilder.learningStatePayload(entity)
        )
    }

    suspend fun recordDifficultyState(entity: DifficultyStateEntity) {
        enqueueCoalesced(
            entityType = SyncPayloadBuilder.ENTITY_DIFFICULTY_STATE,
            entityId = entity.id,
            operation = "upsert",
            payload = SyncPayloadBuilder.difficultyStatePayload(entity)
        )
    }

    suspend fun recordUserCardState(entity: com.manidigit.yadin.data.local.entity.UserCardStateEntity) {
        enqueueCoalesced(
            entityType = SyncPayloadBuilder.ENTITY_USER_CARD_STATE,
            entityId = entity.id,
            operation = "upsert",
            payload = SyncPayloadBuilder.userCardStatePayload(entity)
        )
    }

    suspend fun recordReviewSession(entity: ReviewSessionEntity) {
        enqueueCoalesced(
            entityType = SyncPayloadBuilder.ENTITY_REVIEW_SESSION,
            entityId = entity.id,
            operation = "upsert",
            payload = SyncPayloadBuilder.reviewSessionPayload(entity)
        )
    }

    suspend fun recordReviewSessionItem(entity: ReviewSessionItemEntity) {
        enqueueCoalesced(
            entityType = SyncPayloadBuilder.ENTITY_REVIEW_SESSION_ITEM,
            entityId = entity.id,
            operation = "upsert",
            payload = SyncPayloadBuilder.reviewSessionItemPayload(entity)
        )
    }

    suspend fun recordReviewSessionItems(items: List<ReviewSessionItemEntity>) {
        if (items.isEmpty()) return
        val now = System.currentTimeMillis()
        val ownerId = currentUserId()
        val entries = items.map { item ->
            SyncOutboxEntity(
                userId = ownerId,
                operationId = UUID.randomUUID().toString(),
                entityType = SyncPayloadBuilder.ENTITY_REVIEW_SESSION_ITEM,
                entityId = item.id,
                operation = "upsert",
                payloadJson = SimpleJson.stringify(SyncPayloadBuilder.reviewSessionItemPayload(item)),
                createdAt = now
            )
        }
        syncDao.insertOutboxItems(entries)
    }

    suspend fun recordReviewHistory(entity: ReviewHistoryEntity) {
        // Strictly append-only: never coalesce or overwrite existing history attempts
        syncDao.insertOutboxItem(
            SyncOutboxEntity(
                userId = currentUserId(),
                operationId = UUID.randomUUID().toString(),
                entityType = SyncPayloadBuilder.ENTITY_REVIEW_HISTORY,
                entityId = entity.id,
                operation = "append",
                payloadJson = SimpleJson.stringify(SyncPayloadBuilder.reviewHistoryPayload(entity)),
                createdAt = System.currentTimeMillis()
            )
        )
    }

    suspend fun recordAchievement(entity: AchievementEntity) {
        enqueueCoalesced(
            entityType = SyncPayloadBuilder.ENTITY_ACHIEVEMENT,
            entityId = entity.id,
            operation = "upsert",
            payload = SyncPayloadBuilder.achievementPayload(entity)
        )
    }

    suspend fun recordPersonalConceptUpsert(
        concept: ConceptEntity,
        contents: List<ContentEntity>,
        categoryIds: List<String>,
        defaultDifficulty: String = "EASY"
    ) {
        enqueueCoalesced(
            entityType = SyncPayloadBuilder.ENTITY_PERSONAL_CONCEPT,
            entityId = concept.id,
            operation = "upsert",
            payload = SyncPayloadBuilder.personalConceptPayload(
                concept = concept,
                contents = contents,
                categoryIds = categoryIds,
                defaultDifficulty = defaultDifficulty
            )
        )
    }

    suspend fun recordPersonalConceptDelete(conceptId: String) {
        enqueueCoalesced(
            entityType = SyncPayloadBuilder.ENTITY_PERSONAL_CONCEPT,
            entityId = conceptId,
            operation = "delete",
            payload = mapOf("id" to conceptId)
        )
    }

    suspend fun recordPersonalCategoryUpsert(id: String, name: String, sortOrder: Int = 100) {
        enqueueCoalesced(
            entityType = SyncPayloadBuilder.ENTITY_PERSONAL_CATEGORY,
            entityId = id,
            operation = "upsert",
            payload = SyncPayloadBuilder.personalCategoryPayload(id = id, name = name, sortOrder = sortOrder)
        )
    }

    suspend fun recordPersonalCategoryDelete(categoryId: String) {
        enqueueCoalesced(
            entityType = SyncPayloadBuilder.ENTITY_PERSONAL_CATEGORY,
            entityId = categoryId,
            operation = "delete",
            payload = mapOf("id" to categoryId)
        )
    }

    suspend fun recordFocusConcept(entity: FocusConceptEntity) {
        enqueueCoalesced(
            entityType = SyncPayloadBuilder.ENTITY_FOCUS_CONCEPT,
            entityId = entity.conceptId,
            operation = if (entity.isFocused) "upsert" else "delete",
            payload = SyncPayloadBuilder.focusConceptPayload(entity)
        )
    }

    suspend fun recordPersonalRelationUpsert(entity: ConceptRelationEntity) {
        enqueueCoalesced(
            entityType = SyncPayloadBuilder.ENTITY_PERSONAL_RELATION,
            entityId = entity.id,
            operation = "upsert",
            payload = SyncPayloadBuilder.personalRelationPayload(entity)
        )
    }

    suspend fun recordPersonalRelationDelete(relationId: String) {
        enqueueCoalesced(
            entityType = SyncPayloadBuilder.ENTITY_PERSONAL_RELATION,
            entityId = relationId,
            operation = "delete",
            payload = mapOf(
                "id" to relationId,
                "clientUpdatedAt" to System.currentTimeMillis()
            )
        )
    }

    private suspend fun enqueueCoalesced(
        entityType: String,
        entityId: String,
        operation: String,
        payload: Map<String, Any?>
    ) {
        try {
            syncDao.replaceOutboxItemForEntity(
                entityType = entityType,
                entityId = entityId,
                item = SyncOutboxEntity(
                    userId = currentUserId(),
                    operationId = UUID.randomUUID().toString(),
                    entityType = entityType,
                    entityId = entityId,
                    operation = operation,
                    payloadJson = SimpleJson.stringify(payload),
                    createdAt = System.currentTimeMillis()
                )
            )
        } catch (_: Exception) {
            // خطای صف همگام‌سازی هرگز نباید عملکرد آفلاین کاربر را متوقف کند
        }
    }
}
