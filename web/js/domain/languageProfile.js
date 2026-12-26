/**
 * Language-agnostic and direction-agnostic strategy registry for Yadin.
 *
 * Core algorithms (review, quiz scoring, difficulty, word edit/merge, audit)
 * operate on LanguageProfile + DirectionPair instead of hardcoding es/fa rules.
 */

const WHITESPACE_RE = /\s+/g;

const PERSIAN_STOP_WORDS = new Set([
  'و', 'یا', 'به', 'در', 'از', 'با', 'برای', 'تا', 'که', 'را', 'یک', 'این', 'آن', 'است', 'هست', 'شد', 'بود',
  'من', 'تو', 'او', 'ما', 'شما', 'آنها', 'اینها', 'ایشان', 'وی', 'خود', 'چه', 'کدام', 'کی', 'کجا', 'چرا', 'چگونه', 'چطور',
]);

const PERSIAN_NOUN_SUFFIXES = [
  'هایمان', 'هایتان', 'هایشان', 'هایم', 'هایت', 'هایش', 'های', 'ها',
  'ترین', 'تر', 'ایی', 'ای', 'ات', 'ان', 'ی',
];

const PERSIAN_GRAMMAR_CLARIFIERS = [
  'برای مونث', 'برای مؤنث', 'برای مذکر',
  'غیررسمی', 'غیر رسمی', 'رسمی',
  'حالت امری', 'زمان گذشته', 'زمان حال', 'زمان اینده', 'زمان آینده',
  'مونث', 'مؤنث', 'مذکر', 'جمع', 'مفرد',
  'محترمانه', 'عامیانه', 'صفت', 'اسم', 'فعل', 'قید', 'اصطلاح',
];

const PERSIAN_PRONOUN_ALIASES = Object.freeze({
  شماها: 'شما',
  شمایان: 'شما',
  آنها: 'آنها',
  'آن‌ها': 'آنها',
  اونها: 'آنها',
  ایشان: 'آنها',
  ایشون: 'آنها',
  اینها: 'اینها',
  'این‌ها': 'اینها',
  اینا: 'اینها',
  ماها: 'ما',
  توها: 'تو',
});

export function normalizeGenericLowerTrimmed(text) {
  return String(text ?? '').trim().toLowerCase().replace(WHITESPACE_RE, ' ');
}

export function stripDiacriticsGeneric(text) {
  return normalizeGenericLowerTrimmed(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC');
}

export function normalizePersianChars(text, { foldAlefMadda = false } = {}) {
  let out = String(text ?? '')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .trim()
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/ۀ/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/إ/g, 'ا')
    .replace(/أ/g, 'ا')
    .replace(/ئ/g, 'ی')
    .replace(WHITESPACE_RE, ' ');
  if (foldAlefMadda) {
    out = out.replace(/آ/g, 'ا');
  }
  return out;
}

export function stemPersianToken(word) {
  let w = String(word ?? '').replace(/\u200c/g, '').trim();
  if (w.length <= 3) return w;
  let changed = true;
  while (changed && w.length > 3) {
    changed = false;
    for (const s of PERSIAN_NOUN_SUFFIXES) {
      if (w.length > s.length + 2 && w.endsWith(s)) {
        w = w.slice(0, w.length - s.length);
        changed = true;
        break;
      }
    }
  }
  return w;
}

const DEFAULT_FALLBACK_PROFILE = Object.freeze({
  code: 'generic',
  script: 'LATIN',
  rtl: false,
  stopWords: new Set(),
  grammarClarifiers: [],
  pronounAliases: Object.freeze({}),
  normalizeLowerTrimmed: normalizeGenericLowerTrimmed,
  foldForComparison: stripDiacriticsGeneric,
  normalizeQuiz: stripDiacriticsGeneric,
  stemToken: (token) => String(token ?? '').trim(),
});

