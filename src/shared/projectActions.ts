export interface ProjectAction { label: string; command: string }
export interface ProjectActions { actions: ProjectAction[]; remotion: boolean; invalidManifest: boolean }
export interface RemotionComposition { id: string; fps?: number; frames: number }

export const COMPOSITION_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/;

export interface RenderSpec { composition: string; from?: number; to?: number }
export interface RenderJob extends RenderSpec {
  id: string;
  cwd: string;
  output: string;
  state: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  phase?: 'render' | 'encode';
  frames?: number;
  total?: number;
  error?: 'cli' | 'output' | 'process';
}
export type RenderAction = { type: 'add'; spec: RenderSpec } | { type: 'cancel' | 'retry'; id: string };

export function validRenderSpec(spec: RenderSpec): boolean {
  if (!spec || typeof spec.composition !== 'string' || !COMPOSITION_ID.test(spec.composition)) return false;
  const { from, to } = spec;
  return (from === undefined && to === undefined) || (from !== undefined && to !== undefined &&
    Number.isSafeInteger(from) && Number.isSafeInteger(to) && from >= 0 && to >= from && to <= 999999999);
}

export function remotionCommand(action: 'studio' | 'render' | 'still', id: string, frame: string): string | null {
  if (action === 'studio') return 'npx --no-install remotion studio';
  if (!COMPOSITION_ID.test(id)) return null;
  if (action === 'render') return `npx --no-install remotion render ${id}`;
  if (!/^\d{1,9}$/.test(frame)) return null;
  return `npx --no-install remotion still ${id} --frame=${Number(frame)}`;
}
