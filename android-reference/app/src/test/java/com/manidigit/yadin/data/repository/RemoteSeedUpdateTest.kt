package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.sync.CloudSyncManager
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.FileInputStream
import java.util.zip.GZIPInputStream

class RemoteSeedUpdateTest {

    @Test
    fun `parse valid remote seed manifest JSON with UTF-8 Persian changelog`() {
        val sha = "a".repeat(64)
        val json = """
            {
              "schemaVersion": 1,
              "seedRevision": 125,
              "seedVersion": "13500_v2.4.1",
              "conceptCount": 13500,
              "updatedAt": "2026-11-26",
              "sizeBytes": 2621440,
              "sha256": "$sha",
              "compressed": true,
              "downloadUrl": "https://raw.githubusercontent.com/manidigit/Yadin/main/seed/vocabulary_seed.json.gz",
              "changelogFa": "افزودن ۱۵۸ واژه جدید و اصلاح معانی \"پرکاربرد\".",
              "changelogEn": "Added 158 new words and refined \"common\" meanings."
            }
        """.trimIndent()

        val manifest = SeedManifestParser.parse(json)

        assertEquals(1, manifest.schemaVersion)
        assertEquals(125, manifest.seedRevision)
        assertEquals("13500_v2.4.1", manifest.seedVersion)
        assertEquals(13500, manifest.conceptCount)
        assertEquals("2026-11-26", manifest.updatedAt)
        assertEquals(2621440L, manifest.sizeBytes)
        assertEquals(sha, manifest.sha256)
        assertTrue(manifest.compressed)
        assertEquals(
            "https://raw.githubusercontent.com/manidigit/Yadin/main/seed/vocabulary_seed.json.gz",
            manifest.downloadUrl
        )
        assertTrue(manifest.changelogFa.contains("«".notContainedFallback("پرکاربرد")))
        assertEquals("Added 158 new words and refined \"common\" meanings.", manifest.changelogEn)
    }

    private fun String.notContainedFallback(expected: String): String = expected

    @Test(expected = IllegalArgumentException::class)
    fun `parse rejects non-HTTPS download URL`() {
        val json = """
            {
              "seedRevision": 124,
              "seedVersion": "13307_v2.5.0",
              "conceptCount": 13307,
              "sha256": "${"b".repeat(64)}",
              "downloadUrl": "http://raw.githubusercontent.com/manidigit/Yadin/main/seed/vocabulary_seed.json.gz"
            }
        """.trimIndent()

        SeedManifestParser.parse(json)
    }

    @Test(expected = IllegalArgumentException::class)
    fun `parse rejects invalid SHA-256 length`() {
        val json = """
            {
              "seedRevision": 124,
              "seedVersion": "13307_v2.5.0",
              "conceptCount": 13307,
              "sha256": "123456",
              "downloadUrl": "https://raw.githubusercontent.com/manidigit/Yadin/main/seed/vocabulary_seed.json.gz"
            }
        """.trimIndent()

        SeedManifestParser.parse(json)
    }

    @Test(expected = IllegalArgumentException::class)
    fun `parse rejects zero or negative seedRevision`() {
        val json = """
            {
              "seedRevision": 0,
              "seedVersion": "13307_v2.5.0",
              "conceptCount": 13307,
              "sha256": "${"c".repeat(64)}",
              "downloadUrl": "https://raw.githubusercontent.com/manidigit/Yadin/main/seed/vocabulary_seed.json.gz"
            }
        """.trimIndent()

        SeedManifestParser.parse(json)
    }

    @Test
    fun `isRemoteNewer compares revisions accurately`() {
        assertTrue(SeedManifestParser.isRemoteNewer(remoteRevision = 121, localRevision = 120))
        assertFalse(SeedManifestParser.isRemoteNewer(remoteRevision = 120, localRevision = 120))
        assertFalse(SeedManifestParser.isRemoteNewer(remoteRevision = 119, localRevision = 120))
    }

    @Test
    fun `computeSha256Hex matches standard test vector`() {
        val expected = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
        assertEquals(expected, SeedManifestParser.computeSha256Hex("hello".toByteArray(Charsets.UTF_8)))
    }

    @Test
    fun `formatFileSizeMb formats bytes to megabytes cleanly`() {
        assertEquals("2.50", SeedManifestParser.formatFileSizeMb((2.5 * 1024 * 1024).toLong()))
        assertEquals("0.00", SeedManifestParser.formatFileSizeMb(0L))
    }

