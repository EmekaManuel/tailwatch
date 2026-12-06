import React from 'react';
import { AbsoluteFill, Freeze, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, delayRender, continueRender } from 'remotion';
import { C, FONT, MONO, K, GRAD } from './theme.js';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const lerp = (a, b, t) => a + (b - a) * t;
/** seconds since `t0` (local scene seconds) as 0..1 over `dur` */
export const prog = (sec, t0, dur = 0.5) => clamp((sec - t0) / dur);
export const useSec = () => useCurrentFrame() / useVideoConfig().fps;

export function useFonts() {
  const [handle] = React.useState(() => delayRender('fonts'));
  React.useEffect(() => {
    const faces = [
      new FontFace('Geist', `url(${staticFile('fonts/Geist-Variable.woff2')})`, { weight: '100 900' }),
      new FontFace('Geist Mono', `url(${staticFile('fonts/GeistMono-Variable.woff2')})`, { weight: '100 900' }),
    ];
    Promise.all(faces.map((f) => f.load())).then((l) => { l.forEach((f) => document.fonts.add(f)); continueRender(handle); }).catch(() => continueRender(handle));
  }, [handle]);
}

/* ---------- backgrounds ---------- */
export const Backdrop = ({ glow = 1, hue = 0 }) => (
  <AbsoluteFill style={{ background: C.bg }}>
    <AbsoluteFill style={{ background: `radial-gradient(900px 600px at 18% 12%, rgba(153,69,255,${0.16 * glow}), transparent 70%), radial-gradient(900px 600px at 86% 92%, rgba(20,241,149,${0.12 * glow}), transparent 70%)`, filter: `hue-rotate(${hue}deg)` }} />
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%)' }} />
  </AbsoluteFill>
);

/* ---------- real footage ---------- */
// Each piece plays a stretch of a real recording; the picture is held until the next piece (or scene end).
export const Footage = ({ clips, sceneFrames }) => {
  const { fps } = useVideoConfig();
  return clips.map((c, i) => {
    const from = Math.round(c.at * fps);
    const dur = Math.max(1, Math.round(((c.src[1] - c.src[0]) / c.rate) * fps));
    const nextFrom = i + 1 < clips.length ? Math.round(clips[i + 1].at * fps) : sceneFrames;
    const style = { position: 'absolute', left: 0, top: 0, width: 1920, height: 1080 };
    const startFrom = Math.round(c.src[0] * fps);
    return (
      <React.Fragment key={i}>
        <Sequence from={from} durationInFrames={dur} layout="none">
          <OffthreadVideo src={staticFile(`clips/${c.name}.mp4`)} startFrom={startFrom} playbackRate={c.rate} muted style={style} />
        </Sequence>
        {nextFrom > from + dur && (
          <Sequence from={from + dur} durationInFrames={nextFrom - from - dur} layout="none">
            <Freeze frame={Math.round(dur * c.rate) - 1}>
              <OffthreadVideo src={staticFile(`clips/${c.name}.mp4`)} startFrom={startFrom} muted style={style} />
            </Freeze>
          </Sequence>
        )}
      </React.Fragment>
    );
  });
};

/* ---------- camera ---------- */
const boxState = (box, pad = 60, max = 2.2) => {
  if (!box) return { s: 1, cx: 960, cy: 540 };
  const w = (box.w + pad * 2) * K, h = (box.h + pad * 2) * K;
  const s = clamp(Math.min(1920 / w, 1080 / h), 1, max);
  const cx = clamp((box.x + box.w / 2) * K, 960 / s, 1920 - 960 / s);
  const cy = clamp((box.y + box.h / 2) * K, 540 / s, 1080 - 540 / s);
  return { s, cx, cy };
};
/** keys: [{t, box|null, dur, pad}] -- at t the camera starts moving to box over dur seconds and holds. */
export const Camera = ({ keys = [], children }) => {
  const sec = useSec();
  let cur = { s: 1, cx: 960, cy: 540 };
  for (const k of keys) {
    const next = boxState(k.box, k.pad, k.max);
    if (sec < k.t) break;
    const p = easeInOut(prog(sec, k.t, k.dur ?? 1));
    cur = { s: lerp(cur.s, next.s, p), cx: lerp(cur.cx, next.cx, p), cy: lerp(cur.cy, next.cy, p) };
    if (p < 1) break;
    cur = next;
  }
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, transformOrigin: '0 0', transform: `translate(960px,540px) scale(${cur.s}) translate(${-cur.cx}px,${-cur.cy}px)` }}>{children}</div>
    </AbsoluteFill>
  );
};

