/**
 * Synchronization coordinator between IndexedDB local store and Yadin /api/v1.
 * Handles global vocabulary snapshot/delta sync, personal vocabulary sync,
 * settings sync, and idempotent multi-device learning sync (push + pull).
 */

export class YadinSyncManager {
  constructor(api, db) {
    this.api = api;
    this.db = db;
    this._syncing = false;
  }

  /**
   * Syncs global vocabulary incrementally (manifest -> snapshot on first load or changes delta).
   */
  async syncGlobalVocabulary(onProgress = null) {
    const manifest = await this.api.vocabularyManifest();
    const serverRev = Number(manifest?.revisionNumber || 0);
    const localRev = Number(await this.db.getMeta('global_vocab_revision', 0));
    const expectedCount = Number(manifest?.conceptCount || 0);

    if (serverRev === 0) {
      return { revision: 0, conceptCount: 0, updated: false };
    }

    if (localRev === serverRev && localRev > 0) {
      const existing = await this.db.getAllGlobalConcepts();
      if (existing.length >= expectedCount) {
        return { revision: localRev, conceptCount: existing.length, updated: false };
      }
    }

    if (localRev > 0 && localRev < serverRev) {
      // Incremental delta sync via /api/v1/vocabulary/changes
      let cursor = 0;
      let hasMore = true;
      let applied = 0;
      while (hasMore) {
        const res = await this.api.vocabularyChanges(localRev, cursor, 500);
        const changes = res?.changes || [];
        const toUpsert = [];
        for (const ch of changes) {
          if (ch.operation === 'delete') {
            await this.db.deleteGlobalConcept(ch.conceptId);
          } else if (ch.operation === 'upsert' && ch.concept) {
            toUpsert.push(ch.concept);
          }
        }
        if (toUpsert.length > 0) {
          await this.db.putGlobalConceptsBatch(toUpsert);
        }
        applied += changes.length;
        hasMore = Boolean(res?.hasMore && res?.nextCursor);
        cursor = res?.nextCursor ? Number(res.nextCursor) : cursor;
        if (onProgress) onProgress({ phase: 'global_changes', loaded: applied, total: applied });
      }
      const cats = await this.api.vocabularyCategories();
      if (cats?.items) await this.db.putGlobalCategories(cats.items);
      await this.db.setMeta('global_vocab_revision', serverRev);
      return { revision: serverRev, conceptCount: expectedCount, updated: true };
    }

    // Initial full snapshot download in paginated chunks of 500
    let cursor = 0;
    let hasMore = true;
    let loaded = 0;
    await this.db.clearGlobalConcepts();

    while (hasMore) {
      const page = await this.api.vocabularySnapshot(cursor, 500);
      if (cursor === 0 && Array.isArray(page?.categories)) {
        await this.db.putGlobalCategories(page.categories);
      }
      const items = page?.items || [];
      if (items.length > 0) {
        await this.db.putGlobalConceptsBatch(items);
        loaded += items.length;
      }
      if (onProgress) {
        onProgress({ phase: 'global_snapshot', loaded, total: Math.max(expectedCount, loaded) });
      }
      hasMore = Boolean(page?.hasMore && page?.nextCursor);
      cursor = page?.nextCursor ? Number(page.nextCursor) : cursor;
    }

    await this.db.setMeta('global_vocab_revision', serverRev);
    return { revision: serverRev, conceptCount: loaded, updated: true };
  }

  /**
   * Syncs user's personal categories & personal concepts from server.
   */
  async syncPersonalVocabulary(userId) {
    const catRes = await this.api.listMyCategories();
    const personalCats = (catRes?.items || []).filter((c) => c.scope === 'personal');
    await this.db.clearUserStore('personalCategories', userId);
    if (personalCats.length > 0) {
      await this.db.putUserRecordsBatch('personalCategories', userId, personalCats, (c) => c.id);
    }

    let cursor = 0;
    let hasMore = true;
    const allPersonal = [];
    while (hasMore) {
      const page = await this.api.listPersonalVocabulary({ cursor, limit: 200, includeDeleted: false });
      const items = page?.items || [];
      for (const it of items) {
        allPersonal.push({ ...it, scope: 'personal' });
      }
      hasMore = Boolean(page?.hasMore && page?.nextCursor);
      cursor = page?.nextCursor ? Number(page.nextCursor) : cursor;
    }
    await this.db.clearUserStore('personalConcepts', userId);
    if (allPersonal.length > 0) {
      await this.db.putUserRecordsBatch('personalConcepts', userId, allPersonal, (c) => c.id);
    }
    return allPersonal.length;
  }

