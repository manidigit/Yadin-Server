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
import { YadinSyncManager } from '../web/js/core/sync.js';
import {
  DEFAULT_SETTINGS,
  mergeSettings,
  resolveReviewCutoverMode,
  resolveEffectiveV5CutoverMode,
  buildReviewSession,
  buildQuizQuestion,
  recordReviewAnswer,
} from '../web/js/core/reviewEngine.js';

function makeEsConcept(id, esText, faItems, { scope = 'global', ownerUserId = null, priorityStage = 1, categoryId = 'cat-home', entryType = 'WORD' } = {}) {
  return {
    id,
    scope,
    ownerUserId,
    priorityStage,
    categoryId,
    entryType,
    active: true,
    contents: [
      { languageCode: 'es', text: esText, translationIndex: 0 },
      ...faItems.map((fa, idx) => (typeof fa === 'string'
        ? { languageCode: 'fa', text: fa, translationIndex: idx }
        : { languageCode: 'fa', text: fa.text, note: fa.note || null, translationIndex: idx })),
    ],
  };
}

test('Section 3 sample: reverse prompt خانه reaches all 3 ES answers and منزل reaches casa & hogar', () => {
  const catalog = buildBilingualCatalogIndex([
    makeEsConcept('es-casa', 'casa', ['خانه', 'منزل']),
    makeEsConcept('es-hogar', 'hogar', ['خانه', 'منزل', 'کانون خانواده']),
    makeEsConcept('es-vivienda', 'vivienda', ['خانه', 'مسکن']),
  ], { catalogRevision: 144 });

  assert.equal(catalog.esById.size, 3);
  assert.equal(catalog.faById.size, 4);
  assert.equal(catalog.translations.length, 7);

  const qKhane = buildBilingualPromptQuestion(catalog, 'fa:0:خانه', 'REVERSE');
  assert.ok(qKhane);
  assert.deepEqual(new Set(qKhane.validAnswerTexts), new Set(['casa', 'hogar', 'vivienda']));
  assert.equal(qKhane.catalogRevision, 144);

  const qManzel = buildBilingualPromptQuestion(catalog, 'fa:0:منزل', 'REVERSE');
  assert.ok(qManzel);
  assert.deepEqual(new Set(qManzel.validAnswerTexts), new Set(['casa', 'hogar']));
});

test('Option A evaluation + lazy user_card_state updates prompt only and deduplicates attempts', () => {
  const catalog = buildBilingualCatalogIndex([
    makeEsConcept('es-casa', 'casa', ['خانه']),
    makeEsConcept('es-hogar', 'hogar', ['خانه']),
    makeEsConcept('es-vivienda', 'vivienda', ['خانه']),
  ]);
  const qKhane = buildBilingualPromptQuestion(catalog, 'fa:0:خانه', 'REVERSE');
  const evalCasa = evaluateBilingualAnswer(qKhane, { mode: 'QUIZ', selectedOptionText: 'casa' });
  const evalHogar = evaluateBilingualAnswer(qKhane, { mode: 'QUIZ', selectedOptionText: 'hogar' });

  assert.equal(evalCasa.isCorrect, true);
  assert.equal(evalHogar.isCorrect, true);
  assert.equal(evalCasa.updatedPromptOnly, true);
  assert.equal(evalCasa.updatesTargets, false);

  const stateMap = new Map();
  const seenAttempts = new Set();
  const r1 = applyLazyCardStateUpdate(stateMap, seenAttempts, {
    userId: 'u1',
    attemptId: 'att-1',
    promptId: qKhane.promptId,
    direction: 'REVERSE',
    isCorrect: true,
    reviewedDay: '2026-12-20',
    reviewedAt: 1000,
    deviceId: 'web-a',
    algorithm: 'FSRS',
  });
  assert.equal(r1.applied, true);
  assert.equal(stateMap.size, 1); // Only prompt created; es-casa/es-hogar/es-vivienda have NO state rows!
  assert.equal(stateMap.has('u1:es-casa:NORMAL'), false);
  assert.equal(r1.state.totalReviews, 1);
  assert.equal(r1.state.totalCorrect, 1);

  // Duplicate retry must not double-count
  const dup = applyLazyCardStateUpdate(stateMap, seenAttempts, {
    userId: 'u1',
    attemptId: 'att-1',
    promptId: qKhane.promptId,
    direction: 'REVERSE',
    isCorrect: true,
    reviewedDay: '2026-12-20',
    reviewedAt: 1000,
    deviceId: 'web-a',
    algorithm: 'FSRS',
  });
  assert.equal(dup.duplicate, true);
  assert.equal(stateMap.get('u1:fa:0:خانه:REVERSE').totalReviews, 1);

  // Older out-of-order attempt increments counter but does NOT overwrite newer schedule
  const newerDay = r1.state.nextReviewDay;
  applyLazyCardStateUpdate(stateMap, seenAttempts, {
    userId: 'u1',
    attemptId: 'att-older',
    promptId: qKhane.promptId,
    direction: 'REVERSE',
    isCorrect: false,
    reviewedDay: '2026-12-19',
    reviewedAt: 500,
    deviceId: 'web-b',
    algorithm: 'FSRS',
  });
  const afterOlder = stateMap.get('u1:fa:0:خانه:REVERSE');
  assert.equal(afterOlder.totalReviews, 2);
  assert.equal(afterOlder.lapses, 1);
  assert.equal(afterOlder.nextReviewDay, newerDay);
});

