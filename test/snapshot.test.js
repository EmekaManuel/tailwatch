import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore, buildSnapshot, diffAlerts, verdictFor, snapshotId, SCHEMA } from '../src/snapshot.js';
import { token, flatVolumes, datasetOf } from './helpers.js';

const DAY = 86_400_000;
const at = (daysAgo) => new Date(Date.parse('2026-12-04T12:00:00Z') - daysAgo * DAY);
const store = () => createStore(fs.mkdtempSync(path.join(os.tmpdir(), 'chr-snap-')));

const strong = () => token({ d30: 5, liq: 400_000, cap: 2e6, volumes: flatVolumes(100, 110) });
const weak = () => token({ d30: -45, liq: 3_000, cap: 2e6, vol: 500, onVol: 0, trades: 0, volumes: flatVolumes(100, 25) });
const cohort = (make) => Array.from({ length: 16 }, make);

function take(s, daysAgo, segments) {
  const now = at(daysAgo);
  const dataset = datasetOf(segments);
  return s.save(buildSnapshot({ dataset, previous: s.latest(), reference: s.reference(now), now }));
}

test('snapshot ids are compact, sortable and labelled in demo mode', () => {
  assert.equal(snapshotId(at(0)), '20261204T120000Z');
  assert.equal(snapshotId(at(0), 'demo'), 'demo-20261204T120000Z');
});

test('saves records, avoids id collisions and refuses unsafe ids', () => {
  const s = store();
  const a = take(s, 1, { a: cohort(strong) });
  const b = take(s, 1, { a: cohort(strong) });
  assert.equal(a.schema, SCHEMA);
  assert.notEqual(a.id, b.id);
  assert.equal(s.list().length, 2);
  assert.equal(s.get('../../etc/passwd'), null);
  assert.equal(s.get('nope'), null);
  assert.equal(a.attestation.status, 'unattested');
});

test('first snapshot has no alerts; a deterioration raises status and flag alerts', () => {
  const s = store();
  const healthy = cohort(strong);
  const first = take(s, 2, { a: healthy, b: cohort(strong) });
  assert.deepEqual(first.alerts, []);
  const second = take(s, 1, { a: cohort(weak), b: cohort(strong) });
  const mine = second.alerts.filter((x) => x.segmentKey === 'a');
  const status = mine.find((x) => x.type === 'status_change');
  assert.equal(status.direction, 'worse');
  assert.equal(status.from, 'Healthy');
  assert.ok(mine.some((x) => x.type === 'new_flag' && x.flagId === 'a:drawdown'));
  assert.equal(second.alerts[0].type, 'status_change', 'worsening status changes lead the feed');
  assert.equal(second.previousId, first.id);

  const third = take(s, 0, { a: cohort(weak), b: cohort(strong) });
  assert.ok(!third.alerts.some((x) => x.type === 'new_flag' && x.flagId === 'a:drawdown'), 'a standing flag is not new');
  assert.deepEqual(diffAlerts(null, third), []);
});

test('trend and liquidity change compare with the snapshot nearest 7 days ago', () => {
  const s = store();
  const tokens = cohort(strong);
  take(s, 12, { a: tokens });
  const week = take(s, 7.2, { a: tokens });
  take(s, 1, { a: tokens });
  const drained = tokens.map((t) => ({ ...t, change30d: -45, onchain: { ...t.onchain, liquidity: t.onchain.liquidity * 0.5 } }));
  const now = take(s, 0, { a: drained });
  assert.equal(now.referenceId, week.id);
  const segment = now.segments[0];
  assert.equal(segment.trend.label, 'Worsening');
  const change = segment.indicators.depth.components.find((c) => c.key === 'liquidityChange');
  assert.ok(Math.abs(change.value + 0.5) < 1e-9);
  assert.ok(segment.flags.some((f) => f.component === 'liquidityChange'));
});

test('no trend without history inside the tolerance window', () => {
  const s = store();
  take(s, 1, { a: cohort(strong) });
  assert.equal(s.reference(at(0)), null);
  const now = take(s, 0, { a: cohort(strong) });
  assert.equal(now.segments[0].trend, null);
});

test('watchlist keeps the baseline and reports change, days and verdict', () => {
  const s = store();
  take(s, 10, { a: cohort(weak) });
  const item = s.addWatch('a', '  investigating  ', { now: at(10) });
  assert.equal(item.note, 'investigating');
  take(s, 5, { a: cohort(weak) });
  take(s, 0, { a: cohort(strong) });
  s.addWatch('a', 'new note', { now: at(0) });
  const [view] = s.watchView({ now: at(0) });
  assert.equal(view.note, 'new note');
  assert.equal(view.flaggedAt, at(10).toISOString(), 'baseline is not reset');
  assert.equal(view.daysSince, 10);
  assert.ok(view.change > 5);
  assert.equal(view.verdict, 'Improving');
  assert.ok(view.clearedFlags > 0);
  assert.equal(view.series.length, 3);
  assert.equal(s.removeWatch('a'), true);
  assert.equal(s.removeWatch('a'), false);
  assert.throws(() => s.addWatch('zzz', ''), /Unknown segment/);
});

test('verdict boundaries', () => {
  assert.deepEqual([5, 4, 0, -4, -5, null].map(verdictFor), ['Improving', 'No change', 'No change', 'No change', 'Deteriorating', 'No change']);
});

test('segment history marks flags that are new in each snapshot', () => {
  const s = store();
  take(s, 2, { a: cohort(strong) });
  take(s, 1, { a: cohort(weak) });
  const history = s.segmentHistory('a');
  assert.equal(history.length, 2);
  assert.deepEqual(history[0].newFlags, []);
  assert.ok(history[1].newFlags.includes('a:drawdown'));
});
