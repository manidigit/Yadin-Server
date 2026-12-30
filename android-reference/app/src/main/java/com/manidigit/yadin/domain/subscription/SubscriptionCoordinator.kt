package com.manidigit.yadin.domain.subscription

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.remote.CloudAccountSession
import com.manidigit.yadin.data.remote.CloudApiClient
import com.manidigit.yadin.data.remote.CloudAuthStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.util.TimeZone

data class SubscriptionUiState(
    val evaluation: SubscriptionEvaluationResult,
    val usedDailyReviews: Int = 0,
    val isRefreshing: Boolean = false,
    val errorMessage: String? = null
) {
    val isFullAccess: Boolean get() = evaluation.isFullAccess
    val tier: EntitlementTier get() = evaluation.tier
    val quotaDay: String get() = evaluation.quotaDay
    val maxDailyReviews: Int? get() = evaluation.entitlements.maxDailyReviews
    val remainingDailyQuota: Int?
        get() = evaluation.entitlements.maxDailyReviews?.let { (it - usedDailyReviews).coerceAtLeast(0) }
    val maxNewPublicStage: Int get() = evaluation.entitlements.maxNewPublicStage
    val canActivateFsrs: Boolean get() = evaluation.entitlements.canActivateFsrs
    val canContinueFsrs: Boolean get() = evaluation.entitlements.canContinueFsrs
    val canSync: Boolean get() = evaluation.entitlements.canSync
    val canBatchImport: Boolean get() = evaluation.entitlements.canBatchImport
    val isBasic: Boolean get() = !isFullAccess
    val maxFreeStage: Int get() = maxNewPublicStage
    val dailyQuotaUsed: Int get() = usedDailyReviews
    val dailyQuotaLimit: Int get() = maxDailyReviews ?: evaluation.policy.effectiveDailyFreeCap ?: evaluation.policy.dailyFreeCap
    val isQuotaExhausted: Boolean get() = isBasic && remainingDailyQuota == 0
    val daysRemaining: Int? get() = evaluation.daysRemaining
    val isExpiringSoon: Boolean get() = evaluation.status == SubscriptionStatus.EXPIRING_SOON
    val isOfflineExpired: Boolean get() = evaluation.needsOnlineVerification
    val isOfflineGraceActive: Boolean
        get() = !evaluation.isOnline &&
            !evaluation.needsOnlineVerification &&
            evaluation.isFullAccess &&
            evaluation.offlineValidUntil != null
    val offlineGraceDaysRemaining: Int?
        get() {
            val validUntilMs = SubscriptionEntitlement.parseUtcIsoMs(evaluation.offlineValidUntil) ?: return null
            val remainingMs = validUntilMs - System.currentTimeMillis()
            return if (remainingMs <= 0L) 0 else kotlin.math.ceil(remainingMs / SubscriptionEntitlement.MS_PER_DAY.toDouble()).toInt()
        }

    companion object {
        fun unrestrictedDefault(): SubscriptionUiState {
            val eval = SubscriptionEntitlement.evaluateSubscriptionEntitlement(
                SubscriptionEvaluationInput(
                    authenticated = false,
                    policyOverride = SubscriptionPolicy(enforcementEnabled = false)
                )
            )
            return SubscriptionUiState(evaluation = eval, usedDailyReviews = 0)
        }
    }
}

/**
 * هماهنگ‌کننده مرکزی اعتبارسنجی سطح اشتراک، سقف مرور روزانه و مجوز دسترسی‌های برنامه.
 */
