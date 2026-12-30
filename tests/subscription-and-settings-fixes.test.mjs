import assert from 'node:assert/strict';
import test from 'node:test';

import { evaluateWebEntitlement } from '../web/js/domain/subscriptionEntitlement.js';
import { DEFAULT_SETTINGS, mergeSettings } from '../web/js/core/reviewSettings.js';
import {
  SUBSCRIPTION_ACTION_LABELS,
  formatDurationSummary,
} from '../web/js/ui/adminSubscriptionModal.js';

const MIDNIGHT = Date.parse('2026-12-13T00:00:00Z');

test('active admin is exempt from offline lease and clock drift and reports unlimited plan', () => {
  const result = evaluateWebEntitlement(
    {
      role: 'admin',
      status: 'active',
      timeZone: 'UTC',
      subscription: {
        plan: 'free',
        status: 'UNLIMITED',
        offlineValidUntil: new Date(MIDNIGHT).toISOString(),
        policy: { enforcementEnabled: true, dailyFreeCap: 20, maxFreeStage: 3, offlineLeaseDays: 7 },
      },
    },
    {
      isOnline: false,
      nowMs: MIDNIGHT + 86400 * 1000,
      lastVerifiedServerMs: MIDNIGHT - 60000,
      lastVerifiedClientMs: MIDNIGHT + 10_000_000,
    },
  );

  assert.equal(result.plan, 'unlimited');
  assert.equal(result.status, 'UNLIMITED');
  assert.equal(result.isFullAccess, true);
  assert.equal(result.isUnlimited, true);
  assert.equal(result.needsOnlineVerification, false);
  assert.equal(result.clockUntrusted, false);
  assert.equal(result.offlineValidUntil, null);
});

test('regular unlimited user still requires online verification after offline lease expires', () => {
  const result = evaluateWebEntitlement(
    {
      role: 'member',
      status: 'active',
      timeZone: 'UTC',
      subscription: {
        plan: 'unlimited',
        status: 'UNLIMITED',
        offlineValidUntil: new Date(MIDNIGHT).toISOString(),
        policy: { enforcementEnabled: true, dailyFreeCap: 20, maxFreeStage: 3, offlineLeaseDays: 7 },
      },
    },
    {
      isOnline: false,
      nowMs: MIDNIGHT + 1000,
    },
  );

  assert.equal(result.plan, 'unlimited');
  assert.equal(result.isFullAccess, false);
  assert.equal(result.needsOnlineVerification, true);
});

test('defaultSessionLimit defaults to 20 and clamps valid bounds in mergeSettings', () => {
  assert.equal(DEFAULT_SETTINGS.defaultSessionLimit, 20);
  assert.equal(mergeSettings([]).defaultSessionLimit, 20);
  assert.equal(mergeSettings([{ key: 'defaultSessionLimit', value: '50' }]).defaultSessionLimit, 50);
  assert.equal(mergeSettings([{ key: 'defaultSessionLimit', value: '250' }]).defaultSessionLimit, 100);
  assert.equal(mergeSettings([{ key: 'defaultSessionLimit', value: '0' }]).defaultSessionLimit, 1);
  assert.equal(mergeSettings([{ key: 'defaultSessionLimit', value: 'abc' }]).defaultSessionLimit, 20);
});

test('adminSubscriptionModal includes set_timezone and renders unlimited summary cleanly', () => {
  assert.ok(SUBSCRIPTION_ACTION_LABELS.set_timezone);
  const summary = formatDurationSummary({ status: 'UNLIMITED', plan: 'free' });
  assert.match(summary, /نامحدود/);
  assert.doesNotMatch(summary, /رایگان/);
});
