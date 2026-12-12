package com.manidigit.yadin.data.remote

import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.manidigit.yadin.domain.subscription.OfflineClockAnchor
import com.manidigit.yadin.domain.subscription.QuotaTimeZoneState
import com.manidigit.yadin.domain.subscription.SubscriptionEntitlement
import com.manidigit.yadin.domain.subscription.SubscriptionPolicy
import com.manidigit.yadin.domain.subscription.SubscriptionSnapshot
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.security.KeyStore
import java.util.TimeZone
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * مخزن امن نگهداری نشست حساب کاربری ابری یادین.
 *
 * اصول امنیتی:
 * - توکن‌های دسترسی (Access Token) و بازیابی (Refresh Token) پیش از ذخیره در SharedPreferences خصوصی،
 *   با کلید سخت‌افزاری AES-256-GCM درون Android Keystore رمزنگاری می‌شوند.
 * - شناسه پایدار دستگاه (`deviceUuid`) یک‌بار تولید شده و برای تفکیک دستگاه‌ها روی سرور استفاده می‌شود.
 * - آدرس سرور منحصراً HTTPS مجاز است و پیش‌فرض روی سرور رسمی یادین قرار دارد.
 */
class CloudAuthStore(context: Context) {

    companion object {
        const val DEFAULT_API_BASE_URL = "https://yadin.manico.es/yadin/api/v1"

        private const val PREFS_NAME = "yadin_cloud_auth_secure"
        private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
        private const val KEY_ALIAS = "yadin_cloud_token_aes_v1"
        private const val AES_TRANSFORMATION = "AES/GCM/NoPadding"
        private const val GCM_TAG_BITS = 128

        private const val KEY_DEVICE_UUID = "device_uuid"
        private const val KEY_BASE_URL = "base_url"
        private const val KEY_ACCESS_TOKEN_ENC = "access_token_enc"
        private const val KEY_REFRESH_TOKEN_ENC = "refresh_token_enc"
        private const val KEY_USER_ID = "user_id"
        private const val KEY_USERNAME = "username"
        private const val KEY_EMAIL = "email"
        private const val KEY_DISPLAY_NAME = "display_name"
        private const val KEY_ROLE = "role"
        private const val KEY_STATUS = "status"
        private const val KEY_TIME_ZONE = "user_time_zone"
        private const val KEY_SUBSCRIPTION_JSON = "user_subscription_json"
        private const val KEY_APP_POLICY_JSON = "app_subscription_policy_json"
        private const val KEY_CLOCK_ANCHOR_PREFIX = "clock_anchor_"
        private const val KEY_QUOTA_TZ_PREFIX = "quota_tz_state_"
        private const val KEY_GUEST_TZ = "guest_initial_time_zone"
    }

    private val appContext = context.applicationContext
    private val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private val _session = MutableStateFlow<CloudAccountSession?>(loadSessionInternal())
    val sessionFlow: StateFlow<CloudAccountSession?> = _session.asStateFlow()

    private val _appPolicy = MutableStateFlow<SubscriptionPolicy?>(loadAppPolicyInternal())
    val appPolicyFlow: StateFlow<SubscriptionPolicy?> = _appPolicy.asStateFlow()

    private val _clockAnchor = MutableStateFlow<OfflineClockAnchor?>(
        _session.value?.user?.id?.let { loadClockAnchorInternal(it) }
    )
    val clockAnchorFlow: StateFlow<OfflineClockAnchor?> = _clockAnchor.asStateFlow()

    private val _quotaTzState = MutableStateFlow<QuotaTimeZoneState?>(
        _session.value?.user?.id?.let { loadQuotaTzStateInternal(it) }
    )
    val quotaTzStateFlow: StateFlow<QuotaTimeZoneState?> = _quotaTzState.asStateFlow()

    val currentSession: CloudAccountSession?
        get() = _session.value

    val currentAppPolicy: SubscriptionPolicy?
        get() = _appPolicy.value

    val currentClockAnchor: OfflineClockAnchor?
        get() = _clockAnchor.value

    val currentQuotaTzState: QuotaTimeZoneState?
        get() = _quotaTzState.value

    fun getOrCreateDeviceUuid(): String {
        val existing = prefs.getString(KEY_DEVICE_UUID, null)?.trim()
        if (!existing.isNullOrEmpty()) return existing
        val created = UUID.randomUUID().toString()
        prefs.edit().putString(KEY_DEVICE_UUID, created).apply()
        return created
    }

