/**
 * Main controller for Yadin Web application.
 * Coordinates state hydration, action modules, route rendering, and app bootstrap.
 * Core actions live in actions/appCoreActions.js, bootstrap in core/appBootstrap.js,
 * state initialization in core/appState.js, study shortcuts in core/studyShortcuts.js,
 * and shell layout in ui/appLayoutRenderer.js.
 */

import { clear } from './core/dom.js';
import { YadinApiClient } from './core/api.js';
import { YadinLocalDb } from './core/db.js';
import { YadinSyncManager } from './core/sync.js';
import { createInitialAppState, resetAppSessionState } from './core/appState.js';
import { createAppBootstrapper } from './core/appBootstrap.js';
import { bindStudyKeyboardShortcuts } from './core/studyShortcuts.js';
import { indexLearningGroups } from './domain/learningGroups.js';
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
  generateStrongPassword,
  renderHomeView,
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
import { evaluateWebEntitlement } from './domain/subscriptionEntitlement.js';
import {
  deduplicateHistoryRecords,
  getBrowserTimeZone,
  getQuotaTzMetaKey,
  sameTzState,
} from './core/mainUtils.js';
import { buildRelationsIndex } from './core/relationsIndex.js';
import { createAppCoreActions } from './actions/appCoreActions.js';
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
    if (r && r.conceptId && r.direction && !r.deletedAt) {
      const k = `${r.conceptId}:${r.direction}`;
      ucsMap.set(k, r);
      const prevL = lMap.get(k);
      lMap.set(k, {
        ...(prevL || {}),
        id: r.id || prevL?.id,
        conceptId: r.conceptId,
        direction: r.direction,
        stage: r.stage || prevL?.stage || 'DAILY',
        nextReviewDay: r.nextReviewDay ?? prevL?.nextReviewDay ?? null,
        lastReviewedDay: r.lastReviewedDay ?? prevL?.lastReviewedDay ?? null,
        sm2Repetitions: Number(r.sm2Repetitions ?? prevL?.sm2Repetitions ?? 0),
        sm2EasinessFactor: Number(r.sm2EasinessFactor ?? prevL?.sm2EasinessFactor ?? 2.5),
        sm2IntervalDays: Number(r.sm2IntervalDays ?? prevL?.sm2IntervalDays ?? 0),
        fsrsStability: Number(r.fsrsStability ?? prevL?.fsrsStability ?? 0),
        fsrsDifficulty: Number(r.fsrsDifficulty ?? prevL?.fsrsDifficulty ?? 5),
        fsrsReps: Number(r.fsrsReps ?? prevL?.fsrsReps ?? 0),
        fsrsLapses: Number(r.fsrsLapses ?? prevL?.fsrsLapses ?? 0),
        fsrsState: Number(r.fsrsState ?? prevL?.fsrsState ?? 0),
        version: Number(r.rev ?? r.version ?? prevL?.version ?? 0),
        clientUpdatedAt: Number(r.lastAttemptAt ?? r.clientUpdatedAt ?? prevL?.clientUpdatedAt ?? 0),
      });
      const prevD = dMap.get(k);
      dMap.set(k, {
        ...(prevD || {}),
        id: prevD?.id || r.id,
        conceptId: r.conceptId,
        direction: r.direction,
        currentDifficulty: r.difficulty || prevD?.currentDifficulty || 'EASY',
        consecutiveCorrect: Number(r.difficultyConsecutiveCorrect ?? prevD?.consecutiveCorrect ?? 0),
        consecutiveWrong: Number(r.difficultyConsecutiveWrong ?? prevD?.consecutiveWrong ?? 0),
        hasReachedVeryHard: Boolean(r.hasReachedVeryHard || prevD?.hasReachedVeryHard || r.difficulty === 'VERY_HARD'),
        version: Number(r.rev ?? r.version ?? prevD?.version ?? 0),
        clientUpdatedAt: Number(r.lastAttemptAt ?? r.clientUpdatedAt ?? prevD?.clientUpdatedAt ?? 0),
      });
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
    state.reviewSetup.limit = state.settings.defaultSessionLimit || 20;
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

function resetSessionState() {
  loadingLocalSession = false;
  resetAppSessionState(state, { detailStack });
  hasHydratedReviewSetup = false;
  lastMeRefreshMs = 0;
}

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

const actions = {};
const bootstrapper = createAppBootstrapper({
  api,
  db,
  state,
  actions,
  render,
  hydrateFromLocalDb,
  computeEntitlementFromState,
  syncInitialBrowserTimeZoneIfMissing,
  reconcileAchievementsFromLocalDb,
  refreshStatsForCutoverChange,
  resetSessionState,
  renderFatalErrorFallback,
  setLoadingLocalSession: (val) => { loadingLocalSession = val; },
  setLastMeRefreshMs: (val) => { lastMeRefreshMs = val; },
  getLastMeRefreshMs: () => lastMeRefreshMs,
});

Object.assign(
  actions,
  createAppCoreActions({
    api,
    db,
    syncManager,
    state,
    actions,
    modalRoot,
    detailStack,
    render,
    showToast,
    openModal,
    closeModal,
    hydrateFromLocalDb,
    computeEntitlementFromState,
    syncInitialBrowserTimeZoneIfMissing,
    reconcileAchievementsFromLocalDb,
    resetSessionState,
    loadAuthConfig: bootstrapper.loadAuthConfig,
    getLastMeRefreshMs: () => lastMeRefreshMs,
    setLastMeRefreshMs: (val) => { lastMeRefreshMs = val; },
  }),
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

api.onSessionExpired(() => {
  resetSessionState();
  showToast('نشست شما منقضی شد. لطفاً دوباره وارد شوید.', 'error');
  render();
  void bootstrapper.loadAuthConfig();
});

bindStudyKeyboardShortcuts({ state, actions, modalRoot, onRender: render });
bootstrapper.bindGlobalListeners();
bootstrapper.boot();
