package com.manidigit.yadin.data.sync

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
import com.manidigit.yadin.data.remote.SimpleJson

/**
 * سازنده خالص Kotlin برای تبدیل Entityهای Room به Payload استاندارد `SyncService.php` روی سرور یادین.
 *
 * بدون هیچ وابستگی به Android SDK تا در تست‌های واحد JVM مستقیماً تست و راستی‌آزمایی شود.
 */
object SyncPayloadBuilder {

    const val ENTITY_PERSONAL_CATEGORY = "personal_category"
    const val ENTITY_PERSONAL_CONCEPT = "personal_concept"
    const val ENTITY_USER_SETTING = "user_setting"
    const val ENTITY_FOCUS_CONCEPT = "focus_concept"
    const val ENTITY_PERSONAL_RELATION = "personal_relation"
    const val ENTITY_REVIEW_SESSION = "review_session"
    const val ENTITY_REVIEW_SESSION_ITEM = "review_session_item"
    const val ENTITY_REVIEW_HISTORY = "review_history"
    const val ENTITY_LEARNING_STATE = "learning_state"
    const val ENTITY_DIFFICULTY_STATE = "difficulty_state"
    const val ENTITY_USER_CARD_STATE = "user_card_state"
    const val ENTITY_ACHIEVEMENT = "achievement"

    val DEVICE_ONLY_SETTING_KEYS: Set<String> = setOf(
        "seedImported",
        "seedVersion",
        "seedRevision"
    )

    fun isSyncableSettingKey(key: String): Boolean {
        val trimmed = key.trim()
        return trimmed.isNotEmpty() && trimmed !in DEVICE_ONLY_SETTING_KEYS
    }

    /**
     * اولویت ارسال عملیات‌ها جهت حفظ یکپارچگی ارجاعی (Referential Integrity) روی سرور:
     * مثلاً `personal_concept` و `review_session` حتماً پیش از `review_history` و `learning_state` ارسال می‌شوند.
     */
    fun entityPushPriority(entityType: String): Int = when (entityType) {
        ENTITY_PERSONAL_CATEGORY -> 0
        ENTITY_PERSONAL_CONCEPT -> 1
        ENTITY_USER_SETTING -> 2
        ENTITY_FOCUS_CONCEPT -> 3
        ENTITY_PERSONAL_RELATION -> 4
        ENTITY_REVIEW_SESSION -> 5
        ENTITY_REVIEW_SESSION_ITEM -> 6
        ENTITY_REVIEW_HISTORY -> 7
        ENTITY_LEARNING_STATE -> 8
        ENTITY_DIFFICULTY_STATE -> 9
        ENTITY_USER_CARD_STATE -> 10
        ENTITY_ACHIEVEMENT -> 11
        else -> 99
    }

    /**
     * آیا یک وضعیت یادگیری واقعاً توسط کاربر تمرین شده است؟
     */
    fun isPracticedLearningState(ls: LearningStateEntity): Boolean {
        return ls.lastReviewedDay != null ||
            ls.stage != com.manidigit.yadin.domain.model.Stage.DAILY ||
            ls.sm2Repetitions > 0 ||
            ls.fsrsReps > 0 ||
            ls.fsrsLapses > 0
    }

    /**
     * آیا یک وضعیت سختی واقعاً در اثر تمرین کاربر تغییر کرده است؟
     * (کلمات بذر اولیه که از ابتدا MEDIUM/HARD/VERY_HARD هستند ولی هیچ مروری روی آن‌ها انجام نشده، نباید ارسال شوند)
     */
    fun isPracticedDifficultyState(
        ds: DifficultyStateEntity,
        practicedConceptDirections: Set<Pair<String, com.manidigit.yadin.domain.model.CardDirection>>
    ): Boolean {
        return ds.consecutiveCorrect > 0 ||
            ds.consecutiveWrong > 0 ||
            (ds.conceptId to ds.direction) in practicedConceptDirections
    }

