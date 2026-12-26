package com.manidigit.yadin.data.repository

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.Writer
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Local backup & rotating safety-backup storage helper extracted from BackupRepository.kt.
 * Keeps up to [maxSafetyBackups] recent safety snapshots before destructive/merge restores.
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
        val safetyFile = File(safetyDir, "safety_backup_${timestamp}_${System.currentTimeMillis()}.json")
        safetyFile.bufferedWriter(Charsets.UTF_8).use { writer ->
            writeFullBackupJson(writer)
        }

        rotateSafetyBackups(safetyDir)
        safetyFile
    }

    private fun rotateSafetyBackups(safetyDir: File) {
        try {
            val files = safetyDir.listFiles { f ->
                f.isFile && f.name.startsWith("safety_backup_") && f.name.endsWith(".json")
            }?.sortedByDescending { it.lastModified() } ?: emptyList()

            if (files.size > maxSafetyBackups) {
                files.drop(maxSafetyBackups).forEach { oldFile ->
                    oldFile.delete()
                }
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    suspend fun getSafetyBackups(): List<File> = withContext(Dispatchers.IO) {
        val safetyDir = File(context.filesDir, "safety_backups")
        if (!safetyDir.exists()) return@withContext emptyList()
        safetyDir.listFiles { f ->
            f.isFile && f.name.startsWith("safety_backup_") && f.name.endsWith(".json")
        }?.sortedByDescending { it.lastModified() }?.toList() ?: emptyList()
    }

    suspend fun getInternalBackups(): List<File> = withContext(Dispatchers.IO) {
        val backupsDir = File(context.filesDir, "backups")
        if (!backupsDir.exists()) return@withContext emptyList()
        backupsDir.listFiles { f -> f.isFile }?.sortedByDescending { it.lastModified() }?.toList() ?: emptyList()
    }
}
