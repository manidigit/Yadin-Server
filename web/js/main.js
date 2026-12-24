/**
 * Main controller for Yadin Web application.
 * Manages auth lifecycle, IndexedDB hydration, two-way /api/v1 sync, theming,
 * keyboard shortcuts during study, and view rendering.
 */

import { clear, el, formatFaNumber, svgIcon } from './core/dom.js';
import { ApiError, YadinApiClient } from './core/api.js';
import { YadinLocalDb } from './core/db.js';
import { YadinSyncManager } from './core/sync.js';
import { indexLearningGroups, relatedScores } from './domain/learningGroups.js';
import { sectionOf, deduplicateConceptRelations } from './domain/relatedReview.js';
import { uuidV4 } from './domain/clock.js';
import { buildBilingualCatalogIndex } from './domain/bilingualReview.js';
import {
  mergePersonalWordContents,
  normalizeUserCardStateBackupRecord,
  shouldApplyBackupProgressRecord,
} from './domain/backupMerge.js';
import {
  canonicalKey,
  deduplicatePersianTranslations,
  parseVocabularyText,
} from './domain/vocabularyParser.js';
import {
  analyzeSpanishHeadword,
  formatPluralFormNote,
  isSpanishMasculineFemininePair,
  isSpanishPhrasePluralOf,
  mergeNotesWithPluralSupport,
  selectPreferredSpanishHeadwordFromStrings,
  spanishGenderPartnerCandidateKeys,
  spanishSingularCandidateKeys,
} from './domain/spanishMorphology.js';
import {
  buildReviewSession,
  computeDashboardStats,
  computePerfectQuizCount,
  DEFAULT_SETTINGS,
  evaluateAndQueueAchievements,
  extractConceptTexts,
  mergeSettings,
  recordReviewAnswer,
  resolveEffectiveAlgorithm,
  resolveEffectiveV5CutoverMode,
} from './core/reviewEngine.js';
import {
  buildAndroidTopInstallPill,
  buildBatchImportModal,
  buildCategoryManagerModal,
  buildDifficultyCalibrationModal,
  buildEditProfileModal,
  buildGlobalWordModal,
  buildLibraryAuditModal,
  buildLibraryFilterModal,
  buildPersonalWordModal,
  buildPromotePersonalToGlobalModal,
  buildWordDetailModal,
  filterConcepts,
  generateStrongPassword,
  renderHomeView,
  renderLibraryRows,
  renderLibraryView,
  renderLoginView,
  renderProgressView,
  renderSettingsView,
} from './ui/views.js';
import {
  renderReviewSetupView,
  renderSessionSummaryView,
  renderStudySessionView,
} from './ui/reviewViews.js';
import { buildAdminSubscriptionModal, renderAdminView } from './ui/adminView.js';
import {
  evaluateWebEntitlement,
  getRemainingDailyQuota,
  normalizeTimeZone,
} from './domain/subscriptionEntitlement.js';

const api = new YadinApiClient();
const db = new YadinLocalDb();
const syncManager = new YadinSyncManager(api, db);
let quizAutoAdvanceTimer = null;
let hasHydratedReviewSetup = false;
let lastMeRefreshMs = 0;
let loadingLocalSession = api.isAuthenticated();
let latestHydrateSeq = 0;

function deduplicateHistoryRecords(rows) {
  const seen = new Set();
  const deduped = [];
  for (const r of rows || []) {
    if (!r) continue;
    const key = r.reviewAttemptId || r.id;
    if (key) {
      const kStr = String(key);
      if (seen.has(kStr)) continue;
      seen.add(kStr);
    }
    deduped.push(r);
  }
  return deduped;
}

function clearQuizTimer() {
  if (quizAutoAdvanceTimer) {
    clearTimeout(quizAutoAdvanceTimer);
    quizAutoAdvanceTimer = null;
  }
}

const state = {
  route: 'home',
  user: api.getUser(),
  currentDeviceId: api.getDevice()?.id || null,
  loginBusy: false,
  loginError: null,
  authConfig: { googleEnabled: false, googleClientId: null },
  setupStatus: null,
  setupMode: false,
  setupBusy: false,
  setupError: null,
  setupResult: null,
  setupDraft: {
    bootstrapToken: '',
    username: 'admin',
    email: 'manidigit@gmail.com',
    displayName: 'مدیر یادین',
    password: generateStrongPassword(16),
    showPassword: true,
  },
  syncing: false,
  syncProgress: null,
  globalRevision: 0,
  pendingOpsCount: 0,
  androidAppVersion: null,
  androidAppVersionBusy: false,

  categories: [],
  globalConcepts: [],
  personalConcepts: [],
  allConcepts: [],
  learningMap: new Map(),
  difficultyMap: new Map(),
  userCardStateMap: new Map(),
  bilingualCatalog: null,
  bilingualCatalogKey: null,
  globalFaMetadata: [],
  globalFaMetadataRev: 0,
  focusMap: new Map(),
  personalRelations: [],
  relationsByConcept: new Map(),
  learningGroupsByConcept: new Map(),
  openDetailConceptId: null,
  historyRows: [],
  achievements: [],
  settings: { ...DEFAULT_SETTINGS },
  stats: computeDashboardStats({
    concepts: [],
    categories: [],
    learningMap: new Map(),
    difficultyMap: new Map(),
    historyRows: [],
    settings: DEFAULT_SETTINGS,
  }),
  progressChartDays: 7,

  reviewSetup: {
    reviewType: 'FSRS',
    practiceFilter: 'ALL',
    mode: 'FLASHCARD',
    direction: 'NORMAL',
    quizLevel: 'BEGINNER',
    scope: 'ALL',
    categoryId: 'ALL',
    entryTypeFilter: 'ALL',
    difficultyFilter: 'ALL',
    onlyFocused: false,
    freePracticeFocus: false,
    limit: 20,
  },
  activeSession: null,
  studyCardRevealed: false,
  currentQuizQuestion: null,
  lastSessionSummary: null,
  lastAutoPlayedKey: null,

  libraryFilter: {
    query: '',
    scope: 'ALL',
    categoryId: 'ALL',
    stage: 'ALL',
    entryType: 'ALL',
    onlyFocused: false,
    direction: 'NORMAL',
    difficulty: 'ALL',
    page: 1,
  },

  devices: [],
  adminUsers: [],
  adminUsersSubscriptionFilter: 'all',
  adminSubscriptionPolicy: null,
  adminSubscriptionPolicyBusy: false,
  adminMigrationPending: false,
  adminMigrationStatusKnown: false,
  adminMigrationError: null,
  adminMigrationBusy: false,
  adminSeedBusy: false,
  adminDrafts: [],
  adminDraftsMap: new Map(),
  adminDraftMeta: null,
  adminDraftsBusy: false,
  adminPublishBusy: false,
  adminStorageReport: null,
  adminStorageBusy: false,
  adminStorageError: null,
  adminOptimizationBusy: false,
  adminOptimizationResult: null,
  adminOptimizationError: null,
  adminPersianCatalog: null,
  adminPersianCatalogQuery: {
    q: '',
    classification: 'unclassified',
    stage: '',
    difficulty: '',
    ambiguity: 'all',
    cursor: 0,
    limit: 25,
  },
  adminPersianCatalogBusy: false,
  adminPersianCatalogError: null,
  adminPersianCatalogPreview: null,
  adminPersianCatalogEdits: {},
  adminPersianCatalogNote: '',

  subscriptionEntitlement: null,
  quotaTzState: null,
  subscriptionRefreshing: false,
  serverCutover: null,
  shadowStats: {
    questionsChecked: 0,
    v5AvailableCount: 0,
    v5FallbackCount: 0,
    multiEquivalentCount: 0,
    optionDiffCount: 0,
    seenItemIds: new Set(),
    lastMode: 'legacy',
    lastUpdatedAt: null,
  },
};

const appRoot = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const toastRoot = document.getElementById('toast-root');

function showToast(message, type = 'info') {
  const node = el('div', { className: `toast ${type}` }, message);
  toastRoot.appendChild(node);
  setTimeout(() => {
    node.remove();
  }, 3600);
}

function applyTheme(mode, themeId = 'gemini') {
  const m = String(mode || 'SYSTEM').toUpperCase();
  let resolved = 'light';
  if (m === 'DARK') resolved = 'dark';
  else if (m === 'SYSTEM' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    resolved = 'dark';
  }
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.palette = String(themeId || 'gemini').toLowerCase();
}

function openModal(contentNode) {
  clear(modalRoot);
  modalRoot.appendChild(contentNode);
  modalRoot.classList.add('open');
  modalRoot.setAttribute('aria-hidden', 'false');
}

const detailStack = [];
function closeModal() {
  const panel = modalRoot.firstElementChild;
  if (panel?.canLeave && !panel.canLeave()) return;
  if (state.openDetailConceptId && detailStack.length && state.route === 'study') {
    const previous = detailStack.pop();
    state.openDetailConceptId = previous.id;
    openModal(previous.panel);
    previous.scroll.forEach(([node, y]) => { node.scrollTop = y; });
    return;
  }
  detailStack.length = 0;
  panel?.restoreFocus?.();
  state.openDetailConceptId = null;
  modalRoot.classList.remove('open');
  modalRoot.setAttribute('aria-hidden', 'true');
  clear(modalRoot);
}

modalRoot.addEventListener('click', (e) => {
  if (e.target === modalRoot) closeModal();
});

function buildRelationsIndex(globalConcepts, personalConcepts, personalRelations) {
  const all = [...(personalConcepts || []), ...(globalConcepts || [])];
  const conceptById = new Map();
  for (const c of all) {
    if (c?.id) conceptById.set(c.id, c);
  }

  const textCache = new Map();
  function textsFor(concept) {
    if (!textCache.has(concept)) textCache.set(concept, extractConceptTexts(concept));
    return textCache.get(concept);
  }
  const relMap = new Map();
  const seenPerConcept = new Map();

  const pushEntry = (ownerId, entry) => {
    if (!ownerId) return;
    if (!relMap.has(ownerId)) {
      relMap.set(ownerId, []);
      seenPerConcept.set(ownerId, new Set());
    }
    const dedupKey = `${entry.sourceConceptId}|${entry.targetConceptId}|${entry.relationType}|${entry.source}`;
    const seen = seenPerConcept.get(ownerId);
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    relMap.get(ownerId).push(entry);
  };

  const addRelation = (rel, defaultSource) => {
    if (!rel || !rel.sourceConceptId || !rel.targetConceptId) return;
    if (rel.sourceConceptId === rel.targetConceptId) return;
    const srcConcept = conceptById.get(rel.sourceConceptId) || null;
    const dstConcept = conceptById.get(rel.targetConceptId) || null;
    if ((srcConcept && srcConcept.active === false) || (dstConcept && dstConcept.active === false)) return;

    const srcTexts = srcConcept ? textsFor(srcConcept) : { primaryEs: '', combinedFa: '' };
    const dstTexts = dstConcept ? textsFor(dstConcept) : { primaryEs: '', combinedFa: '' };
    const isBi = Boolean(rel.isBidirectional);
    const sourceTag = rel.source || defaultSource || 'SEED';

    pushEntry(rel.sourceConceptId, {
      id: rel.id,
      sourceConceptId: rel.sourceConceptId,
      targetConceptId: rel.targetConceptId,
      relatedConceptId: rel.targetConceptId,
      relatedConcept: dstConcept,
      relatedEs: dstTexts.primaryEs || rel.targetPrimaryEs || '',
      relatedFa: dstTexts.combinedFa || rel.targetPrimaryFa || '',
      relationType: rel.relationType || 'RELATED_TO',
      isBidirectional: isBi,
      isIncoming: false,
      confidence: Number(rel.confidence ?? 1.0),
      source: sourceTag,
      note: rel.note || null,
    });

    pushEntry(rel.targetConceptId, {
      id: rel.id,
      sourceConceptId: rel.sourceConceptId,
      targetConceptId: rel.targetConceptId,
      relatedConceptId: rel.sourceConceptId,
      relatedConcept: srcConcept,
      relatedEs: srcTexts.primaryEs || rel.sourcePrimaryEs || '',
      relatedFa: srcTexts.combinedFa || rel.sourcePrimaryFa || '',
      relationType: rel.relationType || 'RELATED_TO',
      isBidirectional: isBi,
      isIncoming: !isBi,
      confidence: Number(rel.confidence ?? 1.0),
      source: sourceTag,
      note: rel.note || null,
    });
  };

  for (const c of globalConcepts || []) {
    if (!c || c.active === false) continue;
    const rels = Array.isArray(c.relations) ? c.relations : [];
    for (const r of rels) {
      addRelation(r, r.source || 'SEED');
    }
  }

  for (const r of personalRelations || []) {
    addRelation(r, r.source || 'USER');
  }

  for (const [ownerId, list] of relMap.entries()) {
    const deduped = deduplicateConceptRelations(list);
    const rank = rel => Math.min(...(rel.displayLinks || [rel]).map(link => sectionOf(link.relationType)));
    deduped.sort((a, b) => {
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if ((a.source === 'USER') !== (b.source === 'USER')) return a.source === 'USER' ? -1 : 1;
      if (a.isIncoming !== b.isIncoming) return a.isIncoming ? 1 : -1;
      return String(a.relatedEs || '').localeCompare(String(b.relatedEs || ''));
    });
    relMap.set(ownerId, deduped);
  }

  return relMap;
}

function getBrowserTimeZone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz ? normalizeTimeZone(tz) : null;
  } catch {
    return null;
  }
}

function getQuotaTzMetaKey(userId) {
  return `quota_tz_state_${userId}`;
}

function sameTzState(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    a.activeTimeZone === b.activeTimeZone &&
    a.pendingTimeZone === b.pendingTimeZone &&
    a.holdUntilDayInActive === b.holdUntilDayInActive
  );
}

function computeEntitlementFromState() {
  if (!state.user) {
    state.subscriptionEntitlement = null;
    return null;
  }
  const anchors = api.getVerificationAnchors();
  const ent = evaluateWebEntitlement(state.user, {
    lastVerifiedServerMs: anchors.lastVerifiedServerMs,
    lastVerifiedClientMs: anchors.lastVerifiedClientMs,
    savedTzState: state.quotaTzState,
    policyOverride: state.user?.subscription?.policy || state.adminSubscriptionPolicy || null,
  });
  state.subscriptionEntitlement = ent;
  if (ent?.nextTzState && !sameTzState(state.quotaTzState, ent.nextTzState)) {
    state.quotaTzState = ent.nextTzState;
    if (state.user?.id) {
      db.setMeta(getQuotaTzMetaKey(state.user.id), ent.nextTzState).catch(() => {});
    }
  }
  return ent;
}

async function syncInitialBrowserTimeZoneIfMissing() {
  const user = state.user;
  if (!user?.id || !user.subscription) return;
  if (user.subscription.timeZone) return;
  const browserTz = getBrowserTimeZone();
  if (!browserTz) return;
  try {
    const res = await api.updateTimeZone(browserTz);
    if (res?.user) {
      state.user = res.user;
      computeEntitlementFromState();
      render();
    }
  } catch {
    // Non-critical; keep UTC fallback cleanly
  }
}

async function hydrateFromLocalDb(reuseLibrary = false) {
  const userId = state.user?.id;
  if (!userId) return;
  const myHydrateSeq = ++latestHydrateSeq;

  const [
    globalCats,
    globalConcepts,
    personalCats,
    personalConcepts,
    focusRows,
    personalRelationRows,
    learningRows,
    difficultyRows,
    userCardStateRows,
    historyRows,
    achievementRows,
    settingRows,
    pendingOps,
    globalRev,
    savedTzState,
    globalFaMetadata,
    globalFaMetadataRev,
  ] = await Promise.all([
    db.getAllGlobalCategories(),
    reuseLibrary ? state.globalConcepts : db.getAllGlobalConcepts(),
    db.getUserRecords('personalCategories', userId),
    db.getUserRecords('personalConcepts', userId),
    db.getUserRecords('focusConcepts', userId),
    db.getUserRecords('personalRelations', userId),
    db.getUserRecords('learningStates', userId),
    db.getUserRecords('difficultyStates', userId),
    db.getUserRecords('userCardStates', userId).catch(() => []),
    db.getUserRecords('reviewHistory', userId),
    db.getUserRecords('achievements', userId),
    db.getUserRecords('settings', userId),
    db.getPendingSyncOps(userId),
    db.getMeta('global_vocab_revision', 0),
    db.getMeta(getQuotaTzMetaKey(userId), null),
    db.getMeta('global_fa_metadata', []),
    db.getMeta('global_fa_metadata_rev', 0),
  ]);

  if (state.user?.id !== userId || myHydrateSeq !== latestHydrateSeq) return;
  if (reuseLibrary && Number(globalRev) !== state.globalRevision) return hydrateFromLocalDb();
  state.globalRevision = Number(globalRev || 0);
  state.globalFaMetadata = Array.isArray(globalFaMetadata) ? globalFaMetadata : [];
  state.globalFaMetadataRev = Number(globalFaMetadataRev || 0);
  state.pendingOpsCount = pendingOps.length;
  state.quotaTzState = savedTzState || null;
  state.categories = [...globalCats, ...personalCats];
  state.globalConcepts = globalConcepts;
  state.personalConcepts = personalConcepts;
  state.allConcepts = [...personalConcepts, ...globalConcepts];
  state.bilingualCatalog = null;
  state.bilingualCatalogKey = null;

  const fMap = new Map();
  for (const r of focusRows) {
    if (r && r.conceptId && r.isFocused !== false) {
      fMap.set(r.conceptId, r);
    }
  }
  state.focusMap = fMap;
  state.personalRelations = personalRelationRows || [];
  state.relationsByConcept = buildRelationsIndex(globalConcepts, personalConcepts, state.personalRelations);
  if (!reuseLibrary) state.learningGroupsByConcept = indexLearningGroups(globalConcepts);

  const lMap = new Map();
  for (const r of learningRows) lMap.set(`${r.conceptId}:${r.direction}`, r);
  state.learningMap = lMap;

  const dMap = new Map();
  for (const r of difficultyRows) dMap.set(`${r.conceptId}:${r.direction}`, r);
  state.difficultyMap = dMap;

  const ucsMap = new Map();
  for (const r of (userCardStateRows || [])) {
    if (r && r.conceptId && r.direction) {
      ucsMap.set(`${r.conceptId}:${r.direction}`, r);
    }
  }
  state.userCardStateMap = ucsMap;

  state.historyRows = deduplicateHistoryRecords(historyRows);
  state.achievements = achievementRows;
  state.settings = mergeSettings(settingRows);
  applyTheme(state.settings.themeMode, state.settings.themeId);

  state.reviewSetup.direction = state.settings.defaultDirection || 'NORMAL';
  if (!hasHydratedReviewSetup) {
    state.reviewSetup.mode = state.settings.defaultMode || 'FLASHCARD';
    state.reviewSetup.quizLevel = state.settings.defaultQuizLevel || 'BEGINNER';
    state.reviewSetup.reviewType = state.settings.reviewAlgorithm === 'SM2'
      ? 'SM2'
      : state.settings.reviewAlgorithm === 'YADIN' ? 'DAILY' : 'FSRS';
    hasHydratedReviewSetup = true;
  }

  const v5Mode = resolveEffectiveV5CutoverMode(state.settings, state.serverCutover);
  const activeBilingualCatalog = ensureBilingualCatalog(v5Mode);
  state.stats = computeDashboardStats({
    concepts: state.allConcepts,
    categories: state.categories,
    learningMap: state.learningMap,
    difficultyMap: state.difficultyMap,
    historyRows: state.historyRows,
    settings: state.settings,
    focusMap: state.focusMap,
    bilingualCatalog: activeBilingualCatalog,
    currentUserId: state.user?.id ?? null,
    v5CutoverMode: v5Mode,
    serverCutover: state.serverCutover || null,
  });

  computeEntitlementFromState();
}

function ensureBilingualCatalog(effectiveMode = resolveEffectiveV5CutoverMode(state.settings, state.serverCutover)) {
  if (effectiveMode === 'legacy') {
    return null;
  }
  const faMetaList = Array.isArray(state.globalFaMetadata) ? state.globalFaMetadata : [];
  const catKey = `${state.globalRevision}:${state.allConcepts.length}:${state.globalFaMetadataRev || 0}:${faMetaList.length}`;
  if (!state.bilingualCatalog || state.bilingualCatalogKey !== catKey) {
    state.bilingualCatalog = buildBilingualCatalogIndex(state.allConcepts, {
      catalogRevision: state.globalRevision,
      faMetadata: faMetaList,
    });
    state.bilingualCatalogKey = catKey;
  }
  return state.bilingualCatalog;
}

function refreshStatsForCutoverChange(previousMode) {
  const nextMode = resolveEffectiveV5CutoverMode(state.settings, state.serverCutover);
  if (nextMode === previousMode && (nextMode === 'legacy' || state.bilingualCatalog)) {
    return;
  }
  const activeBilingualCatalog = ensureBilingualCatalog(nextMode);
  if (state.allConcepts.length > 0 && state.user?.id) {
    state.stats = computeDashboardStats({
      concepts: state.allConcepts,
      categories: state.categories,
      learningMap: state.learningMap,
      difficultyMap: state.difficultyMap,
      historyRows: state.historyRows,
      settings: state.settings,
      focusMap: state.focusMap,
      bilingualCatalog: activeBilingualCatalog,
      currentUserId: state.user?.id ?? null,
      v5CutoverMode: nextMode,
      serverCutover: state.serverCutover || null,
    });
  }
}

async function reconcileAchievementsFromLocalDb({ pushIfChanged = false, extraSessionOverride = null, sessions = null } = {}) {
  const userId = state.user?.id;
  if (!userId || !state.stats) return { newlyUnlocked: [], updated: false };

  const [allSessions, pendingBefore] = await Promise.all([
    sessions ?? db.getUserRecords('reviewSessions', userId),
    db.getPendingSyncOps(userId),
  ]);
  const perfectQuizCount = computePerfectQuizCount(allSessions, state.historyRows, extraSessionOverride);
  const newlyUnlocked = await evaluateAndQueueAchievements({
    db,
    userId,
    stats: state.stats,
    perfectQuizCount,
    existingAchievements: state.achievements,
  });
  const [freshAchievements, pendingAfter] = await Promise.all([
    db.getUserRecords('achievements', userId),
    db.getPendingSyncOps(userId),
  ]);
  const updated = pendingAfter.length > pendingBefore.length || freshAchievements.length !== state.achievements.length;
  state.achievements = freshAchievements;
  state.pendingOpsCount = pendingAfter.length;

  if (pushIfChanged && updated) {
    syncManager.pushPendingOperations(userId)
      .then(() => hydrateFromLocalDb())
      .then(() => render())
      .catch(() => {});
  }
  return { newlyUnlocked, updated };
}

