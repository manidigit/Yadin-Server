import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mergePersonalWordCategoryIds,
  mergePersonalWordContents,
  normalizeUserCardStateBackupRecord,
  shouldApplyBackupProgressRecord,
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

test('normalizeUserCardStateBackupRecord supports Web v4 and Android v5 shapes with bounds clamping', () => {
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
