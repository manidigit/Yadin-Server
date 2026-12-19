import { classifySpanishStage } from './stageClassifier.js';

export const MAX_PILOT_STAGE = 20;
export { classifySpanishStage };

function extractPrimarySpanishText(concept) {
  if (!concept || typeof concept !== 'object') return '';
  if (typeof concept.spanishText === 'string' && concept.spanishText.trim()) {
    return concept.spanishText.trim();
  }
  const contents = Array.isArray(concept.contents) ? concept.contents : [];
  const esRows = contents
    .filter((c) => c && c.languageCode === 'es' && typeof c.text === 'string' && c.text.trim())
    .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0));
  if (esRows.length > 0) return esRows[0].text.trim();
  const firstText = contents.find((c) => c && typeof c.text === 'string' && c.text.trim())?.text;
  return firstText ? firstText.trim() : '';
}

function normalizeStageNumber(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_PILOT_STAGE) {
    return value;
  }
  return null;
}

/**
 * Resolves a concept's 1..20 priority stage directly from DB-backed `priorityStage`.
 * - Personal concepts (`scope === 'personal'`) return `null` (handled at `userStage` by selection engine).
 * - Global concepts missing `priorityStage` fall back to `classifySpanishStage`.
 */
export function pilotStage(concept, unlockedStage = Infinity, context = null) {
  if (!concept || typeof concept !== 'object') return null;
  if (concept.scope === 'personal') return null;

  const stored = normalizeStageNumber(concept.priorityStage);
  if (stored !== null) {
    return stored <= unlockedStage ? stored : null;
  }

  const spanishText = extractPrimarySpanishText(concept);
  if (!spanishText) return null;
  const categoryName = (context?.categoryMap && concept.categoryId
    ? context.categoryMap.get(concept.categoryId)
    : null) || concept.categoryName || 'بدون دسته';
  const stage = classifySpanishStage({
    spanishText,
    entryType: concept.entryType || 'WORD',
    defaultDifficulty: concept.defaultDifficulty || 'MEDIUM',
    categoryName,
    grammarRole: concept.grammarRole || null,
  });
  return stage && stage <= unlockedStage ? stage : null;
}