const actions = {
  rerender: () => render(),
  showToast: (msg, type = 'info') => showToast(msg, type),

  rerenderLibraryListOnly: () => {
    const card = document.getElementById('library-results-card');
    if (!card) return render();
    const filtered = filterConcepts(state);
    const pageSize = 40;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const page = Math.min(state.libraryFilter.page, totalPages);
    const slice = filtered.slice((page - 1) * pageSize, page * pageSize);
    clear(card);
    card.appendChild(renderLibraryRows({ state, actions }, slice, filtered.length, page, totalPages));
  },

  getCurrentEntitlement: () => computeEntitlementFromState(),

  refreshSubscriptionStatus: async ({ silent = false } = {}) => {
    if (!api.isAuthenticated() || !state.user?.id) return null;
    if (!silent) {
      state.subscriptionRefreshing = true;
      render();
    }
    try {
      const res = await api.me();
      lastMeRefreshMs = Date.now();
      if (res?.user) {
        state.user = res.user;
        state.currentDeviceId = res.device?.id || state.currentDeviceId;
      }
      const ent = computeEntitlementFromState();
      if (!silent) {
        showToast('وضعیت اشتراک به‌روزرسانی شد.', 'success');
      }
      return ent;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        api.clearSession();
        resetSessionState();
      } else if (!silent) {
        showToast(e instanceof ApiError ? e.message : 'بررسی وضعیت اشتراک ناموفق بود.', 'error');
      }
      return computeEntitlementFromState();
    } finally {
      if (!silent) state.subscriptionRefreshing = false;
      render();
    }
  },

  syncAccountTimeZone: async (timeZone) => {
    const cleanTz = normalizeTimeZone(timeZone);
    if (!api.isAuthenticated() || !state.user?.id) return;
    try {
      const res = await api.updateTimeZone(cleanTz);
      lastMeRefreshMs = Date.now();
      if (res?.user) {
        state.user = res.user;
      }
      computeEntitlementFromState();
      showToast(`منطقه زمانی حساب به ${cleanTz} تغییر یافت.`, 'success');
      render();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ثبت منطقه زمانی', 'error');
    }
  },

  navigate: (route) => {
    state.route = route;
    if (route === 'settings') {
      actions.loadDevices();
      if (Date.now() - lastMeRefreshMs > 10_000) {
        actions.refreshSubscriptionStatus({ silent: true });
      }
    }
    if (route === 'review-setup' && Date.now() - lastMeRefreshMs > 15_000) {
      actions.refreshSubscriptionStatus({ silent: true });
    }
    if (route === 'progress') {
      reconcileAchievementsFromLocalDb({ pushIfChanged: true })
        .then(({ updated }) => { if (updated) render(); })
        .catch(() => {});
    }
    if (route === 'library' && state.user?.role === 'admin') actions.loadAdminDrafts(false);
    if (route === 'admin' && state.user?.role === 'admin') {
      actions.loadAdminUsers(state.adminUsersSubscriptionFilter || 'all');
      actions.loadAdminSubscriptionPolicy();
      actions.loadAdminDrafts(false);
      actions.loadAndroidAppVersion();
    }
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  closeModal,

  toggleSetupMode: (enabled) => {
    state.setupMode = Boolean(enabled);
    state.setupError = null;
    if (state.setupMode && !state.setupDraft.password) {
      state.setupDraft.password = generateStrongPassword(16);
      state.setupDraft.showPassword = true;
    }
    render();
  },

  copyText: async (text, successMsg = 'کپی شد.') => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(String(text || ''));
        showToast(successMsg, 'success');
        return;
      }
    } catch {}
    showToast('لطفاً متن را به‌صورت دستی انتخاب و کپی کنید.', 'info');
  },

  runInitialSetup: async ({ bootstrapToken, username, email, displayName, password }) => {
    state.setupBusy = true;
    state.setupError = null;
    render();
    try {
      const res = await api.adminRunSetup(bootstrapToken, {
        username,
        email,
        displayName,
        password,
      });
      state.setupResult = {
        user: res.user,
        password,
        migrationsApplied: res.migrationsApplied || [],
      };
      state.setupStatus = {
        setupRequired: false,
        adminExists: true,
        migrationsReady: true,
        bootstrapEnabled: false,
      };
      state.setupDraft.bootstrapToken = '';
      showToast('دیتابیس آماده و حساب مدیر ساخته شد.', 'success');
    } catch (e) {
      state.setupError = e instanceof ApiError ? e.message : 'راه‌اندازی اولیه ناموفق بود.';
    } finally {
      state.setupBusy = false;
      render();
    }
  },

  loginFromSetupResult: async () => {
    if (!state.setupResult) return;
    const { user, password } = state.setupResult;
    const identifier = user.email || user.username;
    await actions.login(identifier, password, true);
    if (api.isAuthenticated()) {
      state.setupResult = null;
      state.setupMode = false;
      state.setupDraft.password = '';
      render();
    }
  },

  login: async (identifier, password, remember) => {
    state.loginBusy = true;
    state.loginError = null;
    render();
    try {
      const res = await api.login(identifier, password, remember);
      lastMeRefreshMs = Date.now();
      state.user = res.user;
      state.currentDeviceId = res.device?.id || null;
      state.route = 'home';
      await hydrateFromLocalDb();
      render();
      showToast('ورود با موفقیت انجام شد.', 'success');
      syncInitialBrowserTimeZoneIfMissing();
      void actions.syncNow({ startup: true });
      if (state.user?.role === 'admin') actions.loadAdminDrafts(false);
    } catch (e) {
      state.loginError = e instanceof ApiError ? e.message : 'ورود ناموفق بود.';
    } finally {
      state.loginBusy = false;
      render();
    }
  },

  loginWithGoogle: async (idToken, remember = true) => {
    if (!idToken || state.loginBusy) return;
    state.loginBusy = true;
    state.loginError = null;
    render();
    try {
      const res = await api.googleLogin(idToken, remember);
      lastMeRefreshMs = Date.now();
      state.user = res.user;
      state.currentDeviceId = res.device?.id || null;
      state.route = 'home';
      await hydrateFromLocalDb();
      render();
      showToast(
        res?.isNewUser
          ? 'حساب رایگان شما با گوگل ساخته شد و وارد شدید.'
          : 'ورود با گوگل با موفقیت انجام شد.',
        'success'
      );
      syncInitialBrowserTimeZoneIfMissing();
      void actions.syncNow({ startup: true });
      if (state.user?.role === 'admin') actions.loadAdminDrafts(false);
    } catch (e) {
      state.loginError = e instanceof ApiError ? e.message : 'ورود با گوگل ناموفق بود.';
    } finally {
      state.loginBusy = false;
      render();
    }
  },

  logout: async () => {
    try { await api.logout(); } catch {}
    try { window.google?.accounts?.id?.disableAutoSelect?.(); } catch {}
    resetSessionState();
    showToast('از حساب کاربری خارج شدید.');
    render();
    void loadAuthConfig();
  },

  logoutAll: async () => {
    if (!window.confirm('آیا می‌خواهید نشست تمام دستگاه‌های متصل به این حساب بسته شود؟')) return;
    try { await api.logoutAll(); } catch {}
    try { window.google?.accounts?.id?.disableAutoSelect?.(); } catch {}
    resetSessionState();
    showToast('نشست همه دستگاه‌ها باطل شد.');
    render();
    void loadAuthConfig();
  },

  syncNow: async ({ startup = false } = {}) => {
    if (!state.user?.id || state.syncing) return;
    const owner = state.user.id;
    const cache = startup ? {revision:state.globalRevision, concepts:state.globalConcepts} : null;
    const quiet = startup && state.allConcepts.length > 0;
    state.syncing = true;
    state.initialLoadFailed = false;
    state.libraryChecked = false;
    state.syncProgress = quiet ? null : { label: 'در حال بررسی و همگام‌سازی...', pct: 10 };
    render();
    try {
      // Login and boot already verified the session.
      if (!startup) try {
        const meRes = await api.me();
        lastMeRefreshMs = Date.now();
        if (meRes?.user) {
          state.user = meRes.user;
          state.currentDeviceId = meRes.device?.id || state.currentDeviceId;
          computeEntitlementFromState();
        }
      } catch (meErr) {
        if (meErr instanceof ApiError && meErr.status === 401) {
          throw meErr;
        }
      }

      const result = await syncManager.syncAll(state.user.id, ({ phase, loaded, total }) => {
        if (state.user?.id !== owner || quiet) return;
        if (phase === 'global_snapshot') {
          const pct = Math.min(95, Math.max(5, Math.round((loaded / Math.max(1, total)) * 90)));
          const label = `دریافت کلمات (${formatFaNumber(loaded)} از ${formatFaNumber(total)})`;
          state.syncProgress = { label, pct };
          const banner = document.getElementById('global-sync-progress-banner');
          if (banner) {
            const lbl = banner.querySelector('.sync-progress-label');
            const pEl = banner.querySelector('.sync-progress-pct');
            const fill = banner.querySelector('.sync-progress-fill');
            if (lbl) lbl.textContent = label;
            if (pEl) pEl.textContent = `${formatFaNumber(pct)}٪`;
            if (fill) fill.style.width = `${pct}%`;
          }
        } else if (phase === 'personal_sync') {
          const label = 'همگام‌سازی پیشرفت شخصی و تنظیمات...';
          state.syncProgress = { label, pct: 95 };
          const banner = document.getElementById('global-sync-progress-banner');
          if (banner) {
            const lbl = banner.querySelector('.sync-progress-label');
            const pEl = banner.querySelector('.sync-progress-pct');
            const fill = banner.querySelector('.sync-progress-fill');
            if (lbl) lbl.textContent = label;
            if (pEl) pEl.textContent = `${formatFaNumber(95)}٪`;
            if (fill) fill.style.width = '95%';
          }
        }
      }, cache);
      if (state.user?.id !== owner) return;
      const sameLibrary = cache && !result?.global?.updated && result?.global?.revision === cache.revision
        && !result?.partialErrors?.some(e => e.stage === 'global_vocabulary');
      await hydrateFromLocalDb(Boolean(sameLibrary));
      state.initialLoadFailed = !state.globalRevision && !state.allConcepts.length
        && (result?.skipped || result?.partialErrors?.some(e=>e.stage==='global_vocabulary'));
      state.libraryChecked = !state.initialLoadFailed;
      await reconcileAchievementsFromLocalDb({ pushIfChanged: !result?.skipped });
      if (!quiet && !state.initialLoadFailed && !result?.skipped && !result?.partialErrors?.length) {
        showToast('همگام‌سازی با سرور انجام شد.', 'success');
      }
    } catch (e) {
      state.initialLoadFailed = !state.globalRevision && !state.allConcepts.length;
      showToast(e instanceof ApiError ? e.message : 'خطا در همگام‌سازی با سرور', 'error');
    } finally {
      state.syncing = false;
      state.syncProgress = null;
      render();
    }
  },

  quickStartReview: (direction) => {
    state.reviewSetup.direction = direction;
    state.reviewSetup.mode = state.settings.defaultMode || 'FLASHCARD';
    state.reviewSetup.reviewType = state.settings.reviewAlgorithm === 'SM2'
      ? 'SM2'
      : state.settings.reviewAlgorithm === 'YADIN' ? 'DAILY' : 'FSRS';
    actions.startSession();
  },

  startFocusedReview: (freePractice = true) => {
    state.reviewSetup.onlyFocused = true;
    state.reviewSetup.freePracticeFocus = Boolean(freePractice);
    actions.startSession();
  },

  getEffectiveV5CutoverMode: () => resolveEffectiveV5CutoverMode(state.settings, state.serverCutover),

  recordShadowComparison: (itemId, shadowComparison) => {
    if (!itemId || !shadowComparison || shadowComparison.mode !== 'shadow') return;
    if (state.shadowStats.seenItemIds.has(itemId)) return;
    state.shadowStats.seenItemIds.add(itemId);
    state.shadowStats.questionsChecked += 1;
    if (shadowComparison.v5Available) state.shadowStats.v5AvailableCount += 1;
    if (shadowComparison.v5FallbackFlashcard) state.shadowStats.v5FallbackCount += 1;
    if ((shadowComparison.v5ValidAnswerCount || 0) > 1) state.shadowStats.multiEquivalentCount += 1;
    if (shadowComparison.v5Available && !shadowComparison.v5FallbackFlashcard && (shadowComparison.v5OptionCount || 0) !== 4) {
      state.shadowStats.optionDiffCount += 1;
    }
    state.shadowStats.lastMode = shadowComparison.mode || 'shadow';
    state.shadowStats.lastUpdatedAt = Date.now();
  },

  startSession: () => {
    const entitlement = computeEntitlementFromState();
    const v5Mode = resolveEffectiveV5CutoverMode(state.settings, state.serverCutover);
    const activeBilingualCatalog = ensureBilingualCatalog(v5Mode);
    const s = buildReviewSession({
      concepts: state.allConcepts,
      learningMap: state.learningMap,
      difficultyMap: state.difficultyMap,
      focusMap: state.focusMap,
      ...state.reviewSetup,
      categories: state.categories,
      achievements: state.achievements,
      relatedScores: (id) => relatedScores(id, state.relationsByConcept, state.learningGroupsByConcept),
      entitlement,
      historyRows: state.historyRows,
      v5CutoverMode: v5Mode,
      bilingualCatalog: activeBilingualCatalog,
      currentUserId: state.user?.id ?? null,
    });
    if (v5Mode === 'shadow' && Array.isArray(s.items)) {
      for (const sessionItem of s.items) {
        if (sessionItem?.quizQuestion?.shadowComparison) {
          actions.recordShadowComparison(sessionItem.id, sessionItem.quizQuestion.shadowComparison);
        }
      }
    }
    if (s.totalItems === 0) {
      if (s.stopReason === 'DAILY_QUOTA_REACHED') {
        const capNum = formatFaNumber(entitlement?.entitlements?.maxDailyReviews ?? 20);
        showToast(`سقف ${capNum} پاسخ روزانه حالت پایه تکمیل شده است.`, 'error');
      } else if (s.stopReason === 'STAGE_LOCKED_NO_NEW') {
        const maxStage = formatFaNumber(entitlement?.entitlements?.maxNewPublicStage ?? 3);
        showToast(`واژگان عمومی تازه بالای مرحله ${maxStage} نیازمند اشتراک فعال هستند.`, 'error');
      } else {
        showToast('واژه‌ای مطابق این فیلتر برای مرور وجود ندارد.', 'error');
      }
      return;
    }
    if (s.quizFallback) {
      showToast('گزینه گمراه‌کننده کافی برای آزمون ۴ گزینه‌ای یافت نشد؛ جلسه به‌صورت فلش‌کارت آغاز شد.', 'info');
    }
    state.activeSession = s;
    state.studyCardRevealed = false;
    state.currentQuizQuestion = null;
    state.route = 'study';
    render();
  },

  abandonSession: async () => {
    clearQuizTimer();
    const session = state.activeSession;
    if (session && state.user?.id && session.status === 'ACTIVE') {
      const existing = await db.getUserRecord('reviewSessions', state.user.id, session.id);
      if (existing) {
        const abandonedRecord = {
          ...existing,
          status: 'ABANDONED',
          endedAt: Date.now(),
          currentPosition: session.currentPosition ?? existing.currentPosition ?? 0,
        };
        await db.putUserRecord('reviewSessions', state.user.id, session.id, abandonedRecord);
        await db.deleteReviewSessionItemsForSession(state.user.id, session.id);
        await db.enqueueSyncOp(state.user.id, {
          operationId: uuidV4(),
          entityType: 'review_session',
          entityId: session.id,
          operation: 'upsert',
          baseVersion: existing.version ?? session.version ?? 0,
          payload: abandonedRecord,
        });
      }
    }
    state.activeSession = null;
    state.studyCardRevealed = false;
    state.currentQuizQuestion = null;
    state.route = 'home';
    await hydrateFromLocalDb();
    render();
    actions.syncNow();
  },

  submitStudyAnswer: async (rating, quizMeta = null) => {
    clearQuizTimer();
    const session = state.activeSession;
    if (!session || !state.user?.id) return;
    const item = session.items[session.currentPosition];
    if (!item) return;

    // Preserve card-display entitlement/quotaDay snapshot so mid-card expiry allows completing this single card atomically
    const fallbackEnt = computeEntitlementFromState();
    const itemQuotaDay = item.displayedQuotaDay || fallbackEnt?.quotaDay || session.quotaDay || null;
    const itemTier = item.displayedEntitlementTier
      || (fallbackEnt ? (fallbackEnt.isFullAccess === false ? 'BASIC' : 'FULL') : session.entitlementTier)
      || null;

    const concept = item.concept;
    const key = `${concept.id}:${session.direction}`;
    const res = await recordReviewAnswer({
      db,
      userId: state.user.id,
      session,
      sessionItem: item,
      concept,
      rating,
      existingLearning: state.learningMap.get(key) || null,
      existingDifficulty: state.difficultyMap.get(key) || null,
      settings: state.settings,
      quizMeta,
      quotaDay: itemQuotaDay,
      entitlementTier: itemTier,
    });

    state.learningMap.set(key, res.updatedLearning);
    state.difficultyMap.set(key, res.updatedDifficulty);
    if (res.userCardState) {
      state.userCardStateMap.set(key, res.userCardState);
    }
    const recKey = res.historyRecord?.reviewAttemptId || res.historyRecord?.id;
    const alreadyInHistory = recKey && state.historyRows.some((r) => (r.reviewAttemptId || r.id) === recKey);
    if (!alreadyInHistory) {
      state.historyRows.push(res.historyRecord);
    }
    session.results.push({ conceptId: concept.id, isCorrect: res.isCorrect });

    state.studyCardRevealed = false;
    state.currentQuizQuestion = null;

    const freshEnt = computeEntitlementFromState();
    const freshQuota = getRemainingDailyQuota(freshEnt, state.historyRows);
    const quotaExhaustedMidSession = !res.isFinished
      && freshEnt
      && freshEnt.isFullAccess === false
      && Number.isFinite(freshQuota.remaining)
      && freshQuota.remaining <= 0;

    if (quotaExhaustedMidSession) {
      const endTs = Date.now();
      session.status = 'COMPLETED';
      session.endedAt = endTs;
      const existingSess = await db.getUserRecord('reviewSessions', state.user.id, session.id);
      const completedRecord = {
        ...(existingSess || {
          id: session.id,
          startedAt: session.startedAt,
          reviewType: session.reviewType,
          mode: session.mode,
          direction: session.direction,
          quizLevel: session.quizLevel,
          totalItems: session.totalItems,
          version: session.version ?? 0,
        }),
        status: 'COMPLETED',
        endedAt: endTs,
        currentPosition: session.currentPosition,
      };
      await db.putUserRecord('reviewSessions', state.user.id, session.id, completedRecord);
      await db.deleteReviewSessionItemsForSession(state.user.id, session.id);
      await db.enqueueSyncOp(state.user.id, {
        operationId: uuidV4(),
        entityType: 'review_session',
        entityId: session.id,
        operation: 'upsert',
        baseVersion: existingSess?.version ?? session.version ?? 0,
        payload: completedRecord,
      });
    }

    if (res.isFinished || quotaExhaustedMidSession) {
      await hydrateFromLocalDb();
      const total = session.results.length;
      const correct = session.results.filter((r) => r.isCorrect).length;
      const { newlyUnlocked } = await reconcileAchievementsFromLocalDb({
        pushIfChanged: false,
        extraSessionOverride: { sessionId: session.id, total, correct },
      });

      state.lastSessionSummary = {
        total,
        correct,
        newlyUnlocked,
        endedEarlyReason: quotaExhaustedMidSession ? 'DAILY_QUOTA_REACHED' : null,
        dailyCap: quotaExhaustedMidSession ? freshQuota.limit : null,
      };
      state.activeSession = null;
      state.route = 'session-summary';
      await hydrateFromLocalDb();
      render();
      // Background sync push
      syncManager.pushPendingOperations(state.user.id)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
      return;
    }

    state.pendingOpsCount += 5;
    render();
  },

  selectQuizOption: (optionIndex) => {
    const q = state.currentQuizQuestion;
    if (!q || q.selectedIndex !== null) return;
    q.selectedIndex = optionIndex;
    render();

    clearQuizTimer();
    const autoSec = Number(state.settings.quizAutoAdvanceSeconds ?? 5);
    if (autoSec > 0) {
      quizAutoAdvanceTimer = setTimeout(() => {
        quizAutoAdvanceTimer = null;
        if (state.route === 'study' && state.currentQuizQuestion && state.currentQuizQuestion.selectedIndex !== null) {
          actions.advanceQuizNext();
        }
      }, autoSec * 1000);
    }
  },

  advanceQuizNext: async () => {
    clearQuizTimer();
    const q = state.currentQuizQuestion;
    if (!q || q.selectedIndex === null) return;
    const isCorrect = q.selectedIndex === q.correctIndex;
    await actions.submitStudyAnswer(isCorrect ? 'GOOD' : 'AGAIN', {
      options: q.options,
      selectedIndex: q.selectedIndex,
      correctIndex: q.correctIndex,
    });
  },

  openWordDetailModal: (concept) => {
    if (!concept) return;
    const panel = modalRoot.firstElementChild;
    if (state.route === 'study' && state.openDetailConceptId && panel) {
      detailStack.push({id: state.openDetailConceptId, panel,
        scroll: [panel, ...panel.querySelectorAll('*')].filter(n => n.scrollTop).map(n => [n, n.scrollTop])});
    }
    state.openDetailConceptId = concept.id;
    openModal(buildWordDetailModal({ state, actions }, concept));
  },

  openPersonalWordModal: (editingConcept) => {
    openModal(buildPersonalWordModal({ state, actions }, editingConcept));
  },

  openBatchImportModal: (options = {}) => {
    if (state.user?.role === 'admin' && (!Array.isArray(state.adminDrafts) || state.adminDrafts.length === 0)) {
      actions.loadAdminDrafts(false).catch(() => {});
    }
    openModal(buildBatchImportModal({ state, actions }, options));
  },

  openLibraryAuditModal: () => {
    if (state.user?.role === 'admin' && (!Array.isArray(state.adminDrafts) || state.adminDrafts.length === 0)) {
      actions.loadAdminDrafts(false).catch(() => {});
    }
    openModal(buildLibraryAuditModal({ state, actions }));
  },

  openPromotePersonalToGlobalModal: () => {
    if (state.user?.role !== 'admin') return;
    if (!Array.isArray(state.adminDrafts) || state.adminDrafts.length === 0) {
      actions.loadAdminDrafts(false).catch(() => {});
    }
    openModal(buildPromotePersonalToGlobalModal({ state, actions }));
  },

  openLibraryFilterModal: () => {
    openModal(buildLibraryFilterModal({ state, actions }));
  },

  openCategoryManagerModal: () => {
    openModal(buildCategoryManagerModal({ state, actions }));
  },

  openEditProfileModal: () => {
    openModal(buildEditProfileModal({ state, actions, api }));
  },

  refreshUserSession: (updatedUser) => {
    if (!updatedUser || !state.user) return;
    state.user = {
      ...state.user,
      ...updatedUser,
    };
    render();
  },

  openGlobalWordModal: (conceptOrDraft) => {
    if (state.user?.role !== 'admin') return;
    openModal(buildGlobalWordModal({ state, actions }, conceptOrDraft));
  },

  openDifficultyCalibrationModal: () => {
    if (state.user?.role !== 'admin') return;
    if (!Array.isArray(state.adminDrafts) || state.adminDrafts.length === 0) {
      actions.loadAdminDrafts(false).catch(() => {});
    }
    openModal(buildDifficultyCalibrationModal({ state, actions }));
  },

  stageDifficultyCalibrationBatch: async ({ items = [], onProgress = null }) => {
    if (state.user?.role !== 'admin') return;
    if (!Array.isArray(items) || items.length === 0) return;

    const payloads = items.map((it) => {
      const c = it.concept;
      const catIds = Array.isArray(c.categoryIds)
        ? c.categoryIds.filter(Boolean)
        : (c.categoryId ? [c.categoryId] : []);
      const contents = (Array.isArray(c.contents) ? c.contents : []).map((ct, idx) => ({
        id: ct.id || uuidV4(),
        languageCode: ct.languageCode || 'es',
        contentType: ct.contentType || (ct.languageCode === 'fa' ? 'translation' : 'term'),
        text: String(ct.text || '').trim(),
        canonicalKey: ct.canonicalKey || canonicalKey(ct.text || ''),
        note: ct.note ?? null,
        translationIndex: Number.isFinite(Number(ct.translationIndex)) ? Number(ct.translationIndex) : idx,
      })).filter((ct) => ct.text !== '');

      return {
        id: c.id,
        entryType: c.entryType || 'WORD',
        defaultDifficulty: it.toDifficulty,
        grammarRole: c.grammarRole || null,
        isNegative: Boolean(c.isNegative),
        categoryId: c.categoryId || catIds[0] || null,
        categoryIds: catIds,
        contents,
      };
    });

    const chunkSize = 400;
    let done = 0;
    try {
      for (let i = 0; i < payloads.length; i += chunkSize) {
        const chunk = payloads.slice(i, i + chunkSize);
        await api.adminStageVocabularyDraftsBatch(chunk);
        done += chunk.length;
        if (onProgress) onProgress(done, payloads.length);
      }
      await actions.loadAdminDrafts(false);
      closeModal();
      showToast(
        `${formatFaNumber(done)} تغییر سطح سختی با موفقیت در صف انتشار سرور ثبت شد. برای اعمال همگانی، دکمه «انتشار نسخه جدید» را بزنید.`,
        'success'
      );
    } catch (e) {
      showToast(
        e instanceof ApiError ? e.message : 'خطا در ارسال دسته‌ای تغییرات کالیبراسیون به صف سرور',
        'error'
      );
    }
  },

  promotePersonalToGlobalDrafts: async ({
    conceptIds = [],
    categoryId = null,
    duplicatePolicy = 'MERGE',
    deletePersonalAfter = false,
    onProgress = null,
  }) => {
    if (state.user?.role !== 'admin' || !state.user?.id) return;
    const userId = state.user.id;
    const selectedSet = new Set(conceptIds);
    if (selectedSet.size === 0) {
      showToast('لطفاً حداقل یک واژه شخصی را برای انتقال انتخاب کنید.', 'error');
      return;
    }

    const policy = ['MERGE', 'SKIP', 'SEPARATE'].includes(String(duplicatePolicy || '').toUpperCase())
      ? String(duplicatePolicy).toUpperCase()
      : 'MERGE';

    const globalCatSet = new Set(
      state.categories.filter((c) => c.scope !== 'personal').map((c) => c.id)
    );
    const fallbackGlobalCatId = categoryId && globalCatSet.has(categoryId) ? categoryId : null;

    const personalRows = (await db.getUserRecords('personalConcepts', userId))
      .filter((c) => c && c.active !== false && selectedSet.has(c.id));

    if (personalRows.length === 0) {
      showToast('هیچ واژه شخصی فعالی در فهرست انتخاب‌شده یافت نشد.', 'error');
      return;
    }

    // Build canonical Spanish lookup map of global concepts + currently staged upsert drafts
    const globalByKey = new Map();
    for (const c of state.allConcepts) {
      if (c?.scope === 'personal' || c?.active === false) continue;
      const { primaryEs } = extractConceptTexts(c);
      const key = canonicalKey(primaryEs);
      if (key && !globalByKey.has(key)) {
        globalByKey.set(key, { concept: c, isExistingGlobal: true });
      }
    }
    for (const d of (state.adminDrafts || [])) {
      if (d?.operation !== 'upsert' || !d.payload) continue;
      const { primaryEs } = extractConceptTexts(d.payload);
      const key = canonicalKey(primaryEs);
      if (key) {
        globalByKey.set(key, {
          concept: d.payload,
          isExistingGlobal: Boolean(d.isExistingGlobal),
        });
      }
    }

    const pendingDrafts = new Map();
    const skippedPersonalIds = [];
    let skipped = 0;

    for (const pc of personalRows) {
      const { esRows, faRows, primaryEs, allFaTexts } = extractConceptTexts(pc);
      const cKey = canonicalKey(primaryEs);
      const cleanTranslations = deduplicatePersianTranslations(allFaTexts);
      if (!cKey || cleanTranslations.length === 0) {
        skipped++;
        continue;
      }

      const personalNote = faRows.map((r) => r.note).filter(Boolean).join('\n').trim() || null;
      const pcGlobalCatIds = (Array.isArray(pc.categoryIds) ? pc.categoryIds : (pc.categoryId ? [pc.categoryId] : []))
        .filter((cid) => globalCatSet.has(cid));
      if (fallbackGlobalCatId && !pcGlobalCatIds.includes(fallbackGlobalCatId)) {
        pcGlobalCatIds.push(fallbackGlobalCatId);
      }

      if (policy === 'SKIP' && globalByKey.has(cKey)) {
        skipped++;
        skippedPersonalIds.push(pc.id);
        continue;
      }

      if (policy === 'MERGE' && globalByKey.has(cKey)) {
        const match = globalByKey.get(cKey);
        const target = match.concept;
        const existingContents = Array.isArray(target.contents) ? target.contents : [];
        const tEsRows = existingContents
          .filter((ct) => ct.languageCode === 'es')
          .map((ct) => ({ ...ct }));
        const tFaRows = existingContents
          .filter((ct) => ct.languageCode === 'fa')
          .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0))
          .map((ct) => ({ ...ct }));
        const tOtherRows = existingContents
          .filter((ct) => ct.languageCode !== 'es' && ct.languageCode !== 'fa')
          .map((ct) => ({ ...ct }));

        const existingFaKeys = new Set(tFaRows.map((r) => canonicalKey(r.text || '')));
        let changed = false;

        for (const tr of cleanTranslations) {
          const trKey = canonicalKey(tr);
          if (trKey && !existingFaKeys.has(trKey)) {
            existingFaKeys.add(trKey);
            tFaRows.push({
              languageCode: 'fa',
              contentType: 'translation',
              text: tr,
              note: null,
              translationIndex: tFaRows.length,
            });
            changed = true;
          }
        }

        if (personalNote && tFaRows.length > 0) {
          const curNote = String(tFaRows[0].note || '').trim();
          if (!curNote) {
            tFaRows[0].note = personalNote;
            changed = true;
          } else if (!curNote.includes(personalNote)) {
            tFaRows[0].note = `${curNote}\n${personalNote}`;
            changed = true;
          }
        }

        const existingCatIds = (Array.isArray(target.categoryIds)
          ? [...target.categoryIds]
          : (target.categoryId ? [target.categoryId] : []))
          .filter((cid) => globalCatSet.has(cid));
        for (const gcid of pcGlobalCatIds) {
          if (!existingCatIds.includes(gcid)) {
            existingCatIds.push(gcid);
            changed = true;
          }
        }

        if (!changed) {
          skipped++;
          skippedPersonalIds.push(pc.id);
          continue;
        }

        const finalEs = tEsRows.length > 0
          ? tEsRows.map((r, idx) => ({
              ...(r.id ? { id: r.id } : {}),
              languageCode: 'es',
              contentType: r.contentType || 'term',
              text: r.text,
              note: r.note || null,
              translationIndex: idx,
            }))
          : [{ languageCode: 'es', contentType: 'term', text: primaryEs, translationIndex: 0 }];

        const finalFa = tFaRows.map((r, idx) => ({
          ...(r.id ? { id: r.id } : {}),
          languageCode: 'fa',
          contentType: r.contentType || 'translation',
          text: r.text,
          note: r.note || null,
          translationIndex: idx,
        }));

        const finalOther = tOtherRows.map((r, idx) => ({
          ...(r.id ? { id: r.id } : {}),
          languageCode: r.languageCode,
          contentType: r.contentType || 'note',
          text: r.text,
          note: r.note || null,
          translationIndex: r.translationIndex ?? idx,
        }));

        const payload = {
          id: target.id,
          entryType: target.entryType || pc.entryType || 'WORD',
          defaultDifficulty: target.defaultDifficulty || pc.defaultDifficulty || 'MEDIUM',
          grammarRole: target.grammarRole || pc.grammarRole || null,
          isNegative: Boolean(target.isNegative || pc.isNegative),
          categoryId: existingCatIds[0] || null,
          categoryIds: existingCatIds,
          contents: [...finalEs, ...finalFa, ...finalOther],
        };

        globalByKey.set(cKey, { concept: payload, isExistingGlobal: match.isExistingGlobal });
        const existingPending = pendingDrafts.get(payload.id);
        if (existingPending) {
          existingPending.payload = payload;
          existingPending.sourcePersonalIds.push(pc.id);
        } else {
          pendingDrafts.set(payload.id, {
            payload,
            isNew: !match.isExistingGlobal,
            sourcePersonalIds: [pc.id],
          });
        }
        continue;
      }

      // Brand-new global concept draft — ALWAYS mint a fresh UUID so it never collides with private owner_user_id
      const freshGlobalId = uuidV4();
      const contents = [
        ...esRows.map((r, idx) => ({
          languageCode: 'es',
          contentType: r.contentType || 'term',
          text: r.text,
          translationIndex: idx,
        })),
        ...cleanTranslations.map((t, idx) => ({
          languageCode: 'fa',
          contentType: 'translation',
          text: t,
          note: idx === 0 ? personalNote : null,
          translationIndex: idx,
        })),
      ];

      const payload = {
        id: freshGlobalId,
        entryType: pc.entryType || 'WORD',
        defaultDifficulty: pc.defaultDifficulty || 'MEDIUM',
        grammarRole: pc.grammarRole || null,
        isNegative: Boolean(pc.isNegative),
        categoryId: pcGlobalCatIds[0] || null,
        categoryIds: pcGlobalCatIds,
        contents,
      };

      if (policy === 'MERGE' || policy === 'SKIP') {
        globalByKey.set(cKey, { concept: payload, isExistingGlobal: false });
      }
      pendingDrafts.set(freshGlobalId, {
        payload,
        isNew: true,
        sourcePersonalIds: [pc.id],
      });
    }

    const itemsToStage = Array.from(pendingDrafts.values());
    let added = 0;
    let merged = 0;
    let lastTotalCount = null;
    let errorMessage = null;
    const personalIdsToDelete = [];

    for (let i = 0; i < itemsToStage.length; i++) {
      const item = itemsToStage[i];
      if (typeof onProgress === 'function') {
        onProgress(i + 1, itemsToStage.length);
      }
      try {
        const res = await api.adminStageVocabularyDraft({
          operation: 'upsert',
          concept: item.payload,
        });
        if (res?.totalCount !== undefined) lastTotalCount = Number(res.totalCount);
        if (item.isNew) added++;
        else merged++;
        personalIdsToDelete.push(...item.sourcePersonalIds);
      } catch (e) {
        errorMessage = e instanceof ApiError ? e.message : 'خطا در ارسال به صف انتظار انتشار';
        break;
      }
    }

    // Optional cleanup of promoted personal copies (only those successfully staged or already identical)
    let deletedPersonalCount = 0;
    if (deletePersonalAfter && !errorMessage) {
      const allCleanIds = Array.from(new Set([...personalIdsToDelete, ...skippedPersonalIds]));
      for (const pid of allCleanIds) {
        const existing = await db.getUserRecord('personalConcepts', userId, pid);
        if (!existing) continue;
        await db.deleteUserRecord('personalConcepts', userId, pid);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'personal_concept',
          entityId: pid,
          operation: 'delete',
          baseVersion: existing.version ?? null,
          payload: { id: pid, active: false },
        });
        deletedPersonalCount++;
      }
    }

    await actions.loadAdminDrafts(false);
    await hydrateFromLocalDb();

    if (errorMessage) {
      const stagedSoFar = added + merged;
      showToast(
        stagedSoFar > 0
          ? `${formatFaNumber(stagedSoFar)} واژه به صف انتظار ارسال شد، اما خطا رخ داد: ${errorMessage}`
          : errorMessage,
        'error'
      );
      render();
      return;
    }

    closeModal();
    if (added === 0 && merged === 0 && deletedPersonalCount === 0) {
      showToast('همه واژگان انتخاب‌شده از قبل در کتابخانهٔ عمومی یا صف انتظار موجود بودند.', 'info');
    } else {
      const parts = [];
      if (added > 0) parts.push(`${formatFaNumber(added)} واژه جدید به صف انتظار اضافه شد`);
      if (merged > 0) parts.push(`${formatFaNumber(merged)} واژه عمومی برای ادغام در صف ثبت شد`);
      if (skipped > 0) parts.push(`${formatFaNumber(skipped)} مورد تکراری رد شد`);
      if (deletedPersonalCount > 0) parts.push(`${formatFaNumber(deletedPersonalCount)} نسخه شخصی پاک‌سازی شد`);
      const queueTotal = lastTotalCount ?? state.adminDrafts.length;
      showToast(`${parts.join('، ')} (کل صف: ${formatFaNumber(queueTotal)} تغییر).`, 'success');
    }

    render();
    if (deletedPersonalCount > 0) {
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    }
  },

  applyLibraryAuditPlan: async ({
    scope = 'PERSONAL',
    plan = null,
    onProgress = null,
  }) => {
    if (!state.user?.id || !plan) return;
    const userId = state.user.id;
    const isGlobalQueue = scope === 'GLOBAL_QUEUE' && state.user?.role === 'admin';
    const updates = Array.isArray(plan.updates) ? plan.updates : [];
    const deletes = Array.isArray(plan.deletes) ? plan.deletes : [];
    const dismissedIds = Array.isArray(plan.dismissedIds) ? plan.dismissedIds : [];
    const dismissedSignatures = Array.isArray(plan.dismissedSignatures) ? plan.dismissedSignatures : [];

    // Persist dismissed manual-review IDs & content signatures (Android parity)
    if (dismissedIds.length > 0 || dismissedSignatures.length > 0) {
      const settingsPatch = {};
      if (dismissedIds.length > 0) {
        const prevRaw = String(state.settings?.audit_dismissed_concept_ids || '');
        const mergedSet = new Set(prevRaw.split(',').map((s) => s.trim()).filter(Boolean));
        for (const id of dismissedIds) mergedSet.add(id);
        settingsPatch.audit_dismissed_concept_ids = Array.from(mergedSet).join(',');
      }
      if (dismissedSignatures.length > 0) {
        const prevSigRaw = String(state.settings?.audit_dismissed_signatures || '');
        const mergedSigSet = new Set(prevSigRaw.split(',').map((s) => s.trim()).filter(Boolean));
        for (const sig of dismissedSignatures) mergedSigSet.add(sig);
        settingsPatch.audit_dismissed_signatures = Array.from(mergedSigSet).join(',');
      }
      await actions.updateSettingPatch(settingsPatch, { silent: true });
    }

    const totalOps = updates.length + deletes.length;
    if (totalOps === 0) {
      closeModal();
      showToast(
        (dismissedIds.length > 0 || dismissedSignatures.length > 0)
          ? 'موارد انتخاب‌شده برای بازبینی آینده نادیده گرفته شدند.'
          : 'تغییری برای اعمال وجود نداشت.',
        'info'
      );
      render();
      return;
    }

    if (isGlobalQueue) {
      const globalCatSet = new Set(
        state.categories.filter((c) => c.scope !== 'personal').map((c) => c.id)
      );
      let done = 0;
      let stagedUpdates = 0;
      let stagedDeletes = 0;
      let errorMessage = null;

      for (const upd of updates) {
        done++;
        if (typeof onProgress === 'function') onProgress(done, totalOps);
        const safeCatIds = (upd.payload.categoryIds || []).filter((cid) => globalCatSet.has(cid));
        const safePayload = {
          ...upd.payload,
          categoryId: safeCatIds[0] || null,
          categoryIds: safeCatIds,
        };
        try {
          await api.adminStageVocabularyDraft({
            operation: 'upsert',
            concept: safePayload,
          });
          stagedUpdates++;
        } catch (e) {
          errorMessage = e instanceof ApiError ? e.message : 'خطا در ارسال اصلاح به صف انتظار';
          break;
        }
      }

      if (!errorMessage) {
        for (const del of deletes) {
          done++;
          if (typeof onProgress === 'function') onProgress(done, totalOps);
          try {
            await api.adminStageVocabularyDraft({
              operation: 'delete',
              conceptId: del.conceptId,
            });
            stagedDeletes++;
          } catch (e) {
            errorMessage = e instanceof ApiError ? e.message : 'خطا در ثبت بایگانی تکراری در صف انتظار';
            break;
          }
        }
      }

      await actions.loadAdminDrafts(false);
      if (errorMessage) {
        showToast(
          `${formatFaNumber(stagedUpdates + stagedDeletes)} تغییر در صف انتظار ثبت شد، اما خطا رخ داد: ${errorMessage}`,
          'error'
        );
        render();
        return;
      }

      closeModal();
      const parts = [];
      if (stagedUpdates > 0) parts.push(`${formatFaNumber(stagedUpdates)} واژه اصلاح/ادغام‌شده`);
      if (stagedDeletes > 0) parts.push(`${formatFaNumber(stagedDeletes)} تکراری جهت بایگانی`);
      showToast(`${parts.join(' و ')} به صف انتظار انتشار ارسال شد.`, 'success');
      render();
      return;
    }

    // PERSONAL scope: apply directly to IndexedDB + enqueue two-way sync ops
    const STAGE_ORDER = { LEARNED: 4, MONTHLY: 3, WEEKLY: 2, DAILY: 1 };
    const DIFF_ORDER = { EASY: 0, MEDIUM: 1, HARD: 2, VERY_HARD: 3 };
    let done = 0;
    let updatedCount = 0;
    let deletedCount = 0;
    const allMergedAwayIds = new Set();
    const repointMap = new Map(); // mergedDupId -> primaryConceptId

    for (const upd of updates) {
      done++;
      if (typeof onProgress === 'function') onProgress(done, totalOps);
      const existing = await db.getUserRecord('personalConcepts', userId, upd.conceptId);
      if (!existing) continue;
      const catIds = Array.isArray(upd.payload.categoryIds) ? upd.payload.categoryIds : [];
      const catNames = catIds
        .map((cid) => state.categories.find((c) => c.id === cid)?.name)
        .filter(Boolean);
      const nowTs = Date.now();
      const localRecord = {
        ...existing,
        entryType: upd.payload.entryType || existing.entryType || 'WORD',
        defaultDifficulty: upd.payload.defaultDifficulty || existing.defaultDifficulty || 'MEDIUM',
        grammarRole: upd.payload.grammarRole !== undefined ? upd.payload.grammarRole : (existing.grammarRole || null),
        isNegative: upd.payload.isNegative !== undefined ? Boolean(upd.payload.isNegative) : Boolean(existing.isNegative),
        categoryId: catIds[0] || null,
        categoryIds: catIds,
        categoryName: catNames[0] || null,
        categoryNames: catNames,
        contents: upd.payload.contents,
        clientUpdatedAt: nowTs,
      };
      await db.putUserRecord('personalConcepts', userId, upd.conceptId, localRecord);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_concept',
        entityId: upd.conceptId,
        operation: 'upsert',
        baseVersion: existing.version ?? null,
        payload: localRecord,
      });
      updatedCount++;

      // Preserve highest Leitner/difficulty progress + Focus pool + relations from merged duplicate concepts
      if (Array.isArray(upd.mergedFromIds) && upd.mergedFromIds.length > 0) {
        for (const dupId of upd.mergedFromIds) {
          if (dupId && dupId !== upd.conceptId) {
            allMergedAwayIds.add(dupId);
            repointMap.set(dupId, upd.conceptId);
          }
        }

        // 1. LearningState merge (PER DIRECTION)
        for (const dir of ['NORMAL', 'REVERSE']) {
          const primKey = `${upd.conceptId}:${dir}`;
          let bestLs = await db.getUserRecord('learningStates', userId, primKey);
          let promoted = false;
          for (const dupId of upd.mergedFromIds) {
            const dupLs = await db.getUserRecord('learningStates', userId, `${dupId}:${dir}`);
            if (!dupLs) continue;
            const dupRank = STAGE_ORDER[dupLs.stage] || 0;
            const bestRank = STAGE_ORDER[bestLs?.stage] || 0;
            if (dupRank > bestRank) {
              bestLs = {
                ...(bestLs || {}),
                ...dupLs,
                id: bestLs?.id || uuidV4(),
                conceptId: upd.conceptId,
                direction: dir,
                version: Number(bestLs?.version || 1),
                clientUpdatedAt: nowTs,
              };
              promoted = true;
            }
          }
          if (promoted && bestLs) {
            await db.putUserRecord('learningStates', userId, primKey, bestLs);
            await db.enqueueSyncOp(userId, {
              operationId: uuidV4(),
              entityType: 'learning_state',
              entityId: bestLs.id,
              operation: 'upsert',
              baseVersion: bestLs.version ?? null,
              payload: bestLs,
            });
          }
        }

        // 2. DifficultyState merge (max ordinal difficulty + hasReachedVeryHard)
        for (const dir of ['NORMAL', 'REVERSE']) {
          const primKey = `${upd.conceptId}:${dir}`;
          const primDs = await db.getUserRecord('difficultyStates', userId, primKey);
          const candidates = [];
          if (primDs) candidates.push(primDs);
          for (const dupId of upd.mergedFromIds) {
            const dupDs = await db.getUserRecord('difficultyStates', userId, `${dupId}:${dir}`);
            if (dupDs) candidates.push(dupDs);
          }
          if (candidates.length > 0) {
            let bestDiff = primDs?.currentDifficulty || 'MEDIUM';
            let bestOrd = DIFF_ORDER[bestDiff] ?? -1;
            let reachedVeryHard = Boolean(primDs?.hasReachedVeryHard);
            for (const cDs of candidates) {
              const ord = DIFF_ORDER[cDs.currentDifficulty] ?? 1;
              if (ord > bestOrd) {
                bestOrd = ord;
                bestDiff = cDs.currentDifficulty;
              }
              if (cDs.hasReachedVeryHard) reachedVeryHard = true;
            }
            const changed = !primDs
              || primDs.currentDifficulty !== bestDiff
              || Boolean(primDs.hasReachedVeryHard) !== reachedVeryHard;
            if (changed) {
              const mergedDs = {
                ...(primDs || {}),
                id: primDs?.id || uuidV4(),
                conceptId: upd.conceptId,
                direction: dir,
                currentDifficulty: bestDiff,
                hasReachedVeryHard: reachedVeryHard,
                version: Number(primDs?.version || 1),
                clientUpdatedAt: nowTs,
              };
              await db.putUserRecord('difficultyStates', userId, primKey, mergedDs);
              await db.enqueueSyncOp(userId, {
                operationId: uuidV4(),
                entityType: 'difficulty_state',
                entityId: mergedDs.id,
                operation: 'upsert',
                baseVersion: primDs?.version ?? null,
                payload: mergedDs,
              });
            }
          }
        }

        // 3. FocusConcept merge (preserve focus flag, highest priority, merged notes)
        const primFocus = await db.getUserRecord('focusConcepts', userId, upd.conceptId);
        const allActiveFocus = [];
        if (primFocus && primFocus.isFocused !== false) allActiveFocus.push(primFocus);
        for (const dupId of upd.mergedFromIds) {
          const dupFocus = await db.getUserRecord('focusConcepts', userId, dupId);
          if (dupFocus) {
            if (dupFocus.isFocused !== false) allActiveFocus.push(dupFocus);
            await db.deleteUserRecord('focusConcepts', userId, dupId);
            await db.enqueueSyncOp(userId, {
              operationId: uuidV4(),
              entityType: 'focus_concept',
              entityId: dupId,
              operation: 'delete',
              baseVersion: dupFocus.version ?? null,
              payload: { conceptId: dupId, isFocused: false, deleted: true, clientUpdatedAt: nowTs },
            });
          }
        }
        if (allActiveFocus.length > 0) {
          const maxPriority = Math.max(1, Math.min(5, ...allActiveFocus.map((f) => Number(f.priority || 1))));
          let mergedFocusNote = null;
          for (const f of allActiveFocus) {
            if (f.note) {
              mergedFocusNote = mergeNotesWithPluralSupport(mergedFocusNote, String(f.note));
            }
          }
          const focusNeedsWrite = !primFocus
            || primFocus.isFocused === false
            || Number(primFocus.priority || 1) !== maxPriority
            || (primFocus.note || null) !== (mergedFocusNote || null);
          if (focusNeedsWrite) {
            const nextFocus = {
              id: primFocus?.id || upd.conceptId,
              conceptId: upd.conceptId,
              isFocused: true,
              priority: maxPriority,
              note: mergedFocusNote || null,
              clientUpdatedAt: nowTs,
              version: Number(primFocus?.version || 1),
            };
            await db.putUserRecord('focusConcepts', userId, upd.conceptId, nextFocus);
            await db.enqueueSyncOp(userId, {
              operationId: uuidV4(),
              entityType: 'focus_concept',
              entityId: upd.conceptId,
              operation: 'upsert',
              baseVersion: primFocus?.version ?? null,
              payload: nextFocus,
            });
          }
        }
      }
    }

    // 4. Repoint & deduplicate PersonalRelations referencing any merged duplicate concepts
    if (repointMap.size > 0) {
      const nowTs = Date.now();
      const relRows = await db.getUserRecords('personalRelations', userId);
      const normKey = (src, dst, relType, isBi) => {
        if (isBi) {
          const [a, b] = [src, dst].sort();
          return `${a}|${b}|${relType}|1`;
        }
        return `${src}|${dst}|${relType}|0`;
      };
      const seenRelKeys = new Set();
      for (const rel of relRows) {
        if (!allMergedAwayIds.has(rel.sourceConceptId) && !allMergedAwayIds.has(rel.targetConceptId)) {
          seenRelKeys.add(normKey(rel.sourceConceptId, rel.targetConceptId, rel.relationType, Boolean(rel.isBidirectional)));
        }
      }
      for (const rel of relRows) {
        const srcChanged = repointMap.has(rel.sourceConceptId);
        const dstChanged = repointMap.has(rel.targetConceptId);
        if (!srcChanged && !dstChanged) continue;
        const nextSrc = srcChanged ? repointMap.get(rel.sourceConceptId) : rel.sourceConceptId;
        const nextDst = dstChanged ? repointMap.get(rel.targetConceptId) : rel.targetConceptId;
        const k = normKey(nextSrc, nextDst, rel.relationType, Boolean(rel.isBidirectional));
        if (nextSrc === nextDst || seenRelKeys.has(k)) {
          await db.deleteUserRecord('personalRelations', userId, rel.id);
          await db.enqueueSyncOp(userId, {
            operationId: uuidV4(),
            entityType: 'personal_relation',
            entityId: rel.id,
            operation: 'delete',
            baseVersion: rel.version ?? null,
            payload: { id: rel.id, deleted: true, clientUpdatedAt: nowTs },
          });
        } else {
          seenRelKeys.add(k);
          const updatedRel = {
            ...rel,
            sourceConceptId: nextSrc,
            targetConceptId: nextDst,
            clientUpdatedAt: nowTs,
          };
          await db.putUserRecord('personalRelations', userId, rel.id, updatedRel);
          await db.enqueueSyncOp(userId, {
            operationId: uuidV4(),
            entityType: 'personal_relation',
            entityId: rel.id,
            operation: 'upsert',
            baseVersion: rel.version ?? null,
            payload: updatedRel,
          });
        }
      }
    }

    // Soft-delete merged duplicates in IDB so they stay recoverable in Trash (Android parity)
    for (const del of deletes) {
      done++;
      if (typeof onProgress === 'function') onProgress(done, totalOps);
      const existing = await db.getUserRecord('personalConcepts', userId, del.conceptId);
      if (!existing) continue;
      const nowTs = Date.now();
      const trashedRecord = {
        ...existing,
        active: false,
        status: 'archived',
        clientUpdatedAt: nowTs,
      };
      await db.putUserRecord('personalConcepts', userId, del.conceptId, trashedRecord);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_concept',
        entityId: del.conceptId,
        operation: 'delete',
        baseVersion: existing.version ?? null,
        payload: { id: del.conceptId, active: false },
      });
      deletedCount++;
    }

    await hydrateFromLocalDb();
    closeModal();
    const parts = [];
    if (updatedCount > 0) parts.push(`${formatFaNumber(updatedCount)} واژه پالایش/به‌روزرسانی شد`);
    if (deletedCount > 0) parts.push(`${formatFaNumber(deletedCount)} واژه تکراری ادغام و به سطل زباله منتقل شد`);
    showToast(`${parts.join(' و ')}.`, 'success');
    render();
    syncManager.pushPendingOperations(userId)
      .then(() => hydrateFromLocalDb())
      .then(() => render())
      .catch(() => {});
  },

  batchImportWords: async (params) => {
    const isAdmin = state.user?.role === 'admin';
    const target = isAdmin
      ? (params?.target === 'PERSONAL' ? 'PERSONAL' : 'GLOBAL_QUEUE')
      : 'PERSONAL';
    if (target === 'GLOBAL_QUEUE') {
      return actions.batchImportGlobalDrafts(params);
    }
    return actions.batchImportPersonalWords(params);
  },

  batchImportGlobalDrafts: async ({
    rawText = '',
    entries = null,
    entryType = 'AUTO',
    difficulty = 'MEDIUM',
    categoryId = null,
    duplicatePolicy = 'MERGE',
    stayOpenForSummary = false,
    onProgress = null,
  }) => {
    if (state.user?.role !== 'admin') return { ok: false, added: 0, updated: 0, skipped: 0 };

    const rawEntries = Array.isArray(entries) ? entries : parseVocabularyText(rawText).entries;
    const validEntries = rawEntries.filter(
      (entry) => entry?.sourceText && Array.isArray(entry.translations) && entry.translations.length > 0
    );

    if (validEntries.length === 0) {
      showToast(
        'هیچ واژه معتبری همراه با ترجمه فارسی شناسایی نشد. می‌توانید از فرمت چندخطی یا «اسپانیایی - ترجمه فارسی» استفاده کنید.',
        'error'
      );
      return { ok: false, added: 0, updated: 0, skipped: 0 };
    }

    const policy = ['MERGE', 'REPLACE', 'SKIP', 'SEPARATE'].includes(String(duplicatePolicy || '').toUpperCase())
      ? String(duplicatePolicy).toUpperCase()
      : 'MERGE';

    const globalCatObj = categoryId
      ? state.categories.find((c) => c.id === categoryId && c.scope !== 'personal') || null
      : null;
    const safeCategoryId = globalCatObj?.id || null;
    const globalCatSet = new Set(
      state.categories.filter((c) => c.scope !== 'personal').map((c) => c.id)
    );

    // Build 4-tier smart headword lookup index for existing global concepts + currently staged drafts
    const byKey = new Map();
    const byCoreKey = new Map();
    const byAccentKey = new Map();
    const bySingularCandKey = new Map();

    const addMapList = (map, k, item) => {
      if (!k) return;
      if (!map.has(k)) map.set(k, []);
      const list = map.get(k);
      if (!list.includes(item)) list.push(item);
    };

    const indexItem = (concept, isExistingGlobal) => {
      const { primaryEs, allFaTexts } = extractConceptTexts(concept);
      const cKey = canonicalKey(primaryEs);
      const an = analyzeSpanishHeadword(primaryEs);
      if (!cKey && !an.accentInsensitiveKey) return;
      const item = {
        concept,
        isExistingGlobal,
        primaryEs,
        analysis: an,
        translations: allFaTexts,
      };
      if (cKey) byKey.set(cKey, item);
      addMapList(byCoreKey, an.dedupeKey, item);
      addMapList(byAccentKey, an.accentInsensitiveKey, item);
      for (const sk of an.slashVariantKeys) addMapList(byAccentKey, sk, item);
      for (const candSing of spanishSingularCandidateKeys(an)) {
        addMapList(bySingularCandKey, candSing, item);
      }
    };

    for (const c of state.allConcepts) {
      if (c?.scope === 'personal' || c?.active === false) continue;
      indexItem(c, true);
    }
    for (const d of (state.adminDrafts || [])) {
      if (d?.operation !== 'upsert' || !d.payload) continue;
      indexItem(d.payload, Boolean(d.isExistingGlobal));
    }

    const findGlobalMatch = (sourceText, translations) => {
      const cKey = canonicalKey(sourceText);
      if (cKey && byKey.has(cKey)) {
        return { item: byKey.get(cKey), relation: 'EXACT' };
      }
      const an = analyzeSpanishHeadword(sourceText);
      const coreHits = byCoreKey.get(an.dedupeKey) || [];
      if (coreHits.length > 0) return { item: coreHits[0], relation: 'EXACT' };
      const accHits = byAccentKey.get(an.accentInsensitiveKey) || [];
      if (accHits.length > 0) return { item: accHits[0], relation: 'EXACT' };
      for (const sk of an.slashVariantKeys) {
        const sHits = byAccentKey.get(sk) || [];
        if (sHits.length > 0) return { item: sHits[0], relation: 'EXACT' };
      }
      // Tier 3: Plural/Singular matching
      for (const singKey of spanishSingularCandidateKeys(an)) {
        for (const cand of (byAccentKey.get(singKey) || [])) {
          if (isSpanishPhrasePluralOf(an, cand.analysis, translations)) {
            return { item: cand, relation: 'PLURAL_OF_EXISTING' };
          }
        }
      }
      for (const cand of (bySingularCandKey.get(an.accentInsensitiveKey) || [])) {
        if (isSpanishPhrasePluralOf(cand.analysis, an, cand.translations)) {
          return { item: cand, relation: 'SINGULAR_OF_EXISTING' };
        }
      }
      // Tier 4: Masculine/Feminine partner
      for (const gk of spanishGenderPartnerCandidateKeys(an)) {
        for (const cand of (byAccentKey.get(gk) || [])) {
          if (isSpanishMasculineFemininePair(an, cand.analysis, translations, cand.translations)) {
            return { item: cand, relation: 'GENDER_PARTNER' };
          }
        }
      }
      return null;
    };

    const pendingDrafts = new Map();
    let skipped = 0;

    for (const entry of validEntries) {
      const cKey = canonicalKey(entry.sourceText);
      const resolvedEntryType = (!entryType || entryType === 'AUTO')
        ? (entry.entryType || 'WORD')
        : entryType;
      const cleanTranslations = deduplicatePersianTranslations(entry.translations);
      if (!cKey || cleanTranslations.length === 0) {
        skipped++;
        continue;
      }

      const match = findGlobalMatch(entry.sourceText, cleanTranslations);

      if (policy === 'SKIP' && match) {
        skipped++;
        continue;
      }

      if (policy === 'REPLACE' && match) {
        const target = match.item.concept;
        const existingCatIds = (Array.isArray(target.categoryIds)
          ? [...target.categoryIds]
          : (target.categoryId ? [target.categoryId] : []))
          .filter((cid) => globalCatSet.has(cid));
        if (safeCategoryId && !existingCatIds.includes(safeCategoryId)) {
          existingCatIds.push(safeCategoryId);
        }
        const replacedContents = [
          { languageCode: 'es', contentType: 'term', text: entry.sourceText, translationIndex: 0 },
          ...cleanTranslations.map((t, idx) => ({
            languageCode: 'fa',
            contentType: 'translation',
            text: t,
            note: idx === 0 ? (entry.note || null) : null,
            translationIndex: idx,
          })),
        ];
        const conceptPayload = {
          id: target.id,
          entryType: (!entryType || entryType === 'AUTO') ? (entry.entryType || target.entryType || 'WORD') : entryType,
          defaultDifficulty: difficulty || target.defaultDifficulty || 'MEDIUM',
          grammarRole: entry.grammarRole !== undefined ? entry.grammarRole : (target.grammarRole || null),
          isNegative: entry.isNegative !== undefined ? Boolean(entry.isNegative) : Boolean(target.isNegative),
          categoryId: existingCatIds[0] || null,
          categoryIds: existingCatIds,
          contents: replacedContents,
        };
        indexItem(conceptPayload, match.item.isExistingGlobal);
        pendingDrafts.set(conceptPayload.id, {
          payload: conceptPayload,
          isNew: !match.item.isExistingGlobal,
          kind: 'REPLACE',
        });
        continue;
      }

      if (policy === 'MERGE' && match) {
        const target = match.item.concept;
        const existingContents = Array.isArray(target.contents) ? target.contents : [];
        const esRows = existingContents
          .filter((ct) => ct.languageCode === 'es')
          .map((ct) => ({ ...ct }));
        const faRows = existingContents
          .filter((ct) => ct.languageCode === 'fa')
          .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0))
          .map((ct) => ({ ...ct }));
        const otherRows = existingContents
          .filter((ct) => ct.languageCode !== 'es' && ct.languageCode !== 'fa')
          .map((ct) => ({ ...ct }));

        let changed = false;
        const preferredEs = selectPreferredSpanishHeadwordFromStrings([match.item.primaryEs, entry.sourceText]);
        if (preferredEs && preferredEs !== match.item.primaryEs) {
          if (esRows.length > 0) esRows[0].text = preferredEs;
          else esRows.push({ languageCode: 'es', contentType: 'term', text: preferredEs, translationIndex: 0 });
          changed = true;
        }

        const existingFaKeys = new Set(faRows.map((r) => canonicalKey(r.text || '')));
        for (const tr of cleanTranslations) {
          const trKey = canonicalKey(tr);
          if (trKey && !existingFaKeys.has(trKey)) {
            existingFaKeys.add(trKey);
            faRows.push({
              languageCode: 'fa',
              contentType: 'translation',
              text: tr,
              note: null,
              translationIndex: faRows.length,
            });
            changed = true;
          }
        }

        const pluralNote = match.relation === 'PLURAL_OF_EXISTING'
          ? formatPluralFormNote(entry.sourceText, cleanTranslations)
          : (match.relation === 'SINGULAR_OF_EXISTING'
            ? formatPluralFormNote(match.item.primaryEs, match.item.translations)
            : null);
        const combinedIncomingNote = mergeNotesWithPluralSupport(entry.note || null, pluralNote);
        if (combinedIncomingNote && faRows.length > 0) {
          const currentNote = String(faRows[0].note || '').trim() || null;
          const mergedNote = mergeNotesWithPluralSupport(currentNote, combinedIncomingNote);
          if (mergedNote && mergedNote !== currentNote) {
            faRows[0].note = mergedNote;
            changed = true;
          }
        }

        const existingCatIds = (Array.isArray(target.categoryIds)
          ? [...target.categoryIds]
          : (target.categoryId ? [target.categoryId] : []))
          .filter((cid) => globalCatSet.has(cid));
        if (safeCategoryId && !existingCatIds.includes(safeCategoryId)) {
          existingCatIds.push(safeCategoryId);
          changed = true;
        }

        if (!changed) {
          skipped++;
          continue;
        }

        const finalEsRows = esRows.length > 0
          ? esRows.map((r, idx) => ({
              ...(r.id ? { id: r.id } : {}),
              languageCode: 'es',
              contentType: r.contentType || 'term',
              text: r.text,
              note: r.note || null,
              translationIndex: idx,
            }))
          : [{ languageCode: 'es', contentType: 'term', text: entry.sourceText, translationIndex: 0 }];

        const normalizedFaRows = faRows.map((r, idx) => ({
          ...(r.id ? { id: r.id } : {}),
          languageCode: 'fa',
          contentType: r.contentType || 'translation',
          text: r.text,
          note: r.note || null,
          translationIndex: idx,
        }));

        const normalizedOtherRows = otherRows.map((r, idx) => ({
          ...(r.id ? { id: r.id } : {}),
          languageCode: r.languageCode,
          contentType: r.contentType || 'note',
          text: r.text,
          note: r.note || null,
          translationIndex: r.translationIndex ?? idx,
        }));

        const conceptPayload = {
          id: target.id,
          entryType: target.entryType || resolvedEntryType,
          defaultDifficulty: target.defaultDifficulty || difficulty || 'MEDIUM',
          grammarRole: target.grammarRole || entry.grammarRole || null,
          isNegative: Boolean(target.isNegative || entry.isNegative),
          categoryId: existingCatIds[0] || target.categoryId || null,
          categoryIds: existingCatIds,
          contents: [...finalEsRows, ...normalizedFaRows, ...normalizedOtherRows],
        };

        indexItem(conceptPayload, match.item.isExistingGlobal);
        const existingPending = pendingDrafts.get(conceptPayload.id);
        if (existingPending) {
          existingPending.payload = conceptPayload;
        } else {
          pendingDrafts.set(conceptPayload.id, {
            payload: conceptPayload,
            isNew: !match.item.isExistingGlobal,
            kind: 'MERGE',
          });
        }
        continue;
      }

      // Brand-new global concept draft (MERGE/REPLACE miss, SKIP miss, or SEPARATE)
      const conceptId = uuidV4();
      const contents = [
        { languageCode: 'es', contentType: 'term', text: entry.sourceText, translationIndex: 0 },
        ...cleanTranslations.map((t, idx) => ({
          languageCode: 'fa',
          contentType: 'translation',
          text: t,
          note: idx === 0 ? (entry.note || null) : null,
          translationIndex: idx,
        })),
      ];

      const conceptPayload = {
        id: conceptId,
        entryType: resolvedEntryType,
        defaultDifficulty: difficulty || 'MEDIUM',
        grammarRole: entry.grammarRole || null,
        isNegative: Boolean(entry.isNegative),
        categoryId: safeCategoryId,
        categoryIds: safeCategoryId ? [safeCategoryId] : [],
        contents,
      };

      if (policy !== 'SEPARATE') {
        indexItem(conceptPayload, false);
      }
      pendingDrafts.set(conceptId, {
        payload: conceptPayload,
        isNew: true,
        kind: 'ADD',
      });
    }

    const itemsToStage = Array.from(pendingDrafts.values());
    if (itemsToStage.length === 0) {
      if (stayOpenForSummary) {
        return {
          ok: true,
          added: 0,
          updated: 0,
          skipped,
          categoryName: globalCatObj?.name || 'عمومی',
          difficulty: difficulty || 'MEDIUM',
          createdCategories: [],
        };
      }
      closeModal();
      showToast('همه واژگان ورودی از قبل در کتابخانهٔ عمومی یا صف انتظار موجود بودند و تغییری اعمال نشد.', 'info');
      return { ok: true, added: 0, updated: 0, skipped, createdCategories: [] };
    }

    let added = 0;
    let merged = 0;
    let lastTotalCount = null;
    let errorMessage = null;

    for (let i = 0; i < itemsToStage.length; i++) {
      const item = itemsToStage[i];
      if (typeof onProgress === 'function') {
        onProgress(i + 1, itemsToStage.length);
      }
      try {
        const res = await api.adminStageVocabularyDraft({
          operation: 'upsert',
          concept: item.payload,
        });
        if (res?.totalCount !== undefined) {
          lastTotalCount = Number(res.totalCount);
        }
        if (item.isNew) added++;
        else merged++;
      } catch (e) {
        errorMessage = e instanceof ApiError ? e.message : 'خطا در ارسال به صف انتظار انتشار';
        break;
      }
    }

    await actions.loadAdminDrafts(false);

    if (errorMessage) {
      const stagedSoFar = added + merged;
      showToast(
        stagedSoFar > 0
          ? `${formatFaNumber(stagedSoFar)} واژه در صف انتظار ثبت شد، اما خطا رخ داد: ${errorMessage}`
          : errorMessage,
        'error'
      );
      render();
      return { ok: false, added, updated: merged, skipped, createdCategories: [] };
    }

    if (!stayOpenForSummary) {
      closeModal();
      const parts = [];
      if (added > 0) parts.push(`${formatFaNumber(added)} واژه جدید در صف انتظار انتشار ثبت شد`);
      if (merged > 0) parts.push(`${formatFaNumber(merged)} واژه عمومی برای ویرایش به صف انتظار اضافه شد`);
      if (skipped > 0) parts.push(`${formatFaNumber(skipped)} مورد تکراری رد شد`);
      const queueTotal = lastTotalCount ?? state.adminDrafts.length;
      showToast(`${parts.join('، ')} (کل صف: ${formatFaNumber(queueTotal)} تغییر).`, 'success');
    }
    render();
    return {
      ok: true,
      added,
      updated: merged,
      skipped,
      categoryName: globalCatObj?.name || 'عمومی',
      difficulty: difficulty || 'MEDIUM',
      createdCategories: [],
    };
  },

  batchImportPersonalWords: async ({
    rawText = '',
    entries = null,
    entryType = 'AUTO',
    difficulty = 'MEDIUM',
    categoryId = null,
    duplicatePolicy = 'MERGE',
    stayOpenForSummary = false,
    onProgress = null,
  }) => {
    if (!state.user?.id) return { ok: false, added: 0, updated: 0, skipped: 0 };
    const entitlement = computeEntitlementFromState();
    if (entitlement && entitlement.entitlements?.canBatchImport === false) {
      showToast('ورود گروهی واژگان نیازمند اشتراک فعال است.', 'error');
      return { ok: false, added: 0, updated: 0, skipped: 0 };
    }
    const userId = state.user.id;
    const rawEntries = Array.isArray(entries) ? entries : parseVocabularyText(rawText).entries;
    const validEntries = rawEntries.filter(
      (entry) => entry?.sourceText && Array.isArray(entry.translations) && entry.translations.length > 0
    );

    if (validEntries.length === 0) {
      showToast(
        'هیچ واژه معتبری همراه با ترجمه فارسی شناسایی نشد. می‌توانید از فرمت چندخطی یا «اسپانیایی - ترجمه فارسی» استفاده کنید.',
        'error'
      );
      return { ok: false, added: 0, updated: 0, skipped: 0 };
    }

    const policy = ['MERGE', 'REPLACE', 'SKIP', 'SEPARATE'].includes(String(duplicatePolicy || '').toUpperCase())
      ? String(duplicatePolicy).toUpperCase()
      : 'MERGE';

    const catObj = state.categories.find((c) => c.id === categoryId) || null;
    const catName = catObj?.name || null;

    // Build category name lookup + auto-creation support for file/bracket categories
    const catById = new Map(state.categories.map((c) => [c.id, c]));
    const catByNameLower = new Map();
    for (const c of state.categories) {
      const k = String(c.name || '').trim().toLowerCase();
      if (!k) continue;
      if (!catByNameLower.has(k) || c.scope === 'personal') {
        catByNameLower.set(k, c);
      }
    }
    const createdCategories = [];
    const resolveOrCreateCategoryIds = async (entryCatNames) => {
      const resolvedIds = [];
      if (categoryId) resolvedIds.push(categoryId);
      for (const rawName of (Array.isArray(entryCatNames) ? entryCatNames : [])) {
        const clean = String(rawName || '').trim();
        if (!clean) continue;
        const lower = clean.toLowerCase();
        let cat = catByNameLower.get(lower);
        if (!cat) {
          const newCatId = uuidV4();
          cat = {
            id: newCatId,
            name: clean,
            sortOrder: 100,
            isDefault: false,
            scope: 'personal',
            version: 1,
            clientUpdatedAt: Date.now(),
          };
          await db.putUserRecord('personalCategories', userId, newCatId, cat);
          await db.enqueueSyncOp(userId, {
            operationId: uuidV4(),
            entityType: 'personal_category',
            entityId: newCatId,
            operation: 'upsert',
            baseVersion: 0,
            payload: cat,
          });
          catById.set(newCatId, cat);
          catByNameLower.set(lower, cat);
          createdCategories.push(clean);
        }
        if (cat?.id && !resolvedIds.includes(cat.id)) {
          resolvedIds.push(cat.id);
        }
      }
      return resolvedIds;
    };

    // Build 4-tier smart headword lookup index for personal and combined active concepts
    const makeIndex = () => {
      const byKey = new Map();
      const byCoreKey = new Map();
      const byAccentKey = new Map();
      const bySingularCandKey = new Map();
      const pushList = (map, k, item) => {
        if (!k) return;
        if (!map.has(k)) map.set(k, []);
        const list = map.get(k);
        if (!list.includes(item)) list.push(item);
      };
      const addConcept = (c) => {
        const { primaryEs, allFaTexts } = extractConceptTexts(c);
        const cKey = canonicalKey(primaryEs);
        const an = analyzeSpanishHeadword(primaryEs);
        if (!cKey && !an.accentInsensitiveKey) return;
        const item = { concept: c, primaryEs, analysis: an, translations: allFaTexts };
        if (cKey) byKey.set(cKey, item);
        pushList(byCoreKey, an.dedupeKey, item);
        pushList(byAccentKey, an.accentInsensitiveKey, item);
        for (const sk of an.slashVariantKeys) pushList(byAccentKey, sk, item);
        for (const cs of spanishSingularCandidateKeys(an)) pushList(bySingularCandKey, cs, item);
      };
      const findMatch = (sourceText, translations) => {
        const cKey = canonicalKey(sourceText);
        if (cKey && byKey.has(cKey)) return { item: byKey.get(cKey), relation: 'EXACT' };
        const an = analyzeSpanishHeadword(sourceText);
        const coreHits = byCoreKey.get(an.dedupeKey) || [];
        if (coreHits.length > 0) return { item: coreHits[0], relation: 'EXACT' };
        const accHits = byAccentKey.get(an.accentInsensitiveKey) || [];
        if (accHits.length > 0) return { item: accHits[0], relation: 'EXACT' };
        for (const sk of an.slashVariantKeys) {
          const sHits = byAccentKey.get(sk) || [];
          if (sHits.length > 0) return { item: sHits[0], relation: 'EXACT' };
        }
        for (const singKey of spanishSingularCandidateKeys(an)) {
          for (const cand of (byAccentKey.get(singKey) || [])) {
            if (isSpanishPhrasePluralOf(an, cand.analysis, translations)) {
              return { item: cand, relation: 'PLURAL_OF_EXISTING' };
            }
          }
        }
        for (const cand of (bySingularCandKey.get(an.accentInsensitiveKey) || [])) {
          if (isSpanishPhrasePluralOf(cand.analysis, an, cand.translations)) {
            return { item: cand, relation: 'SINGULAR_OF_EXISTING' };
          }
        }
        for (const gk of spanishGenderPartnerCandidateKeys(an)) {
          for (const cand of (byAccentKey.get(gk) || [])) {
            if (isSpanishMasculineFemininePair(an, cand.analysis, translations, cand.translations)) {
              return { item: cand, relation: 'GENDER_PARTNER' };
            }
          }
        }
        return null;
      };
      return { addConcept, findMatch };
    };

    const existingPersonalRows = await db.getUserRecords('personalConcepts', userId);
    const personalIndex = makeIndex();
    const anyIndex = makeIndex();

    for (const c of state.allConcepts) {
      if (c?.active === false || c?.scope === 'personal') continue;
      anyIndex.addConcept(c);
    }
    for (const c of existingPersonalRows) {
      if (!c || c.active === false) continue;
      personalIndex.addConcept(c);
      anyIndex.addConcept(c);
    }

    // Track final writes per conceptId so repeated entries in the same batch coalesce cleanly
    const pendingWrites = new Map();
    let skipped = 0;

    for (const entry of validEntries) {
      const cKey = canonicalKey(entry.sourceText);
      const resolvedEntryType = (!entryType || entryType === 'AUTO')
        ? (entry.entryType || 'WORD')
        : entryType;
      const cleanTranslations = deduplicatePersianTranslations(entry.translations);
      if (!cKey || cleanTranslations.length === 0) {
        skipped++;
        continue;
      }

      const entryCatIds = await resolveOrCreateCategoryIds(entry.categoryNames);
      const entryCatNames = entryCatIds.map((cid) => catById.get(cid)?.name).filter(Boolean);

      if (policy === 'SKIP' && anyIndex.findMatch(entry.sourceText, cleanTranslations)) {
        skipped++;
        continue;
      }

      const personalMatch = personalIndex.findMatch(entry.sourceText, cleanTranslations);

      if (policy === 'REPLACE' && personalMatch) {
        const target = personalMatch.item.concept;
        const targetCats = entryCatIds.length > 0
          ? entryCatIds
          : (Array.isArray(target.categoryIds) ? [...target.categoryIds] : (target.categoryId ? [target.categoryId] : []));
        const targetCatNames = targetCats.map((cid) => catById.get(cid)?.name).filter(Boolean);
        const now = Date.now();
        const replacedContents = [
          { languageCode: 'es', contentType: 'term', text: entry.sourceText, translationIndex: 0 },
          ...cleanTranslations.map((t, idx) => ({
            languageCode: 'fa',
            contentType: 'translation',
            text: t,
            note: idx === 0 ? (entry.note || null) : null,
            translationIndex: idx,
          })),
        ];
        const updatedConcept = {
          ...target,
          entryType: (!entryType || entryType === 'AUTO') ? (entry.entryType || target.entryType || 'WORD') : entryType,
          defaultDifficulty: difficulty || target.defaultDifficulty || 'MEDIUM',
          grammarRole: entry.grammarRole !== undefined ? entry.grammarRole : (target.grammarRole || null),
          isNegative: entry.isNegative !== undefined ? Boolean(entry.isNegative) : Boolean(target.isNegative),
          categoryId: targetCats[0] || null,
          categoryIds: targetCats,
          categoryName: targetCatNames[0] || null,
          categoryNames: targetCatNames,
          contents: replacedContents,
          clientUpdatedAt: now,
        };
        personalIndex.addConcept(updatedConcept);
        anyIndex.addConcept(updatedConcept);
        pendingWrites.set(updatedConcept.id, {
          record: updatedConcept,
          baseVersion: target.version ?? null,
          isNew: false,
        });
        continue;
      }

      if (policy === 'MERGE' && personalMatch) {
        const target = personalMatch.item.concept;
        const existingContents = Array.isArray(target.contents) ? target.contents : [];
        const esRows = existingContents
          .filter((ct) => ct.languageCode === 'es')
          .map((ct) => ({ ...ct }));
        const faRows = existingContents
          .filter((ct) => ct.languageCode === 'fa')
          .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0))
          .map((ct) => ({ ...ct }));
        const otherRows = existingContents
          .filter((ct) => ct.languageCode !== 'es' && ct.languageCode !== 'fa')
          .map((ct) => ({ ...ct }));

        let changed = false;
        const preferredEs = selectPreferredSpanishHeadwordFromStrings([personalMatch.item.primaryEs, entry.sourceText]);
        if (preferredEs && preferredEs !== personalMatch.item.primaryEs) {
          if (esRows.length > 0) esRows[0].text = preferredEs;
          else esRows.push({ languageCode: 'es', contentType: 'term', text: preferredEs, translationIndex: 0 });
          changed = true;
        }

        const existingFaKeys = new Set(faRows.map((r) => canonicalKey(r.text || '')));
        for (const tr of cleanTranslations) {
          const trKey = canonicalKey(tr);
          if (trKey && !existingFaKeys.has(trKey)) {
            existingFaKeys.add(trKey);
            faRows.push({
              languageCode: 'fa',
              contentType: 'translation',
              text: tr,
              note: null,
              translationIndex: faRows.length,
            });
            changed = true;
          }
        }

        const pluralNote = personalMatch.relation === 'PLURAL_OF_EXISTING'
          ? formatPluralFormNote(entry.sourceText, cleanTranslations)
          : (personalMatch.relation === 'SINGULAR_OF_EXISTING'
            ? formatPluralFormNote(personalMatch.item.primaryEs, personalMatch.item.translations)
            : null);
        const combinedIncomingNote = mergeNotesWithPluralSupport(entry.note || null, pluralNote);
        if (combinedIncomingNote && faRows.length > 0) {
          const currentNote = String(faRows[0].note || '').trim() || null;
          const mergedNote = mergeNotesWithPluralSupport(currentNote, combinedIncomingNote);
          if (mergedNote && mergedNote !== currentNote) {
            faRows[0].note = mergedNote;
            changed = true;
          }
        }

        const existingCatIds = Array.isArray(target.categoryIds)
          ? [...target.categoryIds]
          : (target.categoryId ? [target.categoryId] : []);
        for (const cid of entryCatIds) {
          if (cid && !existingCatIds.includes(cid)) {
            existingCatIds.push(cid);
            changed = true;
          }
        }

        if (!changed) {
          skipped++;
          continue;
        }

        const normalizedCatNames = existingCatIds.map((cid) => catById.get(cid)?.name).filter(Boolean);
        const normalizedFaRows = faRows.map((r, idx) => ({ ...r, translationIndex: idx }));
        const finalEsRows = esRows.length > 0
          ? esRows
          : [{ languageCode: 'es', contentType: 'term', text: entry.sourceText, translationIndex: 0 }];

        const now = Date.now();
        const updatedConcept = {
          ...target,
          grammarRole: target.grammarRole || entry.grammarRole || null,
          isNegative: Boolean(target.isNegative || entry.isNegative),
          categoryId: existingCatIds[0] || target.categoryId || null,
          categoryIds: existingCatIds,
          categoryName: normalizedCatNames[0] || target.categoryName || null,
          categoryNames: normalizedCatNames,
          contents: [...finalEsRows, ...normalizedFaRows, ...otherRows],
          clientUpdatedAt: now,
        };

        personalIndex.addConcept(updatedConcept);
        anyIndex.addConcept(updatedConcept);
        const existingWrite = pendingWrites.get(updatedConcept.id);
        if (existingWrite) {
          existingWrite.record = updatedConcept;
        } else {
          pendingWrites.set(updatedConcept.id, {
            record: updatedConcept,
            baseVersion: target.version ?? null,
            isNew: false,
          });
        }
        continue;
      }

      // Create new personal concept (MERGE/REPLACE miss, SKIP miss, or SEPARATE)
      const conceptId = uuidV4();
      const contents = [
        { languageCode: 'es', contentType: 'term', text: entry.sourceText, translationIndex: 0 },
        ...cleanTranslations.map((t, idx) => ({
          languageCode: 'fa',
          contentType: 'translation',
          text: t,
          note: idx === 0 ? (entry.note || null) : null,
          translationIndex: idx,
        })),
      ];
      const now = Date.now();
      const localConcept = {
        id: conceptId,
        scope: 'personal',
        entryType: resolvedEntryType,
        defaultDifficulty: difficulty || 'MEDIUM',
        grammarRole: entry.grammarRole || null,
        isNegative: Boolean(entry.isNegative),
        categoryId: entryCatIds[0] || null,
        categoryIds: entryCatIds,
        categoryName: entryCatNames[0] || null,
        categoryNames: entryCatNames,
        active: true,
        version: 1,
        contents,
        clientCreatedAt: now,
        clientUpdatedAt: now,
      };

      anyIndex.addConcept(localConcept);
      if (policy !== 'SEPARATE') {
        personalIndex.addConcept(localConcept);
      }
      pendingWrites.set(conceptId, {
        record: localConcept,
        baseVersion: null,
        isNew: true,
      });
    }

    let added = 0;
    let merged = 0;
    let done = 0;
    const totalWrites = pendingWrites.size;
    for (const [conceptId, write] of pendingWrites.entries()) {
      done++;
      if (typeof onProgress === 'function') onProgress(done, totalWrites);
      await db.putUserRecord('personalConcepts', userId, conceptId, write.record);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_concept',
        entityId: conceptId,
        operation: 'upsert',
        baseVersion: write.baseVersion,
        payload: write.record,
      });
      if (write.isNew) added++;
      else merged++;
    }

    await hydrateFromLocalDb();
    if (!stayOpenForSummary) {
      closeModal();
      if (added === 0 && merged === 0) {
        showToast('همه واژگان ورودی از قبل در کتابخانه موجود بودند و تغییری اعمال نشد.', 'info');
      } else {
        const parts = [];
        if (added > 0) parts.push(`${formatFaNumber(added)} واژه جدید افزوده شد`);
        if (merged > 0) parts.push(`${formatFaNumber(merged)} واژه موجود به‌روزرسانی شد`);
        if (skipped > 0) parts.push(`${formatFaNumber(skipped)} مورد تکراری رد شد`);
        if (createdCategories.length > 0) parts.push(`${formatFaNumber(createdCategories.length)} دسته جدید ساخته شد`);
        showToast(`${parts.join('، ')}.`, 'success');
      }
    }

    render();
    if (added > 0 || merged > 0 || createdCategories.length > 0) {
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    }

    return {
      ok: true,
      added,
      updated: merged,
      skipped,
      categoryName: catName || (createdCategories.length > 0 ? `${formatFaNumber(createdCategories.length)} دسته جدید` : 'بدون دسته‌بندی'),
      difficulty: difficulty || 'MEDIUM',
      createdCategories,
    };
  },

  exportFullJsonBackup: async () => {
    if (!state.user?.id) return;
    const userId = state.user.id;
    const [
      personalCats,
      personalConcepts,
      focusRows,
      personalRelations,
      learningRows,
      difficultyRows,
      userCardStateRows,
      sessionRows,
      sessionItemRows,
      historyRows,
      achievementRows,
      settingRows,
    ] = await Promise.all([
      db.getUserRecords('personalCategories', userId),
      db.getUserRecords('personalConcepts', userId),
      db.getUserRecords('focusConcepts', userId),
      db.getUserRecords('personalRelations', userId),
      db.getUserRecords('learningStates', userId),
      db.getUserRecords('difficultyStates', userId),
      db.getUserRecords('userCardStates', userId),
      db.getUserRecords('reviewSessions', userId),
      db.getUserRecords('reviewSessionItems', userId),
      db.getUserRecords('reviewHistory', userId),
      db.getUserRecords('achievements', userId),
      db.getUserRecords('settings', userId),
    ]);

    const backupObj = {
      backupVersion: 4,
      exportedAt: new Date().toISOString(),
      source: 'yadin-web',
      user: {
        username: state.user.username,
        displayName: state.user.displayName,
      },
      personalCategories: personalCats,
      personalConcepts,
      focusConcepts: focusRows,
      personalRelations,
      learningStates: learningRows,
      difficultyStates: difficultyRows,
      userCardStates: userCardStateRows,
      reviewSessions: sessionRows,
      reviewSessionItems: sessionItemRows,
      reviewHistory: historyRows,
      achievements: achievementRows,
      settings: settingRows,
    };

    const jsonStr = JSON.stringify(backupObj, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `yadin-backup-${state.user.username || 'user'}-${dateTag}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('فایل پشتیبان JSON با موفقیت دانلود شد.', 'success');
  },

  importFullJsonBackup: async (file) => {
    if (!file || !state.user?.id) return;
    const userId = state.user.id;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object') {
        throw new Error('ساختار فایل پشتیبان معتبر نیست.');
      }

      let restoredLearning = 0;
      let restoredUserCardStates = 0;
      let skippedNewerProgress = 0;
      let restoredHistory = 0;
      let restoredPersonal = 0;
      let restoredFocus = 0;
      let restoredRelations = 0;

      // 1. Personal Categories
      const personalCats = Array.isArray(data.personalCategories) ? data.personalCategories : [];
      const catNameMap = new Map();
      for (const c of state.categories) {
        if (c?.id && c?.name) catNameMap.set(c.id, c.name);
      }
      for (const cat of personalCats) {
        if (!cat || !cat.id || !cat.name) continue;
        const rec = {
          id: cat.id,
          name: String(cat.name).trim(),
          sortOrder: Number(cat.sortOrder ?? 100),
          isDefault: Boolean(cat.isDefault),
          scope: cat.isDefault ? 'global' : 'personal',
          version: Number(cat.version || 1),
        };
        catNameMap.set(rec.id, rec.name);
        if (!rec.isDefault) {
          await db.putUserRecord('personalCategories', userId, rec.id, rec);
          await db.enqueueSyncOp(userId, {
            operationId: uuidV4(),
            entityType: 'personal_category',
            entityId: rec.id,
            operation: 'upsert',
            baseVersion: null,
            payload: rec,
          });
        }
      }

      // 2. Personal Concepts
      const personalConceptList = Array.isArray(data.personalConcepts) ? data.personalConcepts : [];
      for (const pc of personalConceptList) {
        if (!pc || !pc.id) continue;
        const catIds = Array.isArray(pc.categoryIds)
          ? pc.categoryIds
          : (pc.categoryId ? [pc.categoryId] : []);
        const catNames = Array.isArray(pc.categoryNames) && pc.categoryNames.length > 0
          ? pc.categoryNames
          : catIds.map((cid) => catNameMap.get(cid)).filter(Boolean);
        const primaryCatName = pc.categoryName || catNames[0] || null;
        const rec = {
          ...pc,
          id: pc.id,
          scope: 'personal',
          entryType: pc.entryType || 'WORD',
          defaultDifficulty: pc.defaultDifficulty || 'EASY',
          grammarRole: pc.grammarRole || null,
          isNegative: Boolean(pc.isNegative),
          categoryId: pc.categoryId || catIds[0] || null,
          categoryIds: catIds,
          categoryName: primaryCatName,
          categoryNames: catNames,
          active: pc.active !== undefined ? Boolean(pc.active) : true,
          version: Number(pc.version || 1),
          contents: Array.isArray(pc.contents) ? pc.contents : [],
        };
        await db.putUserRecord('personalConcepts', userId, rec.id, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'personal_concept',
          entityId: rec.id,
          operation: 'upsert',
          baseVersion: null,
          payload: rec,
        });
        restoredPersonal++;
      }

      // 2.5 Focus Word Pool (Schema v3 / Android backup parity)
      const focusList = Array.isArray(data.focusConcepts) ? data.focusConcepts : [];
      for (const fc of focusList) {
        const cid = fc?.conceptId || fc?.id;
        if (!cid || fc?.isFocused === false) continue;
        const rec = {
          id: fc.id || cid,
          conceptId: cid,
          isFocused: true,
          priority: Math.max(1, Math.min(5, Number(fc.priority || 1))),
          note: fc.note ? String(fc.note).trim() : null,
          clientUpdatedAt: Number(fc.clientUpdatedAt || Date.now()),
          version: Number(fc.version || 1),
        };
        await db.putUserRecord('focusConcepts', userId, cid, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'focus_concept',
          entityId: cid,
          operation: 'upsert',
          baseVersion: null,
          payload: rec,
        });
        restoredFocus++;
      }

      // 2.6 Personal Concept Relations (Schema v3)
      const relList = Array.isArray(data.personalRelations)
        ? data.personalRelations
        : (Array.isArray(data.conceptRelations)
          ? data.conceptRelations.filter((r) => (r?.source || 'USER') === 'USER')
          : []);
      for (const rel of relList) {
        if (!rel || !rel.sourceConceptId || !rel.targetConceptId || rel.sourceConceptId === rel.targetConceptId) continue;
        const rid = rel.id || uuidV4();
        const rec = {
          id: rid,
          sourceConceptId: rel.sourceConceptId,
          targetConceptId: rel.targetConceptId,
          relationType: rel.relationType || 'RELATED_TO',
          isBidirectional: Boolean(rel.isBidirectional),
          confidence: Number(rel.confidence ?? 1.0),
          source: 'USER',
          note: rel.note ? String(rel.note).trim() : null,
          clientUpdatedAt: Number(rel.clientUpdatedAt || Date.now()),
          version: Number(rel.version || 1),
        };
        await db.putUserRecord('personalRelations', userId, rid, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'personal_relation',
          entityId: rid,
          operation: 'upsert',
          baseVersion: null,
          payload: rec,
        });
        restoredRelations++;
      }

      // 3. Support both Web backup format and Android FullBackupData format for Learning States
      const learningList = Array.isArray(data.learningStates) ? data.learningStates : [];
      for (const ls of learningList) {
        if (!ls || !ls.conceptId || !ls.direction) continue;
        const isPrac = Boolean(
          ls.lastReviewedDay ||
          (ls.stage && ls.stage !== 'DAILY') ||
          (ls.sm2Repetitions || 0) > 0 ||
          (ls.fsrsReps || 0) > 0
        );
        if (!isPrac) continue;
        const rec = {
          id: ls.id || uuidV4(),
          conceptId: ls.conceptId,
          direction: ls.direction,
          stage: ls.stage || 'DAILY',
          nextReviewDay: ls.nextReviewDay || null,
          lastReviewedDay: ls.lastReviewedDay || null,
          sm2Repetitions: Number(ls.sm2Repetitions || 0),
          sm2EasinessFactor: Number(ls.sm2EasinessFactor || 2.5),
          sm2IntervalDays: Number(ls.sm2IntervalDays || 0),
          fsrsStability: Number(ls.fsrsStability || 0),
          fsrsDifficulty: Number(ls.fsrsDifficulty || 5.0),
          fsrsReps: Number(ls.fsrsReps || 0),
          fsrsLapses: Number(ls.fsrsLapses || 0),
          fsrsState: Number(ls.fsrsState || 0),
          version: Number(ls.version || 1),
          clientCreatedAt: Number(ls.createdAt || ls.clientCreatedAt || Date.now()),
          clientUpdatedAt: Number(ls.updatedAt || ls.clientUpdatedAt || Date.now()),
        };
        const lsKey = `${rec.conceptId}:${rec.direction}`;
        const existingLs = await db.getUserRecord('learningStates', userId, lsKey);
        if (!shouldApplyBackupProgressRecord(existingLs, rec)) {
          skippedNewerProgress++;
          continue;
        }
        await db.putUserRecord('learningStates', userId, lsKey, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'learning_state',
          entityId: rec.id,
          operation: 'upsert',
          payload: rec,
        });
        restoredLearning++;
      }

      const diffList = Array.isArray(data.difficultyStates) ? data.difficultyStates : [];
      const practicedKeys = new Set(learningList.filter((l) => l && l.lastReviewedDay).map((l) => `${l.conceptId}:${l.direction}`));
      for (const ds of diffList) {
        if (!ds || !ds.conceptId || !ds.direction) continue;
        const key = `${ds.conceptId}:${ds.direction}`;
        const hasActivity = (ds.consecutiveCorrect || 0) > 0 || (ds.consecutiveWrong || 0) > 0 || practicedKeys.has(key);
        if (!hasActivity) continue;
        const rec = {
          id: ds.id || uuidV4(),
          conceptId: ds.conceptId,
          direction: ds.direction,
          currentDifficulty: ds.currentDifficulty || ds.current || 'EASY',
          consecutiveCorrect: Number(ds.consecutiveCorrect || 0),
          consecutiveWrong: Number(ds.consecutiveWrong || 0),
          hasReachedVeryHard: Boolean(ds.hasReachedVeryHard),
          version: Number(ds.version || 1),
          clientUpdatedAt: Number(ds.updatedAt || ds.clientUpdatedAt || Date.now()),
        };
        const existingDs = await db.getUserRecord('difficultyStates', userId, key);
        if (!shouldApplyBackupProgressRecord(existingDs, rec)) {
          skippedNewerProgress++;
          continue;
        }
        await db.putUserRecord('difficultyStates', userId, key, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'difficulty_state',
          entityId: rec.id,
          operation: 'upsert',
          payload: rec,
        });
      }

      // 3.1 Unified v5 UserCardStates (supports both Web v4 and Android v5 backup exports)
      const ucsList = Array.isArray(data.userCardStates) ? data.userCardStates : [];
      for (const rawUcs of ucsList) {
        const rec = normalizeUserCardStateBackupRecord(rawUcs, uuidV4);
        if (!rec) continue;
        const ucsKey = `${rec.conceptId}:${rec.direction}`;
        const existingUcs = await db.getUserRecord('userCardStates', userId, ucsKey);
        if (!shouldApplyBackupProgressRecord(existingUcs, rec)) {
          skippedNewerProgress++;
          continue;
        }
        await db.putUserRecord('userCardStates', userId, ucsKey, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'user_card_state',
          entityId: rec.id,
          operation: 'upsert',
          payload: rec,
        });
        restoredUserCardStates++;
      }

      const sessionStatusById = new Map();
      const sessionList = Array.isArray(data.reviewSessions) ? data.reviewSessions : [];
      for (const sess of sessionList) {
        if (!sess || !sess.id) continue;
        sessionStatusById.set(sess.id, sess.status || 'COMPLETED');
        await db.putUserRecord('reviewSessions', userId, sess.id, sess);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'review_session',
          entityId: sess.id,
          operation: 'upsert',
          payload: sess,
        });
      }

      const sessionItemList = Array.isArray(data.reviewSessionItems) ? data.reviewSessionItems : [];
      for (const item of sessionItemList) {
        if (!item || !item.sessionId || item.position === undefined) continue;
        if (sessionStatusById.get(item.sessionId) !== 'ACTIVE') continue;
        const itemId = item.id || `${item.sessionId}:${item.position}`;
        const rec = { ...item, id: itemId };
        await db.putUserRecord('reviewSessionItems', userId, `${item.sessionId}:${item.position}`, rec);
      }

      const historyList = Array.isArray(data.reviewHistory) ? data.reviewHistory : [];
      for (const h of historyList) {
        if (!h || !h.conceptId || !h.sessionId) continue;
        const hid = h.id || uuidV4();
        const attemptId = h.reviewAttemptId || hid;
        const rec = {
          ...h,
          id: hid,
          reviewAttemptId: attemptId,
        };
        await db.putUserRecord('reviewHistory', userId, attemptId, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'review_history',
          entityId: hid,
          operation: 'append',
          payload: rec,
        });
        restoredHistory++;
      }

      const achList = Array.isArray(data.achievements) ? data.achievements : [];
      for (const a of achList) {
        const aid = a?.achievementId || a?.id;
        if (!aid || ((a.progress || 0) <= 0 && !a.unlockedAt)) continue;
        const rec = {
          achievementId: aid,
          progress: Number(a.progress || 0),
          unlockedAt: a.unlockedAt || null,
          version: Number(a.version || 1),
        };
        await db.putUserRecord('achievements', userId, aid, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'achievement',
          entityId: aid,
          operation: 'upsert',
          payload: rec,
        });
      }

      // 4. Settings (supports both array of {key, value, version} and key-value object)
      const existingSettings = await db.getUserRecords('settings', userId);
      const existingSettingsMap = new Map(existingSettings.map((s) => [s.key, s]));
      const rawSettings = Array.isArray(data.settings)
        ? data.settings
        : (data.settings && typeof data.settings === 'object'
          ? Object.entries(data.settings).map(([key, value]) => ({ key, value }))
          : []);
      for (const s of rawSettings) {
        if (!s || !s.key) continue;
        const prev = existingSettingsMap.get(s.key);
        const baseVer = prev?.version ?? null;
        const rec = {
          key: String(s.key),
          value: s.value,
          version: Number(prev?.version || s.version || 1),
          clientUpdatedAt: Date.now(),
        };
        await db.putUserRecord('settings', userId, rec.key, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'user_setting',
          entityId: rec.key,
          operation: 'upsert',
          baseVersion: baseVer,
          payload: rec,
        });
      }

      await hydrateFromLocalDb();
      await reconcileAchievementsFromLocalDb({ pushIfChanged: false });
      render();
      const skippedNote = skippedNewerProgress > 0
        ? `، ${formatFaNumber(skippedNewerProgress)} رکورد قدیمی‌تر نادیده گرفته شد`
        : '';
      showToast(
        `پشتیبان بازیابی شد (${formatFaNumber(restoredPersonal)} واژه شخصی، ${formatFaNumber(restoredLearning)} وضعیت یادگیری، ${formatFaNumber(restoredUserCardStates)} کارت v5، ${formatFaNumber(restoredHistory)} تاریخچه، ${formatFaNumber(restoredFocus)} واژه مهم و ${formatFaNumber(restoredRelations)} ارتباط${skippedNote}). در حال همگام‌سازی...`,
        'success'
      );
      actions.syncNow();
    } catch (e) {
      showToast(e?.message || 'خطا در خواندن فایل پشتیبان JSON', 'error');
    }
  },

  exportVocabularyCsv: () => {
    const catMap = new Map(state.categories.map((c) => [c.id, c.name]));
    const rows = [
      [
        'Spanish',
        'Persian',
        'Note',
        'EntryType',
        'GrammarRole',
        'IsNegative',
        'Focused',
        'Category',
        'Scope',
        'Difficulty_Normal',
        'Stage_Normal',
        'NextReview_Normal',
        'LastReviewed_Normal',
        'Stage_Reverse',
      ],
    ];

    for (const c of state.allConcepts) {
      if (c.active === false) continue;
      const { primaryEs, combinedFa, faRows } = extractConceptTexts(c);
      const note = faRows.find((r) => r.note)?.note || '';
      const catName = catMap.get(c.categoryId) || '';
      const lsN = state.learningMap.get(`${c.id}:NORMAL`);
      const lsR = state.learningMap.get(`${c.id}:REVERSE`);
      const dsN = state.difficultyMap.get(`${c.id}:NORMAL`);
      rows.push([
        primaryEs,
        combinedFa,
        note,
        c.entryType || 'WORD',
        c.grammarRole || '',
        c.isNegative ? '1' : '0',
        state.focusMap.has(c.id) ? '1' : '0',
        catName,
        c.scope || 'global',
        dsN?.currentDifficulty || c.defaultDifficulty || 'EASY',
        lsN?.stage || 'DAILY',
        lsN?.nextReviewDay || '',
        lsN?.lastReviewedDay || '',
        lsR?.stage || 'DAILY',
      ]);
    }

    const escapeCsv = (val) => {
      const s = String(val ?? '').replace(/\r?\n/g, ' ');
      if (s.includes(',') || s.includes('"') || s.includes(';')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const csvContent = '\uFEFF' + rows.map((r) => r.map(escapeCsv).join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `yadin-vocabulary-${dateTag}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('فایل اکسل (CSV) واژگان با موفقیت آماده و دانلود شد.', 'success');
  },

  savePersonalWord: async (publicId, payload) => {
    if (!state.user?.id) return;
    if (String(payload?.languageCode || '').toLowerCase() === 'fa') {
      showToast('واژهٔ فارسی کتابخانهٔ عمومی در این بخش قابل ویرایش نیست.', 'error');
      return;
    }
    const userId = state.user.id;
    try {
      const targetInAll = publicId ? state.allConcepts?.find((c) => c.id === publicId) : null;
      if (targetInAll && (targetInAll.scope !== 'personal' || String(targetInAll.languageCode || '').toLowerCase() === 'fa')) {
        showToast('تنها واژگان شخصی کاربر قابل ویرایش در این بخش هستند.', 'error');
        return;
      }
      const existing = publicId ? await db.getUserRecord('personalConcepts', userId, publicId) : null;
      const conceptId = publicId || uuidV4();
      const baseVer = existing?.version ?? null;
      const existingCatIds = Array.isArray(existing?.categoryIds)
        ? existing.categoryIds
        : (existing?.categoryId ? [existing.categoryId] : []);
      const catIds = Array.isArray(payload.categoryIds)
        ? payload.categoryIds
        : (payload.categoryId ? [payload.categoryId] : existingCatIds);
      const catNames = catIds
        .map((cid) => state.categories.find((c) => c.id === cid)?.name)
        .filter(Boolean);
      const mergedContents = mergePersonalWordContents(existing?.contents, payload.contents);
      const now = Date.now();
      const localRecord = {
        ...(existing || {}),
        ...payload,
        contents: mergedContents,
        id: conceptId,
        scope: 'personal',
        categoryId: payload.categoryId || catIds[0] || null,
        categoryIds: catIds,
        categoryName: catNames[0] || null,
        categoryNames: catNames,
        active: payload.active !== undefined ? Boolean(payload.active) : true,
        version: Number(existing?.version || 1),
        clientCreatedAt: Number(existing?.clientCreatedAt || now),
        clientUpdatedAt: now,
      };

      await db.putUserRecord('personalConcepts', userId, conceptId, localRecord);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_concept',
        entityId: conceptId,
        operation: 'upsert',
        baseVersion: baseVer,
        payload: localRecord,
      });
      await hydrateFromLocalDb();
      closeModal();
      showToast(publicId ? 'واژه شخصی ویرایش شد.' : 'واژه شخصی جدید ذخیره شد.', 'success');
      render();

      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ذخیره واژه شخصی', 'error');
    }
  },

  deletePersonalWord: async (concept) => {
    if (!concept?.id || !state.user?.id) return;
    if (concept.scope !== 'personal' || String(concept.languageCode || '').toLowerCase() === 'fa') {
      showToast('فقط واژگان شخصی قابل انتقال به سطل زباله هستند.', 'error');
      return;
    }
    if (!window.confirm('این واژه شخصی به سطل زباله منتقل شود؟')) return;
    const userId = state.user.id;
    try {
      const existing = await db.getUserRecord('personalConcepts', userId, concept.id);
      const baseVer = existing?.version ?? concept.version ?? null;
      const nowTs = Date.now();
      const trashed = {
        ...(existing || concept),
        active: false,
        status: 'archived',
        clientUpdatedAt: nowTs,
      };
      await db.putUserRecord('personalConcepts', userId, concept.id, trashed);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_concept',
        entityId: concept.id,
        operation: 'delete',
        baseVersion: baseVer,
        payload: { id: concept.id, active: false },
      });
      await hydrateFromLocalDb();
      closeModal();
      showToast('واژه به سطل زباله منتقل شد (از فیلتر سطل زباله قابل بازیابی است).', 'success');
      render();

      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در انتقال واژه به سطل زباله', 'error');
    }
  },

  reactivatePersonalWord: async (concept) => {
    if (!concept?.id || !state.user?.id) return;
    const userId = state.user.id;
    try {
      const existing = await db.getUserRecord('personalConcepts', userId, concept.id);
      const baseRec = existing || concept;
      const baseVer = existing?.version ?? concept.version ?? null;
      const restored = {
        ...baseRec,
        active: true,
        status: 'active',
        clientUpdatedAt: Date.now(),
      };
      await db.putUserRecord('personalConcepts', userId, concept.id, restored);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_concept',
        entityId: concept.id,
        operation: 'upsert',
        baseVersion: baseVer,
        payload: restored,
      });
      await hydrateFromLocalDb();
      if (state.openDetailConceptId === concept.id && modalRoot.classList.contains('open')) {
        const refreshedConcept = state.allConcepts.find((c) => c.id === concept.id);
        if (refreshedConcept) {
          openModal(buildWordDetailModal({ state, actions }, refreshedConcept));
        }
      }
      showToast('واژه شخصی با موفقیت بازیابی شد.', 'success');
      render();

      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در بازیابی واژه', 'error');
    }
  },

  toggleFocusConcept: async (conceptId, explicitNote = undefined) => {
    if (!conceptId || !state.user?.id) return;
    const userId = state.user.id;
    try {
      const existing = await db.getUserRecord('focusConcepts', userId, conceptId);
      const nowTs = Date.now();
      let message = '';
      if (existing && existing.isFocused !== false && explicitNote === undefined) {
        await db.deleteUserRecord('focusConcepts', userId, conceptId);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'focus_concept',
          entityId: conceptId,
          operation: 'delete',
          baseVersion: existing.version ?? null,
          payload: {
            conceptId,
            isFocused: false,
            deleted: true,
            clientUpdatedAt: nowTs,
          },
        });
        message = 'از مخزن کلمات مهم حذف شد.';
      } else {
        const cleanNote = explicitNote !== undefined
          ? (String(explicitNote || '').trim() || null)
          : (existing?.note || null);
        const rec = {
          id: existing?.id || conceptId,
          conceptId,
          isFocused: true,
          priority: Math.max(1, Math.min(5, Number(existing?.priority || 1))),
          note: cleanNote,
          clientUpdatedAt: nowTs,
          version: Number(existing?.version || 1),
        };
        await db.putUserRecord('focusConcepts', userId, conceptId, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'focus_concept',
          entityId: conceptId,
          operation: 'upsert',
          baseVersion: existing?.version ?? null,
          payload: rec,
        });
        message = explicitNote !== undefined ? 'یادداشت تمرکز ذخیره شد.' : 'به مخزن کلمات مهم اضافه شد.';
      }

      await hydrateFromLocalDb();
      if (state.openDetailConceptId === conceptId && modalRoot.classList.contains('open')) {
        const refreshedConcept = state.allConcepts.find((c) => c.id === conceptId);
        if (refreshedConcept) {
          openModal(buildWordDetailModal({ state, actions }, refreshedConcept));
        }
      }
      showToast(message, 'success');
      render();
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در به‌روزرسانی مخزن تمرکز', 'error');
    }
  },

  saveFocusNote: async (conceptId, note) => {
    await actions.toggleFocusConcept(conceptId, note);
  },

  addPersonalRelation: async ({
    sourceConceptId,
    targetConceptId,
    relationType = 'RELATED_TO',
    isBidirectional = false,
    note = null,
  }) => {
    if (!state.user?.id || !sourceConceptId || !targetConceptId) return;
    if (sourceConceptId === targetConceptId) {
      showToast('امکان اتصال یک واژه به خودش وجود ندارد.', 'error');
      return;
    }
    const userId = state.user.id;
    const duplicate = (state.personalRelations || []).some((r) =>
      r.relationType === relationType && (
        (r.sourceConceptId === sourceConceptId && r.targetConceptId === targetConceptId) ||
        (Boolean(r.isBidirectional) && r.sourceConceptId === targetConceptId && r.targetConceptId === sourceConceptId)
      )
    );
    if (duplicate) {
      showToast('این ارتباط از قبل ثبت شده است.', 'info');
      return;
    }

    try {
      const id = uuidV4();
      const rec = {
        id,
        sourceConceptId,
        targetConceptId,
        relationType,
        isBidirectional: Boolean(isBidirectional),
        confidence: 1.0,
        source: 'USER',
        note: String(note || '').trim() || null,
        clientUpdatedAt: Date.now(),
        version: 1,
      };
      await db.putUserRecord('personalRelations', userId, id, rec);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_relation',
        entityId: id,
        operation: 'upsert',
        baseVersion: null,
        payload: rec,
      });

      await hydrateFromLocalDb();
      if (state.openDetailConceptId && modalRoot.classList.contains('open')) {
        const refreshedConcept = state.allConcepts.find((c) => c.id === state.openDetailConceptId);
        if (refreshedConcept) {
          openModal(buildWordDetailModal({ state, actions }, refreshedConcept));
        }
      }
      showToast('ارتباط معنایی ثبت شد.', 'success');
      render();
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ثبت ارتباط معنایی', 'error');
    }
  },

  deletePersonalRelation: async (relationId) => {
    if (!state.user?.id || !relationId) return;
    const userId = state.user.id;
    try {
      const existing = await db.getUserRecord('personalRelations', userId, relationId);
      await db.deleteUserRecord('personalRelations', userId, relationId);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_relation',
        entityId: relationId,
        operation: 'delete',
        baseVersion: existing?.version ?? null,
        payload: {
          id: relationId,
          deleted: true,
          clientUpdatedAt: Date.now(),
        },
      });

      await hydrateFromLocalDb();
      if (state.openDetailConceptId && modalRoot.classList.contains('open')) {
        const refreshedConcept = state.allConcepts.find((c) => c.id === state.openDetailConceptId);
        if (refreshedConcept) {
          openModal(buildWordDetailModal({ state, actions }, refreshedConcept));
        }
      }
      showToast('ارتباط شخصی حذف شد.', 'success');
      render();
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در حذف ارتباط شخصی', 'error');
    }
  },

  openNewCategoryModal: () => {
    actions.openCategoryManagerModal();
  },

  createPersonalCategoryInline: async (rawName, { silentToast = false } = {}) => {
    const cleanName = String(rawName || '').trim();
    if (!cleanName || !state.user?.id) return null;
    const userId = state.user.id;

    const existingPersonal = state.categories.find(
      (c) => c.scope === 'personal' && String(c.name || '').trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (existingPersonal) {
      if (!silentToast) showToast('این دسته‌بندی از قبل وجود دارد و انتخاب شد.', 'info');
      return existingPersonal;
    }

    try {
      const catId = uuidV4();
      const rec = {
        id: catId,
        name: cleanName,
        sortOrder: 100,
        isDefault: false,
        scope: 'personal',
        version: 1,
        clientUpdatedAt: Date.now(),
      };
      await db.putUserRecord('personalCategories', userId, catId, rec);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_category',
        entityId: catId,
        operation: 'upsert',
        baseVersion: 0,
        payload: rec,
      });
      await hydrateFromLocalDb();
      if (!silentToast) showToast('دسته‌بندی شخصی ایجاد شد.', 'success');
      render();
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
      return rec;
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'خطا در ایجاد دسته‌بندی', 'error');
      return null;
    }
  },

  renamePersonalCategory: async (catId, rawNewName) => {
    const cleanName = String(rawNewName || '').trim();
    if (!catId || !cleanName || !state.user?.id) return false;
    const userId = state.user.id;

    const duplicate = state.categories.find(
      (c) => c.scope === 'personal' && c.id !== catId && String(c.name || '').trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      showToast('دسته‌بندی دیگری با همین نام وجود دارد.', 'error');
      return false;
    }

    try {
      const existing = await db.getUserRecord('personalCategories', userId, catId);
      if (!existing) {
        showToast('دسته‌بندی مورد نظر یافت نشد.', 'error');
        return false;
      }
      const nowTs = Date.now();
      const updated = {
        ...existing,
        name: cleanName,
        clientUpdatedAt: nowTs,
      };
      await db.putUserRecord('personalCategories', userId, catId, updated);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_category',
        entityId: catId,
        operation: 'upsert',
        baseVersion: existing.version ?? 1,
        payload: updated,
      });

      // Refresh denormalized category names on personal concepts locally
      const catNameMap = new Map(state.categories.map((c) => [c.id, c.id === catId ? cleanName : c.name]));
      const personalRows = await db.getUserRecords('personalConcepts', userId);
      for (const pc of personalRows) {
        const ids = Array.isArray(pc.categoryIds) ? pc.categoryIds : (pc.categoryId ? [pc.categoryId] : []);
        if (pc.categoryId === catId || ids.includes(catId)) {
          const names = ids.map((id) => catNameMap.get(id)).filter(Boolean);
          await db.putUserRecord('personalConcepts', userId, pc.id, {
            ...pc,
            categoryName: names[0] || null,
            categoryNames: names,
          });
        }
      }

      await hydrateFromLocalDb();
      showToast('نام دسته‌بندی با موفقیت تغییر یافت.', 'success');
      render();
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
      return true;
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'خطا در تغییر نام دسته‌بندی', 'error');
      return false;
    }
  },

  deletePersonalCategory: async (catId) => {
    if (!catId || !state.user?.id) return false;
    const userId = state.user.id;
    try {
      const existing = await db.getUserRecord('personalCategories', userId, catId);
      await db.deleteUserRecord('personalCategories', userId, catId);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_category',
        entityId: catId,
        operation: 'delete',
        baseVersion: existing?.version ?? null,
        payload: { id: catId, deleted: true },
      });

      // Unlink deleted category from local personal concepts (server handles DB unlinking on delete op)
      const catNameMap = new Map(state.categories.filter((c) => c.id !== catId).map((c) => [c.id, c.name]));
      const personalRows = await db.getUserRecords('personalConcepts', userId);
      for (const pc of personalRows) {
        const ids = Array.isArray(pc.categoryIds) ? pc.categoryIds : (pc.categoryId ? [pc.categoryId] : []);
        if (pc.categoryId === catId || ids.includes(catId)) {
          const nextIds = ids.filter((id) => id !== catId);
          const nextNames = nextIds.map((id) => catNameMap.get(id)).filter(Boolean);
          await db.putUserRecord('personalConcepts', userId, pc.id, {
            ...pc,
            categoryId: nextIds[0] || null,
            categoryIds: nextIds,
            categoryName: nextNames[0] || null,
            categoryNames: nextNames,
          });
        }
      }

      if (state.libraryFilter.categoryId === catId) state.libraryFilter.categoryId = 'ALL';
      if (state.reviewSetup.categoryId === catId) state.reviewSetup.categoryId = 'ALL';

      await hydrateFromLocalDb();
      showToast('دسته‌بندی شخصی حذف شد.', 'success');
      render();
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
      return true;
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'خطا در حذف دسته‌بندی', 'error');
      return false;
    }
  },

  saveSettings: async (newSettings) => {
    if (!state.user?.id) return;
    const userId = state.user.id;
    try {
      const existingRows = await db.getUserRecords('settings', userId);
      const existingMap = new Map(existingRows.map((r) => [r.key, r]));
      const now = Date.now();
      const entries = [];

      for (const [key, value] of Object.entries(newSettings)) {
        const prev = existingMap.get(key);
        const baseVer = prev?.version ?? null;
        const rec = {
          key,
          value,
          version: Number(prev?.version || 1),
          clientUpdatedAt: now,
        };
        entries.push(rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'user_setting',
          entityId: key,
          operation: 'upsert',
          baseVersion: baseVer,
          payload: rec,
        });
      }

      await db.putUserRecordsBatch('settings', userId, entries, (x) => x.key);
      await hydrateFromLocalDb();
      showToast('تنظیمات ذخیره شد.', 'success');
      render();

      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ذخیره تنظیمات', 'error');
    }
  },

  updateSettingPatch: async (patch, options = {}) => {
    if (!state.user?.id || !patch || typeof patch !== 'object') return;
    const userId = state.user.id;
    const normalizedPatch = { ...patch };
    // Keep Android <-> Web alias keys synchronized automatically
    if (normalizedPatch.defaultDirection !== undefined) {
      normalizedPatch.appLanguageDirection = normalizedPatch.defaultDirection;
    }
    if (normalizedPatch.defaultMode !== undefined) {
      normalizedPatch.defaultReviewMode = normalizedPatch.defaultMode;
    }
    if (normalizedPatch.desiredRetention !== undefined) {
      normalizedPatch.fsrsDesiredRetention = normalizedPatch.desiredRetention;
    }
    if (normalizedPatch.themeMode !== undefined) {
      normalizedPatch.isDark = normalizedPatch.themeMode === 'DARK';
    }
    try {
      const existingRows = await db.getUserRecords('settings', userId);
      const existingMap = new Map(existingRows.map((r) => [r.key, r]));
      const ts = Date.now();
      const entries = [];
      for (const [key, value] of Object.entries(normalizedPatch)) {
        const prev = existingMap.get(key);
        const baseVer = prev?.version ?? null;
        const rec = {
          key,
          value,
          version: Number(prev?.version || 1),
          clientUpdatedAt: ts,
        };
        entries.push(rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'user_setting',
          entityId: key,
          operation: 'upsert',
          baseVersion: baseVer,
          payload: rec,
        });
      }
      await db.putUserRecordsBatch('settings', userId, entries, (x) => x.key);
      await hydrateFromLocalDb();
      if (!options.silent) {
        showToast('تنظیمات اعمال شد.', 'success');
      }
      render();
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ذخیره تنظیمات', 'error');
    }
  },

  loadDevices: async () => {
    try {
      const res = await api.devices();
      state.devices = res?.items || [];
      render();
    } catch {}
  },

  revokeDevice: async (deviceId) => {
    if (!window.confirm('دسترسی این دستگاه لغو شود؟')) return;
    try {
      await api.revokeDevice(deviceId);
      showToast('دسترسی دستگاه لغو شد.', 'success');
      await actions.loadDevices();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در لغو دستگاه', 'error');
    }
  },

  // ---- Admin Actions ----
  loadAdminUsers: async (subscriptionFilter = state.adminUsersSubscriptionFilter || 'all') => {
    const cleanFilter = String(subscriptionFilter || 'all');
    state.adminUsersSubscriptionFilter = cleanFilter;
    const request = Symbol();
    state.adminRequest = request;
    try {
      let res;
      try {
        res = await api.adminDirectory({ ...state.adminQuery, subscriptionFilter: cleanFilter });
      } catch (error) {
        if (error.code !== 'MIGRATION_REQUIRED') throw error;
        res = await api.adminListUsers(0, 200, cleanFilter);
      }
      if (state.adminRequest !== request || state.user?.role !== 'admin') return;
      state.adminDirectory = res?.summary ? res : null;
      if (state.adminDirectory) state.adminQuery = { ...state.adminQuery, page: res.page };
      state.adminUsers = res?.items || [];
      render();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در دریافت لیست کاربران', 'error');
    }
  },

  loadAdminSubscriptionPolicy: async () => {
    if (state.user?.role !== 'admin') return;
    try {
      const [policyResult, setupResult, readyResult] = await Promise.allSettled([
        api.adminGetSubscriptionPolicy(),
        api.adminSetupStatus(),
        api.ready(),
      ]);
      if (policyResult.status === 'fulfilled' && policyResult.value?.policy) {
        state.adminSubscriptionPolicy = policyResult.value.policy;
      }
      if (readyResult.status === 'fulfilled' && readyResult.value?.v5Cutover) {
        const previousMode = resolveEffectiveV5CutoverMode(state.settings, state.serverCutover);
        state.serverCutover = readyResult.value.v5Cutover;
        refreshStatsForCutoverChange(previousMode);
      }
      if (setupResult.status === 'fulfilled' && setupResult.value && typeof setupResult.value.migrationsReady === 'boolean') {
        state.adminMigrationStatusKnown = true;
        state.adminMigrationPending = setupResult.value.migrationsReady === false;
        state.adminMigrationError = null;
      } else {
        state.adminMigrationStatusKnown = false;
        state.adminMigrationError = setupResult.status === 'rejected'
          ? (setupResult.reason instanceof ApiError ? setupResult.reason.message : 'خطا در بررسی وضعیت مهاجرت پایگاه داده')
          : 'پاسخ معتبری از بررسی وضعیت مهاجرت دریافت نشد.';
      }
      render();
    } catch {
      // Keep default policy fallback cleanly
    }
  },

  adminUpdateSubscriptionPolicy: async (payload) => {
    if (state.user?.role !== 'admin') return;
    state.adminSubscriptionPolicyBusy = true;
    render();
    try {
      const res = await api.adminUpdateSubscriptionPolicy(payload);
      if (res?.policy) {
        state.adminSubscriptionPolicy = res.policy;
      }
      await actions.refreshSubscriptionStatus({ silent: true });
      showToast('تنظیمات اشتراک ذخیره شد.', 'success');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ذخیره تنظیمات اشتراک', 'error');
    } finally {
      state.adminSubscriptionPolicyBusy = false;
      render();
    }
  },

  adminApplyMigrations: async () => {
    if (state.user?.role !== 'admin' || state.adminMigrationBusy) return;
    state.adminMigrationBusy = true;
    state.adminMigrationError = null;
    render();
    try {
      const res = await api.adminApplyMigrations();
      state.adminMigrationStatusKnown = true;
      state.adminMigrationPending = Boolean(res && res.ready === false);
      state.adminMigrationError = null;
      showToast('مهاجرت دیتابیس با موفقیت اجرا شد.', 'success');
      await Promise.all([
        actions.refreshSubscriptionStatus({ silent: true }),
        actions.loadAdminSubscriptionPolicy(),
        actions.loadAdminUsers(state.adminUsersSubscriptionFilter || 'all'),
      ]);
    } catch (e) {
      const errMsg = e instanceof ApiError ? e.message : 'خطا یا وقفه زمانی در اجرای مهاجرت دیتابیس';
      const verify = await api.adminSetupStatus().catch(() => null);
      if (verify && typeof verify.migrationsReady === 'boolean') {
        state.adminMigrationStatusKnown = true;
        state.adminMigrationPending = verify.migrationsReady === false;
        if (verify.migrationsReady) {
          state.adminMigrationError = null;
          showToast('اتصال پاسخ با وقفه قطع شد، اما بررسی مجدد تایید کرد که مهاجرت‌ها اکنون کامل شده‌اند.', 'success');
          await Promise.all([
            actions.refreshSubscriptionStatus({ silent: true }),
            actions.loadAdminUsers(state.adminUsersSubscriptionFilter || 'all'),
          ]);
        } else {
          state.adminMigrationError = errMsg;
          showToast(errMsg, 'error');
        }
      } else {
        state.adminMigrationStatusKnown = false;
        state.adminMigrationError = errMsg;
        showToast(errMsg, 'error');
      }
    } finally {
      state.adminMigrationBusy = false;
      render();
    }
  },

  loadAdminStorageDiagnostics: async () => {
    if (state.user?.role !== 'admin' || state.adminStorageBusy) return;
    state.adminStorageBusy = true;
    state.adminStorageError = null;
    render();
    try {
      const report = await api.adminStorageDiagnostics();
      state.adminStorageReport = report || null;
      showToast('گزارش حجم پایگاه داده دریافت شد.', 'success');
    } catch (e) {
      state.adminStorageError = e instanceof ApiError ? e.message : 'خطا در دریافت گزارش حجم پایگاه داده';
      showToast(state.adminStorageError, 'error');
    } finally {
      state.adminStorageBusy = false;
      render();
    }
  },

  loadAdminSnapshotDiagnostics: async () => {
    if (state.user?.role !== 'admin' || state.adminSnapshotDiagBusy) return;
    state.adminSnapshotDiagBusy = true;
    state.adminSnapshotDiagError = null;
    render();
    try {
      state.adminSnapshotDiagReport = await api.adminSnapshotDiagnostics();
      showToast('گزارش تشخیصی Snapshot دریافت شد.', 'success');
    } catch (e) {
      state.adminSnapshotDiagError = e instanceof ApiError ? e.message : 'خطا در دریافت گزارش تشخیصی Snapshot';
      showToast(state.adminSnapshotDiagError, 'error');
    } finally {
      state.adminSnapshotDiagBusy = false;
      render();
    }
  },

  probeAdminSnapshot: async (cursor = 0, limit = 1) => {
    if (state.user?.role !== 'admin' || state.adminSnapshotDiagBusy) return;
    state.adminSnapshotDiagBusy = true;
    state.adminSnapshotDiagError = null;
    state.adminSnapshotProbeCursor = Number(cursor) || 0;
    state.adminSnapshotProbeLimit = Math.max(1, Math.min(100, Number(limit) || 1));
    render();
    try {
      const res = await api.adminProbeSnapshot(state.adminSnapshotProbeCursor, state.adminSnapshotProbeLimit);
      state.adminSnapshotProbeResult = res || null;
      if (res?.ok) {
        showToast(`آزمایش cursor=${state.adminSnapshotProbeCursor} موفق بود.`, 'success');
      } else {
        showToast(`خطا در cursor=${state.adminSnapshotProbeCursor}: ${res?.failure?.stage || 'نامشخص'}`, 'error');
        // Refresh ring buffer so latest recorded entry shows immediately.
        try {
          state.adminSnapshotDiagReport = await api.adminSnapshotDiagnostics();
        } catch {
          // Keep probe result visible.
        }
      }
    } catch (e) {
      state.adminSnapshotDiagError = e instanceof ApiError ? e.message : 'خطا در اجرای آزمایش زنده Snapshot';
      showToast(state.adminSnapshotDiagError, 'error');
    } finally {
      state.adminSnapshotDiagBusy = false;
      render();
    }
  },

  probeAdminSnapshotRelations: async (cursor = 0, limit = 1) => {
    if (state.user?.role !== 'admin' || state.adminSnapshotDiagBusy) return;
    state.adminSnapshotDiagBusy = true;
    state.adminSnapshotDiagError = null;
    state.adminSnapshotProbeCursor = Number(cursor) || 0;
    state.adminSnapshotProbeLimit = Math.max(1, Math.min(100, Number(limit) || 1));
    render();
    try {
      const res = await api.adminProbeSnapshotRelations(state.adminSnapshotProbeCursor, state.adminSnapshotProbeLimit);
      state.adminSnapshotRelationsProbeResult = res || null;
      if (res?.ok) {
        showToast(`بررسی دو شاخه روابط cursor=${state.adminSnapshotProbeCursor} موفق بود.`, 'success');
      } else {
        showToast(`خطا در بررسی دو شاخه روابط cursor=${state.adminSnapshotProbeCursor}`, 'error');
      }
    } catch (e) {
      state.adminSnapshotDiagError = e instanceof ApiError ? e.message : 'خطا در بررسی دو شاخه روابط';
      showToast(state.adminSnapshotDiagError, 'error');
    } finally {
      state.adminSnapshotDiagBusy = false;
      render();
    }
  },

  runAdminSnapshotRelationsAudit: async (lang = 'es') => {
    if (state.user?.role !== 'admin' || state.adminSnapshotDiagBusy) return;
    state.adminSnapshotDiagBusy = true;
    state.adminSnapshotDiagError = null;
    render();
    try {
      const res = await api.adminSnapshotRelationsAudit(lang);
      state.adminSnapshotRelationsAuditResult = res || null;
      if (res?.ok) {
        showToast('گزارش ممیزی علت مغایرت روابط دریافت شد.', 'success');
      } else {
        showToast('اجرای ممیزی روابط ناموفق بود.', 'error');
      }
    } catch (e) {
      state.adminSnapshotDiagError = e instanceof ApiError ? e.message : 'خطا در اجرای ممیزی علت مغایرت روابط';
      showToast(state.adminSnapshotDiagError, 'error');
    } finally {
      state.adminSnapshotDiagBusy = false;
      render();
    }
  },

  runAdminSnapshotDualIdAudit: async () => {
    if (state.user?.role !== 'admin' || state.adminSnapshotDiagBusy) return;
    state.adminSnapshotDiagBusy = true;
    state.adminSnapshotDiagError = null;
    render();
    try {
      const res = await api.adminSnapshotDualIdAudit();
      state.adminSnapshotDualIdAuditResult = res || null;
      if (res?.ok) {
        showToast('گزارش ممیزی شناسه‌های داخلی و عمومی دریافت شد.', 'success');
      } else {
        showToast('اجرای ممیزی شناسه‌های داخلی و عمومی ناموفق بود.', 'error');
      }
    } catch (e) {
      state.adminSnapshotDiagError = e instanceof ApiError ? e.message : 'خطا در اجرای ممیزی شناسه‌های داخلی و عمومی';
      showToast(state.adminSnapshotDiagError, 'error');
    } finally {
      state.adminSnapshotDiagBusy = false;
      render();
    }
  },

  clearAdminSnapshotDiagnostics: async () => {
    if (state.user?.role !== 'admin' || state.adminSnapshotDiagBusy) return;
    state.adminSnapshotDiagBusy = true;
    state.adminSnapshotDiagError = null;
    render();
    try {
      await api.adminClearSnapshotDiagnostics();
      state.adminSnapshotProbeResult = null;
      state.adminSnapshotRelationsProbeResult = null;
      state.adminSnapshotRelationsAuditResult = null;
      state.adminSnapshotDualIdAuditResult = null;
      state.adminSnapshotDiagReport = await api.adminSnapshotDiagnostics();
      showToast('لاگ تشخیصی Snapshot پاک شد.', 'success');
    } catch (e) {
      state.adminSnapshotDiagError = e instanceof ApiError ? e.message : 'خطا در پاک کردن لاگ تشخیصی Snapshot';
      showToast(state.adminSnapshotDiagError, 'error');
    } finally {
      state.adminSnapshotDiagBusy = false;
      render();
    }
  },

  copyAdminSnapshotDiagnostics: async () => {
    const payload = {
      report: state.adminSnapshotDiagReport || null,
      lastProbe: state.adminSnapshotProbeResult || null,
      relationsProbe: state.adminSnapshotRelationsProbeResult || null,
      relationsAudit: state.adminSnapshotRelationsAuditResult || null,
      dualIdAudit: state.adminSnapshotDualIdAuditResult || null,
    };
    const text = JSON.stringify(payload, null, 2);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        showToast('گزارش تشخیصی Snapshot در کلیپ‌بورد کپی شد.', 'success');
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.getElementById('admin-snapshot-diag-json');
      if (ta) {
        ta.focus();
        ta.select();
        if (document.execCommand && document.execCommand('copy')) {
          showToast('گزارش تشخیصی کپی شد.', 'success');
          return;
        }
      }
    } catch {
      // Ignore
    }
    showToast('متن JSON داخل کادر انتخاب شد؛ لطفاً دستی کپی کنید.', 'info');
  },

  loadAdminPersianCatalog: async (overrides = null) => {
    if (state.user?.role !== 'admin' || state.adminPersianCatalogBusy) return;
    const nextQuery = {
      ...(state.adminPersianCatalogQuery || {
        q: '',
        classification: 'unclassified',
        stage: '',
        difficulty: '',
        ambiguity: 'all',
        cursor: 0,
        limit: 25,
      }),
      ...(overrides && typeof overrides === 'object' ? overrides : {}),
    };
    nextQuery.cursor = Math.max(0, Number(nextQuery.cursor) || 0);
    nextQuery.limit = Math.max(1, Math.min(100, Number(nextQuery.limit) || 25));
    state.adminPersianCatalogQuery = nextQuery;
    state.adminPersianCatalogBusy = true;
    state.adminPersianCatalogError = null;
    render();
    try {
      const res = await api.adminListPersianCatalog(nextQuery);
      state.adminPersianCatalog = res || null;
      if (res && typeof res.latestRevision === 'number' && res.latestRevision > (Number(state.globalRevision) || 0)) {
        state.globalRevision = res.latestRevision;
      }
      if (!res?.schemaReady) {
        showToast('اسکیمای دوزبانه هنوز روی سرور آماده نیست.', 'info');
      }
    } catch (e) {
      state.adminPersianCatalogError = e instanceof ApiError ? e.message : 'خطا در دریافت فهرست مستقل واژگان فارسی';
      showToast(state.adminPersianCatalogError, 'error');
    } finally {
      state.adminPersianCatalogBusy = false;
      render();
    }
  },

  setAdminPersianCatalogEdit: (item, field, value) => {
    if (state.user?.role !== 'admin' || !item?.id) return;
    const edits = { ...(state.adminPersianCatalogEdits || {}) };
    const current = { ...(edits[item.id] || {}) };

    const normOrigStage = item.priorityStage === null || item.priorityStage === undefined ? null : Number(item.priorityStage);
    const normOrigDiff = String(item.defaultDifficulty || 'EASY').toUpperCase();
    const normOrigRole = item.grammarRole ? String(item.grammarRole).toUpperCase() : null;
    const normOrigNeg = Boolean(item.isNegative);
    const normOrigCat = item.primaryCategoryId ? String(item.primaryCategoryId) : null;

    let normalized = value;
    let orig = null;
    if (field === 'priorityStage') {
      normalized = (value === '' || value === null || value === undefined) ? null : Number(value);
      orig = normOrigStage;
    } else if (field === 'defaultDifficulty') {
      normalized = String(value || 'EASY').toUpperCase();
      orig = normOrigDiff;
    } else if (field === 'grammarRole') {
      normalized = (value === '' || value === null || value === undefined) ? null : String(value).toUpperCase();
      orig = normOrigRole;
    } else if (field === 'isNegative') {
      normalized = Boolean(value);
      orig = normOrigNeg;
    } else if (field === 'primaryCategoryId') {
      normalized = (value === '' || value === null || value === undefined) ? null : String(value);
      orig = normOrigCat;
    } else {
      return;
    }

    if (normalized === orig) {
      delete current[field];
    } else {
      current[field] = normalized;
    }

    if (Object.keys(current).length === 0) {
      delete edits[item.id];
    } else {
      edits[item.id] = current;
    }

    state.adminPersianCatalogEdits = edits;
    state.adminPersianCatalogPreview = null;
    render();
  },

  clearAdminPersianCatalogEdits: () => {
    state.adminPersianCatalogEdits = {};
    state.adminPersianCatalogPreview = null;
    state.adminPersianCatalogError = null;
    render();
  },

  setAdminPersianCatalogNote: (note) => {
    state.adminPersianCatalogNote = String(note || '').slice(0, 300);
  },

  previewAdminPersianCatalogEdits: async () => {
    if (state.user?.role !== 'admin' || state.adminPersianCatalogBusy) return;
    const edits = state.adminPersianCatalogEdits || {};
    const items = Object.entries(edits)
      .filter(([, fields]) => fields && Object.keys(fields).length > 0)
      .map(([id, fields]) => ({ id, ...fields }));
    if (items.length === 0) {
      showToast('تغییری برای پیش‌نمایش وجود ندارد.', 'info');
      return;
    }
    state.adminPersianCatalogBusy = true;
    state.adminPersianCatalogError = null;
    render();
    try {
      const res = await api.adminUpdatePersianCatalog({
        items,
        dryRun: true,
        note: String(state.adminPersianCatalogNote || '').trim(),
      });
      state.adminPersianCatalogPreview = res || null;
      showToast(`پیش‌نمایش آماده شد (${res?.wouldUpdateCount ?? 0} مدخل).`, 'success');
    } catch (e) {
      state.adminPersianCatalogError = e instanceof ApiError ? e.message : 'خطا در پیش‌نمایش تغییرات فارسی';
      showToast(state.adminPersianCatalogError, 'error');
    } finally {
      state.adminPersianCatalogBusy = false;
      render();
    }
  },

  saveAdminPersianCatalogEdits: async (singleConceptId = null) => {
    if (state.user?.role !== 'admin' || state.adminPersianCatalogBusy) return;
    const edits = state.adminPersianCatalogEdits || {};
    const entries = singleConceptId
      ? (edits[singleConceptId] ? [[singleConceptId, edits[singleConceptId]]] : [])
      : Object.entries(edits);
    const items = entries
      .filter(([, fields]) => fields && Object.keys(fields).length > 0)
      .map(([id, fields]) => ({ id, ...fields }));
    if (items.length === 0) {
      showToast('تغییری برای ذخیره وجود ندارد.', 'info');
      return;
    }
    state.adminPersianCatalogBusy = true;
    state.adminPersianCatalogError = null;
    render();
    try {
      const res = await api.adminUpdatePersianCatalog({
        items,
        dryRun: false,
        note: String(state.adminPersianCatalogNote || '').trim(),
      });
      const nextEdits = { ...edits };
      for (const item of items) {
        delete nextEdits[item.id];
      }
      state.adminPersianCatalogEdits = nextEdits;
      state.adminPersianCatalogPreview = null;
      if (!singleConceptId) {
        state.adminPersianCatalogNote = '';
      }
      if (res && typeof res.revisionNumber === 'number' && res.revisionNumber > (Number(state.globalRevision) || 0)) {
        state.globalRevision = res.revisionNumber;
      }
      showToast(
        `${res?.updatedCount ?? items.length} مدخل فارسی ذخیره شد (نسخه ${res?.revisionNumber ?? '-'}).`,
        'success'
      );
      const refreshed = await api.adminListPersianCatalog(state.adminPersianCatalogQuery || {});
      state.adminPersianCatalog = refreshed || state.adminPersianCatalog;
    } catch (e) {
      state.adminPersianCatalogError = e instanceof ApiError ? e.message : 'خطا در ذخیره تغییرات واژگان فارسی';
      showToast(state.adminPersianCatalogError, 'error');
    } finally {
      state.adminPersianCatalogBusy = false;
      render();
    }
  },

  copyAdminStorageDiagnostics: async () => {
    if (!state.adminStorageReport) return;
    const text = JSON.stringify(state.adminStorageReport, null, 2);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        showToast('گزارش JSON در کلیپ‌بورد کپی شد.', 'success');
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.getElementById('admin-storage-json');
      if (ta) {
        ta.focus();
        ta.select();
        if (document.execCommand && document.execCommand('copy')) {
          showToast('گزارش JSON کپی شد.', 'success');
          return;
        }
      }
    } catch {
      // Ignore
    }
    showToast('متن JSON داخل کادر انتخاب شد؛ لطفاً دستی کپی کنید.', 'info');
  },

  adminOptimizeStorage: async (rebuild = false) => {
    if (state.user?.role !== 'admin' || state.adminOptimizationBusy || state.adminStorageBusy) return;
    const owner = state.user.id;
    const key = 'yadin.maintenance.v2.' + owner;
    let run = state.maintenanceRun;
    if (!run) {
      try { run = JSON.parse(sessionStorage.getItem(key)); } catch {}
    }
    const jobs = [
      ['access','توکن‌های دسترسی'], ['refresh','توکن‌های تمدید'],
      ['operations','عملیات قدیمی'], ['results','نتایج همگام‌سازی'],
      ['stale','جلسه‌های رهاشده'], ['closedLogs','لاگ جلسه‌های بسته'], ['items','آیتم‌های جلسه‌های بسته'],
      ['historyLogs','لاگ تاریخچه'], ['options','گزینه‌های آزمون'],
      ['vocabulary','رونوشت انتشار'], ['duplicates','تغییرات میانی'],
      ['attempts','تلاش‌های قدیمی'], ['audit','لاگ حسابرسی قدیمی'],
      ['adminRequests','درخواست‌های مدیریتی قدیمی'], ['rateLimits','محدودیت نرخ منقضی'],
    ];
    if (rebuild) {
      const tables = state.adminOptimizationResult?.tables;
      if (!tables || !Object.keys(tables).length) return;
      run = { jobs: Object.entries(tables).map(([table, job]) => ['rebuild:' + job, 'بازسازی ' + table]), rebuild: true };
    }
    if (!run?.jobs?.length || run.index >= run.jobs.length) run = { jobs };
    if (run.index == null) Object.assign(run, {index:0, cursor:0, affected:0, tables:{}, before:state.adminStorageReport?.summary?.totalAllocatedMb});
    const save = () => {
      state.maintenanceRun = run;
      try { sessionStorage.setItem(key, JSON.stringify(run)); } catch {}
    };
    state.adminOptimizationBusy = true;
    state.adminOptimizationError = null;
    state.adminOptimizationResult = null;
    let label = '';
    try {
      while (run.index < run.jobs.length) {
        if (state.user?.id !== owner || state.user?.role !== 'admin') return;
        const [step, title] = run.jobs[run.index];
        label = `مرحله ${run.index + 1} از ${run.jobs.length}، ${title}، نشانگر ${run.cursor}`;
        state.maintenanceProgress = label + ' • تغییرات ثبت‌شده ' + run.affected;
        save();
        render();
        const result = await api.request('POST', '/admin/maintenance/optimize-storage', {body:{step, cursor:run.cursor}});
        if (state.user?.id !== owner) return;
        if (typeof result?.done !== 'boolean' || (!result.done && !(result.cursor > run.cursor))) {
          throw new Error('پاسخ مرحله معتبر نیست. نسخه سرور و وب را بررسی کنید.');
        }
        run.affected += result.affected;
        if (result.affected > 0) run.tables[result.table] = step;
        run.cursor = result.done ? 0 : result.cursor;
        if (result.done) run.index++;
        save();
        if (run.index < run.jobs.length) await new Promise(resolve => setTimeout(resolve, 550));
      }
      try { sessionStorage.removeItem(key); } catch {}
      state.maintenanceRun = null;
      state.adminOptimizationResult = run;
      await actions.loadAdminStorageDiagnostics();
      if (!state.adminStorageError) run.after = state.adminStorageReport?.summary?.totalAllocatedMb;
    } catch (e) {
      if (state.user?.id === owner) state.adminOptimizationError =
        label + ' — ' + (e.message || 'ارتباط قطع شد') + ' • برای ادامه دوباره دکمه را بزنید.';
    } finally {
      state.adminOptimizationBusy = false;
      state.maintenanceProgress = '';
      render();
    }
  },

  openAdminSubscriptionModal: (user) => {
    if (state.user?.role !== 'admin' || !user) return;
    openModal(buildAdminSubscriptionModal({ state, actions }, user));
  },

  adminMutateSubscription: async (userId, payload) => {
    if (state.user?.role !== 'admin' || !userId) return null;
    try {
      const res = await api.adminMutateSubscription(userId, payload);
      const updatedUser = res?.user || null;
      if (updatedUser) {
        state.adminUsers = (state.adminUsers || []).map((u) => (u.id === updatedUser.id ? updatedUser : u));
        if (state.user?.id === updatedUser.id) {
          await actions.refreshSubscriptionStatus({ silent: true });
        }
      }
      showToast('تغییر اشتراک با موفقیت ثبت شد.', 'success');
      actions.loadAdminUsers(state.adminUsersSubscriptionFilter || 'all').catch(() => {});
      return updatedUser;
    } catch (e) {
      const messages = {
        DOWNGRADE_CONFIRMATION_REQUIRED: 'تغییر اعتبار تأیید نشد. اشتراک را دوباره بررسی کنید.',
        INVALID_SUBSCRIPTION_STATE: 'این تغییر برای وضعیت فعلی اشتراک امکان‌پذیر نیست.',
        ADMIN_SUBSCRIPTION_PROTECTED: 'اشتراک مدیر فعال همیشه نامحدود است.',
        VALIDATION_ERROR: 'تاریخ، مدت و دلیل تغییر اشتراک را بررسی کنید.',
      };
      showToast(messages[e?.code] || (e?.status === 409
        ? 'اشتراک تغییر کرده است. اطلاعات کاربر را دوباره دریافت کنید.'
        : 'تغییر اشتراک انجام نشد. دوباره تلاش کنید.'), 'error');
      return null;
    }
  },

  loadAdminUserSubscriptionHistory: async (userId) => {
    const res = await api.adminSubscriptionHistory(userId, 50);
    return res?.items || [];
  },

  adminCreateUser: async (payload) => {
    try {
      await api.adminCreateUser(payload);
      showToast('کاربر جدید با موفقیت ایجاد شد.', 'success');
      await actions.loadAdminUsers(state.adminUsersSubscriptionFilter || 'all');
      return true;
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ایجاد کاربر', 'error');
    }
  },

  adminToggleUserStatus: async (u) => {
    const nextStatus = u.status === 'active' ? 'disabled' : 'active';
    try {
      await api.adminUpdateUser(u.id, { status: nextStatus });
      showToast(`وضعیت کاربر به ${nextStatus === 'active' ? 'فعال' : 'غیرفعال'} تغییر کرد.`, 'success');
      await actions.loadAdminUsers(state.adminUsersSubscriptionFilter || 'all');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در تغییر وضعیت کاربر', 'error');
    }
  },

  openAdminResetPasswordModal: (u) => {
    const form = el('form', {
      className: 'modal-card stack',
      onSubmit: async (e) => {
        e.preventDefault();
        const pw = String(new FormData(e.target).get('password') || '');
        try {
          await api.adminResetPassword(u.id, pw);
          closeModal();
          showToast('رمز عبور تغییر یافت و نشست‌های قبلی کاربر باطل شد.', 'success');
        } catch (err) {
          showToast(err instanceof ApiError ? err.message : 'خطا در تغییر رمز', 'error');
        }
      },
    },
      el('div', { className: 'row-between' },
        el('h3', { style: { margin: 0 } }, `تغییر رمز عبور: ${u.displayName}`),
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: closeModal }, 'بستن')
      ),
      el('div', { className: 'field' },
        el('label', { for: 'rp-pw' }, 'رمز عبور جدید (حداقل ۱۰ کاراکتر)'),
        el('input', { id: 'rp-pw', name: 'password', type: 'password', className: 'input es-text', required: true, minlength: 10 })
      ),
      el('button', { type: 'submit', className: 'btn btn-danger' }, 'تأیید و ابطال نشست‌های کاربر')
    );
    openModal(form);
  },

  loadAdminDrafts: async (showErrors = false) => {
    if (state.user?.role !== 'admin') return;
    state.adminDraftsBusy = true;
    try {
      const res = await api.adminListVocabularyDrafts();
      const items = Array.isArray(res?.items) ? res.items : [];
      state.adminDrafts = items;
      const map = new Map();
      for (const d of items) map.set(d.conceptId, d);
      state.adminDraftsMap = map;
      state.adminDraftMeta = {
        totalCount: Number(res?.totalCount ?? items.length),
        upsertCount: Number(res?.upsertCount ?? 0),
        deleteCount: Number(res?.deleteCount ?? 0),
        currentRevision: Number(res?.currentRevision ?? state.globalRevision ?? 0),
        nextRevision: res?.nextRevision,
      };
    } catch (e) {
      if (showErrors) {
        showToast(e instanceof ApiError ? e.message : 'خطا در دریافت صف پیش‌نویس واژگان', 'error');
      }
    } finally {
      state.adminDraftsBusy = false;
      render();
    }
  },

  adminStageGlobalUpsert: async (conceptPayload) => {
    try {
      const res = await api.adminStageVocabularyDraft({
        operation: 'upsert',
        concept: conceptPayload,
      });
      closeModal();
      await actions.loadAdminDrafts(false);
      const total = Number(res?.totalCount ?? state.adminDrafts.length);
      showToast(`در صف انتشار ذخیره شد (${formatFaNumber(total)} تغییر آماده انتشار؛ نسخه عمومی هنوز عوض نشده است).`, 'success');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ذخیره پیش‌نویس واژه عمومی', 'error');
    }
  },

  adminStageGlobalDelete: async (concept) => {
    if (!concept?.id) return;
    if (!window.confirm('این واژه عمومی در صف بایگانی نسخه بعدی قرار بگیرد؟ (تا زمان انتشار دستی، برای کاربران حذف نمی‌شود و سابقه یادگیری حفظ می‌گردد.)')) {
      return;
    }
    try {
      const res = await api.adminStageVocabularyDraft({
        operation: 'delete',
        conceptId: concept.id,
      });
      closeModal();
      await actions.loadAdminDrafts(false);
      const total = Number(res?.totalCount ?? state.adminDrafts.length);
      showToast(`در صف بایگانی ثبت شد (${formatFaNumber(total)} تغییر آماده انتشار).`, 'success');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ثبت صف بایگانی', 'error');
    }
  },

  adminRemoveDraft: async (conceptId, closeActiveModal = false) => {
    try {
      await api.adminRemoveVocabularyDraft(conceptId);
      if (closeActiveModal) closeModal();
      await actions.loadAdminDrafts(false);
      showToast('پیش‌نویس این واژه از صف انتشار حذف شد.', 'info');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در حذف پیش‌نویس از صف', 'error');
    }
  },

  adminClearDrafts: async () => {
    if (state.adminDrafts.length === 0) return;
    if (!window.confirm(`آیا مطمئن هستید همه ${formatFaNumber(state.adminDrafts.length)} تغییر در صف پیش‌نویس پاک شود؟`)) return;
    try {
      await api.adminClearVocabularyDrafts();
      await actions.loadAdminDrafts(false);
      showToast('کل صف پیش‌نویس پاک‌سازی شد.', 'info');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در پاک‌سازی صف پیش‌نویس', 'error');
    }
  },

  adminPublishAllDrafts: async (changelogFa = '') => {
    const count = state.adminDrafts.length;
    if (count === 0 || state.adminPublishBusy) return;
    if (!window.confirm(`همه ${formatFaNumber(count)} تغییر موجود در صف به‌صورت یکجا به‌عنوان یک نسخه جدید کتابخانهٔ عمومی برای همه کاربران منتشر شود؟`)) {
      return;
    }
    state.adminPublishBusy = true;
    render();
    try {
      const res = await api.adminPublishVocabularyDrafts({
        changelogFa: changelogFa || undefined,
      });
      showToast(
        `نسخه ${formatFaNumber(res?.revisionNumber)} کتابخانهٔ عمومی با موفقیت منتشر شد (${formatFaNumber(res?.upsertedCount)} ویرایش/افزودن، ${formatFaNumber(res?.deletedCount)} بایگانی).`,
        'success'
      );
      await actions.loadAdminDrafts(false);
      await actions.syncNow();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در انتشار نسخه جدید کتابخانهٔ عمومی', 'error');
    } finally {
      state.adminPublishBusy = false;
      render();
    }
  },

  adminPublishConcept: async (payload) => {
    try {
      const res = await api.adminPublishVocabulary(payload);
      showToast(`نسخه ${formatFaNumber(res?.revisionNumber)} کتابخانهٔ عمومی منتشر شد.`, 'success');
      await actions.syncNow();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در انتشار نسخه عمومی', 'error');
    }
  },

  adminImportSeed: async (relationsOnly = false) => {
    const message = relationsOnly
      ? 'روابط موجود در بستهٔ رسمی به واژه‌های کتابخانهٔ عمومی اضافه شوند؟'
      : 'بستهٔ رسمی وارد شود؟ این گزینه می‌تواند متن، دسته‌بندی و دشواری واژه‌های عمومی موجود را جایگزین کند.';
    if (!window.confirm(message)) return;
    state.adminSeedBusy = true;
    render();
    try {
      const res = await api.adminImportSeed(relationsOnly);
      showToast(
        relationsOnly
          ? `${formatFaNumber(res?.relationsImported ?? 0)} رابطهٔ جدید اضافه شد.`
          : res?.alreadyImported
          ? `نسخه ${formatFaNumber(res.seedRevision)} از قبل وارد شده است (${formatFaNumber(res.conceptsImported)} واژه).`
          : `${formatFaNumber(res?.conceptsImported)} واژه با موفقیت وارد شد.`,
        'success'
      );
      await actions.syncNow();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در افزودن کلمات', 'error');
    } finally {
      state.adminSeedBusy = false;
      render();
    }
  },

  loadAndroidAppVersion: async () => {
    try {
      const info = await api.appVersion();
      if (info && typeof info === 'object') {
        state.androidAppVersion = info;
        render();
      }
    } catch {
      // Non-critical metadata fetch; silently keep default fallback
    }
  },

  adminSaveAppVersion: async (payload) => {
    state.androidAppVersionBusy = true;
    render();
    try {
      const updated = await api.adminUpdateAppVersion(payload);
      state.androidAppVersion = updated;
      showToast(`نسخه ${updated?.versionName || payload.versionName} اندروید با موفقیت ثبت و منتشر شد.`, 'success');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ثبت نسخه جدید اندروید', 'error');
    } finally {
      state.androidAppVersionBusy = false;
      render();
    }
  },
};

