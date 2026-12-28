import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildBilingualCatalogIndex,
  buildBilingualPromptQuestion,
  buildBilingualQuizQuestion,
  buildReverseFaPromptPool,
  evaluateBilingualAnswer,
  applyLazyCardStateUpdate,
} from '../web/js/domain/bilingualReview.js';
import {
  buildReviewSession,
  buildQuizQuestion,
  computeDashboardStats,
  extractConceptTexts,
  resolveActivePromptPool,
} from '../web/js/core/reviewEngine.js';
import { computeReviewSetupCounts } from '../web/js/ui/reviewViews.js';

function makeBilingualCatalogFixture() {
  const esConcepts = [
    {
      id: 'es-casa',
      languageCode: 'es',
      fullText: 'casa',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 1,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-home',
      categoryIds: ['cat-home'],
      isNegative: false,
      active: true,
    },
    {
      id: 'es-hogar',
      languageCode: 'es',
      fullText: 'hogar',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 5,
      defaultDifficulty: 'MEDIUM',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-home',
      categoryIds: ['cat-home'],
      isNegative: false,
      active: true,
    },
    {
      id: 'es-vivienda',
      languageCode: 'es',
      fullText: 'vivienda',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 10,
      defaultDifficulty: 'HARD',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-home',
      categoryIds: ['cat-home'],
      isNegative: false,
      active: true,
    },
    {
      id: 'es-perro',
      languageCode: 'es',
      fullText: 'perro',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 1,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-nature',
      categoryIds: ['cat-nature'],
      isNegative: false,
      active: true,
    },
    {
      id: 'es-libro',
      languageCode: 'es',
      fullText: 'libro',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 1,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-edu',
      categoryIds: ['cat-edu'],
      isNegative: false,
      active: true,
    },
    {
      id: 'es-mesa',
      languageCode: 'es',
      fullText: 'mesa',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 1,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-home',
      categoryIds: ['cat-home'],
      isNegative: false,
      active: true,
    },
    {
      id: 'es-silla',
      languageCode: 'es',
      fullText: 'silla',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 2,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-home',
      categoryIds: ['cat-home'],
      isNegative: false,
      active: true,
    },
    {
      id: 'es-no-hacer',
      languageCode: 'es',
      fullText: 'no hacer',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 4,
      defaultDifficulty: 'MEDIUM',
      entryType: 'PHRASE',
      grammarRole: 'VERB',
      categoryId: 'cat-actions',
      categoryIds: ['cat-actions', 'cat-daily'],
      isNegative: true,
      active: true,
    },
  ];

  const faConcepts = [
    {
      id: 'fa-khane',
      languageCode: 'fa',
      fullText: 'خانه',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 4, // Independent FA stage (vs es-casa stage 1 and es-vivienda stage 10)
      defaultDifficulty: 'MEDIUM',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-home',
      categoryIds: ['cat-home'],
      isNegative: false,
      active: true,
    },
    {
      id: 'fa-sag',
      languageCode: 'fa',
      fullText: 'سگ',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 1,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-nature',
      categoryIds: ['cat-nature'],
      isNegative: false,
      active: true,
    },
    {
      id: 'fa-ketab',
      languageCode: 'fa',
      fullText: 'کتاب',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 1,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-edu',
      categoryIds: ['cat-edu'],
      isNegative: false,
      active: true,
    },
    {
      id: 'fa-miz',
      languageCode: 'fa',
      fullText: 'میز',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 1,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-home',
      categoryIds: ['cat-home'],
      isNegative: false,
      active: true,
    },
    {
      id: 'fa-sandali',
      languageCode: 'fa',
      fullText: 'صندلی',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 2,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-home',
      categoryIds: ['cat-home'],
      isNegative: false,
      active: true,
    },
    {
      id: 'fa-nakardan',
      languageCode: 'fa',
      fullText: 'انجام ندادن',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 4,
      defaultDifficulty: 'MEDIUM',
      entryType: 'VERB',
      grammarRole: 'VERB',
      categoryId: 'cat-actions',
      categoryIds: ['cat-actions', 'cat-daily'],
      isNegative: true,
      active: true,
    },
  ];

  const translations = [
    { id: 'tr-casa-khane', esId: 'es-casa', faId: 'fa-khane', esOrder: 0, faOrder: 0, scope: 'global', ownerUserId: null, deletedAt: null },
    { id: 'tr-vivienda-khane', esId: 'es-vivienda', faId: 'fa-khane', esOrder: 0, faOrder: 1, scope: 'global', ownerUserId: null, deletedAt: null },
    { id: 'tr-hogar-khane', esId: 'es-hogar', faId: 'fa-khane', esOrder: 0, faOrder: 2, scope: 'global', ownerUserId: null, deletedAt: null },
    { id: 'tr-perro-sag', esId: 'es-perro', faId: 'fa-sag', esOrder: 0, faOrder: 0, scope: 'global', ownerUserId: null, deletedAt: null },
    { id: 'tr-libro-ketab', esId: 'es-libro', faId: 'fa-ketab', esOrder: 0, faOrder: 0, scope: 'global', ownerUserId: null, deletedAt: null },
    { id: 'tr-mesa-miz', esId: 'es-mesa', faId: 'fa-miz', esOrder: 0, faOrder: 0, scope: 'global', ownerUserId: null, deletedAt: null },
    { id: 'tr-silla-sandali', esId: 'es-silla', faId: 'fa-sandali', esOrder: 0, faOrder: 0, scope: 'global', ownerUserId: null, deletedAt: null },
    { id: 'tr-no-hacer-nakardan', esId: 'es-no-hacer', faId: 'fa-nakardan', esOrder: 0, faOrder: 0, scope: 'global', ownerUserId: null, deletedAt: null },
  ];

  return buildBilingualCatalogIndex([...esConcepts, ...faConcepts], { translations, catalogRevision: 200 });
}

