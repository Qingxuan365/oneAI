import React from 'react';
import type { ThemeId } from '../types';
import type { WorkspaceAtmosphere } from '../workspaceAtmosphere';
import { WorkspaceRain } from './WorkspaceRain';
import { WorkspaceSnow } from './WorkspaceSnow';
import { WorkspaceSeasonParticles } from './WorkspaceSeasonParticles';

export function WorkspaceAtmosphereLayer({ atmosphere, theme }: {
  atmosphere: WorkspaceAtmosphere;
  theme: ThemeId;
}): React.JSX.Element | null {
  const { effect, enabled, strengths } = atmosphere;
  if (!enabled) return null;
  const intensity = strengths[effect];
  if (effect === 'rain') return <WorkspaceRain intensity={intensity} theme={theme} />;
  if (effect === 'snow') return <WorkspaceSnow intensity={intensity} theme={theme} />;
  return <WorkspaceSeasonParticles key={effect} effect={effect} intensity={intensity} theme={theme} />;
}
