// Mixes narration + music (ducked under the voice) + sound effects, normalises to ~-16 LUFS and muxes onto the silent render.
//   node scripts/mix.mjs         -> out/mix.wav, out/final.mp4  (audio-only changes only need this step, not a re-render)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildTimeline } from '../src/timeline.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const A = (...p) => path.join(root, 'assets', 'audio', ...p);
const timing = JSON.parse(fs.readFileSync(path.join(root, 'src', 'vo-timing.json'), 'utf8'));
const meta = Object.fromEntries(['dash', 'lending', 'proof', 'hero', 'watch'].map((n) => [n, JSON.parse(fs.readFileSync(path.join(root, 'assets', 'clips', `${n}.json`), 'utf8'))]));
const tl = buildTimeline(timing, meta);
const S = tl.scenes;
const g = (scene, local) => S[scene].startSec + local;
const w = (scene, seg, re) => g(scene, tl.word(scene, seg, re));
const total = tl.total / 30;

// ---- sound-effect cues (global seconds). Visual timings mirror src/scenes.jsx.
const cues = [...tl.cues]; // clicks from the recordings
const add = (t, name, gain = 1, opt = {}) => t != null && cues.push({ t, name, gain, ...opt });
{ // cold
  const tCal = w('cold', 'c1', /Tomorrow/), tPrice = w('cold', 'c2', /price/), tTiles = w('cold', 'c3', /Eleven/), tQuiet = w('cold', 'c3', /quiet/);
  add(g('cold', 0.5), 'pop', 0.5); add(tCal, 'pop', 0.6); add(tPrice, 'pop', 0.6);
  for (let i = 0; i < 11; i++) add(tTiles + 0.15 + i * 0.2, 'tick', 0.45);
  add(tQuiet, 'glitch', 0.8); add(w('cold', 'c3', /gone/), 'danger', 0.5);
  add(g('cold', S.cold.dur - 0.55), 'impact', 1);
}
{ // problem
  add(g('problem', 0.5), 'whoosh', 0.5); add(w('problem', 'p1', /one/), 'pop', 0.5);
  add(w('problem', 'p2', /seven/), 'whoosh', 0.55); add(w('problem', 'p3', /nobody/), 'glitch', 0.5);
}
{ // reveal
  add(g('reveal', 0.45), 'whoosh', 0.7); add(g('reveal', 0.6), 'impact', 0.55); add(g('reveal', 1.3), 'chime', 0.5);
  add(w('reveal', 'r2', /CoinGecko/), 'pop', 0.7); add(w('reveal', 'r2', /Solana/), 'pop', 0.7);
}
{ // scan / flag
  add(w('scan', 's1', /eleven/), 'pop', 0.6); add(g('scan', 1.2), 'pop', 0.5);
  add(w('scan', 's2', /four/), 'pop', 0.6); add(w('scan', 's3', /Lending/), 'pop', 0.6);
  add(w('flag', 'f1', /1\.4/) - 0.2, 'pop', 0.6); add(w('flag', 'f2', /evidence/) - 0.4, 'pop', 0.5); add(w('flag', 'f3', /Confidence/), 'pop', 0.6);
}
{ // watch
  add(g('watch', 2.2), 'type', 0.6, { dur: 2.8 });
  add(w('watch', 'w1', /baseline/) - 0.8, 'pop', 0.6);
  for (const i of [0, 1, 2]) { const e = meta.watch.events.find((x) => x.label === `row${i}` && x.type === 'mark'); add(g('watch', tl.clipTime('watch', 'watch', e.t)), 'pop', 0.6); }
}
{ // hero: narration steps aside; product sounds and sound design carry it
  const T = tl.T.hero;
  add(g('hero', T.match), 'lock', 1); add(g('hero', T.match + 0.15), 'chime', 0.9);
  add(g('hero', T.tamper), 'pop', 0.6);
  add(g('hero', T.mismatch), 'danger', 0.9); add(g('hero', T.mismatch), 'glitch', 0.7); add(g('hero', T.mismatch + 0.05), 'impact', 0.8);
}
{ // proof
  const T = tl.T.proof;
  add(g('proof', 10.0), 'type', 0.55, { dur: 1.6, tempo: 1.6 });
  for (const t of [T.scan, T.flag + 0.5, T.investigate + 0.4, T.watch]) add(g('proof', t), 'tick', 0.7);
  add(g('proof', T.verify), 'chime', 0.9); add(g('proof', T.verify), 'lock', 0.7);
}
{ // hood
  for (const [seg, re] of [['u1', /CoinGecko/], ['u1', /joined/], ['u2', /SHA/], ['u2', /Memo/], ['u2', /Verify/]]) add(w('hood', seg, re), 'pop', 0.6);
  add(w('hood', 'u2', /Memo/), 'lock', 0.6);
}
{ // close
  add(g('close', 0.3), 'whoosh', 0.5); add(w('close', 'k1', /money/), 'chime', 0.6); add(g('close', S.close.segs.k1.at + 3.6), 'pop', 0.5);
}

