import { useEffect, useMemo, useRef, useState } from 'react';
import type { GitWorktreeStats, TaskSession } from '../types';
import { isTaskAlive } from '../taskStatus';

const WORKTREE_MS = 15_000;
const PORTS_MS = 10_000;

/** 按固定间隔与窗口获得焦点时刷新（至少间隔 3 秒），窗口隐藏时跳过；内容不变时沿用旧对象，避免侧栏无谓重新渲染 */
function usePolling<T>(key: string, intervalMs: number, read: (() => Promise<Record<string, T> | null>) | null) {
  const [data, setData] = useState<Record<string, T>>({});
  const readRef = useRef(read);
  readRef.current = read;
  const enabled = Boolean(read) && Boolean(key);
  useEffect(() => {
    if (!enabled) {
      setData((prev) => (Object.keys(prev).length ? {} : prev));
      return;
    }
    let disposed = false;
    let busy = false;
    let last = 0;
    const refresh = async () => {
      const current = readRef.current;
      if (!current || busy || document.hidden || Date.now() - last < 3_000) return;
      busy = true;
      last = Date.now();
      try {
        const next = await current().catch(() => null);
        if (!disposed && next) setData((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      } finally {
        busy = false;
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), intervalMs);
    window.addEventListener('focus', refresh);
    return () => { disposed = true; window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [key, intervalMs, enabled]);
  return data;
}

/** 任务运行信息：工作树任务相对原分支的改动量，以及存活任务正在监听的本机端口；侧栏折叠时暂停轮询 */
export function useTaskRuntimeInfo(tasks: TaskSession[], enabled = true) {
  const worktreeTasks = useMemo(() => tasks.filter((task) => task.worktree), [tasks]);
  const worktreeKey = enabled ? worktreeTasks.map((task) => `${task.id}\t${task.worktree!.path}`).join('\n') : '';
  const aliveKey = enabled ? tasks.filter((task) => isTaskAlive(task.status)).map((task) => task.id).join('\n') : '';

  const readStats = window.electronAPI?.readGitWorktreeStats;
  const worktreeStats = usePolling<GitWorktreeStats | null>(worktreeKey, WORKTREE_MS, readStats ? async () => {
    const byPath = await readStats(worktreeTasks.map((task) => task.worktree!));
    const result: Record<string, GitWorktreeStats | null> = {};
    for (const task of worktreeTasks) result[task.id] = byPath?.[task.worktree!.path] ?? null;
    return result;
  } : null);

  const readPorts = window.electronAPI?.getSessionPorts;
  const ports = usePolling<number[]>(aliveKey, PORTS_MS, readPorts ? () => readPorts(aliveKey.split('\n')) : null);

  return { worktreeStats, ports };
}
