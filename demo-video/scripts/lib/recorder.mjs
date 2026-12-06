// Screen recorder for the real Tailwatch UI.
// Frames come from Chrome's own screencast (real pixels, not screenshots taken by us on a timer);
// they are re-timed onto a constant 30 fps grid with ffmpeg. Mouse movement and clicks are logged to a
// sidecar so the cursor and click ripples can be drawn as an overlay (headless Chrome has no cursor).
import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const VIEW = { width: 1440, height: 810 };
export const DSF = 2;

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function record(name, outDir, run) {
  const browser = await chromium.launch({ args: ['--hide-scrollbars', '--force-color-profile=srgb'] });
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: DSF, reducedMotion: 'no-preference', colorScheme: 'dark' });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);

  const frames = [];
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    frames.push({ ts: metadata.timestamp, data });
    try { await cdp.send('Page.screencastFrameAck', { sessionId }); } catch {}
  });

  const events = [];
  let t0 = null;
  const now = () => Date.now() / 1000;
  const T = () => Math.max(0, now() - (t0 ?? now()));
  let pos = { x: VIEW.width * 0.62, y: VIEW.height * 0.55 };

  const dir = {
    page,
    sleep,
    mark: (label) => events.push({ t: T(), type: 'mark', label }),
    // Logs where a real element sits in the viewport at this moment (CSS px), so camera pushes and
    // spotlights can be aimed at real UI instead of guessed coordinates.
    async box(label, locator) {
      const b = await locator.first().boundingBox().catch(() => null);
      if (b) events.push({ t: T(), type: 'box', label, x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) });
      else console.warn(`  box ${label}: not found`);
    },
    async glide(x, y, ms = 700) {
      const from = { ...pos };
      const steps = Math.max(8, Math.round(ms / 16));
      for (let i = 1; i <= steps; i++) {
        const k = ease(i / steps);
        const px = from.x + (x - from.x) * k;
        const py = from.y + (y - from.y) * k;
        await page.mouse.move(px, py);
        events.push({ t: T(), type: 'move', x: px, y: py });
        await sleep(ms / steps);
      }
      pos = { x, y };
    },
    async center(locator) {
      await locator.scrollIntoViewIfNeeded();
      const box = await locator.boundingBox();
      if (!box) throw new Error('no box for locator');
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    },
    async click(locator, { ms = 650, jitter = [0, 0], label } = {}) {
      const c = await dir.center(locator);
      await dir.glide(c.x + jitter[0], c.y + jitter[1], ms);
      await sleep(120);
      events.push({ t: T(), type: 'click', x: pos.x, y: pos.y, label });
      await page.mouse.down();
      await sleep(60);
      await page.mouse.up();
    },
    async hover(locator, { ms = 600 } = {}) {
      const c = await dir.center(locator);
      await dir.glide(c.x, c.y, ms);
    },
    async type(locator, text, perChar = 38) {
      await locator.focus();
      for (const ch of text) {
        await page.keyboard.type(ch);
        await sleep(perChar + Math.random() * 18);
      }
      events.push({ t: T(), type: 'key', label: text });
    },
    async scrollTo(y, ms = 900) {
      await page.evaluate(([top]) => window.scrollTo({ top, behavior: 'smooth' }), [y]);
      await sleep(ms);
    },
    async scrollInto(locator, ms = 900, offset = 120) {
      const y = await locator.evaluate((el, off) => Math.max(0, el.getBoundingClientRect().top + window.scrollY - off), offset);
      await dir.scrollTo(y, ms);
    },
  };

  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 94, maxWidth: VIEW.width * DSF, maxHeight: VIEW.height * DSF, everyNthFrame: 1 });
  // First paint of a blank page starts the clock; the director begins once frames are flowing.
  await page.goto('about:blank');
  await sleep(250);
  t0 = frames.length ? frames[0].ts : now();
  let tEnd = now();
  try {
    await run(dir);
  } finally {
    await sleep(300);
    tEnd = now();
    await cdp.send('Page.stopScreencast').catch(() => {});
    await browser.close();
  }
  if (!frames.length) throw new Error(`${name}: no frames captured`);

  // ---- encode: stills + durations -> constant 30 fps h264
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `rec-${name}-`));
  const files = frames.map((f, i) => {
    const file = path.join(tmp, `f${String(i).padStart(5, '0')}.jpg`);
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
    return file;
  });
  // Resample onto an exact 30 fps grid: output frame k shows the newest screencast frame at or before k/30.
  const span = tEnd - frames[0].ts;
  const total = Math.max(1, Math.round(span * 30));
  const list = [];
  let j = 0;
  for (let k = 0; k < total; k++) {
    const at = frames[0].ts + k / 30;
    while (j + 1 < frames.length && frames[j + 1].ts <= at) j++;
    list.push(`file '${files[j]}'`, `duration ${(1 / 30).toFixed(6)}`);
  }
  list.push(list[list.length - 2]);
  fs.writeFileSync(path.join(tmp, 'list.txt'), list.join('\n'));
  console.log(`  ${name}: ${frames.length} screencast frames -> ${total} output frames (${(total / 30).toFixed(2)}s)`);
  fs.mkdirSync(outDir, { recursive: true });
  const mp4 = path.join(outDir, `${name}.mp4`);
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'), '-vf', `scale=${VIEW.width * DSF}:${VIEW.height * DSF}:flags=lanczos,format=yuv420p`, '-r', '30', '-fps_mode', 'cfr', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-movflags', '+faststart', mp4], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`ffmpeg failed for ${name}`);
  fs.rmSync(tmp, { recursive: true, force: true });

  const duration = total / 30;
  const offset = t0 - frames[0].ts; // events are relative to t0; video starts at first frame
  const sidecar = {
    name, fps: 30, width: VIEW.width, height: VIEW.height, dsf: DSF,
    duration, frames: frames.length,
    events: events.map((e) => ({ ...e, t: +(e.t + Math.max(0, offset)).toFixed(3) })),
  };
  fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(sidecar));
  return sidecar;
}
