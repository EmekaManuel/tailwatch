import test from 'node:test';
import assert from 'node:assert/strict';
import { ramp, median, mean, weightedMean, hhi, topShare, share, windowRatio, sumSeries, round, sum } from '../src/metrics.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('ramp is 0 at lo, 1 at hi, linear and clamped, in either direction', () => {
  close(ramp(0, 0, 10), 0);
  close(ramp(10, 0, 10), 1);
  close(ramp(5, 0, 10), 0.5);
  close(ramp(-5, 0, 10), 0);
  close(ramp(50, 0, 10), 1);
  close(ramp(-20, 0, -40), 0.5);
  close(ramp(5, 0, -40), 0);
  close(ramp(-90, 0, -40), 1);
  close(ramp(0.7, 1.0, 0.4), 0.5);
  close(ramp(3, 3, 3), 1);
  assert.equal(ramp(null, 0, 1), null);
  assert.equal(ramp(Number.NaN, 0, 1), null);
  assert.equal(ramp(Number.POSITIVE_INFINITY, 0, 1), null);
});

test('median, mean and sum ignore missing values', () => {
  close(median([3, 1, 2]), 2);
  close(median([4, 1, 2, 3]), 2.5);
  close(median([null, 5, undefined]), 5);
  assert.equal(median([]), null);
  close(mean([1, null, 3]), 2);
  assert.equal(mean([null]), null);
  close(sum([1, null, 2]), 3);
});

test('weightedMean drops missing pairs and renormalises', () => {
  close(weightedMean([[1, 0.5], [0, 0.5]]), 0.5);
  close(weightedMean([[1, 0.35], [null, 0.35], [0, 0.3]]), 0.35 / 0.65);
  assert.equal(weightedMean([[null, 1]]), null);
  assert.equal(weightedMean([[1, 0]]), null);
  assert.equal(weightedMean([]), null);
});

test('hhi and topShare, including single-token and zero cases', () => {
  close(hhi([1]), 1);
  close(hhi([5, 5]), 0.5);
  close(hhi([1, 1, 1, 1]), 0.25);
  close(hhi([3, 1, 0, null]), 0.625);
  assert.equal(hhi([]), null);
  assert.equal(hhi([0, 0]), null);
  close(topShare([5, 3, 1, 1], 3), 0.9);
  close(topShare([7], 3), 1);
  assert.equal(topShare([0], 3), null);
});

test('share of matching items', () => {
  close(share([1, 2, 3, 4], (x) => x > 2), 0.5);
  assert.equal(share([], () => true), null);
});

test('windowRatio compares the last 7 days with days 8 to 30', () => {
  const series = [...Array(23).fill(100), ...Array(7).fill(54)];
  close(windowRatio(series), 0.54);
  close(windowRatio([999, ...series]), 0.54);
  assert.equal(windowRatio(series.slice(1)), null, 'needs 30 points');
  assert.equal(windowRatio(Array(30).fill(0)), null, 'all-zero volume has no ratio');
  close(windowRatio([...Array(23).fill(10), ...Array(7).fill(0)]), 0);
  assert.equal(windowRatio(null), null);
});

test('sumSeries aligns from the latest point and skips short series', () => {
  assert.deepEqual(sumSeries([[9, 1, 2], [3, 4], [5]], 2), [4, 6]);
  assert.equal(sumSeries([[1]], 2), null);
});

test('round', () => {
  assert.equal(round(1.23456, 2), 1.23);
  assert.equal(round(null), null);
});
