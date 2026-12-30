/**
 * Client-side subscription entitlement evaluation, quota-day calculation,
 * offline lease validation, and stage/practice eligibility helpers.
 * Mirrors src/Services/SubscriptionEvaluator.php and docs/SUBSCRIPTION_FEATURE_ROADMAP.md.
 */

import { pilotStage } from './priorityPilot.js';

export const DEFAULT_POLICY = Object.freeze({
  policyVersion: 1,
  enforcementEnabled: true,
  dailyFreeCap: 20,
  previousDailyFreeCap: null,
  dailyCapEffectiveFromDay: null,
  effectiveDailyFreeCap: 20,
  maxFreeStage: 3,
  trialDays: 7,
  expiringSoonHours: 72,
  offlineLeaseDays: 7,
});

export const PLAN_META = Object.freeze({
  trial: { code: 'trial', label: 'اشتراک آزمایشی', defaultDays: 7 },
  '1m': { code: '1m', label: 'اشتراک یک‌ماهه', defaultDays: 30 },
  '3m': { code: '3m', label: 'اشتراک سه‌ماهه', defaultDays: 90 },
  '6m': { code: '6m', label: 'اشتراک شش‌ماهه', defaultDays: 180 },
  '12m': { code: '12m', label: 'اشتراک یک‌ساله', defaultDays: 365 },
  free: { code: 'free', label: 'اشتراک رایگان', defaultDays: 0 },
  unlimited: { code: 'unlimited', label: 'نامحدود (ویژه)', defaultDays: null },
});

export const STATUS_META = Object.freeze({
  ACTIVE: { label: 'فعال', tone: 'tone-green', badge: 'badge-success' },
  EXPIRING_SOON: { label: 'نزدیک انقضا', tone: 'tone-amber', badge: 'badge-warning' },
  EXPIRED: { label: 'منقضی‌شده', tone: 'tone-red', badge: 'badge-danger' },
  PAUSED: { label: 'معلق', tone: 'tone-orange', badge: 'badge-warning' },
  FREE: { label: 'پایه (رایگان)', tone: 'tone-blue', badge: '' },
  UNLIMITED: { label: 'نامحدود', tone: 'tone-purple', badge: 'badge-primary' },
  INVALID: { label: 'نیازمند بررسی', tone: 'tone-red', badge: 'badge-danger' },
});

const MS_PER_DAY = 86400 * 1000;
const DAY_FORMATTERS = new Map();

export function parseUtcIsoMs(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.includes('T')
    ? trimmed
    : `${trimmed.replace(' ', 'T')}Z`;
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeTimeZone(tz) {
  if (!tz || typeof tz !== 'string') return 'UTC';
  const clean = tz.trim();
  if (!clean) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: clean }).format(0);
    return clean;
  } catch {
    return 'UTC';
  }
}

