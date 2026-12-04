// Pure numeric helpers. Every function returns null when there is not enough data to answer.

export const isNumber = (x) => typeof x === 'number' && Number.isFinite(x);

export const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));

/** 0 at `lo`, 1 at `hi`, linear and clamped. `lo` may be larger than `hi` for "lower is worse". */
export function ramp(x, lo, hi) {
  if (!isNumber(x)) return null;
  if (lo === hi) return x >= hi ? 1 : 0;
  return clamp((x - lo) / (hi - lo));
}

export const sum = (values) => values.filter(isNumber).reduce((a, b) => a + b, 0);

export function mean(values) {
  const v = values.filter(isNumber);
  return v.length ? sum(v) / v.length : null;
}

export function median(values) {
  const v = values.filter(isNumber).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** Weighted mean of [value, weight] pairs. Pairs with a missing value are dropped. */
export function weightedMean(pairs) {
  let total = 0;
  let weights = 0;
  for (const [value, weight] of pairs) {
    if (!isNumber(value) || !isNumber(weight) || weight <= 0) continue;
    total += value * weight;
    weights += weight;
  }
  return weights > 0 ? total / weights : null;
}

const positive = (values) => values.filter((v) => isNumber(v) && v > 0);

/** Herfindahl-Hirschman index of the positive values, as a fraction from 0 to 1. */
export function hhi(values) {
  const v = positive(values);
  const total = sum(v);
  if (total <= 0) return null;
  return v.reduce((acc, x) => acc + (x / total) ** 2, 0);
}

export function topShare(values, n = 3) {
  const v = positive(values).sort((a, b) => b - a);
  const total = sum(v);
  if (total <= 0) return null;
  return sum(v.slice(0, n)) / total;
}

/** Share of items matching the predicate. */
export function share(items, predicate) {
  return items.length ? items.filter(predicate).length / items.length : null;
}

/** Average of the last `recent` points over the average of the earlier points in the last `total`. */
export function windowRatio(series, recent = 7, total = 30) {
  if (!Array.isArray(series) || series.length < total) return null;
  const window = series.slice(-total);
  const earlier = mean(window.slice(0, total - recent));
  const latest = mean(window.slice(total - recent));
  if (!isNumber(earlier) || !isNumber(latest) || earlier <= 0) return null;
  return latest / earlier;
}

/** Element-wise sum of the last `length` points of several daily series. */
export function sumSeries(seriesList, length) {
  const usable = seriesList.filter((s) => Array.isArray(s) && s.length >= length);
  if (!usable.length) return null;
  return Array.from({ length }, (_, i) => usable.reduce((acc, s) => acc + (s[s.length - length + i] || 0), 0));
}

export function round(x, digits = 0) {
  if (!isNumber(x)) return null;
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}
