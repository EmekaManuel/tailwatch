// Designed README images: real UI captured at 2x, framed on the Tailwatch brand background,
// with numbered markers on the real elements and a short legend. The UI pixels are never edited.
//   node scripts/readme-images.mjs  -> ../docs/readme/*.png
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServers, PORTS } from './servers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = path.resolve(root, '..', 'docs', 'readme');
fs.mkdirSync(out, { recursive: true });
const LIVE = `http://127.0.0.1:${PORTS.live}`;
const DEMO = `http://127.0.0.1:${PORTS.demo}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64 = (buf) => buf.toString('base64');
const font = (f) => b64(fs.readFileSync(path.join(root, 'public', 'fonts', f)));
const mark = b64(fs.readFileSync(path.join(root, 'public', 'brand', 'tailwatch-mark.png')));

/* ---------------- capture ---------------- */
async function rel(container, locator) {
  const c = await container.boundingBox();
  const b = await locator.first().boundingBox();
  if (!b) throw new Error('missing element for marker');
  return { x: b.x - c.x, y: b.y - c.y, w: b.width, h: b.height };
}
const unite = (...bs) => { const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y)); return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y }; };

async function capture(browser) {
  const shots = {};
  const page = async (h = 900) => browser.newPage({ viewport: { width: 1440, height: h }, deviceScaleFactor: 2, colorScheme: 'dark' });

  { // hero dashboard
    const p = await page(900);
    await p.goto(LIVE + '/'); await sleep(3800);
    const body = p.locator('body');
    shots.hero = {
      png: await p.screenshot(), w: 1440, h: 900,
      marks: [
        await rel(body, p.locator('.hero-score')),
        await rel(body, p.locator('.hero p').filter({ hasText: 'of 11 parts' })),
        await rel(body, p.locator('section.stats > *').last()),
      ],
    };
    await p.close();
  }
  { // heatmap
    const p = await page(1000);
    await p.goto(LIVE + '/'); await sleep(2500);
    const card = p.locator('.card.heatmap');
    await card.scrollIntoViewIfNeeded(); await sleep(1500);
    const th = (t) => p.locator('.card.heatmap [role=columnheader], .card.heatmap th').filter({ hasText: new RegExp(`^${t}`) });
    shots.heatmap = {
      png: await card.screenshot(), ...(await card.boundingBox().then((b) => ({ w: b.width, h: b.height }))),
      marks: [
        await rel(card, p.locator('#heat-lending-overall').locator('xpath=ancestor::*[@role="row" or self::tr][1]')),
        await rel(card, p.locator('.card.heatmap').locator('[role=row], tr').first()),
        await rel(card, th('Data')),
        await rel(card, th('30 days')),
      ],
    };
    // the header mark is the indicator columns only
    const hdr = await Promise.all(['Prices', 'Trading', 'Spread', 'Liquidity'].map((t) => rel(card, th(t))));
    shots.heatmap.marks[1] = unite(...hdr);
    const lastRow = await rel(card, p.locator('.card.heatmap').locator('[role=row], tr').last());
    const col = (b) => ({ x: b.x, y: b.y, w: b.w, h: lastRow.y + lastRow.h - b.y });
    shots.heatmap.marks[2] = col(shots.heatmap.marks[2]);
    shots.heatmap.marks[3] = col(shots.heatmap.marks[3]);
    await p.close();
  }
  { // flag evidence
    const p = await page(1000);
    await p.goto(LIVE + '/'); await sleep(2000);
    await p.locator('#heat-lending-overall').scrollIntoViewIfNeeded();
    await p.locator('#heat-lending-overall').click(); await sleep(1500);
    await p.locator('#tab-flags').click(); await sleep(900);
    const fc = p.locator('.flag-card').first();
    await fc.locator('summary', { hasText: 'Could mean' }).click();
    await fc.locator('summary', { hasText: 'Check on-chain' }).click();
    await sleep(800);
    const sheet = p.locator('.sheet');
    shots.flags = {
      png: await sheet.screenshot(), ...(await sheet.boundingBox().then((b) => ({ w: b.width, h: b.height }))),
      marks: [
        await rel(sheet, fc.locator('.observation')),
        await rel(sheet, fc.locator('.evidence')),
        await rel(sheet, fc.locator('.folds')),
        await rel(sheet, fc.locator('.row.spread > .row')),
        await rel(sheet, p.locator('#watch-button')),
      ],
    };
    await p.close();
  }
  { // watchlist (sample data)
    const p = await page(1000);
    await p.goto(DEMO + '/watch'); await sleep(3500);
    const body = p.locator('body');
    const row = p.locator('.watch-row').first();
    shots.watch = {
      png: await p.screenshot(), w: 1440, h: 1000,
      marks: [
        await rel(body, p.locator('.sample-bar')),
        await rel(body, p.locator('.tallies')),
        await rel(body, row.locator('.watch-main')),
        await rel(body, row.locator('.watch-indicators')),
      ],
    };
    await p.close();
  }
  { // verify: MATCH, then MISMATCH after editing one number in a COPY of the snapshot
    const p = await page(900);
    await p.goto(LIVE + '/'); await sleep(2500);
    const dlgShot = async (cls) => {
      await p.locator('.verify-button').first().click();
      await p.locator(`#verify-result.${cls}`).waitFor({ timeout: 30000 });
      await sleep(1400);
      const d = p.locator('[role=dialog]');
      const shot = { png: await d.screenshot(), ...(await d.boundingBox().then((b) => ({ w: b.width, h: b.height }))), marks: [await rel(d, p.locator('.hash-pair')), await rel(d, p.locator('#verify-result'))] };
      await p.keyboard.press('Escape'); await sleep(700);
      return shot;
    };
    shots.match = await dlgShot('match');
    const latest = (await (await fetch(LIVE + '/api/latest')).json()).snapshot.id;
    const file = path.join(root, 'cache', 'rec-live', 'snapshots', `${latest}.json`);
    const original = fs.readFileSync(file, 'utf8');
    try {
      const edited = JSON.parse(original);
      edited.segments[0].score = edited.segments[0].score === 100 ? 99 : 100;
      fs.writeFileSync(file, JSON.stringify(edited));
      shots.mismatch = await dlgShot('mismatch');
    } finally {
      fs.writeFileSync(file, original);
    }
    await p.close();
  }
  return shots;
}

