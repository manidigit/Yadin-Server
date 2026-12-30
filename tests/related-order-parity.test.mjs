import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { deduplicateConceptRelations, sectionOf, studySections } from '../web/js/domain/relatedReview.js';

const contract = JSON.parse(fs.readFileSync(path.resolve('tests/fixtures/related_order_contract.json'), 'utf-8'));

test('web sectionOf matches canonical related_order_contract.json', () => {
  contract.sectionOrder.forEach((types, expectedRank) => {
    for (const type of types) {
      assert.equal(sectionOf(type), expectedRank, `Expected ${type} to map to rank ${expectedRank}`);
    }
  });
  assert.equal(sectionOf(contract.unknownSample), contract.fallbackRank);
});

test('deduplicateConceptRelations uses single canonical sectionOf rank (DERIVED_FROM before NEGATIVE_FORM)', () => {
  const deduped = deduplicateConceptRelations([
    { relatedConceptId: 'c2', source: 'SYSTEM', relationType: 'NEGATIVE_FORM', isIncoming: false, confidence: 0.9, relatedEs: 'no ir' },
    { relatedConceptId: 'c2', source: 'SYSTEM', relationType: 'DERIVED_FROM', isIncoming: false, confidence: 0.9, relatedEs: 'no ir' },
  ]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].relationType, 'DERIVED_FROM');
  assert.equal(deduped[0].displayLinks.length, 2);
});

test('studySections groups confusables -> synonyms -> antonyms -> derivatives -> inflections -> other', () => {
  const relations = [
    { relatedConceptId: 'r-other', relatedEs: 'cosa', relatedFa: 'چیز', relationType: 'RELATED_TO' },
    { relatedConceptId: 'r-ex', relatedEs: 'voy', relatedFa: 'می‌روم', relationType: 'EXAMPLE_OF' },
    { relatedConceptId: 'r-ant', relatedEs: 'bajar', relatedFa: 'پایین آمدن', relationType: 'ANTONYM' },
    { relatedConceptId: 'r-syn', relatedEs: 'caminar', relatedFa: 'راه رفتن', relationType: 'SYNONYM' },
    { relatedConceptId: 'r-conf', relatedEs: 'el salto', relatedFa: 'پرش', relationType: 'CONTRAST' },
    { relatedConceptId: 'r-der', relatedEs: 'asaltar', relatedFa: 'یورش بردن', relationType: 'DERIVED_FROM' },
  ];
  const ordered = studySections('owner', relations, [], (c) => c, {
    CONTRAST: 'متمایز با',
    SYNONYM: 'مترادف',
    ANTONYM: 'متضاد',
    DERIVED_FROM: 'مشتق از',
    EXAMPLE_OF: 'مثال',
    RELATED_TO: 'مرتبط با',
  });
  assert.deepEqual(
    ordered.map((s) => s.rank),
    [0, 1, 2, 3, 7, 9]
  );
  // Regression guard for Chapter 17 item 5 (asalto <-> salto must not sit in antonym bucket).
  const antonymIds = ordered.find((s) => s.rank === 2)?.items.map((i) => i.id) || [];
  assert.ok(!antonymIds.includes('r-conf'));
});

test('Android relationDisplayRank and FlashcardFaces studyRank stay aligned with contract and single-source', () => {
  const domainKt = fs.readFileSync(
    path.resolve('android-reference/app/src/main/java/com/manidigit/yadin/domain/model/DomainModels.kt'),
    'utf-8'
  );
  const flashcardKt = fs.readFileSync(
    path.resolve('android-reference/app/src/main/java/com/manidigit/yadin/ui/screens/FlashcardFaces.kt'),
    'utf-8'
  );
  assert.match(domainKt, /fun relationDisplayRank\(type: String\): Int/);
  assert.match(domainKt, /fun RelationType\.displaySpecificityRank\(\): Int = relationDisplayRank\(name\)/);
  assert.match(flashcardKt, /internal fun studyRank\(type: String\): Int = relationDisplayRank\(type\)/);

  const webSrc = fs.readFileSync(path.resolve('web/js/domain/relatedReview.js'), 'utf-8');
  assert.doesNotMatch(webSrc, /const RELATION_DISPLAY_RANK\b/);

  for (let rank = 0; rank < contract.sectionOrder.length - 1; rank++) {
    for (const type of contract.sectionOrder[rank]) {
      const re = new RegExp(`"${type}"[^>]*->\\s*${rank}\\b`);
      assert.match(domainKt, re, `DomainModels.kt missing rank ${rank} for ${type}`);
    }
  }
});
