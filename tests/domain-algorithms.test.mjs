import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { buildReviewSession, selectWithPrioritySplit } from '../web/js/core/reviewEngine.js';
import { indexLearningGroups, relatedScores } from '../web/js/domain/learningGroups.js';
import { LEARNING_GROUPS } from '../web/js/domain/learningGroupCatalog.js';
import {
  deduplicateConceptRelations,
  orderRelatedReview,
  relationScore,
  studySections,
} from '../web/js/domain/relatedReview.js';
import {
  normalizeForSearch,
} from '../web/js/domain/spanishMorphology.js';
import { CORRECTION_018_BUNDLE } from '../web/js/domain/correction018Data.js';
import {
  isModifiedDifficultyState,
  isPracticedLearningState,
  looseSpanishMatch,
  planCorrectionCopies,
} from '../web/js/domain/correctionPlanner.js';
import {
  ReviewAction,
  extractSecondTextToNote,
  isStrictGrammarPosTag,
  validateVocabularyRecord,
} from '../web/js/domain/fieldValidation.js';
import {
  readCsvVocabulary,
  readJsonVocabulary,
  readVocabularyFile,
  readXlsxVocabulary,
} from '../web/js/domain/fileReaders.js';

import {
  addDays,
  daysBetween,
  isDue,
  calculateStreakDays,
  uuidV4,
} from '../web/js/domain/clock.js';

import {
  LearningTransition,
  Sm2Quality,
  Sm2Algorithm,
  FsrsCardState,
  FsrsRating,
  FsrsAlgorithm,
  DifficultyCalculator,
  QuizDistractorScorer,
  ACHIEVEMENT_CATALOG,
  AchievementTierEvaluator,
} from '../web/js/domain/algorithms.js';

import {
  canonicalKey,
  classifyEntry,
  deduplicatePersianTranslations,
  normalizePersianTranslation,
  normalizeSpanishPunctuation,
  parseVocabularyText,
  splitOutsideParens,
} from '../web/js/domain/vocabularyParser.js';

import {
  analyzeSpanishHeadword,
  buildAuditExecutionPlan,
  cleanAndExtractWord,
  hasPersianTranslationOverlap,
  isFalseSpanishGenderPair,
  scanVocabularyForAudit,
} from '../web/js/domain/vocabularyAudit.js';

import {
  CALIBRATED_DIFFICULTY_MAP,
  analyzeGlobalDifficultyCalibration,
  countSpanishWords,
  evaluateConceptCalibration,
} from '../web/js/domain/vocabularyDifficultyAudit.js';

import { pilotStage } from '../web/js/domain/priorityPilot.js';
import {
  evaluateWebEntitlement,
  resolveEffectiveQuotaTimeZone,
  formatQuotaDay,
  buildPracticedConceptSet,
  isConceptEntitled,
  countUsedBasicReviewsToday,
  getRemainingDailyQuota,
  classifyReviewStopReason,
  resolveEffectiveDailyCap,
} from '../web/js/domain/subscriptionEntitlement.js';
import { computeReviewSetupCounts } from '../web/js/ui/reviewViews.js';
import { isFormDirty, snapshotFormValues } from '../web/js/ui/adminDirectory.js';

