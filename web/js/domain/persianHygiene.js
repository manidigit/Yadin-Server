/**
 * Unified Persian (`fa`) hygiene, orthographic normalization, and AI-supervised semantic ZWNJ engine.
 * Contract source of truth: `tests/fixtures/unified_library_audit_contract.json`
 * (mirrored identically in `android-reference/.../PersianHygieneEngine.kt`).
 *
 * Pure ES module with zero DOM dependencies so it runs identically in browsers and Node tests.
 */

const ZWNJ = '\u200C';
const ZWSP = '\u200B';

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

const COMPOUND_DELIMITERS = ['،', ',', '/', '؛', ';'];

const SQL_NOISE_PATTERNS = [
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

const STRICT_META_MARKERS = [
  'فرم جمع:', 'شکل جمع:', 'توضیح:', 'نکته:', 'مثال:',
  'معنی اول:', 'معنی دوم:',
];

const SAFE_NOTE_KEYWORDS = new Set([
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

const TRAILING_PAREN_REGEX = /^(.+?)\s*\(([^()]{1,120})\)\s*$/;
const PAREN_BLOCK_REGEX = /\([^()]*\)/g;
const LATIN_TOKEN_REGEX = /[A-Za-z\u00C0-\u00FF][A-Za-z0-9\u00C0-\u00FF/-]*/g;
const LATIN_RUN_REGEX = /(?:[A-Za-z\u00C0-\u00FF]{2,}\s+){2,}[A-Za-z\u00C0-\u00FF]{2,}/;
const PERSIAN_CHAR_REGEX = /[\u0600-\u06FF]/;
const DIACRITICS_REGEX = /[\u064B-\u065F\u0670]/g;
const MULTI_ZWNJ_REGEX = new RegExp(`${ZWNJ}+`, 'g');
const WHITESPACE_REGEX = /\s+/g;
const AFFIX_MI_REGEX = /(^|\s)(ن?می)[\u200C\s]?([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,})/g;
const AFFIX_SUFFIX_REGEX = /([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,})[\u200C\s]?(های|ها|ترین|تر)(?=\s|$)/g;
const INVISIBLE_CTRL_REGEX = /[\u200B\u200E\u200F\uFEFF]/g;
const MULTI_ZWNJ_OR_EDGE_ZWNJ_REGEX = new RegExp(`(^${ZWNJ}|${ZWNJ}$|${ZWNJ}{2,})`);
const EXTRA_SPACE_REGEX = /(\s{2,}|[\r\n\t]|^\s+|\s+$)/;
const ARABIC_LETTER_REGEX = /[\u064A\u0649\u0643\u0629]/;
const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

const STAGE_RANK = { LEARNED: 4, MONTHLY: 3, WEEKLY: 2, DAILY: 1 };

function toPersianDigits(num) {
  return String(num).replace(/\d/g, (d) => FA_DIGITS[Number(d)] ?? d);
}

function stableHashCode(str) {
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

function buildAffixCanonicalForm(text) {
  let s = buildNormalizedKey(text);
  s = s.replace(AFFIX_MI_REGEX, (_, lead, prefix, stem) => `${lead}${prefix}${ZWNJ}${stem}`);
  s = s.replace(AFFIX_SUFFIX_REGEX, (_, stem, suffix) => `${stem}${ZWNJ}${suffix}`);
  return s;
}

function looksLikeSafeUsageNote(note) {
  if (COMPOUND_DELIMITERS.some((ch) => note.includes(ch))) return false;
  const cleaned = buildNormalizedKey(note);
  for (const k of SAFE_NOTE_KEYWORDS) {
    if (cleaned === k || cleaned.startsWith(`${k} `)) return true;
  }
  const words = cleaned.split(' ').filter(Boolean);
  return !words.includes('یا') && words.length > 0 && words.length <= 2 && words.every((w) => SAFE_NOTE_KEYWORDS.has(w));
}

function hasDisallowedLatinProse(outsideParens) {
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

function visibleCanonicalForLabel(raw) {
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

export function preprocessPersian(rawText, entryType = 'WORD') {
  const raw = rawText == null ? '' : String(rawText);
  const cleaned = normalizePersianDisplay(raw);
  let normKey = buildNormalizedKey(cleaned);
  let zwnjKey = buildZwnjCollapsedKey(cleaned);
  const normalizedType = String(entryType || 'WORD').toUpperCase();

  if (!cleaned || !PERSIAN_CHAR_REGEX.test(cleaned)) {
    return {
      rawText: raw,
      cleanedText: cleaned,
      headword: '',
      extractedNote: null,
      normalizedKey: normKey,
      zwnjCollapsedKey: zwnjKey,
      status: PersianStatus.REJECTED_NOISE,
      rejectionReason: PersianRejectionReason.EMPTY_OR_PUNCT_ONLY,
      hasCompoundDelimiter: false,
      isModified: cleaned !== raw,
    };
  }

  const openGuillemets = (cleaned.match(/«/g) || []).length;
  const closeGuillemets = (cleaned.match(/»/g) || []).length;
  const outsideParens = cleaned.replace(PAREN_BLOCK_REGEX, ' ');
  const isWholeStringParenthetical = !outsideParens.trim();

  if (isWholeStringParenthetical) {
    const innerLatinNonAcronyms = (cleaned.match(LATIN_TOKEN_REGEX) || [])
      .filter((tok) => !SAFE_LATIN_ACRONYMS.has(tok.toLowerCase()));
    const reason = innerLatinNonAcronyms.length > 0
      ? PersianRejectionReason.SPANISH_PROSE_OR_LATIN
      : PersianRejectionReason.GRAMMAR_META_EXPLANATION;
    return {
      rawText: raw,
      cleanedText: cleaned,
      headword: '',
      extractedNote: null,
      normalizedKey: normKey,
      zwnjCollapsedKey: zwnjKey,
      status: PersianStatus.REJECTED_NOISE,
      rejectionReason: reason,
      hasCompoundDelimiter: false,
      isModified: cleaned !== raw,
    };
  }

  if (SQL_NOISE_PATTERNS.some((re) => re.test(outsideParens)) || openGuillemets !== closeGuillemets) {
    return {
      rawText: raw,
      cleanedText: cleaned,
      headword: '',
      extractedNote: null,
      normalizedKey: normKey,
      zwnjCollapsedKey: zwnjKey,
      status: PersianStatus.REJECTED_NOISE,
      rejectionReason: PersianRejectionReason.SQL_FRAGMENT,
      hasCompoundDelimiter: false,
      isModified: cleaned !== raw,
    };
  }

  if (EDITORIAL_NOISE_SUBSTRINGS.some((sub) => cleaned.includes(sub))) {
    return {
      rawText: raw,
      cleanedText: cleaned,
      headword: '',
      extractedNote: null,
      normalizedKey: normKey,
      zwnjCollapsedKey: zwnjKey,
      status: PersianStatus.REJECTED_NOISE,
      rejectionReason: PersianRejectionReason.GRAMMAR_META_EXPLANATION,
      hasCompoundDelimiter: false,
      isModified: cleaned !== raw,
    };
  }

  if (hasDisallowedLatinProse(outsideParens)) {
    return {
      rawText: raw,
      cleanedText: cleaned,
      headword: '',
      extractedNote: null,
      normalizedKey: normKey,
      zwnjCollapsedKey: zwnjKey,
      status: PersianStatus.REJECTED_NOISE,
      rejectionReason: PersianRejectionReason.SPANISH_PROSE_OR_LATIN,
      hasCompoundDelimiter: false,
      isModified: cleaned !== raw,
    };
  }

  if (STRICT_META_MARKERS.some((m) => cleaned.startsWith(m) || cleaned.includes(` ${m}`))) {
    return {
      rawText: raw,
      cleanedText: cleaned,
      headword: '',
      extractedNote: null,
      normalizedKey: normKey,
      zwnjCollapsedKey: zwnjKey,
      status: PersianStatus.REJECTED_NOISE,
      rejectionReason: PersianRejectionReason.GRAMMAR_META_EXPLANATION,
      hasCompoundDelimiter: false,
      isModified: cleaned !== raw,
    };
  }

  let headword = cleaned;
  let extractedNote = null;
  const parenMatch = TRAILING_PAREN_REGEX.exec(cleaned);
  if (parenMatch) {
    const candHead = parenMatch[1].trim();
    const candNote = parenMatch[2].trim();
    if (candHead && looksLikeSafeUsageNote(candNote)) {
      headword = candHead;
      extractedNote = candNote;
      normKey = buildNormalizedKey(headword);
      zwnjKey = buildZwnjCollapsedKey(headword);
    }
  }

  const headwordOutsideParens = headword.replace(PAREN_BLOCK_REGEX, ' ');
  const hasDelimOutside = COMPOUND_DELIMITERS.some((ch) => headwordOutsideParens.includes(ch));

  const isOverloadedWordBlob = normalizedType === 'WORD' && hasDelimOutside && (() => {
    const parts = headwordOutsideParens.split(/[،,؛;]/).map((p) => p.trim()).filter(Boolean);
    return parts.length >= 4 || headwordOutsideParens.length >= 95;
  })();

  const status = isOverloadedWordBlob ? PersianStatus.AMBIGUOUS_COMPOUND_HOLD : PersianStatus.CLEAN;
  const isModified = headword !== raw || extractedNote !== null;

  return {
    rawText: raw,
    cleanedText: cleaned,
    headword,
    extractedNote,
    normalizedKey: normKey,
    zwnjCollapsedKey: zwnjKey,
    status,
    rejectionReason: null,
    hasCompoundDelimiter: hasDelimOutside,
    isModified,
  };
}

/**
 * AI-supervised 3-tier resolution for two Persian entries sharing the same `zwnjCollapsedKey`
 * but differing in spacing / ZWNJ:
 * 1. Curated semantic rule (`AUTO_MERGE` or `KEEP_SEPARATE`).
 * 2. Unambiguous Persian affix spacing (`می‌`/`نمی‌`, `ها`/`های`/`تر`/`ترین`).
 * 3. Identical linked Spanish equivalent (`esLinks` intersection).
 * 4. Otherwise `MANUAL_REVIEW`.
 */
export function resolveZwnjPairVerdict(textA, esLinksA, textB, esLinksB) {
  const collapsedA = buildZwnjCollapsedKey(textA);
  const collapsedB = buildZwnjCollapsedKey(textB);
  if (!collapsedA || collapsedA !== collapsedB) {
    return { verdict: ZwnjVerdict.KEEP_SEPARATE, canonicalForm: null, reason: 'کلید یکسان نیست' };
  }

  const curated = CURATED_ZWNJ_RULES[collapsedA];
  if (curated) {
    return {
      verdict: curated.verdict,
      canonicalForm: curated.canonicalForm,
      reason: curated.rationale,
    };
  }

  const affixA = buildAffixCanonicalForm(textA);
  const affixB = buildAffixCanonicalForm(textB);
  if (affixA === affixB) {
    const preferred = orthographyQualityScore(textA) >= orthographyQualityScore(textB)
      ? normalizePersianDisplay(textA)
      : normalizePersianDisplay(textB);
    const canonical = affixA.includes(ZWNJ) ? affixA : preferred;
    return {
      verdict: ZwnjVerdict.AUTO_MERGE,
      canonicalForm: canonical,
      reason: 'تفاوت فقط در نیم‌فاصله استاندارد پیشوند/پسوند فارسی (می‌/نمی‌/ها/تر)',
    };
  }

  const normEsA = new Set((esLinksA || []).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean));
  const normEsB = (esLinksB || []).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);
  if (normEsA.size > 0 && normEsB.some((x) => normEsA.has(x))) {
    const preferred = orthographyQualityScore(textA) >= orthographyQualityScore(textB)
      ? normalizePersianDisplay(textA)
      : normalizePersianDisplay(textB);
    return {
      verdict: ZwnjVerdict.AUTO_MERGE,
      canonicalForm: preferred,
      reason: 'هر دو شکل به معادل اسپانیایی یکسان متصل هستند',
    };
  }

  return {
    verdict: ZwnjVerdict.MANUAL_REVIEW,
    canonicalForm: null,
    reason: 'تفاوت نگارشی/نیم‌فاصله با معانی اسپانیایی متمایز — نیازمند بررسی دستی',
  };
}

function buildPersianReason(prep) {
  switch (prep.rejectionReason) {
    case PersianRejectionReason.EMPTY_OR_PUNCT_ONLY:
      return 'کلمه فارسی خالی یا فقط علامت نگارشی است';
    case PersianRejectionReason.SQL_FRAGMENT:
      return 'متن فارسی شامل علامت یا عبارت ناقص از مهاجرت داده است';
    case PersianRejectionReason.SPANISH_PROSE_OR_LATIN:
      return 'در فیلد فارسی حروف لاتین یا توضیح غیرفارسی دیده می‌شود';
    case PersianRejectionReason.GRAMMAR_META_EXPLANATION:
      return 'متن شبیه توضیح دستوری یا یادداشت آموزشی/تولیدی است؛ بهتر است متن کوتاه کلمه اصلاح شود';
    default:
      return prep.hasCompoundDelimiter
        ? 'چند معنی یا جداکننده در یک مدخل فارسی وجود دارد — در صورت نیاز ویرایش یا با یادداشت تفکیک کنید'
        : 'پرانتز توضیحی فارسی نیازمند بازبینی دستی است';
  }
}

function isFaDismissed(conceptId, rawText, dismissedIds) {
  if (!dismissedIds || dismissedIds.size === 0) return false;
  const hashStr = String(stableHashCode(normalizePersianDisplay(rawText)));
  const sig = `${conceptId}:${hashStr}`;
  return dismissedIds.has(conceptId) || dismissedIds.has(sig) || dismissedIds.has(hashStr);
}

function selectPrimaryFa(items, learningMap) {
  return [...items].sort((a, b) => {
    const lsA = learningMap ? (learningMap.get(`${a.id}:REVERSE`) || learningMap.get(a.id) || null) : null;
    const lsB = learningMap ? (learningMap.get(`${b.id}:REVERSE`) || learningMap.get(b.id) || null) : null;
    const stageDiff = (STAGE_RANK[lsB?.stage] || 0) - (STAGE_RANK[lsA?.stage] || 0);
    if (stageDiff !== 0) return stageDiff;
    const repDiff = ((lsB?.sm2Repetitions || 0) + (lsB?.fsrsReps || 0)) - ((lsA?.sm2Repetitions || 0) + (lsA?.fsrsReps || 0));
    if (repDiff !== 0) return repDiff;
    const scoreDiff = orthographyQualityScore(b.rawText) - orthographyQualityScore(a.rawText);
    if (scoreDiff !== 0) return scoreDiff;
    const linkDiff = b.esTexts.length - a.esTexts.length;
    if (linkDiff !== 0) return linkDiff;
    return (a.createdAt || 0) - (b.createdAt || 0);
  })[0];
}

function getLinkedEsInfo(faNode, bilingualCatalog) {
  if (!bilingualCatalog) {
    const esTexts = Array.isArray(faNode.esTexts) ? faNode.esTexts : [];
    const esIds = Array.isArray(faNode.esIds) ? faNode.esIds : [];
    return { esIds, esTexts };
  }
  const links = bilingualCatalog.translationsByFaId?.get(faNode.id) || [];
  const esIds = [];
  const esTexts = [];
  for (const link of links) {
    if (link.deletedAt) continue;
    const es = bilingualCatalog.esById?.get(link.esId);
    if (!es || es.active === false) continue;
    esIds.push(es.id);
    if (es.fullText) esTexts.push(es.fullText);
  }
  return { esIds: Array.from(new Set(esIds)), esTexts: Array.from(new Set(esTexts)) };
}

/**
 * Unified Persian (`fa`) library audit scan returning the exact same report shape
 * as `scanVocabularyForAudit` so Web UI consumes a single consistent contract.
 */
export function scanPersianCatalogForAudit(faConcepts, {
  bilingualCatalog = null,
  learningMap = null,
  dismissedIds = null,
  scope = 'GLOBAL_QUEUE',
  globalFaForOverlap = [],
} = {}) {
  const activeFa = (faConcepts || []).filter((fa) => fa && fa.id && fa.active !== false);
  const working = [];
  const reviewItems = [];
  const queuedIds = new Set();
  const pendingCleanSingles = [];

  for (const fa of activeFa) {
    const rawText = fa.fullText || fa.text || '';
    const prep = preprocessPersian(rawText, fa.entryType || 'WORD');
    const { esIds, esTexts } = getLinkedEsInfo(fa, bilingualCatalog);
    const esPreview = esTexts.slice(0, 3).join('، ');
    const item = {
      id: fa.id,
      concept: fa,
      scope: fa.scope === 'personal' ? 'personal' : 'global',
      createdAt: Number(fa.clientCreatedAt || fa.createdAt || 0),
      rawText,
      prep,
      esIds,
      esTexts,
      esPreview,
    };
    working.push(item);

    if (prep.status === PersianStatus.REJECTED_NOISE || prep.status === PersianStatus.AMBIGUOUS_COMPOUND_HOLD) {
      if (!isFaDismissed(fa.id, rawText, dismissedIds)) {
        queuedIds.add(fa.id);
        reviewItems.push({
          conceptId: fa.id,
          languageCode: 'fa',
          kind: 'HYGIENE_HOLD',
          originalWord: rawText,
          originalTranslation: esPreview,
          suggestedWord: prep.headword || prep.cleanedText || rawText,
          suggestedTranslation: esPreview,
          suggestedNote: prep.extractedNote || '',
          reason: buildPersianReason(prep),
          confidence: prep.status === PersianStatus.REJECTED_NOISE ? 0.45 : 0.72,
          mergeTargetConceptId: null,
          mergeTargetWord: null,
          mergeTargetTranslation: null,
          userDecision: 'PENDING',
          esIds,
        });
      }
    } else if (prep.isModified) {
      pendingCleanSingles.push(item);
    }
  }

  const mergedGroups = [];
  const actionsPreview = [];
  const alreadyInDefiniteIds = new Set();
  let mergedCount = 0;

  // Tier 1: exact normalized duplicates within SAME scope
  const exactMap = new Map();
  for (const item of working) {
    if (!item.prep.normalizedKey || item.prep.status === PersianStatus.REJECTED_NOISE) continue;
    const key = `${item.scope}::${item.prep.normalizedKey}`;
    if (!exactMap.has(key)) exactMap.set(key, []);
    exactMap.get(key).push(item);
  }
  for (const group of exactMap.values()) {
    if (group.length < 2) continue;
    for (const m of group) alreadyInDefiniteIds.add(m.id);
    const primary = selectPrimaryFa(group, learningMap);
    const duplicates = group.filter((m) => m.id !== primary.id);
    const targetWord = primary.prep.headword || primary.rawText;
    const originalForms = formatDuplicateGroupLabel(group.map((m) => m.rawText));
    mergedCount += duplicates.length;
    mergedGroups.push({
      languageCode: 'fa',
      primary,
      duplicates,
      preferredSourceText: targetWord,
      reason: `ادغام ${toPersianDigits(group.length)} کلمه فارسی همسان`,
      esIds: Array.from(new Set(group.flatMap((m) => m.esIds))),
    });
    actionsPreview.push({
      type: 'MERGE',
      title: targetWord,
      subtitle: `${originalForms} ← ${targetWord}`,
      detail: `ادغام ${toPersianDigits(group.length)} کلمه فارسی همسان با حفظ پیشرفت مرور و لینک‌های اسپانیایی`,
    });
  }

  // Tier 2: AI-supervised ZWNJ / spacing orthographic variants within SAME scope
  const zwnjMap = new Map();
  for (const item of working) {
    if (alreadyInDefiniteIds.has(item.id)) continue;
    if (!item.prep.zwnjCollapsedKey || item.prep.status === PersianStatus.REJECTED_NOISE) continue;
    const key = `${item.scope}::${item.prep.zwnjCollapsedKey}`;
    if (!zwnjMap.has(key)) zwnjMap.set(key, []);
    zwnjMap.get(key).push(item);
  }

  const autoMergedZwnjIds = new Set();
  for (const cluster of zwnjMap.values()) {
    if (cluster.length < 2) continue;
    const distinctNorms = new Set(cluster.map((m) => m.prep.normalizedKey));
    if (distinctNorms.size < 2) continue;

    const primary = selectPrimaryFa(cluster, learningMap);
    const autoMembers = [];
    let canonicalTarget = null;
    let mergeReason = '';

    for (const sec of cluster) {
      if (sec.id === primary.id) continue;
      const decision = resolveZwnjPairVerdict(
        primary.prep.headword || primary.rawText,
        primary.esTexts,
        sec.prep.headword || sec.rawText,
        sec.esTexts
      );
      if (decision.verdict === ZwnjVerdict.AUTO_MERGE) {
        autoMembers.push(sec);
        if (!canonicalTarget && decision.canonicalForm) canonicalTarget = decision.canonicalForm;
        if (!mergeReason) mergeReason = decision.reason;
      } else if (decision.verdict === ZwnjVerdict.KEEP_SEPARATE) {
        // AI-verified distinct meaning (e.g. پاسخگو vs پاسخ‌گو) -> keep separate silently
      } else if (!queuedIds.has(sec.id) && !isFaDismissed(sec.id, sec.rawText, dismissedIds)) {
        queuedIds.add(sec.id);
        const primaryWord = primary.prep.headword || primary.rawText;
        reviewItems.push({
          conceptId: sec.id,
          languageCode: 'fa',
          kind: 'SUSPICIOUS_DUPLICATE',
          originalWord: sec.rawText,
          originalTranslation: sec.esPreview,
          suggestedWord: sec.prep.headword || sec.rawText,
          suggestedTranslation: sec.esPreview,
          suggestedNote: sec.prep.extractedNote || '',
          reason: `${decision.reason} — مشابه «${primaryWord}» (${primary.esPreview})`,
          confidence: 0.75,
          mergeTargetConceptId: primary.id,
          mergeTargetWord: primaryWord,
          mergeTargetTranslation: primary.esPreview,
          partnerWord: primaryWord,
          partnerTranslation: primary.esPreview,
          userDecision: 'PENDING',
          esIds: sec.esIds,
        });
      }
    }

    if (autoMembers.length > 0) {
      const mergedGroup = [primary, ...autoMembers];
      for (const m of mergedGroup) autoMergedZwnjIds.add(m.id);
      const targetWord = canonicalTarget || primary.prep.headword || primary.rawText;
      const originalForms = formatDuplicateGroupLabel(mergedGroup.map((m) => m.rawText));
      mergedCount += autoMembers.length;
      mergedGroups.push({
        languageCode: 'fa',
        primary,
        duplicates: autoMembers,
        preferredSourceText: targetWord,
        reason: mergeReason || 'ادغام هوشمند نیم‌فاصله',
        esIds: Array.from(new Set(mergedGroup.flatMap((m) => m.esIds))),
      });
      actionsPreview.push({
        type: 'MERGE',
        title: targetWord,
        subtitle: `${originalForms} ← ${targetWord}`,
        detail: `ادغام هوشمند نیم‌فاصله: ${mergeReason}`,
      });
    }
  }

  // Cleaned single non-duplicate entries
  const cleanedSingles = [];
  for (const item of pendingCleanSingles) {
    if (alreadyInDefiniteIds.has(item.id) || autoMergedZwnjIds.has(item.id)) continue;
    cleanedSingles.push({
      languageCode: 'fa',
      conceptId: item.id,
      originalText: item.rawText,
      cleanedText: item.prep.headword,
      extractedNote: item.prep.extractedNote,
      esIds: item.esIds,
    });
    actionsPreview.push({
      type: 'CLEAN',
      title: item.prep.headword,
      subtitle: `${item.rawText} ← ${item.prep.headword}`,
      detail: item.prep.extractedNote
        ? `اصلاح نگارش فارسی و انتقال برچسب «${item.prep.extractedNote}» به یادداشت`
        : 'اصلاح نگارش و نیم‌فاصله کلمه فارسی',
    });
  }

  // Informational-only overlap between personal FA & global FA (never auto-merged)
  const globalOverlaps = [];
  if (scope === 'PERSONAL' && Array.isArray(globalFaForOverlap) && globalFaForOverlap.length > 0) {
    const globalKeys = new Set(
      globalFaForOverlap
        .filter((g) => g && g.active !== false)
        .map((g) => buildNormalizedKey(g.fullText || g.text || ''))
        .filter(Boolean)
    );
    for (const item of working) {
      if (item.prep.normalizedKey && globalKeys.has(item.prep.normalizedKey)) {
        globalOverlaps.push({ conceptId: item.id, sourceText: item.rawText });
      }
    }
  }

  return {
    languageCode: 'fa',
    scope,
    totalScanned: activeFa.length,
    mergedCount,
    cleanedCount: cleanedSingles.length,
    totalRemaining: activeFa.length - mergedCount,
    mergedGroups,
    cleanedSingles,
    actionsPreview,
    reviewItems,
    globalOverlaps,
  };
}

export function buildPersianAuditExecutionPlan(report, reviewItems = []) {
  const updates = [];
  const deletes = [];
  const dismissedIds = [];
  const dismissedSignatures = [];

  for (const grp of report?.mergedGroups || []) {
    const dupIds = (grp.duplicates || []).map((d) => d.id);
    updates.push({
      kind: 'FA_MERGE',
      conceptId: grp.primary.id,
      oldText: grp.primary.rawText,
      newText: grp.preferredSourceText,
      mergedFromTexts: (grp.duplicates || []).map((d) => d.rawText),
      mergedFromIds: dupIds,
      esIds: grp.esIds || [],
      extractedNote: grp.primary.prep?.extractedNote || null,
      reason: grp.reason || '',
    });
    for (const d of grp.duplicates || []) {
      deletes.push({
        kind: 'FA_MERGE_DUPLICATE',
        conceptId: d.id,
        mergedIntoId: grp.primary.id,
        oldText: d.rawText,
        esIds: d.esIds || [],
      });
    }
  }

  for (const single of report?.cleanedSingles || []) {
    updates.push({
      kind: 'FA_CLEAN',
      conceptId: single.conceptId,
      oldText: single.originalText,
      newText: single.cleanedText,
      extractedNote: single.extractedNote || null,
      esIds: single.esIds || [],
      reason: single.extractedNote ? `انتقال برچسب «${single.extractedNote}» به یادداشت` : 'اصلاح نگارش فارسی',
    });
  }

  for (const item of reviewItems || []) {
    const decision = item.userDecision || 'PENDING';
    const origHash = String(stableHashCode(normalizePersianDisplay(item.originalWord)));
    if (decision === 'KEEP_ORIGINAL_DISMISS') {
      dismissedIds.push(item.conceptId);
      dismissedIds.push(origHash);
      dismissedSignatures.push(`${item.conceptId}:${origHash}`);
      dismissedSignatures.push(origHash);
    } else if (decision === 'REMOVE_FA_TRANSLATION') {
      const origText = String(item.originalWord || '');
      if (origText) {
        updates.push({
          kind: 'FA_REMOVE',
          conceptId: item.conceptId,
          oldText: origText,
          newText: '',
          esIds: item.esIds || [],
          reason: item.reason || 'حذف ترجمه فارسی نامعتبر از کلمه اسپانیایی',
        });
        deletes.push({
          kind: 'FA_REMOVE_NOISE',
          conceptId: item.conceptId,
          mergedIntoId: null,
          oldText: origText,
          esIds: item.esIds || [],
        });
      }
      dismissedIds.push(item.conceptId);
      dismissedIds.push(origHash);
    } else if ((decision === 'MERGE_WITH_TARGET' || decision === 'APPROVE_MERGE') && item.mergeTargetConceptId) {
      const editedNorm = normalizePersianDisplay(item.suggestedWord || '');
      const origNorm = normalizePersianDisplay(item.originalWord || '');
      const targetNorm = normalizePersianDisplay(item.mergeTargetWord || '');
      const effectiveTarget = (editedNorm && editedNorm !== origNorm && editedNorm !== targetNorm)
        ? editedNorm
        : (item.mergeTargetWord || item.suggestedWord);
      updates.push({
        kind: 'FA_MERGE',
        conceptId: item.mergeTargetConceptId,
        oldText: item.mergeTargetWord || '',
        newText: effectiveTarget,
        mergedFromTexts: [item.originalWord],
        mergedFromIds: [item.conceptId],
        esIds: item.esIds || [],
        extractedNote: item.suggestedNote || null,
        reason: item.reason || 'ادغام دستی تأییدشده',
      });
      deletes.push({
        kind: 'FA_MERGE_DUPLICATE',
        conceptId: item.conceptId,
        mergedIntoId: item.mergeTargetConceptId,
        oldText: item.originalWord,
        esIds: item.esIds || [],
      });
      dismissedIds.push(item.conceptId);
      dismissedIds.push(origHash);
    } else if (decision === 'EDITED' || decision === 'MOVE_TO_NOTE') {
      const origNorm = normalizePersianDisplay(item.originalWord || '');
      const cleanedWord = normalizePersianDisplay(item.suggestedWord || item.originalWord);
      const trimmedNote = item.suggestedNote != null ? String(item.suggestedNote).trim() : '';
      const hasRealChange = Boolean(cleanedWord && (cleanedWord !== origNorm || trimmedNote !== ''));
      if (hasRealChange) {
        updates.push({
          kind: 'FA_CLEAN',
          conceptId: item.conceptId,
          oldText: item.originalWord,
          newText: cleanedWord,
          extractedNote: trimmedNote || null,
          esIds: item.esIds || [],
          reason: item.reason || 'اصلاح دستی کلمه فارسی',
        });
        dismissedIds.push(item.conceptId);
        dismissedIds.push(origHash);
      }
    }
  }

  return {
    languageCode: 'fa',
    scope: report?.scope || 'GLOBAL_QUEUE',
    updates,
    deletes,
    dismissedIds: Array.from(new Set(dismissedIds)),
    dismissedSignatures: Array.from(new Set(dismissedSignatures)),
  };
}

/**
 * Converts a Persian (`fa`) unified audit execution plan into valid global ES concept upsert
 * payloads for `PUT /api/v1/admin/vocabulary/drafts/batch`.
 * Preserves existing global relations (by omitting `relations`), keeps non-FA rows intact,
 * layers on top of already-staged upsert drafts, and deduplicates merged FA rows inside each concept.
 */
export function buildGlobalEsDraftPayloadsFromPersianPlan(plan, globalConcepts = [], {
  conceptById: providedConceptById = null,
  existingDraftsMap = null,
  globalCategoryIds = null,
  canonicalKeyFn = (text) => buildNormalizedKey(text),
  mergeNotesFn = (a, b) => [a, b].filter(Boolean).join('؛ ') || null,
} = {}) {
  const updates = Array.isArray(plan?.updates) ? plan.updates : [];
  if (updates.length === 0) {
    return {
      payloads: [],
      matchedUpdateCount: 0,
      unmatchedUpdateCount: 0,
      alreadyAppliedDraftCount: 0,
      deletedDraftSkipCount: 0,
      noOpUpdateCount: 0,
    };
  }

  let conceptById = providedConceptById instanceof Map ? providedConceptById : null;
  if (!conceptById) {
    conceptById = new Map();
    for (const c of globalConcepts || []) {
      if (c?.id && c.scope !== 'personal' && String(c.languageCode || 'es').toLowerCase() !== 'fa') {
        conceptById.set(c.id, c);
      }
    }
  }

  const affectedEsIds = new Set();
  const exactReplacement = new Map();
  const normalizedReplacement = new Map();
  const exactRemovals = new Set();
  const normalizedRemovals = new Set();
  const targetTextSet = new Set();
  const notesByTargetFa = new Map();
  let matchedUpdateCount = 0;
  let unmatchedUpdateCount = 0;
  let noOpUpdateCount = 0;

  for (const upd of updates) {
    const isRemove = upd?.kind === 'FA_REMOVE';
    const newText = isRemove ? '' : normalizePersianDisplay(upd?.newText || '');
    if (!isRemove && !newText) {
      noOpUpdateCount += 1;
      continue;
    }

    const esIds = Array.isArray(upd?.esIds) ? upd.esIds.filter(Boolean) : [];
    const hasLiveEs = esIds.some((id) => conceptById.has(id) || (existingDraftsMap?.get(id)?.operation === 'upsert'));
    if (hasLiveEs) {
      matchedUpdateCount += 1;
    } else {
      unmatchedUpdateCount += 1;
    }

    if (isRemove) {
      const oldRaw = String(upd?.oldText || '');
      if (!oldRaw) {
        noOpUpdateCount += 1;
        continue;
      }
      for (const esId of esIds) affectedEsIds.add(esId);
      exactRemovals.add(oldRaw);
      const trimmed = oldRaw.trim();
      if (trimmed) exactRemovals.add(trimmed);
      const normOld = normalizePersianDisplay(oldRaw);
      if (normOld) normalizedRemovals.add(normOld);
      continue;
    }

    const sources = [];
    if (upd.oldText != null && String(upd.oldText) !== '') sources.push(String(upd.oldText));
    for (const mergedOld of upd.mergedFromTexts || []) {
      if (mergedOld != null && String(mergedOld) !== '') sources.push(String(mergedOld));
    }
    const extraNote = upd.extractedNote != null && String(upd.extractedNote).trim() !== ''
      ? String(upd.extractedNote).trim()
      : null;

    let hasMutation = Boolean(extraNote);
    for (const src of sources) {
      if (src !== newText) {
        hasMutation = true;
        exactReplacement.set(src, newText);
        const trimmed = src.trim();
        if (trimmed && trimmed !== newText) exactReplacement.set(trimmed, newText);
        const normSrc = normalizePersianDisplay(src);
        if (normSrc && normSrc !== newText) {
          normalizedReplacement.set(normSrc, newText);
        }
      }
    }
    if (!hasMutation) {
      noOpUpdateCount += 1;
      continue;
    }

    targetTextSet.add(newText);
    for (const esId of esIds) affectedEsIds.add(esId);
    if (extraNote) {
      const prevNote = notesByTargetFa.get(newText) || null;
      notesByTargetFa.set(newText, prevNote ? mergeNotesFn(prevNote, extraNote) : extraNote);
    }
  }

  let alreadyAppliedDraftCount = 0;
  let deletedDraftSkipCount = 0;
  const payloads = [];
  for (const esId of affectedEsIds) {
    const draft = existingDraftsMap?.get(esId) || null;
    if (draft?.operation === 'delete') {
      deletedDraftSkipCount += 1;
      continue;
    }
    const isUsingUpsertDraft = Boolean(draft?.operation === 'upsert' && draft.payload);
    const baseConcept = isUsingUpsertDraft ? draft.payload : conceptById.get(esId);
    if (!baseConcept || !Array.isArray(baseConcept.contents) || baseConcept.contents.length === 0) continue;

    let changed = false;
    let pendingDropCount = 0;
    const seenFa = new Map();
    const nextContents = [];
    for (let i = 0; i < baseConcept.contents.length; i += 1) {
      const row = baseConcept.contents[i];
      if (!row || typeof row !== 'object') continue;
      const lang = String(row.languageCode || '').toLowerCase();
      if (lang !== 'fa') {
        nextContents.push({
          ...row,
          languageCode: lang || 'es',
          contentType: row.contentType || 'term',
          translationIndex: Number.isFinite(Number(row.translationIndex)) ? Number(row.translationIndex) : i,
        });
        continue;
      }

      const curText = String(row.text || '');
      const curTrimmed = curText.trim();
      const curNorm = normalizePersianDisplay(curText);

      if (exactRemovals.has(curText) || exactRemovals.has(curTrimmed) || (curNorm && normalizedRemovals.has(curNorm))) {
        pendingDropCount += 1;
        changed = true;
        continue;
      }

      let mappedText = curText;
      if (exactReplacement.has(curText)) {
        mappedText = exactReplacement.get(curText);
      } else if (exactReplacement.has(curTrimmed)) {
        mappedText = exactReplacement.get(curTrimmed);
      } else if (normalizedReplacement.has(curNorm)) {
        mappedText = normalizedReplacement.get(curNorm);
      } else if (curNorm && curNorm !== curText && (exactReplacement.has(curNorm) || targetTextSet.has(curNorm))) {
        mappedText = curNorm;
      }

      if (mappedText !== curText) changed = true;
      const extraNote = notesByTargetFa.get(mappedText) || null;
      const baseNote = row.note != null && String(row.note).trim() !== '' ? String(row.note).trim() : null;
      const mergedNote = extraNote ? mergeNotesFn(baseNote, extraNote) : baseNote;
      if (mergedNote !== baseNote) changed = true;

      if (seenFa.has(mappedText)) {
        changed = true;
        const prevIdx = seenFa.get(mappedText);
        if (mergedNote && nextContents[prevIdx]) {
          nextContents[prevIdx].note = mergeNotesFn(nextContents[prevIdx].note || null, mergedNote);
        }
        continue;
      }
      seenFa.set(mappedText, nextContents.length);
      nextContents.push({
        id: row.id,
        languageCode: 'fa',
        contentType: row.contentType || 'translation',
        text: mappedText,
        canonicalKey: canonicalKeyFn(mappedText),
        note: mergedNote,
        translationIndex: Number.isFinite(Number(row.translationIndex)) ? Number(row.translationIndex) : i,
      });
    }

    if (!changed) {
      if (isUsingUpsertDraft) alreadyAppliedDraftCount += 1;
      continue;
    }
    // Safety: server requires at least one content row per concept upsert.
    if (nextContents.length === 0 && pendingDropCount > 0) continue;

    const rawCatIds = Array.isArray(baseConcept.categoryIds)
      ? baseConcept.categoryIds
      : (baseConcept.categoryId ? [baseConcept.categoryId] : []);
    const safeCatIds = globalCategoryIds
      ? rawCatIds.filter((cid) => globalCategoryIds.has(cid))
      : rawCatIds.filter(Boolean);
    const primaryCatId = baseConcept.categoryId && (!globalCategoryIds || globalCategoryIds.has(baseConcept.categoryId))
      ? baseConcept.categoryId
      : (safeCatIds[0] || null);

    const payload = {
      id: baseConcept.id || esId,
      entryType: String(baseConcept.entryType || 'WORD').toUpperCase(),
      defaultDifficulty: String(baseConcept.defaultDifficulty || 'EASY').toUpperCase(),
      priorityStage: baseConcept.priorityStage ?? null,
      grammarRole: baseConcept.grammarRole || null,
      isNegative: Boolean(baseConcept.isNegative),
      categoryId: primaryCatId,
      categoryIds: safeCatIds,
      contents: nextContents,
    };
    payloads.push(payload);
  }

  return {
    payloads,
    matchedUpdateCount,
    unmatchedUpdateCount,
    alreadyAppliedDraftCount,
    deletedDraftSkipCount,
    noOpUpdateCount,
  };
}
