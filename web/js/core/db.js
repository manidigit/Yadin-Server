/**
 * IndexedDB offline cache & user-scoped local persistence for Yadin Web.
 * Global vocabulary is shared across accounts on the device;
 * all personal records are strictly keyed and indexed by userId to guarantee isolation.
 */

const DB_NAME = 'yadin_web_v1';
const DB_VERSION = 4;

const USER_SCOPED_STORES = [
  'personalCategories',
  'personalConcepts',
  'focusConcepts',
  'personalRelations',
  'learningStates',
  'difficultyStates',
  'userCardStates',
  'reviewSessions',
  'reviewSessionItems',
  'reviewHistory',
  'achievements',
  'settings',
  'pendingOps',
];

export class YadinLocalDb {
  constructor() {
    this._dbPromise = null;
  }

  open() {
    if (this._dbPromise) return this._dbPromise;
    this._dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        this._dbPromise = null;
        reject(new Error('IndexedDB is unavailable in this environment'));
        return;
      }
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this._dbPromise = null;
        reject(err);
      };
      const timer = setTimeout(() => {
        fail(new Error('IndexedDB open timed out'));
      }, 8000);
      let req;
      try {
        req = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (e) {
        fail(e);
        return;
      }
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('globalCategories')) {
          db.createObjectStore('globalCategories', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('globalConcepts')) {
          db.createObjectStore('globalConcepts', { keyPath: 'id' });
        }
        for (const name of USER_SCOPED_STORES) {
          if (!db.objectStoreNames.contains(name)) {
            const store = db.createObjectStore(name, { keyPath: 'scopedKey' });
            store.createIndex('byUser', 'userId', { unique: false });
          }
        }
      };
      req.onblocked = () => {
        fail(new Error('IndexedDB upgrade blocked by another open tab'));
      };
      req.onsuccess = () => {
        if (settled) {
          try { req.result?.close?.(); } catch {}
          return;
        }
        settled = true;
        clearTimeout(timer);
        const db = req.result;
        db.onversionchange = () => {
          try { db.close(); } catch {}
          this._dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => fail(req.error || new Error('IndexedDB open failed'));
    });
    return this._dbPromise;
  }

  async _tx(storeNames, mode, fn) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeNames, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      try {
        result = fn(tx);
      } catch (e) {
        reject(e);
      }
    });
  }

  async getMeta(key, fallback = null) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('meta', 'readonly');
      const req = tx.objectStore('meta').get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : fallback);
      req.onerror = () => reject(req.error);
    });
  }

  async setMeta(key, value) {
    await this._tx(['meta'], 'readwrite', (tx) => {
      tx.objectStore('meta').put({ key, value });
    });
  }

  // ---- Global Vocabulary ----
  async getAllGlobalCategories() {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const req = db.transaction('globalCategories', 'readonly').objectStore('globalCategories').getAll();
      req.onsuccess = () => resolve((req.result || []).sort((a, b) => (a.sortOrder - b.sortOrder) || String(a.name).localeCompare(String(b.name))));
      req.onerror = () => reject(req.error);
    });
  }

  async putGlobalCategories(categories) {
    await this._tx(['globalCategories'], 'readwrite', (tx) => {
      const store = tx.objectStore('globalCategories');
      for (const c of categories) store.put({ ...c, scope: 'global' });
    });
  }

  async getAllGlobalConcepts() {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const req = db.transaction('globalConcepts', 'readonly').objectStore('globalConcepts').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async putGlobalConceptsBatch(concepts) {
    await this._tx(['globalConcepts'], 'readwrite', (tx) => {
      const store = tx.objectStore('globalConcepts');
      for (const c of concepts) store.put({ ...c, scope: 'global' });
    });
  }

  async deleteGlobalConcept(id) {
    await this._tx(['globalConcepts'], 'readwrite', (tx) => {
      tx.objectStore('globalConcepts').delete(id);
    });
  }

  async clearGlobalConcepts() {
    await this._tx(['globalConcepts', 'globalCategories'], 'readwrite', (tx) => {
      tx.objectStore('globalConcepts').clear();
      tx.objectStore('globalCategories').clear();
    });
  }

  // ---- Generic User-Scoped Helpers ----
  async getUserRecord(storeName, userId, recordKey) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const req = db.transaction(storeName, 'readonly').objectStore(storeName).get(`${userId}:${recordKey}`);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async getUserRecords(storeName, userId) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const idx = db.transaction(storeName, 'readonly').objectStore(storeName).index('byUser');
      const req = idx.getAll(IDBKeyRange.only(userId));
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async putUserRecord(storeName, userId, recordKey, data) {
    const scopedKey = `${userId}:${recordKey}`;
    const record = { ...data, userId, scopedKey };
    await this._tx([storeName], 'readwrite', (tx) => {
      tx.objectStore(storeName).put(record);
    });
    return record;
  }

  async putUserRecordsBatch(storeName, userId, items, keySelector) {
    await this._tx([storeName], 'readwrite', (tx) => {
      const store = tx.objectStore(storeName);
      for (const item of items) {
        const rk = keySelector(item);
        store.put({ ...item, userId, scopedKey: `${userId}:${rk}` });
      }
    });
  }

  async deleteUserRecord(storeName, userId, recordKey) {
    await this._tx([storeName], 'readwrite', (tx) => {
      tx.objectStore(storeName).delete(`${userId}:${recordKey}`);
    });
  }

  async clearUserStore(storeName, userId) {
    const rows = await this.getUserRecords(storeName, userId);
    if (rows.length === 0) return;
    await this._tx([storeName], 'readwrite', (tx) => {
      const store = tx.objectStore(storeName);
      for (const r of rows) store.delete(r.scopedKey);
    });
  }

  async deleteReviewSessionItemsForSession(userId, sessionId) {
    if (!userId || !sessionId) return;
    const rows = await this.getUserRecords('reviewSessionItems', userId);
    const matching = rows.filter((r) => r && r.sessionId === sessionId);
    if (matching.length === 0) return;
    await this._tx(['reviewSessionItems'], 'readwrite', (tx) => {
      const store = tx.objectStore('reviewSessionItems');
      for (const r of matching) store.delete(r.scopedKey);
    });
  }

  // ---- Pending Sync Operations ----
  async enqueueSyncOp(userId, op) {
    if (op.entityType === 'review_history') {
      return this.putUserRecord('pendingOps', userId, op.operationId, {
        ...op,
        queuedAt: Date.now(),
      });
    }

    const existingOps = await this.getUserRecords('pendingOps', userId);
    const matchesSameEntity = (item) => {
      if (item.entityType !== op.entityType) return false;
      if (item.entityId === op.entityId) return true;
      if (
        (op.entityType === 'learning_state' || op.entityType === 'difficulty_state' || op.entityType === 'user_card_state') &&
        op.payload?.conceptId &&
        op.payload?.direction &&
        item.payload?.conceptId === op.payload.conceptId &&
        item.payload?.direction === op.payload.direction
      ) {
        return true;
      }
      return false;
    };

    const duplicates = existingOps.filter(matchesSameEntity);
    let preservedBaseVersion = op.baseVersion ?? null;
    let preservedQueuedAt = Date.now();

    if (duplicates.length > 0) {
      duplicates.sort((a, b) => (a.queuedAt || 0) - (b.queuedAt || 0));
      const earliest = duplicates[0];
      if (earliest.baseVersion !== undefined) {
        preservedBaseVersion = earliest.baseVersion;
      }
      if (earliest.queuedAt) {
        preservedQueuedAt = earliest.queuedAt;
      }
    }

    const record = {
      ...op,
      baseVersion: preservedBaseVersion,
      queuedAt: preservedQueuedAt,
      userId,
      scopedKey: `${userId}:${op.operationId}`,
    };

    await this._tx(['pendingOps'], 'readwrite', (tx) => {
      const store = tx.objectStore('pendingOps');
      for (const old of duplicates) {
        store.delete(old.scopedKey);
      }
      store.put(record);
    });

    return record;
  }

  async getPendingSyncOps(userId) {
    const ops = await this.getUserRecords('pendingOps', userId);
    return ops.sort((a, b) => (a.queuedAt || 0) - (b.queuedAt || 0));
  }

  async removePendingSyncOps(userId, operationIds) {
    if (!operationIds || operationIds.length === 0) return;
    await this._tx(['pendingOps'], 'readwrite', (tx) => {
      const store = tx.objectStore('pendingOps');
      for (const id of operationIds) {
        store.delete(`${userId}:${id}`);
      }
    });
  }
}
