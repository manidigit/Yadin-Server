/**
 * FSRS-4.5 / FSRS-5 spaced repetition algorithm (independent of language/direction).
 */

import { addDays, daysBetween, todayDayString } from './clock.js';
import { clamp, round2 } from './mathUtils.js';
import { Sm2Algorithm } from './sm2Algorithm.js';

export const FsrsCardState = Object.freeze({
  NEW: 0,
  LEARNING: 1,
  REVIEW: 2,
  RELEARNING: 3,
});

export const FsrsRating = Object.freeze({
  AGAIN: { name: 'AGAIN', grade: 1, isCorrect: false },
  HARD: { name: 'HARD', grade: 2, isCorrect: true },
  GOOD: { name: 'GOOD', grade: 3, isCorrect: true },
  EASY: { name: 'EASY', grade: 4, isCorrect: true },
});

const FSRS_FACTOR = 19.0 / 81.0;
const FSRS_DECAY = -0.5;
const FSRS_W = [
  0.48,  // w0: S0(Again)
  1.40,  // w1: S0(Hard)
  3.70,  // w2: S0(Good)
  13.80, // w3: S0(Easy)
  5.00,  // w4: D0 base
  0.85,  // w5: D0 grade slope
  0.90,  // w6: difficulty delta
  0.15,  // w7: mean reversion weight
  1.55,  // w8: recall stability exp(w8)
  0.15,  // w9: stability power decay S^(-w9)
  1.00,  // w10: retrievability gain exp(w10 * (1 - R)) - 1
  2.00,  // w11: forget stability base
  0.20,  // w12: forget difficulty power D^(-w12)
  0.28,  // w13: forget stability power (S+1)^w13 - 1
  0.95,  // w14: forget retrievability exp(w14 * (1 - R))
  0.35,  // w15: Hard penalty
  2.60,  // w16: Easy bonus
];

