/**
 * Batch word import actions (global draft queue + personal library).
 * Extracted from web/js/main.js for modular reuse.
 */

import { formatFaNumber } from '../core/dom.js';
import { ApiError } from '../core/api.js';
import { uuidV4 } from '../domain/clock.js';
import {
  buildReplacedImportContents,
  createHeadwordIndex,
  mergeImportConceptContents,
} from '../domain/batchImportIndex.js';
import {
  canonicalKey,
  deduplicatePersianTranslations,
  parseVocabularyText,
} from '../domain/vocabularyParser.js';

export function createBatchImportActions({
  api,
  db,
  syncManager,
  state,
  actions,
  render,
  showToast,
  closeModal,
  hydrateFromLocalDb,
  computeEntitlementFromState,
}) {
  return {
  batchImportWords: async (params) => {
    const isAdmin = state.user?.role === 'admin';
    const target = isAdmin
      ? (params?.target === 'PERSONAL' ? 'PERSONAL' : 'GLOBAL_QUEUE')
      : 'PERSONAL';
    if (target === 'GLOBAL_QUEUE') {
      return actions.batchImportGlobalDrafts(params);
    }
    return actions.batchImportPersonalWords(params);
  },

  batchImportGlobalDrafts: async ({
    rawText = '',
    entries = null,
    entryType = 'AUTO',
    difficulty = 'MEDIUM',
    categoryId = null,
    duplicatePolicy = 'MERGE',
    stayOpenForSummary = false,
    onProgress = null,
  }) => {
    if (state.user?.role !== 'admin') return { ok: false, added: 0, updated: 0, skipped: 0 };

    const rawEntries = Array.isArray(entries) ? entries : parseVocabularyText(rawText).entries;
    const validEntries = rawEntries.filter(
      (entry) => entry?.sourceText && Array.isArray(entry.translations) && entry.translations.length > 0
    );

    if (validEntries.length === 0) {
      showToast(
        'هیچ واژه معتبری همراه با ترجمه فارسی شناسایی نشد. می‌توانید از فرمت چندخطی یا «اسپانیایی - ترجمه فارسی» استفاده کنید.',
        'error'
      );
      return { ok: false, added: 0, updated: 0, skipped: 0 };
    }

    const policy = ['MERGE', 'REPLACE', 'SKIP', 'SEPARATE'].includes(String(duplicatePolicy || '').toUpperCase())
      ? String(duplicatePolicy).toUpperCase()
      : 'MERGE';

    const globalCatObj = categoryId
      ? state.categories.find((c) => c.id === categoryId && c.scope !== 'personal') || null
      : null;
    const safeCategoryId = globalCatObj?.id || null;
    const globalCatSet = new Set(
      state.categories.filter((c) => c.scope !== 'personal').map((c) => c.id)
    );

    // Build 4-tier smart headword lookup index for existing global concepts + currently staged drafts
    const globalIndex = createHeadwordIndex();
    for (const c of state.allConcepts) {
      if (c?.scope === 'personal' || c?.active === false) continue;
      globalIndex.addConcept(c, { isExistingGlobal: true });
    }
    for (const d of (state.adminDrafts || [])) {
      if (d?.operation !== 'upsert' || !d.payload) continue;
      globalIndex.addConcept(d.payload, { isExistingGlobal: Boolean(d.isExistingGlobal) });
    }

    const pendingDrafts = new Map();
    let skipped = 0;

    for (const entry of validEntries) {
      const cKey = canonicalKey(entry.sourceText);
      const resolvedEntryType = (!entryType || entryType === 'AUTO')
        ? (entry.entryType || 'WORD')
        : entryType;
      const cleanTranslations = deduplicatePersianTranslations(entry.translations);
      if (!cKey || cleanTranslations.length === 0) {
        skipped++;
        continue;
      }

      const match = globalIndex.findMatch(entry.sourceText, cleanTranslations);

      if (policy === 'SKIP' && match) {
        skipped++;
        continue;
      }

      if (policy === 'REPLACE' && match) {
        const target = match.item.concept;
        const existingCatIds = (Array.isArray(target.categoryIds)
          ? [...target.categoryIds]
          : (target.categoryId ? [target.categoryId] : []))
          .filter((cid) => globalCatSet.has(cid));
        if (safeCategoryId && !existingCatIds.includes(safeCategoryId)) {
          existingCatIds.push(safeCategoryId);
        }
        const replacedContents = buildReplacedImportContents(
          target.contents,
          entry.sourceText,
          cleanTranslations,
          entry.note,
        );
        const conceptPayload = {
          id: target.id,
          entryType: (!entryType || entryType === 'AUTO') ? (entry.entryType || target.entryType || 'WORD') : entryType,
          defaultDifficulty: difficulty || target.defaultDifficulty || 'MEDIUM',
          grammarRole: entry.grammarRole !== undefined ? entry.grammarRole : (target.grammarRole || null),
          isNegative: entry.isNegative !== undefined ? Boolean(entry.isNegative) : Boolean(target.isNegative),
          categoryId: existingCatIds[0] || null,
          categoryIds: existingCatIds,
          contents: replacedContents,
        };
        globalIndex.addConcept(conceptPayload, { isExistingGlobal: match.item.isExistingGlobal });
        pendingDrafts.set(conceptPayload.id, {
          payload: conceptPayload,
          isNew: !match.item.isExistingGlobal,
          kind: 'REPLACE',
        });
        continue;
      }

      if (policy === 'MERGE' && match) {
        const target = match.item.concept;
        const mergeResult = mergeImportConceptContents({
          matchItem: match.item,
          relation: match.relation,
          entrySourceText: entry.sourceText,
          cleanTranslations,
          entryNote: entry.note || null,
          preserveRowIds: true,
        });
        let changed = mergeResult.changed;

        const existingCatIds = (Array.isArray(target.categoryIds)
          ? [...target.categoryIds]
          : (target.categoryId ? [target.categoryId] : []))
          .filter((cid) => globalCatSet.has(cid));
        if (safeCategoryId && !existingCatIds.includes(safeCategoryId)) {
          existingCatIds.push(safeCategoryId);
          changed = true;
        }

        if (!changed) {
          skipped++;
          continue;
        }

        const conceptPayload = {
          id: target.id,
          entryType: target.entryType || resolvedEntryType,
          defaultDifficulty: target.defaultDifficulty || difficulty || 'MEDIUM',
          grammarRole: target.grammarRole || entry.grammarRole || null,
          isNegative: Boolean(target.isNegative || entry.isNegative),
          categoryId: existingCatIds[0] || target.categoryId || null,
          categoryIds: existingCatIds,
          contents: mergeResult.contents,
        };

        globalIndex.addConcept(conceptPayload, { isExistingGlobal: match.item.isExistingGlobal });
        const existingPending = pendingDrafts.get(conceptPayload.id);
        if (existingPending) {
          existingPending.payload = conceptPayload;
        } else {
          pendingDrafts.set(conceptPayload.id, {
            payload: conceptPayload,
            isNew: !match.item.isExistingGlobal,
            kind: 'MERGE',
          });
        }
        continue;
      }

      // Brand-new global concept draft (MERGE/REPLACE miss, SKIP miss, or SEPARATE)
      const conceptId = uuidV4();
      const contents = [
        { languageCode: 'es', contentType: 'term', text: entry.sourceText, translationIndex: 0 },
        ...cleanTranslations.map((t, idx) => ({
          languageCode: 'fa',
          contentType: 'translation',
          text: t,
          note: idx === 0 ? (entry.note || null) : null,
          translationIndex: idx,
        })),
      ];

      const conceptPayload = {
        id: conceptId,
        entryType: resolvedEntryType,
        defaultDifficulty: difficulty || 'MEDIUM',
        grammarRole: entry.grammarRole || null,
        isNegative: Boolean(entry.isNegative),
        categoryId: safeCategoryId,
        categoryIds: safeCategoryId ? [safeCategoryId] : [],
        contents,
      };

      if (policy !== 'SEPARATE') {
        globalIndex.addConcept(conceptPayload, { isExistingGlobal: false });
      }
      pendingDrafts.set(conceptId, {
        payload: conceptPayload,
        isNew: true,
        kind: 'ADD',
      });
    }

    const itemsToStage = Array.from(pendingDrafts.values());
    if (itemsToStage.length === 0) {
      if (stayOpenForSummary) {
        return {
          ok: true,
          added: 0,
          updated: 0,
          skipped,
          categoryName: globalCatObj?.name || 'عمومی',
          difficulty: difficulty || 'MEDIUM',
          createdCategories: [],
        };
      }
      closeModal();
      showToast('همه کلمات ورودی از قبل در کتابخانهٔ عمومی یا صف انتظار موجود بودند و تغییری اعمال نشد.', 'info');
      return { ok: true, added: 0, updated: 0, skipped, createdCategories: [] };
    }

    let added = 0;
    let merged = 0;
    let lastTotalCount = null;
    let errorMessage = null;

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
        if (res?.totalCount !== undefined) {
          lastTotalCount = Number(res.totalCount);
        }
        if (item.isNew) added++;
        else merged++;
      } catch (e) {
        errorMessage = e instanceof ApiError ? e.message : 'خطا در ارسال به صف انتظار انتشار';
        break;
      }
    }

    await actions.loadAdminDrafts(false);

    if (errorMessage) {
      const stagedSoFar = added + merged;
      showToast(
        stagedSoFar > 0
          ? `${formatFaNumber(stagedSoFar)} واژه در صف انتظار ثبت شد، اما خطا رخ داد: ${errorMessage}`
          : errorMessage,
        'error'
      );
      render();
      return { ok: false, added, updated: merged, skipped, createdCategories: [] };
    }

    if (!stayOpenForSummary) {
      closeModal();
      const parts = [];
      if (added > 0) parts.push(`${formatFaNumber(added)} واژه جدید در صف انتظار انتشار ثبت شد`);
      if (merged > 0) parts.push(`${formatFaNumber(merged)} واژه عمومی برای ویرایش به صف انتظار اضافه شد`);
      if (skipped > 0) parts.push(`${formatFaNumber(skipped)} مورد تکراری رد شد`);
      const queueTotal = lastTotalCount ?? state.adminDrafts.length;
      showToast(`${parts.join('، ')} (کل صف: ${formatFaNumber(queueTotal)} تغییر).`, 'success');
    }
    render();
    return {
      ok: true,
      added,
      updated: merged,
      skipped,
      categoryName: globalCatObj?.name || 'عمومی',
      difficulty: difficulty || 'MEDIUM',
      createdCategories: [],
    };
  },

  batchImportPersonalWords: async ({
    rawText = '',
    entries = null,
    entryType = 'AUTO',
    difficulty = 'MEDIUM',
    categoryId = null,
    duplicatePolicy = 'MERGE',
    stayOpenForSummary = false,
    onProgress = null,
  }) => {
    if (!state.user?.id) return { ok: false, added: 0, updated: 0, skipped: 0 };
    const entitlement = computeEntitlementFromState();
    if (entitlement && entitlement.entitlements?.canBatchImport === false) {
      showToast('ورود گروهی کلمات نیازمند اشتراک فعال است.', 'error');
      return { ok: false, added: 0, updated: 0, skipped: 0 };
    }
    const userId = state.user.id;
    const rawEntries = Array.isArray(entries) ? entries : parseVocabularyText(rawText).entries;
    const validEntries = rawEntries.filter(
      (entry) => entry?.sourceText && Array.isArray(entry.translations) && entry.translations.length > 0
    );

    if (validEntries.length === 0) {
      showToast(
        'هیچ واژه معتبری همراه با ترجمه فارسی شناسایی نشد. می‌توانید از فرمت چندخطی یا «اسپانیایی - ترجمه فارسی» استفاده کنید.',
        'error'
      );
      return { ok: false, added: 0, updated: 0, skipped: 0 };
    }

    const policy = ['MERGE', 'REPLACE', 'SKIP', 'SEPARATE'].includes(String(duplicatePolicy || '').toUpperCase())
      ? String(duplicatePolicy).toUpperCase()
      : 'MERGE';

    const catObj = state.categories.find((c) => c.id === categoryId) || null;
    const catName = catObj?.name || null;

    // Build category name lookup + auto-creation support for file/bracket categories
    const catById = new Map(state.categories.map((c) => [c.id, c]));
    const catByNameLower = new Map();
    for (const c of state.categories) {
      const k = String(c.name || '').trim().toLowerCase();
      if (!k) continue;
      if (!catByNameLower.has(k) || c.scope === 'personal') {
        catByNameLower.set(k, c);
      }
    }
    const createdCategories = [];
    const resolveOrCreateCategoryIds = async (entryCatNames) => {
      const resolvedIds = [];
      if (categoryId) resolvedIds.push(categoryId);
      for (const rawName of (Array.isArray(entryCatNames) ? entryCatNames : [])) {
        const clean = String(rawName || '').trim();
        if (!clean) continue;
        const lower = clean.toLowerCase();
        let cat = catByNameLower.get(lower);
        if (!cat) {
          const newCatId = uuidV4();
          cat = {
            id: newCatId,
            name: clean,
            sortOrder: 100,
            isDefault: false,
            scope: 'personal',
            version: 1,
            clientUpdatedAt: Date.now(),
          };
          await db.putUserRecord('personalCategories', userId, newCatId, cat);
          await db.enqueueSyncOp(userId, {
            operationId: uuidV4(),
            entityType: 'personal_category',
            entityId: newCatId,
            operation: 'upsert',
            baseVersion: 0,
            payload: cat,
          });
          catById.set(newCatId, cat);
          catByNameLower.set(lower, cat);
          createdCategories.push(clean);
        }
        if (cat?.id && !resolvedIds.includes(cat.id)) {
          resolvedIds.push(cat.id);
        }
      }
      return resolvedIds;
    };

    // Build 4-tier smart headword lookup index for personal and combined active concepts
    const existingPersonalRows = await db.getUserRecords('personalConcepts', userId);
    const personalIndex = createHeadwordIndex();
    const anyIndex = createHeadwordIndex();

    for (const c of state.allConcepts) {
      if (c?.active === false || c?.scope === 'personal') continue;
      anyIndex.addConcept(c);
    }
    for (const c of existingPersonalRows) {
      if (!c || c.active === false) continue;
      personalIndex.addConcept(c);
      anyIndex.addConcept(c);
    }

    // Track final writes per conceptId so repeated entries in the same batch coalesce cleanly
    const pendingWrites = new Map();
    let skipped = 0;

    for (const entry of validEntries) {
      const cKey = canonicalKey(entry.sourceText);
      const resolvedEntryType = (!entryType || entryType === 'AUTO')
        ? (entry.entryType || 'WORD')
        : entryType;
      const cleanTranslations = deduplicatePersianTranslations(entry.translations);
      if (!cKey || cleanTranslations.length === 0) {
        skipped++;
        continue;
      }

      const entryCatIds = await resolveOrCreateCategoryIds(entry.categoryNames);
      const entryCatNames = entryCatIds.map((cid) => catById.get(cid)?.name).filter(Boolean);

      if (policy === 'SKIP' && anyIndex.findMatch(entry.sourceText, cleanTranslations)) {
        skipped++;
        continue;
      }

      const personalMatch = personalIndex.findMatch(entry.sourceText, cleanTranslations);

      if (policy === 'REPLACE' && personalMatch) {
        const target = personalMatch.item.concept;
        const targetCats = entryCatIds.length > 0
          ? entryCatIds
          : (Array.isArray(target.categoryIds) ? [...target.categoryIds] : (target.categoryId ? [target.categoryId] : []));
        const targetCatNames = targetCats.map((cid) => catById.get(cid)?.name).filter(Boolean);
        const now = Date.now();
        const replacedContents = buildReplacedImportContents(
          target.contents,
          entry.sourceText,
          cleanTranslations,
          entry.note,
        );
        const updatedConcept = {
          ...target,
          entryType: (!entryType || entryType === 'AUTO') ? (entry.entryType || target.entryType || 'WORD') : entryType,
          defaultDifficulty: difficulty || target.defaultDifficulty || 'MEDIUM',
          grammarRole: entry.grammarRole !== undefined ? entry.grammarRole : (target.grammarRole || null),
          isNegative: entry.isNegative !== undefined ? Boolean(entry.isNegative) : Boolean(target.isNegative),
          categoryId: targetCats[0] || null,
          categoryIds: targetCats,
          categoryName: targetCatNames[0] || null,
          categoryNames: targetCatNames,
          contents: replacedContents,
          clientUpdatedAt: now,
        };
        personalIndex.addConcept(updatedConcept);
        anyIndex.addConcept(updatedConcept);
        pendingWrites.set(updatedConcept.id, {
          record: updatedConcept,
          baseVersion: target.version ?? null,
          isNew: false,
        });
        continue;
      }

      if (policy === 'MERGE' && personalMatch) {
        const target = personalMatch.item.concept;
        const mergeResult = mergeImportConceptContents({
          matchItem: personalMatch.item,
          relation: personalMatch.relation,
          entrySourceText: entry.sourceText,
          cleanTranslations,
          entryNote: entry.note || null,
          preserveRowIds: false,
        });
        let changed = mergeResult.changed;

        const existingCatIds = Array.isArray(target.categoryIds)
          ? [...target.categoryIds]
          : (target.categoryId ? [target.categoryId] : []);
        for (const cid of entryCatIds) {
          if (cid && !existingCatIds.includes(cid)) {
            existingCatIds.push(cid);
            changed = true;
          }
        }

        if (!changed) {
          skipped++;
          continue;
        }

        const normalizedCatNames = existingCatIds.map((cid) => catById.get(cid)?.name).filter(Boolean);
        const now = Date.now();
        const updatedConcept = {
          ...target,
          grammarRole: target.grammarRole || entry.grammarRole || null,
          isNegative: Boolean(target.isNegative || entry.isNegative),
          categoryId: existingCatIds[0] || target.categoryId || null,
          categoryIds: existingCatIds,
          categoryName: normalizedCatNames[0] || target.categoryName || null,
          categoryNames: normalizedCatNames,
          contents: mergeResult.contents,
          clientUpdatedAt: now,
        };

        personalIndex.addConcept(updatedConcept);
        anyIndex.addConcept(updatedConcept);
        const existingWrite = pendingWrites.get(updatedConcept.id);
        if (existingWrite) {
          existingWrite.record = updatedConcept;
        } else {
          pendingWrites.set(updatedConcept.id, {
            record: updatedConcept,
            baseVersion: target.version ?? null,
            isNew: false,
          });
        }
        continue;
      }

      // Create new personal concept (MERGE/REPLACE miss, SKIP miss, or SEPARATE)
      const conceptId = uuidV4();
      const contents = [
        { languageCode: 'es', contentType: 'term', text: entry.sourceText, translationIndex: 0 },
        ...cleanTranslations.map((t, idx) => ({
          languageCode: 'fa',
          contentType: 'translation',
          text: t,
          note: idx === 0 ? (entry.note || null) : null,
          translationIndex: idx,
        })),
      ];
      const now = Date.now();
      const localConcept = {
        id: conceptId,
        scope: 'personal',
        entryType: resolvedEntryType,
        defaultDifficulty: difficulty || 'MEDIUM',
        grammarRole: entry.grammarRole || null,
        isNegative: Boolean(entry.isNegative),
        categoryId: entryCatIds[0] || null,
        categoryIds: entryCatIds,
        categoryName: entryCatNames[0] || null,
        categoryNames: entryCatNames,
        active: true,
        version: 1,
        contents,
        clientCreatedAt: now,
        clientUpdatedAt: now,
      };

      anyIndex.addConcept(localConcept);
      if (policy !== 'SEPARATE') {
        personalIndex.addConcept(localConcept);
      }
      pendingWrites.set(conceptId, {
        record: localConcept,
        baseVersion: null,
        isNew: true,
      });
    }

    let added = 0;
    let merged = 0;
    let done = 0;
    let persistError = null;
    const totalWrites = pendingWrites.size;
    try {
      for (const [conceptId, write] of pendingWrites.entries()) {
        done++;
        if (typeof onProgress === 'function') onProgress(done, totalWrites);
        await db.putUserRecord('personalConcepts', userId, conceptId, write.record);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'personal_concept',
          entityId: conceptId,
          operation: 'upsert',
          baseVersion: write.baseVersion,
          payload: write.record,
        });
        if (write.isNew) added++;
        else merged++;
      }
    } catch (e) {
      persistError = e instanceof ApiError ? e.message : (e?.message || 'خطا در ذخیره‌سازی محلی کلمات');
    }

    if (persistError) {
      await hydrateFromLocalDb().catch(() => {});
      const savedTotal = added + merged;
      showToast(
        savedTotal > 0
          ? `${formatFaNumber(savedTotal)} واژه ذخیره شد، اما خطا رخ داد: ${persistError}`
          : persistError,
        'error',
      );
      render();
      return {
        ok: false,
        added,
        updated: merged,
        skipped,
        categoryName: catName || (createdCategories.length > 0 ? `${formatFaNumber(createdCategories.length)} دسته جدید` : 'بدون دسته‌بندی'),
        difficulty: difficulty || 'MEDIUM',
        createdCategories,
      };
    }

    await hydrateFromLocalDb();
    if (!stayOpenForSummary) {
      closeModal();
      if (added === 0 && merged === 0) {
        showToast('همه کلمات ورودی از قبل در کتابخانه موجود بودند و تغییری اعمال نشد.', 'info');
      } else {
        const parts = [];
        if (added > 0) parts.push(`${formatFaNumber(added)} واژه جدید افزوده شد`);
        if (merged > 0) parts.push(`${formatFaNumber(merged)} واژه موجود به‌روزرسانی شد`);
        if (skipped > 0) parts.push(`${formatFaNumber(skipped)} مورد تکراری رد شد`);
        if (createdCategories.length > 0) parts.push(`${formatFaNumber(createdCategories.length)} دسته جدید ساخته شد`);
        showToast(`${parts.join('، ')}.`, 'success');
      }
    }

    render();
    if (added > 0 || merged > 0 || createdCategories.length > 0) {
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    }

    return {
      ok: true,
      added,
      updated: merged,
      skipped,
      categoryName: catName || (createdCategories.length > 0 ? `${formatFaNumber(createdCategories.length)} دسته جدید` : 'بدون دسته‌بندی'),
      difficulty: difficulty || 'MEDIUM',
      createdCategories,
    };
  },
  };
}