// =============================================================================
// 1. ClockAndDayMath
// =============================================================================
test('ClockAndDayMath: addDays, daysBetween, isDue, and streak calculation', () => {
  assert.equal(addDays('2026-11-28', 7), '2026-12-05');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29'); // leap year
  assert.equal(daysBetween('2026-11-20', '2026-11-28'), 8);
  assert.equal(daysBetween('2026-11-28', '2026-11-20'), -8);

  assert.equal(isDue('2026-11-28', '2026-11-28'), true);
  assert.equal(isDue('2026-11-27', '2026-11-28'), true);
  assert.equal(isDue('2026-11-29', '2026-11-28'), false);
  assert.equal(isDue(null, '2026-11-28'), false);

  // Streak ignores future dates and counts consecutive days ending today or yesterday
  assert.equal(
    calculateStreakDays(['2026-12-02', '2026-11-28', '2026-11-27', '2026-11-26', '2026-11-24'], '2026-11-28'),
    3
  );
  assert.equal(
    calculateStreakDays(['2026-11-27', '2026-11-26'], '2026-11-28'),
    2
  );
  assert.equal(
    calculateStreakDays(['2026-11-25', '2026-11-24'], '2026-11-28'),
    0
  );

  const id = uuidV4();
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

// =============================================================================
// 2. LearningTransition (Leitner)
// =============================================================================
test('LearningTransition: exact stage promotion and reset rules', () => {
  const today = '2026-11-28';

  assert.deepEqual(LearningTransition.calculateNextStage('DAILY', true, today), {
    newStage: 'WEEKLY',
    nextReviewDay: '2026-12-05',
  });
  assert.deepEqual(LearningTransition.calculateNextStage('WEEKLY', true, today), {
    newStage: 'MONTHLY',
    nextReviewDay: '2026-12-28',
  });
  assert.deepEqual(LearningTransition.calculateNextStage('MONTHLY', true, today), {
    newStage: 'LEARNED',
    nextReviewDay: null,
  });
  assert.deepEqual(LearningTransition.calculateNextStage('LEARNED', true, today), {
    newStage: 'LEARNED',
    nextReviewDay: null,
  });

  for (const stage of ['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED']) {
    assert.deepEqual(LearningTransition.calculateNextStage(stage, false, today), {
      newStage: 'DAILY',
      nextReviewDay: '2026-11-29',
    });
  }
});

// =============================================================================
// 3. Sm2Algorithm
// =============================================================================
test('Sm2Algorithm: first review, subsequent reviews, EF floor, monotonicity, and stage mapping', () => {
  const today = '2026-11-28';
  const fresh = { repetitions: 0, easinessFactor: 2.5, intervalDays: 0 };

  const previews0 = Sm2Algorithm.previewIntervals(fresh, today);
  assert.deepEqual(previews0, { againDays: 1, hardDays: 1, goodDays: 2, easyDays: 4 });

  const rGood1 = Sm2Algorithm.calculateNextReview(fresh, Sm2Quality.GOOD, today);
  assert.equal(rGood1.nextState.repetitions, 1);
  assert.equal(rGood1.nextState.intervalDays, 2);
  assert.equal(rGood1.nextState.easinessFactor, 2.5);
  assert.equal(rGood1.mappedStage, 'DAILY');
  assert.equal(rGood1.nextReviewDay, '2026-11-30');

  const rGood2 = Sm2Algorithm.calculateNextReview(rGood1.nextState, Sm2Quality.GOOD, '2026-11-30');
  assert.equal(rGood2.nextState.repetitions, 2);
  assert.equal(rGood2.nextState.intervalDays, 6);
  assert.equal(rGood2.mappedStage, 'WEEKLY');

  // Monotonicity on mature card: again <= hard < good < easy
  const p2 = Sm2Algorithm.previewIntervals(rGood2.nextState, '2026-12-06');
  assert.equal(p2.againDays, 1);
  assert.ok(p2.againDays <= p2.hardDays);
  assert.ok(p2.hardDays < p2.goodDays);
  assert.ok(p2.goodDays < p2.easyDays);

  // EF floor at 1.3 after repeated lapses
  let state = { repetitions: 3, easinessFactor: 1.35, intervalDays: 15 };
  for (let i = 0; i < 5; i++) {
    state = Sm2Algorithm.calculateNextReview(state, Sm2Quality.AGAIN, today).nextState;
  }
  assert.equal(state.easinessFactor, 1.3);
  assert.equal(state.repetitions, 0);
  assert.equal(state.intervalDays, 1);

  // Cross-algorithm bridge (resolveEffectiveState from FSRS stability or Leitner stage)
  const bridgedFsrs = Sm2Algorithm.resolveEffectiveState(
    { repetitions: 0, easinessFactor: 2.5, intervalDays: 0 },
    'WEEKLY',
    '2026-11-20',
    35.2
  );
  assert.equal(bridgedFsrs.intervalDays, 35);
  assert.equal(bridgedFsrs.repetitions, 3);

  const bridgedLeitner = Sm2Algorithm.resolveEffectiveState(
    { repetitions: 0, easinessFactor: 2.5, intervalDays: 0 },
    'MONTHLY',
    '2026-11-20',
    0
  );
  assert.equal(bridgedLeitner.intervalDays, 30);
  assert.equal(bridgedLeitner.repetitions, 3);

  assert.equal(Sm2Algorithm.mapIntervalToStage(60, 4), 'LEARNED');
});

// =============================================================================
// 4. FsrsAlgorithm (FSRS-4.5 / FSRS-5)
// =============================================================================
test('FsrsAlgorithm: initial review, recall/forget transitions, retrievability, and monotonicity', () => {
  const today = '2026-11-28';
  const fresh = {
    stability: 0,
    difficulty: 5.0,
    reps: 0,
    lapses: 0,
    state: FsrsCardState.NEW,
  };

  // First review previews must be strictly ordered again <= hard < good < easy
  const p0 = FsrsAlgorithm.previewIntervals(fresh, null, today, 0.90);
  assert.equal(p0.againDays, 1);
  assert.ok(p0.againDays <= p0.hardDays);
  assert.ok(p0.hardDays < p0.goodDays);
  assert.ok(p0.goodDays < p0.easyDays);
  assert.ok(p0.easyDays >= 4);

  // First GOOD review sets reps=1, state=REVIEW, stability ~= 3.70
  const firstGood = FsrsAlgorithm.calculateNextReview(fresh, FsrsRating.GOOD, null, today, 0.90);
  assert.equal(firstGood.nextState.reps, 1);
  assert.equal(firstGood.nextState.lapses, 0);
  assert.equal(firstGood.nextState.state, FsrsCardState.REVIEW);
  assert.equal(firstGood.nextState.difficulty, 5.0);
  assert.ok(firstGood.nextState.stability >= 3.7);
  assert.equal(firstGood.nextReviewDay, addDays(today, firstGood.intervalDays));

  // Retrievability at elapsed=0 is 1.0, at elapsed=stability is ~0.90
  assert.equal(FsrsAlgorithm.calculateRetrievability(0, 10), 1.0);
  const rAtS = FsrsAlgorithm.calculateRetrievability(10, 10);
  assert.ok(Math.abs(rAtS - 0.9) < 0.005, `Expected R(S,S) ~= 0.90, got ${rAtS}`);

  // Subsequent recall increases stability and preserves strict ordering
  const nextDay = addDays(today, firstGood.intervalDays);
  const p1 = FsrsAlgorithm.previewIntervals(firstGood.nextState, today, nextDay, 0.90);
  assert.equal(p1.againDays, 1);
  assert.ok(p1.hardDays < p1.goodDays);
  assert.ok(p1.goodDays < p1.easyDays);

  const recallGood = FsrsAlgorithm.calculateNextReview(firstGood.nextState, FsrsRating.GOOD, today, nextDay, 0.90);
  assert.ok(recallGood.nextState.stability > firstGood.nextState.stability);
  assert.equal(recallGood.nextState.reps, 2);

  // Subsequent forget (AGAIN) increments lapses, enters RELEARNING, reduces stability
  const lapse = FsrsAlgorithm.calculateNextReview(recallGood.nextState, FsrsRating.AGAIN, nextDay, addDays(nextDay, 5), 0.90);
  assert.equal(lapse.nextState.lapses, 1);
  assert.equal(lapse.nextState.state, FsrsCardState.RELEARNING);
  assert.equal(lapse.intervalDays, 1);
  assert.ok(lapse.nextState.stability <= recallGood.nextState.stability);

  // Higher desired retention produces shorter or equal intervals
  const iv90 = FsrsAlgorithm.calculateIntervalDays(20, 0.90);
  const iv95 = FsrsAlgorithm.calculateIntervalDays(20, 0.95);
  assert.ok(iv95 < iv90);

  // resolveEffectiveState bridges SM-2 history cleanly
  const bridged = FsrsAlgorithm.resolveEffectiveState(fresh, 'WEEKLY', '2026-11-20', 14, 3);
  assert.equal(bridged.stability, 14);
  assert.equal(bridged.reps, 3);
  assert.equal(bridged.state, FsrsCardState.REVIEW);
});

// =============================================================================
// 5. DifficultyCalculator
// =============================================================================
test('DifficultyCalculator: promotion, demotion, hard rating, and monotonic hasReachedVeryHard', () => {
  // 3 consecutive wrongs promote EASY -> MEDIUM -> HARD -> VERY_HARD
  let d = { newDifficulty: 'EASY', consecutiveCorrect: 0, consecutiveWrong: 0, hasReachedVeryHard: false };
  for (let i = 0; i < 3; i++) {
    d = DifficultyCalculator.updateDifficulty(d.newDifficulty, d.consecutiveCorrect, d.consecutiveWrong, d.hasReachedVeryHard, false, 3);
  }
  assert.equal(d.newDifficulty, 'MEDIUM');
  assert.equal(d.hasReachedVeryHard, false);

  for (let i = 0; i < 6; i++) {
    d = DifficultyCalculator.updateDifficulty(d.newDifficulty, d.consecutiveCorrect, d.consecutiveWrong, d.hasReachedVeryHard, false, 3);
  }
  assert.equal(d.newDifficulty, 'VERY_HARD');
  assert.equal(d.hasReachedVeryHard, true);

  // 3 consecutive corrects demote VERY_HARD -> HARD while keeping hasReachedVeryHard = true forever
  for (let i = 0; i < 3; i++) {
    d = DifficultyCalculator.updateDifficulty(d.newDifficulty, d.consecutiveCorrect, d.consecutiveWrong, d.hasReachedVeryHard, true, 3);
  }
  assert.equal(d.newDifficulty, 'HARD');
  assert.equal(d.hasReachedVeryHard, true);

  // Hard rating on HARD stays HARD; on VERY_HARD counts toward demotion
  const hardOnHard = DifficultyCalculator.updateDifficultyForHardRating('HARD', 1, 2, true, 3);
  assert.equal(hardOnHard.newDifficulty, 'HARD');
  assert.equal(hardOnHard.consecutiveCorrect, 1);
  assert.equal(hardOnHard.consecutiveWrong, 0);
  assert.equal(hardOnHard.hasReachedVeryHard, true);

  const hardOnVeryHard = DifficultyCalculator.updateDifficultyForHardRating('VERY_HARD', 2, 0, true, 3);
  assert.equal(hardOnVeryHard.newDifficulty, 'HARD');
  assert.equal(hardOnVeryHard.hasReachedVeryHard, true);
});

// =============================================================================
// 6. QuizDistractorScorer
// =============================================================================
test('QuizDistractorScorer: Persian semantic collision, 55/25/20 confusability, and level ranking', () => {
  // Arabic/Persian normalization + grammar clarifier stripping + plural stemming
  assert.equal(QuizDistractorScorer.areSemanticallyColliding('دوست (برای مؤنث)', 'دوست'), true);
  assert.equal(QuizDistractorScorer.areSemanticallyColliding('کتاب‌ها', 'كتاب'), true);
  assert.equal(QuizDistractorScorer.areSemanticallyColliding('می‌روم', 'می روم'), true);
  assert.equal(QuizDistractorScorer.areSemanticallyColliding('خانه', 'درخت'), false);

  // 55/25/20 confusability weights
  const highScore = QuizDistractorScorer.calculateConfusability({
    correctAnswer: 'خانه',
    candidateText: 'خامه',
    correctCategory: 'cat-1',
    candidateCategory: 'cat-1',
    correctEntryType: 'WORD',
    candidateEntryType: 'WORD',
  });
  const lowScore = QuizDistractorScorer.calculateConfusability({
    correctAnswer: 'خانه',
    candidateText: 'دانشگاه بزرگ شهر',
    correctCategory: 'cat-1',
    candidateCategory: 'cat-2',
    correctEntryType: 'WORD',
    candidateEntryType: 'SENTENCE',
  });
  assert.ok(highScore > 0.65, `Expected high confusability, got ${highScore}`);
  assert.ok(lowScore < 0.25, `Expected low confusability, got ${lowScore}`);

  // Ranking by quiz level: BEGINNER (lowest first), NORMAL (closest to 0.52), PROFESSIONAL (highest first)
  const pool = [
    { id: 'low', score: 0.12 },
    { id: 'mid', score: 0.53 },
    { id: 'high', score: 0.91 },
  ];
  assert.deepEqual(
    QuizDistractorScorer.rankCandidatesByLevel('BEGINNER', pool, (c) => c.score).map((c) => c.id),
    ['low', 'mid', 'high']
  );
  assert.deepEqual(
    QuizDistractorScorer.rankCandidatesByLevel('NORMAL', pool, (c) => c.score).map((c) => c.id),
    ['mid', 'high', 'low']
  );
  assert.deepEqual(
    QuizDistractorScorer.rankCandidatesByLevel('PROFESSIONAL', pool, (c) => c.score).map((c) => c.id),
    ['high', 'mid', 'low']
  );

  // Idempotent stemPersian & extractContentTokens/precomputeSemantic parity
  for (const w of ['مهربانی', 'مهربان', 'مهربانان', 'کتاب‌ها', 'کتاب‌های', 'کتاب‌هایی', 'دوست', 'دوستان', 'دوستانی', 'بهترین', 'بهتر']) {
    const once = QuizDistractorScorer.stemPersian(w);
    const twice = QuizDistractorScorer.stemPersian(once);
    assert.equal(twice, once, `stemPersian must be idempotent for ${w}`);
    assert.deepEqual(QuizDistractorScorer.extractContentTokens(w), QuizDistractorScorer.precomputeSemantic(w).contentTokens);
  }
  assert.equal(QuizDistractorScorer.stemPersian('مهربانی'), QuizDistractorScorer.stemPersian('مهربان'));
  assert.equal(QuizDistractorScorer.stemPersian('مهربانی'), QuizDistractorScorer.stemPersian('مهربانان'));
  assert.equal(QuizDistractorScorer.areSemanticallyColliding('مهربانی', 'مهربان'), true);
  assert.equal(QuizDistractorScorer.areSemanticallyColliding('مهربانی', 'مهربانان'), true);
  assert.equal(QuizDistractorScorer.areSemanticallyColliding('دوستانی', 'دوست'), true);
});

// =============================================================================
// 7. AchievementTierEvaluator
// =============================================================================
test('AchievementTierEvaluator: 20 achievements across 5 tiered categories', () => {
  assert.equal(ACHIEVEMENT_CATALOG.length, 20);

  const groups = AchievementTierEvaluator.getTieredGroups([
    { achievementId: 'FIRST_TEN_WORDS', progress: 300, unlockedAt: 1700000000000 },
    { achievementId: 'VOCABULARY_BUILDER', progress: 300, unlockedAt: null },
    { achievementId: 'QUIZ_ACE', progress: 100, unlockedAt: 1700000000000 },
    { achievementId: 'QUIZ_SILVER', progress: 100, unlockedAt: 1700000000000 },
    { achievementId: 'QUIZ_GOLD', progress: 100, unlockedAt: 1700000000000 },
    { achievementId: 'QUIZ_PLATINUM', progress: 100, unlockedAt: 1700000000000 },
  ]);

  assert.equal(groups.length, 5);

  const vocab = groups.find((g) => g.category.id === 'VOCABULARY');
  assert.equal(vocab.currentTier, 'BRONZE');
  assert.equal(vocab.nextTier, 'SILVER');
  assert.equal(vocab.displayAchievement.id, 'VOCABULARY_BUILDER');
  assert.equal(vocab.isMaxLevel, false);

  const quiz = groups.find((g) => g.category.id === 'QUIZ');
  assert.equal(quiz.currentTier, 'PLATINUM');
  assert.equal(quiz.nextTier, null);
  assert.equal(quiz.isMaxLevel, true);

  const streak = groups.find((g) => g.category.id === 'STREAK');
  assert.equal(streak.currentTier, null);
  assert.equal(streak.nextTier, 'BRONZE');
  assert.equal(streak.displayAchievement.id, 'STREAK_3_DAYS');
});

// =============================================================================
// 8. YadinSyncManager Hardening (AUD-08, AUD-13, AUD-14, AUD-19, AUD-20, AUD-30, AUD-31)
// =============================================================================
test('YadinSyncManager: O(1) version/id update for all 7 entities, prePushCursor echo-pull skip, quarantine, and non-destructive personal diff', async () => {
  const { YadinSyncManager } = await import('../web/js/core/sync.js');

  const stores = new Map();
  const meta = new Map();
  let pendingOps = [];

  const getStoreMap = (storeName, userId) => {
    const k = `${storeName}:${userId}`;
    if (!stores.has(k)) stores.set(k, new Map());
    return stores.get(k);
  };

  const mockDb = {
    getMeta: async (k, fallback = null) => (meta.has(k) ? meta.get(k) : fallback),
    setMeta: async (k, v) => { meta.set(k, v); },
    getUserRecord: async (storeName, userId, recordKey) => getStoreMap(storeName, userId).get(recordKey) || null,
    putUserRecord: async (storeName, userId, recordKey, data) => { getStoreMap(storeName, userId).set(recordKey, data); },
    putUserRecordsBatch: async (storeName, userId, records, keyFn) => {
      const m = getStoreMap(storeName, userId);
      for (const r of records) m.set(keyFn(r), r);
    },
    deleteUserRecord: async (storeName, userId, recordKey) => { getStoreMap(storeName, userId).delete(recordKey); },
    getUserRecords: async (storeName, userId) => Array.from(getStoreMap(storeName, userId).values()),
    getPendingSyncOps: async (userId) => pendingOps.filter((o) => o.userId === userId),
    removePendingSyncOps: async (_userId, ids) => {
      const idSet = new Set(ids);
      pendingOps = pendingOps.filter((o) => !idSet.has(o.operationId));
    },
  };

  const userId = 'user-1';
  await mockDb.putUserRecord('learningStates', userId, 'c1:NORMAL', { id: 'client-ls-1', conceptId: 'c1', direction: 'NORMAL', version: 1 });
  await mockDb.putUserRecord('difficultyStates', userId, 'c1:NORMAL', { id: 'client-ds-1', conceptId: 'c1', direction: 'NORMAL', version: 1 });
  await mockDb.putUserRecord('reviewSessions', userId, 'sess-1', { id: 'sess-1', status: 'ACTIVE', version: 1 });
  await mockDb.putUserRecord('reviewSessionItems', userId, 'sess-1:0', { id: 'sess-1:0', sessionId: 'sess-1', position: 0, version: 1 });
  await mockDb.putUserRecord('achievements', userId, 'FIRST_TEN_WORDS', { achievementId: 'FIRST_TEN_WORDS', progress: 10, version: 1 });
  await mockDb.putUserRecord('settings', userId, 'themeId', { key: 'themeId', value: 'ocean', version: 1 });
  await mockDb.putUserRecord('personalConcepts', userId, 'pc-1', { id: 'pc-1', entryType: 'WORD', version: 1 });
  await mockDb.putUserRecord('personalConcepts', userId, 'pc-stale', { id: 'pc-stale', entryType: 'WORD', version: 1 });

  await mockDb.setMeta(`sync_cursor:${userId}`, 10);

  pendingOps = [
    { operationId: 'op-ls', userId, entityType: 'learning_state', entityId: 'client-ls-1', operation: 'upsert', baseVersion: 1, payload: { conceptId: 'c1', direction: 'NORMAL' } },
    { operationId: 'op-ds', userId, entityType: 'difficulty_state', entityId: 'client-ds-1', operation: 'upsert', baseVersion: 1, payload: { conceptId: 'c1', direction: 'NORMAL' } },
    { operationId: 'op-rs', userId, entityType: 'review_session', entityId: 'sess-1', operation: 'upsert', baseVersion: 1, payload: { id: 'sess-1' } },
    { operationId: 'op-rsi', userId, entityType: 'review_session_item', entityId: 'sess-1:0', operation: 'upsert', baseVersion: 1, payload: { sessionId: 'sess-1', position: 0 } },
    { operationId: 'op-ach', userId, entityType: 'achievement', entityId: 'FIRST_TEN_WORDS', operation: 'upsert', baseVersion: 1, payload: { achievementId: 'FIRST_TEN_WORDS' } },
    { operationId: 'op-set', userId, entityType: 'user_setting', entityId: 'themeId', operation: 'upsert', baseVersion: 1, payload: { key: 'themeId' } },
    { operationId: 'op-pc', userId, entityType: 'personal_concept', entityId: 'pc-1', operation: 'upsert', baseVersion: 1, payload: { id: 'pc-1' } },
    { operationId: 'op-bad', userId, entityType: 'learning_state', entityId: 'bad-1', operation: 'upsert', baseVersion: 1, payload: {} },
  ];

  const mockApi = {
    syncPush: async () => ({
      prePushCursor: 10,
      latestCursor: 17,
      results: [
        { operationId: 'op-ls', status: 'applied', entityType: 'learning_state', entityId: 'server-ls-canonical', version: 4 },
        { operationId: 'op-ds', status: 'duplicate', entityType: 'difficulty_state', entityId: 'server-ds-canonical', version: 3 },
        { operationId: 'op-rs', status: 'applied', entityType: 'review_session', entityId: 'sess-1', version: 2 },
        { operationId: 'op-rsi', status: 'applied', entityType: 'review_session_item', entityId: 'server-rsi-1', version: 2 },
        { operationId: 'op-ach', status: 'applied', entityType: 'achievement', entityId: 'FIRST_TEN_WORDS', version: 5 },
        { operationId: 'op-set', status: 'applied', entityType: 'user_setting', entityId: 'themeId', version: 6 },
        { operationId: 'op-pc', status: 'applied', entityType: 'personal_concept', entityId: 'pc-1', version: 2 },
        { operationId: 'op-bad', status: 'rejected', entityType: 'learning_state', entityId: 'bad-1', code: 'VALIDATION_ERROR', message: 'Missing conceptId' },
      ],
    }),
    listMyCategories: async () => ({ items: [{ id: 'pcat-1', name: 'سفر', scope: 'personal' }] }),
    listPersonalVocabulary: async () => ({ items: [{ id: 'pc-1', entryType: 'WORD', version: 2 }] }),
  };

  const syncMgr = new YadinSyncManager(mockApi, mockDb);
  await syncMgr.pushPendingOperations(userId);

  // Verify O(1) version & canonical id update across all 7 mutable entities (AUD-19, AUD-31)
  const ls = await mockDb.getUserRecord('learningStates', userId, 'c1:NORMAL');
  assert.equal(ls.version, 4);
  assert.equal(ls.id, 'server-ls-canonical');

  const ds = await mockDb.getUserRecord('difficultyStates', userId, 'c1:NORMAL');
  assert.equal(ds.version, 3);
  assert.equal(ds.id, 'server-ds-canonical');

  assert.equal((await mockDb.getUserRecord('reviewSessions', userId, 'sess-1')).version, 2);
  const rsi = await mockDb.getUserRecord('reviewSessionItems', userId, 'sess-1:0');
  assert.equal(rsi.version, 2);
  assert.equal(rsi.id, 'server-rsi-1');
  assert.equal((await mockDb.getUserRecord('achievements', userId, 'FIRST_TEN_WORDS')).version, 5);
  assert.equal((await mockDb.getUserRecord('settings', userId, 'themeId')).version, 6);
  assert.equal((await mockDb.getUserRecord('personalConcepts', userId, 'pc-1')).version, 2);

  // Verify Echo-Pull cursor advancement (AUD-20)
  assert.equal(await mockDb.getMeta(`sync_cursor:${userId}`), 17);

  // Verify Quarantine of rejected op (AUD-08)
  const quarantined = await mockDb.getMeta(`sync_quarantined_ops:${userId}`, []);
  assert.equal(quarantined.length, 1);
  assert.equal(quarantined[0].operationId, 'op-bad');
  assert.equal(quarantined[0].code, 'VALIDATION_ERROR');

  // Verify non-destructive diff upsert in syncPersonalVocabulary removes stale items after fetch succeeds (AUD-30)
  await syncMgr.syncPersonalVocabulary(userId);
  const remainingPersonal = await mockDb.getUserRecords('personalConcepts', userId);
  assert.equal(remainingPersonal.length, 1);
  assert.equal(remainingPersonal[0].id, 'pc-1');
});

// =============================================================================
// 9. VocabularyParser (Android VocabularyParser.kt + TextUtilities.kt parity)
// =============================================================================
test('VocabularyParser: user 9-word multi-line batch parses cleanly with 0 warnings and intact parenthetical commas', () => {
  const sample = `
el desempleo
بیکاری
عدم اشتغال یا نداشتن کار

el paro
بیکاری
توقف یا تعطیلی کار
اعتصاب کارگری یا صنفی
مستمری یا بیمه بیکاری (در کاربرد روزمره اسپانیا)
ایست یا توقف حرکت

la planilla
برگه یا فرم اداری
جدول یا لیست چاپی
فهرست کارکنان یا لیست حقوق و دستمزد
الگو یا شابلون

el formulario
فرم
پرسشنامه
برگه ثبت اطلاعات
مجموعه فرمول‌ها (در ریاضیات و علوم)

mínima
حداقل
کمینه
ناچیز یا بسیار اندک
پایین‌ترین دمای روز
حداقل سرعت مجاز در رانندگی

de seguridad
ایمنی
حفاظتی
امنیتی
مربوط به تجهیزات ایمنی خودرو و جاده (مانند کمربند، کیسه هوا یا فاصله ایمنی)

de inflado
باد کردن
تورم یا پر شدن از هوا
مربوط به فشار باد و پمپ باد لاستیک خودرو

asimilado de moto
هم‌تراز با موتورسیکلت
هم‌ردیف یا معادل موتورسیکلت در طبقه‌بندی وسائل نقلیه

derivado de moto
مشتق‌شده از موتورسیکلت
ساخته‌شده بر پایه ساختار یا طراحی موتورسیکلت
`;

  const result = parseVocabularyText(sample);
  assert.equal(result.warnings.length, 0);
  assert.equal(result.entries.length, 9);

  assert.equal(result.entries[0].sourceText, 'el desempleo');
  assert.deepEqual(result.entries[0].translations, ['بیکاری', 'عدم اشتغال یا نداشتن کار']);
  assert.equal(result.entries[0].entryType, 'WORD');

  assert.equal(result.entries[1].sourceText, 'el paro');
  assert.equal(result.entries[1].translations.length, 5);
  assert.equal(result.entries[1].translations[3], 'مستمری یا بیمه بیکاری (در کاربرد روزمره اسپانیا)');

  assert.equal(result.entries[4].sourceText, 'mínima');
  assert.equal(result.entries[4].translations.length, 5);
  assert.equal(result.entries[4].entryType, 'WORD');

  // Comma inside parentheses MUST NOT split the translation
  const deSeguridad = result.entries[5];
  assert.equal(deSeguridad.sourceText, 'de seguridad');
  assert.equal(deSeguridad.translations.length, 4);
  assert.equal(
    deSeguridad.translations[3],
    'مربوط به تجهیزات ایمنی خودرو و جاده (مانند کمربند، کیسه هوا یا فاصله ایمنی)'
  );
  assert.equal(deSeguridad.entryType, 'PHRASE');

  assert.equal(result.entries[7].sourceText, 'asimilado de moto');
  assert.equal(result.entries[7].entryType, 'PHRASE');
  assert.equal(result.entries[8].sourceText, 'derivado de moto');
  assert.equal(result.entries[8].translations.length, 2);
});

test('VocabularyParser: inline delimiters, reversed pairs, parenthetical format, numbering, comments, breakdowns, and notes', () => {
  const mixed = `
# Header comment
---
1. aprovechar - بهره بردن، غنیمت شمردن
2) lograr : دست یافتن / موفق شدن
3. desarrollo = توسعه، پیشرفت
entrenar -> تمرین کردن
correr → دویدن
casa (خانه، منزل)
درخت - el árbol
caminar\tقدم زدن، پیاده‌روی کردن
nube, ابر، مه
nota: مثال کاربردی در جمله
---
el banco de madera
نیمکت چوبی
- banco: نیمکت
- madera: چوب
`;

  const res = parseVocabularyText(mixed);
  assert.equal(res.warnings.length, 0);
  assert.equal(res.entries.length, 10);

  assert.equal(res.entries[0].sourceText, 'aprovechar');
  assert.deepEqual(res.entries[0].translations, ['بهره بردن', 'غنیمت شمردن']);

  assert.equal(res.entries[1].sourceText, 'lograr');
  assert.deepEqual(res.entries[1].translations, ['دست یافتن', 'موفق شدن']);

  assert.equal(res.entries[2].sourceText, 'desarrollo');
  assert.deepEqual(res.entries[2].translations, ['توسعه', 'پیشرفت']);

  assert.equal(res.entries[5].sourceText, 'casa');
  assert.deepEqual(res.entries[5].translations, ['خانه', 'منزل']);

  // Reversed Persian - Spanish pair
  assert.equal(res.entries[6].sourceText, 'el árbol');
  assert.deepEqual(res.entries[6].translations, ['درخت']);

  // TSV & CSV + trailing note attached to previous entry
  assert.equal(res.entries[7].sourceText, 'caminar');
  assert.deepEqual(res.entries[7].translations, ['قدم زدن', 'پیاده‌روی کردن']);

  assert.equal(res.entries[8].sourceText, 'nube');
  assert.deepEqual(res.entries[8].translations, ['ابر', 'مه']);
  assert.equal(res.entries[8].note, 'مثال کاربردی در جمله');

  // Bulleted sub-breakdowns fold into the active entry's breakdowns + note (Android Spec Rule 4)
  assert.equal(res.entries[9].sourceText, 'el banco de madera');
  assert.equal(res.entries[9].breakdowns.length, 2);
  assert.match(res.entries[9].note, /banco: نیمکت/);
});

test('VocabularyParser: Persian lines with colons, notes, orphan warnings, and text utilities parity', () => {
  const input = `
el bulto
توده یا برآمدگی
در رانندگی و خودرو: هر جسم یا بسته برآمده روی باربند

¿Cómo estás?
حالت چطور است؟
توضیح: پرسش محاوره‌ای برای احوال‌پرسی

palabra sin traducción
`;

  const res = parseVocabularyText(input);
  assert.equal(res.entries.length, 3);
  assert.equal(res.entries[0].sourceText, 'el bulto');
  assert.deepEqual(res.entries[0].translations, [
    'توده یا برآمدگی',
    'در رانندگی و خودرو: هر جسم یا بسته برآمده روی باربند',
  ]);

  assert.equal(res.entries[1].sourceText, '¿Cómo estás?');
  assert.equal(res.entries[1].entryType, 'SENTENCE');
  assert.equal(res.entries[1].note, 'پرسش محاوره‌ای برای احوال‌پرسی');

  assert.equal(res.entries[2].sourceText, 'palabra sin traducción');
  assert.equal(res.entries[2].translations.length, 0);

  // Expect ORPHAN_SOURCE warning for entry without translation
  assert.ok(res.warnings.some((w) => w.type === 'ORPHAN_SOURCE'));

  // Standalone Persian-only input emits ORPHAN_TRANSLATION warning
  const orphanFa = parseVocabularyText('فقط یک خط فارسی بدون اسپانیایی');
  assert.equal(orphanFa.entries.length, 0);
  assert.ok(orphanFa.warnings.some((w) => w.type === 'ORPHAN_TRANSLATION'));

  // TextUtilities helpers
  assert.deepEqual(
    splitOutsideParens('یک، دو (الف، ب)، سه', new Set(['،', ','])),
    ['یک', ' دو (الف، ب)', ' سه']
  );
  assert.equal(normalizePersianTranslation('مي روم به كتاب ها'), 'می‌روم به کتاب‌ها');
  assert.equal(normalizeSpanishPunctuation('¿  Cómo estás  ?'), '¿Cómo estás?');
  assert.deepEqual(deduplicatePersianTranslations(['كتاب', 'کتاب', 'دفتر']), ['کتاب', 'دفتر']);
  assert.equal(canonicalKey('  El   Árbol  '), 'el árbol');
  assert.equal(canonicalKey('كتاب'), 'کتاب');
  assert.equal(classifyEntry('el desempleo'), 'WORD');
  assert.equal(classifyEntry('asimilado de moto'), 'PHRASE');
  assert.equal(classifyEntry('¿Cómo estás?'), 'SENTENCE');
});

// =============================================================================
// 10. VocabularyAudit (Android VocabularyAuditService.kt parity)
// =============================================================================
test('VocabularyAudit: cleanAndExtractWord handles numbering, quotes, Spanish punctuation, attached pairs, POS tags, and mixed scripts', () => {
  const c1 = cleanAndExtractWord('1. "casa : خانه، منزل"');
  assert.equal(c1.cleanSourceText, 'casa');
  assert.deepEqual(c1.extractedTranslations, ['خانه', 'منزل']);

  const c2 = cleanAndExtractWord('el libro (کتاب)');
  assert.equal(c2.cleanSourceText, 'el libro');
  assert.deepEqual(c2.extractedTranslations, ['کتاب']);

  const c3 = cleanAndExtractWord('caminar (v.)');
  assert.equal(c3.cleanSourceText, 'caminar');
  assert.ok(c3.extractedNotes.some((n) => n.includes('v.')));

  const c4 = cleanAndExtractWord('¿Cómo estás;¿');
  assert.equal(c4.cleanSourceText, '¿Cómo estás?');

  const c5 = cleanAndExtractWord('?Todo bien?');
  assert.equal(c5.cleanSourceText, '¿Todo bien?');

  const c6 = cleanAndExtractWord('• el perro سگ');
  assert.equal(c6.cleanSourceText, 'el perro');
  assert.deepEqual(c6.extractedTranslations, ['سگ']);
});

test('VocabularyAudit: smart grouping merges definite articles, singular/plural, and gender pairs while protecting minimal pairs and false gender pairs', () => {
  const mkConcept = (id, es, faList, note = null, catIds = []) => ({
    id,
    scope: 'personal',
    entryType: 'WORD',
    defaultDifficulty: 'MEDIUM',
    active: true,
    categoryId: catIds[0] || null,
    categoryIds: catIds,
    contents: [
      { languageCode: 'es', contentType: 'term', text: es, translationIndex: 0 },
      ...faList.map((t, idx) => ({
        languageCode: 'fa',
        contentType: 'translation',
        text: t,
        note: idx === 0 ? note : null,
        translationIndex: idx,
      })),
    ],
  });

  const concepts = [
    // Definite article duplicate: keep El trampolín + pick primary with highest Leitner stage
    mkConcept('c-art-1', 'Trampolín', ['تخته پرش'], null, ['cat-a']),
    mkConcept('c-art-2', 'El trampolín', ['سکوی پرش'], 'ورزش', ['cat-b']),

    // Diacritical minimal pair MUST NOT merge (si vs sí)
    mkConcept('c-min-1', 'si', ['اگر']),
    mkConcept('c-min-2', 'sí', ['بله']),

    // Singular + plural merge -> keeps Testigo and appends plural to note
    mkConcept('c-sg', 'Testigo', ['شاهد']),
    mkConcept('c-pl', 'Testigos', ['شاهدان']),

    // Masculine + feminine merge -> Rojo / Roja
    mkConcept('c-m', 'Rojo', ['قرمز']),
    mkConcept('c-f', 'Roja', ['قرمز']),

    // False Spanish gender pair MUST NOT merge (el caso vs la casa)
    mkConcept('c-fg-1', 'el caso', ['مورد']),
    mkConcept('c-fg-2', 'la casa', ['خانه']),

    // Single item needing Persian ZWNJ & punctuation cleaning
    mkConcept('c-clean', '?Como estas?', ['مي روم به كتاب ها']),

    // Missing Persian translation -> Manual Review Queue
    mkConcept('c-empty', 'el umbral', []),
  ];

  const learningMap = new Map([
    ['c-art-1:NORMAL', { conceptId: 'c-art-1', direction: 'NORMAL', stage: 'MONTHLY' }],
    ['c-art-2:NORMAL', { conceptId: 'c-art-2', direction: 'NORMAL', stage: 'DAILY' }],
  ]);

  const report = scanVocabularyForAudit(concepts, { learningMap });
  assert.equal(report.totalScanned, concepts.length);

  // 1. Definite article group
  const artGroup = report.mergedGroups.find((g) =>
    g.primary.concept.id === 'c-art-1' || g.duplicates.some((d) => d.concept.id === 'c-art-1')
  );
  assert.ok(artGroup, 'Expected El trampolín + Trampolín to merge');
  assert.equal(artGroup.primary.concept.id, 'c-art-1', 'Primary should be the one with higher Leitner stage (MONTHLY)');
  assert.equal(artGroup.preferredSourceText, 'El trampolín');
  assert.ok(artGroup.mergedTranslations.includes('تخته پرش'));
  assert.ok(artGroup.mergedTranslations.includes('سکوی پرش'));
  assert.deepEqual(artGroup.mergedCategoryIds.sort(), ['cat-a', 'cat-b']);

  // 2. Diacritical minimal pair si / sí must NOT merge
  const siMerged = report.mergedGroups.some((g) =>
    g.primary.concept.id === 'c-min-1' || g.primary.concept.id === 'c-min-2'
  );
  assert.equal(siMerged, false, 'si and sí must not be merged');

  // 3. Singular + plural group
  const sgPlGroup = report.mergedGroups.find((g) =>
    g.primary.concept.id === 'c-sg' || g.duplicates.some((d) => d.concept.id === 'c-sg')
  );
  assert.ok(sgPlGroup, 'Expected Testigo + Testigos to merge');
  assert.equal(sgPlGroup.preferredSourceText, 'Testigo');
  assert.match(sgPlGroup.mergedNote || '', /حالت جمع: Testigos/);

  // 4. Masculine + feminine group
  const genderGroup = report.mergedGroups.find((g) =>
    g.primary.concept.id === 'c-m' || g.primary.concept.id === 'c-f'
  );
  assert.ok(genderGroup, 'Expected Rojo + Roja to merge');
  assert.match(genderGroup.preferredSourceText, /^Rojo\s*\/\s*Roja$/i);

  // 5. False gender pair el caso / la casa must NOT merge
  assert.equal(isFalseSpanishGenderPair('caso', 'casa'), true);
  const falseGenderMerged = report.mergedGroups.some((g) =>
    g.primary.concept.id === 'c-fg-1' || g.primary.concept.id === 'c-fg-2'
  );
  assert.equal(falseGenderMerged, false, 'el caso and la casa must not merge');

  // 6. Single-item cleanup
  const cleanedSingle = report.cleanedSingles.find((c) => c.concept.id === 'c-clean');
  assert.ok(cleanedSingle, 'Expected c-clean to be in cleanedSingles');
  assert.equal(cleanedSingle.cleanSourceText, '¿Como estas?');
  assert.deepEqual(cleanedSingle.cleanedTranslations, ['می‌روم به کتاب‌ها']);

  // 7. Manual review item for missing translation + buildAuditExecutionPlan
  const emptyReview = report.reviewItems.find((r) => r.conceptId === 'c-empty');
  assert.ok(emptyReview, 'Expected c-empty in manual reviewItems');
  assert.equal(emptyReview.kind, 'MANUAL_CLEAN');

  // Resolve manual item via EDITED and test execution plan
  const resolved = report.reviewItems.map((r) =>
    r.conceptId === 'c-empty'
      ? { ...r, suggestedTranslation: 'آستانه', userDecision: 'EDITED' }
      : { ...r, userDecision: 'KEEP_ORIGINAL_DISMISS' }
  );
  const plan = buildAuditExecutionPlan(report, resolved);
  assert.ok(plan.updates.some((u) => u.conceptId === 'c-empty' && u.payload.contents.some((ct) => ct.text === 'آستانه')));
  assert.ok(plan.updates.some((u) => u.conceptId === 'c-art-1'));
  assert.ok(plan.deletes.some((d) => d.conceptId === 'c-art-2'));
  assert.ok(plan.updates.some((u) => u.conceptId === 'c-clean'));

  // Helper check: analyzeSpanishHeadword
  const analysis = analyzeSpanishHeadword('El árbol');
  assert.equal(analysis.isDefiniteArticle, true);
  assert.equal(analysis.dedupeKey, 'árbol');
  assert.equal(analysis.accentInsensitiveKey, 'arbol');
});

test('VocabularyAudit: transitive Union-Find merges (Pesado#1, pesado#2, pesados, pesada) into one group with "Pesado / pesada"', () => {
  const mkConcept = (id, es, faList) => ({
    id,
    scope: 'global',
    entryType: 'WORD',
    defaultDifficulty: 'MEDIUM',
    active: true,
    categoryId: 'cat-1',
    categoryIds: ['cat-1'],
    contents: [
      { languageCode: 'es', contentType: 'term', text: es, translationIndex: 0 },
      ...faList.map((t, idx) => ({
        languageCode: 'fa',
        contentType: 'translation',
        text: t,
        note: null,
        translationIndex: idx,
      })),
    ],
  });

  const concepts = [
    mkConcept('p-1', 'Pesado', ['سنگین']),
    mkConcept('p-2', 'pesado', ['دشوار']),
    mkConcept('p-3', 'pesados', ['سنگین‌ها']),
    mkConcept('p-4', 'pesada', ['سنگین']),
  ];
  const report = scanVocabularyForAudit(concepts);
  assert.equal(report.mergedGroups.length, 1);
  const grp = report.mergedGroups[0];
  assert.equal(grp.duplicates.length, 3);
  assert.equal(grp.preferredSourceText, 'Pesado / pesada');
  assert.ok(grp.mergedTranslations.includes('سنگین'));
  assert.ok(grp.mergedTranslations.includes('دشوار'));
});

// =============================================================================
// 11. VocabularyDifficultyAudit (D62-D69 / D95 Calibration Engine)
// =============================================================================
test('VocabularyDifficultyAudit: monotonic no-downgrade invariant, curated map, live D62-D69 fallback, and staged draft filtering', () => {
  const calibratedIds = Object.keys(CALIBRATED_DIFFICULTY_MAP);
  assert.equal(calibratedIds.length, 1612, 'Expected exact 1,612 curated calibration entries');

  const extractEs = (c) => (c.contents || []).find((ct) => ct.languageCode === 'es')?.text || '';
  const extractTexts = (c) => ({
    primaryEs: extractEs(c),
    allFaTexts: (c.contents || []).filter((ct) => ct.languageCode === 'fa').map((ct) => ct.text),
  });

  // Curated ID upgrades from EASY -> HARD, and never downgrades existing HARD or VERY_HARD
  const sampleCalId = calibratedIds.find((id) => CALIBRATED_DIFFICULTY_MAP[id][0] === 'HARD');
  assert.ok(sampleCalId);
  const resUpgrade = evaluateConceptCalibration(
    { id: sampleCalId, scope: 'global', active: true, defaultDifficulty: 'EASY', entryType: 'WORD' },
    extractEs
  );
  assert.equal(resUpgrade.targetDifficulty, 'HARD');

  assert.equal(
    evaluateConceptCalibration(
      { id: sampleCalId, scope: 'global', active: true, defaultDifficulty: 'HARD', entryType: 'WORD' },
      extractEs
    ),
    null,
    'HARD concepts must never be downgraded or re-flagged'
  );
  assert.equal(
    evaluateConceptCalibration(
      { id: calibratedIds[0], scope: 'global', active: true, defaultDifficulty: 'VERY_HARD', entryType: 'WORD' },
      extractEs
    ),
    null,
    'VERY_HARD concepts must never be downgraded'
  );

  // Personal or inactive concepts must never be touched
  assert.equal(
    evaluateConceptCalibration(
      { id: sampleCalId, scope: 'personal', active: true, defaultDifficulty: 'EASY', entryType: 'WORD' },
      extractEs
    ),
    null
  );
  assert.equal(
    evaluateConceptCalibration(
      { id: sampleCalId, scope: 'global', active: false, defaultDifficulty: 'EASY', entryType: 'WORD' },
      extractEs
    ),
    null
  );

  // Live D62-D69 heuristic fallback for newly added uncalibrated global concepts
  assert.equal(countSpanishWords('¿Dónde está la estación de tren ahora mismo?'), 8);
  const longSentConcept = {
    id: '00000000-0000-4000-8000-000000000001',
    scope: 'global',
    active: true,
    entryType: 'SENTENCE',
    defaultDifficulty: 'EASY',
    contents: [
      { languageCode: 'es', text: 'Si no respetas la distancia de seguridad puedes provocar un accidente.' },
      { languageCode: 'fa', text: 'اگر فاصله ایمنی را رعایت نکنید ممکن است تصادف ایجاد کنید.' },
    ],
  };
  const longSentRes = evaluateConceptCalibration(longSentConcept, extractEs);
  assert.equal(longSentRes.targetDifficulty, 'HARD');
  assert.equal(longSentRes.reasonCode, 'D62_LONG_SENT');

  const dgtConcept = {
    id: '00000000-0000-4000-8000-000000000002',
    scope: 'global',
    active: true,
    entryType: 'PHRASE',
    defaultDifficulty: 'EASY',
    contents: [
      { languageCode: 'es', text: 'el arcén derecho' },
      { languageCode: 'fa', text: 'شانه خاکی سمت راست' },
    ],
  };
  const dgtRes = evaluateConceptCalibration(dgtConcept, extractEs);
  assert.equal(dgtRes.targetDifficulty, 'HARD');
  assert.equal(dgtRes.reasonCode, 'DGT_TECH');

  const falseFriendConcept = {
    id: '00000000-0000-4000-8000-000000000003',
    scope: 'global',
    active: true,
    entryType: 'WORD',
    defaultDifficulty: 'EASY',
    contents: [
      { languageCode: 'es', text: 'embarazada' },
      { languageCode: 'fa', text: 'باردار' },
    ],
  };
  const ffRes = evaluateConceptCalibration(falseFriendConcept, extractEs);
  assert.equal(ffRes.targetDifficulty, 'HARD');
  assert.equal(ffRes.reasonCode, 'D66_FALSE_FRIEND');

  // analyzeGlobalDifficultyCalibration skips already-staged upserts & deletes
  const drafts = [
    {
      conceptId: longSentConcept.id,
      operation: 'upsert',
      payload: { ...longSentConcept, defaultDifficulty: 'HARD' },
    },
    {
      conceptId: dgtConcept.id,
      operation: 'delete',
    },
  ];
  const audit = analyzeGlobalDifficultyCalibration(
    [longSentConcept, dgtConcept, falseFriendConcept],
    drafts,
    extractTexts
  );
  assert.equal(audit.totalCount, 1);
  assert.equal(audit.items[0].conceptId, falseFriendConcept.id);
  assert.equal(audit.countsByTransition['EASY->HARD'], 1);

  // Slash-separated masculine/feminine dual forms must measure per-variant word count, not sum both forms
  assert.equal(countSpanishWords('El gimnasta / la gimnasta'), 2);
  assert.equal(countSpanishWords('el militar / la militar'), 2);
  assert.equal(countSpanishWords('El estudiante / la estudiante'), 2);
  assert.equal(countSpanishWords('el / la estudiante'), 2);
  assert.equal(countSpanishWords('Internet (el internet / la internet)'), 3);
  assert.equal(countSpanishWords('Me siento solo / sola'), 3);
  assert.equal(countSpanishWords('a fin de cuentas'), 4);
  assert.equal(countSpanishWords('Vía urbana con dos o más carriles por sentido a 50 km/h'), 13);

  for (const dualWord of [
    'El gimnasta / la gimnasta',
    'el militar / la militar',
    'El estudiante / la estudiante',
    'El dentista / la dentista',
    'el piloto / la piloto',
    'El turista / la turista',
    'El mañana / la mañana',
    'El cantante / la cantante',
  ]) {
    assert.equal(
      evaluateConceptCalibration(
        {
          id: '00000000-0000-4000-8000-000000000099',
          scope: 'global',
          active: true,
          entryType: 'WORD',
          defaultDifficulty: 'EASY',
          contents: [{ languageCode: 'es', text: dualWord }],
        },
        extractEs
      ),
      null,
      `Gender dual word "${dualWord}" must not be upgraded by D62_MULTIWORD`
    );
  }

  // Genuine 4+ word phrase and 6+ word sentence with km/h unit still calibrate as expected
  const realMultiword = evaluateConceptCalibration(
    {
      id: '00000000-0000-4000-8000-000000000100',
      scope: 'global',
      active: true,
      entryType: 'PHRASE',
      defaultDifficulty: 'EASY',
      contents: [{ languageCode: 'es', text: 'a fin de cuentas' }],
    },
    extractEs
  );
  assert.equal(realMultiword.targetDifficulty, 'MEDIUM');
  assert.equal(realMultiword.reasonCode, 'D62_MULTIWORD');

  const dualShortSent = evaluateConceptCalibration(
    {
      id: '00000000-0000-4000-8000-000000000101',
      scope: 'global',
      active: true,
      entryType: 'SENTENCE',
      defaultDifficulty: 'EASY',
      contents: [{ languageCode: 'es', text: '¿Cómo estás tú? / ¿Cómo está usted?' }],
    },
    extractEs
  );
  assert.equal(dualShortSent, null, 'Short 3-word dual sentence should not trigger D62_LONG_SENT');

  const unitLongSent = evaluateConceptCalibration(
    {
      id: '00000000-0000-4000-8000-000000000102',
      scope: 'global',
      active: true,
      entryType: 'SENTENCE',
      defaultDifficulty: 'EASY',
      contents: [{ languageCode: 'es', text: 'Vía urbana con dos o más carriles por sentido a 50 km/h' }],
    },
    extractEs
  );
  assert.equal(unitLongSent.targetDifficulty, 'VERY_HARD');
  assert.equal(unitLongSent.reasonCode, 'D62_LONG_SENT');
});

// =============================================================================
// 15. Review Queue Scheduling & Same-Day Lock Regression
// =============================================================================
test('buildReviewSession & computeDashboardStats exclude future-scheduled (50-60d) and reviewed-today cards', async () => {
  const { buildReviewSession, computeDashboardStats } = await import('../web/js/core/reviewEngine.js');
  const { addDays, todayDayString } = await import('../web/js/domain/clock.js');
  const today = todayDayString();
  const future55 = addDays(today, 55);
  const future10 = addDays(today, 10);
  const yesterday = addDays(today, -1);

  const mkConcept = (id, es) => ({
    id,
    scope: 'global',
    active: true,
    entryType: 'WORD',
    defaultDifficulty: 'EASY',
    contents: [
      { languageCode: 'es', text: es, translationIndex: 0 },
      { languageCode: 'fa', text: `معنی ${es}`, translationIndex: 0 },
    ],
  });

  const cFutureLearned = mkConcept('c-future-learned', 'futuro');
  const cFutureMonthly = mkConcept('c-future-monthly', 'mensual');
  const cReviewedToday = mkConcept('c-today', 'hoy');
  const cDueNow = mkConcept('c-due', 'ahora');
  const cFresh = mkConcept('c-fresh', 'nuevo');
  const concepts = [cFutureLearned, cFutureMonthly, cReviewedToday, cDueNow, cFresh];

  const learningMap = new Map([
    ['c-future-learned:NORMAL', { conceptId: 'c-future-learned', direction: 'NORMAL', stage: 'LEARNED', nextReviewDay: future55, lastReviewedDay: yesterday, fsrsReps: 4, sm2Repetitions: 0 }],
    ['c-future-monthly:NORMAL', { conceptId: 'c-future-monthly', direction: 'NORMAL', stage: 'MONTHLY', nextReviewDay: future10, lastReviewedDay: yesterday, fsrsReps: 2, sm2Repetitions: 0 }],
    ['c-today:NORMAL', { conceptId: 'c-today', direction: 'NORMAL', stage: 'DAILY', nextReviewDay: today, lastReviewedDay: today, fsrsReps: 1, sm2Repetitions: 0 }],
    ['c-due:NORMAL', { conceptId: 'c-due', direction: 'NORMAL', stage: 'WEEKLY', nextReviewDay: today, lastReviewedDay: yesterday, fsrsReps: 2, sm2Repetitions: 0 }],
  ]);
  const difficultyMap = new Map();

  const stats = computeDashboardStats({ concepts, categories: [], learningMap, difficultyMap, historyRows: [], settings: {} });
  assert.equal(stats.dueCounts.NORMAL, 1);
  assert.equal(stats.stageDueCounts.NORMAL.LEARNED, 0);
  assert.equal(stats.stageDueCounts.NORMAL.MONTHLY, 0);
  assert.equal(stats.stageDueCounts.NORMAL.WEEKLY, 1);

  for (const reviewType of ['FSRS', 'SM2', 'LEARNED', 'MONTHLY', 'RANDOM']) {
    const sess = buildReviewSession({ concepts, learningMap, difficultyMap, reviewType, practiceFilter: 'ALL', direction: 'NORMAL', limit: 20 });
    const ids = sess.items.map((it) => it.conceptId);
    assert.equal(ids.includes('c-future-learned'), false, `${reviewType} must not include 55-day future LEARNED card`);
    assert.equal(ids.includes('c-future-monthly'), false, `${reviewType} must not include 10-day future MONTHLY card`);
    assert.equal(ids.includes('c-today'), false, `${reviewType} must not include card reviewed today`);
  }

  const fsrsPracticed = buildReviewSession({ concepts, learningMap, difficultyMap, reviewType: 'FSRS', practiceFilter: 'PRACTICED', direction: 'NORMAL', limit: 20 });
  assert.deepEqual(fsrsPracticed.items.map((i) => i.conceptId), ['c-due']);
});

// =============================================================================
// 16. Sync Conflict Protection Against Stale / Unpracticed Overwrites
// =============================================================================
test('YadinSyncManager._applyPulledChange protects newer practiced state and recovers missing nextReviewDay', async () => {
  const { YadinSyncManager } = await import('../web/js/core/sync.js');
  const stores = new Map();
  const getStoreMap = (storeName, userId) => {
    const k = `${storeName}:${userId}`;
    if (!stores.has(k)) stores.set(k, new Map());
    return stores.get(k);
  };
  const mockDb = {
    getUserRecord: async (s, u, k) => getStoreMap(s, u).get(k) || null,
    putUserRecord: async (s, u, k, d) => { getStoreMap(s, u).set(k, d); },
    deleteUserRecord: async (s, u, k) => { getStoreMap(s, u).delete(k); },
  };
  const mgr = new YadinSyncManager({}, mockDb);
  const uid = 'u-sync';

  await mockDb.putUserRecord('learningStates', uid, 'c1:NORMAL', {
    id: 'ls-1',
    conceptId: 'c1',
    direction: 'NORMAL',
    stage: 'LEARNED',
    nextReviewDay: '2026-12-30',
    lastReviewedDay: '2026-11-01',
    fsrsReps: 5,
    clientUpdatedAt: 2000,
    version: 3,
  });

  // Older clientUpdatedAt from server must NOT overwrite newer 60-day schedule
  await mgr._applyPulledChange(uid, {
    entityType: 'learning_state',
    entityId: 'ls-1',
    operation: 'upsert',
    version: 4,
    payload: {
      conceptId: 'c1',
      direction: 'NORMAL',
      stage: 'DAILY',
      nextReviewDay: '2026-11-02',
      lastReviewedDay: '2026-11-01',
      fsrsReps: 1,
      clientUpdatedAt: 1000,
    },
  });
  let saved = await mockDb.getUserRecord('learningStates', uid, 'c1:NORMAL');
  assert.equal(saved.stage, 'LEARNED');
  assert.equal(saved.nextReviewDay, '2026-12-30');

  // Newer practiced update missing nextReviewDay on WEEKLY must recover non-null nextReviewDay
  await mgr._applyPulledChange(uid, {
    entityType: 'learning_state',
    entityId: 'ls-2',
    operation: 'upsert',
    version: 1,
    payload: {
      conceptId: 'c2',
      direction: 'NORMAL',
      stage: 'WEEKLY',
      nextReviewDay: null,
      lastReviewedDay: '2026-11-10',
      sm2Repetitions: 1,
      sm2IntervalDays: 7,
      clientUpdatedAt: 3000,
    },
  });
  saved = await mockDb.getUserRecord('learningStates', uid, 'c2:NORMAL');
  assert.equal(saved.nextReviewDay, '2026-11-17');
});

// =============================================================================
// 17. Parity, Algorithm Resolution, D44 Quiz Fallback, Stats & Monotonic Achievements
// =============================================================================
test('DEFAULT_SETTINGS matches Android SettingsRepository defaults', async () => {
  const { DEFAULT_SETTINGS, mergeSettings } = await import('../web/js/core/reviewEngine.js');
  assert.equal(DEFAULT_SETTINGS.isDark, true);
  assert.equal(DEFAULT_SETTINGS.themeMode, 'DARK');
  assert.equal(DEFAULT_SETTINGS.themeId, 'gemini');
  assert.equal(DEFAULT_SETTINGS.uiLanguage, 'fa');
  assert.equal(DEFAULT_SETTINGS.defaultDirection, 'NORMAL');
  assert.equal(DEFAULT_SETTINGS.defaultMode, 'FLASHCARD');
  assert.equal(DEFAULT_SETTINGS.defaultQuizLevel, 'BEGINNER');
  assert.equal(DEFAULT_SETTINGS.difficultyThreshold, 2);
  assert.equal(DEFAULT_SETTINGS.quizAutoAdvanceSeconds, 5);
  assert.equal(DEFAULT_SETTINGS.ttsEnabled, true);
  assert.equal(DEFAULT_SETTINGS.ttsAutoPlay, true);
  assert.equal(DEFAULT_SETTINGS.reviewAlgorithm, 'FSRS');
  assert.equal(DEFAULT_SETTINGS.desiredRetention, 0.90);

  const emptyMerged = mergeSettings([]);
  assert.equal(emptyMerged.themeMode, 'DARK');
  assert.equal(emptyMerged.difficultyThreshold, 2);
  assert.equal(emptyMerged.quizAutoAdvanceSeconds, 5);
  assert.equal(emptyMerged.defaultQuizLevel, 'BEGINNER');
});

test('resolveEffectiveAlgorithm & recordReviewAnswer respect Leitner stage vs FSRS/SM2 session type', async () => {
  const { resolveEffectiveAlgorithm, recordReviewAnswer } = await import('../web/js/core/reviewEngine.js');
  const settings = { reviewAlgorithm: 'FSRS', desiredRetention: 0.90, difficultyThreshold: 2 };

  assert.equal(resolveEffectiveAlgorithm({ reviewType: 'DAILY' }, settings), 'YADIN');
  assert.equal(resolveEffectiveAlgorithm({ reviewType: 'WEEKLY' }, settings), 'YADIN');
  assert.equal(resolveEffectiveAlgorithm({ reviewType: 'MONTHLY' }, settings), 'YADIN');
  assert.equal(resolveEffectiveAlgorithm({ reviewType: 'LEARNED' }, settings), 'YADIN');
  assert.equal(resolveEffectiveAlgorithm({ reviewType: 'SM2' }, settings), 'SM2');
  assert.equal(resolveEffectiveAlgorithm({ reviewType: 'FSRS' }, settings), 'FSRS');

  const records = new Map();
  const outbox = [];
  const mockDb = {
    putUserRecord: async (s, u, k, d) => { records.set(`${s}:${k}`, d); },
    enqueueSyncOp: async (_u, op) => { outbox.push(op); },
  };
  const concept = {
    id: 'c-leitner',
    defaultDifficulty: 'EASY',
    contents: [
      { languageCode: 'es', text: 'casa', translationIndex: 0 },
      { languageCode: 'fa', text: 'خانه', translationIndex: 0 },
    ],
  };
  const session = {
    id: 's-leitner',
    startedAt: 1000,
    endedAt: null,
    reviewType: 'DAILY',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    quizLevel: null,
    status: 'ACTIVE',
    currentPosition: 0,
    totalItems: 1,
    version: 0,
  };
  const sessionItem = { id: 'si-1', position: 0, version: 0 };
  const res = await recordReviewAnswer({
    db: mockDb,
    userId: 'u1',
    session,
    sessionItem,
    concept,
    rating: 'GOOD',
    existingLearning: null,
    existingDifficulty: null,
    settings,
  });

  // Leitner DAILY + GOOD promotes deterministically to WEEKLY with +1 day, without initializing FSRS/SM2 state
  assert.equal(res.updatedLearning.stage, 'WEEKLY');
  assert.equal(res.updatedLearning.fsrsReps, 0);
  assert.equal(res.updatedLearning.sm2Repetitions, 0);
  assert.equal(outbox.length, 3);
  assert.equal(outbox.some((op) => op.entityType === 'user_card_state'), true);
  assert.equal(outbox.some((op) => op.entityType === 'learning_state'), false);
  assert.equal(outbox.some((op) => op.entityType === 'review_session_item'), false);
});

test('buildQuizQuestion enforces D44 strict 4-option count and buildReviewSession falls back to FLASHCARD', async () => {
  const { buildQuizQuestion, buildReviewSession } = await import('../web/js/core/reviewEngine.js');
  const mk = (id, es, fa) => ({
    id,
    scope: 'global',
    active: true,
    entryType: 'WORD',
    defaultDifficulty: 'EASY',
    contents: [
      { languageCode: 'es', text: es, translationIndex: 0 },
      { languageCode: 'fa', text: fa, translationIndex: 0 },
    ],
  });

  // Only 3 distinct concepts -> < 3 distractors available for each target
  const smallPool = [
    mk('c1', 'uno', 'یک'),
    mk('c2', 'dos', 'دو'),
    mk('c3', 'tres', 'سه'),
  ];
  assert.equal(buildQuizQuestion(smallPool[0], smallPool, 'NORMAL', 'BEGINNER'), null);

  const fallbackSession = buildReviewSession({
    concepts: smallPool,
    learningMap: new Map(),
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'QUIZ',
    direction: 'NORMAL',
    quizLevel: 'BEGINNER',
    limit: 10,
  });
  assert.equal(fallbackSession.mode, 'FLASHCARD');
  assert.equal(fallbackSession.quizFallback, true);
  assert.equal(fallbackSession.totalItems, 3);

  // Larger pool builds valid 4-option quiz and tracks distractor usage counts
  const fullPool = [
    ...smallPool,
    mk('c4', 'cuatro', 'چهار'),
    mk('c5', 'cinco', 'پنج'),
    mk('c6', 'seis', 'شش'),
  ];
  const usedCounts = new Map();
  const q1 = buildQuizQuestion(fullPool[0], fullPool, 'NORMAL', 'BEGINNER', usedCounts);
  assert.ok(q1);
  assert.equal(q1.options.length, 4);
  assert.equal(q1.options[q1.correctIndex], 'یک');
  assert.equal(usedCounts.size, 3);
});

test('computeDashboardStats scopes difficultyCounts, forecast & categories by direction and counts masteredHard strictly', async () => {
  const { computeDashboardStats } = await import('../web/js/core/reviewEngine.js');
  const { addDays, todayDayString } = await import('../web/js/domain/clock.js');
  const today = todayDayString();
  const tomorrow = addDays(today, 1);

  const concepts = [
    {
      id: 'c1',
      active: true,
      defaultDifficulty: 'EASY',
      categoryId: 'cat-1',
      categoryIds: ['cat-1'],
      contents: [{ languageCode: 'es', text: 'uno' }, { languageCode: 'fa', text: 'یک' }],
    },
    {
      id: 'c2',
      active: true,
      defaultDifficulty: 'EASY',
      categoryId: 'cat-1',
      categoryIds: ['cat-1'],
      contents: [{ languageCode: 'es', text: 'dos' }, { languageCode: 'fa', text: 'دو' }],
    },
  ];
  const categories = [{ id: 'cat-1', name: 'اعداد' }];
  const learningMap = new Map([
    ['c1:NORMAL', { conceptId: 'c1', direction: 'NORMAL', stage: 'WEEKLY', lastReviewedDay: today, nextReviewDay: tomorrow }],
    ['c2:REVERSE', { conceptId: 'c2', direction: 'REVERSE', stage: 'LEARNED', lastReviewedDay: today, nextReviewDay: tomorrow }],
  ]);
  const difficultyMap = new Map([
    // c1 NORMAL reached VERY_HARD and recovered to MEDIUM -> counts toward masteredHardCount
    ['c1:NORMAL', { conceptId: 'c1', direction: 'NORMAL', currentDifficulty: 'MEDIUM', hasReachedVeryHard: true }],
    // c2 NORMAL reached VERY_HARD but is currently HARD -> must NOT count toward masteredHardCount
    ['c2:NORMAL', { conceptId: 'c2', direction: 'NORMAL', currentDifficulty: 'HARD', hasReachedVeryHard: true }],
    // c1 REVERSE is VERY_HARD -> must only count when activeDir === REVERSE
    ['c1:REVERSE', { conceptId: 'c1', direction: 'REVERSE', currentDifficulty: 'VERY_HARD', hasReachedVeryHard: true }],
  ]);

  const statsNormal = computeDashboardStats({
    concepts,
    categories,
    learningMap,
    difficultyMap,
    historyRows: [],
    settings: { defaultDirection: 'NORMAL' },
  });
  assert.equal(statsNormal.masteredHardCount, 1);
  assert.equal(statsNormal.difficultyCounts.MEDIUM, 1);
  assert.equal(statsNormal.difficultyCounts.HARD, 1);
  assert.equal(statsNormal.difficultyCounts.VERY_HARD, 0);
  assert.equal(statsNormal.upcomingForecast[0].dueCount, 1);
  assert.equal(statsNormal.categoryMastery[0].practiced, 1);

  const statsReverse = computeDashboardStats({
    concepts,
    categories,
    learningMap,
    difficultyMap,
    historyRows: [],
    settings: { defaultDirection: 'REVERSE', v5BilingualReviewMode: 'legacy' },
  });
  assert.equal(statsReverse.difficultyCounts.VERY_HARD, 1);
  assert.equal(statsReverse.difficultyCounts.EASY, 1);
});

test('evaluateAndQueueAchievements never revokes previously unlocked achievements when metrics drop', async () => {
  const { evaluateAndQueueAchievements } = await import('../web/js/core/reviewEngine.js');
  const saved = new Map();
  const outbox = [];
  const mockDb = {
    putUserRecord: async (s, u, k, d) => { saved.set(`${s}:${k}`, d); },
    enqueueSyncOp: async (_u, op) => { outbox.push(op); },
  };
  const streakAch = ACHIEVEMENT_CATALOG.find((a) => a.category === 'STREAK');
  assert.ok(streakAch);

  const existingAchievements = [
    { achievementId: streakAch.id, progress: streakAch.threshold, unlockedAt: 1700000000000, version: 2 },
  ];

  // Current streak dropped to 0 -> unlocked achievement and progress must remain intact
  const newlyUnlocked = await evaluateAndQueueAchievements({
    db: mockDb,
    userId: 'u1',
    stats: { practicedCount: 0, streakDays: 0, learnedTotalCount: 0, masteredHardCount: 0 },
    perfectQuizCount: 0,
    existingAchievements,
  });
  assert.equal(newlyUnlocked.length, 0);
  assert.equal(outbox.some((op) => op.entityId === streakAch.id), false);
});

test('Focus pool & grammatical filters: buildReviewSession (due vs freePracticeFocus), grammarRoleFilter, onlyNegatives, and focusedCount', async () => {
  const { buildReviewSession, computeDashboardStats } = await import('../web/js/core/reviewEngine.js');
  const { addDays, todayDayString } = await import('../web/js/domain/clock.js');
  const today = todayDayString();
  const futureDay = addDays(today, 14);

  const concepts = [
    {
      id: 'f1',
      scope: 'global',
      active: true,
      entryType: 'WORD',
      grammarRole: 'VERB',
      isNegative: false,
      defaultDifficulty: 'EASY',
      contents: [{ languageCode: 'es', text: 'ir' }, { languageCode: 'fa', text: 'رفتن' }],
    },
    {
      id: 'f2',
      scope: 'global',
      active: true,
      entryType: 'SENTENCE',
      grammarRole: 'EXPRESSION',
      isNegative: true,
      defaultDifficulty: 'MEDIUM',
      contents: [{ languageCode: 'es', text: 'No pasa nada' }, { languageCode: 'fa', text: 'مشکلی نیست' }],
    },
    {
      id: 'f3',
      scope: 'global',
      active: true,
      entryType: 'WORD',
      grammarRole: 'NOUN',
      isNegative: false,
      defaultDifficulty: 'EASY',
      contents: [{ languageCode: 'es', text: 'casa' }, { languageCode: 'fa', text: 'خانه' }],
    },
  ];

  const focusMap = new Map([
    ['f1', { id: 'f1', conceptId: 'f1', isFocused: true, priority: 3, note: 'فعل مهم' }],
    ['f2', { id: 'f2', conceptId: 'f2', isFocused: true, priority: 2, note: null }],
  ]);

  // f1 was reviewed TODAY (locked under normal scheduling); f2 is scheduled 14 days in the future
  const learningMap = new Map([
    ['f1:NORMAL', { conceptId: 'f1', direction: 'NORMAL', stage: 'WEEKLY', lastReviewedDay: today, nextReviewDay: futureDay }],
    ['f2:NORMAL', { conceptId: 'f2', direction: 'NORMAL', stage: 'MONTHLY', lastReviewedDay: addDays(today, -3), nextReviewDay: futureDay }],
  ]);

  const stats = computeDashboardStats({
    concepts,
    categories: [],
    learningMap,
    difficultyMap: new Map(),
    historyRows: [],
    settings: { defaultDirection: 'NORMAL' },
    focusMap,
  });
  assert.equal(stats.focusedCount, 2);

  // Respects scheduling locks when freePracticeFocus = false -> 0 due focused items
  const lockedFocusSession = buildReviewSession({
    concepts,
    learningMap,
    difficultyMap: new Map(),
    focusMap,
    onlyFocused: true,
    freePracticeFocus: false,
    reviewType: 'FSRS',
    direction: 'NORMAL',
    limit: 20,
  });
  assert.equal(lockedFocusSession.totalItems, 0);

  // Bypasses same-day lock and future nextReviewDay when onlyFocused && freePracticeFocus
  const freeFocusSession = buildReviewSession({
    concepts,
    learningMap,
    difficultyMap: new Map(),
    focusMap,
    onlyFocused: true,
    freePracticeFocus: true,
    reviewType: 'FSRS',
    direction: 'NORMAL',
    limit: 20,
  });
  assert.equal(freeFocusSession.totalItems, 2);

  // grammarRoleFilter and onlyNegatives filter precisely
  const verbSession = buildReviewSession({
    concepts,
    learningMap: new Map(),
    difficultyMap: new Map(),
    grammarRoleFilter: 'VERB',
    reviewType: 'FSRS',
    direction: 'NORMAL',
    limit: 20,
  });
  assert.equal(verbSession.totalItems, 1);
  assert.equal(verbSession.items[0].conceptId, 'f1');

  const negSession = buildReviewSession({
    concepts,
    learningMap: new Map(),
    difficultyMap: new Map(),
    onlyNegatives: true,
    reviewType: 'FSRS',
    direction: 'NORMAL',
    limit: 20,
  });
  assert.equal(negSession.totalItems, 1);
  assert.equal(negSession.items[0].conceptId, 'f2');
});

test('YadinSyncManager reconciles focus_concept and personal_relation upserts, versions, and deletes', async () => {
  const { YadinSyncManager } = await import('../web/js/core/sync.js');

  const stores = new Map();
  const getStoreMap = (storeName, userId) => {
    const k = `${storeName}:${userId}`;
    if (!stores.has(k)) stores.set(k, new Map());
    return stores.get(k);
  };
  const mockDb = {
    getUserRecord: async (storeName, userId, recordKey) => getStoreMap(storeName, userId).get(recordKey) || null,
    putUserRecord: async (storeName, userId, recordKey, data) => { getStoreMap(storeName, userId).set(recordKey, data); },
    deleteUserRecord: async (storeName, userId, recordKey) => { getStoreMap(storeName, userId).delete(recordKey); },
  };
  const mgr = new YadinSyncManager({}, mockDb);
  const uid = 'u-sync-rel';

  // Seed local focusConcept & personalRelation and verify _updateLocalVersionAfterApply updates version
  await mockDb.putUserRecord('focusConcepts', uid, 'c-1', { id: 'c-1', conceptId: 'c-1', isFocused: true, priority: 2, version: 0 });
  await mockDb.putUserRecord('personalRelations', uid, 'rel-1', {
    id: 'rel-1',
    sourceConceptId: 'c-1',
    targetConceptId: 'c-2',
    relationType: 'SYNONYM',
    isBidirectional: true,
    version: 0,
  });

  await mgr._updateLocalVersionAfterApply(uid, { entityType: 'focus_concept', entityId: 'c-1', version: 3 }, {
    entityType: 'focus_concept',
    entityId: 'c-1',
    operation: 'upsert',
    payload: { conceptId: 'c-1' },
  });
  await mgr._updateLocalVersionAfterApply(uid, { entityType: 'personal_relation', entityId: 'rel-1', version: 2 }, {
    entityType: 'personal_relation',
    entityId: 'rel-1',
    operation: 'upsert',
    payload: { id: 'rel-1' },
  });

  assert.equal((await mockDb.getUserRecord('focusConcepts', uid, 'c-1')).version, 3);
  assert.equal((await mockDb.getUserRecord('personalRelations', uid, 'rel-1')).version, 2);

  // Pull upsert and delete for both entities
  await mgr._applyPulledChange(uid, {
    entityType: 'focus_concept',
    entityId: 'c-2',
    operation: 'upsert',
    version: 5,
    payload: { conceptId: 'c-2', isFocused: true, priority: 5, note: 'کلیدی', clientUpdatedAt: 9000 },
  });
  const pulledFocus = await mockDb.getUserRecord('focusConcepts', uid, 'c-2');
  assert.equal(pulledFocus.priority, 5);
  assert.equal(pulledFocus.note, 'کلیدی');
  assert.equal(pulledFocus.version, 5);

  await mgr._applyPulledChange(uid, {
    entityType: 'focus_concept',
    entityId: 'c-2',
    operation: 'delete',
    version: 6,
    payload: { conceptId: 'c-2', isFocused: false, deleted: true },
  });
  assert.equal(await mockDb.getUserRecord('focusConcepts', uid, 'c-2'), null);

  await mgr._applyPulledChange(uid, {
    entityType: 'personal_relation',
    entityId: 'rel-2',
    operation: 'upsert',
    version: 4,
    payload: {
      id: 'rel-2',
      sourceConceptId: 'c-1',
      targetConceptId: 'c-3',
      relationType: 'ANTONYM',
      isBidirectional: true,
      note: 'متضاد مستقیم',
    },
  });
  const pulledRel = await mockDb.getUserRecord('personalRelations', uid, 'rel-2');
  assert.equal(pulledRel.relationType, 'ANTONYM');
  assert.equal(pulledRel.isBidirectional, true);
  assert.equal(pulledRel.version, 4);

  await mgr._applyPulledChange(uid, {
    entityType: 'personal_relation',
    entityId: 'rel-2',
    operation: 'delete',
    version: 5,
    payload: { id: 'rel-2', deleted: true },
  });
  assert.equal(await mockDb.getUserRecord('personalRelations', uid, 'rel-2'), null);
});

test('Progress parity: weighted retentionScore, cumulative overdue forecastSummary, learned categoryMastery & computePerfectQuizCount', async () => {
  const { computeDashboardStats, computePerfectQuizCount, evaluateAndQueueAchievements } = await import('../web/js/core/reviewEngine.js');
  const { addDays, todayDayString } = await import('../web/js/domain/clock.js');
  const today = todayDayString();
  const yesterday = addDays(today, -1);
  const tomorrow = addDays(today, 1);
  const in3Days = addDays(today, 3);
  const in6Days = addDays(today, 6);

  const concepts = [
    { id: 'c1', active: true, categoryId: 'cat-big', categoryIds: ['cat-big'], contents: [{ languageCode: 'es', text: 'uno' }, { languageCode: 'fa', text: 'یک' }] },
    { id: 'c2', active: true, categoryId: 'cat-big', categoryIds: ['cat-big'], contents: [{ languageCode: 'es', text: 'dos' }, { languageCode: 'fa', text: 'دو' }] },
    { id: 'c3', active: true, categoryId: 'cat-big', categoryIds: ['cat-big'], contents: [{ languageCode: 'es', text: 'tres' }, { languageCode: 'fa', text: 'سه' }] },
    { id: 'c4', active: true, categoryId: 'cat-small', categoryIds: ['cat-small'], contents: [{ languageCode: 'es', text: 'cuatro' }, { languageCode: 'fa', text: 'چهار' }] },
    { id: 'c5', active: true, categoryId: 'cat-small', categoryIds: ['cat-small'], contents: [{ languageCode: 'es', text: 'cinco' }, { languageCode: 'fa', text: 'پنج' }] },
  ];
  const categories = [
    { id: 'cat-small', name: 'کوچک' },
    { id: 'cat-big', name: 'بزرگ' },
  ];
  const learningMap = new Map([
    // c1: LEARNED (pure Leitner, no FSRS/SM2 schedule) -> weight 100, not overdue
    ['c1:NORMAL', { conceptId: 'c1', direction: 'NORMAL', stage: 'LEARNED', lastReviewedDay: yesterday, nextReviewDay: null }],
    // c2: MONTHLY overdue from yesterday -> weight 80, overdue +1
    ['c2:NORMAL', { conceptId: 'c2', direction: 'NORMAL', stage: 'MONTHLY', lastReviewedDay: yesterday, nextReviewDay: yesterday }],
    // c3: WEEKLY reviewed today, nextReviewDay tomorrow -> weight 60, tomorrow +1
    ['c3:NORMAL', { conceptId: 'c3', direction: 'NORMAL', stage: 'WEEKLY', lastReviewedDay: today, nextReviewDay: tomorrow }],
    // c4: DAILY practiced, nextReviewDay in 3 days -> weight 35, next3Days +1
    ['c4:NORMAL', { conceptId: 'c4', direction: 'NORMAL', stage: 'DAILY', lastReviewedDay: today, nextReviewDay: in3Days }],
    // c5: unpracticed -> weight 0 (actually let's also check 6-day card not in c5)
  ]);

  const stats = computeDashboardStats({
    concepts,
    categories,
    learningMap,
    difficultyMap: new Map(),
    historyRows: [
      { id: 'h1', conceptId: 'c3', sessionId: 'q1', mode: 'QUIZ', isCorrect: true, reviewedDay: today, reviewedAt: Date.now(), stageBefore: 'WEEKLY' },
    ],
    settings: { defaultDirection: 'NORMAL' },
  });

  // Weighted retentionScore = round((100 + 80 + 60 + 35) / 5) = round(275 / 5) = 55
  assert.equal(stats.retentionMetrics.retentionScore, 55);
  assert.equal(stats.retentionMetrics.practicedActive, 4);
  assert.equal(stats.retentionMetrics.totalActive, 5);

  // Overdue cumulative forecast: 1 overdue (c2), +1 tomorrow (c3), +1 in 3 days (c4)
  assert.equal(stats.upcomingForecastSummary.overdueCount, 1);
  assert.equal(stats.upcomingForecastSummary.tomorrow, 2);
  assert.equal(stats.upcomingForecastSummary.next3Days, 3);
  assert.equal(stats.upcomingForecastSummary.next7Days, 3);
  assert.notEqual(in6Days, '');

  // Category mastery ordered by total DESC (cat-big has 3, cat-small has 2) and learnedPct computed strictly
  assert.equal(stats.categoryMastery[0].id, 'cat-big');
  assert.equal(stats.categoryMastery[0].learned, 1);
  assert.equal(stats.categoryMastery[0].learnedPct, 33);
  assert.equal(stats.categoryMastery[1].id, 'cat-small');
  assert.equal(stats.categoryMastery[1].learned, 0);
  assert.equal(stats.categoryMastery[1].learnedPct, 0);

  // Perfect quiz count requires >= 5 answers, >= totalItems, all correct
  const sessions = [
    { id: 's-perfect', mode: 'QUIZ', status: 'COMPLETED', totalItems: 5 },
    { id: 's-short', mode: 'QUIZ', status: 'COMPLETED', totalItems: 3 },
    { id: 's-wrong', mode: 'QUIZ', status: 'COMPLETED', totalItems: 5 },
  ];
  const quizHist = [
    ...Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, sessionId: 's-perfect', mode: 'QUIZ', isCorrect: true })),
    ...Array.from({ length: 3 }, (_, i) => ({ id: `sh${i}`, sessionId: 's-short', mode: 'QUIZ', isCorrect: true })),
    ...Array.from({ length: 5 }, (_, i) => ({ id: `w${i}`, sessionId: 's-wrong', mode: 'QUIZ', isCorrect: i < 4 })),
  ];
  assert.equal(computePerfectQuizCount(sessions, quizHist), 1);

  // evaluateAndQueueAchievements preserves baseVersion and skips zero-metric records
  const outbox = [];
  const saved = new Map();
  const mockDb = {
    putUserRecord: async (_s, _u, k, rec) => saved.set(k, rec),
    enqueueSyncOp: async (_u, op) => outbox.push(op),
  };
  await evaluateAndQueueAchievements({
    db: mockDb,
    userId: 'u1',
    stats: { practicedCount: 250, streakDays: 0, learnedTotalCount: 0, masteredHardCount: 0 },
    perfectQuizCount: 0,
    existingAchievements: [{ achievementId: 'FIRST_TEN_WORDS', progress: 100, unlockedAt: null, version: 2 }],
  });
  const vocabOp = outbox.find((o) => o.entityId === 'FIRST_TEN_WORDS');
  assert.ok(vocabOp);
  assert.equal(vocabOp.baseVersion, 2);
  assert.equal(vocabOp.payload.progress, 250);
  assert.ok(vocabOp.payload.unlockedAt);
  // Zero-progress unstarted categories (STREAK/RETENTION/HARD/QUIZ) do not spam outbox
  assert.equal(outbox.some((o) => o.entityId === 'STREAK_3_DAYS'), false);
});