/* ---------------- compose ---------------- */
const CSS = `
@font-face { font-family: Geist; src: url(data:font/woff2;base64,${font('Geist-Variable.woff2')}) format('woff2'); font-weight: 100 900; }
@font-face { font-family: 'Geist Mono'; src: url(data:font/woff2;base64,${font('GeistMono-Variable.woff2')}) format('woff2'); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; }
body { width: var(--W); font-family: Geist, sans-serif; color: #f2f4f8; background: #06080d; -webkit-font-smoothing: antialiased; }
.canvas { position: relative; width: var(--W); padding: 72px 76px 60px; overflow: hidden;
  background: radial-gradient(900px 620px at 8% 0%, rgba(153,69,255,.22), transparent 70%), radial-gradient(900px 700px at 100% 100%, rgba(20,241,149,.14), transparent 70%), #06080d; }
.canvas::before { content: ''; position: absolute; inset: 0; background-image: linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px); background-size: 44px 44px; mask-image: radial-gradient(ellipse at 30% 20%, #000 20%, transparent 75%); }
.top { position: relative; display: flex; align-items: center; justify-content: space-between; margin-bottom: 30px; }
.brand { display: flex; align-items: center; gap: 12px; font-weight: 650; font-size: 22px; letter-spacing: -.3px; }
.brand img { width: 34px; height: 34px; }
.chip { display: inline-flex; align-items: center; gap: 9px; padding: 8px 15px; border-radius: 999px; font: 600 15px 'Geist Mono', monospace; letter-spacing: .4px; border: 1.5px solid; background: rgba(8,10,16,.7); }
.chip i { width: 9px; height: 9px; border-radius: 9px; background: currentColor; box-shadow: 0 0 10px currentColor; }
.live { color: #14f195; border-color: rgba(20,241,149,.55); }
.sample { color: #facc15; border-color: rgba(250,204,21,.65); }
.devnet { color: #b98aff; border-color: rgba(153,69,255,.7); }
.grid { position: relative; display: grid; gap: 56px; align-items: start; }
.eyebrow { font: 600 16px 'Geist Mono', monospace; letter-spacing: 2.6px; text-transform: uppercase; color: #14f195; margin-bottom: 18px; }
h1 { font-size: 54px; line-height: 1.04; letter-spacing: -2px; font-weight: 650; }
h1 em { font-style: normal; background: linear-gradient(120deg, #b98aff, #14f195); -webkit-background-clip: text; color: transparent; }
.lede { margin-top: 18px; font-size: 21px; line-height: 1.5; color: #a7b0c2; }
ol { list-style: none; padding: 0; margin-top: 34px; display: flex; flex-direction: column; gap: 22px; }
li { display: grid; grid-template-columns: 36px 1fr; gap: 16px; align-items: start; }
li b { display: block; font-size: 21px; font-weight: 620; letter-spacing: -.2px; margin-bottom: 4px; }
li span { font-size: 18px; line-height: 1.45; color: #a7b0c2; }
.n { width: 34px; height: 34px; border-radius: 34px; display: grid; place-items: center; font: 700 17px Geist; color: #06150e; background: linear-gradient(135deg, #b98aff, #14f195); box-shadow: 0 0 0 4px rgba(6,8,13,.9), 0 6px 18px rgba(20,241,149,.35); }
.window { position: relative; border-radius: 18px; padding: 1.5px; background: linear-gradient(140deg, rgba(185,138,255,.65), rgba(255,255,255,.08) 40%, rgba(20,241,149,.55)); box-shadow: 0 40px 90px rgba(0,0,0,.6), 0 0 80px rgba(153,69,255,.12); }
.window .in { border-radius: 17px; overflow: hidden; background: #0a0c12; }
.bar { height: 40px; display: flex; align-items: center; gap: 8px; padding: 0 16px; background: #10131b; border-bottom: 1px solid rgba(255,255,255,.07); }
.bar u { width: 11px; height: 11px; border-radius: 11px; background: rgba(255,255,255,.16); }
.bar p { margin-left: 14px; font: 500 14px 'Geist Mono', monospace; color: #7c8598; }
.shot { position: relative; line-height: 0; }
.shot img.ui { width: 100%; display: block; }
.ring { position: absolute; border-radius: 12px; border: 2.5px solid #14f195; box-shadow: 0 0 0 4px rgba(20,241,149,.14), 0 0 26px rgba(20,241,149,.45); }
.ring .n { position: absolute; left: -50px; top: calc(50% - 17px); }
.ring.top .n { left: calc(50% - 17px); top: -50px; }
.ring.tl .n { left: -17px; top: -17px; }
.marks { position: absolute; left: 1.5px; right: 1.5px; pointer-events: none; }
.cap { margin-top: 14px; font: 500 14px 'Geist Mono', monospace; color: #7c8598; text-align: center; letter-spacing: .3px; }
.foot { position: relative; margin-top: 40px; display: flex; justify-content: space-between; font-size: 15px; color: #6f788b; border-top: 1px solid rgba(255,255,255,.07); padding-top: 18px; }
.foot strong { color: #c8cfdc; font-weight: 600; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; }
.label { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; font-size: 21px; font-weight: 620; }
.label small { font-size: 16px; color: #8b93a6; font-weight: 450; }
`;

