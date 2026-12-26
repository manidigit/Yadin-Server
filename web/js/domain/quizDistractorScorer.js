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
    return getLanguageProfile(languageCode).normalizeQuiz(text);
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
    const stopWords = getLanguageProfile(languageCode).stopWords;
    const normalized = this.normalizeQuiz(text, languageCode);
    const core = this.cleanSegment(text, languageCode);
    const compact = core.replace(/\u200c/g, '').replace(/ /g, '');
    const segs = this.extractSegments(text, languageCode);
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

    return { rawText: text, languageCode, normalized, core, compact, compactSegments, segmentTokenSets, contentTokens };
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
    if (!a.length || !b.length) return 0.0;
    let prev = new Int32Array(b.length + 1);
    let curr = new Int32Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 0; i < a.length; i++) {
      curr[0] = i + 1;
      for (let j = 0; j < b.length; j++) {
        const sub = prev[j] + (a[i] === b[j] ? 0 : 1);
        curr[j + 1] = Math.min(prev[j + 1] + 1, curr[j] + 1, sub);
      }
      const tmp = prev;
      prev = curr;
      curr = tmp;
    }
    const dist = prev[b.length];
    return 1.0 - clamp(dist / Math.max(a.length, b.length), 0.0, 1.0);
  },

  quizLexicalSimilarity(a, b, languageCode = 'fa') {
    const normA = this.normalizeQuiz(a, languageCode);
    const normB = this.normalizeQuiz(b, languageCode);
    if (normA === normB) return 1.0;
    const tA = new Set(normA.split(QUIZ_TOKEN_SPLIT).filter(Boolean));
    const tB = new Set(normB.split(QUIZ_TOKEN_SPLIT).filter(Boolean));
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
