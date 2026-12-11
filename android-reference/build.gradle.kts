plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.ksp) apply false
}

tasks.register("syncLiveSeed") {
    group = "yadin"
    description = "Fetches the latest published vocabulary database from https://yadin.manico.es/yadin/api/v1 into assets/seed/ and seed/."

    doLast {
        val repoRoot = rootDir.parentFile
        val scriptFile = File(repoRoot, "scripts/sync_live_seed.py")
        require(scriptFile.exists()) { "Live seed sync script not found: ${scriptFile.absolutePath}" }

        val process = ProcessBuilder("python3", scriptFile.absolutePath, "--root", repoRoot.absolutePath)
            .directory(repoRoot)
            .inheritIO()
            .start()
        val exitCode = process.waitFor()
        if (exitCode != 0) {
            throw GradleException("scripts/sync_live_seed.py failed with exit code $exitCode")
        }
    }
}

tasks.register("packageRemoteSeed") {
    group = "yadin"
    description = "Compresses app/src/main/assets/seed/vocabulary_seed.json into seed/vocabulary_seed.json.gz and updates seed/seed_manifest.json using seed_meta.json."

    doLast {
        val sourceFile = file("app/src/main/assets/seed/vocabulary_seed.json")
        require(sourceFile.exists()) { "Source seed file not found: ${sourceFile.absolutePath}" }
        val metaFile = file("app/src/main/assets/seed/seed_meta.json")

        val seedDir = file("seed")
        if (!seedDir.exists()) seedDir.mkdirs()

        val gzFile = File(seedDir, "vocabulary_seed.json.gz")
        val manifestFile = File(seedDir, "seed_manifest.json")

        sourceFile.inputStream().buffered().use { input ->
            java.util.zip.GZIPOutputStream(gzFile.outputStream().buffered()).use { gzipOut ->
                input.copyTo(gzipOut, bufferSize = 32 * 1024)
            }
        }

        val sha256 = java.security.MessageDigest.getInstance("SHA-256").let { md ->
            gzFile.inputStream().buffered().use { fis ->
                val buf = ByteArray(32 * 1024)
                while (true) {
                    val read = fis.read(buf)
                    if (read <= 0) break
                    md.update(buf, 0, read)
                }
            }
            md.digest().joinToString("") { "%02x".format(it) }
        }

        val metaText = if (metaFile.exists()) metaFile.readText(Charsets.UTF_8) else ""
        fun metaInt(key: String): Int? = Regex("\"$key\"\\s*:\\s*(\\d+)").find(metaText)?.groupValues?.get(1)?.toIntOrNull()
        fun metaStr(key: String): String? = Regex("\"$key\"\\s*:\\s*\"([^\"]*)\"").find(metaText)?.groupValues?.get(1)

        val seedRevision = (project.findProperty("seedRevision") as? String)?.toIntOrNull() ?: metaInt("seedRevision") ?: 135
        val seedVersion = (project.findProperty("seedVersion") as? String)?.takeIf { it.isNotBlank() } ?: metaStr("seedVersion") ?: "rev_$seedRevision"
        val conceptCount = (project.findProperty("conceptCount") as? String)?.toIntOrNull() ?: metaInt("conceptCount") ?: 13459
        val relationCount = (project.findProperty("relationCount") as? String)?.toIntOrNull() ?: metaInt("relationCount") ?: 17584
        val updatedAt = (project.findProperty("updatedAt") as? String)?.takeIf { it.isNotBlank() }
            ?: metaStr("updatedAt")
            ?: java.time.LocalDate.now().toString()
        val downloadUrl = (project.findProperty("downloadUrl") as? String)?.takeIf { it.isNotBlank() }
            ?: "https://yadin.manico.es/yadin/api/v1/vocabulary/snapshot"
        val changelogFa = (project.findProperty("changelogFa") as? String)?.takeIf { it.isNotBlank() }
            ?: "همگام‌سازی خودکار بانک واژگان از سرور یادین (بازبینی $seedRevision)."
        val changelogEn = (project.findProperty("changelogEn") as? String)?.takeIf { it.isNotBlank() }
            ?: "Live vocabulary database synced from Yadin server (revision $seedRevision)."

        fun esc(s: String): String = s
            .replace("\\", "\\\\")
            .replace("\"", "\\\"")
            .replace("\n", "\\n")

        val manifestJson = buildString {
            appendLine("{")
            appendLine("  \"schemaVersion\": 1,")
            appendLine("  \"seedRevision\": $seedRevision,")
            appendLine("  \"seedVersion\": \"${esc(seedVersion)}\",")
            appendLine("  \"conceptCount\": $conceptCount,")
            appendLine("  \"updatedAt\": \"${esc(updatedAt)}\",")
            appendLine("  \"sizeBytes\": ${gzFile.length()},")
            appendLine("  \"sha256\": \"$sha256\",")
            appendLine("  \"compressed\": true,")
            appendLine("  \"downloadUrl\": \"${esc(downloadUrl)}\",")
            appendLine("  \"changelogFa\": \"${esc(changelogFa)}\",")
            appendLine("  \"changelogEn\": \"${esc(changelogEn)}\",")
            appendLine("  \"relationCount\": $relationCount")
            appendLine("}")
        }
        manifestFile.writeText(manifestJson, Charsets.UTF_8)
        logger.lifecycle("Generated ${gzFile.path} (${gzFile.length()} bytes) and ${manifestFile.path} (rev=$seedRevision, sha256=$sha256)")
    }
}