test('Cross-stage distractor blocking & flashcard fallback when < 3 distractors remain', () => {
  const faKhane = {
    id: 'fa:0:خانه',
    languageCode: 'fa',
    fullText: 'خانه',
    scope: 'global',
    active: true,
    priorityStage: 1,
    contents: [{ languageCode: 'fa', text: 'خانه' }],
  };
  const catalog = buildBilingualCatalogIndex([
    makeEsConcept('es-casa', 'casa', ['خانه'], { priorityStage: 1 }),
    makeEsConcept('es-mansion', 'mansión', ['خانه'], { priorityStage: 10 }),
    makeEsConcept('es-libro', 'libro', ['کتاب'], { priorityStage: 1 }),
    makeEsConcept('es-mesa', 'mesa', ['میز'], { priorityStage: 1 }),
    makeEsConcept('es-silla', 'silla', ['صندلی'], { priorityStage: 1 }),
    faKhane,
  ]);

  const quiz = buildBilingualQuizQuestion(catalog, 'fa:0:خانه', 'REVERSE', { stageFilter: 1 });
  assert.equal(quiz.mode, 'QUIZ');
  assert.equal(quiz.question.eligibleForPrompt, true);
  assert.equal(quiz.quizQuestion.options.includes('mansión'), false);
  assert.equal(quiz.quizQuestion.options[quiz.quizQuestion.correctIndex], 'casa، mansión');
  assert.equal(quiz.quizQuestion.options.length, 4);
  assert.equal(
    evaluateBilingualAnswer(quiz.question, { mode: 'QUIZ', selectedOptionText: quiz.quizQuestion.options[quiz.quizQuestion.correctIndex] }).isCorrect,
    true
  );

  // Only 2 valid distractors -> must fall back cleanly to FLASHCARD
  const tinyCatalog = buildBilingualCatalogIndex([
    makeEsConcept('es-casa', 'casa', ['خانه'], { priorityStage: 1 }),
    makeEsConcept('es-mansion', 'mansión', ['خانه'], { priorityStage: 10 }),
    makeEsConcept('es-libro', 'libro', ['کتاب'], { priorityStage: 1 }),
    makeEsConcept('es-mesa', 'mesa', ['میز'], { priorityStage: 1 }),
    faKhane,
  ]);
  const fallback = buildBilingualQuizQuestion(tinyCatalog, 'fa:0:خانه', 'REVERSE', { stageFilter: 1 });
  assert.equal(fallback.mode, 'FLASHCARD');
  assert.equal(fallback.fallbackReason, 'INSUFFICIENT_DISTRACTORS');
  assert.equal(fallback.quizQuestion, null);
});

