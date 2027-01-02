package com.manidigit.yadin.data.local.entity

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.VocabularyDifficulty

@Entity(
    tableName = "concepts",
    indices = [
        Index("categoryId"),
        Index("active"),
        Index("grammarRole"),
        Index("isNegative"),
        Index("scope"),
        Index("priorityStage"),
        Index("languageCode"),
        Index(value = ["languageCode", "active", "scope"]),
        Index(value = ["scope", "languageCode", "fullText"]),
        Index(value = ["languageCode", "active", "defaultDifficulty"])
    ]
)
data class ConceptEntity(
    @PrimaryKey val id: String,
    val entryType: EntryType = EntryType.WORD,
    val categoryId: String? = null,
    val active: Boolean = true,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val grammarRole: GrammarRole? = null,
    val isNegative: Boolean = false,
    val scope: String = "personal",
    val priorityStage: Int? = null,
    val languageCode: String = "es",
    val fullText: String? = null,
    val defaultDifficulty: VocabularyDifficulty = VocabularyDifficulty.MEDIUM,
    val note: String? = null
)
