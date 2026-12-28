/**
 * Synchronization coordinator between IndexedDB local store and Yadin /api/v1.
 * Handles global catalog snapshot/delta sync, personal catalog sync,
 * settings sync, and idempotent multi-device learning sync (push + pull).
 */

import { uuidV4 } from '../domain/clock.js';
import { CORRECTION_018_BUNDLE } from '../domain/correction018Data.js';
import { planCorrectionCopies } from '../domain/correctionPlanner.js';
import { fetchWithReadRetry, isTransientReadError } from './syncRetry.js';
import {
  syncGlobalPersianMetadataFlow,
  syncGlobalRelationsFlow,
  syncGlobalVocabularyFlow,
} from './syncGlobalHelpers.js';
import {
  appendBoundedMetaList,
  applyPulledChange,
  pushPendingOperationsFlow,
  updateLocalVersionAfterApply,
} from './syncPushPullHelpers.js';

export { isTransientReadError, fetchWithReadRetry };

export class YadinSyncManager {
  constructor(api, db, retryOptions = {}) {
    this.api = api;
    this.db = db;
    this._syncing = false;
    this._retryOptions = retryOptions;
  }

  _readWithRetry(fn, context = null) {
    return fetchWithReadRetry(fn, {
      ...this._retryOptions,
      onRetry: context && typeof this._retryOptions.onRetry === 'function'
        ? (info) => this._retryOptions.onRetry({ ...info, context })
        : this._retryOptions.onRetry,
    });
  }

  async _syncGlobalRelations(serverRev, onProgress = null) {
    return syncGlobalRelationsFlow(
      this.api,
      this.db,
      (fn, ctx) => this._readWithRetry(fn, ctx),
      serverRev,
      onProgress
    );
  }

  async syncGlobalVocabulary(onProgress = null, cache = null) {
    return syncGlobalVocabularyFlow({
      api: this.api,
      db: this.db,
      readWithRetry: (fn, ctx) => this._readWithRetry(fn, ctx),
      syncRelations: (rev, progressCb) => this._syncGlobalRelations(rev, progressCb),
      syncPersianMetadata: (rev) => this._syncGlobalPersianMetadata(rev),
      onProgress,
      cache,
    });
  }

  async _syncGlobalPersianMetadata(serverRev) {
    return syncGlobalPersianMetadataFlow(
      this.api,
      this.db,
      (fn, ctx) => this._readWithRetry(fn, ctx),
      serverRev
    );
  }

  async syncPersonalVocabulary(userId) {
    const pendingOps = await this.db.getPendingSyncOps(userId);
    const pendingCatUpserts = new Set(
      pendingOps
        .filter((op) => op.entityType === 'personal_category' && op.operation !== 'delete')
        .map((op) => op.entityId)
    );
    const pendingCatDeletes = new Set(
      pendingOps
        .filter((op) => op.entityType === 'personal_category' && op.operation === 'delete')
        .map((op) => op.entityId)
    );

    const catRes = await this.api.listMyCategories();
    const personalCats = (catRes?.items || [])
      .filter((c) => c.scope === 'personal' && !pendingCatDeletes.has(c.id) && !pendingCatUpserts.has(c.id));
    const existingCats = await this.db.getUserRecords('personalCategories', userId);
    const remoteCatIds = new Set((catRes?.items || []).filter((c) => c.scope === 'personal').map((c) => c.id));

    if (personalCats.length > 0) {
      await this.db.putUserRecordsBatch('personalCategories', userId, personalCats, (c) => c.id);
    }
    for (const oldCat of existingCats) {
      if (!remoteCatIds.has(oldCat.id) && !pendingCatUpserts.has(oldCat.id)) {
        await this.db.deleteUserRecord('personalCategories', userId, oldCat.id);
      }
    }

    let cursor = 0;
    let hasMore = true;
    const allPersonal = [];
    while (hasMore) {
      const page = await this.api.listPersonalVocabulary({ cursor, limit: 200, includeDeleted: true });
      const items = page?.items || [];
      for (const it of items) {
        allPersonal.push({
          ...it,
          active: it.active !== false,
          scope: 'personal',
        });
      }
      hasMore = Boolean(page?.hasMore && page?.nextCursor);
      cursor = page?.nextCursor ? Number(page.nextCursor) : cursor;
    }

    const pendingPersonalUpserts = new Set(
      pendingOps
        .filter((op) => op.entityType === 'personal_concept' && op.operation !== 'delete')
        .map((op) => op.entityId)
    );
    const pendingPersonalDeletes = new Set(
      pendingOps
        .filter((op) => op.entityType === 'personal_concept' && op.operation === 'delete')
        .map((op) => op.entityId)
    );

    const existingPersonal = await this.db.getUserRecords('personalConcepts', userId);
    const remotePersonalIds = new Set(allPersonal.map((c) => c.id));
    const filteredRemotePersonal = allPersonal.filter((c) => !pendingPersonalDeletes.has(c.id) && !pendingPersonalUpserts.has(c.id));

    if (filteredRemotePersonal.length > 0) {
      await this.db.putUserRecordsBatch('personalConcepts', userId, filteredRemotePersonal, (c) => c.id);
    }
    for (const localConcept of existingPersonal) {
      if (!remotePersonalIds.has(localConcept.id) && !pendingPersonalUpserts.has(localConcept.id)) {
        await this.db.deleteUserRecord('personalConcepts', userId, localConcept.id);
      }
    }

    return allPersonal.length;
  }

