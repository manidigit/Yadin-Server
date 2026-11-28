/**
 * Review session builder, distractor selector, answer processor, and statistics/achievement engine.
 * Directly uses the ported Android algorithms so behavior is identical across Android and Web.
 */

import { calculateStreakDays, isDue, now, todayDayString, uuidV4 } from '../domain/clock.js';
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

export const DEFAULT_SETTINGS = {
  reviewAlgorithm: 'FSRS',
  desiredRetention: 0.90,
  dailyGoal: 20,
  defaultDirection: 'NORMAL',
  defaultMode: 'FLASHCARD',
  defaultQuizLevel: 'NORMAL',
  difficultyThreshold: 3,
  themeMode: 'SYSTEM',
};

/**
 * Extracts ordered Spanish and Persian content lists from a concept object.
 */
export function extractConceptTexts(concept) {
  const contents = Array.isArray(concept?.contents) ? concept.contents : [];
  const esRows = contents
    .filter((c) => c.languageCode === 'es')
    .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0));
  const faRows = contents
    .filter((c) => c.languageCode === 'fa')
    .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0));

  const primaryEs = esRows[0]?.text || contents[0]?.text || '';
  const primaryFa = faRows[0]?.text || '';
  const allFaTexts = faRows.map((r) => r.text).filter(Boolean);
  const allEsTexts = esRows.map((r) => r.text).filter(Boolean);

  return {
    esRows,
    faRows,
    primaryEs,
    primaryFa,
    allFaTexts,
    allEsTexts,
    combinedFa: allFaTexts.join('، '),
  };
}

export function getPromptAndAnswer(concept, direction) {
  const texts = extractConceptTexts(concept);
  if (direction === 'REVERSE') {
    return {
      prompt: texts.primaryFa || texts.primaryEs,
      promptDir: 'rtl',
      answer: texts.primaryEs,
      answerDir: 'ltr',
      answerList: texts.esRows,
      promptList: texts.faRows,
      spanishText: texts.primaryEs,
    };
  }
  return {
    prompt: texts.primaryEs,
    promptDir: 'ltr',
    answer: texts.primaryFa,
    answerDir: 'rtl',
    answerList: texts.faRows,
    promptList: texts.esRows,
    spanishText: texts.primaryEs,
  };
}

export function mergeSettings(dbRows) {
  const merged = { ...DEFAULT_SETTINGS };
  for (const row of dbRows || []) {
    if (row && row.key in merged && row.value !== undefined && row.value !== null) {
      merged[row.key] = row.value;
    }
  }
  return merged;
}

