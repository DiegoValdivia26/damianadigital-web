import React from 'react';
import {Composition} from 'remotion';
import {Dyn, DynProps} from './Dyn';
export const Root: React.FC = () => (
  <Composition id="Dyn" component={Dyn as any} width={1080} height={1920} fps={30} durationInFrames={300}
    defaultProps={{T: 10, beats: [], outro: {from: 9, to: 10}} as DynProps}
    calculateMetadata={({props}) => ({durationInFrames: Math.round((props as DynProps).T * 30)})} />
);
