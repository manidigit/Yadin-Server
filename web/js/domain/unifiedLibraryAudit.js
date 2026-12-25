/**
 * Single canonical cross-platform Library Audit entry point for Web.
 * Dispatches strictly by study direction / languageCode:
 * - `NORMAL`  -> `'es'` profile (`vocabularyAudit.js`)
 * - `REVERSE` -> `'fa'` profile (`persianHygiene.js`)
 *
 * Prevents ES rules from ever running on `fa` concepts (and vice versa),
 * matching Android `VocabularyAuditService.kt` identically.
 */

import {
  buildAuditExecutionPlan,
  scanVocabularyForAudit,
} from './vocabularyAudit.js';
import {
  buildGlobalEsDraftPayloadsFromPersianPlan,
  buildPersianAuditExecutionPlan,
  EDITORIAL_NOISE_SUBSTRINGS,
  formatDuplicateGroupLabel,
  normalizePersianDisplay,
  scanPersianCatalogForAudit,
} from './persianHygiene.js';

export {
  buildGlobalEsDraftPayloadsFromPersianPlan,
  buildPersianAuditExecutionPlan,
  EDITORIAL_NOISE_SUBSTRINGS,
  formatDuplicateGroupLabel,
  normalizePersianDisplay,
};

export function resolveAuditLanguageCode(direction = 'NORMAL') {
  return String(direction || 'NORMAL').toUpperCase() === 'REVERSE' ? 'fa' : 'es';
}

export function scanLibraryUnified({
  direction = 'NORMAL',
  scope = 'GLOBAL_QUEUE',
  esConcepts = [],
  bilingualCatalog = null,
  learningMap = null,
  dismissedIds = null,
  globalConceptsForOverlap = [],
} = {}) {
  const languageCode = resolveAuditLanguageCode(direction);

  if (languageCode === 'fa') {
    const allFa = bilingualCatalog?.faById
      ? Array.from(bilingualCatalog.faById.values())
      : [];
    const targetFa = scope === 'PERSONAL'
      ? allFa.filter((fa) => fa && fa.scope === 'personal' && fa.active !== false)
      : allFa.filter((fa) => fa && fa.scope !== 'personal' && fa.active !== false);
    const globalFaForOverlap = scope === 'PERSONAL'
      ? allFa.filter((fa) => fa && fa.scope !== 'personal' && fa.active !== false)
      : [];

    return scanPersianCatalogForAudit(targetFa, {
      bilingualCatalog,
      learningMap,
      dismissedIds,
      scope,
      globalFaForOverlap,
    });
  }

  const pureEsConcepts = (esConcepts || []).filter(
    (c) => c && c.active !== false && String(c.languageCode || 'es').toLowerCase() !== 'fa'
  );
  const pureGlobalOverlap = (globalConceptsForOverlap || []).filter(
    (c) => c && c.active !== false && String(c.languageCode || 'es').toLowerCase() !== 'fa'
  );

  const esReport = scanVocabularyForAudit(pureEsConcepts, {
    learningMap,
    dismissedIds,
    globalConceptsForOverlap: pureGlobalOverlap,
  });

  return {
    languageCode: 'es',
    scope,
    ...esReport,
  };
}

export function buildUnifiedAuditExecutionPlan(report, reviewItems = []) {
  if (report?.languageCode === 'fa') {
    return buildPersianAuditExecutionPlan(report, reviewItems);
  }
  const esPlan = buildAuditExecutionPlan(report, reviewItems);
  return {
    languageCode: 'es',
    scope: report?.scope || 'PERSONAL',
    ...esPlan,
  };
}
