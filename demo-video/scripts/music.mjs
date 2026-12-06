// Five ElevenLabs Music cues: uneasy -> tense -> warm -> danger -> resolve. Instrumental only. Cached by prompt.
//   node scripts/music.mjs [cueName]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { post, credits, root } from './lib/eleven.mjs';

export const CUES = [
  { id: 'uneasy', sec: 22, prompt: 'Sparse uneasy ambient underscore for a documentary cold open. Low drone, a slow detuned piano note, faint distant pulse, lots of space. No drums, no vocals, no melody hook. Cinematic, restrained.' },
  { id: 'tense', sec: 18, prompt: 'Tense cinematic underscore building slowly. Low synth pulse, ticking high-frequency percussion, rising string tension, dark and focused. No vocals, no lead melody.' },
  { id: 'warm', sec: 80, prompt: 'Warm modern electronic underscore for a product demo about clarity and discovery. Soft analog synth pads, gentle plucked arpeggio, light steady kick and soft hi-hat at medium tempo around 100 bpm, optimistic and confident, steady with little change. Instrumental only, no vocals.' },
  { id: 'danger', sec: 20, prompt: 'Short dark suspense cue: low brooding drone and slow heartbeat-like pulse, building tension, then a sudden dissonant swell and a hard drop to near silence at the end. Instrumental only, no vocals, cinematic.' },
  { id: 'resolve', sec: 50, prompt: 'Resolving uplifting electronic underscore. Warm synth pads, clean arpeggios, a steady soft beat, a sense of resolution and calm confidence growing to a clear final chord that rings out. Instrumental only, no vocals.' },
];
const dir = path.join(root, 'assets', 'audio', 'music');
fs.mkdirSync(dir, { recursive: true });
const only = process.argv[2];
const before = await credits();
for (const c of CUES.filter((c) => !only || c.id === only)) {
  const file = path.join(dir, `${c.id}.mp3`);
  const sig = crypto.createHash('sha1').update(c.prompt + c.sec).digest('hex').slice(0, 10);
  const stamp = path.join(dir, `${c.id}.${sig}.ok`);
  if (fs.existsSync(file) && fs.existsSync(stamp)) { console.log(c.id, 'cached'); continue; }
  const audio = await post('https://api.elevenlabs.io/v1/music', { prompt: c.prompt, music_length_ms: c.sec * 1000, force_instrumental: true }, { json: false });
  fs.writeFileSync(file, audio);
  fs.writeFileSync(stamp, '');
  console.log(c.id, `${(audio.length / 1024).toFixed(0)} KB`);
}
const after = await credits();
console.log('credits used this run:', after.used - before.used, `(${after.used}/${after.limit})`);