  /**
   * Syncs user account settings from server.
   */
  async syncSettingsFromServer(userId) {
    const res = await this.api.getSettings();
    const settingsMap = res?.settings || {};
    const entries = Object.entries(settingsMap).map(([key, meta]) => ({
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

  /**
   * Pushes all queued local operations in batches of up to 150 and reconciles conflicts.
   */
  async pushPendingOperations(userId) {
    const queued = await this.db.getPendingSyncOps(userId);
    if (queued.length === 0) return { pushed: 0, conflicts: 0 };

    let pushed = 0;
    let conflicts = 0;
    const batchSize = 150;

    for (let i = 0; i < queued.length; i += batchSize) {
      const chunk = queued.slice(i, i + batchSize);
      const payloadOps = chunk.map((op) => ({
        operationId: op.operationId,
        entityType: op.entityType,
        entityId: op.entityId,
        operation: op.operation,
        baseVersion: op.baseVersion ?? null,
        payload: op.payload || {},
      }));

      const res = await this.api.syncPush(payloadOps);
      const results = res?.results || [];
      const doneIds = [];

      for (const r of results) {
        if (r.status === 'applied' || r.status === 'duplicate') {
          doneIds.push(r.operationId);
          pushed++;
          await this._updateLocalVersionAfterApply(userId, r);
        } else if (r.status === 'conflict') {
          doneIds.push(r.operationId);
          conflicts++;
          if (r.serverRecord) {
            await this._applyPulledChange(userId, {
              entityType: r.entityType,
              entityId: r.entityId,
              operation: 'upsert',
              version: r.serverVersion || 1,
              payload: r.serverRecord,
            });
          }
        } else if (r.status === 'rejected') {
          // Drop permanently invalid ops so queue doesn't jam
          doneIds.push(r.operationId);
        }
      }
      await this.db.removePendingSyncOps(userId, doneIds);
    }

    return { pushed, conflicts };
  }

  async _updateLocalVersionAfterApply(userId, result) {
    if (!result.version) return;
    if (result.entityType === 'learning_state') {
      const all = await this.db.getUserRecords('learningStates', userId);
      const match = all.find((x) => x.id === result.entityId);
      if (match) {
        await this.db.putUserRecord('learningStates', userId, `${match.conceptId}:${match.direction}`, {
          ...match,
          version: result.version,
        });
      }
    } else if (result.entityType === 'difficulty_state') {
      const all = await this.db.getUserRecords('difficultyStates', userId);
      const match = all.find((x) => x.id === result.entityId);
      if (match) {
        await this.db.putUserRecord('difficultyStates', userId, `${match.conceptId}:${match.direction}`, {
          ...match,
          version: result.version,
        });
      }
    }
  }

  /**
   * Pulls monotonic per-user changes from /api/v1/sync/pull into IndexedDB.
   */
  async pullChanges(userId) {
    const cursorKey = `sync_cursor:${userId}`;
    let cursor = Number(await this.db.getMeta(cursorKey, 0));
    let hasMore = true;
    let totalApplied = 0;

    while (hasMore) {
      const res = await this.api.syncPull(cursor, 500);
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
    return totalApplied;
  }

  async _applyPulledChange(userId, ch) {
    const p = ch.payload || {};
    const op = ch.operation;

    switch (ch.entityType) {
      case 'learning_state':
        if (op === 'delete') {
          if (p.conceptId && p.direction) {
            await this.db.deleteUserRecord('learningStates', userId, `${p.conceptId}:${p.direction}`);
          }
        } else if (p.conceptId && p.direction) {
          const key = `${p.conceptId}:${p.direction}`;
          const incomingPracticed = Boolean(
            p.lastReviewedDay ||
            (p.stage && p.stage !== 'DAILY') ||
            (p.sm2Repetitions || 0) > 0 ||
            (p.fsrsReps || 0) > 0
          );
          if (!incomingPracticed) {
            const existing = await this.db.getUserRecord('learningStates', userId, key);
            if (existing && (existing.lastReviewedDay || (existing.stage && existing.stage !== 'DAILY'))) {
              break;
            }
          }
          await this.db.putUserRecord('learningStates', userId, key, {
            ...p,
            version: ch.version || p.version || 1,
          });
        }
        break;

      case 'difficulty_state':
        if (op === 'delete') {
          if (p.conceptId && p.direction) {
            await this.db.deleteUserRecord('difficultyStates', userId, `${p.conceptId}:${p.direction}`);
          }
        } else if (p.conceptId && p.direction) {
          await this.db.putUserRecord('difficultyStates', userId, `${p.conceptId}:${p.direction}`, {
            ...p,
            currentDifficulty: p.currentDifficulty || p.current || 'EASY',
            version: ch.version || p.version || 1,
          });
        }
        break;

      case 'review_session':
        if (op === 'delete') {
          await this.db.deleteUserRecord('reviewSessions', userId, ch.entityId);
        } else if (p.id || ch.entityId) {
          const sid = p.id || ch.entityId;
          await this.db.putUserRecord('reviewSessions', userId, sid, {
            ...p,
            id: sid,
            version: ch.version || p.version || 1,
          });
        }
        break;

      case 'review_history':
        if (p.reviewAttemptId || p.id || ch.entityId) {
          const key = p.reviewAttemptId || p.id || ch.entityId;
          await this.db.putUserRecord('reviewHistory', userId, key, {
            ...p,
            id: p.id || ch.entityId || key,
            reviewAttemptId: key,
          });
        }
        break;

      case 'achievement':
        if (p.achievementId || ch.entityId) {
          const aid = p.achievementId || ch.entityId;
          await this.db.putUserRecord('achievements', userId, aid, {
            achievementId: aid,
            progress: Number(p.progress || 0),
            unlockedAt: p.unlockedAt ?? null,
            version: ch.version || p.version || 1,
          });
        }
        break;

      case 'user_setting':
        if (op === 'delete') {
          await this.db.deleteUserRecord('settings', userId, ch.entityId);
        } else if (p.key) {
          await this.db.putUserRecord('settings', userId, p.key, {
            key: p.key,
            value: p.value,
            version: ch.version || 1,
          });
        }
        break;

      case 'personal_concept':
        if (op === 'delete' || p.deleted) {
          await this.db.deleteUserRecord('personalConcepts', userId, ch.entityId);
        } else if (p.id) {
          await this.db.putUserRecord('personalConcepts', userId, p.id, { ...p, scope: 'personal' });
        }
        break;

      default:
        break;
    }
  }

  /**
   * Executes full two-way sync for an authenticated user.
   */
  async syncAll(userId, onProgress = null) {
    if (this._syncing) return { skipped: true };
    this._syncing = true;
    try {
      const globalResult = await this.syncGlobalVocabulary(onProgress);
      if (onProgress) onProgress({ phase: 'personal_sync', loaded: 0, total: 1 });
      const pushResult = await this.pushPendingOperations(userId);
      const pulledCount = await this.pullChanges(userId);
      const personalCount = await this.syncPersonalVocabulary(userId);
      await this.syncSettingsFromServer(userId);
      await this.db.setMeta(`last_sync_at:${userId}`, new Date().toISOString());
      return {
        global: globalResult,
        pushed: pushResult.pushed,
        conflicts: pushResult.conflicts,
        pulled: pulledCount,
        personalCount,
      };
    } finally {
      this._syncing = false;
    }
  }
}
