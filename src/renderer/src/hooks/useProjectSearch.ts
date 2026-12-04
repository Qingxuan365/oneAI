import { useEffect, useState } from 'react';
import type { ProjectFileSearchResult } from '../../../shared/types';
import { t } from '../i18n';

export type ProjectSearchScope = 'expanded' | 'project';

/** 全项目文件名搜索：停止输入 200 ms 后查询，旧结果在加载期间保留，避免列表闪烁 */
export function useProjectSearch(isOpen: boolean, rootPath: string, searchScope: ProjectSearchScope, searchQuery: string) {
  const [projectSearch, setProjectSearch] = useState<{ root: string; query: string; result: ProjectFileSearchResult | null; loading: boolean } | null>(null);
  useEffect(() => {
    if (!isOpen || searchScope !== 'project' || !searchQuery) { setProjectSearch(null); return; }
    const search = window.electronAPI?.searchProjectFiles;
    if (!search) return;
    let cancelled = false;
    setProjectSearch((prev) => ({ root: rootPath, query: searchQuery, result: prev?.root === rootPath ? prev.result : null, loading: true }));
    const timer = window.setTimeout(() => {
      search(rootPath, searchQuery)
        .then((result) => { if (!cancelled) setProjectSearch({ root: rootPath, query: searchQuery, result, loading: false }); })
        .catch(() => {
          if (!cancelled) setProjectSearch({ root: rootPath, query: searchQuery, result: { ok: false, matches: [], truncated: false, scanned: 0, error: t('搜索失败') }, loading: false });
        });
    }, 200);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [isOpen, searchScope, searchQuery, rootPath]);
  return projectSearch;
}
