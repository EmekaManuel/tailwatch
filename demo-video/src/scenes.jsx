import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig, random, interpolate } from 'remotion';
import { C, FONT, MONO, K, GRAD } from './theme.js';
import { Backdrop, Footage, Camera, Spotlight, Cursor, Pop, Card, Callout, Tags, Band, ApiCard, Kinetic, Fade, Mark, prog, easeOut, easeInOut, clamp, lerp, useSec } from './components.jsx';
import { tl, meta, box, union } from './data.js';

const words = (scene, seg) => tl.scenes[scene].segs[seg].words;
const W = (scene, seg, find) => tl.word(scene, seg, find);
const SNAP = '20261206T195723Z';

/* Generic scene made of real footage + camera + spotlights + callouts */
const UIScene = ({ id, cam = [], spots = [], tags = [], band = [], children }) => {
  const s = tl.scenes[id];
  return (
    <Fade inF={6}>
      <Backdrop />
      <Camera keys={cam}>
        <Footage clips={s.clips} sceneFrames={s.frames} />
        <Cursor clips={s.clips} meta={meta} />
        <Spotlight spots={spots} />
      </Camera>
      {children}
      <Tags items={tags} />
      <Band ranges={band} />
    </Fade>
  );
};

/* ---------- 1. cold open (dramatised) ---------- */
const SEGS = ['Memecoins', 'Pump.fun', 'DeFi', 'DEX & AMMs', 'Lending', 'Liquid staking', 'AI & agents', 'DePIN', 'Gaming', 'RWA', 'Infrastructure'];
const Spark = ({ w = 300, h = 90, seed = 1, flat = 0, color = C.green }) => {
  const pts = Array.from({ length: 24 }, (_, i) => {
    const wob = (random(`s${seed}${i}`) - 0.5) * 30;
    return [i * (w / 23), h * 0.55 - i * 0.9 + wob * (1 - flat) + (flat ? 0 : Math.sin(i / 3 + seed) * 8)];
  });
  return <svg width={w} height={h}><polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" /></svg>;
};
export const Cold = () => {
  const sec = useSec();
  const tCal = W('cold', 'c1', /Tomorrow/);
  const tPrice = W('cold', 'c2', /price/);
  const tTiles = W('cold', 'c3', /Eleven/);
  const tQuiet = W('cold', 'c3', /quiet/);
  const tGone = W('cold', 'c3', /gone/);
  const end = tl.scenes.cold.dur;
  const jitter = sec > tQuiet && sec < tQuiet + 0.5 ? (random(`j${Math.floor(sec * 30)}`) - 0.5) * 14 : 0;
  const black = prog(sec, end - 0.55, 0.12);
  return (
    <AbsoluteFill>
      <Backdrop glow={0.55} hue={-20} />
      <Pop t0={0.5} t1={tTiles - 0.2} from="left" style={{ left: 90, top: 760 }}>
        <Card style={{ display: 'flex', alignItems: 'center', gap: 20, padding: '18px 26px' }}>
          <div style={{ width: 68, height: 68, borderRadius: 68, background: GRAD, display: 'grid', placeItems: 'center', fontSize: 34, fontWeight: 700, color: '#08090c' }}>A</div>
          <div><div style={{ fontSize: 34, fontWeight: 600 }}>Amara</div><div style={{ fontSize: 22, color: C.muted }}>Grants lead, a Solana ecosystem fund</div></div>
        </Card>
      </Pop>
      <Pop t0={tCal} t1={tPrice} from="right" style={{ right: 110, top: 200 }}>
        <Card accent={C.amber} style={{ width: 520 }}>
          <div style={{ fontSize: 18, letterSpacing: 2.4, color: C.amber, fontWeight: 600 }}>GRANTS COMMITTEE</div>
          <div style={{ fontSize: 50, fontWeight: 600, marginTop: 8 }}>Tomorrow, 10:00</div>
          <div style={{ fontSize: 26, color: C.muted, marginTop: 8 }}>Decide where the next round goes</div>
        </Card>
      </Pop>
      <Pop t0={tPrice} t1={tTiles - 0.1} from="up" style={{ left: 560, top: 250, width: 800 }}>
        <Card style={{ padding: '30px 36px' }}>
          <div style={{ fontFamily: MONO, fontSize: 20, color: C.dim }}>price page · illustrative</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 24, marginTop: 14 }}>
            <div style={{ fontSize: 64, fontWeight: 600 }}>TOKEN-A</div><div style={{ fontSize: 56, fontFamily: MONO }}>$0.0412</div><div style={{ fontSize: 34, color: C.green }}>+2.1%</div>
          </div>
          <div style={{ marginTop: 18 }}><Spark w={730} h={150} seed={3} /></div>
          <div style={{ fontSize: 24, color: C.muted, marginTop: 10 }}>One token. One chart.</div>
        </Card>
      </Pop>
      {sec >= tTiles && (
        <div style={{ position: 'absolute', left: 150, top: 150, width: 1620, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 26, transform: `translate(${jitter}px,0)` }}>
          {SEGS.map((n, i) => {
            const t = tTiles + 0.15 + i * 0.2;
            const p = easeOut(prog(sec, t, 0.35));
            const isQuiet = n === 'Gaming';
            const q = isQuiet ? easeInOut(prog(sec, tQuiet, 0.6)) : 0;
            return (
              <div key={n} style={{ opacity: p * (1 - q * 0.65), transform: `scale(${0.85 + 0.15 * p})`, background: C.panel, border: `1.5px solid ${isQuiet && q > 0 ? C.red : C.line}`, borderRadius: 20, padding: '20px 24px', height: 190, boxShadow: isQuiet && q > 0 ? `0 0 ${60 * q}px ${C.red}66` : 'none' }}>
                <div style={{ fontFamily: FONT, fontSize: 30, fontWeight: 600, color: C.text }}>{n}</div>
                <div style={{ marginTop: 12 }}><Spark w={300} h={100} seed={i + 5} flat={q} color={isQuiet && q > 0.3 ? C.red : C.green} /></div>
              </div>
            );
          })}
        </div>
      )}
      <Pop t0={tGone} t1={end} from="up" style={{ left: 0, right: 0, bottom: 150, textAlign: 'center' }}>
        <div style={{ fontFamily: FONT, fontSize: 70, fontWeight: 600, color: C.red, letterSpacing: -1.5 }}>Volume: gone.</div>
      </Pop>
      <Tags items={[{ kind: 'dramatised', t0: 0.2 }]} />
      <AbsoluteFill style={{ background: '#000', opacity: black }} />
    </AbsoluteFill>
  );
};

