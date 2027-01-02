/**
 * IndexedDB offline cache & user-scoped local persistence for Yadin Web.
 * Global vocabulary is shared across accounts on the device;
 * all personal records are strictly keyed and indexed by userId to guarantee isolation.
 */

const DB_NAME = 'yadin_web_v1';
const DB_VERSION = 5;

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

function isPracticedLearningRow(row) {
  if (!row) return false;
  return Boolean(
    row.lastReviewedDay
    || (row.stage && row.stage !== 'DAILY')
    || Number(row.sm2Repetitions || 0) > 0
    || Number(row.fsrsReps || 0) > 0
    || Number(row.fsrsLapses || 0) > 0
  );
}

function isModifiedDifficultyRow(row) {
  if (!row) return false;
  const diff = String(row.currentDifficulty || row.current || 'EASY').toUpperCase();
  return Boolean(
    diff !== 'EASY'
    || Number(row.consecutiveCorrect || 0) > 0
    || Number(row.consecutiveWrong || 0) > 0
    || Boolean(row.hasReachedVeryHard)
  );
}

function migrateLegacyStatesToUserCardStates(tx) {
  const names = tx.objectStoreNames;
  if (!names.contains('userCardStates')) return;
  const ucsStore = tx.objectStore('userCardStates');
  const hasLs = names.contains('learningStates');
  const hasDs = names.contains('difficultyStates');
  if (!hasLs && !hasDs) return;

  const lsRows = [];
  const dsRows = [];
  const ucsMap = new Map();

  const runMerge = () => {
    const lsByKey = new Map();
    for (const r of lsRows) {
      if (r && r.scopedKey && isPracticedLearningRow(r)) {
        lsByKey.set(r.scopedKey, r);
      }
    }
    const dsByKey = new Map();
    for (const r of dsRows) {
      if (r && r.scopedKey && isModifiedDifficultyRow(r)) {
        dsByKey.set(r.scopedKey, r);
      }
    }
    const keys = new Set([...lsByKey.keys(), ...dsByKey.keys()]);
    for (const scopedKey of keys) {
      if (ucsMap.has(scopedKey)) continue;
      const ls = lsByKey.get(scopedKey) || null;
      const ds = dsByKey.get(scopedKey) || null;
      const base = ls || ds;
      if (!base || !base.userId || !base.conceptId || !base.direction) continue;
      const dir = String(base.direction).toUpperCase() === 'REVERSE' ? 'REVERSE' : 'NORMAL';
      const diff = String(ds?.currentDifficulty || ds?.current || 'EASY').toUpperCase();
      ucsStore.put({
        id: ls?.id || ds?.id || `${base.conceptId}:${dir}`,
        scopedKey,
        userId: base.userId,
        conceptId: base.conceptId,
        direction: dir,
        promptLanguage: dir === 'REVERSE' ? 'fa' : 'es',
        targetLanguage: dir === 'REVERSE' ? 'es' : 'fa',
        stage: ls?.stage || 'DAILY',
        nextReviewDay: ls?.nextReviewDay || null,
        lastReviewedDay: ls?.lastReviewedDay || null,
        sm2Repetitions: Number(ls?.sm2Repetitions || 0),
        sm2EasinessFactor: Number(ls?.sm2EasinessFactor ?? 2.5),
        sm2IntervalDays: Number(ls?.sm2IntervalDays || 0),
        fsrsStability: Number(ls?.fsrsStability || 0),
        fsrsDifficulty: Number(ls?.fsrsDifficulty ?? 5),
        fsrsReps: Number(ls?.fsrsReps || 0),
        fsrsLapses: Number(ls?.fsrsLapses || 0),
        fsrsState: Number(ls?.fsrsState || 0),
        difficulty: diff,
        difficultyConsecutiveCorrect: Number(ds?.consecutiveCorrect || 0),
        difficultyConsecutiveWrong: Number(ds?.consecutiveWrong || 0),
        hasReachedVeryHard: Boolean(ds?.hasReachedVeryHard) || diff === 'VERY_HARD',
        totalReviews: Number(ls?.fsrsReps || ls?.sm2Repetitions || 0),
        totalCorrect: 0,
        lapses: Number(ls?.fsrsLapses || 0),
        lastAttemptAt: Number(ls?.clientUpdatedAt || ds?.clientUpdatedAt || 0),
        rev: Number(ls?.version || ds?.version || 1),
        version: Number(ls?.version || ds?.version || 1),
        clientUpdatedAt: Number(ls?.clientUpdatedAt || ds?.clientUpdatedAt || 0),
        deletedAt: null,
      });
    }
  };

  let pending = 1 + (hasLs ? 1 : 0) + (hasDs ? 1 : 0);
  const done = () => {
    pending -= 1;
    if (pending === 0) runMerge();
  };

  const ucsReq = ucsStore.getAll();
  ucsReq.onsuccess = () => {
    for (const r of (ucsReq.result || [])) {
      if (r?.scopedKey) ucsMap.set(r.scopedKey, r);
    }
    done();
  };
  ucsReq.onerror = done;

  if (hasLs) {
    const lsReq = tx.objectStore('learningStates').getAll();
    lsReq.onsuccess = () => {
      lsRows.push(...(lsReq.result || []));
      done();
    };
    lsReq.onerror = done;
  }
  if (hasDs) {
    const dsReq = tx.objectStore('difficultyStates').getAll();
    dsReq.onsuccess = () => {
      dsRows.push(...(dsReq.result || []));
      done();
    };
    dsReq.onerror = done;
  }
}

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
        const tx = ev.target.transaction;
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('globalCategories')) {
          db.createObjectStore('globalCategories', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('globalConcepts')) {
          db.createObjectStore('globalConcepts', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('globalTranslations')) {
          db.createObjectStore('globalTranslations', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('catalogIdAliases')) {
          db.createObjectStore('catalogIdAliases', { keyPath: 'legacyId' });
        }
        for (const name of USER_SCOPED_STORES) {
          if (!db.objectStoreNames.contains(name)) {
            const store = db.createObjectStore(name, { keyPath: 'scopedKey' });
            store.createIndex('byUser', 'userId', { unique: false });
          }
        }
        if ((ev.oldVersion || 0) < 5 && tx) {
          migrateLegacyStatesToUserCardStates(tx);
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

  async getAllGlobalTranslations() {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const req = db.transaction('globalTranslations', 'readonly').objectStore('globalTranslations').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async putGlobalTranslationsBatch(translations) {
    await this._tx(['globalTranslations'], 'readwrite', (tx) => {
      const store = tx.objectStore('globalTranslations');
      for (const t of translations) {
        if (t?.id) store.put(t);
      }
    });
  }

  async getAllCatalogIdAliases() {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const req = db.transaction('catalogIdAliases', 'readonly').objectStore('catalogIdAliases').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async putCatalogIdAliasesBatch(aliases) {
    await this._tx(['catalogIdAliases'], 'readwrite', (tx) => {
      const store = tx.objectStore('catalogIdAliases');
      for (const a of aliases) {
        if (a?.legacyId && a?.canonicalId) store.put(a);
      }
    });
  }

  async deleteGlobalConcept(id) {
    await this._tx(['globalConcepts'], 'readwrite', (tx) => {
      tx.objectStore('globalConcepts').delete(id);
    });
  }

  async clearGlobalConcepts() {
    await this._tx(['globalConcepts', 'globalCategories', 'globalTranslations', 'catalogIdAliases'], 'readwrite', (tx) => {
      tx.objectStore('globalConcepts').clear();
      tx.objectStore('globalCategories').clear();
      tx.objectStore('globalTranslations').clear();
      tx.objectStore('catalogIdAliases').clear();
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