function resetSessionState() {
  loadingLocalSession = false;
  state.initialLoadFailed = false;
  state.libraryChecked = false;
  state.user = null;
  state.currentDeviceId = null;
  state.subscriptionEntitlement = null;
  state.quotaTzState = null;
  state.subscriptionRefreshing = false;
  state.activeSession = null;
  state.personalConcepts = [];
  state.allConcepts = [];
  state.bilingualCatalog = null;
  state.bilingualCatalogKey = null;
  state.globalFaMetadata = [];
  state.globalFaMetadataRev = 0;
  state.learningMap = new Map();
  state.difficultyMap = new Map();
  state.userCardStateMap = new Map();
  state.focusMap = new Map();
  state.personalRelations = [];
  state.relationsByConcept = new Map();
  state.learningGroupsByConcept = new Map();
  detailStack.length = 0;
  delete state.reviewSetup.relatedOwner;
  state.reviewSetup.relatedReview = true;
  state.openDetailConceptId = null;
  state.historyRows = [];
  state.achievements = [];
  state.devices = [];
  state.adminUsers = [];
  state.adminRequest = state.adminDirectory = state.adminQuery = state.adminPanels = state.adminTab = null;
  state.adminUsersSubscriptionFilter = 'all';
  state.adminSubscriptionPolicy = null;
  state.adminSubscriptionPolicyBusy = false;
  state.adminMigrationPending = false;
  state.adminMigrationStatusKnown = false;
  state.adminMigrationError = null;
  state.adminMigrationBusy = false;
  state.adminDrafts = [];
  state.adminDraftsMap = new Map();
  state.adminDraftMeta = null;
  state.adminStorageReport = null;
  state.adminStorageBusy = false;
  state.adminStorageError = null;
  state.adminOptimizationBusy = false;
  state.maintenanceRun = null;
  state.adminOptimizationResult = null;
  state.adminOptimizationError = null;
  state.adminPersianCatalog = null;
  state.adminPersianCatalogQuery = {
    q: '',
    classification: 'unclassified',
    stage: '',
    difficulty: '',
    ambiguity: 'all',
    cursor: 0,
    limit: 25,
  };
  state.adminPersianCatalogBusy = false;
  state.adminPersianCatalogError = null;
  state.adminPersianCatalogPreview = null;
  state.adminPersianCatalogEdits = {};
  state.adminPersianCatalogNote = '';
  state.shadowStats = {
    questionsChecked: 0,
    v5AvailableCount: 0,
    v5FallbackCount: 0,
    multiEquivalentCount: 0,
    optionDiffCount: 0,
    seenItemIds: new Set(),
    lastMode: 'legacy',
    lastUpdatedAt: null,
  };
  hasHydratedReviewSetup = false;
  lastMeRefreshMs = 0;
  state.route = 'home';
}

