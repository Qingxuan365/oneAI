export const ATMOSPHERE_EFFECTS = ['rain', 'fireflies', 'leaves', 'snow'] as const;
export type AtmosphereEffect = typeof ATMOSPHERE_EFFECTS[number];

export interface WorkspaceAtmosphere {
  effect: AtmosphereEffect;
  enabled: boolean;
  strengths: Record<AtmosphereEffect, number>;
}

export const DEFAULT_ATMOSPHERE: WorkspaceAtmosphere = {
  effect: 'rain',
  enabled: false,
  strengths: { rain: 35, fireflies: 35, leaves: 35, snow: 40 },
};

function readStrength(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : 0;
}

export function restoreWorkspaceAtmosphere(
  value: unknown, legacyRain: unknown, legacySnow: unknown,
): WorkspaceAtmosphere {
  const stored = value as Partial<WorkspaceAtmosphere> | null;
  const selected = ATMOSPHERE_EFFECTS.find((effect) => effect === stored?.effect);
  if (selected && stored) {
    const strengths = { ...DEFAULT_ATMOSPHERE.strengths };
    for (const effect of ATMOSPHERE_EFFECTS) {
      strengths[effect] = readStrength(stored.strengths?.[effect]) || strengths[effect];
    }
    return { effect: selected, enabled: stored.enabled === true, strengths };
  }

  const rain = readStrength(legacyRain);
  const snow = readStrength(legacySnow);
  return {
    effect: snow > rain ? 'snow' : 'rain',
    enabled: rain > 0 || snow > 0,
    strengths: { ...DEFAULT_ATMOSPHERE.strengths, rain: rain || DEFAULT_ATMOSPHERE.strengths.rain, snow: snow || DEFAULT_ATMOSPHERE.strengths.snow },
  };
}
