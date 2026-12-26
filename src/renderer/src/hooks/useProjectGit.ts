import { useCallback, useEffect, useRef, useState } from 'react';
import type { GitLocalBranchesResult } from '../../../shared/types';
import { buildGitMarks, type GitMarks } from '../projectTreeModel';

interface UseProjectGitOptions {
  isOpen: boolean;
  rootPath: string;
  gitBranch?: string | null;
  beforeSwitch?: () => Promise<boolean>;
  onGitBranchChanged?: (dir: string, branch: string) => void;
  /** 切换分支后重新读取目录树 */
  refreshTree: (root: string) => Promise<void>;
}

/** 目录树里的 Git：本地分支列表与切换、变更数量与逐文件变更标记 */
export function useProjectGit({ isOpen, rootPath, gitBranch, beforeSwitch, onGitBranchChanged, refreshTree }: UseProjectGitOptions) {
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const [gitBranches, setGitBranches] = useState<{
    root: string;
    result: GitLocalBranchesResult;
  } | null>(null);
  const [gitSwitchError, setGitSwitchError] = useState<{ root: string; message: string; switched?: boolean } | null>(null);
  const [switchingGitBranch, setSwitchingGitBranch] = useState(false);
  const [gitChangeCount, setGitChangeCount] = useState<{ root: string; count: number } | null>(null);
  const [gitMarks, setGitMarks] = useState<GitMarks | null>(null);

  useEffect(() => {
    const list = window.electronAPI?.listLocalGitBranches;
    if (!isOpen || !gitBranch || !list) return;
    let disposed = false;
    void list(rootPath).then((result) => {
      if (!disposed) setGitBranches({ root: rootPath, result });
    }).catch(() => {
      if (!disposed) setGitBranches({ root: rootPath, result: { ok: false, error: '' } });
    });
    return () => { disposed = true; };
  }, [isOpen, rootPath, gitBranch]);

  const refreshGitChangeCount = useCallback((targetRoot: string) => {
    const readStatus = window.electronAPI?.readGitStatus;
    if (!gitBranch || !readStatus) return;
    void readStatus(targetRoot).then((result) => {
      if (!mountedRef.current) return;
      if (result.ok) {
        setGitChangeCount({ root: targetRoot, count: result.totalCount ?? result.entries.length });
        setGitMarks(buildGitMarks(targetRoot, result.entries));
      } else {
        setGitChangeCount(null);
        setGitMarks(null);
      }
    }).catch(() => {
      if (mountedRef.current) { setGitChangeCount(null); setGitMarks(null); }
    });
  }, [gitBranch]);

  useEffect(() => {
    if (!isOpen || !gitBranch) return;
    refreshGitChangeCount(rootPath);
  }, [isOpen, rootPath, gitBranch, refreshGitChangeCount]);

  useEffect(() => {
    if (isOpen) setGitSwitchError(null);
  }, [isOpen, rootPath]);

  const handleSwitchGitBranch = async (branch: string) => {
    const switchBranch = window.electronAPI?.switchLocalGitBranch;
    if (!branch || switchingGitBranch || !switchBranch) return;
    setSwitchingGitBranch(true);
    setGitSwitchError(null);
    try {
      if (beforeSwitch && !await beforeSwitch()) return;
      if (!mountedRef.current) return;
      const result = await switchBranch(rootPath, branch);
      if (!result.ok) {
        setGitSwitchError({ root: rootPath, message: result.error, switched: Boolean(result.currentBranch) });
      }
      const currentBranch = result.ok ? branch : result.currentBranch;
      if (!currentBranch) return;
      setGitBranches((state) => state?.root === rootPath && state.result.ok
        ? { root: rootPath, result: { ...state.result, currentBranch } }
        : state);
      onGitBranchChanged?.(rootPath, currentBranch);
      await refreshTree(rootPath);
      refreshGitChangeCount(rootPath);
    } catch {
      setGitSwitchError({ root: rootPath, message: '' });
    } finally {
      setSwitchingGitBranch(false);
    }
  };

  return { gitBranches, gitSwitchError, switchingGitBranch, gitChangeCount, gitMarks, refreshGitChangeCount, handleSwitchGitBranch };
}
