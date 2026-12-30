/**
 * Reusable helpers for auditActions.js:
 * - Building global promotion draft payloads from personal concepts
 * - Merging Leitner, Difficulty, Focus, and PersonalRelations state on duplicate merge
 * - Applying Persian audit updates/removals to linked personal ES concepts in IndexedDB
 */

import { uuidV4 } from '../domain/clock.js';
import {
  canonicalKey,
  deduplicatePersianTranslations,
} from '../domain/vocabularyParser.js';
import { mergeNotesWithPluralSupport } from '../domain/spanishMorphology.js';
import { extractConceptTexts } from '../core/reviewEngine.js';

const STAGE_ORDER = { LEARNED: 4, MONTHLY: 3, WEEKLY: 2, DAILY: 1 };
const DIFF_ORDER = { EASY: 0, MEDIUM: 1, HARD: 2, VERY_HARD: 3 };

export function buildPromotionDraftsPlan({
  personalRows,
  allConcepts,
  adminDrafts,
  globalCatSet,
  fallbackGlobalCatId,
  policy,
}) {
  const globalByKey = new Map();
  for (const c of allConcepts) {
    if (c?.scope === 'personal' || c?.active === false) continue;
    const { primaryEs } = extractConceptTexts(c);
    const key = canonicalKey(primaryEs);
    if (key && !globalByKey.has(key)) {
      globalByKey.set(key, { concept: c, isExistingGlobal: true });
    }
  }
  for (const d of (adminDrafts || [])) {
    if (d?.operation !== 'upsert' || !d.payload) continue;
    const { primaryEs } = extractConceptTexts(d.payload);
    const key = canonicalKey(primaryEs);
    if (key) {
      globalByKey.set(key, {
        concept: d.payload,
        isExistingGlobal: Boolean(d.isExistingGlobal),
      });
    }
  }

  const pendingDrafts = new Map();
  const skippedPersonalIds = [];
  let skipped = 0;

  for (const pc of personalRows) {
    const { esRows, faRows, primaryEs, allFaTexts } = extractConceptTexts(pc);
    const cKey = canonicalKey(primaryEs);
    const cleanTranslations = deduplicatePersianTranslations(allFaTexts);
    if (!cKey || cleanTranslations.length === 0) {
      skipped++;
      continue;
    }

    const personalNote = faRows.map((r) => r.note).filter(Boolean).join('\n').trim() || null;
    const pcGlobalCatIds = (Array.isArray(pc.categoryIds) ? pc.categoryIds : (pc.categoryId ? [pc.categoryId] : []))
      .filter((cid) => globalCatSet.has(cid));
    if (fallbackGlobalCatId && !pcGlobalCatIds.includes(fallbackGlobalCatId)) {
      pcGlobalCatIds.push(fallbackGlobalCatId);
    }

    if (policy === 'SKIP' && globalByKey.has(cKey)) {
      skipped++;
      skippedPersonalIds.push(pc.id);
      continue;
    }

    if (policy === 'MERGE' && globalByKey.has(cKey)) {
      const match = globalByKey.get(cKey);
      const target = match.concept;
      const existingContents = Array.isArray(target.contents) ? target.contents : [];
      const tEsRows = existingContents
        .filter((ct) => ct.languageCode === 'es')
        .map((ct) => ({ ...ct }));
      const tFaRows = existingContents
        .filter((ct) => ct.languageCode === 'fa')
        .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0))
        .map((ct) => ({ ...ct }));
      const tOtherRows = existingContents
        .filter((ct) => ct.languageCode !== 'es' && ct.languageCode !== 'fa')
        .map((ct) => ({ ...ct }));

      const existingFaKeys = new Set(tFaRows.map((r) => canonicalKey(r.text || '')));
      let changed = false;

      for (const tr of cleanTranslations) {
        const trKey = canonicalKey(tr);
        if (trKey && !existingFaKeys.has(trKey)) {
          existingFaKeys.add(trKey);
          tFaRows.push({
            languageCode: 'fa',
            contentType: 'translation',
            text: tr,
            note: null,
            translationIndex: tFaRows.length,
          });
          changed = true;
        }
      }

      if (personalNote && tFaRows.length > 0) {
        const curNote = String(tFaRows[0].note || '').trim();
        if (!curNote) {
          tFaRows[0].note = personalNote;
          changed = true;
        } else if (!curNote.includes(personalNote)) {
          tFaRows[0].note = `${curNote}\n${personalNote}`;
          changed = true;
        }
      }

      const existingCatIds = (Array.isArray(target.categoryIds)
        ? [...target.categoryIds]
        : (target.categoryId ? [target.categoryId] : []))
        .filter((cid) => globalCatSet.has(cid));
      for (const gcid of pcGlobalCatIds) {
        if (!existingCatIds.includes(gcid)) {
          existingCatIds.push(gcid);
          changed = true;
        }
      }

      if (!changed) {
        skipped++;
        skippedPersonalIds.push(pc.id);
        continue;
      }

      const finalEs = tEsRows.length > 0
        ? tEsRows.map((r, idx) => ({
            ...(r.id ? { id: r.id } : {}),
            languageCode: 'es',
            contentType: r.contentType || 'term',
            text: r.text,
            note: r.note || null,
            translationIndex: idx,
          }))
        : [{ languageCode: 'es', contentType: 'term', text: primaryEs, translationIndex: 0 }];

      const finalFa = tFaRows.map((r, idx) => ({
        ...(r.id ? { id: r.id } : {}),
        languageCode: 'fa',
        contentType: r.contentType || 'translation',
        text: r.text,
        note: r.note || null,
        translationIndex: idx,
      }));

      const finalOther = tOtherRows.map((r, idx) => ({
        ...(r.id ? { id: r.id } : {}),
        languageCode: r.languageCode,
        contentType: r.contentType || 'note',
        text: r.text,
        note: r.note || null,
        translationIndex: r.translationIndex ?? idx,
      }));

      const payload = {
        id: target.id,
        entryType: target.entryType || pc.entryType || 'WORD',
        defaultDifficulty: target.defaultDifficulty || pc.defaultDifficulty || 'MEDIUM',
        grammarRole: target.grammarRole || pc.grammarRole || null,
        isNegative: Boolean(target.isNegative || pc.isNegative),
        categoryId: existingCatIds[0] || null,
        categoryIds: existingCatIds,
        contents: [...finalEs, ...finalFa, ...finalOther],
      };

      globalByKey.set(cKey, { concept: payload, isExistingGlobal: match.isExistingGlobal });
      const existingPending = pendingDrafts.get(payload.id);
      if (existingPending) {
        existingPending.payload = payload;
        existingPending.sourcePersonalIds.push(pc.id);
      } else {
        pendingDrafts.set(payload.id, {
          payload,
          isNew: !match.isExistingGlobal,
          sourcePersonalIds: [pc.id],
        });
      }
      continue;
    }

    // Brand-new global concept draft — ALWAYS mint a fresh UUID so it never collides with private owner_user_id
    const freshGlobalId = uuidV4();
    const contents = [
      ...esRows.map((r, idx) => ({
        languageCode: 'es',
        contentType: r.contentType || 'term',
        text: r.text,
        translationIndex: idx,
      })),
      ...cleanTranslations.map((t, idx) => ({
        languageCode: 'fa',
        contentType: 'translation',
        text: t,
        note: idx === 0 ? personalNote : null,
        translationIndex: idx,
      })),
    ];

    const payload = {
      id: freshGlobalId,
      entryType: pc.entryType || 'WORD',
      defaultDifficulty: pc.defaultDifficulty || 'MEDIUM',
      grammarRole: pc.grammarRole || null,
      isNegative: Boolean(pc.isNegative),
      categoryId: pcGlobalCatIds[0] || null,
      categoryIds: pcGlobalCatIds,
      contents,
    };

    if (policy === 'MERGE' || policy === 'SKIP') {
      globalByKey.set(cKey, { concept: payload, isExistingGlobal: false });
    }
    pendingDrafts.set(freshGlobalId, {
      payload,
      isNew: true,
      sourcePersonalIds: [pc.id],
    });
  }

  return {
    itemsToStage: Array.from(pendingDrafts.values()),
    skippedPersonalIds,
    skipped,
  };
}

