/**
 * Exact JavaScript port of Android Yadin FileReaders.kt (.txt, .csv, .tsv, .json, .xlsx).
 * Pure ES module with zero DOM dependencies so it runs identically in browsers and Node tests.
 */

import {
  classifyEntry,
  cleanText,
  normalizePersianTranslation,
  normalizeSpanishPunctuation,
  parseVocabularyText,
  splitTranslations,
} from './vocabularyParser.js';
import { ReviewAction, validateVocabularyRecord } from './fieldValidation.js';
import { extractXlsxAsCsvText } from './xlsxReader.js';

const VALID_ENTRY_TYPES = new Set(['WORD', 'PHRASE', 'SENTENCE']);

function resolveEntryType(rawType, sourceText) {
  const upper = String(rawType || '').trim().toUpperCase();
  if (VALID_ENTRY_TYPES.has(upper)) return upper;
  return classifyEntry(sourceText);
}

function finalizeRowEntry({
  source,
  translations,
  note,
  categories,
  entryType,
  lineNumber,
  rawLine,
}) {
  const cleanSource = normalizeSpanishPunctuation(cleanText(source));
  const cleanTrans = Array.from(
    new Set(
      (translations || [])
        .map((t) => normalizePersianTranslation(t, cleanSource))
        .filter(Boolean)
    )
  );
  const validation = validateVocabularyRecord(cleanSource, cleanTrans, note);
  let confidence = 1.0;
  let possibleCorrection = null;

  if (validation.action === ReviewAction.MANUAL_REVIEW || validation.confidence < 0.90) {
    confidence = validation.confidence;
    possibleCorrection = validation.suggestedWord || cleanSource;
  }

  return {
    sourceText: cleanSource,
    translations: cleanTrans,
    note: note || null,
    grammarNotes: null,
    categoryNames: categories || [],
    entryType,
    confidence,
    lineNumber,
    rawLines: [rawLine || cleanSource],
    evidence: ['fileImport'],
    breakdowns: [],
    variants: [],
    relations: [],
    possibleCorrection,
  };
}

// =============================================================================
// TXT Reader
// =============================================================================

export function readTxtVocabulary(text) {
  return parseVocabularyText(text);
}

// =============================================================================
// CSV / TSV Reader (Android FileReaders.readCsv parity)
// =============================================================================

function detectDelimiter(text) {
  let commaCount = 0;
  let semicolonCount = 0;
  let tabCount = 0;
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (c === ',') commaCount++;
      else if (c === ';') semicolonCount++;
      else if (c === '\t') tabCount++;
      else if (c === '\n' || c === '\r') break;
    }
  }

  if (tabCount > commaCount && tabCount > semicolonCount) return '\t';
  if (semicolonCount > commaCount) return ';';
  return ',';
}

