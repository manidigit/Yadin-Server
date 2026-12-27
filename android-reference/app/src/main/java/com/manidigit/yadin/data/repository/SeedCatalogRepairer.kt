package com.manidigit.yadin.data.repository

import androidx.room.withTransaction
import com.manidigit.yadin.data.local.dao.ConceptDao
import com.manidigit.yadin.data.local.dao.LearningDao
import com.manidigit.yadin.data.local.dao.SettingsDao
import com.manidigit.yadin.data.local.database.BilingualCatalogSupport
import com.manidigit.yadin.data.local.database.YadinDatabase
import com.manidigit.yadin.data.local.entity.ConceptEntity
import com.manidigit.yadin.data.local.entity.ContentEntity
import com.manidigit.yadin.data.local.entity.DifficultyStateEntity
import com.manidigit.yadin.data.local.entity.LearningStateEntity
import com.manidigit.yadin.data.local.entity.SettingEntity
import com.manidigit.yadin.data.local.entity.TranslationEntity
import com.manidigit.yadin.domain.algorithm.PersianDifficultyClassifier
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.EntryType
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.model.VocabularyDifficulty
import com.manidigit.yadin.domain.text.TextUtilities
import com.manidigit.yadin.domain.time.ClockAndDayMath
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.UUID

/**
 * ترمیم سریع وضعیت‌های مفقود یادگیری/سختی، مقداردهی مستقل دشواری کلمات فارسی
 * و بازسازی جدول `translations` برای کاتالوگ دوزبانه در دستگاه‌های قدیمی‌تر.
 */
