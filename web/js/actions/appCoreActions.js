/**
 * Core application actions (navigation, auth, setup, subscription, sync, and modals).
 * Extracted from web/js/main.js for modular structure.
 */

import { clear, formatFaNumber } from '../core/dom.js';
import { ApiError } from '../core/api.js';
import { normalizeTimeZone } from '../domain/subscriptionEntitlement.js';
import {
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
  renderLibraryRows,
} from '../ui/views.js';

export function createAppCoreActions({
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
  loadAuthConfig,
  getLastMeRefreshMs,
  setLastMeRefreshMs,
}) {
  return {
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
        setLastMeRefreshMs(Date.now());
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
        setLastMeRefreshMs(Date.now());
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
        if (Date.now() - getLastMeRefreshMs() > 10_000) {
          actions.refreshSubscriptionStatus({ silent: true });
        }
      }
      if (route === 'review-setup' && Date.now() - getLastMeRefreshMs() > 15_000) {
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
        setLastMeRefreshMs(Date.now());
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
        setLastMeRefreshMs(Date.now());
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
          setLastMeRefreshMs(Date.now());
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
  };
}
