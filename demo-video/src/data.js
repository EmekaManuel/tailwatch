import timing from './vo-timing.json';
import dash from '../assets/clips/dash.json';
import lending from '../assets/clips/lending.json';
import proof from '../assets/clips/proof.json';
import hero from '../assets/clips/hero.json';
import watch from '../assets/clips/watch.json';
import { buildTimeline } from './timeline.mjs';

export const meta = { dash, lending, proof, hero, watch };
export const tl = buildTimeline(timing, meta);

// Box helper: a logged box with this label in a clip (CSS px, viewport-relative at that moment).
export const box = (clip, label, nth = -1) => {
  const list = meta[clip].events.filter((e) => e.type === 'box' && e.label === label);
  const e = nth < 0 ? list[list.length + nth] : list[nth];
  if (!e) throw new Error(`no box ${label} in ${clip}`);
  return { x: e.x, y: e.y, w: e.w, h: e.h };
};
export const union = (a, b) => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
