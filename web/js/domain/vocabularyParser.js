/**
 * Exact JavaScript port of Android Yadin VocabularyParser.kt + core TextUtilities.kt rules.
 * Pure ES module with zero DOM dependencies so it runs identically in browsers and Node tests.
 *
 * Supported formats:
 * - Multi-line blocks (Spanish line followed by 1..N Persian translation lines, blank lines optional)
 * - Inline pairs with arrows (→, ➜, ->, =>), colon (:), dashes ( - , – , — ), equals (=),
 *   cross-language slash (/), semicolon (;), CSV/TSV, and parenthetical pair `casa (خانه)`
 * - Leading numbering & bullet stripping (1. , ۲) , - , • , *)
 * - Comments (#, //), block separators (---, ===, ***), standalone numbers
 * - Metadata markers (نکته:, توضیحات:, مثال:, نکته گرامری:, تجزیه:, حالت دیگر:, مرتبط:, note:, grammar:, etc.)
 * - Parenthesis-safe Persian translation splitting, ZWNJ restoration, Arabic Yeh/Kaf normalization,
 *   Spanish inverted punctuation normalization, and automatic WORD / PHRASE / SENTENCE classification.
 */

import {
  analyzeSpanishHeadword,
  formatMasculineFeminineSlashHeadword,
  formatPluralFormNote,
  isSpanishMasculineFemininePair,
  isSpanishPhrasePluralOf,
  mergeNotesWithPluralSupport,
  normalizeForSearch,
  selectPreferredSpanishHeadwordFromStrings,
  spanishGenderPartnerCandidateKeys,
  spanishSingularCandidateKeys,
} from './spanishMorphology.js';
import { ReviewAction, validateVocabularyRecord } from './fieldValidation.js';

export { normalizeForSearch };

