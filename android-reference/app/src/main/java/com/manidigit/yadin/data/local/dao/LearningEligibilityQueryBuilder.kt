package com.manidigit.yadin.data.local.dao

import androidx.sqlite.db.SimpleSQLiteQuery
import androidx.sqlite.db.SupportSQLiteQuery
import com.manidigit.yadin.domain.model.CardDirection
import com.manidigit.yadin.domain.model.Stage

data class SqlQuerySpec(
    val sql: String,
    val args: List<Any>
) {
    fun toSupportSQLiteQuery(): SupportSQLiteQuery = SimpleSQLiteQuery(sql, args.toTypedArray())
}

/**
 * منبع واحد ساخت شرط‌های سررسید و فیلترهای صف مرور در SQLite.
 * تمام متدهای شمارش و انتخاب کارت در [LearningDao] از همین سازنده استفاده می‌کنند تا
 * هرگز میان شمارنده‌های رابط کاربری و صف واقعی جلسه ناهماهنگی رخ ندهد.
 */
object LearningEligibilityQueryBuilder {

    private const val IS_PRACTICED_SQL =
        "(ls.lastReviewedDay IS NOT NULL OR ls.stage != 'DAILY' OR ls.sm2Repetitions > 0 OR ls.fsrsReps > 0)"

    private fun appendPlaceholders(sql: StringBuilder, values: List<String>, args: MutableList<Any>) {
        values.forEachIndexed { index, value ->
            if (index > 0) sql.append(", ")
            sql.append("?")
            args.add(value)
        }
    }

    private fun appendDuePredicate(
        sql: StringBuilder,
        args: MutableList<Any>,
        reviewType: String,
        todayDayString: String,
        practiceFilter: String,
        freePracticeFocus: Int,
        exactStage: Stage? = null,
        includeUninitialized: Boolean = false
    ) {
        if (freePracticeFocus == 1) {
            sql.append("EXISTS (SELECT 1 FROM focus_concepts fc WHERE fc.conceptId = c.id AND fc.isFocused = 1)")
            return
        }

        val stageExpr = if (includeUninitialized) "COALESCE(ls.stage, 'DAILY')" else "ls.stage"
        val sm2RepsExpr = if (includeUninitialized) "COALESCE(ls.sm2Repetitions, 0)" else "ls.sm2Repetitions"
        val fsrsRepsExpr = if (includeUninitialized) "COALESCE(ls.fsrsReps, 0)" else "ls.fsrsReps"
        val practicedExpr = if (includeUninitialized) {
            "(ls.conceptId IS NOT NULL AND (ls.lastReviewedDay IS NOT NULL OR $stageExpr != 'DAILY' OR $sm2RepsExpr > 0 OR $fsrsRepsExpr > 0))"
        } else {
            IS_PRACTICED_SQL
        }
        val nonLearnedDueSql =
            "((NOT $practicedExpr AND (ls.nextReviewDay IS NULL OR ls.nextReviewDay <= ?)) OR ($practicedExpr AND ls.nextReviewDay IS NOT NULL AND ls.nextReviewDay <= ?))"

        if (exactStage == Stage.LEARNED) {
            sql.append(
                "$stageExpr = 'LEARNED' AND (ls.lastReviewedDay IS NULL OR ls.lastReviewedDay != ?) " +
                    "AND ((ls.nextReviewDay IS NULL AND $sm2RepsExpr = 0 AND $fsrsRepsExpr = 0) OR (ls.nextReviewDay IS NOT NULL AND ls.nextReviewDay <= ?))"
            )
            args.add(todayDayString)
            args.add(todayDayString)
            return
        }

        when (reviewType) {
            "DAILY", "WEEKLY", "MONTHLY" -> {
                sql.append(
                    "$stageExpr = ? AND (ls.lastReviewedDay IS NULL OR ls.lastReviewedDay != ?) AND $nonLearnedDueSql"
                )
                args.add(reviewType)
                args.add(todayDayString)
                args.add(todayDayString)
                args.add(todayDayString)
            }

            "LEARNED" -> {
                sql.append(
                    "$stageExpr = 'LEARNED' AND (ls.lastReviewedDay IS NULL OR ls.lastReviewedDay != ?) " +
                        "AND ((ls.nextReviewDay IS NULL AND $sm2RepsExpr = 0 AND $fsrsRepsExpr = 0) OR (ls.nextReviewDay IS NOT NULL AND ls.nextReviewDay <= ?))"
                )
                args.add(todayDayString)
                args.add(todayDayString)
            }

            "RANDOM" -> {
                sql.append(
                    "$stageExpr != 'LEARNED' AND (ls.lastReviewedDay IS NULL OR ls.lastReviewedDay != ?) AND $nonLearnedDueSql"
                )
                args.add(todayDayString)
                args.add(todayDayString)
                args.add(todayDayString)
            }

            "SM2", "FSRS" -> {
                sql.append(
                    "(ls.lastReviewedDay IS NULL OR ls.lastReviewedDay != ?) AND (" +
                        "($stageExpr != 'LEARNED' AND $nonLearnedDueSql) OR " +
                        "($stageExpr = 'LEARNED' AND ($sm2RepsExpr > 0 OR $fsrsRepsExpr > 0) AND ls.nextReviewDay IS NOT NULL AND ls.nextReviewDay <= ?)" +
                        ")"
                )
                args.add(todayDayString)
                args.add(todayDayString)
                args.add(todayDayString)
                args.add(todayDayString)

                when (practiceFilter) {
                    "ALL" -> Unit
                    "PRACTICED" -> sql.append(" AND ls.lastReviewedDay IS NOT NULL")
                    "UNPRACTICED" -> sql.append(" AND ls.lastReviewedDay IS NULL")
                    else -> sql.append(" AND 1 = 0")
                }
            }

            else -> sql.append("1 = 0")
        }
    }

