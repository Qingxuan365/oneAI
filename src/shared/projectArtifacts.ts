export type ArtifactKind = 'image' | 'video' | 'audio';

export interface ArtifactVersion {
  id: string;
  previewPath: string;
  modifiedAt: number;
  observedAt: number;
  size: number;
}

export interface ProjectArtifact {
  path: string;
  kind: ArtifactKind;
  versions: ArtifactVersion[];
}

export interface ArtifactScan {
  state: 'ready' | 'missing' | 'invalid' | 'error';
  items: ProjectArtifact[];
  limited: boolean;
  scanning?: boolean;
}

export function normalizeOutputDirectory(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 240) return null;
  const normalized = raw.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  const segments = normalized.split('/');
  if (segments.some((part) => !part || /^\./.test(part) || /[:*?"<>|\x00-\x1f]/.test(part) || /[ .]$/.test(part))) return null;
  if (segments.some((part) => ['node_modules'].includes(part.toLowerCase()))) return null;
  return segments.join('/');
}
