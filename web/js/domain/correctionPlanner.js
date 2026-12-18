/**
 * Pure planner for copying user learning, difficulty, and focus progress
 * from combined split-source concepts to newly split target concepts on Web.
 * Never overwrites already-practiced targets; idempotent on repeated syncs.
 */

const DIRECTIONS = ['NORMAL', 'REVERSE'];

export function isPracticedLearningState(ls) {
  if (!ls) return false;
  return Boolean(
    ls.lastReviewedDay ||
    (ls.stage && ls.stage !== 'DAILY') ||
    Number(ls.sm2Repetitions || 0) > 0 ||
    Number(ls.fsrsReps || 0) > 0 ||
    Number(ls.fsrsLapses || 0) > 0
  );
}

export function isModifiedDifficultyState(ds, practicedDirections = new Set()) {
  if (!ds) return false;
  return (
    Number(ds.consecutiveCorrect || 0) > 0 ||
    Number(ds.consecutiveWrong || 0) > 0 ||
    practicedDirections.has(ds.direction)
  );
}

export function normalizeSpanishComparisonKey(text) {
  if (typeof text !== 'string' || !text.trim()) return '';
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[¡!¿?.,،:;()[\]{}"'«»/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function looseSpanishMatch(actualEs, expectedOptions) {
  const actualKey = normalizeSpanishComparisonKey(actualEs);
  if (!actualKey) return true;
  const valid = (expectedOptions || [])
    .map(normalizeSpanishComparisonKey)
    .filter(Boolean);
  if (valid.length === 0) return true;
  return valid.includes(actualKey);
}

function getSpanishTermText(concept) {
  if (!concept || !Array.isArray(concept.contents)) return '';
  const term = concept.contents.find(
    (ct) => ct && ct.languageCode === 'es' && (ct.contentType === 'term' || !ct.contentType)
  );
  return term?.text || '';
}

export function planCorrectionCopies({
  entries,
  globalConceptsById,
  learningRecords,
  difficultyRecords,
  focusRecords,
  nowMs = Date.now(),
  newId,
}) {
  const learningByKey = new Map();
  for (const ls of learningRecords || []) {
    if (ls?.conceptId && ls?.direction) {
      learningByKey.set(`${ls.conceptId}:${ls.direction}`, ls);
    }
  }

  const difficultyByKey = new Map();
  for (const ds of difficultyRecords || []) {
    if (ds?.conceptId && ds?.direction) {
      difficultyByKey.set(`${ds.conceptId}:${ds.direction}`, ds);
    }
  }

  const focusByConcept = new Map();
  for (const fc of focusRecords || []) {
    if (fc?.conceptId) {
      focusByConcept.set(fc.conceptId, fc);
    }
  }

  const learningWrites = [];
  const difficultyWrites = [];
  const focusWrites = [];
  const appliedTargetIds = new Set();
  let waitingForSync = 0;

  for (const entry of entries || []) {
    if (!entry?.sourceId || !Array.isArray(entry.targets)) continue;

    // Note: if source was deactivated (e.g. aca38c3c), globalConceptsById may no longer contain it after delta delete,
    // while user learning/difficulty/focus stores still hold the user's prior progress.
    const srcConcept = globalConceptsById.get(entry.sourceId) || null;
    if (srcConcept) {
      const srcEs = getSpanishTermText(srcConcept);
      const selfTargetEs = entry.targets.find((t) => t.id === entry.sourceId)?.es || '';
      if (!looseSpanishMatch(srcEs, [entry.expectedEs, selfTargetEs])) continue;
    }

    const practicedSrcDirs = new Set();
    const srcLearningByDir = new Map();
    const srcDifficultyByDir = new Map();
    for (const dir of DIRECTIONS) {
      const ls = learningByKey.get(`${entry.sourceId}:${dir}`);
      if (ls) {
        srcLearningByDir.set(dir, ls);
        if (isPracticedLearningState(ls)) practicedSrcDirs.add(dir);
      }
      const ds = difficultyByKey.get(`${entry.sourceId}:${dir}`);
      if (ds) srcDifficultyByDir.set(dir, ds);
    }
    const srcFocus = focusByConcept.get(entry.sourceId) || null;

    const hasCopyableDifficulty = [...srcDifficultyByDir.values()].some((ds) =>
      isModifiedDifficultyState(ds, practicedSrcDirs)
    );
    const hasCopyableFocus = Boolean(srcFocus && srcFocus.isFocused !== false);
    if (practicedSrcDirs.size === 0 && !hasCopyableDifficulty && !hasCopyableFocus) {
      continue;
    }

    for (const target of entry.targets) {
      if (!target?.id || target.id === entry.sourceId) continue;

      const targetConcept = globalConceptsById.get(target.id);
      if (!targetConcept) {
        waitingForSync++;
        continue;
      }
      if (targetConcept.active === false) continue;

      const targetEs = getSpanishTermText(targetConcept);
      if (!looseSpanishMatch(targetEs, [target.es])) continue;

      const practicedTargetDirs = new Set();
      for (const dir of DIRECTIONS) {
        const tLs = learningByKey.get(`${target.id}:${dir}`);
        if (isPracticedLearningState(tLs)) {
          practicedTargetDirs.add(dir);
        }
      }

      let touchedTarget = false;

      for (const dir of DIRECTIONS) {
        const srcLs = srcLearningByDir.get(dir);
        if (srcLs && isPracticedLearningState(srcLs)) {
          const existingLs = learningByKey.get(`${target.id}:${dir}`) || null;
          if (!existingLs || !isPracticedLearningState(existingLs)) {
            const clientUpdatedAt = Math.max(
              nowMs,
              Number(existingLs?.clientUpdatedAt || 0) + 1,
              Number(srcLs.clientUpdatedAt || 0) + 1
            );
            const nextLs = {
              ...srcLs,
              id: existingLs?.id || newId(),
              conceptId: target.id,
              direction: dir,
              version: Number(existingLs?.version || 1),
              clientCreatedAt: existingLs?.clientCreatedAt || srcLs.clientCreatedAt || nowMs,
              clientUpdatedAt,
            };
            delete nextLs.scopedKey;
            delete nextLs.userId;
            learningWrites.push({
              record: nextLs,
              baseVersion: existingLs?.version ?? null,
            });
            learningByKey.set(`${target.id}:${dir}`, nextLs);
            touchedTarget = true;
          }
        }

        const srcDs = srcDifficultyByDir.get(dir);
        if (srcDs && isModifiedDifficultyState(srcDs, practicedSrcDirs)) {
          const existingDs = difficultyByKey.get(`${target.id}:${dir}`) || null;
          if (!existingDs || !isModifiedDifficultyState(existingDs, practicedTargetDirs)) {
            const diffName = srcDs.currentDifficulty || srcDs.current || 'EASY';
            const clientUpdatedAt = Math.max(
              nowMs,
              Number(existingDs?.clientUpdatedAt || 0) + 1,
              Number(srcDs.clientUpdatedAt || 0) + 1
            );
            const nextDs = {
              ...srcDs,
              id: existingDs?.id || newId(),
              conceptId: target.id,
              direction: dir,
              currentDifficulty: diffName,
              hasReachedVeryHard: Boolean(existingDs?.hasReachedVeryHard) || Boolean(srcDs.hasReachedVeryHard) || diffName === 'VERY_HARD',
              version: Number(existingDs?.version || 1),
              clientUpdatedAt,
            };
            delete nextDs.scopedKey;
            delete nextDs.userId;
            difficultyWrites.push({
              record: nextDs,
              baseVersion: existingDs?.version ?? null,
            });
            difficultyByKey.set(`${target.id}:${dir}`, nextDs);
            touchedTarget = true;
          }
        }
      }

      if (hasCopyableFocus) {
        const existingFocus = focusByConcept.get(target.id) || null;
        if (!existingFocus) {
          const nextFocus = {
            id: target.id,
            conceptId: target.id,
            isFocused: true,
            priority: Math.max(1, Math.min(5, Number(srcFocus.priority || 1))),
            note: srcFocus.note || null,
            clientUpdatedAt: Math.max(nowMs, Number(srcFocus.clientUpdatedAt || 0) + 1),
            version: 1,
          };
          focusWrites.push({
            record: nextFocus,
            baseVersion: null,
          });
          focusByConcept.set(target.id, nextFocus);
          touchedTarget = true;
        }
      }

      if (touchedTarget) {
        appliedTargetIds.add(target.id);
      }
    }
  }

  return {
    learningWrites,
    difficultyWrites,
    focusWrites,
    appliedTargets: appliedTargetIds.size,
    waitingForSync,
  };
}
