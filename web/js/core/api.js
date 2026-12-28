/**
 * Yadin /api/v1 HTTP client with persistent browser deviceUuid,
 * single-flight automatic access token refresh, and typed endpoint methods.
 */

import { uuidV4 } from '../domain/clock.js';

const DEVICE_UUID_KEY = 'yadin_web_device_uuid_v1';
// Security note (8-F-79): Retained in Web Storage deliberately for cross-tab refresh coordination
// and existing stateless /api/v1/auth/refresh contract. Deferring HttpOnly cookie migration
// avoids breaking CORS/CSRF/multi-tab flows without a coordinated backend release.
const SESSION_KEY = 'yadin_web_session_v1';
const MAX_TOKEN_LENGTH = 4096;

export class ApiError extends Error {
  constructor(status, code, message, details = {}) {
    super(message || 'خطا در ارتباط با سرور');
    this.status = status;
    this.code = code || 'API_ERROR';
    this.details = details;
  }
}

function resolveBasePath() {
  if (typeof document !== 'undefined') {
    const meta = document.querySelector('meta[name="yadin-base"]');
    const content = meta?.getAttribute('content')?.trim() || '';
    if (content && content !== '__YADIN_BASE__') {
      return content === '/' ? '' : content.replace(/\/+$/, '');
    }
  }
  if (typeof window !== 'undefined') {
    const p = window.location.pathname || '/';
    if (p === '/' || p === '/index.php') return '';
    return p.replace(/\/index\.php$/, '').replace(/\/+$/, '');
  }
  return '';
}

export function getOrCreateDeviceUuid() {
  try {
    let id = localStorage.getItem(DEVICE_UUID_KEY);
    if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      id = uuidV4();
      localStorage.setItem(DEVICE_UUID_KEY, id);
    }
    return id;
  } catch {
    return uuidV4();
  }
}

export function getBrowserDeviceName() {
  if (typeof navigator === 'undefined') return 'Yadin Web';
  const ua = navigator.userAgent || '';
  const browser = ua.includes('Edg') ? 'Edge'
    : ua.includes('Chrome') ? 'Chrome'
      : ua.includes('Firefox') ? 'Firefox'
        : ua.includes('Safari') ? 'Safari' : 'Browser';
  const os = ua.includes('Android') ? 'Android'
    : ua.includes('iPhone') || ua.includes('iPad') ? 'iOS'
      : ua.includes('Mac') ? 'macOS'
        : ua.includes('Windows') ? 'Windows'
          : ua.includes('Linux') ? 'Linux' : 'Web';
  return `${browser} (${os})`;
}

export class YadinApiClient {
  constructor() {
    this.basePath = resolveBasePath();
    this.session = this._loadSession();
    this._refreshPromise = null;
    this._onSessionExpired = null;
  }

  onSessionExpired(cb) {
    this._onSessionExpired = cb;
  }

  isAuthenticated() {
    return Boolean(this.session && this.session.accessToken && this.session.user);
  }

  getUser() {
    return this.session?.user || null;
  }

  getDevice() {
    return this.session?.device || null;
  }

  getVerificationAnchors() {
    return {
      lastVerifiedServerMs: this.session?.lastVerifiedServerNow || this.session?.user?.subscription?.serverNow || null,
      lastVerifiedClientMs: Number.isFinite(Number(this.session?.lastVerifiedClientMs))
        ? Number(this.session.lastVerifiedClientMs)
        : null,
    };
  }

  _wasRememberedInLocalStorage() {
    try {
      return Boolean(localStorage.getItem(SESSION_KEY));
    } catch {
      return false;
    }
  }

  _isValidStoredSession(parsed) {
    if (!parsed || typeof parsed !== 'object') return false;
    if (typeof parsed.accessToken !== 'string' || parsed.accessToken.length === 0 || parsed.accessToken.length > MAX_TOKEN_LENGTH) {
      return false;
    }
    if (parsed.refreshToken !== undefined && parsed.refreshToken !== null) {
      if (typeof parsed.refreshToken !== 'string' || parsed.refreshToken.length === 0 || parsed.refreshToken.length > MAX_TOKEN_LENGTH) {
        return false;
      }
    }
    return Boolean(parsed.user && typeof parsed.user === 'object');
  }

