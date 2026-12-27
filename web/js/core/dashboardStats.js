/**
 * Pure dashboard statistics, streak, forecast, retention, and category mastery calculator.
 * Extracted from reviewEngine.js for single-responsibility modularity.
 */

import {
  calculateBestStreakDays,
  calculateStreakDays,
  countDistinctActiveDays,
  isDue,
  todayDayString,
} from '../domain/clock.js';
import { formatLocalDayOffset, resolveActivePromptPool } from './reviewSettings.js';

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
