/**
 * SuperMemo 2 (SM-2) spaced repetition algorithm (independent of language/direction).
 */

import { addDays, todayDayString } from './clock.js';
import { round2 } from './mathUtils.js';

export const Sm2Quality = Object.freeze({
  AGAIN: { name: 'AGAIN', score: 1, isCorrect: false },
  HARD: { name: 'HARD', score: 3, isCorrect: true },
  GOOD: { name: 'GOOD', score: 4, isCorrect: true },
  EASY: { name: 'EASY', score: 5, isCorrect: true },
});

export const Sm2Algorithm = {
  DEFAULT_EASINESS_FACTOR: 2.5,
  MIN_EASINESS_FACTOR: 1.3,

  mapIntervalToStage(intervalDays, repetitions) {
    if (repetitions === 0 || intervalDays <= 3) return 'DAILY';
    if (intervalDays <= 14) return 'WEEKLY';
    if (intervalDays < 60) return 'MONTHLY';
    return 'LEARNED';
  },

  calculateNextReview(currentState, quality, today = todayDayString()) {
    const qObj = typeof quality === 'string' ? Sm2Quality[quality] : quality;
    const q = qObj.score;
    const currentEf = Math.max(this.MIN_EASINESS_FACTOR, Number(currentState.easinessFactor ?? this.DEFAULT_EASINESS_FACTOR));
    const currentReps = Math.max(0, Math.trunc(currentState.repetitions ?? 0));
    const currentInterval = Math.max(0, Math.trunc(currentState.intervalDays ?? 0));

    const qDiff = 5 - q;
    const efDelta = 0.1 - qDiff * (0.08 + qDiff * 0.02);
    const newEf = Math.max(this.MIN_EASINESS_FACTOR, currentEf + efDelta);

    let newReps;
    let newInterval;

    if (q < 3) {
      newReps = 0;
      newInterval = 1;
    } else {
      newReps = currentReps + 1;
      if (currentReps === 0) {
        if (qObj.name === 'HARD') newInterval = 1;
        else if (qObj.name === 'GOOD') newInterval = 2;
        else if (qObj.name === 'EASY') newInterval = 4;
        else newInterval = 1;
      } else if (currentReps === 1) {
        const hardInt = Math.min(5, Math.max(2, Math.round(currentInterval * 1.2)));
        const goodInt = Math.max(hardInt + 1, 6);
        const easyInt = Math.max(goodInt + 1, 8);
        if (qObj.name === 'HARD') newInterval = hardInt;
        else if (qObj.name === 'GOOD') newInterval = goodInt;
        else if (qObj.name === 'EASY') newInterval = easyInt;
        else newInterval = goodInt;
      } else {
        const baseInterval = Math.max(1, currentInterval);
        const hardInt = Math.max(baseInterval + 1, Math.round(baseInterval * Math.max(1.2, currentEf * 0.85)));
        const goodInt = Math.max(hardInt + 1, Math.round(baseInterval * newEf));
        const easyInt = Math.max(goodInt + 1, Math.round(baseInterval * newEf * 1.3));
        if (qObj.name === 'HARD') newInterval = hardInt;
        else if (qObj.name === 'GOOD') newInterval = goodInt;
        else if (qObj.name === 'EASY') newInterval = easyInt;
        else newInterval = goodInt;
      }
    }

    return {
      nextState: {
        repetitions: newReps,
        easinessFactor: round2(newEf),
        intervalDays: newInterval,
      },
      mappedStage: this.mapIntervalToStage(newInterval, newReps),
      nextReviewDay: addDays(today, newInterval),
      lastReviewedDay: today,
    };
  },

  previewIntervals(currentState, today = todayDayString()) {
    return {
      againDays: this.calculateNextReview(currentState, Sm2Quality.AGAIN, today).nextState.intervalDays,
      hardDays: this.calculateNextReview(currentState, Sm2Quality.HARD, today).nextState.intervalDays,
      goodDays: this.calculateNextReview(currentState, Sm2Quality.GOOD, today).nextState.intervalDays,
      easyDays: this.calculateNextReview(currentState, Sm2Quality.EASY, today).nextState.intervalDays,
    };
  },

  resolveEffectiveState(state, stage, lastReviewedDay, fsrsStability = 0.0) {
    if ((state.repetitions ?? 0) > 0 || (state.intervalDays ?? 0) > 0 || !lastReviewedDay) {
      return {
        repetitions: state.repetitions ?? 0,
        easinessFactor: state.easinessFactor ?? this.DEFAULT_EASINESS_FACTOR,
        intervalDays: state.intervalDays ?? 0,
      };
    }
    if (fsrsStability > 0) {
      const seededInterval = Math.max(1, Math.round(fsrsStability));
      const seededReps = seededInterval >= 30 ? 3 : seededInterval >= 6 ? 2 : 1;
      return { ...state, repetitions: seededReps, intervalDays: seededInterval };
    }
    switch (stage) {
      case 'DAILY': return { ...state, repetitions: 1, intervalDays: 1 };
      case 'WEEKLY': return { ...state, repetitions: 2, intervalDays: 7 };
      case 'MONTHLY': return { ...state, repetitions: 3, intervalDays: 30 };
      case 'LEARNED': return { ...state, repetitions: 4, intervalDays: 60 };
      default: return { ...state, repetitions: 1, intervalDays: 1 };
    }
  },
};
