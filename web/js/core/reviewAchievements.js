/**
 * Pure achievement evaluation, perfect-quiz counting, and tiered grouping helpers.
 */

import { now, uuidV4 } from '../domain/clock.js';
import { ACHIEVEMENT_CATALOG, AchievementTierEvaluator } from '../domain/algorithms.js';

export function computePerfectQuizCount(sessions, historyRows, extraSessionOverride = null) {
  const historyBySession = new Map();
  for (const h of historyRows || []) {
    if (!h?.sessionId || (h.mode && h.mode !== 'QUIZ')) continue;
    if (!historyBySession.has(h.sessionId)) historyBySession.set(h.sessionId, []);
    historyBySession.get(h.sessionId).push(h);
  }
  let count = 0;
  for (const s of sessions || []) {
    if (s.mode !== 'QUIZ' || s.status !== 'COMPLETED') continue;
    if (extraSessionOverride && s.id === extraSessionOverride.sessionId) {
      if (extraSessionOverride.total >= 5 && extraSessionOverride.correct === extraSessionOverride.total) {
        count++;
      }
      continue;
    }
    const sHist = historyBySession.get(s.id) || [];
    const minExpected = Math.max(5, Number(s.totalItems || 0));
    if (sHist.length >= minExpected && sHist.every((h) => Boolean(h.isCorrect))) {
      count++;
    }
  }
  return count;
}

/**
 * Re-evaluates achievements after a session completes or sync finishes and queues unlocked/updated achievements for sync.
 */
export async function evaluateAndQueueAchievements({ db, userId, stats, perfectQuizCount, existingAchievements }) {
  const map = new Map((existingAchievements || []).map((a) => [a.achievementId, a]));
  const newlyUnlocked = [];
  const ts = now();

  const metricsByCategory = {
    VOCABULARY: stats.practicedCount,
    STREAK: stats.streakDays,
    RETENTION: stats.learnedTotalCount ?? stats.learnedNormalCount,
    HARD_WORDS: stats.masteredHardCount,
    QUIZ: perfectQuizCount,
  };

  for (const ach of ACHIEVEMENT_CATALOG) {
    const metric = Number(metricsByCategory[ach.category] || 0);
    const prev = map.get(ach.id);
    const prevProg = prev ? Number(prev.progress || 0) : 0;
    const prevUnlocked = prev?.unlockedAt ?? null;
    const clampedMetric = Math.min(metric, ach.threshold);
    const nextProg = Math.min(ach.threshold, Math.max(prevProg, clampedMetric));
    const nextUnlocked = prevUnlocked ?? (nextProg >= ach.threshold ? ts : null);

    if (nextProg !== prevProg || nextUnlocked !== prevUnlocked) {
      const baseVersion = prev?.version ?? 0;
      const rec = {
        achievementId: ach.id,
        progress: nextProg,
        unlockedAt: nextUnlocked,
        version: baseVersion + 1,
      };
      await db.putUserRecord('achievements', userId, ach.id, rec);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'achievement',
        entityId: ach.id,
        operation: 'upsert',
        baseVersion,
        payload: rec,
      });
      if (!prevUnlocked && nextUnlocked) {
        newlyUnlocked.push(ach);
      }
    }
  }

  return newlyUnlocked;
}

export function getTieredAchievementGroups(records) {
  return AchievementTierEvaluator.getTieredGroups(records);
}
