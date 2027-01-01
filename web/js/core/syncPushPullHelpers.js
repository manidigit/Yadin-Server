/**
 * Push outbox reconciler, post-apply local version updater, and pull change applier
 * extracted from YadinSyncManager for modular single-responsibility layout.
 */

import { addDays, todayDayString } from '../domain/clock.js';

export const ENTITY_PUSH_PRIORITY = {
  personal_category: 0,
  personal_concept: 1,
  user_setting: 2,
  review_session: 3,
  review_session_item: 4,
  review_history: 5,
  learning_state: 6,
  difficulty_state: 7,
  user_card_state: 8,
  achievement: 9,
  focus_concept: 10,
  personal_relation: 11,
};

export async function appendBoundedMetaList(db, metaKey, newItems, maxItems = 50) {
  try {
    const existing = (await db.getMeta(metaKey, [])) || [];
    const merged = [...(Array.isArray(existing) ? existing : []), ...newItems].slice(-maxItems);
    await db.setMeta(metaKey, merged);
  } catch {
    // Never block sync flow on diagnostic meta archive
  }
}

export async function updateLocalVersionAfterApply(db, userId, result, sourceOp = null) {
  const newVersion = Number(result.version || result.serverVersion || result.newVersion || 0);
  if (!newVersion) return;
  const entityType = result.entityType || sourceOp?.entityType;
  const entityId = result.entityId || sourceOp?.entityId;
  const payload = sourceOp?.payload || {};

  switch (entityType) {
    case 'learning_state': {
      let match = null;
      if (payload.conceptId && payload.direction) {
        match = await db.getUserRecord('learningStates', userId, `${payload.conceptId}:${payload.direction}`);
      }
      if (!match && entityId) {
        const all = await db.getUserRecords('learningStates', userId);
        match = all.find((x) => x.id === entityId || x.id === sourceOp?.entityId);
      }
      if (match) {
        await db.putUserRecord('learningStates', userId, `${match.conceptId}:${match.direction}`, {
          ...match,
          id: entityId || match.id,
          version: newVersion,
        });
      }
      break;
    }

    case 'difficulty_state': {
      let match = null;
      if (payload.conceptId && payload.direction) {
        match = await db.getUserRecord('difficultyStates', userId, `${payload.conceptId}:${payload.direction}`);
      }
      if (!match && entityId) {
        const all = await db.getUserRecords('difficultyStates', userId);
        match = all.find((x) => x.id === entityId || x.id === sourceOp?.entityId);
      }
      if (match) {
        await db.putUserRecord('difficultyStates', userId, `${match.conceptId}:${match.direction}`, {
          ...match,
          id: entityId || match.id,
          version: newVersion,
        });
      }
      break;
    }

    case 'user_card_state': {
      let match = null;
      if (payload.conceptId && payload.direction) {
        match = await db.getUserRecord('userCardStates', userId, `${payload.conceptId}:${payload.direction}`);
      }
      if (!match && entityId) {
        const all = await db.getUserRecords('userCardStates', userId);
        match = all.find((x) => x.id === entityId || x.id === sourceOp?.entityId);
      }
      if (match) {
        await db.putUserRecord('userCardStates', userId, `${match.conceptId}:${match.direction}`, {
          ...match,
          id: entityId || match.id,
          rev: newVersion,
          version: newVersion,
        });
      }
      break;
    }

    case 'review_session': {
      if (!entityId) break;
      const existing = await db.getUserRecord('reviewSessions', userId, entityId);
      if (existing) {
        await db.putUserRecord('reviewSessions', userId, entityId, {
          ...existing,
          version: newVersion,
        });
      }
      break;
    }

    case 'review_session_item': {
      const candidateKeys = [
        entityId,
        sourceOp?.entityId,
        (payload.sessionId && payload.position !== undefined) ? `${payload.sessionId}:${payload.position}` : null,
      ].filter(Boolean);
      let foundKey = null;
      let existing = null;
      for (const k of candidateKeys) {
        existing = await db.getUserRecord('reviewSessionItems', userId, k);
        if (existing) {
          foundKey = k;
          break;
        }
      }
      if (existing && foundKey) {
        await db.putUserRecord('reviewSessionItems', userId, foundKey, {
          ...existing,
          id: entityId || existing.id,
          version: newVersion,
        });
      }
      break;
    }

    case 'achievement': {
      const achId = payload.achievementId || entityId;
      if (!achId) break;
      const existing = await db.getUserRecord('achievements', userId, achId);
      if (existing) {
        await db.putUserRecord('achievements', userId, achId, {
          ...existing,
          version: newVersion,
        });
      }
      break;
    }

    case 'user_setting': {
      const key = payload.key || entityId;
      if (!key) break;
      const existing = await db.getUserRecord('settings', userId, key);
      if (existing) {
        await db.putUserRecord('settings', userId, key, {
          ...existing,
          version: newVersion,
        });
      }
      break;
    }

    case 'personal_category': {
      if (!entityId || sourceOp?.operation === 'delete') break;
      const existing = await db.getUserRecord('personalCategories', userId, entityId);
      if (existing) {
        await db.putUserRecord('personalCategories', userId, entityId, {
          ...existing,
          version: newVersion,
        });
      }
      break;
    }

    case 'personal_concept': {
      if (!entityId) break;
      const existing = await db.getUserRecord('personalConcepts', userId, entityId);
      if (existing) {
        await db.putUserRecord('personalConcepts', userId, entityId, {
          ...existing,
          active: sourceOp?.operation === 'delete' ? false : (existing.active !== false),
          version: newVersion,
        });
      }
      break;
    }

    case 'focus_concept': {
      if (sourceOp?.operation === 'delete') break;
      const cid = payload.conceptId || entityId;
      if (!cid) break;
      const existing = await db.getUserRecord('focusConcepts', userId, cid);
      if (existing) {
        await db.putUserRecord('focusConcepts', userId, cid, {
          ...existing,
          id: entityId || existing.id || cid,
          version: newVersion,
        });
      }
      break;
    }

    case 'personal_relation': {
      if (!entityId || sourceOp?.operation === 'delete') break;
      const existing = await db.getUserRecord('personalRelations', userId, entityId);
      if (existing) {
        await db.putUserRecord('personalRelations', userId, entityId, {
          ...existing,
          id: entityId,
          version: newVersion,
        });
      }
      break;
    }

    default:
      break;
  }
}

