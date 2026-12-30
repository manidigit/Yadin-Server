/**
 * Independent Persian catalog admin actions (list, staged edits, dry-run preview, save).
 * Extracted from web/js/actions/adminActions.js for modular reuse.
 */

import { ApiError } from '../core/api.js';

export function createAdminPersianCatalogActions({ api, state, render, showToast }) {
  return {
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
  };
}