test('Personal homograph links never leak across users', () => {
  const catalog = buildBilingualCatalogIndex([
    makeEsConcept('es-global', 'casa', ['خانه'], { scope: 'global' }),
    makeEsConcept('es-u1', 'choza', ['خانه'], { scope: 'personal', ownerUserId: 'user-1' }),
    makeEsConcept('es-u2', 'cabaña', ['خانه'], { scope: 'personal', ownerUserId: 'user-2' }),
  ]);

  const qGlobalU2 = buildBilingualPromptQuestion(catalog, 'fa:0:خانه', 'REVERSE', { currentUserId: 'user-2' });
  assert.deepEqual(qGlobalU2.validAnswerTexts, ['casa']);

  const qPersonalU1 = buildBilingualPromptQuestion(catalog, 'fa:user-1:خانه', 'REVERSE', { currentUserId: 'user-1' });
  assert.deepEqual(qPersonalU1.validAnswerTexts, ['choza']);

  // User 2 must NOT see User 1's personal prompt
  assert.equal(buildBilingualPromptQuestion(catalog, 'fa:user-1:خانه', 'REVERSE', { currentUserId: 'user-2' }), null);
});

test('Legacy reviewEngine.buildQuizQuestion blocks secondary answerList & extraValidAnswers', () => {
  const target = makeEsConcept('es-1', 'casa', ['خانه', 'منزل']);
  const pool = [
    target,
    makeEsConcept('es-2', 'morada', ['منزل']),
    makeEsConcept('es-3', 'hogar', ['آشیانه']),
    makeEsConcept('es-4', 'libro', ['کتاب']),
    makeEsConcept('es-5', 'mesa', ['میز']),
    makeEsConcept('es-6', 'silla', ['صندلی']),
  ];
  const quiz = buildQuizQuestion(target, pool, 'NORMAL', 'BEGINNER', null, { extraValidAnswers: ['آشیانه'] });
  assert.ok(quiz);
  assert.equal(quiz.options.includes('منزل'), false);
  assert.equal(quiz.options.includes('آشیانه'), false);
  assert.equal(quiz.options[quiz.correctIndex], 'خانه، منزل');
});

test('Step 5 cutover settings default safely and clamp monitoring window', () => {
  const defaults = mergeSettings([]);
  assert.equal(defaults.v5BilingualReviewMode, 'bilingual');
  assert.equal(defaults.v5LazyCardStateReads, true);
  assert.equal(defaults.v5LegacyDualWrite, false);
  assert.equal(defaults.v5NToOneRule, 'conservative');
  assert.equal(defaults.v5MonitoringWindowDays, 30);
  assert.equal(resolveReviewCutoverMode({ v5BilingualReviewMode: 'invalid' }), 'bilingual');
  assert.equal(resolveReviewCutoverMode({ v5BilingualReviewMode: 'LEGACY' }), 'legacy');
  assert.equal(resolveReviewCutoverMode({ v5BilingualReviewMode: 'SHADOW' }), 'shadow');

  const updated = mergeSettings([
    { key: 'v5BilingualReviewMode', value: 'shadow' },
    { key: 'v5LazyCardStateReads', value: 'false' },
    { key: 'v5LegacyDualWrite', value: 'true' },
    { key: 'v5MonitoringWindowDays', value: '5' },
  ]);
  assert.equal(updated.v5BilingualReviewMode, 'shadow');
  assert.equal(updated.v5LazyCardStateReads, false);
  assert.equal(updated.v5LegacyDualWrite, true);
  assert.equal(updated.v5MonitoringWindowDays, 14);
  assert.equal(DEFAULT_SETTINGS.v5BilingualReviewMode, 'bilingual');
});