export function computeDashboardStats({ concepts, learningMap, difficultyMap, historyRows, settings }) {
  const today = todayDayString();
  const dueCounts = { NORMAL: 0, REVERSE: 0 };
  const stageCounts = {
    NORMAL: { DAILY: 0, WEEKLY: 0, MONTHLY: 0, LEARNED: 0 },
    REVERSE: { DAILY: 0, WEEKLY: 0, MONTHLY: 0, LEARNED: 0 },
  };
  const difficultyCounts = { EASY: 0, MEDIUM: 0, HARD: 0, VERY_HARD: 0 };

  let practicedConcepts = new Set();
  let learnedNormalCount = 0;
  let masteredHardCount = 0;

  for (const concept of concepts) {
    for (const dir of ['NORMAL', 'REVERSE']) {
      const ls = learningMap.get(`${concept.id}:${dir}`);
      const stage = ls?.stage || 'DAILY';
      stageCounts[dir][stage] = (stageCounts[dir][stage] || 0) + 1;
      if (ls && ls.lastReviewedDay) {
        practicedConcepts.add(concept.id);
        if (dir === 'NORMAL' && stage === 'LEARNED') learnedNormalCount++;
        if (isDue(ls.nextReviewDay, today)) dueCounts[dir]++;
      }
    }
    const ds = difficultyMap.get(`${concept.id}:NORMAL`);
    const diff = ds?.currentDifficulty || concept.defaultDifficulty || 'EASY';
    difficultyCounts[diff] = (difficultyCounts[diff] || 0) + 1;
    if (ds?.hasReachedVeryHard && diff !== 'VERY_HARD') {
      masteredHardCount++;
    }
  }

  let todayReviews = 0;
  let todayCorrect = 0;
  let totalReviews = 0;
  let totalCorrect = 0;
  const activeDays = [];
  const last7Map = new Map();
  for (let i = 6; i >= 0; i--) {
    const dt = new Date();
    dt.setDate(dt.getDate() - i);
    const dayStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    last7Map.set(dayStr, { day: dayStr, total: 0, correct: 0 });
  }

  for (const h of historyRows || []) {
    totalReviews++;
    if (h.isCorrect) totalCorrect++;
    if (h.reviewedDay) {
      activeDays.push(h.reviewedDay);
      if (h.reviewedDay === today) {
        todayReviews++;
        if (h.isCorrect) todayCorrect++;
      }
      if (last7Map.has(h.reviewedDay)) {
        const entry = last7Map.get(h.reviewedDay);
        entry.total++;
        if (h.isCorrect) entry.correct++;
      }
    }
  }

  const streakDays = calculateStreakDays(activeDays, today);
  const accuracy = totalReviews > 0 ? Math.round((totalCorrect / totalReviews) * 100) : 0;
  const todayAccuracy = todayReviews > 0 ? Math.round((todayCorrect / todayReviews) * 100) : 0;
  const dailyGoal = Math.max(1, Number(settings?.dailyGoal || 20));

  return {
    totalConcepts: concepts.length,
    dueCounts,
    stageCounts,
    difficultyCounts,
    practicedCount: practicedConcepts.size,
    learnedNormalCount,
    masteredHardCount,
    todayReviews,
    todayCorrect,
    todayAccuracy,
    dailyGoal,
    dailyGoalPct: Math.min(100, Math.round((todayReviews / dailyGoal) * 100)),
    totalReviews,
    totalCorrect,
    accuracy,
    streakDays,
    last7Days: Array.from(last7Map.values()),
  };
}

/**
 * Builds a review session queue matching Android's review types and filters.
 */
export function buildReviewSession({
  concepts,
  learningMap,
  difficultyMap,
  reviewType = 'FSRS',
  mode = 'FLASHCARD',
  direction = 'NORMAL',
  quizLevel = 'NORMAL',
  scope = 'ALL',
  categoryId = 'ALL',
  difficultyFilter = 'ALL',
  limit = 20,
}) {
  const today = todayDayString();

  let pool = concepts.filter((c) => {
    if (c.active === false) return false;
    if (scope === 'GLOBAL' && c.scope !== 'global') return false;
    if (scope === 'PERSONAL' && c.scope !== 'personal') return false;
    if (categoryId !== 'ALL') {
      const cids = Array.isArray(c.categoryIds) ? c.categoryIds : [];
      if (c.categoryId !== categoryId && !cids.includes(categoryId)) return false;
    }
    if (difficultyFilter !== 'ALL') {
      const ds = difficultyMap.get(`${c.id}:${direction}`);
      const effDiff = ds?.currentDifficulty || c.defaultDifficulty || 'EASY';
      if (effDiff !== difficultyFilter) return false;
    }
    const { primaryEs, primaryFa } = extractConceptTexts(c);
    return Boolean(primaryEs && primaryFa);
  });

  if (reviewType === 'FSRS' || reviewType === 'SM2') {
    const due = [];
    const fresh = [];
    for (const c of pool) {
      const ls = learningMap.get(`${c.id}:${direction}`);
      if (ls && ls.lastReviewedDay) {
        if (isDue(ls.nextReviewDay, today)) due.push(c);
      } else {
        fresh.push(c);
      }
    }
    shuffleInPlace(due);
    shuffleInPlace(fresh);
    pool = [...due, ...fresh];
  } else if (reviewType === 'DAILY' || reviewType === 'WEEKLY' || reviewType === 'MONTHLY' || reviewType === 'LEARNED') {
    const dueMatches = [];
    const stageMatches = [];
    for (const c of pool) {
      const ls = learningMap.get(`${c.id}:${direction}`);
      const stage = ls?.stage || 'DAILY';
      if (stage !== reviewType) continue;
      if (ls && isDue(ls.nextReviewDay, today)) dueMatches.push(c);
      else stageMatches.push(c);
    }
    shuffleInPlace(dueMatches);
    shuffleInPlace(stageMatches);
    pool = [...dueMatches, ...stageMatches];
  } else {
    shuffleInPlace(pool);
  }

  const selected = pool.slice(0, Math.max(1, Math.min(100, Number(limit) || 20)));
  const sessionId = uuidV4();

  return {
    id: sessionId,
    startedAt: now(),
    endedAt: null,
    reviewType,
    mode,
    direction,
    quizLevel: mode === 'QUIZ' ? quizLevel : null,
    status: 'ACTIVE',
    currentPosition: 0,
    totalItems: selected.length,
    version: 0,
    items: selected.map((concept, idx) => ({
      id: uuidV4(),
      sessionId,
      position: idx,
      conceptId: concept.id,
      concept,
      direction,
      state: 'PENDING',
    })),
    results: [],
  };
}