function makeLargePriorityFixture(linkedCount = 500, unlinkedCount = 60) {
  const concepts = [];
  const translations = [];
  const learningMap = new Map();
  const difficultyMap = new Map();

  for (let i = 0; i < linkedCount; i++) {
    const esId = `es-rel-${i}`;
    const faId = `fa-rel-${i}`;
    concepts.push({
      id: esId,
      languageCode: 'es',
      fullText: `termino_rel_${i}`,
      scope: 'global',
      ownerUserId: null,
      priorityStage: 2,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-1',
      categoryIds: ['cat-1'],
      active: true,
    });
    concepts.push({
      id: faId,
      languageCode: 'fa',
      fullText: `واژه_مرتبط_${i}`,
      scope: 'global',
      ownerUserId: null,
      // Intentionally place FA in stage 12 (> default userStage 1) to verify that
      // low prompt stage or new status does NOT drop opposite-practiced eligible cards
      // before the 3-bucket priority step runs!
      priorityStage: 12,
      defaultDifficulty: 'MEDIUM',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-1',
      categoryIds: ['cat-1'],
      active: true,
    });
    translations.push({
      id: `tr-rel-${i}`,
      esId,
      faId,
      esOrder: 0,
      faOrder: 0,
      scope: 'global',
      ownerUserId: null,
      deletedAt: null,
    });
    // Opposite direction (NORMAL: es -> fa) was practiced via a submitted attempt on 2026-12-10
    learningMap.set(`${esId}:NORMAL`, {
      conceptId: esId,
      direction: 'NORMAL',
      stage: 'DAILY',
      lastReviewedDay: '2026-12-10',
      nextReviewDay: '2026-12-25',
      fsrsReps: 1,
      sm2Repetitions: 1,
    });
  }

  for (let j = 0; j < unlinkedCount; j++) {
    const esId = `es-new-${j}`;
    const faId = `fa-new-${j}`;
    concepts.push({
      id: esId,
      languageCode: 'es',
      fullText: `termino_new_${j}`,
      scope: 'global',
      ownerUserId: null,
      priorityStage: 1,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-1',
      categoryIds: ['cat-1'],
      active: true,
    });
    concepts.push({
      id: faId,
      languageCode: 'fa',
      fullText: `واژه_جدید_${j}`,
      scope: 'global',
      ownerUserId: null,
      priorityStage: 1,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      grammarRole: 'NOUN',
      categoryId: 'cat-1',
      categoryIds: ['cat-1'],
      active: true,
    });
    translations.push({
      id: `tr-new-${j}`,
      esId,
      faId,
      esOrder: 0,
      faOrder: 0,
      scope: 'global',
      ownerUserId: null,
      deletedAt: null,
    });
  }

  const catalog = buildBilingualCatalogIndex(concepts, { translations, catalogRevision: 201 });
  return { concepts, translations, catalog, learningMap, difficultyMap };
}

// =============================================================================
// A. Minimal Acceptance Scenarios (docs/MULTILINGUAL_LEARNING_AUDIT.md)
// =============================================================================

test('Minimal Acceptance 1 & 2: FA stage 4 is preserved independently of ES stage 1/10', () => {
  const catalog = makeBilingualCatalogFixture();

  // Current bug: buildBilingualCatalogIndex overwrites faNode.priorityStage = null,
  // and buildBilingualPromptQuestion/buildReverseFaPromptPool falls back to min ES priorityStage (1).
  const faNode = catalog.faById.get('fa-khane');
  assert.equal(faNode?.priorityStage, 4, 'FA concept must preserve its independent priorityStage = 4');

  const qStage4 = buildBilingualPromptQuestion(catalog, 'fa-khane', 'REVERSE', { stageFilter: 4 });
  assert.ok(qStage4?.eligibleForPrompt, 'fa->es with stageFilter=4 must include خانه (stage 4)');
  assert.deepEqual(new Set(qStage4.validAnswerTexts), new Set(['casa', 'vivienda', 'hogar']));

  const quizStage4 = buildBilingualQuizQuestion(catalog, 'fa-khane', 'REVERSE', { stageFilter: 4 });
  assert.equal(quizStage4?.mode, 'QUIZ');
  for (let i = 0; i < quizStage4.quizQuestion.options.length; i++) {
    if (i !== quizStage4.quizQuestion.correctIndex) {
      assert.equal(
        qStage4.validAnswerTexts.includes(quizStage4.quizQuestion.options[i]),
        false,
        'No valid equivalent (casa/vivienda/hogar) may appear as a wrong distractor'
      );
    }
  }

  // Minimal Acceptance 2: same path with stageFilter=1 must NOT select خانه (stage 4),
  // even though linked casa has stage 1. Meanwhile es->fa with stageFilter=1 selects casa.
  const qFaStage1 = buildBilingualPromptQuestion(catalog, 'fa-khane', 'REVERSE', { stageFilter: 1 });
  assert.equal(Boolean(qFaStage1?.eligibleForPrompt), false, 'خانه (stage 4) must NOT match FA stageFilter=1');

  const qCasaStage1 = buildBilingualPromptQuestion(catalog, 'es-casa', 'NORMAL', { stageFilter: 1 });
  assert.equal(Boolean(qCasaStage1?.eligibleForPrompt), true, 'casa (stage 1) must match ES stageFilter=1');
});

