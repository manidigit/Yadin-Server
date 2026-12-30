package com.manidigit.yadin.domain.subscription

import java.time.Instant
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import kotlin.math.abs
import kotlin.math.ceil

enum class SubscriptionPlan(val code: String, val defaultDays: Int?) {
    TRIAL("trial", 7),
    MONTHLY_1("1m", 30),
    MONTHLY_3("3m", 90),
    MONTHLY_6("6m", 180),
    MONTHLY_12("12m", 365),
    FREE("free", 0),
    UNLIMITED("unlimited", null);

    companion object {
        fun fromCode(raw: String?): SubscriptionPlan {
            val clean = raw?.trim()?.lowercase().orEmpty()
            return entries.firstOrNull { it.code == clean } ?: FREE
        }
    }
}

enum class SubscriptionStatus {
    ACTIVE,
    EXPIRING_SOON,
    EXPIRED,
    PAUSED,
    FREE,
    UNLIMITED,
    INVALID,
    GUEST_LOCAL;

    companion object {
        fun fromString(raw: String?, fallback: SubscriptionStatus = FREE): SubscriptionStatus {
            val clean = raw?.trim()?.uppercase().orEmpty()
            return entries.firstOrNull { it.name == clean } ?: fallback
        }
    }
}

enum class ReviewStopReason {
    DAILY_QUOTA_REACHED,
    STAGE_LOCKED_NO_NEW,
    FILTER_EXCLUDED_ALL,
    QUEUE_EMPTY
}

enum class EntitlementTier {
    FULL,
    BASIC
}

data class SubscriptionPolicy(
    val policyVersion: Int = 1,
    val enforcementEnabled: Boolean = true,
    val dailyFreeCap: Int = 20,
    val previousDailyFreeCap: Int? = null,
    val dailyCapEffectiveFromDay: String? = null,
    val effectiveDailyFreeCap: Int? = null,
    val maxFreeStage: Int = 3,
    val trialDays: Int = 7,
    val expiringSoonHours: Int = 72,
    val offlineLeaseDays: Int = 7
) {
    fun normalized(fallbackEnforcement: Boolean = enforcementEnabled): SubscriptionPolicy = copy(
        policyVersion = policyVersion.coerceAtLeast(1),
        enforcementEnabled = fallbackEnforcement,
        dailyFreeCap = dailyFreeCap.coerceAtLeast(1),
        previousDailyFreeCap = previousDailyFreeCap?.coerceAtLeast(1),
        dailyCapEffectiveFromDay = dailyCapEffectiveFromDay?.takeIf { it.isNotBlank() },
        effectiveDailyFreeCap = effectiveDailyFreeCap?.coerceAtLeast(1),
        maxFreeStage = maxFreeStage.coerceIn(1, 20),
        trialDays = trialDays.coerceAtLeast(1),
        expiringSoonHours = expiringSoonHours.coerceAtLeast(1),
        offlineLeaseDays = offlineLeaseDays.coerceAtLeast(1)
    )

    fun resolveEffectiveDailyCap(quotaDay: String?): Int {
        val norm = normalized(enforcementEnabled)
        val prev = norm.previousDailyFreeCap
        val fromDay = norm.dailyCapEffectiveFromDay
        if (prev != null && !fromDay.isNullOrBlank() && !quotaDay.isNullOrBlank() && quotaDay < fromDay) {
            return prev
        }
        return norm.dailyFreeCap
    }
}

data class SubscriptionCapabilities(
    val maxDailyReviews: Int?,
    val maxNewPublicStage: Int,
    val canActivateFsrs: Boolean,
    val canContinueFsrs: Boolean,
    val canSync: Boolean,
    val canBatchImport: Boolean
)

data class SubscriptionSnapshot(
    val plan: String = "free",
    val status: String = "FREE",
    val startedAt: String? = null,
    val expiresAt: String? = null,
    val pausedAt: String? = null,
    val pausedRemainingSeconds: Long? = null,
    val offlineValidUntil: String? = null,
    val serverNow: String? = null,
    val daysRemaining: Int? = null,
    val remainingSeconds: Long? = null,
    val timeZone: String? = null,
    val enforcementEnabled: Boolean? = null,
    val policy: SubscriptionPolicy? = null
)

