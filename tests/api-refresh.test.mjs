import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError, YadinApiClient } from '../web/js/core/api.js';

function createStorageMock(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

function makeClientWithSession(sessionOverrides = {}, storageInitial = {}) {
  const localStorageMock = createStorageMock(storageInitial);
  const sessionStorageMock = createStorageMock();
  globalThis.localStorage = localStorageMock;
  globalThis.sessionStorage = sessionStorageMock;

  const baseSession = {
    accessToken: 'acc_old_token_12345678901234567890',
    refreshToken: 'ref_old_token_123456789012345678901234567890',
    user: { id: 'u1', username: 'ali' },
    device: { uuid: '11111111-1111-4111-8111-111111111111' },
    ...sessionOverrides,
  };
  if (!storageInitial.yadin_web_session_v1) {
    localStorageMock.setItem('yadin_web_session_v1', JSON.stringify(baseSession));
  }
  const client = new YadinApiClient();
  client.session = { ...baseSession };
  return { client, localStorageMock, sessionStorageMock };
}

test('adopts newer token from localStorage updated by another tab without calling /auth/refresh', async () => {
  const newerSession = {
    accessToken: 'acc_from_other_tab_1234567890123456',
    refreshToken: 'ref_from_other_tab_1234567890123456',
    user: { id: 'u1', username: 'ali' },
  };
  const { client } = makeClientWithSession({}, {
    yadin_web_session_v1: JSON.stringify(newerSession),
  });

  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount += 1;
    throw new Error('fetch should not be called');
  };

  const ok = await client._tryRefreshSingleFlight();
  assert.equal(ok, true);
  assert.equal(fetchCount, 0);
  assert.equal(client.session.accessToken, newerSession.accessToken);
});

test('retries transient network dropout on /auth/refresh with same refreshAttemptId and keeps session on success', async () => {
  const { client } = makeClientWithSession();
  const seenAttemptIds = [];
  let expiredCalled = false;
  client.onSessionExpired(() => {
    expiredCalled = true;
  });

  let call = 0;
  globalThis.fetch = async (_url, opts) => {
    call += 1;
    const parsed = JSON.parse(opts.body);
    seenAttemptIds.push(parsed.refreshAttemptId);
    if (call === 1) {
      throw new TypeError('network dropped');
    }
    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({
          accessToken: 'acc_new_1234567890123456789012345',
          refreshToken: 'ref_new_1234567890123456789012345',
          user: { id: 'u1', username: 'ali' },
        });
      },
    };
  };

  const ok = await client._tryRefreshSingleFlight();
  assert.equal(ok, true);
  assert.equal(call, 2);
  assert.equal(seenAttemptIds.length, 2);
  assert.ok(seenAttemptIds[0]);
  assert.equal(seenAttemptIds[0], seenAttemptIds[1]);
  assert.equal(expiredCalled, false);
  assert.equal(client.session.accessToken, 'acc_new_1234567890123456789012345');
});

test('persistent network/5xx error during refresh does NOT clear session or trigger logout', async () => {
  const { client } = makeClientWithSession();
  let expiredCalled = false;
  client.onSessionExpired(() => {
    expiredCalled = true;
  });

  globalThis.fetch = async () => {
    throw new TypeError('offline');
  };

  await assert.rejects(
    () => client._tryRefreshSingleFlight(),
    (err) => err instanceof ApiError && err.status === 0 && err.code === 'NETWORK_ERROR'
  );
  assert.equal(expiredCalled, false);
  assert.ok(client.session);
  assert.equal(client.session.accessToken, 'acc_old_token_12345678901234567890');
});

test('HTTP 401 from /auth/refresh clears session and notifies onSessionExpired', async () => {
  const { client } = makeClientWithSession();
  let expiredCalled = false;
  client.onSessionExpired(() => {
    expiredCalled = true;
  });

  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    async text() {
      return JSON.stringify({
        error: { code: 'REFRESH_TOKEN_REUSED', message: 'revoked' },
      });
    },
  });

  const ok = await client._tryRefreshSingleFlight();
  assert.equal(ok, false);
  assert.equal(expiredCalled, true);
  assert.equal(client.session, null);
});

test('clearSession removes user-scoped yadin.related preference from localStorage', () => {
  const { client, localStorageMock } = makeClientWithSession({}, {
    'yadin.related.u1': 'off',
  });
  client.clearSession();
  assert.equal(client.session, null);
  assert.equal(localStorageMock.getItem('yadin_web_session_v1'), null);
  assert.equal(localStorageMock.getItem('yadin.related.u1'), null);
});

test('_loadSession rejects malformed or oversized token records', () => {
  const { client, localStorageMock } = makeClientWithSession();
  localStorageMock.setItem('yadin_web_session_v1', JSON.stringify({
    accessToken: '',
    user: { id: 'u1' },
  }));
  assert.equal(client._loadSession(), null);

  localStorageMock.setItem('yadin_web_session_v1', JSON.stringify({
    accessToken: 'a'.repeat(5000),
    user: { id: 'u1' },
  }));
  assert.equal(client._loadSession(), null);

  localStorageMock.setItem('yadin_web_session_v1', JSON.stringify({
    accessToken: 'valid_token',
    refreshToken: 12345,
    user: { id: 'u1' },
  }));
  assert.equal(client._loadSession(), null);
});

test('_wasRememberedInLocalStorage fails safe to false when storage throws', () => {
  globalThis.localStorage = {
    getItem() { throw new Error('storage blocked'); },
    setItem() {},
    removeItem() {},
  };
  globalThis.sessionStorage = createStorageMock();
  const client = new YadinApiClient();
  assert.equal(client._wasRememberedInLocalStorage(), false);
});

