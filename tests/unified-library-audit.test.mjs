import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  formatDuplicateGroupLabel,
  preprocessPersian,
  resolveZwnjPairVerdict,
  scanPersianCatalogForAudit,
} from '../web/js/domain/persianHygiene.js';
import {
  buildUnifiedAuditExecutionPlan,
  resolveAuditLanguageCode,
  scanLibraryUnified,
} from '../web/js/domain/unifiedLibraryAudit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const fixture = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'tests', 'fixtures', 'unified_library_audit_contract.json'), 'utf8')
);

test('Web Persian hygiene matches shared contract fixture', () => {
  assert.ok(fixture.hygieneCases.length >= 10);
  for (const c of fixture.hygieneCases) {
    const res = preprocessPersian(c.text, c.entryType);
    assert.equal(res.status, c.expectedStatus, `[${c.id}] status mismatch`);
    if (Object.prototype.hasOwnProperty.call(c, 'expectedHeadword') && c.expectedHeadword !== null) {
      assert.equal(res.headword, c.expectedHeadword, `[${c.id}] headword mismatch`);
    }
    if (Object.prototype.hasOwnProperty.call(c, 'expectedNote')) {
      assert.equal(res.extractedNote, c.expectedNote, `[${c.id}] note mismatch`);
    }
    if (Object.prototype.hasOwnProperty.call(c, 'expectedNormalizedKey') && c.expectedNormalizedKey !== null) {
      assert.equal(res.normalizedKey, c.expectedNormalizedKey, `[${c.id}] normalizedKey mismatch`);
    }
    if (Object.prototype.hasOwnProperty.call(c, 'expectedReason') && c.expectedReason !== null) {
      assert.equal(res.rejectionReason, c.expectedReason, `[${c.id}] reason mismatch`);
    }
  }
});

test('Web 3-tier AI-supervised ZWNJ verdicts match shared contract fixture', () => {
  assert.ok(fixture.zwnjPairCases.length >= 5);
  for (const c of fixture.zwnjPairCases) {
    const decision = resolveZwnjPairVerdict(c.a, c.aEs, c.b, c.bEs);
    assert.equal(decision.verdict, c.expectedVerdict, `[${c.id}] verdict mismatch`);
    if (c.expectedCanonical) {
      assert.equal(decision.canonicalForm, c.expectedCanonical, `[${c.id}] canonical mismatch`);
    }
  }
});

test('Web duplicate group label formatting matches shared contract fixture', () => {
  for (const c of fixture.duplicateLabelCases) {
    assert.equal(formatDuplicateGroupLabel(c.rawTexts, { english: false }), c.expectedFa);
    assert.equal(formatDuplicateGroupLabel(c.rawTexts, { english: true }), c.expectedEn);
  }
});

