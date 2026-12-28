import assert from 'node:assert/strict';
import test from 'node:test';
import { YadinSyncManager } from '../web/js/core/sync.js';

function makeInMemoryDb(initialMeta = {}, initialPending = null) {
  const meta = new Map(Object.entries(initialMeta));
  const records = new Map();
  let pending = initialPending ? [...initialPending] : [
    {
      operationId: '00000000-0000-4000-8000-000000000001',
      entityType: 'learning_state',
      entityId: 'offline-1',
      operation: 'upsert',
      payload: {
        conceptId: 'es-offline',
        direction: 'NORMAL',
        stage: 'WEEKLY',
        lastReviewedDay: '2026-12-28',
        clientUpdatedAt: 5000,
      },
    },
  ];
  return {
    meta,
    records,
    async getMeta(k, fallback = null) {
      return meta.has(k) ? meta.get(k) : fallback;
    },
    async setMeta(k, v) {
      meta.set(k, v);
    },
    async getUserRecord(store, uid, id) {
      return records.get(`${store}:${uid}:${id}`) || null;
    },
    async getUserRecords(store, uid) {
      const prefix = `${store}:${uid}:`;
      return [...records.entries()].filter(([k]) => k.startsWith(prefix)).map(([, v]) => v);
    },
    async putUserRecord(store, uid, id, value) {
      records.set(`${store}:${uid}:${id}`, value);
    },
    async putUserRecordsBatch(store, uid, items, keyFn) {
      for (const it of items) {
        records.set(`${store}:${uid}:${keyFn(it)}`, it);
      }
    },
    async deleteUserRecord(store, uid, id) {
      records.delete(`${store}:${uid}:${id}`);
    },
    async getPendingSyncOps() {
      return [...pending];
    },
    async removePendingSyncOps(_uid, opIds) {
      const drop = new Set(opIds);
      pending = pending.filter((op) => !drop.has(op.operationId));
    },
  };
}

for (const offlineDays of [16, 35, 95]) {
  test(`pullChanges recovers safely after ${offlineDays} days offline using real syncPersonalVocabulary`, async () => {
    const db = makeInMemoryDb({ 'sync_cursor:u1': 250 });
    const calls = [];
    let personalCatCalls = 0;
    let personalVocabCalls = 0;
    let settingsCalls = 0;

    const api = {
      async listMyCategories() {
        personalCatCalls++;
        return { items: [{ id: 'cat-1', name: 'سفر', scope: 'personal' }] };
      },
      async listPersonalVocabulary() {
        personalVocabCalls++;
        return { items: [{ id: 'pc-1', scope: 'personal', active: true, contents: [] }], hasMore: false, nextCursor: null };
      },
      async getSettings() {
        settingsCalls++;
        return { settings: { themeId: { value: 'dark', version: 2 } } };
      },
      async syncPull(cursor) {
        calls.push(cursor);
        if (calls.length === 1) {
          return {
            changes: [],
            nextCursor: '250',
            hasMore: false,
            cursorExpired: true,
            cursorExpiredReason: 'HISTORY_LOG_PRUNED',
            recommendedResetCursor: '0',
            serverTime: '2026-12-28T10:00:00Z',
          };
        }
        return {
          changes: [
            {
              seq: 100,
              entityType: 'review_history',
              entityId: `att-${offlineDays}`,
              operation: 'upsert',
              version: 1,
              payload: { reviewAttemptId: `att-${offlineDays}`, conceptId: 'es-1', direction: 'NORMAL', isCorrect: true },
            },
          ],
          nextCursor: '100',
          hasMore: false,
          cursorExpired: false,
          serverTime: '2026-12-28T10:00:01Z',
        };
      },
    };

    const mgr = new YadinSyncManager(api, db);
    const count = await mgr.pullChanges('u1');

    assert.deepEqual(calls, [250, 0]);
    assert.equal(personalCatCalls, 1);
    assert.equal(personalVocabCalls, 1);
    assert.equal(settingsCalls, 1);
    assert.equal(count, 1);
    assert.equal(await db.getMeta('sync_cursor:u1'), 100);
    assert.ok(await db.getMeta('sync_cursor_resync_at:u1'));
    assert.ok(await db.getUserRecord('personalConcepts', 'u1', 'pc-1'));
    assert.ok(await db.getUserRecord('reviewHistory', 'u1', `att-${offlineDays}`));
    // Pending offline ops remain untouched
    assert.equal((await db.getPendingSyncOps()).length, 1);
  });
}

test('pullChanges stops after one resync attempt even if server keeps returning cursorExpired', async () => {
  const db = makeInMemoryDb({ 'sync_cursor:u2': 50 });
  const calls = [];
  let vocabRefreshes = 0;
  const api = {
    async listMyCategories() { return { items: [] }; },
    async listPersonalVocabulary() { vocabRefreshes++; return { items: [], hasMore: false }; },
    async getSettings() { return { settings: {} }; },
    async syncPull(cursor) {
      calls.push(cursor);
      return {
        changes: [],
        nextCursor: String(cursor),
        hasMore: false,
        cursorExpired: true,
        recommendedResetCursor: '0',
      };
    },
  };
  const mgr = new YadinSyncManager(api, db);
  const count = await mgr.pullChanges('u2');
  assert.deepEqual(calls, [50, 0]);
  assert.equal(vocabRefreshes, 1);
  assert.equal(count, 0);
  assert.equal((await db.getPendingSyncOps()).length, 1);
});

