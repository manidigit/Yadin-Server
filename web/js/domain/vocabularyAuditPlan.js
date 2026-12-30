/**
 * Execution plan builder combining deterministic vocabulary audit fixes
 * with manual user review decisions. Pure ES module with zero DOM dependencies.
 */

import {
  cleanText,
  deduplicatePersianTranslations,
  normalizePersianTranslation,
  splitTranslations,
} from './textPrimitives.js';
import {
  conceptAuditSignature,
  extractConceptParts,
} from './vocabularyAuditCleaners.js';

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
