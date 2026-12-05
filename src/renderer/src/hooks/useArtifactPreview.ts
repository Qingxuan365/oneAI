import { useEffect, useState } from 'react';
import type { ArtifactVersion } from '../../../shared/projectArtifacts';
import type { FilePreviewResult } from '../types';

export function useArtifactPreview(cwd: string, version: ArtifactVersion) {
  const [preview, setPreview] = useState<FilePreviewResult | null>();
  useEffect(() => {
    let current = true;
    setPreview(undefined);
    const load = async () => {
      try {
        const result = await window.electronAPI?.readPreviewFile?.(cwd, version.previewPath);
        if (current) setPreview(result ?? null);
      } catch {
        if (current) setPreview(null);
      }
    };
    void load();
    return () => { current = false; };
  }, [cwd, version.id, version.previewPath]);
  return preview;
}
