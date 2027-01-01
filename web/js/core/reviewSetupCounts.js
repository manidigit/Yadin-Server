/**
 * Pure, zero-DOM Review Setup eligibility counter and difficulty-filter helpers.
 * Shared between reviewViews.js and automated parity tests.
 */

import { pilotStage } from '../domain/priorityPilot.js';
import { isDue, todayDayString } from '../domain/clock.js';
import {
  buildPracticedConceptSet,
  classifyReviewStopReason,
  getRemainingDailyQuota,
  isConceptEntitled,
} from '../domain/subscriptionEntitlement.js';
import { extractConceptTexts, resolveActivePromptPool } from './reviewSettings.js';
import { hasActiveUserFilters } from './reviewSelection.js';

export const ALL_DIFFS = ['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'];

export function getActiveDiffSet(difficultyFilter) {
  if (!difficultyFilter || difficultyFilter === 'ALL') {
    return new Set(ALL_DIFFS);
  }
  if (Array.isArray(difficultyFilter)) {
    return difficultyFilter.length > 0 ? new Set(difficultyFilter) : new Set(ALL_DIFFS);
  }
  if (difficultyFilter instanceof Set) {
    return difficultyFilter.size > 0 ? new Set(difficultyFilter) : new Set(ALL_DIFFS);
  }
  return new Set([difficultyFilter]);
}

export function toggleDifficultyFilter(setup, diffId) {
  const cur = getActiveDiffSet(setup.difficultyFilter);
  if (cur.has(diffId)) {
    if (cur.size <= 1) return; // keep at least one difficulty selected
    cur.delete(diffId);
  } else {
    cur.add(diffId);
  }
  setup.difficultyFilter = cur.size === ALL_DIFFS.length ? 'ALL' : Array.from(cur);
}

/**
 * Single-pass live eligibility counter for Review Setup (mirrors Android ReviewSetupScreen counts).
 */