function parseCsvRecords(text, delimiter) {
  const records = [];
  let currentRecord = [];
  let currentField = '';
  let inQuotes = false;
  let i = 0;
  let currentLineNumber = 1;
  let recordStartLine = 1;

  while (i < text.length) {
    const c = text[i];
    if (c === '"') {
      if (inQuotes && i + 1 < text.length && text[i + 1] === '"') {
        currentField += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === delimiter && !inQuotes) {
      currentRecord.push(currentField.trim());
      currentField = '';
    } else if ((c === '\n' || c === '\r') && !inQuotes) {
      if (c === '\r' && i + 1 < text.length && text[i + 1] === '\n') {
        i++;
      }
      currentRecord.push(currentField.trim());
      currentField = '';
      if (currentRecord.some((cell) => cell.trim() !== '')) {
        records.push({ originalLineNumber: recordStartLine, fields: currentRecord });
      }
      currentLineNumber++;
      recordStartLine = currentLineNumber;
      currentRecord = [];
    } else {
      currentField += c;
    }
    i++;
  }

  if (currentField.length > 0 || currentRecord.length > 0) {
    currentRecord.push(currentField.trim());
    if (currentRecord.some((cell) => cell.trim() !== '')) {
      records.push({ originalLineNumber: recordStartLine, fields: currentRecord });
    }
  }
  return records;
}

function isHeaderRow(tokens) {
  let headerScore = 0;
  for (const token of tokens) {
    const clean = String(token || '').trim().toLowerCase();
    if (!clean) continue;
    if (clean === 'id' || clean === '_id' || clean === 'row' || clean === 'ردیف' || clean === 'شناسه' || clean === 'no' || clean === '#') {
      headerScore += 2;
    } else if (
      clean.includes('واژه') || clean.includes('کلمه') || clean.includes('ترجمه')
      || clean.includes('معنی') || clean.includes('دسته‌بندی') || clean.includes('دسته')
      || clean.includes('یادداشت') || clean.includes('توضیح') || clean.includes('نکته')
      || clean.includes('مرحله') || clean.includes('دشواری') || clean.includes('نوع')
      || clean === 'اسپانیایی' || clean === 'فارسی'
      || clean.includes('واژه اسپانیایی') || clean.includes('معنی فارسی')
    ) {
      headerScore += 2;
    } else if (
      clean === 'source' || clean === 'target' || clean === 'word' || clean === 'spanish'
      || clean === 'translation' || clean === 'meaning' || clean === 'category'
      || clean === 'note' || clean === 'notes' || clean === 'type' || clean === 'stage'
      || clean === 'difficulty' || clean === 'level' || clean === 'status'
    ) {
      headerScore += 2;
    } else if (
      clean.startsWith('spanish') || clean.endsWith('spanish')
      || clean.startsWith('translation') || clean.endsWith('translation')
      || clean.startsWith('source') || clean.endsWith('source')
      || clean.startsWith('word') || clean.endsWith('word')
    ) {
      headerScore += 1;
    }
  }
  return headerScore >= 2;
}

export function readCsvVocabulary(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!text) return { entries: [], warnings: [] };

  const delimiter = detectDelimiter(text);
  const allRecords = parseCsvRecords(text, delimiter);
  if (allRecords.length === 0) return { entries: [], warnings: [] };

  const records = allRecords.filter((rec) => {
    const tokens = rec.fields;
    if (!tokens.length || tokens.every((t) => !t.trim())) return false;
    const first = tokens[0].trim();
    return !(
      first.startsWith('===')
      || first.startsWith('---')
      || first.includes('خروجی جامع')
      || first.includes('تاریخ استخراج')
    );
  });
  if (records.length === 0) return { entries: [], warnings: [] };

  const entries = [];
  const warnings = [];

  let sourceCol = 0;
  let transCol = 1;
  let noteCol = 2;
  let categoryCol = 3;
  let typeCol = 4;
  let startIndex = 0;

  const headerIndex = records.findIndex((rec) => isHeaderRow(rec.fields));
  if (headerIndex >= 0) {
    startIndex = headerIndex + 1;
    const headerRow = records[headerIndex].fields;
    let explicitSourceFound = false;
    let explicitTransFound = false;

    headerRow.forEach((colName, idx) => {
      const clean = String(colName || '').trim().toLowerCase();
      const isStatOrMeta = (
        clean.includes('مرحله') || clean.includes('دشواری')
        || clean.includes('stage') || clean.includes('level') || clean.includes('difficulty')
        || clean.includes('تاریخ') || clean.includes('date') || clean.includes('شناسه')
        || clean.includes('جهت') || clean.includes('نتیجه') || clean.includes('آمار')
        || clean.includes('stat')
      );

      if (clean.includes('ردیف') || clean.includes('row') || clean === 'id' || clean === '_id') {
        // Explicit row index column — never treat as word/translation
      } else if (
        !isStatOrMeta
        && (clean.includes('واژه') || clean.includes('کلمه') || clean === 'spanish' || clean === 'word' || clean === 'source' || clean.includes('اسپانیایی'))
      ) {
        sourceCol = idx;
        explicitSourceFound = true;
      } else if (
        !isStatOrMeta
        && (clean.includes('ترجمه') || clean.includes('معنی') || clean === 'translation' || clean === 'meaning' || clean.includes('فارسی'))
      ) {
        transCol = idx;
        explicitTransFound = true;
      } else if (clean.includes('یادداشت') || clean.includes('توضیح') || clean.includes('نکته') || clean.includes('note')) {
        noteCol = idx;
      } else if (clean.includes('دسته‌بندی') || clean.includes('دسته') || clean.includes('category')) {
        categoryCol = idx;
      } else if (clean.includes('نوع') || clean.includes('type')) {
        typeCol = idx;
      }
    });

    if (
      !explicitSourceFound
      && headerRow.length > 1
      && (headerRow[0].includes('ردیف') || headerRow[0].toLowerCase() === 'id' || headerRow[0].toLowerCase().includes('row') || headerRow[0].includes('شناسه'))
    ) {
      sourceCol = 1;
      if (!explicitTransFound && headerRow.length > 2) {
        transCol = 2;
      }
    }
  } else {
    const firstRecord = records[0]?.fields;
    if (firstRecord && firstRecord.length >= 2 && /^\d+$/.test(firstRecord[0].trim())) {
      sourceCol = 1;
      transCol = 2;
      if (firstRecord.length >= 3) noteCol = 3;
      if (firstRecord.length >= 4) categoryCol = 4;
      if (firstRecord.length >= 5) typeCol = 5;
    }
  }

  for (let i = startIndex; i < records.length; i++) {
    const { originalLineNumber, fields: tokens } = records[i];
    if (tokens.every((t) => !t.trim())) continue;
    if (tokens.length === 1 && (tokens[0].startsWith('===') || tokens[0].includes('بخش'))) continue;

    const source = tokens[sourceCol] !== undefined ? cleanText(tokens[sourceCol]) : '';
    const transText = tokens[transCol] !== undefined ? tokens[transCol] : '';
    const translations = splitTranslations(transText);
    const note = tokens[noteCol] !== undefined ? (cleanText(tokens[noteCol]) || null) : null;
    const categories = tokens[categoryCol] !== undefined
      ? String(tokens[categoryCol]).split('|').map((s) => s.trim()).filter(Boolean)
      : [];
    const entryType = resolveEntryType(tokens[typeCol], source);

    if (!source || translations.length === 0) {
      warnings.push({
        type: 'UNKNOWN_FORMAT',
        lineNumber: originalLineNumber,
        rawText: tokens.join(','),
        message: 'ردیف فاقد مبدأ یا ترجمه معتبر است',
      });
    } else {
      entries.push(
        finalizeRowEntry({
          source,
          translations,
          note,
          categories,
          entryType,
          lineNumber: originalLineNumber,
          rawLine: tokens.join(','),
        })
      );
    }
  }

  return { entries, warnings };
}

