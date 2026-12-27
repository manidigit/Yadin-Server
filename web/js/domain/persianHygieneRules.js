/**
 * Shared constants, curated semantic ZWNJ rules, normalization helpers, and
 * duplicate-label formatting for the unified Persian (`fa`) hygiene engine.
 * Contract source of truth: `tests/fixtures/unified_library_audit_contract.json`
 * (mirrored identically in `android-reference/.../PersianHygieneEngine.kt`).
 *
 * Pure ES module with zero DOM dependencies so it runs identically in browsers and Node tests.
 */

export const ZWNJ = '\u200C';
export const ZWSP = '\u200B';

export const PersianStatus = Object.freeze({
  CLEAN: 'CLEAN',
  AMBIGUOUS_COMPOUND_HOLD: 'AMBIGUOUS_COMPOUND_HOLD',
  REJECTED_NOISE: 'REJECTED_NOISE',
});

export const PersianRejectionReason = Object.freeze({
  EMPTY_OR_PUNCT_ONLY: 'EMPTY_OR_PUNCT_ONLY',
  SQL_FRAGMENT: 'SQL_FRAGMENT',
  SPANISH_PROSE_OR_LATIN: 'SPANISH_PROSE_OR_LATIN',
  GRAMMAR_META_EXPLANATION: 'GRAMMAR_META_EXPLANATION',
});

export const ZwnjVerdict = Object.freeze({
  AUTO_MERGE: 'AUTO_MERGE',
  KEEP_SEPARATE: 'KEEP_SEPARATE',
  MANUAL_REVIEW: 'MANUAL_REVIEW',
});

export const COMPOUND_DELIMITERS = ['،', ',', '/', '؛', ';'];

