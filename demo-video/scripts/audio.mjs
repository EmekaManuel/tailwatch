// Narration via ElevenLabs text-to-speech with timestamps. One cached call per line.
//   node scripts/audio.mjs            -> assets/audio/vo/<id>.mp3 and src/vo-timing.json
// The key is read from demo-video/.env and never printed.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = Object.fromEntries(fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/).map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim().replace(/^["']|["']$/g, '')]));
const KEY = env.ELEVENLABS_API_KEY;
if (!KEY) throw new Error('ELEVENLABS_API_KEY missing from demo-video/.env');

const vo = JSON.parse(fs.readFileSync(path.join(root, 'src', 'vo.json'), 'utf8'));
const dir = path.join(root, 'assets', 'audio', 'vo');
const cacheDir = path.join(root, 'cache', 'vo');
fs.mkdirSync(dir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });

const timing = { voice: vo.voice.name, segments: {} };
let chars = 0;
for (const scene of vo.scenes) {
  for (const seg of scene.segments) {
    const key = crypto.createHash('sha1').update(JSON.stringify([seg.text, vo.voice])).digest('hex').slice(0, 16);
    const cached = path.join(cacheDir, `${key}.json`);
    let body;
    if (fs.existsSync(cached)) body = JSON.parse(fs.readFileSync(cached, 'utf8'));
    else {
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${vo.voice.id}/with-timestamps?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: { 'xi-api-key': KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ text: seg.text, model_id: vo.voice.model, voice_settings: { stability: vo.voice.stability, similarity_boost: vo.voice.similarity, style: vo.voice.style, use_speaker_boost: true } }),
      });
      if (!res.ok) throw new Error(`${seg.id}: ElevenLabs ${res.status} ${(await res.text()).slice(0, 200)}`);
      body = await res.json();
      fs.writeFileSync(cached, JSON.stringify(body));
      chars += seg.text.length;
    }
    const mp3 = path.join(dir, `${seg.id}.mp3`);
    fs.writeFileSync(mp3, Buffer.from(body.audio_base64, 'base64'));
    // characters -> words
    const a = body.alignment ?? body.normalized_alignment;
    const words = [];
    let cur = null;
    a.characters.forEach((ch, i) => {
      if (/\s/.test(ch)) { cur = null; return; }
      if (!cur) { cur = { w: '', start: a.character_start_times_seconds[i], end: 0 }; words.push(cur); }
      cur.w += ch;
      cur.end = a.character_end_times_seconds[i];
    });
    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp3], { encoding: 'utf8' });
    timing.segments[seg.id] = { scene: scene.id, text: seg.text, file: `${seg.id}.mp3`, duration: +parseFloat(probe.stdout).toFixed(3), words };
    console.log(seg.id.padEnd(4), timing.segments[seg.id].duration.toFixed(2) + 's', words.length + ' words');
  }
}
fs.writeFileSync(path.join(root, 'src', 'vo-timing.json'), JSON.stringify(timing, null, 1));
console.log(`new characters billed this run: ${chars}`);
