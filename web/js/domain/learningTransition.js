/**
 * Generic Leitner learning stage transition algorithm (independent of language/direction).
 */

import { addDays, todayDayString } from './clock.js';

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
