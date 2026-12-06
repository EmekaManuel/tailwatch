// One source of truth for timing. Used by the Remotion scenes (browser) and by the audio mixer (Node).
// Scene lengths are driven by the narration: each scene is as long as its lines plus the plan below.
export const FPS = 30;
export const ORDER = ['cold', 'problem', 'reveal', 'scan', 'flag', 'watch', 'hero', 'proof', 'hood', 'close'];

// lead = silence before the first line; gap = between lines; tail = after the last line;
// at = pin a line to a local time; min = the scene is at least this long (seconds).
const PLAN = {
  cold: { lead: 0.7, gap: 0.45, tail: 0.9 },
  problem: { lead: 0.6, gap: 0.4, tail: 0.8 },
  reveal: { lead: 1.1, gap: 0.35, tail: 1.3 },
  scan: { lead: 0.3, gap: 0.35, tail: 0.6, min: 21.4 },
  flag: { lead: 0.3, gap: 0.35, tail: 0.7 },
  watch: { lead: 0.3, gap: 0.35, tail: 0.7, at: { w2: 7.9 } },
  hero: { lead: 0.5, tail: 0.9, at: { h2: 13.5 } },
  proof: { lead: 0.4, tail: 0.9, at: { l2: 17.1 }, min: 21.4 },
  hood: { lead: 0.6, gap: 0.4, tail: 0.9 },
  close: { lead: 0.9, tail: 4.2 },
};

// Which stretches of each real recording a scene shows (src = seconds in the clip, at = local seconds, rate = playback).
export const CLIPS = {
  scan: [{ name: 'dash', src: [0.4, 22.2], at: 0, rate: 1 }],
  flag: [{ name: 'lending', src: [4.9, 23.8], at: 0, rate: 1 }],
  watch: [
    { name: 'proof', src: [11.2, 17.0], at: 0, rate: 1 },
    { name: 'proof', src: [18.2, 20.2], at: 5.8, rate: 1 },
    { name: 'watch', src: [3.3, 11.9], at: 7.6, rate: 1 },
  ],
  hero: [{ name: 'hero', src: [0.3, 17.2], at: 0, rate: 1 }],
  proof: [
    { name: 'proof', src: [1.4, 9.6], at: 0, rate: 1 },
    { name: 'proof', src: [11.4, 13.2], at: 8.2, rate: 1 },
    { name: 'proof', src: [13.2, 18.0], at: 10.0, rate: 3 },
    { name: 'proof', src: [18.0, 20.2], at: 11.6, rate: 1 },
    { name: 'proof', src: [22.0, 24.6], at: 13.8, rate: 1 },
    { name: 'proof', src: [27.0, 31.5], at: 16.4, rate: 1 },
  ],
};

export function buildTimeline(timing, clipMeta = {}) {
  const scenes = {};
  let cursor = 0;
  for (const id of ORDER) {
    const plan = PLAN[id] ?? {};
    const segIds = Object.keys(timing.segments).filter((s) => timing.segments[s].scene === id);
    const segs = {};
    let t = plan.lead ?? 0.5;
    let end = t;
    for (const sid of segIds) {
      const seg = timing.segments[sid];
      const at = plan.at?.[sid] ?? t;
      segs[sid] = { id: sid, at, dur: seg.duration, end: at + seg.duration, file: seg.file, text: seg.text, words: seg.words.map((w) => ({ ...w, t: at + w.start, tEnd: at + w.end })) };
      t = at + seg.duration + (plan.gap ?? 0.35);
      end = Math.max(end, at + seg.duration);
    }
    const dur = Math.max(end + (plan.tail ?? 0.8), plan.min ?? 0);
    const frames = Math.ceil(dur * FPS);
    scenes[id] = { id, start: cursor, startSec: cursor / FPS, frames, dur: frames / FPS, segs, clips: CLIPS[id] ?? [] };
    cursor += frames;
  }
  const word = (scene, seg, find) => {
    const s = scenes[scene].segs[seg];
    const i = typeof find === 'number' ? find : s.words.findIndex((w) => find.test(w.w));
    if (i < 0) throw new Error(`word ${find} not in ${seg}`);
    return s.words[i].t;
  };
  const clipEvents = (name) => clipMeta[name]?.events ?? [];
  // local scene time at which a clip event (source time) is on screen, or null if that stretch is not shown
  const clipTime = (scene, name, srcT) => {
    for (const c of scenes[scene].clips) {
      if (c.name === name && srcT >= c.src[0] && srcT <= c.src[1]) return c.at + (srcT - c.src[0]) / c.rate;
    }
    return null;
  };
  const evt = (scene, name, type, label) => {
    const e = clipEvents(name).find((x) => x.type === type && (label == null || x.label === label));
    return e ? clipTime(scene, name, e.t) : null;
  };

  // Key moments in local scene seconds, shared by visuals and sound.
  const T = {
    hero: {
      click1: evt('hero', 'hero', 'click'),
      match: evt('hero', 'hero', 'mark', 'match'),
      tamper: evt('hero', 'hero', 'mark', 'tamper'),
      mismatch: evt('hero', 'hero', 'mark', 'mismatch'),
    },
    proof: {
      scan: 1.2,
      flag: evt('proof', 'proof', 'click', 'Open Lending'),
      investigate: evt('proof', 'proof', 'click', 'Save'),
      watch: evt('proof', 'proof', 'mark', 'watch') ?? 14.4,
      verify: evt('proof', 'proof', 'mark', 'verified'),
    },
  };
  // Sound cues: global seconds.
  const cues = [];
  const add = (scene, local, name, gain = 1) => local != null && cues.push({ t: scenes[scene].startSec + local, name, gain, scene });
  for (const scene of ['flag', 'watch', 'hero', 'proof', 'scan']) {
    for (const c of scenes[scene].clips) {
      for (const e of clipEvents(c.name).filter((x) => x.type === 'click' && x.t >= c.src[0] && x.t <= c.src[1])) add(scene, c.at + (e.t - c.src[0]) / c.rate, 'click', 0.9);
    }
  }
  return { scenes, total: cursor, word, clipTime, evt, T, cues, add, FPS };
}