function getDayFormatter(timeZone) {
  const safeTz = normalizeTimeZone(timeZone);
  if (!DAY_FORMATTERS.has(safeTz)) {
    DAY_FORMATTERS.set(
      safeTz,
      new Intl.DateTimeFormat('en-CA', {
        timeZone: safeTz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
    );
  }
  return DAY_FORMATTERS.get(safeTz);
}

/**
 * Formats an epoch millisecond timestamp as YYYY-MM-DD in the fixed IANA timezone.
 */
export function formatQuotaDay(epochMs = Date.now(), timeZone = 'UTC') {
  const safeMs = Number.isFinite(Number(epochMs)) ? Number(epochMs) : Date.now();
  const parts = getDayFormatter(timeZone).formatToParts(new Date(safeMs));
  const y = parts.find((p) => p.type === 'year')?.value || '1970';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

/**
 * Resolves effective timezone while delaying mid-day timezone changes until the next local calendar day.
 */
export function resolveEffectiveQuotaTimeZone(targetTimeZone, savedTzState = null, nowMs = Date.now()) {
  const targetTz = normalizeTimeZone(targetTimeZone || 'UTC');
  if (!savedTzState || !savedTzState.activeTimeZone) {
    return {
      effectiveTimeZone: targetTz,
      nextTzState: {
        activeTimeZone: targetTz,
        pendingTimeZone: null,
        holdUntilDayInActive: null,
      },
    };
  }

  const activeTz = normalizeTimeZone(savedTzState.activeTimeZone);
  const currentDayInActive = formatQuotaDay(nowMs, activeTz);

  if (savedTzState.pendingTimeZone && savedTzState.holdUntilDayInActive) {
    if (currentDayInActive === savedTzState.holdUntilDayInActive && targetTz === normalizeTimeZone(savedTzState.pendingTimeZone)) {
      return {
        effectiveTimeZone: activeTz,
        nextTzState: savedTzState,
      };
    }
    if (currentDayInActive !== savedTzState.holdUntilDayInActive) {
      return {
        effectiveTimeZone: targetTz,
        nextTzState: {
          activeTimeZone: targetTz,
          pendingTimeZone: null,
          holdUntilDayInActive: null,
        },
      };
    }
  }

  if (targetTz !== activeTz) {
    const nextState = {
      activeTimeZone: activeTz,
      pendingTimeZone: targetTz,
      holdUntilDayInActive: currentDayInActive,
    };
    return {
      effectiveTimeZone: activeTz,
      nextTzState: nextState,
    };
  }

  return {
    effectiveTimeZone: activeTz,
    nextTzState: {
      activeTimeZone: activeTz,
      pendingTimeZone: null,
      holdUntilDayInActive: null,
    },
  };
}

export function normalizePolicy(rawPolicy = null, fallbackEnforcement = true) {
  const src = rawPolicy && typeof rawPolicy === 'object' ? rawPolicy : {};
  const maxStage = Number(src.maxFreeStage ?? DEFAULT_POLICY.maxFreeStage);
  return {
    policyVersion: Math.max(1, Number(src.policyVersion ?? DEFAULT_POLICY.policyVersion)),
    enforcementEnabled: src.enforcementEnabled !== undefined
      ? Boolean(src.enforcementEnabled)
      : Boolean(fallbackEnforcement),
    dailyFreeCap: Math.max(1, Number(src.dailyFreeCap ?? DEFAULT_POLICY.dailyFreeCap)),
    previousDailyFreeCap: src.previousDailyFreeCap != null ? Math.max(1, Number(src.previousDailyFreeCap)) : null,
    dailyCapEffectiveFromDay: src.dailyCapEffectiveFromDay || null,
    effectiveDailyFreeCap: src.effectiveDailyFreeCap != null ? Math.max(1, Number(src.effectiveDailyFreeCap)) : null,
    maxFreeStage: Number.isFinite(maxStage) ? Math.max(1, Math.min(20, Math.trunc(maxStage))) : DEFAULT_POLICY.maxFreeStage,
    trialDays: Math.max(1, Number(src.trialDays ?? DEFAULT_POLICY.trialDays)),
    expiringSoonHours: Math.max(1, Number(src.expiringSoonHours ?? DEFAULT_POLICY.expiringSoonHours)),
    offlineLeaseDays: Math.max(1, Number(src.offlineLeaseDays ?? DEFAULT_POLICY.offlineLeaseDays)),
  };
}

export function resolveEffectiveDailyCap(policy, quotaDay) {
  const norm = normalizePolicy(policy);
  if (
    norm.previousDailyFreeCap != null &&
    norm.dailyCapEffectiveFromDay &&
    quotaDay &&
    String(quotaDay) < String(norm.dailyCapEffectiveFromDay)
  ) {
    return norm.previousDailyFreeCap;
  }
  return norm.dailyFreeCap;
}

export function getPlanLabel(plan, policy = DEFAULT_POLICY) {
  const key = String(plan || 'free').toLowerCase();
  const meta = PLAN_META[key] || { label: key, defaultDays: null };
  if (key === 'trial') {
    return { title: meta.label, days: Math.max(1, Number(policy?.trialDays ?? meta.defaultDays ?? 7)) };
  }
  return { title: meta.label, days: meta.defaultDays };
}

/**
 * Evaluates subscription entitlement consistently for online and offline Web usage.
 */
export function evaluateWebEntitlement(user, options = {}) {
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const isOnline = options.isOnline !== undefined
    ? Boolean(options.isOnline)
    : (typeof navigator !== 'undefined' ? navigator.onLine !== false : true);
  const lastVerifiedServerMs = parseUtcIsoMs(options.lastVerifiedServerMs ?? user?.subscription?.serverNow ?? null);
  const lastVerifiedClientMs = Number.isFinite(Number(options.lastVerifiedClientMs))
    ? Number(options.lastVerifiedClientMs)
    : null;

  // Detect backward clock rollback relative to last verified client timestamp
  const clockUntrusted = Boolean(
    lastVerifiedClientMs != null && nowMs < lastVerifiedClientMs - 60_000
  );
  const evalNowMs = (lastVerifiedServerMs != null && lastVerifiedClientMs != null && !clockUntrusted)
    ? lastVerifiedServerMs + Math.max(0, nowMs - lastVerifiedClientMs)
    : nowMs;

  if (!user) {
    const policy = normalizePolicy(options.policyOverride, true);
    const quotaDay = formatQuotaDay(evalNowMs, 'UTC');
    return {
      authenticated: false,
      plan: 'free',
      planLabel: PLAN_META.free.label,
      planDays: 0,
      status: 'FREE',
      statusLabel: STATUS_META.FREE.label,
      isFullAccess: false,
      isUnlimited: false,
      enforcementEnabled: policy.enforcementEnabled,
      needsOnlineVerification: false,
      clockUntrusted,
      timeZone: 'UTC',
      quotaDay,
      remainingSeconds: 0,
      daysRemaining: 0,
      startedAt: null,
      expiresAt: null,
      pausedAt: null,
      pausedRemainingSeconds: null,
      offlineValidUntil: null,
      policy: {
        ...policy,
        effectiveDailyFreeCap: resolveEffectiveDailyCap(policy, quotaDay),
      },
      entitlements: {
        maxDailyReviews: resolveEffectiveDailyCap(policy, quotaDay),
        maxNewPublicStage: policy.maxFreeStage,
        canActivateFsrs: false,
        canContinueFsrs: true,
        canSync: false,
        canBatchImport: false,
      },
    };
  }

  // Legacy compatibility: server predating migration 006 returns user without `subscription`
  if (!user.subscription || typeof user.subscription !== 'object') {
    const policy = normalizePolicy(options.policyOverride, false);
    policy.enforcementEnabled = false;
    const tz = normalizeTimeZone(user.timeZone || 'UTC');
    const quotaDay = formatQuotaDay(evalNowMs, tz);
    return {
      authenticated: true,
      legacyUnmigrated: true,
      plan: 'unlimited',
      planLabel: PLAN_META.unlimited.label,
      planDays: null,
      status: 'UNLIMITED',
      statusLabel: STATUS_META.UNLIMITED.label,
      isFullAccess: true,
      isUnlimited: true,
      enforcementEnabled: false,
      needsOnlineVerification: false,
      clockUntrusted: false,
      timeZone: tz,
      quotaDay,
      remainingSeconds: null,
      daysRemaining: null,
      startedAt: null,
      expiresAt: null,
      pausedAt: null,
      pausedRemainingSeconds: null,
      offlineValidUntil: null,
      policy: {
        ...policy,
        effectiveDailyFreeCap: policy.dailyFreeCap,
      },
      entitlements: {
        maxDailyReviews: null,
        maxNewPublicStage: 20,
        canActivateFsrs: true,
        canContinueFsrs: true,
        canSync: true,
        canBatchImport: true,
      },
    };
  }

  const sub = user.subscription;
  const rawPolicy = options.policyOverride || sub.policy || null;
  const fallbackEnforcement = sub.enforcementEnabled !== undefined ? Boolean(sub.enforcementEnabled) : true;
  const policy = normalizePolicy(rawPolicy, fallbackEnforcement);

  const tzResolution = resolveEffectiveQuotaTimeZone(
    sub.timeZone || user.timeZone || 'UTC',
    options.savedTzState || null,
    evalNowMs
  );
  const effectiveTz = tzResolution.effectiveTimeZone;
  const quotaDay = formatQuotaDay(evalNowMs, effectiveTz);
  const effectiveDailyCap = resolveEffectiveDailyCap(policy, quotaDay);
  const policyWithEffective = {
    ...policy,
    effectiveDailyFreeCap: effectiveDailyCap,
  };

  const plan = String(sub.plan || 'free').toLowerCase();
  const { title: planLabel, days: planDays } = getPlanLabel(plan, policyWithEffective);
  const offlineLeaseMs = policyWithEffective.offlineLeaseDays * MS_PER_DAY;
  const subOfflineValidMs = parseUtcIsoMs(sub.offlineValidUntil);

  const makeResult = ({
    status,
    isFullAccess,
    isUnlimited = false,
    needsOnlineVerification = false,
    remainingSeconds = 0,
    daysRemaining = 0,
    offlineValidUntil = sub.offlineValidUntil || null,
    planOverride = null,
    clockUntrustedOverride = clockUntrusted,
  }) => {
    const effectiveFull = policyWithEffective.enforcementEnabled === false ? true : Boolean(isFullAccess);
    const meta = STATUS_META[status] || STATUS_META.FREE;
    const effectivePlan = planOverride || plan;
    const effectivePlanMeta = planOverride
      ? getPlanLabel(effectivePlan, policyWithEffective)
      : { title: planLabel, days: planDays };
    return {
      authenticated: true,
      legacyUnmigrated: false,
      plan: effectivePlan,
      planLabel: effectivePlanMeta.title,
      planDays: effectivePlanMeta.days,
      status,
      statusLabel: meta.label,
      isFullAccess: effectiveFull,
      isUnlimited,
      enforcementEnabled: policyWithEffective.enforcementEnabled,
      needsOnlineVerification,
      clockUntrusted: clockUntrustedOverride,
      timeZone: effectiveTz,
      serverTimeZone: sub.timeZone || null,
      nextTzState: tzResolution.nextTzState,
      quotaDay,
      remainingSeconds,
      daysRemaining,
      startedAt: sub.startedAt || null,
      expiresAt: sub.expiresAt || null,
      pausedAt: sub.pausedAt || null,
      pausedRemainingSeconds: sub.pausedRemainingSeconds ?? null,
      offlineValidUntil,
      policy: policyWithEffective,
      entitlements: effectiveFull
        ? {
            maxDailyReviews: null,
            maxNewPublicStage: 20,
            canActivateFsrs: true,
            canContinueFsrs: true,
            canSync: true,
            canBatchImport: true,
          }
        : {
            maxDailyReviews: effectiveDailyCap,
            maxNewPublicStage: policyWithEffective.maxFreeStage,
            canActivateFsrs: false,
            canContinueFsrs: true,
            canSync: true,
            canBatchImport: false,
          },
    };
  };

  if (policyWithEffective.enforcementEnabled === false) {
    const serverStatus = String(sub.status || 'UNLIMITED').toUpperCase();
    const isUnlim = serverStatus === 'UNLIMITED' || plan === 'unlimited';
    return makeResult({
      status: serverStatus,
      isFullAccess: true,
      isUnlimited: isUnlim,
      remainingSeconds: null,
      daysRemaining: sub.daysRemaining ?? null,
    });
  }

  const isActiveAdmin = user.role === 'admin' && user.status === 'active';
  if (isActiveAdmin) {
    return makeResult({
      status: 'UNLIMITED',
      isFullAccess: true,
      isUnlimited: true,
      needsOnlineVerification: false,
      clockUntrustedOverride: false,
      remainingSeconds: null,
      daysRemaining: null,
      offlineValidUntil: null,
      planOverride: 'unlimited',
    });
  }

  if (plan === 'unlimited') {
    const leaseDeadlineMs = subOfflineValidMs ?? (
      lastVerifiedServerMs != null ? lastVerifiedServerMs + offlineLeaseMs : null
    );
    const offlineBlocked = !isOnline && (
      clockUntrusted || (leaseDeadlineMs != null && evalNowMs > leaseDeadlineMs)
    );
    return makeResult({
      status: 'UNLIMITED',
      isFullAccess: !offlineBlocked,
      isUnlimited: true,
      needsOnlineVerification: offlineBlocked,
      remainingSeconds: null,
      daysRemaining: null,
    });
  }

  if (String(sub.status || '').toUpperCase() === 'PAUSED' || sub.pausedAt) {
    const pausedSec = Math.max(0, Number(sub.pausedRemainingSeconds ?? 0));
    return makeResult({
      status: 'PAUSED',
      isFullAccess: false,
      remainingSeconds: pausedSec,
      daysRemaining: pausedSec > 0 ? Math.ceil(pausedSec / 86400) : 0,
    });
  }

  if (plan === 'free') {
    return makeResult({
      status: 'FREE',
      isFullAccess: false,
      remainingSeconds: 0,
      daysRemaining: 0,
    });
  }

  const expiresAtMs = parseUtcIsoMs(sub.expiresAt);
  if (expiresAtMs == null) {
    return makeResult({
      status: 'INVALID',
      isFullAccess: false,
      remainingSeconds: 0,
      daysRemaining: 0,
    });
  }

  const remMs = expiresAtMs - evalNowMs;
  if (remMs <= 0) {
    return makeResult({
      status: 'EXPIRED',
      isFullAccess: false,
      remainingSeconds: 0,
      daysRemaining: 0,
    });
  }

  const remSeconds = Math.floor(remMs / 1000);
  const daysRemaining = Math.ceil(remSeconds / 86400);
  const soonThresholdSeconds = policyWithEffective.expiringSoonHours * 3600;
  const resolvedStatus = remSeconds <= soonThresholdSeconds ? 'EXPIRING_SOON' : 'ACTIVE';

  const anchorLeaseMs = lastVerifiedServerMs != null
    ? Math.min(expiresAtMs, lastVerifiedServerMs + offlineLeaseMs)
    : expiresAtMs;
  const leaseDeadlineMs = subOfflineValidMs != null
    ? Math.min(expiresAtMs, subOfflineValidMs)
    : anchorLeaseMs;

  if (!isOnline && (clockUntrusted || evalNowMs > leaseDeadlineMs)) {
    return makeResult({
      status: resolvedStatus,
      isFullAccess: false,
      needsOnlineVerification: true,
      remainingSeconds: remSeconds,
      daysRemaining,
    });
  }

  return makeResult({
    status: resolvedStatus,
    isFullAccess: true,
    needsOnlineVerification: false,
    remainingSeconds: remSeconds,
    daysRemaining,
  });
}

/**
 * Builds the set of concept IDs that are already practiced in either NORMAL or REVERSE direction.
 * Only actual answers (reviewHistory or learningState progress) count — starred focus or default difficulty do NOT.
 */
export function buildPracticedConceptSet(learningMap, historyRows = []) {
  const practiced = new Set();

  if (Array.isArray(historyRows)) {
    for (const row of historyRows) {
      if (row && row.conceptId) {
        practiced.add(row.conceptId);
      }
    }
  }

  if (learningMap && typeof learningMap.values === 'function') {
    for (const ls of learningMap.values()) {
      if (!ls || !ls.conceptId) continue;
      const hasProgress = Boolean(
        ls.lastReviewedDay ||
        (ls.stage && ls.stage !== 'DAILY') ||
        (ls.sm2Repetitions || 0) > 0 ||
        (ls.fsrsReps || 0) > 0
      );
      if (hasProgress) {
        practiced.add(ls.conceptId);
      }
    }
  }

  return practiced;
}

/**
 * Pre-selection entitlement check for reviewing/introducing a concept.
 */
export function isConceptEntitled(
  concept,
  entitlement,
  practicedSet = null,
  resolveStageFn = pilotStage,
  categoryMap = null
) {
  if (!concept || concept.active === false) return false;
  if (!entitlement || entitlement.isFullAccess !== false) return true;
  if (concept.scope === 'personal') return true;
  if (practicedSet && practicedSet.has(concept.id)) return true;

  const maxStage = Math.max(1, Math.min(20, Number(entitlement.entitlements?.maxNewPublicStage ?? 3)));
  const stage = typeof resolveStageFn === 'function'
    ? (resolveStageFn === pilotStage
      ? resolveStageFn(concept, Infinity, { categoryMap })
      : resolveStageFn(concept.id, concept))
    : null;
  return stage != null && stage >= 1 && stage <= maxStage;
}

/**
 * Counts unique BASIC-tier review answers recorded for a given quotaDay (YYYY-MM-DD).
 * Legacy rows (missing quotaDay or entitlementTier) and FULL-tier answers are NEVER counted.
 */
export function countUsedBasicReviewsToday(historyRows = [], quotaDay = null) {
  if (!quotaDay || !Array.isArray(historyRows) || historyRows.length === 0) return 0;
  const seen = new Set();
  let count = 0;

  for (const row of historyRows) {
    if (!row) continue;
    if (row.entitlementTier !== 'BASIC') continue;
    if (row.quotaDay !== quotaDay) continue;
    const key = row.reviewAttemptId || row.id;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    count++;
  }

  return count;
}

/**
 * Computes remaining daily review quota (Infinity when unlimited / full access).
 */
export function getRemainingDailyQuota(entitlement, historyRows = []) {
  const maxDaily = entitlement?.entitlements?.maxDailyReviews;
  if (maxDaily == null) {
    return { limit: null, used: 0, remaining: Infinity };
  }
  const used = countUsedBasicReviewsToday(historyRows, entitlement.quotaDay);
  const remaining = Math.max(0, Number(maxDaily) - used);
  return { limit: Number(maxDaily), used, remaining };
}

/**
 * Classifies why no session cards are currently available.
 */
export function classifyReviewStopReason({
  entitlement,
  remainingQuota,
  entitledPoolLength,
  preEntitlementPoolLength,
  filtersActive = false,
  overallDueCount = 0,
}) {
  if (entitlement && entitlement.isFullAccess === false && Number.isFinite(remainingQuota) && remainingQuota <= 0) {
    return 'DAILY_QUOTA_REACHED';
  }
  if (entitledPoolLength === 0 && preEntitlementPoolLength > 0) {
    return 'STAGE_LOCKED_NO_NEW';
  }
  if (entitledPoolLength === 0 && filtersActive && overallDueCount > 0) {
    return 'FILTER_EXCLUDED_ALL';
  }
  return 'QUEUE_EMPTY';
}

export function formatFaUtcDate(isoStr, timeZone = null) {
  const ms = parseUtcIsoMs(isoStr);
  if (ms == null) return '—';
  try {
    const opts = {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    };
    if (timeZone) opts.timeZone = normalizeTimeZone(timeZone);
    return new Intl.DateTimeFormat('fa-IR', opts).format(new Date(ms));
  } catch {
    return String(isoStr);
  }
}

export function formatNumberFa(num) {
  return Number(num || 0).toLocaleString('fa-IR');
}