/**
 * Generates 4 multiple-choice options using Android's exact QuizDistractorScorer.
 */
export function buildQuizQuestion(targetConcept, allConcepts, direction, quizLevel = 'NORMAL') {
  const { prompt, promptDir, answer, answerDir, spanishText } = getPromptAndAnswer(targetConcept, direction);
  const targetSem = QuizDistractorScorer.precomputeSemantic(answer);

  // Sample up to 350 candidates quickly for O(1) latency even on 13,342 concepts
  const maxSample = 350;
  const total = allConcepts.length;
  const sampled = [];
  if (total <= maxSample) {
    for (const c of allConcepts) {
      if (c.id !== targetConcept.id) sampled.push(c);
    }
  } else {
    const picked = new Set();
    let attempts = 0;
    while (sampled.length < maxSample && attempts < maxSample * 3) {
      attempts++;
      const idx = Math.floor(Math.random() * total);
      if (picked.has(idx)) continue;
      picked.add(idx);
      const c = allConcepts[idx];
      if (c && c.id !== targetConcept.id) sampled.push(c);
    }
  }

  const scoredCandidates = [];
  for (const cand of sampled) {
    const { answer: candAnswer } = getPromptAndAnswer(cand, direction);
    if (!candAnswer) continue;
    const candSem = QuizDistractorScorer.precomputeSemantic(candAnswer);
    if (QuizDistractorScorer.arePrecomputedColliding(targetSem, candSem)) {
      continue;
    }
    const score = QuizDistractorScorer.calculateConfusability({
      correctAnswer: answer,
      candidateText: candAnswer,
      correctCategory: targetConcept.categoryId || null,
      candidateCategory: cand.categoryId || null,
      correctEntryType: targetConcept.entryType || 'WORD',
      candidateEntryType: cand.entryType || 'WORD',
    });
    scoredCandidates.push({ text: candAnswer, sem: candSem, score });
  }

  const ranked = QuizDistractorScorer.rankCandidatesByLevel(quizLevel, scoredCandidates, (x) => x.score);
  const distractors = [];
  for (const cand of ranked) {
    if (distractors.length >= 3) break;
    let collides = false;
    for (const chosen of distractors) {
      if (QuizDistractorScorer.arePrecomputedColliding(chosen.sem, cand.sem)) {
        collides = true;
        break;
      }
    }
    if (!collides) distractors.push(cand);
  }

  const options = [
    { text: answer, isCorrect: true },
    ...distractors.map((d) => ({ text: d.text, isCorrect: false })),
  ];
  shuffleInPlace(options);
  const correctIndex = options.findIndex((o) => o.isCorrect);

  return {
    prompt,
    promptDir,
    answer,
    answerDir,
    spanishText,
    options: options.map((o) => o.text),
    correctIndex,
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
}) {
  const today = todayDayString();
  const ts = now();
  const algo = (settings?.reviewAlgorithm || 'FSRS').toUpperCase();
  const desiredRetention = Number(settings?.desiredRetention || 0.90);
  const diffThreshold = Number(settings?.difficultyThreshold || 3);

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
    version: lsBaseVersion + 1,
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
    version: dsBaseVersion + 1,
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
  const sessionBaseVersion = session.version;
  session.version = sessionBaseVersion + 1;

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
    version: session.version,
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

  // Persist locally to IndexedDB
  await db.putUserRecord('learningStates', userId, `${concept.id}:${session.direction}`, updatedLearning);
  await db.putUserRecord('difficultyStates', userId, `${concept.id}:${session.direction}`, updatedDifficulty);
  await db.putUserRecord('reviewSessions', userId, session.id, sessionRecord);
  await db.putUserRecord('reviewHistory', userId, reviewAttemptId, historyRecord);

  // Queue idempotent sync operations (session must precede session_item & history!)
  await db.enqueueSyncOp(userId, {
    operationId: uuidV4(),
    entityType: 'review_session',
    entityId: session.id,
    operation: 'upsert',
    baseVersion: sessionBaseVersion,
    payload: sessionRecord,
  });
  await db.enqueueSyncOp(userId, {
    operationId: uuidV4(),
    entityType: 'review_session_item',
    entityId: sessionItem.id,
    operation: 'upsert',
    baseVersion: 0,
    payload: {
      sessionId: session.id,
      conceptId: concept.id,
      position: sessionItem.position,
      direction: session.direction,
      state: 'ANSWERED',
    },
  });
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
  await db.enqueueSyncOp(userId, {
    operationId: uuidV4(),
    entityType: 'review_history',
    entityId: historyId,
    operation: 'append',
    payload: historyRecord,
  });

  return { updatedLearning, updatedDifficulty, historyRecord, isFinished, isCorrect };
}