export function computeReviewSetupCounts(state, entitlement = null) {
  const setup = state.reviewSetup;
  const dir = setup.direction || 'NORMAL';
  const today = todayDayString();
  const activeDiffs = getActiveDiffSet(setup.difficultyFilter);
  const reviewType = setup.reviewType || 'FSRS';
  const practiceFilter = setup.practiceFilter || 'ALL';
  const isAdaptive = reviewType === 'FSRS' || reviewType === 'SM2';
  const isLeitner = ['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED'].includes(reviewType);

  const quota = getRemainingDailyQuota(entitlement, state.historyRows);
  const practicedSet = buildPracticedConceptSet(state.learningMap, state.historyRows);
  const categoryMap = new Map(
    (Array.isArray(state.categories) ? state.categories : [])
      .filter((c) => c && c.id && c.name)
      .map((c) => [c.id, c.name])
  );

  const byDiff = { EASY: 0, MEDIUM: 0, HARD: 0, VERY_HARD: 0 };
  const practice = {
    ALL: { ready: 0, total: 0 },
    PRACTICED: { ready: 0, total: 0 },
    UNPRACTICED: { ready: 0, total: 0 },
  };
  const stages = {
    DAILY: { ready: 0, total: 0 },
    WEEKLY: { ready: 0, total: 0 },
    MONTHLY: { ready: 0, total: 0 },
    LEARNED: { ready: 0, total: 0 },
  };
  let eligibleTotal = 0;
  let preEntitlementEligibleTotal = 0;
  let overallReadyCount = 0;
  let focusedTotal = 0;
  let lockedNewStageCount = 0;
  const ignoreSchedulingLocks = Boolean(setup.onlyFocused && setup.freePracticeFocus);

  const { pool: setupConcepts, catalogPreparing = false } = resolveActivePromptPool({
    concepts: state.allConcepts || [],
    direction: dir,
    settings: state.settings,
    serverCutover: state.serverCutover || null,
    bilingualCatalog: state.bilingualCatalog || null,
    currentUserId: state.user?.id ?? null,
  });

  for (const c of setupConcepts) {
    if (c.active === false) continue;
    const { primaryEs, primaryFa } = extractConceptTexts(c);
    if (!primaryEs || !primaryFa) continue;

    const isFocused = Boolean(state.focusMap?.has(c.id));
    if (isFocused) focusedTotal++;

    const entitled = isConceptEntitled(c, entitlement, practicedSet, pilotStage, categoryMap);
    const ls = state.learningMap.get(`${c.id}:${dir}`);
    const stage = ls?.stage || 'DAILY';
    const lastDay = typeof ls?.lastReviewedDay === 'string' ? ls.lastReviewedDay.trim() : '';
    const nextDay = typeof ls?.nextReviewDay === 'string' && ls.nextReviewDay.trim() ? ls.nextReviewDay.trim() : null;
    const reviewedToday = !ignoreSchedulingLocks && lastDay === today;
    const isPracticed = Boolean(
      ls && (
        lastDay ||
        stage !== 'DAILY' ||
        (ls.sm2Repetitions || 0) > 0 ||
        (ls.fsrsReps || 0) > 0
      )
    );
    const nonLearnedDue = isPracticed ? (Boolean(nextDay) && isDue(nextDay, today)) : (!nextDay || isDue(nextDay, today));
    const cardIsDue = ignoreSchedulingLocks || (!reviewedToday && (isPracticed
      ? (
        (stage !== 'LEARNED' && Boolean(nextDay) && isDue(nextDay, today)) ||
        (stage === 'LEARNED' && ((ls.sm2Repetitions || 0) > 0 || (ls.fsrsReps || 0) > 0) && Boolean(nextDay) && isDue(nextDay, today))
      )
      : true));
    const stageEligible = ignoreSchedulingLocks || (!reviewedToday && (stage === 'LEARNED'
      ? ((!nextDay && !(ls?.sm2Repetitions > 0) && !(ls?.fsrsReps > 0)) || (Boolean(nextDay) && isDue(nextDay, today)))
      : nonLearnedDue));

    const reviewTypeReady = isAdaptive
      ? cardIsDue
      : isLeitner
        ? (stage === reviewType && stageEligible)
        : (reviewType === 'RANDOM' && !ignoreSchedulingLocks ? (stage !== 'LEARNED' && stageEligible) : true);
    if (entitled && reviewTypeReady) {
      overallReadyCount++;
    }

    if (setup.scope === 'GLOBAL' && c.scope !== 'global') continue;
    if (setup.scope === 'PERSONAL' && c.scope !== 'personal') continue;
    if (setup.categoryId && setup.categoryId !== 'ALL') {
      const cids = Array.isArray(c.categoryIds) ? c.categoryIds : [];
      if (c.categoryId !== setup.categoryId && !cids.includes(setup.categoryId)) continue;
    }
    if (setup.entryTypeFilter && setup.entryTypeFilter !== 'ALL') {
      if ((c.entryType || 'WORD') !== setup.entryTypeFilter) continue;
    }
    if (setup.onlyFocused && !isFocused) continue;

    // Check if card matches current source/stage filter for difficulty & total eligible count
    let matchesSource = true;
    if (isAdaptive) {
      if (practiceFilter === 'PRACTICED' && !isPracticed) matchesSource = false;
      if (practiceFilter === 'UNPRACTICED' && isPracticed) matchesSource = false;
      if (matchesSource && !cardIsDue) matchesSource = false;
    } else if (isLeitner) {
      if (stage !== reviewType || !stageEligible) matchesSource = false;
    }

    if (reviewType === 'RANDOM' && !ignoreSchedulingLocks) {
      matchesSource = stage !== 'LEARNED' && stageEligible;
    }
    if (setup.grammarRoleFilter && setup.grammarRoleFilter !== 'ALL'
        && (c.grammarRole || null) !== setup.grammarRoleFilter) matchesSource = false;
    if (setup.onlyNegatives && !c.isNegative) matchesSource = false;

    const ds = matchesSource ? state.difficultyMap.get(`${c.id}:${dir}`) : null;
    const effDiff = matchesSource ? (ds?.currentDifficulty || c.defaultDifficulty || 'EASY') : null;
    if (matchesSource && activeDiffs.has(effDiff)) {
      preEntitlementEligibleTotal++;
    }

    if (!entitled) {
      lockedNewStageCount++;
      continue;
    }

    // Practice buckets (for FSRS / SM2)
    practice.ALL.total++;
    if (cardIsDue) practice.ALL.ready++;
    if (isPracticed) {
      practice.PRACTICED.total++;
      if (cardIsDue) practice.PRACTICED.ready++;
    } else {
      practice.UNPRACTICED.total++;
      if (cardIsDue) practice.UNPRACTICED.ready++;
    }

    // Leitner buckets
    if (stages[stage]) {
      stages[stage].total++;
      if (stageEligible) stages[stage].ready++;
    }

    if (matchesSource) {
      if (byDiff[effDiff] !== undefined) byDiff[effDiff]++;
      if (activeDiffs.has(effDiff)) eligibleTotal++;
    }
  }

  const filtersActive = hasActiveUserFilters({
    onlyFocused: Boolean(setup.onlyFocused),
    freePracticeFocus: Boolean(setup.freePracticeFocus),
    grammarRoleFilter: setup.grammarRoleFilter || 'ALL',
    onlyNegatives: Boolean(setup.onlyNegatives),
    scope: setup.scope || 'ALL',
    categoryId: setup.categoryId || 'ALL',
    entryTypeFilter: setup.entryTypeFilter || 'ALL',
    diffSet: activeDiffs.size < ALL_DIFFS.length ? activeDiffs : null,
    practiceFilter,
  });

  const isQuotaExhausted = Boolean(
    entitlement && entitlement.isFullAccess === false && Number.isFinite(quota.remaining) && quota.remaining <= 0
  );
  const stopReason = (eligibleTotal === 0 || isQuotaExhausted)
    ? classifyReviewStopReason({
        entitlement,
        remainingQuota: quota.remaining,
        entitledPoolLength: eligibleTotal,
        preEntitlementPoolLength: preEntitlementEligibleTotal,
        filtersActive,
        overallDueCount: overallReadyCount,
      })
    : null;

  return {
    byDiff,
    practice,
    stages,
    eligibleTotal,
    overallReadyCount,
    focusedTotal,
    quota,
    stopReason,
    lockedNewStageCount,
    catalogPreparing,
  };
}
