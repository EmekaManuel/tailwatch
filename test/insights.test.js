import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInsights, shareText } from '../src/insights.js';
import { buildSnapshot } from '../src/snapshot.js';
import { ecosystemBrief, toMarkdown } from '../src/brief.js';
import { token, flatVolumes, datasetOf } from './helpers.js';

const row = (change7d, cap) => token({ d7: change7d, cap, volumes: flatVolumes(100, 100) });

function snapshot(mode = 'live') {
  const dataset = datasetOf({
    alpha: [row(10, 9e6), row(10, 1e6)],
    beta: [row(-20, 5e6), row(-20, 5e6)],
  });
  return buildSnapshot({ dataset, now: new Date('2026-12-04T12:00:00Z'), mode });
}

test('seven-day performance is weighted by market cap, and a dominant token is named', () => {
  const record = snapshot();
  const [alpha, beta] = record.segments;
  assert.equal(alpha.performance.change7d, 10);
  assert.equal(beta.performance.change7d, -20);
  assert.equal(record.benchmark.performance.change7d, -5);
  assert.equal(alpha.performance.leader.share, 0.9);
  const rotation = buildInsights(record).find((i) => i.id === 'rotation');
  assert.match(rotation.text, /alpha did best \(\+10\.0%\).+beta did worst \(-20\.0%\).+against -5\.0%/i);
  assert.ok(rotation.text.includes(`mostly one token: ${alpha.tokens[0].symbol} holds 90%`), rotation.text);
});

test('the reading covers standing and the weakest segment, and appears in the brief', () => {
  const record = snapshot();
  const insights = buildInsights(record);
  assert.deepEqual(insights.slice(0, 2).map((i) => i.id), ['standing', 'weakest']);
  assert.match(insights[0].text, new RegExp(`${record.ecosystem.score} of 100`));
  assert.ok(record.segments.some((s) => s.key === insights[1].segmentKey));
  assert.match(toMarkdown(ecosystemBrief(record)), /What the numbers say/);
});

test('a snapshot without 7-day data simply has no rotation sentence', () => {
  const record = snapshot();
  for (const group of [record.benchmark, ...record.segments]) delete group.performance;
  assert.ok(!buildInsights(record).some((i) => i.id === 'rotation'));
  assert.doesNotMatch(shareText(record), /7d:/);
});

test('the post always carries its caveat and source, within 280 characters', () => {
  const live = shareText(snapshot());
  assert.match(live, /Indicators, not proof\. Data by CoinGecko API\./);
  assert.ok(live.length <= 280);
  const long = snapshot();
  for (const s of long.segments) s.name = 'A very long segment name '.repeat(4);
  assert.ok(shareText(long).length <= 280);
  assert.match(shareText(long), /Data by CoinGecko API\.$/);
  assert.match(shareText(snapshot(), { url: 'https://explorer.example/tx' }), /https:\/\/explorer\.example\/tx$/);
  const demo = shareText(snapshot('demo'));
  assert.match(demo, /^SAMPLE DATA, not real market data/);
  assert.doesNotMatch(demo, /CoinGecko/);
});