export async function applyPulledChange(db, userId, ch) {
  const p = ch.payload || {};
  const op = ch.operation;

  switch (ch.entityType) {
    case 'learning_state':
      if (op === 'delete') {
        if (p.conceptId && p.direction) {
          await db.deleteUserRecord('learningStates', userId, `${p.conceptId}:${p.direction}`);
        }
      } else if (p.conceptId && p.direction) {
        const key = `${p.conceptId}:${p.direction}`;
        const existing = await db.getUserRecord('learningStates', userId, key);
        const stage = p.stage || 'DAILY';
        const sm2Reps = Number(p.sm2Repetitions || 0);
        const sm2Interval = Number(p.sm2IntervalDays || 0);
        const fsrsReps = Number(p.fsrsReps || 0);
        const lastReviewedDay = p.lastReviewedDay || null;
        const incomingPracticed = Boolean(
          lastReviewedDay ||
          stage !== 'DAILY' ||
          sm2Reps > 0 ||
          fsrsReps > 0
        );
        let safeNextDay = p.nextReviewDay || null;
        if (!safeNextDay && stage !== 'LEARNED' && incomingPracticed) {
          safeNextDay = existing?.nextReviewDay || addDays(lastReviewedDay || todayDayString(), Math.max(1, sm2Interval));
        } else if (!safeNextDay && stage !== 'LEARNED') {
          safeNextDay = todayDayString();
        }

        const existingPracticed = Boolean(
          existing && (
            existing.lastReviewedDay ||
            (existing.stage && existing.stage !== 'DAILY') ||
            Number(existing.sm2Repetitions || 0) > 0 ||
            Number(existing.fsrsReps || 0) > 0
          )
        );
        const incomingUpdatedAt = Number(p.clientUpdatedAt || 0);
        const existingUpdatedAt = Number(existing?.clientUpdatedAt || 0);
        if (existing && existingPracticed) {
          if (!incomingPracticed) break;
          if (incomingUpdatedAt <= 0 && existingUpdatedAt > 0) break;
          if (existingUpdatedAt > incomingUpdatedAt) break;
          if (
            existingUpdatedAt === incomingUpdatedAt &&
            existing.nextReviewDay &&
            (!safeNextDay || safeNextDay < existing.nextReviewDay)
          ) {
            break;
          }
        }
        await db.putUserRecord('learningStates', userId, key, {
          ...p,
          id: p.id || ch.entityId,
          nextReviewDay: safeNextDay,
          version: ch.version || p.version || 1,
        });
      }
      break;

    case 'difficulty_state':
      if (op === 'delete') {
        if (p.conceptId && p.direction) {
          await db.deleteUserRecord('difficultyStates', userId, `${p.conceptId}:${p.direction}`);
        }
      } else if (p.conceptId && p.direction) {
        const key = `${p.conceptId}:${p.direction}`;
        const existing = await db.getUserRecord('difficultyStates', userId, key);
        const incomingUpdatedAt = Number(p.clientUpdatedAt || 0);
        const existingUpdatedAt = Number(existing?.clientUpdatedAt || 0);
        if (existing && existingUpdatedAt > 0 && (incomingUpdatedAt <= 0 || existingUpdatedAt > incomingUpdatedAt)) {
          break;
        }
        const diff = p.currentDifficulty || p.current || 'EASY';
        const reachedVh = Boolean(existing?.hasReachedVeryHard) || Boolean(p.hasReachedVeryHard) || diff === 'VERY_HARD';
        await db.putUserRecord('difficultyStates', userId, key, {
          ...p,
          id: p.id || ch.entityId,
          currentDifficulty: diff,
          hasReachedVeryHard: reachedVh,
          version: ch.version || p.version || 1,
        });
      }
      break;

    case 'user_card_state':
      if (op === 'delete') {
        if (p.conceptId && p.direction) {
          await db.deleteUserRecord('userCardStates', userId, `${p.conceptId}:${p.direction}`);
        }
      } else if (p.conceptId && p.direction) {
        const key = `${p.conceptId}:${p.direction}`;
        const existing = await db.getUserRecord('userCardStates', userId, key);
        const incomingAt = Number(p.lastAttemptAt || p.clientUpdatedAt || 0);
        const existingAt = Number(existing?.lastAttemptAt || existing?.clientUpdatedAt || 0);
        const incomingDev = String(p.lastDeviceId ?? '');
        const existingDev = String(existing?.lastDeviceId ?? '');
        const incomingWins = !existing
          || existingAt === 0
          || incomingAt > existingAt
          || (incomingAt === existingAt && incomingDev >= existingDev);
        const diff = p.difficulty || existing?.difficulty || 'EASY';
        const reachedVh = Boolean(existing?.hasReachedVeryHard) || Boolean(p.hasReachedVeryHard) || diff === 'VERY_HARD';
        const base = incomingWins ? { ...existing, ...p } : { ...p, ...existing };
        await db.putUserRecord('userCardStates', userId, key, {
          ...base,
          id: existing?.id || p.id || ch.entityId,
          conceptId: p.conceptId,
          direction: p.direction,
          targetLanguage: p.targetLanguage || (p.direction === 'REVERSE' ? 'es' : 'fa'),
          difficulty: incomingWins ? diff : (existing?.difficulty || diff),
          hasReachedVeryHard: reachedVh,
          totalReviews: Math.max(Number(existing?.totalReviews || 0), Number(p.totalReviews || 0)),
          totalCorrect: Math.max(Number(existing?.totalCorrect || 0), Number(p.totalCorrect || 0)),
          lapses: Math.max(Number(existing?.lapses || 0), Number(p.lapses || 0)),
          rev: Math.max(Number(existing?.rev || 0), Number(ch.version || p.rev || 1)),
          version: ch.version || p.rev || 1,
        });
        if (incomingWins) {
          const existingLs = await db.getUserRecord('learningStates', userId, key);
          const stage = p.stage || 'DAILY';
          const sm2Reps = Number(p.sm2Repetitions || 0);
          const sm2Interval = Number(p.sm2IntervalDays || 0);
          const fsrsReps = Number(p.fsrsReps || 0);
          const fsrsLapses = Number(p.fsrsLapses || 0);
          const lastReviewedDay = p.lastReviewedDay || null;
          const incomingPracticed = Boolean(
            lastReviewedDay ||
            stage !== 'DAILY' ||
            sm2Reps > 0 ||
            fsrsReps > 0 ||
            fsrsLapses > 0
          );
          if (incomingPracticed) {
            let safeNextDay = p.nextReviewDay || null;
            if (!safeNextDay && stage !== 'LEARNED') {
              safeNextDay = existingLs?.nextReviewDay || addDays(lastReviewedDay || todayDayString(), Math.max(1, sm2Interval));
            }
            const existingPracticed = Boolean(
              existingLs && (
                existingLs.lastReviewedDay ||
                (existingLs.stage && existingLs.stage !== 'DAILY') ||
                Number(existingLs.sm2Repetitions || 0) > 0 ||
                Number(existingLs.fsrsReps || 0) > 0 ||
                Number(existingLs.fsrsLapses || 0) > 0
              )
            );
            const existingLsAt = Number(existingLs?.clientUpdatedAt || 0);
            const canMirror = !existingLs
              || !existingPracticed
              || (incomingAt > 0 && (
                existingLsAt < incomingAt
                || (existingLsAt === incomingAt && (!existingLs.nextReviewDay || (safeNextDay && safeNextDay >= existingLs.nextReviewDay)))
              ));
            if (canMirror) {
              await db.putUserRecord('learningStates', userId, key, {
                ...(existingLs || {}),
                id: existingLs?.id || p.id || ch.entityId,
                conceptId: p.conceptId,
                direction: p.direction,
                stage,
                nextReviewDay: safeNextDay,
                lastReviewedDay,
                sm2Repetitions: sm2Reps,
                sm2EasinessFactor: Number(p.sm2EasinessFactor ?? existingLs?.sm2EasinessFactor ?? 2.5),
                sm2IntervalDays: sm2Interval,
                fsrsStability: Number(p.fsrsStability ?? existingLs?.fsrsStability ?? 0),
                fsrsDifficulty: Number(p.fsrsDifficulty ?? existingLs?.fsrsDifficulty ?? 5),
                fsrsReps,
                fsrsLapses,
                fsrsState: Number(p.fsrsState ?? existingLs?.fsrsState ?? 0),
                clientUpdatedAt: incomingAt > 0 ? incomingAt : Number(existingLs?.clientUpdatedAt || 0),
                version: existingLs?.version || ch.version || p.rev || 1,
              });
            }
          }
        }
      }
      break;

    case 'review_session':
      if (op === 'delete') {
        if (typeof db.deleteReviewSessionItemsForSession === 'function') {
          await db.deleteReviewSessionItemsForSession(userId, ch.entityId);
        }
        await db.deleteUserRecord('reviewSessions', userId, ch.entityId);
      } else if (p.id || ch.entityId) {
        const sid = p.id || ch.entityId;
        await db.putUserRecord('reviewSessions', userId, sid, {
          ...p,
          id: sid,
          version: ch.version || p.version || 1,
        });
        if (p.status && p.status !== 'ACTIVE' && typeof db.deleteReviewSessionItemsForSession === 'function') {
          await db.deleteReviewSessionItemsForSession(userId, sid);
        }
      }
      break;

    case 'review_session_item':
      if (op === 'delete') {
        await db.deleteUserRecord('reviewSessionItems', userId, ch.entityId);
      } else if (p.id || ch.entityId) {
        const itemId = p.id || ch.entityId;
        const parentSession = p.sessionId
          ? await db.getUserRecord('reviewSessions', userId, p.sessionId)
          : null;
        if (parentSession && parentSession.status && parentSession.status !== 'ACTIVE') {
          await db.deleteUserRecord('reviewSessionItems', userId, itemId);
          break;
        }
        await db.putUserRecord('reviewSessionItems', userId, itemId, {
          ...p,
          id: itemId,
          version: ch.version || p.version || 1,
        });
      }
      break;

    case 'review_history':
      if (p.reviewAttemptId || p.id || ch.entityId) {
        const key = p.reviewAttemptId || p.id || ch.entityId;
        await db.putUserRecord('reviewHistory', userId, key, {
          ...p,
          id: p.id || ch.entityId || key,
          reviewAttemptId: key,
        });
      }
      break;

    case 'achievement':
      if (p.achievementId || ch.entityId) {
        const aid = p.achievementId || ch.entityId;
        await db.putUserRecord('achievements', userId, aid, {
          achievementId: aid,
          progress: Number(p.progress || 0),
          unlockedAt: p.unlockedAt ?? null,
          version: ch.version || p.version || 1,
        });
      }
      break;

    case 'user_setting':
      if (op === 'delete') {
        await db.deleteUserRecord('settings', userId, ch.entityId);
      } else if (p.key) {
        await db.putUserRecord('settings', userId, p.key, {
          key: p.key,
          value: p.value,
          version: ch.version || 1,
        });
      }
      break;

    case 'personal_category':
      if (op === 'delete' || p.deleted) {
        await db.deleteUserRecord('personalCategories', userId, ch.entityId);
      } else if (p.id || ch.entityId) {
        const cid = p.id || ch.entityId;
        await db.putUserRecord('personalCategories', userId, cid, {
          ...p,
          id: cid,
          isDefault: false,
          scope: 'personal',
          version: ch.version || p.version || 1,
        });
      }
      break;

    case 'personal_concept':
      if (p.id && Array.isArray(p.contents)) {
        await db.putUserRecord('personalConcepts', userId, p.id, {
          ...p,
          active: p.active !== false && !p.deleted,
          scope: 'personal',
          version: ch.version || p.version || 1,
        });
      } else if (op === 'delete' || p.deleted) {
        const cid = p.id || ch.entityId;
        const existing = cid ? await db.getUserRecord('personalConcepts', userId, cid) : null;
        if (existing) {
          await db.putUserRecord('personalConcepts', userId, cid, {
            ...existing,
            active: false,
            version: ch.version || p.version || existing.version || 1,
          });
        } else if (cid) {
          await db.deleteUserRecord('personalConcepts', userId, cid);
        }
      } else if (p.id) {
        await db.putUserRecord('personalConcepts', userId, p.id, {
          ...p,
          active: p.active !== false,
          scope: 'personal',
          version: ch.version || p.version || 1,
        });
      }
      break;

    case 'focus_concept': {
      const cid = p.conceptId || ch.entityId;
      if (op === 'delete' || p.deleted || p.isFocused === false) {
        if (cid) {
          await db.deleteUserRecord('focusConcepts', userId, cid);
        }
      } else if (cid) {
        await db.putUserRecord('focusConcepts', userId, cid, {
          id: p.id || cid,
          conceptId: cid,
          isFocused: true,
          priority: Math.max(1, Math.min(5, Number(p.priority || 1))),
          note: p.note || null,
          clientUpdatedAt: Number(p.clientUpdatedAt || Date.now()),
          version: ch.version || p.version || 1,
        });
      }
      break;
    }

    case 'personal_relation': {
      const rid = p.id || ch.entityId;
      if (op === 'delete' || p.deleted) {
        if (rid) {
          await db.deleteUserRecord('personalRelations', userId, rid);
        }
      } else if (rid && p.sourceConceptId && p.targetConceptId) {
        await db.putUserRecord('personalRelations', userId, rid, {
          id: rid,
          sourceConceptId: p.sourceConceptId,
          targetConceptId: p.targetConceptId,
          relationType: p.relationType || 'RELATED_TO',
          isBidirectional: Boolean(p.isBidirectional),
          confidence: Number(p.confidence ?? 1.0),
          source: p.source || 'USER',
          note: p.note || null,
          clientUpdatedAt: Number(p.clientUpdatedAt || Date.now()),
          version: ch.version || p.version || 1,
        });
      }
      break;
    }

    default:
      break;
  }
}

