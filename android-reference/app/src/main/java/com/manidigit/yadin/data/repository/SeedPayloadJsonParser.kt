package com.manidigit.yadin.data.repository

import android.util.JsonReader
import android.util.JsonToken
import com.manidigit.yadin.data.local.entity.CategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ConceptRelationEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.GrammarRole
import com.manidigit.yadin.domain.model.RelationType
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import java.io.InputStream
import java.io.InputStreamReader

internal data class SeedPersianLink(
    val faId: String, val translationId: String, val order: Int, val stage: Int,
    val type: EntryType, val difficulty: VocabularyDifficulty, val example: String?
)

internal data class ParsedSeedPayload(
    val persianLinks: MutableMap<String, SeedPersianLink> = mutableMapOf(),
    val retiredGlobalIds: MutableSet<String> = mutableSetOf(),
    val categories: MutableList<CategoryEntity> = mutableListOf(),
    val concepts: MutableList<ConceptEntity> = mutableListOf(),
    val contents: MutableList<ContentEntity> = mutableListOf(),
    val seedDifficultyStates: MutableList<DifficultyStateEntity> = mutableListOf(),
    val seedConceptCategories: MutableList<ConceptCategoryEntity> = mutableListOf(),
    val seedRelations: MutableList<ConceptRelationEntity> = mutableListOf(),
    val obsoleteSeedConceptIds: MutableSet<String> = mutableSetOf()
)

internal object SeedPayloadJsonParser {
    fun parse(inputStream: InputStream): ParsedSeedPayload {
        val result = ParsedSeedPayload()
        val reader = JsonReader(InputStreamReader(inputStream, "UTF-8"))
        reader.use {
            it.beginObject()
            while (it.hasNext()) {
                when (it.nextName()) {
                    "data" -> parseVocabularyObject(it, result)
                    "payloads" -> {
                        it.beginObject()
                        while (it.hasNext()) {
                            val payloadName = it.nextName()
                            if (payloadName == "VOCABULARY") {
                                parseVocabularyObject(it, result)
                            } else {
                                it.skipValue()
                            }
                        }
                        it.endObject()
                    }
                    else -> it.skipValue()
                }
            }
            it.endObject()
        }
        return result
    }

    private fun parseVocabularyObject(reader: JsonReader, target: ParsedSeedPayload) {
        reader.beginObject()
        while (reader.hasNext()) {
            when (reader.nextName()) {
                "categories" -> parseCategories(reader, target.categories)
                "concepts" -> parseConcepts(reader, target.concepts)
                "contents" -> parseContents(reader, target.contents, target.persianLinks)
                "retiredGlobalIds" -> parseObsoleteConceptIds(reader, target.retiredGlobalIds)
                "difficultyStates" -> parseDifficultyStates(reader, target.seedDifficultyStates)
                "conceptCategories" -> parseConceptCategories(reader, target.seedConceptCategories)
                "obsoleteConceptIds" -> parseObsoleteConceptIds(reader, target.obsoleteSeedConceptIds)
                "relations" -> parseRelations(reader, target.seedRelations)
                else -> reader.skipValue()
            }
        }
        reader.endObject()
    }

    private fun parseCategories(reader: JsonReader, out: MutableList<CategoryEntity>) {
        reader.beginArray()
        var sortOrder = 0
        while (reader.hasNext()) {
            reader.beginObject()
            var id = ""
            var catName = ""
            while (reader.hasNext()) {
                when (reader.nextName()) {
                    "id" -> id = reader.nextString()
                    "name" -> catName = reader.nextString()
                    else -> reader.skipValue()
                }
            }
            reader.endObject()
            if (id.isNotEmpty() && catName.isNotEmpty()) {
                out.add(CategoryEntity(id, catName, sortOrder++, false))
            }
        }
        reader.endArray()
    }

