import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildReplacedImportContents,
  createHeadwordIndex,
  mergeImportConceptContents,
} from '../web/js/domain/batchImportIndex.js';

test('createHeadwordIndex replaces stale entries in-place so repeated merges never lose earlier updates (8-F-74 / 8-F-84)', () => {
  const index = createHeadwordIndex();
  const baseConcept = {
    id: 'c-1',
    contents: [
      { id: 'es-1', languageCode: 'es', contentType: 'term', text: 'casa', translationIndex: 0 },
      { id: 'fa-1', languageCode: 'fa', contentType: 'translation', text: 'خانه', note: 'اولیه', translationIndex: 0 },
      { id: 'en-1', languageCode: 'en', contentType: 'translation', text: 'house', translationIndex: 0 },
    ],
  };
  index.addConcept(baseConcept, { isExistingGlobal: true });

  // Merge #1: adds "منزل" and note "مذکر/مؤنث"
  const match1 = index.findMatch('casa', ['منزل']);
  assert.ok(match1);
  const res1 = mergeImportConceptContents({
    matchItem: match1.item,
    relation: match1.relation,
    entrySourceText: 'la casa',
    cleanTranslations: ['منزل'],
    entryNote: 'یادداشت دوم',
    preserveRowIds: true,
  });
  assert.equal(res1.changed, true);
  const updated1 = { ...baseConcept, contents: res1.contents };
  index.addConcept(updated1, { isExistingGlobal: true });

  // Merge #2: adds "کاشانه" (matches via article-stripped coreKey!)
  const match2 = index.findMatch('casa', ['کاشانه']);
  assert.ok(match2);
  assert.equal(match2.item.concept.id, 'c-1');
  const res2 = mergeImportConceptContents({
    matchItem: match2.item,
    relation: match2.relation,
    entrySourceText: 'casa',
    cleanTranslations: ['کاشانه'],
    entryNote: 'یادداشت سوم',
    preserveRowIds: true,
  });
  assert.equal(res2.changed, true);

  const faTexts = res2.contents.filter((r) => r.languageCode === 'fa').map((r) => r.text);
  assert.deepEqual(faTexts, ['خانه', 'منزل', 'کاشانه']);
  const firstNote = res2.contents.find((r) => r.languageCode === 'fa' && r.translationIndex === 0)?.note || '';
  assert.ok(firstNote.includes('اولیه'));
  assert.ok(firstNote.includes('یادداشت دوم'));
  assert.ok(firstNote.includes('یادداشت سوم'));
  const enRow = res2.contents.find((r) => r.languageCode === 'en');
  assert.equal(enRow?.text, 'house');
  assert.equal(enRow?.id, 'en-1');
});

test('createHeadwordIndex does not leave stale keys when a concept headword changes on REPLACE', () => {
  const index = createHeadwordIndex();
  const concept = {
    id: 'c-2',
    contents: [
      { languageCode: 'es', contentType: 'term', text: 'perro', translationIndex: 0 },
      { languageCode: 'fa', contentType: 'translation', text: 'سگ', translationIndex: 0 },
    ],
  };
  index.addConcept(concept);
  index.addConcept({
    id: 'c-2',
    contents: [
      { languageCode: 'es', contentType: 'term', text: 'gato', translationIndex: 0 },
      { languageCode: 'fa', contentType: 'translation', text: 'گربه', translationIndex: 0 },
    ],
  });

  assert.equal(index.findMatch('perro', ['سگ']), null);
  const newHit = index.findMatch('gato', ['گربه']);
  assert.ok(newHit);
  assert.equal(newHit.item.concept.id, 'c-2');
});

test('buildReplacedImportContents preserves non-es/fa rows and existing note when incoming note is blank', () => {
  const existing = [
    { languageCode: 'es', contentType: 'term', text: 'libro', translationIndex: 0 },
    { languageCode: 'fa', contentType: 'translation', text: 'کتاب', note: 'یادداشت قبلی', translationIndex: 0 },
    { languageCode: 'en', contentType: 'translation', text: 'book', translationIndex: 0 },
  ];

  const replaced = buildReplacedImportContents(existing, 'el libro', ['کتاب', 'دفتر'], '');
  assert.equal(replaced.find((r) => r.languageCode === 'es')?.text, 'el libro');
  assert.equal(replaced.find((r) => r.languageCode === 'fa' && r.translationIndex === 0)?.note, 'یادداشت قبلی');
  assert.equal(replaced.find((r) => r.languageCode === 'en')?.text, 'book');

  const overwritten = buildReplacedImportContents(existing, 'el libro', ['کتاب'], 'یادداشت جدید');
  assert.equal(overwritten.find((r) => r.languageCode === 'fa' && r.translationIndex === 0)?.note, 'یادداشت جدید');
});

test('mergeImportConceptContents reports changed=false when no new info is introduced', () => {
  const item = {
    concept: {
      id: 'c-3',
      contents: [
        { languageCode: 'es', contentType: 'term', text: 'agua', translationIndex: 0 },
        { languageCode: 'fa', contentType: 'translation', text: 'آب', note: null, translationIndex: 0 },
      ],
    },
    primaryEs: 'agua',
    translations: ['آب'],
  };
  const res = mergeImportConceptContents({
    matchItem: item,
    relation: 'EXACT',
    entrySourceText: 'agua',
    cleanTranslations: ['آب'],
    entryNote: null,
  });
  assert.equal(res.changed, false);
});
