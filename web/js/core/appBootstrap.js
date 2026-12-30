/**
 * Application bootstrap, server cutover status loading, and global connectivity listeners.
 * Extracted from web/js/main.js for modular structure.
 */

import { ApiError } from './api.js';
import { uuidV4 } from '../domain/clock.js';
import { resolveEffectiveV5CutoverMode } from './reviewEngine.js';
import { applyTheme, syncResponsiveNavAria } from '../ui/appShellChrome.js';

export function createAppBootstrapper({
  api,
  db,
  state,
  actions,
  render,
  hydrateFromLocalDb,
  computeEntitlementFromState,
  syncInitialBrowserTimeZoneIfMissing,
  reconcileAchievementsFromLocalDb,
  refreshStatsForCutoverChange,
  resetSessionState,
  renderFatalErrorFallback,
  setLoadingLocalSession,
  setLastMeRefreshMs,
  getLastMeRefreshMs,
}) {
  async function loadAuthConfig() {
    try {
      const cfg = await api.authConfig();
      if (cfg && typeof cfg === 'object') {
        state.authConfig = {
          googleEnabled: Boolean(cfg.googleEnabled && cfg.googleClientId),
          googleClientId: cfg.googleClientId || null,
        };
        if (!api.isAuthenticated() || !state.user) {
          render();
        }
      }
    } catch {
      // Non-critical auth capability check
    }
  }

  async function loadServerCutoverStatus() {
    try {
      const res = await api.ready();
      if (res?.v5Cutover && typeof res.v5Cutover === 'object') {
        const previousMode = resolveEffectiveV5CutoverMode(state.settings, state.serverCutover);
        state.serverCutover = res.v5Cutover;
        refreshStatsForCutoverChange(previousMode);
        if (resolveEffectiveV5CutoverMode(state.settings, state.serverCutover) !== previousMode && state.user?.id) {
          render();
        }
      }
    } catch {
      // Non-critical server cutover readiness check
    }
  }

  async function boot() {
    try {
      applyTheme('SYSTEM');
      actions.loadAndroidAppVersion();
      void loadServerCutoverStatus();
      if (api.isAuthenticated()) {
        try {
          const cachedId = state.user?.id;
          const [meRes, , sessions] = await Promise.all([
            api.me(), hydrateFromLocalDb(),
            cachedId ? db.getUserRecords('reviewSessions', cachedId) : [],
          ]);
          setLastMeRefreshMs(Date.now());
          if (meRes?.user) {
            state.user = meRes.user;
            state.currentDeviceId = meRes.device?.id || state.currentDeviceId;
          }
          if (!cachedId || cachedId !== state.user?.id) await hydrateFromLocalDb();
          computeEntitlementFromState();
          const owner = state.user?.id;
          const cachedSessions = owner === cachedId ? sessions : owner ? await db.getUserRecords('reviewSessions', owner) : [];
          setLoadingLocalSession(false);
          render();
          syncInitialBrowserTimeZoneIfMissing();
          if (owner) {
            await reconcileAchievementsFromLocalDb({ pushIfChanged: false, sessions: cachedSessions });
            if (owner !== state.user?.id) return;
            for (const sess of cachedSessions) {
              if (sess && sess.status === 'ACTIVE') {
                const abandoned = {
                  ...sess,
                  status: 'ABANDONED',
                  endedAt: sess.endedAt || Date.now(),
                  version: sess.version ?? 0,
                };
                await db.putUserRecord('reviewSessions', owner, sess.id, abandoned);
                await db.deleteReviewSessionItemsForSession(owner, sess.id);
                await db.enqueueSyncOp(owner, {
                  operationId: uuidV4(),
                  entityType: 'review_session',
                  entityId: sess.id,
                  operation: 'upsert',
                  baseVersion: sess.version ?? 0,
                  payload: abandoned,
                });
              }
            }
          }
          if (owner !== state.user?.id) return;
          void actions.syncNow({ startup: true });
          if (state.user?.role === 'admin') actions.loadAdminDrafts(false);
          return;
        } catch (e) {
          if (e instanceof ApiError && e.status === 401) {
            api.clearSession();
            resetSessionState();
          } else {
            // Offline start with cached data if network unavailable
            try {
              await hydrateFromLocalDb();
            } catch {
              // Keep clean fallback state if local DB hydration fails
            }
          }
        }
      }
      setLoadingLocalSession(false);
      if (api.isAuthenticated() && state.user?.id) {
        state.initialLoadFailed = !state.globalRevision && !state.allConcepts.length;
        render();
        return;
      }
      const [setupRes, authCfgRes] = await Promise.allSettled([
        api.adminSetupStatus(),
        api.authConfig(),
      ]);
      if (setupRes.status === 'fulfilled') {
        state.setupStatus = setupRes.value;
        if (state.setupStatus?.setupRequired && !state.setupStatus?.adminExists && state.setupStatus?.bootstrapEnabled) {
          state.setupMode = true;
        }
      } else {
        state.setupStatus = null;
      }
      if (authCfgRes.status === 'fulfilled' && authCfgRes.value && typeof authCfgRes.value === 'object') {
        state.authConfig = {
          googleEnabled: Boolean(authCfgRes.value.googleEnabled && authCfgRes.value.googleClientId),
          googleClientId: authCfgRes.value.googleClientId || null,
        };
      }
      render();
    } catch (err) {
      renderFatalErrorFallback(err, false);
    }
  }

  function bindGlobalListeners() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        if (api.isAuthenticated() && state.user?.id) {
          actions.refreshSubscriptionStatus({ silent: true });
        }
      });
      if (typeof window.matchMedia === 'function') {
        const mobileMq = window.matchMedia('(max-width: 860px)');
        const onMqChange = (ev) => syncResponsiveNavAria(Boolean(ev.matches));
        if (typeof mobileMq.addEventListener === 'function') {
          mobileMq.addEventListener('change', onMqChange);
        } else if (typeof mobileMq.addListener === 'function') {
          mobileMq.addListener(onMqChange);
        }
      }
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && api.isAuthenticated() && state.user?.id) {
          if (Date.now() - getLastMeRefreshMs() > 5_000) {
            actions.refreshSubscriptionStatus({ silent: true });
          }
        }
      });
    }
  }

  return {
    loadAuthConfig,
    loadServerCutoverStatus,
    boot,
    bindGlobalListeners,
  };
}
