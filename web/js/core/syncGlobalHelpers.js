/**
 * Global vocabulary catalog, relations, and Persian metadata sync flows
 * extracted from YadinSyncManager for modular single-responsibility layout.
 */

export async function syncGlobalPersianMetadataFlow(api, db, readWithRetry, serverRev) {
  if (typeof api?.vocabularyPersianMetadata !== 'function') return false;
  try {
    let cursor = 0;
    let hasMore = true;
    const items = [];
    while (hasMore) {
      const requestCursor = cursor;
      const page = await readWithRetry(
        () => api.vocabularyPersianMetadata(requestCursor, 500),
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
    await db.setMeta('global_fa_metadata', items);
    await db.setMeta('global_fa_metadata_rev', serverRev);
    return true;
  } catch {
    // Soft-fail on older servers or transient offline errors; never block ES/legacy sync.
    return false;
  }
}

export async function syncGlobalRelationsFlow(api, db, readWithRetry, serverRev, onProgress = null) {
  const relsBySource = new Map();
  const seenRelIds = new Set();
  let cursor = 0;
  let hasMore = true;
  let totalFetched = 0;

  while (hasMore) {
    const requestCursor = cursor;
    const page = await readWithRetry(
      () => api.vocabularyRelations(requestCursor, 1000),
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

  const allConcepts = await db.getAllGlobalConcepts();
  if (allConcepts.length > 0) {
    const updated = allConcepts.map((c) => ({
      ...c,
      relations: relsBySource.get(c.id) || [],
    }));
    const batchSize = 500;
    for (let i = 0; i < updated.length; i += batchSize) {
      await db.putGlobalConceptsBatch(updated.slice(i, i + batchSize));
    }
  }
  await db.setMeta('global_relations_synced_count', totalFetched);
  await db.setMeta('global_relations_synced_rev', serverRev);
  return totalFetched;
}

export async function syncGlobalVocabularyFlow({
  api,
  db,
  readWithRetry,
  syncRelations,
  syncPersianMetadata,
  onProgress = null,
  cache = null,
}) {
  let manifest = await readWithRetry(
    () => api.vocabularyManifest(),
    { phase: 'global_manifest' }
  );
  let serverRev = Number(manifest?.revisionNumber || 0);
  const localRev = Number(await db.getMeta('global_vocab_revision', 0));
  let expectedCount = Number(manifest?.conceptCount || 0);
  let expectedRelationsCount = manifest?.relationsCount;

  // AUD-10: Detect when server has no published revision (e.g. after database reset)
  if (serverRev === 0) {
    if (localRev > 0) {
      await db.setMeta('global_vocab_revision', 0);
      await db.setMeta('global_relations_synced_rev', 0);
      await db.setMeta('global_snapshot_progress', null);
    }
    return {
      revision: 0,
      conceptCount: 0,
      updated: false,
      serverUnpublishedWarning: localRev > 0,
    };
  }

  const relSyncedRev = Number(await db.getMeta('global_relations_synced_rev', 0));
  const priorityStageSyncedRev = Number(await db.getMeta('global_priority_stage_rev', 0));
  const faMetaSyncedRev = Number(await db.getMeta('global_fa_metadata_rev', 0));

  if (localRev === serverRev && localRev > 0) {
    const existing = cache?.revision === localRev && Array.isArray(cache.concepts)
      ? cache.concepts : await db.getAllGlobalConcepts();
    const verified = Number(await db.getMeta('global_complete_snapshot_rev', 0)) === localRev;
    const hasGrammarMetadata = verified || existing.some((c) => Boolean(c.grammarRole));
    const activeGlobalConcepts = existing.filter((c) => c && !c.ownerUserId && c.active !== false);
    const hasPriorityStageMetadata = priorityStageSyncedRev === localRev
      || activeGlobalConcepts.every((c) => Number.isInteger(c.priorityStage) && c.priorityStage >= 1 && c.priorityStage <= 20);
    if (existing.length >= expectedCount && (hasGrammarMetadata || expectedCount === 0) && (hasPriorityStageMetadata || expectedCount === 0)) {
      const cachedCount = await db.getMeta('global_relations_synced_count', null);
      if (relSyncedRev !== serverRev || (Number.isInteger(expectedRelationsCount) && cachedCount !== expectedRelationsCount)) {
        await syncRelations(serverRev, onProgress);
        await syncPersianMetadata(serverRev);
        return { revision: localRev, conceptCount: existing.length, updated: true };
      }
      if (faMetaSyncedRev !== serverRev) {
        const faUpdated = await syncPersianMetadata(serverRev);
        if (faUpdated) {
          return { revision: localRev, conceptCount: existing.length, updated: true };
        }
      }
      return { revision: localRev, conceptCount: existing.length, updated: false };
    }
  }

  const needsBaselineSnapshotUpgrade = localRev > 0 && localRev < 126 && serverRev >= 126;
  const needsPriorityStageUpgrade = localRev > 0 && priorityStageSyncedRev === 0 && expectedCount > 0;

  if (localRev > 0 && localRev < serverRev && !needsBaselineSnapshotUpgrade && !needsPriorityStageUpgrade) {
    let cursor = 0;
    let hasMore = true;
    const stagedChanges = [];
    while (hasMore) {
      const requestCursor = cursor;
      const res = await readWithRetry(
        () => api.vocabularyChanges(localRev, requestCursor, 500),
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

    const cats = await readWithRetry(
      () => api.vocabularyCategories(),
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
      await db.deleteGlobalConcept(delId);
    }
    if (toUpsert.length > 0) {
      await db.putGlobalConceptsBatch(toUpsert);
    }
    if (cats?.items) await db.putGlobalCategories(cats.items);
    await syncRelations(serverRev, onProgress);
    await syncPersianMetadata(serverRev);
    await db.setMeta('global_vocab_revision', serverRev);
    await db.setMeta('global_priority_stage_rev', serverRev);
    await db.setMeta('global_snapshot_progress', null);
    return { revision: serverRev, conceptCount: expectedCount, updated: true };
  }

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
      const page = await readWithRetry(
        () => api.vocabularySnapshot(requestCursor, 500),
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
      manifest = await readWithRetry(
        () => api.vocabularyManifest(),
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

  if (Array.isArray(stagedCategories)) {
    await db.putGlobalCategories(stagedCategories);
  }
  if (typeof db.clearGlobalConcepts === 'function') {
    await db.clearGlobalConcepts();
  }
  const batchSize = 500;
  for (let i = 0; i < stagedConcepts.length; i += batchSize) {
    await db.putGlobalConceptsBatch(stagedConcepts.slice(i, i + batchSize));
  }

  await db.setMeta('global_snapshot_progress', null);
  await db.setMeta('global_vocab_revision', serverRev);
  await db.setMeta('global_complete_snapshot_rev', serverRev);
  await db.setMeta('global_priority_stage_rev', serverRev);
  await db.setMeta('global_relations_synced_count', Number.isInteger(expectedRelationsCount) ? expectedRelationsCount : null);
  await db.setMeta('global_relations_synced_rev', serverRev);
  await syncPersianMetadata(serverRev);
  return { revision: serverRev, conceptCount: stagedConcepts.length, updated: true };
}