const SPANISH_PROFILE = Object.freeze({
  code: 'es',
  script: 'LATIN',
  rtl: false,
  stopWords: new Set(['el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'y', 'o', 'en', 'a', 'por', 'para', 'con']),
  grammarClarifiers: [],
  pronounAliases: Object.freeze({}),
  normalizeLowerTrimmed: normalizeGenericLowerTrimmed,
  foldForComparison: stripDiacriticsGeneric,
  normalizeQuiz: stripDiacriticsGeneric,
  stemToken: (token) => String(token ?? '').trim(),
});

const PERSIAN_PROFILE = Object.freeze({
  code: 'fa',
  script: 'PERSIAN',
  rtl: true,
  stopWords: PERSIAN_STOP_WORDS,
  grammarClarifiers: PERSIAN_GRAMMAR_CLARIFIERS,
  pronounAliases: PERSIAN_PRONOUN_ALIASES,
  normalizeLowerTrimmed: (text) => normalizePersianChars(text, { foldAlefMadda: false }),
  foldForComparison: (text) => normalizePersianChars(text, { foldAlefMadda: true }).replace(/\u200c/g, ' ').replace(WHITESPACE_RE, ' ').trim(),
  normalizeQuiz: (text) => normalizePersianChars(text, { foldAlefMadda: true }),
  stemToken: stemPersianToken,
});

const registry = new Map([
  ['es', SPANISH_PROFILE],
  ['fa', PERSIAN_PROFILE],
]);

export function registerLanguageProfile(profile) {
  if (!profile || !profile.code) {
    throw new TypeError('LanguageProfile must include a non-empty code.');
  }
  const code = String(profile.code).trim().toLowerCase();
  registry.set(code, Object.freeze({
    ...DEFAULT_FALLBACK_PROFILE,
    ...profile,
    code,
  }));
}

export function getLanguageProfile(languageCode) {
  const normalized = String(languageCode ?? '').trim().toLowerCase().split(/[-_]/)[0];
  if (!normalized) return DEFAULT_FALLBACK_PROFILE;
  if (registry.has(normalized)) return registry.get(normalized);
  return Object.freeze({ ...DEFAULT_FALLBACK_PROFILE, code: normalized });
}

export function resolveDirectionPair(mode = 'NORMAL', primaryLang = 'es', secondaryLang = 'fa') {
  const normMode = String(mode ?? 'NORMAL').trim().toUpperCase();
  const primary = String(primaryLang ?? 'es').trim().toLowerCase();
  const secondary = String(secondaryLang ?? 'fa').trim().toLowerCase();
  if (normMode === 'REVERSE') {
    return Object.freeze({ mode: 'REVERSE', promptLang: secondary, answerLang: primary });
  }
  return Object.freeze({ mode: 'NORMAL', promptLang: primary, answerLang: secondary });
}

/**
 * Generic, language-agnostic content merge used when editing/updating a concept.
 * Preserves contents belonging to untouched languages and retains an existing note
 * when the incoming replacement leaves its note blank.
 */
export function mergeConceptContents(existingContents = [], incomingContents = []) {
  const byKey = new Map();
  const keyOf = (row) => `${String(row.languageCode || '').toLowerCase()}:${Number(row.translationIndex ?? 0)}`;

  for (const row of existingContents) {
    if (!row || !row.languageCode) continue;
    byKey.set(keyOf(row), { ...row });
  }

  for (const row of incomingContents) {
    if (!row || !row.languageCode) continue;
    const key = keyOf(row);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...row });
      continue;
    }
    const incomingNote = typeof row.note === 'string' ? row.note.trim() : '';
    const prevNote = typeof prev.note === 'string' ? prev.note.trim() : '';
    byKey.set(key, {
      ...prev,
      ...row,
      note: incomingNote || prevNote || null,
    });
  }

  return Array.from(byKey.values());
}

export const LanguageRegistry = Object.freeze({
  register: registerLanguageProfile,
  get: getLanguageProfile,
  resolveDirectionPair,
  mergeConceptContents,
});
