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
  calculateBestStreakDays,
  calculateStreakDays,
  countDistinctActiveDays,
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
  selectWithPrioritySplit,
  shuffleInPlace,
};

function formatLocalDayOffset(offsetDays) {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function computeDashboardStats({
  concepts,
  categories = [],
  learningMap,
  difficultyMap,
  historyRows,
  settings,
  focusMap = null,
  bilingualCatalog = null,
  currentUserId = null,
  v5CutoverMode = null,
  serverCutover = null,
}) {
  const today = todayDayString();
  const {
    pool: statsConcepts,
    activeDir,
    catalogPreparing = false,
    isReverseFaPool = false,
  } = resolveActivePromptPool({
    concepts,
    direction: settings?.defaultDirection || settings?.appLanguageDirection || 'NORMAL',
    settings,
    v5CutoverMode,
    serverCutover,
    bilingualCatalog,
    currentUserId,
  });
  const dueCounts = { NORMAL: 0, REVERSE: 0 };
  const stageCounts = {
    NORMAL: { DAILY: 0, WEEKLY: 0, MONTHLY: 0, LEARNED: 0 },
    REVERSE: { DAILY: 0, WEEKLY: 0, MONTHLY: 0, LEARNED: 0 },
  };
  const stageDueCounts = {
    NORMAL: { DAILY: 0, WEEKLY: 0, MONTHLY: 0, LEARNED: 0 },
    REVERSE: { DAILY: 0, WEEKLY: 0, MONTHLY: 0, LEARNED: 0 },
  };
  const practiceCounts = {
    NORMAL: { ALL: 0, PRACTICED: 0, UNPRACTICED: 0, PRACTICED_DUE: 0 },
    REVERSE: { ALL: 0, PRACTICED: 0, UNPRACTICED: 0, PRACTICED_DUE: 0 },
  };
  const difficultyCounts = { EASY: 0, MEDIUM: 0, HARD: 0, VERY_HARD: 0 };

  const practicedConcepts = new Set();
  const learnedGlobalConcepts = new Set();
  const masteredHardConcepts = new Set();
  let learnedNormalCount = 0;
  let focusedCount = 0;
  let activeConceptsCount = 0;
  let overdueForecastCount = 0;

  // Direction-scoped fallback counts (only for activeDir when historyRows has not synced yet)
  const dirLearningDayFallbackCounts = new Map();
  // Account-wide fallback counts across BOTH NORMAL & REVERSE so streak & daily activity stay invariant across direction switches
  const accountLearningDayFallbackCounts = new Map();
  const inactiveConceptIds = new Set();
  for (const c of concepts || []) {
    if (c && c.active === false && c.id) {
      inactiveConceptIds.add(c.id);
    }
  }
  for (const ls of learningMap?.values?.() || []) {
    if (!ls || !ls.lastReviewedDay) continue;
    if (ls.conceptId && inactiveConceptIds.has(ls.conceptId)) continue;
    const lsStage = ls.stage || 'DAILY';
    const lsPracticed = Boolean(
      ls.lastReviewedDay ||
      lsStage !== 'DAILY' ||
      (ls.sm2Repetitions || 0) > 0 ||
      (ls.fsrsReps || 0) > 0
    );
    if (!lsPracticed) continue;
    const prev = accountLearningDayFallbackCounts.get(ls.lastReviewedDay) || { total: 0, correct: 0 };
    prev.total++;
    if (lsStage !== 'DAILY' || (ls.sm2Repetitions || 0) > 0 || (ls.fsrsReps || 0) > 0) {
      prev.correct++;
    }
    accountLearningDayFallbackCounts.set(ls.lastReviewedDay, prev);
  }

  // Upcoming 7-day forecast map (today+1 .. today+7) scoped to activeDir
  const forecastMap = new Map();
  for (let i = 1; i <= 7; i++) {
    const fDay = formatLocalDayOffset(i);
    forecastMap.set(fDay, { day: fDay, dueCount: 0 });
  }

  // Per-category mastery counters scoped to activeDir
  const catStatsMap = new Map();
  for (const cat of categories || []) {
    if (cat && cat.id) {
      catStatsMap.set(cat.id, { id: cat.id, name: cat.name || 'بدون دسته', total: 0, practiced: 0, learned: 0 });
    }
  }

  for (const concept of statsConcepts) {
    if (concept.active === false) continue;
    activeConceptsCount++;
    if (focusMap && focusMap.has(concept.id)) focusedCount++;

    const catIds = Array.isArray(concept.categoryIds) && concept.categoryIds.length > 0
      ? concept.categoryIds
      : (concept.categoryId ? [concept.categoryId] : []);

    let isConceptPracticedActive = false;
    let isConceptLearnedActive = false;

    for (const dir of ['NORMAL', 'REVERSE']) {
      practiceCounts[dir].ALL++;
      const ls = learningMap.get(`${concept.id}:${dir}`);
      const stage = ls?.stage || 'DAILY';
      stageCounts[dir][stage] = (stageCounts[dir][stage] || 0) + 1;

      const isPracticed = Boolean(
        ls && (
          ls.lastReviewedDay ||
          stage !== 'DAILY' ||
          (ls.sm2Repetitions || 0) > 0 ||
          (ls.fsrsReps || 0) > 0
        )
      );

      if (isPracticed) {
        if (dir === activeDir) {
          practicedConcepts.add(concept.id);
          isConceptPracticedActive = true;
        }
        practiceCounts[dir].PRACTICED++;
        if (stage === 'LEARNED') {
          if (dir === activeDir) {
            learnedGlobalConcepts.add(concept.id);
            isConceptLearnedActive = true;
          }
          if (dir === 'NORMAL') learnedNormalCount++;
        }
        const reviewedToday = ls.lastReviewedDay === today;
        const cardIsDue = !reviewedToday && (
          (stage !== 'LEARNED' && (!ls.nextReviewDay || isDue(ls.nextReviewDay, today))) ||
          (stage === 'LEARNED' && ((ls.sm2Repetitions || 0) > 0 || (ls.fsrsReps || 0) > 0) && isDue(ls.nextReviewDay, today))
        );
        const stageBoxAvailable = !reviewedToday && (
          stage === 'LEARNED'
            ? ((!ls.nextReviewDay && !(ls.sm2Repetitions > 0) && !(ls.fsrsReps > 0)) || isDue(ls.nextReviewDay, today))
            : (!ls.nextReviewDay || isDue(ls.nextReviewDay, today))
        );
        const isScheduledEligible = stage !== 'LEARNED' || (ls.sm2Repetitions || 0) > 0 || (ls.fsrsReps || 0) > 0;
        if (cardIsDue) {
          dueCounts[dir]++;
          practiceCounts[dir].PRACTICED_DUE++;
          if (dir === activeDir && isScheduledEligible) {
            overdueForecastCount++;
          }
        } else if (dir === activeDir && isScheduledEligible && ls.nextReviewDay && forecastMap.has(ls.nextReviewDay)) {
          forecastMap.get(ls.nextReviewDay).dueCount++;
        }
        if (stageBoxAvailable) {
          stageDueCounts[dir][stage] = (stageDueCounts[dir][stage] || 0) + 1;
        }
        if (dir === activeDir && ls.lastReviewedDay) {
          const prev = dirLearningDayFallbackCounts.get(ls.lastReviewedDay) || { total: 0, correct: 0 };
          prev.total++;
          if (stage !== 'DAILY' || (ls.sm2Repetitions || 0) > 0 || (ls.fsrsReps || 0) > 0) {
            prev.correct++;
          }
          dirLearningDayFallbackCounts.set(ls.lastReviewedDay, prev);
        }
      } else {
        practiceCounts[dir].UNPRACTICED++;
        stageDueCounts[dir][stage] = (stageDueCounts[dir][stage] || 0) + 1;
      }

      const dsDir = difficultyMap.get(`${concept.id}:${dir}`);
      const diffDir = dsDir?.currentDifficulty || concept.defaultDifficulty || 'EASY';
      if (dir === activeDir) {
        difficultyCounts[diffDir] = (difficultyCounts[diffDir] || 0) + 1;
        if (dsDir?.hasReachedVeryHard && (diffDir === 'EASY' || diffDir === 'MEDIUM')) {
          masteredHardConcepts.add(concept.id);
        }
      }
    }

    for (const cid of catIds) {
      const cEntry = catStatsMap.get(cid);
      if (cEntry) {
        cEntry.total++;
        if (isConceptPracticedActive) cEntry.practiced++;
        if (isConceptLearnedActive) cEntry.learned++;
      }
    }
  }
  const masteredHardCount = masteredHardConcepts.size;

  // Deduplicate historyRows by reviewAttemptId/id so offline retries never double-count
  const dedupHistory = [];
  const seenAttemptKeys = new Set();
  for (const h of historyRows || []) {
    if (!h) continue;
    const dedupKey = h.reviewAttemptId || h.id;
    if (dedupKey) {
      const keyStr = String(dedupKey);
      if (seenAttemptKeys.has(keyStr)) continue;
      seenAttemptKeys.add(keyStr);
    }
    dedupHistory.push(h);
  }

  // Last 30 days map (ACCOUNT-WIDE across all learning directions)
  const last30Map = new Map();
  for (let i = 29; i >= 0; i--) {
    const dayStr = formatLocalDayOffset(-i);
    last30Map.set(dayStr, { day: dayStr, total: 0, correct: 0 });
  }
  const day7Cutoff = formatLocalDayOffset(-6);
  const day30Cutoff = formatLocalDayOffset(-29);

  // Account-wide counters
  let accountTodayReviews = 0;
  let accountTodayCorrect = 0;
  let accountWeekReviews = 0;
  let accountWeekCorrect = 0;
  let accountMonthReviews = 0;
  let accountMonthCorrect = 0;
  let accountTotalReviews = 0;
  let accountTotalCorrect = 0;
  const accountActiveDaysSet = new Set();

  // Active-direction counters
  let dirTodayReviews = 0;
  let dirTodayCorrect = 0;
  let dirWeekReviews = 0;
  let dirWeekCorrect = 0;
  let dirMonthReviews = 0;
  let dirMonthCorrect = 0;
  let dirTotalReviews = 0;
  let dirTotalCorrect = 0;
  let dirMatureReviews = 0;
  let dirMatureCorrect = 0;
  let dirYoungReviews = 0;
  let dirYoungCorrect = 0;

  const hourBuckets = [
    { id: 'MORNING', label: 'صبح (۵ تا ۱۱)', range: [5, 11], count: 0, correct: 0 },
    { id: 'AFTERNOON', label: 'ظهر و عصر (۱۲ تا ۱۶)', range: [12, 16], count: 0, correct: 0 },
    { id: 'EVENING', label: 'عصر و شب (۱۷ تا ۲۱)', range: [17, 21], count: 0, correct: 0 },
    { id: 'NIGHT', label: 'شبانگاه (۲۲ تا ۴)', range: [22, 4], count: 0, correct: 0 },
  ];

  for (const h of dedupHistory) {
    const hDir = String(h.direction || 'NORMAL').toUpperCase() === 'REVERSE' ? 'REVERSE' : 'NORMAL';
    const isActiveDirRow = hDir === activeDir;
    const isCorr = Boolean(h.isCorrect);

    // Account-wide accumulation
    accountTotalReviews++;
    if (isCorr) accountTotalCorrect++;

    if (h.reviewedAt) {
      const d = new Date(Number(h.reviewedAt));
      if (!Number.isNaN(d.getTime())) {
        const hr = d.getHours();
        const bIdx = hr >= 5 && hr <= 11 ? 0 : hr >= 12 && hr <= 16 ? 1 : hr >= 17 && hr <= 21 ? 2 : 3;
        hourBuckets[bIdx].count++;
        if (isCorr) hourBuckets[bIdx].correct++;
      }
    }

    if (h.reviewedDay) {
      accountActiveDaysSet.add(h.reviewedDay);
      if (h.reviewedDay === today) {
        accountTodayReviews++;
        if (isCorr) accountTodayCorrect++;
      }
      if (h.reviewedDay >= day7Cutoff && h.reviewedDay <= today) {
        accountWeekReviews++;
        if (isCorr) accountWeekCorrect++;
      }
      if (h.reviewedDay >= day30Cutoff && h.reviewedDay <= today) {
        accountMonthReviews++;
        if (isCorr) accountMonthCorrect++;
      }
      if (last30Map.has(h.reviewedDay)) {
        const entry = last30Map.get(h.reviewedDay);
        entry.total++;
        if (isCorr) entry.correct++;
      }
    }

    // Active-direction accumulation
    if (isActiveDirRow) {
      dirTotalReviews++;
      if (isCorr) dirTotalCorrect++;

      const stBefore = h.stageBefore || 'DAILY';
      if (stBefore === 'MONTHLY' || stBefore === 'LEARNED') {
        dirMatureReviews++;
        if (isCorr) dirMatureCorrect++;
      } else {
        dirYoungReviews++;
        if (isCorr) dirYoungCorrect++;
      }

      if (h.reviewedDay) {
        if (h.reviewedDay === today) {
          dirTodayReviews++;
          if (isCorr) dirTodayCorrect++;
        }
        if (h.reviewedDay >= day7Cutoff && h.reviewedDay <= today) {
          dirWeekReviews++;
          if (isCorr) dirWeekCorrect++;
        }
        if (h.reviewedDay >= day30Cutoff && h.reviewedDay <= today) {
          dirMonthReviews++;
          if (isCorr) dirMonthCorrect++;
        }
      }
    }
  }

  // Merge account-wide fallback days from learningStates so streak & chart remain consistent if historyRows hasn't synced yet
  const accountTotalHistoryBeforeFallback = accountTotalReviews;
  for (const [dayStr, fb] of accountLearningDayFallbackCounts.entries()) {
    accountActiveDaysSet.add(dayStr);
    if (last30Map.has(dayStr)) {
      const entry = last30Map.get(dayStr);
      if (entry.total === 0 && fb.total > 0) {
        entry.total = fb.total;
        entry.correct = fb.correct;
        if (dayStr === today && accountTodayReviews === 0) {
          accountTodayReviews = fb.total;
          accountTodayCorrect = fb.correct;
        }
        if (dayStr >= day7Cutoff && dayStr <= today && accountWeekReviews === 0) {
          accountWeekReviews += fb.total;
          accountWeekCorrect += fb.correct;
        }
        if (dayStr >= day30Cutoff && dayStr <= today && accountMonthReviews === 0) {
          accountMonthReviews += fb.total;
          accountMonthCorrect += fb.correct;
        }
      }
    }
    if (accountTotalHistoryBeforeFallback === 0) {
      accountTotalReviews += fb.total;
      accountTotalCorrect += fb.correct;
    }
  }

  // Active-direction fallback when that direction has zero historyRows (strictly isolated to activeDir)
  const dirHasRealHistory = dirTotalReviews > 0;
  if (!dirHasRealHistory && dirLearningDayFallbackCounts.size > 0) {
    for (const [dayStr, fb] of dirLearningDayFallbackCounts.entries()) {
      dirTotalReviews += fb.total;
      dirTotalCorrect += fb.correct;
      if (dayStr === today) {
        dirTodayReviews += fb.total;
        dirTodayCorrect += fb.correct;
      }
      if (dayStr >= day7Cutoff && dayStr <= today) {
        dirWeekReviews += fb.total;
        dirWeekCorrect += fb.correct;
      }
      if (dayStr >= day30Cutoff && dayStr <= today) {
        dirMonthReviews += fb.total;
        dirMonthCorrect += fb.correct;
      }
    }
  }

  const accountDayList = Array.from(accountActiveDaysSet);
  const streakDays = calculateStreakDays(accountDayList, today);
  const bestStreakDays = calculateBestStreakDays(accountDayList, today);
  const activeDaysCount = countDistinctActiveDays(accountDayList, today);
  const pct = (c, t) => (t > 0 ? Math.round((c / t) * 100) : 0);

  const accountAccuracy = pct(accountTotalCorrect, accountTotalReviews);
  const accountTodayAccuracy = pct(accountTodayCorrect, accountTodayReviews);
  const dailyGoal = Math.max(1, Number(settings?.dailyGoal || 20));
  const dailyGoalPct = Math.min(100, Math.round((accountTodayReviews / dailyGoal) * 100));

  const dirAccuracy = pct(dirTotalCorrect, dirTotalReviews);
  const dirTodayAccuracy = pct(dirTodayCorrect, dirTodayReviews);
  const dirWeekAccuracy = pct(dirWeekCorrect, dirWeekReviews);
  const dirMonthAccuracy = pct(dirMonthCorrect, dirMonthReviews);

  const last30Days = Array.from(last30Map.values());
  const last7Days = last30Days.slice(-7);

  let peakHourCount = 0;
  for (const b of hourBuckets) {
    if (b.count > peakHourCount) peakHourCount = b.count;
  }
  const studyHourBuckets = hourBuckets.map((b) => ({
    ...b,
    accuracy: pct(b.correct, b.count),
    isPeak: peakHourCount > 0 && b.count === peakHourCount,
  }));

  const categoryMastery = Array.from(catStatsMap.values())
    .filter((c) => c.total > 0)
    .map((c) => ({
      ...c,
      progressPct: Math.round((c.practiced / c.total) * 100),
      learnedPct: Math.round((c.learned / c.total) * 100),
    }))
    .sort((a, b) => b.total - a.total || b.learned - a.learned);

  const learnedActive = stageCounts[activeDir].LEARNED || 0;
  const monthlyActive = stageCounts[activeDir].MONTHLY || 0;
  const weeklyActive = stageCounts[activeDir].WEEKLY || 0;
  const practicedActive = practiceCounts[activeDir].PRACTICED || 0;
  const masteryPct = activeConceptsCount > 0 ? Math.round((learnedActive / activeConceptsCount) * 100) : 0;
  const dailyPracticedActive = Math.max(0, practicedActive - learnedActive - monthlyActive - weeklyActive);
  const retentionScore = activeConceptsCount > 0
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            (learnedActive * 100 + monthlyActive * 80 + weeklyActive * 60 + dailyPracticedActive * 35) /
              activeConceptsCount
          )
        )
      )
    : 0;

  const hasDirectionHistory = dirHasRealHistory || dirTotalReviews > 0;
  const isCatalogEmpty = !catalogPreparing && activeConceptsCount === 0;

  const forecastDays = Array.from(forecastMap.values());
  const dueTomorrow = overdueForecastCount + (forecastDays[0]?.dueCount || 0);
  const dueNext3 = overdueForecastCount + forecastDays.slice(0, 3).reduce((acc, f) => acc + (f.dueCount || 0), 0);
  const dueNext7 = overdueForecastCount + forecastDays.slice(0, 7).reduce((acc, f) => acc + (f.dueCount || 0), 0);

  return {
    activeDir,
    isReverseFaPool,
    catalogPreparing,
    isCatalogEmpty,
    totalConcepts: activeConceptsCount,
    focusedCount,
    dueCounts,
    stageCounts,
    stageDueCounts,
    practiceCounts,
    difficultyCounts,
    practicedCount: practicedActive,
    practicedActiveCount: practicedActive,
    learnedNormalCount,
    learnedActiveCount: learnedActive,
    learnedTotalCount: learnedActive,
    masteryPct,
    masteredHardCount,
    // Account-wide summary (invariant when switching NORMAL <-> REVERSE)
    account: {
      streakDays,
      bestStreakDays,
      activeDaysCount,
      todayReviews: accountTodayReviews,
      todayCorrect: accountTodayCorrect,
      todayAccuracy: accountTodayAccuracy,
      totalReviews: accountTotalReviews,
      totalCorrect: accountTotalCorrect,
      accuracy: accountAccuracy,
      dailyGoal,
      dailyGoalPct,
      last7Days,
      last30Days,
      studyHourBuckets,
    },
    streakDays,
    bestStreakDays,
    activeDaysCount,
    todayReviews: accountTodayReviews,
    todayCorrect: accountTodayCorrect,
    todayAccuracy: accountTodayAccuracy,
    dailyGoal,
    dailyGoalPct,
    accountTotalReviews,
    accountTotalCorrect,
    accountAccuracy,
    last7Days,
    last30Days,
    studyHourBuckets,
    // Direction-scoped training stats (strictly activeDir)
    directionReviews: dirTotalReviews,
    directionCorrect: dirTotalCorrect,
    directionAccuracy: dirAccuracy,
    hasDirectionHistory,
    totalReviews: dirTotalReviews,
    totalCorrect: dirTotalCorrect,
    accuracy: dirAccuracy,
    accuracyBreakdown: {
      today: { total: dirTodayReviews, correct: dirTodayCorrect, accuracy: dirTodayAccuracy },
      week: { total: dirWeekReviews, correct: dirWeekCorrect, accuracy: dirWeekAccuracy },
      month: { total: dirMonthReviews, correct: dirMonthCorrect, accuracy: dirMonthAccuracy },
      allTime: { total: dirTotalReviews, correct: dirTotalCorrect, accuracy: dirAccuracy },
    },
    retentionMetrics: {
      retentionScore,
      hasSamples: hasDirectionHistory,
      isCatalogEmpty,
      overallRetention: hasDirectionHistory ? dirAccuracy : null,
      matureRetention: dirMatureReviews > 0 ? pct(dirMatureCorrect, dirMatureReviews) : null,
      youngRetention: dirYoungReviews > 0 ? pct(dirYoungCorrect, dirYoungReviews) : null,
      matureReviews: dirMatureReviews,
      youngReviews: dirYoungReviews,
      practicedActive,
      totalActive: activeConceptsCount,
    },
    upcomingForecast: forecastDays,
    upcomingForecastSummary: {
      overdueCount: overdueForecastCount,
      tomorrow: dueTomorrow,
      next3Days: dueNext3,
      next7Days: dueNext7,
    },
    categoryMastery,
  };
}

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
    results: [],
  };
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
  session.currentPosition = Math.min(session.totalItems, session.currentPosition + 1);
  const isFinished = session.currentPosition >= session.totalItems;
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



