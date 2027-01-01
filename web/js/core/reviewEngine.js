/**
 * Review session builder, distractor selector, answer processor, and statistics/achievement engine.
 * Directly uses the ported Android algorithms so behavior is identical across Android and Web.
 */

import { pilotStage } from '../domain/priorityPilot.js';
import {
  buildPracticedConceptSet,
  classifyReviewStopReason,
  getRemainingDailyQuota,
  isConceptEntitled,
} from '../domain/subscriptionEntitlement.js';
import { orderRelatedReview, reviewPriority } from '../domain/relatedReview.js';
import {
  isDue,
  now,
  todayDayString,
  uuidV4,
} from '../domain/clock.js';
import { buildReverseFaPromptPool, collectOppositePracticedPromptIds } from '../domain/bilingualReview.js';

import {
  BIDIRECTIONAL_RELATION_TYPES,
  DEFAULT_SETTINGS,
  GRAMMAR_ROLE_LABELS,
  RELATION_TYPE_LABELS,
  extractConceptTexts,
  getPromptAndAnswer,
  mergeSettings,
  resolveActivePromptPool,
  resolveEffectiveAlgorithm,
  resolveEffectiveV5CutoverMode,
  resolveReviewCutoverMode,
} from './reviewSettings.js';
import { computeDashboardStats } from './dashboardStats.js';
import { buildQuizQuestion, shuffleInPlace } from './quizBuilder.js';
import { getCardIntervalPreviews, recordReviewAnswer } from './reviewAnswerProcessor.js';

import {
  REVIEW_SELECTION_CONFIG,
  hasActiveUserFilters,
  isPracticed,
  matchesReviewPilot,
  prioritizeReviewPool,
  resolveUserStage,
  reviewPilotStage,
  selectFlashcardsWithRelatedTolerance,
  selectWithPrioritySplit,
} from './reviewSelection.js';
import {
  computePerfectQuizCount,
  evaluateAndQueueAchievements,
  getTieredAchievementGroups,
} from './reviewAchievements.js';

export {
  BIDIRECTIONAL_RELATION_TYPES,
  DEFAULT_SETTINGS,
  GRAMMAR_ROLE_LABELS,
  RELATION_TYPE_LABELS,
  REVIEW_SELECTION_CONFIG,
  buildQuizQuestion,
  computePerfectQuizCount,
  evaluateAndQueueAchievements,
  extractConceptTexts,
  getCardIntervalPreviews,
  getPromptAndAnswer,
  getTieredAchievementGroups,
  matchesReviewPilot,
  mergeSettings,
  recordReviewAnswer,
  resolveActivePromptPool,
  resolveEffectiveAlgorithm,
  resolveEffectiveV5CutoverMode,
  resolveReviewCutoverMode,
  resolveUserStage,
  reviewPilotStage,
  computeDashboardStats,
  selectWithPrioritySplit,
  shuffleInPlace,
};
/**
 * Builds a review session queue matching Android's review types and filters.
 * Selection, priority split, and related-card promotion live in ./reviewSelection.js.
 */

