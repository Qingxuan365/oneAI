import { useEffect, useState } from 'react';
import type { GitLocalBranchesResult, GitStatusResult } from '../../../shared/types';

export function useWorkspaceGit(dir?: string) {
  const [revision, setRevision] = useState(0);
  const [info, setInfo] = useState<{ dir: string; revision: number; branches?: GitLocalBranchesResult; status?: GitStatusResult }>();
  useEffect(() => {
    if (!dir) return;
    let stale = false;
    const failure = (error: unknown) => ({ ok: false as const, error: String(error) });
    void Promise.all([
      window.electronAPI?.listLocalGitBranches?.(dir).catch(failure),
      window.electronAPI?.readGitStatus?.(dir).catch(failure),
    ]).then(([branches, status]) => {
      if (!stale) setInfo({ dir, revision, branches, status });
    });
    return () => { stale = true; };
  }, [dir, revision]);
  return { info: info && info.dir === dir && info.revision === revision ? info : undefined, refresh: () => setRevision(n => n + 1) };
}
