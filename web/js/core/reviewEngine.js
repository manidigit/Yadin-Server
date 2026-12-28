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
import {
  ACHIEVEMENT_CATALOG,
  AchievementTierEvaluator,
  DifficultyCalculator,
  FsrsAlgorithm,
  FsrsCardState,
  FsrsRating,
  LearningTransition,
  QuizDistractorScorer,
  Sm2Algorithm,
  Sm2Quality,
} from '../domain/algorithms.js';
import { buildBilingualQuizQuestion, buildReverseFaPromptPool, collectOppositePracticedPromptIds } from '../domain/bilingualReview.js';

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

import {
  RELATED_STAGE_TOLERANCE,
  REVIEW_SELECTION_CONFIG,
  effectiveStageForSelection,
  hasActiveUserFilters,
  isPracticed,
  matchesReviewPilot,
  oppositeReviewTier,
  overdueSortKey,
  prioritizeReviewPool,
  resolveUserStage,
  reviewPilotStage,
  selectFlashcardsWithRelatedTolerance,
  selectWithPrioritySplit,
  sortStageOverdue,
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
  getPromptAndAnswer,
  getTieredAchievementGroups,
  matchesReviewPilot,
  mergeSettings,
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
    if (!ignoreSchedulingLocks && ls?.lastReviewedDay === today) return false;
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
        const dueForAlgo = ignoreSchedulingLocks || (
          (stage !== 'LEARNED' && (!ls.nextReviewDay || isDue(ls.nextReviewDay, today))) ||
          (stage === 'LEARNED' && ((ls.sm2Repetitions || 0) > 0 || (ls.fsrsReps || 0) > 0) && isDue(ls.nextReviewDay, today))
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
      } else if (reviewType === 'LEARNED') {
        const eligible = (!ls?.nextReviewDay && !(ls?.sm2Repetitions > 0) && !(ls?.fsrsReps > 0)) || isDue(ls?.nextReviewDay, today);
        if (eligible) dueMatches.push(c);
      } else {
        const eligible = !ls?.nextReviewDay || isDue(ls.nextReviewDay, today);
        if (eligible) dueMatches.push(c);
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
      return !ls?.nextReviewDay || isDue(ls.nextReviewDay, today);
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
      const isUrgentDue = isPracticed && (!ls.nextReviewDay || isDue(ls.nextReviewDay, today));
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



/**
 * Returns live interval previews for Flashcard rating buttons (FSRS or SM-2).
 */
export function getCardIntervalPreviews(learningState, algorithm, desiredRetention = 0.90) {
  const today = todayDayString();
  const stage = learningState?.stage || 'DAILY';
  const lastDay = learningState?.lastReviewedDay || null;

  if (algorithm === 'SM2') {
    const sm2State = Sm2Algorithm.resolveEffectiveState(
      {
        repetitions: learningState?.sm2Repetitions || 0,
        easinessFactor: learningState?.sm2EasinessFactor || Sm2Algorithm.DEFAULT_EASINESS_FACTOR,
        intervalDays: learningState?.sm2IntervalDays || 0,
      },
      stage,
      lastDay,
      learningState?.fsrsStability || 0
    );
    return Sm2Algorithm.previewIntervals(sm2State, today);
  }

  if (algorithm === 'FSRS') {
    const fsrsState = FsrsAlgorithm.resolveEffectiveState(
      {
        stability: learningState?.fsrsStability || 0,
        difficulty: learningState?.fsrsDifficulty || FsrsAlgorithm.DEFAULT_INITIAL_DIFFICULTY,
        reps: learningState?.fsrsReps || 0,
        lapses: learningState?.fsrsLapses || 0,
        state: learningState?.fsrsState ?? FsrsCardState.NEW,
      },
      stage,
      lastDay,
      learningState?.sm2IntervalDays || 0,
      learningState?.sm2Repetitions || 0
    );
    return FsrsAlgorithm.previewIntervals(fsrsState, lastDay, today, desiredRetention);
  }

  return null;
}

/**
 * Evaluates an answer, computes updated learning_state + difficulty_state + review_history,
 * persists to IndexedDB, and enqueues idempotent /api/v1/sync/push operations.
 */
export async function recordReviewAnswer({
  db,
  userId,
  session,
  sessionItem,
  concept,
  rating, // 'AGAIN' | 'HARD' | 'GOOD' | 'EASY'
  existingLearning,
  existingDifficulty,
  settings,
  quizMeta = null, // { options, selectedIndex, correctIndex }
  quotaDay = null,
  entitlementTier = null,
  skipAdvancePosition = false,
  deferSessionCompletion = false,
}) {
  const today = todayDayString();
  const ts = now();
  const resolvedQuotaDay = quotaDay || sessionItem?.displayedQuotaDay || session?.quotaDay || today;
  const resolvedEntitlementTier = entitlementTier || sessionItem?.displayedEntitlementTier || session?.entitlementTier || null;
  const algo = resolveEffectiveAlgorithm(session, settings);
  const desiredRetention = Number(settings?.desiredRetention ?? 0.90);
  const diffThreshold = Number(settings?.difficultyThreshold ?? 2);

  const stageBefore = existingLearning?.stage || 'DAILY';
  const isCorrect = rating !== 'AGAIN';

  let nextStage = stageBefore;
  let nextReviewDay = existingLearning?.nextReviewDay || null;
  let sm2Reps = existingLearning?.sm2Repetitions || 0;
  let sm2Ef = existingLearning?.sm2EasinessFactor || Sm2Algorithm.DEFAULT_EASINESS_FACTOR;
  let sm2Interval = existingLearning?.sm2IntervalDays || 0;
  let fsrsStability = existingLearning?.fsrsStability || 0;
  let fsrsDifficulty = existingLearning?.fsrsDifficulty || FsrsAlgorithm.DEFAULT_INITIAL_DIFFICULTY;
  let fsrsReps = existingLearning?.fsrsReps || 0;
  let fsrsLapses = existingLearning?.fsrsLapses || 0;
  let fsrsState = existingLearning?.fsrsState ?? FsrsCardState.NEW;

  if (algo === 'YADIN' || algo === 'LEITNER') {
    const tr = LearningTransition.calculateNextStage(stageBefore, isCorrect, today);
    nextStage = tr.newStage;
    nextReviewDay = tr.nextReviewDay;
  } else if (algo === 'SM2') {
    const eff = Sm2Algorithm.resolveEffectiveState(
      { repetitions: sm2Reps, easinessFactor: sm2Ef, intervalDays: sm2Interval },
      stageBefore,
      existingLearning?.lastReviewedDay || null,
      fsrsStability
    );
    const res = Sm2Algorithm.calculateNextReview(eff, Sm2Quality[rating] || Sm2Quality.GOOD, today);
    sm2Reps = res.nextState.repetitions;
    sm2Ef = res.nextState.easinessFactor;
    sm2Interval = res.nextState.intervalDays;
    nextStage = res.mappedStage;
    nextReviewDay = res.nextReviewDay;
  } else {
    const eff = FsrsAlgorithm.resolveEffectiveState(
      { stability: fsrsStability, difficulty: fsrsDifficulty, reps: fsrsReps, lapses: fsrsLapses, state: fsrsState },
      stageBefore,
      existingLearning?.lastReviewedDay || null,
      sm2Interval,
      sm2Reps
    );
    const res = FsrsAlgorithm.calculateNextReview(
      eff,
      FsrsRating[rating] || FsrsRating.GOOD,
      existingLearning?.lastReviewedDay || null,
      today,
      desiredRetention
    );
    fsrsStability = res.nextState.stability;
    fsrsDifficulty = res.nextState.difficulty;
    fsrsReps = res.nextState.reps;
    fsrsLapses = res.nextState.lapses;
    fsrsState = res.nextState.state;
    nextStage = res.mappedStage;
    nextReviewDay = res.nextReviewDay;
  }

  const lsPublicId = existingLearning?.id || uuidV4();
  const lsBaseVersion = existingLearning?.version ?? 0;
  const updatedLearning = {
    id: lsPublicId,
    conceptId: concept.id,
    direction: session.direction,
    stage: nextStage,
    nextReviewDay,
    lastReviewedDay: today,
    sm2Repetitions: sm2Reps,
    sm2EasinessFactor: sm2Ef,
    sm2IntervalDays: sm2Interval,
    fsrsStability,
    fsrsDifficulty,
    fsrsReps,
    fsrsLapses,
    fsrsState,
    version: lsBaseVersion,
    clientCreatedAt: existingLearning?.clientCreatedAt || ts,
    clientUpdatedAt: ts,
  };

  // Difficulty update (mirroring Android DifficultyCalculator)
  const curDiff = existingDifficulty?.currentDifficulty || concept.defaultDifficulty || 'EASY';
  const curCC = existingDifficulty?.consecutiveCorrect || 0;
  const curCW = existingDifficulty?.consecutiveWrong || 0;
  const curReached = Boolean(existingDifficulty?.hasReachedVeryHard);

  const diffResult = (rating === 'HARD' && (algo === 'SM2' || algo === 'FSRS'))
    ? DifficultyCalculator.updateDifficultyForHardRating(curDiff, curCC, curCW, curReached, diffThreshold)
    : DifficultyCalculator.updateDifficulty(curDiff, curCC, curCW, curReached, isCorrect, diffThreshold);

  const dsPublicId = existingDifficulty?.id || uuidV4();
  const dsBaseVersion = existingDifficulty?.version ?? 0;
  const updatedDifficulty = {
    id: dsPublicId,
    conceptId: concept.id,
    direction: session.direction,
    currentDifficulty: diffResult.newDifficulty,
    consecutiveCorrect: diffResult.consecutiveCorrect,
    consecutiveWrong: diffResult.consecutiveWrong,
    hasReachedVeryHard: diffResult.hasReachedVeryHard,
    version: dsBaseVersion,
    clientUpdatedAt: ts,
  };

  // Update session & session item
  sessionItem.state = 'ANSWERED';
  const allItemsAnswered = Array.isArray(session.items) && session.items.length > 0
    ? session.items.every((it) => it && it.state === 'ANSWERED')
    : null;
  if (!skipAdvancePosition) {
    session.currentPosition = Math.min(session.totalItems, session.currentPosition + 1);
  }
  const isFinished = allItemsAnswered !== null
    ? (allItemsAnswered && !deferSessionCompletion)
    : session.currentPosition >= session.totalItems;
  if (isFinished) {
    session.status = 'COMPLETED';
    session.endedAt = ts;
  }
  const sessionBaseVersion = session.version ?? 0;

  const sessionRecord = {
    id: session.id,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    reviewType: session.reviewType,
    mode: session.mode,
    direction: session.direction,
    quizLevel: session.quizLevel,
    status: session.status,
    currentPosition: session.currentPosition,
    totalItems: session.totalItems,
    version: sessionBaseVersion,
  };

  const sessionItemRecord = {
    id: sessionItem.id,
    sessionId: session.id,
    conceptId: concept.id,
    position: sessionItem.position,
    direction: session.direction,
    state: 'ANSWERED',
    version: sessionItem.version ?? 0,
  };

  const historyId = uuidV4();
  const reviewAttemptId = uuidV4();
  const historyRecord = {
    id: historyId,
    sessionId: session.id,
    reviewAttemptId,
    conceptId: concept.id,
    direction: session.direction,
    reviewedAt: ts,
    reviewedDay: today,
    ...(resolvedQuotaDay ? { quotaDay: resolvedQuotaDay } : {}),
    ...(resolvedEntitlementTier ? { entitlementTier: resolvedEntitlementTier } : {}),
    isCorrect,
    reviewType: session.reviewType,
    mode: session.mode,
    attemptMode: session.mode,
    stageBefore,
    quizLevel: session.quizLevel,
    options: quizMeta?.options || null,
    selectedIndex: quizMeta?.selectedIndex ?? null,
    correctIndex: quizMeta?.correctIndex ?? null,
  };

  const cutoverMode = resolveReviewCutoverMode(settings);
  const keepLegacyDualWrite = settings?.v5LegacyDualWrite !== false;
  let userCardState = null;
  if (cutoverMode !== 'legacy') {
    userCardState = {
      id: lsPublicId,
      conceptId: concept.id,
      direction: session.direction,
      targetLanguage: session.direction === 'REVERSE' ? 'es' : 'fa',
      stage: nextStage,
      nextReviewDay,
      lastReviewedDay: today,
      sm2Repetitions: sm2Reps,
      sm2EasinessFactor: sm2Ef,
      sm2IntervalDays: sm2Interval,
      fsrsStability,
      fsrsDifficulty,
      fsrsReps,
      fsrsLapses,
      fsrsState,
      difficulty: diffResult.newDifficulty,
      difficultyConsecutiveCorrect: diffResult.consecutiveCorrect,
      difficultyConsecutiveWrong: diffResult.consecutiveWrong,
      hasReachedVeryHard: diffResult.hasReachedVeryHard,
      lastAttemptAt: ts,
      rev: (lsBaseVersion || 0) + 1,
      clientUpdatedAt: ts,
    };
  }

  // Persist locally to IndexedDB (legacy tables stay dual-written throughout monitoring window for instant rollback)
  if (keepLegacyDualWrite) {
    await db.putUserRecord('learningStates', userId, `${concept.id}:${session.direction}`, updatedLearning);
    await db.putUserRecord('difficultyStates', userId, `${concept.id}:${session.direction}`, updatedDifficulty);
  }
  if (userCardState) {
    await db.putUserRecord('userCardStates', userId, `${concept.id}:${session.direction}`, userCardState);
  }
  await db.putUserRecord('reviewSessions', userId, session.id, sessionRecord);
  if (isFinished) {
    if (typeof db.deleteReviewSessionItemsForSession === 'function') {
      await db.deleteReviewSessionItemsForSession(userId, session.id);
    }
  } else {
    await db.putUserRecord('reviewSessionItems', userId, sessionItem.id, sessionItemRecord);
  }
  await db.putUserRecord('reviewHistory', userId, reviewAttemptId, historyRecord);

  // Queue idempotent sync operations (session must precede history; temporary queue items are not synced)
  await db.enqueueSyncOp(userId, {
    operationId: uuidV4(),
    entityType: 'review_session',
    entityId: session.id,
    operation: 'upsert',
    baseVersion: sessionBaseVersion,
    payload: sessionRecord,
  });
  if (keepLegacyDualWrite) {
    await db.enqueueSyncOp(userId, {
      operationId: uuidV4(),
      entityType: 'learning_state',
      entityId: lsPublicId,
      operation: 'upsert',
      baseVersion: lsBaseVersion,
      payload: updatedLearning,
    });
    await db.enqueueSyncOp(userId, {
      operationId: uuidV4(),
      entityType: 'difficulty_state',
      entityId: dsPublicId,
      operation: 'upsert',
      baseVersion: dsBaseVersion,
      payload: updatedDifficulty,
    });
  }
  if (userCardState && settings?.v5EnqueueUserCardStateSync === true) {
    await db.enqueueSyncOp(userId, {
      operationId: uuidV4(),
      entityType: 'user_card_state',
      entityId: userCardState.id,
      operation: 'upsert',
      baseVersion: lsBaseVersion,
      payload: userCardState,
    });
  }
  await db.enqueueSyncOp(userId, {
    operationId: uuidV4(),
    entityType: 'review_history',
    entityId: historyId,
    operation: 'append',
    payload: historyRecord,
  });

  return { updatedLearning, updatedDifficulty, historyRecord, isFinished, isCorrect, ...(userCardState ? { userCardState } : {}) };
}