export function buildReviewSession({
  concepts,
  learningMap,
  difficultyMap,
  focusMap = null,
  onlyFocused = false,
  freePracticeFocus = false,
  grammarRoleFilter = 'ALL',
  onlyNegatives = false,
  reviewType = 'FSRS',
  practiceFilter = 'ALL', // 'ALL' | 'PRACTICED' | 'UNPRACTICED'
  mode = 'FLASHCARD',
  direction = 'NORMAL',
  quizLevel = 'BEGINNER',
  scope = 'ALL',
  categoryId = 'ALL',
  categories = [],
  categoryMap = null,
  entryTypeFilter = 'ALL',
  difficultyFilter = 'ALL',
  limit = 20,
  relatedReview = false,
  relatedScores = null,
  achievements,
  entitlement = null,
  historyRows = [],
  usedBasicToday = null,
  practicedConceptSet = null,
  v5CutoverMode = 'legacy',
  bilingualCatalog = null,
  currentUserId = null,
}) {
  const today = todayDayString();
  const ignoreSchedulingLocks = Boolean(onlyFocused && freePracticeFocus);
  const categoryNameMap = categoryMap || new Map(
    (Array.isArray(categories) ? categories : [])
      .filter((c) => c && c.id && c.name)
      .map((c) => [c.id, c.name])
  );
  const practicedSet = practicedConceptSet || (
    entitlement && entitlement.isFullAccess === false
      ? buildPracticedConceptSet(learningMap, historyRows)
      : null
  );
  const diffSet = Array.isArray(difficultyFilter)
    ? new Set(difficultyFilter)
    : difficultyFilter instanceof Set
      ? difficultyFilter
      : difficultyFilter && difficultyFilter !== 'ALL'
        ? new Set([difficultyFilter])
        : null;

  const isBilingualCutover = resolveReviewCutoverMode({ v5BilingualReviewMode: v5CutoverMode }) === 'bilingual';
  const useDeduplicatedReversePool = direction === 'REVERSE' && isBilingualCutover;
  if (useDeduplicatedReversePool && !bilingualCatalog?.faById?.size) {
    throw new Error('Bilingual catalog is empty or unavailable for REVERSE review session.');
  }
  const candidateSource = useDeduplicatedReversePool
    ? buildReverseFaPromptPool(bilingualCatalog, { currentUserId })
    : concepts;

  let pool = candidateSource.filter((c) => {
    if (c.active === false) return false;
    if (onlyFocused && (!focusMap || !focusMap.has(c.id))) return false;
    if (grammarRoleFilter && grammarRoleFilter !== 'ALL') {
      if ((c.grammarRole || null) !== grammarRoleFilter) return false;
    }
    if (onlyNegatives && !c.isNegative) return false;
    if (scope === 'GLOBAL' && c.scope !== 'global') return false;
    if (scope === 'PERSONAL' && c.scope !== 'personal') return false;
    if (categoryId !== 'ALL') {
      const cids = Array.isArray(c.categoryIds) ? c.categoryIds : [];
      if (c.categoryId !== categoryId && !cids.includes(categoryId)) return false;
    }
    if (entryTypeFilter && entryTypeFilter !== 'ALL') {
      if ((c.entryType || 'WORD') !== entryTypeFilter) return false;
    }
    if (diffSet && diffSet.size > 0 && !diffSet.has('ALL')) {
      const ds = difficultyMap.get(`${c.id}:${direction}`);
      const effDiff = ds?.currentDifficulty || c.defaultDifficulty || 'EASY';
      if (!diffSet.has(effDiff)) return false;
    }
    const ls = learningMap.get(`${c.id}:${direction}`);
    const lastDay = typeof ls?.lastReviewedDay === 'string' ? ls.lastReviewedDay.trim() : '';
    if (!ignoreSchedulingLocks && lastDay === today) return false;
    if (practiceFilter === 'PRACTICED' || practiceFilter === 'UNPRACTICED') {
      const isPracticed = Boolean(
        ls && (
          ls.lastReviewedDay ||
          (ls.stage && ls.stage !== 'DAILY') ||
          (ls.sm2Repetitions || 0) > 0 ||
          (ls.fsrsReps || 0) > 0
        )
      );
      if (practiceFilter === 'PRACTICED' && !isPracticed) return false;
      if (practiceFilter === 'UNPRACTICED' && isPracticed) return false;
    }
    if (isBilingualCutover && direction === 'NORMAL' && bilingualCatalog?.translationsByEsId) {
      const links = bilingualCatalog.translationsByEsId.get(c.id) || [];
      const hasAccessibleFa = links.some((tr) => {
        if (!tr || tr.deletedAt) return false;
        const linkOk = tr.scope !== 'personal' || (currentUserId != null && String(tr.ownerUserId) === String(currentUserId));
        if (!linkOk) return false;
        const fa = bilingualCatalog.faById?.get(tr.faId);
        if (!fa || fa.active === false || !fa.fullText) return false;
        return fa.scope !== 'personal' || (currentUserId != null && String(fa.ownerUserId) === String(currentUserId));
      });
      if ((c.fullText || extractConceptTexts(c).primaryEs) && hasAccessibleFa) {
        return true;
      }
    }
    const { primaryEs, primaryFa } = extractConceptTexts(c);
    return Boolean(primaryEs && primaryFa);
  });

  if (reviewType === 'FSRS' || reviewType === 'SM2') {
    const due = [];
    const fresh = [];
    for (const c of pool) {
      const ls = learningMap.get(`${c.id}:${direction}`);
      const stage = ls?.stage || 'DAILY';
      const isPracticed = Boolean(
        ls && (
          ls.lastReviewedDay ||
          stage !== 'DAILY' ||
          (ls.sm2Repetitions || 0) > 0 ||
          (ls.fsrsReps || 0) > 0
        )
      );
      if (isPracticed) {
        const nextDay = typeof ls?.nextReviewDay === 'string' && ls.nextReviewDay.trim() ? ls.nextReviewDay.trim() : null;
        const dueForAlgo = ignoreSchedulingLocks || (
          (stage !== 'LEARNED' && Boolean(nextDay) && isDue(nextDay, today)) ||
          (stage === 'LEARNED' && ((ls.sm2Repetitions || 0) > 0 || (ls.fsrsReps || 0) > 0) && Boolean(nextDay) && isDue(nextDay, today))
        );
        if (dueForAlgo) due.push(c);
      } else {
        fresh.push(c);
      }
    }
    shuffleInPlace(due);
    shuffleInPlace(fresh);
    if (practiceFilter === 'PRACTICED') {
      pool = [...due];
    } else if (practiceFilter === 'UNPRACTICED') {
      pool = [...fresh];
    } else {
      pool = [...due, ...fresh];
    }
  } else if (reviewType === 'DAILY' || reviewType === 'WEEKLY' || reviewType === 'MONTHLY' || reviewType === 'LEARNED') {
    const dueMatches = [];
    for (const c of pool) {
      const ls = learningMap.get(`${c.id}:${direction}`);
      const stage = ls?.stage || 'DAILY';
      if (stage !== reviewType) continue;
      if (ignoreSchedulingLocks) {
        dueMatches.push(c);
      } else {
        const nextDay = typeof ls?.nextReviewDay === 'string' && ls.nextReviewDay.trim() ? ls.nextReviewDay.trim() : null;
        const isPracticed = Boolean(
          ls && (
            ls.lastReviewedDay ||
            stage !== 'DAILY' ||
            (ls.sm2Repetitions || 0) > 0 ||
            (ls.fsrsReps || 0) > 0
          )
        );
        if (reviewType === 'LEARNED') {
          const eligible = (!nextDay && !(ls?.sm2Repetitions > 0) && !(ls?.fsrsReps > 0)) || (Boolean(nextDay) && isDue(nextDay, today));
          if (eligible) dueMatches.push(c);
        } else {
          const eligible = isPracticed ? (Boolean(nextDay) && isDue(nextDay, today)) : (!nextDay || isDue(nextDay, today));
          if (eligible) dueMatches.push(c);
        }
      }
    }
    shuffleInPlace(dueMatches);
    pool = dueMatches;
  } else {
    pool = pool.filter((c) => {
      if (ignoreSchedulingLocks) return true;
      const ls = learningMap.get(`${c.id}:${direction}`);
      const stage = ls?.stage || 'DAILY';
      if (stage === 'LEARNED') return false;
      const nextDay = typeof ls?.nextReviewDay === 'string' && ls.nextReviewDay.trim() ? ls.nextReviewDay.trim() : null;
      const isPracticed = Boolean(
        ls && (
          ls.lastReviewedDay ||
          stage !== 'DAILY' ||
          (ls.sm2Repetitions || 0) > 0 ||
          (ls.fsrsReps || 0) > 0
        )
      );
      return isPracticed ? (Boolean(nextDay) && isDue(nextDay, today)) : (!nextDay || isDue(nextDay, today));
    });
    shuffleInPlace(pool);
  }

  const preEntitlementPoolLength = pool.length;
  if (entitlement && entitlement.isFullAccess === false) {
    pool = pool.filter((c) => isConceptEntitled(c, entitlement, practicedSet, pilotStage, categoryNameMap));
  }
  const entitledPoolLength = pool.length;

  const quotaInfo = (usedBasicToday != null && entitlement?.entitlements?.maxDailyReviews != null)
    ? {
        limit: Number(entitlement.entitlements.maxDailyReviews),
        used: Number(usedBasicToday),
        remaining: Math.max(0, Number(entitlement.entitlements.maxDailyReviews) - Number(usedBasicToday)),
      }
    : getRemainingDailyQuota(entitlement, historyRows);

  const requestedLimit = Math.max(1, Math.min(100, Number(limit) || 20));
  const effectiveLimit = Number.isFinite(quotaInfo.remaining)
    ? Math.max(0, Math.min(requestedLimit, quotaInfo.remaining))
    : requestedLimit;

  const userStage = resolveUserStage(achievements);
  const filtersActive = hasActiveUserFilters({
    onlyFocused,
    freePracticeFocus,
    grammarRoleFilter,
    onlyNegatives,
    scope,
    categoryId,
    entryTypeFilter,
    diffSet,
    practiceFilter,
  });
  const isSplitEligibleReviewType = ['DAILY', 'RANDOM', 'FSRS', 'SM2'].includes(reviewType);
  const applyUserStageSplit = isSplitEligibleReviewType && !filtersActive;

  // Approved 3-bucket opposite-direction priority (read-only; never creates synthetic attempts or overrides due/filter locks):
  //   Bucket 1: Urgent due cards in the active direction
  //   Bucket 2: Remaining eligible cards linked directly to opposite-direction practiced concepts (no fixed % cap)
  //   Bucket 3: Remaining eligible cards in normal prioritized order
  const oppositePracticedIds = (!ignoreSchedulingLocks && isBilingualCutover && bilingualCatalog?.faById?.size && pool.length > 0)
    ? collectOppositePracticedPromptIds(bilingualCatalog, learningMap, direction, { currentUserId })
    : new Set();

  // Always order candidates by stage ascending and overdue-first; apply 70/30 userStage split only when no user filter is active on smart/daily/random queues.
  // When opposite-direction priority applies, defer truncation until after Bucket 1/2/3 partitioning so eligible linked cards are never dropped prematurely.
  pool = prioritizeReviewPool(pool, learningMap, direction, {
    userStage,
    categoryMap: categoryNameMap,
    limit: oppositePracticedIds.size > 0 ? pool.length : (effectiveLimit > 0 ? effectiveLimit : requestedLimit),
    applyUserStageSplit,
  });

  if (oppositePracticedIds.size > 0) {
    const bucket1Due = [];
    const bucket2Opposite = [];
    const bucket3Normal = [];
    for (const c of pool) {
      const ls = learningMap.get(`${c.id}:${direction}`);
      const stage = ls?.stage || 'DAILY';
      const isPracticed = Boolean(
        ls && (
          ls.lastReviewedDay ||
          stage !== 'DAILY' ||
          (ls.sm2Repetitions || 0) > 0 ||
          (ls.fsrsReps || 0) > 0
        )
      );
      const nextDay = typeof ls?.nextReviewDay === 'string' && ls.nextReviewDay.trim() ? ls.nextReviewDay.trim() : null;
      const isUrgentDue = isPracticed && Boolean(nextDay) && isDue(nextDay, today);
      if (isUrgentDue) {
        bucket1Due.push(c);
      } else if (oppositePracticedIds.has(c.id)) {
        bucket2Opposite.push(c);
      } else {
        bucket3Normal.push(c);
      }
    }
    pool = [...bucket1Due, ...bucket2Opposite, ...bucket3Normal];
  }
  const sessionId = uuidV4();
  const usedDistractorCounts = new Map();

  let effectiveMode = mode;
  let effectiveQuizLevel = mode === 'QUIZ' ? (quizLevel || 'BEGINNER') : null;
  let quizFallback = false;
  let selectedEntries = [];

  if (effectiveLimit > 0 && pool.length > 0) {
    if (mode === 'QUIZ') {
      const activeConcepts = concepts.filter((c) => c && c.active !== false);
      for (const candidate of pool) {
        if (selectedEntries.length >= effectiveLimit) break;
        const q = buildQuizQuestion(candidate, activeConcepts, direction, effectiveQuizLevel, usedDistractorCounts, {
          v5CutoverMode,
          bilingualCatalog,
          promptId: candidate.id,
          currentUserId,
        });
        if (q) {
          selectedEntries.push({ concept: candidate, quizQuestion: q });
        }
      }
      if (selectedEntries.length === 0 && pool.length > 0) {
        // D44: strict 4-option fallback — switch to Flashcard mode rather than showing <4 options
        effectiveMode = 'FLASHCARD';
        effectiveQuizLevel = null;
        quizFallback = true;
        selectedEntries = pool.slice(0, effectiveLimit).map((concept) => ({ concept, quizQuestion: null }));
      }
    } else {
      const selected = mode === 'FLASHCARD' && relatedReview && relatedScores
        ? selectFlashcardsWithRelatedTolerance(pool, effectiveLimit, learningMap, direction, relatedScores, categoryNameMap)
        : pool.slice(0, effectiveLimit);
      const byId = new Map(selected.map((concept) => [concept.id, concept]));
      const ordered = mode === 'FLASHCARD' && relatedReview && relatedScores
        ? orderRelatedReview(
            selected.map((concept) => concept.id),
            relatedScores,
            (id) => {
              const state = learningMap.get(`${id}:${direction}`);
              const practiced = state?.lastReviewedDay || (state?.stage && state.stage !== 'DAILY')
                || state?.sm2Repetitions > 0 || state?.fsrsReps > 0;
              return practiced ? reviewPriority(state.nextReviewDay, today) : 3;
            }
          ).map((id) => byId.get(id))
        : selected;
      selectedEntries = ordered.map((concept) => ({ concept, quizQuestion: null }));
    }
  }

  const countOverallDueCandidates = () => {
    let total = 0;
    for (const c of candidateSource) {
      if (!c || c.active === false) continue;
      if (isBilingualCutover && direction === 'NORMAL' && bilingualCatalog?.translationsByEsId) {
        const links = bilingualCatalog.translationsByEsId.get(c.id) || [];
        const hasAccessibleFa = links.some((tr) => {
          if (!tr || tr.deletedAt) return false;
          const linkOk = tr.scope !== 'personal' || (currentUserId != null && String(tr.ownerUserId) === String(currentUserId));
          if (!linkOk) return false;
          const fa = bilingualCatalog.faById?.get(tr.faId);
          if (!fa || fa.active === false || !fa.fullText) return false;
          return fa.scope !== 'personal' || (currentUserId != null && String(fa.ownerUserId) === String(currentUserId));
        });
        if (!((c.fullText || extractConceptTexts(c).primaryEs) && hasAccessibleFa)) continue;
      } else {
        const { primaryEs, primaryFa } = extractConceptTexts(c);
        if (!primaryEs || !primaryFa) continue;
      }
      if (entitlement && entitlement.isFullAccess === false
        && !isConceptEntitled(c, entitlement, practicedSet, pilotStage, categoryNameMap)) {
        continue;
      }
      const ls = learningMap.get(`${c.id}:${direction}`);
      if (ls?.lastReviewedDay === today) continue;
      const stage = ls?.stage || 'DAILY';
      if (reviewType === 'FSRS' || reviewType === 'SM2') {
        const practiced = Boolean(
          ls && (ls.lastReviewedDay || stage !== 'DAILY' || (ls.sm2Repetitions || 0) > 0 || (ls.fsrsReps || 0) > 0)
        );
        const due = !practiced || (
          (stage !== 'LEARNED' && (!ls.nextReviewDay || isDue(ls.nextReviewDay, today)))
          || (stage === 'LEARNED' && ((ls.sm2Repetitions || 0) > 0 || (ls.fsrsReps || 0) > 0) && isDue(ls.nextReviewDay, today))
        );
        if (due) total++;
      } else if (reviewType === 'DAILY' || reviewType === 'WEEKLY' || reviewType === 'MONTHLY' || reviewType === 'LEARNED') {
        if (stage !== reviewType) continue;
        const due = reviewType === 'LEARNED'
          ? ((!ls?.nextReviewDay && !(ls?.sm2Repetitions > 0) && !(ls?.fsrsReps > 0)) || isDue(ls?.nextReviewDay, today))
          : (!ls?.nextReviewDay || isDue(ls.nextReviewDay, today));
        if (due) total++;
      } else {
        if (stage !== 'LEARNED' && (!ls?.nextReviewDay || isDue(ls.nextReviewDay, today))) total++;
      }
    }
    return total;
  };

  const overallDueCount = (selectedEntries.length === 0 && entitledPoolLength === 0 && filtersActive)
    ? countOverallDueCandidates()
    : entitledPoolLength;

  const stopReason = selectedEntries.length === 0
    ? classifyReviewStopReason({
        entitlement,
        remainingQuota: quotaInfo.remaining,
        entitledPoolLength,
        preEntitlementPoolLength,
        filtersActive,
        overallDueCount,
      })
    : null;

  return {
    id: sessionId,
    startedAt: now(),
    endedAt: null,
    reviewType,
    mode: effectiveMode,
    direction,
    quizLevel: effectiveQuizLevel,
    quizFallback,
    ...(useDeduplicatedReversePool ? { promptLanguage: 'fa', deduplicatedReverseQueue: true } : {}),
    stopReason,
    overallDueCount,
    entitlementTier: entitlement ? (entitlement.isFullAccess === false ? 'BASIC' : 'FULL') : null,
    quotaDay: entitlement?.quotaDay || today,
    quotaRemainingAtStart: Number.isFinite(quotaInfo.remaining) ? quotaInfo.remaining : null,
    usedDistractorCounts,
    status: 'ACTIVE',
    currentPosition: 0,
    totalItems: selectedEntries.length,
    version: 0,
    items: selectedEntries.map(({ concept, quizQuestion }, idx) => ({
      id: uuidV4(),
      sessionId,
      position: idx,
      conceptId: concept.id,
      concept,
      quizQuestion,
      direction,
      state: 'PENDING',
    })),
    answerRecords: {},
    results: [],
  };
}

