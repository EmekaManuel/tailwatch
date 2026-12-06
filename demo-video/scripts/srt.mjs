// final-demo.srt from the ElevenLabs word timings: node scripts/srt.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTimeline } from '../src/timeline.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const timing = JSON.parse(fs.readFileSync(path.join(root, 'src', 'vo-timing.json'), 'utf8'));
const tl = buildTimeline(timing);
const fmt = (s) => { const ms = Math.round(s * 1000); const p = (n, l = 2) => String(n).padStart(l, '0'); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
const cues = [];
for (const scene of Object.values(tl.scenes)) {
  for (const seg of Object.values(scene.segs)) {
    // break at sentence ends, then at commas/colons when a chunk gets long (max ~9 words, ~46 chars)
    let chunk = [];
    const flush = () => { if (chunk.length) { cues.push({ start: scene.startSec + chunk[0].t, end: scene.startSec + chunk[chunk.length - 1].tEnd + 0.12, text: chunk.map((w) => w.w).join(' ') }); chunk = []; } };
    seg.words.forEach((wd, i) => {
      chunk.push(wd);
      const len = chunk.map((w) => w.w).join(' ').length;
      const left = seg.words.length - i - 1;
      const end = /[.!?]$/.test(wd.w) || (left > 2 && ((/[,:;]$/.test(wd.w) && (chunk.length >= 5 || len > 30)) || chunk.length >= 10 || len > 52));
      if (end) flush();
    });
    flush();
  }
}
cues.sort((a, b) => a.start - b.start);
for (let i = 0; i < cues.length - 1; i++) cues[i].end = Math.min(cues[i].end, cues[i + 1].start - 0.02);
const srt = cues.map((c, i) => `${i + 1}\n${fmt(c.start)} --> ${fmt(c.end)}\n${c.text}\n`).join('\n');
fs.writeFileSync(path.join(root, 'final-demo.srt'), srt);
console.log(`${cues.length} cues, last ends ${fmt(cues[cues.length - 1].end)}`);