test('Step 5 buildQuizQuestion routes legacy, shadow, and bilingual modes reversibly', () => {
  const concepts = [
    makeEsConcept('es-casa', 'casa', ['خانه'], { priorityStage: 1 }),
    makeEsConcept('es-hogar', 'hogar', ['خانه'], { priorityStage: 2 }),
    makeEsConcept('es-libro', 'libro', ['کتاب'], { priorityStage: 1 }),
    makeEsConcept('es-mesa', 'mesa', ['میز'], { priorityStage: 1 }),
    makeEsConcept('es-silla', 'silla', ['صندلی'], { priorityStage: 1 }),
    makeEsConcept('es-agua', 'agua', ['آب'], { priorityStage: 1 }),
  ];
  const catalog = buildBilingualCatalogIndex(concepts);

  // Legacy mode ignores catalog completely (instant rollback)
  const legacyQ = buildQuizQuestion(concepts[0], concepts, 'REVERSE', 'BEGINNER', null, {
    v5CutoverMode: 'legacy',
    bilingualCatalog: catalog,
    promptId: 'fa:0:خانه',
  });
  assert.ok(legacyQ);
  assert.equal(legacyQ.cutoverEngine, undefined);
  assert.equal(legacyQ.shadowComparison, undefined);

  // Shadow mode returns legacy output untouched + comparison metadata
  const shadowQ = buildQuizQuestion(concepts[0], concepts, 'REVERSE', 'BEGINNER', null, {
    v5CutoverMode: 'shadow',
    bilingualCatalog: catalog,
    promptId: 'fa:0:خانه',
  });
  assert.ok(shadowQ);
  assert.equal(shadowQ.cutoverEngine, undefined);
  assert.equal(shadowQ.shadowComparison.mode, 'shadow');
  assert.equal(shadowQ.shadowComparison.v5Available, true);
  assert.equal(shadowQ.shadowComparison.v5ValidAnswerCount, 2);

  // Bilingual mode blocks cross-stage equivalent `hogar` from distractors
  const v5Q = buildQuizQuestion(concepts[0], concepts, 'REVERSE', 'BEGINNER', null, {
    v5CutoverMode: 'bilingual',
    bilingualCatalog: catalog,
    promptId: 'fa:0:خانه',
    stageFilter: 1,
  });
  assert.ok(v5Q);
  assert.equal(v5Q.cutoverEngine, 'bilingual-v5');
  assert.equal(v5Q.options.includes('hogar'), false);
  assert.equal(v5Q.options[v5Q.correctIndex], 'casa، hogar');
  assert.equal(v5Q.spanishText, 'casa, hogar');
});

test('Step 5 recordReviewAnswer preserves legacy dual-write and emits lazy userCardState when active', async () => {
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
    id: 'sess-1',
    startedAt: 1000,
    endedAt: null,
    reviewType: 'DAILY',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    quizLevel: null,
    status: 'ACTIVE',
    currentPosition: 0,
    totalItems: 2,
    version: 0,
  };
  const sessionItem = { id: 'item-1', position: 0, state: 'PENDING', version: 0 };
  const concept = makeEsConcept('es-casa', 'casa', ['خانه']);

  const res = await recordReviewAnswer({
    db: fakeDb,
    userId: 'u-1',
    session,
    sessionItem,
    concept,
    rating: 'GOOD',
    existingLearning: null,
    existingDifficulty: null,
    settings: { v5BilingualReviewMode: 'bilingual', v5LegacyDualWrite: false, reviewAlgorithm: 'YADIN' },
  });

  assert.ok(res.userCardState);
  assert.equal(res.userCardState.conceptId, 'es-casa');
  assert.equal(res.userCardState.promptLanguage, 'es');
  assert.equal(res.userCardState.targetLanguage, 'fa');
  assert.equal(puts.some((p) => p.store === 'userCardStates'), true);
  assert.equal(puts.some((p) => p.store === 'learningStates'), false);
  assert.equal(puts.some((p) => p.store === 'difficultyStates'), false);
  assert.equal(ops.some((o) => o.op.entityType === 'user_card_state'), true);
  assert.equal(ops.some((o) => o.op.entityType === 'learning_state'), false);
  assert.equal(ops.some((o) => o.op.entityType === 'difficulty_state'), false);
});