const REGEX_WHITESPACE = /\s+/g;
const REGEX_MULTI_ZWNJ = /\u200C+/g;
const REGEX_SEPARATOR = /^[-—_=*•]{3,}$/;
const REGEX_NUMBERED = /^\s*[0-9۰-۹٠-٩]+\s*(?:[.)\-]|:|[-—])\s*/;
const REGEX_DASH_SPLIT = /\s+[-–—]\s+/;
const REGEX_STRIP_DECORATIONS = /^[-—*•#»«➜→\s]+/;
const REGEX_PARENTHETICAL_NOTE = /^(.*?)\s*[(（]([^)）]{4,})[)）]\s*$/;
const REGEX_PAREN_PAIR = /^([^(（]+)\s*[(（]([^)）]+)[)）]\s*$/;
const REGEX_EXAMPLE_MARKER = /^(example|examples|note|notes|usage|ejemplo|ejemplos|nota|uso)\s+[^:]{1,60}:/i;
const REGEX_ALL_BRACKETED = /[(\[（«][^)\]）»]*[)\]）»]/g;
const REGEX_PAREN_STRIP = /\([^)]*\)/g;
const REGEX_SPANISH_ARTICLES = /^(?:el\s*\/\s*la|la\s*\/\s*el|un\s*\/\s*una|los\s*\/\s*las|el|la|los|las|un|una|unos|unas)\s+/i;
const REGEX_SINGLE_ARTICLE = /^(?:el|la|los|las|un|una|unos|unas)\s+/i;
const REGEX_SLASH_WITH_SPACE = /\s+\/\s*|\s*\/\s+/;
const REGEX_PERSIAN_NON_ALNUM = /[\u200C\u200F\u200E\s\-_،,.;؛:!؟?()[\]«»"'/\\]+/g;
const REGEX_ARABIC_DIACRITICS = /[\u064B-\u065F\u0670]/g;
const REGEX_EZAFE_HEH_YEH = /ه[\u200C\s]*ی(?=\s|$)/g;
const REGEX_GENDER_PAREN_ONLY = /\(\s*(?:(?:در\s+معنای\s+|به\s+عنوان\s+|در\s+بافت\s+|در\s+حالت\s+|بافت\s+|حالت\s+)?(?:صفت|اسم|فعل|قید|فرم)(?:\s+(?:مذکر|مؤنث|مونث|مفرد|جمع))?|(?:مذکر|مؤنث|مونث|مرد|زن|آقا|خانم|پسر|دختر|مفرد|جمع|مؤنث\s+جمع|مونث\s+جمع|مذکر\s+جمع|از\s+زبان\s+آقا|از\s+زبان\s+خانم))(?:\s*[/،,و\-]\s*(?:صفت|اسم|مذکر|مؤنث|مونث|مرد|زن|آقا|خانم|پسر|دختر|مفرد|جمع))*\s*\)/g;
const REGEX_TRAILING_GENDER_WORD = /\s+(مرد|زن|مذکر|مؤنث)\s*$/;
const REGEX_PERSIAN_COMPOUND_SPLIT = /\s+(?:و|یا)\s+/;
const REGEX_LATIN_COMMA_IN_PERSIAN = /([\u0600-\u06FF])\s*,\s*/g;
const REGEX_PERSIAN_MI_SPACE = /(^|[\s(«،])(ن?می)\s+(?=[\u0621-\u06CC]{2,})/g;
const REGEX_PERSIAN_MI_ATTACHED = /(^|[\s(«،])(ن?می)(شود|شوند|شوم|شوی|شویم|شوید|کنم|کنی|کند|کنیم|کنید|کنند|دهم|دهی|دهد|دهیم|دهید|دهند|روم|روی|رود|رویم|روید|روند|آیم|آیی|آید|آییم|آیید|آیند|گویم|گویی|گوید|گوییم|گویید|گویند|گیرم|گیری|گیرد|گیریم|گیرید|گیرند|توانم|توانی|تواند|توانیم|توانید|توانند|خواهم|خواهی|خواهد|خواهیم|خواهید|خواهند|خواد|خوان|دانم|دانی|داند|دانیم|دانید|دانند|بینم|بینی|بیند|بینیم|بینید|بینند|گذارم|گذاری|گذارد|گذاریم|گذارید|گذارند|رسد|رسند|زند|زنند|خورم|خوری|خورد|خوریم|خورید|خورند|برم|بری|برد|بریم|برید|برند|دارم|داری|دارد|داریم|دارید|دارند)(?=$|[\s)»!؟.،؛])/g;
const REGEX_PERSIAN_HA_SPACE = /(^|[\s(«،])([\u0621-\u06CC]{2,})\s+(ها(?:ی(?:ی|م|ت|ش|مان|تان|شان)?)?)(?=$|[\s)»!؟.،؛])/g;
const REGEX_PERSIAN_TAR_SPACE = /(^|[\s(«،])([\u0621-\u06CC]{2,})\s+(تر(?:ین)?)(?=$|[\s)»!؟.،؛])/g;
const REGEX_PERSIAN_SILENT_HEH_EI = /(^|[\s(«،])(رایانه|جاده|حرفه|بیمه|سابقه|ویژه|روزمره|فاصله|مجموعه|منطقه|ثانیه|دقیقه|وسیله|جریمه|نقره|قهوه|شیشه|هفته|حاشیه|زاویه|لایه|پایه|رشته|صفحه|صحنه|نقطه|حلقه|قطعه|طبقه|درجه|رتبه|مرحله|مسابقه|مقایسه|معامله|محاسبه|مصاحبه|مشاهده|مطالعه|مراجعه|ملاحظه|معاینه|مشاوره|مذاکره|مکاتبه|مبادله|مداخله|مقابله|مواجهه|محاکمه|پروانه|کارخانه|زباله|مجله|مقاله|رساله|حواله|اداره|ستاره|شماره|اجاره|اشاره|قاره|چاره|سواره|پیاده|شبکه|برنامه|سامانه|کارنامه|بودجه|نتیجه|وظیفه|هزینه|زمینه|نمونه|گزینه|کمیته|حادثه|فاجعه|ضایعه|واسطه|رابطه|ضابطه|قاعده|فایده|پدیده|عقیده|نماینده|راننده|خواننده|نویسنده|فروشنده|گیرنده|فرستنده|سازنده|تازه|ساده|آماده|اراده|ماده|[آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,}نده|[آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]{2,}انه)ای(?=$|[\s)»!؟.،؛])/g;
const REGEX_PERSIAN_ATTACHED_HA = /(^|[\s(«،])([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی\u200C]{2,}[بپتثجچحخسشصضطظعغفقکگلمنهی])(ها(?:یی|یم|یت|یش|یمان|یتان|یشان)?)(?=$|[\s)»!؟.،؛])/g;
const REGEX_PERSIAN_ATTACHED_SHODEH = /(^|[\s(«،])([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی\u200C]*[بپتثجچحخسشصضطظعغفقکگلمنهی])(ن?شده)(?=$|[\s)»!؟.،؛])/g;
const REGEX_PERSIAN_ATTACHED_COMPOUND = /(^|[\s(«،])([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی\u200C]*[بپتثجچحخسشصضطظعغفقکگلمنهی])(گذاری|گذار|شناختی|شناسی|کشی)(?=$|[\s)»!؟.،؛])/g;

const PERSIAN_STOPWORDS_BEFORE_SUFFIX = new Set([
  'از', 'به', 'در', 'با', 'تا', 'که', 'بر', 'بی', 'هر', 'چه', 'نه', 'آن', 'این', 'هم', 'یا',
]);

const PERSIAN_NON_PLURAL_HA_WORDS = new Set([
  'تنها', 'آنها', 'اینها', 'منتها', 'انتها', 'اشتها', 'بی\u200Cانتها', 'بیانتها', 'ناانتها',
  'بها', 'گران\u200Cبها', 'گرانبها', 'اجاره\u200Cبها', 'اجارهبها', 'کم\u200Cبها', 'پربها', 'بی\u200Cبها',
  'نهایت', 'بی\u200Cنهایت', 'بینهایت',
]);

const PERSIAN_ZWNJ_COMPOUND_REPLACEMENTS = [
  [/(^|[\s(«،])روان(گردان|تنی|پزشک|پزشکی|درمانی)(?=$|[\s)»!؟.،؛])/g, '$1روان\u200C$2'],
  [/(^|[\s(«،])(اتومبیل|موتور|کشتی|دوچرخه)(رانی)(?=$|[\s)»!؟.،؛])/g, '$1$2\u200C$3'],
  [/(^|[\s(«،])کم(توان|درآمد|خطر|مصرف|نور|فشار|عمق|عرض|سرعت|حجم|ارزش|اهمیت|سابقه|تجربه)(?=$|[\s)»!؟.،؛])/g, '$1کم\u200C$2'],
  [/(^|[\s(«،])تمام(خطر|وقت|عیار|قد|صفحه|اتوماتیک)(?=$|[\s)»!؟.،؛])/g, '$1تمام\u200C$2'],
  [/(^|[\s(«،])(نیمه|پاره)(وقت)(?=$|[\s)»!؟.،؛])/g, '$1$2\u200C$3'],
  [/(^|[\s(«،])صورت(جلسه|حساب|مجلس|وضعیت)(?=$|[\s)»!؟.،؛])/g, '$1صورت\u200C$2'],
  [/(^|[\s(«،])(بیمه|آیین|توافق|پرسش|پایان|وصیت|رضایت|شکایت|شهادت|وکالت|ضمانت|امانت|اساس|دعوت|تقدیر|صلح|عهد)(نامه)(?=$|[\s)»!؟.،؛])/g, '$1$2\u200C$3'],
  [/(^|[\s(«،])(زمین|آتش|چشم|سخت|گوشه|بهانه|نتیجه|تصمیم|اندازه|فاصله|نفس|موضع)(گیر|گیری)(?=$|[\s)»!؟.،؛])/g, '$1$2\u200C$3'],
  [/(^|[\s(«،])(یدک|لوله|سیم|دست|نفس|بار)(کش)(?=$|[\s)»!؟.،؛])/g, '$1$2\u200C$3'],
  [/(^|[\s(«،])(سواره|پیاده)(رو)(?=$|[\s)»!؟.،؛])/g, '$1$2\u200C$3'],
  [/(^|[\s(«،])زیست(محیطی|بوم|فناوری|کره)(?=$|[\s)»!؟.،؛])/g, '$1زیست\u200C$2'],
  [/(^|[\s(«،])پایه(یک|دو|سه)(?=$|[\s)»!؟.،؛])/g, '$1پایه\u200C$2'],
  [/(^|[\s(«،])حملونقل(?=$|[\s)»!؟.،؛])/g, '$1حمل\u200Cونقل'],
  [/(^|[\s(«،])ضمانتاجرا(?=$|[\s)»!؟.،؛])/g, '$1ضمانت\u200Cاجرا'],
  [/(^|[\s(«،])سیسی(?=$|[\s)»!؟.،؛])/g, '$1سی\u200Cسی'],
];

const NOTE_MARKERS = ['نکته:', 'توضیح:', 'توضیحات:', 'یادداشت:', 'احتمال اشتباه:', 'توجه:', 'مثال:', 'note:', 'notes:', 'usage:', 'ejemplo:', 'ejemplos:', 'nota:', 'uso:'];
const GRAMMAR_MARKERS = ['نکته گرامری:', 'نکته گرامری', 'grammar:', 'grammar note:', 'grammatical note:', 'nota gramatical:'];
const BREAKDOWN_MARKERS = ['تجزیه:', 'تجزیه', 'breakdown:', 'breakdown'];
const DERIVATIVE_MARKERS = ['مشتق شده از:', 'مشتق شده از', 'derived from:', 'derived from'];
const VARIANT_MARKERS = ['حالت دیگر:', 'حالت دیگر', 'variant:', 'variants:'];
const RELATION_MARKERS = ['مرتبط:', 'مرتبط', 'related:', 'related', 'synonym:', 'antonym:'];

const REGEX_TRAILING_INVERTED_Q = /[;,؛،\s]+¿\s*$/;
const REGEX_TRAILING_INVERTED_E = /[;,؛،\s]+¡\s*$/;
const REGEX_TRAILING_SEMI_COMMA = /[;,؛،\s]+$/;
const REGEX_TRAILING_DANGLING = /[;,؛،:\-—]+\s*$/;

// =============================================================================
// Text Utilities (Android TextUtilities.kt parity)
// =============================================================================

export function cleanText(text) {
  if (!text) return '';
  const nfc = String(text)
    .normalize('NFC')
    .replace(/\u200B/g, '')
    .replace(/\u064A/g, '\u06CC')
    .replace(/\u0649/g, '\u06CC')
    .replace(/\u0643/g, '\u06A9')
    .replace(REGEX_MULTI_ZWNJ, '\u200C')
    .replace(/^[\s\u200C\u200B]+|[\s\u200C\u200B]+$/g, '');
  return nfc.replace(REGEX_WHITESPACE, ' ');
}

export function canonicalKey(text) {
  return cleanText(text).toLowerCase();
}

function isPersianOrArabicCode(code) {
  return (code >= 0x0600 && code <= 0x06FF)
    || (code >= 0x0750 && code <= 0x077F)
    || (code >= 0x08A0 && code <= 0x08FF)
    || (code >= 0xFB50 && code <= 0xFDFF)
    || (code >= 0xFE70 && code <= 0xFEFF);
}

function isLatinAlphaCode(code) {
  return (code >= 0x0041 && code <= 0x005A)
    || (code >= 0x0061 && code <= 0x007A)
    || (code >= 0x00C0 && code <= 0x024F);
}

export function hasLatin(s) {
  for (let i = 0; i < s.length; i++) {
    if (isLatinAlphaCode(s.charCodeAt(i))) return true;
  }
  return false;
}

export function hasPersian(s) {
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if ((code >= 0x0600 && code <= 0x06FF) || (code >= 0x0750 && code <= 0x077F) || (code >= 0x08A0 && code <= 0x08FF)) {
      return true;
    }
  }
  return false;
}

export function startsWithPersianScript(text) {
  if (!text) return false;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (isPersianOrArabicCode(code)) return true;
    if (isLatinAlphaCode(code)) return false;
  }
  return false;
}

