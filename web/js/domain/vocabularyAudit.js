/**
 * Exact JavaScript port of Android Yadin VocabularyAuditService.kt + TextUtilities.kt audit helpers.
 * Pure ES module with zero DOM dependencies so it runs identically in browsers and Node tests.
 * Duplicate grouping lives in vocabularyAuditGrouping.js and execution planning in vocabularyAuditPlan.js.
 */

import {
  deduplicatePersianTranslations,
  normalizePersianTranslation,
} from './textPrimitives.js';
import {
  analyzeSpanishHeadword,
  formatPluralFormNote,
  isFalseSpanishGenderPair,
  isFalseSpanishPluralPair,
  isSpanishMasculineFemininePair,
  isSpanishPhrasePluralOf,
  isSpanishWordPluralOf,
  mergeNotesWithPluralSupport,
} from './spanishMorphology.js';
import {
  ReviewAction,
  extractSecondTextToNote,
  validateVocabularyRecord,
} from './fieldValidation.js';
import { formatDuplicateGroupLabel } from './persianHygiene.js';
import {
  cleanAndExtractWord,
  conceptAuditSignature,
  extractConceptParts,
  hasPersianTranslationOverlap,
  isAuditItemDismissed,
  isPluralInGroup,
  mergeNoteChunks,
  selectPreferredSpanishHeadword,
  selectPrimaryConcept,
  stripNumberingAndBullets,
  stripSurroundingQuotes,
} from './vocabularyAuditCleaners.js';
import { partitionDuplicateGroups } from './vocabularyAuditGrouping.js';
import { buildAuditExecutionPlan } from './vocabularyAuditPlan.js';

export {
  analyzeSpanishHeadword,
  buildAuditExecutionPlan,
  cleanAndExtractWord,
  conceptAuditSignature,
  extractSecondTextToNote,
  hasPersianTranslationOverlap,
  isAuditItemDismissed,
  isFalseSpanishGenderPair,
  isFalseSpanishPluralPair,
  isSpanishMasculineFemininePair,
  isSpanishPhrasePluralOf,
  isSpanishWordPluralOf,
  stripNumberingAndBullets,
  stripSurroundingQuotes,
};

/**
 * Step 1: Safe Pre-Scan without modifying any database records.
 *
 * @param {Array<object>} concepts Active concepts in the chosen scope (personal OR global)
 * @param {{ learningMap?: Map<string, object>, dismissedIds?: Set<string>, globalConceptsForOverlap?: Array<object> }} [options]
 */
