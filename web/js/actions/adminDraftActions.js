/**
 * Admin global vocabulary staging drafts, release publish, and seed import actions.
 * Extracted from web/js/actions/adminActions.js for modular reuse.
 */

import { formatFaNumber } from '../core/dom.js';
import { ApiError } from '../core/api.js';

export function createAdminDraftActions({ api, state, actions, render, showToast, closeModal }) {
  return {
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
  };
}
