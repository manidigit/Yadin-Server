package com.manidigit.yadin.data.local.entity

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "translations",
    foreignKeys = [
        ForeignKey(
            entity = ConceptEntity::class,
            parentColumns = ["id"],
            childColumns = ["esId"],
            onDelete = ForeignKey.CASCADE
        ),
        ForeignKey(
            entity = ConceptEntity::class,
            parentColumns = ["id"],
            childColumns = ["faId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [
        Index("esId"),
        Index("faId"),
        Index("scope"),
        Index(value = ["scope", "esId", "faId"], unique = true),
        Index(value = ["esId", "deletedAt", "esOrder", "faId"]),
        Index(value = ["faId", "deletedAt", "faOrder", "esId"])
    ]
)
data class TranslationEntity(
    @PrimaryKey val id: String,
    val esId: String,
    val faId: String,
    val esOrder: Int = 0,
    val faOrder: Int = 0,
    val note: String? = null,
    val example: String? = null,
    val source: String = "SEED",
    val scope: String = "global",
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val deletedAt: Long? = null
)
