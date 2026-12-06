import React from 'react';
import { Composition } from 'remotion';
import { Demo } from './Demo.jsx';
import { tl } from './data.js';
export const Root = () => <Composition id="Demo" component={Demo} durationInFrames={tl.total} fps={30} width={1920} height={1080} />;
