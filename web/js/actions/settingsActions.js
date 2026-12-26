/**
 * User settings and connected-device management actions.
 * Extracted from web/js/main.js for modular reuse.
 */

import { ApiError } from '../core/api.js';
import { uuidV4 } from '../domain/clock.js';

export function createSettingsActions({
  api,
  db,
  syncManager,
  state,
  actions,
  render,
  showToast,
  hydrateFromLocalDb,
}) {
  return {
  saveSettings: async (newSettings) => {
    if (!state.user?.id) return;
    const userId = state.user.id;
    try {
      const existingRows = await db.getUserRecords('settings', userId);
      const existingMap = new Map(existingRows.map((r) => [r.key, r]));
      const now = Date.now();
      const entries = [];

      for (const [key, value] of Object.entries(newSettings)) {
        const prev = existingMap.get(key);
        const baseVer = prev?.version ?? null;
        const rec = {
          key,
          value,
          version: Number(prev?.version || 1),
          clientUpdatedAt: now,
        };
        entries.push(rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'user_setting',
          entityId: key,
          operation: 'upsert',
          baseVersion: baseVer,
          payload: rec,
        });
      }

      await db.putUserRecordsBatch('settings', userId, entries, (x) => x.key);
      await hydrateFromLocalDb();
      showToast('تنظیمات ذخیره شد.', 'success');
      render();

      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ذخیره تنظیمات', 'error');
    }
  },

  updateSettingPatch: async (patch, options = {}) => {
    if (!state.user?.id || !patch || typeof patch !== 'object') return;
    const userId = state.user.id;
    const normalizedPatch = { ...patch };
    // Keep Android <-> Web alias keys synchronized automatically
    if (normalizedPatch.defaultDirection !== undefined) {
      normalizedPatch.appLanguageDirection = normalizedPatch.defaultDirection;
    }
    if (normalizedPatch.defaultMode !== undefined) {
      normalizedPatch.defaultReviewMode = normalizedPatch.defaultMode;
    }
    if (normalizedPatch.desiredRetention !== undefined) {
      normalizedPatch.fsrsDesiredRetention = normalizedPatch.desiredRetention;
    }
    if (normalizedPatch.themeMode !== undefined) {
      normalizedPatch.isDark = normalizedPatch.themeMode === 'DARK';
    }
    try {
      const existingRows = await db.getUserRecords('settings', userId);
      const existingMap = new Map(existingRows.map((r) => [r.key, r]));
      const ts = Date.now();
      const entries = [];
      for (const [key, value] of Object.entries(normalizedPatch)) {
        const prev = existingMap.get(key);
        const baseVer = prev?.version ?? null;
        const rec = {
          key,
          value,
          version: Number(prev?.version || 1),
          clientUpdatedAt: ts,
        };
        entries.push(rec);
        await db.enqueueSyncOp(userId, {
          operationId: uuidV4(),
          entityType: 'user_setting',
          entityId: key,
          operation: 'upsert',
          baseVersion: baseVer,
          payload: rec,
        });
      }
      await db.putUserRecordsBatch('settings', userId, entries, (x) => x.key);
      await hydrateFromLocalDb();
      if (!options.silent) {
        showToast('تنظیمات اعمال شد.', 'success');
      }
      render();
      syncManager.pushPendingOperations(userId)
        .then(() => hydrateFromLocalDb())
        .then(() => render())
        .catch(() => {});
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در ذخیره تنظیمات', 'error');
    }
  },

  loadDevices: async () => {
    try {
      const res = await api.devices();
      state.devices = res?.items || [];
      render();
    } catch {}
  },

  revokeDevice: async (deviceId) => {
    if (!window.confirm('دسترسی این دستگاه لغو شود؟')) return;
    try {
      await api.revokeDevice(deviceId);
      showToast('دسترسی دستگاه لغو شد.', 'success');
      await actions.loadDevices();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'خطا در لغو دستگاه', 'error');
    }
  },
  };
}
