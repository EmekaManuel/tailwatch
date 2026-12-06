// Records the real Tailwatch app (copies of the data, no API key) into assets/clips/*.mp4 + *.json
//   node scripts/record.mjs [clipName ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { record, sleep } from './lib/recorder.mjs';
import { startServers, PORTS } from './servers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', 'assets', 'clips');
const LIVE = `http://127.0.0.1:${PORTS.live}`;
const DEMO = `http://127.0.0.1:${PORTS.demo}`;

const clips = {
  // Scan: the dashboard on live data, down to the heatmap and the plain-language summary.
  async dash(d) {
    const { page } = d;
    await page.goto(LIVE + '/');
    await sleep(2600);
    d.mark('hero');
    await d.box('heroTitle', page.locator('#overview-title'));
    await d.box('heroScore', page.locator('.hero-score'));
    await d.box('stats', page.locator('section.stats'));
    await d.glide(900, 420, 900);
    await sleep(900);
    await d.scrollInto(page.locator('.card.heatmap'), 1100, 90);
    d.mark('heatmap');
    await sleep(700);
    await d.box('heatmap', page.locator('.card.heatmap'));
    await d.hover(page.locator('#heat-lending-overall'), { ms: 900 });
    await d.box('lendingRow', page.locator('tr:has(#heat-lending-overall), [role=row]:has(#heat-lending-overall)'));
    await sleep(1400);
    await d.hover(page.locator('#heat-ai-overall'), { ms: 700 });
    await sleep(900);
    await d.hover(page.locator('#heat-lending-overall'), { ms: 700 });
    await sleep(500);
    await d.scrollInto(page.locator('section.reading'), 1200, 140);
    d.mark('reading');
    await sleep(500);
    await d.box('reading', page.locator('section.reading'));
    await sleep(1900);
  },

  // Flag: open Lending, shape + concentration, then the flags with their evidence.
  async lending(d) {
    const { page } = d;
    await page.goto(LIVE + '/');
    await sleep(1800);
    await d.scrollInto(page.locator('.card.heatmap'), 1000, 90);
    await sleep(500);
    await d.click(page.locator('#heat-lending-overall'), { ms: 800, label: 'Lending' });
    await sleep(1800);
    d.mark('overview');
    await d.box('sheetHead', page.locator('.sheet-head'));
    await d.box('score', page.locator('.card:has-text("7d price")').first());
    await d.box('shape', page.locator('.card:has-text("Shape against the benchmark")'));
    await d.glide(1000, 500, 600);
    await sleep(900);
    const body = page.locator('.sheet-body');
    await body.evaluate((el) => el.scrollTo({ top: 420, behavior: 'smooth' }));
    await sleep(1300);
    d.mark('concentration');
    await d.box('concentration', page.locator('.sheet-body .card:has-text("Liquidity concentration")').last());
    await sleep(1700);
    await body.evaluate((el) => el.scrollTo({ top: 0, behavior: 'smooth' }));
    await sleep(900);
    await d.click(page.locator('#tab-flags'), { ms: 700, label: 'Flags' });
    await sleep(1400);
    d.mark('flags');
    await d.box('flagCard', page.locator('.flag-card'));
    const could = page.locator('summary:has-text("Could mean")').first();
    await d.click(could, { ms: 700 });
    await sleep(1500);
    const check = page.locator('summary:has-text("Check on-chain")').first();
    await d.click(check, { ms: 600 });
    d.mark('folds');
    await sleep(600);
    await d.box('flagFolds', page.locator('.flag-card').first());
    await sleep(1600);
  },

  // The whole loop on the real build: scan -> flag -> investigate -> watch -> verify.
  async proof(d) {
    const { page } = d;
    await page.goto(LIVE + '/');
    await sleep(2300);
    d.mark('scan');
    await d.click(page.getByRole('button', { name: /Open Lending/ }), { ms: 900, label: 'Open Lending' });
    await sleep(1500);
    d.mark('flag');
    await d.click(page.locator('#tab-flags'), { ms: 650, label: 'Flags' });
    await sleep(1500);
    await d.click(page.locator('#watch-button'), { ms: 800, label: 'Mark as investigating' });
    await sleep(700);
    d.mark('investigate');
    await d.box('noteDialog', page.locator('[role=dialog]'));
    await d.type(page.locator('#watch-note'), 'Liquidity sits in very few names. Checking pools and the top holders.');
    await sleep(500);
    await d.click(page.locator('#watch-save'), { ms: 650, label: 'Save' });
    await sleep(1100);
    d.mark('saved');
    await page.keyboard.press('Escape');
    await sleep(500);
    await d.click(page.getByRole('link', { name: /Watchlist/ }).first(), { ms: 800, label: 'Watchlist' });
    await sleep(2200);
    d.mark('watch');
    await d.box('watchRow', page.locator('.watch-row'));
    await d.click(page.getByRole('link', { name: /Radar/ }).first(), { ms: 700, label: 'Radar' });
    await sleep(1400);
    await d.click(page.locator('.verify-button').first(), { ms: 800, label: 'Verify' });
    await page.locator('#verify-result').waitFor({ timeout: 25000 });
    d.mark('verified');
    await d.box('verdict', page.locator('#verify-result'));
    await d.box('hashPair', page.locator('.hash-pair'));
    await sleep(3000);
  },

  // Hero: verify on real data (MATCH), then change one number in a local COPY of the stored snapshot and verify again.
  async hero(d) {
    const { page } = d;
    const snaps = path.join(here, '..', 'cache', 'rec-live', 'snapshots');
    const latest = (await (await fetch(LIVE + '/api/latest')).json()).snapshot.id;
    const file = path.join(snaps, `${latest}.json`);
    const original = fs.readFileSync(file, 'utf8');
    await page.goto(LIVE + '/');
    await sleep(2200);
    await d.click(page.locator('.verify-button').first(), { ms: 900, label: 'Verify' });
    await page.locator('#verify-result.match').waitFor({ timeout: 25000 });
    d.mark('match');
    await d.box('dialog', page.locator('[role=dialog]'));
    await d.box('hashPair', page.locator('.hash-pair'));
    await d.box('verdict', page.locator('#verify-result'));
    await sleep(3800);
    await page.keyboard.press('Escape');
    await sleep(900);
    try {
      const edited = JSON.parse(original);
      edited.segments[0].score = edited.segments[0].score === 100 ? 99 : 100;
      fs.writeFileSync(file, JSON.stringify(edited));
      d.mark('tamper');
      await sleep(1500);
      await d.click(page.locator('.verify-button').first(), { ms: 700, label: 'Verify' });
      await page.locator('#verify-result.mismatch').waitFor({ timeout: 25000 });
      d.mark('mismatch');
      await d.box('dialog', page.locator('[role=dialog]'));
      await d.box('hashPair', page.locator('.hash-pair'));
      await d.box('verdict', page.locator('#verify-result'));
      await sleep(4200);
    } finally {
      fs.writeFileSync(file, original);
    }
  },

  // Sample data watchlist (demo server, labelled).
  async watch(d) {
    const { page } = d;
    await page.goto(DEMO + '/watch');
    await sleep(2400);
    d.mark('watch');
    await d.box('sampleBar', page.locator('.sample-bar'));
    await d.glide(900, 380, 800);
    await sleep(900);
    const rows = page.locator('.watch-row');
    const n = await rows.count();
    for (let i = 0; i < Math.min(n, 3); i++) {
      await d.hover(rows.nth(i), { ms: 550 });
      d.mark(`row${i}`);
      await d.box(`row${i}`, rows.nth(i));
      await sleep(900);
    }
    await sleep(1400);
  },
};

const wanted = process.argv.slice(2);
const names = wanted.length ? wanted : Object.keys(clips);
fs.mkdirSync(out, { recursive: true });
for (const name of names) {
  // Fresh server and fresh data copies per clip, so the watchlist write and the tamper test never leak between takes.
  const servers = await startServers();
  try {
    const r = await record(name, out, clips[name]);
    console.log(name.padEnd(8), `${r.duration.toFixed(1)}s`, `${r.events.filter((e) => e.type === 'click').length} clicks`, JSON.stringify(Object.fromEntries(r.events.filter((e) => e.type === 'mark').map((e) => [e.label, e.t]))));
  } finally {
    servers.stop();
  }
}
