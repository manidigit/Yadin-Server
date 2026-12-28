import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildVocabularyCsvContent,
  escapeCsvCell,
} from '../web/js/domain/vocabularyCsv.js';

test('escapeCsvCell neutralizes spreadsheet formula injection prefixes (8-F-97)', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell('+cmd'), "'+cmd");
  assert.equal(escapeCsvCell('-1+1'), "'-1+1");
  assert.equal(escapeCsvCell('@evil'), "'@evil");
  assert.equal(escapeCsvCell('hello, "world"'), '"hello, ""world"""');
  assert.equal(escapeCsvCell('casa'), 'casa');
});

test('buildVocabularyCsvContent exports active rows with UTF-8 BOM and neutralized formulas', () => {
  const csv = buildVocabularyCsvContent({
    concepts: [
      {
        id: 'c-1',
        active: true,
        scope: 'personal',
        entryType: 'WORD',
        categoryId: 'cat-1',
        contents: [
          { languageCode: 'es', text: 'casa' },
          { languageCode: 'fa', text: 'خانه', note: '=HYPERLINK("http://x")' },
        ],
      },
      { id: 'c-inactive', active: false, contents: [] },
    ],
    categories: [{ id: 'cat-1', name: 'روزمره' }],
    learningMap: new Map([['c-1:NORMAL', { stage: 'WEEKLY', nextReviewDay: '2026-12-30', lastReviewedDay: '2026-12-23' }]]),
    difficultyMap: new Map([['c-1:NORMAL', { currentDifficulty: 'HARD' }]]),
    focusMap: new Map([['c-1', true]]),
  });

  assert.ok(csv.startsWith('\uFEFFSpanish,Persian,Note,'));
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[1].includes('"\'=HYPERLINK(""http://x"")"'));
  assert.ok(lines[1].includes('WEEKLY'));
  assert.ok(lines[1].includes('HARD'));
});

test('buildVocabularyCsvContent respects selective BackupOptions when flags are disabled', () => {
  const csv = buildVocabularyCsvContent({
    concepts: [
      {
        id: 'c-1',
        active: true,
        scope: 'personal',
        entryType: 'WORD',
        categoryId: 'cat-1',
        contents: [
          { languageCode: 'es', text: 'casa' },
          { languageCode: 'fa', text: 'خانه' },
        ],
      },
    ],
    categories: [{ id: 'cat-1', name: 'روزمره' }],
    learningMap: new Map([['c-1:NORMAL', { stage: 'WEEKLY' }]]),
    difficultyMap: new Map([['c-1:NORMAL', { currentDifficulty: 'HARD' }]]),
    focusMap: new Map([['c-1', true]]),
    options: {
      includeCategories: false,
      includeFocusWords: false,
      includeDifficulty: false,
      includeReviewStats: false,
    },
  });

  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines[0], 'Spanish,Persian,Note,EntryType,GrammarRole,IsNegative,Scope');
  assert.equal(lines[1], 'casa,خانه,,WORD,,0,personal');
});