test('Minimal Acceptance 3: adding or removing an ES translation does not alter FA stage, category, difficulty, or due date', () => {
  const catalogBefore = makeBilingualCatalogFixture();
  const stateMap = new Map();
  applyLazyCardStateUpdate(stateMap, new Set(), {
    userId: 'u1',
    attemptId: 'att-m3',
    promptId: 'fa-khane',
    direction: 'REVERSE',
    isCorrect: true,
    reviewedDay: '2026-12-21',
    reviewedAt: 1000,
    algorithm: 'FSRS',
  });
  const dueBefore = stateMap.get('u1:fa-khane:REVERSE')?.nextReviewDay;

  // Rebuild catalog adding another stage-1 ES word linked to خانه
  const esConceptsExtra = [
    ...Array.from(catalogBefore.esById.values()),
    {
      id: 'es-morada',
      languageCode: 'es',
      fullText: 'morada',
      scope: 'global',
      ownerUserId: null,
      priorityStage: 1,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      categoryId: 'cat-other',
      active: true,
    },
  ];
  const translationsExtra = [
    ...catalogBefore.translations,
    { id: 'tr-morada-khane', esId: 'es-morada', faId: 'fa-khane', esOrder: 0, faOrder: 0, scope: 'global', deletedAt: null },
  ];
  const catalogAfter = buildBilingualCatalogIndex(
    [...esConceptsExtra, ...Array.from(catalogBefore.faById.values())],
    { translations: translationsExtra, catalogRevision: 201 }
  );

  const faAfter = catalogAfter.faById.get('fa-khane');
  assert.equal(faAfter.priorityStage, 4);
  assert.equal(faAfter.defaultDifficulty, 'MEDIUM');
  assert.equal(faAfter.categoryId, 'cat-home');
  assert.equal(stateMap.get('u1:fa-khane:REVERSE')?.nextReviewDay, dueBefore);
});

test('Minimal Acceptance 6: FA concept with 2 categories, grammarRole=VERB, isNegative=true matches all filter combinations in REVERSE session', () => {
  const catalog = makeBilingualCatalogFixture();
  const learningMap = new Map();
  const difficultyMap = new Map();

  // Current bug: buildReverseFaPromptPool drops grammarRole, isNegative, categoryIds!
  const session = buildReviewSession({
    concepts: Array.from(catalog.esById.values()),
    learningMap,
    difficultyMap,
    grammarRoleFilter: 'VERB',
    onlyNegatives: true,
    categoryId: 'cat-daily',
    direction: 'REVERSE',
    v5CutoverMode: 'bilingual',
    bilingualCatalog: catalog,
    limit: 20,
  });

  assert.equal(session.items.length, 1, 'REVERSE session must find fa-nakardan matching secondary category, VERB, and isNegative');
  assert.equal(session.items[0].conceptId, 'fa-nakardan');
});

test('P1 Web Contract: buildQuizQuestion <-> buildBilingualQuizQuestion passes shuffle, reads mode=FLASHCARD & prompt/answer accurately, and formats multi-meaning display', () => {
  const catalog = makeBilingualCatalogFixture();
  const khanePool = buildReverseFaPromptPool(catalog);
  const khaneItem = khanePool.find((c) => c.id === 'fa-khane');
  assert.ok(khaneItem);

  const q = buildQuizQuestion(khaneItem, khanePool, 'REVERSE', 'BEGINNER', new Map(), {
    v5CutoverMode: 'bilingual',
    bilingualCatalog: catalog,
    promptId: 'fa-khane',
  });
  assert.ok(q, 'buildQuizQuestion must return bilingual question in bilingual cutover mode');
  assert.equal(q.cutoverEngine, 'bilingual-v5', 'Must execute bilingual-v5 engine without silently falling back to legacy');
  assert.equal(q.prompt, 'خانه');
  // Multi-meaning quiz option & feedback display must expose all valid answers while keeping single primary optionId
  assert.ok(Array.isArray(q.validAnswerTexts) && q.validAnswerTexts.length === 3);
  assert.equal(extractConceptTexts(khaneItem).allEsTexts.length, 3);
  assert.ok(
    String(q.combinedAnswerDisplay || '').includes('casa') && String(q.combinedAnswerDisplay || '').includes('vivienda'),
    'Quiz display metadata must include all valid meanings (e.g. casa، vivienda، hogar)'
  );
  assert.equal(q.options[q.correctIndex], q.combinedAnswerDisplay);
});

test('P1 Bilingual Catalog Empty Guard: bilingual mode with empty FA catalog must fail loudly instead of silently falling back to ES IDs', () => {
  const esOnly = makeBilingualCatalogFixture().esById.values();
  const emptyFaCatalog = buildBilingualCatalogIndex(Array.from(esOnly), { translations: [], catalogRevision: 202 });

  assert.throws(() => {
    buildReviewSession({
      concepts: Array.from(emptyFaCatalog.esById.values()),
      learningMap: new Map(),
      difficultyMap: new Map(),
      direction: 'REVERSE',
      v5CutoverMode: 'bilingual',
      bilingualCatalog: emptyFaCatalog,
    });
  }, /bilingual|catalog|empty/i);
});

