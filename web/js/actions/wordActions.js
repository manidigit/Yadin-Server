/**
 * Personal word, focus note, concept relation, and category CRUD actions.
 * Extracted from web/js/main.js for modular reuse.
 */

import { ApiError } from '../core/api.js';
import { uuidV4 } from '../domain/clock.js';
import { mergePersonalWordContents } from '../domain/backupMerge.js';
import { buildWordDetailModal } from '../ui/views.js';

export function createWordActions({
  db,
  syncManager,
  state,
  actions,
  render,
  showToast,
  openModal,
  closeModal,
  modalRoot,
  hydrateFromLocalDb,
}) {
  return {
  savePersonalWord: async (publicId, payload) => {
    if (!state.user?.id) return;
    if (String(payload?.languageCode || '').toLowerCase() === 'fa') {
      showToast('واژهٔ فارسی کتابخانهٔ عمومی در این بخش قابل ویرایش نیست.', 'error');
      return;
    }
    const userId = state.user.id;
    try {
      const targetInAll = publicId ? state.allConcepts?.find((c) => c.id === publicId) : null;
      if (targetInAll && (targetInAll.scope !== 'personal' || String(targetInAll.languageCode || '').toLowerCase() === 'fa')) {
        showToast('تنها کلمات شخصی کاربر قابل ویرایش در این بخش هستند.', 'error');
        return;
      }
      const existing = publicId ? await db.getUserRecord('personalConcepts', userId, publicId) : null;
      const conceptId = publicId || uuidV4();
      const baseVer = existing?.version ?? null;
      const existingCatIds = Array.isArray(existing?.categoryIds)
        ? existing.categoryIds
        : (existing?.categoryId ? [existing.categoryId] : []);
      const catIds = Array.isArray(payload.categoryIds)
        ? payload.categoryIds
        : (payload.categoryId ? [payload.categoryId] : existingCatIds);
      const catNames = catIds
        .map((cid) => state.categories.find((c) => c.id === cid)?.name)
        .filter(Boolean);
      const mergedContents = mergePersonalWordContents(existing?.contents, payload.contents);
      const now = Date.now();
      const localRecord = {
        ...(existing || {}),
        ...payload,
        contents: mergedContents,
        id: conceptId,
        scope: 'personal',
        categoryId: payload.categoryId || catIds[0] || null,
        categoryIds: catIds,
        categoryName: catNames[0] || null,
        categoryNames: catNames,
        active: payload.active !== undefined ? Boolean(payload.active) : true,
        version: Number(existing?.version || 1),
        clientCreatedAt: Number(existing?.clientCreatedAt || now),
        clientUpdatedAt: now,
      };

      await db.putUserRecord('personalConcepts', userId, conceptId, localRecord);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_concept',
        entityId: conceptId,
        operation: 'upsert',
        baseVersion: baseVer,
        payload: localRecord,
      });
      await hydrateFromLocalDb();
      closeModal();
      showToast(publicId ? 'واژه شخصی ویرایش شد.' : 'واژه شخصی جدید ذخیره شد.', 'success');
      render();

      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ذخیره واژه شخصی', 'error');
    }
  },

  deletePersonalWord: async (concept) => {
    if (!concept?.id || !state.user?.id) return;
    if (concept.scope !== 'personal' || String(concept.languageCode || '').toLowerCase() === 'fa') {
      showToast('فقط کلمات شخصی قابل انتقال به سطل زباله هستند.', 'error');
      return;
    }
    if (!window.confirm('این واژه شخصی به سطل زباله منتقل شود؟')) return;
    const userId = state.user.id;
    try {
      const existing = await db.getUserRecord('personalConcepts', userId, concept.id);
      const baseVer = existing?.version ?? concept.version ?? null;
      const nowTs = Date.now();
      const trashed = {
        ...(existing || concept),
        active: false,
        status: 'archived',
        clientUpdatedAt: nowTs,
      };
      await db.putUserRecord('personalConcepts', userId, concept.id, trashed);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_concept',
        entityId: concept.id,
        operation: 'delete',
        baseVersion: baseVer,
        payload: { id: concept.id, active: false },
      });
      await hydrateFromLocalDb();
      closeModal();
      showToast('واژه به سطل زباله منتقل شد (از فیلتر سطل زباله قابل بازیابی است).', 'success');
      render();

      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در انتقال واژه به سطل زباله', 'error');
    }
  },

  reactivatePersonalWord: async (concept) => {
    if (!concept?.id || !state.user?.id) return;
    const userId = state.user.id;
    try {
      const existing = await db.getUserRecord('personalConcepts', userId, concept.id);
      const baseRec = existing || concept;
      const baseVer = existing?.version ?? concept.version ?? null;
      const restored = {
        ...baseRec,
        active: true,
        status: 'active',
        clientUpdatedAt: Date.now(),
      };
      await db.putUserRecord('personalConcepts', userId, concept.id, restored);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_concept',
        entityId: concept.id,
        operation: 'upsert',
        baseVersion: baseVer,
        payload: restored,
      });
      await hydrateFromLocalDb();
      if (state.openDetailConceptId === concept.id && modalRoot.classList.contains('open')) {
        const refreshedConcept = state.allConcepts.find((c) => c.id === concept.id);
        if (refreshedConcept) {
          openModal(buildWordDetailModal({ state, actions }, refreshedConcept));
        }
      }
      showToast('واژه شخصی با موفقیت بازیابی شد.', 'success');
      render();

      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در بازیابی واژه', 'error');
    }
  },

  toggleFocusConcept: async (conceptId, explicitNote = undefined) => {
    if (!conceptId || !state.user?.id) return;
    const userId = state.user.id;
    try {
      const existing = await db.getUserRecord('focusConcepts', userId, conceptId);
      const nowTs = Date.now();
      let message = '';
      if (existing && existing.isFocused !== false && explicitNote === undefined) {
        await db.deleteUserRecord('focusConcepts', userId, conceptId);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'focus_concept',
          entityId: conceptId,
          operation: 'delete',
          baseVersion: existing.version ?? null,
          payload: {
            conceptId,
            isFocused: false,
            deleted: true,
            clientUpdatedAt: nowTs,
          },
        });
        message = 'از مخزن کلمات مهم حذف شد.';
      } else {
        const cleanNote = explicitNote !== undefined
          ? (String(explicitNote || '').trim() || null)
          : (existing?.note || null);
        const rec = {
          id: existing?.id || conceptId,
          conceptId,
          isFocused: true,
          priority: Math.max(1, Math.min(5, Number(existing?.priority || 1))),
          note: cleanNote,
          clientUpdatedAt: nowTs,
          version: Number(existing?.version || 1),
        };
        await db.putUserRecord('focusConcepts', userId, conceptId, rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'focus_concept',
          entityId: conceptId,
          operation: 'upsert',
          baseVersion: existing?.version ?? null,
          payload: rec,
        });
        message = explicitNote !== undefined ? 'یادداشت تمرکز ذخیره شد.' : 'به مخزن کلمات مهم اضافه شد.';
      }

      await hydrateFromLocalDb();
      if (state.openDetailConceptId === conceptId && modalRoot.classList.contains('open')) {
        const refreshedConcept = state.allConcepts.find((c) => c.id === conceptId);
        if (refreshedConcept) {
          openModal(buildWordDetailModal({ state, actions }, refreshedConcept));
        }
      }
      showToast(message, 'success');
      render();
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در به‌روزرسانی مخزن تمرکز', 'error');
    }
  },

  saveFocusNote: async (conceptId, note) => {
    await actions.toggleFocusConcept(conceptId, note);
  },

  addPersonalRelation: async ({
    sourceConceptId,
    targetConceptId,
    relationType = 'RELATED_TO',
    isBidirectional = false,
    note = null,
  }) => {
    if (!state.user?.id || !sourceConceptId || !targetConceptId) return;
    if (sourceConceptId === targetConceptId) {
      showToast('امکان اتصال یک واژه به خودش وجود ندارد.', 'error');
      return;
    }
    const userId = state.user.id;
    const duplicate = (state.personalRelations || []).some((r) =>
      r.relationType === relationType && (
        (r.sourceConceptId === sourceConceptId && r.targetConceptId === targetConceptId) ||
        (Boolean(r.isBidirectional) && r.sourceConceptId === targetConceptId && r.targetConceptId === sourceConceptId)
      )
    );
    if (duplicate) {
      showToast('این ارتباط از قبل ثبت شده است.', 'info');
      return;
    }

    try {
      const id = uuidV4();
      const rec = {
        id,
        sourceConceptId,
        targetConceptId,
        relationType,
        isBidirectional: Boolean(isBidirectional),
        confidence: 1.0,
        source: 'USER',
        note: String(note || '').trim() || null,
        clientUpdatedAt: Date.now(),
        version: 1,
      };
      await db.putUserRecord('personalRelations', userId, id, rec);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_relation',
        entityId: id,
        operation: 'upsert',
        baseVersion: null,
        payload: rec,
      });

      await hydrateFromLocalDb();
      if (state.openDetailConceptId && modalRoot.classList.contains('open')) {
        const refreshedConcept = state.allConcepts.find((c) => c.id === state.openDetailConceptId);
        if (refreshedConcept) {
          openModal(buildWordDetailModal({ state, actions }, refreshedConcept));
        }
      }
      showToast('ارتباط معنایی ثبت شد.', 'success');
      render();
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ثبت ارتباط معنایی', 'error');
    }
  },

  deletePersonalRelation: async (relationId) => {
    if (!state.user?.id || !relationId) return;
    const userId = state.user.id;
    try {
      const existing = await db.getUserRecord('personalRelations', userId, relationId);
      await db.deleteUserRecord('personalRelations', userId, relationId);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_relation',
        entityId: relationId,
        operation: 'delete',
        baseVersion: existing?.version ?? null,
        payload: {
          id: relationId,
          deleted: true,
          clientUpdatedAt: Date.now(),
        },
      });

      await hydrateFromLocalDb();
      if (state.openDetailConceptId && modalRoot.classList.contains('open')) {
        const refreshedConcept = state.allConcepts.find((c) => c.id === state.openDetailConceptId);
        if (refreshedConcept) {
          openModal(buildWordDetailModal({ state, actions }, refreshedConcept));
        }
      }
      showToast('ارتباط شخصی حذف شد.', 'success');
      render();
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در حذف ارتباط شخصی', 'error');
    }
  },

  openNewCategoryModal: () => {
    actions.openCategoryManagerModal();
  },

  createPersonalCategoryInline: async (rawName, { silentToast = false } = {}) => {
    const cleanName = String(rawName || '').trim();
    if (!cleanName || !state.user?.id) return null;
    const userId = state.user.id;

    const existingPersonal = state.categories.find(
      (c) => c.scope === 'personal' && String(c.name || '').trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (existingPersonal) {
      if (!silentToast) showToast('این دسته‌بندی از قبل وجود دارد و انتخاب شد.', 'info');
      return existingPersonal;
    }

    try {
      const catId = uuidV4();
      const rec = {
        id: catId,
        name: cleanName,
        sortOrder: 100,
        isDefault: false,
        scope: 'personal',
        version: 1,
        clientUpdatedAt: Date.now(),
      };
      await db.putUserRecord('personalCategories', userId, catId, rec);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_category',
        entityId: catId,
        operation: 'upsert',
        baseVersion: 0,
        payload: rec,
      });
      await hydrateFromLocalDb();
      if (!silentToast) showToast('دسته‌بندی شخصی ایجاد شد.', 'success');
      render();
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
      return rec;
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'خطا در ایجاد دسته‌بندی', 'error');
      return null;
    }
  },

  renamePersonalCategory: async (catId, rawNewName) => {
    const cleanName = String(rawNewName || '').trim();
    if (!catId || !cleanName || !state.user?.id) return false;
    const userId = state.user.id;

    const duplicate = state.categories.find(
      (c) => c.scope === 'personal' && c.id !== catId && String(c.name || '').trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      showToast('دسته‌بندی دیگری با همین نام وجود دارد.', 'error');
      return false;
    }

    try {
      const existing = await db.getUserRecord('personalCategories', userId, catId);
      if (!existing) {
        showToast('دسته‌بندی مورد نظر یافت نشد.', 'error');
        return false;
      }
      const nowTs = Date.now();
      const updated = {
        ...existing,
        name: cleanName,
        clientUpdatedAt: nowTs,
      };
      await db.putUserRecord('personalCategories', userId, catId, updated);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_category',
        entityId: catId,
        operation: 'upsert',
        baseVersion: existing.version ?? 1,
        payload: updated,
      });

      // Refresh denormalized category names on personal concepts locally
      const catNameMap = new Map(state.categories.map((c) => [c.id, c.id === catId ? cleanName : c.name]));
      const personalRows = await db.getUserRecords('personalConcepts', userId);
      for (const pc of personalRows) {
        const ids = Array.isArray(pc.categoryIds) ? pc.categoryIds : (pc.categoryId ? [pc.categoryId] : []);
        if (pc.categoryId === catId || ids.includes(catId)) {
          const names = ids.map((id) => catNameMap.get(id)).filter(Boolean);
          await db.putUserRecord('personalConcepts', userId, pc.id, {
            ...pc,
            categoryName: names[0] || null,
            categoryNames: names,
          });
        }
      }

      await hydrateFromLocalDb();
      showToast('نام دسته‌بندی با موفقیت تغییر یافت.', 'success');
      render();
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
      return true;
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'خطا در تغییر نام دسته‌بندی', 'error');
      return false;
    }
  },

  deletePersonalCategory: async (catId) => {
    if (!catId || !state.user?.id) return false;
    const userId = state.user.id;
    try {
      const existing = await db.getUserRecord('personalCategories', userId, catId);
      await db.deleteUserRecord('personalCategories', userId, catId);
      await db.enqueueSyncOp(userId, {
        operationId: uuidV4(),
        entityType: 'personal_category',
        entityId: catId,
        operation: 'delete',
        baseVersion: existing?.version ?? null,
        payload: { id: catId, deleted: true },
      });

      // Unlink deleted category from local personal concepts (server handles DB unlinking on delete op)
      const catNameMap = new Map(state.categories.filter((c) => c.id !== catId).map((c) => [c.id, c.name]));
      const personalRows = await db.getUserRecords('personalConcepts', userId);
      for (const pc of personalRows) {
        const ids = Array.isArray(pc.categoryIds) ? pc.categoryIds : (pc.categoryId ? [pc.categoryId] : []);
        if (pc.categoryId === catId || ids.includes(catId)) {
          const nextIds = ids.filter((id) => id !== catId);
          const nextNames = nextIds.map((id) => catNameMap.get(id)).filter(Boolean);
          await db.putUserRecord('personalConcepts', userId, pc.id, {
            ...pc,
            categoryId: nextIds[0] || null,
            categoryIds: nextIds,
            categoryName: nextNames[0] || null,
            categoryNames: nextNames,
          });
        }
      }

      if (state.libraryFilter.categoryId === catId) state.libraryFilter.categoryId = 'ALL';
      if (state.reviewSetup.categoryId === catId) state.reviewSetup.categoryId = 'ALL';

      await hydrateFromLocalDb();
      showToast('دسته‌بندی شخصی حذف شد.', 'success');
      render();
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
      return true;
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'خطا در حذف دسته‌بندی', 'error');
      return false;
    }
  },
  };
}
