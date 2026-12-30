package com.manidigit.yadin.domain.subscription

import java.time.Instant
import org.junit.Assert.*
import org.junit.Test

class ReviewQuotaRegressionTest {
    private val midnight = Instant.parse("2026-12-13T00:00:00Z").toEpochMilli()
    private fun state(plan: String = "free", used: Int = 0, admin: Boolean = false,
                      now: Long = midnight - 60000, online: Boolean = true,
                      paused: Boolean = false) = SubscriptionUiState(
        SubscriptionEntitlement.evaluateSubscriptionEntitlement(
            SubscriptionEvaluationInput(
                authenticated = true, userRole = if (admin) "admin" else "user",
                userStatus = "active", userTimeZone = "UTC", wallNowMs = now, isOnline = online,
                subscription = SubscriptionSnapshot(plan = plan, status = if (paused) "PAUSED" else "ACTIVE",
                    expiresAt = Instant.ofEpochMilli(midnight).toString(),
                    offlineValidUntil = Instant.ofEpochMilli(midnight).toString(),
                    policy = SubscriptionPolicy())
            )
        ), used
    )

    @Test fun activeAccountsNeverHitBasicCap() {
        for (s in listOf(state(admin = true), state("unlimited", 20)) +
            listOf("trial", "1m", "3m", "6m", "12m").map { state(it, 25) }) {
            assertTrue(s.isFullAccess)
            assertNull(s.remainingDailyQuota)
            assertFalse(s.isQuotaExhausted)
        }
        assertTrue(state("1m").isExpiringSoon)
    }

    @Test fun freeAndPausedUseOnlyTheirActualCap() {
        assertFalse(state(used = 0).isQuotaExhausted)
        assertEquals(1, state(used = 19).remainingDailyQuota)
        assertTrue(state(used = 20).isQuotaExhausted)
        assertTrue(state("1m", 23, paused = true).isQuotaExhausted)
    }

    @Test fun expiryAndNewDayAreReevaluated() {
        val after = state("trial", now = midnight)
        assertTrue(after.isBasic)
        assertNotEquals(state("trial").quotaDay, after.quotaDay)
        assertFalse(after.isQuotaExhausted)
    }

    @Test fun offlineLeaseAndReconnect() {
        val regularOfflineGrace = state("unlimited", online = false)
        assertFalse(regularOfflineGrace.isQuotaExhausted)
        assertTrue(regularOfflineGrace.isOfflineGraceActive)
        assertFalse(regularOfflineGrace.isOfflineExpired)

        val regularOfflineExpired = state("unlimited", 20, now = midnight + 1000, online = false)
        assertTrue(regularOfflineExpired.isQuotaExhausted)
        assertTrue(regularOfflineExpired.isOfflineExpired)
        assertFalse(regularOfflineExpired.isOfflineGraceActive)

        assertFalse(state("unlimited", 20, now = midnight + 1000).isQuotaExhausted)
    }

    @Test fun activeAdminExemptFromOfflineAndClockDrift() {
        val adminOfflineEval = SubscriptionEntitlement.evaluateSubscriptionEntitlement(
            SubscriptionEvaluationInput(
                authenticated = true,
                userRole = "admin",
                userStatus = "active",
                userTimeZone = "UTC",
                wallNowMs = midnight + 86_400_000L,
                isOnline = false,
                anchor = OfflineClockAnchor(
                    lastVerifiedServerMs = midnight - 60_000L,
                    lastVerifiedClientMs = midnight + 10_000_000L,
                    lastVerifiedElapsedMs = 5_000L,
                    lastVerifiedBootCount = 1
                ),
                elapsedNowMs = 1_000L,
                bootCount = 1,
                subscription = SubscriptionSnapshot(
                    plan = "free",
                    status = "UNLIMITED",
                    expiresAt = null,
                    offlineValidUntil = Instant.ofEpochMilli(midnight).toString(),
                    policy = SubscriptionPolicy()
                )
            )
        )
        val adminState = SubscriptionUiState(adminOfflineEval, usedDailyReviews = 50)
        assertEquals(SubscriptionPlan.UNLIMITED, adminOfflineEval.plan)
        assertEquals(SubscriptionStatus.UNLIMITED, adminOfflineEval.status)
        assertTrue(adminState.isFullAccess)
        assertFalse(adminOfflineEval.needsOnlineVerification)
        assertFalse(adminOfflineEval.clockUntrusted)
        assertFalse(adminState.isOfflineExpired)
        assertFalse(adminState.isOfflineGraceActive)
        assertFalse(adminState.isQuotaExhausted)
        assertNull(adminState.remainingDailyQuota)
    }

    @Test fun guestAndCustomPolicy() {
        val eval = SubscriptionEntitlement.evaluateSubscriptionEntitlement(
            SubscriptionEvaluationInput(authenticated = false, policyOverride = SubscriptionPolicy(dailyFreeCap = 7)))
        assertFalse(SubscriptionUiState(eval, 6).isQuotaExhausted)
        assertTrue(SubscriptionUiState(eval, 7).isQuotaExhausted)
        assertFalse(SubscriptionUiState.unrestrictedDefault().isQuotaExhausted)
    }

    @Test fun classifyStopReasonDistinguishesFilterFromEmptyQueue() {
        assertEquals(
            ReviewStopReason.FILTER_EXCLUDED_ALL,
            SubscriptionEntitlement.classifyReviewStopReason(
                isFullAccess = true,
                remainingQuota = null,
                entitledPoolCount = 0,
                preEntitlementPoolCount = 0,
                filtersActive = true,
                overallDueCount = 5
            )
        )
        assertEquals(
            ReviewStopReason.QUEUE_EMPTY,
            SubscriptionEntitlement.classifyReviewStopReason(
                isFullAccess = true,
                remainingQuota = null,
                entitledPoolCount = 0,
                preEntitlementPoolCount = 0,
                filtersActive = true,
                overallDueCount = 0
            )
        )
        assertEquals(
            ReviewStopReason.STAGE_LOCKED_NO_NEW,
            SubscriptionEntitlement.classifyReviewStopReason(
                isFullAccess = false,
                remainingQuota = 10,
                entitledPoolCount = 0,
                preEntitlementPoolCount = 3,
                filtersActive = true,
                overallDueCount = 5
            )
        )
    }
}