/* ---------- 2. problem: three blind spots on a field of real tokens ---------- */
const DOTS = Array.from({ length: 2822 }, (_, i) => random(`d${i}`));
export const Problem = () => {
  const sec = useSec();
  const tOne = W('problem', 'p1', /one/);
  const t71 = W('problem', 'p2', /seven/);
  const tCheck = W('problem', 'p3', /nobody/);
  const quiet = easeOut(prog(sec, t71, 1.2));
  const count = Math.round(71 * quiet);
  const cols = 83;
  return (
    <Fade inF={0}>
      <Backdrop glow={0.7} hue={-10} />
      <div style={{ position: 'absolute', left: 130, top: 120, width: 1660 }}>
        <Kinetic words={words('problem', 'p1')} size={62} />
        <Kinetic words={words('problem', 'p2')} size={62} hi={[/seven/, /ten/, /2,800/]} hiColor={C.amber} style={{ marginTop: 4 }} />
      </div>
      <svg width={1300} height={Math.round(1300 * (Math.ceil(2822 / cols) * 20) / (cols * 20))} viewBox={`0 0 ${cols * 20} ${Math.ceil(2822 / cols) * 20}`} style={{ position: 'absolute', left: 130, top: 400 }}>
        {DOTS.map((r, i) => {
          const x = (i % cols) * 20 + 10, y = Math.floor(i / cols) * 20 + 10;
          const lit = i === 1411;
          const quietDot = r < 0.71;
          const fill = lit && sec < t71 ? '#fff' : quietDot ? lerpColor(quiet) : 'rgba(20,241,149,0.55)';
          const op = sec < tOne ? 0 : lit ? 1 : sec < t71 ? 0.22 : 0.9;
          return <circle key={i} cx={x} cy={y} r={lit && sec < t71 ? 9 : 5.2} fill={fill} opacity={op * clamp(prog(sec, 0.1 + (i % 83) * 0.004, 0.4) + 0.001)} />;
        })}
      </svg>
      <Pop t0={t71} from="up" style={{ left: 1480, top: 470, width: 340 }}>
        <Card accent={C.amber} style={{ padding: '18px 22px' }}>
          <div style={{ fontFamily: FONT, fontSize: 130, fontWeight: 700, lineHeight: 1, letterSpacing: -5, color: C.amber }}>{count}%</div>
          <div style={{ fontSize: 24, color: C.text, marginTop: 8, lineHeight: 1.3 }}>of 2,822 Solana tokens: almost no on-chain trading in 24h</div>
        </Card>
      </Pop>
      <Pop t0={tCheck} from="up" style={{ left: 130, top: 880 }}>
        <Card accent={C.red} style={{ padding: '20px 30px' }}>
          <span style={{ fontSize: 40, color: C.muted, textDecoration: 'line-through', textDecorationColor: C.red }}>“We flagged this early.”</span>
          <span style={{ fontSize: 40, marginLeft: 22, color: C.text }}>Can anyone check?</span>
        </Card>
      </Pop>
      <div style={{ position: 'absolute', left: 130, top: 350, display: 'flex', gap: 22, fontFamily: MONO, fontSize: 21, color: C.muted, opacity: prog(sec, tOne, 0.6) }}>
        <span>Each dot is one Solana token · snapshot {SNAP}</span>
      </div>
      <Tags items={[{ kind: 'live', t0: 0.4, text: 'LIVE DATA · snapshot 6 Dec 2026, 19:57 UTC' }]} />
      <Band ranges={[{ t0: 0, kind: 'live' }]} />
    </Fade>
  );
};
const lerpColor = (q) => `rgb(${Math.round(lerp(20, 251, q))},${Math.round(lerp(241, 191, q))},${Math.round(lerp(149, 36, q))})`;

