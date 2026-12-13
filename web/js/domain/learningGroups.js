import { LEARNING_GROUPS } from './learningGroupCatalog.js';
import { relationScore } from './relatedReview.js';

export function indexLearningGroups(concepts) {
  const activeById = new Map(concepts.filter((concept) => concept.active !== false)
    .map((concept) => [concept.id, concept]));
  const byConcept = new Map();

  for (const group of LEARNING_GROUPS) {
    const members = group.members
      .map((member) => ({ ...member, concept: activeById.get(member.conceptId) }))
      .filter((member) => member.concept);
    if (members.length < 2) continue;
    const availableGroup = { ...group, members };
    for (const { conceptId } of members) {
      if (!byConcept.has(conceptId)) byConcept.set(conceptId, []);
      byConcept.get(conceptId).push(availableGroup);
    }
  }

  return byConcept;
}

export function relatedScores(anchor, relations, groups) {
  const scores = new Map();
  const blocked = new Set();
  for (const relation of relations.get(anchor) || []) {
    const id = relation.relatedConceptId;
    const score = relationScore(relation.relationType, relation.confidence);
    if (score === 0 || relation.blocksPromotion) blocked.add(id);
    else scores.set(id, Math.max(scores.get(id) || 0, score));
  }
  for (const group of groups.get(anchor) || []) {
    for (const { conceptId } of group.members) {
      if (conceptId === anchor) continue;
      if (group.evaluation.confusionRisk >= 0.75) blocked.add(conceptId);
      else scores.set(conceptId, Math.max(scores.get(conceptId) || 0, group.evaluation.educationalValue));
    }
  }
  for (const id of blocked) scores.delete(id);
  return scores;
}