/** dims everything except a real UI box (clip CSS px). Lives inside the camera. */
export const Spotlight = ({ spots = [] }) => {
  const sec = useSec();
  return spots.map((s, i) => {
    const a = Math.min(prog(sec, s.t0, 0.35), 1 - prog(sec, s.t1 - 0.35, 0.35));
    if (a <= 0) return null;
    const pad = s.pad ?? 8;
    return (
      <div key={i} style={{ position: 'absolute', left: s.box.x * K - pad, top: s.box.y * K - pad, width: s.box.w * K + pad * 2, height: s.box.h * K + pad * 2, borderRadius: 18, opacity: a, boxShadow: `0 0 0 3000px rgba(4,5,9,${0.66 * a}), 0 0 0 2px ${s.color ?? C.green}, 0 0 40px ${s.color ?? C.green}55`, pointerEvents: 'none' }} />
    );
  });
};

/** Cursor + click ripples from the recorder's event log; lives inside the camera. */
export const Cursor = ({ clips, meta }) => {
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const sec = frame / fps;
  const piece = clips.find((c) => sec >= c.at && sec < c.at + (c.src[1] - c.src[0]) / c.rate);
  if (!piece) return null;
  const srcT = piece.src[0] + (sec - piece.at) * piece.rate;
  const ev = meta[piece.name]?.events ?? [];
  let pos = null;
  for (let i = 0; i < ev.length; i++) { const e = ev[i]; if (e.t > srcT) break; if (e.type === 'move') pos = e; }
  const clicks = ev.filter((e) => e.type === 'click' && srcT - e.t >= 0 && srcT - e.t < 0.7);
  if (!pos) return null;
  return (
    <>
      {clicks.map((c, i) => {
        const p = (srcT - c.t) / 0.7;
        return <div key={i} style={{ position: 'absolute', left: c.x * K - 40, top: c.y * K - 40, width: 80, height: 80, borderRadius: 80, border: `3px solid ${C.green}`, opacity: 1 - p, transform: `scale(${0.3 + p * 1.1})`, background: `rgba(20,241,149,${0.18 * (1 - p)})` }} />;
      })}
      <svg width="34" height="34" viewBox="0 0 24 24" style={{ position: 'absolute', left: pos.x * K - 4, top: pos.y * K - 3, filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.6))' }}>
        <path d="M5 3l14 8-6.2 1.6L9.6 19z" fill="#fff" stroke="#0b0d12" strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
    </>
  );
};

/* ---------- cards, tags, text ---------- */
export const Pop = ({ t0, t1 = 1e9, children, style, from = 'up', dur = 0.5 }) => {
  const sec = useSec();
  const { fps } = useVideoConfig();
  const inP = spring({ frame: Math.max(0, sec - t0) * fps, fps, config: { damping: 16, stiffness: 140 } });
  const out = 1 - prog(sec, t1 - 0.3, 0.3);
  if (sec < t0 || out <= 0) return null;
  const dy = from === 'up' ? (1 - inP) * 26 : from === 'down' ? (inP - 1) * 26 : 0;
  const dx = from === 'left' ? (inP - 1) * 40 : from === 'right' ? (1 - inP) * 40 : 0;
  return <div style={{ position: 'absolute', opacity: clamp(inP) * out, transform: `translate(${dx}px,${dy}px) scale(${0.96 + 0.04 * inP})`, ...style }}>{children}</div>;
};