    fun getOrInitGuestTimeZone(): String {
        val existing = prefs.getString(KEY_GUEST_TZ, null)?.trim()
        if (!existing.isNullOrEmpty()) return SubscriptionEntitlement.normalizeTimeZone(existing)
        val systemTz = SubscriptionEntitlement.normalizeTimeZone(TimeZone.getDefault().id)
        prefs.edit().putString(KEY_GUEST_TZ, systemTz).apply()
        return systemTz
    }

    fun getApiBaseUrl(): String {
        val saved = prefs.getString(KEY_BASE_URL, null)?.trim()?.trimEnd('/')
        return if (!saved.isNullOrEmpty() && saved.startsWith("https://", ignoreCase = true)) {
            saved
        } else {
            DEFAULT_API_BASE_URL
        }
    }

    fun saveSession(
        user: CloudUser,
        accessToken: String,
        refreshToken: String,
        baseUrl: String = getApiBaseUrl()
    ): CloudAccountSession {
        val safeBase = if (baseUrl.trim().startsWith("https://", ignoreCase = true)) {
            baseUrl.trim().trimEnd('/')
        } else {
            DEFAULT_API_BASE_URL
        }
        val previousUserId = prefs.getString(KEY_USER_ID, null)?.trim()
        val switchingUser = !previousUserId.isNullOrBlank() && previousUserId != user.id

        val deviceUuid = getOrCreateDeviceUuid()
        val encAccess = encryptToken(accessToken)
        val encRefresh = encryptToken(refreshToken)
        val subJson = user.subscription?.let {
            SimpleJson.stringify(CloudJsonCodec.serializeSubscriptionSnapshot(it))
        }

        val editor = prefs.edit()
            .putString(KEY_BASE_URL, safeBase)
            .putString(KEY_ACCESS_TOKEN_ENC, encAccess)
            .putString(KEY_REFRESH_TOKEN_ENC, encRefresh)
            .putString(KEY_USER_ID, user.id)
            .putString(KEY_USERNAME, user.username)
            .putString(KEY_EMAIL, user.email)
            .putString(KEY_DISPLAY_NAME, user.displayName)
            .putString(KEY_ROLE, user.role)
            .putString(KEY_STATUS, user.status)

        if (user.timeZone != null) {
            editor.putString(KEY_TIME_ZONE, user.timeZone)
        } else {
            editor.remove(KEY_TIME_ZONE)
        }

        if (subJson != null) {
            editor.putString(KEY_SUBSCRIPTION_JSON, subJson)
        } else {
            editor.remove(KEY_SUBSCRIPTION_JSON)
        }

        if (switchingUser) {
            editor.remove("$KEY_CLOCK_ANCHOR_PREFIX$previousUserId")
            editor.remove("$KEY_QUOTA_TZ_PREFIX$previousUserId")
        }
        editor.apply()

        user.subscription?.policy?.let { saveAppPolicy(it) }

        val updated = CloudAccountSession(
            user = user,
            accessToken = accessToken,
            refreshToken = refreshToken,
            deviceUuid = deviceUuid,
            baseUrl = safeBase
        )
        _session.value = updated
        _clockAnchor.value = loadClockAnchorInternal(user.id)
        _quotaTzState.value = loadQuotaTzStateInternal(user.id)
        return updated
    }

    fun updateTokens(accessToken: String, refreshToken: String) {
        val cur = _session.value ?: return
        val encAccess = encryptToken(accessToken)
        val encRefresh = encryptToken(refreshToken)
        prefs.edit()
            .putString(KEY_ACCESS_TOKEN_ENC, encAccess)
            .putString(KEY_REFRESH_TOKEN_ENC, encRefresh)
            .apply()
        _session.value = cur.copy(accessToken = accessToken, refreshToken = refreshToken)
    }

    fun updateUser(user: CloudUser) {
        val cur = _session.value ?: return
        val mergedSubscription = user.subscription ?: cur.user.subscription
        val mergedTimeZone = user.timeZone ?: cur.user.timeZone
        val mergedUser = user.copy(
            timeZone = mergedTimeZone,
            subscription = mergedSubscription
        )
        val subJson = mergedSubscription?.let {
            SimpleJson.stringify(CloudJsonCodec.serializeSubscriptionSnapshot(it))
        }

        val editor = prefs.edit()
            .putString(KEY_USER_ID, mergedUser.id)
            .putString(KEY_USERNAME, mergedUser.username)
            .putString(KEY_EMAIL, mergedUser.email)
            .putString(KEY_DISPLAY_NAME, mergedUser.displayName)
            .putString(KEY_ROLE, mergedUser.role)
            .putString(KEY_STATUS, mergedUser.status)
        if (mergedTimeZone != null) {
            editor.putString(KEY_TIME_ZONE, mergedTimeZone)
        } else {
            editor.remove(KEY_TIME_ZONE)
        }
        if (subJson != null) {
            editor.putString(KEY_SUBSCRIPTION_JSON, subJson)
        } else {
            editor.remove(KEY_SUBSCRIPTION_JSON)
        }
        editor.apply()

        mergedSubscription?.policy?.let { saveAppPolicy(it) }
        _session.value = cur.copy(user = mergedUser)
    }