api.onSessionExpired(() => {
  resetSessionState();
  showToast('نشست شما منقضی شد. لطفاً دوباره وارد شوید.', 'error');
  render();
  void loadAuthConfig();
});

// Keyboard shortcuts during study session
window.addEventListener('keydown', (e) => {
  if (state.route !== 'study' || !state.activeSession || modalRoot.classList.contains('open')) return;
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

  const session = state.activeSession;
  if (session.mode === 'FLASHCARD') {
    if (e.code === 'Space' && !state.studyCardRevealed) {
      e.preventDefault();
      state.studyCardRevealed = true;
      render();
    } else if (state.studyCardRevealed) {
      const algo = resolveEffectiveAlgorithm(session, state.settings);
      if (e.key === '1') actions.submitStudyAnswer('AGAIN');
      else if (e.key === '2') actions.submitStudyAnswer(algo === 'YADIN' ? 'GOOD' : 'HARD');
      else if (e.key === '3' && algo !== 'YADIN') actions.submitStudyAnswer('GOOD');
      else if (e.key === '4' && algo !== 'YADIN') actions.submitStudyAnswer('EASY');
    }
  } else if (session.mode === 'QUIZ' && state.currentQuizQuestion) {
    const q = state.currentQuizQuestion;
    if (q.selectedIndex === null && ['1', '2', '3', '4'].includes(e.key)) {
      const idx = Number(e.key) - 1;
      if (idx < q.options.length) actions.selectQuizOption(idx);
    } else if (q.selectedIndex !== null && (e.key === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      actions.advanceQuizNext();
    }
  }
});

const NAV_ITEMS = [
  { id: 'home', label: 'خانه' },
  { id: 'review-setup', label: 'مرور' },
  { id: 'library', label: 'کتابخانه' },
  { id: 'progress', label: 'پیشرفت' },
  { id: 'settings', label: 'تنظیمات' },
];

const NAV_SVG_PATHS = {
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  'review-setup': 'M5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82zM12 3L1 9l11 6 9-4.91V17h2V9L12 3z',
  library: 'M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-1 9H9V9h10v2zm-4 4H9v-2h6v2zm4-8H9V5h10v2z',
  progress: 'M5 9.2h3V19H5zM10.6 5h2.8v14h-2.8zm5.6 8H19v6h-2.8z',
  settings: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
  admin: 'M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z',
};

function createNavIcon(iconId) {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const wrapper = document.createElement('span');
  wrapper.className = 'nav-svg-wrap';
  wrapper.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'nav-svg-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '22');
  svg.setAttribute('height', '22');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', NAV_SVG_PATHS[iconId] || NAV_SVG_PATHS.home);
  svg.appendChild(path);
  wrapper.appendChild(svg);
  return wrapper;
}

function getDesktopNavList() {
  const list = [...NAV_ITEMS];
  if (state.user?.role === 'admin') {
    list.push({ id: 'admin', label: 'مدیریت' });
  }
  return list;
}

function getRouteTitle(route) {
  switch (route) {
    case 'home': return 'داشبورد یادین';
    case 'review-setup': return 'تنظیم جلسه مرور';
    case 'study': return 'جلسه مرور فعال';
    case 'session-summary': return 'خلاصه جلسه';
    case 'library': return 'کتابخانه واژگان';
    case 'progress': return 'آمار و دستاوردها';
    case 'settings': return 'تنظیمات و دستگاه‌ها';
    case 'admin': return 'پنل مدیریت برنامه';
    default: return 'یادین';
  }
}

function renderFatalErrorFallback(err, allowHomeReset = false) {
  try {
    console.error('[Yadin] Render/boot error:', err);
    clear(appRoot);
    const card = el('div', { className: 'auth-page' },
      el('div', { className: 'auth-card stack', style: { gap: '12px', textAlign: 'center' } },
        el('div', { className: 'brand-badge', style: { margin: '0 auto' }, 'aria-hidden': 'true' }, 'Y'),
        el('h2', { style: { margin: 0, fontSize: '1.1rem' } }, 'خطا در بارگذاری رابط کاربری'),
        el('p', { className: 'muted', style: { margin: 0, fontSize: '0.86rem' } },
          'هنگام نمایش این بخش مشکلی رخ داد. لطفاً صفحه را دوباره بارگذاری کنید.'
        ),
        el('div', { className: 'row', style: { justifyContent: 'center', gap: '8px', flexWrap: 'wrap' } },
          el('button', {
            type: 'button',
            className: 'btn btn-primary',
            onClick: () => window.location.reload(),
          }, 'بارگذاری مجدد صفحه'),
          allowHomeReset && state.route !== 'home'
            ? el('button', {
                type: 'button',
                className: 'btn btn-secondary',
                onClick: () => {
                  state.route = 'home';
                  render();
                },
              }, 'بازگشت به خانه')
            : null
        )
      )
    );
    appRoot.appendChild(card);
  } catch {
    // Last-resort no-op if DOM itself is unavailable
  }
}

function render() {
  if (loadingLocalSession) return;
  try {
    const ctx = { state, actions };
    if (state.user?.id && state.reviewSetup.relatedOwner !== state.user.id) {
      state.reviewSetup.relatedOwner = state.user.id;
      state.reviewSetup.relatedReview = true;
      try { state.reviewSetup.relatedReview = localStorage.getItem('yadin.related.' + state.user.id) !== 'off'; } catch {}
    }

    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.route = state.route;
    }

    if (!api.isAuthenticated() || !state.user) {
      const loginNode = renderLoginView(ctx);
      const installPill = buildAndroidTopInstallPill(state, actions);
      clear(appRoot);
      appRoot.appendChild(loginNode);
      if (installPill) appRoot.appendChild(installPill);
      return;
    }

    const desktopNavList = getDesktopNavList();
    const mobileNavList = NAV_ITEMS; // Strictly 5 primary tabs on mobile bottom-nav (MOB-13)
    const activeNavId = state.route === 'study' || state.route === 'session-summary' ? 'review-setup' : state.route;
    const isMobileViewport = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 860px)').matches;

    const sidebar = el('aside', {
      className: 'sidebar',
      'aria-label': 'ناوبری اصلی',
      'aria-hidden': isMobileViewport ? 'true' : 'false',
    },
      el('div', { className: 'sidebar-brand' },
        el('div', { className: 'brand-badge', 'aria-hidden': 'true' }, svgIcon('sparkles', 22)),
        el('div', {},
          el('strong', { style: { display: 'block', fontSize: '1.05rem' } }, 'یادین'),
          el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, 'اسپانیایی ← فارسی')
        )
      ),
      ...desktopNavList.map((item) =>
        el('button', {
          type: 'button',
          className: `nav-item ${activeNavId === item.id ? 'active' : ''}`,
          onClick: () => actions.navigate(item.id),
        }, createNavIcon(item.id), el('span', {}, item.label))
      ),
      el('div', { className: 'sidebar-footer' },
        el('div', { style: { fontWeight: 700, color: 'var(--text)' } }, state.user.displayName || state.user.username),
        el('div', {}, state.user.role === 'admin' ? 'مدیر سیستم' : 'کاربر یادین')
      )
    );

    let mainContent;
    switch (state.route) {
      case 'review-setup': mainContent = renderReviewSetupView(ctx); break;
      case 'study': mainContent = renderStudySessionView(ctx); break;
      case 'session-summary': mainContent = renderSessionSummaryView(ctx); break;
      case 'library': mainContent = renderLibraryView(ctx); break;
      case 'progress': mainContent = renderProgressView(ctx); break;
      case 'settings': mainContent = renderSettingsView(ctx); break;
      case 'admin': mainContent = state.user.role === 'admin' ? renderAdminView({ ...ctx, api, openModal }) : renderHomeView(ctx); break;
      case 'home':
      default:
        mainContent = renderHomeView(ctx);
        break;
    }

    const topbar = el('header', { className: 'topbar' },
      el('h1', { className: 'topbar-title' }, getRouteTitle(state.route)),
      el('div', { className: 'topbar-actions' },
        state.user?.role === 'admin'
          ? el('button', {
              type: 'button',
              className: `btn ${state.route === 'admin' ? 'btn-primary' : 'btn-secondary'} btn-sm mobile-only`,
              onClick: () => actions.navigate('admin'),
            }, svgIcon('shield', 16), 'پنل مدیریت')
          : null,
        state.user?.role === 'admin' && state.adminDrafts.length > 0
          ? el('button', {
              type: 'button',
              className: 'btn btn-draft-pill btn-sm',
              onClick: () => { state.adminTab='content'; state.adminPanels={...state.adminPanels,queue:true}; actions.navigate('admin'); },
            }, svgIcon('cloud', 16), `${formatFaNumber(state.adminDrafts.length)} تغییر آماده انتشار`)
          : null,
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          disabled: state.syncing,
          onClick: () => actions.syncNow(),
        }, svgIcon('sync', 16), state.syncing ? 'در حال همگام‌سازی...' : 'همگام‌سازی')
      )
    );

    const bottomNav = el('nav', {
      className: 'bottom-nav',
      'aria-label': 'ناوبری موبایل',
      'aria-hidden': isMobileViewport ? 'false' : 'true',
    },
      ...mobileNavList.map((item) =>
        el('button', {
          type: 'button',
          className: `bottom-nav-btn ${activeNavId === item.id ? 'active' : ''}`,
          onClick: () => actions.navigate(item.id),
        },
          el('span', { className: 'bottom-nav-pill' },
            el('span', { className: 'bottom-nav-icon', 'aria-hidden': 'true' }, createNavIcon(item.id))
          ),
          el('span', {}, item.label)
        )
      )
    );

    const layout = el('div', { className: `layout ${state.route === 'study' ? 'is-study-route' : ''}`.trim() },
      sidebar,
      el('div', { className: 'main-area' },
        topbar,
        el('main', { className: 'content' }, mainContent)
      ),
      bottomNav
    );

    const installPill = state.route !== 'study' ? buildAndroidTopInstallPill(state, actions) : null;
    const previousCard = appRoot.querySelector('.flashcard');
    const sameCard = previousCard && previousCard.dataset.studyId &&
      previousCard.dataset.studyId === layout.querySelector('.flashcard')?.dataset.studyId;
    const offsets = sameCard ? ['.content', '.main-area', '.flashcard'].map(selector =>
      [selector, appRoot.querySelector(selector)?.scrollTop || 0]) : [];
    const top = sameCard ? window.scrollY : 0;
    clear(appRoot);
    appRoot.appendChild(layout);
    for (const [selector, y] of offsets) {
      const node = layout.querySelector(selector);
      if (node) node.scrollTop = y;
    }
    if (sameCard && top) window.scrollTo(0, top);
    if (installPill) appRoot.appendChild(installPill);
  } catch (err) {
    renderFatalErrorFallback(err, api.isAuthenticated() && Boolean(state.user));
  }
}

