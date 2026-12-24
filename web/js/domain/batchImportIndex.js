/**
 * Shared 4-tier Spanish headword lookup index and merge/replace helpers for
 * Web global and personal batch imports.
 *
 * Fixes duplicate-merge loss (8-F-74 / 8-F-84): re-indexing an existing concept ID
 * updates its entry in-place and removes stale lookup keys so subsequent matches in
 * the same batch always see the latest merged/replaced record.
 */

import { extractConceptTexts } from '../core/reviewEngine.js';
import { canonicalKey } from './vocabularyParser.js';
import {
  analyzeSpanishHeadword,
  formatPluralFormNote,
  isSpanishMasculineFemininePair,
  isSpanishPhrasePluralOf,
  mergeNotesWithPluralSupport,
  selectPreferredSpanishHeadwordFromStrings,
  spanishGenderPartnerCandidateKeys,
  spanishSingularCandidateKeys,
} from './spanishMorphology.js';
import { mergePersonalWordContents } from './backupMerge.js';

function pushUnique(map, key, item) {
  if (!key) return;
  if (!map.has(key)) map.set(key, []);
  const list = map.get(key);
  if (!list.includes(item)) list.push(item);
}

function removeFromMapList(map, key, item) {
  if (!key || !map.has(key)) return;
  const list = map.get(key);
  const idx = list.indexOf(item);
  if (idx !== -1) list.splice(idx, 1);
  if (list.length === 0) map.delete(key);
}

/**
 * Creates a mutable 4-tier headword index keyed cleanly by `concept.id`.
 * Calling `addConcept` again with the same `concept.id` replaces old index entries
 * instead of appending stale duplicates behind them.
 */
export function createHeadwordIndex() {
  const byId = new Map();
  const byKey = new Map();
  const byCoreKey = new Map();
  const byAccentKey = new Map();
  const bySingularCandKey = new Map();

  const removeKeysForItem = (item) => {
    if (!item) return;
    if (item._cKey && byKey.get(item._cKey) === item) {
      byKey.delete(item._cKey);
    }
    removeFromMapList(byCoreKey, item.analysis.dedupeKey, item);
    removeFromMapList(byAccentKey, item.analysis.accentInsensitiveKey, item);
    for (const sk of item.analysis.slashVariantKeys) {
      removeFromMapList(byAccentKey, sk, item);
    }
    for (const cs of item._singularKeys) {
      removeFromMapList(bySingularCandKey, cs, item);
    }
  };

  const addKeysForItem = (item) => {
    if (item._cKey) byKey.set(item._cKey, item);
    pushUnique(byCoreKey, item.analysis.dedupeKey, item);
    pushUnique(byAccentKey, item.analysis.accentInsensitiveKey, item);
    for (const sk of item.analysis.slashVariantKeys) {
      pushUnique(byAccentKey, sk, item);
    }
    for (const cs of item._singularKeys) {
      pushUnique(bySingularCandKey, cs, item);
    }
  };

  const addConcept = (concept, meta = {}) => {
    if (!concept) return;
    const { primaryEs, allFaTexts } = extractConceptTexts(concept);
    const cKey = canonicalKey(primaryEs);
    const an = analyzeSpanishHeadword(primaryEs);
    if (!cKey && !an.accentInsensitiveKey) return;

    const existing = concept.id ? byId.get(concept.id) : null;
    if (existing) {
      removeKeysForItem(existing);
      existing.concept = concept;
      existing.primaryEs = primaryEs;
      existing.analysis = an;
      existing.translations = allFaTexts;
      existing._cKey = cKey;
      existing._singularKeys = spanishSingularCandidateKeys(an);
      if (meta.isExistingGlobal !== undefined) {
        existing.isExistingGlobal = Boolean(meta.isExistingGlobal);
      }
      addKeysForItem(existing);
      return;
    }

    const item = {
      concept,
      isExistingGlobal: Boolean(meta.isExistingGlobal),
      primaryEs,
      analysis: an,
      translations: allFaTexts,
      _cKey: cKey,
      _singularKeys: spanishSingularCandidateKeys(an),
    };
    if (concept.id) byId.set(concept.id, item);
    addKeysForItem(item);
  };

  const findMatch = (sourceText, translations) => {
    const cKey = canonicalKey(sourceText);
    if (cKey && byKey.has(cKey)) {
      return { item: byKey.get(cKey), relation: 'EXACT' };
    }
    const an = analyzeSpanishHeadword(sourceText);
    const coreHits = byCoreKey.get(an.dedupeKey) || [];
    if (coreHits.length > 0) return { item: coreHits[0], relation: 'EXACT' };
    const accHits = byAccentKey.get(an.accentInsensitiveKey) || [];
    if (accHits.length > 0) return { item: accHits[0], relation: 'EXACT' };
    for (const sk of an.slashVariantKeys) {
      const sHits = byAccentKey.get(sk) || [];
      if (sHits.length > 0) return { item: sHits[0], relation: 'EXACT' };
    }
    // Tier 3: Plural/Singular matching
    for (const singKey of spanishSingularCandidateKeys(an)) {
      for (const cand of (byAccentKey.get(singKey) || [])) {
        if (isSpanishPhrasePluralOf(an, cand.analysis, translations)) {
          return { item: cand, relation: 'PLURAL_OF_EXISTING' };
        }
      }
    }
    for (const cand of (bySingularCandKey.get(an.accentInsensitiveKey) || [])) {
      if (isSpanishPhrasePluralOf(cand.analysis, an, cand.translations)) {
        return { item: cand, relation: 'SINGULAR_OF_EXISTING' };
      }
    }
    // Tier 4: Masculine/Feminine partner
    for (const gk of spanishGenderPartnerCandidateKeys(an)) {
      for (const cand of (byAccentKey.get(gk) || [])) {
        if (isSpanishMasculineFemininePair(an, cand.analysis, translations, cand.translations)) {
          return { item: cand, relation: 'GENDER_PARTNER' };
        }
      }
    }
    return null;
  };

  return { addConcept, findMatch };
}