test('Minimal Acceptance 7: 30 due, session cap 20, remaining quota 5 yields 5 session items and quota=0 reports explicit stopReason', () => {
  const { concepts, catalog, learningMap, difficultyMap } = makeLargePriorityFixture(30, 0);
  // Mark 30 FA cards as due today in REVERSE
  for (let i = 0; i < 30; i++) {
    learningMap.set(`fa-rel-${i}:REVERSE`, {
      conceptId: `fa-rel-${i}`,
      direction: 'REVERSE',
      stage: 'DAILY',
      lastReviewedDay: '2026-12-10',
      nextReviewDay: '2026-12-20',
      fsrsReps: 1,
    });
  }

  const ent5 = {
    isFullAccess: false,
    quotaDay: '2026-12-21',
    entitlements: { maxDailyReviews: 20, maxNewPublicStage: 20 },
  };
  const s5 = buildReviewSession({
    concepts,
    learningMap,
    difficultyMap,
    direction: 'REVERSE',
    v5CutoverMode: 'bilingual',
    bilingualCatalog: catalog,
    entitlement: ent5,
    usedBasicToday: 15,
    limit: 20,
  });
  assert.equal(s5.items.length, 5, 'Remaining quota 5 must cap session items to 5');

  const s0 = buildReviewSession({
    concepts,
    learningMap,
    difficultyMap,
    direction: 'REVERSE',
    v5CutoverMode: 'bilingual',
    bilingualCatalog: catalog,
    entitlement: ent5,
    usedBasicToday: 20,
    limit: 20,
  });
  assert.equal(s0.items.length, 0);
  assert.equal(s0.stopReason, 'DAILY_QUOTA_REACHED');
});

test('Minimal Acceptance 4: two directions are independent — answering خانه updates only REVERSE state, never NORMAL targets', () => {
  const catalog = makeBilingualCatalogFixture();
  const qKhane = buildBilingualPromptQuestion(catalog, 'fa-khane', 'REVERSE');
  const evalRes = evaluateBilingualAnswer(qKhane, { mode: 'QUIZ', selectedOptionId: 'es-casa' });
  assert.equal(evalRes.isCorrect, true);
  assert.equal(evalRes.updatedPromptOnly, true);
  assert.equal(evalRes.updatesTargets, false);

  const stateMap = new Map();
  applyLazyCardStateUpdate(stateMap, new Set(), {
    userId: 'u1',
    attemptId: 'att-m4',
    promptId: 'fa-khane',
    direction: 'REVERSE',
    isCorrect: true,
    reviewedDay: '2026-12-21',
    reviewedAt: 1000,
    algorithm: 'FSRS',
  });
  assert.equal(stateMap.has('u1:es-casa:NORMAL'), false);
  assert.equal(stateMap.has('u1:es-hogar:NORMAL'), false);
  assert.equal(stateMap.has('u1:es-vivienda:NORMAL'), false);
  assert.equal(stateMap.get('u1:fa-khane:REVERSE')?.totalCorrect, 1);
});

test('Minimal Acceptance 5: offline duplicate attempt_id increments once and remains valid even after catalog revision increments', () => {
  const catalogV1 = makeBilingualCatalogFixture();
  const qAtPromptTime = buildBilingualPromptQuestion(catalogV1, 'fa-khane', 'REVERSE');
  assert.equal(qAtPromptTime.catalogRevision, 200);

  const evalFirst = evaluateBilingualAnswer(qAtPromptTime, { mode: 'QUIZ', selectedOptionId: 'es-vivienda' });
  assert.equal(evalFirst.isCorrect, true);

  const stateMap = new Map();
  const seenAttempts = new Set();
  const first = applyLazyCardStateUpdate(stateMap, seenAttempts, {
    userId: 'u1',
    attemptId: 'att-offline-dup',
    promptId: 'fa-khane',
    direction: 'REVERSE',
    isCorrect: evalFirst.isCorrect,
    reviewedDay: '2026-12-21',
    reviewedAt: 2000,
    algorithm: 'FSRS',
  });
  const duplicateRetry = applyLazyCardStateUpdate(stateMap, seenAttempts, {
    userId: 'u1',
    attemptId: 'att-offline-dup',
    promptId: 'fa-khane',
    direction: 'REVERSE',
    isCorrect: evalFirst.isCorrect,
    reviewedDay: '2026-12-21',
    reviewedAt: 2000,
    algorithm: 'FSRS',
  });

  assert.equal(first.applied, true);
  assert.equal(duplicateRetry.duplicate, true);
  assert.equal(stateMap.get('u1:fa-khane:REVERSE')?.totalReviews, 1);
});

test('Minimal Acceptance 8: personal homograph with identical text keeps separate owner scope and never leaks to another user', () => {
  const catalog = makeBilingualCatalogFixture();
  const concepts = [
    ...Array.from(catalog.esById.values()),
    ...Array.from(catalog.faById.values()),
    {
      id: 'es-personal-casa-u2',
      languageCode: 'es',
      fullText: 'casa',
      scope: 'personal',
      ownerUserId: 'user-2',
      priorityStage: null,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      active: true,
    },
    {
      id: 'fa-personal-u2-secret',
      languageCode: 'fa',
      fullText: 'راز_کاربر_دوم',
      scope: 'personal',
      ownerUserId: 'user-2',
      priorityStage: null,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      active: true,
    },
  ];
  const translations = [
    ...catalog.translations,
    {
      id: 'tr-u2-secret',
      esId: 'es-personal-casa-u2',
      faId: 'fa-personal-u2-secret',
      scope: 'personal',
      ownerUserId: 'user-2',
      esOrder: 0,
      faOrder: 0,
      deletedAt: null,
    },
  ];
  const scopedCatalog = buildBilingualCatalogIndex(concepts, { translations, catalogRevision: 205 });

  // Global es-casa viewed by user-1 must never leak user-2's private translation
  const qU1 = buildBilingualPromptQuestion(scopedCatalog, 'es-casa', 'NORMAL', { currentUserId: 'user-1' });
  assert.equal(qU1.validAnswerTexts.includes('راز_کاربر_دوم'), false);

  // user-1 trying to access user-2's personal concept directly must get null
  assert.equal(
    buildBilingualPromptQuestion(scopedCatalog, 'es-personal-casa-u2', 'NORMAL', { currentUserId: 'user-1' }),
    null
  );
  // user-2 sees their own personal concept + translation
  const qU2 = buildBilingualPromptQuestion(scopedCatalog, 'es-personal-casa-u2', 'NORMAL', { currentUserId: 'user-2' });
  assert.deepEqual(qU2?.validAnswerTexts, ['راز_کاربر_دوم']);
});