export const FsrsAlgorithm = {
  DEFAULT_DESIRED_RETENTION: 0.90,
  MIN_DESIRED_RETENTION: 0.75,
  MAX_DESIRED_RETENTION: 0.97,
  DEFAULT_INITIAL_DIFFICULTY: 5.0,
  MIN_DIFFICULTY: 1.0,
  MAX_DIFFICULTY: 10.0,
  MIN_STABILITY: 0.1,

  initialStability(rating) {
    const idx = clamp(rating.grade - 1, 0, 3);
    return Math.max(this.MIN_STABILITY, FSRS_W[idx]);
  },

  initialDifficulty(rating) {
    const d0 = FSRS_W[4] - (rating.grade - 3.0) * FSRS_W[5];
    return clamp(d0, this.MIN_DIFFICULTY, this.MAX_DIFFICULTY);
  },

  nextDifficulty(currentD, rating) {
    const deltaD = -FSRS_W[6] * (rating.grade - 3.0);
    const dampedD = currentD + deltaD * ((10.0 - currentD) / 9.0);
    const d0Good = this.initialDifficulty(FsrsRating.GOOD);
    const reverted = FSRS_W[7] * d0Good + (1.0 - FSRS_W[7]) * dampedD;
    return clamp(reverted, this.MIN_DIFFICULTY, this.MAX_DIFFICULTY);
  },

  nextRecallStability(d, s, r, rating) {
    const hardPenalty = rating.name === 'HARD' ? FSRS_W[15] : 1.0;
    const easyBonus = rating.name === 'EASY' ? FSRS_W[16] : 1.0;
    const gain = Math.exp(FSRS_W[8])
      * (11.0 - d)
      * Math.pow(s, -FSRS_W[9])
      * (Math.exp(FSRS_W[10] * (1.0 - r)) - 1.0)
      * hardPenalty
      * easyBonus;
    return Math.max(this.MIN_STABILITY, s * (1.0 + gain));
  },

  nextForgetStability(d, s, r) {
    const sf = FSRS_W[11]
      * Math.pow(d, -FSRS_W[12])
      * (Math.pow(s + 1.0, FSRS_W[13]) - 1.0)
      * Math.exp(FSRS_W[14] * (1.0 - r));
    return Math.min(s, Math.max(this.MIN_STABILITY, sf));
  },

  calculateRetrievability(elapsedDays, stability) {
    if (stability <= 0.0) return 0.0;
    const t = Math.max(0, elapsedDays);
    if (t === 0) return 1.0;
    return clamp(Math.pow(1.0 + FSRS_FACTOR * (t / stability), FSRS_DECAY), 0.01, 1.0);
  },

  calculateIntervalDays(stability, desiredRetention = this.DEFAULT_DESIRED_RETENTION) {
    const s = Math.max(this.MIN_STABILITY, stability);
    const r = clamp(desiredRetention, this.MIN_DESIRED_RETENTION, this.MAX_DESIRED_RETENTION);
    const rawInterval = (s / FSRS_FACTOR) * (Math.pow(r, 1.0 / FSRS_DECAY) - 1.0);
    return Math.max(1, Math.round(rawInterval));
  },

  calculateNextReview(
    currentState,
    rating,
    lastReviewedDay = null,
    today = todayDayString(),
    desiredRetention = this.DEFAULT_DESIRED_RETENTION
  ) {
    const rObj = typeof rating === 'string' ? FsrsRating[rating] : rating;
    const curS = Number(currentState.stability ?? 0.0);
    const curD = Number(currentState.difficulty ?? this.DEFAULT_INITIAL_DIFFICULTY);
    const curReps = Math.trunc(currentState.reps ?? 0);
    const curLapses = Math.trunc(currentState.lapses ?? 0);
    const curCardState = Math.trunc(currentState.state ?? FsrsCardState.NEW);

    const isFirstReview = curS <= 0.0 || (curCardState === FsrsCardState.NEW && curReps <= 0 && curLapses <= 0);
    const elapsedDays = lastReviewedDay ? Math.max(0, daysBetween(lastReviewedDay, today)) : 0;

    let newStability;
    let newDifficulty;
    let newReps;
    let newLapses;
    let newState;
    let retrievabilityBefore;

    if (isFirstReview) {
      retrievabilityBefore = 0.0;
      newStability = this.initialStability(rObj);
      newDifficulty = this.initialDifficulty(rObj);
      if (rObj.name === 'AGAIN') {
        newReps = 0;
        newLapses = curLapses + 1;
        newState = FsrsCardState.LEARNING;
      } else {
        newReps = 1;
        newLapses = curLapses;
        newState = FsrsCardState.REVIEW;
      }
    } else {
      const safeS = Math.max(this.MIN_STABILITY, curS);
      const safeD = clamp(curD, this.MIN_DIFFICULTY, this.MAX_DIFFICULTY);
      const effectiveElapsed = elapsedDays > 0 ? elapsedDays : 1;
      const r = this.calculateRetrievability(effectiveElapsed, safeS);
      retrievabilityBefore = r;

      newDifficulty = this.nextDifficulty(safeD, rObj);
      if (rObj.name === 'AGAIN') {
        newStability = this.nextForgetStability(newDifficulty, safeS, r);
        newReps = curReps;
        newLapses = curLapses + 1;
        newState = FsrsCardState.RELEARNING;
      } else {
        newStability = this.nextRecallStability(newDifficulty, safeS, r, rObj);
        newReps = curReps + 1;
        newLapses = curLapses;
        newState = FsrsCardState.REVIEW;
      }
    }

    const clampedRetention = clamp(desiredRetention, this.MIN_DESIRED_RETENTION, this.MAX_DESIRED_RETENTION);
    const computed = rObj.name === 'AGAIN' ? 1 : this.calculateIntervalDays(newStability, clampedRetention);

    let intervalDays;
    if (rObj.name === 'AGAIN') {
      intervalDays = 1;
    } else {
      let hardInterval;
      let goodInterval;
      if (isFirstReview) {
        hardInterval = Math.max(1, this.calculateIntervalDays(this.initialStability(FsrsRating.HARD), clampedRetention));
        goodInterval = Math.max(hardInterval + 1, Math.max(2, this.calculateIntervalDays(this.initialStability(FsrsRating.GOOD), clampedRetention)));
      } else {
        const safeS = Math.max(this.MIN_STABILITY, curS);
        const safeD = clamp(curD, this.MIN_DIFFICULTY, this.MAX_DIFFICULTY);
        const dHard = this.nextDifficulty(safeD, FsrsRating.HARD);
        const sHard = this.nextRecallStability(dHard, safeS, retrievabilityBefore, FsrsRating.HARD);
        hardInterval = Math.max(1, this.calculateIntervalDays(sHard, clampedRetention));

        const dGood = this.nextDifficulty(safeD, FsrsRating.GOOD);
        const sGood = this.nextRecallStability(dGood, safeS, retrievabilityBefore, FsrsRating.GOOD);
        goodInterval = Math.max(hardInterval + 1, Math.max(2, this.calculateIntervalDays(sGood, clampedRetention)));
      }

      if (rObj.name === 'HARD') {
        intervalDays = hardInterval;
      } else if (rObj.name === 'GOOD') {
        intervalDays = Math.max(hardInterval + 1, Math.max(2, computed));
      } else {
        const minEasy = isFirstReview ? Math.max(4, goodInterval + 1) : goodInterval + 1;
        intervalDays = Math.max(minEasy, computed);
      }
    }

    let effectiveStability = newStability;
    if (rObj.name !== 'AGAIN' && intervalDays > computed) {
      const intervalMultiplier = Math.max(0.01, (Math.pow(clampedRetention, 1.0 / FSRS_DECAY) - 1.0) / FSRS_FACTOR);
      effectiveStability = Math.max(newStability, intervalDays / intervalMultiplier);
    }

    return {
      nextState: {
        stability: round2(effectiveStability),
        difficulty: round2(newDifficulty),
        reps: newReps,
        lapses: newLapses,
        state: newState,
      },
      intervalDays,
      retrievabilityBefore: round2(retrievabilityBefore),
      mappedStage: Sm2Algorithm.mapIntervalToStage(intervalDays, rObj.name === 'AGAIN' ? 0 : newReps),
      nextReviewDay: addDays(today, intervalDays),
      lastReviewedDay: today,
    };
  },

  previewIntervals(currentState, lastReviewedDay = null, today = todayDayString(), desiredRetention = this.DEFAULT_DESIRED_RETENTION) {
    return {
      againDays: this.calculateNextReview(currentState, FsrsRating.AGAIN, lastReviewedDay, today, desiredRetention).intervalDays,
      hardDays: this.calculateNextReview(currentState, FsrsRating.HARD, lastReviewedDay, today, desiredRetention).intervalDays,
      goodDays: this.calculateNextReview(currentState, FsrsRating.GOOD, lastReviewedDay, today, desiredRetention).intervalDays,
      easyDays: this.calculateNextReview(currentState, FsrsRating.EASY, lastReviewedDay, today, desiredRetention).intervalDays,
    };
  },

  resolveEffectiveState(state, stage, lastReviewedDay, sm2IntervalDays = 0, sm2Repetitions = 0) {
    if ((state.reps ?? 0) > 0 || (state.stability ?? 0) > 0 || !lastReviewedDay) {
      return {
        stability: state.stability ?? 0,
        difficulty: state.difficulty ?? this.DEFAULT_INITIAL_DIFFICULTY,
        reps: state.reps ?? 0,
        lapses: state.lapses ?? 0,
        state: state.state ?? FsrsCardState.NEW,
      };
    }
    const seededStability = sm2IntervalDays > 0
      ? sm2IntervalDays
      : stage === 'LEARNED' ? 60.0 : stage === 'MONTHLY' ? 30.0 : stage === 'WEEKLY' ? 7.0 : 1.4;
    const seededReps = sm2Repetitions > 0
      ? sm2Repetitions
      : stage === 'LEARNED' ? 4 : stage === 'MONTHLY' ? 3 : stage === 'WEEKLY' ? 2 : 1;
    return {
      ...state,
      stability: seededStability,
      difficulty: clamp(state.difficulty ?? this.DEFAULT_INITIAL_DIFFICULTY, this.MIN_DIFFICULTY, this.MAX_DIFFICULTY),
      reps: seededReps,
      lapses: state.lapses ?? 0,
      state: FsrsCardState.REVIEW,
    };
  },
};
