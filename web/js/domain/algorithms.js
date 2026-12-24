/**
 * Exact JavaScript port of Android Yadin domain algorithms:
 * - LearningTransition (Leitner)
 * - Sm2Algorithm (SuperMemo 2)
 * - FsrsAlgorithm (FSRS-4.5 / FSRS-5)
 * - DifficultyCalculator
 * - QuizDistractorScorer (Persian semantic collision & 55/25/20 confusability)
 * - AchievementCatalog & AchievementTierEvaluator
 */

import { addDays, daysBetween, todayDayString } from './clock.js';

function clamp(v, minVal, maxVal) {
  return Math.min(maxVal, Math.max(minVal, v));
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

// =============================================================================
// 1. LearningTransition (Leitner / Yadin classic)
// =============================================================================

export const LearningTransition = {
  /**
   * @param {'DAILY'|'WEEKLY'|'MONTHLY'|'LEARNED'} currentStage
   * @param {boolean} isCorrect
   * @param {string} [today]
   * @returns {{ newStage: 'DAILY'|'WEEKLY'|'MONTHLY'|'LEARNED', nextReviewDay: string|null }}
   */
  calculateNextStage(currentStage, isCorrect, today = todayDayString()) {
    switch (currentStage) {
      case 'DAILY':
        return isCorrect
          ? { newStage: 'WEEKLY', nextReviewDay: addDays(today, 7) }
          : { newStage: 'DAILY', nextReviewDay: addDays(today, 1) };
      case 'WEEKLY':
        return isCorrect
          ? { newStage: 'MONTHLY', nextReviewDay: addDays(today, 30) }
          : { newStage: 'DAILY', nextReviewDay: addDays(today, 1) };
      case 'MONTHLY':
        return isCorrect
          ? { newStage: 'LEARNED', nextReviewDay: null }
          : { newStage: 'DAILY', nextReviewDay: addDays(today, 1) };
      case 'LEARNED':
      default:
        return isCorrect
          ? { newStage: 'LEARNED', nextReviewDay: null }
          : { newStage: 'DAILY', nextReviewDay: addDays(today, 1) };
    }
  },
};

// =============================================================================
// 2. Sm2Algorithm (SuperMemo 2)
// =============================================================================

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

// =============================================================================
// 3. FsrsAlgorithm (FSRS-4.5 / FSRS-5)
// =============================================================================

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

// =============================================================================
// 4. DifficultyCalculator
// =============================================================================

export const DifficultyCalculator = {
  updateDifficulty(current, consecutiveCorrect, consecutiveWrong, hasReachedVeryHard, isCorrect, threshold = 3) {
    const safeThreshold = clamp(Math.trunc(threshold), 1, 5);
    const baseReached = Boolean(hasReachedVeryHard) || current === 'VERY_HARD';

    if (isCorrect) {
      const newCorrect = consecutiveCorrect + 1;
      if (newCorrect >= safeThreshold) {
        const stepped = current === 'VERY_HARD' ? 'HARD'
          : current === 'HARD' ? 'MEDIUM'
            : 'EASY';
        return { newDifficulty: stepped, consecutiveCorrect: 0, consecutiveWrong: 0, hasReachedVeryHard: baseReached };
      }
      return { newDifficulty: current, consecutiveCorrect: newCorrect, consecutiveWrong: 0, hasReachedVeryHard: baseReached };
    }

    const newWrong = consecutiveWrong + 1;
    if (newWrong >= safeThreshold) {
      const stepped = current === 'EASY' ? 'MEDIUM'
        : current === 'MEDIUM' ? 'HARD'
          : 'VERY_HARD';
      return {
        newDifficulty: stepped,
        consecutiveCorrect: 0,
        consecutiveWrong: 0,
        hasReachedVeryHard: baseReached || stepped === 'VERY_HARD',
      };
    }
    return { newDifficulty: current, consecutiveCorrect: 0, consecutiveWrong: newWrong, hasReachedVeryHard: baseReached };
  },

  updateDifficultyForHardRating(current, consecutiveCorrect, consecutiveWrong, hasReachedVeryHard, threshold = 3) {
    const safeThreshold = clamp(Math.trunc(threshold), 1, 5);
    const baseReached = Boolean(hasReachedVeryHard) || current === 'VERY_HARD';

    if (current === 'EASY' || current === 'MEDIUM') {
      const newWrong = consecutiveWrong + 1;
      if (newWrong >= safeThreshold) {
        return {
          newDifficulty: current === 'EASY' ? 'MEDIUM' : 'HARD',
          consecutiveCorrect: 0,
          consecutiveWrong: 0,
          hasReachedVeryHard: baseReached,
        };
      }
      return { newDifficulty: current, consecutiveCorrect: 0, consecutiveWrong: newWrong, hasReachedVeryHard: baseReached };
    }
    if (current === 'HARD') {
      return { newDifficulty: 'HARD', consecutiveCorrect, consecutiveWrong: 0, hasReachedVeryHard: baseReached };
    }
    const newCorrect = consecutiveCorrect + 1;
    if (newCorrect >= safeThreshold) {
      return { newDifficulty: 'HARD', consecutiveCorrect: 0, consecutiveWrong: 0, hasReachedVeryHard: true };
    }
    return { newDifficulty: 'VERY_HARD', consecutiveCorrect: newCorrect, consecutiveWrong: 0, hasReachedVeryHard: true };
  },
};

// =============================================================================
// 5. QuizDistractorScorer
// =============================================================================

const QUIZ_TOKEN_SPLIT = /[\s,/،؛;\-]+/;
const SEGMENT_SPLIT_REGEX = /[,،/;؛|\n]+/;
const PARENTHESIS_REGEX = /\s*\([^)]*\)|\s*\[[^\]]*\]|\s*\{[^}]*\}/g;
const WHITESPACE_REGEX = /\s+/;
const PUNCTUATION_REGEX = /[!؟?¡¿.:;؛'"«»’“”\-_~*]/g;
const REGEX_PREFIX_MI = /(^|\s)می[\s\u200c]+/g;
const REGEX_PREFIX_NEMI = /(^|\s)نمی[\s\u200c]+/g;
const REGEX_SUFFIX_EI = /[\s\u200c]+ای(?=$|[\s,،.!?])/g;
const REGEX_ZWNJ = /\u200c/g;

const GRAMMAR_CLARIFIERS = [
  'برای مونث', 'برای مؤنث', 'برای مذکر',
  'غیررسمی', 'غیر رسمی', 'رسمی',
  'حالت امری', 'زمان گذشته', 'زمان حال', 'زمان اینده', 'زمان آینده',
  'مونث', 'مؤنث', 'مذکر', 'جمع', 'مفرد',
  'محترمانه', 'عامیانه', 'صفت', 'اسم', 'فعل', 'قید', 'اصطلاح',
];

const GRAMMAR_CLARIFIER_REGEX = new RegExp(
  '(^|[\\s\\u200c,،/()\\[\\]{}:;؛\\-_!؟?¡¿."\'«»])(' +
    GRAMMAR_CLARIFIERS.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') +
    ')(?=$|[\\s\\u200c,،/()\\[\\]{}:;؛\\-_!؟?¡¿."\'«»])',
  'g'
);

const PERSIAN_STOP_WORDS = new Set([
  'و', 'یا', 'به', 'در', 'از', 'با', 'برای', 'تا', 'که', 'را', 'یک', 'این', 'آن', 'است', 'هست', 'شد', 'بود',
  'من', 'تو', 'او', 'ما', 'شما', 'آنها', 'اینها', 'ایشان', 'وی', 'خود', 'چه', 'کدام', 'کی', 'کجا', 'چرا', 'چگونه', 'چطور',
]);

const PERSIAN_NOUN_SUFFIXES = [
  'هایمان', 'هایتان', 'هایشان', 'هایم', 'هایت', 'هایش', 'های', 'ها',
  'ترین', 'تر', 'ایی', 'ای', 'ات', 'ان', 'ی',
];

const PHRASE_GROUP = new Set(['PHRASE', 'IDIOM', 'COLLOCATION', 'STRUCTURE']);

function setsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

function setContainsAll(sup, sub) {
  for (const x of sub) if (!sup.has(x)) return false;
  return true;
}

function setIntersectionSize(a, b) {
  let c = 0;
  for (const x of a) if (b.has(x)) c++;
  return c;
}

export const QuizDistractorScorer = {
  normalizeQuiz(text) {
    return String(text ?? '').trim().toLowerCase()
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/ة/g, 'ه')
      .replace(/ۀ/g, 'ه')
      .replace(/ؤ/g, 'و')
      .replace(/إ/g, 'ا')
      .replace(/أ/g, 'ا')
      .replace(/آ/g, 'ا')
      .replace(/ئ/g, 'ی');
  },

  stemPersian(word) {
    let w = word.replace(/\u200c/g, '').trim();
    if (w.length <= 3) return w;
    let changed = true;
    while (changed && w.length > 3) {
      changed = false;
      for (const s of PERSIAN_NOUN_SUFFIXES) {
        if (w.length > s.length + 2 && w.endsWith(s)) {
          w = w.slice(0, w.length - s.length);
          changed = true;
          break;
        }
      }
    }
    return w;
  },

  cleanSegment(text) {
    let t = this.normalizeQuiz(text);
    t = t.replace(PARENTHESIS_REGEX, ' ');
    t = t.replace(GRAMMAR_CLARIFIER_REGEX, '$1 ');
    t = t.replace(GRAMMAR_CLARIFIER_REGEX, '$1 ');
    t = t.replace(PUNCTUATION_REGEX, ' ');
    t = t.replace(REGEX_PREFIX_MI, '$1می');
    t = t.replace(REGEX_PREFIX_NEMI, '$1نمی');
    t = t.replace(REGEX_SUFFIX_EI, ' ');
    t = t.replace(REGEX_ZWNJ, ' ');

    const tokens = t.split(WHITESPACE_REGEX).filter(Boolean).map((token) => {
      if (token === 'شماها' || token === 'شمایان') return 'شما';
      if (token === 'آنها' || token === 'آن‌ها' || token === 'اونها' || token === 'ایشان' || token === 'ایشون') return 'آنها';
      if (token === 'اینها' || token === 'این‌ها' || token === 'اینا') return 'اینها';
      if (token === 'ماها') return 'ما';
      if (token === 'توها') return 'تو';
      return this.stemPersian(token);
    });
    return tokens.join(' ').trim();
  },

  compactString(text) {
    return this.cleanSegment(text).replace(/\u200c/g, '').replace(/ /g, '');
  },

  extractSegments(text) {
    const parts = String(text ?? '').split(SEGMENT_SPLIT_REGEX);
    const out = [];
    for (const p of parts) {
      const cleaned = this.cleanSegment(p);
      if (cleaned && !out.includes(cleaned)) out.push(cleaned);
    }
    const full = this.cleanSegment(text);
    if (full && !out.includes(full)) out.push(full);
    return out;
  },

  extractContentTokens(text) {
    const cleaned = this.cleanSegment(text);
    return new Set(
      cleaned.split(WHITESPACE_REGEX)
        .filter((tk) => tk && !PERSIAN_STOP_WORDS.has(tk))
    );
  },

  precomputeSemantic(text) {
    const normalized = this.normalizeQuiz(text);
    const core = this.cleanSegment(text);
    const compact = core.replace(/\u200c/g, '').replace(/ /g, '');
    const segs = this.extractSegments(text);
    const compactSegments = new Set(
      segs.map((s) => s.replace(/\u200c/g, '').replace(/ /g, '')).filter(Boolean)
    );
    const segmentTokenSets = segs.map((s) => new Set(
      s.split(WHITESPACE_REGEX)
        .filter((tk) => tk && !PERSIAN_STOP_WORDS.has(tk))
    )).filter((st) => st.size > 0);
    const contentTokens = new Set(
      core.split(WHITESPACE_REGEX)
        .filter((tk) => tk && !PERSIAN_STOP_WORDS.has(tk))
    );

    return { rawText: text, normalized, core, compact, compactSegments, segmentTokenSets, contentTokens };
  },

  arePrecomputedColliding(a, b) {
    if (a.normalized === b.normalized) return true;
    if (a.core && a.core === b.core) return true;
    if (a.compact && a.compact === b.compact) return true;
    if (a.compactSegments.size > 0 && setsEqual(a.compactSegments, b.compactSegments)) return true;

    for (const cA of a.compactSegments) {
      for (const cB of b.compactSegments) {
        if (cA === cB) return true;
        if (Math.min(cA.length, cB.length) >= 5 && (cA.includes(cB) || cB.includes(cA))) {
          return true;
        }
      }
    }

    for (const tA of a.segmentTokenSets) {
      for (const tB of b.segmentTokenSets) {
        if (setsEqual(tA, tB)) return true;
        if (setContainsAll(tB, tA) || setContainsAll(tA, tB)) return true;
        const inter = setIntersectionSize(tA, tB);
        const union = tA.size + tB.size - inter;
        if (union > 0 && inter >= 2 && (inter / union) >= 0.6) return true;
      }
    }

    if (a.contentTokens.size > 0 && b.contentTokens.size > 0) {
      if (setsEqual(a.contentTokens, b.contentTokens)) return true;
      if (setContainsAll(b.contentTokens, a.contentTokens) || setContainsAll(a.contentTokens, b.contentTokens)) return true;
      const inter = setIntersectionSize(a.contentTokens, b.contentTokens);
      const union = a.contentTokens.size + b.contentTokens.size - inter;
      if (union > 0 && inter >= 2 && (inter / union) >= 0.6) return true;
    }

    return false;
  },

  areSemanticallyColliding(textA, textB) {
    return this.arePrecomputedColliding(this.precomputeSemantic(textA), this.precomputeSemantic(textB));
  },

  levenshteinSimilarity(a, b) {
    if (a === b) return 1.0;
    if (!a.length || !b.length) return 0.0;
    let prev = new Int32Array(b.length + 1);
    let curr = new Int32Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 0; i < a.length; i++) {
      curr[0] = i + 1;
      for (let j = 0; j < b.length; j++) {
        const sub = prev[j] + (a[i] === b[j] ? 0 : 1);
        curr[j + 1] = Math.min(prev[j + 1] + 1, curr[j] + 1, sub);
      }
      const tmp = prev;
      prev = curr;
      curr = tmp;
    }
    const dist = prev[b.length];
    return 1.0 - clamp(dist / Math.max(a.length, b.length), 0.0, 1.0);
  },

  quizLexicalSimilarity(a, b) {
    const normA = this.normalizeQuiz(a);
    const normB = this.normalizeQuiz(b);
    if (normA === normB) return 1.0;
    const tA = new Set(normA.split(QUIZ_TOKEN_SPLIT).filter(Boolean));
    const tB = new Set(normB.split(QUIZ_TOKEN_SPLIT).filter(Boolean));
    let tokenSim;
    if (tA.size === 0 && tB.size === 0) tokenSim = 1.0;
    else if (tA.size === 0 || tB.size === 0) tokenSim = 0.0;
    else {
      const inter = setIntersectionSize(tA, tB);
      tokenSim = inter / (tA.size + tB.size - inter);
    }
    const levSim = this.levenshteinSimilarity(normA, normB);
    return clamp(tokenSim * 0.5 + levSim * 0.5, 0.0, 1.0);
  },

  entryTypeSimilarity(a, b) {
    if (a === b) return 1.0;
    if (PHRASE_GROUP.has(a) && PHRASE_GROUP.has(b)) return 0.9;
    if ((a === 'WORD' && PHRASE_GROUP.has(b)) || (b === 'WORD' && PHRASE_GROUP.has(a))) return 0.35;
    if ((a === 'SENTENCE' && PHRASE_GROUP.has(b)) || (b === 'SENTENCE' && PHRASE_GROUP.has(a))) return 0.35;
    return 0.0;
  },

  calculateConfusability({
    correctAnswer,
    candidateText,
    correctCategory = null,
    candidateCategory = null,
    correctEntryType = 'WORD',
    candidateEntryType = 'WORD',
    sameCategoryOverride = null,
  }) {
    const lexSim = this.quizLexicalSimilarity(correctAnswer, candidateText);
    const catMatch = sameCategoryOverride !== null
      ? (sameCategoryOverride ? 1.0 : 0.0)
      : (candidateCategory !== null && candidateCategory === correctCategory ? 1.0 : 0.0);
    const typeMatch = this.entryTypeSimilarity(correctEntryType, candidateEntryType);
    return clamp(lexSim * 0.55 + catMatch * 0.25 + typeMatch * 0.20, 0.0, 1.0);
  },

  rankCandidatesByLevel(quizLevel, candidates, scoreSelector, repeatPenaltySelector = () => 0.0) {
    const copy = [...candidates];
    if (quizLevel === 'BEGINNER') {
      return copy.sort((a, b) => (scoreSelector(a) + repeatPenaltySelector(a)) - (scoreSelector(b) + repeatPenaltySelector(b)));
    }
    if (quizLevel === 'PROFESSIONAL') {
      return copy.sort((a, b) => (scoreSelector(b) - repeatPenaltySelector(b)) - (scoreSelector(a) - repeatPenaltySelector(a)));
    }
    return copy.sort((a, b) =>
      (Math.abs(scoreSelector(a) - 0.52) + repeatPenaltySelector(a))
      - (Math.abs(scoreSelector(b) - 0.52) + repeatPenaltySelector(b))
    );
  },
};

