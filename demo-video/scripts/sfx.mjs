// ElevenLabs sound effects (text-to-sound), cached. node scripts/sfx.mjs
import fs from 'node:fs';
import path from 'node:path';
import { post, root } from './lib/eleven.mjs';
export const SFX = [
  { id: 'click', sec: 0.5, text: 'single soft mouse click on a trackpad, clean, dry, close microphone' },
  { id: 'type', sec: 2.5, text: 'fast keyboard typing on a laptop, a short burst of soft key presses, dry' },
  { id: 'pop', sec: 0.6, text: 'soft rounded UI pop notification, short, gentle' },
  { id: 'tick', sec: 0.5, text: 'short crisp UI tick, a tiny bright blip' },
  { id: 'whoosh', sec: 1.2, text: 'smooth airy whoosh transition, medium speed, no music' },
  { id: 'impact', sec: 2.5, text: 'deep cinematic low impact hit with a short sub-bass tail, no music' },
  { id: 'glitch', sec: 1.0, text: 'short digital glitch stutter, data corruption, bit-crushed burst' },
  { id: 'chime', sec: 2.0, text: 'clean bright success chime, two ascending glassy notes, short tail' },
  { id: 'lock', sec: 1.0, text: 'heavy metal lock click clunk, satisfying mechanical latch, dry' },
  { id: 'danger', sec: 2.0, text: 'dissonant low alarm stab, a short sharp warning hit, dark synth, no music' },
];
const dir = path.join(root, 'assets', 'audio', 'sfx');
fs.mkdirSync(dir, { recursive: true });
for (const s of SFX) {
  const file = path.join(dir, `${s.id}.mp3`);
  if (fs.existsSync(file)) { console.log(s.id, 'cached'); continue; }
  const audio = await post('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128', { text: s.text, duration_seconds: s.sec, prompt_influence: 0.6 }, { json: false });
  fs.writeFileSync(file, audio);
  console.log(s.id, `${(audio.length / 1024).toFixed(0)} KB`);
}