export async function applyPersonalPersianAuditUpdates({ db, userId, updates, onProgress }) {
  const affectedEsIds = new Set();
  const replacementsByOldFa = new Map();
  const removalsByOldFa = new Set();
  const notesByTargetFa = new Map();

  for (const upd of updates) {
    if (upd.kind === 'FA_REMOVE') {
      const oldRaw = String(upd.oldText || '');
      if (oldRaw) {
        removalsByOldFa.add(oldRaw);
        for (const esId of (upd.esIds || [])) affectedEsIds.add(esId);
      }
      continue;
    }
    const newText = String(upd.newText || '').trim();
    if (!newText) continue;
    for (const esId of (upd.esIds || [])) affectedEsIds.add(esId);
    if (upd.oldText && upd.oldText !== newText) {
      replacementsByOldFa.set(upd.oldText, newText);
    }
    for (const mergedOld of (upd.mergedFromTexts || [])) {
      if (mergedOld && mergedOld !== newText) {
        replacementsByOldFa.set(mergedOld, newText);
      }
    }
    if (upd.extractedNote) {
      notesByTargetFa.set(newText, upd.extractedNote);
    }
  }

  let doneFa = 0;
  let updatedEsCount = 0;
  for (const esId of affectedEsIds) {
    doneFa += 1;
    if (typeof onProgress === 'function') onProgress(doneFa, affectedEsIds.size);
    const existing = await db.getUserRecord('personalConcepts', userId, esId);
    if (!existing || !Array.isArray(existing.contents)) continue;
    let changed = false;
    const seenFa = new Set();
    const nextContents = [];
    for (const row of existing.contents) {
      if (String(row?.languageCode || '').toLowerCase() !== 'fa') {
        nextContents.push(row);
        continue;
      }
      const curText = String(row.text || '');
      if (removalsByOldFa.has(curText)) {
        changed = true;
        continue;
      }
      const mappedText = replacementsByOldFa.get(curText) || curText;
      if (mappedText !== curText) changed = true;
      const extraNote = notesByTargetFa.get(mappedText) || null;
      const mergedNote = extraNote ? mergeNotesWithPluralSupport(row.note || null, extraNote) : (row.note || null);
      if (mergedNote !== (row.note || null)) changed = true;
      if (seenFa.has(mappedText)) {
        changed = true;
        continue;
      }
      seenFa.add(mappedText);
      nextContents.push({
        ...row,
        text: mappedText,
        canonicalKey: canonicalKey(mappedText),
        note: mergedNote,
      });
    }
    if (changed && nextContents.length > 0) {
      const localRecord = {
        ...existing,
        contents: nextContents,
        clientUpdatedAt: Date.now(),
      };
      await db.putUserRecord('personalConcepts', userId, esId, localRecord);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_concept',
        entityId: esId,
        operation: 'upsert',
        baseVersion: existing.version ?? null,
        payload: localRecord,
      });
      updatedEsCount += 1;
    }
  }
  return updatedEsCount;
}

