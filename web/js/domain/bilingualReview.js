/**
 * Architecture v5 Step 3: Bilingual review engine & lazy user_card_state helpers (Web).
 *
 * Implements the Option A learning rule and exact-binary bilingual catalog contract:
 * - Both ES and FA entries are first-class concepts with independent prompt identities.
 * - Translations live in `translations` (no learning state stored on links).
 * - Answering ANY valid equivalent marks the prompt concept correct ONCE; target concepts remain untouched.
 * - Quiz distractor generation excludes ALL active valid equivalents across ALL stages (cross-stage blocking).
 * - Falls back cleanly to FLASHCARD when fewer than 3 valid distractors remain.
 * - Lazy `user_card_state`: untouched cards have no state row; first answer creates the merged record.
 */

import { QuizDistractorScorer, FsrsAlgorithm, FsrsCardState, FsrsRating, Sm2Algorithm, Sm2Quality, LearningTransition, DifficultyCalculator } from './algorithms.js';

const ZWSP_RE = /[\u200B\uFEFF]/g;
const MULTI_SPACE_RE = /\s+/g;
const MULTI_ZWNJ_RE = /\u200C{2,}/g;
const BILINGUAL_QUIZ_MAX_SAMPLE = 200;
const BILINGUAL_QUIZ_SMALL_POOL_THRESHOLD = 350;
const CATALOG_RUNTIME_CACHE = new WeakMap();

function getCatalogRuntimeCache(catalog) {
  if (!catalog || typeof catalog !== 'object') return null;
  const esSize = catalog.esById?.size ?? 0;
  const faSize = catalog.faById?.size ?? 0;
  const trLen = Array.isArray(catalog.translations) ? catalog.translations.length : 0;
  let entry = CATALOG_RUNTIME_CACHE.get(catalog);
  if (!entry || entry.esSize !== esSize || entry.faSize !== faSize || entry.trLen !== trLen) {
    entry = {
      esSize,
      faSize,
      trLen,
      esList: null,
      faList: null,
      esByCat: null,
      faByCat: null,
      reversePoolByUser: new Map(),
    };
    CATALOG_RUNTIME_CACHE.set(catalog, entry);
  }
  return entry;
}

function getTargetIndexCache(catalog, isReverse) {
  const entry = getCatalogRuntimeCache(catalog);
  const map = isReverse ? catalog?.esById : catalog?.faById;
  if (!entry || !map) return { list: map ? Array.from(map.values()) : [], byCat: null };
  const listKey = isReverse ? 'esList' : 'faList';
  const catKey = isReverse ? 'esByCat' : 'faByCat';
  if (!entry[listKey]) {
    const list = [];
    const byCat = new Map();
    for (const node of map.values()) {
      list.push(node);
      if (node && node.categoryId) {
        if (!byCat.has(node.categoryId)) byCat.set(node.categoryId, []);
        byCat.get(node.categoryId).push(node);
      }
    }
    entry[listKey] = list;
    entry[catKey] = byCat;
  }
  return { list: entry[listKey], byCat: entry[catKey] };
}

/**
 * Exact binary-safe cleanup matching Python/PHP/Kotlin contract:
 * - NFC normalize, unify Arabic Yeh/Kaf, strip ZWSP/BOM, collapse repeated spaces & ZWNJ, trim edges.
 * - Preserves single ZWNJ and punctuation so e.g. «صاحبخانه» != «صاحب‌خانه» and «سلام» != «سلام!».
 */
export function cleanCatalogText(text) {
  if (typeof text !== 'string') return '';
  return text
    .normalize('NFC')
    .replace(/[\u064A\u0649]/g, '\u06CC')
    .replace(/\u0643/g, '\u06A9')
    .replace(ZWSP_RE, '')
    .replace(MULTI_ZWNJ_RE, '\u200C')
    .replace(MULTI_SPACE_RE, ' ')
    .trim();
}

/**
 * Stable deterministic FNV/hex-based local FA key matching scope isolation rules.
 * Production IDs from backend/Android use SHA-1 UUID v5 (`yadin:deterministic:fa:{scopeKey}:{text}`).
 */
export function makeScopedFaKey(scopeKey, cleanedFaText) {
  return `fa:${scopeKey}:${cleanedFaText}`;
}

