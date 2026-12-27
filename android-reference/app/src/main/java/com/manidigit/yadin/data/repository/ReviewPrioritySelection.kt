package com.manidigit.yadin.data.repository

import com.manidigit.yadin.data.local.entity.AchievementEntity
import com.manidigit.yadin.domain.model.ReviewType
import com.manidigit.yadin.domain.model.SmartPracticeFilter
import com.manidigit.yadin.domain.model.VocabularyDifficulty

/**
 * Pure, language-agnostic priority-split selection and diversity interleaving helpers
 * extracted from ReviewRepository.kt companion object.
 */
internal object ReviewPrioritySelection {

    /**
     * محاسبه `userStage = min(20, max(1, totalUnlockedMedals + 1))`
     * با شمارش همه ۵ شاخه دستاورد (شامل مداومت، جمعاً ۲۰ مدال).
     */
    fun resolveUserStage(achievements: List<AchievementEntity>): Int {
        val unlockedCount = achievements.asSequence()
            .filter { it.unlockedAt != null }
            .map { it.id }
            .distinct()
            .count()
        return (unlockedCount + 1).coerceIn(1, ReviewRepository.MAX_STAGE)
    }

    fun hasActiveUserFilters(filters: ReviewFilters): Boolean =
        filters.onlyFocused ||
            filters.freePracticeFocus ||
            filters.grammarRoles.isNotEmpty() ||
            filters.onlyNegatives ||
            filters.categoryIds.isNotEmpty() ||
            filters.entryTypes.isNotEmpty() ||
            (filters.difficulties.isNotEmpty() && filters.difficulties.size < VocabularyDifficulty.entries.size) ||
            filters.practiceFilter != SmartPracticeFilter.ALL

    fun isSplitEligibleReviewType(reviewType: ReviewType): Boolean =
        reviewType in setOf(ReviewType.DAILY, ReviewType.RANDOM, ReviewType.FSRS, ReviewType.SM2)

    /**
     * انتخاب خالص و قطعی کارت‌ها مطابق بخش‌های ۱۱ و ۱۳ سند `REVIEW_SELECTION_SYSTEM.md`:
     * - کلمات شخصی (`scope == "personal"`) در سطح `userStage` قرار می‌گیرند.
     * - در هر مرحله، کارت‌های سررسید به‌صورت قدیمی‌ترین معوقه (`nextReviewDay` صعودی) مرتب می‌شوند.
     * - هنگام فعال بودن `applyUserStageSplit`: سهم ~۷۰٪ اولویت (`stage <= userStage`) و ~۳۰٪ بالاتر تمرین‌شده (`stage > userStage`)،
     *   تضمین حداقل `MIN_FRESH_ON_BACKLOG = 1` کارت تازه در انباشت، و جبران کمبود از نوع/بخش بعدی و سپس تازهٔ مرحلهٔ پیوسته بعدی.
     * - هنگام غیرفعال بودن (`WEEKLY`/`MONTHLY`/`LEARNED` یا فیلتر فعال کاربر): بدون سقف `userStage` با همان ترتیب مرحله و معوقه.
     */
    fun selectCandidatesWithPrioritySplit(
        candidates: List<ReviewRepository.SelectionCandidate>,
        maxCards: Int,
        userStage: Int,
        applyUserStageSplit: Boolean = true,
        priorityShare: Double = ReviewRepository.PRIORITY_SHARE,
        higherShare: Double = ReviewRepository.HIGHER_SHARE,
        minFreshOnBacklog: Int = ReviewRepository.MIN_FRESH_ON_BACKLOG,
        random: kotlin.random.Random = kotlin.random.Random.Default
    ): List<String> {
        if (candidates.isEmpty() || maxCards <= 0) return emptyList()
        val boundedUserStage = userStage.coerceIn(1, ReviewRepository.MAX_STAGE)

        data class Decorated(
            val conceptId: String,
            val stage: Int,
            val isPracticed: Boolean,
            val overdueKey: String,
            val tieBreak: Int
        )

        val shuffledIndices = candidates.indices.shuffled(random)
        val decorated = candidates.mapIndexed { idx, c ->
            val effectiveStage = if (c.scope == "personal") {
                boundedUserStage
            } else {
                c.priorityStage?.takeIf { it in 1..ReviewRepository.MAX_STAGE } ?: boundedUserStage
            }
            val overdueKey = c.nextReviewDay?.trim()?.takeIf { it.isNotEmpty() } ?: "0000-00-00"
            Decorated(
                conceptId = c.conceptId,
                stage = effectiveStage,
                isPracticed = c.isPracticed,
                overdueKey = overdueKey,
                tieBreak = shuffledIndices[idx]
            )
        }

        val dueComparator = compareBy<Decorated>({ it.stage }, { it.overdueKey }, { it.tieBreak })
        val freshComparator = compareBy<Decorated>({ it.stage }, { it.tieBreak })

        if (!applyUserStageSplit) {
            val due = decorated.filter { it.isPracticed }.sortedWith(dueComparator)
            val fresh = decorated.filter { !it.isPracticed }.sortedWith(freshComparator)
            return (due + fresh).take(maxCards).map { it.conceptId }
        }

        val priorityDue = decorated.filter { it.isPracticed && it.stage <= boundedUserStage }.sortedWith(dueComparator)
        val priorityFresh = decorated.filter { !it.isPracticed && it.stage <= boundedUserStage }.sortedWith(freshComparator)
        val higherDue = decorated.filter { it.isPracticed && it.stage > boundedUserStage }.sortedWith(dueComparator)
        val higherFresh = decorated.filter { !it.isPracticed && it.stage > boundedUserStage }.sortedWith(freshComparator)

        val selected = ArrayList<String>(minOf(maxCards, candidates.size))
        val usedIds = HashSet<String>(minOf(maxCards, candidates.size))

        fun takeFrom(list: List<Decorated>, count: Int) {
            var added = 0
            for (item in list) {
                if (selected.size >= maxCards || added >= count) break
                if (usedIds.add(item.conceptId)) {
                    selected.add(item.conceptId)
                    added++
                }
            }
        }

        val hasHigher = higherDue.isNotEmpty()
        val normalizedHigherShare = higherShare.coerceIn(0.0, 1.0)
        val normalizedPriorityShare = priorityShare.coerceIn(0.0, 1.0)
        val shareSum = (normalizedPriorityShare + normalizedHigherShare).takeIf { it > 0.0 } ?: 1.0
        val effectiveHigherRatio = normalizedHigherShare / shareSum

        val targetHigher = if (hasHigher) {
            minOf(higherDue.size, Math.round(maxCards * effectiveHigherRatio).toInt())
        } else {
            0
        }
        val targetPriority = maxOf(0, maxCards - targetHigher)

        val dueFloor = if (priorityDue.isNotEmpty()) 1 else 0
        val minFresh = if (priorityFresh.isNotEmpty() && targetPriority > dueFloor) {
            minOf(minFreshOnBacklog.coerceAtLeast(0), priorityFresh.size, targetPriority - dueFloor)
        } else {
            0
        }
        val dueAllowance = maxOf(0, targetPriority - minFresh)

        // 1. Priority bucket: due (stage asc, overdue first), then fresh (min guarantee + fill gap if due scarce)
        takeFrom(priorityDue, dueAllowance)
        if (minFresh > 0) {
            takeFrom(priorityFresh, minFresh)
        }
        takeFrom(priorityFresh, maxOf(0, targetPriority - selected.size))
        takeFrom(priorityDue, maxOf(0, targetPriority - selected.size))

        // 2. Higher bucket: already-practiced due concepts above userStage
        if (targetHigher > 0) {
            takeFrom(higherDue, targetHigher)
        }

        // 3. Never leave the user empty-handed: extra priority due -> priority fresh -> higher due -> consecutive next-stage fresh
        takeFrom(priorityDue, maxCards - selected.size)
        takeFrom(priorityFresh, maxCards - selected.size)
        takeFrom(higherDue, maxCards - selected.size)
        takeFrom(higherFresh, maxCards - selected.size)

        return selected
    }