    private fun appendEligibilityWhere(
        sql: StringBuilder,
        args: MutableList<Any>,
        direction: CardDirection,
        reviewType: String,
        todayDayString: String,
        practiceFilter: String = "ALL",
        freePracticeFocus: Int = 0,
        onlyFocused: Int = 0,
        hasGrammarRoleFilter: Int = 0,
        grammarRoles: List<String> = emptyList(),
        onlyNegatives: Int = 0,
        hasDifficultyFilter: Int = 0,
        difficulties: List<String> = emptyList(),
        hasCategoryFilter: Int = 0,
        categoryIds: List<String> = emptyList(),
        hasEntryTypeFilter: Int = 0,
        entryTypes: List<String> = emptyList(),
        priorityTier: Int? = null,
        pilotBucket: Int = 0,
        pilotIds: List<String> = emptyList(),
        allowGlobalFreshFallback: Int = 1,
        pilotEnabled: Int? = null,
        exactStage: Stage? = null,
        promptLanguage: String = "es",
        requireActiveEsLink: Boolean = false
    ) {
        val includeUninitialized = promptLanguage != "es" || requireActiveEsLink
        if (includeUninitialized) {
            sql.append(" WHERE c.active = 1 AND c.languageCode = ? AND (")
            args.add(promptLanguage)
        } else {
            sql.append(" WHERE c.active = 1 AND c.languageCode = ? AND ls.direction = ? AND (")
            args.add(promptLanguage)
            args.add(direction.name)
        }
        appendDuePredicate(
            sql = sql,
            args = args,
            reviewType = reviewType,
            todayDayString = todayDayString,
            practiceFilter = practiceFilter,
            freePracticeFocus = freePracticeFocus,
            exactStage = exactStage,
            includeUninitialized = includeUninitialized
        )
        sql.append(")")
        if (requireActiveEsLink) {
            sql.append(
                " AND EXISTS (" +
                    "SELECT 1 FROM translations tr_req " +
                    "INNER JOIN concepts ec_req ON ec_req.id = tr_req.esId " +
                    "WHERE tr_req.faId = c.id AND tr_req.deletedAt IS NULL " +
                    "AND ec_req.active = 1 AND ec_req.languageCode = 'es'" +
                    ")"
            )
        }

        if (onlyFocused != 0) {
            sql.append(" AND EXISTS (SELECT 1 FROM focus_concepts fc WHERE fc.conceptId = c.id AND fc.isFocused = 1)")
        }

        if (hasGrammarRoleFilter != 0) {
            if (grammarRoles.isEmpty()) {
                sql.append(" AND 1 = 0")
            } else {
                sql.append(" AND c.grammarRole IN (")
                appendPlaceholders(sql, grammarRoles, args)
                sql.append(")")
            }
        }

        if (onlyNegatives != 0) {
            sql.append(" AND c.isNegative = 1")
        }

        if (hasDifficultyFilter != 0) {
            if (difficulties.isEmpty()) {
                sql.append(" AND 1 = 0")
            } else {
                sql.append(" AND COALESCE(ds.current, 'EASY') IN (")
                appendPlaceholders(sql, difficulties, args)
                sql.append(")")
            }
        }

        if (hasCategoryFilter != 0) {
            if (categoryIds.isEmpty()) {
                sql.append(" AND 1 = 0")
            } else {
                sql.append(" AND (c.categoryId IN (")
                appendPlaceholders(sql, categoryIds, args)
                sql.append(") OR EXISTS (SELECT 1 FROM concept_categories cc WHERE cc.conceptId = c.id AND cc.categoryId IN (")
                appendPlaceholders(sql, categoryIds, args)
                sql.append(")))")
            }
        }

        if (hasEntryTypeFilter != 0) {
            if (entryTypes.isEmpty()) {
                sql.append(" AND 1 = 0")
            } else {
                sql.append(" AND c.entryType IN (")
                appendPlaceholders(sql, entryTypes, args)
                sql.append(")")
            }
        }

        if (priorityTier != null) {
            when (priorityTier) {
                1 -> sql.append(" AND ls_opp.stage = 'LEARNED'")
                2 -> sql.append(" AND ls_opp.stage != 'LEARNED' AND ls_opp.lastReviewedDay IS NOT NULL")
                3 -> sql.append(" AND (ls_opp.conceptId IS NULL OR (ls_opp.stage != 'LEARNED' AND ls_opp.lastReviewedDay IS NULL))")
                else -> sql.append(" AND 1 = 0")
            }
        }

        when (pilotBucket) {
            0 -> Unit
            1 -> {
                if (pilotIds.isEmpty()) {
                    sql.append(" AND 1 = 0")
                } else {
                    sql.append(" AND ").append(IS_PRACTICED_SQL).append(" AND ls.conceptId IN (")
                    appendPlaceholders(sql, pilotIds, args)
                    sql.append(")")
                }
            }

            2 -> {
                if (pilotIds.isEmpty()) {
                    sql.append(" AND 1 = 0")
                } else {
                    sql.append(" AND NOT ").append(IS_PRACTICED_SQL).append(" AND ls.conceptId IN (")
                    appendPlaceholders(sql, pilotIds, args)
                    sql.append(")")
                }
            }

            3 -> sql.append(" AND ").append(IS_PRACTICED_SQL)
            4 -> {
                sql.append(" AND (? = 1 OR c.scope = 'personal') AND NOT ").append(IS_PRACTICED_SQL)
                args.add(allowGlobalFreshFallback)
            }

            5 -> {
                if (pilotIds.isEmpty()) {
                    sql.append(" AND 1 = 0")
                } else {
                    sql.append(" AND ls.conceptId IN (")
                    appendPlaceholders(sql, pilotIds, args)
                    sql.append(")")
                }
            }

            else -> sql.append(" AND 1 = 0")
        }

        if (pilotEnabled != null && pilotEnabled != 0 && pilotEnabled != 1) {
            if (pilotIds.isEmpty()) {
                sql.append(" AND 1 = 0")
            } else {
                sql.append(" AND ls.conceptId IN (")
                appendPlaceholders(sql, pilotIds, args)
                sql.append(")")
            }
        }
    }