export const SQL_NOISE_PATTERNS = [
  /\b(SELECT|INSERT|UPDATE|DELETE|WHERE|FROM|JOIN|VALUES|INTO|COALESCE|HEX|CAST|BINARY)\b/i,
  /[`]|\/\*|\*\/|:=|<>/,
  /^[\s«»"'()[\]—–\-.,،؛:/؟?!]+$/,
  /^[»«]\s*\S{0,8}\s*[«»]?$/,
  /^\S{1,6}\s+[«»]$/,
  /^[«»]\s+\S{1,6}$/,
  /^»\s*\S{1,12}\s*«$/,
];

// Real leaked editorial / prompt noise observed in catalog audits
export const EDITORIAL_NOISE_SUBSTRINGS = Object.freeze([
  'در ادامه، معانی فارسی هر یک از خطوط اسپانیایی',
  'معانی فارسی هر یک از خطوط اسپانیایی',
  'به صورت خط‌به‌خط آورده شده است',
]);

export const STRICT_META_MARKERS = [
  'فرم جمع:', 'شکل جمع:', 'توضیح:', 'نکته:', 'مثال:',
  'معنی اول:', 'معنی دوم:',
];

export const SAFE_NOTE_KEYWORDS = new Set([
  'مذکر', 'مؤنث', 'مونث', 'جمع', 'مفرد', 'رسمی', 'محاوره', 'محاوره‌ای',
  'عامیانه', 'ادبی', 'مؤدبانه', 'مودبانه', 'صمیمی', 'قدیمی', 'اسپانیا', 'آمریکای لاتین',
  'پزشکی', 'حقوقی', 'رانندگی', 'فنی', 'ورزشی', 'مجازاً', 'مثال', 'اسم', 'فعل', 'صفت', 'قید',
]);

/**
 * Curated AI-supervised semantic ZWNJ decisions matching
 * `tests/fixtures/unified_library_audit_contract.json`.
 */
export const CURATED_ZWNJ_RULES = Object.freeze({
  باقیمانده: Object.freeze({
    zwnjCollapsedKey: 'باقیمانده',
    verdict: ZwnjVerdict.AUTO_MERGE,
    canonicalForm: 'باقی‌مانده',
    rationale: 'هم‌معنا (remainder / residue: el resto, el residuo) — استاندارد نیم‌فاصله',
  }),
  روبهرو: Object.freeze({
    zwnjCollapsedKey: 'روبهرو',
    verdict: ZwnjVerdict.AUTO_MERGE,
    canonicalForm: 'روبه‌رو',
    rationale: 'یک کلمه یکسان (delante, frente, opuesto, frontero) — اختلاف فقط در نیم‌فاصله',
  }),
  صاحبخانه: Object.freeze({
    zwnjCollapsedKey: 'صاحبخانه',
    verdict: ZwnjVerdict.AUTO_MERGE,
    canonicalForm: 'صاحب‌خانه',
    rationale: 'هم‌معنا (landlord / homeowner: dueño, casero, propietario) — استاندارد نیم‌فاصله',
  }),
  گواهینامهرانندگی: Object.freeze({
    zwnjCollapsedKey: 'گواهینامهرانندگی',
    verdict: ZwnjVerdict.AUTO_MERGE,
    canonicalForm: 'گواهی‌نامه رانندگی',
    rationale: "هم‌معنا (driver's license: carnet, permiso de conducir) — استاندارد نیم‌فاصله",
  }),
  پاسخگو: Object.freeze({
    zwnjCollapsedKey: 'پاسخگو',
    verdict: ZwnjVerdict.KEEP_SEPARATE,
    canonicalForm: null,
    rationale: 'تفاوت معنایی واقعی: پاسخگو (شخص مسئول / el responsable) در برابر پاسخ‌گو (تلفن پیام‌گیر / el contestador)',
  }),
});

export const SAFE_LATIN_ACRONYMS = new Set([
  'gps', 'usb', 'abs', 'dgt', 'tv', 'esp', 'led', 'pin', 'vip', 'pdf',
  'sms', 'wi-fi', 'wifi', 'bluetooth', 'covid', 'itv', 'vmp', 'gap', 'ivtm',
  'mma', 'a1', 'a2', 'b1', 'b2', 'c1', 'c2', 'co2', 'km', 'km/h', 'euro',
  'n1', 'm1', 'm2', 'm3', 'dna', 'rna', 'pc', 'dvd', 'cd', 'mp3', 'hdmi',
  'sim', 'atm', 'vat', 'iva', 'dni', 'nie', 'iban', 'url', 'http', 'https',
  'ok', 'am', 'pm', 'cm', 'mm', 'kg', 'mg', 'ml', 'db', 'kw', 'rpm', 'hz',
  'uv', 'ir', 'iq', 'eq', 'hd', '4k', '3d', '2d', 'ai', 'app', 'email', 'e-mail',
  'ph', 'b', 'd',
]);

export const TRAILING_PAREN_REGEX = /^(.+?)\s*\(([^()]{1,120})\)\s*$/;
export const PAREN_BLOCK_REGEX = /\([^()]*\)/g;
export const LATIN_TOKEN_REGEX = /[A-Za-z\u00C0-\u00FF][A-Za-z0-9\u00C0-\u00FF/-]*/g;
export const LATIN_RUN_REGEX = /(?:[A-Za-z\u00C0-\u00FF]{2,}\s+){2,}[A-Za-z\u00C0-\u00FF]{2,}/;
export const PERSIAN_CHAR_REGEX = /[\u0600-\u06FF]/;
export const DIACRITICS_REGEX = /[\u064B-\u065F\u0670]/g;
export const MULTI_ZWNJ_REGEX = new RegExp(`${ZWNJ}+`, 'g');
export const WHITESPACE_REGEX = /\s+/g;
export const AFFIX_MI_REGEX = /(^|\s)(ن?می)[\u200C\s]?([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,})/g;
export const AFFIX_SUFFIX_REGEX = /([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,})[\u200C\s]?(های|ها|ترین|تر)(?=\s|$)/g;
export const INVISIBLE_CTRL_REGEX = /[\u200B\u200E\u200F\uFEFF]/g;
export const MULTI_ZWNJ_OR_EDGE_ZWNJ_REGEX = new RegExp(`(^${ZWNJ}|${ZWNJ}$|${ZWNJ}{2,})`);
export const EXTRA_SPACE_REGEX = /(\s{2,}|[\r\n\t]|^\s+|\s+$)/;
export const ARABIC_LETTER_REGEX = /[\u064A\u0649\u0643\u0629]/;
export const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export const STAGE_RANK = { LEARNED: 4, MONTHLY: 3, WEEKLY: 2, DAILY: 1 };

export function toPersianDigits(num) {
  return String(num).replace(/\d/g, (d) => FA_DIGITS[Number(d)] ?? d);
}

export function stableHashCode(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return h;
}

export function normalizePersianDisplay(text) {
  const raw = text == null ? '' : String(text);
  let s = raw
    .normalize('NFC')
    .replaceAll(ZWSP, '')
    .replaceAll('\u200E', '')
    .replaceAll('\u200F', '')
    .replaceAll('\uFEFF', '')
    .replaceAll('\r', ' ')
    .replaceAll('\n', ' ')
    .replaceAll('\t', ' ')
    .replaceAll('\u064A', '\u06CC')
    .replaceAll('\u0649', '\u06CC')
    .replaceAll('\u0643', '\u06A9')
    .replaceAll('\u0629', '\u0647');
  s = s.replace(MULTI_ZWNJ_REGEX, ZWNJ);
  s = s.replace(WHITESPACE_REGEX, ' ');
  return s.replace(/^[\s\u200C]+|[\s\u200C]+$/g, '');
}

export function buildNormalizedKey(text) {
  const display = normalizePersianDisplay(text);
  const noDiacritics = display.replace(DIACRITICS_REGEX, '');
  return noDiacritics.replace(WHITESPACE_REGEX, ' ').trim();
}

/**
 * Collapses ONLY whitespace and ZWNJ after Persian char/diacritic/invisible-char normalization.
 * Preserves parentheses `()` and meaningful punctuation so parenthetical glosses like
 * `تراشیدن (چوب یا سنگ)` never collide falsely with `تراشیدن چوب یا سنگ`.
 */
export function buildZwnjCollapsedKey(text) {
  const normalized = buildNormalizedKey(text);
  return normalized.replaceAll(ZWNJ, '').replaceAll(' ', '');
}

export function buildAffixCanonicalForm(text) {
  let s = buildNormalizedKey(text);
  s = s.replace(AFFIX_MI_REGEX, (_, lead, prefix, stem) => `${lead}${prefix}${ZWNJ}${stem}`);
  s = s.replace(AFFIX_SUFFIX_REGEX, (_, stem, suffix) => `${stem}${ZWNJ}${suffix}`);
  return s;
}

export function looksLikeSafeUsageNote(note) {
  if (COMPOUND_DELIMITERS.some((ch) => note.includes(ch))) return false;
  const cleaned = buildNormalizedKey(note);
  for (const k of SAFE_NOTE_KEYWORDS) {
    if (cleaned === k || cleaned.startsWith(`${k} `)) return true;
  }
  const words = cleaned.split(' ').filter(Boolean);
  return !words.includes('یا') && words.length > 0 && words.length <= 2 && words.every((w) => SAFE_NOTE_KEYWORDS.has(w));
}

export function hasDisallowedLatinProse(outsideParens) {
  if (!outsideParens || !outsideParens.trim()) return false;
  const tokens = outsideParens.match(LATIN_TOKEN_REGEX) || [];
  if (tokens.length === 0) return false;
  const nonAcronymTokens = tokens.filter((tok) => !SAFE_LATIN_ACRONYMS.has(tok.toLowerCase()));
  if (nonAcronymTokens.length === 0) return false;
  if (LATIN_RUN_REGEX.test(outsideParens)) return true;
  let latinChars = 0;
  for (const tok of nonAcronymTokens) {
    const letters = tok.match(/[A-Za-z\u00C0-\u00FF]/g);
    latinChars += letters ? letters.length : 0;
  }
  const persianChars = (outsideParens.match(/[\u0600-\u06FF]/g) || []).length;
  return latinChars > 0 && persianChars > 0 && latinChars > persianChars;
}

export function orthographyQualityScore(text) {
  const s = text == null ? '' : String(text);
  let score = 0;
  if (s.includes(ZWNJ)) score += 4;
  if (!s.includes('\u064A') && !s.includes('\u0643') && !s.includes('\u0649')) score += 2;
  if (s === normalizePersianDisplay(s)) score += 2;
  return score;
}

export function visibleCanonicalForLabel(raw) {
  return String(raw)
    .replace(INVISIBLE_CTRL_REGEX, '')
    .replaceAll('\r', ' ')
    .replaceAll('\n', ' ')
    .replaceAll('\t', ' ')
    .replace(WHITESPACE_REGEX, ' ')
    .replace(/^[\s\u200C]+|[\s\u200C]+$/g, '')
    .replace(MULTI_ZWNJ_REGEX, ZWNJ)
    .replaceAll('\u064A', '\u06CC')
    .replaceAll('\u0649', '\u06CC')
    .replaceAll('\u0643', '\u06A9')
    .replaceAll('\u0629', '\u0647');
}

/**
 * Formats duplicate source labels without collapsing identical forms into `"سلام ← سلام"`
 * and annotates visually identical entries that differ only in hidden characters, extra spaces,
 * stray/double ZWNJ, or Arabic letter variants.
 */
export function formatDuplicateGroupLabel(rawTexts, { english = false } = {}) {
  const counts = new Map();
  for (const raw of rawTexts || []) {
    const str = raw == null ? '' : String(raw);
    counts.set(str, (counts.get(str) || 0) + 1);
  }
  const visibleBuckets = new Map();
  for (const raw of counts.keys()) {
    const vis = visibleCanonicalForLabel(raw);
    visibleBuckets.set(vis, (visibleBuckets.get(vis) || 0) + 1);
  }
  const parts = [];
  for (const [raw, count] of counts.entries()) {
    const display = raw
      .replace(INVISIBLE_CTRL_REGEX, '')
      .replaceAll('\r', ' ')
      .replaceAll('\n', ' ')
      .replaceAll('\t', ' ')
      .replace(WHITESPACE_REGEX, ' ')
      .replace(/^[\s\u200C]+|[\s\u200C]+$/g, '')
      .replace(MULTI_ZWNJ_REGEX, ZWNJ) || raw;
    const vis = visibleCanonicalForLabel(raw);
    const hasVisualTwin = (visibleBuckets.get(vis) || 0) > 1;
    const tags = [];
    if (hasVisualTwin) {
      if (raw.replace(INVISIBLE_CTRL_REGEX, '') !== raw) {
        tags.push(english ? 'invisible char' : 'کاراکتر مخفی');
      }
      if (MULTI_ZWNJ_OR_EDGE_ZWNJ_REGEX.test(raw.trim())) {
        tags.push(english ? 'extra ZWNJ' : 'نیم‌فاصله اضافه');
      }
      if (EXTRA_SPACE_REGEX.test(raw)) {
        tags.push(english ? 'extra space' : 'فاصله اضافه');
      }
      if (ARABIC_LETTER_REGEX.test(raw)) {
        tags.push(english ? 'Arabic letter' : 'حرف عربی');
      }
    }
    const tagSuffix = tags.length > 0 ? ` (${tags.join(english ? ', ' : '، ')})` : '';
    if (count <= 1) {
      parts.push(`${display}${tagSuffix}`);
    } else if (english) {
      parts.push(`${display}${tagSuffix} (${count}x)`);
    } else {
      parts.push(`${display}${tagSuffix} (${toPersianDigits(count)} مورد)`);
    }
  }
  return parts.join(' + ');
}