/**
 * Builds `contents` for batch REPLACE mode while preserving non-`es`/`fa` rows
 * and keeping the existing first note if the replacement entry has no note.
 */
export function buildReplacedImportContents(existingContents, sourceText, cleanTranslations, incomingNote) {
  const existing = Array.isArray(existingContents) ? existingContents : [];
  const existingFirstFa = existing
    .filter((ct) => ct && String(ct.languageCode || '').toLowerCase() === 'fa')
    .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0))[0];
  const fallbackNote = String(existingFirstFa?.note || '').trim() || null;
  const resolvedNote = String(incomingNote || '').trim() || fallbackNote;

  const coreRows = [
    { languageCode: 'es', contentType: 'term', text: sourceText, translationIndex: 0 },
    ...cleanTranslations.map((t, idx) => ({
      languageCode: 'fa',
      contentType: 'translation',
      text: t,
      note: idx === 0 ? resolvedNote : null,
      translationIndex: idx,
    })),
  ];

  return mergePersonalWordContents(existing, coreRows);
}

/**
 * Merges incoming batch entry text, translations, and plural notes into an existing
 * matched concept's contents without dropping non-`es`/`fa` rows or previous merges.
 */
export function mergeImportConceptContents({
  matchItem,
  relation,
  entrySourceText,
  cleanTranslations,
  entryNote = null,
  preserveRowIds = false,
}) {
  const existingContents = Array.isArray(matchItem?.concept?.contents) ? matchItem.concept.contents : [];
  const esRows = existingContents
    .filter((ct) => ct && ct.languageCode === 'es')
    .map((ct) => ({ ...ct }));
  const faRows = existingContents
    .filter((ct) => ct && ct.languageCode === 'fa')
    .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0))
    .map((ct) => ({ ...ct }));
  const otherRows = existingContents
    .filter((ct) => ct && ct.languageCode !== 'es' && ct.languageCode !== 'fa')
    .map((ct) => ({ ...ct }));

  let changed = false;
  const preferredEs = selectPreferredSpanishHeadwordFromStrings([matchItem.primaryEs, entrySourceText]);
  if (preferredEs && preferredEs !== matchItem.primaryEs) {
    if (esRows.length > 0) esRows[0].text = preferredEs;
    else esRows.push({ languageCode: 'es', contentType: 'term', text: preferredEs, translationIndex: 0 });
    changed = true;
  }

  const existingFaKeys = new Set(faRows.map((r) => canonicalKey(r.text || '')));
  for (const tr of cleanTranslations) {
    const trKey = canonicalKey(tr);
    if (trKey && !existingFaKeys.has(trKey)) {
      existingFaKeys.add(trKey);
      faRows.push({
        languageCode: 'fa',
        contentType: 'translation',
        text: tr,
        note: null,
        translationIndex: faRows.length,
      });
      changed = true;
    }
  }

  const pluralNote = relation === 'PLURAL_OF_EXISTING'
    ? formatPluralFormNote(entrySourceText, cleanTranslations)
    : (relation === 'SINGULAR_OF_EXISTING'
      ? formatPluralFormNote(matchItem.primaryEs, matchItem.translations)
      : null);
  const combinedIncomingNote = mergeNotesWithPluralSupport(entryNote || null, pluralNote);
  if (combinedIncomingNote && faRows.length > 0) {
    const currentNote = String(faRows[0].note || '').trim() || null;
    const mergedNote = mergeNotesWithPluralSupport(currentNote, combinedIncomingNote);
    if (mergedNote && mergedNote !== currentNote) {
      faRows[0].note = mergedNote;
      changed = true;
    }
  }

  if (!changed) {
    return { changed: false, contents: existingContents };
  }

  const normalizeRow = (r, idx, fallbackLang, fallbackType) => (
    preserveRowIds
      ? {
          ...(r.id ? { id: r.id } : {}),
          languageCode: fallbackLang || r.languageCode,
          contentType: r.contentType || fallbackType,
          text: r.text,
          note: r.note || null,
          translationIndex: idx,
        }
      : { ...r, translationIndex: idx }
  );

  const finalEsRows = esRows.length > 0
    ? esRows.map((r, idx) => normalizeRow(r, idx, 'es', 'term'))
    : [{ languageCode: 'es', contentType: 'term', text: entrySourceText, translationIndex: 0 }];
  const normalizedFaRows = faRows.map((r, idx) => normalizeRow(r, idx, 'fa', 'translation'));
  const normalizedOtherRows = otherRows.map((r, idx) => (
    preserveRowIds
      ? {
          ...(r.id ? { id: r.id } : {}),
          languageCode: r.languageCode,
          contentType: r.contentType || 'note',
          text: r.text,
          note: r.note || null,
          translationIndex: r.translationIndex ?? idx,
        }
      : { ...r }
  ));

  return {
    changed: true,
    contents: [...finalEsRows, ...normalizedFaRows, ...normalizedOtherRows],
  };
}