test('Step 5 buildReviewSession resolves REVERSE promptId via bilingualCatalog and blocks equivalents', () => {
  const concepts = [
    makeEsConcept('es-casa', 'casa', ['خانه'], { priorityStage: 1 }),
    makeEsConcept('es-hogar', 'hogar', ['خانه'], { priorityStage: 2 }),
    makeEsConcept('es-libro', 'libro', ['کتاب'], { priorityStage: 1 }),
    makeEsConcept('es-mesa', 'mesa', ['میز'], { priorityStage: 1 }),
    makeEsConcept('es-silla', 'silla', ['صندلی'], { priorityStage: 1 }),
    makeEsConcept('es-agua', 'agua', ['آب'], { priorityStage: 1 }),
  ];
  const catalog = buildBilingualCatalogIndex(concepts);

  const session = buildReviewSession({
    concepts,
    learningMap: new Map(),
    difficultyMap: new Map(),
    reviewType: 'RANDOM',
    mode: 'QUIZ',
    direction: 'REVERSE',
    quizLevel: 'BEGINNER',
    limit: 5,
    achievements: [],
    v5CutoverMode: 'bilingual',
    bilingualCatalog: catalog,
  });

  assert.equal(session.mode, 'QUIZ');
  assert.equal(session.deduplicatedReverseQueue, true);
  assert.equal(session.promptLanguage, 'fa');
  const casaItem = session.items.find((it) => it.quizQuestion?.prompt === 'خانه');
  assert.ok(casaItem);
  assert.equal(casaItem.quizQuestion.cutoverEngine, 'bilingual-v5');
  assert.equal(casaItem.quizQuestion.options.includes('hogar'), false);
  assert.equal(casaItem.quizQuestion.options[casaItem.quizQuestion.correctIndex], 'casa، hogar');

  // Instant rollback via legacy flag leaves cutoverEngine unset
  const legacySession = buildReviewSession({
    concepts,
    learningMap: new Map(),
    difficultyMap: new Map(),
    reviewType: 'RANDOM',
    mode: 'QUIZ',
    direction: 'REVERSE',
    quizLevel: 'BEGINNER',
    limit: 5,
    achievements: [],
    v5CutoverMode: 'legacy',
    bilingualCatalog: catalog,
  });
  const legacyCasa = legacySession.items.find((it) => it.concept.id === 'es-casa');
  assert.ok(legacyCasa);
  assert.equal(legacyCasa.quizQuestion.cutoverEngine, undefined);
});

test('Step 6 buildReverseFaPromptPool and buildReviewSession deduplicate shared FA prompts in REVERSE bilingual mode', () => {
  const concepts = [
    makeEsConcept('es-casa', 'casa', ['خانه'], { priorityStage: 1 }),
    makeEsConcept('es-hogar', 'hogar', ['خانه'], { priorityStage: 2 }),
    makeEsConcept('es-libro', 'libro', ['کتاب'], { priorityStage: 1 }),
    makeEsConcept('es-mesa', 'mesa', ['میز'], { priorityStage: 1 }),
    makeEsConcept('es-silla', 'silla', ['صندلی'], { priorityStage: 1 }),
  ];
  const catalog = buildBilingualCatalogIndex(concepts);
  const faPool = buildReverseFaPromptPool(catalog);
  assert.equal(faPool.length, 4);
  const khane = faPool.find((x) => x.fullText === 'خانه');
  assert.ok(khane);
  assert.equal(khane.priorityStage, null);
  assert.equal(khane.linkedEsIds.length, 2);

  const session = buildReviewSession({
    concepts,
    learningMap: new Map(),
    difficultyMap: new Map(),
    reviewType: 'RANDOM',
    mode: 'QUIZ',
    direction: 'REVERSE',
    quizLevel: 'BEGINNER',
    limit: 10,
    achievements: [],
    v5CutoverMode: 'bilingual',
    bilingualCatalog: catalog,
  });
  assert.equal(session.deduplicatedReverseQueue, true);
  assert.equal(session.promptLanguage, 'fa');
  assert.equal(session.items.length, 4);
  const khaneItems = session.items.filter((it) => it.concept.fullText === 'خانه');
  assert.equal(khaneItems.length, 1);
  assert.equal(khaneItems[0].quizQuestion.options.includes('hogar'), false);
  assert.equal(khaneItems[0].quizQuestion.options[khaneItems[0].quizQuestion.correctIndex], 'casa، hogar');
});

