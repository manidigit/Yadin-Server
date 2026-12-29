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
  cleanText,
  deduplicatePersianTranslations,
  normalizePersianTranslation,
  splitTranslations,
} from './textPrimitives.js';
import {
  analyzeSpanishHeadword,
  formatPluralFormNote,
  isFalseSpanishGenderPair,
  isFalseSpanishPluralPair,
  isSpanishMasculineFemininePair,
  isSpanishPhrasePluralOf,
  isSpanishWordMasculineOfFeminine,
  isSpanishWordPluralOf,
  mergeNotesWithPluralSupport,
  spanishGenderPartnerCandidateKeys,
  spanishSingularCandidateKeys,
} from './spanishMorphology.js';
import {
  ReviewAction,
  extractSecondTextToNote,
  validateVocabularyRecord,
} from './fieldValidation.js';
import { formatDuplicateGroupLabel } from './persianHygiene.js';
import {
  SPANISH_DIACRITICAL_TILDE_KEYS,
  areSpanishNearSpellingVariants,
  cleanAndExtractWord,
  conceptAuditSignature,
  extractConceptParts,
  hasGroupTranslationOverlap,
  hasPersianTranslationOverlap,
  hasToneConflict,
  isAuditItemDismissed,
  isPluralInGroup,
  isSubjectPronounVerbDrill,
  mergeNoteChunks,
  persianDedupeKey,
  selectPreferredSpanishHeadword,
  selectPrimaryConcept,
  stripNumberingAndBullets,
  stripSurroundingQuotes,
} from './vocabularyAuditCleaners.js';