test('Unified library audit strictly isolates ES vs FA directions and scopes', () => {
  assert.equal(resolveAuditLanguageCode('NORMAL'), 'es');
  assert.equal(resolveAuditLanguageCode('REVERSE'), 'fa');

  const esConcepts = [
    {
      id: 'es-1',
      languageCode: 'es',
      scope: 'global',
      active: true,
      fullText: 'el resto',
      contents: [{ languageCode: 'es', text: 'el resto' }, { languageCode: 'fa', text: 'باقیمانده' }],
    },
    {
      id: 'es-2',
      languageCode: 'es',
      scope: 'global',
      active: true,
      fullText: 'El residuo',
      contents: [{ languageCode: 'es', text: 'El residuo' }, { languageCode: 'fa', text: 'باقی‌مانده' }],
    },
    {
      id: 'fa-stray-in-es-array',
      languageCode: 'fa',
      scope: 'global',
      active: true,
      fullText: 'باقی‌مانده',
    },
  ];

  const faById = new Map([
    ['fa-1', { id: 'fa-1', scope: 'global', languageCode: 'fa', fullText: 'باقیمانده', entryType: 'WORD', active: true }],
    ['fa-2', { id: 'fa-2', scope: 'global', languageCode: 'fa', fullText: 'باقی‌مانده', entryType: 'WORD', active: true }],
    ['fa-3', { id: 'fa-3', scope: 'global', languageCode: 'fa', fullText: 'پاسخگو', entryType: 'WORD', active: true }],
    ['fa-4', { id: 'fa-4', scope: 'global', languageCode: 'fa', fullText: 'پاسخ‌گو', entryType: 'WORD', active: true }],
    ['fa-5', { id: 'fa-5', scope: 'global', languageCode: 'fa', fullText: 'نیکوکار', entryType: 'WORD', active: true }],
    ['fa-6', { id: 'fa-6', scope: 'global', languageCode: 'fa', fullText: 'نیکو کار', entryType: 'WORD', active: true }],
    ['fa-7', { id: 'fa-7', scope: 'global', languageCode: 'fa', fullText: 'در ادامه، معانی فارسی هر یک از خطوط اسپانیایی مربوط به این بخش به صورت خط‌به‌خط آورده شده است', entryType: 'PHRASE', active: true }],
    ['fa-8', { id: 'fa-8', scope: 'global', languageCode: 'fa', fullText: 'کلاس تمرینی عضلات پایین‌تنه، شکم و پا (GAP)', entryType: 'PHRASE', active: true }],
    ['fa-p1', { id: 'fa-p1', scope: 'personal', languageCode: 'fa', fullText: 'باقیمانده', entryType: 'WORD', active: true }],
  ]);

  const esById = new Map([
    ['es-resp', { id: 'es-resp', fullText: 'el responsable', active: true }],
    ['es-cont', { id: 'es-cont', fullText: 'el contestador', active: true }],
    ['es-ben', { id: 'es-ben', fullText: 'benefactor', active: true }],
    ['es-obra', { id: 'es-obra', fullText: 'obra buena', active: true }],
    ['es-gap', { id: 'es-gap', fullText: 'clase de GAP', active: true }],
  ]);

  const translationsByFaId = new Map([
    ['fa-3', [{ esId: 'es-resp' }]],
    ['fa-4', [{ esId: 'es-cont' }]],
    ['fa-5', [{ esId: 'es-ben' }]],
    ['fa-6', [{ esId: 'es-obra' }]],
    ['fa-8', [{ esId: 'es-gap' }]],
  ]);

  const bilingualCatalog = { faById, esById, translationsByFaId };

  // NORMAL direction scans only ES (excludes stray fa concept!)
  const esReport = scanLibraryUnified({
    direction: 'NORMAL',
    scope: 'GLOBAL_QUEUE',
    esConcepts,
    bilingualCatalog,
  });
  assert.equal(esReport.languageCode, 'es');
  assert.equal(esReport.totalScanned, 2);

  // REVERSE direction scans only global FA (excludes personal fa-p1!)
  const faReport = scanLibraryUnified({
    direction: 'REVERSE',
    scope: 'GLOBAL_QUEUE',
    esConcepts,
    bilingualCatalog,
  });
  assert.equal(faReport.languageCode, 'fa');
  assert.equal(faReport.totalScanned, 8);
  assert.equal(faReport.mergedCount, 1); // باقیمانده -> باقی‌مانده
  assert.equal(faReport.reviewItems.length, 2); // leaked editorial prompt + نیکوکار/نیکو کار (پاسخگو/پاسخ‌گو kept separate!)

  const plan = buildUnifiedAuditExecutionPlan(faReport, faReport.reviewItems.map((r) => (
    r.kind === 'SUSPICIOUS_DUPLICATE' ? { ...r, userDecision: 'APPROVE_MERGE' } : r
  )));
  assert.equal(plan.languageCode, 'fa');
  assert.equal(plan.updates.length, 2); // 1 auto merge + 1 approved merge
  assert.equal(plan.deletes.length, 2);

  // Personal scope sees ONLY fa-p1 and reports global overlap without auto-merging
  const personalReport = scanLibraryUnified({
    direction: 'REVERSE',
    scope: 'PERSONAL',
    bilingualCatalog,
  });
  assert.equal(personalReport.totalScanned, 1);
  assert.equal(personalReport.globalOverlaps.length, 1);
});