export function scanVocabularyForAudit(concepts, options = {}) {
  const activeConcepts = (concepts || []).filter((c) => c && c.active !== false);
  const learningMap = options.learningMap instanceof Map ? options.learningMap : new Map();
  const dismissedIds = new Set([
    ...(options.dismissedIds instanceof Set || Array.isArray(options.dismissedIds) ? options.dismissedIds : []),
    ...(options.dismissedSignatures instanceof Set || Array.isArray(options.dismissedSignatures) ? options.dismissedSignatures : []),
  ]);

  if (activeConcepts.length === 0) {
    return {
      totalScanned: 0,
      mergedGroups: [],
      cleanedSingles: [],
      reviewItems: [],
      globalOverlaps: [],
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
    const validation = validateVocabularyRecord(parts.primaryEs, parts.allFaTexts, parts.existingNotes[0] || null);

    return {
      concept,
      parts,
      cleaned,
      spanishAnalysis,
      learningState,
      allPersian,
      validation,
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

    let mergedNote = null;
    for (const it of items) {
      for (const n of [...it.parts.existingNotes, ...it.cleaned.extractedNotes]) {
        mergedNote = mergeNotesWithPluralSupport(mergedNote, n);
      }
    }
    for (const pItem of pluralItems) {
      const pSrc = pItem.cleaned.cleanSourceText || pItem.parts.primaryEs;
      if (pSrc) {
        const pTrans = pItem.allPersian
          .map((t) => normalizePersianTranslation(t, pSrc))
          .filter(Boolean);
        mergedNote = mergeNotesWithPluralSupport(mergedNote, formatPluralFormNote(pSrc, pTrans));
      }
    }
    for (const it of sourceTransPool) {
      const parenNote = it.spanishAnalysis.trailingParenNote;
      if (parenNote && !preferredSourceText.toLowerCase().includes(parenNote.toLowerCase())) {
        mergedNote = mergeNotesWithPluralSupport(mergedNote, `توضیح واژه: ${parenNote}`);
      }
    }
    const mergedCategoryIds = Array.from(new Set(items.flatMap((it) => it.parts.catIds)));
    const mergedGrammarRole = primary.concept.grammarRole
      || items.map((it) => it.concept.grammarRole).find(Boolean)
      || null;
    const mergedIsNegative = items.some((it) => Boolean(it.concept.isNegative));

    mergedCount += duplicates.length;
    mergedGroups.push({
      primary,
      duplicates,
      preferredSourceText,
      mergedTranslations: finalTranslations,
      mergedNote,
      mergedCategoryIds,
      mergedGrammarRole,
      mergedIsNegative,
      reason: group.reason,
    });

    actionsPreview.push({
      type: 'MERGE',
      title: preferredSourceText,
      subtitle: `${formatDuplicateGroupLabel(items.map((it) => it.parts.primaryEs))} ← ${preferredSourceText}`,
      detail: `${group.reason} (${duplicates.length} مورد ادغام می‌شود)`,
    });
  }

  // Deterministic cleaning & FieldValidation manual review queue
  const cleanedSingles = [];
  const reviewItems = [];
  const queuedConceptIds = new Set();

  // 1. FieldValidationEngine conservative queue for non-merged singles
  for (const item of singleItems) {
    const val = item.validation;
    if (val.action === ReviewAction.MANUAL_REVIEW || val.confidence < 0.98) {
      if (!isAuditItemDismissed(item.concept.id, item.parts.primaryEs, dismissedIds)) {
        const isMissingTrans = item.parts.allFaTexts.length === 0 && item.cleaned.extractedTranslations.length === 0;
        const cleanNormTrans = item.parts.allFaTexts
          .map((t) => normalizePersianTranslation(t, item.cleaned.cleanSourceText))
          .filter(Boolean);
        reviewItems.push({
          id: `${isMissingTrans ? 'empty' : 'val'}:${item.concept.id}`,
          kind: isMissingTrans ? 'MANUAL_CLEAN' : 'FIELD_VALIDATION',
          conceptId: item.concept.id,
          partnerConceptId: null,
          primaryConcept: item.concept,
          partnerConcept: null,
          originalWord: item.parts.primaryEs,
          originalTranslation: item.parts.allFaTexts.join('، '),
          partnerWord: '',
          partnerTranslation: '',
          suggestedWord: val.suggestedWord || item.cleaned.cleanSourceText || item.parts.primaryEs,
          suggestedTranslation: val.suggestedTranslation || cleanNormTrans.join('، '),
          suggestedNote: val.suggestedNote || mergeNoteChunks(item.parts.existingNotes) || '',
          reason: val.reason,
          confidence: val.confidence,
          signature: conceptAuditSignature(item.concept.id, item.parts.primaryEs),
          userDecision: 'PENDING',
        });
        queuedConceptIds.add(item.concept.id);
      }
    }
  }

  // 2. Suspicious near-spelling / gender conflict duplicate queue
  for (const sGroup of suspiciousGroups) {
    if (sGroup.items.length < 2) continue;
    const [a, b] = sGroup.items;
    if (
      isAuditItemDismissed(a.concept.id, a.parts.primaryEs, dismissedIds)
      && isAuditItemDismissed(b.concept.id, b.parts.primaryEs, dismissedIds)
    ) {
      continue;
    }
    const primary = selectPrimaryConcept(sGroup.items);
    const secondary = sGroup.items.find((x) => x.concept.id !== primary.concept.id) || b;
    queuedConceptIds.add(primary.concept.id);
    queuedConceptIds.add(secondary.concept.id);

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
      confidence: 0.65,
      signature: conceptAuditSignature(primary.concept.id, primary.parts.primaryEs),
      partnerSignature: conceptAuditSignature(secondary.concept.id, secondary.parts.primaryEs),
      userDecision: 'PENDING',
    });
  }

  // 3. Safe deterministic cleanups on non-merged, non-review singles
  for (const item of singleItems) {
    if (queuedConceptIds.has(item.concept.id)) continue;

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

    if (finalFa.length === 0 && !isAuditItemDismissed(item.concept.id, origSource, dismissedIds)) {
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
        confidence: 0.4,
        signature: conceptAuditSignature(item.concept.id, origSource),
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

  // 4. Optional informational overlap detection against global catalog
  const globalOverlaps = [];
  if (Array.isArray(options.globalConceptsForOverlap) && options.globalConceptsForOverlap.length > 0) {
    const globalByDedupe = new Map();
    for (const gc of options.globalConceptsForOverlap) {
      if (!gc || gc.active === false) continue;
      const gParts = extractConceptParts(gc);
      const gAnalysis = analyzeSpanishHeadword(gParts.primaryEs);
      if (gAnalysis.dedupeKey && !globalByDedupe.has(gAnalysis.dedupeKey)) {
        globalByDedupe.set(gAnalysis.dedupeKey, { concept: gc, sourceText: gParts.primaryEs });
      }
    }
    for (const item of workingList) {
      if (item.concept.scope === 'global') continue;
      const dk = item.spanishAnalysis.dedupeKey;
      const match = dk ? globalByDedupe.get(dk) : null;
      if (match) {
        globalOverlaps.push({
          conceptId: item.concept.id,
          sourceText: item.parts.primaryEs,
          globalConceptId: match.concept.id,
          globalSourceText: match.sourceText,
        });
      }
    }
  }

  return {
    totalScanned: activeConcepts.length,
    mergedGroups,
    cleanedSingles,
    reviewItems,
    globalOverlaps,
    mergedCount,
    cleanedCount: cleanedSingles.length,
    totalRemaining: activeConcepts.length - mergedCount,
    actionsPreview,
  };
}