export function isRtlText(text) {
  if (!text) return false;
  const outside = text.replace(REGEX_ALL_BRACKETED, ' ').trim();
  let primaryRtl = 0;
  let primaryLtr = 0;
  for (let i = 0; i < outside.length; i++) {
    const code = outside.charCodeAt(i);
    if (isPersianOrArabicCode(code)) primaryRtl++;
    else if (isLatinAlphaCode(code)) primaryLtr++;
  }
  if (primaryRtl + primaryLtr > 0 && primaryRtl !== primaryLtr) {
    return primaryRtl > primaryLtr;
  }
  let rtl = 0;
  let ltr = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (isPersianOrArabicCode(code)) rtl++;
    else if (isLatinAlphaCode(code)) ltr++;
  }
  return rtl > ltr;
}

export function splitOutsideParens(input, delimiters) {
  const result = [];
  let buf = '';
  let depth = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '(' || ch === '[' || ch === '«' || ch === '（') {
      depth++;
      buf += ch;
    } else if (ch === ')' || ch === ']' || ch === '»' || ch === '）') {
      if (depth > 0) depth--;
      buf += ch;
    } else if (delimiters.has(ch) && depth === 0) {
      result.push(buf);
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.length > 0) result.push(buf);
  return result;
}

function persianDedupeKey(text) {
  if (!text) return '';
  let s = cleanText(text)
    .toLowerCase()
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/[إأآ]/g, 'ا')
    .replace(/هٔ/g, 'ه')
    .replace(/الآن/g, 'الان')
    .replace(REGEX_EZAFE_HEH_YEH, 'ه')
    .replace(REGEX_ARABIC_DIACRITICS, '');
  return s.replace(REGEX_PERSIAN_NON_ALNUM, '');
}

function countChar(str, ch) {
  let n = 0;
  for (let i = 0; i < str.length; i++) {
    if (str[i] === ch) n++;
  }
  return n;
}

export function deduplicatePersianTranslations(translations) {
  if (!Array.isArray(translations) || translations.length === 0) return [];
  const rawCleaned = translations.map((t) => cleanText(t)).filter(Boolean);
  if (rawCleaned.length === 0) return [];

  // 1. Rejoin unbalanced parentheses & strip redundant gender-only tags
  const parenMerged = [];
  for (let i = 0; i < rawCleaned.length; i++) {
    let cur = rawCleaned[i];
    while (countChar(cur, '(') > countChar(cur, ')') && i + 1 < rawCleaned.length) {
      i++;
      cur = `${cur}، ${rawCleaned[i]}`;
    }
    const stripped = cleanText(cur.replace(REGEX_GENDER_PAREN_ONLY, ''));
    parenMerged.push(stripped || cur);
  }

  // 2. Collapse complementary gender pairs (e.g. "X مرد" + "X زن" -> "X")
  const strippedGenderMap = parenMerged.map((item) => {
    const m = item.match(REGEX_TRAILING_GENDER_WORD);
    if (m) {
      const base = cleanText(item.slice(0, m.index));
      return { orig: item, base, gender: cleanText(m[1]) };
    }
    return { orig: item, base: item, gender: '' };
  });
  const baseToGenders = new Map();
  for (const row of strippedGenderMap) {
    if (!row.gender) continue;
    const k = persianDedupeKey(row.base);
    if (!baseToGenders.has(k)) baseToGenders.set(k, new Set());
    baseToGenders.get(k).add(row.gender);
  }
  const genderCollapsed = strippedGenderMap.map(({ orig, base, gender }) => {
    const genders = baseToGenders.get(persianDedupeKey(base)) || new Set();
    const hasBare = strippedGenderMap.some((r) => !r.gender && persianDedupeKey(r.orig) === persianDedupeKey(base));
    if (
      gender && base
      && ((genders.has('مرد') && genders.has('زن'))
        || (genders.has('مذکر') && genders.has('مؤنث'))
        || hasBare)
    ) {
      return base;
    }
    return orig;
  });

  // 3. Expand non-sentence delimited lists
  const atomicCandidates = [];
  const allIndividualKeys = new Set(genderCollapsed.map((x) => persianDedupeKey(x)));
  for (const item of genderCollapsed) {
    const hasSpacedSlash = REGEX_SLASH_WITH_SPACE.test(item);
    const delims = hasSpacedSlash ? new Set(['،', ',', ';', '؛', '/']) : new Set(['،', ',', ';', '؛']);
    const subParts = splitOutsideParens(item, delims).map((s) => cleanText(s)).filter(Boolean);
    if (subParts.length > 1) {
      const isSentence = /[.؟?!]$/.test(item) || item.split(/\s+/).length >= 6;
      const overlaps = subParts.some((p) => allIndividualKeys.has(persianDedupeKey(p)));
      if (!isSentence || overlaps) {
        atomicCandidates.push(...subParts);
      } else {
        atomicCandidates.push(item);
      }
    } else {
      atomicCandidates.push(item);
    }
  }

  // 4. Deduplicate by normalized Persian key (preferring ZWNJ quality)
  const qualityScore = (s) => {
    let score = 0;
    if (s.includes('\u200C')) score += 5;
    if (/ه\s+ی(?=\s|$)/.test(s)) score -= 5;
    if (s.includes('الآن')) score -= 2;
    return score;
  };
  const colloquialKey = (s) =>
    persianDedupeKey(
      s.replace(/مگه/g, 'مگر')
        .replace(/دیگه/g, 'دیگر')
        .replace(/می‌خواد/g, 'می‌خواهد')
        .replace(/میخواد/g, 'می‌خواهد')
    );

  const deduped = [];
  const keyToIndex = new Map();
  for (const cand of atomicCandidates) {
    const key = colloquialKey(cand);
    if (!key) continue;
    if (!keyToIndex.has(key)) {
      keyToIndex.set(key, deduped.length);
      deduped.push(cand);
    } else {
      const idx = keyToIndex.get(key);
      if (qualityScore(cand) > qualityScore(deduped[idx])) {
        deduped[idx] = cand;
      }
    }
  }

  // 5. Collapse duplicate base headwords before parentheses
  const bareKeys = new Set(deduped.filter((x) => !x.includes('(')).map((x) => persianDedupeKey(x)));
  const seenBase = new Set();
  const baseCollapsed = [];
  for (const item of deduped) {
    const baseText = item.replace(REGEX_PAREN_STRIP, '').trim();
    const baseKey = persianDedupeKey(baseText);
    if (!baseKey) {
      baseCollapsed.push(item);
      continue;
    }
    if (item.includes('(') && bareKeys.has(baseKey)) continue;
    if (seenBase.has(baseKey)) continue;
    seenBase.add(baseKey);
    baseCollapsed.push(item);
  }
  const afterBase = baseCollapsed.length > 0 ? baseCollapsed : deduped;

  // 6. Remove redundant compound translations ("A و B" / "A یا B") when covered by standalone items
  if (afterBase.length > 1) {
    const standaloneKeys = new Set(
      afterBase.map((x) => persianDedupeKey(x.replace(REGEX_PAREN_STRIP, ''))).filter(Boolean)
    );
    const usedParts = new Set();
    const pruned = [];
    for (let idx = 0; idx < afterBase.length; idx++) {
      const item = afterBase[idx];
      const base = item.replace(REGEX_PAREN_STRIP, '').trim();
      const baseKey = persianDedupeKey(base);
      const wordCount = base.split(/\s+/).filter(Boolean).length;
      if ((base.includes(' و ') || base.includes(' یا ')) && wordCount <= 5) {
        const parts = base.split(REGEX_PERSIAN_COMPOUND_SPLIT).map((p) => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
          const partKeys = parts.map((p) => persianDedupeKey(p)).filter(Boolean);
          const matchesStandalone = partKeys.some((k) => standaloneKeys.has(k) && k !== baseKey);
          const matchesPrev = partKeys.some((k) => k.length >= 3 && usedParts.has(k));
          const allStandalone = partKeys.every((k) => standaloneKeys.has(k) && k !== baseKey);
          const remaining = pruned.length + (afterBase.length - idx - 1);
          if (allStandalone && remaining >= 1) continue;
          if ((matchesStandalone || matchesPrev) && remaining >= 2) continue;
          partKeys.filter((k) => k.length >= 3).forEach((k) => usedParts.add(k));
        }
      }
      pruned.push(item);
    }
    if (pruned.length > 0) return pruned;
  }

  return afterBase;
}