/**
 * Computes the normalized 0..100 session progress percentage matching Android StudySessionHeader.
 */
export function resolveStudyProgressPercent(currentIndex, totalItems) {
  const safeTotal = Math.max(1, Number(totalItems) || 1);
  const safeIndex = Math.max(0, Math.min(safeTotal - 1, Number(currentIndex) || 0));
  return Math.round(((safeIndex + 1) / safeTotal) * 100);
}

/**
 * Resolves the numbered navigation strip item statuses for any review session (Flashcard or Quiz).
 */
export function resolveStudyNavItems(session) {
  const items = Array.isArray(session?.items) ? session.items : [];
  const total = items.length || Number(session?.totalItems) || 0;
  const currentIdx = Number(session?.currentPosition) || 0;
  const records = session?.answerRecords || {};
  const list = [];
  for (let i = 0; i < total; i++) {
    const rec = records[i];
    let status = 'pending';
    if (rec != null && typeof rec.isCorrect === 'boolean') {
      status = rec.isCorrect ? 'correct' : 'wrong';
    }
    list.push({
      index: i,
      number: i + 1,
      status,
      isCurrent: i === currentIdx,
    });
  }
  return list;
}

/**
 * Picks the next unanswered item index after `fromIndex` (wrapping once if needed), or `totalItems` when all are answered.
 */
export function resolveNextStudyPosition(session, fromIndex = session?.currentPosition ?? 0) {
  const items = Array.isArray(session?.items) ? session.items : [];
  const total = items.length;
  if (total === 0) return 0;
  const records = session?.answerRecords || {};
  const isDoneAt = (i) => items[i]?.state === 'ANSWERED' || Boolean(records[i]);

  for (let i = fromIndex + 1; i < total; i++) {
    if (!isDoneAt(i)) return i;
  }
  for (let i = 0; i < fromIndex; i++) {
    if (!isDoneAt(i)) return i;
  }
  return total;
}



