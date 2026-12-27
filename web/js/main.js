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
import { buildGlobalEsDraftPayloadsFromPersianPlan } from './domain/unifiedLibraryAudit.js';
import {
  mergePersonalWordContents,
  normalizeUserCardStateBackupRecord,
  shouldApplyBackupProgressRecord,
} from './domain/backupMerge.js';
import {
  buildReplacedImportContents,
  createHeadwordIndex,
  mergeImportConceptContents,
} from './domain/batchImportIndex.js';
import { buildVocabularyCsvContent } from './domain/vocabularyCsv.js';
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
import { buildAdminPanelButton } from './ui/viewConstants.js';
import {
  evaluateWebEntitlement,
  getRemainingDailyQuota,
  normalizeTimeZone,
} from './domain/subscriptionEntitlement.js';

import {
  deduplicateHistoryRecords,
  getBrowserTimeZone,
  getQuotaTzMetaKey,
  sameTzState,
} from './core/mainUtils.js';
import { buildRelationsIndex } from './core/relationsIndex.js';
import { createBatchImportActions } from './actions/batchImportActions.js';
import { createBackupActions } from './actions/backupActions.js';
import { createAdminActions } from './actions/adminActions.js';
import { createReviewActions } from './actions/reviewActions.js';
import { createAuditActions } from './actions/auditActions.js';
import { createWordActions } from './actions/wordActions.js';
import { createSettingsActions } from './actions/settingsActions.js';
const api = new YadinApiClient();
const db = new YadinLocalDb();
const syncManager = new YadinSyncManager(api, db);
let quizAutoAdvanceTimer = null;
let hasHydratedReviewSetup = false;
let lastMeRefreshMs = 0;
let loadingLocalSession = api.isAuthenticated();
let latestHydrateSeq = 0;

function clearQuizTimer() {
  if (quizAutoAdvanceTimer) {
    clearTimeout(quizAutoAdvanceTimer);
    quizAutoAdvanceTimer = null;
  }
}

function scheduleQuizAutoAdvance(callback, delayMs) {
  clearQuizTimer();
  quizAutoAdvanceTimer = setTimeout(() => {
    quizAutoAdvanceTimer = null;
    callback();
  }, delayMs);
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

const actions = {};
Object.assign(actions, {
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

});

Object.assign(
  actions,
  createBatchImportActions({
    api,
    db,
    syncManager,
    state,
    actions,
    render,
    showToast,
    closeModal,
    hydrateFromLocalDb,
    computeEntitlementFromState,
  }),
  createBackupActions({
    db,
    state,
    actions,
    render,
    showToast,
    hydrateFromLocalDb,
    reconcileAchievementsFromLocalDb,
  }),
  createAdminActions({
    api,
    state,
    actions,
    render,
    showToast,
    openModal,
    closeModal,
    refreshStatsForCutoverChange,
  }),
  createReviewActions({
    db,
    syncManager,
    state,
    actions,
    render,
    showToast,
    hydrateFromLocalDb,
    computeEntitlementFromState,
    reconcileAchievementsFromLocalDb,
    ensureBilingualCatalog,
    clearQuizTimer,
    scheduleQuizAutoAdvance,
  }),
  createAuditActions({
    api,
    db,
    syncManager,
    state,
    actions,
    render,
    showToast,
    closeModal,
    hydrateFromLocalDb,
  }),
  createWordActions({
    db,
    syncManager,
    state,
    actions,
    render,
    showToast,
    openModal,
    closeModal,
    modalRoot,
    hydrateFromLocalDb,
  }),
  createSettingsActions({
    api,
    db,
    syncManager,
    state,
    actions,
    render,
    showToast,
    hydrateFromLocalDb,
  }),
);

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
    case 'library': return 'کتابخانه کلمات';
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
        buildAdminPanelButton(ctx),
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

function syncResponsiveNavAria(isMobile) {
  if (typeof document === 'undefined') return;
  const sidebar = document.querySelector('.sidebar');
  const bottomNav = document.querySelector('.bottom-nav');
  if (sidebar) sidebar.setAttribute('aria-hidden', isMobile ? 'true' : 'false');
  if (bottomNav) bottomNav.setAttribute('aria-hidden', isMobile ? 'false' : 'true');
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (api.isAuthenticated() && state.user?.id) {
      actions.refreshSubscriptionStatus({ silent: true });
    }
  });
  if (typeof window.matchMedia === 'function') {
    const mobileMq = window.matchMedia('(max-width: 860px)');
    const onMqChange = (ev) => syncResponsiveNavAria(Boolean(ev.matches));
    if (typeof mobileMq.addEventListener === 'function') {
      mobileMq.addEventListener('change', onMqChange);
    } else if (typeof mobileMq.addListener === 'function') {
      mobileMq.addListener(onMqChange);
    }
  }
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
