/**
 * Pure helper utilities extracted from main.js (language-agnostic).
 */

import { normalizeTimeZone } from '../domain/subscriptionEntitlement.js';

export function deduplicateHistoryRecords(rows) {
  const seen = new Set();
  const deduped = [];
  for (const r of rows || []) {
    if (!r) continue;
    const key = r.reviewAttemptId || r.id;
    if (key) {
      const kStr = String(key);
      if (seen.has(kStr)) continue;
      seen.add(kStr);
    }
    deduped.push(r);
  }
  return deduped;
}

export function getBrowserTimeZone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz ? normalizeTimeZone(tz) : null;
  } catch {
    return null;
  }
}

export function getQuotaTzMetaKey(userId) {
  return `quota_tz_state_${userId}`;
}

export function sameTzState(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    a.activeTimeZone === b.activeTimeZone &&
    a.pendingTimeZone === b.pendingTimeZone &&
    a.holdUntilDayInActive === b.holdUntilDayInActive
  );
}
