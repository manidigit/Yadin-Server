package com.manidigit.yadin.data.repository

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.manidigit.yadin.BuildConfig
import com.manidigit.yadin.data.remote.CloudAuthStore
import com.manidigit.yadin.data.remote.SimpleJson
import com.manidigit.yadin.data.remote.SimpleJson.boolVal
import com.manidigit.yadin.data.remote.SimpleJson.intVal
import com.manidigit.yadin.data.remote.SimpleJson.longVal
import com.manidigit.yadin.data.remote.SimpleJson.str
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale

/**
 * مشخصات نسخه منتشرشده اپلیکیشن اندروید یادین روی سرور اختصاصی (`GET /api/v1/app/version`).
 */
data class RemoteAppVersionInfo(
    val versionCode: Int,
    val versionName: String,
    val minSupportedVersionCode: Int,
    val mandatory: Boolean,
    val apkUrl: String,
    val sha256: String,
    val sizeBytes: Long,
    val publishedAt: String,
    val releaseNotesFa: String,
    val releaseNotesEn: String
)

/**
 * ماشین حالت کامل به‌روزرسانی درون‌برنامه‌ای (Self-Hosted OTA Auto-Update).
 */
sealed class AppUpdateState {
    object Idle : AppUpdateState()
    object Checking : AppUpdateState()
    data class UpToDate(val currentVersionName: String, val currentVersionCode: Int) : AppUpdateState()
    data class VersionCodeMismatch(
        val info: RemoteAppVersionInfo,
        val currentVersionName: String,
        val currentVersionCode: Int
    ) : AppUpdateState()
    data class Available(
        val info: RemoteAppVersionInfo,
        val isMandatoryEffective: Boolean
    ) : AppUpdateState()
    data class Downloading(
        val info: RemoteAppVersionInfo,
        val progress: Float,
        val downloadedBytes: Long,
        val totalBytes: Long
    ) : AppUpdateState()
    data class Verifying(val info: RemoteAppVersionInfo) : AppUpdateState()
    data class ReadyToInstall(
        val info: RemoteAppVersionInfo,
        val apkFile: File
    ) : AppUpdateState()
    data class PermissionRequired(
        val info: RemoteAppVersionInfo,
        val apkFile: File
    ) : AppUpdateState()
    data class Error(
        val message: String,
        val info: RemoteAppVersionInfo? = null
    ) : AppUpdateState()
}

sealed class AppUpdateCheckOutcome {
    object UpToDate : AppUpdateCheckOutcome()
    data class Available(val info: RemoteAppVersionInfo) : AppUpdateCheckOutcome()
    data class VersionCodeMismatch(val info: RemoteAppVersionInfo) : AppUpdateCheckOutcome()
}

/**
 * پارسر خالص Kotlin برای مانیفست نسخه اپلیکیشن و توابع اعتبارسنجی امنیتی.
 * بدون وابستگی به کلاس‌های Android تا مستقیماً در تست‌های واحد JVM اجرا و تأیید شود.
 */
object AppVersionParser {

    fun parse(jsonString: String): RemoteAppVersionInfo {
        val obj = SimpleJson.parseObject(jsonString)
        val versionCode = obj.intVal("versionCode", 0)
        if (versionCode < 1) {
            throw IllegalArgumentException("Invalid remote versionCode: $versionCode")
        }
        val versionName = obj.str("versionName")?.trim().orEmpty()
        if (versionName.isEmpty()) {
            throw IllegalArgumentException("Missing remote versionName")
        }
        val apkUrl = obj.str("apkUrl")?.trim().orEmpty()
        if (!isAllowedHttpsUrl(apkUrl)) {
            throw SecurityException("APK download URL must use HTTPS: $apkUrl")
        }

        val minSupported = obj.intVal("minSupportedVersionCode", 1).coerceIn(1, versionCode)
        val mandatory = obj.boolVal("mandatory", false)
        val sha256 = obj.str("sha256")?.trim()?.lowercase(Locale.US).orEmpty()
        if (sha256.isNotEmpty() && !isValidSha256Hex(sha256)) {
            throw SecurityException("Invalid remote SHA-256 digest format")
        }

        return RemoteAppVersionInfo(
            versionCode = versionCode,
            versionName = versionName,
            minSupportedVersionCode = minSupported,
            mandatory = mandatory,
            apkUrl = apkUrl,
            sha256 = sha256,
            sizeBytes = obj.longVal("sizeBytes", 0L).coerceAtLeast(0L),
            publishedAt = obj.str("publishedAt")?.trim().orEmpty(),
            releaseNotesFa = obj.str("releaseNotesFa")?.trim().orEmpty(),
            releaseNotesEn = obj.str("releaseNotesEn")?.trim().orEmpty()
        )
    }

