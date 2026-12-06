import React from 'react';
import { AbsoluteFill, Sequence } from 'remotion';
import { tl } from './data.js';
import { useFonts } from './components.jsx';
import { Cold, Problem, Reveal, Scan, Flag, Watch, Hero, Proof, Hood, Close } from './scenes.jsx';
import { ORDER } from './timeline.mjs';

const SCENES = { cold: Cold, problem: Problem, reveal: Reveal, scan: Scan, flag: Flag, watch: Watch, hero: Hero, proof: Proof, hood: Hood, close: Close };
export const Demo = () => {
  useFonts();
  return (
    <AbsoluteFill style={{ background: '#06080d' }}>
      {ORDER.map((id) => {
        const Scene = SCENES[id];
        return <Sequence key={id} from={tl.scenes[id].start} durationInFrames={tl.scenes[id].frames} name={id}><Scene /></Sequence>;
      })}
    </AbsoluteFill>
  );
};
