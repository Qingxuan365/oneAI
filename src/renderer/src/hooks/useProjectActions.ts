import { useEffect, useState } from 'react';
import type { ProjectActions, RemotionComposition } from '../../../shared/projectActions';

export function useProjectActionManifest(cwd?: string) {
  const [result, setResult] = useState<ProjectActions | null>();
  useEffect(() => {
    setResult(undefined);
    if (!cwd) return;
    let request = 0;
    const refresh = async () => {
      const id = ++request;
      let value: ProjectActions | null;
      try { value = await window.electronAPI?.listProjectActions?.(cwd) ?? null; }
      catch { value = null; }
      if (id === request) setResult(value);
    };
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      request += 1;
      window.removeEventListener('focus', refresh);
    };
  }, [cwd]);
  return result;
}

export function useProjectActions(cwd: string) {
  const result = useProjectActionManifest(cwd);
  const [compositions, setCompositions] = useState<RemotionComposition[] | null>();
  const [listing, setListing] = useState(false);

  const list = async () => {
    if (listing) return;
    setListing(true);
    try { setCompositions(await window.electronAPI?.listRemotionCompositions?.(cwd) ?? null); }
    catch { setCompositions(null); }
    finally { setListing(false); }
  };
  return { result, compositions, listing, list };
}
