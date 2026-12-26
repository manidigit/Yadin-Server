/**
 * Compatibility barrel for Yadin domain algorithms.
 *
 * Each algorithm now lives in its own single-responsibility, language-agnostic
 * module under web/js/domain/. Existing callers importing from algorithms.js
 * continue working unchanged.
 */

export { LearningTransition } from './learningTransition.js';
export { Sm2Quality, Sm2Algorithm } from './sm2Algorithm.js';
export { FsrsCardState, FsrsRating, FsrsAlgorithm } from './fsrsAlgorithm.js';
export { DifficultyCalculator } from './difficultyCalculator.js';
export { QuizDistractorScorer } from './quizDistractorScorer.js';
export {
  ACHIEVEMENT_CATEGORIES,
  TIER_META,
  ACHIEVEMENT_CATALOG,
  AchievementTierEvaluator,
} from './achievements.js';
export {
  LanguageRegistry,
  getLanguageProfile,
  mergeConceptContents,
  registerLanguageProfile,
  resolveDirectionPair,
} from './languageProfile.js';