    fun buildDueCountSpec(
        direction: CardDirection,
        reviewType: String,
        todayDayString: String,
        practiceFilter: String = "ALL",
        exactStage: Stage? = null,
        promptLanguage: String = "es",
        requireActiveEsLink: Boolean = false
    ): SqlQuerySpec {
        val args = mutableListOf<Any>()
        val includeUninitialized = promptLanguage != "es" || requireActiveEsLink
        val sql = if (includeUninitialized) {
            args.add(direction.name)
            StringBuilder(
                "SELECT COUNT(DISTINCT c.id) FROM concepts c " +
                    "LEFT JOIN learning_states ls ON (ls.conceptId = c.id AND ls.direction = ?)"
            )
        } else {
            StringBuilder(
                "SELECT COUNT(DISTINCT ls.conceptId) FROM learning_states ls " +
                    "INNER JOIN concepts c ON ls.conceptId = c.id"
            )
        }
        appendEligibilityWhere(
            sql = sql,
            args = args,
            direction = direction,
            reviewType = reviewType,
            todayDayString = todayDayString,
            practiceFilter = practiceFilter,
            exactStage = exactStage,
            promptLanguage = promptLanguage,
            requireActiveEsLink = requireActiveEsLink
        )
        return SqlQuerySpec(sql.toString(), args)
    }