/* ---------- 3. reveal ---------- */
export const Reveal = () => {
  const sec = useSec();
  const tName = 0.6;
  const rings = [0, 1, 2].map((i) => ((sec - tName) * 0.8 + i / 3) % 1);
  return (
    <Fade inF={0}>
      <Backdrop glow={1.3} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 150, display: 'flex', justifyContent: 'center' }}>
        <div style={{ position: 'relative', width: 230, height: 230, opacity: easeOut(prog(sec, tName, 0.5)), transform: `scale(${0.8 + 0.2 * easeOut(prog(sec, tName, 0.7))})` }}>
          {sec > tName + 0.6 && rings.map((p, i) => <div key={i} style={{ position: 'absolute', inset: 0, borderRadius: 60, border: `3px solid ${C.green}`, opacity: (1 - p) * 0.5, transform: `scale(${1 + p * 1.1})` }} />)}
          <Mark size={230} />
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 420, textAlign: 'center', fontFamily: FONT, fontSize: 170, fontWeight: 700, letterSpacing: -6, color: C.text, opacity: easeOut(prog(sec, tName + 0.3, 0.6)), transform: `translateY(${(1 - easeOut(prog(sec, tName + 0.3, 0.6))) * 30}px)` }}>Tailwatch</div>
      <div style={{ position: 'absolute', left: 260, right: 260, top: 640, textAlign: 'center' }}>
        <Kinetic words={words('reveal', 'r1').slice(3)} size={56} weight={500} color={C.muted} align="center" hi={[/smoke/, /detector/, /long/, /tail\./]} hiColor={C.text} />
      </div>
      <Pop t0={W('reveal', 'r2', /CoinGecko/)} from="up" style={{ left: 330, top: 800, width: 560 }}>
        <Card accent={C.green}><div style={{ fontSize: 17, letterSpacing: 2.4, color: C.green, fontWeight: 600 }}>THE DATA</div><div style={{ fontSize: 38, fontWeight: 600, marginTop: 6 }}>Data by CoinGecko API</div></Card>
      </Pop>
      <Pop t0={W('reveal', 'r2', /Solana/)} from="up" style={{ left: 1030, top: 800, width: 560 }}>
        <Card accent={C.purple}><div style={{ fontSize: 17, letterSpacing: 2.4, color: C.purple, fontWeight: 600 }}>THE RECEIPTS</div><div style={{ fontSize: 38, fontWeight: 600, marginTop: 6 }}>Every snapshot fingerprinted on Solana</div></Card>
      </Pop>
    </Fade>
  );
};

