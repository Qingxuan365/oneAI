import { useCallback, useEffect, useState } from 'react';
import { folderKey } from '../workspaceState';

/**
 * Git 分支徽标：只读 .git/HEAD；路径列表变化、窗口获得焦点、每 30 秒以及调用 refresh 时重读。
 * 结果以 folderKey 为键，内容不变时保留原对象。
 */
export function useGitBranches(paths: string[]) {
  const [gitBranches, setGitBranches] = useState<Record<string, string | null>>({});
  const [revision, setRevision] = useState(0);
  const pathsKey = [...new Set(paths)].join('\n');

  const refreshGitBranches = useCallback(() => setRevision((value) => value + 1), []);
  /** 已知某目录切换到了新分支：先更新显示，再整体重读 */
  const applyGitBranch = useCallback((dir: string, branch: string) => {
    setGitBranches((prev) => ({ ...prev, [folderKey(dir)]: branch }));
    setRevision((value) => value + 1);
  }, []);

  useEffect(() => {
    const read = window.electronAPI?.getGitBranches;
    if (!read) return;
    const list = pathsKey ? pathsKey.split('\n') : [];
    let disposed = false;
    const refresh = () => {
      void read(list).then((result) => {
        if (disposed) return;
        const next: Record<string, string | null> = {};
        for (const [dir, branch] of Object.entries(result)) next[folderKey(dir)] = branch;
        setGitBranches((prev) => (Object.keys(next).length === Object.keys(prev).length && Object.entries(next).every(([key, value]) => prev[key] === value) ? prev : next));
      }).catch(() => {});
    };
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    return () => { disposed = true; window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [pathsKey, revision]);

  return { gitBranches, applyGitBranch, refreshGitBranches };
}
