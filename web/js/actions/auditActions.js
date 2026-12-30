/**
 * Library audit, Persian-to-Spanish draft promotion, and difficulty calibration staging actions.
 * Pure promotion, Persian personal update, and duplicate-merge helpers live in auditMergeHelpers.js.
 */

import { formatFaNumber } from '../core/dom.js';
import { ApiError } from '../core/api.js';
import { uuidV4 } from '../domain/clock.js';
import { buildGlobalEsDraftPayloadsFromPersianPlan } from '../domain/unifiedLibraryAudit.js';
import { canonicalKey } from '../domain/vocabularyParser.js';
import { mergeNotesWithPluralSupport } from '../domain/spanishMorphology.js';
import {
  applyPersonalPersianAuditUpdates,
  buildPromotionDraftsPlan,
  mergeDuplicateConceptProgress,
  repointMergedPersonalRelations,
} from './auditMergeHelpers.js';

export function createAuditActions({
  api,
  db,
  syncManager,
  state,
  actions,
  render,
  showToast,
  closeModal,
  hydrateFromLocalDb,
}) {
  return {
  stageDifficultyCalibrationBatch: async ({ items = [], onProgress = null }) => {
    if (state.user?.role !== 'admin') return;
    if (!Array.isArray(items) || items.length === 0) return;

    const payloads = items.map((it) => {
      const c = it.concept;
      const catIds = Array.isArray(c.categoryIds)
        ? c.categoryIds.filter(Boolean)
        : (c.categoryId ? [c.categoryId] : []);
      const contents = (Array.isArray(c.contents) ? c.contents : []).map((ct, idx) => ({
        id: ct.id || uuidV4(),
        languageCode: ct.languageCode || 'es',
        contentType: ct.contentType || (ct.languageCode === 'fa' ? 'translation' : 'term'),
        text: String(ct.text || '').trim(),
        canonicalKey: ct.canonicalKey || canonicalKey(ct.text || ''),
        note: ct.note ?? null,
        translationIndex: Number.isFinite(Number(ct.translationIndex)) ? Number(ct.translationIndex) : idx,
      })).filter((ct) => ct.text !== '');

      return {
        id: c.id,
        entryType: c.entryType || 'WORD',
        defaultDifficulty: it.toDifficulty,
        grammarRole: c.grammarRole || null,
        isNegative: Boolean(c.isNegative),
        categoryId: c.categoryId || catIds[0] || null,
        categoryIds: catIds,
        contents,
      };
    });

    const chunkSize = 400;
    let done = 0;
    try {
      for (let i = 0; i < payloads.length; i += chunkSize) {
        const chunk = payloads.slice(i, i + chunkSize);
        await api.adminStageVocabularyDraftsBatch(chunk);
        done += chunk.length;
        if (onProgress) onProgress(done, payloads.length);
      }
      await actions.loadAdminDrafts(false);
      closeModal();
      showToast(
        `${formatFaNumber(done)} تغییر سطح سختی با موفقیت در صف انتشار سرور ثبت شد. برای اعمال همگانی، دکمه «انتشار نسخه جدید» را بزنید.`,
        'success'
      );
    } catch (e) {
      showToast(
        e instanceof ApiError ? e.message : 'خطا در ارسال دسته‌ای تغییرات کالیبراسیون به صف سرور',
        'error'
      );
    }
  },

  promotePersonalToGlobalDrafts: async ({
    conceptIds = [],
    categoryId = null,
    duplicatePolicy = 'MERGE',
    deletePersonalAfter = false,
    onProgress = null,
  }) => {
    if (state.user?.role !== 'admin' || !state.user?.id) return;
    const userId = state.user.id;
    const selectedSet = new Set(conceptIds);
    if (selectedSet.size === 0) {
      showToast('لطفاً حداقل یک واژه شخصی را برای انتقال انتخاب کنید.', 'error');
      return;
    }

    const policy = ['MERGE', 'SKIP', 'SEPARATE'].includes(String(duplicatePolicy || '').toUpperCase())
      ? String(duplicatePolicy).toUpperCase()
      : 'MERGE';

    const globalCatSet = new Set(
      state.categories.filter((c) => c.scope !== 'personal').map((c) => c.id)
    );
    const fallbackGlobalCatId = categoryId && globalCatSet.has(categoryId) ? categoryId : null;

    const personalRows = (await db.getUserRecords('personalConcepts', userId))
      .filter((c) => c && c.active !== false && selectedSet.has(c.id));

    if (personalRows.length === 0) {
      showToast('هیچ واژه شخصی فعالی در فهرست انتخاب‌شده یافت نشد.', 'error');
      return;
    }

    const { itemsToStage, skippedPersonalIds, skipped } = buildPromotionDraftsPlan({
      personalRows,
      allConcepts: state.allConcepts,
      adminDrafts: state.adminDrafts,
      globalCatSet,
      fallbackGlobalCatId,
      policy,
    });

    let added = 0;
    let merged = 0;
    let lastTotalCount = null;
    let errorMessage = null;
    const personalIdsToDelete = [];

    for (let i = 0; i < itemsToStage.length; i++) {
      const item = itemsToStage[i];
      if (typeof onProgress === 'function') {
        onProgress(i + 1, itemsToStage.length);
      }
      try {
        const res = await api.adminStageVocabularyDraft({
          operation: 'upsert',
          concept: item.payload,
        });
        if (res?.totalCount !== undefined) lastTotalCount = Number(res.totalCount);
        if (item.isNew) added++;
        else merged++;
        personalIdsToDelete.push(...item.sourcePersonalIds);
      } catch (e) {
        errorMessage = e instanceof ApiError ? e.message : 'خطا در ارسال به صف انتظار انتشار';
        break;
      }
    }

    let deletedPersonalCount = 0;
    if (deletePersonalAfter && !errorMessage) {
      const allCleanIds = Array.from(new Set([...personalIdsToDelete, ...skippedPersonalIds]));
      for (const pid of allCleanIds) {
        const existing = await db.getUserRecord('personalConcepts', userId, pid);
        if (!existing) continue;
        await db.deleteUserRecord('personalConcepts', userId, pid);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'personal_concept',
          entityId: pid,
          operation: 'delete',
          baseVersion: existing.version ?? null,
          payload: { id: pid, active: false },
        });
        deletedPersonalCount++;
      }
    }

    await actions.loadAdminDrafts(false);
    await hydrateFromLocalDb();

    if (errorMessage) {
      const stagedSoFar = added + merged;
      showToast(
        stagedSoFar > 0
          ? `${formatFaNumber(stagedSoFar)} واژه به صف انتظار ارسال شد، اما خطا رخ داد: ${errorMessage}`
          : errorMessage,
        'error'
      );
      render();
      return;
    }

    closeModal();
    if (added === 0 && merged === 0 && deletedPersonalCount === 0) {
      showToast('همه کلمات انتخاب‌شده از قبل در کتابخانهٔ عمومی یا صف انتظار موجود بودند.', 'info');
    } else {
      const parts = [];
      if (added > 0) parts.push(`${formatFaNumber(added)} واژه جدید به صف انتظار اضافه شد`);
      if (merged > 0) parts.push(`${formatFaNumber(merged)} واژه عمومی برای ادغام در صف ثبت شد`);
      if (skipped > 0) parts.push(`${formatFaNumber(skipped)} مورد تکراری رد شد`);
      if (deletedPersonalCount > 0) parts.push(`${formatFaNumber(deletedPersonalCount)} نسخه شخصی پاک‌سازی شد`);
      const queueTotal = lastTotalCount ?? state.adminDrafts.length;
      showToast(`${parts.join('، ')} (کل صف: ${formatFaNumber(queueTotal)} تغییر).`, 'success');
    }

    render();
    if (deletedPersonalCount > 0) {
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    }
  },

  exportPersianAuditPlanJson: (plan) => {
    if (!plan) return;
    try {
      const blob = new Blob([JSON.stringify({
        schema: 'yadin.unified_persian_audit_plan.v1',
        exportedAt: new Date().toISOString(),
        scope: plan.scope,
        updates: plan.updates || [],
        deletes: plan.deletes || [],
      }, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `yadin-fa-audit-plan-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('فایل پشتیبان JSON پالایش فارسی ذخیره شد.', 'info');
    } catch {
      showToast('ذخیره فایل JSON ناموفق بود.', 'error');
    }
  },

  applyLibraryAuditPlan: async ({
    scope = 'PERSONAL',
    plan = null,
    onProgress = null,
  }) => {
    if (!state.user?.id || !plan) return;
    const userId = state.user.id;
    const isGlobalQueue = scope === 'GLOBAL_QUEUE' && state.user?.role === 'admin';
    const updates = Array.isArray(plan.updates) ? plan.updates : [];
    const deletes = Array.isArray(plan.deletes) ? plan.deletes : [];
    const dismissedIds = Array.isArray(plan.dismissedIds) ? plan.dismissedIds : [];
    const dismissedSignatures = Array.isArray(plan.dismissedSignatures) ? plan.dismissedSignatures : [];

    // Persist dismissed manual-review IDs & content signatures (Android parity)
    if (dismissedIds.length > 0 || dismissedSignatures.length > 0) {
      const settingsPatch = {};
      if (dismissedIds.length > 0) {
        const prevRaw = String(state.settings?.audit_dismissed_concept_ids || '');
        const mergedSet = new Set(prevRaw.split(',').map((s) => s.trim()).filter(Boolean));
        for (const id of dismissedIds) mergedSet.add(id);
        settingsPatch.audit_dismissed_concept_ids = Array.from(mergedSet).join(',');
      }
      if (dismissedSignatures.length > 0) {
        const prevSigRaw = String(state.settings?.audit_dismissed_signatures || '');
        const mergedSigSet = new Set(prevSigRaw.split(',').map((s) => s.trim()).filter(Boolean));
        for (const sig of dismissedSignatures) mergedSigSet.add(sig);
        settingsPatch.audit_dismissed_signatures = Array.from(mergedSigSet).join(',');
      }
      await actions.updateSettingPatch(settingsPatch, { silent: true });
    }

    const totalOps = updates.length + deletes.length;
    if (totalOps === 0) {
      closeModal();
      showToast(
        (dismissedIds.length > 0 || dismissedSignatures.length > 0)
          ? 'موارد انتخاب‌شده برای بازبینی آینده نادیده گرفته شدند.'
          : 'تغییری برای اعمال وجود نداشت.',
        'info'
      );
      render();
      return;
    }

    // Persian (`fa`) unified audit execution path
    if (plan.languageCode === 'fa') {
      if (isGlobalQueue) {
        const globalCatSet = new Set(
          state.categories.filter((c) => c.scope !== 'personal').map((c) => c.id)
        );
        const globalConcepts = (state.allConcepts || []).filter(
          (c) => c && c.scope !== 'personal' && String(c.languageCode || 'es').toLowerCase() !== 'fa'
        );
        const {
          payloads,
          unmatchedUpdateCount,
          alreadyAppliedDraftCount,
          deletedDraftSkipCount,
          noOpUpdateCount,
        } = buildGlobalEsDraftPayloadsFromPersianPlan(plan, globalConcepts, {
          existingDraftsMap: state.adminDraftsMap,
          globalCategoryIds: globalCatSet,
          canonicalKeyFn: canonicalKey,
          mergeNotesFn: mergeNotesWithPluralSupport,
        });

        if (payloads.length === 0) {
          closeModal();
          let message = 'تغییر جدیدی برای ثبت در صف انتشار وجود نداشت.';
          if (alreadyAppliedDraftCount > 0) {
            message = `این تغییرات (${formatFaNumber(alreadyAppliedDraftCount)} کلمه) قبلاً در صف انتظار انتشار ثبت شده‌اند؛ برای اعمالشان به تب انتشار بروید.`;
          } else if (noOpUpdateCount > 0 && noOpUpdateCount >= updates.length) {
            message = 'متن یا یادداشت کلمات انتخاب‌شده تغییری نکرده بود؛ برای ثبت در صف انتشار باید متن اصلاح یا حذف شود.';
          } else if (deletedDraftSkipCount > 0 && deletedDraftSkipCount >= updates.length) {
            message = 'کلمات اسپانیایی مرتبط هم‌اکنون در صف حذف قرار دارند.';
          } else if (unmatchedUpdateCount > 0) {
            message = 'کلمه اسپانیایی مرتبط با تغییرات فارسی برای ارسال به صف انتشار پیدا نشد؛ می‌توانید فایل پشتیبان JSON را دریافت کنید.';
          } else if (dismissedIds.length > 0 || dismissedSignatures.length > 0) {
            message = 'تصمیم‌های بازبینی دستی نادیده‌گرفته و برای آینده ذخیره شدند.';
          }
          showToast(message, 'info');
          render();
          return;
        }

        const chunkSize = 400;
        let done = 0;
        let errorMessage = null;
        try {
          for (let i = 0; i < payloads.length; i += chunkSize) {
            const chunk = payloads.slice(i, i + chunkSize);
            await api.adminStageVocabularyDraftsBatch(chunk);
            done += chunk.length;
            if (typeof onProgress === 'function') onProgress(done, payloads.length);
          }
        } catch (e) {
          errorMessage = e instanceof ApiError ? e.message : 'خطا در ارسال تغییرات فارسی به صف انتظار انتشار';
        }

        await actions.loadAdminDrafts(false);
        if (errorMessage) {
          showToast(
            `${formatFaNumber(done)} کلمه در صف انتظار ثبت شد، اما خطا رخ داد: ${errorMessage}`,
            'error'
          );
          render();
          return;
        }

        closeModal();
        showToast(
          `${formatFaNumber(updates.length)} اصلاح و ادغام فارسی روی ${formatFaNumber(done)} کلمه عمومی در صف انتظار انتشار ثبت شد.`,
          'success'
        );
        render();
        return;
      }

      const updatedEsCount = await applyPersonalPersianAuditUpdates({ db, userId, updates, onProgress });
      state.bilingualCatalog = null;
      state.bilingualCatalogKey = null;
      await hydrateFromLocalDb();
      closeModal();
      showToast(
        updatedEsCount > 0
          ? `اصلاح و ادغام فارسی روی ${formatFaNumber(updatedEsCount)} کلمه شخصی اعمال شد.`
          : 'تغییری برای اعمال روی کلمات شخصی وجود نداشت.',
        updatedEsCount > 0 ? 'success' : 'info'
      );
      render();
      return;
    }

    if (isGlobalQueue) {
      const globalCatSet = new Set(
        state.categories.filter((c) => c.scope !== 'personal').map((c) => c.id)
      );
      let done = 0;
      let stagedUpdates = 0;
      let stagedDeletes = 0;
      let errorMessage = null;

      for (const upd of updates) {
        done++;
        if (typeof onProgress === 'function') onProgress(done, totalOps);
        const safeCatIds = (upd.payload.categoryIds || []).filter((cid) => globalCatSet.has(cid));
        const safePayload = {
          ...upd.payload,
          categoryId: safeCatIds[0] || null,
          categoryIds: safeCatIds,
        };
        try {
          await api.adminStageVocabularyDraft({
            operation: 'upsert',
            concept: safePayload,
          });
          stagedUpdates++;
        } catch (e) {
          errorMessage = e instanceof ApiError ? e.message : 'خطا در ارسال اصلاح به صف انتظار';
          break;
        }
      }

      if (!errorMessage) {
        for (const del of deletes) {
          done++;
          if (typeof onProgress === 'function') onProgress(done, totalOps);
          try {
            await api.adminStageVocabularyDraft({
              operation: 'delete',
              conceptId: del.conceptId,
            });
            stagedDeletes++;
          } catch (e) {
            errorMessage = e instanceof ApiError ? e.message : 'خطا در ثبت بایگانی تکراری در صف انتظار';
            break;
          }
        }
      }

      await actions.loadAdminDrafts(false);
      if (errorMessage) {
        showToast(
          `${formatFaNumber(stagedUpdates + stagedDeletes)} تغییر در صف انتظار ثبت شد، اما خطا رخ داد: ${errorMessage}`,
          'error'
        );
        render();
        return;
      }

      closeModal();
      const parts = [];
      if (stagedUpdates > 0) parts.push(`${formatFaNumber(stagedUpdates)} کلمه اصلاح/ادغام‌شده`);
      if (stagedDeletes > 0) parts.push(`${formatFaNumber(stagedDeletes)} تکراری جهت بایگانی`);
      showToast(`${parts.join(' و ')} به صف انتظار انتشار ارسال شد.`, 'success');
      render();
      return;
    }

    // PERSONAL scope: apply directly to IndexedDB + enqueue two-way sync ops
    let done = 0;
    let updatedCount = 0;
    let deletedCount = 0;
    const allMergedAwayIds = new Set();
    const repointMap = new Map();

    for (const upd of updates) {
      done++;
      if (typeof onProgress === 'function') onProgress(done, totalOps);
      const existing = await db.getUserRecord('personalConcepts', userId, upd.conceptId);
      if (!existing) continue;
      const catIds = Array.isArray(upd.payload.categoryIds) ? upd.payload.categoryIds : [];
      const catNames = catIds
        .map((cid) => state.categories.find((c) => c.id === cid)?.name)
        .filter(Boolean);
      const nowTs = Date.now();
      const localRecord = {
        ...existing,
        entryType: upd.payload.entryType || existing.entryType || 'WORD',
        defaultDifficulty: upd.payload.defaultDifficulty || existing.defaultDifficulty || 'MEDIUM',
        grammarRole: upd.payload.grammarRole !== undefined ? upd.payload.grammarRole : (existing.grammarRole || null),
        isNegative: upd.payload.isNegative !== undefined ? Boolean(upd.payload.isNegative) : Boolean(existing.isNegative),
        categoryId: catIds[0] || null,
        categoryIds: catIds,
        categoryName: catNames[0] || null,
        categoryNames: catNames,
        contents: upd.payload.contents,
        clientUpdatedAt: nowTs,
      };
      await db.putUserRecord('personalConcepts', userId, upd.conceptId, localRecord);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_concept',
        entityId: upd.conceptId,
        operation: 'upsert',
        baseVersion: existing.version ?? null,
        payload: localRecord,
      });
      updatedCount++;

      if (Array.isArray(upd.mergedFromIds) && upd.mergedFromIds.length > 0) {
        for (const dupId of upd.mergedFromIds) {
          if (dupId && dupId !== upd.conceptId) {
            allMergedAwayIds.add(dupId);
            repointMap.set(dupId, upd.conceptId);
          }
        }
        await mergeDuplicateConceptProgress({
          db,
          userId,
          primaryId: upd.conceptId,
          mergedFromIds: upd.mergedFromIds,
          nowTs,
        });
      }
    }

    await repointMergedPersonalRelations({ db, userId, allMergedAwayIds, repointMap });

    // Soft-delete merged duplicates in IDB so they stay recoverable in Trash (Android parity)
    for (const del of deletes) {
      done++;
      if (typeof onProgress === 'function') onProgress(done, totalOps);
      const existing = await db.getUserRecord('personalConcepts', userId, del.conceptId);
      if (!existing) continue;
      const nowTs = Date.now();
      const trashedRecord = {
        ...existing,
        active: false,
        status: 'archived',
        clientUpdatedAt: nowTs,
      };
      await db.putUserRecord('personalConcepts', userId, del.conceptId, trashedRecord);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_concept',
        entityId: del.conceptId,
        operation: 'delete',
        baseVersion: existing.version ?? null,
        payload: { id: del.conceptId, active: false },
      });
      deletedCount++;
    }

    await hydrateFromLocalDb();
    closeModal();
    const parts = [];
    if (updatedCount > 0) parts.push(`${formatFaNumber(updatedCount)} واژه پالایش/به‌روزرسانی شد`);
    if (deletedCount > 0) parts.push(`${formatFaNumber(deletedCount)} واژه تکراری ادغام و به سطل زباله منتقل شد`);
    showToast(`${parts.join(' و ')}.`, 'success');
    render();
    syncManager.pushPendingOperations(userId)
      .then(() => hydrateFromLocalDb())
      .then(() => render())
      .catch(() => {});
  },
  };
}
