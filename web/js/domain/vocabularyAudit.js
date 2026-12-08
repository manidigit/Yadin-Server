/**
 * Exact JavaScript port of Android Yadin VocabularyAuditService.kt + TextUtilities.kt audit helpers.
 * Pure ES module with zero DOM dependencies so it runs identically in browsers and Node tests.
 *
 * Capabilities:
 * 1. Safe Pre-Scan (zero mutation) producing a full LibraryAuditReport.
 * 2. Automatic word cleaning: multiline splitting, invisible chars, leading numbering/bullets/quotes,
 *    Spanish inverted punctuation repair, attached pair splitting, parenthetical Persian/POS extraction,
 *    mixed Latin/Persian separation, Arabic-to-Persian & ZWNJ normalization, Persian deduplication.
 * 3. Smart duplicate grouping & merging:
 *    - Definite article aware (`El trampolín` + `Trampolín`, keeping definite article & highest progress)
 *    - Accent-only variants (excluding Spanish diacritical minimal pairs like `si/sí`, `el/él`)
 *    - Slash dual forms (`Claro / clara` + `claro`)
 *    - Regular Spanish singular / plural pairs (`Testigo` + `Testigos`, moving plural to note)
 *    - Regular Spanish masculine / feminine pairs (`Rojo` + `Roja`, `El director` + `la directora`)
 *    - Suspicious near-spelling pairs with identical Persian translations -> Manual Review Queue.
 * 4. Execution plan builder combining deterministic fixes + manual user decisions.
 */

import {
  canonicalKey,
  cleanText,
  deduplicatePersianTranslations,
  hasLatin,
  hasPersian,
  normalizePersianTranslation,
  normalizeSpanishPunctuation,
  splitPairDetailed,
  splitTranslations,
} from './vocabularyParser.js';