    fun buildFilteredCandidateIdsSpec(
        direction: CardDirection,
        reviewType: String,
        todayDayString: String,
        hasDifficultyFilter: Int,
        difficulties: List<String>,
        hasCategoryFilter: Int,
        categoryIds: List<String>,
        limit: Int,
        hasEntryTypeFilter: Int = 0,
        entryTypes: List<String> = emptyList(),
        practiceFilter: String = "ALL",
        onlyFocused: Int = 0,
        freePracticeFocus: Int = 0,
        hasGrammarRoleFilter: Int = 0,
        grammarRoles: List<String> = emptyList(),
        onlyNegatives: Int = 0,
        pilotBucket: Int = 0,
        pilotIds: List<String> = emptyList(),
        allowGlobalFreshFallback: Int = 1,
        promptLanguage: String = "es"
    ): SqlQuerySpec {
        val args = mutableListOf<Any>()
        val sql = StringBuilder(
            "SELECT ls.conceptId FROM learning_states ls " +
                "INNER JOIN concepts c ON ls.conceptId = c.id " +
                "LEFT JOIN difficulty_states ds ON (ds.conceptId = ls.conceptId AND ds.direction = ls.direction)"
        )
        appendEligibilityWhere(
            sql = sql,
            args = args,
            direction = direction,
            reviewType = reviewType,
            todayDayString = todayDayString,
            practiceFilter = practiceFilter,
            freePracticeFocus = freePracticeFocus,
            onlyFocused = onlyFocused,
            hasGrammarRoleFilter = hasGrammarRoleFilter,
            grammarRoles = grammarRoles,
            onlyNegatives = onlyNegatives,
            hasDifficultyFilter = hasDifficultyFilter,
            difficulties = difficulties,
            hasCategoryFilter = hasCategoryFilter,
            categoryIds = categoryIds,
            hasEntryTypeFilter = hasEntryTypeFilter,
            entryTypes = entryTypes,
            pilotBucket = pilotBucket,
            pilotIds = pilotIds,
            allowGlobalFreshFallback = allowGlobalFreshFallback,
            promptLanguage = promptLanguage
        )
        sql.append(" ORDER BY RANDOM() LIMIT ?")
        args.add(limit)
        return SqlQuerySpec(sql.toString(), args)
    }

    fun buildFilteredCandidateIdsByOppositeTierSpec(
        direction: CardDirection,
        oppositeDirection: CardDirection,
        priorityTier: Int,
        reviewType: String,
        todayDayString: String,
        hasDifficultyFilter: Int,
        difficulties: List<String>,
        hasCategoryFilter: Int,
        categoryIds: List<String>,
        limit: Int,
        hasEntryTypeFilter: Int = 0,
        entryTypes: List<String> = emptyList(),
        practiceFilter: String = "ALL",
        onlyFocused: Int = 0,
        freePracticeFocus: Int = 0,
        hasGrammarRoleFilter: Int = 0,
        grammarRoles: List<String> = emptyList(),
        onlyNegatives: Int = 0,
        pilotBucket: Int = 0,
        pilotIds: List<String> = emptyList(),
        allowGlobalFreshFallback: Int = 1,
        promptLanguage: String = "es"
    ): SqlQuerySpec {
        val args = mutableListOf<Any>()
        val sql = StringBuilder(
            "SELECT ls.conceptId FROM learning_states ls " +
                "INNER JOIN concepts c ON ls.conceptId = c.id " +
                "LEFT JOIN difficulty_states ds ON (ds.conceptId = ls.conceptId AND ds.direction = ls.direction) " +
                "LEFT JOIN learning_states ls_opp ON (ls_opp.conceptId = ls.conceptId AND ls_opp.direction = ?)"
        )
        args.add(oppositeDirection.name)
        appendEligibilityWhere(
            sql = sql,
            args = args,
            direction = direction,
            reviewType = reviewType,
            todayDayString = todayDayString,
            practiceFilter = practiceFilter,
            freePracticeFocus = freePracticeFocus,
            onlyFocused = onlyFocused,
            hasGrammarRoleFilter = hasGrammarRoleFilter,
            grammarRoles = grammarRoles,
            onlyNegatives = onlyNegatives,
            hasDifficultyFilter = hasDifficultyFilter,
            difficulties = difficulties,
            hasCategoryFilter = hasCategoryFilter,
            categoryIds = categoryIds,
            hasEntryTypeFilter = hasEntryTypeFilter,
            entryTypes = entryTypes,
            priorityTier = priorityTier,
            pilotBucket = pilotBucket,
            pilotIds = pilotIds,
            allowGlobalFreshFallback = allowGlobalFreshFallback,
            promptLanguage = promptLanguage
        )
        sql.append(" ORDER BY RANDOM() LIMIT ?")
        args.add(limit)
        return SqlQuerySpec(sql.toString(), args)
    }

