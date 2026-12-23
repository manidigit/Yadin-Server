import test from 'node:test';
import assert from 'node:assert/strict';

import {
  YadinSyncManager,
  fetchWithReadRetry,
  isTransientReadError,
} from '../web/js/core/sync.js';

function createMemoryDb(initialConcepts = [], initialMeta = {}) {
  const concepts = new Map(initialConcepts.map((c) => [c.id, structuredClone(c)]));
  const categories = [];
  const meta = new Map(Object.entries(initialMeta));
  return {
    snapshot() {
      return {
        concepts: Array.from(concepts.values()),
        meta: Object.fromEntries(meta.entries()),
        categories: structuredClone(categories),
      };
    },
    async getMeta(k, fallback = null) {
      return meta.has(k) ? meta.get(k) : fallback;
    },
    async setMeta(k, v) {
      meta.set(k, v);
    },
    async getAllGlobalConcepts() {
      return Array.from(concepts.values());
    },
    async clearGlobalConcepts() {
      concepts.clear();
    },
    async putGlobalConceptsBatch(batch) {
      for (const item of batch) {
        concepts.set(item.id, structuredClone(item));
      }
    },
    async deleteGlobalConcept(id) {
      concepts.delete(id);
    },
    async putGlobalCategories(cats) {
      categories.splice(0, categories.length, ...structuredClone(cats));
    },
  };
}

test('isTransientReadError distinguishes transient vs permanent errors', () => {
  assert.equal(isTransientReadError({ status: 0, code: 'NETWORK_ERROR' }), true);
  assert.equal(isTransientReadError({ status: 429 }), true);
  assert.equal(isTransientReadError({ status: 500 }), true);
  assert.equal(isTransientReadError({ status: 502 }), true);
  assert.equal(isTransientReadError({ status: 503 }), true);
  assert.equal(isTransientReadError({ status: 504 }), true);

  for (const s of [400, 401, 403, 404, 405, 409, 422]) {
    assert.equal(isTransientReadError({ status: s }), false, `HTTP ${s} must not retry`);
  }
});

test('fetchWithReadRetry uses bounded max 3 retries with increasing jittered backoff', async () => {
  const delays = [];
  let calls = 0;
  const result = await fetchWithReadRetry(
    async () => {
      calls += 1;
      if (calls <= 3) {
        const err = new Error('temporary 500');
        err.status = 500;
        throw err;
      }
      return 'recovered';
    },
    {
      maxRetries: 3,
      baseDelayMs: 100,
      jitterRatio: 0.2,
      random: () => 0.75, // positive jitter
      sleep: async (ms) => { delays.push(ms); },
    }
  );
  assert.equal(result, 'recovered');
  assert.equal(calls, 4);
  assert.equal(delays.length, 3);
  assert.ok(delays[0] < delays[1] && delays[1] < delays[2]);
});

test('fetchWithReadRetry never retries permanent 4xx errors', async () => {
  let calls = 0;
  await assert.rejects(
    () => fetchWithReadRetry(
      async () => {
        calls += 1;
        const err = new Error('invalid cursor');
        err.status = 422;
        throw err;
      },
      { maxRetries: 3, sleep: async () => {} }
    ),
    /invalid cursor/
  );
  assert.equal(calls, 1);
});

test('syncGlobalVocabulary retries transient page failure and commits atomically on success', async () => {
  const db = createMemoryDb(
    [{ id: 'old-1', priorityStage: 1, relations: [] }],
    { global_vocab_revision: 143, global_priority_stage_rev: 143, global_relations_synced_rev: 143 }
  );
  let snapAttemptsAt9031 = 0;
  const api = {
    async vocabularyManifest() {
      return { revisionNumber: 144, conceptCount: 2, relationsCount: 1 };
    },
    async vocabularySnapshot(cursor) {
      if (cursor === 0) {
        return {
          revisionNumber: 144,
          categories: [{ id: 'cat-1', name: 'General' }],
          hasMore: true,
          nextCursor: '9031',
          items: [{ id: 'c1', priorityStage: 1, relations: [] }],
        };
      }
      snapAttemptsAt9031 += 1;
      if (snapAttemptsAt9031 === 1) {
        const err = new Error('transient INTERNAL_ERROR');
        err.status = 500;
        throw err;
      }
      return {
        revisionNumber: 144,
        hasMore: false,
        nextCursor: null,
        items: [{ id: 'c2', priorityStage: 2, relations: [] }],
      };
    },
  };

  // Force full snapshot path by clearing global_priority_stage_rev
  await db.setMeta('global_priority_stage_rev', 0);
  const sync = new YadinSyncManager(api, db, { maxRetries: 3, baseDelayMs: 10, sleep: async () => {} });
  const res = await sync.syncGlobalVocabulary();

  assert.equal(res.revision, 144);
  assert.equal(res.conceptCount, 2);
  assert.equal(snapAttemptsAt9031, 2);
  assert.deepEqual(db.snapshot().concepts.map((c) => c.id), ['c1', 'c2']);
  assert.equal(db.snapshot().meta.global_vocab_revision, 144);
});

