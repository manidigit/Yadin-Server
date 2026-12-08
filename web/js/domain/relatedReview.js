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