    fun saveAppPolicy(policy: SubscriptionPolicy?) {
        if (policy == null) return
        val normalized = policy.normalized(policy.enforcementEnabled)
        val json = SimpleJson.stringify(CloudJsonCodec.serializeSubscriptionPolicy(normalized))
        prefs.edit().putString(KEY_APP_POLICY_JSON, json).apply()
        _appPolicy.value = normalized
    }

    fun saveQuotaTimeZoneState(state: QuotaTimeZoneState?, userId: String? = _session.value?.user?.id) {
        if (state == null || userId.isNullOrBlank()) return
        val map = linkedMapOf<String, Any?>(
            "activeTimeZone" to state.activeTimeZone,
            "pendingTimeZone" to state.pendingTimeZone,
            "holdUntilDayInActive" to state.holdUntilDayInActive
        )
        prefs.edit().putString("$KEY_QUOTA_TZ_PREFIX$userId", SimpleJson.stringify(map)).apply()
        if (_session.value?.user?.id == userId) {
            _quotaTzState.value = state
        }
    }

    fun recordVerifiedServerTime(
        serverIso: String?,
        userId: String? = _session.value?.user?.id,
        elapsedNowMs: Long = readElapsedRealtimeMs(),
        wallNowMs: Long = System.currentTimeMillis(),
        bootCount: Int? = readBootCount()
    ) {
        val serverMs = SubscriptionEntitlement.parseUtcIsoMs(serverIso) ?: return
        if (userId.isNullOrBlank()) return
        val anchor = OfflineClockAnchor(
            lastVerifiedServerMs = serverMs,
            lastVerifiedElapsedMs = elapsedNowMs,
            lastVerifiedBootCount = bootCount,
            lastVerifiedClientMs = wallNowMs
        )
        val map = linkedMapOf<String, Any?>(
            "serverMs" to anchor.lastVerifiedServerMs,
            "elapsedMs" to anchor.lastVerifiedElapsedMs,
            "bootCount" to anchor.lastVerifiedBootCount,
            "clientMs" to anchor.lastVerifiedClientMs
        )
        prefs.edit().putString("$KEY_CLOCK_ANCHOR_PREFIX$userId", SimpleJson.stringify(map)).apply()
        if (_session.value?.user?.id == userId) {
            _clockAnchor.value = anchor
        }
    }

