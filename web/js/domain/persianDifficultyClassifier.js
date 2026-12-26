/**
 * Independent Persian (fa) pedagogical & base difficulty classifier.
 *
 * Mirror of Android PersianDifficultyClassifier.kt & scripts/persian_classifier_stage2a.py
 * with zero Spanish dependency:
 * - Evaluates corpus frequency tier, register, unvowelled homographs, compound verbs,
 *   idioms/proverbs, domain specialization, abstract morphology, and clause depth.
 * - defaultDifficulty is NEVER derived from Spanish concepts or translations.
 */

import {
  ABSTRACT_SUFFIXES,
  COMPOUND_DELIMITERS,
  CONVERSATIONAL_TANWIN_RAW,
  FUTURE_MODAL_AUX_TOKENS,
  IDIOM_PATTERN_MARKERS,
  LIGHT_VERBS,
  NEGATION_TOKENS,
  PASSIVE_MARKERS,
  PERSIAN_HOMOGRAPHS,
  RAW_CORPUS_BY_STAGE,
  SPECIALIZED_MARKERS,
  SPOKEN_EVERYDAY_RAW,
  STAGE_18_IDIOMS_AND_FIGURATIVE,
  STAGE_20_LITERARY_RARE_PROVERB,
  SUBJECT_PRONOUN_TOKENS,
  SUBJUNCTIVE_CONDITIONAL_MARKERS,
  TRANSPARENT_LIGHT_PREVERBS,
  WRITTEN_FORMAL_RAW,
  ZWNJ,
} from './persianDifficultyLexicons.js';

const CONFIDENCE_THRESHOLD = 0.55;
const MAX_CACHE_ENTRIES = 20000;
const VALID_DIFFICULTIES = new Set(['EASY', 'MEDIUM', 'HARD', 'VERY_HARD']);
const HIGH_DOMAIN_STAGES = new Set([13, 14, 15, 19, 20]);

