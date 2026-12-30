/**
 * Admin panel actions (users, policy, migrations, diagnostics, Persian catalog, drafts, OTA).
 * Extracted from web/js/main.js for modular reuse.
 */

import { el } from '../core/dom.js';
import { ApiError } from '../core/api.js';
import { resolveEffectiveV5CutoverMode } from '../core/reviewEngine.js';
import { buildAdminSubscriptionModal } from '../ui/adminView.js';
import { createAdminDiagnosticsActions } from './adminDiagnosticsActions.js';
import { createAdminPersianCatalogActions } from './adminPersianCatalogActions.js';
import { createAdminDraftActions } from './adminDraftActions.js';

export function createAdminActions({
  api,
  state,
  actions,
  render,
  showToast,
  openModal,
  closeModal,
  refreshStatsForCutoverChange,
}) {
  const diagnostics = createAdminDiagnosticsActions({ api, state, actions, render, showToast });
  const persianCatalog = createAdminPersianCatalogActions({ api, state, render, showToast });
  const drafts = createAdminDraftActions({ api, state, actions, render, showToast, closeModal });

  return {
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

  loadAdminStorageDiagnostics: diagnostics.loadAdminStorageDiagnostics,
  loadAdminOptimizationDiagnostics: diagnostics.loadAdminOptimizationDiagnostics,
  loadAdminSnapshotDiagnostics: diagnostics.loadAdminSnapshotDiagnostics,
  probeAdminSnapshot: diagnostics.probeAdminSnapshot,
  probeAdminSnapshotRelations: diagnostics.probeAdminSnapshotRelations,
  runAdminSnapshotRelationsAudit: diagnostics.runAdminSnapshotRelationsAudit,
  runAdminSnapshotDualIdAudit: diagnostics.runAdminSnapshotDualIdAudit,
  clearAdminSnapshotDiagnostics: diagnostics.clearAdminSnapshotDiagnostics,
  copyAdminSnapshotDiagnostics: diagnostics.copyAdminSnapshotDiagnostics,
  copyAdminOptimizationDiagnostics: diagnostics.copyAdminOptimizationDiagnostics,
  copyAdminStorageDiagnostics: diagnostics.copyAdminStorageDiagnostics,
  adminOptimizeStorage: diagnostics.adminOptimizeStorage,

  loadAdminPersianCatalog: persianCatalog.loadAdminPersianCatalog,
  setAdminPersianCatalogEdit: persianCatalog.setAdminPersianCatalogEdit,
  clearAdminPersianCatalogEdits: persianCatalog.clearAdminPersianCatalogEdits,
  setAdminPersianCatalogNote: persianCatalog.setAdminPersianCatalogNote,
  previewAdminPersianCatalogEdits: persianCatalog.previewAdminPersianCatalogEdits,
  saveAdminPersianCatalogEdits: persianCatalog.saveAdminPersianCatalogEdits,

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

  loadAdminDrafts: drafts.loadAdminDrafts,
  adminStageGlobalUpsert: drafts.adminStageGlobalUpsert,
  adminStageGlobalDelete: drafts.adminStageGlobalDelete,
  adminRemoveDraft: drafts.adminRemoveDraft,
  adminClearDrafts: drafts.adminClearDrafts,
  adminPublishAllDrafts: drafts.adminPublishAllDrafts,
  adminPublishConcept: drafts.adminPublishConcept,
  adminImportSeed: drafts.adminImportSeed,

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
}