// =============================================================================
// JSON Reader (Android FileReaders.readJson parity)
// =============================================================================

export function readJsonVocabulary(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '').trim();
  const entries = [];
  const warnings = [];
  if (!text) return { entries, warnings };

  try {
    let array = [];
    if (text.startsWith('{')) {
      const obj = JSON.parse(text);
      if (obj && (Object.prototype.hasOwnProperty.call(obj, 'backupType') || Object.prototype.hasOwnProperty.call(obj, 'format'))) {
        warnings.push({
          type: 'CONFLICT',
          lineNumber: 1,
          rawText: '',
          message: 'این فایل پشتیبان است. لطفاً از بخش بازیابی استفاده کنید',
        });
        return { entries: [], warnings };
      }
      array = Array.isArray(obj?.entries) ? obj.entries : [];
    } else if (text.startsWith('[')) {
      array = JSON.parse(text);
    } else {
      warnings.push({
        type: 'UNKNOWN_FORMAT',
        lineNumber: 1,
        rawText: text.slice(0, 100),
        message: 'فرمت فایل نامعتبر است: داده با { یا [ آغاز نمی‌شود',
      });
      return { entries, warnings };
    }

    for (let i = 0; i < array.length; i++) {
      const item = array[i];
      if (!item || typeof item !== 'object') continue;
      const source = cleanText(item.source || item.sourceText || item.word || '');
      let translations = [];
      if (Array.isArray(item.translations)) {
        translations = item.translations.map((t) => cleanText(t)).filter(Boolean);
      } else {
        const single = item.translation || item.meaning || '';
        translations = splitTranslations(single);
      }
      const note = cleanText(item.note || '') || null;
      const categories = Array.isArray(item.categories)
        ? item.categories.map((c) => cleanText(c)).filter(Boolean)
        : (Array.isArray(item.categoryNames)
          ? item.categoryNames.map((c) => cleanText(c)).filter(Boolean)
          : []);
      const entryType = resolveEntryType(item.entryType || item.type, source);

      if (source && translations.length > 0) {
        entries.push(
          finalizeRowEntry({
            source,
            translations,
            note,
            categories,
            entryType,
            lineNumber: i + 1,
            rawLine: JSON.stringify(item).slice(0, 180),
          })
        );
      } else {
        warnings.push({
          type: 'UNKNOWN_FORMAT',
          lineNumber: i + 1,
          rawText: JSON.stringify(item).slice(0, 100),
          message: 'آیتم به دلیل نبود واژه مبدا یا ترجمه نادیده گرفته شد',
        });
      }
    }
  } catch (err) {
    warnings.push({
      type: 'UNKNOWN_FORMAT',
      lineNumber: 1,
      rawText: text.slice(0, 100),
      message: `خطا در تجزیه JSON: ${err?.message || String(err)}`,
    });
  }

  return { entries, warnings };
}

// =============================================================================
// XLSX Reader (Delegated to ./xlsxReader.js)
// =============================================================================

export async function readXlsxVocabulary(inputBuffer) {
  try {
    const { missingSheetWarning, csvText } = await extractXlsxAsCsvText(inputBuffer);
    if (missingSheetWarning) {
      return { entries: [], warnings: [missingSheetWarning] };
    }
    if (!csvText) {
      return { entries: [], warnings: [] };
    }
    return readCsvVocabulary(csvText);
  } catch (err) {
    return {
      entries: [],
      warnings: [{
        type: 'UNKNOWN_FORMAT',
        lineNumber: 1,
        rawText: '',
        message: `خطا در خواندن فایل اکسل: ${err?.message || String(err)}`,
      }],
    };
  }
}

/**
 * Unified async entry point dispatching `.txt`, `.csv`, `.tsv`, `.json`, `.xlsx`.
 */
export async function readVocabularyFile(fileName, contentOrBuffer) {
  const lower = String(fileName || '').trim().toLowerCase();
  const isBinary = contentOrBuffer instanceof ArrayBuffer || contentOrBuffer instanceof Uint8Array;

  if (lower.endsWith('.xlsx')) {
    if (!isBinary) {
      throw new Error('فایل اکسل باید به‌صورت باینری خوانده شود.');
    }
    return readXlsxVocabulary(contentOrBuffer);
  }

  const text = isBinary
    ? new TextDecoder('utf-8').decode(contentOrBuffer)
    : String(contentOrBuffer || '');

  if (lower.endsWith('.json')) {
    return readJsonVocabulary(text);
  }
  if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
    return readCsvVocabulary(text);
  }
  return readTxtVocabulary(text);
}