    fun buildCountFilteredCandidatesSpec(
        direction: CardDirection,
        reviewType: String,
        todayDayString: String,
        hasDifficultyFilter: Int,
        difficulties: List<String>,
        hasCategoryFilter: Int,
        categoryIds: List<String>,
        hasEntryTypeFilter: Int = 0,
        entryTypes: List<String> = emptyList(),
        practiceFilter: String = "ALL",
        onlyFocused: Int = 0,
        freePracticeFocus: Int = 0,
        hasGrammarRoleFilter: Int = 0,
        grammarRoles: List<String> = emptyList(),
        onlyNegatives: Int = 0,
        pilotEnabled: Int = 0,
        pilotIds: List<String> = emptyList(),
        promptLanguage: String = "es"
    ): SqlQuerySpec {
        val args = mutableListOf<Any>()
        val sql = StringBuilder(
            "SELECT COUNT(DISTINCT ls.conceptId) FROM learning_states ls " +
                "INNER JOIN concepts c ON ls.conceptId = c.id " +
                "LEFT JOIN difficulty_states ds ON (ds.conceptId = ls.conceptId AND ds.direction = ls.direction)"
        )
        appendEligibilityWhere(
            sql = sql,
            args = args,
            direction = direction,
            reviewType = reviewType,
            todayDayString = todayDayString,
            practiceFilter = practiceFilter,
            freePracticeFocus = freePracticeFocus,
            onlyFocused = onlyFocused,
            hasGrammarRoleFilter = hasGrammarRoleFilter,
            grammarRoles = grammarRoles,
            onlyNegatives = onlyNegatives,
            hasDifficultyFilter = hasDifficultyFilter,
            difficulties = difficulties,
            hasCategoryFilter = hasCategoryFilter,
            categoryIds = categoryIds,
            hasEntryTypeFilter = hasEntryTypeFilter,
            entryTypes = entryTypes,
            pilotIds = pilotIds,
            pilotEnabled = pilotEnabled,
            promptLanguage = promptLanguage
        )
        return SqlQuerySpec(sql.toString(), args)
    }

    fun buildFilteredDifficultyBreakdownSpec(
        direction: CardDirection,
        reviewType: String,
        todayDayString: String,
        hasCategoryFilter: Int,
        categoryIds: List<String>,
        hasEntryTypeFilter: Int = 0,
        entryTypes: List<String> = emptyList(),
        practiceFilter: String = "ALL",
        onlyFocused: Int = 0,
        freePracticeFocus: Int = 0,
        hasGrammarRoleFilter: Int = 0,
        grammarRoles: List<String> = emptyList(),
        onlyNegatives: Int = 0,
        pilotEnabled: Int = 0,
        pilotIds: List<String> = emptyList(),
        promptLanguage: String = "es"
    ): SqlQuerySpec {
        val args = mutableListOf<Any>()
        val sql = StringBuilder(
            "SELECT COALESCE(ds.current, 'EASY') AS current, COUNT(DISTINCT ls.conceptId) AS count " +
                "FROM learning_states ls " +
                "INNER JOIN concepts c ON ls.conceptId = c.id " +
                "LEFT JOIN difficulty_states ds ON (ds.conceptId = ls.conceptId AND ds.direction = ls.direction)"
        )
        appendEligibilityWhere(
            sql = sql,
            args = args,
            direction = direction,
            reviewType = reviewType,
            todayDayString = todayDayString,
            practiceFilter = practiceFilter,
            freePracticeFocus = freePracticeFocus,
            onlyFocused = onlyFocused,
            hasGrammarRoleFilter = hasGrammarRoleFilter,
            grammarRoles = grammarRoles,
            onlyNegatives = onlyNegatives,
            hasCategoryFilter = hasCategoryFilter,
            categoryIds = categoryIds,
            hasEntryTypeFilter = hasEntryTypeFilter,
            entryTypes = entryTypes,
            pilotIds = pilotIds,
            pilotEnabled = pilotEnabled,
            promptLanguage = promptLanguage
        )
        sql.append(" GROUP BY COALESCE(ds.current, 'EASY')")
        return SqlQuerySpec(sql.toString(), args)
    }