test('Step 6 YadinSyncManager reconciles user_card_state pull with tie-breaker and non-shrinking counters', async () => {
  const store = new Map();
  const fakeDb = {
    async getUserRecord(name, userId, key) {
      return store.get(`${name}:${userId}:${key}`) || null;
    },
    async putUserRecord(name, userId, key, val) {
      store.set(`${name}:${userId}:${key}`, val);
    },
    async deleteUserRecord(name, userId, key) {
      store.delete(`${name}:${userId}:${key}`);
    },
  };
  const sync = new YadinSyncManager({}, fakeDb);

  // Initial newer write on device B
  await sync._applyPulledChange('u1', {
    entityType: 'user_card_state',
    entityId: 'ucs-1',
    operation: 'upsert',
    version: 3,
    payload: {
      conceptId: 'fa:0:خانه',
      direction: 'REVERSE',
      targetLanguage: 'es',
      stage: 'WEEKLY',
      nextReviewDay: '2026-12-27',
      difficulty: 'VERY_HARD',
      hasReachedVeryHard: true,
      totalReviews: 5,
      totalCorrect: 3,
      lapses: 2,
      lastAttemptAt: 2000,
      lastDeviceId: 'dev-b',
      rev: 3,
    },
  });

  // Stale out-of-order replay from device A must NOT roll back WEEKLY schedule or shrink counters
  await sync._applyPulledChange('u1', {
    entityType: 'user_card_state',
    entityId: 'ucs-1',
    operation: 'upsert',
    version: 2,
    payload: {
      conceptId: 'fa:0:خانه',
      direction: 'REVERSE',
      targetLanguage: 'es',
      stage: 'DAILY',
      nextReviewDay: '2026-12-21',
      difficulty: 'EASY',
      hasReachedVeryHard: false,
      totalReviews: 2,
      totalCorrect: 1,
      lapses: 1,
      lastAttemptAt: 1000,
      lastDeviceId: 'dev-a',
      rev: 2,
    },
  });

  const saved = store.get('userCardStates:u1:fa:0:خانه:REVERSE');
  assert.ok(saved);
  assert.equal(saved.stage, 'WEEKLY');
  assert.equal(saved.nextReviewDay, '2026-12-27');
  assert.equal(saved.difficulty, 'VERY_HARD');
  assert.equal(saved.hasReachedVeryHard, true);
  assert.equal(saved.totalReviews, 5);
  assert.equal(saved.totalCorrect, 3);
  assert.equal(saved.lapses, 2);
  assert.equal(saved.rev, 3);

  // Mirrored learningStates record must reflect the winning schedule and resist stale rollback
  const mirroredLs = store.get('learningStates:u1:fa:0:خانه:REVERSE');
  assert.ok(mirroredLs);
  assert.equal(mirroredLs.stage, 'WEEKLY');
  assert.equal(mirroredLs.nextReviewDay, '2026-12-27');
  assert.equal(mirroredLs.clientUpdatedAt, 2000);
});

test('Step 5 Stage 1 resolveEffectiveV5CutoverMode adopts server mode when unset and honors explicit local override', () => {
  assert.equal(resolveEffectiveV5CutoverMode({}, { reviewMode: 'shadow' }), 'shadow');
  assert.equal(resolveEffectiveV5CutoverMode({}, { reviewMode: 'bilingual' }), 'bilingual');
  assert.equal(resolveEffectiveV5CutoverMode({}, { reviewMode: 'legacy' }), 'legacy');
  assert.equal(resolveEffectiveV5CutoverMode({}, { reviewMode: 'invalid' }), 'bilingual');
  assert.equal(
    resolveEffectiveV5CutoverMode({ v5BilingualReviewMode: 'bilingual' }, { reviewMode: 'shadow' }),
    'bilingual'
  );
  assert.equal(
    resolveEffectiveV5CutoverMode({ v5BilingualReviewMode: 'legacy' }, { reviewMode: 'shadow' }),
    'legacy'
  );
  assert.equal(resolveEffectiveV5CutoverMode(DEFAULT_SETTINGS, { reviewMode: 'shadow' }), 'bilingual');
});

