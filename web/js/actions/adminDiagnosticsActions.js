/**
 * Admin storage, optimization, and snapshot diagnostics actions.
 * Extracted from web/js/actions/adminActions.js for modular reuse.
 */

import { ApiError } from '../core/api.js';

async function copyJsonWithFallback({
  text,
  elementId,
  successClipboardMsg,
  successFallbackMsg,
  showToast,
}) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      showToast(successClipboardMsg, 'success');
      return;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.getElementById(elementId);
    if (ta) {
      ta.focus();
      ta.select();
      if (document.execCommand && document.execCommand('copy')) {
        showToast(successFallbackMsg, 'success');
        return;
      }
    }
  } catch {
    // Ignore
  }
  showToast('متن JSON داخل کادر انتخاب شد؛ لطفاً دستی کپی کنید.', 'info');
}

export function createAdminDiagnosticsActions({ api, state, actions, render, showToast }) {
  return {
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
      await copyJsonWithFallback({
        text: JSON.stringify(payload, null, 2),
        elementId: 'admin-snapshot-diag-json',
        successClipboardMsg: 'گزارش تشخیصی Snapshot در کلیپ‌بورد کپی شد.',
        successFallbackMsg: 'گزارش تشخیصی کپی شد.',
        showToast,
      });
    },

    copyAdminOptimizationDiagnostics: async () => {
      if (!state.adminOptimizationDiagReport) return;
      await copyJsonWithFallback({
        text: JSON.stringify(state.adminOptimizationDiagReport, null, 2),
        elementId: 'admin-opt-diag-json',
        successClipboardMsg: 'گزارش تخصصی JSON در کلیپ‌بورد کپی شد.',
        successFallbackMsg: 'گزارش تخصصی JSON کپی شد.',
        showToast,
      });
    },

    copyAdminStorageDiagnostics: async () => {
      if (!state.adminStorageReport) return;
      await copyJsonWithFallback({
        text: JSON.stringify(state.adminStorageReport, null, 2),
        elementId: 'admin-storage-json',
        successClipboardMsg: 'گزارش JSON در کلیپ‌بورد کپی شد.',
        successFallbackMsg: 'گزارش JSON کپی شد.',
        showToast,
      });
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
        ['access', 'توکن‌های دسترسی'], ['refresh', 'توکن‌های تمدید'],
        ['operations', 'عملیات قدیمی'], ['results', 'نتایج همگام‌سازی'],
        ['stale', 'جلسه‌های رهاشده'], ['closedLogs', 'لاگ جلسه‌های بسته'], ['items', 'آیتم‌های جلسه‌های بسته'],
        ['historyLogs', 'لاگ تاریخچه'], ['options', 'گزینه‌های آزمون'],
        ['vocabulary', 'رونوشت انتشار'], ['duplicates', 'تغییرات میانی'],
        ['attempts', 'تلاش‌های قدیمی'], ['audit', 'لاگ حسابرسی قدیمی'],
        ['adminRequests', 'درخواست‌های مدیریتی قدیمی'], ['rateLimits', 'محدودیت نرخ منقضی'],
      ];
      if (rebuild) {
        const tables = state.adminOptimizationResult?.tables;
        if (!tables || !Object.keys(tables).length) return;
        run = { jobs: Object.entries(tables).map(([table, job]) => ['rebuild:' + job, 'بازسازی ' + table]), rebuild: true };
      }
      if (!run?.jobs?.length || run.index >= run.jobs.length) run = { jobs };
      if (run.index == null) Object.assign(run, { index: 0, cursor: 0, affected: 0, tables: {}, before: state.adminStorageReport?.summary?.totalAllocatedMb });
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
          const result = await api.request('POST', '/admin/maintenance/optimize-storage', { body: { step, cursor: run.cursor } });
          if (state.user?.id !== owner) return;
          if (typeof result?.done !== 'boolean' || (!result.done && !(result.cursor > run.cursor))) {
            throw new Error('پاسخ مرحله معتبر نیست. نسخه سرور و وب را بررسی کنید.');
          }
          run.affected += result.affected;
          if (result.affected > 0) run.tables[result.table] = step;
          run.cursor = result.done ? 0 : result.cursor;
          if (result.done) run.index++;
          save();
          if (run.index < run.jobs.length) await new Promise((resolve) => setTimeout(resolve, 550));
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
  };
}