test('YadinSyncManager.syncGlobalVocabulary attaches /vocabulary/relations and refreshes baseline rev 126 metadata', async () => {
  const { YadinSyncManager } = await import('../web/js/core/sync.js');

  const meta = new Map([
    ['global_vocab_revision', 126],
    ['global_relations_synced_rev', 0],
    ['global_priority_stage_rev', 126],
  ]);
  const globalConcepts = new Map([
    ['g1', { id: 'g1', grammarRole: 'ADJECTIVE', contents: [{ languageCode: 'es', text: 'amable' }], relations: [] }],
    ['g2', { id: 'g2', grammarRole: 'ADJECTIVE', contents: [{ languageCode: 'es', text: 'simpático' }], relations: [] }],
  ]);
  const globalCats = new Map();

  const mockDb = {
    getMeta: async (k, fallback = null) => (meta.has(k) ? meta.get(k) : fallback),
    setMeta: async (k, v) => { meta.set(k, v); },
    getAllGlobalConcepts: async () => Array.from(globalConcepts.values()),
    putGlobalConceptsBatch: async (items) => {
      for (const it of items) globalConcepts.set(it.id, it);
    },
    putGlobalCategories: async (cats) => {
      for (const c of cats) globalCats.set(c.id, c);
    },
    clearGlobalConcepts: async () => { globalConcepts.clear(); globalCats.clear(); },
  };

  let snapshotCalls = 0;
  let relationsCalls = 0;
  const mockApi = {
    vocabularyManifest: async () => ({ revisionNumber: 126, conceptCount: 2 }),
    vocabularyRelations: async () => {
      relationsCalls++;
      return {
        revisionNumber: 126,
        items: [{
          id: 'r1',
          sourceConceptId: 'g1',
          targetConceptId: 'g2',
          relationType: 'SYNONYM',
          isBidirectional: true,
        }],
        hasMore: false,
        nextCursor: null,
      };
    },
    vocabularySnapshot: async () => {
      snapshotCalls++;
      return {
        revisionNumber: 126,
        categories: [{ id: 'cat1', name: 'صفات' }],
        items: [
          { id: 'g1', grammarRole: 'ADJECTIVE', relations: [{ id: 'r1', sourceConceptId: 'g1', targetConceptId: 'g2', relationType: 'SYNONYM', isBidirectional: true }] },
          { id: 'g2', grammarRole: 'ADJECTIVE', relations: [] },
        ],
        hasMore: false,
        nextCursor: null,
      };
    },
  };

  const mgr = new YadinSyncManager(mockApi, mockDb);

  // Case 1: localRev === serverRev (126), but relations haven't been synced yet -> fetches /vocabulary/relations
  const res1 = await mgr.syncGlobalVocabulary();
  assert.equal(res1.updated, true);
  assert.equal(relationsCalls, 1);
  assert.equal(snapshotCalls, 0);
  assert.equal(globalConcepts.get('g1').relations.length, 1);
  assert.equal(meta.get('global_relations_synced_rev'), 126);

  // Case 2: Second call is a clean no-op when rev and relations match
  const res2 = await mgr.syncGlobalVocabulary();
  assert.equal(res2.updated, false);
  assert.equal(relationsCalls, 1);

  // Case 3: User upgrading from rev 125 -> 126 triggers full snapshot refresh to pick up refined grammarRole & relations
  await mockDb.setMeta('global_vocab_revision', 125);
  await mockDb.setMeta('global_relations_synced_rev', 125);
  const res3 = await mgr.syncGlobalVocabulary();
  assert.equal(res3.updated, true);
  assert.equal(snapshotCalls, 1);
  assert.equal(meta.get('global_vocab_revision'), 126);
  assert.equal(meta.get('global_relations_synced_rev'), 126);
});






