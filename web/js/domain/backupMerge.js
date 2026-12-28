/**
 * Pure helper utilities for Web backup restore guards and personal-word edit preservation.
 * Keeps `main.js` and `views.js` focused while making integrity rules unit-testable.
 */

function toSafeMillis(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsedNum = Number(value);
    if (Number.isFinite(parsedNum) && parsedNum > 0) return parsedNum;
    const parsedDate = Date.parse(value);
    if (Number.isFinite(parsedDate) && parsedDate > 0) return parsedDate;
  }
  return 0;
}

function toSafeIsoDay(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

function toSafeNumber(value, fallback, { min = -Infinity, max = Infinity } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Prevents older backup snapshots from blindly overwriting newer local study progress.
 * Returns true if `incoming` should replace `existing`, false if `existing` is strictly newer.
 */
export function shouldApplyBackupProgressRecord(existing, incoming) {
  if (!existing) return true;
  if (!incoming) return false;

  const existingRev = Number(existing.rev);
  const incomingRev = Number(incoming.rev);
  if (Number.isFinite(existingRev) && existingRev > 0 && Number.isFinite(incomingRev) && incomingRev > 0) {
    if (existingRev > incomingRev) return false;
    if (incomingRev > existingRev) return true;
  }

  const existingUpdatedAt = Math.max(
    toSafeMillis(existing.clientUpdatedAt),
    toSafeMillis(existing.updatedAt),
    toSafeMillis(existing.lastAttemptAt),
  );
  const incomingUpdatedAt = Math.max(
    toSafeMillis(incoming.clientUpdatedAt),
    toSafeMillis(incoming.updatedAt),
    toSafeMillis(incoming.lastAttemptAt),
  );
  if (existingUpdatedAt > 0 && incomingUpdatedAt > 0) {
    if (existingUpdatedAt > incomingUpdatedAt) return false;
    if (incomingUpdatedAt > existingUpdatedAt) return true;
  }

  const existingDay = toSafeIsoDay(existing.lastReviewedDay);
  const incomingDay = toSafeIsoDay(incoming.lastReviewedDay);
  if (existingDay && incomingDay && existingDay > incomingDay) {
    return false;
  }

  return true;
}

/**
 * Normalizes a `userCardStates` record from either Web v4 or Android v5 JSON backup format.
 */
export function normalizeUserCardStateBackupRecord(raw, generateId) {
  if (!raw || !raw.conceptId || !raw.direction) return null;
  const direction = String(raw.direction).toUpperCase() === 'REVERSE' ? 'REVERSE' : 'NORMAL';
  const targetLanguage = String(raw.targetLanguage || (direction === 'REVERSE' ? 'es' : 'fa')).trim()
    || (direction === 'REVERSE' ? 'es' : 'fa');
  const difficulty = String(raw.difficulty || raw.currentDifficulty || 'EASY').toUpperCase();
  const now = Date.now();
  const createdAt = toSafeMillis(raw.createdAt || raw.clientCreatedAt) || now;
  const updatedAt = toSafeMillis(raw.clientUpdatedAt || raw.updatedAt) || now;
  const id = String(raw.id || '').trim() || (typeof generateId === 'function' ? generateId() : `${raw.conceptId}:${direction}`);

  return {
    id,
    conceptId: String(raw.conceptId),
    direction,
    targetLanguage,
    stage: String(raw.stage || 'DAILY').toUpperCase(),
    nextReviewDay: raw.nextReviewDay || null,
    lastReviewedDay: raw.lastReviewedDay || null,
    sm2Repetitions: Math.trunc(toSafeNumber(raw.sm2Repetitions, 0, { min: 0 })),
    sm2EasinessFactor: toSafeNumber(raw.sm2EasinessFactor, 2.5, { min: 1.3 }),
    sm2IntervalDays: Math.trunc(toSafeNumber(raw.sm2IntervalDays, 0, { min: 0 })),
    fsrsStability: toSafeNumber(raw.fsrsStability, 0, { min: 0 }),
    fsrsDifficulty: toSafeNumber(raw.fsrsDifficulty, 5.0, { min: 1.0, max: 10.0 }),
    fsrsReps: Math.trunc(toSafeNumber(raw.fsrsReps, 0, { min: 0 })),
    fsrsLapses: Math.trunc(toSafeNumber(raw.fsrsLapses, 0, { min: 0 })),
    fsrsState: Math.trunc(toSafeNumber(raw.fsrsState, 0, { min: 0 })),
    difficulty,
    difficultyConsecutiveCorrect: Math.trunc(toSafeNumber(raw.difficultyConsecutiveCorrect, 0, { min: 0 })),
    difficultyConsecutiveWrong: Math.trunc(toSafeNumber(raw.difficultyConsecutiveWrong, 0, { min: 0 })),
    hasReachedVeryHard: Boolean(raw.hasReachedVeryHard) || difficulty === 'VERY_HARD',
    totalReviews: Math.trunc(toSafeNumber(raw.totalReviews, 0, { min: 0 })),
    totalCorrect: Math.trunc(toSafeNumber(raw.totalCorrect, 0, { min: 0 })),
    lapses: Math.trunc(toSafeNumber(raw.lapses, 0, { min: 0 })),
    lastAttemptAt: toSafeMillis(raw.lastAttemptAt),
    lastDeviceId: typeof raw.lastDeviceId === 'string' ? raw.lastDeviceId : '',
    rev: Math.trunc(toSafeNumber(raw.rev, 1, { min: 1 })),
    clientUpdatedAt: updatedAt,
    createdAt,
    updatedAt,
    deletedAt: raw.deletedAt ? (toSafeMillis(raw.deletedAt) || null) : null,
  };
}

export const DEFAULT_BACKUP_OPTIONS = Object.freeze({
  includeVocabulary: true,
  includeCategories: true,
  includeFocusWords: true,
  includeDifficulty: true,
  includeStreakAndProgress: true,
  includeReviewStats: true,
  includeProcessHistory: true,
  includeSettings: true,
});

export function normalizeBackupOptions(options) {
  const src = options && typeof options === 'object' ? options : {};
  return {
    includeVocabulary: src.includeVocabulary !== false,
    includeCategories: src.includeCategories !== false,
    includeFocusWords: src.includeFocusWords !== false,
    includeDifficulty: src.includeDifficulty !== false,
    includeStreakAndProgress: src.includeStreakAndProgress !== false,
    includeReviewStats: src.includeReviewStats !== false,
    includeProcessHistory: src.includeProcessHistory !== false,
    includeSettings: src.includeSettings !== false,
  };
}

export function isFullBackupOptions(options) {
  const norm = normalizeBackupOptions(options);
  return Object.values(norm).every(Boolean);
}

/**
 * Unwraps Android (`format: 'yadin-backup'`), FlashLearn (`payloads`/`payload`),
 * or native Web v4 backup JSON into a unified data object.
 */
export function unwrapBackupEnvelope(raw) {
  if (!raw || typeof raw !== 'object') return {};
  if (raw.format === 'yadin-backup' && raw.data && typeof raw.data === 'object') {
    return raw.data;
  }
  if (raw.data && typeof raw.data === 'object' && !raw.personalConcepts && !raw.learningStates) {
    return raw.data;
  }
  if (raw.payloads && typeof raw.payloads === 'object') {
    const merged = {};
    for (const part of Object.values(raw.payloads)) {
      if (part && typeof part === 'object') {
        Object.assign(merged, part);
      }
    }
    return merged;
  }
  if (Array.isArray(raw.payload)) {
    const key = String(raw.type || '').toUpperCase() === 'PROGRESS' ? 'learningStates' : 'concepts';
    return { [key]: raw.payload };
  }
  return raw;
}

/**
 * Applies selective BackupOptions filters when building a Web JSON backup,
 * matching Android BackupJsonExporter scope semantics.
 */
export function filterWebBackupPayloadByOptions(fullPayload, rawOptions) {
  const opts = normalizeBackupOptions(rawOptions);
  const src = fullPayload && typeof fullPayload === 'object' ? fullPayload : {};
  const out = {};

  if (opts.includeCategories || opts.includeVocabulary) {
    out.personalCategories = Array.isArray(src.personalCategories) ? src.personalCategories : [];
  }
  if (opts.includeVocabulary) {
    out.personalConcepts = Array.isArray(src.personalConcepts) ? src.personalConcepts : [];
    out.personalRelations = Array.isArray(src.personalRelations) ? src.personalRelations : [];
  }
  if (opts.includeFocusWords) {
    out.focusConcepts = Array.isArray(src.focusConcepts) ? src.focusConcepts : [];
  }
  if (opts.includeReviewStats) {
    out.learningStates = Array.isArray(src.learningStates) ? src.learningStates : [];
  }
  if (opts.includeDifficulty) {
    out.difficultyStates = Array.isArray(src.difficultyStates) ? src.difficultyStates : [];
  }
  if (opts.includeReviewStats || opts.includeDifficulty || opts.includeStreakAndProgress) {
    out.userCardStates = Array.isArray(src.userCardStates) ? src.userCardStates : [];
  }
  if (opts.includeProcessHistory || opts.includeStreakAndProgress) {
    out.reviewSessions = Array.isArray(src.reviewSessions) ? src.reviewSessions : [];
    out.reviewHistory = Array.isArray(src.reviewHistory) ? src.reviewHistory : [];
  }
  if (opts.includeProcessHistory) {
    out.reviewSessionItems = Array.isArray(src.reviewSessionItems) ? src.reviewSessionItems : [];
  }
  if (opts.includeSettings || opts.includeStreakAndProgress) {
    out.achievements = Array.isArray(src.achievements) ? src.achievements : [];
  }
  if (opts.includeSettings) {
    out.settings = Array.isArray(src.settings) ? src.settings : [];
    if (src.localPreferences && typeof src.localPreferences === 'object') {
      out.localPreferences = src.localPreferences;
    }
  }

  return out;
}

/**
 * Extracts normalized personal concepts from either Web `personalConcepts`
 * or Android (`concepts`, `contents`, `conceptCategories`, `persianConcepts`, `translations`).
 */
export function extractPersonalConceptsFromBackup(payload, categoryNameMap = new Map()) {
  const data = payload && typeof payload === 'object' ? payload : {};
  const result = [];
  const seenIds = new Set();

  const nativePersonal = Array.isArray(data.personalConcepts) ? data.personalConcepts : [];
  for (const pc of nativePersonal) {
    if (!pc || !pc.id || seenIds.has(pc.id)) continue;
    seenIds.add(pc.id);
    result.push(pc);
  }

  const androidConcepts = Array.isArray(data.concepts) ? data.concepts : [];
  if (androidConcepts.length === 0) return result;

  const contentsByConcept = new Map();
  for (const ct of (Array.isArray(data.contents) ? data.contents : [])) {
    if (!ct || !ct.conceptId || !ct.text) continue;
    if (!contentsByConcept.has(ct.conceptId)) contentsByConcept.set(ct.conceptId, []);
    contentsByConcept.get(ct.conceptId).push(ct);
  }

  const catsByConcept = new Map();
  for (const cc of (Array.isArray(data.conceptCategories) ? data.conceptCategories : [])) {
    if (!cc || !cc.conceptId || !cc.categoryId) continue;
    if (!catsByConcept.has(cc.conceptId)) catsByConcept.set(cc.conceptId, []);
    const arr = catsByConcept.get(cc.conceptId);
    if (!arr.includes(cc.categoryId)) arr.push(cc.categoryId);
  }

  const faById = new Map();
  for (const fa of (Array.isArray(data.persianConcepts) ? data.persianConcepts : [])) {
    if (fa && fa.id && fa.fullText) faById.set(fa.id, fa);
  }

  const translationsByEs = new Map();
  for (const tr of (Array.isArray(data.translations) ? data.translations : [])) {
    if (!tr || !tr.esId || !tr.faId || tr.deletedAt) continue;
    if (!translationsByEs.has(tr.esId)) translationsByEs.set(tr.esId, []);
    translationsByEs.get(tr.esId).push(tr);
  }

  for (const c of androidConcepts) {
    if (!c || !c.id || seenIds.has(c.id)) continue;
    if ((c.scope || 'personal') !== 'personal') continue;
    if ((c.languageCode || 'es') === 'fa') continue;
    if (c.deletedAt) continue;

    const rawContents = contentsByConcept.get(c.id) || [];
    const builtContents = rawContents.map((ct, idx) => {
      const lang = String(ct.languageCode || 'es').toLowerCase();
      return {
        id: ct.id || `${c.id}:${lang}:${idx}`,
        languageCode: lang,
        contentType: ct.contentType || (lang === 'fa' ? 'translation' : 'term'),
        text: ct.text,
        canonicalKey: ct.canonicalKey || String(ct.text).trim().toLowerCase(),
        note: ct.note || null,
        translationIndex: Number(ct.translationIndex ?? idx),
      };
    });

    if (!builtContents.some((ct) => ct.languageCode === 'es') && c.fullText) {
      builtContents.unshift({
        id: `${c.id}:es:0`,
        languageCode: 'es',
        contentType: 'term',
        text: c.fullText,
        canonicalKey: String(c.fullText).trim().toLowerCase(),
        note: null,
        translationIndex: 0,
      });
    }

    if (!builtContents.some((ct) => ct.languageCode === 'fa')) {
      const links = (translationsByEs.get(c.id) || []).slice().sort((a, b) => (a.faOrder ?? 0) - (b.faOrder ?? 0));
      for (let i = 0; i < links.length; i++) {
        const link = links[i];
        const faConcept = faById.get(link.faId);
        if (!faConcept?.fullText) continue;
        builtContents.push({
          id: link.id || `${c.id}:fa:${i}`,
          languageCode: 'fa',
          contentType: 'translation',
          text: faConcept.fullText,
          canonicalKey: String(faConcept.fullText).trim().toLowerCase(),
          note: link.note || null,
          translationIndex: Number(link.faOrder ?? i),
        });
      }
    }

    const catIds = [...(catsByConcept.get(c.id) || [])];
    if (c.categoryId && !catIds.includes(c.categoryId)) {
      catIds.unshift(c.categoryId);
    }
    const catNames = catIds.map((cid) => categoryNameMap.get(cid)).filter(Boolean);

    seenIds.add(c.id);
    result.push({
      id: c.id,
      scope: 'personal',
      entryType: c.entryType || 'WORD',
      defaultDifficulty: c.defaultDifficulty || 'EASY',
      grammarRole: c.grammarRole || null,
      isNegative: Boolean(c.isNegative),
      categoryId: c.categoryId || catIds[0] || null,
      categoryIds: catIds,
      categoryName: catNames[0] || null,
      categoryNames: catNames,
      active: c.active !== undefined ? Boolean(c.active) : true,
      clientCreatedAt: toSafeMillis(c.createdAt || c.clientCreatedAt) || Date.now(),
      clientUpdatedAt: toSafeMillis(c.updatedAt || c.clientUpdatedAt) || Date.now(),
      version: Number(c.version || 1),
      contents: builtContents,
    });
  }

  return result;
}

/**
 * Preserves any non-`es`/`fa` content rows from `existingContents` when editing a personal word.
 */
export function mergePersonalWordContents(existingContents, nextContents) {
  const incoming = Array.isArray(nextContents) ? [...nextContents] : [];
  const existing = Array.isArray(existingContents) ? existingContents : [];
  if (existing.length === 0) return incoming;

  const incomingNonCoreKeys = new Set(
    incoming
      .filter((c) => c && !['es', 'fa'].includes(String(c.languageCode || '').toLowerCase()))
      .map((c) => `${String(c.languageCode || '').toLowerCase()}|${String(c.contentType || '')}|${String(c.text || '')}|${c.translationIndex ?? 0}`),
  );

  for (const row of existing) {
    if (!row) continue;
    const lang = String(row.languageCode || '').toLowerCase();
    if (lang === 'es' || lang === 'fa') continue;
    const key = `${lang}|${String(row.contentType || '')}|${String(row.text || '')}|${row.translationIndex ?? 0}`;
    if (!incomingNonCoreKeys.has(key)) {
      incoming.push(row);
      incomingNonCoreKeys.add(key);
    }
  }

  return incoming;
}

/**
 * Preserves extra secondary categories when editing a personal word via the single-select category dropdown.
 */
export function mergePersonalWordCategoryIds(editingConcept, selectedPrimaryCatId) {
  const nextPrimary = selectedPrimaryCatId ? String(selectedPrimaryCatId) : null;
  if (!editingConcept) {
    return nextPrimary ? [nextPrimary] : [];
  }

  const prevIds = Array.isArray(editingConcept.categoryIds)
    ? editingConcept.categoryIds.filter(Boolean).map(String)
    : (editingConcept.categoryId ? [String(editingConcept.categoryId)] : []);
  const prevPrimary = editingConcept.categoryId ? String(editingConcept.categoryId) : (prevIds[0] || null);
  const extras = prevIds.filter((id) => id !== prevPrimary);

  const merged = [];
  if (nextPrimary) merged.push(nextPrimary);
  for (const id of extras) {
    if (!merged.includes(id)) merged.push(id);
  }
  return merged;
}
