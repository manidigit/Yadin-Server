/**
 * Pure helper utilities for Web backup restore guards and personal-word edit preservation.
 * Keeps `main.js` and `views.js` focused while making integrity rules unit-testable.
 */

function toSafeMillis(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsedNum = Number(value);
    if (Number.isFinite(parsedNum) && parsedNum > 0) return parsedNum;
    const parsedDate = Date.parse(value);
    if (Number.isFinite(parsedDate) && parsedDate > 0) return parsedDate;
  }
  return 0;
}

function toSafeIsoDay(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

function toSafeNumber(value, fallback, { min = -Infinity, max = Infinity } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Prevents older backup snapshots from blindly overwriting newer local study progress.
 * Returns true if `incoming` should replace `existing`, false if `existing` is strictly newer.
 */
export function shouldApplyBackupProgressRecord(existing, incoming) {
  if (!existing) return true;
  if (!incoming) return false;

  const existingRev = Number(existing.rev);
  const incomingRev = Number(incoming.rev);
  if (Number.isFinite(existingRev) && existingRev > 0 && Number.isFinite(incomingRev) && incomingRev > 0) {
    if (existingRev > incomingRev) return false;
    if (incomingRev > existingRev) return true;
  }

  const existingUpdatedAt = Math.max(
    toSafeMillis(existing.clientUpdatedAt),
    toSafeMillis(existing.updatedAt),
    toSafeMillis(existing.lastAttemptAt),
  );
  const incomingUpdatedAt = Math.max(
    toSafeMillis(incoming.clientUpdatedAt),
    toSafeMillis(incoming.updatedAt),
    toSafeMillis(incoming.lastAttemptAt),
  );
  if (existingUpdatedAt > 0 && incomingUpdatedAt > 0) {
    if (existingUpdatedAt > incomingUpdatedAt) return false;
    if (incomingUpdatedAt > existingUpdatedAt) return true;
  }

  const existingDay = toSafeIsoDay(existing.lastReviewedDay);
  const incomingDay = toSafeIsoDay(incoming.lastReviewedDay);
  if (existingDay && incomingDay && existingDay > incomingDay) {
    return false;
  }

  return true;
}

/**
 * Normalizes a `userCardStates` record from either Web v4 or Android v5 JSON backup format.
 */
export function normalizeUserCardStateBackupRecord(raw, generateId) {
  if (!raw || !raw.conceptId || !raw.direction) return null;
  const direction = String(raw.direction).toUpperCase() === 'REVERSE' ? 'REVERSE' : 'NORMAL';
  const targetLanguage = String(raw.targetLanguage || (direction === 'REVERSE' ? 'es' : 'fa')).trim()
    || (direction === 'REVERSE' ? 'es' : 'fa');
  const difficulty = String(raw.difficulty || raw.currentDifficulty || 'EASY').toUpperCase();
  const now = Date.now();
  const createdAt = toSafeMillis(raw.createdAt || raw.clientCreatedAt) || now;
  const updatedAt = toSafeMillis(raw.clientUpdatedAt || raw.updatedAt) || now;
  const id = String(raw.id || '').trim() || (typeof generateId === 'function' ? generateId() : `${raw.conceptId}:${direction}`);

  return {
    id,
    conceptId: String(raw.conceptId),
    direction,
    targetLanguage,
    stage: String(raw.stage || 'DAILY').toUpperCase(),
    nextReviewDay: raw.nextReviewDay || null,
    lastReviewedDay: raw.lastReviewedDay || null,
    sm2Repetitions: Math.trunc(toSafeNumber(raw.sm2Repetitions, 0, { min: 0 })),
    sm2EasinessFactor: toSafeNumber(raw.sm2EasinessFactor, 2.5, { min: 1.3 }),
    sm2IntervalDays: Math.trunc(toSafeNumber(raw.sm2IntervalDays, 0, { min: 0 })),
    fsrsStability: toSafeNumber(raw.fsrsStability, 0, { min: 0 }),
    fsrsDifficulty: toSafeNumber(raw.fsrsDifficulty, 5.0, { min: 1.0, max: 10.0 }),
    fsrsReps: Math.trunc(toSafeNumber(raw.fsrsReps, 0, { min: 0 })),
    fsrsLapses: Math.trunc(toSafeNumber(raw.fsrsLapses, 0, { min: 0 })),
    fsrsState: Math.trunc(toSafeNumber(raw.fsrsState, 0, { min: 0 })),
    difficulty,
    difficultyConsecutiveCorrect: Math.trunc(toSafeNumber(raw.difficultyConsecutiveCorrect, 0, { min: 0 })),
    difficultyConsecutiveWrong: Math.trunc(toSafeNumber(raw.difficultyConsecutiveWrong, 0, { min: 0 })),
    hasReachedVeryHard: Boolean(raw.hasReachedVeryHard) || difficulty === 'VERY_HARD',
    totalReviews: Math.trunc(toSafeNumber(raw.totalReviews, 0, { min: 0 })),
    totalCorrect: Math.trunc(toSafeNumber(raw.totalCorrect, 0, { min: 0 })),
    lapses: Math.trunc(toSafeNumber(raw.lapses, 0, { min: 0 })),
    lastAttemptAt: toSafeMillis(raw.lastAttemptAt),
    lastDeviceId: typeof raw.lastDeviceId === 'string' ? raw.lastDeviceId : '',
    rev: Math.trunc(toSafeNumber(raw.rev, 1, { min: 1 })),
    clientUpdatedAt: updatedAt,
    createdAt,
    updatedAt,
    deletedAt: null,
  };
}

/**
 * Preserves any non-`es`/`fa` content rows from `existingContents` when editing a personal word.
 */
export function mergePersonalWordContents(existingContents, nextContents) {
  const incoming = Array.isArray(nextContents) ? [...nextContents] : [];
  const existing = Array.isArray(existingContents) ? existingContents : [];
  if (existing.length === 0) return incoming;

  const incomingNonCoreKeys = new Set(
    incoming
      .filter((c) => c && !['es', 'fa'].includes(String(c.languageCode || '').toLowerCase()))
      .map((c) => `${String(c.languageCode || '').toLowerCase()}|${String(c.contentType || '')}|${String(c.text || '')}|${c.translationIndex ?? 0}`),
  );

  for (const row of existing) {
    if (!row) continue;
    const lang = String(row.languageCode || '').toLowerCase();
    if (lang === 'es' || lang === 'fa') continue;
    const key = `${lang}|${String(row.contentType || '')}|${String(row.text || '')}|${row.translationIndex ?? 0}`;
    if (!incomingNonCoreKeys.has(key)) {
      incoming.push(row);
      incomingNonCoreKeys.add(key);
    }
  }

  return incoming;
}

/**
 * Preserves extra secondary categories when editing a personal word via the single-select category dropdown.
 */
export function mergePersonalWordCategoryIds(editingConcept, selectedPrimaryCatId) {
  const nextPrimary = selectedPrimaryCatId ? String(selectedPrimaryCatId) : null;
  if (!editingConcept) {
    return nextPrimary ? [nextPrimary] : [];
  }

  const prevIds = Array.isArray(editingConcept.categoryIds)
    ? editingConcept.categoryIds.filter(Boolean).map(String)
    : (editingConcept.categoryId ? [String(editingConcept.categoryId)] : []);
  const prevPrimary = editingConcept.categoryId ? String(editingConcept.categoryId) : (prevIds[0] || null);
  const extras = prevIds.filter((id) => id !== prevPrimary);

  const merged = [];
  if (nextPrimary) merged.push(nextPrimary);
  for (const id of extras) {
    if (!merged.includes(id)) merged.push(id);
  }
  return merged;
}
