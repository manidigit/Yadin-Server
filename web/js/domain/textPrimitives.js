/**
 * Pure, zero-dependency text normalization, script detection, and cross-language pair
 * splitting primitives shared across vocabularyParser, fieldValidation, and vocabularyAudit.
 */

const REGEX_WHITESPACE = /\s+/g;
const REGEX_MULTI_ZWNJ = /\u200C+/g;
const REGEX_NUMBERED = /^\s*[0-9۰-۹٠-٩]+\s*(?:[.)\-]|:|[-—])\s*/;
const REGEX_DASH_SPLIT = /\s+[-–—]\s+/;
const REGEX_STRIP_DECORATIONS = /^[-—*•#»«➜→\s]+/;
const REGEX_PAREN_PAIR = /^([^(（]+)\s*[(（]([^)）]+)[)）]\s*$/;
const REGEX_ALL_BRACKETED = /[(\[（«][^)\]）»]*[)\]）»]/g;
const REGEX_PAREN_STRIP = /\([^)]*\)/g;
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

const REGEX_TRAILING_INVERTED_Q = /[;,؛،\s]+¿\s*$/;
const REGEX_TRAILING_INVERTED_E = /[;,؛،\s]+¡\s*$/;
const REGEX_TRAILING_SEMI_COMMA = /[;,؛،\s]+$/;
const REGEX_TRAILING_DANGLING = /(?:\s*[;,؛،:\-—/])+\s*$/;
const REGEX_URL_OR_PATH = /^(?:https?:\/\/|\/\S+\/\S+)/i;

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

export function isPersianOrArabicCode(code) {
  return (code >= 0x0600 && code <= 0x06FF)
    || (code >= 0x0750 && code <= 0x077F)
    || (code >= 0x08A0 && code <= 0x08FF)
    || (code >= 0xFB50 && code <= 0xFDFF)
    || (code >= 0xFE70 && code <= 0xFEFF);
}

export function isLatinAlphaCode(code) {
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

export function persianDedupeKey(text) {
  if (!text) return '';
  const s = cleanText(text)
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

export function countChar(str, ch) {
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

function cleanFieldEdges(value) {
  const original = value.trim();
  if (REGEX_URL_OR_PATH.test(original)) return original;
  const cleaned = original.replace(/^(?:[•-]\s+|[\/*]+\s*|_{2,}\s*)+/u, '')
    .replace(/[\/\s*]+$|_{2,}$/u, '').trim();
  return /[\p{L}\p{N}]/u.test(cleaned) ? cleaned : original;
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
  if (!REGEX_URL_OR_PATH.test(text) && REGEX_TRAILING_DANGLING.test(text)) {
    const cleaned = text.replace(REGEX_TRAILING_DANGLING, '').trim();
    if (cleaned && /[\p{L}\p{N}]/u.test(cleaned)) text = cleaned;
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
  const csvFields = parseCsvFields(s);
  if (csvFields.length >= 2) {
    const [left, right] = csvFields;
    if (left && right && isCrossLanguagePair(left, right)) {
      return hasPersian(left) && !hasLatin(left) && hasLatin(right)
        ? { first: right, second: left, delimiterType: 'csv', baseConfidence: 0.98 }
        : { first: left, second: right, delimiterType: 'csv', baseConfidence: 0.98 };
    }
  }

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

  const colonIdx = s.indexOf(':');
  if (colonIdx >= 1 && colonIdx < s.length - 1) {
    const left = cleanCsvField(s.slice(0, colonIdx));
    const right = cleanCsvField(s.slice(colonIdx + 1));
    if (left && right && isCrossLanguagePair(left, right)) {
      return orderCrossPair(left, right, 'colon', 0.98);
    }
  }

  const dashMatch = s.match(REGEX_DASH_SPLIT);
  if (dashMatch && dashMatch.index > 0 && dashMatch.index + dashMatch[0].length < s.length) {
    const left = cleanCsvField(s.slice(0, dashMatch.index));
    const right = cleanCsvField(s.slice(dashMatch.index + dashMatch[0].length));
    if (left && right && isCrossLanguagePair(left, right)) {
      return orderCrossPair(left, right, 'dash', 0.98);
    }
  }

  const equalsIdx = s.indexOf('=');
  if (equalsIdx >= 1 && equalsIdx < s.length - 1) {
    const left = cleanCsvField(s.slice(0, equalsIdx));
    const right = cleanCsvField(s.slice(equalsIdx + 1));
    if (left && right && isCrossLanguagePair(left, right)) {
      return orderCrossPair(left, right, 'equals', 0.98);
    }
  }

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