test('related review preserves the queue, honors tiers and never expands from a related member', () => {
  const edges = new Map([
    ['a', new Map([['c', 0.9], ['e', 0.9], ['outside', 1]])],
    ['c', new Map([['d', 1]])],
  ]);
  const queue = ['a', 'b', 'c', 'd', 'e'];
  const score = (id) => edges.get(id) || new Map();
  const priority = (id) => id === 'e' ? 1 : 0;
  assert.deepEqual(orderRelatedReview(queue, score, priority), ['a', 'c', 'b', 'd', 'e']);
  assert.deepEqual(orderRelatedReview(queue, score, priority, 0), queue);
  assert.deepEqual(queue, ['a', 'b', 'c', 'd', 'e']);
});

test('learning group memberships are bidirectional, overlap and exclude unavailable concepts', () => {
  const pan = LEARNING_GROUPS.find((group) => group.id === 'es:pan');
  const bakery = LEARNING_GROUPS.find((group) => group.id === 'es:bakery');
  const ids = [...new Set([...pan.members, ...bakery.members].map((member) => member.conceptId))];
  const index = indexLearningGroups(ids.map((id) => ({ id })));
  const shared = bakery.members.find((member) => pan.members.some((other) => other.conceptId === member.conceptId));
  assert.ok(shared);
  assert.equal(index.get(shared.conceptId).filter((group) => ['es:pan', 'es:bakery'].includes(group.id)).length, 2);
  assert.equal(indexLearningGroups([{ id: ids[0] }, ...ids.slice(1).map((id) => ({ id, active: false }))]).size, 0);
});

