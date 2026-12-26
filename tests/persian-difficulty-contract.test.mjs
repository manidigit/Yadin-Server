import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  PersianDifficultyClassifier,
  classifyPersianDifficulty,
  difficultyFromWireOrClassify,
  matchKey,
  normalizePersian,
} from '../web/js/domain/persianDifficultyClassifier.js';

const fixturePath = path.resolve(process.cwd(), 'tests/fixtures/persian_difficulty_contract.json');
const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

test('persian normalization and match keys match shared contract', () => {
  for (const row of fixture.normalizeCases) {
    assert.equal(normalizePersian(row.input), row.expectedNormalized);
    assert.equal(matchKey(row.input), row.expectedMatchKey);
  }
});

test('persian difficulty classifier matches shared contract across all linguistic cases', () => {
  for (const row of fixture.cases) {
    const res = classifyPersianDifficulty(row.text, {
      entryType: row.entryType,
      isNegative: row.isNegative,
    });
    assert.equal(res.entryType, row.expectedEntryType, `${row.id}: entryType`);
    assert.equal(res.isClassified, row.expectedIsClassified, `${row.id}: isClassified`);
    assert.equal(res.priorityStage, row.expectedPriorityStage, `${row.id}: priorityStage`);
    assert.equal(res.defaultDifficulty, row.expectedDifficulty, `${row.id}: defaultDifficulty`);
    assert.equal(res.register, row.expectedRegister, `${row.id}: register`);
    assert.equal(res.isCompoundVerb, row.expectedIsCompoundVerb, `${row.id}: isCompoundVerb`);
    assert.equal(res.isHomograph, row.expectedIsHomograph, `${row.id}: isHomograph`);
    assert.equal(res.hasCompoundDelimiter, row.expectedHasCompoundDelimiter, `${row.id}: hasCompoundDelimiter`);
  }
});

test('difficultyFromWireOrClassify respects explicit wire enum and falls back to classifier', () => {
  for (const row of fixture.wireDifficultyCases) {
    assert.equal(difficultyFromWireOrClassify(row.raw, row.text), row.expected);
  }
  assert.equal(PersianDifficultyClassifier.difficultyFromWireOrClassify(null, 'تو درس خواهی داد'), 'MEDIUM');
});
