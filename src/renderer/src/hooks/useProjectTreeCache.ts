import { useCallback, useEffect, useRef, useState } from 'react';
import { folderKey } from '../workspaceState';
import { EMPTY_DIRS, EMPTY_EXPANDED, MAX_CACHED_PROJECTS, type ProjectCache } from '../projectTreeModel';
import { t } from '../i18n';

/**
 * 项目目录树的按层懒加载与缓存：每个项目记住已展开的目录与各层内容（最多缓存 20 个项目），
 * 同一目录的并发读取只采用最后一次结果；抽屉打开或切换项目时静默刷新已缓存的层。
 */
export function useProjectTreeCache(isOpen: boolean, rootPath: string) {
  const cacheRef = useRef<Map<string, ProjectCache>>(new Map());
  const dirSeqRef = useRef<Map<string, number>>(new Map());
  const mountedRef = useRef(true);
  const [version, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const bump = useCallback(() => {
    if (mountedRef.current) setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const ensureProjectCache = useCallback((projKey: string): ProjectCache => {
    const map = cacheRef.current;
    const existing = map.get(projKey);
    if (existing) {
      map.delete(projKey);
      map.set(projKey, existing);
      return existing;
    }
    const created: ProjectCache = { expanded: new Set(), dirs: new Map() };
    map.set(projKey, created);
    while (map.size > MAX_CACHED_PROJECTS) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
    return created;
  }, []);

  const fetchDir = useCallback(async (
    targetRoot: string,
    relDir: string,
    opts?: { silent?: boolean; pruneIfInvalid?: boolean },
  ): Promise<boolean> => {
    const projKey = folderKey(targetRoot);
    const seqKey = `${projKey}\0${relDir}`;
    const seq = (dirSeqRef.current.get(seqKey) ?? 0) + 1;
    dirSeqRef.current.set(seqKey, seq);

    const cache = ensureProjectCache(projKey);
    const prev = cache.dirs.get(relDir);
    if (!opts?.silent) {
      cache.dirs.set(relDir, {
        entries: prev?.entries ?? [],
        truncated: prev?.truncated,
        totalCount: prev?.totalCount,
        loading: true,
      });
      bump();
    }

    const listDirectory = window.electronAPI?.listDirectory;
    if (!listDirectory) {
      if (!mountedRef.current || dirSeqRef.current.get(seqKey) !== seq) return false;
      cache.dirs.set(relDir, { entries: [], error: t('读取失败') });
      bump();
      return false;
    }

    try {
      const res = await listDirectory(targetRoot, relDir);
      if (!mountedRef.current || dirSeqRef.current.get(seqKey) !== seq) return false;
      const latest = ensureProjectCache(projKey);
      if (res.ok) {
        latest.dirs.set(relDir, {
          entries: res.entries,
          truncated: res.truncated,
          totalCount: res.totalCount,
        });
        bump();
        return true;
      }
      if (opts?.pruneIfInvalid && relDir !== '') {
        for (const key of [...latest.expanded]) {
          if (key === relDir || key.startsWith(`${relDir}/`)) latest.expanded.delete(key);
        }
        for (const key of [...latest.dirs.keys()]) {
          if (key === relDir || key.startsWith(`${relDir}/`)) latest.dirs.delete(key);
        }
      } else {
        latest.dirs.set(relDir, {
          entries: prev?.entries ?? [],
          error: res.error || t('读取失败'),
        });
      }
      bump();
      return false;
    } catch (error) {
      if (!mountedRef.current || dirSeqRef.current.get(seqKey) !== seq) return false;
      const latest = ensureProjectCache(projKey);
      latest.dirs.set(relDir, {
        entries: prev?.entries ?? [],
        error: error instanceof Error ? error.message : t('读取失败'),
      });
      bump();
      return false;
    }
  }, [ensureProjectCache, bump]);

  const refreshAll = useCallback(async (targetRoot: string, silentWhenCached: boolean) => {
    const projKey = folderKey(targetRoot);
    const cache = ensureProjectCache(projKey);
    const dirsToLoad = ['', ...cache.expanded];
    setRefreshing(true);
    try {
      await Promise.all(
        dirsToLoad.map((relDir) =>
          fetchDir(targetRoot, relDir, {
            silent: silentWhenCached && cache.dirs.has(relDir),
            pruneIfInvalid: relDir !== '',
          }),
        ),
      );
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  }, [ensureProjectCache, fetchDir]);

  useEffect(() => {
    if (isOpen) void refreshAll(rootPath, true);
  }, [isOpen, rootPath, refreshAll]);

  const toggleFolder = useCallback((relPath: string) => {
    const cache = ensureProjectCache(folderKey(rootPath));
    if (cache.expanded.has(relPath)) {
      cache.expanded.delete(relPath);
      bump();
      return;
    }
    cache.expanded.add(relPath);
    bump();
    void fetchDir(rootPath, relPath, { silent: false, pruneIfInvalid: false });
  }, [ensureProjectCache, rootPath, bump, fetchDir]);

  const collapseAll = useCallback(() => {
    const cache = cacheRef.current.get(folderKey(rootPath));
    if (!cache || cache.expanded.size === 0) return;
    cache.expanded.clear();
    bump();
  }, [rootPath, bump]);

  /** 展开到指定路径的所有上级目录并读取它们（全项目搜索定位用） */
  const expandTo = useCallback(async (relPath: string, isDir: boolean) => {
    const cache = ensureProjectCache(folderKey(rootPath));
    const parts = relPath.split('/');
    const ancestors = parts.slice(0, isDir ? parts.length : parts.length - 1).map((_, i) => parts.slice(0, i + 1).join('/'));
    for (const dir of ancestors) cache.expanded.add(dir);
    bump();
    await Promise.all(ancestors.map((dir) => fetchDir(rootPath, dir, { silent: true, pruneIfInvalid: false })));
    bump();
  }, [ensureProjectCache, rootPath, bump, fetchDir]);

  const projKey = folderKey(rootPath);
  const projectCache = cacheRef.current.get(projKey);
  const expanded = projectCache?.expanded ?? EMPTY_EXPANDED;
  const dirs = projectCache?.dirs ?? EMPTY_DIRS;
  const rootState = dirs.get('');

  return { version, refreshing, projKey, projectCache, expanded, dirs, rootState, refreshAll, toggleFolder, collapseAll, expandTo };
}
