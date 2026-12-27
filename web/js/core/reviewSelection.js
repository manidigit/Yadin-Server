/**
 * Pure, language-agnostic and direction-agnostic review candidate selection,
 * priority split, user-stage resolution, and related-card promotion helpers.
 */

import { pilotStage } from '../domain/priorityPilot.js';

export const isPracticed = (state) => Boolean(state && (
  state.lastReviewedDay || (state.stage && state.stage !== 'DAILY')
  || state.sm2Repetitions > 0 || state.fsrsReps > 0
));

export function oppositeReviewTier(normal) {
  if (normal?.stage === 'LEARNED') return 1;
  return normal?.lastReviewedDay ? 2 : 3;
}

export const RELATED_STAGE_TOLERANCE = 2;

export const REVIEW_SELECTION_CONFIG = {
  priorityShare: 0.70,
  higherShare: 0.30,
  minFreshOnBacklog: 1,
  maxStage: 20,
};

/**
 * Computes userStage = min(20, max(1, totalUnlockedMedals + 1)) counting all 5 branches.
 */
export function resolveUserStage(achievements) {
  if (!achievements) return 1;
  let unlocked = 0;
  if (Array.isArray(achievements)) {
    const seen = new Set();
    for (const a of achievements) {
      if (!a || !a.unlockedAt) continue;
      const key = a.id || a.achievementId;
      if (key) {
        if (!seen.has(key)) {
          seen.add(key);
          unlocked++;
        }
      } else {
        unlocked++;
      }
    }
  } else if (typeof achievements === 'number' && Number.isFinite(achievements)) {
    unlocked = Math.max(0, Math.floor(achievements));
  }
  return Math.min(REVIEW_SELECTION_CONFIG.maxStage, Math.max(1, unlocked + 1));
}

export function reviewPilotStage({ onlyFocused, freePracticeFocus, practiceFilter, reviewType }, achievements = null) {
  if (onlyFocused || freePracticeFocus || practiceFilter === 'PRACTICED'
      || !['DAILY', 'RANDOM', 'FSRS', 'SM2'].includes(reviewType)) return null;
  return resolveUserStage(achievements);
}

export function matchesReviewPilot() {
  return true;
}

export function hasActiveUserFilters({
  onlyFocused = false,
  freePracticeFocus = false,
  grammarRoleFilter = 'ALL',
  onlyNegatives = false,
  scope = 'ALL',
  categoryId = 'ALL',
  entryTypeFilter = 'ALL',
  diffSet = null,
  practiceFilter = 'ALL',
}) {
  return Boolean(
    onlyFocused
    || freePracticeFocus
    || (grammarRoleFilter && grammarRoleFilter !== 'ALL')
    || onlyNegatives
    || (scope && scope !== 'ALL')
    || (categoryId && categoryId !== 'ALL')
    || (entryTypeFilter && entryTypeFilter !== 'ALL')
    || (diffSet && diffSet.size > 0 && diffSet.size < 4 && !diffSet.has('ALL'))
    || (practiceFilter && practiceFilter !== 'ALL')
  );
}

export function effectiveStageForSelection(concept, userStage, categoryMap = null) {
  if (concept?.scope === 'personal') return userStage;
  const stage = pilotStage(concept, Infinity, { categoryMap });
  return stage !== null ? stage : userStage;
}

export function overdueSortKey(state) {
  const day = state?.nextReviewDay;
  return (typeof day === 'string' && day.trim().length > 0) ? day.trim() : '0000-00-00';
}

export function sortStageOverdue(entries, isDueGroup) {
  return entries.sort((a, b) => {
    if (a.stage !== b.stage) return a.stage - b.stage;
    if (isDueGroup && a.overdueKey !== b.overdueKey) {
      return a.overdueKey < b.overdueKey ? -1 : 1;
    }
    return a.tieBreak - b.tieBreak;
  });
}