export async function pushPendingOperationsFlow(api, db, userId, {
  updateVersionAfterApply,
  applyChange,
  appendMetaList,
}) {
  const rawQueued = await db.getPendingSyncOps(userId);
  if (rawQueued.length === 0) return { pushed: 0, conflicts: 0, quarantined: 0 };

  const localSessions = await db.getUserRecords('reviewSessions', userId);
  const finishedSessionIds = new Set(
    localSessions.filter((s) => s?.id && s.status && s.status !== 'ACTIVE').map((s) => s.id)
  );
  for (const op of rawQueued) {
    if (op.entityType === 'review_session' && op.payload?.status && op.payload.status !== 'ACTIVE') {
      finishedSessionIds.add(op.payload.id || op.entityId);
    }
  }
  const staleItemOpIds = [];
  const activeQueued = rawQueued.filter((op) => {
    if (op.entityType === 'review_session_item') {
      const sid = op.payload?.sessionId || null;
      if (!sid || finishedSessionIds.has(sid)) {
        if (op.operationId) staleItemOpIds.push(op.operationId);
        return false;
      }
    }
    return true;
  });
  if (staleItemOpIds.length > 0) {
    await db.removePendingSyncOps(userId, staleItemOpIds);
  }
  if (activeQueued.length === 0) return { pushed: 0, conflicts: 0, quarantined: 0 };

  const queued = [...activeQueued].sort((a, b) => {
    const pa = ENTITY_PUSH_PRIORITY[a.entityType] ?? 99;
    const pb = ENTITY_PUSH_PRIORITY[b.entityType] ?? 99;
    if (pa !== pb) return pa - pb;
    return (a.queuedAt || 0) - (b.queuedAt || 0);
  });

  const personalCats = await db.getUserRecords('personalCategories', userId);
  const catNameMap = {};
  for (const c of personalCats) {
    if (c.id && c.name) catNameMap[c.id] = c.name;
  }

  let pushed = 0;
  let conflicts = 0;
  let quarantined = 0;
  const batchSize = 150;

  const cursorKey = `sync_cursor:${userId}`;
  let trackableCursor = Number(await db.getMeta(cursorKey, 0));
  let canAdvanceCursorWithoutEchoPull = true;

  for (let i = 0; i < queued.length; i += batchSize) {
    const chunk = queued.slice(i, i + batchSize);
    const payloadOps = chunk.map((op) => {
      let payload = op.payload || {};
      if (op.entityType === 'personal_concept' && Object.keys(catNameMap).length > 0) {
        const catId = payload.categoryId;
        payload = {
          ...payload,
          ...(catId && catNameMap[catId] && !payload.categoryName ? { categoryName: catNameMap[catId] } : {}),
          categoryNames: catNameMap,
        };
      }
      return {
        operationId: op.operationId,
        entityType: op.entityType,
        entityId: op.entityId,
        operation: op.operation,
        baseVersion: op.baseVersion ?? null,
        payload,
      };
    });

    const res = await api.syncPush(payloadOps);
    const results = res?.results || [];
    const doneIds = [];
    const newConflictsLog = [];
    const newQuarantinedLog = [];

    for (const r of results) {
      const sourceOp = (typeof r.index === 'number' && chunk[r.index])
        ? chunk[r.index]
        : chunk.find((x) => x.operationId === r.operationId);
      const opId = r.operationId || sourceOp?.operationId;

      if (r.status === 'applied' || r.status === 'duplicate') {
        if (opId) doneIds.push(opId);
        pushed++;
        await updateVersionAfterApply(userId, r, sourceOp);
      } else if (r.status === 'conflict') {
        canAdvanceCursorWithoutEchoPull = false;
        if (opId) doneIds.push(opId);
        conflicts++;
        newConflictsLog.push({
          operationId: opId,
          entityType: r.entityType || sourceOp?.entityType,
          entityId: r.entityId || sourceOp?.entityId,
          baseVersion: sourceOp?.baseVersion ?? null,
          serverVersion: r.version ?? r.serverVersion ?? null,
          localPayload: sourceOp?.payload || null,
          resolvedAt: new Date().toISOString(),
        });
        if (r.serverRecord) {
          await applyChange(userId, {
            entityType: r.entityType || sourceOp?.entityType,
            entityId: r.entityId || sourceOp?.entityId,
            operation: 'upsert',
            version: r.version || r.serverVersion || 1,
            payload: r.serverRecord,
          });
        }
      } else if (r.status === 'rejected') {
        if (opId) doneIds.push(opId);
        quarantined++;
        newQuarantinedLog.push({
          operationId: opId,
          entityType: r.entityType || sourceOp?.entityType,
          entityId: r.entityId || sourceOp?.entityId,
          operation: sourceOp?.operation || 'upsert',
          code: r.code || r.errorCode || 'REJECTED',
          message: r.message || 'Operation rejected by server',
          payload: sourceOp?.payload || null,
          quarantinedAt: new Date().toISOString(),
        });
      }
    }

    if (newConflictsLog.length > 0) {
      await appendMetaList(`sync_conflicts:${userId}`, newConflictsLog, 50);
    }
    if (newQuarantinedLog.length > 0) {
      await appendMetaList(`sync_quarantined_ops:${userId}`, newQuarantinedLog, 50);
    }

    await db.removePendingSyncOps(userId, doneIds);

    const latestCursorVal = res?.latestCursor ?? res?.serverCursor;
    if (canAdvanceCursorWithoutEchoPull && res?.prePushCursor !== undefined && latestCursorVal !== undefined) {
      const preCur = Number(res.prePushCursor);
      const latestCur = Number(latestCursorVal);
      if (preCur === trackableCursor && latestCur >= trackableCursor) {
        trackableCursor = latestCur;
        await db.setMeta(cursorKey, trackableCursor);
      } else {
        canAdvanceCursorWithoutEchoPull = false;
      }
    } else {
      canAdvanceCursorWithoutEchoPull = false;
    }
  }

  return { pushed, conflicts, quarantined };
}
