/**
 * Exact JavaScript port of Android Yadin FieldValidationEngine.kt + LibraryScreen.kt extractSecondTextToNote.
 * Pure ES module with zero DOM dependencies.
 */

import {
  cleanText,
  hasLatin,
  hasPersian,
  normalizeSpanishPunctuation,
  splitPairDetailed,
  splitTranslations,
  stripNumbering,
} from './vocabularyParser.js';

export const ReviewAction = Object.freeze({
  KEEP: 'KEEP',
  MOVE_TO_NOTE: 'MOVE_TO_NOTE',
  SUGGEST_CORRECTION: 'SUGGEST_CORRECTION',
  MANUAL_REVIEW: 'MANUAL_REVIEW',
});

const REGEX_PAREN_BRACKET = /^(.*?)\s*[(\[（]([^)\]）]+)[)\]）]\s*$/;
const REGEX_EXTRACT_PAREN_ANY = /^(.*?)\s*[(\[（«]([^)\]）»]+)[)\]）»]\s*$/;
const REGEX_TECHNICAL_CODE = /^[A-Za-z0-9\-_./\s]{1,10}$/;
const REGEX_BULLET_PREFIX = /^[-—*•#»«➜→\s]+/;
const REGEX_ALL_PARENS = /[(\[（«][^)\]）»]*[)\]）»]/g;
const REGEX_PERSIAN_RUN = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u200C\s،,؛;()0-9۰-۹-]+/g;

const STRICT_POS_TAGS = new Set([
  'n', 'n.', 'v', 'v.', 'vt', 'vt.', 'vi', 'vi.', 'vr', 'v.t.', 'v.i.',
  'adj', 'adj.', 'adv', 'adv.', 'prep', 'prep.', 'conj', 'conj.', 'pron', 'pron.',
  'interj', 'interj.', 'art', 'art.', 'm', 'm.', 'f', 'f.', 'm/f', 'm./f.',
  'pl', 'pl.', 'sg', 'sg.', 'sing', 'sing.', 'inf', 'inf.', 'masc', 'masc.',
  'fem', 'fem.', 'sust', 'sust.',
  'noun', 'verb', 'adjective', 'adverb', 'sustantivo', 'verbo', 'adjetivo', 'adverbio',
  'اسم', 'فعل', 'صفت', 'قید', 'حرف اضافه', 'حرف ربط', 'ضمیر',
]);

function stripNumberingAndBulletsLocal(s) {
  const withoutNum = stripNumbering(String(s || ''));
  return withoutNum.replace(REGEX_BULLET_PREFIX, '').trim();
}

function stripSurroundingQuotesLocal(s) {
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

export function isStrictGrammarPosTag(inside) {
  const normalized = cleanText(inside).toLowerCase();
  if (!normalized || normalized.length > 24) return false;
  if (STRICT_POS_TAGS.has(normalized)) return true;
  const parts = normalized.split(/[/،,\s]+/).filter(Boolean);
  return parts.length > 0 && parts.length <= 3 && parts.every((p) => STRICT_POS_TAGS.has(p));
}

export function separateLatinAndPersian(text) {
  const s = String(text || '');
  let firstPersian = -1;
  let lastPersian = -1;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if ((code >= 0x0600 && code <= 0x06FF) || (code >= 0x0750 && code <= 0x077F) || (code >= 0x08A0 && code <= 0x08FF)) {
      if (firstPersian === -1) firstPersian = i;
      lastPersian = i;
    }
  }
  if (firstPersian !== -1 && lastPersian !== -1) {
    let start = firstPersian;
    let end = lastPersian + 1;
    while (start > 0 && (s[start - 1] === ' ' || s[start - 1] === '-' || s[start - 1] === '(')) start--;
    while (end < s.length && (s[end] === ' ' || s[end] === '-' || s[end] === ')')) end++;
    const persianPart = s.slice(start, end).trim();
    const latinPart = `${s.slice(0, start)} ${s.slice(end)}`.trim().replace(/\s+/g, ' ');
    return { latinPart, persianPart };
  }
  return { latinPart: s, persianPart: '' };
}