  _loadSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return this._isValidStoredSession(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  _saveSession(session, remember = true) {
    this.session = session;
    try {
      sessionStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(SESSION_KEY);
      if (session) {
        const serialized = JSON.stringify(session);
        if (remember) {
          localStorage.setItem(SESSION_KEY, serialized);
        } else {
          sessionStorage.setItem(SESSION_KEY, serialized);
        }
      }
    } catch {
      // Storage quota fallback: keep in memory
    }
  }

  clearSession() {
    const uid = this.session?.user?.id;
    if (uid !== undefined && uid !== null && String(uid) !== '') {
      try {
        localStorage.removeItem(`yadin.related.${uid}`);
      } catch {
        // Ignore storage cleanup failure
      }
    }
    this._saveSession(null);
  }

  apiUrl(path) {
    const clean = path.startsWith('/') ? path : `/${path}`;
    return `${this.basePath}/api/v1${clean}`;
  }

  async request(method, path, { body = null, auth = true, query = null, headers = {}, retryOn401 = true } = {}) {
    let url = this.apiUrl(path);
    if (query && typeof query === 'object') {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') {
          params.set(k, String(v));
        }
      }
      const qs = params.toString();
      if (qs) url += `?${qs}`;
    }

    const reqHeaders = { Accept: 'application/json', ...headers };
    if (body !== null) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    if (auth && this.session?.accessToken) {
      reqHeaders.Authorization = `Bearer ${this.session.accessToken}`;
    }

    let response;
    try {
      response = await fetch(url, {
        method,
        headers: reqHeaders,
        body: body !== null ? JSON.stringify(body) : undefined,
        credentials: 'omit',
      });
    } catch {
      throw new ApiError(0, 'NETWORK_ERROR', 'اتصال به سرور برقرار نشد. وضعیت اینترنت خود را بررسی کنید.');
    }

    if (response.status === 401 && auth && retryOn401 && this.session?.refreshToken) {
      const refreshed = await this._tryRefreshSingleFlight();
      if (refreshed) {
        return this.request(method, path, { body, auth, query, headers, retryOn401: false });
      }
    }

    if (response.status === 204) {
      return null;
    }