    fun isUpdateAvailable(remoteVersionCode: Int, localVersionCode: Int): Boolean =
        remoteVersionCode > localVersionCode

    /**
     * Compares dot-separated numeric release names (e.g. "7.4" vs "7.0", "7.10" vs "7.4").
     * Returns true only when remoteVersionName is strictly newer than localVersionName.
     */
    fun isVersionNameNewer(remoteVersionName: String, localVersionName: String): Boolean {
        val remoteParts = parseVersionParts(remoteVersionName) ?: return false
        val localParts = parseVersionParts(localVersionName) ?: return false
        val maxLen = maxOf(remoteParts.size, localParts.size)
        for (i in 0 until maxLen) {
            val r = remoteParts.getOrElse(i) { 0 }
            val l = localParts.getOrElse(i) { 0 }
            if (r != l) return r > l
        }
        return false
    }

    private fun parseVersionParts(raw: String): List<Int>? {
        val cleaned = raw.trim().removePrefix("v").removePrefix("V")
        if (cleaned.isEmpty()) return null
        val parts = cleaned.split('.')
        val parsed = parts.mapNotNull { it.trim().toIntOrNull() }
        return if (parsed.size == parts.size && parsed.isNotEmpty()) parsed else null
    }

    fun appendCacheBuster(url: String, timestampMs: Long = System.currentTimeMillis()): String {
        val sep = if (url.contains('?')) '&' else '?'
        return "$url${sep}_t=$timestampMs"
    }

    fun isMandatoryUpdate(info: RemoteAppVersionInfo, localVersionCode: Int): Boolean =
        info.mandatory || localVersionCode < info.minSupportedVersionCode

    fun isAllowedHttpsUrl(url: String): Boolean {
        val trimmed = url.trim()
        return trimmed.startsWith("https://", ignoreCase = true) && trimmed.length > 10
    }

    fun isValidSha256Hex(value: String): Boolean =
        value.length == 64 && value.all {
            it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F'
        }

    fun hasZipApkMagic(firstTwoBytes: ByteArray): Boolean =
        firstTwoBytes.size >= 2 &&
            firstTwoBytes[0] == 0x50.toByte() && // 'P'
            firstTwoBytes[1] == 0x4B.toByte()    // 'K'

    fun formatBytesMb(bytes: Long): String {
        val mb = bytes.coerceAtLeast(0L).toDouble() / (1024.0 * 1024.0)
        return String.format(Locale.US, "%.1f", mb)
    }
}

/**
 * مخزن بررسی، دانلود استریمینگ، راستی‌آزمایی SHA-256 و آماده‌سازی نصب نسخه جدید اپلیکیشن یادین.
 */