    private fun parseConcepts(reader: JsonReader, out: MutableList<ConceptEntity>) {
        reader.beginArray()
        val fallbackNow = System.currentTimeMillis()
        while (reader.hasNext()) {
            reader.beginObject()
            var id = ""
            var categoryId: String? = null
            var entryTypeStr = "WORD"
            var act = true
            var cAt = fallbackNow
            var uAt = fallbackNow
            var grammarRoleStr: String? = null
            var isNeg = false
            var priorityStage: Int? = null
            while (reader.hasNext()) {
                when (reader.nextName()) {
                    "id" -> id = reader.nextString()
                    "categoryId" -> {
                        if (reader.peek() == JsonToken.NULL) {
                            reader.nextNull()
                        } else {
                            categoryId = reader.nextString()
                        }
                    }
                    "entryType" -> entryTypeStr = reader.nextString()
                    "active" -> act = reader.nextBoolean()
                    "createdAt" -> cAt = reader.nextLong()
                    "updatedAt" -> uAt = reader.nextLong()
                    "grammarRole" -> {
                        if (reader.peek() == JsonToken.NULL) {
                            reader.nextNull()
                        } else {
                            grammarRoleStr = reader.nextString()
                        }
                    }
                    "isNegative" -> {
                        if (reader.peek() == JsonToken.NULL) {
                            reader.nextNull()
                        } else {
                            isNeg = reader.nextBoolean()
                        }
                    }
                    "priorityStage" -> {
                        if (reader.peek() == JsonToken.NULL) {
                            reader.nextNull()
                        } else {
                            val parsed = reader.nextInt()
                            if (parsed in 1..20) priorityStage = parsed
                        }
                    }
                    else -> reader.skipValue()
                }
            }
            reader.endObject()
            if (id.isNotEmpty()) {
                val eType = try { EntryType.valueOf(entryTypeStr) } catch (_: Exception) { EntryType.WORD }
                val gRole = GrammarRole.fromString(grammarRoleStr)
                out.add(ConceptEntity(id, eType, categoryId, act, cAt, uAt, gRole, isNeg, scope = "global", priorityStage = priorityStage))
            }
        }
        reader.endArray()
    }

    private fun parseContents(reader: JsonReader, out: MutableList<ContentEntity>, links: MutableMap<String, SeedPersianLink>) {
        reader.beginArray()
        while (reader.hasNext()) {
            reader.beginObject()
            var id = ""
            var conceptId = ""
            var lang = "es"
            var text = ""
            var canonical = ""
            var notes: String? = null
            var transIdx = 0
            var faId = ""
            var linkId = ""
            var order = 0
            var stage = 0
            var type = ""
            var difficulty = ""
            var example = ""
            while (reader.hasNext()) {
                when (reader.nextName()) {
                    "id" -> id = reader.nextString()
                    "conceptId" -> conceptId = reader.nextString()
                    "languageCode" -> lang = reader.nextString()
                    "text" -> text = reader.nextString()
                    "canonicalKey" -> canonical = reader.nextString()
                    "notes", "note" -> {
                        if (reader.peek() == JsonToken.NULL) {
                            reader.nextNull()
                        } else {
                            notes = reader.nextString()
                        }
                    }
                    "faId" -> faId = reader.nextString()
                    "translationId" -> linkId = reader.nextString()
                    "faOrder" -> order = reader.nextInt()
                    "faStage" -> stage = reader.nextInt()
                    "faType" -> type = reader.nextString()
                    "faDifficulty" -> difficulty = reader.nextString()
                    "example" -> if (reader.peek() == JsonToken.NULL) reader.nextNull() else example = reader.nextString()
                    "translationIndex" -> transIdx = reader.nextInt()
                    else -> reader.skipValue()
                }
            }
            reader.endObject()
            if (id.isNotEmpty() && conceptId.isNotEmpty()) {
                if (canonical.isEmpty()) {
                    canonical = TextUtilities.toCanonicalKey(text)
                }
                if (faId.isNotBlank()) {
                    require(lang == "fa" && stage in 1..20 && order >= 0 && linkId.isNotBlank())
                    links[id] = SeedPersianLink(faId, linkId, order, stage, EntryType.valueOf(type),
                        VocabularyDifficulty.valueOf(difficulty), example.takeIf { it.isNotBlank() })
                }
                out.add(ContentEntity(id, conceptId, lang, text, canonical, notes, transIdx))
            }
        }
        reader.endArray()
    }

