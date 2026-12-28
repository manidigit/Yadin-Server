import test from 'node:test';
import assert from 'node:assert/strict';

import {
  extractPersonalConceptsFromBackup,
  filterWebBackupPayloadByOptions,
  isFullBackupOptions,
  mergePersonalWordCategoryIds,
  mergePersonalWordContents,
  normalizeBackupOptions,
  normalizeUserCardStateBackupRecord,
  shouldApplyBackupProgressRecord,
  unwrapBackupEnvelope,
} from '../web/js/domain/backupMerge.js';

test('shouldApplyBackupProgressRecord guards newer local rev, timestamps, and lastReviewedDay', () => {
  assert.equal(shouldApplyBackupProgressRecord(null, { rev: 1 }), true);

  // Higher local rev wins over older backup
  assert.equal(shouldApplyBackupProgressRecord({ rev: 5, clientUpdatedAt: 1000 }, { rev: 3, clientUpdatedAt: 9999 }), false);
  // Higher incoming rev replaces older local
  assert.equal(shouldApplyBackupProgressRecord({ rev: 2, clientUpdatedAt: 9999 }, { rev: 4, clientUpdatedAt: 1000 }), true);

  // Without rev mismatch, newer local timestamp wins
  assert.equal(
    shouldApplyBackupProgressRecord({ clientUpdatedAt: 2_000_000 }, { clientUpdatedAt: 1_000_000 }),
    false,
  );
  assert.equal(
    shouldApplyBackupProgressRecord({ updatedAt: 1_000_000 }, { clientUpdatedAt: 2_000_000 }),
    true,
  );

  // Equal timestamps fall back to lastReviewedDay
  assert.equal(
    shouldApplyBackupProgressRecord(
      { clientUpdatedAt: 1_000_000, lastReviewedDay: '2026-12-24' },
      { clientUpdatedAt: 1_000_000, lastReviewedDay: '2026-12-20' },
    ),
    false,
  );
  assert.equal(
    shouldApplyBackupProgressRecord(
      { clientUpdatedAt: 1_000_000, lastReviewedDay: '2026-12-20' },
      { clientUpdatedAt: 1_000_000, lastReviewedDay: '2026-12-24' },
    ),
    true,
  );
});

test('normalizeUserCardStateBackupRecord supports Web v4 and Android v5 shapes with bounds clamping and deletedAt', () => {
  const norm = normalizeUserCardStateBackupRecord({
    conceptId: 'fa-1',
    direction: 'REVERSE',
    stage: 'MONTHLY',
    sm2EasinessFactor: 0.9,
    fsrsDifficulty: 15,
    difficulty: 'VERY_HARD',
    totalReviews: 7,
    totalCorrect: 6,
    rev: 0,
    updatedAt: 1_750_000_000_000,
    deletedAt: 1_750_000_123_000,
  }, () => 'gen-id');

  assert.equal(norm.id, 'gen-id');
  assert.equal(norm.conceptId, 'fa-1');
  assert.equal(norm.direction, 'REVERSE');
  assert.equal(norm.targetLanguage, 'es');
  assert.equal(norm.stage, 'MONTHLY');
  assert.equal(norm.sm2EasinessFactor, 1.3);
  assert.equal(norm.fsrsDifficulty, 10.0);
  assert.equal(norm.hasReachedVeryHard, true);
  assert.equal(norm.rev, 1);
  assert.equal(norm.clientUpdatedAt, 1_750_000_000_000);
  assert.equal(norm.deletedAt, 1_750_000_123_000);
  assert.equal(normalizeUserCardStateBackupRecord({ conceptId: 'c2', direction: 'NORMAL' }).deletedAt, null);
  assert.equal(normalizeUserCardStateBackupRecord({ conceptId: 'x' }), null);
});

test('mergePersonalWordContents preserves non-es/fa rows without duplicating them', () => {
  const existing = [
    { languageCode: 'es', contentType: 'term', text: 'casa', translationIndex: 0 },
    { languageCode: 'fa', contentType: 'translation', text: 'خانه', translationIndex: 0 },
    { languageCode: 'en', contentType: 'translation', text: 'house', translationIndex: 0 },
  ];
  const edited = [
    { languageCode: 'es', contentType: 'term', text: 'la casa', translationIndex: 0 },
    { languageCode: 'fa', contentType: 'translation', text: 'خانه / منزل', translationIndex: 0 },
  ];

  const merged = mergePersonalWordContents(existing, edited);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].text, 'la casa');
  assert.equal(merged[1].text, 'خانه / منزل');
  assert.equal(merged[2].languageCode, 'en');
  assert.equal(merged[2].text, 'house');

  // Calling again does not duplicate the preserved row
  const mergedAgain = mergePersonalWordContents(existing, merged);
  assert.equal(mergedAgain.length, 3);
});

test('mergePersonalWordCategoryIds preserves secondary categories on edit', () => {
  const editing = {
    id: 'w-1',
    categoryId: 'cat-a',
    categoryIds: ['cat-a', 'cat-b', 'cat-c'],
  };

  assert.deepEqual(mergePersonalWordCategoryIds(editing, 'cat-d'), ['cat-d', 'cat-b', 'cat-c']);
  assert.deepEqual(mergePersonalWordCategoryIds(editing, null), ['cat-b', 'cat-c']);
  assert.deepEqual(mergePersonalWordCategoryIds(editing, 'cat-b'), ['cat-b', 'cat-c']);
  assert.deepEqual(mergePersonalWordCategoryIds(null, 'cat-x'), ['cat-x']);
  assert.deepEqual(mergePersonalWordCategoryIds(null, null), []);
});