/* ---------- 4. scan ---------- */
export const Scan = () => {
  const heroT = union(box('dash', 'heroTitle'), box('dash', 'heroScore'));
  const hm = box('dash', 'heatmap');
  const lr = box('dash', 'lendingRow');
  const rd = box('dash', 'reading');
  return (
    <UIScene id="scan"
      cam={[{ t: 1.0, box: heroT, pad: 130, dur: 1.3 }, { t: 5.6, box: null, dur: 0.9 }, { t: 9.4, box: { x: hm.x, y: 90, w: hm.w, h: 330 }, pad: 30, dur: 1.2 }, { t: 14.5, box: null, dur: 0.8 }, { t: 18.6, box: rd, pad: 40, dur: 1.1 }]}
      spots={[{ t0: 11.0, t1: 15.4, box: lr, pad: 6, color: C.red }, { t0: 19.1, t1: 21.2, box: rd, pad: 8 }]}
      tags={[{ kind: 'recording', t0: 0.3 }, { kind: 'live', t0: 0.3, text: 'LIVE DATA · snapshot 6 Dec 2026, 19:57 UTC' }]}
      band={[{ t0: 0, kind: 'live' }]}>
      <Callout t0={W('scan', 's1', /eleven/)} t1={W('scan', 's1', /eleven/) + 4.5} x={1290} y={110} w={560} kicker="This snapshot" title="2,822 tokens · 11 segments" tone={C.green} />
      <ApiCard t0={1.2} t1={7.3} x={1180} y={730} w={690} request="/api/latest" cps={46}
        lines={['{ "snapshot": {', '    "id": "20261206T195723Z",', '    "ecosystem": {', '      "score": 50, "status": "Watch",', '      "tokenCount": 2822 } } }']} />
      <Callout t0={W('scan', 's2', /four/)} t1={W('scan', 's2', /four/) + 5.2} x={90} y={760} w={620} kicker="Four indicators" title="Value · Activity · Concentration · Depth" body="Weighted 30 / 30 / 20 / 20, from 12 measured components" />
      <Callout t0={W('scan', 's3', /Lending/)} t1={W('scan', 's3', /Lending/) + 5} x={1230} y={150} w={560} kicker="Weakest segment" title="Lending · 33 · Stressed" tone={C.red} body="Medium confidence: 9 tokens" />
    </UIScene>
  );
};

/* ---------- 5. flag ---------- */
export const Flag = () => {
  const conc = box('lending', 'concentration');
  const fc = box('lending', 'flagFolds');
  const tConc = tl.clipTime('flag', 'lending', meta.lending.events.find((e) => e.label === 'concentration' && e.type === 'mark').t);
  const tFlags = tl.clipTime('flag', 'lending', meta.lending.events.find((e) => e.label === 'flags' && e.type === 'mark').t);
  const tFolds = tl.clipTime('flag', 'lending', meta.lending.events.find((e) => e.label === 'folds' && e.type === 'mark').t);
  return (
    <UIScene id="flag"
      cam={[{ t: tConc - 0.3, box: conc, pad: 90, dur: 1.0 }, { t: tConc + 2.0, box: null, dur: 0.8 }, { t: tFlags + 0.6, box: fc, pad: 30, dur: 1.2 }]}
      spots={[{ t0: tConc + 0.1, t1: tConc + 1.9, box: conc, pad: 8, color: C.red }]}
      tags={[{ kind: 'recording', t0: 0.3 }, { kind: 'live', t0: 0.3, text: 'LIVE DATA · snapshot 6 Dec 2026, 19:57 UTC' }]}
      band={[{ t0: 0, kind: 'live' }]}>
      <Callout t0={W('flag', 'f1', /1\.4/) - 0.2} t1={W('flag', 'f1', /1\.4/) + 4.2} x={40} y={300} w={470} kicker="Liquidity concentration" title="As if only 1.4 projects exist" body="Top 3 tokens hold 95% of on-chain liquidity (HHI 0.73)" tone={C.red} from="left" />
      <ApiCard t0={W('flag', 'f2', /evidence/) - 0.4} t1={tl.scenes.flag.dur - 0.2} x={40} y={150} w={560} request="/api/segment/lending" cps={52}
        lines={['"flags": [{', '  "title": "Market value is falling",', '  "observation": "…-40.3% (benchmark -26.7%)",', '  "couldMean": [ 3 items ],', '  "checkOnChain": [ 3 items ],', '  "confidence": "Medium" }, …7 flags ]']} />
      <Callout t0={W('flag', 'f3', /Confidence/)} t1={tl.scenes.flag.dur - 0.1} x={1170} y={730} w={690} kicker="Careful by design" title="Indicators, not proof" body="Confidence: Medium. Small segment, 9 tokens." tone={C.amber} />
    </UIScene>
  );
};

