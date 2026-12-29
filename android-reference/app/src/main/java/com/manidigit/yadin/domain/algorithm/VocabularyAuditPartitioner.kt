package com.manidigit.yadin.domain.algorithm

import com.manidigit.yadin.domain.algorithm.VocabularyAuditService.ConceptWorkingData
import com.manidigit.yadin.domain.algorithm.VocabularyAuditService.DuplicatePartitionResult
import com.manidigit.yadin.domain.model.Stage
import com.manidigit.yadin.domain.text.TextUtilities

/**
 * تفکیک‌کننده گروه‌های تکراری و مشکوک در بررسی کتابخانه کلمات اسپانیایی.
 */
internal object VocabularyAuditPartitioner {

    private val SUBJECT_PRONOUN_PREFIXES = setOf(
        "yo", "tu", "el", "ella", "usted",
        "nosotros", "nosotras", "vosotros", "vosotras",
        "ellos", "ellas", "ustedes"
    )

    private val SPANISH_DIACRITICAL_TILDE_KEYS = setOf(
        "que", "como", "cuando", "donde", "adonde",
        "cual", "cuales", "quien", "quienes",
        "cuanto", "cuanta", "cuantos", "cuantas",
        "si", "mas", "aun", "de", "se", "tu", "mi", "el", "te", "solo"
    )

    fun stageRank(stage: Stage?): Int = when (stage) {
        Stage.LEARNED -> 4
        Stage.MONTHLY -> 3
        Stage.WEEKLY -> 2
        Stage.DAILY -> 1
        null -> 0
    }

    fun isPluralInGroup(candidate: ConceptWorkingData, group: List<ConceptWorkingData>): Boolean {
        return group.any { other ->
            other.concept.id != candidate.concept.id &&
                TextUtilities.isSpanishPhrasePluralOf(
                    pluralAnalysis = candidate.spanishAnalysis,
                    singularAnalysis = other.spanishAnalysis,
                    pluralPersianTranslations = candidate.allPersianTranslations()
                )
        }
    }

    fun selectPrimaryConcept(items: List<ConceptWorkingData>): ConceptWorkingData {
        return items.maxWithOrNull(
            compareBy<ConceptWorkingData> { if (!isPluralInGroup(it, items)) 1 else 0 }
                .thenBy { stageRank(it.learningState?.stage) }
                .thenBy { it.learningState?.sm2Repetitions ?: 0 }
                .thenBy { if (it.spanishAnalysis.articlePrefix != null && it.spanishAnalysis.isDefiniteArticle) 1 else 0 }
                .thenByDescending { it.concept.createdAt }
                .thenBy { it.learningState?.updatedAt ?: it.concept.updatedAt }
        ) ?: items.first()
    }

    fun hasGroupTranslationOverlap(items: List<ConceptWorkingData>): Boolean {
        if (items.size <= 1) return false
        for (i in items.indices) {
            for (j in i + 1 until items.size) {
                if (TextUtilities.hasPersianTranslationOverlap(
                        items[i].allPersianTranslations(),
                        items[j].allPersianTranslations()
                    )
                ) {
                    return true
                }
            }
        }
        return false
    }

    private fun isSubjectPronounVerbDrill(item: ConceptWorkingData): Boolean {
        val words = item.spanishAnalysis.accentInsensitiveKey.split(Regex("\\s+")).filter { it.isNotBlank() }
        return words.size >= 2 && words.first() in SUBJECT_PRONOUN_PREFIXES
    }

    fun hasToneConflict(items: List<ConceptWorkingData>): Boolean {
        val hasEllipsisItem = items.any { it.spanishAnalysis.hasEllipsis }
        val hasExclItem = items.any { it.spanishAnalysis.hasExclamation }
        val hasNonExclItem = items.any { !it.spanishAnalysis.hasExclamation }
        val hasQuestItem = items.any { it.spanishAnalysis.hasQuestion }
        val hasNonQuestItem = items.any { !it.spanishAnalysis.hasQuestion }
        if (hasExclItem && hasNonExclItem) return true
        if (hasQuestItem && hasNonQuestItem) return true
        if (hasEllipsisItem && (hasExclItem || hasQuestItem)) return true
        val hasNonEllipsisItem = items.any { !it.spanishAnalysis.hasEllipsis }
        if (hasEllipsisItem && hasNonEllipsisItem && !hasGroupTranslationOverlap(items)) return true
        return false
    }

