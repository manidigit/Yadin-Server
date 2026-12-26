/**
 * Generic adaptive difficulty transition calculator (independent of language/direction).
 */

import { clamp } from './mathUtils.js';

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