/* ---------- 6. watch ---------- */
export const Watch = () => {
  const sc = tl.scenes.watch;
  const demo = sc.clips[2];
  const rowT = (i) => tl.clipTime('watch', 'watch', meta.watch.events.find((e) => e.label === `row${i}` && e.type === 'mark').t);
  const r = [0, 1, 2].map((i) => ({ t: rowT(i), box: box('watch', `row${i}`, 0) }));
  return (
    <UIScene id="watch"
      cam={[]}
      spots={[]}
      tags={[{ kind: 'recording', t0: 0.3, t1: demo.at }, { kind: 'live', t0: 0.3, t1: demo.at, text: 'LIVE DATA · baseline set today' }, { kind: 'sample', t0: demo.at }]}
      band={[{ t0: 0, t1: demo.at, kind: 'live' }, { t0: demo.at, kind: 'sample' }]}>
      <Callout t0={W('watch', 'w1', /baseline/) - 0.8} t1={demo.at - 0.1} x={60} y={700} w={560} kicker="Saved" title="Baseline: 33 · Stressed" body="Today's score is the starting line" tone={C.green} from="left" />
      <Callout t0={r[0].t} t1={r[1].t - 0.05} x={1180} y={140} w={640} kicker="DePIN · sample" title="75 → 27 · Deteriorating" tone={C.red} />
      <Callout t0={r[1].t} t1={r[2].t - 0.05} x={1180} y={140} w={640} kicker="Lending · sample" title="65 → 64 · No change" tone={C.muted} />
      <Callout t0={r[2].t} t1={tl.scenes.watch.dur - 0.2} x={1180} y={140} w={640} kicker="Gaming · sample" title="Improving" tone={C.green} />
    </UIScene>
  );
};

