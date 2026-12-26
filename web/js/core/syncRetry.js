/**
 * Pure, language-agnostic HTTP read retry helpers for transient network/server errors.
 */

export const TRANSIENT_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);
export const PERMANENT_HTTP_STATUSES = new Set([400, 401, 403, 404, 405, 409, 422]);

export function isTransientReadError(err) {
  if (!err) return false;
  const status = Number(err.status ?? err.statusCode ?? NaN);
  if (Number.isFinite(status)) {
    if (PERMANENT_HTTP_STATUSES.has(status)) return false;
    if (status === 0 || TRANSIENT_HTTP_STATUSES.has(status)) return true;
  }
  const code = String(err.code || '').toUpperCase();
  if (code === 'NETWORK_ERROR' || code === 'TIMEOUT' || code === 'ABORT_ERR') {
    return true;
  }
  return false;
}

export async function fetchWithReadRetry(fn, {
  maxRetries = 3,
  baseDelayMs = 250,
  jitterRatio = 0.25,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random = Math.random,
  onRetry = null,
} = {}) {
  const safeMaxRetries = Math.max(0, Math.min(3, Number(maxRetries) || 0));
  let attempt = 0;
  while (true) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (attempt >= safeMaxRetries || !isTransientReadError(err)) {
        throw err;
      }
      const expDelay = baseDelayMs * (2 ** attempt);
      const jitter = expDelay * jitterRatio * (random() * 2 - 1);
      const delayMs = Math.max(10, Math.round(expDelay + jitter));
      attempt += 1;
      if (typeof onRetry === 'function') {
        onRetry({ attempt, delayMs, error: err });
      }
      await sleep(delayMs);
    }
  }
}