// ---- music plan (global seconds). Crossfades overlap scene boundaries by ~1.5 s.
const music = [
  { id: 'uneasy', t: 0, len: 22, fin: 0.5, fout: 3.5, vol: 0.55 },
  { id: 'tense', t: S.problem.startSec - 1.5, len: 18, fin: 1.5, fout: 3, vol: 0.55 },
  { id: 'warm', t: S.reveal.startSec - 1.5, len: 80, fin: 2, fout: 3.5, vol: 0.5 },
  { id: 'danger', t: S.hero.startSec - 1.5, len: 20, fin: 1.5, fout: 3.5, vol: 0.6, shape: { low: 0.22, until: tl.T.hero.mismatch - 0.4 + 1.5, ramp: 1.0 } },
  { id: 'resolve', t: S.proof.startSec - 1.5, len: 50, fin: 2, fout: Math.min(3, 2.5), vol: 0.5 },
];

// ---- build the filter graph
const inputs = [];
const parts = [];
const addInput = (file) => { inputs.push('-i', file); return inputs.length / 2 - 1; };

const voLabels = [];
for (const id of Object.keys(timing.segments)) {
  const sc = timing.segments[id].scene;
  const idx = addInput(A('vo', timing.segments[id].file));
  const ms = Math.round(g(sc, S[sc].segs[id].at) * 1000);
  parts.push(`[${idx}:a]aresample=48000,pan=stereo|c0=c0|c1=c0,adelay=${ms}|${ms},volume=1.0[vo_${id}]`);
  voLabels.push(`[vo_${id}]`);
}
parts.push(`${voLabels.join('')}amix=inputs=${voLabels.length}:normalize=0:duration=longest,apad=whole_dur=${total}[voall]`);
parts.push('[voall]asplit=2[vo][vosc]');

const mLabels = [];
for (const m of music) {
  const idx = addInput(A('music', `${m.id}.mp3`));
  const ms = Math.round(m.t * 1000);
  const len = Math.min(m.len, total - m.t);
  const fout = Math.min(m.fout, len);
  let vol = `volume=${m.vol}`;
  if (m.shape) vol = `volume='${m.vol}*(${m.shape.low}+${1 - m.shape.low}*clip((t-${(m.shape.until - m.t).toFixed(2)})/${m.shape.ramp},0,1))':eval=frame`;
  parts.push(`[${idx}:a]aresample=48000,pan=stereo|c0=c0|c1=c1,atrim=0:${len.toFixed(2)},asetpts=PTS-STARTPTS,${vol},afade=t=in:st=0:d=${m.fin},afade=t=out:st=${(len - fout).toFixed(2)}:d=${fout.toFixed(2)},adelay=${ms}|${ms}[mu_${m.id}]`);
  mLabels.push(`[mu_${m.id}]`);
}
parts.push(`${mLabels.join('')}amix=inputs=${mLabels.length}:normalize=0:duration=longest,apad=whole_dur=${total}[musicraw]`);
// duck the music under the narration
parts.push('[musicraw][vosc]sidechaincompress=threshold=0.02:ratio=7:attack=25:release=450:makeup=1[music]');

const sLabels = [];
cues.sort((a, b) => a.t - b.t).forEach((c, i) => {
  const file = A('sfx', `${c.name}.mp3`);
  if (!fs.existsSync(file)) return;
  const idx = addInput(file);
  const ms = Math.max(0, Math.round(c.t * 1000));
  const tempo = c.tempo ? `,atempo=${c.tempo}` : '';
  const trim = c.dur ? `,atrim=0:${c.dur},afade=t=out:st=${Math.max(0, c.dur - 0.25)}:d=0.25` : '';
  parts.push(`[${idx}:a]aresample=48000,pan=stereo|c0=c0|c1=c0${tempo}${trim},volume=${(c.gain * 0.8).toFixed(2)},adelay=${ms}|${ms}[sx${i}]`);
  sLabels.push(`[sx${i}]`);
});
parts.push(`${sLabels.join('')}amix=inputs=${sLabels.length}:normalize=0:duration=longest,apad=whole_dur=${total}[sfx]`);

parts.push(`[vo][music][sfx]amix=inputs=3:normalize=0:duration=first,atrim=0:${total.toFixed(3)},alimiter=limit=0.95[pre]`);
parts.push('[pre]loudnorm=I=-15.2:TP=-1.5:LRA=11[out]');

fs.mkdirSync(path.join(root, 'out'), { recursive: true });
const script = path.join(root, 'cache', 'mix-filter.txt');
fs.writeFileSync(script, parts.join(';\n'));
const wav = path.join(root, 'out', 'mix.wav');
let r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-/filter_complex', script, '-map', '[out]', '-ar', '48000', '-ac', '2', wav], { stdio: 'inherit' });
if (r.status !== 0) process.exit(1);
console.log(`mix.wav ${total.toFixed(1)}s, ${inputs.length / 2} inputs, ${cues.length} sfx cues`);

const silent = path.join(root, 'out', 'video-silent.mp4');
if (fs.existsSync(silent)) {
  const final = path.join(root, 'out', 'final.mp4');
  r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', silent, '-i', wav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-shortest', final], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(1);
  console.log('wrote', final);
}