/* ---------- 7. hero (narration steps aside) ---------- */
export const Hero = () => {
  const T = tl.T.hero;
  const dlg = box('hero', 'dialog', 0);
  const hp = box('hero', 'hashPair', 0);
  const vd = box('hero', 'verdict', 0);
  const sec = useSec();
  const tEdit = T.tamper;
  return (
    <UIScene id="hero"
      cam={[{ t: T.match - 0.4, box: dlg, pad: 70, dur: 1.1 }, { t: T.tamper - 0.3, box: null, dur: 0.8 }, { t: T.mismatch - 0.6, box: dlg, pad: 70, dur: 1.0 }]}
      spots={[{ t0: T.match + 0.4, t1: T.match + 3.2, box: union(hp, vd), pad: 10, color: C.green }, { t0: T.mismatch + 0.3, t1: T.mismatch + 3.6, box: union(hp, vd), pad: 10, color: C.red }]}
      tags={[{ kind: 'recording', t0: 0.3 }, { kind: 'devnet', t0: 0.3 }, { kind: 'live', t0: 0.3, text: 'LIVE DATA · real devnet check' }]}
      band={[{ t0: 0, kind: 'live' }]}>
      <Pop t0={tEdit} t1={tEdit + 2.5} from="up" style={{ left: 560, top: 360, width: 800 }}>
        <Card accent={C.amber} style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '12px 22px', background: 'rgba(251,191,36,.12)', fontFamily: MONO, fontSize: 19, color: C.amber, letterSpacing: 1 }}>LOCAL TEST · ONE NUMBER CHANGED IN A COPY OF THE SNAPSHOT FILE</div>
          <div style={{ padding: '20px 26px', fontFamily: MONO, fontSize: 30 }}>
            <div style={{ color: C.muted }}>{SNAP}.json</div>
            <div>segments[0].score:&nbsp;<span style={{ color: C.red, textDecoration: 'line-through' }}>63</span>&nbsp;→&nbsp;<span style={{ color: C.amber }}>100</span></div>
          </div>
        </Card>
      </Pop>
      <Pop t0={T.match + 0.2} t1={T.match + 3.4} from="left" style={{ left: 50, top: 760 }}>
        <Card accent={C.green} style={{ padding: '14px 24px' }}><span style={{ fontSize: 34, fontWeight: 600, color: C.green }}>Same hash, on Solana</span></Card>
      </Pop>
      <Pop t0={T.mismatch + 0.2} t1={T.mismatch + 3.6} from="left" style={{ left: 50, top: 760 }}>
        <Card accent={C.red} style={{ padding: '14px 24px' }}><span style={{ fontSize: 34, fontWeight: 600, color: C.red }}>Different hash. Edit detected.</span></Card>
      </Pop>
    </UIScene>
  );
};

/* ---------- 8. live proof ---------- */
export const Proof = () => {
  const T = tl.T.proof;
  const sec = useSec();
  const steps = [['Scan', T.scan], ['Flag', T.flag + 0.5], ['Investigate', T.investigate + 0.4], ['Watch', T.watch], ['Verify', T.verify]];
  return (
    <UIScene id="proof"
      cam={[]}
      tags={[{ kind: 'recording', t0: 0.3, text: 'REAL SCREEN RECORDING · waits cut, typing sped up 3×' }, { kind: 'live', t0: 0.3, text: 'LIVE DATA · real devnet check' }]}
      band={[{ t0: 0, kind: 'live' }]}>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 74, display: 'flex', justifyContent: 'center', gap: 16, zIndex: 70 }}>
        {steps.map(([name, t], i) => {
          const on = sec >= t;
          const p = easeOut(prog(sec, t, 0.4));
          return (
            <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 26px', borderRadius: 999, fontFamily: FONT, fontSize: 30, fontWeight: 600, background: on ? 'rgba(20,241,149,0.16)' : 'rgba(8,10,16,0.85)', border: `2px solid ${on ? C.green : C.line}`, color: on ? C.text : C.dim, transform: `scale(${1 + 0.08 * (1 - p) * (on ? 1 : 0)})` }}>
              <span style={{ width: 30, height: 30, borderRadius: 30, display: 'grid', placeItems: 'center', background: on ? C.green : 'transparent', border: on ? 'none' : `2px solid ${C.dim}`, color: '#06150e', fontSize: 20, fontWeight: 800 }}>{on ? '✓' : i + 1}</span>{name}
            </div>
          );
        })}
      </div>
    </UIScene>
  );
};

