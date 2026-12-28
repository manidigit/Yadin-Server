/**
 * Pure entry cleaners, translation-overlap matchers, tone/spelling heuristics,
 * and concept part extractors shared by the library audit pipeline.
 */

import {
  canonicalKey,
  cleanText,
  hasLatin,
  hasPersian,
  normalizeSpanishPunctuation,
  persianDedupeKey,
  splitPairDetailed,
  splitTranslations,
} from './textPrimitives.js';
import {
  countDiacritics,
  isFalseSpanishGenderPair,
  isOrderedMascFemPair,
  isSpanishPhrasePluralOf,
} from './spanishMorphology.js';
import { isStrictGrammarPosTag } from './fieldValidation.js';
import { getLanguageProfile } from './languageProfile.js';

export { isStrictGrammarPosTag, persianDedupeKey };

const REGEX_PAREN_BRACKET = /^(.*?)\s*[(\[（]([^)\]）]+)[)\]）]\s*$/;
const REGEX_NUM_PREFIX = /^\s*[0-9۰-۹٠-٩]+\s*(?:[.)\-]|:|[-—])\s*/;
const REGEX_BULLET_PREFIX = /^[-—*•#»«➜→\s]+/;
const REGEX_WHITESPACE = /\s+/g;
const REGEX_PAREN_BLOCK = /[(\[（«][^)\]）»]*[)\]）»]/g;
const REGEX_PERSIAN_NON_ALNUM = /[\u200C\u200F\u200E\s\-_،,.;؛:!؟?()[\]«»"'/\\]+/g;

export const SUBJECT_PRONOUN_PREFIXES = new Set([
  'yo', 'tu', 'el', 'ella', 'usted',
  'nosotros', 'nosotras', 'vosotros', 'vosotras',
  'ellos', 'ellas', 'ustedes',
]);

export const SPANISH_DIACRITICAL_TILDE_KEYS = new Set([
  'que', 'como', 'cuando', 'donde', 'adonde',
  'cual', 'cuales', 'quien', 'quienes',
  'cuanto', 'cuanta', 'cuantos', 'cuantas',
  'si', 'mas', 'aun', 'de', 'se', 'tu', 'mi', 'el', 'te', 'solo',
]);

const STAGE_RANK = {
  LEARNED: 4,
  MONTHLY: 3,
  WEEKLY: 2,
  DAILY: 1,
};

function stableTextHash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

export function conceptAuditSignature(conceptId, word) {
  const norm = cleanText(word || '').toLowerCase();
  return `${conceptId}:${stableTextHash(norm)}`;
}

export function isAuditItemDismissed(conceptId, word, dismissedSet) {
  if (!(dismissedSet instanceof Set) || dismissedSet.size === 0) return false;
  if (dismissedSet.has(conceptId)) return true;
  if (dismissedSet.has(conceptAuditSignature(conceptId, word))) return true;
  return false;
}

export function stripNumberingAndBullets(s) {
  const withoutNum = String(s || '').replace(REGEX_NUM_PREFIX, '').trim();
  return withoutNum.replace(REGEX_BULLET_PREFIX, '').trim();
}

export function stripSurroundingQuotes(s) {
  let res = String(s || '').trim();
  if (
    (res.startsWith('"') && res.endsWith('"'))
    || (res.startsWith("'") && res.endsWith("'"))
    || (res.startsWith('«') && res.endsWith('»'))
    || (res.startsWith('“') && res.endsWith('”'))
  ) {
    if (res.length >= 2) {
      res = res.slice(1, -1).trim();
    }
  }
  return res;
}

export function cleanAndExtractWord(originalSource) {
  let text = String(originalSource || '').trim();
  const modifications = [];
  const extractedTranslations = [];
  const extractedNotes = [];

  if (text.includes('\n') || text.includes('\r')) {
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
      .split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length >= 2) {
      text = lines[0];
      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        if (hasPersian(line)) {
          extractedTranslations.push(...splitTranslations(line));
          modifications.push(`استخراج ترجمه فارسی از سطر بعدی (${line})`);
        } else {
          extractedNotes.push(`متن اضافی سطر بعدی: ${line}`);
          modifications.push(`انتقال سطر اضافی به یادداشت (${line})`);
        }
      }
    }
  }

  const normalized = cleanText(text);
  if (normalized !== text) {
    text = normalized;
    modifications.push('حذف کاراکترهای نامرئی و استانداردسازی فاصله');
  }

  const strippedNum = stripNumberingAndBullets(text);
  if (strippedNum && strippedNum !== text) {
    modifications.push('حذف شماره‌گذاری یا علامت آغازین');
    text = strippedNum;
  }

  const strippedQuotes = stripSurroundingQuotes(text);
  if (strippedQuotes && strippedQuotes !== text) {
    modifications.push('حذف گیومه یا نشانه‌های نقل‌قول');
    text = strippedQuotes;
  }

  const prePunct = normalizeSpanishPunctuation(text);
  if (prePunct !== text) {
    modifications.push('اصلاح نشانه‌گذاری اسپانیایی');
    text = prePunct;
  }

  const pair = splitPairDetailed(text);
  if (pair && pair.first && pair.second) {
    const left = pair.first.trim();
    const right = pair.second.trim();
    if (left && right) {
      text = left;
      if (hasPersian(right)) {
        extractedTranslations.push(...splitTranslations(right));
        modifications.push(`جداسازی ترجمه چسبیده به واژه (${right})`);
      } else {
        extractedNotes.push(`توضیح جداشده: ${right}`);
        modifications.push(`انتقال متن دوم به یادداشت (${right})`);
      }
    }
  }

  for (let loop = 0; loop < 5; loop++) {
    const m = text.match(REGEX_PAREN_BRACKET);
    if (!m) break;
    const main = m[1].trim();
    const inside = m[2].trim();
    if (!main || !inside) break;
    if (hasPersian(inside)) {
      text = main;
      extractedTranslations.push(...splitTranslations(inside));
      modifications.push(`استخراج ترجمه فارسی داخل پرانتز (${inside})`);
    } else if (isStrictGrammarPosTag(inside)) {
      text = main;
      extractedNotes.push(`نقش/توضیح: ${inside}`);
      modifications.push(`انتقال توضیحات داخل پرانتز به یادداشت (${inside})`);
    } else {
      break;
    }
  }

  if (hasLatin(text) && hasPersian(text)) {
    let firstFa = -1;
    let lastFa = -1;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if ((code >= 0x0600 && code <= 0x06FF) || (code >= 0x0750 && code <= 0x077F) || (code >= 0x08A0 && code <= 0x08FF)) {
        if (firstFa === -1) firstFa = i;
        lastFa = i;
      }
    }
    if (firstFa !== -1 && lastFa !== -1) {
      let start = firstFa;
      let end = lastFa + 1;
      while (start > 0 && /[\s\-(\d]/.test(text[start - 1])) start--;
      while (end < text.length && /[\s\-)\dVv]/.test(text[end])) end++;
      const persianPart = text.slice(start, end).trim();
      const remaining = `${text.slice(0, start)} ${text.slice(end)}`.trim().replace(REGEX_WHITESPACE, ' ');
      if (persianPart && remaining) {
        text = remaining;
        extractedTranslations.push(...splitTranslations(persianPart));
        modifications.push(`تفکیک متن فارسی متداخل (${persianPart})`);
      }
    }
  }

  const postPunct = normalizeSpanishPunctuation(text);
  if (postPunct !== text) {
    if (!modifications.includes('اصلاح نشانه‌گذاری اسپانیایی')) {
      modifications.push('اصلاح نشانه‌گذاری اسپانیایی');
    }
    text = postPunct;
  }

  text = cleanText(text);
  const finalSource = text || String(originalSource || '').trim();
  const uniqTrans = Array.from(new Set(extractedTranslations.filter(Boolean)));
  const uniqNotes = Array.from(new Set(extractedNotes.filter(Boolean)));
  const wasModified = finalSource !== String(originalSource || '').trim()
    || uniqTrans.length > 0
    || uniqNotes.length > 0;

  return {
    cleanSourceText: finalSource,
    extractedTranslations: uniqTrans,
    extractedNotes: uniqNotes,
    wasModified,
    modifications,
  };
}

