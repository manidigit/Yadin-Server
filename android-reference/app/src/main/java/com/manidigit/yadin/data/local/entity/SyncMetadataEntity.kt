package com.manidigit.yadin.data.local.entity

import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * جدول فراداده‌های محلی همگام‌سازی (مانند آخرین cursor، زمان آخرین سینک و وضعیت آپلود اولیه).
 * مقادیر این جدول صرفاً محلی هستند و هرگز به تنظیمات حساب کاربر روی سرور ارسال نمی‌شوند.
 */
@Entity(tableName = "sync_metadata")
data class SyncMetadataEntity(
    @PrimaryKey val key: String,
    val value: String
)