export async function mergeDuplicateConceptProgress({ db, userId, primaryId, mergedFromIds, nowTs }) {
  // 1. LearningState merge (PER DIRECTION)
  for (const dir of ['NORMAL', 'REVERSE']) {
    const primKey = `${primaryId}:${dir}`;
    let bestLs = await db.getUserRecord('learningStates', userId, primKey);
    let promoted = false;
    for (const dupId of mergedFromIds) {
      const dupLs = await db.getUserRecord('learningStates', userId, `${dupId}:${dir}`);
      if (!dupLs) continue;
      const dupRank = STAGE_ORDER[dupLs.stage] || 0;
      const bestRank = STAGE_ORDER[bestLs?.stage] || 0;
      if (dupRank > bestRank) {
        bestLs = {
          ...(bestLs || {}),
          ...dupLs,
          id: bestLs?.id || uuidV4(),
          conceptId: primaryId,
          direction: dir,
          version: Number(bestLs?.version || 1),
          clientUpdatedAt: nowTs,
        };
        promoted = true;
      }
    }
    if (promoted && bestLs) {
      await db.putUserRecord('learningStates', userId, primKey, bestLs);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'learning_state',
        entityId: bestLs.id,
        operation: 'upsert',
        baseVersion: bestLs.version ?? null,
        payload: bestLs,
      });
    }
  }

  // 2. DifficultyState merge (max ordinal difficulty + hasReachedVeryHard)
  for (const dir of ['NORMAL', 'REVERSE']) {
    const primKey = `${primaryId}:${dir}`;
    const primDs = await db.getUserRecord('difficultyStates', userId, primKey);
    const candidates = [];
    if (primDs) candidates.push(primDs);
    for (const dupId of mergedFromIds) {
      const dupDs = await db.getUserRecord('difficultyStates', userId, `${dupId}:${dir}`);
      if (dupDs) candidates.push(dupDs);
    }
    if (candidates.length > 0) {
      let bestDiff = primDs?.currentDifficulty || 'MEDIUM';
      let bestOrd = DIFF_ORDER[bestDiff] ?? -1;
      let reachedVeryHard = Boolean(primDs?.hasReachedVeryHard);
      for (const cDs of candidates) {
        const ord = DIFF_ORDER[cDs.currentDifficulty] ?? 1;
        if (ord > bestOrd) {
          bestOrd = ord;
          bestDiff = cDs.currentDifficulty;
        }
        if (cDs.hasReachedVeryHard) reachedVeryHard = true;
      }
      const changed = !primDs
        || primDs.currentDifficulty !== bestDiff
        || Boolean(primDs.hasReachedVeryHard) !== reachedVeryHard;
      if (changed) {
        const mergedDs = {
          ...(primDs || {}),
          id: primDs?.id || uuidV4(),
          conceptId: primaryId,
          direction: dir,
          currentDifficulty: bestDiff,
          hasReachedVeryHard: reachedVeryHard,
          version: Number(primDs?.version || 1),
          clientUpdatedAt: nowTs,
        };
        await db.putUserRecord('difficultyStates', userId, primKey, mergedDs);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'difficulty_state',
          entityId: mergedDs.id,
          operation: 'upsert',
          baseVersion: primDs?.version ?? null,
          payload: mergedDs,
        });
      }
    }
  }

  // 3. FocusConcept merge (preserve focus flag, highest priority, merged notes)
  const primFocus = await db.getUserRecord('focusConcepts', userId, primaryId);
  const allActiveFocus = [];
  if (primFocus && primFocus.isFocused !== false) allActiveFocus.push(primFocus);
  for (const dupId of mergedFromIds) {
    const dupFocus = await db.getUserRecord('focusConcepts', userId, dupId);
    if (dupFocus) {
      if (dupFocus.isFocused !== false) allActiveFocus.push(dupFocus);
      await db.deleteUserRecord('focusConcepts', userId, dupId);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'focus_concept',
        entityId: dupId,
        operation: 'delete',
        baseVersion: dupFocus.version ?? null,
        payload: { conceptId: dupId, isFocused: false, deleted: true, clientUpdatedAt: nowTs },
      });
    }
  }
  if (allActiveFocus.length > 0) {
    const maxPriority = Math.max(1, Math.min(5, ...allActiveFocus.map((f) => Number(f.priority || 1))));
    let mergedFocusNote = null;
    for (const f of allActiveFocus) {
      if (f.note) {
        mergedFocusNote = mergeNotesWithPluralSupport(mergedFocusNote, String(f.note));
      }
    }
    const focusNeedsWrite = !primFocus
      || primFocus.isFocused === false
      || Number(primFocus.priority || 1) !== maxPriority
      || (primFocus.note || null) !== (mergedFocusNote || null);
    if (focusNeedsWrite) {
      const nextFocus = {
        id: primFocus?.id || primaryId,
        conceptId: primaryId,
        isFocused: true,
        priority: maxPriority,
        note: mergedFocusNote || null,
        clientUpdatedAt: nowTs,
        version: Number(primFocus?.version || 1),
      };
      await db.putUserRecord('focusConcepts', userId, primaryId, nextFocus);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'focus_concept',
        entityId: primaryId,
        operation: 'upsert',
        baseVersion: primFocus?.version ?? null,
        payload: nextFocus,
      });
    }
  }
}