test('syncGlobalVocabulary preserves healthy existing catalog when download fails after 3 retries', async () => {
  const healthy = [{ id: 'healthy-1', priorityStage: 1, relations: [] }];
  const db = createMemoryDb(healthy, {
    global_vocab_revision: 143,
    global_priority_stage_rev: 0,
    global_relations_synced_rev: 143,
  });
  let page2Calls = 0;
  const api = {
    async vocabularyManifest() {
      return { revisionNumber: 144, conceptCount: 2, relationsCount: 0 };
    },
    async vocabularySnapshot(cursor) {
      if (cursor === 0) {
        return {
          revisionNumber: 144,
          categories: [],
          hasMore: true,
          nextCursor: '10',
          items: [{ id: 'new-1', priorityStage: 1, relations: [] }],
        };
      }
      page2Calls += 1;
      const err = new Error('persistent 500');
      err.status = 500;
      throw err;
    },
  };

  const sync = new YadinSyncManager(api, db, { maxRetries: 3, baseDelayMs: 10, sleep: async () => {} });
  await assert.rejects(() => sync.syncGlobalVocabulary(), /persistent 500/);

  assert.equal(page2Calls, 4); // 1 initial + 3 retries
  assert.deepEqual(db.snapshot().concepts, healthy);
  assert.equal(db.snapshot().meta.global_vocab_revision, 143);
});

test('syncGlobalVocabulary rejects repeated mid-download revision drift without mutating local catalog', async () => {
  const healthy = [{ id: 'healthy-1', priorityStage: 1, relations: [] }];
  const db = createMemoryDb(healthy, {
    global_vocab_revision: 143,
    global_priority_stage_rev: 0,
    global_relations_synced_rev: 143,
  });
  let manifestCalls = 0;
  const api = {
    async vocabularyManifest() {
      manifestCalls += 1;
      return { revisionNumber: 144 + manifestCalls - 1, conceptCount: 2, relationsCount: 0 };
    },
    async vocabularySnapshot(cursor) {
      if (cursor === 0) {
        return {
          revisionNumber: 144 + manifestCalls - 1,
          categories: [],
          hasMore: true,
          nextCursor: '5',
          items: [{ id: 'tmp-1', priorityStage: 1, relations: [] }],
        };
      }
      // Always returns a bumped revision number on page 2
      return {
        revisionNumber: 999,
        hasMore: false,
        nextCursor: null,
        items: [{ id: 'tmp-2', priorityStage: 1, relations: [] }],
      };
    },
  };

  const sync = new YadinSyncManager(api, db, { maxRetries: 3, baseDelayMs: 10, sleep: async () => {} });
  await assert.rejects(
    () => sync.syncGlobalVocabulary(),
    (err) => err && err.code === 'CATALOG_REVISION_CHANGED'
  );

  assert.equal(manifestCalls, 2); // initial + 1 allowed restart
  assert.deepEqual(db.snapshot().concepts, healthy);
  assert.equal(db.snapshot().meta.global_vocab_revision, 143);
});