    fun readBootCount(): Int? {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                Settings.Global.getInt(appContext.contentResolver, Settings.Global.BOOT_COUNT)
            } else {
                null
            }
        } catch (_: Exception) {
            null
        }
    }

    fun readElapsedRealtimeMs(): Long {
        return try {
            SystemClock.elapsedRealtime()
        } catch (_: Exception) {
            0L
        }
    }

    fun clearSession() {
        val prevUserId = prefs.getString(KEY_USER_ID, null)?.trim()
        val editor = prefs.edit()
            .remove(KEY_ACCESS_TOKEN_ENC)
            .remove(KEY_REFRESH_TOKEN_ENC)
            .remove(KEY_USER_ID)
            .remove(KEY_USERNAME)
            .remove(KEY_EMAIL)
            .remove(KEY_DISPLAY_NAME)
            .remove(KEY_ROLE)
            .remove(KEY_STATUS)
            .remove(KEY_TIME_ZONE)
            .remove(KEY_SUBSCRIPTION_JSON)
        if (!prevUserId.isNullOrBlank()) {
            editor.remove("$KEY_CLOCK_ANCHOR_PREFIX$prevUserId")
            editor.remove("$KEY_QUOTA_TZ_PREFIX$prevUserId")
        }
        editor.apply()
        _session.value = null
        _clockAnchor.value = null
        _quotaTzState.value = null
    }

    private fun loadSessionInternal(): CloudAccountSession? {
        val userId = prefs.getString(KEY_USER_ID, null)?.trim().orEmpty()
        val username = prefs.getString(KEY_USERNAME, null)?.trim().orEmpty()
        val encAccess = prefs.getString(KEY_ACCESS_TOKEN_ENC, null)
        val encRefresh = prefs.getString(KEY_REFRESH_TOKEN_ENC, null)
        if (userId.isEmpty() || username.isEmpty() || encAccess.isNullOrBlank() || encRefresh.isNullOrBlank()) {
            return null
        }

        val accessToken = decryptToken(encAccess) ?: return null
        val refreshToken = decryptToken(encRefresh) ?: return null
        if (accessToken.isBlank() || refreshToken.isBlank()) return null

        val subSnapshot: SubscriptionSnapshot? = prefs.getString(KEY_SUBSCRIPTION_JSON, null)
            ?.takeIf { it.isNotBlank() }
            ?.let { raw ->
                runCatching { CloudJsonCodec.parseSubscriptionSnapshot(SimpleJson.parseObject(raw)) }.getOrNull()
            }

        val user = CloudUser(
            id = userId,
            username = username,
            email = prefs.getString(KEY_EMAIL, null),
            displayName = prefs.getString(KEY_DISPLAY_NAME, null)?.ifBlank { username } ?: username,
            role = prefs.getString(KEY_ROLE, "user") ?: "user",
            status = prefs.getString(KEY_STATUS, "active") ?: "active",
            timeZone = prefs.getString(KEY_TIME_ZONE, null)?.takeIf { it.isNotBlank() },
            subscription = subSnapshot
        )
        return CloudAccountSession(
            user = user,
            accessToken = accessToken,
            refreshToken = refreshToken,
            deviceUuid = getOrCreateDeviceUuid(),
            baseUrl = getApiBaseUrl()
        )
    }

    private fun loadAppPolicyInternal(): SubscriptionPolicy? {
        val raw = prefs.getString(KEY_APP_POLICY_JSON, null)?.takeIf { it.isNotBlank() } ?: return null
        return runCatching { CloudJsonCodec.parseSubscriptionPolicy(SimpleJson.parseObject(raw)) }.getOrNull()
    }

    private fun loadClockAnchorInternal(userId: String): OfflineClockAnchor? {
        val raw = prefs.getString("$KEY_CLOCK_ANCHOR_PREFIX$userId", null)?.takeIf { it.isNotBlank() } ?: return null
        return runCatching {
            val map = SimpleJson.parseObject(raw)
            val serverMs = (map["serverMs"] as? Number)?.toLong() ?: return null
            OfflineClockAnchor(
                lastVerifiedServerMs = serverMs,
                lastVerifiedElapsedMs = (map["elapsedMs"] as? Number)?.toLong(),
                lastVerifiedBootCount = (map["bootCount"] as? Number)?.toInt(),
                lastVerifiedClientMs = (map["clientMs"] as? Number)?.toLong()
            )
        }.getOrNull()
    }

    private fun loadQuotaTzStateInternal(userId: String): QuotaTimeZoneState? {
        val raw = prefs.getString("$KEY_QUOTA_TZ_PREFIX$userId", null)?.takeIf { it.isNotBlank() } ?: return null
        return runCatching {
            val map = SimpleJson.parseObject(raw)
            val active = (map["activeTimeZone"] as? String)?.takeIf { it.isNotBlank() } ?: return null
            QuotaTimeZoneState(
                activeTimeZone = active,
                pendingTimeZone = (map["pendingTimeZone"] as? String)?.takeIf { it.isNotBlank() },
                holdUntilDayInActive = (map["holdUntilDayInActive"] as? String)?.takeIf { it.isNotBlank() }
            )
        }.getOrNull()
    }

    private fun getOrCreateSecretKey(): SecretKey {
        val ks = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
        val existing = ks.getKey(KEY_ALIAS, null) as? SecretKey
        if (existing != null) return existing

        val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        keyGenerator.init(spec)
        return keyGenerator.generateKey()
    }

    private fun encryptToken(plain: String): String {
        val cipher = Cipher.getInstance(AES_TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey())
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
        val ivB64 = Base64.encodeToString(iv, Base64.NO_WRAP)
        val ctB64 = Base64.encodeToString(ciphertext, Base64.NO_WRAP)
        return "v1:$ivB64:$ctB64"
    }

    private fun decryptToken(stored: String): String? {
        return try {
            val parts = stored.split(':')
            if (parts.size != 3 || parts[0] != "v1") return null
            val iv = Base64.decode(parts[1], Base64.NO_WRAP)
            val ct = Base64.decode(parts[2], Base64.NO_WRAP)
            val cipher = Cipher.getInstance(AES_TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), GCMParameterSpec(GCM_TAG_BITS, iv))
            String(cipher.doFinal(ct), Charsets.UTF_8)
        } catch (_: Exception) {
            null
        }
    }
}
