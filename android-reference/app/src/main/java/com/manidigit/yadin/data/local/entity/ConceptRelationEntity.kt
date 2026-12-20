package com.manidigit.yadin.data.local.entity

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey
import com.manidigit.yadin.domain.model.RelationType

@Entity(
    tableName = "concept_relations",
    foreignKeys = [
        ForeignKey(
            entity = ConceptEntity::class,
            parentColumns = ["id"],
            childColumns = ["sourceConceptId"],
            onDelete = ForeignKey.CASCADE
        ),
        ForeignKey(
            entity = ConceptEntity::class,
            parentColumns = ["id"],
            childColumns = ["targetConceptId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [
        Index("sourceConceptId"),
        Index("targetConceptId"),
        Index("relationType"),
        Index(value = ["targetConceptId", "relationType"]),
        Index(value = ["sourceConceptId", "targetConceptId", "relationType"], unique = true)
    ]
)
data class ConceptRelationEntity(
    @PrimaryKey val id: String,
    val sourceConceptId: String,
    val targetConceptId: String,
    val relationType: RelationType,
    val isBidirectional: Boolean = false,
    val confidence: Double = 1.0,
    val source: String = "SEED", // "SEED", "ADMIN", "USER"
    val note: String? = null,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis()
)