test('BUG-01: cache with one valid priorityStage and missing stages repairs via full snapshot and does not re-download on next sync', async () => {
  const partialCache = [
    { id: 'c1', priorityStage: 1, grammarRole: 'NOUN', active: true, relations: [] },
    { id: 'c2', priorityStage: null, grammarRole: 'VERB', active: true, relations: [] },
    { id: 'c3', grammarRole: 'NOUN', active: true, relations: [] },
  ];
  const db = createMemoryDb(partialCache, {
    global_vocab_revision: 145,
    global_complete_snapshot_rev: 145,
    global_priority_stage_rev: 0,
    global_relations_synced_rev: 145,
    global_relations_synced_count: 0,
    global_fa_metadata_rev: 145,
  });

  let snapshotCalls = 0;
  const api = {
    async vocabularyManifest() {
      return { revisionNumber: 145, conceptCount: 3, relationsCount: 0 };
    },
    async vocabularySnapshot() {
      snapshotCalls += 1;
      return {
        revisionNumber: 145,
        categories: [],
        hasMore: false,
        nextCursor: null,
        items: [
          { id: 'c1', priorityStage: 1, grammarRole: 'NOUN', active: true, relations: [] },
          { id: 'c2', priorityStage: 4, grammarRole: 'VERB', active: true, relations: [] },
          { id: 'c3', priorityStage: 12, grammarRole: 'NOUN', active: true, relations: [] },
        ],
      };
    },
    async vocabularyRelations() {
      return { revisionNumber: 145, items: [], hasMore: false, nextCursor: null };
    },
  };

  const sync = new YadinSyncManager(api, db, { maxRetries: 1, baseDelayMs: 1, sleep: async () => {} });
  const first = await sync.syncGlobalVocabulary();
  assert.equal(first.updated, true);
  assert.equal(snapshotCalls, 1);
  assert.equal(db.snapshot().meta.global_priority_stage_rev, 145);
  assert.deepEqual(
    db.snapshot().concepts.map((c) => c.priorityStage),
    [1, 4, 12]
  );

  // Second run must accept the complete cache without downloading again
  const second = await sync.syncGlobalVocabulary();
  assert.equal(second.updated, false);
  assert.equal(snapshotCalls, 1);
});

test('BUG-01: out-of-range priorityStage (0 or 21) in unverified cache triggers repair; empty library and verified null stages do not loop', async () => {
  const outOfRange = [
    { id: 'c1', priorityStage: 0, grammarRole: 'NOUN', active: true, relations: [] },
    { id: 'c2', priorityStage: 21, grammarRole: 'NOUN', active: true, relations: [] },
  ];
  const db = createMemoryDb(outOfRange, {
    global_vocab_revision: 150,
    global_complete_snapshot_rev: 150,
    global_priority_stage_rev: 0,
    global_relations_synced_rev: 150,
    global_relations_synced_count: 0,
    global_fa_metadata_rev: 150,
  });

  let snapshotCalls = 0;
  const api = {
    async vocabularyManifest() {
      return { revisionNumber: 150, conceptCount: 2, relationsCount: 0 };
    },
    async vocabularySnapshot() {
      snapshotCalls += 1;
      return {
        revisionNumber: 150,
        categories: [],
        hasMore: false,
        nextCursor: null,
        items: [
          { id: 'c1', priorityStage: null, grammarRole: 'NOUN', active: true, relations: [] },
          { id: 'c2', priorityStage: 5, grammarRole: 'NOUN', active: true, relations: [] },
        ],
      };
    },
    async vocabularyRelations() {
      return { revisionNumber: 150, items: [], hasMore: false, nextCursor: null };
    },
  };

  const sync = new YadinSyncManager(api, db, { maxRetries: 1, baseDelayMs: 1, sleep: async () => {} });
  const repaired = await sync.syncGlobalVocabulary();
  assert.equal(repaired.updated, true);
  assert.equal(snapshotCalls, 1);

  // Even when a concept legitimately has null priorityStage after a verified snapshot, next sync must not loop
  const next = await sync.syncGlobalVocabulary();
  assert.equal(next.updated, false);
  assert.equal(snapshotCalls, 1);

  // Empty library must also short-circuit without downloading
  const emptyDb = createMemoryDb([], {
    global_vocab_revision: 150,
    global_complete_snapshot_rev: 150,
    global_priority_stage_rev: 0,
    global_relations_synced_rev: 150,
    global_relations_synced_count: 0,
    global_fa_metadata_rev: 150,
  });
  let emptySnapshotCalls = 0;
  const emptySync = new YadinSyncManager(
    {
      async vocabularyManifest() {
        return { revisionNumber: 150, conceptCount: 0, relationsCount: 0 };
      },
      async vocabularySnapshot() {
        emptySnapshotCalls += 1;
        return { revisionNumber: 150, categories: [], hasMore: false, nextCursor: null, items: [] };
      },
    },
    emptyDb,
    { maxRetries: 1, baseDelayMs: 1, sleep: async () => {} }
  );
  const emptyRes = await emptySync.syncGlobalVocabulary();
  assert.equal(emptyRes.updated, false);
  assert.equal(emptySnapshotCalls, 0);
});