  async syncSettingsFromServer(userId) {
    const res = await this.api.getSettings();
    const settingsMap = res?.settings || {};
    const pendingOps = await this.db.getPendingSyncOps(userId);
    const pendingSettingKeys = new Set(
      pendingOps
        .filter((op) => op.entityType === 'user_setting')
        .map((op) => op.payload?.key || op.entityId)
    );

    const entries = Object.entries(settingsMap)
      .filter(([key]) => !pendingSettingKeys.has(key))
      .map(([key, meta]) => ({
        key,
        value: meta.value,
        version: meta.version || 1,
        updatedAt: meta.updatedAt || null,
      }));
    if (entries.length > 0) {
      await this.db.putUserRecordsBatch('settings', userId, entries, (s) => s.key);
    }
    return entries;
  }

  async pushPendingOperations(userId) {
    return pushPendingOperationsFlow(this.api, this.db, userId, {
      updateVersionAfterApply: (uid, r, srcOp) => this._updateLocalVersionAfterApply(uid, r, srcOp),
      applyChange: (uid, ch) => this._applyPulledChange(uid, ch),
      appendMetaList: (key, items, max) => this._appendBoundedMetaList(key, items, max),
    });
  }

  async _appendBoundedMetaList(metaKey, newItems, maxItems = 50) {
    return appendBoundedMetaList(this.db, metaKey, newItems, maxItems);
  }

  async _updateLocalVersionAfterApply(userId, result, sourceOp = null) {
    return updateLocalVersionAfterApply(this.db, userId, result, sourceOp);
  }

  async pullChanges(userId) {
    const cursorKey = `sync_cursor:${userId}`;
    let cursor = Number(await this.db.getMeta(cursorKey, 0));
    let hasMore = true;
    let totalApplied = 0;
    let resyncAttempted = false;
    let resyncTriggered = false;

    while (hasMore) {
      const res = await this.api.syncPull(cursor, 500);
      if (res?.cursorExpired === true && !resyncAttempted) {
        resyncAttempted = true;
        resyncTriggered = true;
        const resetCursor = Math.max(0, Number(res.recommendedResetCursor ?? 0) || 0);
        // Never wipe local stores or pending outbox ops; refresh personal/settings using pending-aware upserts.
        if (typeof this.syncPersonalVocabulary === 'function') {
          try { await this.syncPersonalVocabulary(userId); } catch { /* preserve offline state */ }
        }
        if (typeof this.syncSettingsFromServer === 'function') {
          try { await this.syncSettingsFromServer(userId); } catch { /* preserve offline state */ }
        }
        cursor = resetCursor;
        await this.db.setMeta(cursorKey, cursor);
        hasMore = true;
        continue;
      }

      const changes = res?.changes || [];
      for (const ch of changes) {
        await this._applyPulledChange(userId, ch);
        totalApplied++;
      }
      if (res?.nextCursor !== undefined && res?.nextCursor !== null) {
        const nextCur = Number(res.nextCursor);
        if (nextCur > cursor) {
          cursor = nextCur;
          await this.db.setMeta(cursorKey, cursor);
        }
      }
      hasMore = Boolean(res?.hasMore && changes.length > 0);
    }

    await this.db.setMeta(cursorKey, cursor);
    if (resyncTriggered) {
      await this.db.setMeta(`sync_cursor_resync_at:${userId}`, new Date().toISOString());
    }
    return totalApplied;
  }

  async _applyPulledChange(userId, ch) {
    return applyPulledChange(this.db, userId, ch);
  }