    private fun parseDifficultyStates(reader: JsonReader, out: MutableList<DifficultyStateEntity>) {
        reader.beginArray()
        while (reader.hasNext()) {
            reader.beginObject()
            var id = ""
            var conceptId = ""
            var dirStr = "NORMAL"
            var currStr = "EASY"
            var consCorrect = 0
            var consWrong = 0
            var reachedVh = false
            while (reader.hasNext()) {
                when (reader.nextName()) {
                    "id" -> id = reader.nextString()
                    "conceptId" -> conceptId = reader.nextString()
                    "direction" -> dirStr = reader.nextString()
                    "current" -> currStr = reader.nextString()
                    "consecutiveCorrect" -> consCorrect = reader.nextInt()
                    "consecutiveWrong" -> consWrong = reader.nextInt()
                    "hasReachedVeryHard" -> reachedVh = reader.nextBoolean()
                    else -> reader.skipValue()
                }
            }
            reader.endObject()
            if (id.isNotEmpty() && conceptId.isNotEmpty()) {
                val cardDir = try { CardDirection.valueOf(dirStr) } catch (_: Exception) { CardDirection.NORMAL }
                val diffVal = try { VocabularyDifficulty.valueOf(currStr) } catch (_: Exception) { VocabularyDifficulty.EASY }
                out.add(
                    DifficultyStateEntity(
                        id = id,
                        conceptId = conceptId,
                        direction = cardDir,
                        current = diffVal,
                        consecutiveCorrect = consCorrect,
                        consecutiveWrong = consWrong,
                        hasReachedVeryHard = reachedVh || diffVal == VocabularyDifficulty.VERY_HARD
                    )
                )
            }
        }
        reader.endArray()
    }

    private fun parseConceptCategories(reader: JsonReader, out: MutableList<ConceptCategoryEntity>) {
        reader.beginArray()
        while (reader.hasNext()) {
            reader.beginObject()
            var cId = ""
            var catId = ""
            while (reader.hasNext()) {
                when (reader.nextName()) {
                    "conceptId" -> cId = reader.nextString()
                    "categoryId" -> catId = reader.nextString()
                    else -> reader.skipValue()
                }
            }
            reader.endObject()
            if (cId.isNotEmpty() && catId.isNotEmpty()) {
                out.add(ConceptCategoryEntity(cId, catId))
            }
        }
        reader.endArray()
    }

    private fun parseObsoleteConceptIds(reader: JsonReader, out: MutableSet<String>) {
        reader.beginArray()
        while (reader.hasNext()) {
            val obsId = reader.nextString()
            if (obsId.isNotEmpty()) {
                out.add(obsId)
            }
        }
        reader.endArray()
    }

    private fun parseRelations(reader: JsonReader, out: MutableList<ConceptRelationEntity>) {
        reader.beginArray()
        while (reader.hasNext()) {
            reader.beginObject()
            var id = ""
            var srcId = ""
            var tgtId = ""
            var relTypeStr = "RELATED_TO"
            var isBi = false
            var conf = 1.0
            var srcOrigin = "SEED"
            var note: String? = null
            while (reader.hasNext()) {
                when (reader.nextName()) {
                    "id" -> id = reader.nextString()
                    "sourceConceptId" -> srcId = reader.nextString()
                    "targetConceptId" -> tgtId = reader.nextString()
                    "relationType" -> relTypeStr = reader.nextString()
                    "isBidirectional" -> {
                        if (reader.peek() == JsonToken.NULL) reader.nextNull()
                        else isBi = reader.nextBoolean()
                    }
                    "confidence" -> {
                        if (reader.peek() == JsonToken.NULL) reader.nextNull()
                        else conf = reader.nextDouble()
                    }
                    "source" -> {
                        if (reader.peek() == JsonToken.NULL) reader.nextNull()
                        else srcOrigin = reader.nextString()
                    }
                    "note" -> {
                        if (reader.peek() == JsonToken.NULL) reader.nextNull()
                        else note = reader.nextString().takeIf { it.isNotBlank() }
                    }
                    else -> reader.skipValue()
                }
            }
            reader.endObject()
            val rType = RelationType.fromString(relTypeStr)
            if (id.isNotEmpty() && srcId.isNotEmpty() && tgtId.isNotEmpty() && srcId != tgtId && rType != null) {
                out.add(
                    ConceptRelationEntity(
                        id = id,
                        sourceConceptId = srcId,
                        targetConceptId = tgtId,
                        relationType = rType,
                        isBidirectional = isBi,
                        confidence = conf.coerceIn(0.0, 1.0),
                        source = srcOrigin.ifBlank { "SEED" },
                        note = note
                    )
                )
            }
        }
        reader.endArray()
    }
}
