package com.manidigit.yadin.data.remote

import android.os.Build
import com.manidigit.yadin.data.remote.SimpleJson.boolVal
import com.manidigit.yadin.data.remote.SimpleJson.obj
import com.manidigit.yadin.data.remote.SimpleJson.str
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.EOFException
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.URL
import java.net.URLEncoder
import java.util.TimeZone
import java.util.UUID
import javax.net.ssl.SSLException

/**
 * کلاینت HTTPS امن برای ارتباط با API نسخه ۱ سرور یادین (`https://yadin.manico.es/yadin/api/v1`).
 *
 * ویژگی‌های کلیدی:
 * - تنها ارتباط HTTPS مجاز است و هیچ درخواست غیررمزنگاری‌شده HTTP ارسال نمی‌شود.
 * - تمدید توکن (`POST /auth/refresh`) با قفل تک‌مسیره (`Mutex`) محافظت شده تا درخواست‌های موازی
 *   باعث ابطال توکن چرخشی (Refresh Token Reuse Revocation) نشوند.
 * - توکن‌ها هرگز در پیام‌های خطا یا لاگ‌ها چاپ نمی‌شوند.
 */
class CloudApiClient(
    private val authStore: CloudAuthStore
) {

    companion object {
        private const val CONNECT_TIMEOUT_MS = 15_000
        private const val READ_TIMEOUT_MS = 35_000
        private const val MAX_RESPONSE_BYTES = 8 * 1024 * 1024 // 8 MiB safety cap
        private const val MAX_NETWORK_ATTEMPTS = 3
        private const val USER_AGENT = "Yadin-Android/2.5.0"
    }

    private val refreshMutex = Mutex()

    private fun buildDeviceName(): String {
        val manufacturer = Build.MANUFACTURER?.trim().orEmpty()
        val model = Build.MODEL?.trim().orEmpty()
        val combined = listOf(manufacturer, model)
            .filter { it.isNotEmpty() }
            .distinct()
            .joinToString(" ")
        return combined.ifBlank { "Android Device" }.take(100)
    }

    suspend fun fetchAuthConfig(): CloudAuthConfig = withContext(Dispatchers.IO) {
        val response = executeRawRequest(
            method = "GET",
            path = "/auth/config",
            jsonBody = null,
            bearerToken = null
        )
        if (response.status !in 200..299) {
            throw CloudJsonCodec.extractApiError(response.status, response.body)
        }
        CloudJsonCodec.parseAuthConfig(response.body)
    }

    suspend fun fetchReadyCutover(): ServerV5CutoverDto? = withContext(Dispatchers.IO) {
        val response = executeRawRequest(
            method = "GET",
            path = "/ready",
            jsonBody = null,
            bearerToken = null
        )
        if (response.status !in 200..299) {
            return@withContext null
        }
        CloudJsonCodec.parseReadyCutover(response.body)
    }

    suspend fun login(identifier: String, password: String): CloudAccountSession = withContext(Dispatchers.IO) {
        val cleanId = identifier.trim()
        if (cleanId.isEmpty() || password.isEmpty()) {
            throw CloudApiException(400, "INVALID_INPUT", "Username/email and password are required.")
        }
        val deviceUuid = authStore.getOrCreateDeviceUuid()
        val body = SimpleJson.stringify(
            linkedMapOf<String, Any?>(
                "email" to cleanId,
                "password" to password,
                "deviceUuid" to deviceUuid,
                "deviceName" to buildDeviceName(),
                "platform" to "android",
                "timeZone" to TimeZone.getDefault().id
            )
        )
        val response = executeRawRequest(
            method = "POST",
            path = "/auth/login",
            jsonBody = body,
            bearerToken = null
        )
        if (response.status !in 200..299) {
            throw CloudJsonCodec.extractApiError(response.status, response.body)
        }
        parseAndSaveLoginSession(response.body).session
    }

    suspend fun loginWithGoogle(idToken: String): CloudGoogleLoginResult = withContext(Dispatchers.IO) {
        val cleanToken = idToken.trim()
        if (cleanToken.isEmpty()) {
            throw CloudApiException(400, "INVALID_INPUT", "Google ID token is required.")
        }
        val deviceUuid = authStore.getOrCreateDeviceUuid()
        val body = SimpleJson.stringify(
            linkedMapOf<String, Any?>(
                "idToken" to cleanToken,
                "deviceUuid" to deviceUuid,
                "deviceName" to buildDeviceName(),
                "platform" to "android",
                "timeZone" to TimeZone.getDefault().id
            )
        )
        val response = executeRawRequest(
            method = "POST",
            path = "/auth/google",
            jsonBody = body,
            bearerToken = null
        )
        if (response.status !in 200..299) {
            throw CloudJsonCodec.extractApiError(response.status, response.body)
        }
        parseAndSaveLoginSession(response.body)
    }

    private fun parseAndSaveLoginSession(responseBody: String): CloudGoogleLoginResult {
        val map = SimpleJson.parseObject(responseBody)
        val accessToken = map.str("accessToken")?.takeIf { it.isNotBlank() }
            ?: throw CloudApiException(500, "MALFORMED_RESPONSE", "Missing accessToken in login response.")
        val refreshToken = map.str("refreshToken")?.takeIf { it.isNotBlank() }
            ?: throw CloudApiException(500, "MALFORMED_RESPONSE", "Missing refreshToken in login response.")
        val userObj = map.obj("user")
            ?: throw CloudApiException(500, "MALFORMED_RESPONSE", "Missing user profile in login response.")
        val baseUser = CloudJsonCodec.parseUser(userObj)
        val topSub = map.obj("subscription")?.let { CloudJsonCodec.parseSubscriptionSnapshot(it) }
        val user = if (baseUser.subscription == null && topSub != null) baseUser.copy(subscription = topSub) else baseUser
        val saved = authStore.saveSession(user = user, accessToken = accessToken, refreshToken = refreshToken)
        map.obj("policy")?.let { authStore.saveAppPolicy(CloudJsonCodec.parseSubscriptionPolicy(it)) }
        val serverNow = user.subscription?.serverNow ?: map.str("serverNow") ?: map.str("serverTime")
        authStore.recordVerifiedServerTime(serverNow, userId = user.id)
        return CloudGoogleLoginResult(
            session = saved,
            isNewUser = map.boolVal("isNewUser", false)
        )
    }

    suspend fun logout() = withContext(Dispatchers.IO) {
        val token = authStore.currentSession?.accessToken
        try {
            if (!token.isNullOrBlank()) {
                executeRawRequest(
                    method = "POST",
                    path = "/auth/logout",
                    jsonBody = "{}",
                    bearerToken = token
                )
            }
        } catch (_: Exception) {
            // حتی در حالت آفلاین باید نشست محلی پاک شود
        } finally {
            authStore.clearSession()
        }
    }

    suspend fun fetchMe(): CloudUser = withContext(Dispatchers.IO) {
        val body = executeAuthenticated("GET", "/me", null)
        val map = SimpleJson.parseObject(body)
        val userObj = map.obj("user") ?: map
        val baseUser = CloudJsonCodec.parseUser(userObj)
        val topSub = map.obj("subscription")?.let { CloudJsonCodec.parseSubscriptionSnapshot(it) }
        val user = if (baseUser.subscription == null && topSub != null) baseUser.copy(subscription = topSub) else baseUser
        authStore.updateUser(user)
        map.obj("policy")?.let { authStore.saveAppPolicy(CloudJsonCodec.parseSubscriptionPolicy(it)) }
        val serverNow = user.subscription?.serverNow ?: map.str("serverNow") ?: map.str("serverTime")
        authStore.recordVerifiedServerTime(serverNow, userId = user.id)
        user
    }

    suspend fun updateTimeZone(timeZone: String): CloudUser = withContext(Dispatchers.IO) {
        val payload = SimpleJson.stringify(mapOf("timeZone" to timeZone))
        val body = executeAuthenticated("PUT", "/me/timezone", payload)
        val map = SimpleJson.parseObject(body)
        val userObj = map.obj("user") ?: map
        val baseUser = CloudJsonCodec.parseUser(userObj)
        val topSub = map.obj("subscription")?.let { CloudJsonCodec.parseSubscriptionSnapshot(it) }
        val user = if (baseUser.subscription == null && topSub != null) {
            baseUser.copy(subscription = topSub, timeZone = map.str("timeZone") ?: baseUser.timeZone)
        } else {
            baseUser
        }
        authStore.updateUser(user)
        val serverNow = user.subscription?.serverNow ?: map.str("serverNow") ?: map.str("serverTime")
        authStore.recordVerifiedServerTime(serverNow, userId = user.id)
        user
    }

    suspend fun fetchSettings(): List<ServerSettingEntry> = withContext(Dispatchers.IO) {
        val body = executeAuthenticated("GET", "/me/settings", null)
        CloudJsonCodec.parseSettingsResponse(body)
    }

    suspend fun pushSyncBatch(operations: List<SyncPushOperationPayload>): SyncPushResponse =
        withContext(Dispatchers.IO) {
            val payload = CloudJsonCodec.serializePushRequest(operations)
            val body = executeAuthenticated("POST", "/sync/push", payload)
            val parsed = CloudJsonCodec.parseSyncPushResponse(body)
            authStore.recordVerifiedServerTime(parsed.serverTime)
            parsed
        }

    suspend fun pullSyncChanges(cursor: Long, limit: Int = 200): SyncPullResponse =
        withContext(Dispatchers.IO) {
            val path = "/sync/pull?cursor=${cursor.coerceAtLeast(0L)}&limit=${limit.coerceIn(1, 200)}"
            val body = executeAuthenticated("GET", path, null)
            val parsed = CloudJsonCodec.parseSyncPullResponse(body)
            authStore.recordVerifiedServerTime(parsed.serverTime)
            parsed
        }

    suspend fun fetchPersonalVocabulary(cursor: String? = null, limit: Int = 200): ServerPersonalVocabPage =
        withContext(Dispatchers.IO) {
            val safeCursor = cursor?.takeIf { it.isNotBlank() }?.let { URLEncoder.encode(it, "UTF-8") } ?: "0"
            val path = "/me/vocabulary?cursor=$safeCursor&limit=${limit.coerceIn(1, 200)}"
            val body = executeAuthenticated("GET", path, null)
            CloudJsonCodec.parsePersonalVocabPage(body)
        }

    suspend fun fetchPersonalCategories(): List<ServerCategoryDto> =
        withContext(Dispatchers.IO) {
            val body = executeAuthenticated("GET", "/me/categories", null)
            CloudJsonCodec.parseCategories(body)
        }

    // --- Public global vocabulary endpoints (work without login!) ---

    suspend fun fetchVocabularyManifest(): ServerVocabManifest = withContext(Dispatchers.IO) {
        val resp = executeRawRequest("GET", "/vocabulary/manifest", null, null)
        if (resp.status !in 200..299) {
            throw CloudJsonCodec.extractApiError(resp.status, resp.body)
        }
        CloudJsonCodec.parseManifest(resp.body)
    }

    suspend fun fetchVocabularyCategories(): List<ServerCategoryDto> = withContext(Dispatchers.IO) {
        val resp = executeRawRequest("GET", "/vocabulary/categories", null, null)
        if (resp.status !in 200..299) {
            throw CloudJsonCodec.extractApiError(resp.status, resp.body)
        }
        CloudJsonCodec.parseCategories(resp.body)
    }

    suspend fun fetchVocabularyChanges(
        sinceRevision: Int,
        cursor: String? = null,
        limit: Int = 500
    ): ServerVocabChangesResponse = withContext(Dispatchers.IO) {
        val safeCursor = cursor?.takeIf { it.isNotBlank() }?.let { URLEncoder.encode(it, "UTF-8") } ?: "0"
        val path = "/vocabulary/changes?sinceRevision=${sinceRevision.coerceAtLeast(0)}&cursor=$safeCursor&limit=${limit.coerceIn(1, 500)}"
        val resp = executeRawRequest("GET", path, null, null)
        if (resp.status !in 200..299) {
            throw CloudJsonCodec.extractApiError(resp.status, resp.body)
        }
        CloudJsonCodec.parseVocabChanges(resp.body)
    }

    suspend fun fetchGlobalRelations(
        cursor: String? = null,
        limit: Int = 500
    ): ServerGlobalRelationsPage = withContext(Dispatchers.IO) {
        val safeCursor = cursor?.takeIf { it.isNotBlank() }?.let { URLEncoder.encode(it, "UTF-8") } ?: "0"
        val path = "/vocabulary/relations?cursor=$safeCursor&limit=${limit.coerceIn(1, 500)}"
        val resp = executeRawRequest("GET", path, null, null)
        if (resp.status !in 200..299) {
            throw CloudJsonCodec.extractApiError(resp.status, resp.body)
        }
        return@withContext CloudJsonCodec.parseGlobalRelationsPage(resp.body)
    }

    suspend fun fetchPersianMetadata(
        cursor: String? = null,
        limit: Int = 500
    ): ServerPersianMetadataPage = withContext(Dispatchers.IO) {
        val safeCursor = cursor?.takeIf { it.isNotBlank() }?.let { URLEncoder.encode(it, "UTF-8") } ?: "0"
        val path = "/vocabulary/persian-metadata?cursor=$safeCursor&limit=${limit.coerceIn(1, 1000)}"
        val resp = executeRawRequest("GET", path, null, null)
        if (resp.status !in 200..299) {
            throw CloudJsonCodec.extractApiError(resp.status, resp.body)
        }
        CloudJsonCodec.parsePersianMetadataPage(resp.body)
    }

    // --- Admin vocabulary editing endpoints (requires role == admin) ---

    suspend fun stageAdminDraftUpsert(conceptPayload: Map<String, Any?>): AdminDraftSaveResult =
        withContext(Dispatchers.IO) {
            val payload = SimpleJson.stringify(
                linkedMapOf<String, Any?>(
                    "operation" to "upsert",
                    "concept" to conceptPayload
                )
            )
            val body = executeAuthenticated("PUT", "/admin/vocabulary/drafts", payload)
            CloudJsonCodec.parseAdminDraftSaveResult(body)
        }

    suspend fun updateAdminPersianCatalog(
        items: List<Map<String, Any?>>,
        note: String = "android-admin-edit"
    ): AdminPersianUpdateResult = withContext(Dispatchers.IO) {
        val payload = SimpleJson.stringify(
            linkedMapOf<String, Any?>(
                "items" to items,
                "note" to note
            )
        )
        val body = executeAuthenticated("PATCH", "/admin/vocabulary/persian", payload)
        CloudJsonCodec.parseAdminPersianUpdateResult(body)
    }

    // --- Authenticated request pipeline with single-flight refresh ---

    private suspend fun executeAuthenticated(method: String, path: String, jsonBody: String?): String {
        val session = authStore.currentSession
            ?: throw CloudApiException(401, "NOT_AUTHENTICATED", "User is not signed in.")

        val first = executeRawRequest(method, path, jsonBody, session.accessToken)
        if (first.status in 200..299) {
            return first.body
        }
        if (first.status != 401) {
            throw CloudJsonCodec.extractApiError(first.status, first.body)
        }

        // Single-flight refresh guarded by Mutex
        val refreshedToken = refreshTokensSingleFlight(staleAccessToken = session.accessToken)
        val retry = executeRawRequest(method, path, jsonBody, refreshedToken)
        if (retry.status in 200..299) {
            return retry.body
        }
        if (retry.status == 401) {
            authStore.clearSession()
        }
        throw CloudJsonCodec.extractApiError(retry.status, retry.body)
    }

    private suspend fun refreshTokensSingleFlight(staleAccessToken: String): String {
        return refreshMutex.withLock {
            val latest = authStore.currentSession
                ?: throw CloudApiException(401, "SESSION_EXPIRED", "Session expired. Please sign in again.")
            // If another coroutine already rotated the token while we waited, reuse it!
            if (latest.accessToken != staleAccessToken && latest.accessToken.isNotBlank()) {
                return@withLock latest.accessToken
            }

            val refreshAttemptId = UUID.randomUUID().toString()
            val body = SimpleJson.stringify(
                mapOf(
                    "refreshToken" to latest.refreshToken,
                    "refreshAttemptId" to refreshAttemptId
                )
            )
            val resp = executeRawRequest("POST", "/auth/refresh", body, null)
            if (resp.status !in 200..299) {
                if (resp.status == 401 || resp.status == 403) {
                    authStore.clearSession()
                }
                throw CloudJsonCodec.extractApiError(resp.status, resp.body)
            }
            val map = SimpleJson.parseObject(resp.body)
            val newAccess = map.str("accessToken")?.takeIf { it.isNotBlank() }
                ?: throw CloudApiException(401, "REFRESH_FAILED", "Invalid refresh response.")
            val newRefresh = map.str("refreshToken")?.takeIf { it.isNotBlank() }
                ?: throw CloudApiException(401, "REFRESH_FAILED", "Invalid refresh response.")
            authStore.updateTokens(newAccess, newRefresh)
            map.obj("user")?.let { authStore.updateUser(CloudJsonCodec.parseUser(it)) }
            val serverNow = map.str("serverNow") ?: map.str("serverTime")
            authStore.recordVerifiedServerTime(serverNow, userId = latest.user.id)
            newAccess
        }
    }

    private data class RawHttpResponse(val status: Int, val body: String)

    private suspend fun executeRawRequest(
        method: String,
        path: String,
        jsonBody: String?,
        bearerToken: String?
    ): RawHttpResponse {
        var lastError: IOException? = null
        for (attempt in 1..MAX_NETWORK_ATTEMPTS) {
            try {
                return executeSingleHttpAttempt(method, path, jsonBody, bearerToken)
            } catch (e: IOException) {
                lastError = e
                if (!isTransientNetworkFailure(e) || attempt == MAX_NETWORK_ATTEMPTS) {
                    throw e
                }
                delay(400L * attempt)
            }
        }
        throw lastError ?: IOException("Network request failed")
    }

    private fun isTransientNetworkFailure(e: IOException): Boolean {
        if (e is SocketException || e is SocketTimeoutException || e is EOFException || e is SSLException) {
            return true
        }
        val msg = e.message?.lowercase().orEmpty()
        return msg.contains("connection abort") ||
            msg.contains("connection reset") ||
            msg.contains("broken pipe") ||
            msg.contains("unexpected end of stream") ||
            msg.contains("closed")
    }

    private fun executeSingleHttpAttempt(
        method: String,
        path: String,
        jsonBody: String?,
        bearerToken: String?
    ): RawHttpResponse {
        val baseUrl = authStore.getApiBaseUrl().trimEnd('/')
        val fullUrl = "$baseUrl$path"
        if (!fullUrl.startsWith("https://", ignoreCase = true)) {
            throw SecurityException("Only HTTPS connections are permitted.")
        }

        val conn = (URL(fullUrl).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            instanceFollowRedirects = false
            useCaches = false
            setRequestProperty("Accept", "application/json")
            setRequestProperty("User-Agent", USER_AGENT)
            setRequestProperty("Cache-Control", "no-cache")
            // جلوگیری از استفاده مجدد سوکت‌های نیمه‌باز Keep-Alive در هاست اشتراکی cPanel
            setRequestProperty("Connection", "close")
            if (!bearerToken.isNullOrBlank()) {
                setRequestProperty("Authorization", "Bearer $bearerToken")
            }
            if (jsonBody != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
        }

        return try {
            if (jsonBody != null) {
                val bytes = jsonBody.toByteArray(Charsets.UTF_8)
                conn.setFixedLengthStreamingMode(bytes.size)
                conn.outputStream.use { os ->
                    os.write(bytes)
                    os.flush()
                }
            }
            val status = conn.responseCode
            val stream = if (status in 200..299) conn.inputStream else conn.errorStream
            val responseText = if (stream != null) {
                BufferedInputStream(stream).use { input ->
                    val out = ByteArrayOutputStream()
                    val buf = ByteArray(8 * 1024)
                    var total = 0
                    while (true) {
                        val read = input.read(buf)
                        if (read <= 0) break
                        total += read
                        if (total > MAX_RESPONSE_BYTES) {
                            throw IOException("Server response exceeds safety size limit")
                        }
                        out.write(buf, 0, read)
                    }
                    out.toString(Charsets.UTF_8.name())
                }
            } else {
                ""
            }
            RawHttpResponse(status = status, body = responseText)
        } finally {
            conn.disconnect()
        }
    }
}
