const MAX_RELATED = 5;
const LOOK_AHEAD = 8;

export function reviewPriority(nextReviewDay, today) {
  if (!nextReviewDay) return 2;
  return nextReviewDay < today ? 0 : nextReviewDay === today ? 1 : 2;
}

export function relationScore(type, confidence) {
  // Very similar cards are available for comparison on the answer side.
  if (['SYNONYM', 'CONTRAST', 'HOMOPHONE', 'PARONYM_CONTRAST'].includes(type)) return 0;
  const certainty = Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0.5;
  return ['DERIVED_FROM', 'INFLECTED_FORM', 'USED_IN'].includes(type)
    ? 0.6 + 0.3 * certainty
    : 0.4 + 0.3 * certainty;
}

export function orderRelatedReview(queue, neighbors, priority, count = 3) {
  const size = Math.min(MAX_RELATED, Math.max(0, Math.trunc(count) || 0));
  if (size === 0 || queue.length < 2) return queue;
  const pending = queue.slice();
  const ordered = [];
  while (pending.length > 0) {
    const anchor = pending.shift();
    ordered.push(anchor);
    const scores = neighbors(anchor);
    const tier = priority(anchor);
    const candidates = [];
    // Only consider nearby cards in the same contiguous priority tier.
    for (let index = 0; index < Math.min(pending.length, LOOK_AHEAD); index++) {
      const id = pending[index];
      if (priority(id) !== tier) break;
      const score = scores.get(id) || 0;
      if (score > 0) candidates.push({ id, index, score });
    }
    const selected = candidates.sort((a, b) => b.score - a.score || a.index - b.index).slice(0, size);
    for (const { id } of selected) {
      pending.splice(pending.indexOf(id), 1);
      ordered.push(id);
    }
  }
  return ordered;
}

const CONFUSABLE_RELATION_TYPES = new Set(['SYNONYM', 'CONTRAST', 'HOMOPHONE', 'PARONYM_CONTRAST']);

const RELATION_DISPLAY_RANK = Object.freeze({
  CONTRAST: 0,
  SYNONYM: 1,
  ANTONYM: 2,
  NEGATIVE_FORM: 3,
  INFLECTED_FORM: 4,
  DERIVED_FROM: 5,
  EXAMPLE_OF: 6,
  USED_IN: 7,
  RELATED_TO: 8,
});

function sourceRank(source) {
  const s = String(source || '').toUpperCase();
  if (s === 'USER') return 0;
  if (s === 'ADMIN') return 1;
  return 2;
}

function compareRelationPriority(a, b) {
  const sDiff = sourceRank(a.source) - sourceRank(b.source);
  if (sDiff !== 0) return sDiff;
  const rA = RELATION_DISPLAY_RANK[a.relationType] ?? 99;
  const rB = RELATION_DISPLAY_RANK[b.relationType] ?? 99;
  if (rA !== rB) return rA - rB;
  const incDiff = (a.isIncoming ? 1 : 0) - (b.isIncoming ? 1 : 0);
  if (incDiff !== 0) return incDiff;
  const confDiff = Number(b.confidence ?? 0) - Number(a.confidence ?? 0);
  if (confDiff !== 0) return confDiff;
  return (a.note ? 0 : 1) - (b.note ? 0 : 1);
}

export function deduplicateConceptRelations(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const byRelated = new Map();
  for (const entry of entries) {
    if (!entry) continue;
    const key = entry.relatedConceptId
      || (entry.isIncoming ? entry.sourceConceptId : entry.targetConceptId)
      || String(entry.relatedEs || '').trim().toLowerCase();
    const isConfusable = Boolean(entry.blocksPromotion || CONFUSABLE_RELATION_TYPES.has(entry.relationType));
    const existing = byRelated.get(key);
    if (!existing) {
      byRelated.set(key, isConfusable ? { ...entry, blocksPromotion: true } : entry);
      continue;
    }
    const winner = compareRelationPriority(entry, existing) < 0 ? entry : existing;
    const combinedBlocks = Boolean(existing.blocksPromotion || isConfusable);
    byRelated.set(key, combinedBlocks && !winner.blocksPromotion ? { ...winner, blocksPromotion: true } : winner);
  }
  return Array.from(byRelated.values());
}
