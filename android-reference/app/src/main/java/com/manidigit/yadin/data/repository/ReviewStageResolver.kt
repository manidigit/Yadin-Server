package com.manidigit.yadin.data.repository

import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.CandidateMetaRaw
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.domain.algorithm.PriorityPilot
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.LanguageConstants
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal class ReviewStageResolver(
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val achievementDao: AchievementDao,
    private val database: YadinDatabase?,
    private val maxStage: Int = ReviewRepository.MAX_STAGE
) {
    private suspend fun <T> runInTransaction(block: suspend () -> T): T {
        val db = database
        return if (db != null) {
            db.withTransaction { block() }
        } else {
            block()
        }
    }

    suspend fun resolveUserStage(): Int {
        val achievements = achievementDao.getAllAchievements()
        return ReviewRepository.resolveUserStage(achievements)
    }

    suspend fun resolveDynamicStageMap(conceptIds: Collection<String>): Map<String, Int> = withContext(Dispatchers.IO) {
        val ids = conceptIds.asSequence().distinct().toList()
        if (ids.isEmpty()) return@withContext emptyMap()

        if (database == null) {
            val result = HashMap<String, Int>(ids.size)
            ids.chunked(300).forEach { chunk ->
                conceptDao.getClassificationMetaByIds(chunk).forEach { meta ->
                    val stage = PriorityPilot.resolveStage(
                        priorityStage = meta.priorityStage,
                        scope = meta.scope,
                        spanishText = meta.spanishText,
                        entryType = meta.entryType,
                        defaultDifficulty = meta.defaultDifficulty ?: "MEDIUM",
                        categoryName = meta.categoryName,
                        grammarRole = meta.grammarRole
                    )
                    if (stage != null) {
                        result[meta.id] = stage
                    }
                }
            }
            return@withContext result
        }

        val categoryNamesById = conceptDao.getAllCategories().associate { it.id to it.name }
        val result = HashMap<String, Int>(ids.size)
        val backfillByStage = HashMap<Int, MutableList<String>>(maxStage)

        ids.chunked(500).forEach { chunk ->
            val concepts = conceptDao.getConceptsByIds(chunk)
            if (concepts.isEmpty()) return@forEach

            val spanishByConcept = HashMap<String, String>(chunk.size)
            conceptDao.getContentsForConceptsByLanguage(chunk, LanguageConstants.DEFAULT_SOURCE_LANGUAGE)
                .forEach { cnt ->
                    if (!spanishByConcept.containsKey(cnt.conceptId)) {
                        spanishByConcept[cnt.conceptId] = cnt.text
                    }
                }

            val diffByConcept = HashMap<String, String>(chunk.size)
            learningDao.getDifficultyStatesForConcepts(chunk, CardDirection.NORMAL).forEach { ds ->
                if (!diffByConcept.containsKey(ds.conceptId)) {
                    diffByConcept[ds.conceptId] = ds.current.name
                }
            }

            val needJoinedCatIds = concepts.mapNotNull { c ->
                if (c.categoryId == null || !categoryNamesById.containsKey(c.categoryId)) c.id else null
            }
            val joinedCategoryByConcept = if (needJoinedCatIds.isNotEmpty()) {
                val map = HashMap<String, String>(needJoinedCatIds.size)
                conceptDao.getCategoriesForConcepts(needJoinedCatIds).forEach { join ->
                    if (!map.containsKey(join.conceptId)) {
                        map[join.conceptId] = join.name
                    }
                }
                map
            } else {
                emptyMap()
            }

            withContext(Dispatchers.Default) {
                for (c in concepts) {
                    val catName = c.categoryId?.let { categoryNamesById[it] }
                        ?: joinedCategoryByConcept[c.id]
                    val stage = PriorityPilot.resolveStage(
                        priorityStage = c.priorityStage,
                        scope = c.scope,
                        spanishText = spanishByConcept[c.id],
                        entryType = c.entryType.name,
                        defaultDifficulty = diffByConcept[c.id] ?: "MEDIUM",
                        categoryName = catName,
                        grammarRole = c.grammarRole?.name
                    )
                    if (stage != null) {
                        result[c.id] = stage
                        if (c.scope == "global" && c.priorityStage == null) {
                            backfillByStage.getOrPut(stage) { ArrayList() }.add(c.id)
                        }
                    }
                }
            }
        }

        if (backfillByStage.isNotEmpty()) {
            try {
                runInTransaction {
                    for ((stage, stageIds) in backfillByStage) {
                        stageIds.chunked(500).forEach { subChunk ->
                            conceptDao.backfillGlobalPriorityStages(stage, subChunk)
                        }
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // Non-fatal: stage map is already resolved in memory for this request
            }
        }

        result
    }

    suspend fun resolveGlobalStageMapFromMetas(metas: List<CandidateMetaRaw>): Map<String, Int> {
        val result = HashMap<String, Int>(metas.size)
        val missingIds = ArrayList<String>()
        for (meta in metas) {
            if (meta.scope == "personal") continue
            val stored = meta.priorityStage
            if (stored != null && stored in 1..maxStage) {
                result[meta.conceptId] = stored
            } else {
                missingIds.add(meta.conceptId)
            }
        }
        if (missingIds.isNotEmpty()) {
            result.putAll(resolveDynamicStageMap(missingIds))
        }
        return result
    }
}
