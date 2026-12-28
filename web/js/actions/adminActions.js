/**
 * Admin panel actions (users, policy, migrations, diagnostics, Persian catalog, drafts, OTA).
 * Extracted from web/js/main.js for modular reuse.
 */

import { el, formatFaNumber } from '../core/dom.js';
import { ApiError } from '../core/api.js';
import { resolveEffectiveV5CutoverMode } from '../core/reviewEngine.js';
import { buildAdminSubscriptionModal } from '../ui/adminView.js';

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

  loadAdminOptimizationDiagnostics: async () => {
    if (state.user?.role !== 'admin' || state.adminOptimizationDiagBusy) return;
    state.adminOptimizationDiagBusy = true;
    state.adminOptimizationDiagError = null;
    render();
    try {
      const report = await api.adminOptimizationDiagnostics();
      state.adminOptimizationDiagReport = report || null;
      showToast('گزارش تخصصی بهینه‌سازی (فقط‌خواندنی) دریافت شد.', 'success');
    } catch (e) {
      state.adminOptimizationDiagError = e instanceof ApiError ? e.message : 'خطا در دریافت گزارش تخصصی بهینه‌سازی';
      showToast(state.adminOptimizationDiagError, 'error');
    } finally {
      state.adminOptimizationDiagBusy = false;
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
      state.adminPersianCatalogError = e instanceof ApiError ? e.message : 'خطا در دریافت فهرست مستقل کلمات فارسی';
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
      state.adminPersianCatalogError = e instanceof ApiError ? e.message : 'خطا در ذخیره تغییرات کلمات فارسی';
      showToast(state.adminPersianCatalogError, 'error');
    } finally {
      state.adminPersianCatalogBusy = false;
      render();
    }
  },

  copyAdminOptimizationDiagnostics: async () => {
    if (!state.adminOptimizationDiagReport) return;
    const text = JSON.stringify(state.adminOptimizationDiagReport, null, 2);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        showToast('گزارش تخصصی JSON در کلیپ‌بورد کپی شد.', 'success');
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.getElementById('admin-opt-diag-json');
      if (ta) {
        ta.focus();
        ta.select();
        if (document.execCommand && document.execCommand('copy')) {
          showToast('گزارش تخصصی JSON کپی شد.', 'success');
          return;
        }
      }
    } catch {
      // Ignore
    }
    showToast('متن JSON داخل کادر انتخاب شد؛ لطفاً دستی کپی کنید.', 'info');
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
        showToast(e instanceof ApiError ? e.message : 'خطا در دریافت صف پیش‌نویس کلمات', 'error');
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
}
