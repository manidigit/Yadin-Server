/**
 * Synchronization coordinator between IndexedDB local store and Yadin /api/v1.
 * Handles global vocabulary snapshot/delta sync, personal vocabulary sync,
 * settings sync, and idempotent multi-device learning sync (push + pull).
 */

import { addDays, todayDayString, uuidV4 } from '../domain/clock.js';
import { CORRECTION_018_BUNDLE } from '../domain/correction018Data.js';
import { planCorrectionCopies } from '../domain/correctionPlanner.js';

const ENTITY_PUSH_PRIORITY = {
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

const TRANSIENT_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);
const PERMANENT_HTTP_STATUSES = new Set([400, 401, 403, 404, 405, 409, 422]);

export function isTransientReadError(err) {
  if (!err) return false;
  const status = Number(err.status ?? err.statusCode ?? NaN);
  if (Number.isFinite(status)) {
    if (PERMANENT_HTTP_STATUSES.has(status)) return false;
    if (status === 0 || TRANSIENT_HTTP_STATUSES.has(status)) return true;
  }
  const code = String(err.code || '').toUpperCase();
  if (code === 'NETWORK_ERROR' || code === 'TIMEOUT' || code === 'ABORT_ERR') {
    return true;
  }
  return false;
}

export async function fetchWithReadRetry(fn, {
  maxRetries = 3,
  baseDelayMs = 250,
  jitterRatio = 0.25,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random = Math.random,
  onRetry = null,
} = {}) {
  const safeMaxRetries = Math.max(0, Math.min(3, Number(maxRetries) || 0));
  let attempt = 0;
  while (true) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (attempt >= safeMaxRetries || !isTransientReadError(err)) {
        throw err;
      }
      const expDelay = baseDelayMs * (2 ** attempt);
      const jitter = expDelay * jitterRatio * (random() * 2 - 1);
      const delayMs = Math.max(10, Math.round(expDelay + jitter));
      attempt += 1;
      if (typeof onRetry === 'function') {
        onRetry({ attempt, delayMs, error: err });
      }
      await sleep(delayMs);
    }
  }
}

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

  /**
   * Downloads active global concept relations from /api/v1/vocabulary/relations,
   * validates revision consistency across all pages, and only updates IndexedDB
   * after the entire relation set is received cleanly.
   */
  async _syncGlobalRelations(serverRev, onProgress = null) {
    const relsBySource = new Map();
    const seenRelIds = new Set();
    let cursor = 0;
    let hasMore = true;
    let totalFetched = 0;

    while (hasMore) {
      const requestCursor = cursor;
      const page = await this._readWithRetry(
        () => this.api.vocabularyRelations(requestCursor, 1000),
        { phase: 'global_relations', cursor: requestCursor }
      );
      const pageRev = Number(page?.revisionNumber ?? serverRev);
      if (serverRev > 0 && pageRev !== serverRev) {
        const err = new Error(`Catalog revision changed during relations sync (${serverRev} -> ${pageRev}).`);
        err.code = 'CATALOG_REVISION_CHANGED';
        throw err;
      }

      const items = page?.items || [];
      for (const rel of items) {
        if (!rel?.sourceConceptId) continue;
        if (rel.id) {
          if (seenRelIds.has(rel.id)) continue;
          seenRelIds.add(rel.id);
        }
        let list = relsBySource.get(rel.sourceConceptId);
        if (!list) {
          list = [];
          relsBySource.set(rel.sourceConceptId, list);
        }
        list.push(rel);
      }
      totalFetched = seenRelIds.size > 0 ? seenRelIds.size : (totalFetched + items.length);
      if (onProgress) {
        onProgress({ phase: 'global_relations', loaded: totalFetched, total: totalFetched });
      }

      const nextHasMore = Boolean(page?.hasMore && page?.nextCursor !== null && page?.nextCursor !== undefined);
      if (!nextHasMore) {
        hasMore = false;
        break;
      }
      const nextCursor = Number(page.nextCursor);
      if (!Number.isFinite(nextCursor) || nextCursor <= requestCursor) {
        const err = new Error(`Invalid non-monotonic relations cursor (${requestCursor} -> ${page?.nextCursor}).`);
        err.code = 'INVALID_PAGINATION_CURSOR';
        throw err;
      }
      cursor = nextCursor;
      hasMore = true;
    }

    const allConcepts = await this.db.getAllGlobalConcepts();
    if (allConcepts.length > 0) {
      const updated = allConcepts.map((c) => ({
        ...c,
        relations: relsBySource.get(c.id) || [],
      }));
      const batchSize = 500;
      for (let i = 0; i < updated.length; i += batchSize) {
        await this.db.putGlobalConceptsBatch(updated.slice(i, i + batchSize));
      }
    }
    await this.db.setMeta('global_relations_synced_count', totalFetched);
    await this.db.setMeta('global_relations_synced_rev', serverRev);
    return totalFetched;
  }

  /**
   * Syncs global vocabulary with bounded transient retries, strict revision consistency,
   * and full in-memory staging before mutating IndexedDB so an incomplete download
   * never corrupts or wipes a healthy local catalog.
   */
  async syncGlobalVocabulary(onProgress = null, cache = null) {
    let manifest = await this._readWithRetry(
      () => this.api.vocabularyManifest(),
      { phase: 'global_manifest' }
    );
    let serverRev = Number(manifest?.revisionNumber || 0);
    const localRev = Number(await this.db.getMeta('global_vocab_revision', 0));
    let expectedCount = Number(manifest?.conceptCount || 0);
    let expectedRelationsCount = manifest?.relationsCount;

    // AUD-10: Detect when server has no published revision (e.g. after database reset)
    if (serverRev === 0) {
      if (localRev > 0) {
        await this.db.setMeta('global_vocab_revision', 0);
        await this.db.setMeta('global_relations_synced_rev', 0);
        await this.db.setMeta('global_snapshot_progress', null);
      }
      return {
        revision: 0,
        conceptCount: 0,
        updated: false,
        serverUnpublishedWarning: localRev > 0,
      };
    }

    const relSyncedRev = Number(await this.db.getMeta('global_relations_synced_rev', 0));
    const priorityStageSyncedRev = Number(await this.db.getMeta('global_priority_stage_rev', 0));
    const faMetaSyncedRev = Number(await this.db.getMeta('global_fa_metadata_rev', 0));

    if (localRev === serverRev && localRev > 0) {
      // Reuse the records just read at startup. A new revision always goes through IndexedDB.
      const existing = cache?.revision === localRev && Array.isArray(cache.concepts)
        ? cache.concepts : await this.db.getAllGlobalConcepts();
      // Some valid libraries have no grammar tags. Only require the legacy upgrade once.
      const verified = Number(await this.db.getMeta('global_complete_snapshot_rev', 0)) === localRev;
      const hasGrammarMetadata = verified || existing.some((c) => Boolean(c.grammarRole));
      const activeGlobalConcepts = existing.filter((c) => c && !c.ownerUserId && c.active !== false);
      const hasPriorityStageMetadata = priorityStageSyncedRev === localRev
        || activeGlobalConcepts.every((c) => Number.isInteger(c.priorityStage) && c.priorityStage >= 1 && c.priorityStage <= 20);
      if (existing.length >= expectedCount && (hasGrammarMetadata || expectedCount === 0) && (hasPriorityStageMetadata || expectedCount === 0)) {
        const cachedCount = await this.db.getMeta('global_relations_synced_count', null);
        if (relSyncedRev !== serverRev || (Number.isInteger(expectedRelationsCount) && cachedCount !== expectedRelationsCount)) {
          await this._syncGlobalRelations(serverRev, onProgress);
          await this._syncGlobalPersianMetadata(serverRev);
          return { revision: localRev, conceptCount: existing.length, updated: true };
        }
        if (faMetaSyncedRev !== serverRev) {
          const faUpdated = await this._syncGlobalPersianMetadata(serverRev);
          if (faUpdated) {
            return { revision: localRev, conceptCount: existing.length, updated: true };
          }
        }
        return { revision: localRev, conceptCount: existing.length, updated: false };
      }
    }

    // Force full snapshot refresh when crossing baseline rev 126 or when cached concepts lack priorityStage
    const needsBaselineSnapshotUpgrade = localRev > 0 && localRev < 126 && serverRev >= 126;
    const needsPriorityStageUpgrade = localRev > 0 && priorityStageSyncedRev === 0 && expectedCount > 0;

    if (localRev > 0 && localRev < serverRev && !needsBaselineSnapshotUpgrade && !needsPriorityStageUpgrade) {
      // Stage incremental delta sync via /api/v1/vocabulary/changes before writing to IndexedDB
      let cursor = 0;
      let hasMore = true;
      const stagedChanges = [];
      while (hasMore) {
        const requestCursor = cursor;
        const res = await this._readWithRetry(
          () => this.api.vocabularyChanges(localRev, requestCursor, 500),
          { phase: 'global_changes', cursor: requestCursor }
        );
        const pageRev = Number(res?.revisionNumber ?? serverRev);
        if (pageRev !== serverRev) {
          const err = new Error(`Catalog revision changed during delta sync (${serverRev} -> ${pageRev}).`);
          err.code = 'CATALOG_REVISION_CHANGED';
          throw err;
        }
        const changes = res?.changes || [];
        stagedChanges.push(...changes);
        if (onProgress) onProgress({ phase: 'global_changes', loaded: stagedChanges.length, total: stagedChanges.length });
        const nextHasMore = Boolean(res?.hasMore && res?.nextCursor !== null && res?.nextCursor !== undefined);
        if (!nextHasMore) {
          hasMore = false;
          break;
        }
        const nextCursor = Number(res.nextCursor);
        if (!Number.isFinite(nextCursor) || nextCursor <= requestCursor) {
          const err = new Error(`Invalid non-monotonic changes cursor (${requestCursor} -> ${res?.nextCursor}).`);
          err.code = 'INVALID_PAGINATION_CURSOR';
          throw err;
        }
        cursor = nextCursor;
      }

      const cats = await this._readWithRetry(
        () => this.api.vocabularyCategories(),
        { phase: 'global_categories' }
      );
      const toUpsert = [];
      const toDelete = [];
      for (const ch of stagedChanges) {
        if (ch.operation === 'delete') {
          toDelete.push(ch.conceptId);
        } else if (ch.operation === 'upsert' && ch.concept) {
          toUpsert.push(ch.concept);
        }
      }
      for (const delId of toDelete) {
        await this.db.deleteGlobalConcept(delId);
      }
      if (toUpsert.length > 0) {
        await this.db.putGlobalConceptsBatch(toUpsert);
      }
      if (cats?.items) await this.db.putGlobalCategories(cats.items);
      await this._syncGlobalRelations(serverRev, onProgress);
      await this._syncGlobalPersianMetadata(serverRev);
      await this.db.setMeta('global_vocab_revision', serverRev);
      await this.db.setMeta('global_priority_stage_rev', serverRev);
      await this.db.setMeta('global_snapshot_progress', null);
      return { revision: serverRev, conceptCount: expectedCount, updated: true };
    }

    // Full snapshot staging: fetch ALL pages for a single revision before touching live IndexedDB.
    // Allows at most 1 clean restart from cursor=0 if server revision advances mid-download.
    let stagedConcepts = [];
    let stagedCategories = null;
    let attemptRestart = 0;

    while (true) {
      stagedConcepts = [];
      stagedCategories = null;
      const seenConceptIds = new Set();
      let cursor = 0;
      let hasMore = true;
      let revisionDrifted = false;

      while (hasMore) {
        const requestCursor = cursor;
        const page = await this._readWithRetry(
          () => this.api.vocabularySnapshot(requestCursor, 500),
          { phase: 'global_snapshot', cursor: requestCursor }
        );

        const pageRev = Number(page?.revisionNumber ?? 0);
        if (pageRev !== serverRev) {
          revisionDrifted = true;
          break;
        }

        if (requestCursor === 0 && Array.isArray(page?.categories)) {
          stagedCategories = page.categories;
        }

        const items = Array.isArray(page?.items) ? page.items : null;
        if (items === null) {
          const err = new Error('Snapshot page returned invalid items payload.');
          err.code = 'INVALID_SNAPSHOT_PAYLOAD';
          throw err;
        }

        for (const item of items) {
          if (item?.id) {
            if (seenConceptIds.has(item.id)) continue;
            seenConceptIds.add(item.id);
          }
          stagedConcepts.push(item);
        }

        if (onProgress) {
          onProgress({ phase: 'global_snapshot', loaded: stagedConcepts.length, total: Math.max(expectedCount, stagedConcepts.length) });
        }

        const nextHasMore = Boolean(page?.hasMore && page?.nextCursor !== null && page?.nextCursor !== undefined);
        if (!nextHasMore) {
          hasMore = false;
          break;
        }
        const nextCursor = Number(page.nextCursor);
        if (!Number.isFinite(nextCursor) || nextCursor <= requestCursor) {
          const err = new Error(`Invalid non-monotonic snapshot cursor (${requestCursor} -> ${page?.nextCursor}).`);
          err.code = 'INVALID_PAGINATION_CURSOR';
          throw err;
        }
        cursor = nextCursor;
      }

      if (revisionDrifted) {
        if (attemptRestart >= 1) {
          const err = new Error('Catalog revision changed repeatedly during snapshot download; keeping existing local catalog.');
          err.code = 'CATALOG_REVISION_CHANGED';
          throw err;
        }
        attemptRestart += 1;
        manifest = await this._readWithRetry(
          () => this.api.vocabularyManifest(),
          { phase: 'global_manifest_restart' }
        );
        serverRev = Number(manifest?.revisionNumber || 0);
        expectedCount = Number(manifest?.conceptCount || 0);
        expectedRelationsCount = manifest?.relationsCount;
        continue;
      }

      if (expectedCount > 0 && stagedConcepts.length !== expectedCount) {
        const err = new Error(`Incomplete snapshot received (${stagedConcepts.length}/${expectedCount}); keeping existing local catalog.`);
        err.code = 'INCOMPLETE_SNAPSHOT';
        throw err;
      }
      break;
    }

    // Commit staged snapshot only after 100% of pages succeeded for a consistent revision.
    if (Array.isArray(stagedCategories)) {
      await this.db.putGlobalCategories(stagedCategories);
    }
    if (typeof this.db.clearGlobalConcepts === 'function') {
      await this.db.clearGlobalConcepts();
    }
    const batchSize = 500;
    for (let i = 0; i < stagedConcepts.length; i += batchSize) {
      await this.db.putGlobalConceptsBatch(stagedConcepts.slice(i, i + batchSize));
    }

    await this.db.setMeta('global_snapshot_progress', null);
    await this.db.setMeta('global_vocab_revision', serverRev);
    await this.db.setMeta('global_complete_snapshot_rev', serverRev);
    await this.db.setMeta('global_priority_stage_rev', serverRev);
    await this.db.setMeta('global_relations_synced_count', Number.isInteger(expectedRelationsCount) ? expectedRelationsCount : null);
    await this.db.setMeta('global_relations_synced_rev', serverRev);
    await this._syncGlobalPersianMetadata(serverRev);
    return { revision: serverRev, conceptCount: stagedConcepts.length, updated: true };
  }

  async _syncGlobalPersianMetadata(serverRev) {
    if (typeof this.api?.vocabularyPersianMetadata !== 'function') return false;
    try {
      let cursor = 0;
      let hasMore = true;
      const items = [];
      while (hasMore) {
        const requestCursor = cursor;
        const page = await this._readWithRetry(
          () => this.api.vocabularyPersianMetadata(requestCursor, 500),
          { phase: 'global_fa_metadata', cursor: requestCursor }
        );
        if (!page || page.schemaReady === false) {
          return false;
        }
        const batch = Array.isArray(page.items) ? page.items : [];
        items.push(...batch);
        const nextHasMore = Boolean(page.hasMore && page.nextCursor !== null && page.nextCursor !== undefined);
        if (!nextHasMore) {
          hasMore = false;
          break;
        }
        const nextCursor = Number(page.nextCursor);
        if (!Number.isFinite(nextCursor) || nextCursor <= requestCursor) {
          break;
        }
        cursor = nextCursor;
      }
      await this.db.setMeta('global_fa_metadata', items);
      await this.db.setMeta('global_fa_metadata_rev', serverRev);
      return true;
    } catch {
      // Soft-fail on older servers or transient offline errors; never block ES/legacy sync.
      return false;
    }
  }

  /**
   * Syncs user's personal categories & personal concepts from server using non-destructive diff upsert (AUD-30).
   */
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

    // Preserve any locally created/updated/deleted personal concepts that are still waiting in pendingOps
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

  /**
   * Syncs user account settings from server (preserving any unpushed local setting changes).
   */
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

  /**
   * Pushes all queued local operations in batches of up to 150 and reconciles conflicts.
   */
  async pushPendingOperations(userId) {
    const rawQueued = await this.db.getPendingSyncOps(userId);
    if (rawQueued.length === 0) return { pushed: 0, conflicts: 0, quarantined: 0 };

    // Drop any legacy queued review_session_item ops for COMPLETED / ABANDONED sessions
    const localSessions = await this.db.getUserRecords('reviewSessions', userId);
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
      await this.db.removePendingSyncOps(userId, staleItemOpIds);
    }
    if (activeQueued.length === 0) return { pushed: 0, conflicts: 0, quarantined: 0 };

    // Order by entity referential priority first, then queuedAt timestamp
    const queued = [...activeQueued].sort((a, b) => {
      const pa = ENTITY_PUSH_PRIORITY[a.entityType] ?? 99;
      const pb = ENTITY_PUSH_PRIORITY[b.entityType] ?? 99;
      if (pa !== pb) return pa - pb;
      return (a.queuedAt || 0) - (b.queuedAt || 0);
    });

    // Map local custom category names so personal concepts can auto-create missing categories on server (AUD-15)
    const personalCats = await this.db.getUserRecords('personalCategories', userId);
    const catNameMap = {};
    for (const c of personalCats) {
      if (c.id && c.name) catNameMap[c.id] = c.name;
    }

    let pushed = 0;
    let conflicts = 0;
    let quarantined = 0;
    const batchSize = 150;

    const cursorKey = `sync_cursor:${userId}`;
    let trackableCursor = Number(await this.db.getMeta(cursorKey, 0));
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

      const res = await this.api.syncPush(payloadOps);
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
          await this._updateLocalVersionAfterApply(userId, r, sourceOp);
        } else if (r.status === 'conflict') {
          canAdvanceCursorWithoutEchoPull = false;
          if (opId) doneIds.push(opId);
          conflicts++;
          // AUD-14: Archive local conflict snapshot before applying serverRecord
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
            await this._applyPulledChange(userId, {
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
          // AUD-08: Quarantine rejected operations with reason code/message in IndexedDB meta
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
        await this._appendBoundedMetaList(`sync_conflicts:${userId}`, newConflictsLog, 50);
      }
      if (newQuarantinedLog.length > 0) {
        await this._appendBoundedMetaList(`sync_quarantined_ops:${userId}`, newQuarantinedLog, 50);
      }

      await this.db.removePendingSyncOps(userId, doneIds);

      // AUD-20: Advance cursor directly when server confirms no foreign changes preceded this batch
      const latestCursorVal = res?.latestCursor ?? res?.serverCursor;
      if (canAdvanceCursorWithoutEchoPull && res?.prePushCursor !== undefined && latestCursorVal !== undefined) {
        const preCur = Number(res.prePushCursor);
        const latestCur = Number(latestCursorVal);
        if (preCur === trackableCursor && latestCur >= trackableCursor) {
          trackableCursor = latestCur;
          await this.db.setMeta(cursorKey, trackableCursor);
        } else {
          canAdvanceCursorWithoutEchoPull = false;
        }
      } else {
        canAdvanceCursorWithoutEchoPull = false;
      }
    }

    return { pushed, conflicts, quarantined };
  }

  async _appendBoundedMetaList(metaKey, newItems, maxItems = 50) {
    try {
      const existing = (await this.db.getMeta(metaKey, [])) || [];
      const merged = [...(Array.isArray(existing) ? existing : []), ...newItems].slice(-maxItems);
      await this.db.setMeta(metaKey, merged);
    } catch {
      // Never block sync flow on diagnostic meta archive
    }
  }

  /**
   * AUD-19 & AUD-31: O(1) version and canonical entityId reconciliation after push across all entity types.
   */
  async _updateLocalVersionAfterApply(userId, result, sourceOp = null) {
    const newVersion = Number(result.version || result.serverVersion || result.newVersion || 0);
    if (!newVersion) return;
    const entityType = result.entityType || sourceOp?.entityType;
    const entityId = result.entityId || sourceOp?.entityId;
    const payload = sourceOp?.payload || {};

    switch (entityType) {
      case 'learning_state': {
        let match = null;
        if (payload.conceptId && payload.direction) {
          match = await this.db.getUserRecord('learningStates', userId, `${payload.conceptId}:${payload.direction}`);
        }
        if (!match && entityId) {
          const all = await this.db.getUserRecords('learningStates', userId);
          match = all.find((x) => x.id === entityId || x.id === sourceOp?.entityId);
        }
        if (match) {
          await this.db.putUserRecord('learningStates', userId, `${match.conceptId}:${match.direction}`, {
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
          match = await this.db.getUserRecord('difficultyStates', userId, `${payload.conceptId}:${payload.direction}`);
        }
        if (!match && entityId) {
          const all = await this.db.getUserRecords('difficultyStates', userId);
          match = all.find((x) => x.id === entityId || x.id === sourceOp?.entityId);
        }
        if (match) {
          await this.db.putUserRecord('difficultyStates', userId, `${match.conceptId}:${match.direction}`, {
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
          match = await this.db.getUserRecord('userCardStates', userId, `${payload.conceptId}:${payload.direction}`);
        }
        if (!match && entityId) {
          const all = await this.db.getUserRecords('userCardStates', userId);
          match = all.find((x) => x.id === entityId || x.id === sourceOp?.entityId);
        }
        if (match) {
          await this.db.putUserRecord('userCardStates', userId, `${match.conceptId}:${match.direction}`, {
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
        const existing = await this.db.getUserRecord('reviewSessions', userId, entityId);
        if (existing) {
          await this.db.putUserRecord('reviewSessions', userId, entityId, {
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
          existing = await this.db.getUserRecord('reviewSessionItems', userId, k);
          if (existing) {
            foundKey = k;
            break;
          }
        }
        if (existing && foundKey) {
          await this.db.putUserRecord('reviewSessionItems', userId, foundKey, {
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
        const existing = await this.db.getUserRecord('achievements', userId, achId);
        if (existing) {
          await this.db.putUserRecord('achievements', userId, achId, {
            ...existing,
            version: newVersion,
          });
        }
        break;
      }

      case 'user_setting': {
        const key = payload.key || entityId;
        if (!key) break;
        const existing = await this.db.getUserRecord('settings', userId, key);
        if (existing) {
          await this.db.putUserRecord('settings', userId, key, {
            ...existing,
            version: newVersion,
          });
        }
        break;
      }

      case 'personal_category': {
        if (!entityId || sourceOp?.operation === 'delete') break;
        const existing = await this.db.getUserRecord('personalCategories', userId, entityId);
        if (existing) {
          await this.db.putUserRecord('personalCategories', userId, entityId, {
            ...existing,
            version: newVersion,
          });
        }
        break;
      }

      case 'personal_concept': {
        if (!entityId) break;
        const existing = await this.db.getUserRecord('personalConcepts', userId, entityId);
        if (existing) {
          await this.db.putUserRecord('personalConcepts', userId, entityId, {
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
        const existing = await this.db.getUserRecord('focusConcepts', userId, cid);
        if (existing) {
          await this.db.putUserRecord('focusConcepts', userId, cid, {
            ...existing,
            id: entityId || existing.id || cid,
            version: newVersion,
          });
        }
        break;
      }

      case 'personal_relation': {
        if (!entityId || sourceOp?.operation === 'delete') break;
        const existing = await this.db.getUserRecord('personalRelations', userId, entityId);
        if (existing) {
          await this.db.putUserRecord('personalRelations', userId, entityId, {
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
          const existing = await this.db.getUserRecord('learningStates', userId, key);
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
            if (!incomingPracticed) {
              break;
            }
            if (incomingUpdatedAt <= 0 && existingUpdatedAt > 0) {
              break;
            }
            if (existingUpdatedAt > incomingUpdatedAt) {
              break;
            }
            if (
              existingUpdatedAt === incomingUpdatedAt &&
              existing.nextReviewDay &&
              (!safeNextDay || safeNextDay < existing.nextReviewDay)
            ) {
              break;
            }
          }
          await this.db.putUserRecord('learningStates', userId, key, {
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
            await this.db.deleteUserRecord('difficultyStates', userId, `${p.conceptId}:${p.direction}`);
          }
        } else if (p.conceptId && p.direction) {
          const key = `${p.conceptId}:${p.direction}`;
          const existing = await this.db.getUserRecord('difficultyStates', userId, key);
          const incomingUpdatedAt = Number(p.clientUpdatedAt || 0);
          const existingUpdatedAt = Number(existing?.clientUpdatedAt || 0);
          if (existing && existingUpdatedAt > 0 && (incomingUpdatedAt <= 0 || existingUpdatedAt > incomingUpdatedAt)) {
            break;
          }
          const diff = p.currentDifficulty || p.current || 'EASY';
          const reachedVh = Boolean(existing?.hasReachedVeryHard) || Boolean(p.hasReachedVeryHard) || diff === 'VERY_HARD';
          await this.db.putUserRecord('difficultyStates', userId, key, {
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
            await this.db.deleteUserRecord('userCardStates', userId, `${p.conceptId}:${p.direction}`);
          }
        } else if (p.conceptId && p.direction) {
          const key = `${p.conceptId}:${p.direction}`;
          const existing = await this.db.getUserRecord('userCardStates', userId, key);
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
          await this.db.putUserRecord('userCardStates', userId, key, {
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
        }
        break;

      case 'review_session':
        if (op === 'delete') {
          if (typeof this.db.deleteReviewSessionItemsForSession === 'function') {
            await this.db.deleteReviewSessionItemsForSession(userId, ch.entityId);
          }
          await this.db.deleteUserRecord('reviewSessions', userId, ch.entityId);
        } else if (p.id || ch.entityId) {
          const sid = p.id || ch.entityId;
          await this.db.putUserRecord('reviewSessions', userId, sid, {
            ...p,
            id: sid,
            version: ch.version || p.version || 1,
          });
          if (p.status && p.status !== 'ACTIVE' && typeof this.db.deleteReviewSessionItemsForSession === 'function') {
            await this.db.deleteReviewSessionItemsForSession(userId, sid);
          }
        }
        break;

      case 'review_session_item':
        if (op === 'delete') {
          await this.db.deleteUserRecord('reviewSessionItems', userId, ch.entityId);
        } else if (p.id || ch.entityId) {
          const itemId = p.id || ch.entityId;
          const parentSession = p.sessionId
            ? await this.db.getUserRecord('reviewSessions', userId, p.sessionId)
            : null;
          if (parentSession && parentSession.status && parentSession.status !== 'ACTIVE') {
            await this.db.deleteUserRecord('reviewSessionItems', userId, itemId);
            break;
          }
          await this.db.putUserRecord('reviewSessionItems', userId, itemId, {
            ...p,
            id: itemId,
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

      case 'personal_category':
        if (op === 'delete' || p.deleted) {
          await this.db.deleteUserRecord('personalCategories', userId, ch.entityId);
        } else if (p.id || ch.entityId) {
          const cid = p.id || ch.entityId;
          await this.db.putUserRecord('personalCategories', userId, cid, {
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
          await this.db.putUserRecord('personalConcepts', userId, p.id, {
            ...p,
            active: p.active !== false && !p.deleted,
            scope: 'personal',
            version: ch.version || p.version || 1,
          });
        } else if (op === 'delete' || p.deleted) {
          const cid = p.id || ch.entityId;
          const existing = cid ? await this.db.getUserRecord('personalConcepts', userId, cid) : null;
          if (existing) {
            await this.db.putUserRecord('personalConcepts', userId, cid, {
              ...existing,
              active: false,
              version: ch.version || p.version || existing.version || 1,
            });
          } else if (cid) {
            await this.db.deleteUserRecord('personalConcepts', userId, cid);
          }
        } else if (p.id) {
          await this.db.putUserRecord('personalConcepts', userId, p.id, {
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
            await this.db.deleteUserRecord('focusConcepts', userId, cid);
          }
        } else if (cid) {
          await this.db.putUserRecord('focusConcepts', userId, cid, {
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
            await this.db.deleteUserRecord('personalRelations', userId, rid);
          }
        } else if (rid && p.sourceConceptId && p.targetConceptId) {
          await this.db.putUserRecord('personalRelations', userId, rid, {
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

  /**
   * Copies practiced learning/difficulty/focus state from split combined concepts
   * to newly split target concepts that have not been practiced yet (idempotent).
   */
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

  /**
   * Executes full two-way sync for an authenticated user with per-stage fault isolation (AUD-12).
   */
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