test('unwrapBackupEnvelope handles Android yadin-backup, FlashLearn, and Web v4 formats', () => {
  const androidRaw = {
    format: 'yadin-backup',
    schemaVersion: 3,
    data: { concepts: [{ id: 'c1' }], focusConcepts: [{ conceptId: 'c1' }] },
  };
  assert.deepEqual(unwrapBackupEnvelope(androidRaw), androidRaw.data);

  const flashLearnRaw = {
    app: 'FlashLearn',
    payloads: { a: { learningStates: [{ conceptId: 'c1' }] }, b: { settings: [] } },
  };
  assert.deepEqual(unwrapBackupEnvelope(flashLearnRaw), {
    learningStates: [{ conceptId: 'c1' }],
    settings: [],
  });

  const webRaw = { backupVersion: 4, source: 'yadin-web', personalConcepts: [{ id: 'p1' }] };
  assert.equal(unwrapBackupEnvelope(webRaw), webRaw);
});

test('filterWebBackupPayloadByOptions enforces selective scope boundaries including streak and focus words', () => {
  const full = {
    personalCategories: [{ id: 'cat-1' }],
    personalConcepts: [{ id: 'pc-1' }],
    focusConcepts: [{ conceptId: 'pc-1' }],
    personalRelations: [{ id: 'rel-1' }],
    learningStates: [{ id: 'ls-1' }],
    difficultyStates: [{ id: 'ds-1' }],
    userCardStates: [{ id: 'ucs-1' }],
    reviewSessions: [{ id: 'sess-1' }],
    reviewSessionItems: [{ id: 'item-1' }],
    reviewHistory: [{ id: 'h-1' }],
    achievements: [{ achievementId: 'a-1' }],
    settings: [{ key: 'themeId', value: 'gemini' }],
    localPreferences: { relatedReview: { u1: true } },
  };

  assert.equal(isFullBackupOptions(normalizeBackupOptions()), true);

  // Streak & Focus only
  const streakFocusOnly = filterWebBackupPayloadByOptions(full, {
    includeVocabulary: false,
    includeCategories: false,
    includeFocusWords: true,
    includeDifficulty: false,
    includeStreakAndProgress: true,
    includeReviewStats: false,
    includeProcessHistory: false,
    includeSettings: false,
  });

  assert.equal(streakFocusOnly.personalConcepts, undefined);
  assert.equal(streakFocusOnly.personalCategories, undefined);
  assert.equal(streakFocusOnly.learningStates, undefined);
  assert.equal(streakFocusOnly.difficultyStates, undefined);
  assert.equal(streakFocusOnly.reviewSessionItems, undefined);
  assert.equal(streakFocusOnly.settings, undefined);
  assert.equal(streakFocusOnly.localPreferences, undefined);
  assert.equal(streakFocusOnly.focusConcepts.length, 1);
  assert.equal(streakFocusOnly.reviewHistory.length, 1);
  assert.equal(streakFocusOnly.reviewSessions.length, 1);
  assert.equal(streakFocusOnly.achievements.length, 1);
  assert.equal(streakFocusOnly.userCardStates.length, 1);
});

test('extractPersonalConceptsFromBackup reconstructs Android personal bilingual entries', () => {
  const androidData = {
    concepts: [
      { id: 'global-1', scope: 'global', languageCode: 'es', fullText: 'hola' },
      { id: 'p-1', scope: 'personal', languageCode: 'es', fullText: 'madrugada', categoryId: 'cat-1', entryType: 'WORD', createdAt: 1000, updatedAt: 2000 },
      { id: 'p-deleted', scope: 'personal', languageCode: 'es', fullText: 'viejo', deletedAt: 5000 },
    ],
    persianConcepts: [
      { id: 'fa-1', scope: 'personal', languageCode: 'fa', fullText: 'سحرگاه' },
    ],
    translations: [
      { id: 'tr-1', esId: 'p-1', faId: 'fa-1', faOrder: 0, note: 'صبح زود' },
    ],
    contents: [
      { id: 'ct-1', conceptId: 'p-1', languageCode: 'es', text: 'madrugada', canonicalKey: 'madrugada' },
    ],
    conceptCategories: [
      { conceptId: 'p-1', categoryId: 'cat-1' },
      { conceptId: 'p-1', categoryId: 'cat-2' },
    ],
  };

  const catMap = new Map([['cat-1', 'زمان'], ['cat-2', 'عبارت‌ها']]);
  const extracted = extractPersonalConceptsFromBackup(androidData, catMap);
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].id, 'p-1');
  assert.deepEqual(extracted[0].categoryIds, ['cat-1', 'cat-2']);
  assert.deepEqual(extracted[0].categoryNames, ['زمان', 'عبارت‌ها']);
  assert.equal(extracted[0].contents.length, 2);
  assert.equal(extracted[0].contents[0].languageCode, 'es');
  assert.equal(extracted[0].contents[1].languageCode, 'fa');
  assert.equal(extracted[0].contents[1].text, 'سحرگاه');
  assert.equal(extracted[0].contents[1].note, 'صبح زود');
});