    fun interleaveCandidateItems(
        candidates: List<ReviewRepository.InterleaveCandidate>,
        maxCards: Int,
        random: kotlin.random.Random = kotlin.random.Random.Default
    ): List<String> {
        if (candidates.isEmpty() || maxCards <= 0) return emptyList()
        val shuffled = candidates.shuffled(random)
        if (shuffled.size <= 1) return shuffled.take(maxCards).map { it.conceptId }

        val buckets = shuffled
            .groupBy { it.categoryKey }
            .mapValues { (_, items) -> ArrayDeque(items.shuffled(random)) }
            .toMutableMap()

        val result = ArrayList<ReviewRepository.InterleaveCandidate>(minOf(maxCards, shuffled.size))
        var lastCategoryKey: String? = null
        var lastEntryTypeKey: String? = null

        while (result.size < maxCards && buckets.isNotEmpty()) {
            val nonRepeatingKeys = buckets.keys.filter { it != lastCategoryKey && buckets[it]?.isNotEmpty() == true }
            val eligibleKeys = if (nonRepeatingKeys.isNotEmpty()) {
                nonRepeatingKeys
            } else {
                buckets.keys.filter { buckets[it]?.isNotEmpty() == true }
            }
            if (eligibleKeys.isEmpty()) break

            // Weighted random choice by bucket size so larger categories drain proportionally
            // without bunching up at the end while keeping category order random
            val totalWeight = eligibleKeys.sumOf { buckets[it]?.size ?: 0 }
            val chosenKey = if (totalWeight > 0) {
                var pick = random.nextInt(totalWeight)
                var selected = eligibleKeys.first()
                for (key in eligibleKeys) {
                    val w = buckets[key]?.size ?: 0
                    if (pick < w) {
                        selected = key
                        break
                    }
                    pick -= w
                }
                selected
            } else {
                eligibleKeys.random(random)
            }

            val queue = buckets[chosenKey] ?: break
            val diverseIdx = if (lastEntryTypeKey != null) {
                queue.indexOfFirst { it.entryTypeKey != lastEntryTypeKey }
            } else {
                -1
            }
            val item = if (diverseIdx >= 0) {
                queue.removeAt(diverseIdx)
            } else {
                queue.removeFirst()
            }

            result.add(item)
            lastCategoryKey = item.categoryKey
            lastEntryTypeKey = item.entryTypeKey

            if (queue.isEmpty()) {
                buckets.remove(chosenKey)
            }
        }

        return result.map { it.conceptId }
    }
}