/* ---------- 9. under the hood ---------- */
const Node = ({ t0, x, y, w, title, lines, tone, mono }) => (
  <Pop t0={t0} from="up" style={{ left: x, top: y, width: w }}>
    <Card accent={tone} style={{ padding: '20px 24px' }}>
      <div style={{ fontSize: 16, letterSpacing: 2.2, color: tone, fontWeight: 700 }}>{title}</div>
      {lines.map((l, i) => <div key={i} style={{ fontSize: mono ? 21 : 26, fontFamily: mono ? MONO : FONT, color: i ? C.muted : C.text, marginTop: 8, fontWeight: i ? 400 : 600, wordBreak: 'break-all' }}>{l}</div>)}
    </Card>
  </Pop>
);
export const Hood = () => {
  const sec = useSec();
  const t1 = W('hood', 'u1', /CoinGecko/), t2 = W('hood', 'u1', /joined/), t3 = W('hood', 'u2', /SHA/), t4 = W('hood', 'u2', /Memo/), t5 = W('hood', 'u2', /Verify/);
  const Arrow = ({ x, y, w, t0 }) => <div style={{ position: 'absolute', left: x, top: y, width: w * easeOut(prog(sec, t0, 0.5)), height: 4, background: GRAD, borderRadius: 4 }} />;
  return (
    <Fade inF={6}>
      <Backdrop />
      <div style={{ position: 'absolute', left: 80, top: 80, fontFamily: FONT, fontSize: 64, fontWeight: 600, letterSpacing: -2 }}>Under the hood</div>
      <Node t0={t1} x={80} y={250} w={520} title="COINGECKO API" tone={C.green} lines={['5 endpoints, ~180 calls per refresh', '/coins/markets', '/coins/list?include_platform', '/coins/{id}/market_chart', '/onchain/…/tokens/multi', '/coins/categories/list']} mono />
      <Arrow x={600} y={420} w={90} t0={t1 + 0.6} />
      <Node t0={t2} x={700} y={250} w={470} title="TAILWATCH" tone={C.blue} lines={['11 segments × 4 indicators', '12 components, stress ramps', 'Flags carry evidence, caveats and confidence']} />
      <Arrow x={1170} y={420} w={80} t0={t3 - 0.4} />
      <Node t0={t3} x={1250} y={250} w={590} title="SHA-256 OF THE SNAPSHOT" tone={C.amber} lines={['3a642bd1a881075b…8e0a0e09', 'canonical JSON, then hashed']} mono />
      <Pop t0={t3 + 0.2} from="up" style={{ left: 1280, top: 560, width: 560 }}><div style={{ fontFamily: MONO, fontSize: 36, color: C.dim, textAlign: 'center' }}>↓</div></Pop>
      <Node t0={t4} x={700} y={640} w={1140} title="SOLANA · SPL MEMO PROGRAM · DEVNET" tone={C.purple} lines={['chr:v1:20261206T195723Z:3a642bd1a881075b861d48ff35d7e6bf48f2bd7537741be1ddf9febd8e0a0e09']} mono />
      <Node t0={t5} x={80} y={640} w={520} title="VERIFY" tone={C.green} lines={['Recompute, read the memo, check the signer', 'MATCH or MISMATCH']} />
      <Arrow x={600} y={780} w={90} t0={t5} />
      <Tags items={[{ kind: 'devnet', t0: 0.3 }]} />
      <Band ranges={[{ t0: 0, kind: 'live' }]} />
    </Fade>
  );
};

/* ---------- 10. close ---------- */
export const Close = () => {
  const sec = useSec();
  const tn = tl.scenes.close.segs.k1.at;
  return (
    <Fade inF={8} outF={14}>
      <Backdrop glow={1.3} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 150, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 34, opacity: easeOut(prog(sec, 0.2, 0.6)) }}>
        <Mark size={130} /><div style={{ fontFamily: FONT, fontSize: 120, fontWeight: 700, letterSpacing: -4, color: C.text }}>Tailwatch</div>
      </div>
      <div style={{ position: 'absolute', left: 200, right: 200, top: 400 }}>
        <Kinetic words={words('close', 'k1').slice(1)} size={92} align="center" hi={[/quiet/, /before/, /money/, /does\./]} hiColor={C.green} />
      </div>
      <Pop t0={tn + 3.6} from="up" style={{ left: 0, right: 0, top: 700, textAlign: 'center' }}>
        <div style={{ fontFamily: MONO, fontSize: 34, color: C.text }}>github.com/EmekaManuel/chain-health-radar</div>
        <div style={{ fontFamily: FONT, fontSize: 28, color: C.muted, marginTop: 16 }}>Built for the Long Tail hackathon · CoinGecko API × Superteam · Solana devnet</div>
      </Pop>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 40, textAlign: 'center', fontFamily: FONT, color: C.muted, fontSize: 22 }}>
        <strong style={{ color: C.text }}>Data by CoinGecko API.</strong> Market signals from CoinGecko API are indicators, not proof of on-chain activity or project health.
      </div>
    </Fade>
  );
};