export const Card = ({ children, style, accent }) => (
  <div style={{ background: 'rgba(12,14,22,0.88)', border: `1px solid ${accent ? accent + '88' : C.line}`, borderRadius: 22, padding: '22px 26px', boxShadow: '0 20px 60px rgba(0,0,0,.5)', backdropFilter: 'blur(14px)', fontFamily: FONT, color: C.text, ...style }}>{children}</div>
);

export const Callout = ({ t0, t1, x, y, w = 460, title, body, tone = C.green, kicker, from }) => (
  <Pop t0={t0} t1={t1} from={from} style={{ left: x, top: y, width: w }}>
    <Card accent={tone}>
      {kicker && <div style={{ fontSize: 17, letterSpacing: 2.4, textTransform: 'uppercase', color: tone, fontWeight: 600, marginBottom: 8 }}>{kicker}</div>}
      <div style={{ fontSize: 34, fontWeight: 600, lineHeight: 1.15, letterSpacing: -0.5 }}>{title}</div>
      {body && <div style={{ fontSize: 24, color: C.muted, marginTop: 8, lineHeight: 1.35 }}>{body}</div>}
    </Card>
  </Pop>
);

const TAGS = {
  live: { label: 'LIVE DATA', color: C.green },
  sample: { label: 'SAMPLE DATA, not real market data', color: C.sample },
  dramatised: { label: 'DRAMATISED · fictional character', color: C.amber },
  devnet: { label: 'SOLANA DEVNET', color: C.purple },
  recording: { label: 'REAL SCREEN RECORDING', color: C.blue },
};
/** Honest tags. items: [{kind, t0, t1, text}] stacked top-left. */
export const Tags = ({ items = [] }) => {
  const sec = useSec();
  const active = items.filter((i) => sec >= i.t0 && sec < (i.t1 ?? 1e9));
  return (
    <div style={{ position: 'absolute', left: 36, top: 30, display: 'flex', flexDirection: 'column', gap: 10, zIndex: 50 }}>
      {active.map((i, k) => {
        const t = TAGS[i.kind];
        return (
          <div key={i.kind + k} style={{ opacity: easeOut(prog(sec, i.t0, 0.4)), display: 'inline-flex', alignItems: 'center', gap: 10, alignSelf: 'flex-start', padding: '9px 16px', borderRadius: 999, background: 'rgba(8,10,16,0.82)', border: `1.5px solid ${t.color}99`, color: t.color, fontFamily: MONO, fontSize: 19, fontWeight: 600, letterSpacing: 0.6 }}>
            <span style={{ width: 10, height: 10, borderRadius: 10, background: t.color, boxShadow: `0 0 12px ${t.color}` }} />
            {i.text ?? t.label}
          </div>
        );
      })}
    </div>
  );
};

/** Attribution band. ranges: [{t0,t1,kind:'live'|'sample'}] -- sponsor credit only ever sits on real CoinGecko data. */
export const Band = ({ ranges = [] }) => {
  const sec = useSec();
  const r = ranges.find((x) => sec >= x.t0 && sec < (x.t1 ?? 1e9));
  if (!r) return null;
  const sample = r.kind === 'sample';
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 46, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 36px', background: sample ? 'rgba(250,204,21,0.94)' : 'rgba(6,8,13,0.92)', borderTop: `1px solid ${sample ? '#facc15' : C.line}`, fontFamily: FONT, fontSize: 19, color: sample ? '#1a1400' : C.muted, zIndex: 60 }}>
      {sample ? (
        <><strong style={{ letterSpacing: 0.4 }}>SAMPLE DATA, not real market data</strong><span>Synthetic tokens and numbers, for demonstration only</span></>
      ) : (
        <><span>Market signals from CoinGecko API are indicators, not proof of on-chain activity or project health.</span><strong style={{ color: C.text }}>Data by CoinGecko API</strong></>
      )}
    </div>
  );
};