export function selectWithPrioritySplit(items, {
  learningMap,
  direction,
  userStage,
  categoryMap = null,
  limit = items.length,
  applyUserStageSplit = true,
  config = REVIEW_SELECTION_CONFIG,
}) {
  if (items.length === 0 || limit <= 0) return [];

  const decorated = items.map((concept, idx) => {
    const state = learningMap.get(`${concept.id}:${direction}`);
    return {
      concept,
      stage: effectiveStageForSelection(concept, userStage, categoryMap),
      practiced: isPracticed(state),
      overdueKey: overdueSortKey(state),
      tieBreak: idx,
    };
  });

  if (!applyUserStageSplit) {
    const due = sortStageOverdue(decorated.filter((d) => d.practiced), true);
    const fresh = sortStageOverdue(decorated.filter((d) => !d.practiced), false);
    return [...due, ...fresh].map((d) => d.concept);
  }

  const priorityDue = sortStageOverdue(decorated.filter((d) => d.practiced && d.stage <= userStage), true);
  const priorityFresh = sortStageOverdue(decorated.filter((d) => !d.practiced && d.stage <= userStage), false);
  const higherDue = sortStageOverdue(decorated.filter((d) => d.practiced && d.stage > userStage), true);
  const higherFresh = sortStageOverdue(decorated.filter((d) => !d.practiced && d.stage > userStage), false);

  const selected = [];
  const usedIds = new Set();
  const takeFrom = (list, count) => {
    let added = 0;
    for (const item of list) {
      if (selected.length >= limit || added >= count) break;
      if (usedIds.has(item.concept.id)) continue;
      usedIds.add(item.concept.id);
      selected.push(item.concept);
      added++;
    }
    return added;
  };

  // Compute target priority (~70%) and higher (~30%) quotas without forcing higher cards into a 1-card session
  const hasHigher = higherDue.length > 0;
  const rawPriorityShare = Number.isFinite(config.priorityShare) ? Math.max(0, Math.min(1, config.priorityShare)) : 0.7;
  const rawHigherShare = Number.isFinite(config.higherShare) ? Math.max(0, Math.min(1, config.higherShare)) : 0.3;
  const shareSum = rawPriorityShare + rawHigherShare || 1;
  const effectiveHigherRatio = rawHigherShare / shareSum;
  const targetHigher = hasHigher ? Math.min(higherDue.length, Math.round(limit * effectiveHigherRatio)) : 0;
  const targetPriority = Math.max(0, limit - targetHigher);

  // Reserve minimum fresh slots on backlog when at least 1 priority due slot can still be served first
  const dueFloor = priorityDue.length > 0 ? 1 : 0;
  const minFresh = (priorityFresh.length > 0 && targetPriority > dueFloor)
    ? Math.min(Math.max(0, config.minFreshOnBacklog ?? 1), priorityFresh.length, targetPriority - dueFloor)
    : 0;
  const dueAllowance = Math.max(0, targetPriority - minFresh);

  // 1. Priority bucket: due (stage asc, overdue first), then fresh (min guarantee + fill gap if due scarce)
  takeFrom(priorityDue, dueAllowance);
  if (minFresh > 0) {
    takeFrom(priorityFresh, minFresh);
  }
  const priorityRemaining = Math.max(0, targetPriority - selected.length);
  if (priorityRemaining > 0) {
    takeFrom(priorityFresh, priorityRemaining);
  }
  const priorityStillLeft = Math.max(0, targetPriority - selected.length);
  if (priorityStillLeft > 0) {
    takeFrom(priorityDue, priorityStillLeft);
  }

  // 2. Higher bucket: already-practiced due concepts above userStage
  if (targetHigher > 0) {
    takeFrom(higherDue, targetHigher);
  }

  // 3. Fill any remaining slots without leaving the user empty-handed:
  //    extra priority due -> extra priority fresh -> extra higher due -> consecutive next-stage fresh
  takeFrom(priorityDue, limit - selected.length);
  takeFrom(priorityFresh, limit - selected.length);
  takeFrom(higherDue, limit - selected.length);
  takeFrom(higherFresh, limit - selected.length);

  // Keep remainder in deterministic priority order for quiz distractor/filtering fallbacks
  for (const list of [priorityDue, priorityFresh, higherDue, higherFresh]) {
    for (const item of list) {
      if (!usedIds.has(item.concept.id)) {
        usedIds.add(item.concept.id);
        selected.push(item.concept);
      }
    }
  }

  return selected;
}

export function prioritizeReviewPool(pool, learningMap, direction, options = {}) {
  const {
    userStage = 1,
    categoryMap = null,
    limit = pool.length,
    applyUserStageSplit = true,
  } = options;

  if (direction !== 'REVERSE') {
    return selectWithPrioritySplit(pool, {
      learningMap,
      direction,
      userStage,
      categoryMap,
      limit,
      applyUserStageSplit,
    });
  }

  const normalLearned = [];
  const normalPracticed = [];
  const normalNew = [];

  for (const concept of pool) {
    const oppositeTier = oppositeReviewTier(learningMap.get(`${concept.id}:NORMAL`));
    if (oppositeTier === 1) {
      normalLearned.push(concept);
    } else if (oppositeTier === 2) {
      normalPracticed.push(concept);
    } else {
      normalNew.push(concept);
    }
  }

  const result = [];
  for (const group of [normalLearned, normalPracticed, normalNew]) {
    if (group.length === 0) continue;
    const remaining = Math.max(0, limit - result.length);
    result.push(...selectWithPrioritySplit(group, {
      learningMap,
      direction,
      userStage,
      categoryMap,
      limit: remaining > 0 ? remaining : group.length,
      applyUserStageSplit,
    }));
  }

  return result;
}

export function selectFlashcardsWithRelatedTolerance(pool, requestedLimit, learningMap, direction, relatedScores, categoryMap = null) {
  const selected = [];
  const selectedIds = new Set();
  const poolById = new Map(pool.map((concept) => [concept.id, concept]));

  for (const anchor of pool) {
    if (selected.length >= requestedLimit) break;
    if (selectedIds.has(anchor.id)) continue;

    selected.push(anchor);
    selectedIds.add(anchor.id);

    const anchorStage = pilotStage(anchor, Infinity, { categoryMap });
    if (anchorStage === null || selected.length >= requestedLimit) continue;

    const scores = relatedScores(anchor.id);
    if (!scores || scores.size === 0) continue;

    const anchorOppositeTier = direction === 'REVERSE'
      ? oppositeReviewTier(learningMap.get(`${anchor.id}:NORMAL`))
      : null;

    const promotable = [];
    for (const [relId, score] of scores.entries()) {
      if (!(score > 0) || selectedIds.has(relId)) continue;
      const relConcept = poolById.get(relId);
      if (!relConcept) continue;

      if (anchorOppositeTier !== null) {
        const relOppTier = oppositeReviewTier(learningMap.get(`${relId}:NORMAL`));
        if (relOppTier > anchorOppositeTier) continue;
      }

      const relStage = pilotStage(relConcept, Infinity, { categoryMap });
      if (relStage === null || relStage > anchorStage + RELATED_STAGE_TOLERANCE) continue;

      promotable.push({ concept: relConcept, score, stage: relStage });
    }

    promotable.sort((a, b) => b.score - a.score || a.stage - b.stage);
    const maxPromote = Math.min(3, requestedLimit - selected.length);
    for (let i = 0; i < Math.min(maxPromote, promotable.length); i++) {
      const item = promotable[i].concept;
      selected.push(item);
      selectedIds.add(item.id);
    }
  }

  return selected;
}
