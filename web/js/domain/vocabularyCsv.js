/**
 * Formula-safe CSV export helpers for Yadin vocabulary library.
 * Closes finding 8-F-97 (spreadsheet formula injection protection) while keeping
 * `web/js/main.js` slimmer and unit-testable.
 */

import { extractConceptTexts } from '../core/reviewEngine.js';
import { normalizeBackupOptions } from './backupMerge.js';

const CSV_FORMULA_PREFIX = /^[=+\-@\t\r]/;

export const VOCABULARY_CSV_HEADERS = [
  'Spanish',
  'Persian',
  'Note',
  'EntryType',
  'GrammarRole',
  'IsNegative',
  'Focused',
  'Category',
  'Scope',
  'Difficulty_Normal',
  'Stage_Normal',
  'NextReview_Normal',
  'LastReviewed_Normal',
  'Stage_Reverse',
];

/**
 * Escapes a single CSV cell and neutralizes formula injection prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).
 */
export function escapeCsvCell(value) {
  let s = String(value ?? '').replace(/\r?\n/g, ' ');
  if (CSV_FORMULA_PREFIX.test(s)) {
    s = `'${s}`;
  }
  if (s.includes(',') || s.includes('"') || s.includes(';')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Builds UTF-8 BOM CSV text for active concepts with learning/difficulty/focus state.
 * Respects selective `options` flags when provided while defaulting to full columns.
 */
export function buildVocabularyCsvContent({
  concepts = [],
  categories = [],
  learningMap = new Map(),
  difficultyMap = new Map(),
  focusMap = new Map(),
  options = null,
}) {
  const opts = normalizeBackupOptions(options);
  const catMap = new Map((categories || []).map((c) => [c.id, c.name]));

  const headers = [
    'Spanish',
    'Persian',
    'Note',
    'EntryType',
    'GrammarRole',
    'IsNegative',
  ];
  if (opts.includeFocusWords) headers.push('Focused');
  if (opts.includeCategories) headers.push('Category');
  headers.push('Scope');
  if (opts.includeDifficulty) headers.push('Difficulty_Normal');
  if (opts.includeReviewStats) {
    headers.push('Stage_Normal', 'NextReview_Normal', 'LastReviewed_Normal', 'Stage_Reverse');
  }

  const rows = [headers];

  for (const c of (concepts || [])) {
    if (!c || c.active === false) continue;
    const { primaryEs, combinedFa, faRows } = extractConceptTexts(c);
    const note = faRows.find((r) => r.note)?.note || '';
    const catName = catMap.get(c.categoryId) || '';
    const lsN = learningMap.get(`${c.id}:NORMAL`);
    const lsR = learningMap.get(`${c.id}:REVERSE`);
    const dsN = difficultyMap.get(`${c.id}:NORMAL`);
    const row = [
      primaryEs,
      combinedFa,
      note,
      c.entryType || 'WORD',
      c.grammarRole || '',
      c.isNegative ? '1' : '0',
    ];
    if (opts.includeFocusWords) row.push(focusMap.has(c.id) ? '1' : '0');
    if (opts.includeCategories) row.push(catName);
    row.push(c.scope || 'global');
    if (opts.includeDifficulty) row.push(dsN?.currentDifficulty || c.defaultDifficulty || 'EASY');
    if (opts.includeReviewStats) {
      row.push(
        lsN?.stage || 'DAILY',
        lsN?.nextReviewDay || '',
        lsN?.lastReviewedDay || '',
        lsR?.stage || 'DAILY',
      );
    }
    rows.push(row);
  }

  return '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
}
