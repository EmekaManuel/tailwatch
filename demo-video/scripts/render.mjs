// Renders the silent picture: out/video-silent.mp4 (1920x1080, 30 fps, h264). Audio is mixed separately (scripts/mix.mjs).
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { prepare } from './lib/prepare.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
prepare(root);
const serveUrl = await bundle({ entryPoint: path.join(root, 'src', 'index.jsx'), publicDir: path.join(root, 'public') });
const browserExecutable = process.env.REMOTION_CHROME || undefined;
const composition = await selectComposition({ serveUrl, id: 'Demo', browserExecutable });
fs.mkdirSync(path.join(root, 'out'), { recursive: true });
let last = -1;
await renderMedia({
  composition, serveUrl, browserExecutable,
  codec: 'h264', crf: 16, pixelFormat: 'yuv420p', muted: true, concurrency: 4,
  outputLocation: path.join(root, 'out', 'video-silent.mp4'),
  onProgress: ({ progress }) => { const p = Math.floor(progress * 20); if (p !== last) { last = p; console.log(`render ${p * 5}%`); } },
});
console.log('frames', composition.durationInFrames, 'seconds', (composition.durationInFrames / composition.fps).toFixed(2));