data class QuotaTimeZoneState(
    val activeTimeZone: String,
    val pendingTimeZone: String? = null,
    val holdUntilDayInActive: String? = null
)

data class OfflineClockAnchor(
    val lastVerifiedServerMs: Long,
    val lastVerifiedElapsedMs: Long? = null,
    val lastVerifiedBootCount: Int? = null,
    val lastVerifiedClientMs: Long? = null
)

data class ClockTamperEvaluation(
    val clockUntrusted: Boolean,
    val evalNowMs: Long
)

data class SubscriptionEvaluationInput(
    val authenticated: Boolean,
    val userRole: String? = null,
    val userStatus: String? = null,
    val userTimeZone: String? = null,
    val subscription: SubscriptionSnapshot? = null,
    val policyOverride: SubscriptionPolicy? = null,
    val isOnline: Boolean = true,
    val anchor: OfflineClockAnchor? = null,
    val elapsedNowMs: Long? = null,
    val wallNowMs: Long = System.currentTimeMillis(),
    val bootCount: Int? = null,
    val savedTzState: QuotaTimeZoneState? = null,
    val guestTimeZone: String? = null
)

data class SubscriptionEvaluationResult(
    val authenticated: Boolean,
    val legacyUnmigrated: Boolean = false,
    val plan: SubscriptionPlan,
    val planDays: Int?,
    val status: SubscriptionStatus,
    val isFullAccess: Boolean,
    val isUnlimited: Boolean,
    val enforcementEnabled: Boolean,
    val needsOnlineVerification: Boolean,
    val clockUntrusted: Boolean,
    val timeZone: String,
    val serverTimeZone: String? = null,
    val nextTzState: QuotaTimeZoneState? = null,
    val quotaDay: String,
    val remainingSeconds: Long?,
    val daysRemaining: Int?,
    val startedAt: String? = null,
    val expiresAt: String? = null,
    val pausedAt: String? = null,
    val pausedRemainingSeconds: Long? = null,
    val offlineValidUntil: String? = null,
    val isOnline: Boolean = true,
    val policy: SubscriptionPolicy,
    val entitlements: SubscriptionCapabilities
) {
    val tier: EntitlementTier
        get() = if (isFullAccess) EntitlementTier.FULL else EntitlementTier.BASIC
}

object SubscriptionEntitlement {

    const val MS_PER_DAY = 86_400_000L
    private const val BACKWARD_ROLLBACK_TOLERANCE_MS = 60_000L
    private const val CLOCK_DRIFT_TOLERANCE_MS = 300_000L

    private val SQL_LOCAL_FORMATTER: DateTimeFormatter =
        DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")

    fun parseUtcIsoMs(value: Any?): Long? {
        if (value is Number) {
            val d = value.toDouble()
            return if (d.isFinite()) d.toLong() else null
        }
        val raw = (value as? String)?.trim().orEmpty()
        if (raw.isEmpty()) return null
        raw.toLongOrNull()?.let { return it }

        val isoCandidate = if (raw.contains('T')) {
            raw
        } else if (raw.contains(' ')) {
            val replaced = raw.replace(' ', 'T')
            if (replaced.endsWith("Z", ignoreCase = true) || replaced.indexOf('+', 10) >= 0 || replaced.indexOf('-', 10) >= 0) {
                replaced
            } else {
                "${replaced}Z"
            }
        } else {
            raw
        }

        return runCatching { Instant.parse(isoCandidate).toEpochMilli() }.getOrNull()
            ?: runCatching { OffsetDateTime.parse(isoCandidate).toInstant().toEpochMilli() }.getOrNull()
            ?: runCatching { LocalDateTime.parse(raw, SQL_LOCAL_FORMATTER).toInstant(ZoneOffset.UTC).toEpochMilli() }.getOrNull()
    }

    fun normalizeTimeZone(tz: String?): String {
        val clean = tz?.trim().orEmpty()
        if (clean.isEmpty()) return "UTC"
        return runCatching { ZoneId.of(clean).id }.getOrDefault("UTC")
    }

    fun formatQuotaDay(epochMs: Long = System.currentTimeMillis(), timeZone: String = "UTC"): String {
        val zone = runCatching { ZoneId.of(normalizeTimeZone(timeZone)) }.getOrDefault(ZoneOffset.UTC)
        return Instant.ofEpochMilli(epochMs).atZone(zone).toLocalDate().toString()
    }