class SubscriptionCoordinator(
    private val context: Context,
    private val scope: CoroutineScope,
    private val cloudAuthStore: CloudAuthStore,
    private val cloudApiClient: CloudApiClient,
    private val reviewSessionDao: ReviewSessionDao
) {

    private val connectivityManager =
        context.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager

    private val _isOnline = MutableStateFlow(checkOnlineNow())

    private val _isRefreshing = MutableStateFlow(false)
    private val _errorMessage = MutableStateFlow<String?>(null)

    private var isSyncingTimeZone = false

    private fun checkOnlineNow(): Boolean {
        val cm = connectivityManager ?: return false
        return try {
            val activeNet = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(activeNet) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        } catch (_: SecurityException) {
            // Network visibility can be restricted at startup or after onLost.
            false
        }
    }

    init {
        runCatching {
            connectivityManager?.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    val reconnecting = !_isOnline.value
                    _isOnline.value = true
                    if (reconnecting) refreshAndSyncOnResume()
                }

                override fun onLost(network: Network) {
                    _isOnline.value = checkOnlineNow()
                }
            })
        }
    }

    private val tickerFlow = flow {
        while (true) {
            emit(Unit)
            delay(30_000L)
        }
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    val uiState: StateFlow<SubscriptionUiState> = combine(
        cloudAuthStore.sessionFlow,
        cloudAuthStore.appPolicyFlow,
        cloudAuthStore.clockAnchorFlow,
        cloudAuthStore.quotaTzStateFlow,
        _isOnline
    ) { session, policy, anchor, tzState, online ->
        // Re-read wall and monotonic clocks even if account and connectivity are unchanged.
        { evaluateInternal(session, policy, anchor, tzState, online) }
    }.combine(tickerFlow) { evaluate, _ ->
        evaluate()
    }.flatMapLatest { eval ->
        reviewSessionDao.countUniqueBasicReviewsForQuotaDayFlow(eval.quotaDay).map { used ->
            eval to used
        }
    }.combine(_isRefreshing) { (eval, used), refreshing ->
        Triple(eval, used, refreshing)
    }.combine(_errorMessage) { (eval, used, refreshing), errorMsg ->
        SubscriptionUiState(
            evaluation = eval,
            usedDailyReviews = used,
            isRefreshing = refreshing,
            errorMessage = errorMsg
        )
    }.stateIn(
        scope,
        SharingStarted.Eagerly,
        SubscriptionUiState.unrestrictedDefault()
    )

    private fun evaluateInternal(
        session: CloudAccountSession?,
        policyOverride: SubscriptionPolicy?,
        anchor: OfflineClockAnchor?,
        savedTzState: QuotaTimeZoneState?,
        online: Boolean
    ): SubscriptionEvaluationResult {
        val input = SubscriptionEvaluationInput(
            authenticated = session != null,
            userRole = session?.user?.role,
            userStatus = session?.user?.status,
            userTimeZone = session?.user?.timeZone,
            subscription = session?.user?.subscription,
            policyOverride = policyOverride,
            isOnline = online,
            anchor = anchor,
            elapsedNowMs = cloudAuthStore.readElapsedRealtimeMs(),
            wallNowMs = System.currentTimeMillis(),
            bootCount = cloudAuthStore.readBootCount(),
            savedTzState = savedTzState,
            guestTimeZone = cloudAuthStore.getOrInitGuestTimeZone()
        )
        val res = SubscriptionEntitlement.evaluateSubscriptionEntitlement(input)
        if (res.nextTzState != null && res.nextTzState != cloudAuthStore.currentQuotaTzState) {
            cloudAuthStore.saveQuotaTimeZoneState(res.nextTzState, session?.user?.id)
        }
        return res
    }

    suspend fun currentEvaluation(): SubscriptionUiState {
        val session = cloudAuthStore.currentSession
        val policy = cloudAuthStore.currentAppPolicy
        val anchor = cloudAuthStore.currentClockAnchor
        val tzState = cloudAuthStore.currentQuotaTzState
        val online = _isOnline.value
        val eval = evaluateInternal(session, policy, anchor, tzState, online)
        val used = reviewSessionDao.countUniqueBasicReviewsForQuotaDay(eval.quotaDay)
        return SubscriptionUiState(
            evaluation = eval,
            usedDailyReviews = used,
            isRefreshing = _isRefreshing.value,
            errorMessage = _errorMessage.value
        )
    }

    fun refreshAndSyncOnResume() {
        val session = cloudAuthStore.currentSession ?: return
        if (!_isOnline.value) return
        scope.launch(Dispatchers.IO) {
            runCatching {
                cloudApiClient.fetchMe()
            }
            val currentDeviceTz = SubscriptionEntitlement.normalizeTimeZone(TimeZone.getDefault().id)
            val userTz = SubscriptionEntitlement.normalizeTimeZone(session.user.timeZone)
            if (currentDeviceTz != userTz && !isSyncingTimeZone) {
                isSyncingTimeZone = true
                runCatching {
                    cloudApiClient.updateTimeZone(TimeZone.getDefault().id)
                }
                isSyncingTimeZone = false
            }
        }
    }

    fun refreshSubscriptionManual(onFinished: ((Boolean) -> Unit)? = null) {
        if (_isRefreshing.value) return
        _isRefreshing.value = true
        _errorMessage.value = null
        scope.launch(Dispatchers.IO) {
            var success = false
            try {
                if (cloudAuthStore.currentSession != null) {
                    cloudApiClient.fetchMe()
                    val currentDeviceTz = SubscriptionEntitlement.normalizeTimeZone(TimeZone.getDefault().id)
                    val userTz = SubscriptionEntitlement.normalizeTimeZone(cloudAuthStore.currentSession?.user?.timeZone)
                    if (currentDeviceTz != userTz) {
                        cloudApiClient.updateTimeZone(TimeZone.getDefault().id)
                    }
                }
                success = true
            } catch (e: Exception) {
                _errorMessage.value = e.message ?: "Network error"
            } finally {
                _isRefreshing.value = false
                onFinished?.invoke(success)
            }
        }
    }

    fun clearErrorMessage() {
        _errorMessage.value = null
    }
}
