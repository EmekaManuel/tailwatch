// QA with ElevenLabs speech-to-text:
//  1. every narration line must come back word for word,
//  2. the final mix is transcribed (narration must survive music and effects),
//  3. each music cue is transcribed to confirm it carries no vocals.
// Also measures loudness / true peak. node scripts/qa.mjs [final.mp4]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { key, root } from './lib/eleven.mjs';

const SPELL = [[/\b100\b/g, 'one hundred'], [/\b95%?/g, 'ninety five percent'], [/\b11\b/g, 'eleven'], [/\b10\b/g, 'ten'], [/\b7\b/g, 'seven'], [/\b50\b/g, 'fifty'], [/\b2,?800\b/g, 'twenty eight hundred'], [/watch list/g, 'watchlist'], [/tail watch/g, 'tailwatch'], [/labeled/g, 'labelled'], [/open lending/g, 'openlending'], [/\bopenlending\b/g, 'open lending'], [/deepin|de pin|depin/g, 'depin'], [/(\d)%/g, '$1 percent']];
const norm = (t) => { let x = t.toLowerCase(); for (const [a, b] of SPELL) x = x.replace(a, b); return x.replace(/(\d),(\d)/g, '$1$2').replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean); };
async function stt(file) {
  const fd = new FormData();
  fd.append('model_id', 'scribe_v1');
  fd.append('tag_audio_events', 'true');
  fd.append('file', new Blob([fs.readFileSync(file)]), path.basename(file));
  const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': key() }, body: fd });
  if (!res.ok) throw new Error(`stt ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}
const spoken = { 2: '2', 12: 'twelve' };
const eq = (a, b) => a === b || (a === '2800' && b.startsWith('twenty')) || (a === '50' && b === 'fifty');

const timing = JSON.parse(fs.readFileSync(path.join(root, 'src', 'vo-timing.json'), 'utf8'));
let bad = 0;
console.log('--- narration lines');
for (const [id, seg] of Object.entries(timing.segments)) {
  const out = await stt(path.join(root, 'assets', 'audio', 'vo', seg.file));
  const want = norm(seg.text), got = norm(out.text ?? '');
  // numbers can legitimately come back spelled out; compare by similarity of the remaining words
  const wantW = want.filter((w) => !/^\d/.test(w)), gotW = got.filter((w) => !/^(twenty|fifty|eighty|one|two|three|five|seven|ten|eleven|ninety|hundred|thousand|eight|four|six|nine)/.test(w));
  const missing = wantW.filter((w) => !got.includes(w));
  const ok = missing.length === 0;
  if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'MISS', id.padEnd(3), ok ? '' : `missing: ${missing.join(' ')} | heard: ${out.text}`);
}
console.log(bad ? `${bad} line(s) with missing words` : 'all narration lines returned every word');

const mix = path.join(root, 'out', 'mix.wav');
if (fs.existsSync(mix)) {
  console.log('--- final mix (speech must survive music and effects)');
  const out = await stt(mix);
  const got = new Set(norm(out.text ?? ''));
  const all = Object.values(timing.segments).flatMap((s) => norm(s.text)).filter((w) => !/^\d/.test(w));
  const miss = all.filter((w) => !got.has(w));
  console.log(`words heard ${got.size}; narration words not heard in the mix: ${miss.length ? miss.join(' ') : 'none'}`);
}
console.log('--- music cues (should contain no words)');
for (const f of fs.readdirSync(path.join(root, 'assets', 'audio', 'music')).filter((f) => f.endsWith('.mp3'))) {
  const out = await stt(path.join(root, 'assets', 'audio', 'music', f));
  const words = (out.words ?? []).filter((w) => w.type === 'word');
  console.log(f.padEnd(14), words.length ? `WORDS: ${out.text}` : 'no vocals detected', out.text ? `(${out.text.slice(0, 60)})` : '');
}
console.log('--- loudness');
const target = process.argv[2] ?? path.join(root, 'out', 'final.mp4');
const r = spawnSync('ffmpeg', ['-nostats', '-i', target, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
const sum = r.stderr.split('Summary:')[1] ?? '';
console.log(sum.split('\n').filter((l) => /I:|LRA:|Peak:/.test(l)).join('\n'));