export function splitTranslations(text) {
  if (!text) return [];
  const lines = String(text).split('\n').map((l) => cleanText(l)).filter(Boolean);
  const rawResult = [];

  for (const line of lines) {
    const looksLikeSentence = /[.؟?!]$/.test(line) || line.split(/\s+/).length >= 6;
    const primarySegments = looksLikeSentence
      ? splitOutsideParens(line, new Set([';', '؛'])).map((s) => cleanText(s)).filter(Boolean)
      : splitOutsideParens(line, new Set(['،', ',', ';', '؛'])).map((s) => cleanText(s)).filter(Boolean);

    for (const seg of primarySegments) {
      const slashParts = splitOutsideParens(seg, new Set(['/'])).map((s) => cleanText(s)).filter(Boolean);
      if (slashParts.length > 1) {
        if (REGEX_SLASH_WITH_SPACE.test(seg)) {
          const segIsSentence = /[.؟?!]$/.test(seg);
          const firstHasEndPunct = /[.؟?!]$/.test(slashParts[0]);
          if (segIsSentence && !firstHasEndPunct && slashParts.some((p) => p.split(/\s+/).length <= 2)) {
            rawResult.push(seg);
          } else {
            rawResult.push(...slashParts);
          }
        } else {
          const tokens = seg.split(/\s+/).filter(Boolean);
          if (tokens.length > 2) {
            rawResult.push(seg);
          } else {
            rawResult.push(...slashParts);
          }
        }
      } else {
        rawResult.push(seg);
      }
    }
  }
  return deduplicatePersianTranslations(rawResult);
}