class RemoteAppUpdateRepository(
    private val context: Context,
    private val authStore: CloudAuthStore
) {

    companion object {
        private const val CONNECT_TIMEOUT_MS = 12_000
        private const val READ_TIMEOUT_MS = 25_000
        private const val MAX_MANIFEST_BYTES = 256 * 1024
        private const val MAX_APK_BYTES = 250L * 1024L * 1024L
        private const val BUFFER_SIZE = 16 * 1024
        private const val CACHE_DIR_NAME = "apk_updates"
        private const val PREFS_NAME = "yadin_app_update_prefs"
        private const val KEY_DISMISSED_VERSION_CODE = "dismissed_version_code"
        private const val KEY_LAST_CHECK_AT_MS = "last_check_at_ms"
    }

    private val appContext = context.applicationContext
    private val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private fun updatesDir(): File = File(appContext.cacheDir, CACHE_DIR_NAME).apply { mkdirs() }

    private fun apkFileForVersion(versionCode: Int): File =
        File(updatesDir(), "yadin-v$versionCode.apk")

    fun hasDismissedVersion(versionCode: Int): Boolean =
        prefs.getInt(KEY_DISMISSED_VERSION_CODE, -1) == versionCode

    fun markVersionDismissed(versionCode: Int) {
        prefs.edit().putInt(KEY_DISMISSED_VERSION_CODE, versionCode).apply()
    }

    fun recordCheckTimestamp(nowMs: Long = System.currentTimeMillis()) {
        prefs.edit().putLong(KEY_LAST_CHECK_AT_MS, nowMs).apply()
    }

    suspend fun cleanupStaleApks(currentVersionCode: Int = BuildConfig.VERSION_CODE) = withContext(Dispatchers.IO) {
        try {
            val dir = updatesDir()
            dir.listFiles()?.forEach { file ->
                val name = file.name
                if (name.endsWith(".part")) {
                    file.delete()
                } else if (name.startsWith("yadin-v") && name.endsWith(".apk")) {
                    val codeStr = name.removePrefix("yadin-v").removeSuffix(".apk")
                    val code = codeStr.toIntOrNull()
                    if (code == null || code <= currentVersionCode) {
                        file.delete()
                    }
                }
            }
        } catch (_: Exception) {
        }
    }

    suspend fun checkForUpdate(
        localVersionCode: Int = BuildConfig.VERSION_CODE
    ): Result<RemoteAppVersionInfo?> =
        checkForUpdateDetailed(localVersionCode, BuildConfig.VERSION_NAME).map { outcome ->
            if (outcome is AppUpdateCheckOutcome.Available) outcome.info else null
        }

    suspend fun checkForUpdateDetailed(
        localVersionCode: Int = BuildConfig.VERSION_CODE,
        localVersionName: String = BuildConfig.VERSION_NAME
    ): Result<AppUpdateCheckOutcome> = withContext(Dispatchers.IO) {
        try {
            val endpoint = "${authStore.getApiBaseUrl().trimEnd('/')}/app/version"
            if (!AppVersionParser.isAllowedHttpsUrl(endpoint)) {
                return@withContext Result.failure(SecurityException("Version endpoint must use HTTPS"))
            }

            val body = fetchManifestJson(endpoint)
            val info = AppVersionParser.parse(body)
            recordCheckTimestamp()

            when {
                AppVersionParser.isUpdateAvailable(info.versionCode, localVersionCode) ->
                    Result.success(AppUpdateCheckOutcome.Available(info))
                AppVersionParser.isVersionNameNewer(info.versionName, localVersionName) ->
                    Result.success(AppUpdateCheckOutcome.VersionCodeMismatch(info))
                else ->
                    Result.success(AppUpdateCheckOutcome.UpToDate)
            }
        } catch (t: Throwable) {
            Result.failure(t)
        }
    }

    suspend fun getCachedApkIfValid(info: RemoteAppVersionInfo): File? = withContext(Dispatchers.IO) {
        try {
            val file = apkFileForVersion(info.versionCode)
            if (!file.exists() || !file.isFile || file.length() < 1024L) {
                return@withContext null
            }
            if (info.sizeBytes > 0L && file.length() != info.sizeBytes) {
                file.delete()
                return@withContext null
            }
            if (!verifyZipHeader(file)) {
                file.delete()
                return@withContext null
            }
            if (info.sha256.isNotEmpty()) {
                val actualHash = computeSha256Hex(file)
                if (!actualHash.equals(info.sha256, ignoreCase = true)) {
                    file.delete()
                    return@withContext null
                }
            }
            file
        } catch (_: Exception) {
            null
        }
    }

    suspend fun downloadAndVerifyApk(
        info: RemoteAppVersionInfo,
        isCancelled: () -> Boolean,
        onProgress: (progress: Float, downloadedBytes: Long, totalBytes: Long) -> Unit,
        onVerifying: () -> Unit
    ): Result<File> = withContext(Dispatchers.IO) {
        val targetFile = apkFileForVersion(info.versionCode)
        val partFile = File(updatesDir(), "yadin-v${info.versionCode}.apk.part")
        var conn: HttpURLConnection? = null

        try {
            if (!AppVersionParser.isAllowedHttpsUrl(info.apkUrl)) {
                return@withContext Result.failure(SecurityException("APK URL must use HTTPS"))
            }

            // اگر نسخه تأییدشده از قبل در کش باشد، بدون مصرف اینترنت استفاده شود
            val cached = getCachedApkIfValid(info)
            if (cached != null) {
                return@withContext Result.success(cached)
            }

            if (partFile.exists()) partFile.delete()

            conn = openHttpsWithRedirects(info.apkUrl, readTimeoutMs = 60_000)
            val status = conn.responseCode
            if (status !in 200..299) {
                return@withContext Result.failure(IOException("HTTP $status while downloading APK"))
            }

            val contentLength = conn.contentLengthLong.takeIf { it > 0L } ?: info.sizeBytes
            if (contentLength > MAX_APK_BYTES) {
                return@withContext Result.failure(SecurityException("APK exceeds maximum safety size"))
            }

            val digest = MessageDigest.getInstance("SHA-256")
            var downloaded = 0L
            var lastEmitAt = 0L
            val headerProbe = ByteArray(2)
            var headerBytesRead = 0

            BufferedInputStream(conn.inputStream, BUFFER_SIZE).use { input ->
                FileOutputStream(partFile).use { output ->
                    val buffer = ByteArray(BUFFER_SIZE)
                    while (true) {
                        if (isCancelled()) {
                            throw InterruptedException("Download cancelled by user")
                        }
                        val read = input.read(buffer)
                        if (read <= 0) break

                        if (headerBytesRead < 2) {
                            val needed = minOf(2 - headerBytesRead, read)
                            System.arraycopy(buffer, 0, headerProbe, headerBytesRead, needed)
                            headerBytesRead += needed
                            if (headerBytesRead == 2 && !AppVersionParser.hasZipApkMagic(headerProbe)) {
                                throw SecurityException("Downloaded file is not a valid Android APK archive")
                            }
                        }

                        downloaded += read
                        if (downloaded > MAX_APK_BYTES) {
                            throw SecurityException("APK stream exceeded maximum allowed size")
                        }

                        output.write(buffer, 0, read)
                        digest.update(buffer, 0, read)

                        val now = System.currentTimeMillis()
                        if (now - lastEmitAt >= 120L) {
                            val ratio = if (contentLength > 0L) {
                                (downloaded.toFloat() / contentLength.toFloat()).coerceIn(0.01f, 0.99f)
                            } else {
                                0.5f
                            }
                            onProgress(ratio, downloaded, contentLength)
                            lastEmitAt = now
                        }
                    }
                    output.flush()
                }
            }

            if (headerBytesRead < 2 || !AppVersionParser.hasZipApkMagic(headerProbe)) {
                partFile.delete()
                return@withContext Result.failure(SecurityException("Downloaded file is not a valid APK package"))
            }

            if (info.sizeBytes > 0L && downloaded != info.sizeBytes) {
                partFile.delete()
                return@withContext Result.failure(IOException("APK size mismatch ($downloaded vs ${info.sizeBytes})"))
            }

            onProgress(1f, downloaded, maxOf(downloaded, contentLength))
            onVerifying()

            if (info.sha256.isNotEmpty()) {
                val computedHex = digest.digest().joinToString("") { "%02x".format(it) }
                if (!computedHex.equals(info.sha256, ignoreCase = true)) {
                    partFile.delete()
                    return@withContext Result.failure(SecurityException("APK SHA-256 verification failed"))
                }
            }

            if (targetFile.exists()) targetFile.delete()
            if (!partFile.renameTo(targetFile)) {
                partFile.copyTo(targetFile, overwrite = true)
                partFile.delete()
            }

            Result.success(targetFile)
        } catch (t: Throwable) {
            try {
                if (partFile.exists()) partFile.delete()
            } catch (_: Exception) {
            }
            Result.failure(t)
        } finally {
            conn?.disconnect()
        }
    }

    fun canInstallApk(): Boolean {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
            appContext.packageManager.canRequestPackageInstalls()
    }

    fun buildUnknownSourcesSettingsIntent(): Intent {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
                data = Uri.parse("package:${appContext.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        } else {
            Intent(Settings.ACTION_SECURITY_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        }
    }

    fun buildInstallApkIntent(apkFile: File): Intent {
        val uri = FileProvider.getUriForFile(
            appContext,
            "${appContext.packageName}.fileprovider",
            apkFile
        )
        return Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }

    private fun fetchManifestJson(endpointUrl: String): String {
        val bustedUrl = AppVersionParser.appendCacheBuster(endpointUrl)
        val conn = openHttpsWithRedirects(
            startUrl = bustedUrl,
            readTimeoutMs = READ_TIMEOUT_MS,
            disableCache = true
        )
        try {
            val code = conn.responseCode
            if (code !in 200..299) {
                throw IOException("HTTP $code from version endpoint")
            }
            val bytes = BufferedInputStream(conn.inputStream).use { input ->
                val out = java.io.ByteArrayOutputStream()
                val buf = ByteArray(4096)
                var total = 0
                while (true) {
                    val n = input.read(buf)
                    if (n <= 0) break
                    total += n
                    if (total > MAX_MANIFEST_BYTES) {
                        throw IOException("Manifest payload too large")
                    }
                    out.write(buf, 0, n)
                }
                out.toString("UTF-8")
            }
            return bytes
        } finally {
            conn.disconnect()
        }
    }

    private fun openHttpsWithRedirects(
        startUrl: String,
        readTimeoutMs: Int,
        maxRedirects: Int = 3,
        disableCache: Boolean = false
    ): HttpURLConnection {
        var currentUrl = startUrl
        var redirects = 0
        while (true) {
            if (!AppVersionParser.isAllowedHttpsUrl(currentUrl)) {
                throw SecurityException("Only HTTPS URLs are permitted for app updates")
            }
            val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = readTimeoutMs
                instanceFollowRedirects = false
                if (disableCache) {
                    useCaches = false
                    setRequestProperty("Cache-Control", "no-cache, no-store, must-revalidate")
                    setRequestProperty("Pragma", "no-cache")
                }
                setRequestProperty("Accept", "application/json, application/vnd.android.package-archive, */*")
                setRequestProperty("User-Agent", "Yadin-Android/${BuildConfig.VERSION_NAME}")
            }
            val code = conn.responseCode
            if (code in 300..399 && redirects < maxRedirects) {
                val location = conn.getHeaderField("Location")?.trim().orEmpty()
                conn.disconnect()
                if (location.isEmpty()) {
                    throw IOException("Redirect without Location header")
                }
                val resolved = URL(URL(currentUrl), location).toString()
                currentUrl = resolved
                redirects++
                continue
            }
            return conn
        }
    }

    private fun verifyZipHeader(file: File): Boolean {
        FileInputStream(file).use { fis ->
            val buf = ByteArray(2)
            val read = fis.read(buf)
            return read == 2 && AppVersionParser.hasZipApkMagic(buf)
        }
    }

    private fun computeSha256Hex(file: File): String {
        val md = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { fis ->
            val buf = ByteArray(BUFFER_SIZE)
            while (true) {
                val read = fis.read(buf)
                if (read <= 0) break
                md.update(buf, 0, read)
            }
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }
}