export {
  analyzeSpanishHeadword,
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



function partitionDuplicateGroups(workingList) {
  const n = workingList.length;
  if (n === 0) {
    return { definiteMergeGroups: [], suspiciousGroups: [], singleItems: [] };
  }

  const idToIndex = new Map();
  for (let i = 0; i < n; i++) idToIndex.set(workingList[i].concept.id, i);

  const parent = Array.from({ length: n }, (_, i) => i);
  const componentIndices = Array.from({ length: n }, (_, i) => [i]);
  const componentReasons = new Array(n).fill(null);

  const find = (x) => {
    let r = x;
    while (parent[r] !== r) {
      parent[r] = parent[parent[r]];
      r = parent[r];
    }
    return r;
  };

  const unionPair = (idxA, idxB, reason, checkTone = true) => {
    const ra = find(idxA);
    const rb = find(idxB);
    if (ra === rb) return true;
    if (checkTone) {
      const combined = [
        ...componentIndices[ra].map((i) => workingList[i]),
        ...componentIndices[rb].map((i) => workingList[i]),
      ];
      if (hasToneConflict(combined)) return false;
    }
    if (componentIndices[ra].length >= componentIndices[rb].length) {
      parent[rb] = ra;
      componentIndices[ra].push(...componentIndices[rb]);
      componentIndices[rb] = [];
      if (!componentReasons[ra]) componentReasons[ra] = reason;
    } else {
      parent[ra] = rb;
      componentIndices[rb].push(...componentIndices[ra]);
      componentIndices[ra] = [];
      if (!componentReasons[rb]) componentReasons[rb] = reason;
    }
    return true;
  };

  const unionGroup = (items, reason, checkTone = true) => {
    if (items.length <= 1) return;
    const firstIdx = idToIndex.get(items[0].concept.id);
    if (firstIdx === undefined) return;
    for (let i = 1; i < items.length; i++) {
      const idx = idToIndex.get(items[i].concept.id);
      if (idx !== undefined) unionPair(firstIdx, idx, reason, checkTone);
    }
  };

  const candidateSuspiciousGroups = [];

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
      unionGroup(combined, 'یکسان با تفاوت آکسان/تیلده', false);
      buckets.forEach((b) => processedDedupeKeys.add(b.key));
    } else if (!toneConflict && hasOverlap) {
      candidateSuspiciousGroups.push({ items: combined, reason: 'شباهت املایی (آکسان/جنسیت) با ترجمه مشترک' });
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

    const hasArt = items.some((it) => it.spanishAnalysis.articlePrefix);
    const hasBare = items.some((it) => !it.spanishAnalysis.articlePrefix);
    const hasArticleVsBare = hasArt && hasBare;

    const onlyIndefVsBare = items.every((it) => !it.spanishAnalysis.isDefiniteArticle)
      && items.some((it) => it.spanishAnalysis.articlePrefix && !it.spanishAnalysis.isDefiniteArticle)
      && items.some((it) => !it.spanishAnalysis.articlePrefix);

    const isDefinite = !toneConflict
      && (hasGenderConflict ? hasOverlap : (hasArticleVsBare ? hasOverlap : (onlyIndefVsBare ? hasOverlap : true)));

    if (isDefinite) {
      unionGroup(items, 'واژه تکراری (هم‌کلید / حرف تعریف El-La)', false);
    } else if (!toneConflict && hasOverlap) {
      candidateSuspiciousGroups.push({ items, reason: 'تضاد جنسیت حرف تعریف با ترجمه مشابه' });
    }
  }

  // 4. Slash dual forms vs single variants
  for (const slashItem of workingList) {
    if (!slashItem.spanishAnalysis.isSlashDualForm || slashItem.spanishAnalysis.slashVariantKeys.length < 2) continue;
    const slashIdx = idToIndex.get(slashItem.concept.id);
    if (slashIdx === undefined) continue;
    const vKeys = slashItem.spanishAnalysis.slashVariantKeys;
    if (vKeys.length === 2 && isFalseSpanishGenderPair(vKeys[0], vKeys[1])) continue;

    const matched = [];
    const seen = new Set();
    for (const vk of vKeys) {
      for (const cand of (byDedupeKey.get(vk) || [])) {
        const candIdx = idToIndex.get(cand.concept.id);
        const hasBareSlashVsDefiniteArticle =
          slashItem.spanishAnalysis.articlePrefix === null && cand.spanishAnalysis.isDefiniteArticle;
        if (candIdx === undefined || find(candIdx) === find(slashIdx) || seen.has(cand.concept.id)) continue;
        if (hasBareSlashVsDefiniteArticle || hasToneConflict([slashItem, cand])) continue;
        seen.add(cand.concept.id);
        matched.push(cand);
      }
    }
    if (matched.length > 0) {
      const combined = [slashItem, ...matched];
      if (!hasToneConflict(combined) && hasGroupTranslationOverlap(combined)) {
        unionGroup(combined, 'فرم اسلش‌دار و حالت تکی هم‌معنی', true);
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

  // 4.5 Singular / plural pairs (transitive via Union-Find)
  for (const pluralItem of workingList) {
    const pluralIdx = idToIndex.get(pluralItem.concept.id);
    if (pluralIdx === undefined) continue;
    const singKeys = spanishSingularCandidateKeys(pluralItem.spanishAnalysis);
    if (singKeys.length === 0) continue;

    let bestSingular = null;
    for (const sk of singKeys) {
      for (const cand of (byAccentAll.get(sk) || [])) {
        const candIdx = idToIndex.get(cand.concept.id);
        if (candIdx === undefined || cand.concept.id === pluralItem.concept.id || find(candIdx) === find(pluralIdx)) continue;
        if (
          isSpanishPhrasePluralOf(pluralItem.spanishAnalysis, cand.spanishAnalysis, pluralItem.allPersian)
          && !hasToneConflict([cand, pluralItem])
          && hasPersianTranslationOverlap(pluralItem.allPersian, cand.allPersian)
        ) {
          bestSingular = cand;
          break;
        }
      }
      if (bestSingular) break;
    }

    if (bestSingular) {
      const singIdx = idToIndex.get(bestSingular.concept.id);
      if (singIdx !== undefined) {
        unionPair(singIdx, pluralIdx, 'ادغام فرم مفرد و جمع اسپانیایی', true);
      }
    }
  }

  // 4.6 Masculine / feminine pairs (transitive via Union-Find, e.g. Pesado + pesado + pesados + pesada)
  for (const item of workingList) {
    const itemIdx = idToIndex.get(item.concept.id);
    if (itemIdx === undefined) continue;
    const partnerKeys = spanishGenderPartnerCandidateKeys(item.spanishAnalysis);
    if (partnerKeys.length === 0) continue;

    const matchedPartners = [];
    const seen = new Set();
    for (const pk of partnerKeys) {
      for (const cand of (byAccentAll.get(pk) || [])) {
        const candIdx = idToIndex.get(cand.concept.id);
        if (candIdx === undefined || cand.concept.id === item.concept.id || find(candIdx) === find(itemIdx) || seen.has(cand.concept.id)) continue;
        if (
          isSpanishMasculineFemininePair(item.spanishAnalysis, cand.spanishAnalysis, item.allPersian, cand.allPersian)
          && !hasToneConflict([item, cand])
        ) {
          seen.add(cand.concept.id);
          matchedPartners.push(cand);
        }
      }
    }
    for (const partner of matchedPartners) {
      const partnerIdx = idToIndex.get(partner.concept.id);
      if (partnerIdx !== undefined) {
        unionPair(itemIdx, partnerIdx, 'ادغام جفت مذکر و مؤنث اسپانیایی', true);
      }
    }
  }

  const definiteMergeGroups = [];
  const mergedIds = new Set();
  for (let i = 0; i < n; i++) {
    const comp = componentIndices[i];
    if (comp.length >= 2) {
      const items = comp.map((idx) => workingList[idx]);
      items.forEach((it) => mergedIds.add(it.concept.id));
      definiteMergeGroups.push({
        items,
        reason: componentReasons[i] || 'واژه تکراری (هم‌کلید / حرف تعریف El-La)',
      });
    }
  }

  const suspiciousGroups = [];
  const suspiciousIds = new Set();
  for (const grp of candidateSuspiciousGroups) {
    const remaining = grp.items.filter((it) => !mergedIds.has(it.concept.id));
    if (remaining.length >= 2) {
      suspiciousGroups.push({ items: remaining, reason: grp.reason });
      remaining.forEach((it) => suspiciousIds.add(it.concept.id));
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
        if (
          hasToneConflict([a, b])
          || isFalseSpanishGenderPair(keyA, keyB)
          || isFalseSpanishPluralPair(keyA, keyB)
        ) {
          continue;
        }
        const aInf = /(?:ar|er|ir)$/.test(keyA);
        const bInf = /(?:ar|er|ir)$/.test(keyB);
        const aPart = /(?:ando|iendo)$/.test(keyA);
        const bPart = /(?:ando|iendo)$/.test(keyB);
        if (aInf !== bInf || aPart || bPart) continue;
        const isRegularGenderCounterpart =
          (isSpanishWordMasculineOfFeminine(keyA, keyB)
            && a.spanishAnalysis.gender !== 'FEMININE'
            && b.spanishAnalysis.gender !== 'MASCULINE')
          || (isSpanishWordMasculineOfFeminine(keyB, keyA)
            && b.spanishAnalysis.gender !== 'FEMININE'
            && a.spanishAnalysis.gender !== 'MASCULINE');
        if (isRegularGenderCounterpart) continue;
        if (isSpanishMasculineFemininePair(a.spanishAnalysis, b.spanishAnalysis, a.allPersian, b.allPersian)) continue;
        if (
          isSpanishPhrasePluralOf(a.spanishAnalysis, b.spanishAnalysis, a.allPersian)
          || isSpanishPhrasePluralOf(b.spanishAnalysis, a.spanishAnalysis, b.allPersian)
        ) {
          continue;
        }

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

function buildUpdatedConceptPayload(baseConcept, {
  sourceText,
  translations,
  note,
  categoryIds,
  grammarRole,
  isNegative,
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
    grammarRole: grammarRole !== undefined ? grammarRole : (baseConcept.grammarRole || null),
    isNegative: isNegative !== undefined ? Boolean(isNegative) : Boolean(baseConcept.isNegative),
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
  const dismissedSignatures = new Set();

  // 1. Deterministic duplicate merges
  for (const grp of (scanReport?.mergedGroups || [])) {
    const primary = grp.primary.concept;
    const payload = buildUpdatedConceptPayload(primary, {
      sourceText: grp.preferredSourceText,
      translations: grp.mergedTranslations,
      note: grp.mergedNote,
      categoryIds: grp.mergedCategoryIds,
      grammarRole: grp.mergedGrammarRole ?? primary.grammarRole ?? null,
      isNegative: grp.mergedIsNegative ?? Boolean(primary.isNegative),
    });
    updates.set(primary.id, {
      conceptId: primary.id,
      originalConcept: primary,
      payload,
      description: `ادغام در «${grp.preferredSourceText}»`,
      mergedFromIds: grp.duplicates.map((d) => d.concept.id),
      sourceItems: [grp.primary, ...grp.duplicates],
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
      dismissedSignatures.add(conceptAuditSignature(item.conceptId, item.originalWord));
      if (item.partnerConceptId) {
        dismissedIds.add(item.partnerConceptId);
        dismissedSignatures.add(conceptAuditSignature(item.partnerConceptId, item.partnerWord || ''));
      }
      continue;
    }

    if (
      item.kind === 'SUSPICIOUS_DUPLICATE'
      && (item.userDecision === 'APPROVE_MERGE' || item.userDecision === 'MERGE_WITH_TARGET')
      && item.primaryConcept
      && item.partnerConcept
    ) {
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
        grammarRole: item.primaryConcept.grammarRole || item.partnerConcept.grammarRole || null,
        isNegative: Boolean(item.primaryConcept.isNegative) || Boolean(item.partnerConcept.isNegative),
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
      dismissedSignatures.add(conceptAuditSignature(item.primaryConcept.id, payload.contents[0].text));
    } else if ((item.userDecision === 'EDITED' || item.userDecision === 'MOVE_TO_NOTE') && item.primaryConcept) {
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
        description: `${item.userDecision === 'MOVE_TO_NOTE' ? 'انتقال به یادداشت' : 'اصلاح دستی'} «${payload.contents[0].text}»`,
        mergedFromIds: [],
      });
      dismissedSignatures.add(conceptAuditSignature(item.primaryConcept.id, payload.contents[0].text));
    }
  }

  return {
    updates: Array.from(updates.values()),
    deletes: Array.from(deletes.values()),
    dismissedIds: Array.from(dismissedIds),
    dismissedSignatures: Array.from(dismissedSignatures),
  };
}