test('Representative noisy/overloaded Persian entries isolate real review holds without false positives', () => {
  const sampleRows = [
    { id: 'real-fa-prompt', scope: 'global', languageCode: 'fa', fullText: 'معانی فارسی هر یک از خطوط اسپانیایی زیر را بنویس', entryType: 'WORD', active: true },
    { id: 'real-fa-blob', scope: 'global', languageCode: 'fa', fullText: 'راه، مسیر، جاده، طریقه، روش', entryType: 'WORD', active: true },
    { id: 'real-fa-orphan', scope: 'global', languageCode: 'fa', fullText: '(caminar وجه وصفی حال از فعل)', entryType: 'WORD', active: true },
    { id: 'real-fa-clean-1', scope: 'global', languageCode: 'fa', fullText: 'کتابخانه', entryType: 'WORD', active: true },
    { id: 'real-fa-clean-2', scope: 'global', languageCode: 'fa', fullText: 'او دیروز به مدرسه رفت.', entryType: 'SENTENCE', active: true },
    { id: 'real-fa-clean-3', scope: 'global', languageCode: 'fa', fullText: 'سفر کردن با قطار سریع', entryType: 'PHRASE', active: true },
  ];
  const report = scanPersianCatalogForAudit(sampleRows, { scope: 'GLOBAL_QUEUE' });
  const caughtPrompt = report.reviewItems.some((r) => r.originalWord.includes('معانی فارسی هر یک از خطوط اسپانیایی'));
  assert.equal(caughtPrompt, true, 'Real leaked editorial prompt must be flagged for manual review');
  const cleanFlagged = report.reviewItems.some((r) =>
    ['کتابخانه', 'او دیروز به مدرسه رفت.', 'سفر کردن با قطار سریع'].includes(r.originalWord)
  );
  assert.equal(cleanFlagged, false, 'Normal clean Persian entries must not be flagged');
});

test('Parenthetical vs non-parenthetical Persian entries never collide as ZWNJ manual review pairs', () => {
  const report = scanPersianCatalogForAudit([
    { id: 'fa-tallar', scope: 'global', languageCode: 'fa', fullText: 'تراشیدن (چوب یا سنگ)', entryType: 'WORD', active: true, esTexts: ['tallar'] },
    { id: 'fa-dolar', scope: 'global', languageCode: 'fa', fullText: 'تراشیدن چوب یا سنگ', entryType: 'WORD', active: true, esTexts: ['dolar / el dólar'] },
  ], { scope: 'GLOBAL_QUEUE' });
  assert.equal(report.mergedCount, 0);
  assert.equal(report.reviewItems.length, 0);
});