// =============================================================================
// 6. AchievementCatalog & AchievementTierEvaluator (matches Enums.kt)
// =============================================================================

export const ACHIEVEMENT_CATEGORIES = [
  { id: 'VOCABULARY', titleFa: 'دایره واژگان' },
  { id: 'STREAK', titleFa: 'مداومت روزانه' },
  { id: 'RETENTION', titleFa: 'حافظه بلندمدت' },
  { id: 'HARD_WORDS', titleFa: 'فاتح واژگان سخت' },
  { id: 'QUIZ', titleFa: 'تسلط بر کوییز' },
];

export const TIER_META = {
  BRONZE: { rank: 1, titleFa: 'برنز', color: '#CD7F32' },
  SILVER: { rank: 2, titleFa: 'نقره', color: '#9E9E9E' },
  GOLD: { rank: 3, titleFa: 'طلا', color: '#FFB300' },
  PLATINUM: { rank: 4, titleFa: 'پلاتین', color: '#00B0FF' },
};

export const ACHIEVEMENT_CATALOG = [
  { id: 'FIRST_TEN_WORDS', category: 'VOCABULARY', tier: 'BRONZE', threshold: 250, titleFa: 'شروع دایره واژگان', descFa: 'مرور ۲۵۰ واژه متمایز' },
  { id: 'VOCABULARY_BUILDER', category: 'VOCABULARY', tier: 'SILVER', threshold: 1500, titleFa: 'واژه‌ساز', descFa: 'مرور ۱٬۵۰۰ واژه متمایز' },
  { id: 'VOCABULARY_MASTER', category: 'VOCABULARY', tier: 'GOLD', threshold: 5000, titleFa: 'استاد واژگان', descFa: 'مرور ۵٬۰۰۰ واژه متمایز' },
  { id: 'VOCABULARY_LEGEND', category: 'VOCABULARY', tier: 'PLATINUM', threshold: 10000, titleFa: 'افسانه واژگان', descFa: 'مرور ۱۰٬۰۰۰ واژه متمایز' },

  { id: 'STREAK_3_DAYS', category: 'STREAK', tier: 'BRONZE', threshold: 7, titleFa: 'شعله آغازین', descFa: '۷ روز مطالعه پیوسته' },
  { id: 'STREAK_7_DAYS', category: 'STREAK', tier: 'SILVER', threshold: 30, titleFa: 'عادت پایدار', descFa: '۳۰ روز مطالعه پیوسته' },
  { id: 'STREAK_30_DAYS', category: 'STREAK', tier: 'GOLD', threshold: 100, titleFa: 'اراده آهنین', descFa: '۱۰۰ روز مطالعه پیوسته' },
  { id: 'STREAK_100_DAYS', category: 'STREAK', tier: 'PLATINUM', threshold: 365, titleFa: 'یک سال بی‌وقفه', descFa: '۳۶۵ روز مطالعه پیوسته' },

  { id: 'LONG_TERM_MEMORY', category: 'RETENTION', tier: 'BRONZE', threshold: 250, titleFa: 'حافظه پایدار برنز', descFa: '۲۵۰ واژه در مرحله تثبیت‌شده' },
  { id: 'RETENTION_SILVER', category: 'RETENTION', tier: 'SILVER', threshold: 1500, titleFa: 'حافظه پایدار نقره', descFa: '۱٬۵۰۰ واژه در مرحله تثبیت‌شده' },
  { id: 'RETENTION_GOLD', category: 'RETENTION', tier: 'GOLD', threshold: 5000, titleFa: 'حافظه پایدار طلا', descFa: '۵٬۰۰۰ واژه در مرحله تثبیت‌شده' },
  { id: 'RETENTION_PLATINUM', category: 'RETENTION', tier: 'PLATINUM', threshold: 10000, titleFa: 'حافظه پایدار پلاتین', descFa: '۱۰٬۰۰۰ واژه در مرحله تثبیت‌شده' },

  { id: 'HARD_MASTER', category: 'HARD_WORDS', tier: 'BRONZE', threshold: 10, titleFa: 'مبارز واژگان سخت', descFa: 'تسلط بر ۱۰ واژه بسیار سخت' },
  { id: 'HARD_SILVER', category: 'HARD_WORDS', tier: 'SILVER', threshold: 50, titleFa: 'شکارچی چالش‌ها', descFa: 'تسلط بر ۵۰ واژه بسیار سخت' },
  { id: 'HARD_GOLD', category: 'HARD_WORDS', tier: 'GOLD', threshold: 150, titleFa: 'فرمانده دشواری‌ها', descFa: 'تسلط بر ۱۵۰ واژه بسیار سخت' },
  { id: 'HARD_PLATINUM', category: 'HARD_WORDS', tier: 'PLATINUM', threshold: 500, titleFa: 'اسطوره واژگان سخت', descFa: 'تسلط بر ۵۰۰ واژه بسیار سخت' },

  { id: 'QUIZ_ACE', category: 'QUIZ', tier: 'BRONZE', threshold: 5, titleFa: 'آغازگر کوییز', descFa: '۵ جلسه کوییز کامل بدون خطا' },
  { id: 'QUIZ_SILVER', category: 'QUIZ', tier: 'SILVER', threshold: 20, titleFa: 'دقیق و تیزهوش', descFa: '۲۰ جلسه کوییز کامل بدون خطا' },
  { id: 'QUIZ_GOLD', category: 'QUIZ', tier: 'GOLD', threshold: 50, titleFa: 'قهرمان آزمون', descFa: '۵۰ جلسه کوییز کامل بدون خطا' },
  { id: 'QUIZ_PLATINUM', category: 'QUIZ', tier: 'PLATINUM', threshold: 100, titleFa: 'استاد مطلق کوییز', descFa: '۱۰۰ جلسه کوییز کامل بدون خطا' },
];