/**
 * Conservative validation and field triage (Android FieldValidationEngine.kt parity):
 * - KEEP (confidence 1.0): clean Spanish headword + valid Persian translations
 * - MOVE_TO_NOTE (>=0.92): safely separable notes/POS tags/parenthetical translations
 * - SUGGEST_CORRECTION (0.85..0.99): punctuation, numbering, quotes, explicit delimiter pairs
 * - MANUAL_REVIEW (<=0.75): multiline distinct concepts, un-delimited mixed script, swapped script, missing translation
 */
export function validateVocabularyRecord(word, translations = [], existingNote = null) {
  const trimmedWord = String(word || '').trim();
  const transArray = Array.isArray(translations) ? translations.filter((t) => String(t || '').trim()) : [];
  const translationCombined = transArray.join('، ').trim();
  const cleanExistingNote = existingNote && String(existingNote).trim() ? String(existingNote).trim() : null;

  const mergeNotes = (a, b) => {
    const parts = [a, b].map((x) => (x ? String(x).trim() : '')).filter(Boolean);
    return parts.length > 0 ? Array.from(new Set(parts)).join('\n') : null;
  };

  if (!trimmedWord) {
    return {
      action: ReviewAction.MANUAL_REVIEW,
      confidence: 0.1,
      originalWord: trimmedWord,
      originalTranslation: translationCombined,
      suggestedWord: null,
      suggestedTranslation: translationCombined,
      suggestedNote: cleanExistingNote,
      reason: 'فیلد واژه خالی است',
    };
  }

  // 1. Multiline check
  const lines = trimmedWord
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length >= 2) {
    const firstLine = lines[0];
    const otherLines = lines.slice(1);
    const otherLinesLatin = otherLines.filter((l) => hasLatin(l));
    if (otherLinesLatin.length > 0) {
      const noteFromOtherLines = otherLines.join('\n');
      return {
        action: ReviewAction.MANUAL_REVIEW,
        confidence: 0.6,
        originalWord: trimmedWord,
        originalTranslation: translationCombined,
        suggestedWord: firstLine,
        suggestedTranslation: translationCombined,
        suggestedNote: mergeNotes(cleanExistingNote, `مفاهیم الحاقی سطر بعدی: ${noteFromOtherLines}`),
        reason: 'متن چندخطی شامل چندین واژه و مفهوم مجزا است؛ نیازمند بازبینی دستی جهت جلوگیری از حذف اطلاعات',
      };
    }

    const persianLines = otherLines.filter((l) => hasPersian(l));
    const nonPersianLines = otherLines.filter((l) => !hasPersian(l));
    const newTrans = Array.from(new Set([...transArray, ...persianLines])).join('، ');
    const newNote = mergeNotes(cleanExistingNote, nonPersianLines.join('\n'));
    return {
      action: ReviewAction.MOVE_TO_NOTE,
      confidence: 0.92,
      originalWord: trimmedWord,
      originalTranslation: translationCombined,
      suggestedWord: firstLine,
      suggestedTranslation: newTrans,
      suggestedNote: newNote,
      reason: 'تفکیک سطرهای اضافی و انتقال توضیحات به یادداشت',
    };
  }

  const singleLine = lines[0] || trimmedWord;
  const wordHasLatin = hasLatin(singleLine);
  const wordHasPersian = hasPersian(singleLine);

  // 2. Mixed Latin + Persian inside Spanish field
  if (wordHasLatin && wordHasPersian) {
    const pair = splitPairDetailed(singleLine);
    if (pair && pair.first && pair.second) {
      const left = pair.first.trim();
      const right = pair.second.trim();
      if (hasLatin(left) && !hasPersian(left) && hasPersian(right)) {
        const combinedTrans = Array.from(new Set([...transArray, ...splitTranslations(right)])).join('، ');
        return {
          action: ReviewAction.SUGGEST_CORRECTION,
          confidence: 0.95,
          originalWord: singleLine,
          originalTranslation: translationCombined,
          suggestedWord: left,
          suggestedTranslation: combinedTrans,
          suggestedNote: cleanExistingNote,
          reason: `جداسازی ترجمه چسبیده با جداکننده صریح (${right})`,
        };
      }
    }

    const parenMatch = singleLine.match(REGEX_PAREN_BRACKET);
    if (parenMatch) {
      const main = parenMatch[1].trim();
      const inside = parenMatch[2].trim();
      if (main && inside && !hasPersian(main) && hasPersian(inside)) {
        const combinedTrans = Array.from(new Set([...transArray, ...splitTranslations(inside)])).join('، ');
        return {
          action: ReviewAction.MOVE_TO_NOTE,
          confidence: 0.98,
          originalWord: singleLine,
          originalTranslation: translationCombined,
          suggestedWord: main,
          suggestedTranslation: combinedTrans,
          suggestedNote: cleanExistingNote,
          reason: `انتقال ترجمه داخل پرانتز به فیلد ترجمه (${inside})`,
        };
      }
    }

    const { latinPart, persianPart } = separateLatinAndPersian(singleLine);
    const suggestedWord = latinPart || singleLine;
    const suggestedTrans = persianPart
      ? Array.from(new Set([...transArray, ...splitTranslations(persianPart)])).join('، ')
      : translationCombined;

    return {
      action: ReviewAction.MANUAL_REVIEW,
      confidence: 0.7,
      originalWord: singleLine,
      originalTranslation: translationCombined,
      suggestedWord,
      suggestedTranslation: suggestedTrans,
      suggestedNote: cleanExistingNote,
      reason: 'حضور همزمان زبان اسپانیایی و فارسی در فیلد کلمه بدون جداکننده صریح؛ نیازمند بازبینی دستی',
    };
  }

  // 3. Word field is purely Persian (swapped fields)
  if (!wordHasLatin && wordHasPersian) {
    return {
      action: ReviewAction.MANUAL_REVIEW,
      confidence: 0.4,
      originalWord: singleLine,
      originalTranslation: translationCombined,
      suggestedWord: translationCombined || singleLine,
      suggestedTranslation: singleLine,
      suggestedNote: cleanExistingNote,
      reason: 'فیلد کلمه به زبان فارسی درج شده و احتمال جابه‌جایی فیلدها وجود دارد',
    };
  }

  // 4. Strict grammar POS tag inside parentheses (never strip lexical parens like "El chancla (Las chanclas)")
  const posMatch = singleLine.match(REGEX_PAREN_BRACKET);
  if (posMatch) {
    const main = posMatch[1].trim();
    const inside = posMatch[2].trim();
    if (main && inside && isStrictGrammarPosTag(inside)) {
      return {
        action: ReviewAction.MOVE_TO_NOTE,
        confidence: 0.98,
        originalWord: singleLine,
        originalTranslation: translationCombined,
        suggestedWord: main,
        suggestedTranslation: translationCombined,
        suggestedNote: mergeNotes(cleanExistingNote, `نقش/توضیح: ${inside}`),
        reason: `انتقال نقش یا توضیحات داخل پرانتز به یادداشت (${inside})`,
      };
    }
  }

  // 5-7. Punctuation, leading numbering/bullets, and surrounding quotes cleanup (chained sequentially)
  const normWord = normalizeSpanishPunctuation(singleLine);
  const strippedNum = stripNumberingAndBulletsLocal(normWord);
  const strippedAll = stripSurroundingQuotesLocal(strippedNum);
  if (strippedAll && strippedAll !== singleLine) {
    const reason = normWord !== singleLine
      ? 'اصلاح نشانه‌گذاری اسپانیایی'
      : (strippedNum !== normWord
          ? 'حذف شماره‌گذاری یا علامت گلوله آغازین'
          : 'حذف گیومه‌های احاطه‌کننده واژه');
    return {
      action: ReviewAction.SUGGEST_CORRECTION,
      confidence: normWord !== singleLine ? 0.98 : 0.99,
      originalWord: singleLine,
      originalTranslation: translationCombined,
      suggestedWord: strippedAll,
      suggestedTranslation: translationCombined,
      suggestedNote: cleanExistingNote,
      reason,
    };
  }

  // 8. Missing Persian translation
  if (!translationCombined) {
    return {
      action: ReviewAction.MANUAL_REVIEW,
      confidence: 0.4,
      originalWord: singleLine,
      originalTranslation: translationCombined,
      suggestedWord: singleLine,
      suggestedTranslation: '',
      suggestedNote: cleanExistingNote,
      reason: 'ترجمه برای این واژه ثبت نشده است؛ نیازمند بازبینی دستی',
    };
  }

  // 9. Latin words inside translation field (beyond parenthetical notes & short technical acronyms)
  const translationWithoutParens = translationCombined.replace(REGEX_ALL_PARENS, '').trim();
  if (hasLatin(translationWithoutParens)) {
    const trimChars = /^[،,.;؛:!؟?"'«»()]+|[،,.;؛:!؟?"'«»()]+$/g;
    const latinWords = translationWithoutParens
      .split(/\s+/)
      .map((tok) => tok.replace(trimChars, ''))
      .filter((tok) => hasLatin(tok));
    const allAreShortCodes = latinWords.every((tok) => tok.length <= 8 || REGEX_TECHNICAL_CODE.test(tok));
    if (!allAreShortCodes) {
      const transPair = splitPairDetailed(translationCombined);
      if (transPair) {
        return {
          action: ReviewAction.SUGGEST_CORRECTION,
          confidence: 0.85,
          originalWord: singleLine,
          originalTranslation: translationCombined,
          suggestedWord: singleLine,
          suggestedTranslation: transPair.first.trim(),
          suggestedNote: mergeNotes(cleanExistingNote, `عبارت لاتین در ترجمه: ${transPair.second.trim()}`),
          reason: 'وجود عبارت لاتین با جداکننده در فیلد ترجمه؛ پیشنهاد تفکیک به یادداشت',
        };
      }
      return {
        action: ReviewAction.MANUAL_REVIEW,
        confidence: 0.75,
        originalWord: singleLine,
        originalTranslation: translationCombined,
        suggestedWord: singleLine,
        suggestedTranslation: translationCombined,
        suggestedNote: cleanExistingNote,
        reason: 'فیلد ترجمه شامل کلمات لاتین است؛ نیازمند بازبینی دستی',
      };
    }
  }

  return {
    action: ReviewAction.KEEP,
    confidence: 1.0,
    originalWord: singleLine,
    originalTranslation: translationCombined,
    suggestedWord: singleLine,
    suggestedTranslation: translationCombined,
    suggestedNote: cleanExistingNote,
    reason: 'کلمه اسپانیایی و ترجمه فارسی معتبر و سالم است',
  };
}