function windowFrame(shot, { width, title, marks = [] }) {
  const s = width / shot.w;
  const rings = marks.map((m, i) => {
    const b = shot.marks[m.i ?? i];
    const pad = m.pad ?? 6;
    return `<div class="ring ${m.at ?? ''}" style="left:${b.x * s - pad}px;top:${b.y * s - pad}px;width:${b.w * s + pad * 2}px;height:${b.h * s + pad * 2}px;${m.color ? `border-color:${m.color};box-shadow:0 0 0 4px ${m.color}22,0 0 26px ${m.color}77` : ''}"><span class="n">${m.n ?? i + 1}</span></div>`;
  }).join('');
  return `<div class="window" style="width:${width + 3}px"><div class="in">${title ? `<div class="bar"><u></u><u></u><u></u><p>${title}</p></div>` : ''}<div class="shot"><img class="ui" src="data:image/png;base64,${b64(shot.png)}"></div></div><div class="marks" style="top:${title ? 41.5 : 1.5}px">${rings}</div></div>`;
}
const legend = (items) => `<ol>${items.map(([t, d], i) => `<li><span class="n">${i + 1}</span><div><b>${t}</b><span>${d}</span></div></li>`).join('')}</ol>`;
const LIVE_CHIP = '<span class="chip live"><i></i>LIVE DATA · 6 DEC 2026 · 2,822 TOKENS</span>';
const FOOT_LIVE = '<div class="foot"><span>Market signals from CoinGecko API are indicators, not proof of on-chain activity or project health.</span><strong>Data by CoinGecko API</strong></div>';
const FOOT_SAMPLE = '<div class="foot"><span>Demo mode: synthetic tokens and numbers, generated for demonstration only.</span><strong style="color:#facc15">Sample data, not real market data</strong></div>';
const page = (W, chip, body, foot) => `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body style="--W:${W}px"><div class="canvas"><div class="top"><div class="brand"><img src="data:image/png;base64,${mark}">Tailwatch</div>${chip}</div>${body}${foot}</div></body></html>`;