async function loadAuthConfig() {
  try {
    const cfg = await api.authConfig();
    if (cfg && typeof cfg === 'object') {
      state.authConfig = {
        googleEnabled: Boolean(cfg.googleEnabled && cfg.googleClientId),
        googleClientId: cfg.googleClientId || null,
      };
      if (!api.isAuthenticated() || !state.user) {
        render();
      }
    }
  } catch {
    // Non-critical auth capability check
  }
}

// Bootstrap application on page load
async function loadServerCutoverStatus() {
  try {
    const res = await api.ready();
    if (res?.v5Cutover && typeof res.v5Cutover === 'object') {
      const previousMode = resolveEffectiveV5CutoverMode(state.settings, state.serverCutover);
      state.serverCutover = res.v5Cutover;
      refreshStatsForCutoverChange(previousMode);
      if (resolveEffectiveV5CutoverMode(state.settings, state.serverCutover) !== previousMode && state.user?.id) {
        render();
      }
    }
  } catch {
    // Non-critical server cutover readiness check
  }
}

async function boot() {
  try {
    applyTheme('SYSTEM');
    actions.loadAndroidAppVersion();
    void loadServerCutoverStatus();
    if (api.isAuthenticated()) {
      try {
        const cachedId = state.user?.id;
        const [meRes, , sessions] = await Promise.all([
          api.me(), hydrateFromLocalDb(),
          cachedId ? db.getUserRecords('reviewSessions', cachedId) : [],
        ]);
        lastMeRefreshMs = Date.now();
        if (meRes?.user) {
          state.user = meRes.user;
          state.currentDeviceId = meRes.device?.id || state.currentDeviceId;
        }
        if (!cachedId || cachedId !== state.user?.id) await hydrateFromLocalDb();
        computeEntitlementFromState();
        const owner = state.user?.id;
        const cachedSessions = owner === cachedId ? sessions : owner ? await db.getUserRecords('reviewSessions', owner) : [];
        loadingLocalSession = false;
        render();
        syncInitialBrowserTimeZoneIfMissing();
        if (owner) {
          await reconcileAchievementsFromLocalDb({ pushIfChanged: false, sessions: cachedSessions });
          if (owner !== state.user?.id) return;
          for (const sess of cachedSessions) {
            if (sess && sess.status === 'ACTIVE') {
              const abandoned = {
                ...sess,
                status: 'ABANDONED',
                endedAt: sess.endedAt || Date.now(),
                version: sess.version ?? 0,
              };
              await db.putUserRecord('reviewSessions', owner, sess.id, abandoned);
              await db.deleteReviewSessionItemsForSession(owner, sess.id);
              await db.enqueueSyncOp(owner, {
                operationId: uuidV4(),
                entityType: 'review_session',
                entityId: sess.id,
                operation: 'upsert',
                baseVersion: sess.version ?? 0,
                payload: abandoned,
              });
            }
          }
        }
        if (owner !== state.user?.id) return;
        void actions.syncNow({ startup: true });
        if (state.user?.role === 'admin') actions.loadAdminDrafts(false);
        return;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          api.clearSession();
          resetSessionState();
        } else {
          // Offline start with cached data if network unavailable
          try {
            await hydrateFromLocalDb();
          } catch {
            // Keep clean fallback state if local DB hydration fails
          }
        }
      }
    }
    loadingLocalSession = false;
    if (api.isAuthenticated() && state.user?.id) {
      state.initialLoadFailed = !state.globalRevision && !state.allConcepts.length;
      render();
      return;
    }
    const [setupRes, authCfgRes] = await Promise.allSettled([
      api.adminSetupStatus(),
      api.authConfig(),
    ]);
    if (setupRes.status === 'fulfilled') {
      state.setupStatus = setupRes.value;
      if (state.setupStatus?.setupRequired && !state.setupStatus?.adminExists && state.setupStatus?.bootstrapEnabled) {
        state.setupMode = true;
      }
    } else {
      state.setupStatus = null;
    }
    if (authCfgRes.status === 'fulfilled' && authCfgRes.value && typeof authCfgRes.value === 'object') {
      state.authConfig = {
        googleEnabled: Boolean(authCfgRes.value.googleEnabled && authCfgRes.value.googleClientId),
        googleClientId: authCfgRes.value.googleClientId || null,
      };
    }
    render();
  } catch (err) {
    renderFatalErrorFallback(err, false);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (api.isAuthenticated() && state.user?.id) {
      actions.refreshSubscriptionStatus({ silent: true });
    }
  });
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && api.isAuthenticated() && state.user?.id) {
      if (Date.now() - lastMeRefreshMs > 5_000) {
        actions.refreshSubscriptionStatus({ silent: true });
      }
    }
  });
}

boot();