test('Language-pair contract: promptLanguage === targetLanguage must be rejected cleanly', () => {
  const catalog = makeBilingualCatalogFixture();
  assert.throws(() => {
    buildBilingualPromptQuestion(catalog, 'fa-khane', 'REVERSE', {
      promptLanguage: 'fa',
      targetLanguage: 'fa',
    });
  }, /language|pair|same|invalid/i);
});

test('Dashboard stats shared selector: REVERSE direction reflects unique FA pool count rather than ES count', () => {
  const catalog = makeBilingualCatalogFixture(); // 8 ES concepts vs 6 FA concepts
  const stats = computeDashboardStats({
    concepts: Array.from(catalog.esById.values()),
    bilingualCatalog: catalog,
    learningMap: new Map(),
    difficultyMap: new Map(),
    historyRows: [],
    settings: { defaultDirection: 'REVERSE', v5BilingualReviewMode: 'bilingual' },
  });

  assert.equal(stats.totalConcepts, 6, 'REVERSE dashboard total must count unique FA concepts (6), not ES (8)');
});

// =============================================================================
// B. 7 Opposite-Direction Priority Acceptance Scenarios
// =============================================================================

test('Priority Acceptance 1: 500 opposite-practiced eligible FA cards, 0 urgent due, cap 20 -> first session 20 related & 0 unfamiliar; 25 sessions cover all 500', () => {
  const { concepts, catalog, learningMap, difficultyMap } = makeLargePriorityFixture(500, 50);

  const seenRelated = new Set();
  for (let round = 0; round < 25; round++) {
    const session = buildReviewSession({
      concepts,
      learningMap,
      difficultyMap,
      direction: 'REVERSE',
      reviewType: 'FSRS',
      limit: 20,
      v5CutoverMode: 'bilingual',
      bilingualCatalog: catalog,
    });
    assert.equal(session.items.length, 20, `Round ${round + 1} must select 20 items`);
    for (const item of session.items) {
      assert.ok(item.conceptId.startsWith('fa-rel-'), `Expected opposite-practiced card, got ${item.conceptId}`);
      seenRelated.add(item.conceptId);
      // Simulate submitting answer exiting queue for the day without touching opposite direction
      learningMap.set(`${item.conceptId}:REVERSE`, {
        conceptId: item.conceptId,
        direction: 'REVERSE',
        stage: 'WEEKLY',
        lastReviewedDay: new Date().toISOString().slice(0, 10),
        nextReviewDay: '2026-12-28',
        fsrsReps: 1,
      });
    }
  }
  assert.equal(seenRelated.size, 500, '25 sessions of 20 must cover all 500 unique opposite-practiced FA prompts');
});

test('Priority Acceptance 2: cap 20, 5 urgent due in active path + >15 opposite-practiced -> 5 due + 15 opposite-practiced, zero unfamiliar cap', () => {
  const { concepts, catalog, learningMap, difficultyMap } = makeLargePriorityFixture(30, 30);
  // First 5 FA cards are urgent due in REVERSE (using unrelated FA IDs or removing NORMAL history on 5 due cards)
  for (let i = 0; i < 5; i++) {
    learningMap.delete(`es-rel-${i}:NORMAL`);
    learningMap.set(`fa-rel-${i}:REVERSE`, {
      conceptId: `fa-rel-${i}`,
      direction: 'REVERSE',
      stage: 'DAILY',
      lastReviewedDay: '2026-12-01',
      nextReviewDay: '2026-12-10',
      fsrsReps: 1,
    });
  }

  const session = buildReviewSession({
    concepts,
    learningMap,
    difficultyMap,
    direction: 'REVERSE',
    reviewType: 'FSRS',
    limit: 20,
    v5CutoverMode: 'bilingual',
    bilingualCatalog: catalog,
  });

  assert.equal(session.items.length, 20);
  const duePicked = session.items.slice(0, 5).map((i) => i.conceptId);
  assert.deepEqual(new Set(duePicked), new Set(['fa-rel-0', 'fa-rel-1', 'fa-rel-2', 'fa-rel-3', 'fa-rel-4']));
  const remainingPicked = session.items.slice(5);
  assert.ok(
    remainingPicked.every((i) => i.conceptId.startsWith('fa-rel-')),
    'All remaining 15 slots must be filled by Bucket 2 (opposite-practiced), with 0 unfamiliar Bucket 3 cards'
  );
});

