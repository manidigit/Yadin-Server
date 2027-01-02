import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_SETTINGS,
  mergeSettings,
  resolveEffectiveV5CutoverMode,
  resolveReviewCutoverMode,
} from '../web/js/core/reviewSettings.js';
import { recordReviewAnswer } from '../web/js/core/reviewAnswerProcessor.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contract = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/shared-data-contract.v2.json'), 'utf8'));

test('Shared Data Contract v2 matches Web cutover defaults and IndexedDB v5 schema', () => {
  assert.equal(contract.schemaVersion, 2);
  assert.equal(contract.catalogRevision, 151);

  assert.equal(DEFAULT_SETTINGS.v5BilingualReviewMode, 'bilingual');
  assert.equal(DEFAULT_SETTINGS.v5LazyCardStateReads, true);
  assert.equal(DEFAULT_SETTINGS.v5LegacyDualWrite, false);

  const merged = mergeSettings([]);
  assert.equal(merged.v5BilingualReviewMode, 'bilingual');
  assert.equal(merged.v5LazyCardStateReads, true);
  assert.equal(merged.v5LegacyDualWrite, false);

  assert.equal(resolveReviewCutoverMode({}), 'bilingual');
  assert.equal(resolveReviewCutoverMode({ v5BilingualReviewMode: 'legacy' }), 'legacy');
  assert.equal(resolveEffectiveV5CutoverMode({}, { reviewMode: 'shadow' }), 'shadow');
  assert.equal(resolveEffectiveV5CutoverMode({ v5BilingualReviewMode: 'legacy' }, { reviewMode: 'bilingual' }), 'legacy');

  const dbSrc = fs.readFileSync(path.join(ROOT, 'web/js/core/db.js'), 'utf8');
  assert.match(dbSrc, /const DB_VERSION = 5;/);
  assert.match(dbSrc, /globalTranslations/);
  assert.match(dbSrc, /catalogIdAliases/);
  assert.match(dbSrc, /migrateLegacyStatesToUserCardStates/);
});

test('Shared Data Contract v2 recordReviewAnswer single-writes canonical userCardStates by default and always enqueues sync', async () => {
  const puts = [];
  const ops = [];
  const fakeDb = {
    async putUserRecord(store, userId, key, val) {
      puts.push({ store, userId, key, val });
    },
    async enqueueSyncOp(userId, op) {
      ops.push({ userId, op });
    },
  };
  const session = {
    id: 'sess-v2',
    startedAt: 1000,
    endedAt: null,
    reviewType: 'FSRS',
    mode: 'FLASHCARD',
    direction: 'REVERSE',
    quizLevel: null,
    status: 'ACTIVE',
    currentPosition: 0,
    totalItems: 2,
    version: 0,
  };
  const concept = {
    id: 'fa-khane',
    languageCode: 'fa',
    text: 'خانه',
    defaultDifficulty: 'HARD',
    contents: [{ languageCode: 'fa', text: 'خانه', translationIndex: 0 }],
  };

  const res = await recordReviewAnswer({
    db: fakeDb,
    userId: 'u-1',
    session,
    sessionItem: { id: 'it-1', position: 0, state: 'PENDING', version: 0 },
    concept,
    rating: 'GOOD',
    existingLearning: null,
    existingDifficulty: null,
    settings: mergeSettings([]),
  });

  assert.equal(res.userCardState.conceptId, 'fa-khane');
  assert.equal(res.userCardState.direction, 'REVERSE');
  assert.equal(res.userCardState.promptLanguage, 'fa');
  assert.equal(res.userCardState.targetLanguage, 'es');
  assert.deepEqual(
    puts.filter((p) => p.store === 'userCardStates').length,
    1,
  );
  assert.equal(puts.some((p) => p.store === 'learningStates'), false);
  assert.equal(puts.some((p) => p.store === 'difficultyStates'), false);
  assert.equal(ops.some((o) => o.op.entityType === 'user_card_state'), true);
  assert.equal(ops.some((o) => o.op.entityType === 'learning_state'), false);
  assert.equal(ops.some((o) => o.op.entityType === 'difficulty_state'), false);
  assert.equal(ops.some((o) => o.op.entityType === 'review_history'), true);
});
