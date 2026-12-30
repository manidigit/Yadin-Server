/**
 * Pure DOM-free helper functions for the Smart Library Audit & Merge Modal.
 */

import { formatFaNumber } from '../core/dom.js';
import {
  buildGlobalEsDraftPayloadsFromPersianPlan,
  EDITORIAL_NOISE_SUBSTRINGS,
} from '../domain/unifiedLibraryAudit.js';

export function buildAuditTargetConcepts({ state, selectedScope, isReverse }) {
  if (isReverse) {
    const allFa = Array.from(state.bilingualCatalog?.faById?.values() || []);
    return selectedScope === 'PERSONAL'
      ? allFa.filter((fa) => fa && fa.scope === 'personal' && fa.active !== false)
      : allFa.filter((fa) => fa && fa.scope !== 'personal' && fa.active !== false);
  }
  if (selectedScope === 'PERSONAL') {
    return state.allConcepts.filter(
      (c) => c.scope === 'personal' && c.active !== false && String(c.languageCode || 'es').toLowerCase() !== 'fa'
    );
  }
  const globalMap = new Map();
  for (const c of state.allConcepts) {
    if (c && c.scope !== 'personal' && c.active !== false && String(c.languageCode || 'es').toLowerCase() !== 'fa') {
      globalMap.set(c.id, c);
    }
  }
  for (const d of (state.adminDrafts || [])) {
    if (!d?.conceptId) continue;
    if (d.operation === 'delete') {
      globalMap.delete(d.conceptId);
    } else if (d.operation === 'upsert' && d.payload) {
      const base = globalMap.get(d.conceptId) || {};
      globalMap.set(d.conceptId, {
        ...base,
        ...d.payload,
        id: d.conceptId,
        scope: 'global',
        active: true,
      });
    }
  }
  return Array.from(globalMap.values());
}

export function getAuditDismissedSet(state) {
  const rawIds = String(state.settings?.audit_dismissed_concept_ids || '');
  const rawSigs = String(state.settings?.audit_dismissed_signatures || '');
  return new Set([
    ...rawIds.split(',').map((s) => s.trim()).filter(Boolean),
    ...rawSigs.split(',').map((s) => s.trim()).filter(Boolean),
  ]);
}

export function computeAuditActionCount({
  plan,
  isReverse,
  selectedScope,
  isAdmin,
  globalEsById,
  adminDraftsMap,
  globalCatSet,
}) {
  if (isReverse && selectedScope === 'GLOBAL_QUEUE' && isAdmin) {
    if (!Array.isArray(plan?.updates) || plan.updates.length === 0) return 0;
    const preview = buildGlobalEsDraftPayloadsFromPersianPlan(plan, [], {
      conceptById: globalEsById,
      existingDraftsMap: adminDraftsMap,
      globalCategoryIds: globalCatSet,
    });
    return preview.payloads.length;
  }
  if (isReverse) {
    return plan.updates.length;
  }
  return plan.updates.length + plan.deletes.length;
}

export function computeAuditApplyLabel({
  plan,
  actionCount,
  reviewItems,
  isApplying,
  isReverse,
  selectedScope,
}) {
  const dismissedCount = plan.dismissedIds.length;
  const pendingCount = reviewItems.filter((r) => r.userDecision === 'PENDING').length;
  if (isApplying) return 'در حال اعمال تغییرات...';
  if (actionCount > 0) {
    return selectedScope === 'GLOBAL_QUEUE'
      ? (isReverse
          ? `ارسال ${formatFaNumber(actionCount)} کلمه به صف انتظار انتشار`
          : `ارسال ${formatFaNumber(actionCount)} تغییر به صف انتظار انتشار`)
      : `اعمال ${formatFaNumber(actionCount)} اصلاح و ادغام روی کتابخانه شخصی`;
  }
  if (dismissedCount > 0) {
    return `ثبت ${formatFaNumber(dismissedCount)} مورد نادیده‌گرفته‌شده`;
  }
  if (pendingCount > 0) {
    return `تأیید خودکار و ثبت ${formatFaNumber(pendingCount)} مورد بازبینی`;
  }
  if (isReverse && selectedScope === 'GLOBAL_QUEUE' && Array.isArray(plan?.updates) && plan.updates.length > 0) {
    return 'تغییر واقعی برای ارسال به صف نیست';
  }
  return 'تغییری برای اعمال نیست';
}

export function autoResolveAuditReviewItems(reviewItems) {
  for (const item of reviewItems) {
    if (item.kind === 'SUSPICIOUS_DUPLICATE') {
      item.userDecision = 'APPROVE_MERGE';
    } else if (item.kind === 'HYGIENE_HOLD') {
      const orig = String(item.originalWord || '');
      const isNoise = Array.isArray(EDITORIAL_NOISE_SUBSTRINGS)
        && EDITORIAL_NOISE_SUBSTRINGS.some((s) => orig.includes(s));
      const headTrim = (item.suggestedWord || '').trim();
      if (isNoise || !headTrim) {
        item.userDecision = 'REMOVE_FA_TRANSLATION';
      } else {
        item.userDecision = 'KEEP_ORIGINAL_DISMISS';
      }
    } else {
      item.userDecision = 'KEEP_ORIGINAL_DISMISS';
    }
  }
}

export function dismissAllAuditReviewItems(reviewItems) {
  for (const item of reviewItems) {
    item.userDecision = 'KEEP_ORIGINAL_DISMISS';
  }
}