test('buildGlobalEsDraftPayloadsFromPersianPlan produces clean server-ready ES concept upserts', async () => {
  const { buildGlobalEsDraftPayloadsFromPersianPlan } = await import('../web/js/domain/unifiedLibraryAudit.js');
  const plan = {
    languageCode: 'fa',
    scope: 'GLOBAL_QUEUE',
    updates: [
      {
        kind: 'FA_MERGE',
        conceptId: 'fa-1',
        oldText: 'باقی‌مانده',
        newText: 'باقی‌مانده',
        mergedFromTexts: ['باقیمانده'],
        esIds: ['es-1', 'es-2'],
        extractedNote: null,
      },
      {
        kind: 'FA_CLEAN',
        conceptId: 'fa-3',
        oldText: 'به سمت\u200B',
        newText: 'به سمت',
        esIds: ['es-1'],
        extractedNote: null,
      },
      {
        kind: 'FA_CLEAN',
        conceptId: 'fa-orphan',
        oldText: 'كِتاب',
        newText: 'کِتاب',
        esIds: [],
      },
    ],
  };

  const globalConcepts = [
    {
      id: 'es-1',
      scope: 'global',
      languageCode: 'es',
      entryType: 'WORD',
      defaultDifficulty: 'EASY',
      priorityStage: 2,
      grammarRole: 'NOUN',
      isNegative: false,
      categoryId: 'cat-1',
      categoryIds: ['cat-1'],
      relations: [{ id: 'rel-1', targetConceptId: 'es-9', relationType: 'SYNONYM' }],
      contents: [
        { id: 'c-es-1', languageCode: 'es', contentType: 'term', text: 'el resto', translationIndex: 0 },
        { id: 'c-fa-1a', languageCode: 'fa', contentType: 'translation', text: 'باقیمانده', translationIndex: 0 },
        { id: 'c-fa-1b', languageCode: 'fa', contentType: 'translation', text: 'باقی‌مانده', translationIndex: 1 },
        { id: 'c-fa-1c', languageCode: 'fa', contentType: 'translation', text: 'به سمت\u200B', translationIndex: 2 },
      ],
    },
    {
      id: 'es-2',
      scope: 'global',
      languageCode: 'es',
      entryType: 'WORD',
      defaultDifficulty: 'MEDIUM',
      categoryId: 'cat-personal',
      categoryIds: ['cat-1', 'cat-personal'],
      contents: [
        { id: 'c-es-2', languageCode: 'es', contentType: 'term', text: 'el residuo', translationIndex: 0 },
        { id: 'c-fa-2a', languageCode: 'fa', contentType: 'translation', text: 'باقیمانده', translationIndex: 0 },
      ],
    },
  ];

  const { payloads, matchedUpdateCount, unmatchedUpdateCount } = buildGlobalEsDraftPayloadsFromPersianPlan(plan, globalConcepts, {
    globalCategoryIds: new Set(['cat-1']),
  });

  assert.equal(matchedUpdateCount, 2);
  assert.equal(unmatchedUpdateCount, 1);
  assert.equal(payloads.length, 2);

  const p1 = payloads.find((p) => p.id === 'es-1');
  assert.ok(p1);
  assert.equal('relations' in p1, false, 'relations must be omitted so server preserves existing global relations');
  const p1Fa = p1.contents.filter((c) => c.languageCode === 'fa').map((c) => c.text);
  assert.deepEqual(p1Fa, ['باقی‌مانده', 'به سمت']);

  const p2 = payloads.find((p) => p.id === 'es-2');
  assert.ok(p2);
  assert.deepEqual(p2.categoryIds, ['cat-1']);
  assert.equal(p2.categoryId, 'cat-1');
  assert.deepEqual(p2.contents.filter((c) => c.languageCode === 'fa').map((c) => c.text), ['باقی‌مانده']);
});

test('buildBilingualCatalogIndex infers SENTENCE entryType from linked ES concept so valid long Persian sentences are not held', async () => {
  const { buildBilingualCatalogIndex } = await import('../web/js/domain/bilingualReview.js');
  const concepts = [
    {
      id: 'es-sent-1',
      scope: 'global',
      languageCode: 'es',
      entryType: 'SENTENCE',
      active: true,
      fullText: 'Las comidas familiares siempre terminan con largas sobremesas, llenas de recuerdos y risas',
      contents: [
        { id: 'c1', languageCode: 'es', text: 'Las comidas familiares siempre terminan con largas sobremesas, llenas de recuerdos y risas', translationIndex: 0 },
        { id: 'c2', languageCode: 'fa', text: 'وعده‌های غذایی خانوادگی همیشه با نشستن طولانی سر سفره و میز، پر از خاطرات و خنده به پایان می‌رسد', translationIndex: 0 },
      ],
    },
    {
      id: 'es-word-blob',
      scope: 'global',
      languageCode: 'es',
      entryType: 'WORD',
      active: true,
      fullText: 'la casa',
      contents: [
        { id: 'c3', languageCode: 'es', text: 'la casa', translationIndex: 0 },
        { id: 'c4', languageCode: 'fa', text: 'خانه، منزل، خاندان یا شرکت تجاری، مؤسسه و شرکت بزرگ، مسکن', translationIndex: 0 },
      ],
    },
  ];
  const catalog = buildBilingualCatalogIndex(concepts, { catalogRevision: 1 });
  const report = scanLibraryUnified({ direction: 'REVERSE', scope: 'GLOBAL_QUEUE', bilingualCatalog: catalog });
  assert.equal(report.totalScanned, 2);
  assert.equal(report.reviewItems.length, 1);
  assert.ok(report.reviewItems[0].originalWord.startsWith('خانه، منزل'));
});

