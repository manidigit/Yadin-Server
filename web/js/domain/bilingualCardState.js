/**
 * Lazy `user_card_state` update & Option A bilingual answer evaluation helpers.
 * Extracted from web/js/domain/bilingualReview.js for modular reuse.
 */

import {
  FsrsAlgorithm,
  FsrsCardState,
  FsrsRating,
  Sm2Algorithm,
  Sm2Quality,
  LearningTransition,
  DifficultyCalculator,
} from './algorithms.js';

/**
 * Option A answer evaluation:
 * - Any valid equivalent counts as correct (even if it is not the primary/first translation).
 * - Updates ONLY the prompt concept state; target concepts are never modified.
 */
export function evaluateBilingualAnswerWithCleaner(cleanCatalogText, question, {
  mode = 'FLASHCARD',
  selectedOptionText = null,
  selectedOptionId = null,
  freeText = null,
  flashcardRecalled = false,
} = {}) {
  let isCorrect = false;
  if (mode === 'QUIZ') {
    if (selectedOptionId && question.validAnswerIds?.has(selectedOptionId)) {
      isCorrect = true;
    } else if (typeof selectedOptionText === 'string') {
      const normSelected = cleanCatalogText(selectedOptionText).toLowerCase();
      const normCombined = cleanCatalogText(question.combinedAnswerDisplay || '').toLowerCase();
      isCorrect = question.validAnswerNormalized.has(normSelected) || (Boolean(normCombined) && normSelected === normCombined);
    }
  } else if (typeof freeText === 'string' && freeText.trim().length > 0) {
    isCorrect = question.validAnswerNormalized.has(cleanCatalogText(freeText).toLowerCase());
  } else {
    isCorrect = Boolean(flashcardRecalled);
  }

  return {
    isCorrect,
    promptId: question.promptId,
    direction: question.direction,
    targetLanguage: question.targetLanguage,
    updatedPromptOnly: true,
    updatesTargets: false,
    attemptCountDelta: 1,
    catalogRevision: question.catalogRevision,
  };
}

/**
 * Creates/updates a lazy merged `user_card_state` record in a Map keyed by `${userId}:${promptId}:${direction}`.
 * Untouched concepts never get entries. Counters increment only on new `attemptId`s.
 */
export function applyLazyCardStateUpdate(cardStateMap, seenAttemptIds, {
  userId,
  attemptId,
  promptId,
  direction,
  isCorrect,
  reviewedDay,
  reviewedAt,
  deviceId = 'web-1',
  algorithm = 'FSRS',
  desiredRetention = 0.90,
  fsrsRating = null,
}) {
  const dedupeKey = `${userId}:${attemptId}`;
  if (seenAttemptIds && seenAttemptIds.has(dedupeKey)) {
    return { applied: false, duplicate: true, state: cardStateMap.get(`${userId}:${promptId}:${direction}`) || null };
  }
  if (seenAttemptIds) seenAttemptIds.add(dedupeKey);

  const key = `${userId}:${promptId}:${direction}`;
  const existing = cardStateMap.get(key) || {
    userId,
    conceptId: promptId,
    direction,
    targetLanguage: direction === 'REVERSE' ? 'es' : 'fa',
    stage: 'DAILY',
    nextReviewDay: null,
    lastReviewedDay: null,
    sm2Repetitions: 0,
    sm2EasinessFactor: Sm2Algorithm.DEFAULT_EASINESS_FACTOR,
    sm2IntervalDays: 0,
    fsrsStability: 0,
    fsrsDifficulty: 5.0,
    fsrsReps: 0,
    fsrsLapses: 0,
    fsrsState: FsrsCardState.NEW,
    difficulty: 'EASY',
    difficultyConsecutiveCorrect: 0,
    difficultyConsecutiveWrong: 0,
    hasReachedVeryHard: false,
    totalReviews: 0,
    totalCorrect: 0,
    lapses: 0,
    lastAttemptAt: 0,
    lastDeviceId: '',
    rev: 0,
  };

  const isNewer = reviewedAt > existing.lastAttemptAt
    || (reviewedAt === existing.lastAttemptAt && String(deviceId) >= String(existing.lastDeviceId));

  const next = {
    ...existing,
    totalReviews: existing.totalReviews + 1,
    totalCorrect: existing.totalCorrect + (isCorrect ? 1 : 0),
    lapses: existing.lapses + (isCorrect ? 0 : 1),
    rev: existing.rev + 1,
  };

  if (isNewer) {
    next.lastAttemptAt = reviewedAt;
    next.lastDeviceId = deviceId;
    next.lastReviewedDay = reviewedDay;

    if (algorithm === 'SM2') {
      const q = isCorrect ? Sm2Quality.GOOD : Sm2Quality.AGAIN;
      const sm2Res = Sm2Algorithm.calculateNextReview(
        { repetitions: existing.sm2Repetitions, easinessFactor: existing.sm2EasinessFactor, intervalDays: existing.sm2IntervalDays },
        q,
        reviewedDay
      );
      next.sm2Repetitions = sm2Res.nextState.repetitions;
      next.sm2EasinessFactor = sm2Res.nextState.easinessFactor;
      next.sm2IntervalDays = sm2Res.nextState.intervalDays;
      next.nextReviewDay = sm2Res.nextReviewDay;
      next.stage = sm2Res.mappedStage;
    } else if (algorithm === 'FSRS') {
      const rating = fsrsRating ?? (isCorrect ? FsrsRating.GOOD : FsrsRating.AGAIN);
      const fsrsRes = FsrsAlgorithm.calculateNextReview(
        {
          stability: existing.fsrsStability,
          difficulty: existing.fsrsDifficulty,
          reps: existing.fsrsReps,
          lapses: existing.fsrsLapses,
          state: existing.fsrsState,
        },
        rating,
        existing.lastReviewedDay,
        reviewedDay,
        desiredRetention
      );
      next.fsrsStability = fsrsRes.nextState.stability;
      next.fsrsDifficulty = fsrsRes.nextState.difficulty;
      next.fsrsReps = fsrsRes.nextState.reps;
      next.fsrsLapses = fsrsRes.nextState.lapses;
      next.fsrsState = fsrsRes.nextState.state;
      next.nextReviewDay = fsrsRes.nextReviewDay;
      next.stage = fsrsRes.mappedStage;
    } else {
      const tr = LearningTransition.calculateNextStage(existing.stage, isCorrect, reviewedDay);
      next.stage = tr.newStage;
      next.nextReviewDay = tr.nextReviewDay;
    }

    const diffRes = DifficultyCalculator.updateDifficulty(
      existing.difficulty,
      existing.difficultyConsecutiveCorrect,
      existing.difficultyConsecutiveWrong,
      existing.hasReachedVeryHard,
      isCorrect,
      2
    );
    next.difficulty = diffRes.newDifficulty;
    next.difficultyConsecutiveCorrect = diffRes.consecutiveCorrect;
    next.difficultyConsecutiveWrong = diffRes.consecutiveWrong;
    next.hasReachedVeryHard = diffRes.hasReachedVeryHard;
  }

  cardStateMap.set(key, next);
  return { applied: true, duplicate: false, state: next };
}
