import fs from 'node:fs';
import path from 'node:path';
// Remotion serves public/. Copy the recordings in (kept out of git) so scenes can reference clips/<name>.mp4.
export function prepare(root) {
  const src = path.join(root, 'assets', 'clips');
  const dst = path.join(root, 'public', 'clips');
  fs.mkdirSync(dst, { recursive: true });
  for (const f of fs.readdirSync(src).filter((f) => f.endsWith('.mp4'))) fs.copyFileSync(path.join(src, f), path.join(dst, f));
}