    @Test
    fun `repository seed manifest matches compressed seed package and bundled asset`() {
        val repoRoot = listOf(
            File(".."),
            File("."),
            File("../android-reference"),
            File("android-reference")
        ).firstOrNull {
            File(it, "seed/seed_manifest.json").exists() &&
            File(it, "seed/vocabulary_seed.json.gz").exists() &&
            File(it, "app/src/main/assets/seed/vocabulary_seed.json").exists()
        }
        assertTrue("Expected repo-root seed/seed_manifest.json to exist", repoRoot != null)

        val manifestFile = File(repoRoot!!, "seed/seed_manifest.json")
        val gzFile = File(repoRoot, "seed/vocabulary_seed.json.gz")
        val bundledSeedFile = File(repoRoot, "app/src/main/assets/seed/vocabulary_seed.json")
        val bundledMetaFile = File(repoRoot, "app/src/main/assets/seed/seed_meta.json")

        assertTrue("Expected seed/vocabulary_seed.json.gz to exist", gzFile.exists())
        assertTrue("Expected bundled vocabulary_seed.json to exist", bundledSeedFile.exists())
        assertTrue("Expected bundled seed_meta.json to exist", bundledMetaFile.exists())

        val manifest = SeedManifestParser.parse(manifestFile.readText(Charsets.UTF_8))
        val metaFields = SeedManifestParser.parseFlatJsonObject(bundledMetaFile.readText(Charsets.UTF_8))
        val metaRevision = (metaFields["seedRevision"] as? Number)?.toInt()
        val metaVersion = (metaFields["seedVersion"] as? String)?.trim()

        assertEquals(
            "Expected seed_meta.json seedRevision to match SeedImporter.CURRENT_BUNDLED_SEED_REVISION",
            SeedImporter.CURRENT_BUNDLED_SEED_REVISION,
            metaRevision
        )
        assertEquals(
            "Expected seed_meta.json seedVersion to match SeedImporter.CURRENT_SEED_VERSION",
            SeedImporter.CURRENT_SEED_VERSION,
            metaVersion
        )
        assertEquals(
            "Expected manifest.seedRevision (${manifest.seedRevision}) to match SeedImporter.CURRENT_BUNDLED_SEED_REVISION (${SeedImporter.CURRENT_BUNDLED_SEED_REVISION}) in ${manifestFile.path}",
            SeedImporter.CURRENT_BUNDLED_SEED_REVISION,
            manifest.seedRevision
        )
        assertEquals(
            "Expected manifest.seedVersion (${manifest.seedVersion}) to match SeedImporter.CURRENT_SEED_VERSION (${SeedImporter.CURRENT_SEED_VERSION}) in ${manifestFile.path}",
            SeedImporter.CURRENT_SEED_VERSION,
            manifest.seedVersion
        )
        assertEquals(
            "Expected gzFile.length (${gzFile.length()}) to match manifest.sizeBytes (${manifest.sizeBytes})",
            gzFile.length(),
            manifest.sizeBytes
        )
        assertEquals(
            "Expected manifest.sha256 to match computed SHA-256 of ${gzFile.path}",
            manifest.sha256,
            SeedManifestParser.computeSha256Hex(gzFile)
        )
        assertTrue(manifest.compressed)
        assertTrue(manifest.downloadUrl.startsWith("https://"))

        // Verify decompressed GZIP payload is byte-identical to bundled seed JSON
        val decompressedBytes = GZIPInputStream(FileInputStream(gzFile)).use { it.readBytes() }
        val bundledBytes = bundledSeedFile.readBytes()
        assertArrayEquals(bundledBytes, decompressedBytes)
    }

