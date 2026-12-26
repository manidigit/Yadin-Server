/**
 * Library audit, Persian-to-Spanish draft promotion, and difficulty calibration staging actions.
 * Extracted from web/js/main.js for modular reuse.
 */

import { formatFaNumber } from '../core/dom.js';
import { ApiError } from '../core/api.js';
import { uuidV4 } from '../domain/clock.js';
import { buildGlobalEsDraftPayloadsFromPersianPlan } from '../domain/unifiedLibraryAudit.js';
import {
  canonicalKey,
  deduplicatePersianTranslations,
} from '../domain/vocabularyParser.js';
import { mergeNotesWithPluralSupport } from '../domain/spanishMorphology.js';
import { extractConceptTexts } from '../core/reviewEngine.js';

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

    // Build canonical Spanish lookup map of global concepts + currently staged upsert drafts
    const globalByKey = new Map();
    for (const c of state.allConcepts) {
      if (c?.scope === 'personal' || c?.active === false) continue;
      const { primaryEs } = extractConceptTexts(c);
      const key = canonicalKey(primaryEs);
      if (key && !globalByKey.has(key)) {
        globalByKey.set(key, { concept: c, isExistingGlobal: true });
      }
    }
    for (const d of (state.adminDrafts || [])) {
      if (d?.operation !== 'upsert' || !d.payload) continue;
      const { primaryEs } = extractConceptTexts(d.payload);
      const key = canonicalKey(primaryEs);
      if (key) {
        globalByKey.set(key, {
          concept: d.payload,
          isExistingGlobal: Boolean(d.isExistingGlobal),
        });
      }
    }

    const pendingDrafts = new Map();
    const skippedPersonalIds = [];
    let skipped = 0;

    for (const pc of personalRows) {
      const { esRows, faRows, primaryEs, allFaTexts } = extractConceptTexts(pc);
      const cKey = canonicalKey(primaryEs);
      const cleanTranslations = deduplicatePersianTranslations(allFaTexts);
      if (!cKey || cleanTranslations.length === 0) {
        skipped++;
        continue;
      }

      const personalNote = faRows.map((r) => r.note).filter(Boolean).join('\n').trim() || null;
      const pcGlobalCatIds = (Array.isArray(pc.categoryIds) ? pc.categoryIds : (pc.categoryId ? [pc.categoryId] : []))
        .filter((cid) => globalCatSet.has(cid));
      if (fallbackGlobalCatId && !pcGlobalCatIds.includes(fallbackGlobalCatId)) {
        pcGlobalCatIds.push(fallbackGlobalCatId);
      }

      if (policy === 'SKIP' && globalByKey.has(cKey)) {
        skipped++;
        skippedPersonalIds.push(pc.id);
        continue;
      }

      if (policy === 'MERGE' && globalByKey.has(cKey)) {
        const match = globalByKey.get(cKey);
        const target = match.concept;
        const existingContents = Array.isArray(target.contents) ? target.contents : [];
        const tEsRows = existingContents
          .filter((ct) => ct.languageCode === 'es')
          .map((ct) => ({ ...ct }));
        const tFaRows = existingContents
          .filter((ct) => ct.languageCode === 'fa')
          .sort((a, b) => (a.translationIndex ?? 0) - (b.translationIndex ?? 0))
          .map((ct) => ({ ...ct }));
        const tOtherRows = existingContents
          .filter((ct) => ct.languageCode !== 'es' && ct.languageCode !== 'fa')
          .map((ct) => ({ ...ct }));

        const existingFaKeys = new Set(tFaRows.map((r) => canonicalKey(r.text || '')));
        let changed = false;

        for (const tr of cleanTranslations) {
          const trKey = canonicalKey(tr);
          if (trKey && !existingFaKeys.has(trKey)) {
            existingFaKeys.add(trKey);
            tFaRows.push({
              languageCode: 'fa',
              contentType: 'translation',
              text: tr,
              note: null,
              translationIndex: tFaRows.length,
            });
            changed = true;
          }
        }

        if (personalNote && tFaRows.length > 0) {
          const curNote = String(tFaRows[0].note || '').trim();
          if (!curNote) {
            tFaRows[0].note = personalNote;
            changed = true;
          } else if (!curNote.includes(personalNote)) {
            tFaRows[0].note = `${curNote}\n${personalNote}`;
            changed = true;
          }
        }

        const existingCatIds = (Array.isArray(target.categoryIds)
          ? [...target.categoryIds]
          : (target.categoryId ? [target.categoryId] : []))
          .filter((cid) => globalCatSet.has(cid));
        for (const gcid of pcGlobalCatIds) {
          if (!existingCatIds.includes(gcid)) {
            existingCatIds.push(gcid);
            changed = true;
          }
        }

        if (!changed) {
          skipped++;
          skippedPersonalIds.push(pc.id);
          continue;
        }

        const finalEs = tEsRows.length > 0
          ? tEsRows.map((r, idx) => ({
              ...(r.id ? { id: r.id } : {}),
              languageCode: 'es',
              contentType: r.contentType || 'term',
              text: r.text,
              note: r.note || null,
              translationIndex: idx,
            }))
          : [{ languageCode: 'es', contentType: 'term', text: primaryEs, translationIndex: 0 }];

        const finalFa = tFaRows.map((r, idx) => ({
          ...(r.id ? { id: r.id } : {}),
          languageCode: 'fa',
          contentType: r.contentType || 'translation',
          text: r.text,
          note: r.note || null,
          translationIndex: idx,
        }));

        const finalOther = tOtherRows.map((r, idx) => ({
          ...(r.id ? { id: r.id } : {}),
          languageCode: r.languageCode,
          contentType: r.contentType || 'note',
          text: r.text,
          note: r.note || null,
          translationIndex: r.translationIndex ?? idx,
        }));

        const payload = {
          id: target.id,
          entryType: target.entryType || pc.entryType || 'WORD',
          defaultDifficulty: target.defaultDifficulty || pc.defaultDifficulty || 'MEDIUM',
          grammarRole: target.grammarRole || pc.grammarRole || null,
          isNegative: Boolean(target.isNegative || pc.isNegative),
          categoryId: existingCatIds[0] || null,
          categoryIds: existingCatIds,
          contents: [...finalEs, ...finalFa, ...finalOther],
        };

        globalByKey.set(cKey, { concept: payload, isExistingGlobal: match.isExistingGlobal });
        const existingPending = pendingDrafts.get(payload.id);
        if (existingPending) {
          existingPending.payload = payload;
          existingPending.sourcePersonalIds.push(pc.id);
        } else {
          pendingDrafts.set(payload.id, {
            payload,
            isNew: !match.isExistingGlobal,
            sourcePersonalIds: [pc.id],
          });
        }
        continue;
      }

      // Brand-new global concept draft — ALWAYS mint a fresh UUID so it never collides with private owner_user_id
      const freshGlobalId = uuidV4();
      const contents = [
        ...esRows.map((r, idx) => ({
          languageCode: 'es',
          contentType: r.contentType || 'term',
          text: r.text,
          translationIndex: idx,
        })),
        ...cleanTranslations.map((t, idx) => ({
          languageCode: 'fa',
          contentType: 'translation',
          text: t,
          note: idx === 0 ? personalNote : null,
          translationIndex: idx,
        })),
      ];

      const payload = {
        id: freshGlobalId,
        entryType: pc.entryType || 'WORD',
        defaultDifficulty: pc.defaultDifficulty || 'MEDIUM',
        grammarRole: pc.grammarRole || null,
        isNegative: Boolean(pc.isNegative),
        categoryId: pcGlobalCatIds[0] || null,
        categoryIds: pcGlobalCatIds,
        contents,
      };

      if (policy === 'MERGE' || policy === 'SKIP') {
        globalByKey.set(cKey, { concept: payload, isExistingGlobal: false });
      }
      pendingDrafts.set(freshGlobalId, {
        payload,
        isNew: true,
        sourcePersonalIds: [pc.id],
      });
    }

    const itemsToStage = Array.from(pendingDrafts.values());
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

    // Optional cleanup of promoted personal copies (only those successfully staged or already identical)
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

      // PERSONAL scope: apply Persian edits/merges/removals cleanly onto linked personal ES concepts in IndexedDB
      const affectedEsIds = new Set();
      const replacementsByOldFa = new Map();
      const removalsByOldFa = new Set();
      const notesByTargetFa = new Map();

      for (const upd of updates) {
        if (upd.kind === 'FA_REMOVE') {
          const oldRaw = String(upd.oldText || '');
          if (oldRaw) {
            removalsByOldFa.add(oldRaw);
            for (const esId of (upd.esIds || [])) affectedEsIds.add(esId);
          }
          continue;
        }
        const newText = String(upd.newText || '').trim();
        if (!newText) continue;
        for (const esId of (upd.esIds || [])) affectedEsIds.add(esId);
        if (upd.oldText && upd.oldText !== newText) {
          replacementsByOldFa.set(upd.oldText, newText);
        }
        for (const mergedOld of (upd.mergedFromTexts || [])) {
          if (mergedOld && mergedOld !== newText) {
            replacementsByOldFa.set(mergedOld, newText);
          }
        }
        if (upd.extractedNote) {
          notesByTargetFa.set(newText, upd.extractedNote);
        }
      }

      let doneFa = 0;
      let updatedEsCount = 0;
      for (const esId of affectedEsIds) {
        doneFa += 1;
        if (typeof onProgress === 'function') onProgress(doneFa, affectedEsIds.size);
        const existing = await db.getUserRecord('personalConcepts', userId, esId);
        if (!existing || !Array.isArray(existing.contents)) continue;
        let changed = false;
        const seenFa = new Set();
        const nextContents = [];
        for (const row of existing.contents) {
          if (String(row?.languageCode || '').toLowerCase() !== 'fa') {
            nextContents.push(row);
            continue;
          }
          const curText = String(row.text || '');
          if (removalsByOldFa.has(curText)) {
            changed = true;
            continue;
          }
          const mappedText = replacementsByOldFa.get(curText) || curText;
          if (mappedText !== curText) changed = true;
          const extraNote = notesByTargetFa.get(mappedText) || null;
          const mergedNote = extraNote ? mergeNotesWithPluralSupport(row.note || null, extraNote) : (row.note || null);
          if (mergedNote !== (row.note || null)) changed = true;
          if (seenFa.has(mappedText)) {
            changed = true;
            continue;
          }
          seenFa.add(mappedText);
          nextContents.push({
            ...row,
            text: mappedText,
            canonicalKey: canonicalKey(mappedText),
            note: mergedNote,
          });
        }
        if (changed && nextContents.length > 0) {
          const localRecord = {
            ...existing,
            contents: nextContents,
            clientUpdatedAt: Date.now(),
          };
          await db.putUserRecord('personalConcepts', userId, esId, localRecord);
          await db.enqueueSyncOp(userId, {
            operationId: uuidV4(),
            entityType: 'personal_concept',
            entityId: esId,
            operation: 'upsert',
            baseVersion: existing.version ?? null,
            payload: localRecord,
          });
          updatedEsCount += 1;
        }
      }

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
    const STAGE_ORDER = { LEARNED: 4, MONTHLY: 3, WEEKLY: 2, DAILY: 1 };
    const DIFF_ORDER = { EASY: 0, MEDIUM: 1, HARD: 2, VERY_HARD: 3 };
    let done = 0;
    let updatedCount = 0;
    let deletedCount = 0;
    const allMergedAwayIds = new Set();
    const repointMap = new Map(); // mergedDupId -> primaryConceptId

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

      // Preserve highest Leitner/difficulty progress + Focus pool + relations from merged duplicate concepts
      if (Array.isArray(upd.mergedFromIds) && upd.mergedFromIds.length > 0) {
        for (const dupId of upd.mergedFromIds) {
          if (dupId && dupId !== upd.conceptId) {
            allMergedAwayIds.add(dupId);
            repointMap.set(dupId, upd.conceptId);
          }
        }

        // 1. LearningState merge (PER DIRECTION)
        for (const dir of ['NORMAL', 'REVERSE']) {
          const primKey = `${upd.conceptId}:${dir}`;
          let bestLs = await db.getUserRecord('learningStates', userId, primKey);
          let promoted = false;
          for (const dupId of upd.mergedFromIds) {
            const dupLs = await db.getUserRecord('learningStates', userId, `${dupId}:${dir}`);
            if (!dupLs) continue;
            const dupRank = STAGE_ORDER[dupLs.stage] || 0;
            const bestRank = STAGE_ORDER[bestLs?.stage] || 0;
            if (dupRank > bestRank) {
              bestLs = {
                ...(bestLs || {}),
                ...dupLs,
                id: bestLs?.id || uuidV4(),
                conceptId: upd.conceptId,
                direction: dir,
                version: Number(bestLs?.version || 1),
                clientUpdatedAt: nowTs,
              };
              promoted = true;
            }
          }
          if (promoted && bestLs) {
            await db.putUserRecord('learningStates', userId, primKey, bestLs);
            await db.enqueueSyncOp(userId, {
              operationId: uuidV4(),
              entityType: 'learning_state',
              entityId: bestLs.id,
              operation: 'upsert',
              baseVersion: bestLs.version ?? null,
              payload: bestLs,
            });
          }
        }

        // 2. DifficultyState merge (max ordinal difficulty + hasReachedVeryHard)
        for (const dir of ['NORMAL', 'REVERSE']) {
          const primKey = `${upd.conceptId}:${dir}`;
          const primDs = await db.getUserRecord('difficultyStates', userId, primKey);
          const candidates = [];
          if (primDs) candidates.push(primDs);
          for (const dupId of upd.mergedFromIds) {
            const dupDs = await db.getUserRecord('difficultyStates', userId, `${dupId}:${dir}`);
            if (dupDs) candidates.push(dupDs);
          }
          if (candidates.length > 0) {
            let bestDiff = primDs?.currentDifficulty || 'MEDIUM';
            let bestOrd = DIFF_ORDER[bestDiff] ?? -1;
            let reachedVeryHard = Boolean(primDs?.hasReachedVeryHard);
            for (const cDs of candidates) {
              const ord = DIFF_ORDER[cDs.currentDifficulty] ?? 1;
              if (ord > bestOrd) {
                bestOrd = ord;
                bestDiff = cDs.currentDifficulty;
              }
              if (cDs.hasReachedVeryHard) reachedVeryHard = true;
            }
            const changed = !primDs
              || primDs.currentDifficulty !== bestDiff
              || Boolean(primDs.hasReachedVeryHard) !== reachedVeryHard;
            if (changed) {
              const mergedDs = {
                ...(primDs || {}),
                id: primDs?.id || uuidV4(),
                conceptId: upd.conceptId,
                direction: dir,
                currentDifficulty: bestDiff,
                hasReachedVeryHard: reachedVeryHard,
                version: Number(primDs?.version || 1),
                clientUpdatedAt: nowTs,
              };
              await db.putUserRecord('difficultyStates', userId, primKey, mergedDs);
              await db.enqueueSyncOp(userId, {
                operationId: uuidV4(),
                entityType: 'difficulty_state',
                entityId: mergedDs.id,
                operation: 'upsert',
                baseVersion: primDs?.version ?? null,
                payload: mergedDs,
              });
            }
          }
        }

        // 3. FocusConcept merge (preserve focus flag, highest priority, merged notes)
        const primFocus = await db.getUserRecord('focusConcepts', userId, upd.conceptId);
        const allActiveFocus = [];
        if (primFocus && primFocus.isFocused !== false) allActiveFocus.push(primFocus);
        for (const dupId of upd.mergedFromIds) {
          const dupFocus = await db.getUserRecord('focusConcepts', userId, dupId);
          if (dupFocus) {
            if (dupFocus.isFocused !== false) allActiveFocus.push(dupFocus);
            await db.deleteUserRecord('focusConcepts', userId, dupId);
            await db.enqueueSyncOp(userId, {
              operationId: uuidV4(),
              entityType: 'focus_concept',
              entityId: dupId,
              operation: 'delete',
              baseVersion: dupFocus.version ?? null,
              payload: { conceptId: dupId, isFocused: false, deleted: true, clientUpdatedAt: nowTs },
            });
          }
        }
        if (allActiveFocus.length > 0) {
          const maxPriority = Math.max(1, Math.min(5, ...allActiveFocus.map((f) => Number(f.priority || 1))));
          let mergedFocusNote = null;
          for (const f of allActiveFocus) {
            if (f.note) {
              mergedFocusNote = mergeNotesWithPluralSupport(mergedFocusNote, String(f.note));
            }
          }
          const focusNeedsWrite = !primFocus
            || primFocus.isFocused === false
            || Number(primFocus.priority || 1) !== maxPriority
            || (primFocus.note || null) !== (mergedFocusNote || null);
          if (focusNeedsWrite) {
            const nextFocus = {
              id: primFocus?.id || upd.conceptId,
              conceptId: upd.conceptId,
              isFocused: true,
              priority: maxPriority,
              note: mergedFocusNote || null,
              clientUpdatedAt: nowTs,
              version: Number(primFocus?.version || 1),
            };
            await db.putUserRecord('focusConcepts', userId, upd.conceptId, nextFocus);
            await db.enqueueSyncOp(userId, {
              operationId: uuidV4(),
              entityType: 'focus_concept',
              entityId: upd.conceptId,
              operation: 'upsert',
              baseVersion: primFocus?.version ?? null,
              payload: nextFocus,
            });
          }
        }
      }
    }

    // 4. Repoint & deduplicate PersonalRelations referencing any merged duplicate concepts
    if (repointMap.size > 0) {
      const nowTs = Date.now();
      const relRows = await db.getUserRecords('personalRelations', userId);
      const normKey = (src, dst, relType, isBi) => {
        if (isBi) {
          const [a, b] = [src, dst].sort();
          return `${a}|${b}|${relType}|1`;
        }
        return `${src}|${dst}|${relType}|0`;
      };
      const seenRelKeys = new Set();
      for (const rel of relRows) {
        if (!allMergedAwayIds.has(rel.sourceConceptId) && !allMergedAwayIds.has(rel.targetConceptId)) {
          seenRelKeys.add(normKey(rel.sourceConceptId, rel.targetConceptId, rel.relationType, Boolean(rel.isBidirectional)));
        }
      }
      for (const rel of relRows) {
        const srcChanged = repointMap.has(rel.sourceConceptId);
        const dstChanged = repointMap.has(rel.targetConceptId);
        if (!srcChanged && !dstChanged) continue;
        const nextSrc = srcChanged ? repointMap.get(rel.sourceConceptId) : rel.sourceConceptId;
        const nextDst = dstChanged ? repointMap.get(rel.targetConceptId) : rel.targetConceptId;
        const k = normKey(nextSrc, nextDst, rel.relationType, Boolean(rel.isBidirectional));
        if (nextSrc === nextDst || seenRelKeys.has(k)) {
          await db.deleteUserRecord('personalRelations', userId, rel.id);
          await db.enqueueSyncOp(userId, {
            operationId: uuidV4(),
            entityType: 'personal_relation',
            entityId: rel.id,
            operation: 'delete',
            baseVersion: rel.version ?? null,
            payload: { id: rel.id, deleted: true, clientUpdatedAt: nowTs },
          });
        } else {
          seenRelKeys.add(k);
          const updatedRel = {
            ...rel,
            sourceConceptId: nextSrc,
            targetConceptId: nextDst,
            clientUpdatedAt: nowTs,
          };
          await db.putUserRecord('personalRelations', userId, rel.id, updatedRel);
          await db.enqueueSyncOp(userId, {
            operationId: uuidV4(),
            entityType: 'personal_relation',
            entityId: rel.id,
            operation: 'upsert',
            baseVersion: rel.version ?? null,
            payload: updatedRel,
          });
        }
      }
    }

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
