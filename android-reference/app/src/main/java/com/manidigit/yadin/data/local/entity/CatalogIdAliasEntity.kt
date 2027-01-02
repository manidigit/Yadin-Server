package com.manidigit.yadin.data.local.entity

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Shared Data Contract v2: Stable alias mapping from legacy local IDs (e.g., seed 150 faId)
 * to canonical catalog UUIDs (e.g., serverFaId). Ensures zero loss of user_card_state,
 * review_history, focus_concepts, or personal relations across catalog upgrades.
 */
@Entity(
    tableName = "catalog_id_aliases",
    indices = [
        Index(value = ["canonicalId"])
    ]
)
data class CatalogIdAliasEntity(
    @PrimaryKey val legacyId: String,
    val canonicalId: String,
    val languageCode: String = "fa",
    val reason: String = "seed150_faId_to_serverFaId",
    val createdAt: Long = System.currentTimeMillis()
)