const REGEX_PAREN_BRACKET = /^(.*?)\s*[(\[（]([^)\]）]+)[)\]）]\s*$/;
const REGEX_NUM_PREFIX = /^\s*[0-9۰-۹٠-٩]+\s*(?:[.)\-]|:|[-—])\s*/;
const REGEX_BULLET_PREFIX = /^[-—*•#»«➜→\s]+/;
const REGEX_SURROUNDING_SPANISH_PUNCT = /^[¿¡"'«»“”.,;:!?\-\s]+|[¿¡"'«»“”.,;:!?\-\s]+$/g;
const REGEX_TRAILING_PAREN_EXTRACT = /^(.*?)\s*\(([^()]+)\)\s*$/;
const REGEX_INLINE_PUNCT_FOR_KEY = /[¿¡?!.,;:"'«»“”()[\]{}]/g;
const REGEX_DIACRITICS = /[\u0300-\u036f]/g;
const REGEX_WHITESPACE = /\s+/g;
const REGEX_PAREN_BLOCK = /[(\[（«][^)\]）»]*[)\]）»]/g;
const REGEX_PERSIAN_NON_ALNUM = /[\u200C\u200F\u200E\s\-_،,.;؛:!؟?()[\]«»"'/\\]+/g;
const REGEX_ARABIC_DIACRITICS = /[\u064B-\u065F\u0670]/g;
const REGEX_EZAFE_HEH_YEH = /ه[\u200C\s]*ی(?=\s|$)/g;
const REGEX_LEADING_ARTICLE = /^(el\s*\/\s*la|la\s*\/\s*el|los\s*\/\s*las|las\s*\/\s*los|un\s*\/\s*una|el|la|los|las|un|una|unos|unas)\s+(.+)$/i;

const STRICT_POS_TAGS = new Set([
  'n', 'n.', 'noun', 'v', 'v.', 'verb', 'vt', 'vi', 'vr', 'v.t.', 'v.i.',
  'adj', 'adj.', 'adv', 'adv.', 'prep', 'prep.', 'conj', 'conj.', 'pron', 'pron.',
  'interj', 'interj.', 'art', 'art.', 'm', 'm.', 'f', 'f.', 'm/f', 'm./f.', 'pl', 'pl.',
  'sg', 'sg.', 'inf', 'inf.', 'masc', 'masc.', 'fem', 'fem.', 'sust', 'sust.',
  'اسم', 'فعل', 'صفت', 'قید', 'حرف اضافه', 'حرف ربط', 'ضمیر',
]);

const SUBJECT_PRONOUN_PREFIXES = new Set([
  'yo', 'tu', 'el', 'ella', 'usted',
  'nosotros', 'nosotras', 'vosotros', 'vosotras',
  'ellos', 'ellas', 'ustedes',
]);

const SPANISH_DIACRITICAL_TILDE_KEYS = new Set([
  'que', 'como', 'cuando', 'donde', 'adonde',
  'cual', 'cuales', 'quien', 'quienes',
  'cuanto', 'cuanta', 'cuantos', 'cuantas',
  'si', 'mas', 'aun', 'de', 'se', 'tu', 'mi', 'el', 'te', 'solo',
]);

const PERSIAN_STOPWORDS = new Set([
  'از', 'به', 'در', 'با', 'تا', 'که', 'بر', 'بی', 'هر', 'چه', 'نه', 'آن', 'این',
  'هم', 'یا', 'و', 'را', 'برای', 'یک', 'شدن', 'کردن', 'بودن', 'داشتن', 'است', 'می',
]);

const SPANISH_FALSE_PLURAL_PAIRS = new Set([
  'ante|antes',
  'gracia|gracias',
  'bien|bienes',
  'afuera|afueras',
  'coma|comas',
  'manual|manuales',
  'amarillo|amarillas',
  'amarilla|amarillas',
]);

const SPANISH_FALSE_GENDER_PAIRS = new Set([
  'el|la', 'caso|casa', 'paso|pasa', 'peso|pesa', 'piso|pisa', 'canto|canta',
  'libro|libra', 'puerto|puerta', 'suelo|suela', 'modo|moda', 'velo|vela',
  'banco|banca', 'bolso|bolsa', 'barco|barca', 'fruto|fruta', 'huerto|huerta',
  'leño|leña', 'leno|lena', 'manto|manta', 'marco|marca', 'ramo|rama',
  'plato|plata', 'punto|punta', 'río|ría', 'rio|ria', 'cesto|cesta',
  'cubo|cuba', 'foco|foca', 'gorro|gorra', 'hoyo|hoya', 'jarro|jarra',
  'lomo|loma', 'madero|madera', 'manzano|manzana', 'naranjo|naranja',
  'cerezo|cereza', 'ciruelo|ciruela', 'almendro|almendra', 'olivo|oliva',
  'palo|pala', 'pato|pata', 'pozo|poza', 'saco|saca', 'seto|seta',
  'tallo|talla', 'tramo|trama', 'cuento|cuenta', 'cuadro|cuadra', 'corte|corta',
  'negativo|negativa', 'castano|castana', 'mediano|mediana', 'fiero|fiera', 'perdon|perdona',
]);

const PERSIAN_GENDER_REPLACEMENTS = [
  ['پدربزرگ', 'مادربزرگ'],
  ['ناپدری', 'نامادری'],
  ['پدرزن', 'مادرزن'],
  ['پدرشوهر', 'مادرشوهر'],
  ['برادرزن', 'خواهرزن'],
  ['برادرشوهر', 'خواهرشوهر'],
  ['پسرعمو', 'دخترعمو'],
  ['پسرعمه', 'دخترعمه'],
  ['پسردایی', 'دختردایی'],
  ['پسرخاله', 'دخترخاله'],
  ['دوست‌پسر', 'دوست‌دختر'],
  ['دوست پسر', 'دوست دختر'],
  ['پسر', 'دختر'],
  ['مرد', 'زن'],
  ['برادر', 'خواهر'],
  ['عمو', 'عمه'],
  ['دایی', 'خاله'],
  ['پدر', 'مادر'],
  ['شوهر', 'همسر'],
  ['داماد', 'عروس'],
  ['مذکر', 'مؤنث'],
  ['مونث', 'مؤنث'],
];

const PERSIAN_GENDER_QUALIFIER_REGEX = /(?:^|\s+)(?:خانم|آقا|مؤنث|مونث|مذکر)(?=\s+|$)/g;

const STAGE_RANK = {
  LEARNED: 4,
  MONTHLY: 3,
  WEEKLY: 2,
  DAILY: 1,
};

function stripSpanishAccents(text) {
  return String(text || '').normalize('NFD').replace(REGEX_DIACRITICS, '');
}

function persianDedupeKey(text) {
  return cleanText(text)
    .replace(REGEX_ARABIC_DIACRITICS, '')
    .replace(REGEX_EZAFE_HEH_YEH, 'ه')
    .replace(REGEX_PERSIAN_NON_ALNUM, '')
    .toLowerCase();
}

function isStrictGrammarPosTag(inside) {
  const norm = cleanText(inside).toLowerCase();
  if (!norm || norm.length > 24) return false;
  if (STRICT_POS_TAGS.has(norm)) return true;
  const parts = norm.split(/[/،,\s]+/).filter(Boolean);
  return parts.length > 0 && parts.length <= 3 && parts.every((p) => STRICT_POS_TAGS.has(p));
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

/**
 * Cleans a raw Spanish headword, extracting accidentally attached Persian translations,
 * POS notes, numbering/bullets, quotes, and broken punctuation.
 */
export function cleanAndExtractWord(originalSource) {
  let text = String(originalSource || '').trim();
  const modifications = [];
  const extractedTranslations = [];
  const extractedNotes = [];

  // 0. Multiline splitting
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

  // 1. Standardize whitespace & invisible chars
  const normalized = cleanText(text);
  if (normalized !== text) {
    text = normalized;
    modifications.push('حذف کاراکترهای نامرئی و استانداردسازی فاصله');
  }

  // 2. Leading numbering & bullets
  const strippedNum = stripNumberingAndBullets(text);
  if (strippedNum && strippedNum !== text) {
    modifications.push('حذف شماره‌گذاری یا علامت آغازین');
    text = strippedNum;
  }

  // 3. Surrounding quotes
  const strippedQuotes = stripSurroundingQuotes(text);
  if (strippedQuotes && strippedQuotes !== text) {
    modifications.push('حذف گیومه یا نشانه‌های نقل‌قول');
    text = strippedQuotes;
  }

  // 3.5 Pre-punctuation repair
  const prePunct = normalizeSpanishPunctuation(text);
  if (prePunct !== text) {
    modifications.push('اصلاح نشانه‌گذاری اسپانیایی');
    text = prePunct;
  }

  // 4. Inline cross-language pair attached inside headword (e.g. "casa : خانه")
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

  // 5. Trailing parenthetical Persian translation or strict POS tag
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

  // 6. Mixed Latin + Persian script separation inside headword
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

  // 7. Final Spanish punctuation repair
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

function extractArticleAndCore(text) {
  const m = String(text || '').trim().match(REGEX_LEADING_ARTICLE);
  if (!m) {
    return { articlePrefix: null, gender: 'NONE', isDefinite: false, coreText: String(text || '').trim() };
  }
  const rawArt = m[1].toLowerCase().replace(/\s+/g, '');
  const core = m[2].trim();
  if (!core) {
    return { articlePrefix: null, gender: 'NONE', isDefinite: false, coreText: String(text || '').trim() };
  }

  switch (rawArt) {
    case 'el': return { articlePrefix: 'El', gender: 'MASCULINE', isDefinite: true, coreText: core };
    case 'los': return { articlePrefix: 'Los', gender: 'MASCULINE', isDefinite: true, coreText: core };
    case 'la': return { articlePrefix: 'La', gender: 'FEMININE', isDefinite: true, coreText: core };
    case 'las': return { articlePrefix: 'Las', gender: 'FEMININE', isDefinite: true, coreText: core };
    case 'el/la':
    case 'la/el': return { articlePrefix: 'El/La', gender: 'BOTH', isDefinite: true, coreText: core };
    case 'los/las':
    case 'las/los': return { articlePrefix: 'Los/Las', gender: 'BOTH', isDefinite: true, coreText: core };
    case 'un': return { articlePrefix: 'Un', gender: 'MASCULINE', isDefinite: false, coreText: core };
    case 'unos': return { articlePrefix: 'Unos', gender: 'MASCULINE', isDefinite: false, coreText: core };
    case 'una': return { articlePrefix: 'Una', gender: 'FEMININE', isDefinite: false, coreText: core };
    case 'unas': return { articlePrefix: 'Unas', gender: 'FEMININE', isDefinite: false, coreText: core };
    case 'un/una': return { articlePrefix: 'Un/Una', gender: 'BOTH', isDefinite: false, coreText: core };
    default: return { articlePrefix: null, gender: 'NONE', isDefinite: false, coreText: String(text || '').trim() };
  }
}

export function analyzeSpanishHeadword(rawText) {
  const cleaned = cleanText(rawText);
  if (!cleaned) {
    return {
      originalText: '',
      articlePrefix: null,
      isDefiniteArticle: false,
      gender: 'NONE',
      coreText: '',
      dedupeKey: '',
      accentInsensitiveKey: '',
      trailingParenNote: null,
      slashVariantKeys: [],
      isSlashDualForm: false,
      hasEllipsis: false,
      hasExclamation: false,
      hasQuestion: false,
    };
  }

  const hasEllipsis = cleaned.includes('...') || cleaned.includes('…');
  const hasExclamation = cleaned.startsWith('¡') || cleaned.endsWith('!');
  const hasQuestion = cleaned.startsWith('¿') || cleaned.endsWith('?');

  const punctStripped = cleaned.replace(REGEX_SURROUNDING_SPANISH_PUNCT, '').trim() || cleaned;

  let workingText = punctStripped;
  let trailingParenNote = null;
  let articlePrefix = null;
  let gender = 'NONE';
  let isDefinite = false;

  const parenMatch = workingText.match(REGEX_TRAILING_PAREN_EXTRACT);
  if (parenMatch) {
    const beforeParen = parenMatch[1].trim();
    const insideParen = parenMatch[2].trim();
    if (beforeParen && insideParen) {
      const insideLower = insideParen.toLowerCase();
      if (insideLower === 'el' || insideLower === 'los') {
        workingText = beforeParen;
        articlePrefix = insideLower === 'el' ? 'El' : 'Los';
        gender = 'MASCULINE';
        isDefinite = true;
      } else if (insideLower === 'la' || insideLower === 'las') {
        workingText = beforeParen;
        articlePrefix = insideLower === 'la' ? 'La' : 'Las';
        gender = 'FEMININE';
        isDefinite = true;
      } else if (insideLower === 'el/la' || insideLower === 'el / la' || insideLower === 'la/el') {
        workingText = beforeParen;
        articlePrefix = 'El/La';
        gender = 'BOTH';
        isDefinite = true;
      } else {
        workingText = beforeParen;
        trailingParenNote = insideParen;
      }
    }
  }

  let coreText = workingText;
  let slashVariantKeys = [];
  let isSlashDualForm = false;

  const extracted = extractArticleAndCore(workingText);
  if (extracted.articlePrefix) {
    articlePrefix = extracted.articlePrefix;
    gender = extracted.gender;
    isDefinite = extracted.isDefinite;
    coreText = extracted.coreText;
  }

  if (workingText.includes('/')) {
    const slashParts = workingText.split('/')
      .map((p) => p.trim().replace(REGEX_SURROUNDING_SPANISH_PUNCT, '').trim())
      .filter(Boolean);
    if (slashParts.length === 2) {
      const firstPart = slashParts[0];
      const secondRaw = slashParts[1];
      let expandedSecond = secondRaw;
      if (secondRaw.toLowerCase() === 'a' && firstPart.toLowerCase().endsWith('o')) {
        expandedSecond = firstPart.slice(0, -1) + 'a';
      } else if (secondRaw.toLowerCase() === 'as' && firstPart.toLowerCase().endsWith('os')) {
        expandedSecond = firstPart.slice(0, -2) + 'as';
      } else if (secondRaw.toLowerCase() === 'o' && firstPart.toLowerCase().endsWith('a')) {
        expandedSecond = firstPart.slice(0, -1) + 'o';
      } else if (secondRaw.toLowerCase() === 'os' && firstPart.toLowerCase().endsWith('as')) {
        expandedSecond = firstPart.slice(0, -2) + 'os';
      }
      const partAnalyses = [firstPart, expandedSecond].map((p) => extractArticleAndCore(p));
      const variantCores = partAnalyses.map((p) => p.coreText);
      const variantKeys = Array.from(new Set(
        variantCores
          .map((c) => c.toLowerCase().replace(REGEX_INLINE_PUNCT_FOR_KEY, ' ').replace(REGEX_WHITESPACE, ' ').trim())
          .filter(Boolean)
      ));

      if (variantKeys.length === 1 && partAnalyses.some((p) => p.articlePrefix)) {
        coreText = variantCores[0];
        articlePrefix = 'El/La';
        gender = 'BOTH';
        isDefinite = true;
        isSlashDualForm = true;
        slashVariantKeys = variantKeys;
      } else if (variantKeys.length === 2) {
        isSlashDualForm = true;
        slashVariantKeys = variantKeys;
        if (partAnalyses.every((p) => p.articlePrefix)) {
          gender = 'BOTH';
          isDefinite = partAnalyses.some((p) => p.isDefinite);
        }
      }
    }
  }

  const rawDedupe = coreText.toLowerCase().replace(REGEX_INLINE_PUNCT_FOR_KEY, ' ').replace(REGEX_WHITESPACE, ' ').trim();
  const dedupeKey = rawDedupe || canonicalKey(cleaned);
  const accentInsensitiveKey = stripSpanishAccents(dedupeKey).replace(REGEX_WHITESPACE, ' ').trim();

  return {
    originalText: cleaned,
    articlePrefix,
    isDefiniteArticle: isDefinite,
    gender,
    coreText,
    dedupeKey,
    accentInsensitiveKey,
    trailingParenNote,
    slashVariantKeys,
    isSlashDualForm,
    hasEllipsis,
    hasExclamation,
    hasQuestion,
  };
}

export function hasPersianTranslationOverlap(transA, transB) {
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
    if (a.length < 5) continue;
    for (const b of keysB) {
      if (b.length < 5) continue;
      const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
      if (longer.length >= 6 && longer.startsWith(shorter)) {
        const rem = longer.slice(shorter.length);
        if (rem === 'ی' || derivational.has(rem)) continue;
        if (pluralSuffixes.has(rem)) return true;
      }
    }
  }

  const toTokens = (arr) => new Set(
    arr
      .flatMap((s) => s.replace(REGEX_PAREN_BLOCK, '').split(REGEX_PERSIAN_NON_ALNUM))
      .map((t) => persianDedupeKey(t))
      .filter((t) => t.length >= 3 && !PERSIAN_STOPWORDS.has(t))
  );
  const tokensA = toTokens(atomicA);
  const tokensB = toTokens(atomicB);
  if (tokensA.size >= 2 && tokensB.size >= 2) {
    let shared = 0;
    for (const t of tokensA) if (tokensB.has(t)) shared++;
    const minTokens = Math.min(tokensA.size, tokensB.size);
    if (shared >= 2 || (minTokens >= 2 && shared / minTokens >= 0.5)) return true;
  }
  return false;
}

export function isSpanishWordPluralOf(pluralToken, singularToken) {
  const p = stripSpanishAccents(String(pluralToken || '').trim().toLowerCase());
  const s = stripSpanishAccents(String(singularToken || '').trim().toLowerCase());
  if (s.length < 3 || p.length < 4 || p === s) return false;
  if (SPANISH_FALSE_PLURAL_PAIRS.has(`${s}|${p}`)) return false;
  if (s.endsWith('z')) return p === `${s.slice(0, -1)}ces`;
  if ('aeiou'.includes(s[s.length - 1])) return p === `${s}s`;
  if ('rlndjsxy'.includes(s[s.length - 1])) return p === `${s}es`;
  return false;
}

export function isSpanishPhrasePluralOf(pluralAnalysis, singularAnalysis, pluralPersianTranslations = []) {
  if (pluralAnalysis.hasExclamation || pluralAnalysis.hasQuestion || pluralAnalysis.hasEllipsis) return false;
  if (singularAnalysis.hasExclamation || singularAnalysis.hasQuestion || singularAnalysis.hasEllipsis) return false;
  if (pluralAnalysis.isSlashDualForm) return false;
  if (/[.?!¿¡]/.test(pluralAnalysis.coreText) || /[.?!¿¡]/.test(singularAnalysis.coreText)) return false;

  const pWords = pluralAnalysis.accentInsensitiveKey.split(/\s+/).filter(Boolean);
  if (pWords.length < 1 || pWords.length > 5 || SUBJECT_PRONOUN_PREFIXES.has(pWords[0])) return false;

  if (pWords.length === 1 && pluralPersianTranslations.length > 0) {
    const hasSecondPerson = pluralPersianTranslations.some((tr) => {
      const c = cleanText(tr);
      return c.startsWith('تو ') || c.includes(' تو ');
    });
    if (hasSecondPerson) return false;
  }

  if (singularAnalysis.isSlashDualForm) {
    if (pWords.length !== 1) return false;
    return singularAnalysis.slashVariantKeys.some((vk) => {
      const vClean = stripSpanishAccents(vk.trim());
      return !vClean.includes(' ') && isSpanishWordPluralOf(pWords[0], vClean);
    });
  }

  const sWords = singularAnalysis.accentInsensitiveKey.split(/\s+/).filter(Boolean);
  if (pWords.length !== sWords.length || SUBJECT_PRONOUN_PREFIXES.has(sWords[0])) return false;
  if (!isSpanishWordPluralOf(pWords[0], sWords[0])) return false;
  for (let i = 1; i < pWords.length; i++) {
    if (pWords[i] !== sWords[i] && !isSpanishWordPluralOf(pWords[i], sWords[i])) return false;
  }
  return true;
}

function singularCandidatesForWord(word) {
  const w = stripSpanishAccents(String(word || '').trim().toLowerCase());
  if (w.length < 4) return [];
  const res = [];
  if (w.length >= 5 && w.endsWith('ces')) res.push(`${w.slice(0, -3)}z`);
  if (w.length >= 5 && w.endsWith('es') && 'rlndjsxy'.includes(w[w.length - 3])) res.push(w.slice(0, -2));
  if (w.length >= 4 && w.endsWith('s') && 'aeiou'.includes(w[w.length - 2])) res.push(w.slice(0, -1));
  return Array.from(new Set(res));
}

function spanishSingularCandidateKeys(analysis) {
  if (analysis.hasExclamation || analysis.hasQuestion || analysis.hasEllipsis || analysis.isSlashDualForm) return [];
  if (/[.?!¿¡]/.test(analysis.coreText)) return [];
  const words = analysis.accentInsensitiveKey.split(/\s+/).filter(Boolean);
  if (words.length < 1 || words.length > 5 || SUBJECT_PRONOUN_PREFIXES.has(words[0])) return [];
  const firstSings = singularCandidatesForWord(words[0]);
  if (firstSings.length === 0) return [];
  if (words.length === 1) return firstSings;

  let partials = firstSings;
  for (let i = 1; i < words.length; i++) {
    const opts = Array.from(new Set([words[i], ...singularCandidatesForWord(words[i])]));
    const next = [];
    for (const p of partials) {
      for (const o of opts) next.push(`${p} ${o}`);
    }
    partials = next;
  }
  return Array.from(new Set(partials));
}

export function isFalseSpanishGenderPair(wordA, wordB) {
  const a = stripSpanishAccents(String(wordA || '').trim().toLowerCase());
  const b = stripSpanishAccents(String(wordB || '').trim().toLowerCase());
  return SPANISH_FALSE_GENDER_PAIRS.has(`${a}|${b}`) || SPANISH_FALSE_GENDER_PAIRS.has(`${b}|${a}`);
}

function neutralizePersianGenderTerms(text) {
  let normalized = cleanText(text);
  const withoutQualifiers = normalized.replace(PERSIAN_GENDER_QUALIFIER_REGEX, ' ').trim();
  if (withoutQualifiers) normalized = withoutQualifiers;
  for (const [mascTerm, femTerm] of PERSIAN_GENDER_REPLACEMENTS) {
    normalized = normalized.split(femTerm).join(mascTerm);
  }
  return normalized;
}

function isLikelyConjugatedPersianVerb(translations) {
  if (!translations || translations.length === 0) return false;
  const markers = ['می‌کند', 'می کند', 'می‌آورد', 'می آورد', 'می‌خواهم', 'می خواهم', 'ببخشید', 'بیاور'];
  return translations.some((tr) => {
    const c = cleanText(tr);
    return markers.some((m) => c.includes(m));
  });
}

function isSpanishWordMasculineOfFeminine(mascToken, femToken) {
  const m = stripSpanishAccents(String(mascToken || '').trim().toLowerCase());
  const f = stripSpanishAccents(String(femToken || '').trim().toLowerCase());
  if (m.length < 3 || f.length < 3 || m === f) return false;
  if (m.includes(' ') || f.includes(' ') || m.includes('/') || f.includes('/')) return false;
  if (isFalseSpanishGenderPair(m, f)) return false;
  if (m.endsWith('o')) return f === `${m.slice(0, -1)}a`;
  if (m.endsWith('or')) return f === `${m}a`;
  if (m.length >= 4 && (m.endsWith('on') || m.endsWith('es') || m.endsWith('an') || m.endsWith('in'))) {
    return f === `${m}a`;
  }
  return false;
}

function isOrderedMascFemPair(mascAnalysis, femAnalysis, mascTrans = [], femTrans = []) {
  if (mascAnalysis.hasExclamation || mascAnalysis.hasQuestion || mascAnalysis.hasEllipsis) return false;
  if (femAnalysis.hasExclamation || femAnalysis.hasQuestion || femAnalysis.hasEllipsis) return false;
  if (mascAnalysis.isSlashDualForm || femAnalysis.isSlashDualForm) return false;
  if (/[.?!¿¡]/.test(mascAnalysis.coreText) || /[.?!¿¡]/.test(femAnalysis.coreText)) return false;
  if (mascAnalysis.gender === 'FEMININE' || femAnalysis.gender === 'MASCULINE') return false;

  const mWords = mascAnalysis.accentInsensitiveKey.split(/\s+/).filter(Boolean);
  const fWords = femAnalysis.accentInsensitiveKey.split(/\s+/).filter(Boolean);
  if (mWords.length !== 1 || fWords.length !== 1) return false;
  if (!isSpanishWordMasculineOfFeminine(mWords[0], fWords[0])) return false;

  if (mascTrans.length > 0 && femTrans.length > 0) {
    if (isLikelyConjugatedPersianVerb(mascTrans) !== isLikelyConjugatedPersianVerb(femTrans)) return false;
    if (hasPersianTranslationOverlap(mascTrans, femTrans)) return true;
    const neutM = mascTrans.map(neutralizePersianGenderTerms);
    const neutF = femTrans.map(neutralizePersianGenderTerms);
    return hasPersianTranslationOverlap(neutM, neutF);
  }
  return true;
}

export function isSpanishMasculineFemininePair(a, b, transA = [], transB = []) {
  return isOrderedMascFemPair(a, b, transA, transB) || isOrderedMascFemPair(b, a, transB, transA);
}

function spanishGenderPartnerCandidateKeys(analysis) {
  if (analysis.hasExclamation || analysis.hasQuestion || analysis.hasEllipsis || analysis.isSlashDualForm) return [];
  if (/[.?!¿¡]/.test(analysis.coreText)) return [];
  const words = analysis.accentInsensitiveKey.split(/\s+/).filter(Boolean);
  if (words.length !== 1) return [];
  const w = words[0];
  if (w.length < 3) return [];

  const res = [];
  if (w.endsWith('o')) res.push(`${w.slice(0, -1)}a`);
  else if (w.endsWith('a')) {
    res.push(`${w.slice(0, -1)}o`);
    const stem = w.slice(0, -1);
    if (stem.endsWith('or') || (stem.length >= 4 && (stem.endsWith('on') || stem.endsWith('es') || stem.endsWith('an') || stem.endsWith('in')))) {
      res.push(stem);
    }
  } else if (w.endsWith('or') || (w.length >= 4 && (w.endsWith('on') || w.endsWith('es') || w.endsWith('an') || w.endsWith('in')))) {
    res.push(`${w}a`);
  }
  return Array.from(new Set(res));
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

function areSpanishNearSpellingVariants(keyA, keyB) {
  if (!keyA || !keyB || keyA === keyB) return false;
  if (Math.min(keyA.length, keyB.length) < 4) return false;
  if (Math.abs(keyA.length - keyB.length) > 2) return false;
  const dist = levenshtein(keyA, keyB);
  return dist >= 1 && dist <= 2 && dist / Math.max(keyA.length, keyB.length) <= 0.34;
}

function hasToneConflict(items) {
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

function hasGroupTranslationOverlap(items) {
  if (items.length <= 1) return false;
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (hasPersianTranslationOverlap(items[i].allPersian, items[j].allPersian)) return true;
    }
  }
  return false;
}

function isPluralInGroup(candidate, group) {
  return group.some((other) =>
    other.concept.id !== candidate.concept.id
    && isSpanishPhrasePluralOf(candidate.spanishAnalysis, other.spanishAnalysis, candidate.allPersian)
  );
}

function isSubjectPronounVerbDrill(item) {
  const words = item.spanishAnalysis.accentInsensitiveKey.split(/\s+/).filter(Boolean);
  return words.length >= 2 && SUBJECT_PRONOUN_PREFIXES.has(words[0]);
}

function countDiacritics(s) {
  return (String(s || '').normalize('NFD').match(REGEX_DIACRITICS) || []).length;
}

function selectPreferredSpanishHeadword(items) {
  if (!items || items.length === 0) return '';
  const nonPlural = items.filter((it) => !isPluralInGroup(it, items));
  const pool = nonPlural.length > 0 ? nonPlural : items;

  // Check if this is a clean masculine + feminine pair -> format "Masc / Fem"
  if (pool.length === 2) {
    const [a, b] = pool;
    if (isOrderedMascFemPair(a.spanishAnalysis, b.spanishAnalysis, a.allPersian, b.allPersian)) {
      return `${a.cleaned.cleanSourceText} / ${b.cleaned.cleanSourceText}`;
    }
    if (isOrderedMascFemPair(b.spanishAnalysis, a.spanishAnalysis, b.allPersian, a.allPersian)) {
      return `${b.cleaned.cleanSourceText} / ${a.cleaned.cleanSourceText}`;
    }
  }

  // Otherwise rank: slash dual form > definite article > any article > more Spanish diacritics > cleaner length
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

function selectPrimaryConcept(items) {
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

function mergeNoteChunks(chunks) {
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

function extractConceptParts(concept) {
  const contents = Array.isArray(concept?.contents) ? concept.contents : [];
  const esRows = contents
    .filter((c) => c.languageCode === 'es')
    .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0));
  const faRows = contents
    .filter((c) => c.languageCode === 'fa')
    .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0));
  const otherRows = contents.filter((c) => c.languageCode !== 'es' && c.languageCode !== 'fa');
  const primaryEs = esRows[0]?.text || contents[0]?.text || '';
  const allFaTexts = faRows.map((r) => r.text).filter(Boolean);
  const existingNotes = contents.map((r) => r.note).filter((n) => typeof n === 'string' && n.trim() !== '');
  const catIds = Array.isArray(concept?.categoryIds) && concept.categoryIds.length > 0
    ? [...concept.categoryIds]
    : (concept?.categoryId ? [concept.categoryId] : []);
  return { esRows, faRows, otherRows, primaryEs, allFaTexts, existingNotes, catIds };
}

function partitionDuplicateGroups(workingList) {
  const definiteMergeGroups = [];
  const suspiciousGroups = [];
  const mergedIds = new Set();
  const suspiciousIds = new Set();

  // 1. Group by dedupeKey (article-stripped, accent-sensitive)
  const byDedupeKey = new Map();
  for (const w of workingList) {
    const dk = w.spanishAnalysis.dedupeKey;
    if (!dk) continue;
    if (!byDedupeKey.has(dk)) byDedupeKey.set(dk, []);
    byDedupeKey.get(dk).push(w);
  }

  // 2. Accent-only differences (accentInsensitiveKey equal, dedupeKey differs)
  const byAccentInsensitive = new Map();
  for (const [dk, list] of byDedupeKey.entries()) {
    if (dk.length < 3) continue;
    const ak = list[0].spanishAnalysis.accentInsensitiveKey;
    if (!ak) continue;
    if (!byAccentInsensitive.has(ak)) byAccentInsensitive.set(ak, []);
    byAccentInsensitive.get(ak).push({ key: dk, items: list });
  }

  const processedDedupeKeys = new Set();
  for (const [accentKey, buckets] of byAccentInsensitive.entries()) {
    if (!accentKey || buckets.length <= 1 || SPANISH_DIACRITICAL_TILDE_KEYS.has(accentKey)) continue;
    const combined = buckets.flatMap((b) => b.items);
    const hasMasc = combined.some((it) => it.spanishAnalysis.gender === 'MASCULINE');
    const hasFem = combined.some((it) => it.spanishAnalysis.gender === 'FEMININE');
    const hasGenderConflict = hasMasc && hasFem && combined.every((it) => it.spanishAnalysis.gender !== 'BOTH');
    const toneConflict = hasToneConflict(combined);
    const hasOverlap = hasGroupTranslationOverlap(combined);
    const isMultiWord = accentKey.split(/\s+/).filter(Boolean).length >= 3;

    if (!hasGenderConflict && !toneConflict && (hasOverlap || isMultiWord)) {
      definiteMergeGroups.push({ items: combined, reason: 'یکسان با تفاوت آکسان/تیلده' });
      combined.forEach((it) => mergedIds.add(it.concept.id));
      buckets.forEach((b) => processedDedupeKeys.add(b.key));
    } else if (!toneConflict && hasOverlap) {
      suspiciousGroups.push({ items: combined, reason: 'شباهت املایی (آکسان/جنسیت) با ترجمه مشترک' });
      combined.forEach((it) => suspiciousIds.add(it.concept.id));
    }
  }

  // 3. Exact dedupeKey groups (e.g. El trampolín & Trampolín)
  for (const [dk, items] of byDedupeKey.entries()) {
    if (processedDedupeKeys.has(dk) || items.length <= 1) continue;
    const hasMasc = items.some((it) => it.spanishAnalysis.gender === 'MASCULINE');
    const hasFem = items.some((it) => it.spanishAnalysis.gender === 'FEMININE');
    const hasBoth = items.some((it) => it.spanishAnalysis.gender === 'BOTH');
    const hasGenderConflict = hasMasc && hasFem && !hasBoth;
    const toneConflict = hasToneConflict(items);
    const hasOverlap = hasGroupTranslationOverlap(items);

    const onlyIndefVsBare = items.every((it) => !it.spanishAnalysis.isDefiniteArticle)
      && items.some((it) => it.spanishAnalysis.articlePrefix && !it.spanishAnalysis.isDefiniteArticle)
      && items.some((it) => !it.spanishAnalysis.articlePrefix);

    const isDefinite = !toneConflict
      && (hasGenderConflict ? hasOverlap : (onlyIndefVsBare ? hasOverlap : true));

    if (isDefinite) {
      definiteMergeGroups.push({ items, reason: 'واژه تکراری (هم‌کلید / حرف تعریف El-La)' });
      items.forEach((it) => mergedIds.add(it.concept.id));
    } else if (!toneConflict && hasOverlap) {
      suspiciousGroups.push({ items, reason: 'تضاد جنسیت حرف تعریف با ترجمه مشابه' });
      items.forEach((it) => suspiciousIds.add(it.concept.id));
    }
  }

  // 4. Slash dual forms vs single variants
  for (const slashItem of workingList) {
    if (!slashItem.spanishAnalysis.isSlashDualForm || slashItem.spanishAnalysis.slashVariantKeys.length < 2) continue;
    if (mergedIds.has(slashItem.concept.id)) continue;
    const vKeys = slashItem.spanishAnalysis.slashVariantKeys;
    if (vKeys.length === 2 && isFalseSpanishGenderPair(vKeys[0], vKeys[1])) continue;

    const matched = [];
    const seen = new Set();
    for (const vk of vKeys) {
      for (const cand of (byDedupeKey.get(vk) || [])) {
        if (cand.concept.id === slashItem.concept.id || mergedIds.has(cand.concept.id) || seen.has(cand.concept.id)) continue;
        if (hasToneConflict([slashItem, cand])) continue;
        seen.add(cand.concept.id);
        matched.push(cand);
      }
    }
    if (matched.length > 0) {
      const combined = [slashItem, ...matched];
      if (!hasToneConflict(combined) && hasGroupTranslationOverlap(combined)) {
        definiteMergeGroups.push({ items: combined, reason: 'فرم اسلش‌دار و حالت تکی هم‌معنی' });
        combined.forEach((it) => mergedIds.add(it.concept.id));
      }
    }
  }

  // Build accentInsensitiveKey bucket for O(1) plural & gender partner matching
  const byAccentAll = new Map();
  const addAccentBucket = (k, item) => {
    if (!k) return;
    if (!byAccentAll.has(k)) byAccentAll.set(k, []);
    const arr = byAccentAll.get(k);
    if (!arr.some((x) => x.concept.id === item.concept.id)) arr.push(item);
  };
  for (const w of workingList) {
    addAccentBucket(w.spanishAnalysis.accentInsensitiveKey, w);
    for (const sv of w.spanishAnalysis.slashVariantKeys) {
      addAccentBucket(analyzeSpanishHeadword(sv).accentInsensitiveKey, w);
    }
  }

  // 4.5 Singular / plural pairs
  const singularToPlurals = new Map();
  for (const pluralItem of workingList) {
    if (mergedIds.has(pluralItem.concept.id)) continue;
    const singKeys = spanishSingularCandidateKeys(pluralItem.spanishAnalysis);
    if (singKeys.length === 0) continue;

    let bestSingular = null;
    for (const sk of singKeys) {
      for (const cand of (byAccentAll.get(sk) || [])) {
        if (cand.concept.id === pluralItem.concept.id) continue;
        if (
          isSpanishPhrasePluralOf(pluralItem.spanishAnalysis, cand.spanishAnalysis, pluralItem.allPersian)
          && !hasToneConflict([cand, pluralItem])
        ) {
          bestSingular = cand;
          break;
        }
      }
      if (bestSingular) break;
    }

    if (bestSingular) {
      const existingGroup = definiteMergeGroups.find((g) => g.items.some((x) => x.concept.id === bestSingular.concept.id));
      if (existingGroup) {
        if (!existingGroup.items.some((x) => x.concept.id === pluralItem.concept.id)) {
          existingGroup.items.push(pluralItem);
          mergedIds.add(pluralItem.concept.id);
        }
      } else if (!mergedIds.has(bestSingular.concept.id)) {
        if (!singularToPlurals.has(bestSingular.concept.id)) singularToPlurals.set(bestSingular.concept.id, []);
        singularToPlurals.get(bestSingular.concept.id).push(pluralItem);
      }
    }
  }

  const workingById = new Map(workingList.map((w) => [w.concept.id, w]));
  for (const [singId, plurals] of singularToPlurals.entries()) {
    const singItem = workingById.get(singId);
    if (!singItem || mergedIds.has(singId)) continue;
    const validPlurals = plurals.filter((p) => !mergedIds.has(p.concept.id));
    if (validPlurals.length > 0) {
      const combined = [singItem, ...validPlurals];
      definiteMergeGroups.push({ items: combined, reason: 'ادغام فرم مفرد و جمع اسپانیایی' });
      combined.forEach((it) => mergedIds.add(it.concept.id));
    }
  }

  // 4.6 Masculine / feminine pairs (e.g. Rojo + Roja, El director + la directora)
  for (const item of workingList) {
    if (mergedIds.has(item.concept.id)) continue;
    const partnerKeys = spanishGenderPartnerCandidateKeys(item.spanishAnalysis);
    if (partnerKeys.length === 0) continue;

    const partners = [];
    const seen = new Set();
    for (const pk of partnerKeys) {
      for (const cand of (byAccentAll.get(pk) || [])) {
        if (cand.concept.id === item.concept.id || mergedIds.has(cand.concept.id) || seen.has(cand.concept.id)) continue;
        if (
          isSpanishMasculineFemininePair(item.spanishAnalysis, cand.spanishAnalysis, item.allPersian, cand.allPersian)
          && !hasToneConflict([item, cand])
        ) {
          seen.add(cand.concept.id);
          partners.push(cand);
        }
      }
    }
    if (partners.length > 0) {
      const combined = [item, ...partners];
      definiteMergeGroups.push({ items: combined, reason: 'ادغام جفت مذکر و مؤنث اسپانیایی' });
      combined.forEach((it) => mergedIds.add(it.concept.id));
    }
  }

  // 5. Suspicious near-spelling variants with identical Persian translation -> Manual Review Queue
  const byPersianKey = new Map();
  for (const item of workingList) {
    if (mergedIds.has(item.concept.id)) continue;
    if (isSubjectPronounVerbDrill(item) || item.spanishAnalysis.isSlashDualForm) continue;
    const faKeys = Array.from(new Set(
      item.allPersian.map((t) => persianDedupeKey(t)).filter((k) => k.length >= 2)
    ));
    for (const fk of faKeys) {
      if (!byPersianKey.has(fk)) byPersianKey.set(fk, []);
      byPersianKey.get(fk).push(item);
    }
  }

  const pairedNear = new Set();
  for (const bucket of byPersianKey.values()) {
    if (bucket.length < 2 || bucket.length > 10) continue;
    for (let i = 0; i < bucket.length; i++) {
      for (let j = i + 1; j < bucket.length; j++) {
        const a = bucket[i];
        const b = bucket[j];
        if (a.concept.id === b.concept.id) continue;
        const pairId = a.concept.id < b.concept.id ? `${a.concept.id}|${b.concept.id}` : `${b.concept.id}|${a.concept.id}`;
        if (pairedNear.has(pairId)) continue;
        const keyA = a.spanishAnalysis.accentInsensitiveKey;
        const keyB = b.spanishAnalysis.accentInsensitiveKey;
        if (hasToneConflict([a, b]) || isFalseSpanishGenderPair(keyA, keyB)) continue;
        const aInf = !a.spanishAnalysis.articlePrefix && /(?:ar|er|ir)$/.test(keyA);
        const bInf = !b.spanishAnalysis.articlePrefix && /(?:ar|er|ir)$/.test(keyB);
        if ((aInf && b.spanishAnalysis.articlePrefix) || (bInf && a.spanishAnalysis.articlePrefix)) continue;

        if (areSpanishNearSpellingVariants(keyA, keyB)) {
          pairedNear.add(pairId);
          if (!suspiciousIds.has(a.concept.id) || !suspiciousIds.has(b.concept.id)) {
            suspiciousGroups.push({ items: [a, b], reason: 'ترجمه فارسی یکسان با املای نزدیک اسپانیایی' });
            suspiciousIds.add(a.concept.id);
            suspiciousIds.add(b.concept.id);
          }
        }
      }
    }
  }

  const singleItems = workingList.filter((w) => !mergedIds.has(w.concept.id));
  return { definiteMergeGroups, suspiciousGroups, singleItems };
}

/**
 * Step 1: Safe Pre-Scan without modifying any database records.
 *
 * @param {Array<object>} concepts Active concepts in the chosen scope (personal OR global)
 * @param {{ learningMap?: Map<string, object>, dismissedIds?: Set<string> }} [options]
 */
export function scanVocabularyForAudit(concepts, options = {}) {
  const activeConcepts = (concepts || []).filter((c) => c && c.active !== false);
  const learningMap = options.learningMap instanceof Map ? options.learningMap : new Map();
  const dismissedIds = options.dismissedIds instanceof Set ? options.dismissedIds : new Set();

  if (activeConcepts.length === 0) {
    return {
      totalScanned: 0,
      mergedGroups: [],
      cleanedSingles: [],
      reviewItems: [],
      mergedCount: 0,
      cleanedCount: 0,
      totalRemaining: 0,
      actionsPreview: [],
    };
  }

  const workingList = activeConcepts.map((concept) => {
    const parts = extractConceptParts(concept);
    const cleaned = cleanAndExtractWord(parts.primaryEs);
    const spanishAnalysis = analyzeSpanishHeadword(cleaned.cleanSourceText);
    const learningState = learningMap.get(`${concept.id}:NORMAL`)
      || learningMap.get(`${concept.id}:REVERSE`)
      || null;
    const allPersian = [...parts.allFaTexts, ...cleaned.extractedTranslations].filter(Boolean);

    return {
      concept,
      parts,
      cleaned,
      spanishAnalysis,
      learningState,
      allPersian,
    };
  });

  const { definiteMergeGroups, suspiciousGroups, singleItems } = partitionDuplicateGroups(workingList);

  const mergedGroups = [];
  const actionsPreview = [];
  let mergedCount = 0;

  for (const group of definiteMergeGroups) {
    const items = group.items;
    if (items.length <= 1) continue;

    const primary = selectPrimaryConcept(items);
    const duplicates = items.filter((it) => it.concept.id !== primary.concept.id);
    const pluralItems = items.filter((it) => isPluralInGroup(it, items));
    const nonPluralItems = items.filter((it) => !isPluralInGroup(it, items));
    const sourceTransPool = nonPluralItems.length > 0 ? nonPluralItems : items;

    const preferredSourceText = selectPreferredSpanishHeadword(items) || primary.cleaned.cleanSourceText;

    const rawTrans = [];
    for (const it of sourceTransPool) {
      rawTrans.push(...it.parts.allFaTexts, ...it.cleaned.extractedTranslations);
    }
    if (rawTrans.length === 0) {
      for (const it of pluralItems) {
        rawTrans.push(...it.parts.allFaTexts, ...it.cleaned.extractedTranslations);
      }
    }
    const normalizedTrans = rawTrans
      .map((t) => normalizePersianTranslation(t, preferredSourceText))
      .filter(Boolean);
    const mergedTranslations = deduplicatePersianTranslations(normalizedTrans);
    const finalTranslations = mergedTranslations.length > 0
      ? mergedTranslations
      : Array.from(new Set(normalizedTrans));

    const noteChunks = [];
    for (const it of items) {
      noteChunks.push(...it.parts.existingNotes, ...it.cleaned.extractedNotes);
    }
    for (const pItem of pluralItems) {
      const pSrc = pItem.cleaned.cleanSourceText || pItem.parts.primaryEs;
      if (pSrc) {
        const pTrans = pItem.allPersian
          .map((t) => normalizePersianTranslation(t, pSrc))
          .filter(Boolean);
        noteChunks.push(
          pTrans.length > 0 ? `حالت جمع: ${pSrc} (${pTrans.join('، ')})` : `حالت جمع: ${pSrc}`
        );
      }
    }
    for (const it of sourceTransPool) {
      const parenNote = it.spanishAnalysis.trailingParenNote;
      if (parenNote && !preferredSourceText.toLowerCase().includes(parenNote.toLowerCase())) {
        noteChunks.push(`توضیح واژه: ${parenNote}`);
      }
    }
    const mergedNote = mergeNoteChunks(noteChunks);
    const mergedCategoryIds = Array.from(new Set(items.flatMap((it) => it.parts.catIds)));

    mergedCount += duplicates.length;
    mergedGroups.push({
      primary,
      duplicates,
      preferredSourceText,
      mergedTranslations: finalTranslations,
      mergedNote,
      mergedCategoryIds,
      reason: group.reason,
    });

    actionsPreview.push({
      type: 'MERGE',
      title: preferredSourceText,
      subtitle: `${items.map((it) => it.parts.primaryEs).join(' + ')} ← ${preferredSourceText}`,
      detail: `${group.reason} (${duplicates.length} مورد ادغام می‌شود)`,
    });
  }

  // Deterministic cleaning on non-merged single items
  const cleanedSingles = [];
  const reviewItems = [];
  const suspiciousConceptIds = new Set();

  for (const sGroup of suspiciousGroups) {
    if (sGroup.items.length < 2) continue;
    const [a, b] = sGroup.items;
    if (dismissedIds.has(a.concept.id) && dismissedIds.has(b.concept.id)) continue;
    suspiciousConceptIds.add(a.concept.id);
    suspiciousConceptIds.add(b.concept.id);

    const primary = selectPrimaryConcept(sGroup.items);
    const secondary = sGroup.items.find((x) => x.concept.id !== primary.concept.id) || b;
    const combinedTrans = deduplicatePersianTranslations([
      ...primary.allPersian,
      ...secondary.allPersian,
    ].map((t) => normalizePersianTranslation(t, primary.cleaned.cleanSourceText)).filter(Boolean));

    reviewItems.push({
      id: `dup:${primary.concept.id}:${secondary.concept.id}`,
      kind: 'SUSPICIOUS_DUPLICATE',
      conceptId: primary.concept.id,
      partnerConceptId: secondary.concept.id,
      primaryConcept: primary.concept,
      partnerConcept: secondary.concept,
      originalWord: primary.parts.primaryEs,
      originalTranslation: primary.parts.allFaTexts.join('، '),
      partnerWord: secondary.parts.primaryEs,
      partnerTranslation: secondary.parts.allFaTexts.join('، '),
      suggestedWord: selectPreferredSpanishHeadword(sGroup.items) || primary.cleaned.cleanSourceText,
      suggestedTranslation: combinedTrans.join('، '),
      suggestedNote: mergeNoteChunks([...primary.parts.existingNotes, ...secondary.parts.existingNotes]) || '',
      reason: sGroup.reason,
      userDecision: 'PENDING',
    });
  }

  for (const item of singleItems) {
    const origSource = item.parts.primaryEs;
    const cleanSource = item.cleaned.cleanSourceText;
    const origFa = item.parts.allFaTexts;
    const rawFa = [...origFa, ...item.cleaned.extractedTranslations].filter(Boolean);
    const normFa = rawFa.map((t) => normalizePersianTranslation(t, cleanSource)).filter(Boolean);
    const dedupFa = deduplicatePersianTranslations(normFa);
    const finalFa = dedupFa.length > 0 ? dedupFa : Array.from(new Set(normFa));

    const faChanged = finalFa.length !== origFa.length || finalFa.some((t, i) => t !== origFa[i]);
    const sourceChanged = cleanSource !== origSource.trim();
    const hasNewNotes = item.cleaned.extractedNotes.length > 0;

    // Missing Persian translation -> manual review item (unless dismissed)
    if (finalFa.length === 0 && !dismissedIds.has(item.concept.id) && !suspiciousConceptIds.has(item.concept.id)) {
      reviewItems.push({
        id: `empty:${item.concept.id}`,
        kind: 'MANUAL_CLEAN',
        conceptId: item.concept.id,
        partnerConceptId: null,
        primaryConcept: item.concept,
        partnerConcept: null,
        originalWord: origSource,
        originalTranslation: '',
        partnerWord: '',
        partnerTranslation: '',
        suggestedWord: cleanSource,
        suggestedTranslation: '',
        suggestedNote: mergeNoteChunks([...item.parts.existingNotes, ...item.cleaned.extractedNotes]) || '',
        reason: 'این واژه بدون ترجمه فارسی است و نیاز به بررسی دستی دارد.',
        userDecision: 'PENDING',
      });
      continue;
    }

    if (sourceChanged || faChanged || hasNewNotes) {
      const mods = [...item.cleaned.modifications];
      if (faChanged) mods.push('نرمال‌سازی نگارش/نیم‌فاصله و حذف ترجمه‌های تکراری فارسی');
      const mergedNote = mergeNoteChunks([...item.parts.existingNotes, ...item.cleaned.extractedNotes]);

      cleanedSingles.push({
        concept: item.concept,
        parts: item.parts,
        originalSource: origSource,
        cleanSourceText: cleanSource,
        originalTranslations: origFa,
        cleanedTranslations: finalFa,
        mergedNote,
        modifications: Array.from(new Set(mods)),
      });

      actionsPreview.push({
        type: 'CLEAN',
        title: cleanSource,
        subtitle: sourceChanged ? `${origSource} ← ${cleanSource}` : origSource,
        detail: Array.from(new Set(mods)).join('، '),
      });
    }
  }

  return {
    totalScanned: activeConcepts.length,
    mergedGroups,
    cleanedSingles,
    reviewItems,
    mergedCount,
    cleanedCount: cleanedSingles.length,
    totalRemaining: activeConcepts.length - mergedCount,
    actionsPreview,
  };
}

function buildUpdatedConceptPayload(baseConcept, {
  sourceText,
  translations,
  note,
  categoryIds,
}) {
  const parts = extractConceptParts(baseConcept);
  const finalEsRows = parts.esRows.length > 0
    ? [
        {
          ...(parts.esRows[0].id ? { id: parts.esRows[0].id } : {}),
          languageCode: 'es',
          contentType: parts.esRows[0].contentType || 'term',
          text: sourceText,
          note: null,
          translationIndex: 0,
        },
        ...parts.esRows.slice(1).map((r, idx) => ({
          ...(r.id ? { id: r.id } : {}),
          languageCode: 'es',
          contentType: r.contentType || 'term',
          text: r.text,
          note: r.note || null,
          translationIndex: idx + 1,
        })),
      ]
    : [{ languageCode: 'es', contentType: 'term', text: sourceText, note: null, translationIndex: 0 }];

  const finalFaRows = translations.map((tr, idx) => ({
    languageCode: 'fa',
    contentType: 'translation',
    text: tr,
    note: idx === 0 ? (note || null) : null,
    translationIndex: idx,
  }));

  const finalOtherRows = parts.otherRows.map((r, idx) => ({
    ...(r.id ? { id: r.id } : {}),
    languageCode: r.languageCode,
    contentType: r.contentType || 'note',
    text: r.text,
    note: r.note || null,
    translationIndex: r.translationIndex ?? idx,
  }));

  const finalCatIds = Array.isArray(categoryIds) ? categoryIds : parts.catIds;

  return {
    id: baseConcept.id,
    entryType: baseConcept.entryType || 'WORD',
    defaultDifficulty: baseConcept.defaultDifficulty || 'MEDIUM',
    grammarRole: baseConcept.grammarRole || null,
    isNegative: Boolean(baseConcept.isNegative),
    categoryId: finalCatIds[0] || baseConcept.categoryId || null,
    categoryIds: finalCatIds,
    contents: [...finalEsRows, ...finalFaRows, ...finalOtherRows],
  };
}

/**
 * Step 2: Builds a concrete, deduplicated execution plan from a pre-scan report
 * plus any manual review item decisions made by the user.
 */
export function buildAuditExecutionPlan(scanReport, resolvedReviewItems = []) {
  const updates = new Map();
  const deletes = new Map();
  const dismissedIds = new Set();

  // 1. Deterministic duplicate merges
  for (const grp of (scanReport?.mergedGroups || [])) {
    const primary = grp.primary.concept;
    const payload = buildUpdatedConceptPayload(primary, {
      sourceText: grp.preferredSourceText,
      translations: grp.mergedTranslations,
      note: grp.mergedNote,
      categoryIds: grp.mergedCategoryIds,
    });
    updates.set(primary.id, {
      conceptId: primary.id,
      originalConcept: primary,
      payload,
      description: `ادغام در «${grp.preferredSourceText}»`,
      mergedFromIds: grp.duplicates.map((d) => d.concept.id),
    });
    for (const dup of grp.duplicates) {
      deletes.set(dup.concept.id, {
        conceptId: dup.concept.id,
        originalConcept: dup.concept,
        mergedIntoId: primary.id,
        description: `حذف تکراری «${dup.parts.primaryEs}» پس از ادغام در «${grp.preferredSourceText}»`,
      });
    }
  }

  // 2. Deterministic single-item cleanups
  for (const cln of (scanReport?.cleanedSingles || [])) {
    if (updates.has(cln.concept.id) || deletes.has(cln.concept.id)) continue;
    const payload = buildUpdatedConceptPayload(cln.concept, {
      sourceText: cln.cleanSourceText,
      translations: cln.cleanedTranslations,
      note: cln.mergedNote,
      categoryIds: cln.parts.catIds,
    });
    updates.set(cln.concept.id, {
      conceptId: cln.concept.id,
      originalConcept: cln.concept,
      payload,
      description: `پالایش «${cln.cleanSourceText}»`,
      mergedFromIds: [],
    });
  }

  // 3. User manual review decisions
  for (const item of (resolvedReviewItems || [])) {
    if (!item || item.userDecision === 'PENDING') continue;
    if (item.userDecision === 'KEEP_ORIGINAL_DISMISS') {
      dismissedIds.add(item.conceptId);
      if (item.partnerConceptId) dismissedIds.add(item.partnerConceptId);
      continue;
    }

    if (item.kind === 'SUSPICIOUS_DUPLICATE' && item.userDecision === 'APPROVE_MERGE' && item.primaryConcept && item.partnerConcept) {
      const mergedTranslations = deduplicatePersianTranslations(
        splitTranslations(item.suggestedTranslation || '')
          .map((t) => normalizePersianTranslation(t, item.suggestedWord))
          .filter(Boolean)
      );
      if (mergedTranslations.length === 0) continue;

      const primParts = extractConceptParts(item.primaryConcept);
      const partParts = extractConceptParts(item.partnerConcept);
      const combinedCatIds = Array.from(new Set([...primParts.catIds, ...partParts.catIds]));
      const payload = buildUpdatedConceptPayload(item.primaryConcept, {
        sourceText: cleanText(item.suggestedWord) || primParts.primaryEs,
        translations: mergedTranslations,
        note: cleanText(item.suggestedNote || '') || null,
        categoryIds: combinedCatIds,
      });
      updates.set(item.primaryConcept.id, {
        conceptId: item.primaryConcept.id,
        originalConcept: item.primaryConcept,
        payload,
        description: `ادغام دستی در «${payload.contents[0].text}»`,
        mergedFromIds: [item.partnerConcept.id],
      });
      deletes.set(item.partnerConcept.id, {
        conceptId: item.partnerConcept.id,
        originalConcept: item.partnerConcept,
        mergedIntoId: item.primaryConcept.id,
        description: `حذف تکراری «${item.partnerWord}» پس از ادغام دستی`,
      });
    } else if (item.userDecision === 'EDITED' && item.primaryConcept) {
      const cleanTrans = deduplicatePersianTranslations(
        splitTranslations(item.suggestedTranslation || '')
          .map((t) => normalizePersianTranslation(t, item.suggestedWord))
          .filter(Boolean)
      );
      if (cleanTrans.length === 0) continue;
      const primParts = extractConceptParts(item.primaryConcept);
      const payload = buildUpdatedConceptPayload(item.primaryConcept, {
        sourceText: cleanText(item.suggestedWord) || primParts.primaryEs,
        translations: cleanTrans,
        note: cleanText(item.suggestedNote || '') || null,
        categoryIds: primParts.catIds,
      });
      updates.set(item.primaryConcept.id, {
        conceptId: item.primaryConcept.id,
        originalConcept: item.primaryConcept,
        payload,
        description: `اصلاح دستی «${payload.contents[0].text}»`,
        mergedFromIds: [],
      });
    }
  }

  return {
    updates: Array.from(updates.values()),
    deletes: Array.from(deletes.values()),
    dismissedIds: Array.from(dismissedIds),
  };
}