test('confusable direct or group neighbors cannot be promoted by a second relation', () => {
  const rels = new Map([['a', [
    { relatedConceptId: 'b', relationType: 'SYNONYM', confidence: 1 },
    { relatedConceptId: 'c', relationType: 'RELATED_TO', confidence: 1 },
  ]]]);
  const groups = new Map([['a', [
    { members: [{ conceptId: 'b' }], evaluation: { educationalValue: 0.85 } },
    { members: [{ conceptId: 'c' }], evaluation: { educationalValue: 0.6, confusionRisk: 0.8 } },
  ]]]);
  assert.equal(relatedScores('a', rels, groups).size, 0);
});

test('web flashcard integration reorders selected cards only when enabled', (context) => {
  context.mock.method(Math, 'random', () => 0.999);
  const concepts = ['a', 'b', 'c', 'd', 'e'].map((id) => ({
    id, scope: 'global', categoryId: id === 'e' ? 'other' : 'target',
    primaryEs: id, primaryFa: 'معنی', contents: [
      { languageCode: 'es', text: id },
      { languageCode: 'fa', text: 'معنی' },
    ],
  }));
  const options = {
    concepts, learningMap: new Map(), difficultyMap: new Map(),
    mode: 'FLASHCARD', categoryId: 'target', limit: 3,
    relatedScores: (id) => id === 'a' ? new Map([['c', 1], ['d', 1], ['e', 1]]) : new Map(),
  };
  assert.deepEqual(buildReviewSession(options).items.map((item) => item.conceptId), ['a', 'b', 'c']);
  assert.deepEqual(buildReviewSession({ ...options, relatedReview: true }).items.map((item) => item.conceptId), ['a', 'c', 'b']);
});

test('the published web catalog and Android bundle are in sync', () => {
  assert.equal(new Set(LEARNING_GROUPS.map((group) => group.id)).size, LEARNING_GROUPS.length);
  for (const { members } of LEARNING_GROUPS) {
    assert.ok(members.length >= 2);
    assert.equal(new Set(members.map((member) => member.conceptId)).size, members.length);
  }
  execFileSync(process.execPath, ['scripts/generate_learning_groups.mjs', '--check']);
});

// =============================================================================
// 17. FieldValidationEngine (Android FieldValidationEngine.kt parity)
// =============================================================================
test('FieldValidationEngine: strict POS tag vs lexical parens, swapped script, multiline, quotes, and extractSecondTextToNote', () => {
  // Clean record -> KEEP
  const cleanRes = validateVocabularyRecord('El libro', ['کتاب'], null);
  assert.equal(cleanRes.action, ReviewAction.KEEP);
  assert.equal(cleanRes.confidence, 1.0);

  // Strict POS tag inside parens -> MOVE_TO_NOTE
  assert.equal(isStrictGrammarPosTag('sust.'), true);
  assert.equal(isStrictGrammarPosTag('Las chanclas'), false);
  const posRes = validateVocabularyRecord('caminar (v.)', ['راه رفتن'], null);
  assert.equal(posRes.action, ReviewAction.MOVE_TO_NOTE);
  assert.equal(posRes.suggestedWord, 'caminar');
  assert.match(posRes.suggestedNote || '', /v\./);

  // Lexical plural/alternative in parens like "El chancla (Las chanclas)" stays KEEP
  const lexRes = validateVocabularyRecord('El chancla (Las chanclas)', ['دمپایی'], null);
  assert.equal(lexRes.action, ReviewAction.KEEP);

  // Surrounding quotes / numbering -> SUGGEST_CORRECTION
  const numRes = validateVocabularyRecord('12. "la mesa"', ['میز'], null);
  assert.equal(numRes.action, ReviewAction.SUGGEST_CORRECTION);
  assert.equal(numRes.suggestedWord, 'la mesa');

  // Multiline separate concepts -> MANUAL_REVIEW (confidence <= 0.70)
  const multiRes = validateVocabularyRecord('el perro\nel gato', ['سگ'], null);
  assert.equal(multiRes.action, ReviewAction.MANUAL_REVIEW);
  assert.ok(multiRes.confidence <= 0.70);

  // Swapped script (Persian in word field + Latin in translation) -> MANUAL_REVIEW
  const swapRes = validateVocabularyRecord('کتاب', ['el libro'], null);
  assert.equal(swapRes.action, ReviewAction.MANUAL_REVIEW);
  assert.equal(swapRes.suggestedWord, 'el libro');

  // extractSecondTextToNote helper splits paren / newline / Persian suffix cleanly into note
  const extracted = extractSecondTextToNote({
    word: 'el coche (auto)',
    translation: 'ماشین',
    note: '',
    originalWord: 'el coche (auto)',
  });
  assert.equal(extracted.newWord, 'el coche');
  assert.equal(extracted.newTranslation, 'ماشین');
  assert.equal(extracted.newNote, 'auto');
});

// =============================================================================
// 18. normalizeForSearch & Smart Library Search Parity
// =============================================================================
test('normalizeForSearch handles Spanish diacritics and Persian ZWNJ/Yeh/Kaf/Alef variants', () => {
  assert.equal(normalizeForSearch('¡Adiós!'), '¡adios!');
  assert.equal(normalizeForSearch('Árbol'), normalizeForSearch('arbol'));
  assert.equal(normalizeForSearch('آبی و می‌روم'), normalizeForSearch('ابي و ميروم'));
});

// =============================================================================
// 19. FileReaders (.csv, .tsv, .json, .xlsx) Parity
// =============================================================================
function buildTestZipBuffer(entries) {
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[i] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, content } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const rawBuf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const compBuf = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compBuf.length, 18);
    local.writeUInt32LE(rawBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compBuf.length, 20);
    central.writeUInt32LE(rawBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, compBuf);
    centralParts.push(central);
    offset += local.length + compBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

test('FileReaders readCsvVocabulary, readJsonVocabulary, and readXlsxVocabulary handle headers, quotes, categories, backup rejection, and ZIP/XLSX', async () => {
  // CSV with UTF-8 BOM, headers, quoted newline note, category column, and divider/summary row
  const csvSample =
    '\uFEFFword,translation,note,category\n'
    + '"la casa","خانه، منزل","مثال:\nEs grande","مکان‌ها"\n'
    + 'el perro,سگ,,حیوانات\n'
    + '=== خروجی جامع ===\n';
  const csvRes = readCsvVocabulary(csvSample);
  assert.equal(csvRes.entries.length, 2);
  assert.equal(csvRes.entries[0].sourceText, 'la casa');
  assert.deepEqual(csvRes.entries[0].translations, ['خانه', 'منزل']);
  assert.match(csvRes.entries[0].note || '', /Es grande/);
  assert.deepEqual(csvRes.entries[0].categoryNames, ['مکان‌ها']);
  assert.equal(csvRes.entries[1].sourceText, 'el perro');

  // Semicolon CSV & TSV
  const semiRes = readCsvVocabulary('واژه;ترجمه;یادداشت;دسته‌بندی\nel gato;گربه;;حیوانات\n');
  assert.equal(semiRes.entries.length, 1);
  assert.equal(semiRes.entries[0].sourceText, 'el gato');
  assert.deepEqual(semiRes.entries[0].categoryNames, ['حیوانات']);

  const tsvRes = readCsvVocabulary('اسپانیایی\tفارسی\nagua\tآب\n');
  assert.equal(tsvRes.entries.length, 1);
  assert.equal(tsvRes.entries[0].sourceText, 'agua');
  assert.deepEqual(tsvRes.entries[0].translations, ['آب']);

  // JSON wrapper + Android full backup warning detection
  const jsonRes = readJsonVocabulary(JSON.stringify({
    entries: [
      { word: 'tiempo', translations: ['زمان', 'هوا'], categoryNames: ['طبیعت'], entryType: 'WORD' },
    ],
  }));
  assert.equal(jsonRes.entries.length, 1);
  assert.deepEqual(jsonRes.entries[0].categoryNames, ['طبیعت']);

  const backupRes = readJsonVocabulary(JSON.stringify({
    backupType: 'YADIN_FULL_BACKUP',
    schemaVersion: 11,
    personalConcepts: [],
  }));
  assert.equal(backupRes.entries.length, 0);
  assert.ok(backupRes.warnings.some((w) => w.type === 'CONFLICT' && /پشتیبان/.test(w.message)));

  // Real in-memory XLSX ZIP package
  const sharedStringsXml = '<?xml version="1.0" encoding="UTF-8"?>'
    + '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="6" uniqueCount="6">'
    + '<si><t>اسپانیایی</t></si>'
    + '<si><t>فارسی</t></si>'
    + '<si><t>دسته‌بندی</t></si>'
    + '<si><t>el libro</t></si>'
    + '<si><t>کتاب</t></si>'
    + '<si><t>آموزش</t></si>'
    + '</sst>';
  const sheet1Xml = '<?xml version="1.0" encoding="UTF-8"?>'
    + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
    + '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>'
    + '<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" t="s"><v>4</v></c><c r="C2" t="s"><v>5</v></c></row>'
    + '</sheetData></worksheet>';
  const xlsxBuf = buildTestZipBuffer([
    { name: 'xl/sharedStrings.xml', content: sharedStringsXml },
    { name: 'xl/worksheets/sheet1.xml', content: sheet1Xml },
  ]);
  const xlsxRes = await readVocabularyFile('vocab.xlsx', xlsxBuf.buffer.slice(xlsxBuf.byteOffset, xlsxBuf.byteOffset + xlsxBuf.byteLength));
  assert.equal(xlsxRes.entries.length, 1);
  assert.equal(xlsxRes.entries[0].sourceText, 'el libro');
  assert.deepEqual(xlsxRes.entries[0].translations, ['کتاب']);
  assert.deepEqual(xlsxRes.entries[0].categoryNames, ['آموزش']);
  assert.equal(typeof readXlsxVocabulary, 'function');
});

// =============================================================================
// 20. VocabularyAudit Parity: FieldValidation Triage, Signatures, Metadata Merge & Global Overlaps
// =============================================================================
test('VocabularyAudit handles FieldValidation manual review items, dismissedSignatures, grammarRole merge, and globalOverlaps', () => {
  const concepts = [
    {
      id: 'p-1',
      scope: 'personal',
      entryType: 'WORD',
      defaultDifficulty: 'EASY',
      grammarRole: 'NOUN',
      isNegative: false,
      categoryIds: [],
      contents: [
        { languageCode: 'es', text: 'El gato', translationIndex: 0 },
        { languageCode: 'fa', text: 'گربه', translationIndex: 0 },
      ],
    },
    {
      id: 'p-2',
      scope: 'personal',
      entryType: 'WORD',
      defaultDifficulty: 'MEDIUM',
      grammarRole: null,
      isNegative: true,
      categoryIds: [],
      contents: [
        { languageCode: 'es', text: 'gato', translationIndex: 0 },
        { languageCode: 'fa', text: 'گربه خانگی', translationIndex: 0 },
      ],
    },
    {
      id: 'p-fv',
      scope: 'personal',
      entryType: 'WORD',
      defaultDifficulty: 'MEDIUM',
      categoryIds: [],
      contents: [
        { languageCode: 'es', text: 'سلام', translationIndex: 0 },
        { languageCode: 'fa', text: 'hola', translationIndex: 0 },
      ],
    },
  ];
  const globalConcepts = [
    {
      id: 'g-1',
      scope: 'global',
      active: true,
      contents: [
        { languageCode: 'es', text: 'El gato', translationIndex: 0 },
        { languageCode: 'fa', text: 'گربه', translationIndex: 0 },
      ],
    },
  ];

  const report1 = scanVocabularyForAudit(concepts, { globalConceptsForOverlap: globalConcepts });
  const mergedGroup = report1.mergedGroups.find((g) => g.primary.concept.id === 'p-1' || g.primary.concept.id === 'p-2');
  assert.ok(mergedGroup, 'Expected El gato and gato to merge');
  assert.equal(mergedGroup.mergedGrammarRole, 'NOUN');
  assert.equal(mergedGroup.mergedIsNegative, true);
  assert.ok(report1.globalOverlaps.length >= 1, 'Expected overlap with global El gato');

  const fvItem = report1.reviewItems.find((r) => r.conceptId === 'p-fv');
  assert.ok(fvItem, 'Expected swapped script item p-fv in reviewItems');
  assert.ok(fvItem.signature && fvItem.signature.startsWith('p-fv:'));

  // Dismiss via content signature: hidden when signature matches, reappears if content changes
  const dismissedPlan = buildAuditExecutionPlan(
    report1,
    report1.reviewItems.map((r) => ({ ...r, userDecision: 'KEEP_ORIGINAL_DISMISS' }))
  );
  assert.ok(dismissedPlan.dismissedSignatures.includes(fvItem.signature));

  const reportDismissed = scanVocabularyForAudit(concepts, {
    dismissedSignatures: new Set(dismissedPlan.dismissedSignatures),
  });
  assert.equal(
    reportDismissed.reviewItems.some((r) => r.conceptId === 'p-fv'),
    false,
    'Dismissed signature should suppress identical manual review item'
  );
});

// =============================================================================
// 21. Sync Trash Preservation (active: false Tombstone Support)
// =============================================================================
test('YadinSyncManager._applyPulledChange preserves personal_concept Trash tombstones (active: false)', async () => {
  const { YadinSyncManager } = await import('../web/js/core/sync.js');
  const stores = new Map();
  const getStoreMap = (storeName, userId) => {
    const k = `${storeName}:${userId}`;
    if (!stores.has(k)) stores.set(k, new Map());
    return stores.get(k);
  };
  const mockDb = {
    getUserRecord: async (s, u, k) => getStoreMap(s, u).get(k) || null,
    putUserRecord: async (s, u, k, d) => { getStoreMap(s, u).set(k, d); },
    deleteUserRecord: async (s, u, k) => { getStoreMap(s, u).delete(k); },
  };
  const mgr = new YadinSyncManager({}, mockDb);
  const uid = 'u-trash';

  await mockDb.putUserRecord('personalConcepts', uid, 'pc-1', {
    id: 'pc-1',
    scope: 'personal',
    active: true,
    version: 2,
    contents: [{ languageCode: 'es', text: 'adiós' }],
  });

  // Pulled delete change should keep soft-deleted record in IDB with active: false for Trash restore
  await mgr._applyPulledChange(uid, {
    entityType: 'personal_concept',
    entityId: 'pc-1',
    operation: 'delete',
    version: 3,
    payload: null,
  });

  const trashed = await mockDb.getUserRecord('personalConcepts', uid, 'pc-1');
  assert.ok(trashed, 'Deleted personal concept must remain in IDB as inactive tombstone');
  assert.equal(trashed.active, false);
  assert.equal(trashed.version, 3);
});



test('Markdown boundary decorations are removed from Spanish headwords and audit', () => {
  for (const [raw, expected] of [['**Servomotor**', 'Servomotor'], ['Placas de hielo**', 'Placas de hielo'], ['__Casa__', 'Casa'], ['**¿Cómo estás?**', '¿Cómo estás?'], ['El / La', 'El / La']]) {
    assert.equal(normalizeSpanishPunctuation(raw), expected);
    assert.equal(cleanAndExtractWord(raw).cleanSourceText, expected);
  }
});

