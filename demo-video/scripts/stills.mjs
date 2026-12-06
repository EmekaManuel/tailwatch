// Renders review stills: node scripts/stills.mjs [sceneId:seconds ...]  -> out/stills/*.png
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import { prepare } from './lib/prepare.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
prepare(root);
const serveUrl = await bundle({ entryPoint: path.join(root, 'src', 'index.jsx'), publicDir: path.join(root, 'public') });
const browserExecutable = process.env.REMOTION_CHROME || undefined;
const comp = await selectComposition({ serveUrl, id: 'Demo', browserExecutable });
const { buildTimeline } = await import('../src/timeline.mjs');
const timing = JSON.parse(fs.readFileSync(path.join(root, 'src', 'vo-timing.json'), 'utf8'));
const tl = buildTimeline(timing);
const out = path.join(root, 'out', 'stills');
fs.mkdirSync(out, { recursive: true });
const asks = process.argv.slice(2).length ? process.argv.slice(2) : Object.values(tl.scenes).flatMap((s) => [0.2, 0.5, 0.85].map((k) => `${s.id}:${(s.dur * k).toFixed(1)}`));
for (const a of asks) {
  const [id, sec] = a.split(':');
  const frame = Math.min(comp.durationInFrames - 1, tl.scenes[id].start + Math.round(parseFloat(sec) * 30));
  await renderStill({ composition: comp, serveUrl, frame, output: path.join(out, `${id}-${sec}.png`), browserExecutable, scale: 0.5 });
  console.log('still', id, sec);
}