test('Large-catalog bilingual quiz (>350) falls back to full scan when rare valid distractors exist and builds 100-question sessions quickly', () => {
  // 1) Sparse valid distractors beyond 350 colliding entries must still be found via full-scan fallback
  const sparseConcepts = [
    makeEsConcept('es-target', 'targetword', ['هدف_اصلی'], { priorityStage: 1 }),
    makeEsConcept('es-eq-high', 'aliasword', ['هدف_اصلی'], { priorityStage: 15 }),
    makeEsConcept('es-d1', 'alpha', ['آلفا'], { priorityStage: 1 }),
    makeEsConcept('es-d2', 'beta', ['بتا'], { priorityStage: 1 }),
    makeEsConcept('es-d3', 'gamma', ['گاما'], { priorityStage: 1 }),
  ];
  for (let i = 0; i < 420; i++) {
    // Same semantic target so sampled subset mostly collides, forcing full-scan fallback to find alpha/beta/gamma
    sparseConcepts.push(makeEsConcept(`es-dup-${i}`, `dup${i}`, [`هدف_اصلی (${i})`], { priorityStage: 2 }));
  }
  const sparseCatalog = buildBilingualCatalogIndex(sparseConcepts);
  const sparseQuiz = buildBilingualQuizQuestion(sparseCatalog, 'es-target', 'NORMAL', { quizLevel: 'BEGINNER' });
  assert.equal(sparseQuiz.mode, 'QUIZ');
  assert.equal(sparseQuiz.quizQuestion.options.length, 4);

  // 2) Reverse pool cache returns isolated shallow copies and 100-item bilingual QUIZ build stays fast on 5000+ concepts
  const bigConcepts = [];
  for (let i = 0; i < 5000; i++) {
    bigConcepts.push(
      makeEsConcept(`big-es-${i}`, `palabra_${i}`, [`معنی_${i}`], {
        priorityStage: (i % 20) + 1,
        categoryId: `cat-${i % 10}`,
      })
    );
  }
  const bigCatalog = buildBilingualCatalogIndex(bigConcepts, { catalogRevision: 500 });
  const revPoolA = buildReverseFaPromptPool(bigCatalog);
  const revPoolB = buildReverseFaPromptPool(bigCatalog);
  assert.equal(revPoolA.length, 5000);
  assert.notEqual(revPoolA, revPoolB);
  revPoolA.pop();
  assert.equal(buildReverseFaPromptPool(bigCatalog).length, 5000);

  const startedAt = Date.now();
  const sess = buildReviewSession({
    concepts: bigConcepts,
    learningMap: new Map(),
    difficultyMap: new Map(),
    reviewType: 'FSRS',
    practiceFilter: 'UNPRACTICED',
    mode: 'QUIZ',
    direction: 'NORMAL',
    quizLevel: 'BEGINNER',
    limit: 100,
    v5CutoverMode: 'bilingual',
    bilingualCatalog: bigCatalog,
  });
  const elapsedMs = Date.now() - startedAt;
  assert.equal(sess.items.length, 100);
  assert.ok(sess.items.every((it) => it.quizQuestion && it.quizQuestion.options.length === 4));
  assert.ok(elapsedMs < 2500, `Expected 100-item bilingual QUIZ session on 5000 concepts under 2500ms, took ${elapsedMs}ms`);
});

