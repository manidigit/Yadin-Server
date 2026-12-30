package com.manidigit.yadin.data.repository

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppVersionParserTest {

    @Test
    fun `parse valid remote app manifest JSON with Persian and English release notes`() {
        val sha = "a1b2c3d4".repeat(8)
        val json = """
            {
              "schemaVersion": 1,
              "platform": "android",
              "packageId": "com.manidigit.yadin",
              "versionCode": 127,
              "versionName": "2.6.0",
              "minSupportedVersionCode": 125,
              "mandatory": false,
              "apkUrl": "https://yadin.manico.es/Yadin.apk",
              "sha256": "$sha",
              "sizeBytes": 18874368,
              "publishedAt": "2026-12-09T10:00:00Z",
              "releaseNotesFa": "افزودن سامانه به‌روزرسانی خودکار درون‌برنامه‌ای.",
              "releaseNotesEn": "Added self-hosted in-app OTA auto-updates."
            }
        """.trimIndent()

        val info = AppVersionParser.parse(json)

        assertEquals(127, info.versionCode)
        assertEquals("2.6.0", info.versionName)
        assertEquals(125, info.minSupportedVersionCode)
        assertFalse(info.mandatory)
        assertEquals("https://yadin.manico.es/Yadin.apk", info.apkUrl)
        assertEquals(sha, info.sha256)
        assertEquals(18874368L, info.sizeBytes)
        assertEquals("2026-12-09T10:00:00Z", info.publishedAt)
        assertTrue(info.releaseNotesFa.contains("به‌روزرسانی"))
        assertEquals("Added self-hosted in-app OTA auto-updates.", info.releaseNotesEn)
    }

    @Test
    fun `isUpdateAvailable compares remote and local version codes`() {
        assertTrue(AppVersionParser.isUpdateAvailable(remoteVersionCode = 127, localVersionCode = 126))
        assertFalse(AppVersionParser.isUpdateAvailable(remoteVersionCode = 126, localVersionCode = 126))
        assertFalse(AppVersionParser.isUpdateAvailable(remoteVersionCode = 125, localVersionCode = 126))
    }

    @Test
    fun `isMandatoryUpdate enforces both mandatory flag and minSupportedVersionCode`() {
        val optionalInfo = RemoteAppVersionInfo(
            versionCode = 127,
            versionName = "2.6.0",
            minSupportedVersionCode = 125,
            mandatory = false,
            apkUrl = "https://yadin.manico.es/Yadin.apk",
            sha256 = "",
            sizeBytes = 0L,
            publishedAt = "",
            releaseNotesFa = "",
            releaseNotesEn = ""
        )
        assertFalse(AppVersionParser.isMandatoryUpdate(optionalInfo, localVersionCode = 126))
        assertFalse(AppVersionParser.isMandatoryUpdate(optionalInfo, localVersionCode = 125))
        assertTrue(AppVersionParser.isMandatoryUpdate(optionalInfo, localVersionCode = 124))

        val forcedInfo = optionalInfo.copy(mandatory = true)
        assertTrue(AppVersionParser.isMandatoryUpdate(forcedInfo, localVersionCode = 126))
    }

    @Test(expected = SecurityException::class)
    fun `parse rejects non-HTTPS apkUrl`() {
        val json = """
            {
              "versionCode": 127,
              "versionName": "2.6.0",
              "apkUrl": "http://yadin.manico.es/Yadin.apk"
            }
        """.trimIndent()

        AppVersionParser.parse(json)
    }

    @Test(expected = SecurityException::class)
    fun `parse rejects invalid SHA-256 hex digest`() {
        val json = """
            {
              "versionCode": 127,
              "versionName": "2.6.0",
              "apkUrl": "https://yadin.manico.es/Yadin.apk",
              "sha256": "invalid-short-hash"
            }
        """.trimIndent()

        AppVersionParser.parse(json)
    }

    @Test
    fun `hasZipApkMagic accepts PK header and rejects HTML error page`() {
        assertTrue(AppVersionParser.hasZipApkMagic(byteArrayOf(0x50, 0x4B, 0x03, 0x04)))
        assertFalse(AppVersionParser.hasZipApkMagic("<!DOCTYPE html>".toByteArray(Charsets.UTF_8)))
        assertFalse(AppVersionParser.hasZipApkMagic(byteArrayOf(0x50)))
    }

    @Test
    fun `formatBytesMb formats megabytes cleanly`() {
        assertEquals("18.0", AppVersionParser.formatBytesMb(18L * 1024L * 1024L))
        assertEquals("0.0", AppVersionParser.formatBytesMb(-10L))
    }

    @Test
    fun `isVersionNameNewer compares semantic release names accurately`() {
        assertTrue(AppVersionParser.isVersionNameNewer("7.4", "7.0"))
        assertTrue(AppVersionParser.isVersionNameNewer("7.10", "7.4"))
        assertTrue(AppVersionParser.isVersionNameNewer("v8.0", "7.9"))
        assertFalse(AppVersionParser.isVersionNameNewer("7.0", "7.0"))
        assertFalse(AppVersionParser.isVersionNameNewer("6.9", "7.0"))
        assertFalse(AppVersionParser.isVersionNameNewer("2.5.5", "2.6"))
        assertFalse(AppVersionParser.isVersionNameNewer("invalid", "7.0"))
    }

    @Test
    fun `appendCacheBuster appends query parameter safely`() {
        assertEquals(
            "https://yadin.manico.es/yadin/api/v1/app/version?_t=12345",
            AppVersionParser.appendCacheBuster("https://yadin.manico.es/yadin/api/v1/app/version", 12345L)
        )
        assertEquals(
            "https://yadin.manico.es/yadin/api/v1/app/version?a=1&_t=12345",
            AppVersionParser.appendCacheBuster("https://yadin.manico.es/yadin/api/v1/app/version?a=1", 12345L)
        )
    }
}