// Apply only to an already separated field, never to a bilingual line.
function cleanFieldEdges(value) {
  const original = value.trim();
  if (/^(?:https?:\/\/|\/\S+\/\S+)/i.test(original)) return original;
  const cleaned = original.replace(/^(?:[•-]\s+|[\/*]+\s*|_{2,}\s*)+/u, '')
    .replace(/[\/\s*]+$|_{2,}$/u, '').trim();
  return /[\p{L}]/u.test(cleaned) ? cleaned : original;
}

export function normalizeSpanishPunctuation(input) {
  let text = cleanFieldEdges(String(input || ''));
  const isLatin = !isRtlText(text) && hasLatin(text);

  if (isLatin && text.startsWith('!') && text.length > 1) {
    text = '¡' + text.slice(1).trimStart();
  } else if (isLatin && text.startsWith('?') && text.length > 1) {
    text = '¿' + text.slice(1).trimStart();
  }
  if (text.startsWith('¿ ') || text.startsWith('¡ ')) {
    text = text[0] + text.slice(1).trimStart();
  }
  if (REGEX_TRAILING_INVERTED_Q.test(text)) {
    text = text.replace(REGEX_TRAILING_INVERTED_Q, '?').trim();
  } else if (text.endsWith('¿') && text.length > 1) {
    text = text.slice(0, -1).trimEnd() + '?';
  }
  if (REGEX_TRAILING_INVERTED_E.test(text)) {
    text = text.replace(REGEX_TRAILING_INVERTED_E, '!').trim();
  } else if (text.endsWith('¡') && text.length > 1) {
    text = text.slice(0, -1).trimEnd() + '!';
  }
  if (text.startsWith('¿') && text.endsWith('!') && !text.includes('?')) {
    text = '¡' + text.slice(1);
  } else if (text.startsWith('¡') && text.endsWith('?') && !text.includes('!')) {
    text = '¿' + text.slice(1);
  }
  if (text.startsWith('¿') && text.indexOf('¿', 1) !== -1 && countChar(text, '?') <= 1) {
    text = text.slice(1).trimStart();
  } else if (text.startsWith('¡') && text.indexOf('¡', 1) !== -1 && countChar(text, '!') <= 1) {
    text = text.slice(1).trimStart();
  }
  if (text.startsWith('¿')) {
    text = text.replace(/\s+\?$/, '?');
    if (REGEX_TRAILING_SEMI_COMMA.test(text) && !text.endsWith('?')) {
      text = text.replace(REGEX_TRAILING_SEMI_COMMA, '?').trim();
    } else if (!/[?.!]$/.test(text)) {
      text += '?';
    }
  } else if (text.endsWith('?') && isLatin && !text.includes('¿')) {
    text = text.replace(/\s+\?$/, '?');
    const dotIdx = text.lastIndexOf('. ');
    text = dotIdx !== -1 && dotIdx + 2 < text.length
      ? `${text.slice(0, dotIdx + 2)}¿${text.slice(dotIdx + 2).trimStart()}`
      : `¿${text}`;
  }
  if (text.startsWith('¡')) {
    text = text.replace(/\s+!$/, '!');
    if (REGEX_TRAILING_SEMI_COMMA.test(text) && !text.endsWith('!')) {
      text = text.replace(REGEX_TRAILING_SEMI_COMMA, '!').trim();
    } else if (!/[!?.]$/.test(text)) {
      text += '!';
    }
  } else if (text.endsWith('!') && isLatin && !text.includes('¡')) {
    text = text.replace(/\s+!$/, '!');
    const dotIdx = text.lastIndexOf('. ');
    text = dotIdx !== -1 && dotIdx + 2 < text.length
      ? `${text.slice(0, dotIdx + 2)}¡${text.slice(dotIdx + 2).trimStart()}`
      : `¡${text}`;
  }
  if (REGEX_TRAILING_DANGLING.test(text)) {
    const cleaned = text.replace(REGEX_TRAILING_DANGLING, '').trim();
    if (cleaned) text = cleaned;
  }
  return text;
}

export function normalizePersianTranslation(rawPersian, spanishSourceText = null) {
  let text = cleanFieldEdges(cleanText(rawPersian));
  if (!text) return '';
  if (isRtlText(text) || startsWithPersianScript(text)) {
    text = text.replace(/\?/g, '؟');
    text = text.replace(REGEX_LATIN_COMMA_IN_PERSIAN, '$1، ');
    text = text.replace(REGEX_PERSIAN_MI_SPACE, '$1$2\u200C');
    text = text.replace(REGEX_PERSIAN_MI_ATTACHED, '$1$2\u200C$3');
    text = text.replace(REGEX_PERSIAN_SILENT_HEH_EI, '$1$2\u200Cای');
    text = text.replace(REGEX_PERSIAN_HA_SPACE, (m, leading, stem, suffix) =>
      PERSIAN_STOPWORDS_BEFORE_SUFFIX.has(stem) ? m : `${leading}${stem}\u200C${suffix}`
    );
    text = text.replace(REGEX_PERSIAN_ATTACHED_HA, (m, leading, stem, suffix) => {
      const full = stem + suffix;
      if (
        PERSIAN_NON_PLURAL_HA_WORDS.has(full)
        || full.endsWith('بها')
        || full.endsWith('نهایت')
        || PERSIAN_STOPWORDS_BEFORE_SUFFIX.has(stem)
      ) {
        return m;
      }
      return `${leading}${stem}\u200C${suffix}`;
    });
    text = text.replace(REGEX_PERSIAN_TAR_SPACE, (m, leading, stem, suffix) =>
      PERSIAN_STOPWORDS_BEFORE_SUFFIX.has(stem) ? m : `${leading}${stem}\u200C${suffix}`
    );
    text = text.replace(REGEX_PERSIAN_ATTACHED_SHODEH, (m, leading, stem, suffix) =>
      stem.length < 2 || stem === 'نا' || stem.endsWith('\u200Cن') ? m : `${leading}${stem}\u200C${suffix}`
    );
    text = text.replace(REGEX_PERSIAN_ATTACHED_COMPOUND, (m, leading, stem, suffix) =>
      stem.length < 2 || (stem === 'آب' && suffix === 'کشی') ? m : `${leading}${stem}\u200C${suffix}`
    );
    for (const [regex, replacement] of PERSIAN_ZWNJ_COMPOUND_REPLACEMENTS) {
      text = text.replace(regex, replacement);
    }

    const esClean = String(spanishSourceText || '').trim();
    const isEsQuestion = esClean.startsWith('¿') && esClean.endsWith('?');
    const isEsExclamation = esClean.startsWith('¡') && esClean.endsWith('!');
    const isEsDeclarativeWithDot = esClean.endsWith('.') && !esClean.endsWith('..')
      && esClean.split(/\s+/).filter(Boolean).length >= 3;
    if (text.endsWith('.') && !text.endsWith('..')) {
      const core = text.slice(0, -1).replace(REGEX_PAREN_STRIP, '').trim();
      const wc = core.split(/\s+/).filter(Boolean).length;
      if (wc <= 2 || (!isEsDeclarativeWithDot && wc <= 3 && !isEsQuestion && !isEsExclamation)) {
        text = text.slice(0, -1).trimEnd();
      }
    }
  }
  return text;
}

// =============================================================================
// VocabularyParser (Android VocabularyParser.kt parity)
// =============================================================================

function matchesMarker(lowerLine, markers) {
  for (const marker of markers) {
    if (marker.endsWith(':')) {
      if (lowerLine.startsWith(marker)) return true;
    } else if (lowerLine === marker || lowerLine.startsWith(`${marker} `)) {
      return true;
    }
  }
  return false;
}

function stripMarker(line) {
  const idx = line.indexOf(':');
  return idx >= 1 && idx <= 40 ? line.slice(idx + 1).trim() : line.trim();
}

export function isNumbered(s) {
  return REGEX_NUMBERED.test(s);
}

export function stripNumbering(s) {
  const withoutNum = s.replace(REGEX_NUMBERED, '').trim();
  return withoutNum.replace(REGEX_STRIP_DECORATIONS, '').trim();
}

function cleanCsvField(field) {
  let trimmed = String(field || '').trim();
  while (
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
    || (trimmed.startsWith('«') && trimmed.endsWith('»'))
    || (trimmed.startsWith('“') && trimmed.endsWith('”'))
    || (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    if (trimmed.length < 2) break;
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed.replace(/""/g, '"');
}

function parseCsvFields(s) {
  if (!s.includes(',') && !s.includes('\t') && !s.includes(';')) return [];
  const fields = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === '«' || c === '»' || c === '”' || c === '“') {
      inQuotes = !inQuotes;
    } else if ((c === ',' || c === '\t' || c === ';') && !inQuotes) {
      fields.push(cleanCsvField(current));
      current = '';
    } else {
      current += c;
    }
  }
  if (current.length > 0 || fields.length > 0) {
    fields.push(cleanCsvField(current));
  }
  const cleaned = fields.map((f) => cleanCsvField(f)).filter(Boolean);
  return cleaned.length >= 2 ? cleaned : [];
}

function hasUnbalancedParentheses(s) {
  let paren = 0;
  let bracket = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '（') paren++;
    else if (c === ')' || c === '）') paren--;
    else if (c === '[') bracket++;
    else if (c === ']') bracket--;
  }
  return paren !== 0 || bracket !== 0;
}

function isCrossLanguagePair(left, right) {
  if (hasUnbalancedParentheses(left) || hasUnbalancedParentheses(right)) return false;
  const leftLatin = hasLatin(left);
  const rightPersian = hasPersian(right);
  const leftPersian = hasPersian(left);
  const rightLatin = hasLatin(right);
  return (leftLatin && rightPersian) || (leftPersian && rightLatin);
}

export function splitPairDetailed(s) {
  // Priority 0: CSV / TSV cross-language pair
  const csvFields = parseCsvFields(s);
  if (csvFields.length >= 2) {
    const [left, right] = csvFields;
    if (left && right && isCrossLanguagePair(left, right)) {
      return hasPersian(left) && !hasLatin(left) && hasLatin(right)
        ? { first: right, second: left, delimiterType: 'csv', baseConfidence: 0.98 }
        : { first: left, second: right, delimiterType: 'csv', baseConfidence: 0.98 };
    }
  }

  // Priority 1: Arrow symbols
  for (const arrow of ['→', '➜', '->', '=>']) {
    const idx = s.indexOf(arrow);
    if (idx >= 1 && idx < s.length - arrow.length) {
      const left = cleanCsvField(s.slice(0, idx));
      const right = cleanCsvField(s.slice(idx + arrow.length));
      if (left && right && !hasUnbalancedParentheses(left) && !hasUnbalancedParentheses(right)) {
        return { first: left, second: right, delimiterType: 'arrow', baseConfidence: 1.0 };
      }
    }
  }

  const orderCrossPair = (left, right, delimiterType, baseConfidence) => (
    hasPersian(left) && !hasLatin(left) && hasLatin(right)
      ? { first: right, second: left, delimiterType, baseConfidence }
      : { first: left, second: right, delimiterType, baseConfidence }
  );

  // Priority 2: Colon
  const colonIdx = s.indexOf(':');
  if (colonIdx >= 1 && colonIdx < s.length - 1) {
    const left = cleanCsvField(s.slice(0, colonIdx));
    const right = cleanCsvField(s.slice(colonIdx + 1));
    if (left && right && isCrossLanguagePair(left, right)) {
      return orderCrossPair(left, right, 'colon', 0.98);
    }
  }

  // Priority 2.5: Dash with spaces
  const dashMatch = s.match(REGEX_DASH_SPLIT);
  if (dashMatch && dashMatch.index > 0 && dashMatch.index + dashMatch[0].length < s.length) {
    const left = cleanCsvField(s.slice(0, dashMatch.index));
    const right = cleanCsvField(s.slice(dashMatch.index + dashMatch[0].length));
    if (left && right && isCrossLanguagePair(left, right)) {
      return orderCrossPair(left, right, 'dash', 0.98);
    }
  }

  // Priority 2.8: Equals sign
  const equalsIdx = s.indexOf('=');
  if (equalsIdx >= 1 && equalsIdx < s.length - 1) {
    const left = cleanCsvField(s.slice(0, equalsIdx));
    const right = cleanCsvField(s.slice(equalsIdx + 1));
    if (left && right && isCrossLanguagePair(left, right)) {
      return orderCrossPair(left, right, 'equals', 0.98);
    }
  }

  // Priority 3: Slash / Semicolon (cross-language only; never splits "El monitor / La monitora")
  for (const delim of [' / ', '/', ';']) {
    const idx = s.indexOf(delim);
    if (idx >= 1 && idx < s.length - delim.length) {
      const left = cleanCsvField(s.slice(0, idx));
      const right = cleanCsvField(s.slice(idx + delim.length));
      if (left && right && !hasUnbalancedParentheses(left) && !hasUnbalancedParentheses(right)) {
        const leftL = hasLatin(left);
        const leftP = hasPersian(left);
        const rightL = hasLatin(right);
        const rightP = hasPersian(right);
        if (leftL && !leftP && rightP) {
          return { first: left, second: right, delimiterType: 'delimiter', baseConfidence: 0.98 };
        }
        if (leftP && !leftL && rightL) {
          return { first: right, second: left, delimiterType: 'delimiter', baseConfidence: 0.98 };
        }
      }
    }
  }

  // Priority 5: Parentheses pair "casa (خانه)" (left purely Latin, inside Persian)
  const parenMatch = s.match(REGEX_PAREN_PAIR);
  if (parenMatch) {
    const left = cleanCsvField(parenMatch[1]);
    const right = cleanCsvField(parenMatch[2]);
    if (left && right && hasLatin(left) && !hasPersian(left) && hasPersian(right)) {
      return { first: left, second: right, delimiterType: 'parentheses', baseConfidence: 0.98 };
    }
  }

  return null;
}

function extractParentheticalNote(translation) {
  const m = translation.match(REGEX_PARENTHETICAL_NOTE);
  if (!m) return { text: translation, note: null };
  const mainText = m[1].trim();
  const noteContent = m[2].trim();
  const lower = noteContent.toLowerCase();
  const isExplicit = lower.startsWith('نکته:')
    || lower.startsWith('توضیح:')
    || lower.startsWith('مثال:')
    || lower.startsWith('یادداشت:')
    || lower.startsWith('note:')
    || lower.startsWith('ejemplo:');
  return isExplicit && mainText ? { text: mainText, note: noteContent } : { text: translation, note: null };
}

function detectScript(s) {
  let latin = 0;
  let persian = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (isLatinAlphaCode(code)) latin++;
    if ((code >= 0x0600 && code <= 0x06FF) || (code >= 0x0750 && code <= 0x077F) || (code >= 0x08A0 && code <= 0x08FF)) {
      persian++;
    }
  }
  if (latin > 0 && persian > 0) return 'MIXED';
  if (latin > 0) return 'LATIN';
  if (persian > 0) return 'PERSIAN';
  return 'UNKNOWN';
}

function classifyLine(line) {
  if (line.startsWith('#') || line.startsWith('//')) return 'COMMENT';
  if (REGEX_SEPARATOR.test(line)) return 'SEPARATOR';
  if (/^[0-9۰-۹٠-٩]+$/.test(line)) return 'NUMBER';

  const lower = line.toLowerCase();
  if (matchesMarker(lower, NOTE_MARKERS)) return 'NOTE';
  if (REGEX_EXAMPLE_MARKER.test(lower)) return 'NOTE';
  if (matchesMarker(lower, GRAMMAR_MARKERS)) return 'GRAMMAR_NOTE';
  if (matchesMarker(lower, BREAKDOWN_MARKERS)) return 'BREAKDOWN';
  if (matchesMarker(lower, DERIVATIVE_MARKERS)) return 'DERIVATIVE';
  if (matchesMarker(lower, VARIANT_MARKERS)) return 'VARIANT';
  if (matchesMarker(lower, RELATION_MARKERS)) return 'RELATION';

  const stripped = stripNumbering(line);
  const pair = splitPairDetailed(stripped);
  if (pair && hasLatin(pair.first) && hasPersian(pair.second)) {
    return 'ENTRY_HEADER';
  }

  if (isRtlText(stripped) || startsWithPersianScript(stripped)) {
    return 'TRANSLATION';
  }

  const script = detectScript(stripped);
  if (script === 'PERSIAN') return 'TRANSLATION';
  if (script === 'LATIN' || hasLatin(stripped)) return 'ENTRY_HEADER';
  return 'UNKNOWN';
}

function isContinuationLine(prev, current) {
  const tp = prev.trim();
  const tc = current.trim();
  if (isNumbered(tc)) return false;
  if (tp.endsWith('-') || tp.endsWith(',') || tp.endsWith('...')) return true;
  if (tc.startsWith('...')) return true;
  const openParen = countChar(tp, '(') - countChar(tp, ')');
  const openBracket = countChar(tp, '[') - countChar(tp, ']');
  return openParen > 0 || openBracket > 0;
}

export function classifyEntry(source) {
  const t = String(source || '').trim();
  if (!t) return 'WORD';
  if (/[¿?¡!.]/.test(t)) return 'SENTENCE';

  const noParen = t.replace(REGEX_PAREN_STRIP, ' ').trim();
  const cleaned = noParen.replace(REGEX_SPANISH_ARTICLES, '').trim();

  if (cleaned.includes('/')) {
    const slashParts = cleaned.split('/').map((p) => p.trim()).filter(Boolean);
    const strippedParts = slashParts.map((p) => p.replace(REGEX_SINGLE_ARTICLE, '').trim());
    if (strippedParts.length > 0 && strippedParts.every((p) => p.split(/\s+/).filter(Boolean).length === 1)) {
      return 'WORD';
    }
  }

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return 'WORD';
  if (words.length >= 5) return 'SENTENCE';
  return 'PHRASE';
}

export function formatEnrichedParsedNote(entry) {
  const parts = [];
  if (entry?.note && String(entry.note).trim()) parts.push(String(entry.note).trim());
  if (entry?.grammarNotes && String(entry.grammarNotes).trim()) {
    parts.push(`نکته گرامری: ${String(entry.grammarNotes).trim()}`);
  }
  if (Array.isArray(entry?.variants) && entry.variants.length > 0) {
    const vTexts = entry.variants.map((v) => v.sourceText).filter(Boolean).join(' / ');
    if (vTexts && !(entry?.note || '').includes(vTexts)) {
      parts.push(`حالت دیگر: ${vTexts}`);
    }
  }
  return parts.length > 0 ? parts.join('\n') : null;
}

/**
 * Auto-merges singular+plural and masculine/feminine pairs within a single batch (Android VocabularyParser.kt parity).
 */
export function mergeSingularPluralParsedEntries(entries) {
  if (!Array.isArray(entries) || entries.length <= 1) return entries || [];
  const analyses = entries.map((e) => analyzeSpanishHeadword(e.sourceText));
  const byAccentKey = new Map();
  analyses.forEach((analysis, idx) => {
    if (analysis.accentInsensitiveKey) {
      if (!byAccentKey.has(analysis.accentInsensitiveKey)) byAccentKey.set(analysis.accentInsensitiveKey, []);
      byAccentKey.get(analysis.accentInsensitiveKey).push(idx);
    }
  });

  const pluralToSingularIdx = new Map();
  for (let i = 0; i < entries.length; i++) {
    const pluralEntry = entries[i];
    if (pluralEntry.confidence < 0.90 || pluralEntry.possibleCorrection != null || !pluralEntry.translations?.length) {
      continue;
    }
    const pluralAnalysis = analyses[i];
    const singKeys = spanishSingularCandidateKeys(pluralAnalysis);
    if (singKeys.length === 0) continue;

    let matchedSingIdx = null;
    for (const key of singKeys) {
      for (const sIdx of (byAccentKey.get(key) || [])) {
        if (
          sIdx !== i
          && entries[sIdx].confidence >= 0.90
          && entries[sIdx].possibleCorrection == null
          && isSpanishPhrasePluralOf(pluralAnalysis, analyses[sIdx], pluralEntry.translations)
        ) {
          matchedSingIdx = sIdx;
          break;
        }
      }
      if (matchedSingIdx !== null) break;
    }
    if (matchedSingIdx !== null) {
      pluralToSingularIdx.set(i, matchedSingIdx);
    }
  }

  let afterSingularPlural;
  if (pluralToSingularIdx.size === 0) {
    afterSingularPlural = entries;
  } else {
    const singularToPlurals = new Map();
    for (const [pIdx, sIdx] of pluralToSingularIdx.entries()) {
      if (!singularToPlurals.has(sIdx)) singularToPlurals.set(sIdx, []);
      singularToPlurals.get(sIdx).push(pIdx);
    }
    afterSingularPlural = [];
    for (let i = 0; i < entries.length; i++) {
      if (pluralToSingularIdx.has(i)) continue;
      const entry = entries[i];
      const attachedPlurals = singularToPlurals.get(i);
      if (!attachedPlurals || attachedPlurals.length === 0) {
        afterSingularPlural.push(entry);
      } else {
        const allForms = [entry.sourceText, ...attachedPlurals.map((pIdx) => entries[pIdx].sourceText)];
        const preferredHeadword = selectPreferredSpanishHeadwordFromStrings(allForms) || entry.sourceText;
        let combinedNote = entry.note || null;
        for (const pIdx of attachedPlurals) {
          const pEntry = entries[pIdx];
          const pluralLine = formatPluralFormNote(pEntry.sourceText, pEntry.translations);
          combinedNote = mergeNotesWithPluralSupport(combinedNote, pluralLine);
          if (pEntry.note) {
            combinedNote = mergeNotesWithPluralSupport(combinedNote, pEntry.note);
          }
        }
        const finalTranslations = entry.translations.length > 0
          ? entry.translations
          : Array.from(new Set(attachedPlurals.flatMap((pIdx) => entries[pIdx].translations)));
        afterSingularPlural.push({
          ...entry,
          sourceText: preferredHeadword,
          translations: finalTranslations,
          note: combinedNote,
        });
      }
    }
  }

  if (afterSingularPlural.length <= 1) return afterSingularPlural;
  const genderAnalyses = afterSingularPlural.map((e) => analyzeSpanishHeadword(e.sourceText));
  const genderByAccentKey = new Map();
  genderAnalyses.forEach((analysis, idx) => {
    if (analysis.accentInsensitiveKey) {
      if (!genderByAccentKey.has(analysis.accentInsensitiveKey)) genderByAccentKey.set(analysis.accentInsensitiveKey, []);
      genderByAccentKey.get(analysis.accentInsensitiveKey).push(idx);
    }
  });

  const consumedGenderIndices = new Set();
  const finalMerged = [];
  for (let i = 0; i < afterSingularPlural.length; i++) {
    if (consumedGenderIndices.has(i)) continue;
    const entry = afterSingularPlural[i];
    if (entry.confidence < 0.90 || entry.possibleCorrection != null || !entry.translations?.length) {
      finalMerged.push(entry);
      continue;
    }
    const analysis = genderAnalyses[i];
    const partnerKeys = spanishGenderPartnerCandidateKeys(analysis);
    let partnerIdx = null;
    for (const key of partnerKeys) {
      for (const pIdx of (genderByAccentKey.get(key) || [])) {
        if (
          pIdx > i
          && !consumedGenderIndices.has(pIdx)
          && afterSingularPlural[pIdx].confidence >= 0.90
          && afterSingularPlural[pIdx].possibleCorrection == null
          && isSpanishMasculineFemininePair(
            analysis,
            genderAnalyses[pIdx],
            entry.translations,
            afterSingularPlural[pIdx].translations
          )
        ) {
          partnerIdx = pIdx;
          break;
        }
      }
      if (partnerIdx !== null) break;
    }

    if (partnerIdx === null) {
      finalMerged.push(entry);
    } else {
      consumedGenderIndices.add(partnerIdx);
      const partnerEntry = afterSingularPlural[partnerIdx];
      const slashHeadword = formatMasculineFeminineSlashHeadword(entry.sourceText, partnerEntry.sourceText);
      const combinedTrans = deduplicatePersianTranslations([...entry.translations, ...partnerEntry.translations]);
      const finalTrans = combinedTrans.length > 0
        ? combinedTrans
        : Array.from(new Set([...entry.translations, ...partnerEntry.translations]));
      const combinedNote = mergeNotesWithPluralSupport(entry.note, partnerEntry.note);
      finalMerged.push({
        ...entry,
        sourceText: slashHeadword,
        translations: finalTrans,
        note: combinedNote,
      });
    }
  }
  return finalMerged;
}

/**
 * Parses raw multi-line or inline vocabulary text using Android VocabularyParser.kt rules.
 */
export function parseVocabularyText(rawText) {
  if (!rawText || !String(rawText).trim()) {
    return { entries: [], warnings: [] };
  }

  const normalized = String(rawText)
    .normalize('NFC')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u200B/g, '');

  const lines = normalized.split('\n');
  const entries = [];
  const warnings = [];

  let currentSource = null;
  let currentTranslations = [];
  let currentNotes = [];
  let currentGrammarNotes = [];
  let currentBreakdowns = [];
  let currentVariants = [];
  let currentRelations = [];
  let currentRawLines = [];
  let currentEvidence = [];
  let currentLineNumber = 1;
  let currentConfidence = 1.0;

  const pendingOrphanTranslations = [];

  const flushEntry = () => {
    const src = currentSource ? cleanText(currentSource) : '';
    if (src) {
      const flatTrans = currentTranslations.length > 0
        ? deduplicatePersianTranslations(currentTranslations.flatMap((t) => splitTranslations(t)))
        : [];

      const isOrphanEmptyTrans = flatTrans.length === 0;
      if (isOrphanEmptyTrans) {
        warnings.push({
          type: 'ORPHAN_SOURCE',
          lineNumber: currentLineNumber,
          rawText: src,
          message: 'واژه مبدأ بدون ترجمه مشخص است',
        });
        currentConfidence = Math.min(currentConfidence, 0.4);
      }

      const baseNoteParts = [...currentNotes];
      if (currentBreakdowns.length > 0) {
        baseNoteParts.push(...currentBreakdowns.map((b) => `${b.sourcePart}: ${b.translationPart}`));
      }
      if (currentVariants.length > 0) {
        baseNoteParts.push(`حالت دیگر: ${currentVariants.map((v) => v.sourceText).join(' / ')}`);
      }
      const noteCombined = baseNoteParts.length > 0 ? baseNoteParts.join('\n') : null;

      // Conservative triage via FieldValidationEngine (Android parity)
      const validation = validateVocabularyRecord(src, flatTrans, noteCombined);
      let rawFinalSource = src;
      let rawFinalTranslations = flatTrans;
      let finalNote = noteCombined;
      let finalConfidence = Math.max(0, Math.min(1, currentConfidence));
      let possibleCorrection = null;

      if (validation.action === ReviewAction.KEEP) {
        rawFinalSource = src;
        rawFinalTranslations = flatTrans;
        finalNote = noteCombined;
      } else if (
        validation.action === ReviewAction.MOVE_TO_NOTE
        || validation.action === ReviewAction.SUGGEST_CORRECTION
      ) {
        if (validation.confidence >= 0.98) {
          rawFinalSource = validation.suggestedWord || src;
          rawFinalTranslations = validation.suggestedTranslation
            ? splitTranslations(validation.suggestedTranslation)
            : flatTrans;
          finalNote = validation.suggestedNote || noteCombined;
          finalConfidence = validation.confidence;
          currentEvidence.push(validation.reason);
        } else {
          finalConfidence = validation.confidence;
          possibleCorrection = validation.suggestedWord || src;
          warnings.push({
            type: 'MIXED_SCRIPT_CONFUSION',
            lineNumber: currentLineNumber,
            rawText: src,
            message: validation.reason,
          });
        }
      } else if (validation.action === ReviewAction.MANUAL_REVIEW) {
        finalNote = validation.suggestedNote || noteCombined;
        finalConfidence = validation.confidence;
        possibleCorrection = validation.suggestedWord || src;
        if (!isOrphanEmptyTrans) {
          warnings.push({
            type: 'MIXED_SCRIPT_CONFUSION',
            lineNumber: currentLineNumber,
            rawText: src,
            message: `${validation.reason} (نیازمند بازبینی دستی قبل از ذخیره)`,
          });
        }
      }

      const finalSource = normalizeSpanishPunctuation(rawFinalSource);
      const finalTranslations = Array.from(
        new Set(
          rawFinalTranslations
            .map((t) => normalizePersianTranslation(t, finalSource))
            .filter(Boolean)
        )
      );

      entries.push({
        sourceText: finalSource,
        translations: finalTranslations,
        note: finalNote,
        grammarNotes: currentGrammarNotes.length > 0 ? currentGrammarNotes.join('\n') : null,
        categoryNames: [],
        entryType: classifyEntry(finalSource),
        confidence: Math.max(0, Math.min(1, finalConfidence)),
        lineNumber: currentLineNumber,
        rawLines: [...currentRawLines],
        evidence: Array.from(new Set(currentEvidence)),
        breakdowns: [...currentBreakdowns],
        variants: [...currentVariants],
        relations: [...currentRelations],
        possibleCorrection,
      });
    }

    currentSource = null;
    currentTranslations = [];
    currentNotes = [];
    currentGrammarNotes = [];
    currentBreakdowns = [];
    currentVariants = [];
    currentRelations = [];
    currentRawLines = [];
    currentEvidence = [];
    currentConfidence = 1.0;
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const trimmed = lines[idx].trim();
    if (!trimmed) continue;

    const classification = classifyLine(trimmed);

    switch (classification) {
      case 'COMMENT':
      case 'NUMBER':
        break;
      case 'SEPARATOR':
        flushEntry();
        break;
      case 'BREAKDOWN': {
        currentRawLines.push(trimmed);
        const content = stripMarker(trimmed);
        const pair = splitPairDetailed(content);
        if (pair) {
          currentBreakdowns.push({ sourcePart: pair.first, translationPart: pair.second });
        } else if (content) {
          currentNotes.push(`تجزیه: ${content}`);
        }
        break;
      }
      case 'GRAMMAR_NOTE': {
        currentRawLines.push(trimmed);
        const content = stripMarker(trimmed);
        if (content) currentNotes.push(content);
        break;
      }
      case 'NOTE':
      case 'RELATION':
      case 'DERIVATIVE': {
        currentRawLines.push(trimmed);
        const content = stripMarker(trimmed);
        if (content) currentNotes.push(content);
        break;
      }
      case 'VARIANT': {
        currentRawLines.push(trimmed);
        const content = stripMarker(trimmed);
        if (content) currentVariants.push({ sourceText: content });
        break;
      }
      case 'ENTRY_HEADER': {
        currentRawLines.push(trimmed);
        const stripped = stripNumbering(trimmed);
        const detailedPair = splitPairDetailed(stripped);
        if (detailedPair) {
          const isSubBreakdown = currentSource !== null
            && currentTranslations.length > 0
            && !isNumbered(trimmed)
            && (
              currentBreakdowns.length > 0
              || currentSource.toLowerCase().includes(detailedPair.first.toLowerCase())
              || trimmed.startsWith('-')
              || trimmed.startsWith('•')
              || trimmed.startsWith('*')
            );

          if (isSubBreakdown) {
            currentBreakdowns.push({
              sourcePart: detailedPair.first,
              translationPart: detailedPair.second,
            });
          } else {
            flushEntry();
            currentLineNumber = lineNum;
            currentSource = detailedPair.first;
            currentRawLines.push(trimmed);
            const extracted = extractParentheticalNote(detailedPair.second);
            currentTranslations.push(extracted.text);
            if (extracted.note) currentNotes.push(extracted.note);
            currentConfidence = detailedPair.baseConfidence;
            currentEvidence.push(`${detailedPair.delimiterType}Delimiter`);
            if (isNumbered(trimmed)) {
              currentConfidence = Math.min(1.0, currentConfidence + 0.05);
              currentEvidence.push('numbered');
            }
          }
        } else if (currentSource === null) {
          currentLineNumber = lineNum;
          currentSource = stripped;
          currentConfidence = isNumbered(trimmed) ? 0.9 : 0.85;
          if (pendingOrphanTranslations.length > 0) {
            for (const orphan of pendingOrphanTranslations) {
              currentTranslations.push(orphan.text);
            }
            currentConfidence = 1.0;
            pendingOrphanTranslations.length = 0;
          }
        } else if (currentTranslations.length === 0 && isContinuationLine(currentSource, trimmed)) {
          const sep = currentSource.endsWith('-') ? '' : ' ';
          currentSource = `${currentSource.replace(/-$/, '')}${sep}${stripped}`;
        } else {
          flushEntry();
          currentLineNumber = lineNum;
          currentSource = stripped;
          currentRawLines.push(trimmed);
          currentConfidence = isNumbered(trimmed) ? 0.9 : 0.85;
        }
        break;
      }
      case 'TRANSLATION': {
        currentRawLines.push(trimmed);
        const extracted = extractParentheticalNote(trimmed);
        if (currentSource !== null) {
          currentTranslations.push(extracted.text);
          if (extracted.note) currentNotes.push(extracted.note);
          currentConfidence = 1.0;
        } else {
          pendingOrphanTranslations.push({ text: extracted.text, lineNumber: lineNum });
          if (extracted.note) currentNotes.push(extracted.note);
        }
        break;
      }
      case 'UNKNOWN':
      default: {
        if (currentSource !== null) {
          currentRawLines.push(trimmed);
          currentNotes.push(trimmed);
        } else {
          warnings.push({
            type: 'UNKNOWN_FORMAT',
            lineNumber: lineNum,
            rawText: trimmed,
            message: 'ساختار خط نامشخص است',
          });
        }
        break;
      }
    }
  }

  flushEntry();

  for (const orphan of pendingOrphanTranslations) {
    warnings.push({
      type: 'ORPHAN_TRANSLATION',
      lineNumber: orphan.lineNumber,
      rawText: orphan.text,
      message: 'ترجمه فارسی بدون واژه مبدأ باقی ماند',
    });
  }

  const mergedEntries = mergeSingularPluralParsedEntries(entries);
  return { entries: mergedEntries, warnings };
}