test('Scheduling red-lines block same-day repeats and practiced cards with null nextReviewDay on Web', async () => {
  const { computeReviewSetupCounts } = await import('../web/js/core/reviewSetupCounts.js');
  const today = new Date();
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayStr = fmt(today);
  const yesterday = new Date(today.getTime());
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = fmt(yesterday);
  const tomorrow = new Date(today.getTime());
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = fmt(tomorrow);

  const concepts = [
    makeEsConcept('c-fresh', 'uno', ['یک']),
    makeEsConcept('c-due-today', 'dos', ['دو']),
    makeEsConcept('c-due-tomorrow', 'tres', ['سه']),
    makeEsConcept('c-reviewed-today', 'cuatro', ['چهار']),
    makeEsConcept('c-practiced-null-daily', 'cinco', ['پنج']),
    makeEsConcept('c-practiced-null-weekly', 'seis', ['شش']),
    makeEsConcept('c-learned-reps-null', 'siete', ['هفت']),
    makeEsConcept('c-learned-legacy-null', 'ocho', ['هشت']),
  ];
  const learningMap = new Map([
    ['c-due-today:NORMAL', { conceptId: 'c-due-today', direction: 'NORMAL', stage: 'WEEKLY', lastReviewedDay: yesterdayStr, nextReviewDay: todayStr, fsrsReps: 1 }],
    ['c-due-tomorrow:NORMAL', { conceptId: 'c-due-tomorrow', direction: 'NORMAL', stage: 'WEEKLY', lastReviewedDay: yesterdayStr, nextReviewDay: tomorrowStr, fsrsReps: 1 }],
    ['c-reviewed-today:NORMAL', { conceptId: 'c-reviewed-today', direction: 'NORMAL', stage: 'DAILY', lastReviewedDay: ` ${todayStr} `, nextReviewDay: yesterdayStr, fsrsReps: 1 }],
    ['c-practiced-null-daily:NORMAL', { conceptId: 'c-practiced-null-daily', direction: 'NORMAL', stage: 'DAILY', lastReviewedDay: yesterdayStr, nextReviewDay: null, fsrsReps: 1 }],
    ['c-practiced-null-weekly:NORMAL', { conceptId: 'c-practiced-null-weekly', direction: 'NORMAL', stage: 'WEEKLY', lastReviewedDay: yesterdayStr, nextReviewDay: null, sm2Repetitions: 1 }],
    ['c-learned-reps-null:NORMAL', { conceptId: 'c-learned-reps-null', direction: 'NORMAL', stage: 'LEARNED', lastReviewedDay: yesterdayStr, nextReviewDay: null, sm2Repetitions: 3 }],
    ['c-learned-legacy-null:NORMAL', { conceptId: 'c-learned-legacy-null', direction: 'NORMAL', stage: 'LEARNED', lastReviewedDay: yesterdayStr, nextReviewDay: null, sm2Repetitions: 0, fsrsReps: 0 }],
  ]);

  const idsFor = (reviewType) => {
    const sess = buildReviewSession({
      concepts,
      learningMap,
      difficultyMap: new Map(),
      reviewType,
      direction: 'NORMAL',
      mode: 'FLASHCARD',
      limit: 50,
    });
    const counts = computeReviewSetupCounts({
      allConcepts: concepts,
      learningMap,
      difficultyMap: new Map(),
      focusMap: new Map(),
      historyRows: [],
      categories: [],
      settings: DEFAULT_SETTINGS,
      reviewSetup: { reviewType, direction: 'NORMAL', difficultyFilter: 'ALL', practiceFilter: 'ALL' },
    });
    assert.equal(counts.eligibleTotal, sess.items.length, `Count mismatch for ${reviewType}`);
    return new Set(sess.items.map((it) => it.conceptId));
  };

  assert.deepEqual(idsFor('FSRS'), new Set(['c-fresh', 'c-due-today']));
  assert.deepEqual(idsFor('SM2'), new Set(['c-fresh', 'c-due-today']));
  assert.deepEqual(idsFor('DAILY'), new Set(['c-fresh']));
  assert.deepEqual(idsFor('WEEKLY'), new Set(['c-due-today']));
  assert.deepEqual(idsFor('RANDOM'), new Set(['c-fresh', 'c-due-today']));
  assert.deepEqual(idsFor('LEARNED'), new Set(['c-learned-legacy-null']));
});