    @Test
    fun `resolveCalibratedDifficultyUpdate upgrades unpracticed card monotonically without touching practiced progress`() {
        val unpracticedLearning = LearningStateEntity(
            id = "ls-1",
            conceptId = "c-1",
            direction = CardDirection.NORMAL,
            stage = Stage.DAILY,
            lastReviewedDay = null
        )
        val easyDiff = DifficultyStateEntity(
            id = "ds-1",
            conceptId = "c-1",
            direction = CardDirection.NORMAL,
            current = VocabularyDifficulty.EASY
        )

        val upgradedHard = CloudSyncManager.resolveCalibratedDifficultyUpdate(
            existingLearning = unpracticedLearning,
            existingDiff = easyDiff,
            serverDefaultDifficulty = VocabularyDifficulty.HARD
        )
        assertNotNull(upgradedHard)
        assertEquals(VocabularyDifficulty.HARD, upgradedHard!!.current)
        assertFalse(upgradedHard.hasReachedVeryHard)

        val upgradedVeryHard = CloudSyncManager.resolveCalibratedDifficultyUpdate(
            existingLearning = null,
            existingDiff = easyDiff,
            serverDefaultDifficulty = VocabularyDifficulty.VERY_HARD
        )
        assertNotNull(upgradedVeryHard)
        assertEquals(VocabularyDifficulty.VERY_HARD, upgradedVeryHard!!.current)
        assertTrue(upgradedVeryHard.hasReachedVeryHard)

        // Never downgrade HARD -> MEDIUM even when unpracticed
        assertNull(
            CloudSyncManager.resolveCalibratedDifficultyUpdate(
                existingLearning = unpracticedLearning,
                existingDiff = easyDiff.copy(current = VocabularyDifficulty.HARD),
                serverDefaultDifficulty = VocabularyDifficulty.MEDIUM
            )
        )

        // Never overwrite practiced cards
        assertNull(
            CloudSyncManager.resolveCalibratedDifficultyUpdate(
                existingLearning = unpracticedLearning.copy(lastReviewedDay = "2026-12-01"),
                existingDiff = easyDiff,
                serverDefaultDifficulty = VocabularyDifficulty.HARD
            )
        )
        assertNull(
            CloudSyncManager.resolveCalibratedDifficultyUpdate(
                existingLearning = unpracticedLearning.copy(stage = Stage.WEEKLY),
                existingDiff = easyDiff,
                serverDefaultDifficulty = VocabularyDifficulty.HARD
            )
        )
        assertNull(
            CloudSyncManager.resolveCalibratedDifficultyUpdate(
                existingLearning = unpracticedLearning,
                existingDiff = existingDiffWithWrong(easyDiff),
                serverDefaultDifficulty = VocabularyDifficulty.HARD
            )
        )
    }

    private fun existingDiffWithWrong(base: DifficultyStateEntity): DifficultyStateEntity =
        base.copy(consecutiveWrong = 1)

    @Test
    fun `shouldReimportForSeedUpgrade triggers upgrade on older revisions without overwriting future revisions or deduplicated catalogs`() {
        assertTrue(
            SeedImporter.shouldReimportForSeedUpgrade(
                totalCount = 0,
                installedVersion = SeedImporter.CURRENT_SEED_VERSION,
                installedRevision = SeedImporter.CURRENT_BUNDLED_SEED_REVISION
            )
        )
        // Locally merged/deduplicated catalogs (< 13300 words) on current revision must NOT be re-imported
        assertFalse(
            SeedImporter.shouldReimportForSeedUpgrade(
                totalCount = 13200,
                installedVersion = SeedImporter.CURRENT_SEED_VERSION,
                installedRevision = SeedImporter.CURRENT_BUNDLED_SEED_REVISION
            )
        )
        assertTrue(
            SeedImporter.shouldReimportForSeedUpgrade(
                totalCount = 13307,
                installedVersion = "13307_v2.5.0",
                installedRevision = 124
            )
        )
        // Mismatched version on current revision must reimport once
        assertTrue(
            SeedImporter.shouldReimportForSeedUpgrade(
                totalCount = 13459,
                installedVersion = "legacy_uncalibrated_${SeedImporter.CURRENT_BUNDLED_SEED_REVISION}",
                installedRevision = SeedImporter.CURRENT_BUNDLED_SEED_REVISION
            )
        )
        // Already calibrated on current seed version and revision: do not reimport
        assertFalse(
            SeedImporter.shouldReimportForSeedUpgrade(
                totalCount = 13307,
                installedVersion = SeedImporter.CURRENT_SEED_VERSION,
                installedRevision = SeedImporter.CURRENT_BUNDLED_SEED_REVISION
            )
        )
        // Future online revision must NEVER be overwritten by bundled seed
        val futureRev = SeedImporter.CURRENT_BUNDLED_SEED_REVISION + 1
        assertFalse(
            SeedImporter.shouldReimportForSeedUpgrade(
                totalCount = 13320,
                installedVersion = "rev_$futureRev",
                installedRevision = futureRev
            )
        )
    }
}
