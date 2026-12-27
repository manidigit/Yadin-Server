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
import {
  canonicalKey,
  cleanText,
  countChar,
  deduplicatePersianTranslations,
  hasLatin,
  hasPersian,
  isLatinAlphaCode,
  isNumbered,
  isRtlText,
  normalizePersianTranslation,
  normalizeSpanishPunctuation,
  splitOutsideParens,
  splitPairDetailed,
  splitTranslations,
  startsWithPersianScript,
  stripNumbering,
} from './textPrimitives.js';
import { ReviewAction, validateVocabularyRecord } from './fieldValidation.js';

export {
  canonicalKey,
  cleanText,
  deduplicatePersianTranslations,
  hasLatin,
  hasPersian,
  isNumbered,
  isRtlText,
  normalizeForSearch,
  normalizePersianTranslation,
  normalizeSpanishPunctuation,
  splitOutsideParens,
  splitPairDetailed,
  splitTranslations,
  startsWithPersianScript,
  stripNumbering,
};

const REGEX_SEPARATOR = /^[-—_=*•]{3,}$/;
const REGEX_PARENTHETICAL_NOTE = /^(.*?)\s*[(（]([^)）]{4,})[)）]\s*$/;
const REGEX_EXAMPLE_MARKER = /^(example|examples|note|notes|usage|ejemplo|ejemplos|nota|uso)\s+[^:]{1,60}:/i;
const REGEX_PAREN_STRIP = /\([^)]*\)/g;
const REGEX_SPANISH_ARTICLES = /^(?:el\s*\/\s*la|la\s*\/\s*el|un\s*\/\s*una|los\s*\/\s*las|el|la|los|las|un|una|unos|unas)\s+/i;
const REGEX_SINGLE_ARTICLE = /^(?:el|la|los|las|un|una|unos|unas)\s+/i;

const NOTE_MARKERS = ['نکته:', 'توضیح:', 'توضیحات:', 'یادداشت:', 'احتمال اشتباه:', 'توجه:', 'مثال:', 'note:', 'notes:', 'usage:', 'ejemplo:', 'ejemplos:', 'nota:', 'uso:'];
const GRAMMAR_MARKERS = ['نکته گرامری:', 'نکته گرامری', 'grammar:', 'grammar note:', 'grammatical note:', 'nota gramatical:'];
const BREAKDOWN_MARKERS = ['تجزیه:', 'تجزیه', 'breakdown:', 'breakdown'];
const DERIVATIVE_MARKERS = ['مشتق شده از:', 'مشتق شده از', 'derived from:', 'derived from'];
const VARIANT_MARKERS = ['حالت دیگر:', 'حالت دیگر', 'variant:', 'variants:'];
const RELATION_MARKERS = ['مرتبط:', 'مرتبط', 'related:', 'related', 'synonym:', 'antonym:'];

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