internal class SeedCatalogRepairer(
    private val database: YadinDatabase,
    private val conceptDao: ConceptDao,
    private val learningDao: LearningDao,
    private val settingsDao: SettingsDao
) {
    suspend fun repairMissingStatesQuickly() {
        try {
            val esConceptIds = conceptDao.getAllConcepts().map { it.id }
            val faConcepts = conceptDao.getConceptsByLanguage("fa").filter { it.active }
            val existingLearningKeys = learningDao.getAllLearningStates()
                .map { it.conceptId to it.direction }
                .toSet()
            val existingDiffKeys = learningDao.getAllDifficultyStates()
                .map { it.conceptId to it.direction }
                .toSet()

            val now = System.currentTimeMillis()
            val today = ClockAndDayMath.todayDayString()
            val missingLearningBatch = mutableListOf<LearningStateEntity>()
            val missingDiffBatch = mutableListOf<DifficultyStateEntity>()

            for (cid in esConceptIds) {
                for (dir in listOf(CardDirection.NORMAL, CardDirection.REVERSE)) {
                    val key = cid to dir
                    if (key !in existingLearningKeys) {
                        missingLearningBatch.add(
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
                    if (key !in existingDiffKeys) {
                        missingDiffBatch.add(
                            DifficultyStateEntity(
                                id = UUID.randomUUID().toString(),
                                conceptId = cid,
                                direction = dir,
                                current = VocabularyDifficulty.EASY
                            )
                        )
                    }
                }
            }

            for (fa in faConcepts) {
                val key = fa.id to CardDirection.REVERSE
                if (key !in existingLearningKeys) {
                    missingLearningBatch.add(
                        LearningStateEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = fa.id,
                            direction = CardDirection.REVERSE,
                            stage = Stage.DAILY,
                            nextReviewDay = today,
                            lastReviewedDay = null,
                            createdAt = now,
                            updatedAt = now
                        )
                    )
                }
                if (key !in existingDiffKeys) {
                    val diff = PersianDifficultyClassifier.classify(
                        text = fa.fullText,
                        entryType = fa.entryType,
                        grammarRole = fa.grammarRole,
                        isNegative = fa.isNegative
                    ).defaultDifficulty
                    missingDiffBatch.add(
                        DifficultyStateEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = fa.id,
                            direction = CardDirection.REVERSE,
                            current = diff,
                            hasReachedVeryHard = diff == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                }
            }

            if (missingLearningBatch.isNotEmpty() || missingDiffBatch.isNotEmpty()) {
                database.withTransaction {
                    missingLearningBatch.chunked(1000).forEach {
                        learningDao.insertLearningStatesIgnore(it)
                    }
                    missingDiffBatch.chunked(1000).forEach {
                        learningDao.insertDifficultyStatesIgnore(it)
                    }
                }
            }
        } catch (_: Exception) {
        }
    }

    /**
     * مقداردهی و هم‌ترازسازی یک‌باره سطح دشواری مستقل کلمات فارسی برای جهت معکوس (فارسی به اسپانیایی)
     * فقط برای ردیف‌های تمرین‌نشده، بدون دست‌زدن به سابقه مطالعه یا داده‌های اسپانیایی.
     */
    suspend fun backfillIndependentPersianDifficultyIfNeeded(force: Boolean = false): Int = withContext(Dispatchers.IO) {
        try {
            if (!force && settingsDao.getSetting(SeedImporter.SETTING_FA_INDEPENDENT_DIFF_VERSION) == SeedImporter.TARGET_FA_INDEPENDENT_DIFF_VERSION) {
                return@withContext 0
            }
            val faConcepts = conceptDao.getConceptsByLanguage("fa").filter { it.active }
            if (faConcepts.isEmpty()) return@withContext 0

            val reverseLearningByFaId = learningDao.getAllLearningStates()
                .asSequence()
                .filter { it.direction == CardDirection.REVERSE }
                .associateBy { it.conceptId }
            val reverseDiffByFaId = learningDao.getAllDifficultyStates()
                .asSequence()
                .filter { it.direction == CardDirection.REVERSE }
                .associateBy { it.conceptId }

            val now = System.currentTimeMillis()
            val today = ClockAndDayMath.todayDayString()
            val faConceptsToUpdate = mutableListOf<ConceptEntity>()
            val learningToInsert = mutableListOf<LearningStateEntity>()
            val diffToInsert = mutableListOf<DifficultyStateEntity>()
            val diffToUpdate = mutableListOf<DifficultyStateEntity>()

            for (fa in faConcepts) {
                val classified = PersianDifficultyClassifier.classify(
                    text = fa.fullText,
                    entryType = fa.entryType,
                    grammarRole = fa.grammarRole,
                    isNegative = fa.isNegative
                )
                val targetEntryType = runCatching { EntryType.valueOf(classified.entryType) }
                    .getOrDefault(fa.entryType)
                val needsStageFill = fa.priorityStage == null && classified.priorityStage != null
                val needsTypeFill = fa.entryType == EntryType.WORD && targetEntryType != EntryType.WORD
                if (needsStageFill || needsTypeFill) {
                    faConceptsToUpdate.add(
                        fa.copy(
                            priorityStage = fa.priorityStage ?: classified.priorityStage,
                            entryType = if (needsTypeFill) targetEntryType else fa.entryType,
                            updatedAt = now
                        )
                    )
                }

                val ls = reverseLearningByFaId[fa.id]
                if (ls == null) {
                    learningToInsert.add(
                        LearningStateEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = fa.id,
                            direction = CardDirection.REVERSE,
                            stage = Stage.DAILY,
                            nextReviewDay = today,
                            lastReviewedDay = null,
                            createdAt = now,
                            updatedAt = now
                        )
                    )
                }

                val isUnpracticed = ls == null || (
                    ls.lastReviewedDay == null &&
                        ls.sm2Repetitions == 0 &&
                        ls.fsrsReps == 0 &&
                        ls.stage == Stage.DAILY
                    )
                val ds = reverseDiffByFaId[fa.id]
                val targetDiff = classified.defaultDifficulty
                if (ds == null) {
                    diffToInsert.add(
                        DifficultyStateEntity(
                            id = UUID.randomUUID().toString(),
                            conceptId = fa.id,
                            direction = CardDirection.REVERSE,
                            current = targetDiff,
                            hasReachedVeryHard = targetDiff == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                } else if (isUnpracticed &&
                    ds.consecutiveCorrect == 0 &&
                    ds.consecutiveWrong == 0 &&
                    !ds.hasReachedVeryHard &&
                    ds.current == VocabularyDifficulty.EASY &&
                    targetDiff != VocabularyDifficulty.EASY
                ) {
                    diffToUpdate.add(
                        ds.copy(
                            current = targetDiff,
                            hasReachedVeryHard = targetDiff == VocabularyDifficulty.VERY_HARD,
                            updatedAt = now
                        )
                    )
                }
            }

            database.withTransaction {
                if (faConceptsToUpdate.isNotEmpty()) {
                    faConceptsToUpdate.chunked(500).forEach { conceptDao.updateConcepts(it) }
                }
                if (learningToInsert.isNotEmpty()) {
                    learningToInsert.chunked(1000).forEach { learningDao.insertLearningStatesIgnore(it) }
                }
                if (diffToInsert.isNotEmpty()) {
                    diffToInsert.chunked(1000).forEach { learningDao.insertDifficultyStatesIgnore(it) }
                }
                if (diffToUpdate.isNotEmpty()) {
                    diffToUpdate.chunked(1000).forEach { learningDao.insertDifficultyStates(it) }
                }
                settingsDao.setSetting(
                    SettingEntity(
                        SeedImporter.SETTING_FA_INDEPENDENT_DIFF_VERSION,
                        SeedImporter.TARGET_FA_INDEPENDENT_DIFF_VERSION
                    )
                )
            }
            diffToInsert.size + diffToUpdate.size
        } catch (_: Exception) {
            0
        }
    }

    /**
     * ترمیم خودکار کاتالوگ دوزبانه (مفاهیم فارسی و جدول translations) در دستگاه‌هایی که پیش‌تر
     * با نسخه قدیمی‌تر بذر نصب شده‌اند، بدون دست‌زدن به سابقه مطالعه یا داده‌های شخصی کاربر.
     */
    suspend fun repairBilingualCatalogIfNeeded(): Int = withContext(Dispatchers.IO) {
        try {
            val translationDao = database.translationDao()
            if (translationDao.getActiveFaPromptCount() > 0) {
                backfillIndependentPersianDifficultyIfNeeded()
                return@withContext 0
            }

            val esConcepts = conceptDao.getAllConcepts()
            if (esConcepts.isEmpty()) return@withContext 0

            val allContents = conceptDao.getAllContents()
            if (allContents.isEmpty()) return@withContext 0

            val contentsByConcept = allContents.groupBy { it.conceptId }
            val esById = esConcepts.associateBy { it.id }
            val existingFaByKey = HashMap<Pair<String, String>, ConceptEntity>()
            val occupiedIds = HashSet<String>(esConcepts.size + allContents.size)
            for (c in esConcepts) {
                occupiedIds.add(c.id)
            }
            for (fa in conceptDao.getConceptsByLanguage("fa")) {
                occupiedIds.add(fa.id)
                val clean = fa.fullText?.trim()
                if (!clean.isNullOrEmpty()) {
                    existingFaByKey[fa.scope to clean] = fa
                }
            }

            val now = System.currentTimeMillis()
            val esFullTextUpdates = ArrayList<ConceptEntity>()
            for (es in esConcepts) {
                if (es.fullText.isNullOrBlank()) {
                    val derived = BilingualCatalogSupport.extractEsFullText(contentsByConcept[es.id].orEmpty())
                    if (!derived.isNullOrBlank()) {
                        esFullTextUpdates.add(es.copy(fullText = derived))
                    }
                }
            }

            val faToInsert = LinkedHashMap<String, ConceptEntity>()
            val faToReactivate = LinkedHashMap<String, ConceptEntity>()
            val translationsByKey = LinkedHashMap<Triple<String, String, String>, TranslationEntity>()

            val sortedFaContents = allContents
                .asSequence()
                .filter { it.languageCode.equals("fa", ignoreCase = true) }
                .sortedWith(compareBy<ContentEntity>({ it.conceptId }, { it.translationIndex }, { it.id }))
                .toList()

            val localMergeRedirects = VocabularyAuditService.parseMergeRedirects(
                database.settingsDao().getSetting(VocabularyAuditService.LOCAL_MERGED_REDIRECTS_KEY)
            )

            for (ct in sortedFaContents) {
                val es = esById[ct.conceptId] ?: continue
                val cleanedFa = TextUtilities.cleanText(ct.text).take(1024)
                if (cleanedFa.isEmpty()) continue
                val scope = if (es.scope == "global") "global" else "personal"
                val cleanNote = ct.note?.trim()?.takeIf { it.isNotEmpty() }

                val faKey = scope to cleanedFa
                var candidateId = BilingualCatalogSupport.deterministicFaConceptId(scope, cleanedFa)
                val redirectedId = VocabularyAuditService.resolveMergeRedirect(
                    candidateId,
                    localMergeRedirects
                )
                val isRedirected = redirectedId != candidateId
                val existingFa = if (isRedirected) {
                    existingFaByKey.values.firstOrNull { it.id == redirectedId } ?: faToInsert[redirectedId]
                } else {
                    existingFaByKey[faKey]
                }
                if (isRedirected && existingFa == null) continue
                val faId = if (existingFa != null) {
                    if (es.active && !existingFa.active && !faToReactivate.containsKey(existingFa.id)) {
                        val reactivated = existingFa.copy(active = true, updatedAt = now)
                        faToReactivate[existingFa.id] = reactivated
                        existingFaByKey[faKey] = reactivated
                    }
                    existingFa.id
                } else {
                    if (!occupiedIds.add(candidateId)) {
                        val scopeSeed = BilingualCatalogSupport.scopeSeedKey(scope)
                        candidateId = BilingualCatalogSupport.deterministicUuidV5(
                            "yadin:deterministic:fa-alt:$scopeSeed:$cleanedFa"
                        )
                        if (!occupiedIds.add(candidateId)) {
                            candidateId = UUID.randomUUID().toString()
                            occupiedIds.add(candidateId)
                        }
                    }
                    val classified = PersianDifficultyClassifier.classify(cleanedFa)
                    val newFaType = runCatching { EntryType.valueOf(classified.entryType) }
                        .getOrDefault(EntryType.WORD)
                    val newFa = ConceptEntity(
                        id = candidateId,
                        entryType = newFaType,
                        categoryId = null,
                        active = es.active,
                        createdAt = es.createdAt,
                        updatedAt = now,
                        grammarRole = null,
                        isNegative = false,
                        scope = scope,
                        priorityStage = classified.priorityStage,
                        languageCode = "fa",
                        fullText = cleanedFa
                    )
                    existingFaByKey[faKey] = newFa
                    faToInsert[candidateId] = newFa
                    candidateId
                }

                val trKey = Triple(scope, es.id, faId)
                val prevTr = translationsByKey[trKey]
                if (prevTr == null) {
                    translationsByKey[trKey] = TranslationEntity(
                        id = BilingualCatalogSupport.deterministicTranslationId(scope, es.id, faId),
                        esId = es.id,
                        faId = faId,
                        esOrder = ct.translationIndex,
                        faOrder = 0,
                        note = cleanNote,
                        example = null,
                        source = if (scope == "global") "SEED" else "USER",
                        scope = scope,
                        createdAt = es.createdAt,
                        updatedAt = now,
                        deletedAt = if (es.active) null else now
                    )
                } else {
                    translationsByKey[trKey] = prevTr.copy(
                        esOrder = minOf(prevTr.esOrder, ct.translationIndex),
                        note = prevTr.note ?: cleanNote,
                        deletedAt = if (es.active) null else prevTr.deletedAt
                    )
                }
            }

            if (esFullTextUpdates.isEmpty() &&
                faToInsert.isEmpty() &&
                faToReactivate.isEmpty() &&
                translationsByKey.isEmpty()
            ) {
                backfillIndependentPersianDifficultyIfNeeded()
                return@withContext 0
            }

            database.withTransaction {
                if (esFullTextUpdates.isNotEmpty()) {
                    esFullTextUpdates.chunked(500).forEach { conceptDao.updateConcepts(it) }
                }
                if (faToInsert.isNotEmpty()) {
                    faToInsert.values.toList().chunked(500).forEach { conceptDao.insertConceptsIgnore(it) }
                }
                if (faToReactivate.isNotEmpty()) {
                    faToReactivate.values.toList().chunked(500).forEach { conceptDao.updateConcepts(it) }
                }
                if (translationsByKey.isNotEmpty()) {
                    translationsByKey.values.toList().chunked(500).forEach { translationDao.upsertTranslations(it) }
                }
            }
            backfillIndependentPersianDifficultyIfNeeded()
            translationsByKey.size
        } catch (_: Exception) {
            0
        }
    }
}
