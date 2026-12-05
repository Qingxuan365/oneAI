import { useEffect, useState } from 'react';
import type { ProjectActions, RemotionComposition } from '../../../shared/projectActions';

export function useProjectActions(cwd: string) {
  const [result, setResult] = useState<ProjectActions | null>();
  const [compositions, setCompositions] = useState<RemotionComposition[] | null>();
  const [listing, setListing] = useState(false);
  useEffect(() => {
    let current = true;
    void Promise.resolve(window.electronAPI?.listProjectActions?.(cwd)).then(
      (value) => { if (current) setResult(value ?? null); },
      () => { if (current) setResult(null); },
    );
    return () => { current = false; };
  }, [cwd]);

  const list = async () => {
    if (listing) return;
    setListing(true);
    try { setCompositions(await window.electronAPI?.listRemotionCompositions?.(cwd) ?? null); }
    catch { setCompositions(null); }
    finally { setListing(false); }
  };
  return { result, compositions, listing, list };
}