test('syncAll pushes pending offline ops before recovering from cursorExpired pull', async () => {
  const db = makeInMemoryDb({ 'sync_cursor:u3': 500 });
  const order = [];
  let pullAttempt = 0;
  const api = {
    async syncPush(ops) {
      order.push(`push:${ops.length}`);
      return {
        results: ops.map((op, index) => ({
          index,
          operationId: op.operationId,
          entityType: op.entityType,
          entityId: op.entityId,
          status: 'applied',
          version: 2,
        })),
        prePushCursor: 500,
        latestCursor: 501,
      };
    },
    async syncPull(cursor) {
      pullAttempt++;
      order.push(`pull:${cursor}`);
      if (pullAttempt === 1) {
        return { changes: [], nextCursor: '501', hasMore: false, cursorExpired: true, recommendedResetCursor: '0' };
      }
      return { changes: [], nextCursor: '501', hasMore: false, cursorExpired: false };
    },
    async listMyCategories() { return { items: [] }; },
    async listPersonalVocabulary() { return { items: [], hasMore: false }; },
    async getSettings() { return { settings: {} }; },
  };
  const mgr = new YadinSyncManager(api, db);
  mgr.syncGlobalVocabulary = async () => ({ revision: 149, conceptCount: 1, updated: false });
  mgr.applyVocabularyCorrections = async () => ({ appliedTargets: 0, waitingForSync: 0 });

  const summary = await mgr.syncAll('u3');
  assert.equal(summary.pushed, 1);
  assert.equal(order[0], 'push:1');
  assert.equal(order[1], 'pull:501');
  assert.equal(order[2], 'pull:0');
  assert.equal((await db.getPendingSyncOps()).length, 0);
});

test('pullChanges preserves page-1 cursor and offline ops on mid-sync network failure, then resumes cleanly', async () => {
  const db = makeInMemoryDb({ 'sync_cursor:u4': 10 });
  let callIdx = 0;
  const api = {
    async syncPull(cursor) {
      callIdx++;
      if (callIdx === 1) {
        return {
          changes: [{ seq: 20, entityType: 'achievement', entityId: 'a1', operation: 'upsert', version: 1, payload: { achievementId: 'a1', progress: 1 } }],
          nextCursor: '20',
          hasMore: true,
          cursorExpired: false,
        };
      }
      if (callIdx === 2) {
        throw new TypeError('Failed to fetch');
      }
      assert.equal(cursor, 20);
      return {
        changes: [{ seq: 30, entityType: 'achievement', entityId: 'a2', operation: 'upsert', version: 1, payload: { achievementId: 'a2', progress: 2 } }],
        nextCursor: '30',
        hasMore: false,
        cursorExpired: false,
      };
    },
  };
  const mgr = new YadinSyncManager(api, db);

  await assert.rejects(() => mgr.pullChanges('u4'), /Failed to fetch/);
  assert.equal(await db.getMeta('sync_cursor:u4'), 20);
  assert.equal((await db.getPendingSyncOps()).length, 1);

  const resumedCount = await mgr.pullChanges('u4');
  assert.equal(resumedCount, 1);
  assert.equal(await db.getMeta('sync_cursor:u4'), 30);
  assert.ok(await db.getUserRecord('achievements', 'u4', 'a1'));
  assert.ok(await db.getUserRecord('achievements', 'u4', 'a2'));
});

test('repeated sync cycles with duplicate payloads stay idempotent and never downgrade practiced state', async () => {
  const db = makeInMemoryDb({ 'sync_cursor:u5': 0 });
  const practicedPayload = {
    conceptId: 'es-9',
    direction: 'NORMAL',
    stage: 'WEEKLY',
    lastReviewedDay: '2026-12-28',
    sm2Repetitions: 3,
    clientUpdatedAt: 9000,
  };
  const staleUntouchedPayload = {
    conceptId: 'es-9',
    direction: 'NORMAL',
    stage: 'DAILY',
    clientUpdatedAt: 10000,
  };
  const api = {
    async syncPull() {
      return {
        changes: [
          { seq: 5, entityType: 'learning_state', entityId: 'ls-9', operation: 'upsert', version: 2, payload: practicedPayload },
          { seq: 6, entityType: 'learning_state', entityId: 'ls-9', operation: 'upsert', version: 3, payload: staleUntouchedPayload },
        ],
        nextCursor: '6',
        hasMore: false,
        cursorExpired: false,
      };
    },
  };
  const mgr = new YadinSyncManager(api, db);
  for (let i = 0; i < 3; i++) {
    await mgr.pullChanges('u5');
  }
  const saved = await db.getUserRecord('learningStates', 'u5', 'es-9:NORMAL');
  assert.equal(saved.stage, 'WEEKLY');
  assert.equal(saved.sm2Repetitions, 3);
  assert.equal(await db.getMeta('sync_cursor:u5'), 6);
});