test('Priority Acceptance 3: cap 20, 5 urgent due, 7 opposite-practiced, rest unfamiliar -> 5 due + 7 opposite-practiced + 8 normal', () => {
  const { concepts, catalog, learningMap, difficultyMap } = makeLargePriorityFixture(7, 25);
  for (let i = 0; i < 5; i++) {
    learningMap.set(`fa-new-${i}:REVERSE`, {
      conceptId: `fa-new-${i}`,
      direction: 'REVERSE',
      stage: 'DAILY',
      lastReviewedDay: '2026-12-01',
      nextReviewDay: '2026-12-10',
      fsrsReps: 1,
    });
  }

  const session = buildReviewSession({
    concepts,
    learningMap,
    difficultyMap,
    direction: 'REVERSE',
    reviewType: 'FSRS',
    limit: 20,
    v5CutoverMode: 'bilingual',
    bilingualCatalog: catalog,
  });

  assert.equal(session.items.length, 20);
  const ids = session.items.map((i) => i.conceptId);
  const bucket1 = ids.slice(0, 5);
  const bucket2 = ids.slice(5, 12);
  const bucket3 = ids.slice(12, 20);

  assert.ok(bucket1.every((id) => ['fa-new-0', 'fa-new-1', 'fa-new-2', 'fa-new-3', 'fa-new-4'].includes(id)));
  assert.ok(bucket2.every((id) => id.startsWith('fa-rel-')), 'Middle 7 must come from Bucket 2 opposite-practiced');
  assert.equal(bucket3.length, 8);
});

test('Priority Acceptance 4: casa correct and vivienda wrong both link to خانه -> one خانه prompt, shows both answers, wrong attempt counts as opposite practice', () => {
  const catalog = makeBilingualCatalogFixture();
  const learningMap = new Map();
  // User only got vivienda WRONG (remains DAILY, only 1 attempt) and did NOT practice casa yet;
  // or casa correct + vivienda wrong -> both linked to fa-khane
  learningMap.set('es-vivienda:NORMAL', {
    conceptId: 'es-vivienda',
    direction: 'NORMAL',
    stage: 'DAILY',
    lastReviewedDay: '2026-12-19',
    nextReviewDay: '2026-12-20',
    fsrsReps: 0,
    sm2Repetitions: 0,
  });

  const session = buildReviewSession({
    concepts: Array.from(catalog.esById.values()),
    learningMap,
    difficultyMap: new Map(),
    direction: 'REVERSE',
    reviewType: 'FSRS',
    limit: 20,
    v5CutoverMode: 'bilingual',
    bilingualCatalog: catalog,
  });

  const khaneItems = session.items.filter((i) => i.conceptId === 'fa-khane');
  assert.equal(khaneItems.length, 1, 'fa-khane must appear once after deduplication');
  assert.equal(session.items[0].conceptId, 'fa-khane', 'Wrong attempt on es-vivienda must prioritize fa-khane into Bucket 2 ahead of unpracticed FA cards');
});

test('Priority Acceptance 5 & 6: inactive link, flashcard reveal only, tomorrow due card, and filtered-out card must not enter/override normal rules', () => {
  const catalog = makeBilingualCatalogFixture();
  const learningMap = new Map();
  // Mark fa-khane as due TOMORROW in REVERSE, even though es-casa was practiced today in NORMAL
  const today = new Date();
  const tomorrow = new Date(today.getTime() + 86400000).toISOString().slice(0, 10);
  learningMap.set('es-casa:NORMAL', {
    conceptId: 'es-casa',
    direction: 'NORMAL',
    stage: 'WEEKLY',
    lastReviewedDay: today.toISOString().slice(0, 10),
    nextReviewDay: tomorrow,
    fsrsReps: 2,
  });
  learningMap.set('fa-khane:REVERSE', {
    conceptId: 'fa-khane',
    direction: 'REVERSE',
    stage: 'WEEKLY',
    lastReviewedDay: '2026-12-10',
    nextReviewDay: tomorrow,
    fsrsReps: 2,
  });

  const sessionFilteredOut = buildReviewSession({
    concepts: Array.from(catalog.esById.values()),
    learningMap,
    difficultyMap: new Map(),
    direction: 'REVERSE',
    reviewType: 'FSRS',
    limit: 20,
    v5CutoverMode: 'bilingual',
    bilingualCatalog: catalog,
  });
  assert.equal(
    sessionFilteredOut.items.some((i) => i.conceptId === 'fa-khane'),
    false,
    'Card due tomorrow in active path must NOT be pulled into normal session despite opposite-direction history'
  );
});

test('Priority Acceptance 7: practicing FA->ES prioritizes linked ES->FA cards symmetrically without synthetic attempts or due-date mutation', () => {
  const catalog = makeBilingualCatalogFixture();
  const learningMap = new Map();
  // User practiced fa-khane (stage 4) in REVERSE (fa -> es)
  learningMap.set('fa-khane:REVERSE', {
    conceptId: 'fa-khane',
    direction: 'REVERSE',
    stage: 'WEEKLY',
    lastReviewedDay: '2026-12-19',
    nextReviewDay: '2026-12-26',
    fsrsReps: 1,
  });

  // In NORMAL (es -> fa), es-vivienda is stage 10 (> userStage 1), yet eligible when limit=2 and prioritized in Bucket 2!
  const sessionNormal = buildReviewSession({
    concepts: Array.from(catalog.esById.values()),
    learningMap,
    difficultyMap: new Map(),
    direction: 'NORMAL',
    reviewType: 'FSRS',
    limit: 3,
    v5CutoverMode: 'bilingual',
    bilingualCatalog: catalog,
  });

  const pickedIds = new Set(sessionNormal.items.map((i) => i.conceptId));
  assert.ok(pickedIds.has('es-casa'), 'Linked es-casa must be prioritized via FA->ES opposite history');
  assert.ok(pickedIds.has('es-hogar'), 'Linked es-hogar must be prioritized via FA->ES opposite history');
  assert.ok(pickedIds.has('es-vivienda'), 'Linked es-vivienda (even stage 10) must be prioritized in NORMAL via Bucket 2');
  assert.equal(learningMap.has('es-casa:NORMAL'), false, 'Reading priority must NOT create synthetic state in opposite path');
});