    fun buildFilteredCandidateMetasSpec(
        direction: CardDirection,
        reviewType: String,
        todayDayString: String,
        hasCategoryFilter: Int,
        categoryIds: List<String>,
        hasEntryTypeFilter: Int = 0,
        entryTypes: List<String> = emptyList(),
        practiceFilter: String = "ALL",
        onlyFocused: Int = 0,
        freePracticeFocus: Int = 0,
        hasGrammarRoleFilter: Int = 0,
        grammarRoles: List<String> = emptyList(),
        onlyNegatives: Int = 0,
        oppositeDirection: CardDirection? = null,
        promptLanguage: String = "es",
        requireActiveEsLink: Boolean = false
    ): SqlQuerySpec {
        val args = mutableListOf<Any>()
        val includeUninitialized = promptLanguage != "es" || requireActiveEsLink
        val oppTierSelect = if (oppositeDirection != null) {
            "CASE " +
                "WHEN ls_opp.stage = 'LEARNED' THEN 1 " +
                "WHEN ls_opp.stage != 'LEARNED' AND ls_opp.lastReviewedDay IS NOT NULL THEN 2 " +
                "ELSE 3 END"
        } else {
            "3"
        }
        val practicedExpr = if (includeUninitialized) {
            "CASE WHEN ls.conceptId IS NOT NULL AND (ls.lastReviewedDay IS NOT NULL OR COALESCE(ls.stage, 'DAILY') != 'DAILY' OR COALESCE(ls.sm2Repetitions, 0) > 0 OR COALESCE(ls.fsrsReps, 0) > 0) THEN 1 ELSE 0 END"
        } else {
            "CASE WHEN $IS_PRACTICED_SQL THEN 1 ELSE 0 END"
        }
        val sql = if (includeUninitialized) {
            args.add(direction.name)
            args.add(direction.name)
            StringBuilder(
                "SELECT c.id AS conceptId, " +
                    "c.scope AS scope, " +
                    "COALESCE(ls.stage, 'DAILY') AS stage, " +
                    "COALESCE(ds.current, 'EASY') AS current, " +
                    "c.priorityStage AS priorityStage, " +
                    "ls.nextReviewDay AS nextReviewDay, " +
                    "$practicedExpr AS isPracticed, " +
                    "$oppTierSelect AS oppositeTier " +
                    "FROM concepts c " +
                    "LEFT JOIN learning_states ls ON (ls.conceptId = c.id AND ls.direction = ?) " +
                    "LEFT JOIN difficulty_states ds ON (ds.conceptId = c.id AND ds.direction = ?)"
            )
        } else {
            StringBuilder(
                "SELECT ls.conceptId AS conceptId, " +
                    "c.scope AS scope, " +
                    "COALESCE(ds.current, 'EASY') AS current, " +
                    "c.priorityStage AS priorityStage, " +
                    "ls.nextReviewDay AS nextReviewDay, " +
                    "$practicedExpr AS isPracticed, " +
                    "$oppTierSelect AS oppositeTier " +
                    "FROM learning_states ls " +
                    "INNER JOIN concepts c ON ls.conceptId = c.id " +
                    "LEFT JOIN difficulty_states ds ON (ds.conceptId = ls.conceptId AND ds.direction = ls.direction)"
            )
        }
        if (oppositeDirection != null) {
            val idCol = if (includeUninitialized) "c.id" else "ls.conceptId"
            sql.append(" LEFT JOIN learning_states ls_opp ON (ls_opp.conceptId = $idCol AND ls_opp.direction = ?)")
            args.add(oppositeDirection.name)
        }
        appendEligibilityWhere(
            sql = sql,
            args = args,
            direction = direction,
            reviewType = reviewType,
            todayDayString = todayDayString,
            practiceFilter = practiceFilter,
            freePracticeFocus = freePracticeFocus,
            onlyFocused = onlyFocused,
            hasGrammarRoleFilter = hasGrammarRoleFilter,
            grammarRoles = grammarRoles,
            onlyNegatives = onlyNegatives,
            hasCategoryFilter = hasCategoryFilter,
            categoryIds = categoryIds,
            hasEntryTypeFilter = hasEntryTypeFilter,
            entryTypes = entryTypes,
            promptLanguage = promptLanguage,
            requireActiveEsLink = requireActiveEsLink
        )
        return SqlQuerySpec(sql.toString(), args)
    }
}