  async applyVocabularyCorrections(userId, entries = CORRECTION_018_BUNDLE.entries) {
    const globalConcepts = await this.db.getAllGlobalConcepts();
    if (!Array.isArray(globalConcepts) || globalConcepts.length === 0) {
      return { appliedTargets: 0, waitingForSync: 0 };
    }
    const globalConceptsById = new Map();
    for (const c of globalConcepts) {
      if (c?.id) globalConceptsById.set(c.id, c);
    }

    const [learningRecords, difficultyRecords, focusRecords] = await Promise.all([
      this.db.getUserRecords('learningStates', userId),
      this.db.getUserRecords('difficultyStates', userId),
      this.db.getUserRecords('focusConcepts', userId),
    ]);

    const plan = planCorrectionCopies({
      entries,
      globalConceptsById,
      learningRecords,
      difficultyRecords,
      focusRecords,
      nowMs: Date.now(),
      newId: uuidV4,
    });

    if (plan.appliedTargets === 0) {
      return { appliedTargets: 0, waitingForSync: plan.waitingForSync };
    }

    for (const item of plan.learningWrites) {
      const rec = item.record;
      await this.db.putUserRecord('learningStates', userId, `${rec.conceptId}:${rec.direction}`, rec);
      await this.db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'learning_state',
        entityId: rec.id,
        operation: 'upsert',
        baseVersion: item.baseVersion,
        payload: rec,
      });
    }

    for (const item of plan.difficultyWrites) {
      const rec = item.record;
      await this.db.putUserRecord('difficultyStates', userId, `${rec.conceptId}:${rec.direction}`, rec);
      await this.db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'difficulty_state',
        entityId: rec.id,
        operation: 'upsert',
        baseVersion: item.baseVersion,
        payload: rec,
      });
    }

    for (const item of plan.focusWrites) {
      const rec = item.record;
      await this.db.putUserRecord('focusConcepts', userId, rec.conceptId, rec);
      await this.db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'focus_concept',
        entityId: rec.conceptId,
        operation: 'upsert',
        baseVersion: item.baseVersion,
        payload: rec,
      });
    }

    return { appliedTargets: plan.appliedTargets, waitingForSync: plan.waitingForSync };
  }

  async syncAll(userId, onProgress = null, cache = null) {
    if (this._syncing) return { skipped: true };
    this._syncing = true;

    const stageErrors = [];
    let globalResult = { revision: 0, conceptCount: 0, updated: false };
    let pushResult = { pushed: 0, conflicts: 0, quarantined: 0 };
    let pulledCount = 0;
    let personalCount = 0;
    let completedStages = 0;

    try {
      try {
        globalResult = await this.syncGlobalVocabulary(onProgress, cache);
        completedStages++;
      } catch (e) {
        stageErrors.push({ stage: 'global_vocabulary', message: e?.message || String(e) });
      }

      if (onProgress) onProgress({ phase: 'personal_sync', loaded: 0, total: 1 });

      try {
        pushResult = await this.pushPendingOperations(userId);
        completedStages++;
      } catch (e) {
        stageErrors.push({ stage: 'push_pending', message: e?.message || String(e) });
      }

      try {
        pulledCount = await this.pullChanges(userId);
        completedStages++;
      } catch (e) {
        stageErrors.push({ stage: 'pull_changes', message: e?.message || String(e) });
      }

      if (!stageErrors.some((err) => err.stage === 'pull_changes')) {
        try {
          const corrResult = await this.applyVocabularyCorrections(userId);
          if (corrResult.appliedTargets > 0) {
            const postPush = await this.pushPendingOperations(userId);
            pushResult = {
              pushed: pushResult.pushed + postPush.pushed,
              conflicts: pushResult.conflicts + postPush.conflicts,
              quarantined: (pushResult.quarantined || 0) + (postPush.quarantined || 0),
            };
          }
        } catch (e) {
          stageErrors.push({ stage: 'vocabulary_corrections', message: e?.message || String(e) });
        }
      }

      try {
        personalCount = await this.syncPersonalVocabulary(userId);
        completedStages++;
      } catch (e) {
        stageErrors.push({ stage: 'personal_vocabulary', message: e?.message || String(e) });
      }

      try {
        await this.syncSettingsFromServer(userId);
        completedStages++;
      } catch (e) {
        stageErrors.push({ stage: 'settings', message: e?.message || String(e) });
      }

      const nowIso = new Date().toISOString();
      if (completedStages > 0) {
        await this.db.setMeta(`last_sync_at:${userId}`, nowIso);
      }
      await this.db.setMeta(`last_sync_status:${userId}`, {
        status: stageErrors.length === 0 ? 'ok' : (completedStages > 0 ? 'partial' : 'failed'),
        updatedAt: nowIso,
        errors: stageErrors,
      });

      if (completedStages === 0 && stageErrors.length > 0) {
        throw new Error(stageErrors[0].message);
      }

      return {
        global: globalResult,
        pushed: pushResult.pushed,
        conflicts: pushResult.conflicts,
        quarantined: pushResult.quarantined || 0,
        pulled: pulledCount,
        personalCount,
        partialErrors: stageErrors,
      };
    } finally {
      this._syncing = false;
    }
  }
}