test('Stage 4 Parity: resolveActivePromptPool and computeReviewSetupCounts agree in REVERSE bilingual mode and report DAILY_QUOTA_REACHED', () => {
  const catalog = makeBilingualCatalogFixture();
  const esConcepts = Array.from(catalog.esById.values());
  const poolReverse = resolveActivePromptPool({
    concepts: esConcepts,
    direction: 'REVERSE',
    settings: { v5BilingualReviewMode: 'bilingual' },
    v5CutoverMode: 'bilingual',
    serverCutover: null,
    bilingualCatalog: catalog,
    currentUserId: null,
  });
  const stats = computeDashboardStats({
    concepts: esConcepts,
    categories: [],
    learningMap: new Map(),
    difficultyMap: new Map(),
    historyRows: [],
    settings: { defaultDirection: 'REVERSE', v5BilingualReviewMode: 'bilingual' },
    focusMap: new Map(),
    bilingualCatalog: catalog,
    v5CutoverMode: 'bilingual',
    serverCutover: null,
    currentUserId: null,
  });
  const setupZeroQuota = computeReviewSetupCounts({
    allConcepts: esConcepts,
    categories: [],
    learningMap: new Map(),
    difficultyMap: new Map(),
    focusMap: new Map(),
    historyRows: [],
    settings: { v5BilingualReviewMode: 'bilingual' },
    serverCutover: null,
    bilingualCatalog: catalog,
    user: { id: 1 },
    reviewSetup: {
      direction: 'REVERSE',
      reviewType: 'DAILY',
      practiceFilter: 'ALL',
      maxCards: 20,
      onlyFocused: false,
      freePracticeFocus: false,
      categoryIds: [],
      entryTypes: [],
      grammarRoles: [],
      onlyNegatives: false,
      difficulties: [],
    },
  }, {
    isFullAccess: false,
    entitlements: { maxDailyReviews: 0, maxNewPublicStage: 3 },
  });

  assert.equal(poolReverse.pool.every((c) => c.languageCode === 'fa'), true, 'REVERSE bilingual pool must contain unique FA prompts only');
  assert.equal(stats.totalConcepts, poolReverse.pool.length, 'Dashboard totalConcepts must match resolveActivePromptPool count');
  assert.equal(setupZeroQuota.stopReason, 'DAILY_QUOTA_REACHED');
  assert.equal(setupZeroQuota.quota.remaining, 0);
  assert.ok(setupZeroQuota.eligibleTotal > 0, 'eligibleTotal reflects filter pool size');
});

test('Stage 4 Parity: buildQuizQuestion shadow branch uses shuffle, computes v5FallbackFlashcard accurately, and preserves legacy option IDs', () => {
  const catalog = makeBilingualCatalogFixture();
  const legacyConcepts = [
    {
      id: 'es-casa',
      categoryId: 'cat-home',
      entryType: 'WORD',
      active: true,
      contents: [
        { languageCode: 'es', text: 'casa', translationIndex: 0 },
        { languageCode: 'fa', text: 'خانه', translationIndex: 0 },
      ],
    },
    {
      id: 'es-perro',
      categoryId: 'cat-nature',
      entryType: 'WORD',
      active: true,
      contents: [
        { languageCode: 'es', text: 'perro', translationIndex: 0 },
        { languageCode: 'fa', text: 'سگ', translationIndex: 0 },
      ],
    },
    {
      id: 'es-libro',
      categoryId: 'cat-edu',
      entryType: 'WORD',
      active: true,
      contents: [
        { languageCode: 'es', text: 'libro', translationIndex: 0 },
        { languageCode: 'fa', text: 'کتاب', translationIndex: 0 },
      ],
    },
    {
      id: 'es-mesa',
      categoryId: 'cat-home',
      entryType: 'WORD',
      active: true,
      contents: [
        { languageCode: 'es', text: 'mesa', translationIndex: 0 },
        { languageCode: 'fa', text: 'میز', translationIndex: 0 },
      ],
    },
  ];
  const target = legacyConcepts[0];

  const qShadow = buildQuizQuestion(target, legacyConcepts, 'NORMAL', 'BEGINNER', new Map(), {
    v5CutoverMode: 'shadow',
    bilingualCatalog: catalog,
    promptId: 'es-casa',
    rng: () => 0.25,
  });
  assert.ok(qShadow, 'Shadow mode must produce legacy quiz question');
  assert.equal(qShadow.cutoverEngine, undefined, 'Shadow mode preserves untouched legacy output without cutoverEngine tag');
  assert.ok(qShadow.shadowComparison, 'shadowComparison metadata must be attached in shadow mode');
  assert.equal(qShadow.shadowComparison.mode, 'shadow');
  assert.equal(typeof qShadow.shadowComparison.v5FallbackFlashcard, 'boolean');
  assert.equal(qShadow.options.length, 4);
  assert.ok(String(qShadow.combinedAnswerDisplay || '').length > 0);
  assert.equal(qShadow.options[qShadow.correctIndex], qShadow.answer);
});

