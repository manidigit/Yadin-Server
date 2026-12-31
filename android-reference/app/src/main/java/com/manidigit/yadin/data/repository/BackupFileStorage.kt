package com.manidigit.yadin.data.repository

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.BufferedOutputStream
import java.io.BufferedWriter
import java.io.File
import java.io.OutputStreamWriter
import java.io.Writer
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.zip.GZIPOutputStream

/**
 * Local backup & rotating safety-backup storage helper extracted from BackupRepository.kt.
 * Writes compressed `.json.gz` safety snapshots atomically and keeps up to [maxSafetyBackups]
 * recent snapshots (supporting both `.json.gz` and legacy `.json` files).
 */
internal class BackupFileStorage(
    private val context: Context,
    private val writeFullBackupJson: suspend (Writer) -> Unit,
    private val maxSafetyBackups: Int = BackupRepository.MAX_SAFETY_BACKUPS
) {

    suspend fun saveBackupToFile(jsonString: String, filename: String): File = withContext(Dispatchers.IO) {
        val backupsDir = File(context.filesDir, "backups")
        if (!backupsDir.exists()) backupsDir.mkdirs()
        val file = File(backupsDir, filename)
        file.writeText(jsonString, Charsets.UTF_8)
        file
    }

    suspend fun createSafetyBackup(): File = withContext(Dispatchers.IO) {
        val safetyDir = File(context.filesDir, "safety_backups")
        if (!safetyDir.exists()) safetyDir.mkdirs()

        val timestamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
        val baseName = "safety_backup_${timestamp}_${System.currentTimeMillis()}"
        val safetyFile = File(safetyDir, "$baseName.json.gz")
        val tempFile = File(safetyDir, "$baseName.tmp")
        try {
            GZIPOutputStream(BufferedOutputStream(tempFile.outputStream())).use { gzOut ->
                BufferedWriter(OutputStreamWriter(gzOut, Charsets.UTF_8)).use { writer ->
                    writeFullBackupJson(writer)
                    writer.flush()
                }
            }
            if (safetyFile.exists()) {
                safetyFile.delete()
            }
            if (!tempFile.renameTo(safetyFile)) {
                tempFile.copyTo(safetyFile, overwrite = true)
                tempFile.delete()
            }
        } catch (e: Exception) {
            tempFile.delete()
            throw e
        }

        rotateSafetyBackups(safetyDir, maxSafetyBackups)
        safetyFile
    }

    suspend fun getSafetyBackups(): List<File> = withContext(Dispatchers.IO) {
        val safetyDir = File(context.filesDir, "safety_backups")
        if (!safetyDir.exists()) return@withContext emptyList()
        listSafetyBackupFiles(safetyDir)
    }

    suspend fun getInternalBackups(): List<File> = withContext(Dispatchers.IO) {
        val backupsDir = File(context.filesDir, "backups")
        if (!backupsDir.exists()) return@withContext emptyList()
        backupsDir.listFiles { f -> f.isFile }?.sortedByDescending { it.lastModified() }?.toList() ?: emptyList()
    }

    companion object {
        internal fun isSafetyBackupFile(file: File): Boolean {
            if (!file.isFile || !file.name.startsWith("safety_backup_")) return false
            val lower = file.name.lowercase(Locale.US)
            return lower.endsWith(".json.gz") || lower.endsWith(".json")
        }

        internal fun listSafetyBackupFiles(safetyDir: File): List<File> {
            return safetyDir.listFiles { f -> isSafetyBackupFile(f) }
                ?.sortedByDescending { it.lastModified() }
                ?: emptyList()
        }

        internal fun rotateSafetyBackups(safetyDir: File, maxKeep: Int) {
            try {
                val files = listSafetyBackupFiles(safetyDir)
                if (files.size > maxKeep) {
                    files.drop(maxKeep).forEach { oldFile ->
                        oldFile.delete()
                    }
                }
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }
}
