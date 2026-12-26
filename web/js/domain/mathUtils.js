/**
 * Pure numeric helpers shared across Yadin domain algorithms.
 */

export function clamp(v, minVal, maxVal) {
  return Math.min(maxVal, Math.max(minVal, v));
}

export function round2(v) {
  return Math.round(v * 100) / 100;
}
