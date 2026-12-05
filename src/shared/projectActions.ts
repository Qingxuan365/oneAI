export interface ProjectAction { label: string; command: string }
export interface ProjectActions { actions: ProjectAction[]; remotion: boolean; invalidManifest: boolean }
export interface RemotionComposition { id: string; fps?: number; frames: number }

export const COMPOSITION_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/;

export function remotionCommand(action: 'studio' | 'render' | 'still', id: string, frame: string): string | null {
  if (action === 'studio') return 'npx --no-install remotion studio';
  if (!COMPOSITION_ID.test(id)) return null;
  if (action === 'render') return `npx --no-install remotion render ${id}`;
  if (!/^\d{1,9}$/.test(frame)) return null;
  return `npx --no-install remotion still ${id} --frame=${Number(frame)}`;
}
