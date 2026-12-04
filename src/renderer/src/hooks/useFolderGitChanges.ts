import { useEffect, useState } from 'react';
import { folderKey } from '../workspaceState';

export interface FolderGitChange {
  count: number;
  insertions?: number;
  deletions?: number;
}

/** 已展开且在 Git 仓库内的文件夹的修改文件数与增删行数：每 30 秒或窗口获得焦点时刷新（至少间隔 5 秒），窗口隐藏时跳过；refreshTick 变化时立即重读 */
export function useFolderGitChanges(gitChangePathsKey: string, refreshTick = 0) {
  const [gitChanges, setGitChanges] = useState<Record<string, FolderGitChange>>({});
  useEffect(() => {
    const read = window.electronAPI?.readGitStatus;
    if (!read || !gitChangePathsKey) return;
    let disposed = false;
    let refreshing = false;
    let lastRefresh = 0;
    const refresh = async () => {
      if (refreshing || document.hidden || Date.now() - lastRefresh < 5_000) return;
      refreshing = true;
      lastRefresh = Date.now();
      try {
        for (const dir of gitChangePathsKey.split('\n')) {
          if (disposed) return;
          const result = await read(dir).catch(() => null);
          if (disposed) return;
          const key = folderKey(dir);
          setGitChanges((prev) => {
            if (!result?.ok) {
              if (!(key in prev)) return prev;
              const next = { ...prev };
              delete next[key];
              return next;
            }
            const count = result.totalCount ?? result.entries.length;
            const insertions = typeof result.insertions === 'number' ? result.insertions : undefined;
            const deletions = typeof result.deletions === 'number' ? result.deletions : undefined;
            const current = prev[key];
            if (current && current.count === count && current.insertions === insertions && current.deletions === deletions) return prev;
            return { ...prev, [key]: { count, insertions, deletions } };
          });
        }
      } finally {
        refreshing = false;
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    window.addEventListener('focus', refresh);
    return () => { disposed = true; window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [gitChangePathsKey, refreshTick]);
  return gitChanges;
}