    fun learningStatePayload(entity: LearningStateEntity): Map<String, Any?> = linkedMapOf(
        "id" to entity.id,
        "conceptId" to entity.conceptId,
        "direction" to entity.direction.name,
        "stage" to entity.stage.name,
        "nextReviewDay" to entity.nextReviewDay,
        "lastReviewedDay" to entity.lastReviewedDay,
        "sm2Repetitions" to entity.sm2Repetitions,
        "sm2EasinessFactor" to entity.sm2EasinessFactor,
        "sm2IntervalDays" to entity.sm2IntervalDays,
        "fsrsStability" to entity.fsrsStability,
        "fsrsDifficulty" to entity.fsrsDifficulty,
        "fsrsReps" to entity.fsrsReps,
        "fsrsLapses" to entity.fsrsLapses,
        "fsrsState" to entity.fsrsState,
        "clientCreatedAt" to entity.createdAt,
        "clientUpdatedAt" to entity.updatedAt
    )

    fun difficultyStatePayload(entity: DifficultyStateEntity, updatedAtMs: Long = System.currentTimeMillis()): Map<String, Any?> = linkedMapOf(
        "id" to entity.id,
        "conceptId" to entity.conceptId,
        "direction" to entity.direction.name,
        "currentDifficulty" to entity.current.name,
        "consecutiveCorrect" to entity.consecutiveCorrect,
        "consecutiveWrong" to entity.consecutiveWrong,
        "hasReachedVeryHard" to entity.hasReachedVeryHard,
        "clientUpdatedAt" to (entity.updatedAt.takeIf { it > 0L } ?: updatedAtMs)
    )

    fun userCardStatePayload(
        entity: com.manidigit.yadin.data.local.entity.UserCardStateEntity,
        updatedAtMs: Long = System.currentTimeMillis()
    ): Map<String, Any?> = linkedMapOf(
        "id" to entity.id,
        "conceptId" to entity.conceptId,
        "promptEntryId" to entity.conceptId,
        "direction" to entity.direction.name,
        "targetLanguage" to entity.targetLanguage,
        "stage" to entity.stage.name,
        "nextReviewDay" to entity.nextReviewDay,
        "lastReviewedDay" to entity.lastReviewedDay,
        "sm2Repetitions" to entity.sm2Repetitions,
        "sm2EasinessFactor" to entity.sm2EasinessFactor,
        "sm2IntervalDays" to entity.sm2IntervalDays,
        "fsrsStability" to entity.fsrsStability,
        "fsrsDifficulty" to entity.fsrsDifficulty,
        "fsrsReps" to entity.fsrsReps,
        "fsrsLapses" to entity.fsrsLapses,
        "fsrsState" to entity.fsrsState,
        "difficulty" to entity.difficulty.name,
        "difficultyConsecutiveCorrect" to entity.difficultyConsecutiveCorrect,
        "difficultyConsecutiveWrong" to entity.difficultyConsecutiveWrong,
        "hasReachedVeryHard" to entity.hasReachedVeryHard,
        "totalReviews" to entity.totalReviews,
        "totalCorrect" to entity.totalCorrect,
        "lapses" to entity.lapses,
        "lastAttemptAt" to entity.lastAttemptAt,
        "lastDeviceId" to entity.lastDeviceId,
        "rev" to entity.rev,
        "clientUpdatedAt" to (entity.clientUpdatedAt.takeIf { it > 0L } ?: updatedAtMs)
    )

    fun reviewSessionPayload(entity: ReviewSessionEntity): Map<String, Any?> = linkedMapOf(
        "id" to entity.id,
        "startedAt" to entity.startedAt,
        "endedAt" to entity.endedAt,
        "reviewType" to entity.reviewType.name,
        "mode" to entity.mode.name,
        "direction" to entity.direction.name,
        "quizLevel" to entity.quizLevel?.name,
        "status" to entity.status.name,
        "currentPosition" to entity.currentPosition,
        "totalItems" to entity.totalItems
    )

    fun reviewSessionItemPayload(entity: ReviewSessionItemEntity): Map<String, Any?> = linkedMapOf(
        "id" to entity.id,
        "sessionId" to entity.sessionId,
        "conceptId" to entity.conceptId,
        "position" to entity.position,
        "direction" to entity.direction.name,
        "state" to entity.state.name
    )

