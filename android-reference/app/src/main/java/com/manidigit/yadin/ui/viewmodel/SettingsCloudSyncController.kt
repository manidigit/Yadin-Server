package com.manidigit.yadin.ui.viewmodel

import android.app.Application
import android.content.Context
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import com.manidigit.yadin.R
import com.manidigit.yadin.data.remote.CloudApiClient
import com.manidigit.yadin.data.remote.CloudApiException
import com.manidigit.yadin.data.remote.CloudAuthStore
import com.manidigit.yadin.data.remote.CloudSyncState
import com.manidigit.yadin.data.sync.CloudSyncManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.io.IOException
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

internal class SettingsCloudSyncController(
    private val application: Application,
    private val scopeProvider: () -> CoroutineScope,
    private val cloudAuthStore: CloudAuthStore?,
    private val cloudApiClient: CloudApiClient?,
    private val cloudSyncManager: CloudSyncManager?
) {
    private val _cloudSyncState = MutableStateFlow<CloudSyncState>(CloudSyncState.Idle)
    val cloudSyncState: StateFlow<CloudSyncState> = _cloudSyncState.asStateFlow()

    private val _googleClientId = MutableStateFlow<String?>(null)
    val googleClientId: StateFlow<String?> = _googleClientId.asStateFlow()

    fun loadCloudAuthConfig() {
        val api = cloudApiClient ?: return
        scopeProvider().launch {
            runCatching { api.fetchAuthConfig() }
                .onSuccess { cfg ->
                    _googleClientId.value = if (cfg.googleEnabled) cfg.googleClientId else null
                }
        }
    }

    suspend fun resolveGoogleClientIdForSignIn(): Result<String?> {
        val cached = _googleClientId.value?.takeIf { it.isNotBlank() }
        if (cached != null) {
            return Result.success(cached)
        }
        val api = cloudApiClient ?: return Result.success(null)
        return runCatching {
            val cfg = api.fetchAuthConfig()
            val resolved = if (cfg.googleEnabled) cfg.googleClientId else null
            _googleClientId.value = resolved
            resolved
        }
    }

    fun loginToCloud(
        identifier: String,
        password: String,
        onSyncDataChanged: (() -> Unit)? = null
    ) {
        val api = cloudApiClient ?: return
        authenticateAndSync(onSyncDataChanged) {
            api.login(identifier, password)
        }
    }

    fun loginToCloudWithGoogle(
        idToken: String,
        onSyncDataChanged: (() -> Unit)? = null
    ) {
        val api = cloudApiClient ?: return
        authenticateAndSync(onSyncDataChanged) {
            api.loginWithGoogle(idToken)
        }
    }

    fun reportCloudAuthError(message: String) {
        val current = _cloudSyncState.value
        if (current !is CloudSyncState.Authenticating && current !is CloudSyncState.Syncing) {
            _cloudSyncState.value = CloudSyncState.Error(message = message)
        }
    }

    private fun authenticateAndSync(
        onSyncDataChanged: (() -> Unit)?,
        authenticate: suspend () -> Unit
    ) {
        val syncManager = cloudSyncManager
        val current = _cloudSyncState.value
        if (current is CloudSyncState.Authenticating || current is CloudSyncState.Syncing) return

        scopeProvider().launch {
            _cloudSyncState.value = CloudSyncState.Authenticating
            try {
                authenticate()
                if (syncManager != null) {
                    _cloudSyncState.value = CloudSyncState.Syncing()
                    val syncResult = syncManager.syncNow()
                    syncResult.fold(
                        onSuccess = { summary ->
                            _cloudSyncState.value = CloudSyncState.Success(
                                pushedCount = summary.pushedCount,
                                pulledCount = summary.pulledCount,
                                syncedAtIso = summary.syncedAtIso,
                                remainingPendingCount = summary.remainingPendingCount
                            )
                            onSyncDataChanged?.invoke()
                        },
                        onFailure = { err ->
                            _cloudSyncState.value = CloudSyncState.Error(
                                message = mapCloudSyncError(application, err),
                                isAuthExpired = (err as? CloudApiException)?.httpStatus == 401
                            )
                        }
                    )
                } else {
                    _cloudSyncState.value = CloudSyncState.Success(0, 0)
                    onSyncDataChanged?.invoke()
                }
            } catch (e: Exception) {
                _cloudSyncState.value = CloudSyncState.Error(
                    message = mapCloudSyncError(application, e),
                    isAuthExpired = (e as? CloudApiException)?.httpStatus == 401
                )
            }
        }
    }

    fun syncCloudNow(onSyncDataChanged: (() -> Unit)? = null) {
        val syncManager = cloudSyncManager ?: return
        if (cloudAuthStore?.currentSession == null) return
        val current = _cloudSyncState.value
        if (current is CloudSyncState.Authenticating || current is CloudSyncState.Syncing) return

        scopeProvider().launch {
            _cloudSyncState.value = CloudSyncState.Syncing()
            val result = syncManager.syncNow(forceFullProgressEnqueue = false)
            result.fold(
                onSuccess = { summary ->
                    _cloudSyncState.value = CloudSyncState.Success(
                        pushedCount = summary.pushedCount,
                        pulledCount = summary.pulledCount,
                        syncedAtIso = summary.syncedAtIso,
                        remainingPendingCount = summary.remainingPendingCount
                    )
                    onSyncDataChanged?.invoke()
                },
                onFailure = { err ->
                    _cloudSyncState.value = CloudSyncState.Error(
                        message = mapCloudSyncError(application, err),
                        isAuthExpired = (err as? CloudApiException)?.httpStatus == 401
                    )
                }
            )
        }
    }

    /**
     * همگام‌سازی بی‌صدا در پس‌زمینه (بدون نمایش خطای آفلاین به کاربر).
     */
    fun syncCloudSilently(onSyncDataChanged: (() -> Unit)? = null) {
        val syncManager = cloudSyncManager ?: return
        if (cloudAuthStore?.currentSession == null) return
        val current = _cloudSyncState.value
        if (current is CloudSyncState.Authenticating || current is CloudSyncState.Syncing) return

        scopeProvider().launch {
            val result = syncManager.syncNow(forceFullProgressEnqueue = false)
            result.onSuccess {
                onSyncDataChanged?.invoke()
            }
        }
    }

    fun syncCloudAfterRestore(onSyncDataChanged: (() -> Unit)? = null) {
        val syncManager = cloudSyncManager ?: return
        if (cloudAuthStore?.currentSession == null) return
        val current = _cloudSyncState.value
        if (current is CloudSyncState.Authenticating || current is CloudSyncState.Syncing) return

        scopeProvider().launch {
            val result = syncManager.syncNow(forceFullProgressEnqueue = true)
            result.onSuccess {
                onSyncDataChanged?.invoke()
            }
        }
    }

    fun logoutFromCloud() {
        val api = cloudApiClient ?: return
        scopeProvider().launch {
            cloudSyncManager?.onLogout()
            api.logout()
            runCatching {
                CredentialManager.create(application).clearCredentialState(ClearCredentialStateRequest())
            }
            _cloudSyncState.value = CloudSyncState.Idle
        }
    }

    fun dismissCloudSyncState() {
        val current = _cloudSyncState.value
        if (current !is CloudSyncState.Authenticating && current !is CloudSyncState.Syncing) {
            _cloudSyncState.value = CloudSyncState.Idle
        }
    }

    private fun mapCloudSyncError(context: Context, error: Throwable): String {
        return when (error) {
            is UnknownHostException, is SocketTimeoutException, is SocketException, is IOException ->
                context.getString(R.string.cloud_sync_err_offline)
            is CloudApiException -> when {
                error.errorCode.equals("INVALID_CREDENTIALS", ignoreCase = true) ->
                    context.getString(R.string.cloud_sync_err_invalid_credentials)
                error.errorCode.equals("ACCOUNT_DISABLED", ignoreCase = true) ->
                    context.getString(R.string.cloud_sync_err_account_disabled)
                error.errorCode.equals("GOOGLE_ACCOUNT_CONFLICT", ignoreCase = true) ->
                    context.getString(R.string.cloud_google_err_conflict)
                error.errorCode.equals("INVALID_GOOGLE_TOKEN", ignoreCase = true) ->
                    context.getString(R.string.cloud_google_err_invalid_token)
                error.errorCode.equals("GOOGLE_AUTH_DISABLED", ignoreCase = true) ||
                    error.errorCode.equals("MIGRATION_REQUIRED", ignoreCase = true) ->
                    context.getString(R.string.cloud_google_err_disabled)
                error.httpStatus == 401 ->
                    context.getString(R.string.cloud_sync_err_session_expired)
                error.httpStatus == 429 ->
                    context.getString(R.string.cloud_sync_err_rate_limited)
                else ->
                    context.getString(R.string.cloud_sync_err_generic_fmt, error.message.ifBlank { error.errorCode })
            }
            else ->
                context.getString(R.string.cloud_sync_err_generic_fmt, error.message ?: "Unknown")
        }
    }
}