const DIACRITICS_REGEX = /[\u064B-\u065F\u0670]/g;
const BIDI_MARK_REGEX = /[\u200E\u200F]/g;
const WHITESPACE_REGEX = /\s+/g;
const PUNCT_STRIP_REGEX = /[؟?!.,،؛:()«»"'—–-]+/g;
const PERSIAN_TOKEN_REGEX = /[\u0600-\u06FF\u200C]+/g;

export function normalizePersian(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return '';
  return raw
    .normalize('NFC')
    .replace(/\u064A/g, '\u06CC')
    .replace(/\u0649/g, '\u06CC')
    .replace(/\u0643/g, '\u06A9')
    .replace(/\u0629/g, '\u0647')
    .replace(DIACRITICS_REGEX, '')
    .replace(BIDI_MARK_REGEX, '')
    .replace(WHITESPACE_REGEX, ' ')
    .trim();
}

export function matchKey(text) {
  let s = normalizePersian(text);
  if (!s) return '';
  s = s.replaceAll(ZWNJ, ' ');
  s = s.replace(PUNCT_STRIP_REGEX, ' ');
  return s.replace(WHITESPACE_REGEX, ' ').trim();
}

export function tokenizePersian(text) {
  const norm = normalizePersian(text);
  if (!norm) return [];
  const matches = norm.match(PERSIAN_TOKEN_REGEX);
  return matches ? matches.filter((t) => t.length > 0) : [];
}

// Lazily built lookup indexes mirroring PersianDifficultyLexicons.kt
let _indexes = null;
function getIndexes() {
  if (_indexes) return _indexes;

  const wordToCorpusStage = new Map();
  for (const [stage, words] of RAW_CORPUS_BY_STAGE) {
    for (const raw of words) {
      const key = matchKey(raw);
      if (key && !wordToCorpusStage.has(key)) {
        wordToCorpusStage.set(key, stage);
      }
    }
  }

  _indexes = {
    wordToCorpusStage,
    stage18IdiomKeys: new Set(STAGE_18_IDIOMS_AND_FIGURATIVE.map((w) => matchKey(w))),
    stage20Keys: new Set(STAGE_20_LITERARY_RARE_PROVERB.map((w) => matchKey(w))),
    writtenFormalKeys: WRITTEN_FORMAL_RAW.map((w) => matchKey(w)),
    spokenEverydayKeys: SPOKEN_EVERYDAY_RAW.map((w) => matchKey(w)),
    conversationalTanwinKeys: new Set(CONVERSATIONAL_TANWIN_RAW.map((w) => matchKey(w))),
  };
  return _indexes;
}

const _cache = new Map();

function classifyUncached(text, entryTypeName, isNegative) {
  const idx = getIndexes();
  const norm = normalizePersian(text);
  const mkey = matchKey(text);
  const tokens = tokenizePersian(text);
  const tokCount = tokens.length;
  const cleanTokens = tokens.map((t) => matchKey(t)).filter((t) => t.length > 0);
  const inferredType = (
    (entryTypeName && String(entryTypeName).trim())
      ? String(entryTypeName).trim()
      : (tokCount >= 6 ? 'SENTENCE' : tokCount >= 2 ? 'PHRASE' : 'WORD')
  ).toUpperCase();

  let hasDelim = false;
  for (const ch of norm) {
    if (COMPOUND_DELIMITERS.has(ch)) {
      hasDelim = true;
      break;
    }
  }

  // 1. Register
  const spokenHits = idx.spokenEverydayKeys.filter((k) => mkey.includes(k)).length;
  let formalHits = idx.writtenFormalKeys.filter((k) => mkey.includes(k)).length;
  const nfcRaw = String(text ?? '').normalize('NFC');
  const rawWords = nfcRaw.match(PERSIAN_TOKEN_REGEX) || [];
  if (rawWords.some((rw) => (rw.includes('\u064B') || rw.endsWith('اً')) && !idx.conversationalTanwinKeys.has(matchKey(rw)))) {
    formalHits += 1;
  }
  let register = 'NEUTRAL';
  if (spokenHits > 0 && formalHits === 0) {
    register = 'SPOKEN_EVERYDAY';
  } else if (formalHits > 0) {
    register = 'WRITTEN_FORMAL';
  }

  // 2. Morphology & abstractness
  const hasMiPrefix = tokens.some((it) => it.startsWith(`می${ZWNJ}`) || it.startsWith(`نمی${ZWNJ}`));
  const hasFutureAux = tokens.some((it) => FUTURE_MODAL_AUX_TOKENS.has(it))
    || cleanTokens.some((it) => FUTURE_MODAL_AUX_TOKENS.has(it));
  const hasHaPlural = tokens.some((it) => it.endsWith(`${ZWNJ}ها`));
  const hasComparative = tokens.some((it) => (
    (it.endsWith('تر') || it.endsWith('ترین') || it.endsWith(`${ZWNJ}تر`) || it.endsWith(`${ZWNJ}ترین`))
    && it.length > 4
  ));
  const abstractHits = tokens.filter((tok) => (
    ABSTRACT_SUFFIXES.some((sfx) => tok.endsWith(sfx) && tok.length > sfx.length + 2)
  ));

  // 3. Compound verbs (handles subject pronouns + future/modal auxiliaries like "تو درس خواهی داد")
  let isCompoundVerb = false;
  let compoundVerbKind = null;
  if (tokCount >= 2) {
    const tail = cleanTokens.slice(-2);
    const endsWithLight = tail.some((t) => LIGHT_VERBS.some((lv) => t === lv || t.endsWith(lv)));
    if (endsWithLight) {
      isCompoundVerb = true;
      const lastTok = cleanTokens[cleanTokens.length - 1];
      const lvOffsetFromEnd = LIGHT_VERBS.some((lv) => lastTok === lv || lastTok.endsWith(lv)) ? 1 : 2;
      const prefixBeforeLv = cleanTokens.slice(0, Math.max(0, cleanTokens.length - lvOffsetFromEnd));
      const nonAuxPrefix = prefixBeforeLv.filter(
        (it) => !FUTURE_MODAL_AUX_TOKENS.has(it) && !SUBJECT_PRONOUN_TOKENS.has(it)
      );
      const corePreverb = nonAuxPrefix.length > 0 ? nonAuxPrefix[nonAuxPrefix.length - 1] : null;
      const firstPreverb = cleanTokens.length > 0 ? cleanTokens[0] : null;
      const isTransparent = (firstPreverb !== null && TRANSPARENT_LIGHT_PREVERBS.has(firstPreverb))
        || (corePreverb !== null && TRANSPARENT_LIGHT_PREVERBS.has(corePreverb));
      if (isTransparent) {
        compoundVerbKind = 'TRANSPARENT_EVERYDAY';
      } else if (IDIOM_PATTERN_MARKERS.some((p) => mkey.includes(p)) || idx.stage18IdiomKeys.has(mkey)) {
        compoundVerbKind = 'IDIOMATIC_FIGURATIVE';
      } else {
        compoundVerbKind = 'SEMI_OPAQUE';
      }
    }
  }

  const isFiniteVerbClause = isCompoundVerb || hasMiPrefix || hasFutureAux;
  const ezafeEstimate = (tokCount >= 3 && !hasDelim && !isFiniteVerbClause) ? Math.max(0, tokCount - 1) : 0;

  // 4. Grammatical complexity
  const hasSubjCond = SUBJUNCTIVE_CONDITIONAL_MARKERS.some((m) => mkey.includes(m));
  const hasPassive = PASSIVE_MARKERS.some((m) => mkey.includes(m));
  const hasNeg = Boolean(isNegative) || cleanTokens.some((it) => NEGATION_TOKENS.has(it) || it.startsWith('نمی'));

  // 5. Idioms, proverbs & domain specialization
  const isIdiom = inferredType === 'IDIOM'
    || idx.stage18IdiomKeys.has(mkey)
    || IDIOM_PATTERN_MARKERS.some((m) => mkey.includes(m));
  const isProverb = idx.stage20Keys.has(mkey) && tokCount >= 5;
  if (isProverb) {
    register = 'LITERARY_ARCHAIC';
  }

  let matchedDomainStage = null;
  for (const [dStage, markers] of SPECIALIZED_MARKERS) {
    if (markers.some((m) => mkey.includes(m))) {
      matchedDomainStage = dStage;
      break;
    }
  }

  // 6. Unvowelled homographs
  const homographTokens = cleanTokens.filter((it) => PERSIAN_HOMOGRAPHS.has(it));
  const isHomograph = tokCount <= 2 && homographTokens.length > 0 && !hasDelim;

  // 7. Corpus stage lookup & score
  const exactStage = idx.wordToCorpusStage.get(mkey) ?? null;
  const tokenStages = [];
  for (const ct of cleanTokens) {
    const st = idx.wordToCorpusStage.get(ct);
    if (st !== undefined) tokenStages.push(st);
  }
  const knownRatio = tokCount > 0 ? tokenStages.length / tokCount : 0.0;

  let stage = null;
  let confidence = 0.0;

  if (tokens.length === 0) {
    stage = null;
    confidence = 0.0;
  } else if (exactStage !== null) {
    stage = exactStage;
    confidence = 0.94;
  } else if (isProverb) {
    stage = 20;
    confidence = 0.90;
  } else if (isIdiom) {
    stage = 18;
    confidence = 0.88;
  } else if (matchedDomainStage !== null && (knownRatio >= 0.34 || tokCount <= 4)) {
    stage = matchedDomainStage;
    confidence = 0.84;
  } else if (formalHits >= 1 || (abstractHits.length > 0 && (formalHits > 0 || tokCount <= 3))) {
    if (
      abstractHits.some((it) => it.endsWith('شناسی') || it.endsWith('گرایی') || it.endsWith('یت'))
      && knownRatio >= 0.25
    ) {
      stage = abstractHits.some((it) => it.endsWith('شناسی') || it.endsWith('گرایی')) ? 19 : 17;
      confidence = 0.78;
    } else if (formalHits >= 1) {
      stage = 17;
      confidence = 0.80;
    }
  } else if (isCompoundVerb && (knownRatio >= 0.45 || compoundVerbKind === 'TRANSPARENT_EVERYDAY')) {
    if (compoundVerbKind === 'TRANSPARENT_EVERYDAY') {
      const maxTs = tokenStages.length > 0 ? Math.max(...tokenStages) : 4;
      const baseS = Math.max(4, maxTs);
      stage = Math.min(8, baseS + (hasNeg ? 1 : 0));
      confidence = 0.82;
    } else {
      const maxTs = tokenStages.length > 0 ? Math.max(...tokenStages) : 9;
      stage = Math.max(9, Math.min(16, maxTs + 2));
      confidence = 0.74;
    }
  } else if (knownRatio >= 0.65 && tokenStages.length > 0) {
    const ceiling = Math.max(...tokenStages);
    let grammarFloor = 1;
    if (hasMiPrefix || hasHaPlural || hasNeg) grammarFloor = Math.max(grammarFloor, 2);
    if (hasComparative || tokCount >= 4) grammarFloor = Math.max(grammarFloor, 5);
    if (hasSubjCond) grammarFloor = Math.max(grammarFloor, 10);
    if (hasPassive || tokCount >= 7) grammarFloor = Math.max(grammarFloor, 13);
    stage = Math.min(20, Math.max(ceiling, grammarFloor));
    confidence = 0.62 + 0.25 * knownRatio;
  } else {
    stage = null;
    confidence = Math.min(0.49, 0.18 + 0.28 * knownRatio + (isCompoundVerb ? 0.06 : 0.0));
  }

  if (stage !== null && confidence < CONFIDENCE_THRESHOLD) {
    stage = null;
  }

  // 8. Independent Persian base difficulty
  let diffScore = 0.0;
  if (register === 'WRITTEN_FORMAL' || register === 'LITERARY_ARCHAIC') {
    diffScore += 2.2;
  } else if (register === 'SPOKEN_EVERYDAY') {
    diffScore += 0.3;
  }
  if (isHomograph) diffScore += 2.1;
  if (isIdiom || isProverb) diffScore += 3.1;
  if (matchedDomainStage !== null && HIGH_DOMAIN_STAGES.has(matchedDomainStage)) diffScore += 2.0;
  if (compoundVerbKind === 'TRANSPARENT_EVERYDAY') diffScore += 0.9;
  else if (compoundVerbKind === 'SEMI_OPAQUE') diffScore += 1.9;
  else if (compoundVerbKind === 'IDIOMATIC_FIGURATIVE') diffScore += 2.8;
  if (hasSubjCond || hasPassive) diffScore += 1.2;
  if (ezafeEstimate >= 3) diffScore += 0.9;
  if (abstractHits.length > 0) diffScore += 1.2;
  if (tokCount >= 7) diffScore += 1.3;
  else if (tokCount >= 4) diffScore += 0.6;
  if (hasDelim) diffScore += 0.8;

  let defaultDifficulty;
  if ((stage === 1 || stage === 2) && diffScore < 1.2 && !isHomograph) {
    defaultDifficulty = 'EASY';
  } else if (diffScore >= 3.2) {
    defaultDifficulty = 'VERY_HARD';
  } else if (diffScore >= 2.0) {
    defaultDifficulty = 'HARD';
  } else if (diffScore >= 0.85 || tokCount >= 2 || (stage !== null && stage >= 6 && register !== 'SPOKEN_EVERYDAY')) {
    defaultDifficulty = 'MEDIUM';
  } else {
    defaultDifficulty = 'EASY';
  }

  return {
    text,
    normalizedText: norm,
    entryType: inferredType,
    isClassified: stage !== null,
    priorityStage: stage,
    defaultDifficulty,
    ruleScore: confidence,
    register,
    hasCompoundDelimiter: hasDelim,
    isCompoundVerb,
    isHomograph,
  };
}

export function classifyPersianDifficulty(text, { entryType = null, grammarRole = null, isNegative = false } = {}) {
  const raw = String(text ?? '');
  const eType = entryType ? String(entryType).toUpperCase() : '';
  const gRole = grammarRole ? String(grammarRole).toUpperCase() : '';
  const neg = Boolean(isNegative);
  const cacheKey = `${raw.trim()}\0${eType}\0${gRole}\0${neg ? 1 : 0}`;
  const cached = _cache.get(cacheKey);
  if (cached) return cached;

  const computed = classifyUncached(raw, entryType, neg);
  if (_cache.size >= MAX_CACHE_ENTRIES) {
    _cache.clear();
  }
  _cache.set(cacheKey, computed);
  return computed;
}

export function difficultyFromWireOrClassify(rawDifficulty, persianText, options = {}) {
  const wire = String(rawDifficulty ?? '').trim().toUpperCase();
  if (VALID_DIFFICULTIES.has(wire)) {
    return wire;
  }
  return classifyPersianDifficulty(persianText, options).defaultDifficulty;
}

export const PersianDifficultyClassifier = {
  normalizePersian,
  matchKey,
  tokenizePersian,
  classify: classifyPersianDifficulty,
  classifyByNames: (text, entryTypeName = null, grammarRoleName = null, isNegative = false) =>
    classifyPersianDifficulty(text, { entryType: entryTypeName, grammarRole: grammarRoleName, isNegative }),
  difficultyFromWireOrClassify,
};
