/**
 * Local calendar day math mirroring Android ClockAndDayMath.kt.
 * Uses local browser calendar date (YYYY-MM-DD) so daily streaks and reviewedDay
 * match the user's real local day verbatim.
 */

export function now() {
  return Date.now();
}

/**
 * @param {Date} [date]
 * @returns {string} YYYY-MM-DD in local time
 */
export function formatLocalDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayDayString() {
  return formatLocalDate(new Date());
}

/**
 * @param {string} dayString YYYY-MM-DD
 * @returns {{y: number, m: number, d: number} | null}
 */
function parseDay(dayString) {
  if (typeof dayString !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dayString)) {
    return null;
  }
  const [y, m, d] = dayString.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

/**
 * Adds days to a YYYY-MM-DD string using pure calendar arithmetic (UTC noon avoids DST shifts).
 * @param {string} dayString
 * @param {number} daysToAdd
 * @returns {string}
 */
export function addDays(dayString, daysToAdd) {
  const parsed = parseDay(dayString);
  const dt = parsed
    ? new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d, 12, 0, 0))
    : new Date();
  if (parsed) {
    dt.setUTCDate(dt.getUTCDate() + Math.trunc(daysToAdd));
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const fallback = new Date();
  fallback.setDate(fallback.getDate() + Math.trunc(daysToAdd));
  return formatLocalDate(fallback);
}

/**
 * @param {string | null | undefined} nextReviewDay
 * @param {string} [today]
 * @returns {boolean}
 */
export function isDue(nextReviewDay, today = todayDayString()) {
  if (!nextReviewDay || typeof nextReviewDay !== 'string') return false;
  return nextReviewDay <= today;
}

/**
 * Exact calendar days between day1 and day2 (day2 - day1).
 * @param {string} day1
 * @param {string} day2
 * @returns {number}
 */
export function daysBetween(day1, day2) {
  const p1 = parseDay(day1);
  const p2 = parseDay(day2);
  if (!p1 || !p2) return 0;
  const t1 = Date.UTC(p1.y, p1.m - 1, p1.d, 12, 0, 0);
  const t2 = Date.UTC(p2.y, p2.m - 1, p2.d, 12, 0, 0);
  return Math.round((t2 - t1) / 86400000);
}

/**
 * Calculates consecutive study streak days mirroring ClockAndDayMath.calculateStreakDays.
 * Filters out future dates to avoid streak disruption.
 * @param {string[]} days
 * @param {string} [today]
 * @returns {number}
 */
export function calculateStreakDays(days, today = todayDayString()) {
  if (!Array.isArray(days) || days.length === 0) return 0;
  const uniquePast = Array.from(new Set(days.filter((d) => typeof d === 'string' && d <= today)))
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  if (uniquePast.length === 0) return 0;

  const yesterday = addDays(today, -1);
  let expectedDay = uniquePast[0] === today ? today : yesterday;
  if (uniquePast[0] !== today && uniquePast[0] !== yesterday) {
    return 0;
  }

  let streak = 0;
  for (const day of uniquePast) {
    if (day === expectedDay) {
      streak++;
      expectedDay = addDays(expectedDay, -1);
    } else if (day > expectedDay) {
      continue;
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Computes longest consecutive study streak in history up to `today` (never drops below 1 when days exist).
 * Mirrors ClockAndDayMath.calculateBestStreakDays.
 * @param {string[]} days
 * @param {string} [today]
 * @returns {number}
 */
export function calculateBestStreakDays(days, today = todayDayString()) {
  if (!Array.isArray(days) || days.length === 0) return 0;
  const sortedAsc = Array.from(
    new Set(days.filter((d) => parseDay(d) !== null && d <= today))
  ).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (sortedAsc.length === 0) return 0;
  let best = 1;
  let current = 1;
  for (let i = 1; i < sortedAsc.length; i++) {
    if (daysBetween(sortedAsc[i - 1], sortedAsc[i]) === 1) {
      current++;
      if (current > best) best = current;
    } else {
      current = 1;
    }
  }
  return best;
}

/**
 * Counts distinct valid active calendar days up to `today`.
 * Mirrors ClockAndDayMath.countDistinctActiveDays.
 * @param {string[]} days
 * @param {string} [today]
 * @returns {number}
 */
export function countDistinctActiveDays(days, today = todayDayString()) {
  if (!Array.isArray(days) || days.length === 0) return 0;
  return new Set(days.filter((d) => parseDay(d) !== null && d <= today)).size;
}

/**
 * Generates a RFC 4122 v4 UUID using Web Crypto.
 * @returns {string}
 */
export function uuidV4() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toLowerCase();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
