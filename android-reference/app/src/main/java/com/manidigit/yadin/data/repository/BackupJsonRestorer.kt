package com.manidigit.yadin.data.repository

import android.content.Context
import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.AchievementDao
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.ReviewSessionDao
import com.manidigit.yadin.data.local.dao.SettingsDao
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.AchievementEntity
import com.manidigit.yadin.data.local.entity.ConceptCategoryEntity
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ConceptRelationEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.FocusConceptEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.ReviewHistoryEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionEntity
import com.manidigit.yadin.data.local.entity.ReviewSessionItemEntity
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.data.local.entity.UserCardStateEntity
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID

internal class BackupJsonRestorer(
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val reviewSessionDao: ReviewSessionDao,
    private val settingsDao: SettingsDao,
    private val achievementDao: AchievementDao,
    private val createSafetyBackup: suspend () -> File,
    private val tr: (String, String) -> String,
    private val context: Context? = null
) {

    suspend fun restoreFromJson(
        jsonString: String,
        isReplace: Boolean = false,
        maxSupportedSchemaVersion: Int = BackupRepository.CURRENT_SUPPORTED_SCHEMA_VERSION,
        onProgress: (Float, String) -> Unit
    ): Result<String> = withContext(Dispatchers.IO) {
        try {
            // گام ۰: تهیه فایل پشتیبان اضطراری ایمن (Safety Backup) پیش از اعمال هرگونه تغییر
            onProgress(0.02f, tr("ایجاد فایل پشتیبان اضطراری ایمن (Safety Backup)...", "Creating safety backup before restore..."))
            try {
                createSafetyBackup()
            } catch (e: Exception) {
                android.util.Log.e("BackupRepository", "Safety backup creation failed before restore: ${e.message}", e)
                return@withContext Result.failure(
                    IllegalStateException(
                        tr(
                            "خطا در ایجاد نسخه پشتیبان اضطراری پیش از بازیابی: ${e.message ?: "خطای ناشناخته"}. عملیات بازیابی جهت حفظ ایمنی داده‌ها متوقف شد.",
                            "Failed to create safety backup before restore: ${e.message ?: "Unknown error"}. Restore aborted to protect data."
                        )
                    )
                )
            }

            // گام ۱ و ۲: اعتبارسنجی ساختار و پارس موجودیت‌ها در حافظه
            val parsedResult = BackupJsonParser.parse(
                jsonString = jsonString,
                maxSupportedSchemaVersion = maxSupportedSchemaVersion,
                tr = tr,
                onProgress = onProgress
            )
            if (parsedResult.isFailure) {
                return@withContext Result.failure(parsedResult.exceptionOrNull()!!)
            }
            val payload = parsedResult.getOrThrow()

            // گام ۳: ایجاد ساختار RestoreContext و انطباق شناسه‌ها طبق الگوریتم ۶.۱۴
            onProgress(0.70f, tr("تحلیل شناسه‌ها و اتصال RestoreContext...", "Analyzing IDs and RestoreContext mapping..."))
            val restoreContext = RestoreContext()

            val existingConcepts = conceptDao.getAllConcepts().associateBy { it.id }
            val existingFaConcepts = conceptDao.getConceptsByLanguage("fa")
            val existingFaById = existingFaConcepts.associateBy { it.id }
            val existingFaByScopeText = existingFaConcepts
                .mapNotNull { fa -> fa.fullText?.let { (fa.scope to it) to fa } }
                .toMap()
            val existingContents = conceptDao.getAllContents()
            val existingContentsByConcept = existingContents.groupBy { it.conceptId }
            val existingContentsByKey = existingContents.groupBy { it.languageCode to it.canonicalKey }
            val incomingContentsByConcept = payload.incomingContents.groupBy { it.conceptId }

            buildRestoreMappings(
                restoreContext = restoreContext,
                isReplace = isReplace,
                payload = payload,
                existingConcepts = existingConcepts,
                existingFaById = existingFaById,
                existingFaByScopeText = existingFaByScopeText,
                existingContentsByKey = existingContentsByKey,
                incomingContentsByConcept = incomingContentsByConcept
            )

            // آماده‌سازی لیست مفاهیم و محتواهای نهایی برای درج
            val finalConceptsToInsert = mutableListOf<ConceptEntity>()
            val finalContentsToInsert = mutableListOf<ContentEntity>()
            val reactivatedConceptIds = mutableListOf<String>()

            planConceptAndContentInserts(
                isReplace = isReplace,
                restoreContext = restoreContext,
                payload = payload,
                existingConcepts = existingConcepts,
                existingContentsByConcept = existingContentsByConcept,
                incomingContentsByConcept = incomingContentsByConcept,
                finalConceptsToInsert = finalConceptsToInsert,
                finalContentsToInsert = finalContentsToInsert,
                reactivatedConceptIds = reactivatedConceptIds
            )

            val existingLearningStates = learningDao.getAllLearningStates().associateBy { it.conceptId to it.direction }
            val existingDifficultyStates = learningDao.getAllDifficultyStates().associateBy { it.conceptId to it.direction }
            val finalLearningStatesToInsert = mutableListOf<LearningStateEntity>()
            val finalDifficultyStatesToInsert = mutableListOf<DifficultyStateEntity>()

            // ISS-36: در حالت REPLACE، اگر فایل حاوی کلمات نبود (صرفاً پیشرفت)، شناسه‌های معتبر همان مفاهیم محلی موجودند
            val validConceptIds = if (isReplace) {
                if (payload.hasVocabInData) {
                    finalConceptsToInsert.map { it.id }.toSet()
                } else {
                    existingConcepts.keys
                }
            } else {
                existingConcepts.keys + finalConceptsToInsert.map { it.id }.toSet()
            }

            val finalConceptCategoriesToInsert = payload.incomingConceptCategories.mapNotNull { cc ->
                val mappedCid = restoreContext.remapConceptId(cc.conceptId)
                if (validConceptIds.contains(mappedCid)) {
                    ConceptCategoryEntity(conceptId = mappedCid, categoryId = cc.categoryId)
                } else {
                    null
                }
            }

            planLearningAndDifficultyInserts(
                isReplace = isReplace,
                restoreContext = restoreContext,
                payload = payload,
                validConceptIds = validConceptIds,
                existingLearningStates = existingLearningStates,
                existingDifficultyStates = existingDifficultyStates,
                finalLearningStatesToInsert = finalLearningStatesToInsert,
                finalDifficultyStatesToInsert = finalDifficultyStatesToInsert
            )

            val userCardStateDao = database.userCardStateDao()
            val pendingUserCardStatesToInsert = planUserCardStateInserts(
                isReplace = isReplace,
                restoreContext = restoreContext,
                incomingUserCardStates = payload.incomingUserCardStates,
                existingUserCardStates = userCardStateDao.getAllStates().associateBy { it.conceptId to it.direction }
            )

            val existingHistory = reviewSessionDao.getAllHistory()
            val existingAttemptIds = existingHistory.map { it.reviewAttemptId }.toSet()
            val existingSessionIds = reviewSessionDao.getAllSessions().map { it.id }.toSet()

            val finalHistoryToInsert = payload.incomingHistoryList.mapNotNull { h ->
                val mappedCid = restoreContext.remapConceptId(h.conceptId)
                if (!validConceptIds.contains(mappedCid)) return@mapNotNull null
                if (isReplace || !existingAttemptIds.contains(h.reviewAttemptId)) h.copy(conceptId = mappedCid) else null
            }
            val finalSessionsToInsert = payload.incomingSessionsList.filter { s ->
                isReplace || !existingSessionIds.contains(s.id)
            }
            val finalSessionItemsToInsert = payload.incomingSessionItemsList.mapNotNull { si ->
                val mappedCid = restoreContext.remapConceptId(si.conceptId)
                if (!validConceptIds.contains(mappedCid)) null else si.copy(conceptId = mappedCid)
            }

            val existingSettings = settingsDao.getAllSettings().associateBy { it.key }
            val deviceOnlyKeys = setOf("seedImported", "seedVersion", "seedRevision")
            val finalSettingsToInsert = payload.incomingSettingsList.filter { st ->
                st.key !in deviceOnlyKeys && (isReplace || !existingSettings.containsKey(st.key))
            }

            val relationDao = database.conceptRelationDao()
            val focusDao = database.focusConceptDao()

            val existingRelationTuples = if (!isReplace) {
                relationDao.getAllRelations()
                    .map { BilingualCatalogSupport.canonicalizeRelation(it) }
                    .map { Triple(it.sourceConceptId, it.targetConceptId, it.relationType) }
                    .toHashSet()
            } else {
                mutableSetOf()
            }
            val finalRelationsToInsert = mutableListOf<ConceptRelationEntity>()
            for (rel in payload.incomingRelationsList) {
                val mappedSrc = restoreContext.remapConceptId(rel.sourceConceptId)
                val mappedTgt = restoreContext.remapConceptId(rel.targetConceptId)
                if (mappedSrc == mappedTgt) continue
                if (!validConceptIds.contains(mappedSrc) || !validConceptIds.contains(mappedTgt)) continue
                val canonicalRel = BilingualCatalogSupport.canonicalizeRelation(
                    rel.copy(sourceConceptId = mappedSrc, targetConceptId = mappedTgt)
                )
                val tuple = Triple(canonicalRel.sourceConceptId, canonicalRel.targetConceptId, canonicalRel.relationType)
                if (isReplace || existingRelationTuples.add(tuple)) {
                    finalRelationsToInsert.add(canonicalRel)
                }
            }

            val existingFocusMap = if (!isReplace) {
                focusDao.getAllFocusConcepts().associateBy { it.conceptId }
            } else {
                emptyMap()
            }
            val finalFocusToInsert = mutableListOf<FocusConceptEntity>()
            for (fc in payload.incomingFocusList) {
                val mappedCid = restoreContext.remapConceptId(fc.conceptId)
                if (!validConceptIds.contains(mappedCid)) continue
                val existingFc = existingFocusMap[mappedCid]
                if (isReplace || existingFc == null || fc.updatedAt > existingFc.updatedAt) {
                    finalFocusToInsert.add(fc.copy(conceptId = mappedCid))
                }
            }

            // گام ۴: اعمال دسته‌ای و اتمیک تغییرات درون یک تراکنش واحد دیتابیس
            onProgress(0.85f, tr("در حال ثبت اتمیک اطلاعات در دیتابیس...", "Writing data atomically to database..."))
            database.withTransaction {
                val translationDao = database.translationDao()
                val isVocabOnlyReplace = isReplace && payload.hasVocabInData && !payload.hasProgressInData
                if (isReplace) {
                    if (payload.hasVocabInData) {
                        relationDao.clearAllRelations()
                        if (payload.incomingFocusList.isNotEmpty() || !isVocabOnlyReplace) {
                            focusDao.clearAllFocusConcepts()
                        }
                        translationDao.clearAllTranslations()
                        conceptDao.clearContents()
                        conceptDao.clearConceptCategories()
                        if (!isVocabOnlyReplace) {
                            conceptDao.clearConcepts()
                        }
                        conceptDao.clearCustomCategories()
                    }
                    // رفع نقص بحرانی ISS-17: پاک‌سازی جداول پیشرفت صرفاً در صورتی مجاز است که فایل حاوی پیشرفت باشد
                    if (payload.hasProgressInData) {
                        learningDao.clearLearningStates()
                        learningDao.clearDifficultyStates()
                        userCardStateDao.clearAll()
                        reviewSessionDao.clearHistory()
                        reviewSessionDao.clearSessions()
                        reviewSessionDao.clearSessionItems()
                        if (payload.incomingFocusList.isNotEmpty()) {
                            focusDao.clearAllFocusConcepts()
                        }
                    } else if (payload.hasVocabInData) {
                        val incomingEsIds = finalConceptsToInsert.map { it.id }.toSet()
                        val removedEsIds = existingConcepts.keys - incomingEsIds
                        if (removedEsIds.isNotEmpty()) {
                            removedEsIds.toList().chunked(500).forEach { chunk ->
                                conceptDao.deleteConceptsPermanently(chunk)
                            }
                        }
                        learningDao.deleteOrphanLearningStates()
                        learningDao.deleteOrphanDifficultyStates()
                        reviewSessionDao.deleteOrphanHistory()
                        reviewSessionDao.deleteOrphanSessionItems()
                    }
                }

                reactivatedConceptIds.forEach { conceptDao.reactivateConcept(it) }

                val restoredEsFullTextById = HashMap<String, String>()
                for (ct in finalContentsToInsert) {
                    if (ct.languageCode.equals("fa", ignoreCase = true)) continue
                    if (restoredEsFullTextById.containsKey(ct.conceptId)) continue
                    val cleaned = TextUtilities.cleanText(ct.text).take(1024)
                    if (cleaned.isNotEmpty()) restoredEsFullTextById[ct.conceptId] = cleaned
                }
                val normalizedConceptsToInsert = finalConceptsToInsert.map { c ->
                    c.copy(
                        languageCode = "es",
                        fullText = restoredEsFullTextById[c.id] ?: c.fullText
                    )
                }

                payload.categoriesList.chunked(500).forEach { conceptDao.insertCategories(it) }
                if (isVocabOnlyReplace) {
                    val existingIds = existingConcepts.keys
                    val conceptsToUpdate = normalizedConceptsToInsert.filter { it.id in existingIds }
                    val newConceptsToInsert = normalizedConceptsToInsert.filter { it.id !in existingIds }
                    conceptsToUpdate.chunked(500).forEach { conceptDao.updateConcepts(it) }
                    newConceptsToInsert.chunked(500).forEach { conceptDao.insertConceptsIgnore(it) }
                } else {
                    normalizedConceptsToInsert.chunked(500).forEach { conceptDao.insertConcepts(it) }
                }
                finalContentsToInsert.chunked(500).forEach { conceptDao.insertContents(it) }

                BackupDualCatalogRestorer.dualMaintainTranslations(
                    conceptDao = conceptDao,
                    translationDao = translationDao,
                    restoreContext = restoreContext,
                    isReplace = isReplace,
                    isVocabOnlyReplace = isVocabOnlyReplace,
                    existingConcepts = existingConcepts,
                    normalizedConceptsToInsert = normalizedConceptsToInsert,
                    incomingFaConcepts = payload.incomingFaConcepts,
                    incomingTranslations = payload.incomingTranslations,
                    finalContentsToInsert = finalContentsToInsert
                )

                finalConceptCategoriesToInsert.distinct().chunked(500).forEach { conceptDao.insertConceptCategories(it) }
                finalRelationsToInsert.distinctBy { Triple(it.sourceConceptId, it.targetConceptId, it.relationType) }
                    .chunked(500)
                    .forEach { relationDao.upsertRelations(it) }

                finalLearningStatesToInsert.chunked(500).forEach { learningDao.insertLearningStates(it) }
                finalDifficultyStatesToInsert.chunked(500).forEach { learningDao.insertDifficultyStates(it) }
                if (pendingUserCardStatesToInsert.isNotEmpty()) {
                    val activeFaIds = (translationDao.getFaConceptsByScope("global") +
                        translationDao.getFaConceptsByScope("personal"))
                        .map { it.id }
                        .toSet()
                    val allValidUcsConceptIds = validConceptIds + activeFaIds
                    val finalUserCardStatesToInsert = pendingUserCardStatesToInsert.filter {
                        it.conceptId in allValidUcsConceptIds
                    }
                    finalUserCardStatesToInsert.chunked(500).forEach { userCardStateDao.upsertAll(it) }
                }
                finalFocusToInsert.chunked(500).forEach { focusDao.upsertFocusConcepts(it) }

                finalSessionsToInsert.chunked(500).forEach { reviewSessionDao.upsertSessionsSafe(it) }
                finalSessionItemsToInsert.chunked(500).forEach { reviewSessionDao.insertSessionItems(it) }
                finalHistoryToInsert.chunked(500).forEach { reviewSessionDao.insertHistoryItems(it) }

                // به‌روزرسانی دستاوردها به صورت اجتماع (Union) - حل نقص ISS-37 و پشتیبانی از جدول مقداردهی‌نشده
                val existingAchievements = achievementDao.getAllAchievements().associateBy { it.id }
                payload.incomingAchievementsList.forEach { (id, pair) ->
                    val (unlockedAt, progress) = pair
                    val existing = existingAchievements[id]
                    val finalUnlockedAt = when {
                        existing?.unlockedAt != null && unlockedAt != null -> minOf(existing.unlockedAt, unlockedAt)
                        existing?.unlockedAt != null -> existing.unlockedAt
                        else -> unlockedAt
                    }
                    val currentLocalProgress = existing?.progress ?: 0
                    val finalProgress = maxOf(currentLocalProgress, progress)
                    if (finalUnlockedAt != null || finalProgress > 0) {
                        achievementDao.insertAchievement(
                            AchievementEntity(
                                id = id,
                                unlockedAt = finalUnlockedAt,
                                progress = finalProgress
                            )
                        )
                    }
                }

                finalSettingsToInsert.forEach { settingsDao.setSetting(it) }
            }

            database.compactStorage(runVacuum = isReplace)

            if (context != null) {
                if (payload.incomingRelatedReviewPrefs.isNotEmpty()) {
                    val relatedPrefs = context.getSharedPreferences("related_review", Context.MODE_PRIVATE)
                    val editor = relatedPrefs.edit()
                    if (isReplace) {
                        editor.clear()
                    }
                    payload.incomingRelatedReviewPrefs.forEach { (ownerKey, enabled) ->
                        if (isReplace || !relatedPrefs.contains(ownerKey)) {
                            editor.putBoolean(ownerKey, enabled)
                        }
                    }
                    editor.apply()
                }
                val restoredLang = finalSettingsToInsert
                    .firstOrNull { it.key == "uiLanguage" || it.key == "ui_language" }
                    ?.value
                    ?.takeIf { it == "fa" || it == "en" }
                if (restoredLang != null) {
                    context.getSharedPreferences("yadin_settings", Context.MODE_PRIVATE)
                        .edit()
                        .putString("ui_language", restoredLang)
                        .apply()
                }
            }

            onProgress(1.0f, tr("بازیابی داده‌ها با موفقیت کامل انجام شد", "Data restored successfully"))
            Result.success(tr("اطلاعات پشتیبان با موفقیت بازیابی شدند", "Backup data restored successfully"))
        } catch (e: Exception) {
            e.printStackTrace()
            Result.failure(e)
        }
    }

    private fun buildRestoreMappings(
        restoreContext: RestoreContext,
        isReplace: Boolean,
        payload: ParsedBackupPayload,
        existingConcepts: Map<String, ConceptEntity>,
        existingFaById: Map<String, ConceptEntity>,
        existingFaByScopeText: Map<Pair<String, String>, ConceptEntity>,
        existingContentsByKey: Map<Pair<String, String>, List<ContentEntity>>,
        incomingContentsByConcept: Map<String, List<ContentEntity>>
    ) {
        if (!isReplace) {
            for (bConcept in payload.incomingConcepts) {
                if (existingConcepts.containsKey(bConcept.id)) {
                    restoreContext.registerMapping(bConcept.id, bConcept.id)
                } else {
                    val bContents = incomingContentsByConcept[bConcept.id] ?: emptyList()
                    val sourceContent = bContents.firstOrNull { it.languageCode == "es" } ?: bContents.firstOrNull()
                    val matchedLocalConceptId = if (sourceContent != null) {
                        val candidates = existingContentsByKey[sourceContent.languageCode to sourceContent.canonicalKey]
                        candidates?.mapNotNull { existingConcepts[it.conceptId] }
                            ?.sortedBy { it.createdAt }
                            ?.firstOrNull()?.id
                    } else null

                    restoreContext.registerMapping(bConcept.id, matchedLocalConceptId ?: bConcept.id)
                }
            }
            for (bFa in payload.incomingFaConcepts) {
                val cleanedText = bFa.fullText ?: continue
                val localById = existingFaById[bFa.id]
                val localByText = existingFaByScopeText[bFa.scope to cleanedText]
                when {
                    localById != null -> restoreContext.registerMapping(bFa.id, localById.id)
                    localByText != null -> restoreContext.registerMapping(bFa.id, localByText.id)
                    else -> restoreContext.registerMapping(bFa.id, bFa.id)
                }
            }
        } else {
            for (bConcept in payload.incomingConcepts) {
                restoreContext.registerMapping(bConcept.id, bConcept.id)
            }
            for (bFa in payload.incomingFaConcepts) {
                restoreContext.registerMapping(bFa.id, bFa.id)
            }
        }
    }

    private fun planConceptAndContentInserts(
        isReplace: Boolean,
        restoreContext: RestoreContext,
        payload: ParsedBackupPayload,
        existingConcepts: Map<String, ConceptEntity>,
        existingContentsByConcept: Map<String, List<ContentEntity>>,
        incomingContentsByConcept: Map<String, List<ContentEntity>>,
        finalConceptsToInsert: MutableList<ConceptEntity>,
        finalContentsToInsert: MutableList<ContentEntity>,
        reactivatedConceptIds: MutableList<String>
    ) {
        if (isReplace) {
            finalConceptsToInsert.addAll(payload.incomingConcepts)
            for (ct in payload.incomingContents) {
                finalContentsToInsert.add(ct.copy(conceptId = restoreContext.remapConceptId(ct.conceptId)))
            }
            return
        }

        for (bConcept in payload.incomingConcepts) {
            val localId = restoreContext.remapConceptId(bConcept.id)
            val existing = existingConcepts[localId]
            if (existing == null) {
                finalConceptsToInsert.add(bConcept)
            } else if (!existing.active && bConcept.active) {
                reactivatedConceptIds.add(existing.id)
            }

            val bContents = incomingContentsByConcept[bConcept.id] ?: emptyList()
            val existingLocalContents = existingContentsByConcept[localId] ?: emptyList()
            val existingKeys = existingLocalContents.map { it.languageCode to it.canonicalKey }.toMutableSet()
            val existingFaDedupeKeys = existingLocalContents
                .filter { it.languageCode == "fa" }
                .flatMap { TextUtilities.splitTranslations(it.text).ifEmpty { listOf(it.text) } }
                .map { TextUtilities.persianDedupeKey(it) }
                .filter { it.isNotEmpty() }
                .toMutableSet()
            var nextIndex = (existingLocalContents.maxOfOrNull { it.translationIndex } ?: -1) + 1

            for (bc in bContents) {
                val keyPair = bc.languageCode to bc.canonicalKey
                if (bc.languageCode == "fa") {
                    val atomicParts = TextUtilities.splitTranslations(bc.text).ifEmpty { listOf(bc.text) }
                    for (part in atomicParts) {
                        val faKey = TextUtilities.persianDedupeKey(part)
                        if (faKey.isNotEmpty() && faKey !in existingFaDedupeKeys) {
                            existingFaDedupeKeys.add(faKey)
                            finalContentsToInsert.add(
                                bc.copy(
                                    id = UUID.randomUUID().toString(),
                                    conceptId = localId,
                                    text = part,
                                    canonicalKey = TextUtilities.toCanonicalKey(part),
                                    translationIndex = nextIndex++
                                )
                            )
                        }
                    }
                } else if (!existingKeys.contains(keyPair)) {
                    existingKeys.add(keyPair)
                    finalContentsToInsert.add(
                        bc.copy(
                            id = UUID.randomUUID().toString(),
                            conceptId = localId,
                            translationIndex = nextIndex++
                        )
                    )
                }
            }
        }
    }

    private fun planLearningAndDifficultyInserts(
        isReplace: Boolean,
        restoreContext: RestoreContext,
        payload: ParsedBackupPayload,
        validConceptIds: Set<String>,
        existingLearningStates: Map<Pair<String, CardDirection>, LearningStateEntity>,
        existingDifficultyStates: Map<Pair<String, CardDirection>, DifficultyStateEntity>,
        finalLearningStatesToInsert: MutableList<LearningStateEntity>,
        finalDifficultyStatesToInsert: MutableList<DifficultyStateEntity>
    ) {
        val bDiffMap = payload.incomingDifficultyStates.associateBy { it.conceptId to it.direction }
        val processedDiffKeys = mutableSetOf<Pair<String, CardDirection>>()

        fun mergeDifficultyEntry(
            mappedCid: String,
            bDs: DifficultyStateEntity,
            preferBackupOnEqualTs: Boolean
        ): DifficultyStateEntity {
            val pairKey = mappedCid to bDs.direction
            val localDs = existingDifficultyStates[pairKey]
            if (isReplace || localDs == null) {
                return bDs.copy(
                    conceptId = mappedCid,
                    hasReachedVeryHard = bDs.hasReachedVeryHard || bDs.current == VocabularyDifficulty.VERY_HARD
                )
            }
            val useBackup = when {
                localDs.updatedAt > 0L && bDs.updatedAt > 0L -> bDs.updatedAt > localDs.updatedAt
                bDs.updatedAt > 0L && localDs.updatedAt <= 0L -> true
                localDs.updatedAt > 0L && bDs.updatedAt <= 0L -> false
                else -> preferBackupOnEqualTs
            }
            val chosen = if (useBackup) bDs else localDs
            val permanentVh = localDs.hasReachedVeryHard ||
                bDs.hasReachedVeryHard ||
                chosen.current == VocabularyDifficulty.VERY_HARD
            return chosen.copy(
                id = localDs.id,
                conceptId = mappedCid,
                hasReachedVeryHard = permanentVh,
                updatedAt = maxOf(localDs.updatedAt, bDs.updatedAt)
            )
        }

        for (bLs in payload.incomingLearningStates) {
            val mappedCid = restoreContext.remapConceptId(bLs.conceptId)
            if (!validConceptIds.contains(mappedCid)) continue

            val pairKey = mappedCid to bLs.direction
            val localLs = existingLearningStates[pairKey]
            val bDs = bDiffMap[bLs.conceptId to bLs.direction]

            if (isReplace) {
                finalLearningStatesToInsert.add(bLs.copy(conceptId = mappedCid))
                if (bDs != null) {
                    finalDifficultyStatesToInsert.add(mergeDifficultyEntry(mappedCid, bDs, true))
                    processedDiffKeys.add(pairKey)
                }
            } else {
                val bReps = maxOf(bLs.fsrsReps, bLs.sm2Repetitions)
                val lReps = if (localLs != null) maxOf(localLs.fsrsReps, localLs.sm2Repetitions) else -1
                val shouldUseBackup = when {
                    localLs == null -> true
                    localLs.lastReviewedDay == null && bLs.lastReviewedDay != null -> true
                    localLs.lastReviewedDay == null && bLs.lastReviewedDay == null ->
                        bLs.updatedAt > localLs.updatedAt || bLs.stage.ordinal > localLs.stage.ordinal
                    bLs.lastReviewedDay == null -> false
                    bLs.lastReviewedDay > localLs.lastReviewedDay!! -> true
                    bLs.lastReviewedDay == localLs.lastReviewedDay -> when {
                        bLs.updatedAt != localLs.updatedAt -> bLs.updatedAt > localLs.updatedAt
                        bReps != lReps -> bReps > lReps
                        else -> bLs.stage.ordinal > localLs.stage.ordinal
                    }
                    else -> false
                }

                if (shouldUseBackup) {
                    finalLearningStatesToInsert.add(bLs.copy(conceptId = mappedCid))
                }
                if (bDs != null) {
                    finalDifficultyStatesToInsert.add(mergeDifficultyEntry(mappedCid, bDs, shouldUseBackup))
                    processedDiffKeys.add(pairKey)
                }
            }
        }

        for (bDs in payload.incomingDifficultyStates) {
            val mappedCid = restoreContext.remapConceptId(bDs.conceptId)
            if (!validConceptIds.contains(mappedCid)) continue
            val pairKey = mappedCid to bDs.direction
            if (!processedDiffKeys.contains(pairKey)) {
                val localDs = existingDifficultyStates[pairKey]
                val preferBackup = localDs == null || (localDs.consecutiveCorrect == 0 && localDs.consecutiveWrong == 0)
                finalDifficultyStatesToInsert.add(mergeDifficultyEntry(mappedCid, bDs, preferBackup))
                processedDiffKeys.add(pairKey)
            }
        }

        if (payload.incomingLearningStates.isEmpty() && payload.hasVocabInData) {
            val today = ClockAndDayMath.todayDayString()
            val now = System.currentTimeMillis()
            val progressCleared = isReplace && payload.hasProgressInData
            for (cid in validConceptIds) {
                for (dir in listOf(CardDirection.NORMAL, CardDirection.REVERSE)) {
                    val pairKey = cid to dir
                    if (progressCleared || !existingLearningStates.containsKey(pairKey)) {
                        finalLearningStatesToInsert.add(
                            LearningStateEntity(
                                id = UUID.randomUUID().toString(),
                                conceptId = cid,
                                direction = dir,
                                stage = Stage.DAILY,
                                nextReviewDay = today,
                                lastReviewedDay = null,
                                createdAt = now,
                                updatedAt = now
                            )
                        )
                    }
                }
            }
        }
    }

    private fun planUserCardStateInserts(
        isReplace: Boolean,
        restoreContext: RestoreContext,
        incomingUserCardStates: List<UserCardStateEntity>,
        existingUserCardStates: Map<Pair<String, CardDirection>, UserCardStateEntity>
    ): List<UserCardStateEntity> {
        val pending = mutableListOf<UserCardStateEntity>()
        for (bUcs in incomingUserCardStates) {
            val mappedCid = restoreContext.remapConceptId(bUcs.conceptId)
            val pairKey = mappedCid to bUcs.direction
            val localUcs = existingUserCardStates[pairKey]
            if (isReplace || localUcs == null) {
                pending.add(bUcs.copy(conceptId = mappedCid, deletedAt = bUcs.deletedAt))
            } else {
                val bReps = maxOf(bUcs.fsrsReps, bUcs.sm2Repetitions)
                val lReps = maxOf(localUcs.fsrsReps, localUcs.sm2Repetitions)
                val useBackupProgress = when {
                    localUcs.lastReviewedDay == null && bUcs.lastReviewedDay != null -> true
                    localUcs.lastReviewedDay != null && bUcs.lastReviewedDay == null -> false
                    localUcs.lastReviewedDay != null && bUcs.lastReviewedDay != null &&
                        bUcs.lastReviewedDay != localUcs.lastReviewedDay ->
                        bUcs.lastReviewedDay > localUcs.lastReviewedDay
                    bUcs.lastAttemptAt != localUcs.lastAttemptAt -> bUcs.lastAttemptAt > localUcs.lastAttemptAt
                    bUcs.updatedAt != localUcs.updatedAt -> bUcs.updatedAt > localUcs.updatedAt
                    bReps != lReps -> bReps > lReps
                    bUcs.stage.ordinal != localUcs.stage.ordinal -> bUcs.stage.ordinal > localUcs.stage.ordinal
                    else -> bUcs.rev > localUcs.rev
                }
                val chosen = if (useBackupProgress) bUcs else localUcs
                val permanentVh = localUcs.hasReachedVeryHard ||
                    bUcs.hasReachedVeryHard ||
                    chosen.difficulty == VocabularyDifficulty.VERY_HARD
                pending.add(
                    chosen.copy(
                        id = localUcs.id,
                        conceptId = mappedCid,
                        hasReachedVeryHard = permanentVh,
                        totalReviews = maxOf(localUcs.totalReviews, bUcs.totalReviews),
                        totalCorrect = maxOf(localUcs.totalCorrect, bUcs.totalCorrect),
                        lapses = maxOf(localUcs.lapses, bUcs.lapses),
                        rev = maxOf(localUcs.rev, bUcs.rev),
                        updatedAt = maxOf(localUcs.updatedAt, bUcs.updatedAt),
                        clientUpdatedAt = maxOf(localUcs.clientUpdatedAt, bUcs.clientUpdatedAt),
                        deletedAt = chosen.deletedAt
                    )
                )
            }
        }
        return pending
    }
}
