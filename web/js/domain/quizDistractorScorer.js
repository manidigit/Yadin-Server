/**
 * Generic QuizDistractorScorer (semantic collision & 55/25/20 confusability).
 *
 * Delegates language-specific normalization, stemming, stop-words, and clarifiers
 * to LanguageProfile so the same scorer works across es, fa, and any future language.
 */

import { clamp } from './mathUtils.js';
import { getLanguageProfile } from './languageProfile.js';

const QUIZ_TOKEN_SPLIT = /[\s,/،؛;\-]+/;
const SEGMENT_SPLIT_REGEX = /[,،/;؛|\n]+/;
const PARENTHESIS_REGEX = /\s*\([^)]*\)|\s*\[[^\]]*\]|\s*\{[^}]*\}/g;
const WHITESPACE_REGEX = /\s+/;
const PUNCTUATION_REGEX = /[!؟?¡¿.:;؛'"«»’“”\-_~*]/g;
const REGEX_PREFIX_MI = /(^|\s)می[\s\u200c]+/g;
const REGEX_PREFIX_NEMI = /(^|\s)نمی[\s\u200c]+/g;
const REGEX_SUFFIX_EI = /[\s\u200c]+ای(?=$|[\s,،.!?])/g;
const REGEX_ZWNJ = /\u200c/g;
const PHRASE_GROUP = new Set(['PHRASE', 'IDIOM', 'COLLOCATION', 'STRUCTURE']);

const clarifierRegexCache = new Map();
const MAX_SCORER_CACHE_SIZE = 40000;
const semanticCache = new Map();
const normalizeCache = new Map();
let levPrevBuf = new Int32Array(256);
let levCurrBuf = new Int32Array(256);

function boundedCacheGet(cache, key) {
  return cache.get(key);
}

function boundedCacheSet(cache, key, value) {
  if (cache.size >= MAX_SCORER_CACHE_SIZE) {
    cache.clear();
  }
  cache.set(key, value);
  return value;
}

function getNormalizedEntry(text, languageCode = 'fa') {
  const isStr = typeof text === 'string';
  const raw = isStr ? text : String(text ?? '');
  const lang = String(languageCode || 'fa').toLowerCase();
  if (isStr) {
    const key = `${lang}\u0000${raw}`;
    const cached = boundedCacheGet(normalizeCache, key);
    if (cached) return cached;
    const normalized = getLanguageProfile(languageCode).normalizeQuiz(raw);
    const tokens = new Set(normalized.split(QUIZ_TOKEN_SPLIT).filter(Boolean));
    return boundedCacheSet(normalizeCache, key, { normalized, tokens });
  }
  const normalized = getLanguageProfile(languageCode).normalizeQuiz(raw);
  const tokens = new Set(normalized.split(QUIZ_TOKEN_SPLIT).filter(Boolean));
  return { normalized, tokens };
}

function getClarifierRegex(profile) {
  const key = profile.code;
  if (clarifierRegexCache.has(key)) return clarifierRegexCache.get(key);
  const items = profile.grammarClarifiers || [];
  if (!items.length) {
    clarifierRegexCache.set(key, null);
    return null;
  }
  const re = new RegExp(
    '(^|[\\s\\u200c,،/()\\[\\]{}:;؛\\-_!؟?¡¿."\'«»])(' +
      items.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') +
      ')(?=$|[\\s\\u200c,،/()\\[\\]{}:;؛\\-_!؟?¡¿."\'«»])',
    'g'
  );
  clarifierRegexCache.set(key, re);
  return re;
}

function setsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

function setContainsAll(sup, sub) {
  for (const x of sub) if (!sup.has(x)) return false;
  return true;
}

function setIntersectionSize(a, b) {
  let c = 0;
  for (const x of a) if (b.has(x)) c++;
  return c;
}

export const QuizDistractorScorer = {
  normalizeQuiz(text, languageCode = 'fa') {
    return getNormalizedEntry(text, languageCode).normalized;
  },

  stemPersian(word) {
    return getLanguageProfile('fa').stemToken(word);
  },

  cleanSegment(text, languageCode = 'fa') {
    const profile = getLanguageProfile(languageCode);
    let t = profile.normalizeQuiz(text);
    t = t.replace(PARENTHESIS_REGEX, ' ');
    const clarifierRe = getClarifierRegex(profile);
    if (clarifierRe) {
      t = t.replace(clarifierRe, '$1 ');
      t = t.replace(clarifierRe, '$1 ');
    }
    t = t.replace(PUNCTUATION_REGEX, ' ');
    if (profile.code === 'fa') {
      t = t.replace(REGEX_PREFIX_MI, '$1می');
      t = t.replace(REGEX_PREFIX_NEMI, '$1نمی');
      t = t.replace(REGEX_SUFFIX_EI, ' ');
      t = t.replace(REGEX_ZWNJ, ' ');
    }

    const aliases = profile.pronounAliases || {};
    const tokens = t.split(WHITESPACE_REGEX).filter(Boolean).map((token) => {
      if (Object.prototype.hasOwnProperty.call(aliases, token)) {
        return aliases[token];
      }
      return profile.stemToken(token);
    });
    return tokens.join(' ').trim();
  },

  compactString(text, languageCode = 'fa') {
    return this.cleanSegment(text, languageCode).replace(/\u200c/g, '').replace(/ /g, '');
  },

  extractSegments(text, languageCode = 'fa') {
    const parts = String(text ?? '').split(SEGMENT_SPLIT_REGEX);
    const out = [];
    for (const p of parts) {
      const cleaned = this.cleanSegment(p, languageCode);
      if (cleaned && !out.includes(cleaned)) out.push(cleaned);
    }
    const full = this.cleanSegment(text, languageCode);
    if (full && !out.includes(full)) out.push(full);
    return out;
  },

  extractContentTokens(text, languageCode = 'fa') {
    const stopWords = getLanguageProfile(languageCode).stopWords;
    const cleaned = this.cleanSegment(text, languageCode);
    return new Set(
      cleaned.split(WHITESPACE_REGEX)
        .filter((tk) => tk && !stopWords.has(tk))
    );
  },

  precomputeSemantic(text, languageCode = 'fa') {
    const isStr = typeof text === 'string';
    const raw = isStr ? text : String(text ?? '');
    const lang = String(languageCode || 'fa').toLowerCase();
    const cacheKey = isStr ? `${lang}\u0000${raw}` : null;
    if (cacheKey) {
      const cached = boundedCacheGet(semanticCache, cacheKey);
      if (cached) return cached;
    }

    const stopWords = getLanguageProfile(languageCode).stopWords;
    const normalized = this.normalizeQuiz(raw, languageCode);
    const core = this.cleanSegment(raw, languageCode);
    const compact = core.replace(/\u200c/g, '').replace(/ /g, '');
    const segs = this.extractSegments(raw, languageCode);
    const compactSegments = new Set(
      segs.map((s) => s.replace(/\u200c/g, '').replace(/ /g, '')).filter(Boolean)
    );
    const segmentTokenSets = segs.map((s) => new Set(
      s.split(WHITESPACE_REGEX)
        .filter((tk) => tk && !stopWords.has(tk))
    )).filter((st) => st.size > 0);
    const contentTokens = new Set(
      core.split(WHITESPACE_REGEX)
        .filter((tk) => tk && !stopWords.has(tk))
    );

    const out = {
      rawText: text,
      languageCode,
      normalized,
      core,
      compact,
      compactSegments,
      segmentTokenSets,
      contentTokens,
    };
    return cacheKey ? boundedCacheSet(semanticCache, cacheKey, out) : out;
  },

  arePrecomputedColliding(a, b) {
    if (a.normalized === b.normalized) return true;
    if (a.core && a.core === b.core) return true;
    if (a.compact && a.compact === b.compact) return true;
    if (a.compactSegments.size > 0 && setsEqual(a.compactSegments, b.compactSegments)) return true;

    for (const cA of a.compactSegments) {
      for (const cB of b.compactSegments) {
        if (cA === cB) return true;
        if (Math.min(cA.length, cB.length) >= 5 && (cA.includes(cB) || cB.includes(cA))) {
          return true;
        }
      }
    }

    for (const tA of a.segmentTokenSets) {
      for (const tB of b.segmentTokenSets) {
        if (setsEqual(tA, tB)) return true;
        if (setContainsAll(tB, tA) || setContainsAll(tA, tB)) return true;
        const inter = setIntersectionSize(tA, tB);
        const union = tA.size + tB.size - inter;
        if (union > 0 && inter >= 2 && (inter / union) >= 0.6) return true;
      }
    }

    if (a.contentTokens.size > 0 && b.contentTokens.size > 0) {
      if (setsEqual(a.contentTokens, b.contentTokens)) return true;
      if (setContainsAll(b.contentTokens, a.contentTokens) || setContainsAll(a.contentTokens, b.contentTokens)) return true;
      const inter = setIntersectionSize(a.contentTokens, b.contentTokens);
      const union = a.contentTokens.size + b.contentTokens.size - inter;
      if (union > 0 && inter >= 2 && (inter / union) >= 0.6) return true;
    }

    return false;
  },

  areSemanticallyColliding(textA, textB, languageCode = 'fa') {
    return this.arePrecomputedColliding(
      this.precomputeSemantic(textA, languageCode),
      this.precomputeSemantic(textB, languageCode)
    );
  },

  levenshteinSimilarity(a, b) {
    if (a === b) return 1.0;
    const rawALen = a.length;
    const rawBLen = b.length;
    if (!rawALen || !rawBLen) return 0.0;
    const maxLen = rawALen > rawBLen ? rawALen : rawBLen;
    let start = 0;
    const minLen = rawALen < rawBLen ? rawALen : rawBLen;
    while (start < minLen && a.charCodeAt(start) === b.charCodeAt(start)) start++;
    let aEnd = rawALen;
    let bEnd = rawBLen;
    while (aEnd > start && bEnd > start && a.charCodeAt(aEnd - 1) === b.charCodeAt(bEnd - 1)) {
      aEnd--;
      bEnd--;
    }
    const aLen = aEnd - start;
    const bLen = bEnd - start;
    if (aLen === 0) return 1.0 - clamp(bLen / maxLen, 0.0, 1.0);
    if (bLen === 0) return 1.0 - clamp(aLen / maxLen, 0.0, 1.0);

    if (bLen + 1 > levPrevBuf.length) {
      const nextCap = Math.max(bLen + 1, levPrevBuf.length * 2);
      levPrevBuf = new Int32Array(nextCap);
      levCurrBuf = new Int32Array(nextCap);
    }
    let prev = levPrevBuf;
    let curr = levCurrBuf;
    for (let j = 0; j <= bLen; j++) prev[j] = j;
    for (let i = 0; i < aLen; i++) {
      const chA = a.charCodeAt(start + i);
      curr[0] = i + 1;
      for (let j = 0; j < bLen; j++) {
        const sub = prev[j] + (chA === b.charCodeAt(start + j) ? 0 : 1);
        const del = prev[j + 1] + 1;
        const ins = curr[j] + 1;
        curr[j + 1] = del < ins ? (del < sub ? del : sub) : (ins < sub ? ins : sub);
      }
      const tmp = prev;
      prev = curr;
      curr = tmp;
    }
    const dist = prev[bLen];
    return 1.0 - clamp(dist / maxLen, 0.0, 1.0);
  },

  quizLexicalSimilarity(a, b, languageCode = 'fa') {
    const entryA = getNormalizedEntry(a, languageCode);
    const entryB = getNormalizedEntry(b, languageCode);
    const normA = entryA.normalized;
    const normB = entryB.normalized;
    if (normA === normB) return 1.0;
    const tA = entryA.tokens;
    const tB = entryB.tokens;
    let tokenSim;
    if (tA.size === 0 && tB.size === 0) tokenSim = 1.0;
    else if (tA.size === 0 || tB.size === 0) tokenSim = 0.0;
    else {
      const inter = setIntersectionSize(tA, tB);
      tokenSim = inter / (tA.size + tB.size - inter);
    }
    const levSim = this.levenshteinSimilarity(normA, normB);
    return clamp(tokenSim * 0.5 + levSim * 0.5, 0.0, 1.0);
  },

  entryTypeSimilarity(a, b) {
    if (a === b) return 1.0;
    if (PHRASE_GROUP.has(a) && PHRASE_GROUP.has(b)) return 0.9;
    if ((a === 'WORD' && PHRASE_GROUP.has(b)) || (b === 'WORD' && PHRASE_GROUP.has(a))) return 0.35;
    if ((a === 'SENTENCE' && PHRASE_GROUP.has(b)) || (b === 'SENTENCE' && PHRASE_GROUP.has(a))) return 0.35;
    return 0.0;
  },

  calculateConfusability({
    correctAnswer,
    candidateText,
    languageCode = 'fa',
    correctCategory = null,
    candidateCategory = null,
    correctEntryType = 'WORD',
    candidateEntryType = 'WORD',
    sameCategoryOverride = null,
  }) {
    const lexSim = this.quizLexicalSimilarity(correctAnswer, candidateText, languageCode);
    const catMatch = sameCategoryOverride !== null
      ? (sameCategoryOverride ? 1.0 : 0.0)
      : (candidateCategory !== null && candidateCategory === correctCategory ? 1.0 : 0.0);
    const typeMatch = this.entryTypeSimilarity(correctEntryType, candidateEntryType);
    return clamp(lexSim * 0.55 + catMatch * 0.25 + typeMatch * 0.20, 0.0, 1.0);
  },

  rankCandidatesByLevel(quizLevel, candidates, scoreSelector, repeatPenaltySelector = () => 0.0) {
    const copy = [...candidates];
    if (quizLevel === 'BEGINNER') {
      return copy.sort((a, b) => (scoreSelector(a) + repeatPenaltySelector(a)) - (scoreSelector(b) + repeatPenaltySelector(b)));
    }
    if (quizLevel === 'PROFESSIONAL') {
      return copy.sort((a, b) => (scoreSelector(b) - repeatPenaltySelector(b)) - (scoreSelector(a) - repeatPenaltySelector(a)));
    }
    return copy.sort((a, b) =>
      (Math.abs(scoreSelector(a) - 0.52) + repeatPenaltySelector(a))
      - (Math.abs(scoreSelector(b) - 0.52) + repeatPenaltySelector(b))
    );
  },
};