    /**
     * تفکیک هوشمند کلمات به سه گروه:
     * ۱. تکراری‌های قطعی قابل ادغام خودکار (مثلاً El trampolín و Trampolín، فرم‌های اسلش‌دار هم‌معنی مثل Claro / clara و claro، یا تفاوت نقطه پایانی)
     * ۲. تکراری‌های مشکوک نیازمند بررسی دستی (مثلاً تضاد جنسیت El در برابر La با هم‌پوشانی معنایی، یا ترجمه فارسی کاملاً یکسان با املای نزدیک اسپانیایی)
     * ۳. کلمات غیرتکراری
     */
    fun partitionDuplicateGroups(workingList: List<ConceptWorkingData>): DuplicatePartitionResult {
        val n = workingList.size
        if (n == 0) {
            return DuplicatePartitionResult(emptyList(), emptyList(), emptyList())
        }

        val idToIndex = HashMap<String, Int>(n * 2)
        workingList.forEachIndexed { idx, w -> idToIndex[w.concept.id] = idx }

        val parent = IntArray(n) { it }
        val componentIndices = MutableList(n) { mutableListOf(it) }

        fun find(x: Int): Int {
            var r = x
            while (parent[r] != r) {
                parent[r] = parent[parent[r]]
                r = parent[r]
            }
            return r
        }

        fun unionPair(idxA: Int, idxB: Int, checkTone: Boolean = true): Boolean {
            val ra = find(idxA)
            val rb = find(idxB)
            if (ra == rb) return true
            if (checkTone) {
                val combined = componentIndices[ra].map { workingList[it] } +
                    componentIndices[rb].map { workingList[it] }
                if (hasToneConflict(combined)) return false
            }
            if (componentIndices[ra].size >= componentIndices[rb].size) {
                parent[rb] = ra
                componentIndices[ra].addAll(componentIndices[rb])
                componentIndices[rb].clear()
            } else {
                parent[ra] = rb
                componentIndices[rb].addAll(componentIndices[ra])
                componentIndices[ra].clear()
            }
            return true
        }

        fun unionGroup(items: List<ConceptWorkingData>, checkTone: Boolean = true) {
            if (items.size <= 1) return
            val firstIdx = idToIndex[items.first().concept.id] ?: return
            for (i in 1 until items.size) {
                val idx = idToIndex[items[i].concept.id] ?: continue
                unionPair(firstIdx, idx, checkTone = checkTone)
            }
        }

        val candidateSuspiciousGroups = mutableListOf<List<ConceptWorkingData>>()
        val suspiciousConceptIds = mutableSetOf<String>()

        // ۱. گروه‌بندی بر اساس کلید اسپانیایی بدون حرف تعریف (با حفظ حساسیت به آکسان)
        val byDedupeKey = workingList
            .filter { it.spanishAnalysis.dedupeKey.isNotBlank() }
            .groupBy { it.spanishAnalysis.dedupeKey }

        // ۲. بررسی گروه‌هایی که فقط در آکسان/تیلده تفاوت دارند (accentInsensitiveKey یکسان ولی dedupeKey متفاوت)
        val byAccentInsensitive = byDedupeKey.entries
            .filter { it.key.length >= 3 }
            .groupBy { (_, list) -> list.first().spanishAnalysis.accentInsensitiveKey }

        val processedDedupeKeys = mutableSetOf<String>()

        for ((accentKey, bucketEntries) in byAccentInsensitive) {
            if (accentKey.isBlank() || bucketEntries.size <= 1 || accentKey in SPANISH_DIACRITICAL_TILDE_KEYS) continue
            val combinedItems = bucketEntries.flatMap { it.value }
            val hasMasc = combinedItems.any { it.spanishAnalysis.gender == TextUtilities.SpanishArticleGender.MASCULINE }
            val hasFem = combinedItems.any { it.spanishAnalysis.gender == TextUtilities.SpanishArticleGender.FEMININE }
            val hasGenderConflict = hasMasc && hasFem && combinedItems.none { it.spanishAnalysis.gender == TextUtilities.SpanishArticleGender.BOTH }
            val toneConflict = hasToneConflict(combinedItems)
            val hasOverlap = hasGroupTranslationOverlap(combinedItems)

            val isMultiWordPhrase = accentKey.split(Regex("\\s+")).filter { it.isNotBlank() }.size >= 3
            if (!hasGenderConflict && !toneConflict && (hasOverlap || isMultiWordPhrase)) {
                unionGroup(combinedItems, checkTone = false)
                bucketEntries.forEach { processedDedupeKeys.add(it.key) }
            } else if (!toneConflict && hasOverlap) {
                candidateSuspiciousGroups.add(combinedItems)
                combinedItems.forEach { suspiciousConceptIds.add(it.concept.id) }
            }
        }

        // ۳. بررسی گروه‌های هم‌کلید (dedupeKey یکسان، مانند El trampolín و Trampolín یا Vale. و Vale...)
        for ((dedupeKey, items) in byDedupeKey) {
            if (dedupeKey in processedDedupeKeys || items.size <= 1) continue

            val hasMasc = items.any { it.spanishAnalysis.gender == TextUtilities.SpanishArticleGender.MASCULINE }
            val hasFem = items.any { it.spanishAnalysis.gender == TextUtilities.SpanishArticleGender.FEMININE }
            val hasBothTag = items.any { it.spanishAnalysis.gender == TextUtilities.SpanishArticleGender.BOTH }
            val hasGenderConflict = hasMasc && hasFem && !hasBothTag
            val toneConflict = hasToneConflict(items)
            val hasOverlap = hasGroupTranslationOverlap(items)

            val hasArticleVsBare = items.any { it.spanishAnalysis.articlePrefix != null } &&
                items.any { it.spanishAnalysis.articlePrefix == null }

            val hasOnlyIndefiniteVsBare = items.none { it.spanishAnalysis.isDefiniteArticle } &&
                items.any { it.spanishAnalysis.articlePrefix != null && !it.spanishAnalysis.isDefiniteArticle } &&
                items.any { it.spanishAnalysis.articlePrefix == null }

            val isDefiniteDuplicate = when {
                toneConflict -> false
                hasGenderConflict -> hasOverlap
                hasArticleVsBare -> hasOverlap
                hasOnlyIndefiniteVsBare -> hasOverlap
                else -> true
            }

            if (isDefiniteDuplicate) {
                unionGroup(items, checkTone = false)
            } else if (!toneConflict && hasOverlap) {
                candidateSuspiciousGroups.add(items)
                items.forEach { suspiciousConceptIds.add(it.concept.id) }
            }
        }

        // ۴. بررسی فرم‌های اسلش‌دار (مانند Claro / clara یا el sobrino / la sobrina) در برابر فرم‌های تکی هم‌ریشه
        val slashItems = workingList.filter {
            it.spanishAnalysis.isSlashDualForm &&
                it.spanishAnalysis.slashVariantKeys.size >= 2
        }
        for (slashItem in slashItems) {
            val slashIdx = idToIndex[slashItem.concept.id] ?: continue
            val vKeys = slashItem.spanishAnalysis.slashVariantKeys
            val isProtectedHomographSlash = vKeys.size == 2 && TextUtilities.isFalseSpanishGenderPair(vKeys[0], vKeys[1])
            if (isProtectedHomographSlash) continue

            val matchedVariants = vKeys
                .flatMap { variantKey -> byDedupeKey[variantKey].orEmpty() }
                .filter { candidate ->
                    val candIdx = idToIndex[candidate.concept.id] ?: return@filter false
                    val hasBareSlashVsDefiniteArticle =
                        slashItem.spanishAnalysis.articlePrefix == null && candidate.spanishAnalysis.isDefiniteArticle
                    find(candIdx) != find(slashIdx) &&
                        !hasBareSlashVsDefiniteArticle &&
                        !hasToneConflict(listOf(slashItem, candidate))
                }
                .distinctBy { it.concept.id }

            if (matchedVariants.isNotEmpty()) {
                val combined = listOf(slashItem) + matchedVariants
                if (!hasToneConflict(combined) && hasGroupTranslationOverlap(combined)) {
                    unionGroup(combined, checkTone = true)
                }
            }
        }

        // ۴.۵ و ۴.۶ با Union-Find: اگر کلمه‌ای قبلاً به‌صورت تکراری یا مفرد/جمع ادغام شده باشد، همچنان با همتای مذکر/مؤنث خود ادغام انتقالی می‌شود
        val byAccentKeyAll = mutableMapOf<String, MutableList<ConceptWorkingData>>()
        for (wItem in workingList) {
            val mainKey = wItem.spanishAnalysis.accentInsensitiveKey
            if (mainKey.isNotBlank()) {
                byAccentKeyAll.getOrPut(mainKey) { mutableListOf() }.add(wItem)
            }
            for (sv in wItem.spanishAnalysis.slashVariantKeys) {
                val svAccentKey = TextUtilities.analyzeSpanishHeadword(sv).accentInsensitiveKey
                if (svAccentKey.isNotBlank()) {
                    val bucket = byAccentKeyAll.getOrPut(svAccentKey) { mutableListOf() }
                    if (bucket.none { it.concept.id == wItem.concept.id }) {
                        bucket.add(wItem)
                    }
                }
            }
        }

        // ۴.۵. ادغام خودکار کلمات و عبارات مفرد و جمع اسپانیایی (مانند Testigo و Testigos)
        for (pluralItem in workingList) {
            val pluralIdx = idToIndex[pluralItem.concept.id] ?: continue
            val candidateSingKeys = TextUtilities.spanishSingularCandidateKeys(pluralItem.spanishAnalysis)
            if (candidateSingKeys.isEmpty()) continue

            val bestSingular = candidateSingKeys
                .flatMap { singKey -> byAccentKeyAll[singKey].orEmpty() }
                .firstOrNull { singItem ->
                    val singIdx = idToIndex[singItem.concept.id] ?: return@firstOrNull false
                    singItem.concept.id != pluralItem.concept.id &&
                        find(singIdx) != find(pluralIdx) &&
                        TextUtilities.isSpanishPhrasePluralOf(
                            pluralAnalysis = pluralItem.spanishAnalysis,
                            singularAnalysis = singItem.spanishAnalysis,
                            pluralPersianTranslations = pluralItem.allPersianTranslations()
                        ) &&
                        TextUtilities.hasPersianTranslationOverlap(
                            pluralItem.allPersianTranslations(),
                            singItem.allPersianTranslations()
                        ) &&
                        !hasToneConflict(listOf(singItem, pluralItem))
                }

            if (bestSingular != null) {
                val singIdx = idToIndex[bestSingular.concept.id] ?: continue
                unionPair(singIdx, pluralIdx, checkTone = true)
            }
        }

        // ۴.۶. ادغام خودکار جفت‌کلمات مذکر و مؤنث اسپانیایی (مانند Rojo و Roja یا pesado/pesados/pesada) با فرمت اسلش (/)
        for (item in workingList) {
            val itemIdx = idToIndex[item.concept.id] ?: continue
            val partnerKeys = TextUtilities.spanishGenderPartnerCandidateKeys(item.spanishAnalysis)
            if (partnerKeys.isEmpty()) continue

            val matchedPartners = partnerKeys
                .flatMap { pk -> byAccentKeyAll[pk].orEmpty() }
                .filter { partner ->
                    val partnerIdx = idToIndex[partner.concept.id] ?: return@filter false
                    partner.concept.id != item.concept.id &&
                        find(partnerIdx) != find(itemIdx) &&
                        TextUtilities.isSpanishMasculineFemininePair(
                            firstAnalysis = item.spanishAnalysis,
                            secondAnalysis = partner.spanishAnalysis,
                            firstTranslations = item.allPersianTranslations(),
                            secondTranslations = partner.allPersianTranslations()
                        ) &&
                        !hasToneConflict(listOf(item, partner))
                }
                .distinctBy { it.concept.id }

            for (partner in matchedPartners) {
                val partnerIdx = idToIndex[partner.concept.id] ?: continue
                unionPair(itemIdx, partnerIdx, checkTone = true)
            }
        }

        val definiteMergeGroups = componentIndices
            .asSequence()
            .filter { it.size >= 2 }
            .map { idxs -> idxs.map { workingList[it] } }
            .toList()

        val mergedConceptIds = definiteMergeGroups
            .asSequence()
            .flatten()
            .map { it.concept.id }
            .toHashSet()

        val suspiciousGroups = mutableListOf<List<ConceptWorkingData>>()
        val finalSuspiciousIds = mutableSetOf<String>()
        for (grp in candidateSuspiciousGroups) {
            val remaining = grp.filter { it.concept.id !in mergedConceptIds }
            if (remaining.size >= 2) {
                suspiciousGroups.add(remaining)
                remaining.forEach { finalSuspiciousIds.add(it.concept.id) }
            }
        }

        // ۵. یافتن کارت‌های مشکوک با ترجمه فارسی کاملاً یکسان و املای نزدیک اسپانیایی (مانند claro/claros یا tranquilo/tranquila)
        val unmergedItems = workingList.filter { it.concept.id !in mergedConceptIds }
        val byPersianKey = mutableMapOf<String, MutableList<ConceptWorkingData>>()
        for (item in unmergedItems) {
            if (isSubjectPronounVerbDrill(item) || item.spanishAnalysis.isSlashDualForm) continue
            val faKeys = item.allPersianTranslations()
                .map { TextUtilities.persianDedupeKey(it) }
                .filter { it.length >= 2 }
                .distinct()
            for (fk in faKeys) {
                byPersianKey.getOrPut(fk) { mutableListOf() }.add(item)
            }
        }

        val pairedNearKeys = mutableSetOf<String>()
        for ((_, bucket) in byPersianKey) {
            if (bucket.size !in 2..10) continue
            for (i in bucket.indices) {
                for (j in i + 1 until bucket.size) {
                    val a = bucket[i]
                    val b = bucket[j]
                    if (a.concept.id == b.concept.id) continue
                    val pairId = if (a.concept.id < b.concept.id) "${a.concept.id}_${b.concept.id}" else "${b.concept.id}_${a.concept.id}"
                    if (pairId in pairedNearKeys) continue
                    val keyA = a.spanishAnalysis.accentInsensitiveKey
                    val keyB = b.spanishAnalysis.accentInsensitiveKey
                    if (hasToneConflict(listOf(a, b)) ||
                        TextUtilities.isFalseSpanishGenderPair(keyA, keyB) ||
                        TextUtilities.isFalseSpanishPluralPair(keyA, keyB)
                    ) continue
                    val aInf = Regex("(?:ar|er|ir)$").containsMatchIn(keyA)
                    val bInf = Regex("(?:ar|er|ir)$").containsMatchIn(keyB)
                    val aPart = Regex("(?:ando|iendo)$").containsMatchIn(keyA)
                    val bPart = Regex("(?:ando|iendo)$").containsMatchIn(keyB)
                    if (aInf != bInf || aPart || bPart) continue
                    val isRegularGenderCounterpart =
                        (TextUtilities.isSpanishWordMasculineOfFeminine(keyA, keyB) &&
                            a.spanishAnalysis.gender != TextUtilities.SpanishArticleGender.FEMININE &&
                            b.spanishAnalysis.gender != TextUtilities.SpanishArticleGender.MASCULINE) ||
                        (TextUtilities.isSpanishWordMasculineOfFeminine(keyB, keyA) &&
                            b.spanishAnalysis.gender != TextUtilities.SpanishArticleGender.FEMININE &&
                            a.spanishAnalysis.gender != TextUtilities.SpanishArticleGender.MASCULINE)
                    if (isRegularGenderCounterpart) continue
                    if (TextUtilities.isSpanishMasculineFemininePair(a.spanishAnalysis, b.spanishAnalysis, a.allPersianTranslations(), b.allPersianTranslations())) continue
                    if (TextUtilities.isSpanishPhrasePluralOf(a.spanishAnalysis, b.spanishAnalysis, a.allPersianTranslations()) ||
                        TextUtilities.isSpanishPhrasePluralOf(b.spanishAnalysis, a.spanishAnalysis, b.allPersianTranslations())
                    ) {
                        continue
                    }
                    if (TextUtilities.areSpanishNearSpellingVariants(keyA, keyB)) {
                        pairedNearKeys.add(pairId)
                        if (a.concept.id !in finalSuspiciousIds || b.concept.id !in finalSuspiciousIds) {
                            suspiciousGroups.add(listOf(a, b))
                            finalSuspiciousIds.add(a.concept.id)
                            finalSuspiciousIds.add(b.concept.id)
                        }
                    }
                }
            }
        }

        val singleItems = workingList.filter { it.concept.id !in mergedConceptIds }
        return DuplicatePartitionResult(
            definiteMergeGroups = definiteMergeGroups,
            suspiciousGroups = suspiciousGroups,
            singleItems = singleItems
        )
    }
}
