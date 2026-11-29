package com.manidigit.yadin.data.remote

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.security.KeyStore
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
    }

    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private val _session = MutableStateFlow<CloudAccountSession?>(loadSessionInternal())
    val sessionFlow: StateFlow<CloudAccountSession?> = _session.asStateFlow()

    val currentSession: CloudAccountSession?
        get() = _session.value

    fun getOrCreateDeviceUuid(): String {
        val existing = prefs.getString(KEY_DEVICE_UUID, null)?.trim()
        if (!existing.isNullOrEmpty()) return existing
        val created = UUID.randomUUID().toString()
        prefs.edit().putString(KEY_DEVICE_UUID, created).apply()
        return created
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
        val deviceUuid = getOrCreateDeviceUuid()
        val encAccess = encryptToken(accessToken)
        val encRefresh = encryptToken(refreshToken)

        prefs.edit()
            .putString(KEY_BASE_URL, safeBase)
            .putString(KEY_ACCESS_TOKEN_ENC, encAccess)
            .putString(KEY_REFRESH_TOKEN_ENC, encRefresh)
            .putString(KEY_USER_ID, user.id)
            .putString(KEY_USERNAME, user.username)
            .putString(KEY_EMAIL, user.email)
            .putString(KEY_DISPLAY_NAME, user.displayName)
            .putString(KEY_ROLE, user.role)
            .putString(KEY_STATUS, user.status)
            .apply()

        val updated = CloudAccountSession(
            user = user,
            accessToken = accessToken,
            refreshToken = refreshToken,
            deviceUuid = deviceUuid,
            baseUrl = safeBase
        )
        _session.value = updated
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
        prefs.edit()
            .putString(KEY_USER_ID, user.id)
            .putString(KEY_USERNAME, user.username)
            .putString(KEY_EMAIL, user.email)
            .putString(KEY_DISPLAY_NAME, user.displayName)
            .putString(KEY_ROLE, user.role)
            .putString(KEY_STATUS, user.status)
            .apply()
        _session.value = cur.copy(user = user)
    }

    fun clearSession() {
        prefs.edit()
            .remove(KEY_ACCESS_TOKEN_ENC)
            .remove(KEY_REFRESH_TOKEN_ENC)
            .remove(KEY_USER_ID)
            .remove(KEY_USERNAME)
            .remove(KEY_EMAIL)
            .remove(KEY_DISPLAY_NAME)
            .remove(KEY_ROLE)
            .remove(KEY_STATUS)
            .apply()
        _session.value = null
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

        val user = CloudUser(
            id = userId,
            username = username,
            email = prefs.getString(KEY_EMAIL, null),
            displayName = prefs.getString(KEY_DISPLAY_NAME, null)?.ifBlank { username } ?: username,
            role = prefs.getString(KEY_ROLE, "user") ?: "user",
            status = prefs.getString(KEY_STATUS, "active") ?: "active"
        )
        return CloudAccountSession(
            user = user,
            accessToken = accessToken,
            refreshToken = refreshToken,
            deviceUuid = getOrCreateDeviceUuid(),
            baseUrl = getApiBaseUrl()
        )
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