export function hasPersianTranslationOverlap(transA, transB, secondaryLang = 'fa') {
  const atomicA = splitTranslations((transA || []).join('، '));
  const atomicB = splitTranslations((transB || []).join('، '));
  if (atomicA.length === 0 || atomicB.length === 0) return false;

  const keysA = new Set(atomicA.map((s) => persianDedupeKey(s.replace(REGEX_PAREN_BLOCK, ''))).filter(Boolean));
  const keysB = new Set(atomicB.map((s) => persianDedupeKey(s.replace(REGEX_PAREN_BLOCK, ''))).filter(Boolean));

  for (const k of keysA) {
    if (keysB.has(k)) return true;
  }

  const derivational = new Set(['دان', 'ستان', 'گر', 'بان', 'چی', 'کار', 'مند', 'ور']);
  const pluralSuffixes = new Set(['ها', 'های', 'ات', 'ان']);
  for (const a of keysA) {
    for (const b of keysB) {
      if (a === b || a.startsWith(b) || b.startsWith(a)) return true;
      if (a.length >= 5 && b.length >= 5) {
        const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
        if (longer.startsWith(shorter)) {
          const rem = longer.slice(shorter.length);
          if (rem === 'ی' || derivational.has(rem) || pluralSuffixes.has(rem) || rem.length <= 4) return true;
        }
      }
    }
  }

  const profileStopWords = getLanguageProfile(secondaryLang).stopWords;
  const toTokens = (arr) => new Set(
    arr
      .flatMap((s) => s.replace(REGEX_PAREN_BLOCK, '').split(REGEX_PERSIAN_NON_ALNUM))
      .map((t) => persianDedupeKey(t))
      .filter((t) => t.length >= 3 && !profileStopWords.has(t) && t !== 'شدن' && t !== 'کردن' && t !== 'بودن' && t !== 'داشتن')
  );
  const tokensA = toTokens(atomicA);
  const tokensB = toTokens(atomicB);
  if (tokensA.size > 0 && tokensB.size > 0) {
    for (const t of tokensA) {
      if (tokensB.has(t)) return true;
    }
    if (tokensA.size >= 2 && tokensB.size >= 2) {
      let shared = 0;
      for (const t of tokensA) if (tokensB.has(t)) shared++;
      const minTokens = Math.min(tokensA.size, tokensB.size);
      if (shared >= 2 || (minTokens >= 2 && shared / minTokens >= 0.5)) return true;
    }
  }
  return false;
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array(b.length + 1);
  for (let i = 0; i < a.length; i++) {
    curr[0] = i + 1;
    for (let j = 0; j < b.length; j++) {
      const cost = a[i] === b[j] ? 0 : 1;
      curr[j + 1] = Math.min(curr[j] + 1, prev[j + 1] + 1, prev[j] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

const SPANISH_DISTINCT_NEAR_SPELLING_PAIRS = new Set([
  'factura:factor', 'factor:factura',
  'material:materia', 'materia:material',
  'luz de freno:luz de frenado', 'luz de frenado:luz de freno',
  'disculpa:disculpe', 'disculpe:disculpa',
  'senal:sena', 'sena:senal',
  'alli:alla', 'alla:alli',
  'bueno:buen', 'buen:bueno',
  'diferencial:diferencia', 'diferencia:diferencial',
  'empuje:empujon', 'empujon:empuje',
  'imperio:imperial', 'imperial:imperio',
  'portal:portada', 'portada:portal',
  'egoista:egoismo', 'egoismo:egoista',
  'cabello:cabellera', 'cabellera:cabello',
  'isla:isleta', 'isleta:isla',
  'pasaje:paso', 'paso:pasaje',
  'anda:andale', 'andale:anda',
  'suponemos:supongo', 'supongo:suponemos',
  'perdon:perdone', 'perdone:perdon',
  'cruce:crucero', 'crucero:cruce',
  'compania:companero', 'companero:compania',
  'cuanto:cuan', 'cuan:cuanto',
  'comision:comite', 'comite:comision',
  'bolso:bolsa', 'bolsa:bolso',
  'parada:paradero', 'paradero:parada',
  'excepcion:excepto', 'excepto:excepcion',
  'que malo:que mal', 'que mal:que malo',
  'distinta:distintivo', 'distintivo:distinta',
  'escalera:escalon', 'escalon:escalera',
  'inocente:inocencia', 'inocencia:inocente',
  'nave:navio', 'navio:nave',
  'montana:monte', 'monte:montana',
  'carro:carreta', 'carreta:carro',
  'coro:coral', 'coral:coro',
  'celestial:celeste', 'celeste:celestial',
  'prado:pradera', 'pradera:prado'
]);

export function areSpanishNearSpellingVariants(keyA, keyB) {
  const a = (keyA || '').trim().toLowerCase();
  const b = (keyB || '').trim().toLowerCase();
  if (!a || !b || a === b) return false;
  if (a.length < 4 || b.length < 4) return false;
  if (Math.abs(a.length - b.length) > 2) return false;
  if (isFalseSpanishGenderPair(a, b)) return false;
  if (SPANISH_DISTINCT_NEAR_SPELLING_PAIRS.has(`${a}:${b}`)) return false;
  if (a === `${b}se` || b === `${a}se`) return false;

  const wordsA = a.split(REGEX_WHITESPACE);
  const wordsB = b.split(REGEX_WHITESPACE);
  if (wordsA.length !== wordsB.length) return false;
  if (a[0] !== b[0]) return false;

  const minLen = Math.min(a.length, b.length);
  let commonPrefix = 0;
  while (commonPrefix < minLen && a[commonPrefix] === b[commonPrefix]) {
    commonPrefix++;
  }
  const minPrefix = minLen <= 5 ? minLen - 1 : minLen - 2;
  if (commonPrefix < minPrefix) return false;

  const dist = levenshtein(a, b);
  const maxAllowed = minLen <= 5 ? 1 : 2;
  return dist >= 1 && dist <= maxAllowed;
}

export function hasGroupTranslationOverlap(items) {
  if (items.length <= 1) return false;
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (hasPersianTranslationOverlap(items[i].allPersian, items[j].allPersian)) return true;
    }
  }
  return false;
}

export function hasToneConflict(items) {
  const hasEllipsis = items.some((it) => it.spanishAnalysis.hasEllipsis);
  const hasExcl = items.some((it) => it.spanishAnalysis.hasExclamation);
  const hasNonExcl = items.some((it) => !it.spanishAnalysis.hasExclamation);
  const hasQuest = items.some((it) => it.spanishAnalysis.hasQuestion);
  const hasNonQuest = items.some((it) => !it.spanishAnalysis.hasQuestion);
  if (hasExcl && hasNonExcl) return true;
  if (hasQuest && hasNonQuest) return true;
  if (hasEllipsis && (hasExcl || hasQuest)) return true;
  const hasNonEllipsis = items.some((it) => !it.spanishAnalysis.hasEllipsis);
  if (hasEllipsis && hasNonEllipsis && !hasGroupTranslationOverlap(items)) return true;
  return false;
}

export function isPluralInGroup(candidate, group) {
  return group.some((other) =>
    other.concept.id !== candidate.concept.id
    && isSpanishPhrasePluralOf(candidate.spanishAnalysis, other.spanishAnalysis, candidate.allPersian)
  );
}

export function isSubjectPronounVerbDrill(item) {
  const words = item.spanishAnalysis.accentInsensitiveKey.split(/\s+/).filter(Boolean);
  return words.length >= 2 && SUBJECT_PRONOUN_PREFIXES.has(words[0]);
}

export function selectPreferredSpanishHeadword(items) {
  if (!items || items.length === 0) return '';
  const nonPlural = items.filter((it) => !isPluralInGroup(it, items));
  const pool = nonPlural.length > 0 ? nonPlural : items;

  const hasSlash = pool.some((it) => it.spanishAnalysis.isSlashDualForm);
  if (!hasSlash && pool.length >= 2) {
    let bestMascFem = null;
    for (let i = 0; i < pool.length && !bestMascFem; i++) {
      for (let j = i + 1; j < pool.length; j++) {
        const a = pool[i];
        const b = pool[j];
        if (isOrderedMascFemPair(a.spanishAnalysis, b.spanishAnalysis, a.allPersian, b.allPersian)) {
          bestMascFem = `${a.cleaned.cleanSourceText} / ${b.cleaned.cleanSourceText}`;
          break;
        }
        if (isOrderedMascFemPair(b.spanishAnalysis, a.spanishAnalysis, b.allPersian, a.allPersian)) {
          bestMascFem = `${b.cleaned.cleanSourceText} / ${a.cleaned.cleanSourceText}`;
          break;
        }
      }
    }
    if (bestMascFem) return bestMascFem;
  }

  const scored = pool.map((it) => {
    const an = it.spanishAnalysis;
    const text = it.cleaned.cleanSourceText;
    let score = 0;
    if (an.isSlashDualForm) score += 20;
    if (an.articlePrefix && an.isDefiniteArticle) score += 15;
    else if (an.articlePrefix) score += 6;
    score += countDiacritics(text) * 4;
    if (!text.endsWith('.')) score += 2;
    return { text, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].text;
}

export function selectPrimaryConcept(items) {
  const scoreItem = (it) => {
    const nonPlural = isPluralInGroup(it, items) ? 0 : 1;
    const stageScore = STAGE_RANK[it.learningState?.stage] || 0;
    const reps = Number(it.learningState?.sm2Repetitions || it.learningState?.fsrsReps || 0);
    const hasDefArt = it.spanishAnalysis.articlePrefix && it.spanishAnalysis.isDefiniteArticle ? 1 : 0;
    const created = Number(it.concept.clientCreatedAt || it.concept.createdAt || 0);
    return [nonPlural, stageScore, reps, hasDefArt, -created];
  };

  return items.reduce((best, curr) => {
    const a = scoreItem(curr);
    const b = scoreItem(best);
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return a[i] > b[i] ? curr : best;
    }
    return best;
  }, items[0]);
}

export function mergeNoteChunks(chunks) {
  const seen = new Set();
  const lines = [];
  for (const raw of chunks) {
    if (!raw) continue;
    for (const part of String(raw).split('\n')) {
      const cleaned = cleanText(part);
      if (!cleaned) continue;
      const k = canonicalKey(cleaned);
      if (!seen.has(k)) {
        seen.add(k);
        lines.push(cleaned);
      }
    }
  }
  return lines.length > 0 ? lines.join('\n') : null;
}

export function extractConceptParts(concept, primaryLang = null, secondaryLang = null) {
  const contents = Array.isArray(concept?.contents) ? concept.contents : [];
  const promptCode = getLanguageProfile(primaryLang || concept?.languageCode || 'es').code;
  const answerCode = getLanguageProfile(secondaryLang || (promptCode === 'fa' ? 'es' : 'fa')).code;

  const esRows = contents
    .filter((c) => c.languageCode === promptCode)
    .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0));
  const faRows = contents
    .filter((c) => c.languageCode === answerCode)
    .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0));
  const otherRows = contents.filter((c) => c.languageCode !== promptCode && c.languageCode !== answerCode);
  const primaryEs = esRows[0]?.text || contents[0]?.text || '';
  const allFaTexts = faRows.map((r) => r.text).filter(Boolean);
  const existingNotes = contents.map((r) => r.note).filter((n) => typeof n === 'string' && n.trim() !== '');
  const catIds = Array.isArray(concept?.categoryIds) && concept.categoryIds.length > 0
    ? [...concept.categoryIds]
    : (concept?.categoryId ? [concept.categoryId] : []);
  return { esRows, faRows, otherRows, primaryEs, allFaTexts, existingNotes, catIds, promptCode, answerCode };
}