export function isAccessibleScope(recordScope, recordOwnerId, currentUserId = null) {
  if (recordScope === 'global' || recordOwnerId === null || recordOwnerId === undefined || recordOwnerId === 0 || recordOwnerId === '0') {
    return true;
  }
  if (currentUserId === null || currentUserId === undefined) return false;
  return String(recordOwnerId) === String(currentUserId);
}

/**
 * Builds an in-memory bidirectional bilingual catalog index from concept objects
 * (supports legacy ES concepts with `.contents` AND explicit v5 `translations` arrays).
 */
export function buildBilingualCatalogIndex(concepts, { translations = null, catalogRevision = 0, faMetadata = null } = {}) {
  const esById = new Map();
  const faById = new Map();
  const faByScopeAndText = new Map();
  const activeTranslations = [];
  const translationsByEsId = new Map();
  const translationsByFaId = new Map();
  const faMetaById = new Map();
  const faMetaByText = new Map();
  if (Array.isArray(faMetadata)) {
    for (const meta of faMetadata) {
      if (!meta) continue;
      if (meta.id) faMetaById.set(String(meta.id), meta);
      const cleaned = cleanCatalogText(meta.fullText || meta.text || '');
      if (cleaned) faMetaByText.set(cleaned, meta);
    }
  }

  const registerTranslation = (link) => {
    if (!link || link.deletedAt) return;
    const es = esById.get(link.esId);
    const fa = faById.get(link.faId);
    if (!es || !fa) return;
    if (es.active === false || fa.active === false) return;
    activeTranslations.push(link);
    if (!translationsByEsId.has(link.esId)) translationsByEsId.set(link.esId, []);
    translationsByEsId.get(link.esId).push(link);
    if (!translationsByFaId.has(link.faId)) translationsByFaId.set(link.faId, []);
    translationsByFaId.get(link.faId).push(link);
  };

  for (const c of concepts || []) {
    if (!c || !c.id) continue;
    const lang = String(c.languageCode || 'es').toLowerCase();
    const scope = c.scope === 'global' ? 'global' : 'personal';
    const ownerUserId = scope === 'global' ? null : (c.ownerUserId ?? c.userId ?? 'personal');
    const scopeKey = scope === 'global' ? '0' : String(ownerUserId);

    if (lang === 'fa') {
      const fullText = cleanCatalogText(c.fullText || c.text || '');
      if (!fullText) continue;
      const meta = scope === 'global' ? (faMetaById.get(String(c.id)) || faMetaByText.get(fullText) || null) : null;
      const effCatId = meta ? (meta.categoryId ?? null) : (c.categoryId ?? null);
      const effCatIds = meta
        ? (Array.isArray(meta.categoryIds) ? [...meta.categoryIds] : (effCatId ? [effCatId] : []))
        : (Array.isArray(c.categoryIds) ? [...c.categoryIds] : (c.categoryId ? [c.categoryId] : []));
      const faNode = {
        ...c,
        languageCode: 'fa',
        fullText,
        scope,
        ownerUserId,
        scopeKey,
        priorityStage: meta ? (meta.priorityStage ?? null) : (c.priorityStage ?? null),
        grammarRole: meta ? (meta.grammarRole ?? null) : (c.grammarRole ?? null),
        isNegative: meta ? Boolean(meta.isNegative) : Boolean(c.isNegative),
        categoryId: effCatId,
        categoryIds: effCatIds,
        defaultDifficulty: meta?.defaultDifficulty || c.defaultDifficulty || 'EASY',
        entryType: meta?.entryType || c.entryType || 'WORD',
        active: c.active !== false,
      };
      faById.set(faNode.id, faNode);
      faByScopeAndText.set(makeScopedFaKey(scopeKey, fullText), faNode);
    } else {
      const contents = Array.isArray(c.contents) ? c.contents : [];
      const esContent = contents.find((r) => String(r.languageCode || '').toLowerCase() === 'es');
      const fullText = cleanCatalogText(c.fullText || esContent?.text || '');
      esById.set(c.id, {
        ...c,
        languageCode: 'es',
        fullText,
        scope,
        ownerUserId,
        scopeKey,
        active: c.active !== false,
      });
    }
  }

  if (Array.isArray(translations)) {
    for (const tr of translations) {
      registerTranslation(tr);
    }
  } else {
    // Derive deduplicated FA nodes and bidirectional translation links from legacy ES `.contents`.
    const entryTypeRank = { WORD: 1, PHRASE: 2, SENTENCE: 3 };
    const resolveHigherEntryType = (a, b) => {
      const normA = String(a || 'WORD').toUpperCase();
      const normB = String(b || 'WORD').toUpperCase();
      return (entryTypeRank[normB] || 0) > (entryTypeRank[normA] || 0) ? normB : normA;
    };
    const seenPairs = new Set();
    for (const es of esById.values()) {
      const contents = Array.isArray(es.contents) ? es.contents : [];
      const faRows = contents
        .filter((r) => String(r.languageCode || '').toLowerCase() === 'fa')
        .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0));

      const esEntryType = String(es.entryType || 'WORD').toUpperCase();
      for (const row of faRows) {
        const cleanedFa = cleanCatalogText(row.text || '');
        if (!cleanedFa) continue;
        const scopedKey = makeScopedFaKey(es.scopeKey, cleanedFa);
        let faNode = faByScopeAndText.get(scopedKey);
        if (!faNode) {
          const meta = es.scope === 'global' ? (faMetaByText.get(cleanedFa) || null) : null;
          const catId = meta?.categoryId ?? null;
          const catIds = Array.isArray(meta?.categoryIds) ? [...meta.categoryIds] : (catId ? [catId] : []);
          const derivedType = meta?.entryType
            ? resolveHigherEntryType(meta.entryType, esEntryType)
            : esEntryType;
          faNode = {
            id: scopedKey,
            languageCode: 'fa',
            fullText: cleanedFa,
            scope: es.scope,
            ownerUserId: es.ownerUserId,
            scopeKey: es.scopeKey,
            entryType: derivedType,
            grammarRole: meta?.grammarRole ?? null,
            isNegative: Boolean(meta?.isNegative),
            categoryId: catId,
            categoryIds: catIds,
            defaultDifficulty: meta?.defaultDifficulty || 'EASY',
            priorityStage: meta?.priorityStage ?? null,
            active: es.active !== false,
            _derivedFromEs: true,
          };
          faById.set(faNode.id, faNode);
          faByScopeAndText.set(scopedKey, faNode);
        } else {
          if (faNode._derivedFromEs) {
            faNode.entryType = resolveHigherEntryType(faNode.entryType, esEntryType);
          }
          if (es.active !== false) {
            faNode.active = true;
          }
        }

        const pairKey = `${es.scopeKey}|${es.id}|${faNode.id}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        registerTranslation({
          id: `tr:${pairKey}`,
          esId: es.id,
          faId: faNode.id,
          esOrder: row.translationIndex ?? 0,
          faOrder: 0,
          note: row.note ? String(row.note).trim() || null : null,
          example: null,
          source: es.scope === 'global' ? 'SEED' : 'USER',
          scope: es.scope,
          ownerUserId: es.ownerUserId,
          scopeKey: es.scopeKey,
          deletedAt: null,
        });
      }
    }
  }

  for (const list of translationsByEsId.values()) {
    list.sort((a, b) => ((a.esOrder ?? 0) - (b.esOrder ?? 0)) || String(a.faId).localeCompare(String(b.faId)));
  }
  for (const list of translationsByFaId.values()) {
    list.sort((a, b) => ((a.faOrder ?? 0) - (b.faOrder ?? 0)) || ((a.esOrder ?? 0) - (b.esOrder ?? 0)) || String(a.esId).localeCompare(String(b.esId)));
  }

  return {
    catalogRevision,
    esById,
    faById,
    faByScopeAndText,
    translations: activeTranslations,
    translationsByEsId,
    translationsByFaId,
  };
}

/**
 * Resolves a prompt concept and ALL its active, accessible target-language equivalents.
 * Enforces owner scope isolation and separates stage-filter eligibility from the full valid-answer set.
 */
export function buildBilingualPromptQuestion(catalog, promptId, direction, {
  currentUserId = null,
  stageFilter = null,
  maxStage = null,
  promptLanguage = null,
  targetLanguage = null,
} = {}) {
  const isReverse = direction === 'REVERSE';
  const effectivePromptLang = String(promptLanguage || (isReverse ? 'fa' : 'es')).trim().toLowerCase();
  const effectiveTargetLang = String(targetLanguage || (isReverse ? 'es' : 'fa')).trim().toLowerCase();
  if (!effectivePromptLang || !effectiveTargetLang || effectivePromptLang === effectiveTargetLang) {
    throw new Error(`Invalid language pair: promptLanguage (${effectivePromptLang}) and targetLanguage (${effectiveTargetLang}) must be distinct.`);
  }
  const promptNode = isReverse ? catalog.faById.get(promptId) : catalog.esById.get(promptId);
  if (!promptNode || promptNode.active === false) return null;
  if (!isAccessibleScope(promptNode.scope, promptNode.ownerUserId, currentUserId)) return null;

  const rawLinks = (isReverse ? catalog.translationsByFaId.get(promptId) : catalog.translationsByEsId.get(promptId)) || [];
  const accessibleLinks = rawLinks.filter((tr) => {
    if (!tr || tr.deletedAt) return false;
    if (!isAccessibleScope(tr.scope, tr.ownerUserId, currentUserId)) return false;
    // Prevent personal links from crossing into a different user's concept.
    const targetNode = isReverse ? catalog.esById.get(tr.esId) : catalog.faById.get(tr.faId);
    if (!targetNode || targetNode.active === false) return false;
    return isAccessibleScope(targetNode.scope, targetNode.ownerUserId, currentUserId);
  });

  if (accessibleLinks.length === 0) return null;

  // Stage eligibility is governed strictly by the PROMPT concept's own stage — never by target equivalents.
  const promptStage = promptNode.priorityStage ?? null;
  const eligibleForPrompt = (stageFilter === null || (promptStage !== null && promptStage === stageFilter))
    && (maxStage === null || promptStage === null || promptStage <= maxStage || promptNode.scope === 'personal');

  const validTargets = [];
  const seenTargetIds = new Set();

  for (const tr of accessibleLinks) {
    const targetId = isReverse ? tr.esId : tr.faId;
    if (seenTargetIds.has(targetId)) continue;
    seenTargetIds.add(targetId);
    const targetNode = isReverse ? catalog.esById.get(targetId) : catalog.faById.get(targetId);
    if (!targetNode || !targetNode.fullText) continue;

    validTargets.push({
      id: targetNode.id,
      text: targetNode.fullText,
      note: tr.note || null,
      order: isReverse ? (tr.faOrder ?? 0) : (tr.esOrder ?? 0),
      priorityStage: targetNode.priorityStage ?? null,
      inStageFilter: eligibleForPrompt,
      scope: targetNode.scope,
    });
  }

  if (validTargets.length === 0) return null;

  const preferredPrimary = validTargets[0];

  const uniqueValidTexts = Array.from(new Set(validTargets.map((t) => t.text).filter(Boolean)));
  return {
    promptId: promptNode.id,
    promptText: promptNode.fullText,
    promptLanguage: effectivePromptLang,
    targetLanguage: effectiveTargetLang,
    direction: isReverse ? 'REVERSE' : 'NORMAL',
    promptDir: effectivePromptLang === 'fa' ? 'rtl' : 'ltr',
    answerDir: effectiveTargetLang === 'fa' ? 'rtl' : 'ltr',
    catalogRevision: catalog.catalogRevision,
    promptPriorityStage: promptStage,
    minPriorityStage: promptStage,
    eligibleForPrompt,
    primaryAnswerId: preferredPrimary.id,
    primaryAnswer: preferredPrimary.text,
    validTargets,
    validAnswerIds: new Set(validTargets.map((t) => t.id)),
    validAnswerTexts: uniqueValidTexts,
    validAnswerNormalized: new Set(uniqueValidTexts.map((t) => cleanCatalogText(t).toLowerCase())),
    combinedAnswerDisplay: uniqueValidTexts.join('، '),
  };
}

/**
 * Symmetric read-only lookup of active prompt IDs in `activeDirection` that have at least one
 * directly linked, active, accessible concept practiced in the opposite direction.
 * Never mutates learningMap or creates synthetic attempts.
 */
export function collectOppositePracticedPromptIds(catalog, learningMap, activeDirection, { currentUserId = null } = {}) {
  const result = new Set();
  if (!catalog || !learningMap || typeof learningMap.get !== 'function') return result;

  const isActiveReverse = activeDirection === 'REVERSE';
  const oppDirection = isActiveReverse ? 'NORMAL' : 'REVERSE';
  const oppMap = isActiveReverse ? catalog.esById : catalog.faById;
  const activeMap = isActiveReverse ? catalog.faById : catalog.esById;
  const linksByOpp = isActiveReverse ? catalog.translationsByEsId : catalog.translationsByFaId;

  const isPracticedState = (ls) => Boolean(
    ls && (
      ls.lastReviewedDay ||
      (ls.stage && ls.stage !== 'DAILY') ||
      (ls.sm2Repetitions || 0) > 0 ||
      (ls.fsrsReps || 0) > 0
    )
  );

  for (const oppNode of oppMap.values()) {
    if (!oppNode || oppNode.active === false) continue;
    if (!isAccessibleScope(oppNode.scope, oppNode.ownerUserId, currentUserId)) continue;
    const oppState = learningMap.get(`${oppNode.id}:${oppDirection}`);
    if (!isPracticedState(oppState)) continue;

    const links = linksByOpp.get(oppNode.id) || [];
    for (const tr of links) {
      if (!tr || tr.deletedAt) continue;
      if (!isAccessibleScope(tr.scope, tr.ownerUserId, currentUserId)) continue;
      const activeId = isActiveReverse ? tr.faId : tr.esId;
      const activeNode = activeMap.get(activeId);
      if (!activeNode || activeNode.active === false) continue;
      if (!isAccessibleScope(activeNode.scope, activeNode.ownerUserId, currentUserId)) continue;
      result.add(activeId);
    }
  }
  return result;
}

/**
 * Architecture v5: builds a deduplicated Persian (`fa`) prompt pool for REVERSE sessions.
 * Each unique accessible FA concept appears ONCE even when linked to multiple ES concepts.
 */
export function buildReverseFaPromptPool(catalog, {
  currentUserId = null,
  stageFilter = null,
  maxStage = null,
} = {}) {
  if (!catalog?.faById) return [];
  const canUsePoolCache = stageFilter === null && maxStage === null;
  const runtimeCache = canUsePoolCache ? getCatalogRuntimeCache(catalog) : null;
  const userCacheKey = currentUserId == null ? '__anon__' : String(currentUserId);
  if (runtimeCache?.reversePoolByUser.has(userCacheKey)) {
    return runtimeCache.reversePoolByUser.get(userCacheKey).slice();
  }

  const pool = [];
  for (const faNode of catalog.faById.values()) {
    if (!faNode || faNode.active === false) continue;
    const q = buildBilingualPromptQuestion(catalog, faNode.id, 'REVERSE', {
      currentUserId,
      stageFilter,
      maxStage,
    });
    if (!q || !q.eligibleForPrompt || q.validTargets.length === 0) continue;
    pool.push({
      id: faNode.id,
      languageCode: 'fa',
      fullText: faNode.fullText,
      scope: faNode.scope,
      ownerUserId: faNode.ownerUserId ?? null,
      active: true,
      priorityStage: faNode.priorityStage ?? null,
      grammarRole: faNode.grammarRole ?? null,
      isNegative: Boolean(faNode.isNegative),
      categoryId: faNode.categoryId || null,
      categoryIds: Array.isArray(faNode.categoryIds) ? [...faNode.categoryIds] : (faNode.categoryId ? [faNode.categoryId] : []),
      entryType: faNode.entryType || 'WORD',
      defaultDifficulty: faNode.defaultDifficulty || 'EASY',
      linkedEsIds: q.validTargets.map((t) => t.id),
      linkedEsTexts: q.validAnswerTexts,
      contents: [
        { languageCode: 'fa', text: faNode.fullText, translationIndex: 0 },
        ...q.validTargets.map((t, idx) => ({
          languageCode: 'es',
          text: t.text,
          note: t.note || null,
          translationIndex: idx,
        })),
      ],
    });
  }
  pool.sort((a, b) => {
    const sa = a.priorityStage ?? Number.MAX_SAFE_INTEGER;
    const sb = b.priorityStage ?? Number.MAX_SAFE_INTEGER;
    if (sa !== sb) return sa - sb;
    return String(a.id).localeCompare(String(b.id));
  });
  if (runtimeCache) {
    runtimeCache.reversePoolByUser.set(userCacheKey, pool);
    return pool.slice();
  }
  return pool;
}

/**
 * Generates a 4-option multiple-choice question from the bilingual catalog.
 * - Blocks ALL valid equivalents of `promptId` across ALL stages (never leaks a stage-10 equivalent as a wrong option!).
 * - Deduplicates displayed option texts.
 * - Falls back to FLASHCARD if fewer than 3 valid distractors remain.
 */
export function buildBilingualQuizQuestion(catalog, promptId, direction, {
  currentUserId = null,
  stageFilter = null,
  maxStage = null,
  quizLevel = 'BEGINNER',
  usedDistractorCounts = null,
  shuffle = (arr) => arr,
} = {}) {
  const question = buildBilingualPromptQuestion(catalog, promptId, direction, {
    currentUserId,
    stageFilter,
    maxStage,
  });
  if (!question) return null;

  const isReverse = direction === 'REVERSE';

  // Precompute semantic signatures for ALL valid answers so none can slip through as a distractor.
  const validSemantics = question.validAnswerTexts.map((txt) => QuizDistractorScorer.precomputeSemantic(txt));
  const promptNode = isReverse ? catalog.faById.get(promptId) : catalog.esById.get(promptId);
  const combinedAnswerText = question.combinedAnswerDisplay || question.primaryAnswer;
  const repeatPenalty = (c) => (usedDistractorCounts ? (usedDistractorCounts.get(c.key) || 0) * 0.18 : 0.0);

  const pickDistractorsFromList = (candList) => {
    const seenCompact = new Set();
    const candidates = [];
    for (const cand of candList) {
      if (!cand || cand.active === false) continue;
      if (!isAccessibleScope(cand.scope, cand.ownerUserId, currentUserId)) continue;
      if (question.validAnswerIds.has(cand.id)) continue;
      const text = cand.fullText;
      if (!text) continue;
      const norm = cand._normLower || (cand._normLower = cleanCatalogText(text).toLowerCase());
      if (question.validAnswerNormalized.has(norm)) continue;

      const candSem = QuizDistractorScorer.precomputeSemantic(text);
      if (!candSem.compact || seenCompact.has(candSem.compact)) continue;
      seenCompact.add(candSem.compact);

      let collidesWithValid = false;
      for (const vs of validSemantics) {
        if (QuizDistractorScorer.arePrecomputedColliding(vs, candSem)) {
          collidesWithValid = true;
          break;
        }
      }
      if (collidesWithValid) continue;

      const score = QuizDistractorScorer.calculateConfusability({
        correctAnswer: combinedAnswerText,
        candidateText: text,
        correctCategory: promptNode?.categoryId || null,
        candidateCategory: cand.categoryId || null,
        correctEntryType: promptNode?.entryType || 'WORD',
        candidateEntryType: cand.entryType || 'WORD',
        sameCategoryOverride: Boolean(promptNode?.categoryId && cand.categoryId && promptNode.categoryId === cand.categoryId),
      });

      candidates.push({
        id: cand.id,
        key: candSem.compact,
        text,
        sem: candSem,
        score,
      });
    }

    const ranked = QuizDistractorScorer.rankCandidatesByLevel(quizLevel, candidates, (x) => x.score, repeatPenalty);
    const chosenList = [];
    for (const cand of ranked) {
      if (chosenList.length >= 3) break;
      let collidesWithPicked = false;
      for (const chosen of chosenList) {
        if (QuizDistractorScorer.arePrecomputedColliding(chosen.sem, cand.sem)) {
          collidesWithPicked = true;
          break;
        }
      }
      if (!collidesWithPicked) chosenList.push(cand);
    }
    return chosenList;
  };

  const { list: targetArray, byCat } = getTargetIndexCache(catalog, isReverse);
  const total = targetArray.length;
  let picked;
  if (total <= BILINGUAL_QUIZ_SMALL_POOL_THRESHOLD) {
    picked = pickDistractorsFromList(targetArray);
  } else {
    const sampled = [];
    const seenIds = new Set();
    if (promptNode?.categoryId && byCat?.has(promptNode.categoryId)) {
      const catBucket = byCat.get(promptNode.categoryId);
      const catLimit = Math.min(70, catBucket.length);
      if (catBucket.length <= catLimit) {
        for (const c of catBucket) {
          if (c && !seenIds.has(c.id)) {
            seenIds.add(c.id);
            sampled.push(c);
          }
        }
      } else {
        let catAttempts = 0;
        while (sampled.length < catLimit && catAttempts < catLimit * 3) {
          catAttempts++;
          const c = catBucket[Math.floor(Math.random() * catBucket.length)];
          if (c && !seenIds.has(c.id)) {
            seenIds.add(c.id);
            sampled.push(c);
          }
        }
      }
    }
    let attempts = 0;
    while (sampled.length < BILINGUAL_QUIZ_MAX_SAMPLE && attempts < BILINGUAL_QUIZ_MAX_SAMPLE * 3) {
      attempts++;
      const c = targetArray[Math.floor(Math.random() * total)];
      if (c && c.active !== false && !question.validAnswerIds.has(c.id) && !seenIds.has(c.id)) {
        seenIds.add(c.id);
        sampled.push(c);
      }
    }
    picked = pickDistractorsFromList(sampled);
    if (picked.length < 3) {
      picked = pickDistractorsFromList(targetArray);
    }
  }

  if (picked.length < 3) {
    return {
      mode: 'FLASHCARD',
      fallbackReason: 'INSUFFICIENT_DISTRACTORS',
      question,
      quizQuestion: null,
    };
  }

  if (usedDistractorCounts) {
    for (const d of picked) {
      usedDistractorCounts.set(d.key, (usedDistractorCounts.get(d.key) || 0) + 1);
    }
  }

  const options = [
    { id: question.primaryAnswerId, text: combinedAnswerText, isCorrect: true },
    ...picked.map((d) => ({ id: d.id, text: d.text, isCorrect: false })),
  ];
  const orderedOptions = shuffle([...options]);
  const correctIndex = orderedOptions.findIndex((o) => o.isCorrect);

  return {
    mode: 'QUIZ',
    fallbackReason: null,
    question,
    quizQuestion: {
      promptId: question.promptId,
      prompt: question.promptText,
      promptDir: question.promptDir,
      answer: combinedAnswerText,
      primaryAnswer: question.primaryAnswer,
      answerDir: question.answerDir,
      catalogRevision: question.catalogRevision,
      options: orderedOptions.map((o) => o.text),
      optionIds: orderedOptions.map((o) => o.id),
      correctIndex,
      validAnswerTexts: question.validAnswerTexts,
      combinedAnswerDisplay: combinedAnswerText,
    },
  };
}

/**
 * Option A answer evaluation:
 * - Any valid equivalent counts as correct (even if it is not the primary/first translation).
 * - Updates ONLY the prompt concept state; target concepts are never modified.
 */
export function evaluateBilingualAnswer(question, { mode = 'FLASHCARD', selectedOptionText = null, selectedOptionId = null, freeText = null, flashcardRecalled = false } = {}) {
  let isCorrect = false;
  if (mode === 'QUIZ') {
    if (selectedOptionId && question.validAnswerIds?.has(selectedOptionId)) {
      isCorrect = true;
    } else if (typeof selectedOptionText === 'string') {
      const normSelected = cleanCatalogText(selectedOptionText).toLowerCase();
      const normCombined = cleanCatalogText(question.combinedAnswerDisplay || '').toLowerCase();
      isCorrect = question.validAnswerNormalized.has(normSelected) || (Boolean(normCombined) && normSelected === normCombined);
    }
  } else if (typeof freeText === 'string' && freeText.trim().length > 0) {
    isCorrect = question.validAnswerNormalized.has(cleanCatalogText(freeText).toLowerCase());
  } else {
    isCorrect = Boolean(flashcardRecalled);
  }

  return {
    isCorrect,
    promptId: question.promptId,
    direction: question.direction,
    targetLanguage: question.targetLanguage,
    updatedPromptOnly: true,
    updatesTargets: false,
    attemptCountDelta: 1,
    catalogRevision: question.catalogRevision,
  };
}

/**
 * Creates/updates a lazy merged `user_card_state` record in a Map keyed by `${userId}:${promptId}:${direction}`.
 * Untouched concepts never get entries. Counters increment only on new `attemptId`s.
 */
export function applyLazyCardStateUpdate(cardStateMap, seenAttemptIds, {
  userId,
  attemptId,
  promptId,
  direction,
  isCorrect,
  reviewedDay,
  reviewedAt,
  deviceId = 'web-1',
  algorithm = 'FSRS',
  desiredRetention = 0.90,
  fsrsRating = null,
}) {
  const dedupeKey = `${userId}:${attemptId}`;
  if (seenAttemptIds && seenAttemptIds.has(dedupeKey)) {
    return { applied: false, duplicate: true, state: cardStateMap.get(`${userId}:${promptId}:${direction}`) || null };
  }
  if (seenAttemptIds) seenAttemptIds.add(dedupeKey);

  const key = `${userId}:${promptId}:${direction}`;
  const existing = cardStateMap.get(key) || {
    userId,
    conceptId: promptId,
    direction,
    targetLanguage: direction === 'REVERSE' ? 'es' : 'fa',
    stage: 'DAILY',
    nextReviewDay: null,
    lastReviewedDay: null,
    sm2Repetitions: 0,
    sm2EasinessFactor: Sm2Algorithm.DEFAULT_EASINESS_FACTOR,
    sm2IntervalDays: 0,
    fsrsStability: 0,
    fsrsDifficulty: 5.0,
    fsrsReps: 0,
    fsrsLapses: 0,
    fsrsState: FsrsCardState.NEW,
    difficulty: 'EASY',
    difficultyConsecutiveCorrect: 0,
    difficultyConsecutiveWrong: 0,
    hasReachedVeryHard: false,
    totalReviews: 0,
    totalCorrect: 0,
    lapses: 0,
    lastAttemptAt: 0,
    lastDeviceId: '',
    rev: 0,
  };

  const isNewer = reviewedAt > existing.lastAttemptAt
    || (reviewedAt === existing.lastAttemptAt && String(deviceId) >= String(existing.lastDeviceId));

  const next = {
    ...existing,
    totalReviews: existing.totalReviews + 1,
    totalCorrect: existing.totalCorrect + (isCorrect ? 1 : 0),
    lapses: existing.lapses + (isCorrect ? 0 : 1),
    rev: existing.rev + 1,
  };

  if (isNewer) {
    next.lastAttemptAt = reviewedAt;
    next.lastDeviceId = deviceId;
    next.lastReviewedDay = reviewedDay;

    if (algorithm === 'SM2') {
      const q = isCorrect ? Sm2Quality.GOOD : Sm2Quality.AGAIN;
      const sm2Res = Sm2Algorithm.calculateNextReview(
        { repetitions: existing.sm2Repetitions, easinessFactor: existing.sm2EasinessFactor, intervalDays: existing.sm2IntervalDays },
        q,
        reviewedDay
      );
      next.sm2Repetitions = sm2Res.nextState.repetitions;
      next.sm2EasinessFactor = sm2Res.nextState.easinessFactor;
      next.sm2IntervalDays = sm2Res.nextState.intervalDays;
      next.nextReviewDay = sm2Res.nextReviewDay;
      next.stage = sm2Res.mappedStage;
    } else if (algorithm === 'FSRS') {
      const rating = fsrsRating ?? (isCorrect ? FsrsRating.GOOD : FsrsRating.AGAIN);
      const fsrsRes = FsrsAlgorithm.calculateNextReview(
        {
          stability: existing.fsrsStability,
          difficulty: existing.fsrsDifficulty,
          reps: existing.fsrsReps,
          lapses: existing.fsrsLapses,
          state: existing.fsrsState,
        },
        rating,
        existing.lastReviewedDay,
        reviewedDay,
        desiredRetention
      );
      next.fsrsStability = fsrsRes.nextState.stability;
      next.fsrsDifficulty = fsrsRes.nextState.difficulty;
      next.fsrsReps = fsrsRes.nextState.reps;
      next.fsrsLapses = fsrsRes.nextState.lapses;
      next.fsrsState = fsrsRes.nextState.state;
      next.nextReviewDay = fsrsRes.nextReviewDay;
      next.stage = fsrsRes.mappedStage;
    } else {
      const tr = LearningTransition.calculateNextStage(existing.stage, isCorrect, reviewedDay);
      next.stage = tr.newStage;
      next.nextReviewDay = tr.nextReviewDay;
    }

    const diffRes = DifficultyCalculator.updateDifficulty(
      existing.difficulty,
      existing.difficultyConsecutiveCorrect,
      existing.difficultyConsecutiveWrong,
      existing.hasReachedVeryHard,
      isCorrect,
      2
    );
    next.difficulty = diffRes.newDifficulty;
    next.difficultyConsecutiveCorrect = diffRes.consecutiveCorrect;
    next.difficultyConsecutiveWrong = diffRes.consecutiveWrong;
    next.hasReachedVeryHard = diffRes.hasReachedVeryHard;
  }

  cardStateMap.set(key, next);
  return { applied: true, duplicate: false, state: next };
}