    /**
     * Delays mid-day timezone changes until the next local calendar day to prevent quota reset gaming.
     */
    fun resolveEffectiveQuotaTimeZone(
        targetTimeZone: String?,
        savedTzState: QuotaTimeZoneState?,
        nowMs: Long = System.currentTimeMillis()
    ): Pair<String, QuotaTimeZoneState> {
        val targetTz = normalizeTimeZone(targetTimeZone ?: "UTC")
        if (savedTzState == null || savedTzState.activeTimeZone.isBlank()) {
            return targetTz to QuotaTimeZoneState(
                activeTimeZone = targetTz,
                pendingTimeZone = null,
                holdUntilDayInActive = null
            )
        }

        val activeTz = normalizeTimeZone(savedTzState.activeTimeZone)
        val currentDayInActive = formatQuotaDay(nowMs, activeTz)

        if (!savedTzState.pendingTimeZone.isNullOrBlank() && !savedTzState.holdUntilDayInActive.isNullOrBlank()) {
            if (currentDayInActive == savedTzState.holdUntilDayInActive &&
                targetTz == normalizeTimeZone(savedTzState.pendingTimeZone)
            ) {
                return activeTz to savedTzState
            }
            if (currentDayInActive != savedTzState.holdUntilDayInActive) {
                return targetTz to QuotaTimeZoneState(
                    activeTimeZone = targetTz,
                    pendingTimeZone = null,
                    holdUntilDayInActive = null
                )
            }
        }

        if (targetTz != activeTz) {
            return activeTz to QuotaTimeZoneState(
                activeTimeZone = activeTz,
                pendingTimeZone = targetTz,
                holdUntilDayInActive = currentDayInActive
            )
        }

        return activeTz to QuotaTimeZoneState(
            activeTimeZone = activeTz,
            pendingTimeZone = null,
            holdUntilDayInActive = null
        )
    }

    fun evaluateClockTamper(
        anchor: OfflineClockAnchor?,
        elapsedNowMs: Long?,
        wallNowMs: Long,
        bootCount: Int?
    ): ClockTamperEvaluation {
        if (anchor == null) {
            return ClockTamperEvaluation(clockUntrusted = false, evalNowMs = wallNowMs)
        }

        val backwardWallTamper = anchor.lastVerifiedClientMs != null &&
            wallNowMs < anchor.lastVerifiedClientMs - BACKWARD_ROLLBACK_TOLERANCE_MS

        val sameBootMonotonicValid = bootCount != null &&
            anchor.lastVerifiedBootCount != null &&
            bootCount == anchor.lastVerifiedBootCount &&
            elapsedNowMs != null &&
            anchor.lastVerifiedElapsedMs != null &&
            elapsedNowMs >= anchor.lastVerifiedElapsedMs

        if (sameBootMonotonicValid) {
            val elapsedDelta = elapsedNowMs!! - anchor.lastVerifiedElapsedMs!!
            val monotonicEvalMs = anchor.lastVerifiedServerMs + elapsedDelta
            val wallVsMonotonicDrift = if (anchor.lastVerifiedClientMs != null) {
                val wallDelta = wallNowMs - anchor.lastVerifiedClientMs
                abs(wallDelta - elapsedDelta) > CLOCK_DRIFT_TOLERANCE_MS
            } else {
                false
            }
            return ClockTamperEvaluation(
                clockUntrusted = backwardWallTamper || wallVsMonotonicDrift,
                evalNowMs = monotonicEvalMs
            )
        }

        val evalNowMs = if (!backwardWallTamper && anchor.lastVerifiedClientMs != null) {
            anchor.lastVerifiedServerMs + (wallNowMs - anchor.lastVerifiedClientMs).coerceAtLeast(0L)
        } else {
            wallNowMs
        }

        return ClockTamperEvaluation(
            clockUntrusted = backwardWallTamper,
            evalNowMs = evalNowMs
        )
    }