test('Persian audit skips no-op manual edits, supports FA_REMOVE, honors edited merge targets, and reports draft skip diagnostics', async () => {
  const { buildGlobalEsDraftPayloadsFromPersianPlan } = await import('../web/js/domain/unifiedLibraryAudit.js');
  const noiseText = 'در ادامه، معانی فارسی هر یک از خطوط اسپانیایی مربوط به این بخش به صورت خط‌به‌خط آورده شده است';
  const reviewItems = [
    // Unchanged EDITED must NOT produce a phantom update
    {
      conceptId: 'fa-noop',
      kind: 'HYGIENE_HOLD',
      originalWord: 'خانه، منزل، مسکن، سرپناه',
      suggestedWord: 'خانه، منزل، مسکن، سرپناه',
      suggestedNote: '',
      userDecision: 'EDITED',
      esIds: ['es-1'],
    },
    // Explicit removal of leaked prompt text
    {
      conceptId: 'fa-noise',
      kind: 'HYGIENE_HOLD',
      originalWord: noiseText,
      suggestedWord: noiseText,
      suggestedNote: '',
      userDecision: 'REMOVE_FA_TRANSLATION',
      esIds: ['es-1', 'es-only-fa'],
    },
    // APPROVE_MERGE with explicitly edited final target
    {
      conceptId: 'fa-dup',
      kind: 'SUSPICIOUS_DUPLICATE',
      originalWord: 'نیکو کار',
      mergeTargetConceptId: 'fa-prim',
      mergeTargetWord: 'نیکوکار',
      suggestedWord: 'نیکو‌کار',
      suggestedNote: '',
      userDecision: 'APPROVE_MERGE',
      esIds: ['es-2'],
    },
  ];

  const plan = buildUnifiedAuditExecutionPlan({ languageCode: 'fa', scope: 'GLOBAL_QUEUE', mergedGroups: [], cleanedSingles: [] }, reviewItems);
  assert.equal(plan.updates.length, 2, 'No-op EDITED item must not enter plan.updates');
  assert.equal(plan.updates[0].kind, 'FA_REMOVE');
  assert.equal(plan.updates[1].newText, 'نیکو\u200Cکار');

  const globalConcepts = [
    {
      id: 'es-1',
      scope: 'global',
      languageCode: 'es',
      entryType: 'WORD',
      defaultDifficulty: 'EASY',
      contents: [
        { id: 'ce1', languageCode: 'es', text: 'casa', translationIndex: 0 },
        { id: 'cf1', languageCode: 'fa', text: noiseText, translationIndex: 0 },
        { id: 'cf2', languageCode: 'fa', text: 'خانه', translationIndex: 1 },
      ],
    },
    {
      id: 'es-only-fa',
      scope: 'global',
      languageCode: 'es',
      entryType: 'WORD',
      defaultDifficulty: 'EASY',
      contents: [
        { id: 'cf-only', languageCode: 'fa', text: noiseText, translationIndex: 0 },
      ],
    },
    {
      id: 'es-2',
      scope: 'global',
      languageCode: 'es',
      entryType: 'WORD',
      defaultDifficulty: 'EASY',
      contents: [
        { id: 'ce2', languageCode: 'es', text: 'benefactor', translationIndex: 0 },
        { id: 'cf3', languageCode: 'fa', text: 'نیکو کار', translationIndex: 0 },
      ],
    },
  ];

  const res = buildGlobalEsDraftPayloadsFromPersianPlan(plan, globalConcepts);
  assert.equal(res.payloads.length, 2, 'es-only-fa must be skipped so upsert never has 0 contents');
  const p1 = res.payloads.find((p) => p.id === 'es-1');
  assert.deepEqual(p1.contents.filter((c) => c.languageCode === 'fa').map((c) => c.text), ['خانه']);
  const p2 = res.payloads.find((p) => p.id === 'es-2');
  assert.deepEqual(p2.contents.filter((c) => c.languageCode === 'fa').map((c) => c.text), ['نیکو\u200Cکار']);

  // Verify alreadyAppliedDraftCount & deletedDraftSkipCount & noOpUpdateCount diagnostics
  const alreadyRes = buildGlobalEsDraftPayloadsFromPersianPlan(
    {
      languageCode: 'fa',
      updates: [{ kind: 'FA_CLEAN', oldText: 'باقیمانده', newText: 'باقی‌مانده', esIds: ['es-1'] }],
    },
    globalConcepts,
    {
      existingDraftsMap: new Map([
        ['es-1', {
          operation: 'upsert',
          payload: {
            id: 'es-1',
            entryType: 'WORD',
            defaultDifficulty: 'EASY',
            contents: [
              { id: 'ce1', languageCode: 'es', text: 'el resto', translationIndex: 0 },
              { id: 'cf1', languageCode: 'fa', text: 'باقی‌مانده', translationIndex: 0 },
            ],
          },
        }],
      ]),
    }
  );
  assert.equal(alreadyRes.payloads.length, 0);
  assert.equal(alreadyRes.alreadyAppliedDraftCount, 1);

  const deletedRes = buildGlobalEsDraftPayloadsFromPersianPlan(
    {
      languageCode: 'fa',
      updates: [{ kind: 'FA_CLEAN', oldText: 'باقیمانده', newText: 'باقی‌مانده', esIds: ['es-1'] }],
    },
    globalConcepts,
    {
      existingDraftsMap: new Map([['es-1', { operation: 'delete' }]]),
    }
  );
  assert.equal(deletedRes.payloads.length, 0);
  assert.equal(deletedRes.deletedDraftSkipCount, 1);

  const noopRes = buildGlobalEsDraftPayloadsFromPersianPlan(
    {
      languageCode: 'fa',
      updates: [{ kind: 'FA_CLEAN', oldText: 'خانه', newText: 'خانه', esIds: ['es-1'] }],
    },
    globalConcepts
  );
  assert.equal(noopRes.payloads.length, 0);
  assert.equal(noopRes.noOpUpdateCount, 1);
});