    fun reviewHistoryPayload(entity: ReviewHistoryEntity): Map<String, Any?> = linkedMapOf(
        "id" to entity.id,
        "sessionId" to entity.sessionId,
        "reviewAttemptId" to entity.reviewAttemptId,
        "conceptId" to entity.conceptId,
        "direction" to entity.direction.name,
        "reviewedAt" to entity.reviewedAt,
        "reviewedDay" to entity.reviewedDay,
        "isCorrect" to entity.isCorrect,
        "reviewType" to entity.reviewType.name,
        "mode" to entity.mode.name,
        "stageBefore" to entity.stageBefore.name,
        "quizLevel" to entity.quizLevel?.name,
        "optionsJson" to entity.optionsJson,
        "selectedIndex" to entity.selectedIndex,
        "correctIndex" to entity.correctIndex,
        "quotaDay" to entity.quotaDay,
        "entitlementTier" to entity.entitlementTier
    )

    fun achievementPayload(entity: AchievementEntity): Map<String, Any?> = linkedMapOf(
        "achievementId" to entity.id,
        "progress" to entity.progress,
        "unlockedAt" to entity.unlockedAt
    )

    fun settingPayload(key: String, rawStringValue: String): Map<String, Any?> {
        val typedValue: Any = when (key) {
            "isDark", "showCategoryInReview", "ttsEnabled", "ttsAutoPlay" ->
                rawStringValue.equals("true", ignoreCase = true)
            "difficultyThreshold", "quizAutoAdvanceSeconds", "dailyGoal", "defaultSessionLimit" ->
                rawStringValue.toIntOrNull() ?: rawStringValue
            "ttsSpeechRate", "fsrsDesiredRetention" ->
                rawStringValue.toDoubleOrNull() ?: rawStringValue
            else -> rawStringValue
        }
        return linkedMapOf(
            "key" to key,
            "value" to typedValue
        )
    }

    fun settingValueToRoomString(value: Any?): String? = when (value) {
        null -> null
        is String -> value
        is Boolean -> value.toString()
        is Long -> value.toString()
        is Int -> value.toString()
        is Double -> {
            if (value == value.toLong().toDouble()) value.toLong().toString() else value.toString()
        }
        is Number -> value.toString()
        else -> SimpleJson.stringify(value)
    }

    fun personalConceptPayload(
        concept: ConceptEntity,
        contents: List<ContentEntity>,
        categoryIds: List<String>,
        defaultDifficulty: String = "EASY"
    ): Map<String, Any?> {
        val contentMaps = contents.map { ct ->
            linkedMapOf<String, Any?>(
                "id" to ct.id,
                "languageCode" to ct.languageCode,
                "contentType" to if (ct.languageCode == "fa") "translation" else "term",
                "text" to ct.text,
                "canonicalKey" to ct.canonicalKey,
                "note" to ct.note,
                "translationIndex" to ct.translationIndex
            )
        }
        val effectiveCats = (categoryIds + listOfNotNull(concept.categoryId)).distinct()
        return linkedMapOf(
            "id" to concept.id,
            "entryType" to concept.entryType.name,
            "grammarRole" to concept.grammarRole?.name,
            "isNegative" to concept.isNegative,
            "categoryId" to (concept.categoryId ?: effectiveCats.firstOrNull()),
            "categoryIds" to effectiveCats,
            "defaultDifficulty" to defaultDifficulty,
            "active" to concept.active,
            "contents" to contentMaps,
            "scope" to concept.scope,
            "clientCreatedAt" to concept.createdAt,
            "clientUpdatedAt" to concept.updatedAt
        )
    }

    fun personalCategoryPayload(
        id: String,
        name: String,
        sortOrder: Int = 100
    ): Map<String, Any?> = linkedMapOf(
        "id" to id,
        "name" to name,
        "sortOrder" to sortOrder,
        "isDefault" to false
    )

    fun focusConceptPayload(entity: FocusConceptEntity): Map<String, Any?> = linkedMapOf(
        "id" to entity.conceptId,
        "conceptId" to entity.conceptId,
        "isFocused" to entity.isFocused,
        "priority" to entity.priority,
        "note" to entity.note,
        "clientUpdatedAt" to entity.updatedAt
    )

    fun personalRelationPayload(entity: ConceptRelationEntity): Map<String, Any?> = linkedMapOf(
        "id" to entity.id,
        "sourceConceptId" to entity.sourceConceptId,
        "targetConceptId" to entity.targetConceptId,
        "relationType" to entity.relationType.name,
        "isBidirectional" to entity.isBidirectional,
        "confidence" to entity.confidence,
        "note" to entity.note,
        "clientUpdatedAt" to entity.updatedAt
    )
}
