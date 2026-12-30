/**
 * Initial application state factory and session reset helper for Yadin Web.
 * Keeps nested default objects in a single source of truth to prevent drift
 * between initial boot and logout/session-expiry resets.
 */

import { computeDashboardStats, DEFAULT_SETTINGS } from './reviewEngine.js';

export function createDefaultPersianCatalogQuery() {
  return {
    q: '',
    classification: 'unclassified',
    stage: '',
    difficulty: '',
    ambiguity: 'all',
    cursor: 0,
    limit: 25,
  };
}

export function createDefaultShadowStats() {
  return {
    questionsChecked: 0,
    v5AvailableCount: 0,
    v5FallbackCount: 0,
    multiEquivalentCount: 0,
    optionDiffCount: 0,
    seenItemIds: new Set(),
    lastMode: 'legacy',
    lastUpdatedAt: null,
  };
}

export function createInitialAppState(api, { setupPassword = '' } = {}) {
  return {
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
      password: setupPassword,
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
    adminOptimizationDiagReport: null,
    adminOptimizationDiagBusy: false,
    adminOptimizationDiagError: null,
    adminOptimizationBusy: false,
    adminOptimizationResult: null,
    adminOptimizationError: null,
    adminPersianCatalog: null,
    adminPersianCatalogQuery: createDefaultPersianCatalogQuery(),
    adminPersianCatalogBusy: false,
    adminPersianCatalogError: null,
    adminPersianCatalogPreview: null,
    adminPersianCatalogEdits: {},
    adminPersianCatalogNote: '',

    subscriptionEntitlement: null,
    quotaTzState: null,
    subscriptionRefreshing: false,
    serverCutover: null,
    shadowStats: createDefaultShadowStats(),
  };
}

export function resetAppSessionState(state, { detailStack }) {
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
  state.adminOptimizationDiagReport = null;
  state.adminOptimizationDiagBusy = false;
  state.adminOptimizationDiagError = null;
  state.adminOptimizationBusy = false;
  state.maintenanceRun = null;
  state.adminOptimizationResult = null;
  state.adminOptimizationError = null;
  state.adminPersianCatalog = null;
  state.adminPersianCatalogQuery = createDefaultPersianCatalogQuery();
  state.adminPersianCatalogBusy = false;
  state.adminPersianCatalogError = null;
  state.adminPersianCatalogPreview = null;
  state.adminPersianCatalogEdits = {};
  state.adminPersianCatalogNote = '';
  state.shadowStats = createDefaultShadowStats();
  state.route = 'home';
}