// =============================================================================
// 22. Waterfall Learning Priority & 2-Stage Related Tolerance
// =============================================================================
test('buildReviewSession applies DB-backed priorityStage with userStage, personal-at-userStage, and reverse tier priority', async () => {
  const { matchesReviewPilot, resolveUserStage } = await import('../web/js/core/reviewEngine.js');
  const { pilotStage, MAX_PILOT_STAGE } = await import('../web/js/domain/priorityPilot.js');
  const { todayDayString, addDays } = await import('../web/js/domain/clock.js');

  assert.equal(MAX_PILOT_STAGE, 20);
  assert.equal(resolveUserStage([]), 1);
  assert.equal(resolveUserStage([{ id: 'a', unlockedAt: 1 }, { id: 'b', unlockedAt: 2 }, { id: 'b', unlockedAt: 3 }]), 3);
  assert.equal(resolveUserStage(25), 20);

  const today = todayDayString();
  const yesterday = addDays(today, -1);
  const future30d = addDays(today, 30);

  const makeConcept = (id, es, fa, scope = 'global', priorityStage = null) => ({
    id,
    scope,
    priorityStage,
    active: true,
    categoryId: 'cat-1',
    entryType: 'WORD',
    contents: [
      { languageCode: 'es', text: es, translationIndex: 0 },
      { languageCode: 'fa', text: fa, translationIndex: 0 },
    ],
  });

  const s1a = '411923f7-38a2-47ea-bbeb-aa101e76a086'; // Stage 1
  const s1b = 'cf6b8292-0d00-4b06-85b0-6f5831332329'; // Stage 1
  const s2a = '71fb6872-6795-493a-a396-a8e41578d2db'; // Stage 2
  const s3a = 'c01da3c2-64d0-49b1-bf16-9d8da5178f99'; // Stage 3
  const s4a = 'ac7332ab-328c-4c6a-bb28-c52ad63c9719'; // Stage 4
  const s20a = 'af64dd93-5eb9-4acf-9268-d0b7b8b42f7f'; // Stage 20
  const outPersonal1 = 'personal-unclassified-1';
  const outPersonal2 = 'personal-unclassified-2';
  const outPersonal3 = 'personal-unclassified-3';

  assert.equal(pilotStage({ id: s1a, scope: 'global', priorityStage: 1 }), 1);
  assert.equal(pilotStage({ id: s2a, scope: 'global', priorityStage: 2 }), 2);
  assert.equal(pilotStage({ id: s3a, scope: 'global', priorityStage: 3 }), 3);
  assert.equal(pilotStage({ id: s4a, scope: 'global', priorityStage: 4 }), 4);
  assert.equal(pilotStage({ id: s20a, scope: 'global', priorityStage: 20 }), 20);
  assert.equal(pilotStage(s1a), null, 'String-only ID lookup removed; reads concept.priorityStage');
  assert.equal(pilotStage({
    id: 'dynamic-future-global',
    scope: 'global',
    entryType: 'PHRASE',
    defaultDifficulty: 'HARD',
    contents: [{ languageCode: 'es', text: 'Mañana viajaré a Madrid' }],
  }), 13);
  assert.equal(pilotStage({
    id: 'dynamic-personal-unclassified',
    scope: 'personal',
    priorityStage: 1,
    entryType: 'WORD',
    defaultDifficulty: 'EASY',
    contents: [{ languageCode: 'es', text: 'hola' }],
  }), null);
  assert.equal(matchesReviewPilot(), true);

  const concepts = [
    makeConcept(outPersonal1, 'Mi nota uno', 'یادداشت یک', 'personal', null),
    makeConcept(outPersonal2, 'Mi nota dos', 'یادداشت دو', 'personal', null),
    makeConcept(outPersonal3, 'Mi nota tres', 'یادداشت سه', 'personal', null),
    makeConcept(s20a, 'Disco intervertebral', 'دیسک بین‌مهره‌ای', 'global', 20),
    makeConcept(s4a, 'España', 'اسپانیا', 'global', 4),
    makeConcept(s3a, 'Cabeza', 'سر', 'global', 3),
    makeConcept(s2a, 'Pasar', 'گذراندن', 'global', 2),
    makeConcept(s1a, 'hola', 'سلام', 'global', 1),
    makeConcept(s1b, 'Adiós', 'خداحافظ', 'global', 1),
  ];

  // 1. Fresh account (userStage = 1): personal concepts are treated at userStage (1), followed by higher stages consecutively (2 -> 3 -> 4 -> 20)
  const freshFlash = buildReviewSession({
    concepts,
    learningMap: new Map(),
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    limit: 9,
    achievements: [],
  });
  const freshIds = freshFlash.items.map((i) => i.conceptId);
  assert.equal(freshIds.length, 9);
  assert.deepEqual(new Set(freshIds.slice(0, 5)), new Set([s1a, s1b, outPersonal1, outPersonal2, outPersonal3]));
  assert.equal(freshIds[5], s2a);
  assert.equal(freshIds[6], s3a);
  assert.equal(freshIds[7], s4a);
  assert.equal(freshIds[8], s20a);

  // 2. Practiced personal due concepts appear in priority bucket (userStage = 1) and respect PRACTICED filter
  const dueMap = new Map([
    [`${outPersonal1}:NORMAL`, { conceptId: outPersonal1, direction: 'NORMAL', stage: 'DAILY', lastReviewedDay: yesterday, nextReviewDay: today, fsrsReps: 1 }],
    [`${outPersonal2}:NORMAL`, { conceptId: outPersonal2, direction: 'NORMAL', stage: 'DAILY', lastReviewedDay: yesterday, nextReviewDay: today, fsrsReps: 1 }],
  ]);
  const quizSession = buildReviewSession({
    concepts,
    learningMap: dueMap,
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'QUIZ',
    direction: 'NORMAL',
    limit: 6,
    achievements: [],
  });
  const quizIds = quizSession.items.map((i) => i.conceptId);
  assert.equal(quizIds.length, 6);
  assert.equal(quizIds.includes(outPersonal1), true);
  assert.equal(quizIds.includes(outPersonal2), true);
  assert.equal(quizIds.includes(s20a), false);

  const practicedOnly = buildReviewSession({
    concepts,
    learningMap: dueMap,
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    practiceFilter: 'PRACTICED',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    limit: 5,
    achievements: [],
  });
  assert.deepEqual(new Set(practicedOnly.items.map((i) => i.conceptId)), new Set([outPersonal1, outPersonal2]));

  // 3. REVERSE direction preserves Tier 1 (NORMAL LEARNED) > Tier 2 (NORMAL PRACTICED) > Tier 3 (stage priority with personal at userStage)
  const reverseMap = new Map([
    [`${outPersonal3}:NORMAL`, { conceptId: outPersonal3, direction: 'NORMAL', stage: 'LEARNED', lastReviewedDay: yesterday, nextReviewDay: null }],
    [`${outPersonal2}:NORMAL`, { conceptId: outPersonal2, direction: 'NORMAL', stage: 'WEEKLY', lastReviewedDay: yesterday, nextReviewDay: today }],
  ]);
  const reverseSess = buildReviewSession({
    concepts,
    learningMap: reverseMap,
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'FLASHCARD',
    direction: 'REVERSE',
    limit: 9,
    achievements: [],
  });
  const revIds = reverseSess.items.map((i) => i.conceptId);
  assert.equal(revIds[0], outPersonal3);
  assert.equal(revIds[1], outPersonal2);
  assert.deepEqual(new Set(revIds.slice(2, 5)), new Set([s1a, s1b, outPersonal1]));
  assert.equal(revIds[5], s2a);
  assert.equal(revIds[6], s3a);
  assert.equal(revIds[7], s4a);
  assert.equal(revIds[8], s20a);

  // 4. Related review with 2-stage tolerance:
  //    Stage 1 anchor promotes Stage 2 & Stage 3 (<= 1 + 2), does NOT promote Stage 4 (> 1 + 2), unclassified, or future-scheduled (30d) cards
  const s1c = 'cf60159e-4f52-4517-8e3c-c873c44add0a';
  const s2b = '65bb7694-d68b-4cb0-8a1d-983092791854'; // Stage 2, scheduled 30 days in future
  const s1d = '97b81034-5572-4a28-a38c-2593bc46c192';
  const toleranceConcepts = [
    makeConcept(s1a, 'uno', 'یک', 'global', 1),
    makeConcept(s1b, 'dos', 'دو', 'global', 1),
    makeConcept(s1c, 'tres', 'سه', 'global', 1),
    makeConcept(s1d, 'cero', 'صفر', 'global', 1),
    makeConcept(s2a, 'cuatro', 'چهار', 'global', 2),
    makeConcept(s2b, 'cinco', 'پنج', 'global', 2),
    makeConcept(s3a, 'seis', 'شش', 'global', 3),
    makeConcept(s4a, 'siete', 'هفت', 'global', 4),
    makeConcept(outPersonal1, 'nota', 'یادداشت', 'personal', null),
  ];
  const toleranceMap = new Map([
    [`${s1a}:NORMAL`, { conceptId: s1a, direction: 'NORMAL', stage: 'WEEKLY', lastReviewedDay: yesterday, nextReviewDay: yesterday, fsrsReps: 2 }],
    [`${s1b}:NORMAL`, { conceptId: s1b, direction: 'NORMAL', stage: 'WEEKLY', lastReviewedDay: yesterday, nextReviewDay: yesterday, fsrsReps: 2 }],
    [`${s1c}:NORMAL`, { conceptId: s1c, direction: 'NORMAL', stage: 'WEEKLY', lastReviewedDay: yesterday, nextReviewDay: yesterday, fsrsReps: 2 }],
    [`${s1d}:NORMAL`, { conceptId: s1d, direction: 'NORMAL', stage: 'WEEKLY', lastReviewedDay: yesterday, nextReviewDay: yesterday, fsrsReps: 2 }],
    [`${s2b}:NORMAL`, { conceptId: s2b, direction: 'NORMAL', stage: 'MONTHLY', lastReviewedDay: yesterday, nextReviewDay: future30d, fsrsReps: 3 }],
  ]);
  const relSess = buildReviewSession({
    concepts: toleranceConcepts,
    learningMap: toleranceMap,
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    limit: 5,
    relatedReview: true,
    relatedScores: (id) => (id === s1a || id === s1b || id === s1c || id === s1d)
      ? new Map([[s2a, 0.9], [s2b, 0.95], [s3a, 0.85], [s4a, 0.99], [outPersonal1, 0.99]])
      : new Map(),
    achievements: [],
  });
  const relIds = relSess.items.map((i) => i.conceptId);
  assert.equal(relIds.length, 5);
  assert.equal(relIds.includes(s2a), true, 'Stage 2 (+1) related word must be promoted');
  assert.equal(relIds.includes(s3a), true, 'Stage 3 (+2) related word must be promoted');
  assert.equal(relIds.includes(s4a), false, 'Stage 4 (+3) exceeds 2-stage tolerance and must NOT be promoted');
  assert.equal(relIds.includes(outPersonal1), false, 'Personal word (null pilotStage) must NOT be promoted via relation tolerance');
  assert.equal(relIds.includes(s2b), false, 'Future-scheduled (30d) related word must NOT be pulled into session');
});

test('ReviewSelectionSystem: 70/30 split, backlog minFresh=1, overdue-first, consecutive fresh fallback, and WEEKLY/MONTHLY/LEARNED + filter ordering', () => {
  const mk = (id, es, fa, priorityStage, scope = 'global', categoryId = 'cat-a') => ({
    id,
    scope,
    priorityStage,
    categoryId,
    active: true,
    entryType: 'WORD',
    defaultDifficulty: 'EASY',
    contents: [
      { languageCode: 'es', text: es, translationIndex: 0 },
      { languageCode: 'fa', text: fa, translationIndex: 0 },
    ],
  });

  const due = (id, stage = 'WEEKLY', nextReviewDay = '2026-01-01') => [
    `${id}:NORMAL`,
    { conceptId: id, direction: 'NORMAL', stage, lastReviewedDay: '2025-12-01', nextReviewDay, fsrsReps: 2 },
  ];

  // 1. 70/30 split with backlog: 8 priority due (stage 1), 3 priority fresh (stage 1), 5 higher due (stage 5)
  const concepts = [
    ...Array.from({ length: 8 }, (_, i) => mk(`p-due-${i}`, `pd${i}`, `پ${i}`, 1)),
    ...Array.from({ length: 3 }, (_, i) => mk(`p-fresh-${i}`, `pf${i}`, `ت${i}`, 1)),
    ...Array.from({ length: 5 }, (_, i) => mk(`h-due-${i}`, `hd${i}`, `ب${i}`, 5)),
    mk('h-fresh-6', 'hf6', 'ج۶', 6),
    mk('h-fresh-10', 'hf10', 'ج۱۰', 10),
  ];
  const learningMap = new Map([
    ...Array.from({ length: 8 }, (_, i) => due(`p-due-${i}`, 'WEEKLY', i === 7 ? '2020-01-01' : `2026-01-0${i + 1}`)),
    ...Array.from({ length: 5 }, (_, i) => due(`h-due-${i}`, 'WEEKLY', `2026-01-0${i + 1}`)),
  ]);

  const sess = buildReviewSession({
    concepts,
    learningMap,
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    limit: 10,
    achievements: [], // userStage = 1
  });
  const ids = sess.items.map((i) => i.conceptId);
  assert.equal(ids.length, 10);
  const higherDueCount = ids.filter((id) => id.startsWith('h-due-')).length;
  const freshCount = ids.filter((id) => id.startsWith('p-fresh-')).length;
  assert.equal(higherDueCount, 3, 'Higher-stage practiced due cards get ~30% share (3 of 10)');
  assert.equal(freshCount, 1, 'Backlog must still guarantee at least minFreshOnBacklog=1 fresh card');
  assert.equal(ids[0], 'p-due-7', 'Oldest overdue priority card must appear first within stage 1');

  // 2. When fresh in 1..userStage is exhausted, pull consecutive next-stage fresh (stage 6 before stage 10)
  const freshOnly = [
    mk('f-10', 'diez', 'ده', 10),
    mk('f-6', 'seis', 'شش', 6),
    mk('f-2', 'dos', 'دو', 2),
  ];
  const fallbackSess = buildReviewSession({
    concepts: freshOnly,
    learningMap: new Map(),
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    limit: 3,
    achievements: [], // userStage = 1
  });
  assert.deepEqual(fallbackSess.items.map((i) => i.conceptId), ['f-2', 'f-6', 'f-10']);

  // 3. WEEKLY / MONTHLY / LEARNED keep stage asc + overdue-first ordering
  const weeklyConcepts = [
    mk('w-5', 'cinco', 'پنج', 5),
    mk('w-1-newer', 'uno', 'یک', 1),
    mk('w-1-older', 'dos', 'دو', 1),
  ];
  const weeklyMap = new Map([
    due('w-5', 'WEEKLY', '2020-01-01'),
    due('w-1-newer', 'WEEKLY', '2026-01-05'),
    due('w-1-older', 'WEEKLY', '2026-01-01'),
  ]);
  const weeklySess = buildReviewSession({
    concepts: weeklyConcepts,
    learningMap: weeklyMap,
    difficultyMap: new Map(),
    reviewType: 'WEEKLY',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    limit: 10,
    achievements: [],
  });
  assert.deepEqual(weeklySess.items.map((i) => i.conceptId), ['w-1-older', 'w-1-newer', 'w-5']);

  // 4. Active user filter bypasses userStage split while keeping stage asc + overdue-first
  const filteredConcepts = [
    mk('fc-due-1', 'uno', 'یک', 1, 'global', 'cat-x'),
    mk('fc-due-5', 'cinco', 'پنج', 5, 'global', 'cat-x'),
  ];
  const filteredMap = new Map([
    due('fc-due-1', 'WEEKLY', '2026-01-02'),
    due('fc-due-5', 'WEEKLY', '2026-01-01'),
  ]);
  const filteredSess = buildReviewSession({
    concepts: filteredConcepts,
    learningMap: filteredMap,
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    categoryId: 'cat-x',
    limit: 10,
    achievements: [],
  });
  assert.deepEqual(filteredSess.items.map((i) => i.conceptId), ['fc-due-1', 'fc-due-5']);

  // 5. BUG-04 boundary capacities: 0, 1, 2, 3, 5, 20 and capacity=1 fallback when priority is empty
  const cap0 = selectWithPrioritySplit(concepts, {
    learningMap,
    direction: 'NORMAL',
    userStage: 1,
    limit: 0,
  });
  assert.equal(cap0.length, 0);

  const cap1 = buildReviewSession({
    concepts,
    learningMap,
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    limit: 1,
    achievements: [],
  });
  assert.deepEqual(cap1.items.map((i) => i.conceptId), ['p-due-7'], 'Capacity 1 puts oldest overdue priority card first instead of forcing higher stage');

  const cap2 = buildReviewSession({
    concepts,
    learningMap,
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    limit: 2,
    achievements: [],
  });
  const cap2Ids = cap2.items.map((i) => i.conceptId);
  assert.equal(cap2Ids.filter((id) => id.startsWith('p-due-')).length, 1);
  assert.equal(cap2Ids.filter((id) => id.startsWith('h-due-')).length, 1);

  const cap3 = buildReviewSession({
    concepts,
    learningMap,
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    limit: 3,
    achievements: [],
  });
  const cap3Ids = cap3.items.map((i) => i.conceptId);
  assert.equal(cap3Ids.filter((id) => id.startsWith('p-')).length, 2);
  assert.equal(cap3Ids.filter((id) => id.startsWith('p-fresh-')).length, 1);
  assert.equal(cap3Ids.filter((id) => id.startsWith('h-due-')).length, 1);

  const cap5 = buildReviewSession({
    concepts,
    learningMap,
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    limit: 5,
    achievements: [],
  });
  const cap5Ids = cap5.items.map((i) => i.conceptId);
  assert.equal(cap5Ids.filter((id) => id.startsWith('p-')).length, 3);
  assert.equal(cap5Ids.filter((id) => id.startsWith('h-due-')).length, 2);

  const cap1HigherFallback = buildReviewSession({
    concepts: [mk('h-only-due', 'alto', 'بالا', 5)],
    learningMap: new Map([due('h-only-due', 'WEEKLY', '2026-01-01')]),
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    limit: 1,
    achievements: [],
  });
  assert.deepEqual(cap1HigherFallback.items.map((i) => i.conceptId), ['h-only-due'], 'Capacity 1 falls back to higherDue when priority bucket is empty');
});

// =============================================================================
// 23. Subscription Entitlement, Quota Day, Timezone Delay & Review Gating
// =============================================================================
test('SubscriptionEntitlement: evaluateWebEntitlement status boundaries and offline lease tampering', () => {
  const baseNowIso = '2026-12-10T12:00:00Z';
  const baseNowMs = Date.parse(baseNowIso);

  const mkUser = (subOverrides = {}, userOverrides = {}) => ({
    id: 'u-1',
    role: 'user',
    status: 'active',
    timeZone: 'Asia/Tehran',
    subscription: {
      plan: '1m',
      status: 'ACTIVE',
      startedAt: '2026-12-01T12:00:00Z',
      expiresAt: '2026-12-31T12:00:00Z',
      offlineValidUntil: '2026-12-17T12:00:00Z',
      serverNow: baseNowIso,
      timeZone: 'Asia/Tehran',
      policy: {
        policyVersion: 1,
        enforcementEnabled: true,
        dailyFreeCap: 20,
        maxFreeStage: 3,
        trialDays: 7,
        expiringSoonHours: 72,
        offlineLeaseDays: 7,
      },
      ...subOverrides,
    },
    ...userOverrides,
  });

  // 1. Exactly 72h remaining -> EXPIRING_SOON with full access
  const exact72h = evaluateWebEntitlement(
    mkUser({ expiresAt: new Date(baseNowMs + 72 * 3600 * 1000).toISOString() }),
    { nowMs: baseNowMs, lastVerifiedServerMs: baseNowMs, lastVerifiedClientMs: baseNowMs, isOnline: true }
  );
  assert.equal(exact72h.status, 'EXPIRING_SOON');
  assert.equal(exact72h.isFullAccess, true);
  assert.equal(exact72h.entitlements.maxDailyReviews, null);
  assert.equal(exact72h.entitlements.canBatchImport, true);
  assert.equal(exact72h.entitlements.canActivateFsrs, true);

  // 2. Above 72h -> ACTIVE
  const active = evaluateWebEntitlement(
    mkUser({ expiresAt: new Date(baseNowMs + 73 * 3600 * 1000).toISOString() }),
    { nowMs: baseNowMs, lastVerifiedServerMs: baseNowMs, lastVerifiedClientMs: baseNowMs, isOnline: true }
  );
  assert.equal(active.status, 'ACTIVE');
  assert.equal(active.isFullAccess, true);

  // 3. Zero and -1s remaining -> EXPIRED with Basic limits & open sync
  for (const deltaMs of [0, -1000]) {
    const expired = evaluateWebEntitlement(
      mkUser({ expiresAt: new Date(baseNowMs + deltaMs).toISOString() }),
      { nowMs: baseNowMs, lastVerifiedServerMs: baseNowMs, lastVerifiedClientMs: baseNowMs, isOnline: true }
    );
    assert.equal(expired.status, 'EXPIRED');
    assert.equal(expired.isFullAccess, false);
    assert.equal(expired.entitlements.maxDailyReviews, 20);
    assert.equal(expired.entitlements.maxNewPublicStage, 3);
    assert.equal(expired.entitlements.canActivateFsrs, false);
    assert.equal(expired.entitlements.canContinueFsrs, true);
    assert.equal(expired.entitlements.canBatchImport, false);
    assert.equal(expired.entitlements.canSync, true);
  }

  // 4. PAUSED, FREE, INVALID, UNLIMITED
  const paused = evaluateWebEntitlement(
    mkUser({ status: 'PAUSED', pausedAt: baseNowIso, pausedRemainingSeconds: 864000 }),
    { nowMs: baseNowMs, isOnline: true }
  );
  assert.equal(paused.status, 'PAUSED');
  assert.equal(paused.isFullAccess, false);
  assert.equal(paused.daysRemaining, 10);

  const free = evaluateWebEntitlement(
    mkUser({ plan: 'free', status: 'FREE', expiresAt: null }),
    { nowMs: baseNowMs, isOnline: true }
  );
  assert.equal(free.status, 'FREE');
  assert.equal(free.isFullAccess, false);

  const invalid = evaluateWebEntitlement(
    mkUser({ plan: '3m', status: 'ACTIVE', expiresAt: null }),
    { nowMs: baseNowMs, isOnline: true }
  );
  assert.equal(invalid.status, 'INVALID');
  assert.equal(invalid.isFullAccess, false);

  const unlim = evaluateWebEntitlement(
    mkUser({ plan: 'unlimited', status: 'UNLIMITED', expiresAt: null, offlineValidUntil: null }),
    { nowMs: baseNowMs, lastVerifiedServerMs: baseNowMs, lastVerifiedClientMs: baseNowMs, isOnline: true }
  );
  assert.equal(unlim.status, 'UNLIMITED');
  assert.equal(unlim.isFullAccess, true);
  assert.equal(unlim.isUnlimited, true);

  // 5. enforcementEnabled = false overrides expired/free to full access
  const killSwitch = evaluateWebEntitlement(
    mkUser({
      plan: 'free',
      status: 'FREE',
      expiresAt: null,
      policy: { policyVersion: 2, enforcementEnabled: false, dailyFreeCap: 20, maxFreeStage: 3, trialDays: 7, expiringSoonHours: 72, offlineLeaseDays: 7 },
    }),
    { nowMs: baseNowMs, isOnline: true }
  );
  assert.equal(killSwitch.isFullAccess, true);
  assert.equal(killSwitch.entitlements.maxDailyReviews, null);

  // 6. Legacy user payload without `subscription` defaults to open access
  const legacy = evaluateWebEntitlement({ id: 'u-legacy', role: 'user', status: 'active' }, { nowMs: baseNowMs });
  assert.equal(legacy.legacyUnmigrated, true);
  assert.equal(legacy.isFullAccess, true);

  // 7. Offline lease valid -> full access; offline lease expired -> needsOnlineVerification & Basic; backward clock tamper -> blocked offline
  const withinLease = evaluateWebEntitlement(
    mkUser(),
    { nowMs: baseNowMs + 3 * 86400 * 1000, lastVerifiedServerMs: baseNowMs, lastVerifiedClientMs: baseNowMs, isOnline: false }
  );
  assert.equal(withinLease.isFullAccess, true);
  assert.equal(withinLease.needsOnlineVerification, false);

  const pastLease = evaluateWebEntitlement(
    mkUser(),
    { nowMs: baseNowMs + 8 * 86400 * 1000, lastVerifiedServerMs: baseNowMs, lastVerifiedClientMs: baseNowMs, isOnline: false }
  );
  assert.equal(pastLease.isFullAccess, false);
  assert.equal(pastLease.needsOnlineVerification, true);

  const tamperedClock = evaluateWebEntitlement(
    mkUser(),
    { nowMs: baseNowMs - 5 * 3600 * 1000, lastVerifiedServerMs: baseNowMs, lastVerifiedClientMs: baseNowMs, isOnline: false }
  );
  assert.equal(tamperedClock.clockUntrusted, true);
  assert.equal(tamperedClock.isFullAccess, false);
  assert.equal(tamperedClock.needsOnlineVerification, true);
});

test('SubscriptionEntitlement: quotaDay, DST, delayed timezone change, and tomorrow cap rule', () => {
  // Fixed UTC 2026-12-10T21:00:00Z = 2026-12-11T00:30:00 in Asia/Tehran (+03:30)
  const utcEveningMs = Date.parse('2026-12-10T21:00:00Z');
  assert.equal(formatQuotaDay(utcEveningMs, 'UTC'), '2026-12-10');
  assert.equal(formatQuotaDay(utcEveningMs, 'Asia/Tehran'), '2026-12-11');

  // DST transition in America/New_York: 2026-03-08T06:30:00Z (01:30 EST) -> 2026-03-08T07:30:00Z (03:30 EDT)
  assert.equal(formatQuotaDay(Date.parse('2026-03-08T06:30:00Z'), 'America/New_York'), '2026-03-08');
  assert.equal(formatQuotaDay(Date.parse('2026-03-08T07:30:00Z'), 'America/New_York'), '2026-03-08');

  // Mid-day timezone switch from Tehran to America/Los_Angeles delays until next calendar day in active TZ
  const t1 = Date.parse('2026-12-10T10:00:00Z'); // 2026-12-10 in Tehran
  const first = resolveEffectiveQuotaTimeZone('Asia/Tehran', null, t1);
  assert.equal(first.effectiveTimeZone, 'Asia/Tehran');

  const midDaySwitch = resolveEffectiveQuotaTimeZone('America/Los_Angeles', first.nextTzState, t1 + 3600 * 1000);
  assert.equal(midDaySwitch.effectiveTimeZone, 'Asia/Tehran', 'Mid-day TZ switch must hold until next calendar day in active TZ');
  assert.equal(midDaySwitch.nextTzState.pendingTimeZone, 'America/Los_Angeles');

  const nextDayInTehran = Date.parse('2026-12-10T21:00:00Z'); // 2026-12-11 00:30 in Tehran
  const activated = resolveEffectiveQuotaTimeZone('America/Los_Angeles', midDaySwitch.nextTzState, nextDayInTehran);
  assert.equal(activated.effectiveTimeZone, 'America/Los_Angeles');

  // Tomorrow cap rule: today uses previousDailyFreeCap, from effectiveFromDay uses new dailyFreeCap
  const capPolicy = {
    dailyFreeCap: 10,
    previousDailyFreeCap: 20,
    dailyCapEffectiveFromDay: '2026-12-12',
  };
  assert.equal(resolveEffectiveDailyCap(capPolicy, '2026-12-11'), 20);
  assert.equal(resolveEffectiveDailyCap(capPolicy, '2026-12-12'), 10);
});

