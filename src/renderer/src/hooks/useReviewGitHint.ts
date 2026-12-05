import { useEffect, useRef, useState } from 'react';
import { REVIEW_STATUS_CACHE_MAX, REVIEW_STATUS_CACHE_TTL_MS, type ReviewGitHint } from '../sidebarModel';
import { folderKey } from '../workspaceState';

/** 右键任务菜单的「一键审核」按需读取工作目录的 Git 状态（3 秒短缓存，最多 24 项），已知不在仓库内时不读 */
export function useReviewGitHint(reviewTargetCwd: string | null, reviewTargetKnownNonGit: boolean) {
  const reviewStatusCacheRef = useRef(new Map<string, { at: number; hint: ReviewGitHint }>());
  const [reviewGitHint, setReviewGitHint] = useState<ReviewGitHint | null>(null);
  useEffect(() => {
    if (!reviewTargetCwd) {
      setReviewGitHint(null);
      return;
    }
    if (reviewTargetKnownNonGit) {
      setReviewGitHint({ kind: 'non-git' });
      return;
    }
    const key = folderKey(reviewTargetCwd);
    const cached = reviewStatusCacheRef.current.get(key);
    if (cached && Date.now() - cached.at < REVIEW_STATUS_CACHE_TTL_MS) {
      setReviewGitHint(cached.hint);
      return;
    }
    const readStatus = window.electronAPI?.readGitStatus;
    if (!readStatus) {
      setReviewGitHint(null);
      return;
    }
    setReviewGitHint(null);
    let cancelled = false;
    void readStatus(reviewTargetCwd).then((res) => {
      if (cancelled) return;
      const hint: ReviewGitHint = res && res.ok
        ? (() => {
            const count = res.totalCount ?? res.entries.length;
            return count > 0
              ? { kind: 'changes', count, status: res }
              : { kind: 'clean', status: res };
          })()
        : res && !res.ok && res.notRepo
          ? { kind: 'non-git' }
          : { kind: 'unknown', status: res ?? { ok: false, error: '' } };
      const cache = reviewStatusCacheRef.current;
      if (cache.size >= REVIEW_STATUS_CACHE_MAX) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined) cache.delete(oldestKey);
      }
      cache.set(key, { at: Date.now(), hint });
      setReviewGitHint(hint);
    }).catch(() => {
      if (!cancelled) setReviewGitHint({ kind: 'unknown', status: { ok: false, error: '' } });
    });
    return () => { cancelled = true; };
  }, [reviewTargetCwd, reviewTargetKnownNonGit]);
  return reviewGitHint;
}
