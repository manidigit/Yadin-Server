/**
 * Main controller for Yadin Web application.
 * Manages auth lifecycle, IndexedDB hydration, two-way /api/v1 sync, theming,
 * and route coordination. State initialization lives in core/appState.js,
 * study keyboard shortcuts in core/studyShortcuts.js, and shell layout in ui/appLayoutRenderer.js.
 */

import { clear, formatFaNumber } from './core/dom.js';
import { ApiError, YadinApiClient } from './core/api.js';
import { YadinLocalDb } from './core/db.js';
import { YadinSyncManager } from './core/sync.js';
import { createInitialAppState, resetAppSessionState } from './core/appState.js';
import { bindStudyKeyboardShortcuts } from './core/studyShortcuts.js';
import { indexLearningGroups } from './domain/learningGroups.js';
import { uuidV4 } from './domain/clock.js';
import { buildBilingualCatalogIndex } from './domain/bilingualReview.js';
import {
  computeDashboardStats,
  computePerfectQuizCount,
  evaluateAndQueueAchievements,
  mergeSettings,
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
import { renderAdminView } from './ui/adminView.js';
import { renderAuthenticatedLayout } from './ui/appLayoutRenderer.js';
import {
  evaluateWebEntitlement,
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
import {
  applyTheme,
  createModalController,
  createToastNotifier,
  renderFatalErrorFallback as renderFatalErrorFallbackView,
  syncResponsiveNavAria,
} from './ui/appShellChrome.js';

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

const state = createInitialAppState(api, { setupPassword: generateStrongPassword(16) });

const appRoot = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const toastRoot = document.getElementById('toast-root');

const showToast = createToastNotifier(toastRoot);
const detailStack = [];
const { openModal, closeModal } = createModalController({ modalRoot, state, detailStack });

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
    const cache = startup ? { revision: state.globalRevision, concepts: state.globalConcepts } : null;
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
        && !result?.partialErrors?.some((e) => e.stage === 'global_vocabulary');
      await hydrateFromLocalDb(Boolean(sameLibrary));
      state.initialLoadFailed = !state.globalRevision && !state.allConcepts.length
        && (result?.skipped || result?.partialErrors?.some((e) => e.stage === 'global_vocabulary'));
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
      detailStack.push({
        id: state.openDetailConceptId,
        panel,
        scroll: [panel, ...panel.querySelectorAll('*')].filter((n) => n.scrollTop).map((n) => [n, n.scrollTop]),
      });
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
  resetAppSessionState(state, { detailStack });
  hasHydratedReviewSetup = false;
  lastMeRefreshMs = 0;
}

api.onSessionExpired(() => {
  resetSessionState();
  showToast('نشست شما منقضی شد. لطفاً دوباره وارد شوید.', 'error');
  render();
  void loadAuthConfig();
});

bindStudyKeyboardShortcuts({ state, actions, modalRoot, onRender: render });

function renderFatalErrorFallback(err, allowHomeReset = false) {
  renderFatalErrorFallbackView({ appRoot, state, render }, err, allowHomeReset);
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

    const installPill = state.route !== 'study' ? buildAndroidTopInstallPill(state, actions) : null;
    renderAuthenticatedLayout({ state, actions, ctx, appRoot, mainContent, installPill });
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