    fun evaluateSubscriptionEntitlement(input: SubscriptionEvaluationInput): SubscriptionEvaluationResult {
        val fallbackAnchor = input.anchor ?: input.subscription?.serverNow?.let { parseUtcIsoMs(it) }?.let { serverMs ->
            OfflineClockAnchor(lastVerifiedServerMs = serverMs, lastVerifiedClientMs = null)
        }
        val clockEval = evaluateClockTamper(
            anchor = fallbackAnchor,
            elapsedNowMs = input.elapsedNowMs,
            wallNowMs = input.wallNowMs,
            bootCount = input.bootCount
        )
        val evalNowMs = clockEval.evalNowMs
        val clockUntrusted = clockEval.clockUntrusted

        if (!input.authenticated) {
            val rawPolicy = input.policyOverride ?: SubscriptionPolicy()
            val policy = rawPolicy.normalized(rawPolicy.enforcementEnabled)
            val guestTz = normalizeTimeZone(input.guestTimeZone ?: input.userTimeZone ?: "UTC")
            val quotaDay = formatQuotaDay(evalNowMs, guestTz)
            val effectiveCap = policy.resolveEffectiveDailyCap(quotaDay)
            val policyWithCap = policy.copy(effectiveDailyFreeCap = effectiveCap)
            val fullAccess = !policyWithCap.enforcementEnabled
            return SubscriptionEvaluationResult(
                authenticated = false,
                legacyUnmigrated = false,
                plan = SubscriptionPlan.FREE,
                planDays = 0,
                status = SubscriptionStatus.GUEST_LOCAL,
                isFullAccess = fullAccess,
                isUnlimited = false,
                enforcementEnabled = policyWithCap.enforcementEnabled,
                needsOnlineVerification = false,
                clockUntrusted = clockUntrusted,
                timeZone = guestTz,
                quotaDay = quotaDay,
                remainingSeconds = 0L,
                daysRemaining = 0,
                policy = policyWithCap,
                entitlements = buildCapabilities(fullAccess, effectiveCap, policyWithCap.maxFreeStage, canSync = false)
            )
        }

        val sub = input.subscription
        // Legacy compatibility: server predating migration 006 returns authenticated user without `subscription`
        if (sub == null) {
            val basePolicy = (input.policyOverride ?: SubscriptionPolicy(enforcementEnabled = false))
                .normalized(fallbackEnforcement = false)
            val tz = normalizeTimeZone(input.userTimeZone ?: "UTC")
            val quotaDay = formatQuotaDay(evalNowMs, tz)
            return SubscriptionEvaluationResult(
                authenticated = true,
                legacyUnmigrated = true,
                plan = SubscriptionPlan.UNLIMITED,
                planDays = null,
                status = SubscriptionStatus.UNLIMITED,
                isFullAccess = true,
                isUnlimited = true,
                enforcementEnabled = false,
                needsOnlineVerification = false,
                clockUntrusted = false,
                timeZone = tz,
                quotaDay = quotaDay,
                remainingSeconds = null,
                daysRemaining = null,
                policy = basePolicy.copy(effectiveDailyFreeCap = basePolicy.dailyFreeCap),
                entitlements = buildCapabilities(isFullAccess = true, effectiveDailyCap = basePolicy.dailyFreeCap, maxFreeStage = 20, canSync = true)
            )
        }

        val rawPolicy = input.policyOverride ?: sub.policy ?: SubscriptionPolicy()
        val fallbackEnforcement = input.policyOverride?.enforcementEnabled
            ?: sub.policy?.enforcementEnabled
            ?: sub.enforcementEnabled
            ?: true
        val policy = rawPolicy.normalized(fallbackEnforcement)

        val (effectiveTz, nextTzState) = resolveEffectiveQuotaTimeZone(
            targetTimeZone = sub.timeZone ?: input.userTimeZone ?: "UTC",
            savedTzState = input.savedTzState,
            nowMs = evalNowMs
        )
        val quotaDay = formatQuotaDay(evalNowMs, effectiveTz)
        val effectiveDailyCap = policy.resolveEffectiveDailyCap(quotaDay)
        val policyWithCap = policy.copy(effectiveDailyFreeCap = effectiveDailyCap)

        val plan = SubscriptionPlan.fromCode(sub.plan)
        val planDays = if (plan == SubscriptionPlan.TRIAL) policyWithCap.trialDays else plan.defaultDays
        val offlineLeaseMs = policyWithCap.offlineLeaseDays.toLong() * MS_PER_DAY
        val lastVerifiedServerMs = fallbackAnchor?.lastVerifiedServerMs
        val subOfflineValidMs = parseUtcIsoMs(sub.offlineValidUntil)

        fun buildResult(
            status: SubscriptionStatus,
            isFullAccess: Boolean,
            isUnlimited: Boolean = false,
            needsOnlineVerification: Boolean = false,
            remainingSeconds: Long? = 0L,
            daysRemaining: Int? = 0,
            planOverride: SubscriptionPlan = plan,
            planDaysOverride: Int? = planDays,
            clockUntrustedOverride: Boolean = clockUntrusted,
            offlineValidUntilOverride: String? = sub.offlineValidUntil
        ): SubscriptionEvaluationResult {
            val effectiveFull = if (!policyWithCap.enforcementEnabled) true else isFullAccess
            return SubscriptionEvaluationResult(
                authenticated = true,
                legacyUnmigrated = false,
                plan = planOverride,
                planDays = planDaysOverride,
                status = status,
                isFullAccess = effectiveFull,
                isUnlimited = isUnlimited,
                enforcementEnabled = policyWithCap.enforcementEnabled,
                needsOnlineVerification = needsOnlineVerification,
                clockUntrusted = clockUntrustedOverride,
                timeZone = effectiveTz,
                serverTimeZone = sub.timeZone,
                nextTzState = nextTzState,
                quotaDay = quotaDay,
                remainingSeconds = remainingSeconds,
                daysRemaining = daysRemaining,
                startedAt = sub.startedAt,
                expiresAt = sub.expiresAt,
                pausedAt = sub.pausedAt,
                pausedRemainingSeconds = sub.pausedRemainingSeconds,
                offlineValidUntil = offlineValidUntilOverride,
                isOnline = input.isOnline,
                policy = policyWithCap,
                entitlements = buildCapabilities(effectiveFull, effectiveDailyCap, policyWithCap.maxFreeStage, canSync = true)
            )
        }

        if (!policyWithCap.enforcementEnabled) {
            val serverStatus = SubscriptionStatus.fromString(sub.status, SubscriptionStatus.UNLIMITED)
            val isUnlim = serverStatus == SubscriptionStatus.UNLIMITED || plan == SubscriptionPlan.UNLIMITED
            return buildResult(
                status = serverStatus,
                isFullAccess = true,
                isUnlimited = isUnlim,
                remainingSeconds = null,
                daysRemaining = sub.daysRemaining
            )
        }

        val isActiveAdmin = input.userRole.equals("admin", ignoreCase = true) &&
            input.userStatus.equals("active", ignoreCase = true)

        if (isActiveAdmin) {
            return buildResult(
                status = SubscriptionStatus.UNLIMITED,
                isFullAccess = true,
                isUnlimited = true,
                needsOnlineVerification = false,
                remainingSeconds = null,
                daysRemaining = null,
                planOverride = SubscriptionPlan.UNLIMITED,
                planDaysOverride = null,
                clockUntrustedOverride = false,
                offlineValidUntilOverride = null
            )
        }

        if (plan == SubscriptionPlan.UNLIMITED) {
            val leaseDeadlineMs = subOfflineValidMs ?: lastVerifiedServerMs?.plus(offlineLeaseMs)
            val offlineBlocked = !input.isOnline && (
                clockUntrusted || (leaseDeadlineMs != null && evalNowMs > leaseDeadlineMs)
            )
            return buildResult(
                status = SubscriptionStatus.UNLIMITED,
                isFullAccess = !offlineBlocked,
                isUnlimited = true,
                needsOnlineVerification = offlineBlocked,
                remainingSeconds = null,
                daysRemaining = null
            )
        }

        if (sub.status.equals("PAUSED", ignoreCase = true) || !sub.pausedAt.isNullOrBlank()) {
            val pausedSec = (sub.pausedRemainingSeconds ?: 0L).coerceAtLeast(0L)
            val pausedDays = if (pausedSec > 0L) ceil(pausedSec / 86_400.0).toInt() else 0
            return buildResult(
                status = SubscriptionStatus.PAUSED,
                isFullAccess = false,
                remainingSeconds = pausedSec,
                daysRemaining = pausedDays
            )
        }

        if (plan == SubscriptionPlan.FREE) {
            return buildResult(
                status = SubscriptionStatus.FREE,
                isFullAccess = false,
                remainingSeconds = 0L,
                daysRemaining = 0
            )
        }

        val expiresAtMs = parseUtcIsoMs(sub.expiresAt)
            ?: return buildResult(
                status = SubscriptionStatus.INVALID,
                isFullAccess = false,
                remainingSeconds = 0L,
                daysRemaining = 0
            )

        val remMs = expiresAtMs - evalNowMs
        if (remMs <= 0L) {
            return buildResult(
                status = SubscriptionStatus.EXPIRED,
                isFullAccess = false,
                remainingSeconds = 0L,
                daysRemaining = 0
            )
        }

        val remSeconds = remMs / 1000L
        val daysRemaining = ceil(remSeconds / 86_400.0).toInt()
        val soonThresholdSeconds = policyWithCap.expiringSoonHours.toLong() * 3600L
        val resolvedStatus = if (remSeconds <= soonThresholdSeconds) {
            SubscriptionStatus.EXPIRING_SOON
        } else {
            SubscriptionStatus.ACTIVE
        }

        val anchorLeaseMs = if (lastVerifiedServerMs != null) {
            minOf(expiresAtMs, lastVerifiedServerMs + offlineLeaseMs)
        } else {
            expiresAtMs
        }
        val leaseDeadlineMs = if (subOfflineValidMs != null) {
            minOf(expiresAtMs, subOfflineValidMs)
        } else {
            anchorLeaseMs
        }

        if (!input.isOnline && (clockUntrusted || evalNowMs > leaseDeadlineMs)) {
            return buildResult(
                status = resolvedStatus,
                isFullAccess = false,
                needsOnlineVerification = true,
                remainingSeconds = remSeconds,
                daysRemaining = daysRemaining
            )
        }

        return buildResult(
            status = resolvedStatus,
            isFullAccess = true,
            needsOnlineVerification = false,
            remainingSeconds = remSeconds,
            daysRemaining = daysRemaining
        )
    }

