package com.manidigit.yadin.data.local.entity

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "catalog_migration_audit",
    indices = [
        Index("mappingType"),
        Index("esConceptId"),
        Index("faConceptId")
    ]
)
data class CatalogMigrationAuditEntity(
    @PrimaryKey val id: String,
    val mappingType: String,
    val scope: String,
    val legacyContentId: String? = null,
    val esConceptId: String? = null,
    val faConceptId: String? = null,
    val translationId: String? = null,
    val rawText: String? = null,
    val createdAt: Long = System.currentTimeMillis()
)