export const AchievementTierEvaluator = {
  /**
   * @param {Array<{achievementId: string, progress: number, unlockedAt: number|null}>} records
   */
  getTieredGroups(records) {
    const map = new Map();
    for (const r of records || []) {
      map.set(r.achievementId, r);
    }

    return ACHIEVEMENT_CATEGORIES.map((cat) => {
      const items = ACHIEVEMENT_CATALOG
        .filter((a) => a.category === cat.id)
        .sort((a, b) => TIER_META[a.tier].rank - TIER_META[b.tier].rank);

      const unlocked = items.filter((a) => {
        const rec = map.get(a.id);
        return rec && rec.unlockedAt != null;
      });
      const highestUnlocked = unlocked.length > 0 ? unlocked[unlocked.length - 1] : null;
      const nextTarget = items.find((a) => {
        const rec = map.get(a.id);
        return !rec || rec.unlockedAt == null;
      }) || null;

      const isMaxLevel = nextTarget === null && highestUnlocked !== null;
      const displayAchievement = nextTarget || highestUnlocked || items[0];
      const rec = map.get(displayAchievement.id);

      return {
        category: cat,
        currentTier: highestUnlocked ? highestUnlocked.tier : null,
        nextTier: nextTarget ? nextTarget.tier : null,
        displayAchievement,
        currentProgress: rec ? Number(rec.progress || 0) : 0,
        targetThreshold: displayAchievement.threshold,
        isMaxLevel,
      };
    });
  },
};