export async function repointMergedPersonalRelations({ db, userId, allMergedAwayIds, repointMap }) {
  if (repointMap.size === 0) return;
  const nowTs = Date.now();
  const relRows = await db.getUserRecords('personalRelations', userId);
  const normKey = (src, dst, relType, isBi) => {
    if (isBi) {
      const [a, b] = [src, dst].sort();
      return `${a}|${b}|${relType}|1`;
    }
    return `${src}|${dst}|${relType}|0`;
  };
  const seenRelKeys = new Set();
  for (const rel of relRows) {
    if (!allMergedAwayIds.has(rel.sourceConceptId) && !allMergedAwayIds.has(rel.targetConceptId)) {
      seenRelKeys.add(normKey(rel.sourceConceptId, rel.targetConceptId, rel.relationType, Boolean(rel.isBidirectional)));
    }
  }
  for (const rel of relRows) {
    const srcChanged = repointMap.has(rel.sourceConceptId);
    const dstChanged = repointMap.has(rel.targetConceptId);
    if (!srcChanged && !dstChanged) continue;
    const nextSrc = srcChanged ? repointMap.get(rel.sourceConceptId) : rel.sourceConceptId;
    const nextDst = dstChanged ? repointMap.get(rel.targetConceptId) : rel.targetConceptId;
    const k = normKey(nextSrc, nextDst, rel.relationType, Boolean(rel.isBidirectional));
    if (nextSrc === nextDst || seenRelKeys.has(k)) {
      await db.deleteUserRecord('personalRelations', userId, rel.id);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_relation',
        entityId: rel.id,
        operation: 'delete',
        baseVersion: rel.version ?? null,
        payload: { id: rel.id, deleted: true, clientUpdatedAt: nowTs },
      });
    } else {
      seenRelKeys.add(k);
      const updatedRel = {
        ...rel,
        sourceConceptId: nextSrc,
        targetConceptId: nextDst,
        clientUpdatedAt: nowTs,
      };
      await db.putUserRecord('personalRelations', userId, rel.id, updatedRel);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_relation',
        entityId: rel.id,
        operation: 'upsert',
        baseVersion: rel.version ?? null,
        payload: updatedRel,
      });
    }
  }
}