test('Persian review item dismissal reliably persists via text hash and clears queue on next scan', async () => {
  const { buildBilingualCatalogIndex } = await import('../web/js/domain/bilingualReview.js');
  const commaText = 'قطار، سبک و سطح زندگی (مثلاً tren de vida)، سیستم چرخ‌دنده یا ارابه فرود، مجموعه محور و چرخ‌های خودرو (tren delantero)';
  const concepts = [
    {
      id: 'es-comma',
      scope: 'global',
      languageCode: 'es',
      entryType: 'WORD',
      active: true,
      fullText: 'tren',
      contents: [
        { id: 'ce-tren', languageCode: 'es', text: 'tren', translationIndex: 0 },
        { id: 'cf-tren', languageCode: 'fa', text: commaText, translationIndex: 0 },
      ],
    },
  ];

  const cat = buildBilingualCatalogIndex(concepts, { catalogRevision: 1 });
  // Initial scan finds the item in reviewItems
  const rep1 = scanLibraryUnified({ direction: 'REVERSE', scope: 'GLOBAL_QUEUE', bilingualCatalog: cat });
  assert.equal(rep1.reviewItems.length, 1);
  assert.equal(rep1.reviewItems[0].originalWord, commaText);

  // User dismisses it
  const plan = buildUnifiedAuditExecutionPlan(rep1, [{ ...rep1.reviewItems[0], userDecision: 'KEEP_ORIGINAL_DISMISS' }]);
  assert.ok(plan.dismissedIds.length >= 2);
  const hashEntry = plan.dismissedIds.find((id) => /^-?\d+$/.test(id));
  assert.ok(hashEntry, 'Must include integer hash string in dismissedIds');

  // Simulate settings persistence with join(',') and split(',')
  const serialized = plan.dismissedIds.join(',');
  const reloadedSet = new Set(serialized.split(',').map((s) => s.trim()).filter(Boolean));

  // Next scan with reloadedSet MUST be completely clean (0 review items)
  const rep2 = scanLibraryUnified({ direction: 'REVERSE', scope: 'GLOBAL_QUEUE', bilingualCatalog: cat, dismissedIds: reloadedSet });
  assert.equal(rep2.reviewItems.length, 0, 'Dismissed item must not appear in subsequent scan');
});