test('SubscriptionEntitlement: quota counting ignores legacy & FULL rows and deduplicates attempt IDs', () => {
  const rows = [
    // Legacy rows (no quotaDay / entitlementTier) -> ignored
    { id: 'r1', reviewAttemptId: 'a1', conceptId: 'c1', reviewedDay: '2026-12-10' },
    { id: 'r2', reviewAttemptId: 'a2', conceptId: 'c2', quotaDay: '2026-12-10', entitlementTier: null },
    // FULL tier row -> ignored
    { id: 'r3', reviewAttemptId: 'a3', conceptId: 'c3', quotaDay: '2026-12-10', entitlementTier: 'FULL' },
    // Other quotaDay -> ignored
    { id: 'r4', reviewAttemptId: 'a4', conceptId: 'c4', quotaDay: '2026-12-09', entitlementTier: 'BASIC' },
    // Duplicate attemptId -> counted once
    { id: 'r5', reviewAttemptId: 'a5', conceptId: 'c5', quotaDay: '2026-12-10', entitlementTier: 'BASIC' },
    { id: 'r6', reviewAttemptId: 'a5', conceptId: 'c5', quotaDay: '2026-12-10', entitlementTier: 'BASIC' },
  ];
  assert.equal(countUsedBasicReviewsToday(rows, '2026-12-10'), 1);

  const basicEntitlement = { quotaDay: '2026-12-10', entitlements: { maxDailyReviews: 20 } };
  const rows19 = Array.from({ length: 19 }, (_, idx) => ({
    id: `b-${idx}`,
    reviewAttemptId: `att-${idx}`,
    conceptId: `c-${idx}`,
    quotaDay: '2026-12-10',
    entitlementTier: 'BASIC',
  }));
  assert.deepEqual(getRemainingDailyQuota(basicEntitlement, rows19), { limit: 20, used: 19, remaining: 1 });
  const rows20 = [...rows19, { id: 'b-19', reviewAttemptId: 'att-19', conceptId: 'c-19', quotaDay: '2026-12-10', entitlementTier: 'BASIC' }];
  assert.deepEqual(getRemainingDailyQuota(basicEntitlement, rows20), { limit: 20, used: 20, remaining: 0 });
});

test('SubscriptionEntitlement: review session gates new stages, keeps practiced Stage 4/20 & personal words, and blocks +2 tolerance promotion into locked stages', () => {
  const s1a = '411923f7-38a2-47ea-bbeb-aa101e76a086'; // Stage 1
  const s2a = '71fb6872-6795-493a-a396-a8e41578d2db'; // Stage 2
  const s3a = 'c01da3c2-64d0-49b1-bf16-9d8da5178f99'; // Stage 3
  const s4a = 'ac7332ab-328c-4c6a-bb28-c52ad63c9719'; // Stage 4
  const s5a = 'c9b1f829-6709-4269-a748-cb5b9e765f7a'; // Stage 5
  const s20a = 'af64dd93-5eb9-4acf-9268-d0b7b8b42f7f'; // Stage 20
  const unclassifiedPublicId = '00000000-0000-4000-8000-000000000901';
  const personalId = '00000000-0000-4000-8000-000000000902';

  assert.equal(pilotStage({ id: s1a, scope: 'global', priorityStage: 1 }), 1);
  assert.equal(pilotStage({ id: s3a, scope: 'global', priorityStage: 3 }), 3);
  assert.equal(pilotStage({ id: s4a, scope: 'global', priorityStage: 4 }), 4);
  assert.equal(pilotStage({ id: s5a, scope: 'global', priorityStage: 5 }), 5);
  assert.equal(pilotStage({ id: s20a, scope: 'global', priorityStage: 20 }), 20);
  assert.equal(pilotStage(unclassifiedPublicId), null);

  const mkConcept = (id, es, fa, scope = 'global', defaultDifficulty = 'EASY', priorityStage = null) => ({
    id,
    scope,
    priorityStage,
    active: true,
    entryType: 'WORD',
    defaultDifficulty,
    contents: [
      { languageCode: 'es', text: es, translationIndex: 0 },
      { languageCode: 'fa', text: fa, translationIndex: 0 },
    ],
  });

  const concepts = [
    mkConcept(s1a, 'uno', 'یک', 'global', 'EASY', 1),
    mkConcept(s3a, 'tres', 'سه', 'global', 'EASY', 3),
    mkConcept(s4a, 'cuatro', 'چهار', 'global', 'EASY', 4),
    mkConcept(s5a, 'cinco', 'پنج', 'global', 'EASY', 5),
    mkConcept(s20a, 'veinte', 'بیست', 'global', 'EASY', 20),
    mkConcept(unclassifiedPublicId, 'esdrújulo', 'کلمه', 'global', 'HARD', null),
    mkConcept(personalId, 'mi palabra', 'واژه من', 'personal', 'EASY', null),
  ];

  // s4a practiced in NORMAL, s20a practiced via history in REVERSE -> both entitled even in REVERSE/NORMAL
  const learningMap = new Map([
    [`${s4a}:NORMAL`, { conceptId: s4a, direction: 'NORMAL', stage: 'WEEKLY', lastReviewedDay: '2026-12-01', nextReviewDay: '2026-12-01', fsrsReps: 2 }],
  ]);
  const historyRows = [
    { id: 'h1', reviewAttemptId: 'att-prev', conceptId: s20a, direction: 'REVERSE', reviewedDay: '2026-12-02', quotaDay: '2026-12-02', entitlementTier: 'FULL' },
  ];
  const practicedSet = buildPracticedConceptSet(learningMap, historyRows);

  const basicEntitlement = {
    isFullAccess: false,
    status: 'EXPIRED',
    quotaDay: '2026-12-10',
    entitlements: {
      maxDailyReviews: 20,
      maxNewPublicStage: 3,
      canActivateFsrs: false,
      canContinueFsrs: true,
      canSync: true,
      canBatchImport: false,
    },
  };

  assert.equal(pilotStage(concepts[5]), 11, 'Future public HARD word resolves dynamically to Stage 11');
  assert.equal(isConceptEntitled(concepts[0], basicEntitlement, practicedSet), true, 'Stage 1 allowed');
  assert.equal(isConceptEntitled(concepts[1], basicEntitlement, practicedSet), true, 'Stage 3 allowed');
  assert.equal(isConceptEntitled(concepts[2], basicEntitlement, practicedSet), true, 'Stage 4 practiced allowed');
  assert.equal(isConceptEntitled(concepts[3], basicEntitlement, practicedSet), false, 'Unpracticed Stage 5 blocked');
  assert.equal(isConceptEntitled(concepts[4], basicEntitlement, practicedSet), true, 'Stage 20 practiced in REVERSE allowed');
  assert.equal(isConceptEntitled(concepts[5], basicEntitlement, practicedSet), false, 'Unpracticed Stage 11 dynamic public word blocked');
  assert.equal(isConceptEntitled({ id: 'blank-public', scope: 'global', active: true, contents: [] }, basicEntitlement, practicedSet), false, 'Unclassified unpracticed public word blocked');
  assert.equal(isConceptEntitled(concepts[6], basicEntitlement, practicedSet), true, 'Personal word always allowed');

  // Related review +2 tolerance from s3a must NOT promote unpracticed s5a (Stage 3 + 2 = 5 > maxFreeStage 3)
  const relBasicSess = buildReviewSession({
    concepts: [
      mkConcept(s3a, 'tres', 'سه', 'global', 'EASY', 3),
      mkConcept(s5a, 'cinco', 'پنج', 'global', 'EASY', 5),
      mkConcept(personalId, 'mi palabra', 'واژه من', 'personal', 'EASY', null),
    ],
    learningMap: new Map(),
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    limit: 10,
    relatedReview: true,
    relatedScores: (id) => (id === s3a ? new Map([[s5a, 0.99]]) : new Map()),
    achievements: [],
    entitlement: basicEntitlement,
    historyRows,
  });
  const relIds = relBasicSess.items.map((i) => i.conceptId);
  assert.equal(relIds.includes(s3a), true);
  assert.equal(relIds.includes(personalId), true);
  assert.equal(relIds.includes(s5a), false, '+2 related tolerance must NOT unlock unpracticed Stage 5 in BASIC');

  // Daily quota cap trims session limit before returning items
  const cappedSess = buildReviewSession({
    concepts: [mkConcept(s1a, 'uno', 'یک'), mkConcept(s2a, 'dos', 'دو'), mkConcept(s3a, 'tres', 'سه')],
    learningMap: new Map(),
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    limit: 20,
    achievements: [],
    entitlement: basicEntitlement,
    usedBasicToday: 18,
  });
  assert.equal(cappedSess.items.length, 2);
  assert.equal(cappedSess.quotaRemainingAtStart, 2);
  assert.equal(cappedSess.entitlementTier, 'BASIC');
  assert.equal(cappedSess.stopReason, null);

  // Stop reason distinctions: DAILY_QUOTA_REACHED vs STAGE_LOCKED_NO_NEW vs QUEUE_EMPTY
  const stoppedByQuota = buildReviewSession({
    concepts: [mkConcept(s1a, 'uno', 'یک')],
    learningMap: new Map(),
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    limit: 20,
    achievements: [],
    entitlement: basicEntitlement,
    usedBasicToday: 20,
  });
  assert.equal(stoppedByQuota.items.length, 0);
  assert.equal(stoppedByQuota.stopReason, 'DAILY_QUOTA_REACHED');

  const stoppedByStage = buildReviewSession({
    concepts: [mkConcept(s5a, 'cinco', 'پنج', 'global', 'EASY', 5)],
    learningMap: new Map(),
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    limit: 20,
    achievements: [],
    entitlement: basicEntitlement,
    usedBasicToday: 0,
  });
  assert.equal(stoppedByStage.items.length, 0);
  assert.equal(stoppedByStage.stopReason, 'STAGE_LOCKED_NO_NEW');

  assert.equal(
    classifyReviewStopReason({ entitlement: basicEntitlement, remainingQuota: 5, entitledPoolLength: 0, preEntitlementPoolLength: 0 }),
    'QUEUE_EMPTY'
  );
  assert.equal(
    classifyReviewStopReason({
      entitlement: basicEntitlement,
      remainingQuota: 5,
      entitledPoolLength: 0,
      preEntitlementPoolLength: 0,
      filtersActive: true,
      overallDueCount: 4,
    }),
    'FILTER_EXCLUDED_ALL'
  );

  const stoppedByFilter = buildReviewSession({
    concepts: [mkConcept('s1-ready', 'uno', 'یک', 'global', 'EASY', 1)],
    learningMap: new Map(),
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    difficultyFilter: ['HARD'],
    limit: 20,
    achievements: [],
    entitlement: basicEntitlement,
    usedBasicToday: 0,
  });
  assert.equal(stoppedByFilter.items.length, 0);
  assert.equal(stoppedByFilter.stopReason, 'FILTER_EXCLUDED_ALL');
  assert.equal(stoppedByFilter.overallDueCount, 1);
});

test('Clean only field edges after language separation', () => {
  assert.deepEqual(parseVocabularyText('Pasa — رد می‌شود، * اتفاق می‌افتد').entries[0].translations, ['رد می‌شود','اتفاق می‌افتد']);
  assert.deepEqual(parseVocabularyText('Pasa — * عبور می‌کند').entries[0].translations, ['عبور می‌کند']);
  assert.equal(parseVocabularyText('casa / خانه').entries[0].sourceText,'casa');
  for (const word of ['Tienda /','Tienda/','/ Tienda','Tienda //','Tienda / ;']) assert.equal(normalizeSpanishPunctuation(word), 'Tienda');
  assert.equal(normalizeSpanishPunctuation('Bueno / Buena /'), 'Bueno / Buena');
  assert.equal(normalizeSpanishPunctuation('Bueno / Buena / ;'), 'Bueno / Buena');
  for (const word of ['el / la estudiante','A/B','https://example.com/','***','/']) assert.equal(normalizeSpanishPunctuation(word), word);
  for (const tr of ['* کشمش','**کشمش**','• کشمش','- کشمش','کشمش /']) assert.equal(normalizePersianTranslation(tr), 'کشمش');
  assert.equal(normalizePersianTranslation('* کشمش (اسم - انگور خشک‌شده)'), 'کشمش (اسم - انگور خشک‌شده)');
  for (const tr of ['۲ * ۳','۱/۲','کشمش (اسم - انگور خشک‌شده)']) assert.equal(normalizePersianTranslation(tr), tr);
});

// Admin confirmations are constructed before the transport is called.
test('Unlimited to timed plan shows the effective days, including custom durations', async () => {
  const { subscriptionConfirmation } = await import('../web/js/ui/adminView.js');
  const sub = { plan: 'unlimited', status: 'UNLIMITED' };
  const change = { action:'set_plan', plan:'1m' };
  assert.match(subscriptionConfirmation(sub, change), /نامحدود.*۳۰/);
  assert.match(subscriptionConfirmation(sub, {...change,days:12}), /۱۲/);
  assert.equal(subscriptionConfirmation(sub, {action:'extend_days'}), '');
  for (const action of ['expire_now','make_free']) assert.ok(subscriptionConfirmation(sub,{action}));
});

test('Warm startup reuses hydrated vocabulary without re-reading all local records', async () => {
  const { YadinSyncManager } = await import('../web/js/core/sync.js');
  const meta = {global_vocab_revision:136,global_relations_synced_rev:136,global_relations_synced_count:1,global_priority_stage_rev:136};
  const db = {getMeta: async key=>meta[key], getAllGlobalConcepts:async()=>assert.fail('duplicate read')};
  const api = {vocabularyManifest:async()=>({revisionNumber:136,conceptCount:2,relationsCount:1})};
  const manager = new YadinSyncManager(api,db);
  const cached = {revision:136,concepts:[{id:1,grammarRole:'NOUN'},{id:2}]};
  assert.equal((await manager.syncGlobalVocabulary(null,cached)).updated,false);
  meta.global_complete_snapshot_rev=136;
  cached.concepts[0].grammarRole=null;
  assert.equal((await manager.syncGlobalVocabulary(null,cached)).updated,false);
  let downloads=0;
  api.vocabularySnapshot=async()=>{ downloads++;return {revisionNumber:136,items:[{id:1},{id:2}]}; };
  db.setMeta=async(k,v)=>{meta[k]=v;};
  db.putGlobalConceptsBatch=async()=>{};
  await manager.syncGlobalVocabulary(null,{revision:136,concepts:[]});
  assert.equal(downloads,1);
});

test('deduplicateConceptRelations keeps one most-specific link per target and preserves confusable blocking', () => {
  const deduped = deduplicateConceptRelations([
    { id: 'r1', sourceConceptId: 'haces', targetConceptId: 'hacer', relatedConceptId: 'hacer', relatedEs: 'Hacer', relationType: 'USED_IN', isIncoming: false, confidence: 0.88, source: 'SEED' },
    { id: 'r2', sourceConceptId: 'haces', targetConceptId: 'hacer', relatedConceptId: 'hacer', relatedEs: 'Hacer', relationType: 'INFLECTED_FORM', isIncoming: false, confidence: 0.94, source: 'SEED', note: 'صرف فعل' },
    { id: 'r3', sourceConceptId: 'haces', targetConceptId: 'pair', relatedConceptId: 'pair', relatedEs: 'Pair', relationType: 'CONTRAST', isIncoming: false, confidence: 0.95, source: 'SEED' },
    { id: 'r4', sourceConceptId: 'haces', targetConceptId: 'pair', relatedConceptId: 'pair', relatedEs: 'Pair', relationType: 'RELATED_TO', isIncoming: false, confidence: 1.0, source: 'USER' },
  ]);
  assert.equal(deduped.length, 2);
  const hacer = deduped.find((e) => e.relatedConceptId === 'hacer');
  assert.equal(hacer.relationType, 'INFLECTED_FORM');
  const pair = deduped.find((e) => e.relatedConceptId === 'pair');
  assert.equal(pair.source, 'USER');
  assert.equal(pair.blocksPromotion, true);
  assert.equal(relatedScores('haces', new Map([['haces', deduped]]), new Map()).has('pair'), false);
});

test('computeReviewSetupCounts sets stopReason=null when cards and quota are available and classifies empty reasons accurately', () => {
  const concepts = [
    {
      id: 'personal-easy-word',
      scope: 'personal',
      active: true,
      entryType: 'WORD',
      defaultDifficulty: 'EASY',
      contents: [
        { languageCode: 'es', text: 'casa', translationIndex: 0 },
        { languageCode: 'fa', text: 'خانه', translationIndex: 0 },
      ],
    },
    {
      id: 'locked-hard-word',
      scope: 'global',
      active: true,
      entryType: 'WORD',
      defaultDifficulty: 'HARD',
      contents: [
        { languageCode: 'es', text: 'esdrújulo', translationIndex: 0 },
        { languageCode: 'fa', text: 'واژه دشوار', translationIndex: 0 },
      ],
    },
  ];
  const makeState = (overrides = {}) => ({
    allConcepts: concepts,
    learningMap: new Map(),
    difficultyMap: new Map(),
    focusMap: new Map(),
    historyRows: [],
    reviewSetup: {
      direction: 'NORMAL',
      difficultyFilter: 'ALL',
      reviewType: 'FSRS',
      practiceFilter: 'ALL',
      scope: 'ALL',
      categoryId: 'ALL',
      entryTypeFilter: 'ALL',
      grammarRoleFilter: 'ALL',
      onlyNegatives: false,
      onlyFocused: false,
      freePracticeFocus: false,
      ...overrides,
    },
  });

  const fullEntitlement = { isFullAccess: true, quotaDay: '2026-12-13', entitlements: { maxDailyReviews: null, maxNewPublicStage: 20 } };
  const fullCounts = computeReviewSetupCounts(makeState(), fullEntitlement);
  assert.equal(fullCounts.eligibleTotal, 2);
  assert.equal(fullCounts.stopReason, null);

  const emptyFilterCounts = computeReviewSetupCounts(makeState({ entryTypeFilter: 'SENTENCE' }), fullEntitlement);
  assert.equal(emptyFilterCounts.eligibleTotal, 0);
  assert.equal(emptyFilterCounts.overallReadyCount, 2);
  assert.equal(emptyFilterCounts.stopReason, 'FILTER_EXCLUDED_ALL');

  const genuineEmptyCounts = computeReviewSetupCounts({ ...makeState(), allConcepts: [] }, fullEntitlement);
  assert.equal(genuineEmptyCounts.eligibleTotal, 0);
  assert.equal(genuineEmptyCounts.overallReadyCount, 0);
  assert.equal(genuineEmptyCounts.stopReason, 'QUEUE_EMPTY');

  const basicEntitlement = { isFullAccess: false, quotaDay: '2026-12-13', entitlements: { maxDailyReviews: 2, maxNewPublicStage: 3 } };
  const quotaExhaustedState = makeState();
  quotaExhaustedState.historyRows = [
    { id: 'h1', conceptId: 'other-1', entitlementTier: 'BASIC', quotaDay: '2026-12-13' },
    { id: 'h2', conceptId: 'other-2', entitlementTier: 'BASIC', quotaDay: '2026-12-13' },
  ];
  const quotaCounts = computeReviewSetupCounts(quotaExhaustedState, basicEntitlement);
  assert.equal(quotaCounts.stopReason, 'DAILY_QUOTA_REACHED');

  const stageLockedCounts = computeReviewSetupCounts(makeState({ difficultyFilter: ['HARD'] }), basicEntitlement);
  assert.equal(stageLockedCounts.eligibleTotal, 0);
  assert.equal(stageLockedCounts.stopReason, 'STAGE_LOCKED_NO_NEW');
});

test('related display studySections deduplication, grouping, interference, and due-tier ordering parity', () => {
  const link = (id, type) => ({
    relatedConceptId: id,
    relatedConcept: { id },
    relatedEs: 'igual',
    relationType: type,
  });
  const labels = { CONTRAST: 'contrast', RELATED_TO: 'other' };

  for (const n of [1, 3, 30]) {
    const links = Array.from({ length: n }, (_, i) => link(`id${i}`, 'RELATED_TO'));
    const sections = studySections('owner', links, [], (x) => x, labels);
    assert.equal(sections[0].items.length, n, `homographs and long lists (${n})`);
  }

  const merged = deduplicateConceptRelations([
    link('b', 'ANTONYM'),
    link('c', 'SYNONYM'),
    { ...link('a', 'RELATED_TO'), source: 'USER' },
    { ...link('a', 'CONTRAST'), note: 'difference' },
    link('owner', 'RELATED_TO'),
  ]);
  const group = {
    type: 'ROOT_FAMILY',
    titleFa: 'family',
    members: [
      { conceptId: 'a', concept: { primaryEs: 'igual' } },
      { conceptId: 'd', concept: { primaryEs: 'otra' } },
    ],
  };

  const sections = studySections('owner', merged, [group], (x) => x, labels);
  assert.equal(sections.map((s) => s.rank).join(','), '0,1,2,3', 'display order and self exclusion');
  assert.equal(sections.flatMap((s) => s.items).length, 4, 'deduplicate across groups');

  const row = sections[0].items[0];
  assert.equal(row.tags.size, 3);
  assert.equal(row.notes.has('difference'), true, 'personal link and note preserved');
  assert.equal(merged.find((x) => x.relatedConceptId === 'a').blocksPromotion, true, 'spacing guard');
  assert.equal(relationScore('CONTRAST', 1), 0);
  assert.equal(relationScore('SYNONYM', 1), 0, 'interference');
  assert.equal(
    orderRelatedReview(['a', 'b', 'c'], () => new Map([['c', 1]]), (id) => (id === 'a' ? 0 : 1)).join(','),
    'a,b,c',
    'due tier'
  );
});