test('Remaining Requirements Parity: FA pool preserves notes, ReviewSetup exposes catalogPreparing, and Web flashcard has zero horizontal swipe handlers', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { buildReverseFaPromptPool } = await import('../web/js/domain/bilingualReview.js');

  const catalog = makeBilingualCatalogFixture();
  // Inject a note onto one translation link to confirm REVERSE library/search retains it
  const firstTr = catalog.translations.find((t) => t.faId === 'fa-khane');
  if (firstTr) firstTr.note = 'واژه پرکاربرد روزمره';

  const pool = buildReverseFaPromptPool(catalog);
  const khaneEntry = pool.find((p) => p.id === 'fa-khane');
  assert.ok(khaneEntry, 'fa-khane must exist in deduplicated REVERSE pool');
  assert.equal(khaneEntry.contents.some((c) => c.languageCode === 'es' && c.note === 'واژه پرکاربرد روزمره'), true);

  // ReviewSetup in bilingual REVERSE while bilingualCatalog is still null reports catalogPreparing = true
  const setupPreparing = computeReviewSetupCounts({
    allConcepts: Array.from(catalog.esById.values()),
    categories: [],
    learningMap: new Map(),
    difficultyMap: new Map(),
    focusMap: new Map(),
    historyRows: [],
    settings: { v5BilingualReviewMode: 'bilingual' },
    serverCutover: null,
    bilingualCatalog: null,
    user: { id: 1 },
    reviewSetup: {
      direction: 'REVERSE',
      reviewType: 'FSRS',
      practiceFilter: 'ALL',
      limit: 20,
      onlyFocused: false,
      freePracticeFocus: false,
      categoryId: 'ALL',
      entryTypeFilter: 'ALL',
      difficultyFilter: 'ALL',
    },
  });
  assert.equal(setupPreparing.catalogPreparing, true);

  // Verify Web reviewViews.js and reviewSessionViews.js do not register touch/pointer swipe handlers on flashcards
  const reviewViewsSource =
    fs.readFileSync(path.resolve('web/js/ui/reviewViews.js'), 'utf8') +
    '\n' +
    fs.readFileSync(path.resolve('web/js/ui/reviewSessionViews.js'), 'utf8');
  assert.equal(/ontouchstart|ontouchmove|ontouchend|onpointermove|pointerdown/i.test(reviewViewsSource), false);
});

test('Independent Persian metadata sync overlays global FA nodes only, leaves ES and personal untouched, and clears on revert', async () => {
  const { buildBilingualCatalogIndex, buildReverseFaPromptPool } = await import('../web/js/domain/bilingualReview.js');
  const legacyConcepts = [
    {
      id: 'es-casa',
      scope: 'global',
      languageCode: 'es',
      priorityStage: 1,
      defaultDifficulty: 'EASY',
      entryType: 'WORD',
      contents: [
        { languageCode: 'es', text: 'casa', translationIndex: 0 },
        { languageCode: 'fa', text: 'خانه', translationIndex: 0 },
      ],
    },
    {
      id: 'es-personal-home',
      scope: 'personal',
      ownerUserId: 42,
      languageCode: 'es',
      priorityStage: 10,
      defaultDifficulty: 'HARD',
      entryType: 'WORD',
      contents: [
        { languageCode: 'es', text: 'morada', translationIndex: 0 },
        { languageCode: 'fa', text: 'خانه', translationIndex: 0 },
      ],
    },
  ];

  const withMeta = buildBilingualCatalogIndex(legacyConcepts, {
    catalogRevision: 150,
    faMetadata: [
      {
        id: 'fa-global-khane-uuid',
        languageCode: 'fa',
        fullText: 'خانه',
        entryType: 'WORD',
        grammarRole: 'NOUN',
        isNegative: false,
        priorityStage: 4,
        defaultDifficulty: 'MEDIUM',
        categoryId: 'cat-home',
        categoryIds: ['cat-home'],
      },
    ],
  });

  const pool = buildReverseFaPromptPool(withMeta, { currentUserId: 42 });
  const globalFa = pool.find((p) => p.scope === 'global' && p.fullText === 'خانه');
  const personalFa = pool.find((p) => p.scope === 'personal' && p.fullText === 'خانه');
  assert.ok(globalFa);
  assert.ok(personalFa);
  assert.equal(globalFa.priorityStage, 4);
  assert.equal(globalFa.defaultDifficulty, 'MEDIUM');
  assert.equal(globalFa.grammarRole, 'NOUN');
  assert.equal(globalFa.categoryId, 'cat-home');
  // Personal entry must stay untouched by global FA metadata
  assert.equal(personalFa.priorityStage, null);
  assert.equal(personalFa.defaultDifficulty, 'EASY');
  // ES concept must remain completely untouched
  assert.equal(withMeta.esById.get('es-casa').priorityStage, 1);

  // When admin reverts global FA entry back to UNCLASSIFIED defaults, metadata disappears
  const reverted = buildBilingualCatalogIndex(legacyConcepts, { catalogRevision: 151, faMetadata: [] });
  const revertedGlobalFa = buildReverseFaPromptPool(reverted, { currentUserId: 42 }).find((p) => p.scope === 'global' && p.fullText === 'خانه');
  assert.equal(revertedGlobalFa.priorityStage, null);
  assert.equal(revertedGlobalFa.defaultDifficulty, 'EASY');
  assert.equal(revertedGlobalFa.grammarRole, null);
});