    private fun buildCapabilities(
        isFullAccess: Boolean,
        effectiveDailyCap: Int,
        maxFreeStage: Int,
        canSync: Boolean
    ): SubscriptionCapabilities = if (isFullAccess) {
        SubscriptionCapabilities(
            maxDailyReviews = null,
            maxNewPublicStage = 20,
            canActivateFsrs = true,
            canContinueFsrs = true,
            canSync = canSync,
            canBatchImport = true
        )
    } else {
        SubscriptionCapabilities(
            maxDailyReviews = effectiveDailyCap.coerceAtLeast(1),
            maxNewPublicStage = maxFreeStage.coerceIn(1, 20),
            canActivateFsrs = false,
            canContinueFsrs = true,
            canSync = canSync,
            canBatchImport = false
        )
    }

    fun isConceptEntitled(
        conceptId: String,
        scope: String,
        isFullAccess: Boolean,
        maxNewPublicStage: Int,
        practicedConceptIds: Set<String>,
        stageResolver: (String) -> Int?
    ): Boolean {
        if (isFullAccess) return true
        if (scope == "personal") return true
        if (conceptId in practicedConceptIds) return true
        val boundedMax = maxNewPublicStage.coerceIn(1, 20)
        val stage = stageResolver(conceptId) ?: return false
        return stage in 1..boundedMax
    }

    fun classifyReviewStopReason(
        isFullAccess: Boolean,
        remainingQuota: Int?,
        entitledPoolCount: Int,
        preEntitlementPoolCount: Int,
        filtersActive: Boolean = false,
        overallDueCount: Int = 0
    ): ReviewStopReason {
        if (!isFullAccess && remainingQuota != null && remainingQuota <= 0) {
            return ReviewStopReason.DAILY_QUOTA_REACHED
        }
        if (entitledPoolCount == 0 && preEntitlementPoolCount > 0) {
            return ReviewStopReason.STAGE_LOCKED_NO_NEW
        }
        if (entitledPoolCount == 0 && filtersActive && overallDueCount > 0) {
            return ReviewStopReason.FILTER_EXCLUDED_ALL
        }
        return ReviewStopReason.QUEUE_EMPTY
    }
}
