import { useEffect, useState } from 'react';
import type { GitBrowseQuery, GitBrowseResult } from '../../../shared/types';

export function useGitBrowse(dir: string, query: GitBrowseQuery | null, revision: number) {
  const key = JSON.stringify(query);
  const [state, setState] = useState<{ id: string; result: GitBrowseResult }>();
  const id = JSON.stringify([dir, key, revision]);
  useEffect(() => {
    if (key === 'null') return;
    let current = true;
    window.electronAPI?.browseGit?.(dir, JSON.parse(key)).then(result => {
      if (current) setState({ id, result });
    }).catch(error => {
      if (current) setState({ id, result: { error: String(error) } });
    });
    return () => { current = false; };
  }, [dir, key, id]);
  return state?.id === id ? state.result : undefined;
}
