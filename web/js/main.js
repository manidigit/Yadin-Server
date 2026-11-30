/**
 * Main controller for Yadin Web application.
 * Manages auth lifecycle, IndexedDB hydration, two-way /api/v1 sync, theming,
 * keyboard shortcuts during study, and view rendering.
 */

import { clear, el, formatFaNumber } from './core/dom.js';
import { ApiError, YadinApiClient } from './core/api.js';
import { YadinLocalDb } from './core/db.js';
import { YadinSyncManager } from './core/sync.js';
import { uuidV4 } from './domain/clock.js';
import {
  buildReviewSession,
  computeDashboardStats,
  DEFAULT_SETTINGS,
  evaluateAndQueueAchievements,
  extractConceptTexts,
  mergeSettings,
  recordReviewAnswer,
} from './core/reviewEngine.js';
import {
  buildBatchImportModal,
  buildGlobalWordModal,
  buildLibraryAuditModal,
  buildPersonalWordModal,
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

const api = new YadinApiClient();
const db = new YadinLocalDb();
const syncManager = new YadinSyncManager(api, db);
let quizAutoAdvanceTimer = null;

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

  categories: [],
  globalConcepts: [],
  personalConcepts: [],
  allConcepts: [],
  learningMap: new Map(),
  difficultyMap: new Map(),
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
    quizLevel: 'NORMAL',
    scope: 'ALL',
    categoryId: 'ALL',
    entryTypeFilter: 'ALL',
    difficultyFilter: 'ALL',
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
    direction: 'NORMAL',
    difficulty: 'ALL',
    page: 1,
  },

  devices: [],
  adminUsers: [],
  adminSeedBusy: false,
  adminDrafts: [],
  adminDraftsMap: new Map(),
  adminDraftMeta: null,
  adminDraftsBusy: false,
  adminPublishBusy: false,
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

function closeModal() {
  modalRoot.classList.remove('open');
  modalRoot.setAttribute('aria-hidden', 'true');
  clear(modalRoot);
}

modalRoot.addEventListener('click', (e) => {
  if (e.target === modalRoot) closeModal();
});

async function hydrateFromLocalDb() {
  const userId = state.user?.id;
  if (!userId) return;

  const [
    globalCats,
    globalConcepts,
    personalCats,
    personalConcepts,
    learningRows,
    difficultyRows,
    historyRows,
    achievementRows,
    settingRows,
    pendingOps,
    globalRev,
  ] = await Promise.all([
    db.getAllGlobalCategories(),
    db.getAllGlobalConcepts(),
    db.getUserRecords('personalCategories', userId),
    db.getUserRecords('personalConcepts', userId),
    db.getUserRecords('learningStates', userId),
    db.getUserRecords('difficultyStates', userId),
    db.getUserRecords('reviewHistory', userId),
    db.getUserRecords('achievements', userId),
    db.getUserRecords('settings', userId),
    db.getPendingSyncOps(userId),
    db.getMeta('global_vocab_revision', 0),
  ]);

  state.globalRevision = Number(globalRev || 0);
  state.pendingOpsCount = pendingOps.length;
  state.categories = [...globalCats, ...personalCats];
  state.globalConcepts = globalConcepts;
  state.personalConcepts = personalConcepts;
  state.allConcepts = [...personalConcepts, ...globalConcepts];

  const lMap = new Map();
  for (const r of learningRows) lMap.set(`${r.conceptId}:${r.direction}`, r);
  state.learningMap = lMap;

  const dMap = new Map();
  for (const r of difficultyRows) dMap.set(`${r.conceptId}:${r.direction}`, r);
  state.difficultyMap = dMap;

  state.historyRows = historyRows;
  state.achievements = achievementRows;
  state.settings = mergeSettings(settingRows);
  applyTheme(state.settings.themeMode, state.settings.themeId);

  state.reviewSetup.direction = state.settings.defaultDirection || 'NORMAL';
  state.reviewSetup.mode = state.settings.defaultMode || 'FLASHCARD';
  state.reviewSetup.quizLevel = state.settings.defaultQuizLevel || 'NORMAL';
  state.reviewSetup.reviewType = state.settings.reviewAlgorithm === 'SM2'
    ? 'SM2'
    : state.settings.reviewAlgorithm === 'YADIN' ? 'DAILY' : 'FSRS';

  state.stats = computeDashboardStats({
    concepts: state.allConcepts,
    categories: state.categories,
    learningMap: state.learningMap,
    difficultyMap: state.difficultyMap,
    historyRows: state.historyRows,
    settings: state.settings,
  });
}