    let data = null;
    const text = await response.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }

    if (!response.ok) {
      const err = data?.error || {};
      throw new ApiError(
        response.status,
        err.code || `HTTP_${response.status}`,
        err.message || `خطای سرور (${response.status})`,
        err.details || {}
      );
    }

    return data;
  }

  async _tryRefreshSingleFlight() {
    if (this._refreshPromise) {
      return this._refreshPromise;
    }
    const staleAccessToken = this.session?.accessToken || '';
    const stored = this._loadSession();
    if (stored && stored.accessToken && stored.accessToken !== staleAccessToken) {
      this.session = stored;
      return true;
    }

    const refreshToken = this.session?.refreshToken;
    if (!refreshToken) return false;

    const wasInLocal = this._wasRememberedInLocalStorage();
    const refreshAttemptId = uuidV4();

    this._refreshPromise = (async () => {
      try {
        let res = null;
        let lastErr = null;
        for (let attempt = 1; attempt <= 2; attempt += 1) {
          try {
            res = await this.request('POST', '/auth/refresh', {
              body: { refreshToken, refreshAttemptId },
              auth: false,
              retryOn401: false,
            });
            lastErr = null;
            break;
          } catch (err) {
            lastErr = err;
            const transient = err instanceof ApiError && (err.status === 0 || err.status >= 500);
            if (!transient || attempt === 2) {
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 350));
          }
        }
        if (lastErr) {
          throw lastErr;
        }
        if (res && res.accessToken && res.refreshToken) {
          const nextUser = res.user || this.session.user;
          this._saveSession({
            ...this.session,
            accessToken: res.accessToken,
            refreshToken: res.refreshToken,
            accessExpiresAt: res.accessExpiresAt || null,
            user: nextUser,
            device: res.device || this.session.device,
            lastVerifiedServerNow: nextUser?.subscription?.serverNow || this.session.lastVerifiedServerNow || null,
            lastVerifiedClientMs: Date.now(),
          }, wasInLocal);
          return true;
        }
      } catch (err) {
        const isAuthRejection = err instanceof ApiError && (err.status === 401 || err.status === 403);
        if (!isAuthRejection) {
          throw err;
        }
        this.clearSession();
        if (typeof this._onSessionExpired === 'function') {
          this._onSessionExpired();
        }
      } finally {
        this._refreshPromise = null;
      }
      return false;
    })();

    return this._refreshPromise;
  }

  // ---- System ----
  health() { return this.request('GET', '/health', { auth: false }); }
  ready() { return this.request('GET', '/ready', { auth: false }); }

  // ---- Auth ----
  authConfig() { return this.request('GET', '/auth/config', { auth: false }); }

  async login(identifier, password, remember = true) {
    let browserTz = null;
    try {
      browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || null;
    } catch {}
    const body = {
      password,
      deviceUuid: getOrCreateDeviceUuid(),
      deviceName: getBrowserDeviceName(),
      platform: 'web',
    };
    if (browserTz) body.timeZone = browserTz;
    if (identifier.includes('@')) body.email = identifier.trim();
    else body.username = identifier.trim();

    const res = await this.request('POST', '/auth/login', { body, auth: false });
    this._saveSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      accessExpiresAt: res.accessExpiresAt || null,
      user: res.user,
      device: res.device,
      lastVerifiedServerNow: res.user?.subscription?.serverNow || null,
      lastVerifiedClientMs: Date.now(),
    }, remember);
    return res;
  }

  async googleLogin(idToken, remember = true) {
    let browserTz = null;
    try {
      browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || null;
    } catch {}
    const body = {
      idToken,
      deviceUuid: getOrCreateDeviceUuid(),
      deviceName: getBrowserDeviceName(),
      platform: 'web',
    };
    if (browserTz) body.timeZone = browserTz;

    const res = await this.request('POST', '/auth/google', { body, auth: false });
    this._saveSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      accessExpiresAt: res.accessExpiresAt || null,
      user: res.user,
      device: res.device,
      lastVerifiedServerNow: res.user?.subscription?.serverNow || null,
      lastVerifiedClientMs: Date.now(),
    }, remember);
    return res;
  }

  async logout() {
    try {
      await this.request('POST', '/auth/logout', { body: {} });
    } finally {
      this.clearSession();
    }
  }

  async logoutAll() {
    try {
      await this.request('POST', '/auth/logout-all', { body: {} });
    } finally {
      this.clearSession();
    }
  }

  async me() {
    const res = await this.request('GET', '/auth/me');
    if (res?.user && this.session) {
      this._saveSession({
        ...this.session,
        user: res.user,
        device: res.device || this.session.device,
        lastVerifiedServerNow: res.user?.subscription?.serverNow || this.session.lastVerifiedServerNow || null,
        lastVerifiedClientMs: Date.now(),
      }, this._wasRememberedInLocalStorage());
    }
    return res;
  }

  async updateTimeZone(timeZone) {
    const res = await this.request('PUT', '/me/timezone', { body: { timeZone } });
    if (res?.user && this.session) {
      this._saveSession({
        ...this.session,
        user: res.user,
        lastVerifiedServerNow: res.user?.subscription?.serverNow || this.session.lastVerifiedServerNow || null,
        lastVerifiedClientMs: Date.now(),
      }, this._wasRememberedInLocalStorage());
    }
    return res;
  }

  async getProfile() {
    return this.request('GET', '/me/profile');
  }

  async updateProfile(payload) {
    const res = await this.request('PATCH', '/me/profile', { body: payload });
    if (res?.user && this.session) {
      this._saveSession({
        ...this.session,
        user: res.user,
        lastVerifiedServerNow: res.user?.subscription?.serverNow || this.session.lastVerifiedServerNow || null,
        lastVerifiedClientMs: Date.now(),
      }, this._wasRememberedInLocalStorage());
    }
    return res;
  }

  devices() { return this.request('GET', '/auth/devices'); }
  revokeDevice(deviceId) { return this.request('DELETE', `/auth/devices/${encodeURIComponent(deviceId)}`); }

  // ---- Global Vocabulary ----
  vocabularyManifest() { return this.request('GET', '/vocabulary/manifest', { auth: false }); }
  vocabularyCategories() { return this.request('GET', '/vocabulary/categories', { auth: false }); }
  vocabularySnapshot(cursor = 0, limit = 500) {
    return this.request('GET', '/vocabulary/snapshot', { auth: false, query: { cursor, limit } });
  }
  vocabularyChanges(sinceRevision, cursor = 0, limit = 500) {
    return this.request('GET', '/vocabulary/changes', { auth: false, query: { sinceRevision, cursor, limit } });
  }
  vocabularyRelations(cursor = 0, limit = 1000, conceptId = null) {
    const query = { cursor, limit };
    if (conceptId) query.conceptId = conceptId;
    return this.request('GET', '/vocabulary/relations', { auth: false, query });
  }
  vocabularyPersianMetadata(cursor = 0, limit = 500) {
    return this.request('GET', '/vocabulary/persian-metadata', { auth: false, query: { cursor, limit } });
  }

  // ---- Personal Vocabulary & Categories ----
  listPersonalVocabulary({ cursor = 0, limit = 200, q = '', includeDeleted = false } = {}) {
    return this.request('GET', '/me/vocabulary', { query: { cursor, limit, q, includeDeleted: includeDeleted ? '1' : '0' } });
  }
  createPersonalConcept(payload) { return this.request('POST', '/me/vocabulary', { body: payload }); }
  batchImportPersonalVocabulary(items) { return this.request('POST', '/me/vocabulary/import', { body: { items } }); }
  updatePersonalConcept(publicId, payload) { return this.request('PATCH', `/me/vocabulary/${encodeURIComponent(publicId)}`, { body: payload }); }
  deletePersonalConcept(publicId) { return this.request('DELETE', `/me/vocabulary/${encodeURIComponent(publicId)}`); }
  listMyCategories() { return this.request('GET', '/me/categories'); }
  createMyCategory(name, sortOrder = 100) { return this.request('POST', '/me/categories', { body: { name, sortOrder } }); }
  updateMyCategory(publicId, payload) { return this.request('PATCH', `/me/categories/${encodeURIComponent(publicId)}`, { body: payload }); }
  deleteMyCategory(publicId) { return this.request('DELETE', `/me/categories/${encodeURIComponent(publicId)}`); }

  // ---- Settings ----
  getSettings() { return this.request('GET', '/me/settings'); }
  putSettings(settingsObj) { return this.request('PUT', '/me/settings', { body: { settings: settingsObj } }); }

  // ---- Sync ----
  syncPull(cursor = 0, limit = 500) { return this.request('GET', '/sync/pull', { query: { cursor, limit } }); }
  syncPush(operations) { return this.request('POST', '/sync/push', { body: { operations } }); }

  // ---- System & Admin ----
  adminSetupStatus() { return this.request('GET', '/admin/setup/status', { auth: false }); }
  adminRunSetup(bootstrapToken, payload) {
    return this.request('POST', '/admin/setup', {
      body: payload,
      auth: false,
      headers: { 'X-Bootstrap-Token': String(bootstrapToken || '').trim() },
    });
  }
  adminApplyMigrations() { return this.request('POST', '/admin/migrations/apply', { body: {} }); }
  adminListUsers(cursor = 0, limit = 100, subscriptionFilter = null) {
    const query = { cursor, limit };
    if (subscriptionFilter && subscriptionFilter !== 'all') query.subscriptionFilter = subscriptionFilter;
    return this.request('GET', '/admin/users', { query });
  }
  adminDirectory(filters) {
    return filters.q
      ? this.request('POST', '/admin/users/search', {body:{...filters, limit:50}})
      : this.request('GET', '/admin/users', {query:{...filters, mode:'directory', limit:50}});
  }
  adminCreateUser(payload) { return this.request('POST', '/admin/users', { body: payload }); }
  adminUpdateUser(id, payload) { return this.request('PATCH', `/admin/users/${encodeURIComponent(id)}`, { body: payload }); }
  adminResetPassword(id, password) { return this.request('POST', `/admin/users/${encodeURIComponent(id)}/reset-password`, { body: { password } }); }
  adminMutateSubscription(id, payload) {
    return this.request('POST', `/admin/users/${encodeURIComponent(id)}/subscription`, { body: payload });
  }
  adminSubscriptionHistory(id, limit = 50) {
    return this.request('GET', `/admin/users/${encodeURIComponent(id)}/subscription/history`, { query: { limit } });
  }
  adminGetSubscriptionPolicy() { return this.request('GET', '/admin/subscription/policy'); }
  adminUpdateSubscriptionPolicy(payload) { return this.request('PUT', '/admin/subscription/policy', { body: payload }); }
  adminPublishVocabulary(payload) { return this.request('POST', '/admin/vocabulary/publish', { body: payload }); }
  adminListVocabularyDrafts() { return this.request('GET', '/admin/vocabulary/drafts'); }
  adminStageVocabularyDraft(payload) { return this.request('PUT', '/admin/vocabulary/drafts', { body: payload }); }
  adminStageVocabularyDraftsBatch(concepts) {
    return this.request('PUT', '/admin/vocabulary/drafts/batch', { body: { concepts } });
  }
  adminRemoveVocabularyDraft(conceptId) {
    return this.request('DELETE', `/admin/vocabulary/drafts/${encodeURIComponent(conceptId)}`);
  }
  adminClearVocabularyDrafts() { return this.request('DELETE', '/admin/vocabulary/drafts'); }
  adminPublishVocabularyDrafts(payload = {}) {
    return this.request('POST', '/admin/vocabulary/drafts/publish', { body: payload });
  }
  adminImportSeed(relationsOnly = false) {
    return this.request('POST', '/admin/vocabulary/import-seed', {
      body: {},
      query: relationsOnly ? { mode: 'relations' } : undefined,
    });
  }
  adminListPersianCatalog(params = {}) {
    const query = {};
    if (params.q && String(params.q).trim()) query.q = String(params.q).trim();
    if (params.classification && params.classification !== 'all') query.classification = params.classification;
    if (params.stage !== undefined && params.stage !== null && String(params.stage).trim() !== '') {
      query.stage = Number(params.stage);
    }
    if (params.difficulty && String(params.difficulty).trim() !== '') {
      query.difficulty = String(params.difficulty).trim().toUpperCase();
    }
    if (params.ambiguity && params.ambiguity !== 'all') query.ambiguity = params.ambiguity;
    query.cursor = Math.max(0, Number(params.cursor) || 0);
    query.limit = Math.max(1, Math.min(100, Number(params.limit) || 25));
    return this.request('GET', '/admin/vocabulary/persian', { query });
  }
  adminUpdatePersianCatalog(payload) {
    return this.request('PATCH', '/admin/vocabulary/persian', { body: payload });
  }
  appVersion() { return this.request('GET', '/app/version', { auth: false }); }
  adminUpdateAppVersion(payload) { return this.request('PUT', '/admin/app/version', { body: payload }); }
  adminStorageDiagnostics() { return this.request('GET', '/admin/diagnostics/storage'); }
  adminOptimizationDiagnostics() { return this.request('GET', '/admin/diagnostics/optimization'); }
  adminAuthCleanupPreview(batchSize = 1000) {
    return this.request('GET', '/admin/diagnostics/auth-cleanup-preview', { query: { batchSize } });
  }
  adminSnapshotDiagnostics() { return this.request('GET', '/admin/diagnostics/snapshot'); }
  adminProbeSnapshot(cursor = 0, limit = 1) {
    return this.request('POST', '/admin/diagnostics/snapshot/probe', {
      body: { cursor: Number(cursor) || 0, limit: Math.max(1, Math.min(100, Number(limit) || 1)) },
    });
  }
  adminProbeSnapshotRelations(cursor = 0, limit = 1) {
    return this.request('POST', '/admin/diagnostics/snapshot/probe-relations', {
      body: { cursor: Number(cursor) || 0, limit: Math.max(1, Math.min(100, Number(limit) || 1)) },
    });
  }
  adminSnapshotRelationsAudit(lang = 'es') {
    return this.request('GET', '/admin/diagnostics/snapshot/relations-audit', {
      query: { lang: lang === 'fa' ? 'fa' : 'es' },
    });
  }
  adminSnapshotDualIdAudit() {
    return this.request('GET', '/admin/diagnostics/snapshot/dual-id-audit');
  }
  adminClearSnapshotDiagnostics() { return this.request('DELETE', '/admin/diagnostics/snapshot'); }
  adminOptimizeStorage(retentionDays = 30) {
    return this.request('POST', '/admin/maintenance/optimize-storage', { body: { retentionDays } });
  }
}
