package com.manidigit.yadin.data.local.entity

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * صف ماندگار تغییرات آفلاین برای همگام‌سازی ایمن با سرور یادین (Offline-First Outbox).
 * هر عملیات دارای شناسه یکتای UUID ([operationId]) جهت جلوگیری از ثبت تکراری روی سرور است.
 */
@Entity(
    tableName = "sync_outbox",
    indices = [
        Index(value = ["operationId"], unique = true),
        Index(value = ["entityType", "entityId"]),
        Index(value = ["createdAt"]),
        Index(value = ["userId", "id"]),
        Index(value = ["userId", "entityType", "entityId"])
    ]
)
data class SyncOutboxEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val userId: String = "",
    val operationId: String,
    val entityType: String,
    val entityId: String,
    val operation: String,
    val payloadJson: String,
    val createdAt: Long = System.currentTimeMillis(),
    val retryCount: Int = 0,
    val lastError: String? = null
)