const actions = {
  rerender: () => render(),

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

  navigate: (route) => {
    state.route = route;
    if (route === 'settings') actions.loadDevices();
    if (route === 'library' && state.user?.role === 'admin') actions.loadAdminDrafts(false);
    if (route === 'admin' && state.user?.role === 'admin') {
      actions.loadAdminUsers();
      actions.loadAdminDrafts(false);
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
      state.user = res.user;
      state.currentDeviceId = res.device?.id || null;
      state.route = 'home';
      await hydrateFromLocalDb();
      render();
      showToast('ورود با موفقیت انجام شد.', 'success');
      await actions.syncNow();
      if (state.user?.role === 'admin') actions.loadAdminDrafts(false);
    } catch (e) {
      state.loginError = e instanceof ApiError ? e.message : 'ورود ناموفق بود.';
    } finally {
      state.loginBusy = false;
      render();
    }
  },

  logout: async () => {
    try { await api.logout(); } catch {}
    resetSessionState();
    showToast('از حساب کاربری خارج شدید.');
    render();
  },

  logoutAll: async () => {
    if (!window.confirm('آیا می‌خواهید نشست تمام دستگاه‌های متصل به این حساب بسته شود؟')) return;
    try { await api.logoutAll(); } catch {}
    resetSessionState();
    showToast('نشست همه دستگاه‌ها باطل شد.');
    render();
  },

  syncNow: async () => {
    if (!state.user?.id || state.syncing) return;
    state.syncing = true;
    state.syncProgress = { label: 'در حال بررسی و همگام‌سازی...', pct: 10 };
    render();
    try {
      const result = await syncManager.syncAll(state.user.id, ({ phase, loaded, total }) => {
        if (phase === 'global_snapshot') {
          const pct = Math.min(95, Math.max(5, Math.round((loaded / Math.max(1, total)) * 90)));
          state.syncProgress = {
            label: `دریافت بانک واژگان (${formatFaNumber(loaded)} از ${formatFaNumber(total)})`,
            pct,
          };
          render();
        } else if (phase === 'personal_sync') {
          state.syncProgress = { label: 'همگام‌سازی پیشرفت شخصی و تنظیمات...', pct: 95 };
          render();
        }
      });
      await hydrateFromLocalDb();
      if (!result?.skipped) {
        showToast('همگام‌سازی با سرور انجام شد.', 'success');
      }
    } catch (e) {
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

  startSession: () => {
    const s = buildReviewSession({
      concepts: state.allConcepts,
      learningMap: state.learningMap,
      difficultyMap: state.difficultyMap,
      ...state.reviewSetup,
    });
    if (s.totalItems === 0) {
      showToast('واژه‌ای مطابق این فیلتر برای مرور وجود ندارد.', 'error');
      return;
    }
    state.activeSession = s;
    state.studyCardRevealed = false;
    state.currentQuizQuestion = null;
    state.route = 'study';
    render();
  },

  abandonSession: async () => {
    clearQuizTimer();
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
    });

    state.learningMap.set(key, res.updatedLearning);
    state.difficultyMap.set(key, res.updatedDifficulty);
    state.historyRows.push(res.historyRecord);
    session.results.push({ conceptId: concept.id, isCorrect: res.isCorrect });

    state.studyCardRevealed = false;
    state.currentQuizQuestion = null;

    if (res.isFinished) {
      await hydrateFromLocalDb();
      const total = session.results.length;
      const correct = session.results.filter((r) => r.isCorrect).length;
      const allSessions = await db.getUserRecords('reviewSessions', state.user.id);
      const perfectQuizCount = allSessions.filter((x) => x.mode === 'QUIZ' && x.status === 'COMPLETED').length
        + (session.mode === 'QUIZ' && total > 0 && correct === total ? 1 : 0);

      const newlyUnlocked = await evaluateAndQueueAchievements({
        db,
        userId: state.user.id,
        stats: state.stats,
        perfectQuizCount,
        existingAchievements: state.achievements,
      });

      state.lastSessionSummary = { total, correct, newlyUnlocked };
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
    const autoSec = Number(state.settings.quizAutoAdvanceSeconds ?? 1);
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
    openModal(buildWordDetailModal({ state, actions }, concept));
  },

  openPersonalWordModal: (editingConcept) => {
    openModal(buildPersonalWordModal({ state, actions }, editingConcept));
  },

  openBatchImportModal: () => {
    openModal(buildBatchImportModal({ state, actions }));
  },

  openLibraryAuditModal: () => {
    openModal(buildLibraryAuditModal({ state, actions }));
  },

  openGlobalWordModal: (conceptOrDraft) => {
    if (state.user?.role !== 'admin') return;
    openModal(buildGlobalWordModal({ state, actions }, conceptOrDraft));
  },

  batchImportPersonalWords: async ({ rawText, entryType, difficulty, categoryId }) => {
    const lines = String(rawText || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsedItems = [];
    for (const line of lines) {
      let sepIdx = -1;
      let sepLen = 1;
      for (const sep of [' - ', ' – ', ' — ', '\t', ' = ', ' : ', '-', '=', ':']) {
        const idx = line.indexOf(sep);
        if (idx > 0) {
          sepIdx = idx;
          sepLen = sep.length;
          break;
        }
      }
      if (sepIdx <= 0) continue;
      const esText = line.slice(0, sepIdx).trim();
      const faPart = line.slice(sepIdx + sepLen).trim();
      const faTranslations = faPart
        .split(/[،,;\/|]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (!esText || faTranslations.length === 0) continue;
      parsedItems.push({ esText, faTranslations });
    }

    if (parsedItems.length === 0) {
      showToast('هیچ خط معتبری با فرمت «اسپانیایی - ترجمه فارسی» یافت نشد.', 'error');
      return;
    }

    let imported = 0;
    for (const item of parsedItems) {
      const contents = [
        { languageCode: 'es', contentType: 'term', text: item.esText, translationIndex: 0 },
        ...item.faTranslations.map((t, idx) => ({
          languageCode: 'fa',
          contentType: 'translation',
          text: t,
          translationIndex: idx,
        })),
      ];
      try {
        const res = await api.createPersonalConcept({
          entryType,
          defaultDifficulty: difficulty,
          categoryId,
          categoryIds: categoryId ? [categoryId] : [],
          contents,
        });
        if (res?.concept && state.user?.id) {
          await db.putUserRecord('personalConcepts', state.user.id, res.concept.id, {
            ...res.concept,
            scope: 'personal',
          });
          imported++;
        }
      } catch {}
    }

    await hydrateFromLocalDb();
    closeModal();
    showToast(`${formatFaNumber(imported)} واژه با موفقیت وارد کتابخانه شخصی شد.`, 'success');
    render();
  },

  exportFullJsonBackup: async () => {
    if (!state.user?.id) return;
    const userId = state.user.id;
    const [
      personalCats,
      personalConcepts,
      learningRows,
      difficultyRows,
      sessionRows,
      historyRows,
      achievementRows,
      settingRows,
    ] = await Promise.all([
      db.getUserRecords('personalCategories', userId),
      db.getUserRecords('personalConcepts', userId),
      db.getUserRecords('learningStates', userId),
      db.getUserRecords('difficultyStates', userId),
      db.getUserRecords('reviewSessions', userId),
      db.getUserRecords('reviewHistory', userId),
      db.getUserRecords('achievements', userId),
      db.getUserRecords('settings', userId),
    ]);

    const backupObj = {
      backupVersion: 2,
      exportedAt: new Date().toISOString(),
      source: 'yadin-web',
      user: {
        username: state.user.username,
        displayName: state.user.displayName,
      },
      personalCategories: personalCats,
      personalConcepts,
      learningStates: learningRows,
      difficultyStates: difficultyRows,
      reviewSessions: sessionRows,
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
      let restoredHistory = 0;

      // Support both Web backup format and Android FullBackupData format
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
        await db.putUserRecord('learningStates', userId, `${rec.conceptId}:${rec.direction}`, rec);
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
          clientUpdatedAt: Number(ds.clientUpdatedAt || Date.now()),
        };
        await db.putUserRecord('difficultyStates', userId, key, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'difficulty_state',
          entityId: rec.id,
          operation: 'upsert',
          payload: rec,
        });
      }

      const sessionList = Array.isArray(data.reviewSessions) ? data.reviewSessions : [];
      for (const sess of sessionList) {
        if (!sess || !sess.id) continue;
        await db.putUserRecord('reviewSessions', userId, sess.id, sess);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'review_session',
          entityId: sess.id,
          operation: 'upsert',
          payload: sess,
        });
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
          version: 1,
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

      await hydrateFromLocalDb();
      render();
      showToast(
        `پشتیبان بازیابی شد (${formatFaNumber(restoredLearning)} وضعیت یادگیری و ${formatFaNumber(restoredHistory)} رکورد تاریخچه). در حال همگام‌سازی...`,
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
    try {
      const res = publicId
        ? await api.updatePersonalConcept(publicId, payload)
        : await api.createPersonalConcept(payload);
      if (res?.concept && state.user?.id) {
        await db.putUserRecord('personalConcepts', state.user.id, res.concept.id, { ...res.concept, scope: 'personal' });
        await hydrateFromLocalDb();
      }
      closeModal();
      showToast(publicId ? 'واژه شخصی ویرایش شد.' : 'واژه شخصی جدید ذخیره شد.', 'success');
      render();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ذخیره واژه شخصی', 'error');
    }
  },

  deletePersonalWord: async (concept) => {
    if (!window.confirm('این واژه شخصی حذف شود؟')) return;
    try {
      await api.deletePersonalConcept(concept.id);
      if (state.user?.id) {
        await db.deleteUserRecord('personalConcepts', state.user.id, concept.id);
        await hydrateFromLocalDb();
      }
      closeModal();
      showToast('واژه شخصی حذف شد.', 'success');
      render();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در حذف واژه', 'error');
    }
  },

  openNewCategoryModal: () => {
    const form = el('form', {
      className: 'modal-card stack',
      onSubmit: async (e) => {
        e.preventDefault();
        const name = String(new FormData(e.target).get('name') || '').trim();
        if (!name) return;
        try {
          const res = await api.createMyCategory(name);
          if (res?.category && state.user?.id) {
            await db.putUserRecord('personalCategories', state.user.id, res.category.id, { ...res.category, scope: 'personal' });
            await hydrateFromLocalDb();
          }
          closeModal();
          showToast('دسته‌بندی شخصی ایجاد شد.', 'success');
          render();
        } catch (err) {
          showToast(err instanceof ApiError ? err.message : 'خطا در ایجاد دسته‌بندی', 'error');
        }
      },
    },
      el('div', { className: 'row-between' },
        el('h3', { style: { margin: 0 } }, 'ایجاد دسته‌بندی شخصی'),
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: closeModal }, 'بستن')
      ),
      el('div', { className: 'field' },
        el('label', { for: 'cat-name' }, 'نام دسته‌بندی'),
        el('input', { id: 'cat-name', name: 'name', className: 'input', required: true, placeholder: 'مثلاً اصطلاحات سفر' })
      ),
      el('button', { type: 'submit', className: 'btn btn-primary' }, 'ایجاد دسته‌بندی')
    );
    openModal(form);
  },

  saveSettings: async (newSettings) => {
    try {
      await api.putSettings(newSettings);
      if (state.user?.id) {
        const entries = Object.entries(newSettings).map(([key, value]) => ({ key, value, version: 1 }));
        await db.putUserRecordsBatch('settings', state.user.id, entries, (x) => x.key);
        await hydrateFromLocalDb();
      }
      showToast('تنظیمات ذخیره و همگام‌سازی شد.', 'success');
      render();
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
  loadAdminUsers: async () => {
    try {
      const res = await api.adminListUsers(0, 200);
      state.adminUsers = res?.items || [];
      render();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در دریافت لیست کاربران', 'error');
    }
  },

  adminCreateUser: async (payload) => {
    try {
      await api.adminCreateUser(payload);
      showToast('کاربر جدید با موفقیت ایجاد شد.', 'success');
      await actions.loadAdminUsers();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ایجاد کاربر', 'error');
    }
  },

  adminToggleUserStatus: async (u) => {
    const nextStatus = u.status === 'active' ? 'disabled' : 'active';
    try {
      await api.adminUpdateUser(u.id, { status: nextStatus });
      showToast(`وضعیت کاربر به ${nextStatus === 'active' ? 'فعال' : 'غیرفعال'} تغییر کرد.`, 'success');
      await actions.loadAdminUsers();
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
    if (!window.confirm(`همه ${formatFaNumber(count)} تغییر موجود در صف به‌صورت یکجا به‌عنوان یک نسخه جدید بانک عمومی برای همه کاربران منتشر شود؟`)) {
      return;
    }
    state.adminPublishBusy = true;
    render();
    try {
      const res = await api.adminPublishVocabularyDrafts({
        changelogFa: changelogFa || undefined,
      });
      showToast(
        `نسخه ${formatFaNumber(res?.revisionNumber)} بانک عمومی با موفقیت منتشر شد (${formatFaNumber(res?.upsertedCount)} ویرایش/افزودن، ${formatFaNumber(res?.deletedCount)} بایگانی).`,
        'success'
      );
      await actions.loadAdminDrafts(false);
      await actions.syncNow();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در انتشار نسخه جدید بانک عمومی', 'error');
    } finally {
      state.adminPublishBusy = false;
      render();
    }
  },

  adminPublishConcept: async (payload) => {
    try {
      const res = await api.adminPublishVocabulary(payload);
      showToast(`نسخه ${formatFaNumber(res?.revisionNumber)} بانک عمومی منتشر شد.`, 'success');
      await actions.syncNow();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در انتشار نسخه عمومی', 'error');
    }
  },

  adminImportSeed: async () => {
    if (!window.confirm('بسته رسمی ۱۳٬۳۴۲ واژگانی وارد دیتابیس شود؟ این عملیات امن و تکرارپذیر است.')) return;
    state.adminSeedBusy = true;
    render();
    try {
      const res = await api.adminImportSeed();
      showToast(
        res?.alreadyImported
          ? `نسخه ${formatFaNumber(res.seedRevision)} از قبل وارد شده است (${formatFaNumber(res.conceptsImported)} واژه).`
          : `${formatFaNumber(res?.conceptsImported)} واژه با موفقیت وارد شد.`,
        'success'
      );
      await actions.syncNow();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ورود Seed رسمی', 'error');
    } finally {
      state.adminSeedBusy = false;
      render();
    }
  },
};

function resetSessionState() {
  state.user = null;
  state.currentDeviceId = null;
  state.activeSession = null;
  state.personalConcepts = [];
  state.allConcepts = [];
  state.learningMap = new Map();
  state.difficultyMap = new Map();
  state.historyRows = [];
  state.achievements = [];
  state.devices = [];
  state.adminUsers = [];
  state.adminDrafts = [];
  state.adminDraftsMap = new Map();
  state.adminDraftMeta = null;
  state.route = 'home';
}

api.onSessionExpired(() => {
  resetSessionState();
  showToast('نشست شما منقضی شد. لطفاً دوباره وارد شوید.', 'error');
  render();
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
      const algo = (state.settings.reviewAlgorithm || 'FSRS').toUpperCase();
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
  { id: 'home', label: 'خانه', icon: '🏠' },
  { id: 'review-setup', label: 'مرور', icon: '⚡' },
  { id: 'library', label: 'کتابخانه', icon: '📚' },
  { id: 'progress', label: 'پیشرفت', icon: '📊' },
  { id: 'settings', label: 'تنظیمات', icon: '⚙️' },
];

function getNavList() {
  const list = [...NAV_ITEMS];
  if (state.user?.role === 'admin') {
    list.push({ id: 'admin', label: 'مدیریت', icon: '🛡️' });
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
    case 'admin': return 'پنل مدیریت سامانه';
    default: return 'یادین';
  }
}

function render() {
  clear(appRoot);
  const ctx = { state, actions };

  if (!api.isAuthenticated() || !state.user) {
    appRoot.appendChild(renderLoginView(ctx));
    return;
  }

  const navList = getNavList();
  const activeNavId = state.route === 'study' || state.route === 'session-summary' ? 'review-setup' : state.route;

  const sidebar = el('aside', { className: 'sidebar', 'aria-label': 'ناوبری اصلی' },
    el('div', { className: 'sidebar-brand' },
      el('div', { className: 'brand-badge', 'aria-hidden': 'true' }, 'Y'),
      el('div', {},
        el('strong', { style: { display: 'block', fontSize: '1.05rem' } }, 'یادین'),
        el('span', { className: 'muted', style: { fontSize: '0.76rem' } }, 'نسخه وب چندکاربره')
      )
    ),
    ...navList.map((item) =>
      el('button', {
        type: 'button',
        className: `nav-item ${activeNavId === item.id ? 'active' : ''}`,
        onClick: () => actions.navigate(item.id),
      }, el('span', {}, item.icon), el('span', {}, item.label))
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
    case 'admin': mainContent = state.user.role === 'admin' ? renderAdminView(ctx) : renderHomeView(ctx); break;
    case 'home':
    default:
      mainContent = renderHomeView(ctx);
      break;
  }

  const topbar = el('header', { className: 'topbar' },
    el('h1', { className: 'topbar-title' }, getRouteTitle(state.route)),
    el('div', { className: 'topbar-actions' },
      state.user?.role === 'admin' && state.adminDrafts.length > 0
        ? el('button', {
            type: 'button',
            className: 'btn btn-draft-pill btn-sm',
            onClick: () => actions.navigate('admin'),
          }, `📝 ${formatFaNumber(state.adminDrafts.length)} تغییر آماده انتشار`)
        : null,
      el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        disabled: state.syncing,
        onClick: () => actions.syncNow(),
      }, state.syncing ? 'در حال همگام‌سازی...' : 'همگام‌سازی 🔄')
    )
  );

  const bottomNav = el('nav', { className: 'bottom-nav', 'aria-label': 'ناوبری موبایل' },
    ...navList.map((item) =>
      el('button', {
        type: 'button',
        className: `bottom-nav-btn ${activeNavId === item.id ? 'active' : ''}`,
        onClick: () => actions.navigate(item.id),
      },
        el('span', { className: 'bottom-nav-icon', 'aria-hidden': 'true' }, item.icon),
        el('span', {}, item.label)
      )
    )
  );

  const layout = el('div', { className: 'layout' },
    sidebar,
    el('div', { className: 'main-area' },
      topbar,
      el('main', { className: 'content' }, mainContent)
    ),
    bottomNav
  );

  appRoot.appendChild(layout);
}

// Bootstrap application on page load
async function boot() {
  applyTheme('SYSTEM');
  if (api.isAuthenticated()) {
    try {
      const meRes = await api.me();
      if (meRes?.user) {
        state.user = meRes.user;
        state.currentDeviceId = meRes.device?.id || state.currentDeviceId;
      }
      await hydrateFromLocalDb();
      render();
      actions.syncNow();
      if (state.user?.role === 'admin') actions.loadAdminDrafts(false);
      return;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        api.clearSession();
        resetSessionState();
      } else {
        // Offline start with cached data if network unavailable
        await hydrateFromLocalDb();
      }
    }
  }
  try {
    state.setupStatus = await api.adminSetupStatus();
    if (state.setupStatus?.setupRequired && !state.setupStatus?.adminExists && state.setupStatus?.bootstrapEnabled) {
      state.setupMode = true;
    }
  } catch {
    state.setupStatus = null;
  }
  render();
}

boot();