const DESIGNS = {
  hero: (S) => page(1800, LIVE_CHIP, `<div class="grid" style="grid-template-columns: 520px 1fr">
      <div><div class="eyebrow">Solana ecosystem health</div><h1>Which corners of Solana are <em>going quiet?</em></h1>
      <p class="lede">Tailwatch scores 11 segments of the Solana long tail from CoinGecko API data and fingerprints every snapshot on Solana.</p>
      ${legend([['One number for the ecosystem', '50 of 100, Watch, across 2,822 Solana tokens.'], ['Said in plain words', '1 of 11 segments is slipping: Lending. One click opens it.'], ['Proof on Solana', 'The snapshot is attested on devnet. Verify checks it in one click.']])}</div>
      <div style="padding-top:8px">${windowFrame(S.hero, { width: 1124, title: 'tailwatch · radar', marks: [{}, { pad: 4 }, { at: 'top' }] })}</div></div>`, FOOT_LIVE),

  heatmap: (S) => page(1800, LIVE_CHIP, `<div class="grid" style="grid-template-columns: 470px 1fr">
      <div><div class="eyebrow">Scan</div><h1>Eleven segments, <em>weakest first.</em></h1>
      <p class="lede">Every segment is scored 0 to 100 on four indicators and compared with Solana as a whole.</p>
      ${legend([['Weakest at the top', 'Lending: 33 of 100, Stressed. Status is a shape and a word, not colour alone.'], ['Four indicators, plain names', 'Prices (value), Trading (activity), Spread (concentration) and Liquidity (depth).'], ['Confidence on every score', 'Small or patchy segments are marked down, never counted as zero.'], ['30-day trend', 'Each row carries its own score history.']])}</div>
      <div style="padding-top:8px">${windowFrame(S.heatmap, { width: 1174, title: 'tailwatch · all parts in detail', marks: [{ color: '#f2655c', pad: 2 }, { at: 'top', pad: 4 }, { at: 'top', pad: 4 }, { at: 'top', pad: 4 }] })}</div></div>`, FOOT_LIVE),

  flags: (S) => page(1800, LIVE_CHIP, `<div class="grid" style="grid-template-columns: 560px 1fr">
      <div><div class="eyebrow">Flag</div><h1>Every flag shows <em>its working.</em></h1>
      <p class="lede">Lending's first flag: market value falling faster than Solana as a whole.</p>
      ${legend([['What was observed', 'One sentence: −40.3% over 30 days against −26.7% for the benchmark.'], ['The evidence', 'Value, benchmark, stress, the threshold ramp and the sample size.'], ['Other explanations, and what to check', 'What else it could mean, and the on-chain checks that would settle it.'], ['How sure we are', 'Medium confidence: Lending is a small segment of 9 tokens.'], ['Follow it through', 'Mark as investigating saves today’s score as a baseline.']])}</div>
      <div style="padding-top:8px">${windowFrame(S.flags, { width: 1084, title: 'tailwatch · lending · flags', marks: [{ pad: 4 }, { pad: 4 }, { pad: 4 }, { at: 'top', pad: 4 }, { at: 'top', pad: 5 }] })}</div></div>`, FOOT_LIVE),

  watch: (S) => page(1800, '<span class="chip sample"><i></i>SAMPLE DATA, NOT REAL MARKET DATA</span>', `<div class="grid" style="grid-template-columns: 500px 1fr">
      <div><div class="eyebrow" style="color:#facc15">Watch</div><h1>Did it get <em>better?</em></h1>
      <p class="lede">Flagged segments are measured against the score they had on the day you marked them.</p>
      ${legend([['Always labelled', 'Demo mode runs on seeded sample data and says so on every screen.'], ['The verdict, at a glance', 'Deteriorating, no change or improving: a move of 5 points or more.'], ['Baseline to now', 'DePIN: 75 when flagged, 27 now, with the path in between.'], ['Which indicator moved', 'Value, activity, concentration and depth, each against its baseline.']])}</div>
      <div style="padding-top:8px">${windowFrame(S.watch, { width: 1144, title: 'tailwatch · watchlist · demo', marks: [{ color: '#facc15', pad: 0, at: 'tl' }, { at: 'top' }, {}, {}] })}</div></div>`, FOOT_SAMPLE),

  verify: (S) => page(1800, '<span class="chip devnet"><i></i>SOLANA DEVNET · REAL VERIFICATION</span>', `
      <div style="max-width:1150px"><div class="eyebrow" style="color:#b98aff">Verify</div><h1>A record that <em>can’t be quietly rewritten.</em></h1>
      <p class="lede">Each snapshot is hashed with SHA-256 and the hash is written to Solana with the SPL Memo program. Verify recomputes the hash from the stored file and compares it with the memo on chain.</p></div>
      <div class="pair" style="margin-top:44px">
        <div><div class="label"><span class="n">1</span>The stored snapshot <small>untouched</small></div>${windowFrame(S.match, { width: 802, marks: [{ i: 1, n: '✓', at: 'tl' }] })}<p class="cap">Recomputed hash = memo on Solana → MATCH</p></div>
        <div><div class="label"><span class="n">2</span>One number changed <small>in a local copy of the file, as a test</small></div>${windowFrame(S.mismatch, { width: 802, marks: [{ i: 1, n: '✕', color: '#f2655c', at: 'tl' }] })}<p class="cap">segments[0].score 63 → 100 · every hash chunk changes → MISMATCH</p></div>
      </div>`, '<div class="foot"><span>Attestation shows that a record is unchanged since it was written, not that the market data was right.</span><strong>Data by CoinGecko API</strong></div>'),
};

const servers = await startServers();
const browser = await chromium.launch();
try {
  const shots = await capture(browser);
  for (const [name, design] of Object.entries(DESIGNS)) {
    const p = await browser.newPage({ viewport: { width: 1800, height: 1000 }, deviceScaleFactor: 1.5 });
    await p.setContent(design(shots), { waitUntil: 'load' });
    await p.evaluate(() => document.fonts.ready);
    await sleep(300);
    const file = path.join(out, `${name}.png`);
    await p.locator('.canvas').screenshot({ path: file });
    console.log(name, `${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
    await p.close();
  }
} finally {
  await browser.close();
  servers.stop();
}
