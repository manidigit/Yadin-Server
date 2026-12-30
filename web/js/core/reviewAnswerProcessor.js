/**
 * Review answer evaluation, SRS interval previewing, and persistence/sync queuing.
 * Extracted from web/js/core/reviewEngine.js for modular reuse.
 */

import {
  now,
  todayDayString,
  uuidV4,
} from '../domain/clock.js';
import {
  DifficultyCalculator,
  FsrsAlgorithm,
  FsrsCardState,
  FsrsRating,
  LearningTransition,
  Sm2Algorithm,
  Sm2Quality,
} from '../domain/algorithms.js';
import {
  resolveEffectiveAlgorithm,
  resolveReviewCutoverMode,
} from './reviewSettings.js';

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