test('correctionPlanner copies practiced progress idempotently and preserves practiced targets', () => {
  assert.equal(looseSpanishMatch('¡Buenos días!', ['buenos días']), true);
  assert.equal(looseSpanishMatch('la alerta amarilla', ['Alerta amarilla / naranja', 'la alerta amarilla']), true);
  assert.equal(looseSpanishMatch('otra cosa', ['buenos días']), false);

  assert.equal(isPracticedLearningState({ stage: 'DAILY', sm2Repetitions: 0, fsrsReps: 0, lastReviewedDay: null }), false);
  assert.equal(isPracticedLearningState({ stage: 'WEEKLY', sm2Repetitions: 1, lastReviewedDay: '2026-12-10' }), true);
  assert.equal(isModifiedDifficultyState({ direction: 'NORMAL', consecutiveCorrect: 0, consecutiveWrong: 0 }, new Set()), false);
  assert.equal(isModifiedDifficultyState({ direction: 'NORMAL', consecutiveCorrect: 0, consecutiveWrong: 0 }, new Set(['NORMAL'])), true);

  let seq = 0;
  const newId = () => `new-${++seq}`;

  const globals = new Map([
    ['5bcee5cd-fffb-4b6b-9dc0-078ca26ea0ca', { id: '5bcee5cd-fffb-4b6b-9dc0-078ca26ea0ca', active: true, contents: [{ languageCode: 'es', contentType: 'term', text: 'buen día' }] }],
    ['517d74dd-453b-4eb7-bea7-d361f03346e7', { id: '517d74dd-453b-4eb7-bea7-d361f03346e7', active: true, contents: [{ languageCode: 'es', contentType: 'term', text: '¡Buenos días!' }] }],
    // Deactivated source aca38c3c removed from globalConcepts by delta delete, while targets exist:
    ['8dbcea22-59ba-44b6-958e-000c44e3965f', { id: '8dbcea22-59ba-44b6-958e-000c44e3965f', active: true, contents: [{ languageCode: 'es', contentType: 'term', text: 'la hora' }] }],
    ['db582a7f-8d22-458b-9f7a-c2556920a3f0', { id: 'db582a7f-8d22-458b-9f7a-c2556920a3f0', active: true, contents: [{ languageCode: 'es', contentType: 'term', text: 'el minuto' }] }],
    // Intentionally omit 5d526be0 to verify waitingForSync counting.
    // Inactive target should be skipped:
    ['d34e8e32-3541-5856-a29d-5af1f3b36173', { id: 'd34e8e32-3541-5856-a29d-5af1f3b36173', active: true, contents: [{ languageCode: 'es', contentType: 'term', text: 'la alerta amarilla' }] }],
    ['57dd5ede-43b9-5bee-ae22-29bac1ff730a', { id: '57dd5ede-43b9-5bee-ae22-29bac1ff730a', active: false, contents: [{ languageCode: 'es', contentType: 'term', text: 'la alerta naranja' }] }],
  ]);

  const learningRecords = [
    // Practiced NORMAL on 5bcee5cd -> should upgrade existing unpracticed row on 517d74dd
    { id: 'ls-src-1', conceptId: '5bcee5cd-fffb-4b6b-9dc0-078ca26ea0ca', direction: 'NORMAL', stage: 'WEEKLY', sm2Repetitions: 3, lastReviewedDay: '2026-12-11', clientUpdatedAt: 1000, version: 2 },
    // Unpracticed default row on 517d74dd -> should be upgraded preserving id & version, bumping clientUpdatedAt
    { id: 'ls-tgt-default', conceptId: '517d74dd-453b-4eb7-bea7-d361f03346e7', direction: 'NORMAL', stage: 'DAILY', sm2Repetitions: 0, fsrsReps: 0, lastReviewedDay: null, clientUpdatedAt: 2500, version: 4 },
    // Deactivated source aca38c3c practiced -> copy to db582a7f (new), skip practiced 8dbcea22
    { id: 'ls-src-deact', conceptId: 'aca38c3c-f6e3-4845-a48d-40b35ebbf2b2', direction: 'NORMAL', stage: 'MONTHLY', sm2Repetitions: 6, lastReviewedDay: '2026-12-09', clientUpdatedAt: 900, version: 1 },
    { id: 'ls-tgt-practiced', conceptId: '8dbcea22-59ba-44b6-958e-000c44e3965f', direction: 'NORMAL', stage: 'DAILY', sm2Repetitions: 1, lastReviewedDay: '2026-12-12', clientUpdatedAt: 1500, version: 1 },
    // Active source with practiced state targeting inactive 57dd5ede (must skip inactive)
    { id: 'ls-src-inact', conceptId: 'd34e8e32-3541-5856-a29d-5af1f3b36173', direction: 'NORMAL', stage: 'WEEKLY', sm2Repetitions: 2, lastReviewedDay: '2026-12-10', clientUpdatedAt: 1000, version: 1 },
  ];

  const difficultyRecords = [
    { id: 'ds-src-1', conceptId: '5bcee5cd-fffb-4b6b-9dc0-078ca26ea0ca', direction: 'NORMAL', currentDifficulty: 'HARD', consecutiveWrong: 2, hasReachedVeryHard: false, clientUpdatedAt: 1000, version: 1 },
    { id: 'ds-tgt-default', conceptId: '517d74dd-453b-4eb7-bea7-d361f03346e7', direction: 'NORMAL', currentDifficulty: 'EASY', consecutiveCorrect: 0, consecutiveWrong: 0, clientUpdatedAt: 2600, version: 3 },
  ];

  const focusRecords = [
    { id: '5bcee5cd-fffb-4b6b-9dc0-078ca26ea0ca', conceptId: '5bcee5cd-fffb-4b6b-9dc0-078ca26ea0ca', isFocused: true, priority: 2, note: 'important' },
    // Unfocused record should not copy
    { id: 'd34e8e32-3541-5856-a29d-5af1f3b36173', conceptId: 'd34e8e32-3541-5856-a29d-5af1f3b36173', isFocused: false, priority: 1 },
  ];

  const plan = planCorrectionCopies({
    entries: CORRECTION_018_BUNDLE.entries,
    globalConceptsById: globals,
    learningRecords,
    difficultyRecords,
    focusRecords,
    nowMs: 2000,
    newId,
  });

  assert.equal(plan.appliedTargets, 2);
  assert.equal(plan.waitingForSync, 1);
  assert.equal(plan.learningWrites.length, 2);
  assert.equal(plan.difficultyWrites.length, 1);
  assert.equal(plan.focusWrites.length, 1);

  const upgradedLs = plan.learningWrites.find((w) => w.record.conceptId === '517d74dd-453b-4eb7-bea7-d361f03346e7');
  assert.equal(upgradedLs.record.id, 'ls-tgt-default');
  assert.equal(upgradedLs.record.version, 4);
  assert.equal(upgradedLs.baseVersion, 4);
  assert.equal(upgradedLs.record.stage, 'WEEKLY');
  assert.ok(upgradedLs.record.clientUpdatedAt > 2500);

  const deactCopy = plan.learningWrites.find((w) => w.record.conceptId === 'db582a7f-8d22-458b-9f7a-c2556920a3f0');
  assert.ok(deactCopy);
  assert.equal(deactCopy.record.stage, 'MONTHLY');

  const upgradedDs = plan.difficultyWrites[0];
  assert.equal(upgradedDs.record.id, 'ds-tgt-default');
  assert.equal(upgradedDs.record.currentDifficulty, 'HARD');
  assert.equal(upgradedDs.baseVersion, 3);
  assert.ok(upgradedDs.record.clientUpdatedAt > 2600);

  assert.equal(plan.focusWrites[0].record.conceptId, '517d74dd-453b-4eb7-bea7-d361f03346e7');
  assert.equal(plan.focusWrites[0].record.priority, 2);

  // Re-running with written records applied must be an exact no-op on targets already written
  const nextPlan = planCorrectionCopies({
    entries: CORRECTION_018_BUNDLE.entries,
    globalConceptsById: globals,
    learningRecords: [
      ...learningRecords.filter((r) => r.id !== 'ls-tgt-default'),
      ...plan.learningWrites.map((w) => w.record),
    ],
    difficultyRecords: [
      ...difficultyRecords.filter((r) => r.id !== 'ds-tgt-default'),
      ...plan.difficultyWrites.map((w) => w.record),
    ],
    focusRecords: [...focusRecords, ...plan.focusWrites.map((w) => w.record)],
    nowMs: 3000,
    newId,
  });
  assert.equal(nextPlan.appliedTargets, 0);
  assert.equal(nextPlan.learningWrites.length, 0);
  assert.equal(nextPlan.difficultyWrites.length, 0);
  assert.equal(nextPlan.focusWrites.length, 0);

  const androidBundle = JSON.parse(
    fs.readFileSync(new URL('../android-reference/app/src/main/assets/corrections/018.json', import.meta.url), 'utf8')
  );
  assert.deepEqual(CORRECTION_018_BUNDLE, androidBundle);
});

// =============================================================================
// Admin directory form dirty-state detection
// =============================================================================
test('AdminDirectory dirty tracking: compares real values, ignores reverts and untouched autofill', () => {
  const makeControl = (tagName, type, value = '', extra = {}) => ({
    tagName,
    type,
    value,
    checked: Boolean(extra.checked),
    disabled: Boolean(extra.disabled),
    autofilled: Boolean(extra.autofilled),
    matches(selector) {
      return this.autofilled && (selector === ':autofill' || selector === ':-webkit-autofill');
    },
  });

  const user = makeControl('INPUT', 'text', '');
  const pass = makeControl('INPUT', 'password', '');
  const enabled = makeControl('INPUT', 'checkbox', 'on', { checked: true });
  const role = makeControl('SELECT', 'select-one', 'member');
  const submit = makeControl('BUTTON', 'submit', '');
  const hidden = makeControl('INPUT', 'hidden', 'v1');
  const form = { elements: [user, pass, enabled, role, submit, hidden] };

  const baseline = snapshotFormValues(form);
  assert.equal(baseline.length, 4); // excludes submit button and hidden input
  assert.equal(isFormDirty(form, baseline, new Set()), false);

  // Typing and reverting back to original value must stay clean
  user.value = 'ali';
  const touched = new Set([user]);
  assert.equal(isFormDirty(form, baseline, touched), true);
  user.value = '';
  assert.equal(isFormDirty(form, baseline, touched), false);

  // Toggling checkbox and reverting must stay clean
  enabled.checked = false;
  assert.equal(isFormDirty(form, baseline, new Set([enabled])), true);
  enabled.checked = true;
  assert.equal(isFormDirty(form, baseline, new Set([enabled])), false);

  // Untouched browser autofill must not mark the form dirty
  user.value = 'admin';
  user.autofilled = true;
  pass.value = 'secret12345';
  pass.autofilled = true;
  assert.equal(isFormDirty(form, baseline, new Set()), false);

  // Manual edit to an autofilled field must mark the form dirty
  user.autofilled = false;
  assert.equal(isFormDirty(form, baseline, new Set([user])), true);

  // Select change must mark the form dirty
  user.value = '';
  pass.value = '';
  role.value = 'admin';
  assert.equal(isFormDirty(form, baseline, new Set([role])), true);
});

test('Clock math: calculateBestStreakDays, countDistinctActiveDays, and yesterday 45 -> today 46 continuation', async () => {
  const {
    addDays,
    calculateBestStreakDays,
    calculateStreakDays,
    countDistinctActiveDays,
  } = await import('../web/js/domain/clock.js');

  const today = '2026-10-05';
  const yesterday = addDays(today, -1);
  const days45 = Array.from({ length: 45 }, (_, i) => addDays(yesterday, -i));

  assert.equal(calculateStreakDays(days45, today), 45);
  assert.equal(calculateBestStreakDays(days45, today), 45);

  const days46Once = [...days45, today];
  const days46Twice = [...days46Once, today];
  assert.equal(calculateStreakDays(days46Once, today), 46);
  assert.equal(calculateStreakDays(days46Twice, today), 46);
  assert.equal(calculateBestStreakDays(days46Twice, today), 46);
  assert.equal(countDistinctActiveDays([...days46Twice, '2026-10-09'], today), 46);

  const twoDaysLater = addDays(today, 2);
  assert.equal(calculateStreakDays(days46Once, twoDaysLater), 0);
  assert.equal(calculateStreakDays([...days46Once, twoDaysLater], twoDaysLater), 1);
  assert.equal(calculateBestStreakDays([...days46Once, twoDaysLater], twoDaysLater), 46);
});

test('Requirement 5: Account-wide vs Active-Direction stats isolation, catalogPreparing guard, and offline duplicate attempt dedup', async () => {
  const { computeDashboardStats, resolveActivePromptPool } = await import('../web/js/core/reviewEngine.js');
  const { buildBilingualCatalogIndex } = await import('../web/js/domain/bilingualReview.js');
  const { addDays, todayDayString } = await import('../web/js/domain/clock.js');

  const today = todayDayString();
  const yesterday = addDays(today, -1);

  const concepts = Array.from({ length: 10 }, (_, idx) => ({
    id: `es-${idx + 1}`,
    languageCode: 'es',
    fullText: `palabra${idx + 1}`,
    scope: 'global',
    active: true,
    categoryId: 'cat-1',
    categoryIds: ['cat-1'],
    defaultDifficulty: 'EASY',
    contents: [
      { languageCode: 'es', text: `palabra${idx + 1}`, translationIndex: 0 },
      { languageCode: 'fa', text: `واژه${idx + 1}`, translationIndex: 0 },
    ],
  }));

  // 1) Bilingual REVERSE before bilingualCatalog finishes building -> catalogPreparing=true, pool=[]
  const preparingPool = resolveActivePromptPool({
    concepts,
    direction: 'REVERSE',
    v5CutoverMode: 'bilingual',
    bilingualCatalog: null,
  });
  assert.equal(preparingPool.catalogPreparing, true);
  assert.equal(preparingPool.isReverseFaPool, true);
  assert.equal(preparingPool.pool.length, 0);

  const catalog = buildBilingualCatalogIndex(concepts, { catalogRevision: 145 });

  // Build 10 NORMAL attempts (7 correct, 3 wrong => 70% accuracy) + 1 duplicate retry row that must NOT double-count
  const historyRows = Array.from({ length: 10 }, (_, i) => ({
    id: `hist-${i + 1}`,
    reviewAttemptId: `attempt-${i + 1}`,
    conceptId: concepts[i].id,
    direction: 'NORMAL',
    isCorrect: i < 7,
    reviewedDay: i < 8 ? today : yesterday,
    reviewedAt: Date.now(),
    stageBefore: i < 5 ? 'DAILY' : 'MONTHLY',
  }));
  // Offline retry with identical reviewAttemptId
  historyRows.push({
    id: 'hist-dup',
    reviewAttemptId: 'attempt-1',
    conceptId: concepts[0].id,
    direction: 'NORMAL',
    isCorrect: true,
    reviewedDay: today,
    reviewedAt: Date.now(),
    stageBefore: 'DAILY',
  });

  const learningMap = new Map([
    ['es-1:NORMAL', { conceptId: 'es-1', direction: 'NORMAL', stage: 'LEARNED', lastReviewedDay: today }],
    ['es-2:NORMAL', { conceptId: 'es-2', direction: 'NORMAL', stage: 'WEEKLY', lastReviewedDay: yesterday }],
  ]);

  const statsNormal = computeDashboardStats({
    concepts,
    categories: [{ id: 'cat-1', name: 'عمومی' }],
    learningMap,
    difficultyMap: new Map(),
    historyRows,
    settings: { defaultDirection: 'NORMAL', dailyGoal: 20 },
    bilingualCatalog: catalog,
    v5CutoverMode: 'bilingual',
  });

  assert.equal(statsNormal.activeDir, 'NORMAL');
  assert.equal(statsNormal.hasDirectionHistory, true);
  assert.equal(statsNormal.directionReviews, 10);
  assert.equal(statsNormal.directionCorrect, 7);
  assert.equal(statsNormal.directionAccuracy, 70);
  assert.equal(statsNormal.accuracy, 70);
  assert.equal(statsNormal.learnedActiveCount, 1);
  assert.equal(statsNormal.practicedActiveCount, 2);
  assert.equal(statsNormal.account.streakDays, 2);
  assert.equal(statsNormal.account.bestStreakDays, 2);
  assert.equal(statsNormal.account.activeDaysCount, 2);
  assert.equal(statsNormal.account.todayReviews, 8);
  assert.equal(statsNormal.account.totalReviews, 10);
  assert.equal(statsNormal.account.accuracy, 70);

  // Switch to REVERSE (0 exercises in REVERSE)
  const statsReverse = computeDashboardStats({
    concepts,
    categories: [{ id: 'cat-1', name: 'عمومی' }],
    learningMap,
    difficultyMap: new Map(),
    historyRows,
    settings: { defaultDirection: 'REVERSE', dailyGoal: 20 },
    bilingualCatalog: catalog,
    v5CutoverMode: 'bilingual',
  });

  // Direction-scoped stats drop strictly to 0 / no-history without leaking NORMAL's 70%
  assert.equal(statsReverse.activeDir, 'REVERSE');
  assert.equal(statsReverse.hasDirectionHistory, false);
  assert.equal(statsReverse.directionReviews, 0);
  assert.equal(statsReverse.directionAccuracy, 0);
  assert.equal(statsReverse.learnedActiveCount, 0);
  assert.equal(statsReverse.practicedActiveCount, 0);
  assert.equal(statsReverse.retentionMetrics.hasSamples, false);
  assert.equal(statsReverse.retentionMetrics.overallRetention, null);
  assert.equal(statsReverse.retentionMetrics.youngRetention, null);
  assert.equal(statsReverse.retentionMetrics.matureRetention, null);

  // Account-wide stats remain 100% invariant
  assert.equal(statsReverse.account.streakDays, statsNormal.account.streakDays);
  assert.equal(statsReverse.account.bestStreakDays, statsNormal.account.bestStreakDays);
  assert.equal(statsReverse.account.activeDaysCount, statsNormal.account.activeDaysCount);
  assert.equal(statsReverse.account.todayReviews, statsNormal.account.todayReviews);
  assert.equal(statsReverse.account.totalReviews, statsNormal.account.totalReviews);
  assert.equal(statsReverse.account.accuracy, statsNormal.account.accuracy);
  assert.deepEqual(statsReverse.account.last7Days, statsNormal.account.last7Days);
  assert.deepEqual(statsReverse.account.studyHourBuckets, statsNormal.account.studyHourBuckets);

  // Empty direction catalog flags isCatalogEmpty cleanly
  const statsEmptyRev = computeDashboardStats({
    concepts: [],
    categories: [],
    learningMap: new Map(),
    difficultyMap: new Map(),
    historyRows,
    settings: { defaultDirection: 'NORMAL' },
    bilingualCatalog: null,
    v5CutoverMode: 'legacy',
  });
  assert.equal(statsEmptyRev.isCatalogEmpty, true);
  assert.equal(statsEmptyRev.catalogPreparing, false);
});

// =============================================================================
// 26. VocabularyAudit Grammatical Exclusions, Homographs & Strict Persian Overlap
// =============================================================================
test('VocabularyAudit excludes valid grammatical pairs and homographs while flagging genuine typos', () => {
  const mkConcept = (id, es, faList) => ({
    id,
    scope: 'global',
    entryType: 'WORD',
    defaultDifficulty: 'MEDIUM',
    active: true,
    categoryIds: [],
    contents: [
      { languageCode: 'es', contentType: 'term', text: es, translationIndex: 0 },
      ...faList.map((t, idx) => ({
        languageCode: 'fa',
        contentType: 'translation',
        text: t,
        translationIndex: idx,
      })),
    ],
  });

  // Strict Persian overlap preserves ZWNJ compounds and rejects derivational false positives
  assert.equal(hasPersianTranslationOverlap(['موسیقی‌دان'], ['موسیقی']), false);
  assert.equal(hasPersianTranslationOverlap(['شیمی‌دان'], ['شیمی']), false);
  assert.equal(hasPersianTranslationOverlap(['فیزیک‌دان'], ['فیزیک']), false);
  assert.equal(hasPersianTranslationOverlap(['شاهد'], ['شاهدان']), true);
  assert.equal(hasPersianTranslationOverlap(['گربه'], ['گربه خانگی']), true);

  // Grammatical pairs and homographs must neither false-merge nor false-flag as suspicious
  const cleanReport = scanVocabularyForAudit([
    mkConcept('g1a', 'anda', ['بیا، بفرما، برو']),
    mkConcept('g1b', 'andar', ['راه رفتن', 'بیا، بفرما، برو']),
    mkConcept('g2a', 'ayuda', ['کمک']),
    mkConcept('g2b', 'Ayudar', ['کمک']),
    mkConcept('g3a', '¡Tranquilo!', ['آرام باش!']),
    mkConcept('g3b', '¡Tranquila!', ['آرام باش!']),
    mkConcept('g4a', 'El perdón', ['ببخشید']),
    mkConcept('g4b', 'perdone', ['ببخشید']),
    mkConcept('g5a', 'patinazo', ['سُر خوردن']),
    mkConcept('g5b', 'Patinar', ['سُر خوردن']),
    mkConcept('g6a', 'El manual', ['راهنما']),
    mkConcept('g6b', 'Manuales', ['راهنما']),
    mkConcept('h1a', 'Pasa', ['برگزار می‌شود']),
    mkConcept('h1b', 'la pasa', ['کشمش']),
    mkConcept('h2a', 'El valor', ['شجاعت']),
    mkConcept('h2b', 'los valores', ['ارزش‌ها']),
    mkConcept('h3a', 'vero / vera', ['راستین']),
    mkConcept('h3b', 'la vera', ['لبه']),
    mkConcept('h4a', 'el músico', ['نوازنده', 'موسیقی‌دان']),
    mkConcept('h4b', 'la música', ['موسیقی']),
  ]);
  assert.equal(cleanReport.mergedGroups.length, 0);
  assert.equal(
    cleanReport.reviewItems.filter((r) => r.kind === 'SUSPICIOUS_DUPLICATE').length,
    0
  );

  // Real near-spelling typo with identical Persian translation MUST still be flagged
  const typoReport = scanVocabularyForAudit([
    mkConcept('t1', 'tienes', ['داری']),
    mkConcept('t2', 'tienen', ['داری']),
  ]);
  assert.equal(
    typoReport.reviewItems.filter((r) => r.kind === 'SUSPICIOUS_DUPLICATE').length,
    1
  );
});