/* ---------- typed API card ---------- */
const tok = (line) => {
  const out = [];
  const re = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?)|([{}\[\],])|(\s+)|([^\s"{}\[\],]+)/g;
  let m;
  while ((m = re.exec(line))) {
    if (m[1]) out.push({ t: m[1], c: m[2] ? '#c4a7ff' : C.green }, ...(m[2] ? [{ t: m[2], c: C.dim }] : []));
    else if (m[3]) out.push({ t: m[3], c: C.amber });
    else if (m[4]) out.push({ t: m[4], c: C.dim });
    else out.push({ t: m[0], c: C.text });
  }
  return out;
};
export const ApiCard = ({ t0, t1, x, y, w = 640, request, lines, cps = 70, note }) => {
  const sec = useSec();
  let budget = Math.max(0, Math.floor((sec - t0 - 0.35) * cps));
  return (
    <Pop t0={t0} t1={t1} from="right" style={{ left: x, top: y, width: w }}>
      <Card style={{ padding: 0, overflow: 'hidden', borderRadius: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 18px', background: 'rgba(255,255,255,0.05)', borderBottom: `1px solid ${C.line}`, fontFamily: MONO, fontSize: 19 }}>
          <span style={{ color: C.green, fontWeight: 700 }}>GET</span><span>{request}</span>
          <span style={{ marginLeft: 'auto', color: C.green, fontSize: 16 }}>200 OK · real response</span>
        </div>
        <pre style={{ margin: 0, padding: '16px 20px', fontFamily: MONO, fontSize: 21, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
          {lines.map((ln, i) => {
            const parts = tok(ln);
            const total = parts.reduce((a, p) => a + p.t.length, 0);
            const take = Math.min(total, budget);
            budget -= take;
            let left = take;
            return (
              <div key={i} style={{ minHeight: 31 }}>
                {parts.map((p, k) => { const n = Math.min(p.t.length, left); left -= n; return n > 0 ? <span key={k} style={{ color: p.c }}>{p.t.slice(0, n)}</span> : null; })}
              </div>
            );
          })}
        </pre>
        {note && <div style={{ padding: '10px 20px 14px', fontFamily: FONT, fontSize: 17, color: C.muted, borderTop: `1px solid ${C.line}` }}>{note}</div>}
      </Card>
    </Pop>
  );
};

/* ---------- kinetic words keyed to narration ---------- */
export const Kinetic = ({ words, size = 84, weight = 600, color = C.text, hi = [], hiColor = C.green, style, lineHeight = 1.08, align = 'left', offset = 0 }) => {
  const sec = useSec();
  const isHi = (w) => hi.some((r) => r.test(w));
  return (
    <div style={{ fontFamily: FONT, fontSize: size, fontWeight: weight, letterSpacing: -size * 0.025, lineHeight, color, textAlign: align, ...style }}>
      {words.map((w, i) => {
        const p = easeOut(prog(sec, w.t - 0.08 + offset, 0.28));
        return (
          <span key={i} style={{ display: 'inline-block', marginRight: size * 0.26, opacity: p, transform: `translateY(${(1 - p) * 0.35 * size}px)`, color: isHi(w.w) ? hiColor : undefined, filter: `blur(${(1 - p) * 6}px)` }}>{w.w}</span>
        );
      })}
    </div>
  );
};

export const Fade = ({ children, inF = 6, outF = 0 }) => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const a = Math.min(inF ? clamp(f / inF) : 1, outF ? clamp((durationInFrames - f) / outF) : 1);
  return <AbsoluteFill style={{ opacity: a }}>{children}</AbsoluteFill>;
};

export const Mark = ({ size = 120, style }) => (
  <img src={staticFile('brand/tailwatch-mark.png')} width={size} height={size} style={{ display: 'block', ...style }} />
);