/**
 * Re-evaluates achievements after a session completes and queues unlocked/updated achievements for sync.
 */
export async function evaluateAndQueueAchievements({ db, userId, stats, perfectQuizCount, existingAchievements }) {
  const map = new Map((existingAchievements || []).map((a) => [a.achievementId, a]));
  const newlyUnlocked = [];
  const ts = now();

  const metricsByCategory = {
    VOCABULARY: stats.practicedCount,
    STREAK: stats.streakDays,
    RETENTION: stats.learnedNormalCount,
    HARD_WORDS: stats.masteredHardCount,
    QUIZ: perfectQuizCount,
  };

  for (const ach of ACHIEVEMENT_CATALOG) {
    const metric = Number(metricsByCategory[ach.category] || 0);
    const prev = map.get(ach.id);
    const prevProg = prev ? Number(prev.progress || 0) : 0;
    const prevUnlocked = prev?.unlockedAt ?? null;
    const nextProg = Math.max(prevProg, metric);
    const nextUnlocked = prevUnlocked ?? (nextProg >= ach.threshold ? ts : null);

    if (nextProg !== prevProg || nextUnlocked !== prevUnlocked) {
      const rec = {
        achievementId: ach.id,
        progress: nextProg,
        unlockedAt: nextUnlocked,
        version: (prev?.version || 0) + 1,
      };
      await db.putUserRecord('achievements', userId, ach.id, rec);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'achievement',
        entityId: ach.id,
        operation: 'upsert',
        payload: rec,
      });
      if (!prevUnlocked && nextUnlocked) {
        newlyUnlocked.push(ach);
      }
    }
  }

  return newlyUnlocked;
}

export function getTieredAchievementGroups(records) {
  return AchievementTierEvaluator.getTieredGroups(records);
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}