/**
 * Interactive helper ("انتقال متن دوم به یادداشت") used in both Import Review and Library Audit Review.
 * Safely keeps the primary headword/meaning and moves secondary explanations, parens, slash variants,
 * or extra lines into `newNote`.
 */
export function extractSecondTextToNote({
  word = '',
  translation = '',
  note = '',
  originalWord = '',
  mergeTargetWord = '',
  mergeTargetTranslation = '',
}) {
  const appendToNote = (existing, extra) => {
    const cleanExisting = String(existing || '').trim();
    const cleanExtra = String(extra || '').trim();
    if (!cleanExtra) return cleanExisting;
    if (cleanExisting.includes(cleanExtra)) return cleanExisting;
    return cleanExisting ? `${cleanExisting}\n${cleanExtra}` : cleanExtra;
  };

  const w = String(word || '').trim();
  const tr = String(translation || '').trim();
  const n = String(note || '').trim();

  // 1. Multiline word field
  const wLines = w.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
    .split('\n').map((l) => l.trim()).filter(Boolean);
  if (wLines.length >= 2) {
    return {
      newWord: wLines[0],
      newTranslation: tr,
      newNote: appendToNote(n, wLines.slice(1).join('\n')),
    };
  }

  // 2. Explicit pair delimiter inside word field
  const wPair = splitPairDetailed(w);
  if (wPair && wPair.first.trim() && wPair.second.trim()) {
    return {
      newWord: wPair.first.trim(),
      newTranslation: tr,
      newNote: appendToNote(n, wPair.second.trim()),
    };
  }

  // 3. Parentheses/brackets/guillemets in word field
  const wParen = w.match(REGEX_EXTRACT_PAREN_ANY);
  if (wParen && wParen[1].trim() && wParen[2].trim()) {
    return {
      newWord: wParen[1].trim(),
      newTranslation: tr,
      newNote: appendToNote(n, wParen[2].trim()),
    };
  }

  // 4. Slash dual form inside word field
  if (w.includes('/')) {
    const slashParts = w.split('/').map((p) => p.trim()).filter(Boolean);
    if (slashParts.length >= 2) {
      return {
        newWord: slashParts[0],
        newTranslation: tr,
        newNote: appendToNote(n, slashParts.slice(1).join(' / ')),
      };
    }
  }

  // 5. Mixed Persian + Latin inside word field
  if (hasLatin(w) && hasPersian(w)) {
    const matches = w.match(REGEX_PERSIAN_RUN) || [];
    const persianMatch = matches.map((m) => m.trim()).find((m) => hasPersian(m));
    if (persianMatch) {
      const cleanedLatin = w.replace(persianMatch, '').trim().replace(/\s+/g, ' ');
      if (cleanedLatin) {
        return {
          newWord: cleanedLatin,
          newTranslation: tr,
          newNote: appendToNote(n, persianMatch),
        };
      }
    }
  }

  // 6. Diff from originalWord that was previously trimmed
  const origW = String(originalWord || '').trim();
  if (origW && origW !== w && origW.toLowerCase().startsWith(w.toLowerCase())) {
    const diff = origW.slice(w.length).trim().replace(/^[:\-—()\[\]،,]+|[:\-—()\[\]،,]+$/g, '').trim();
    if (diff) {
      return {
        newWord: w,
        newTranslation: tr,
        newNote: appendToNote(n, diff),
      };
    }
  }

  // 7. Parentheses or secondary segments in Persian translation
  const trParen = tr.match(REGEX_EXTRACT_PAREN_ANY);
  if (trParen && trParen[1].trim() && trParen[2].trim()) {
    return {
      newWord: w,
      newTranslation: trParen[1].trim(),
      newNote: appendToNote(n, trParen[2].trim()),
    };
  }

  const trPair = splitPairDetailed(tr);
  if (trPair && trPair.first.trim() && trPair.second.trim()) {
    return {
      newWord: w,
      newTranslation: trPair.first.trim(),
      newNote: appendToNote(n, trPair.second.trim()),
    };
  }

  const trParts = tr.split(/[،,;/؛\n]+/).map((p) => p.trim()).filter(Boolean);
  if (trParts.length >= 2) {
    return {
      newWord: w,
      newTranslation: trParts[0],
      newNote: appendToNote(n, trParts.slice(1).join('، ')),
    };
  }

  // 8. Suspicious merge target fallback
  if (mergeTargetWord) {
    const extraNote = (tr && tr !== mergeTargetTranslation)
      ? `حالت/معنای دیگر: ${w} (${tr})`
      : `حالت نوشتاری دیگر: ${w}`;
    return {
      newWord: mergeTargetWord,
      newTranslation: tr || mergeTargetTranslation || '',
      newNote: appendToNote(n, extraNote),
    };
  }

  // 9. Default fallback
  const fallbackExtra = tr || origW;
  return {
    newWord: w,
    newTranslation: tr,
    newNote: appendToNote(n, fallbackExtra),
  };
}
