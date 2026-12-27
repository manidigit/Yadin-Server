/**
 * Execution plan builder and global ES draft payload converter for the unified
 * Persian (`fa`) library audit engine.
 *
 * Pure ES module with zero DOM dependencies so it runs identically in browsers and Node tests.
 */

import {
  stableHashCode,
  normalizePersianDisplay,
  buildNormalizedKey,
} from './persianHygieneRules.js';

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
