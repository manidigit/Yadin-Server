/**
 * Builds the bidirectional/directed concept relations lookup index (language-agnostic).
 * Extracted from web/js/main.js for independent reuse and testing.
 */

import { deduplicateConceptRelations, sectionOf } from '../domain/relatedReview.js';
import { extractConceptTexts } from './reviewEngine.js';

export function buildRelationsIndex(globalConcepts, personalConcepts, personalRelations) {
  const all = [...(personalConcepts || []), ...(globalConcepts || [])];
  const conceptById = new Map();
  for (const c of all) {
    if (c?.id) conceptById.set(c.id, c);
  }

  const textCache = new Map();
  function textsFor(concept) {
    if (!textCache.has(concept)) textCache.set(concept, extractConceptTexts(concept));
    return textCache.get(concept);
  }
  const relMap = new Map();
  const seenPerConcept = new Map();

  const pushEntry = (ownerId, entry) => {
    if (!ownerId) return;
    if (!relMap.has(ownerId)) {
      relMap.set(ownerId, []);
      seenPerConcept.set(ownerId, new Set());
    }
    const dedupKey = `${entry.sourceConceptId}|${entry.targetConceptId}|${entry.relationType}|${entry.source}`;
    const seen = seenPerConcept.get(ownerId);
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    relMap.get(ownerId).push(entry);
  };

  const addRelation = (rel, defaultSource) => {
    if (!rel || !rel.sourceConceptId || !rel.targetConceptId) return;
    if (rel.sourceConceptId === rel.targetConceptId) return;
    const srcConcept = conceptById.get(rel.sourceConceptId) || null;
    const dstConcept = conceptById.get(rel.targetConceptId) || null;
    if ((srcConcept && srcConcept.active === false) || (dstConcept && dstConcept.active === false)) return;

    const srcTexts = srcConcept ? textsFor(srcConcept) : { primaryEs: '', combinedFa: '' };
    const dstTexts = dstConcept ? textsFor(dstConcept) : { primaryEs: '', combinedFa: '' };
    const isBi = Boolean(rel.isBidirectional);
    const sourceTag = rel.source || defaultSource || 'SEED';

    pushEntry(rel.sourceConceptId, {
      id: rel.id,
      sourceConceptId: rel.sourceConceptId,
      targetConceptId: rel.targetConceptId,
      relatedConceptId: rel.targetConceptId,
      relatedConcept: dstConcept,
      relatedEs: dstTexts.primaryEs || rel.targetPrimaryEs || '',
      relatedFa: dstTexts.combinedFa || rel.targetPrimaryFa || '',
      relationType: rel.relationType || 'RELATED_TO',
      isBidirectional: isBi,
      isIncoming: false,
      confidence: Number(rel.confidence ?? 1.0),
      source: sourceTag,
      note: rel.note || null,
    });

    pushEntry(rel.targetConceptId, {
      id: rel.id,
      sourceConceptId: rel.sourceConceptId,
      targetConceptId: rel.targetConceptId,
      relatedConceptId: rel.sourceConceptId,
      relatedConcept: srcConcept,
      relatedEs: srcTexts.primaryEs || rel.sourcePrimaryEs || '',
      relatedFa: srcTexts.combinedFa || rel.sourcePrimaryFa || '',
      relationType: rel.relationType || 'RELATED_TO',
      isBidirectional: isBi,
      isIncoming: !isBi,
      confidence: Number(rel.confidence ?? 1.0),
      source: sourceTag,
      note: rel.note || null,
    });
  };

  for (const c of globalConcepts || []) {
    if (!c || c.active === false) continue;
    const rels = Array.isArray(c.relations) ? c.relations : [];
    for (const r of rels) {
      addRelation(r, r.source || 'SEED');
    }
  }

  for (const r of personalRelations || []) {
    addRelation(r, r.source || 'USER');
  }

  for (const [ownerId, list] of relMap.entries()) {
    const deduped = deduplicateConceptRelations(list);
    const rank = (rel) => Math.min(...(rel.displayLinks || [rel]).map((link) => sectionOf(link.relationType)));
    deduped.sort((a, b) => {
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if ((a.source === 'USER') !== (b.source === 'USER')) return a.source === 'USER' ? -1 : 1;
      if (a.isIncoming !== b.isIncoming) return a.isIncoming ? 1 : -1;
      return String(a.relatedEs || '').localeCompare(String(b.relatedEs || ''));
    });
    relMap.set(ownerId, deduped);
  }

  return relMap;
}
