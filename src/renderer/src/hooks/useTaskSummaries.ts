import { useEffect, useMemo, useRef, useState } from 'react';
import type { Account, CliDef, TaskSession, TaskSummary } from '../types';
import { summaryFormatOf } from '../taskSummary';
import { isTaskAlive } from '../taskStatus';
import { folderKey } from '../workspaceState';

/**
 * 任务行第二行：任务对应会话里最近一条用户消息（仅 Claude / Codex / Kimi），每 5 秒与窗口获得焦点时刷新。
 * 使用账号的任务读该账号的配置目录；任务进入停止态后再补读最后一次摘要，收敛后不再每 5 秒重扫。
 */
export function useTaskSummaries(tasks: TaskSession[], accounts: Account[], allClis: CliDef[], activeTaskId: string | null) {
  const [summaries, setSummaries] = useState<Record<string, TaskSummary>>({});
  const summariesRef = useRef(summaries);
  summariesRef.current = summaries;
  const settledStoppedIdsRef = useRef(new Set<string>());
  const summaryCandidates = useMemo(() => {
    const cliById = new Map(allClis.map((cli) => [cli.id, cli]));
    return tasks.flatMap((task) => {
      const format = summaryFormatOf(task.groupId, cliById.get(task.groupId));
      if (!format) return [];
      const account = task.accountId ? accounts.find((item) => item.id === task.accountId) : undefined;
      if (task.accountId && !account) return [];
      return [{ id: task.id, alive: isTaskAlive(task.status), cliId: format, cwd: task.cwd, createdAt: task.createdAt, historyId: task.historyId, configDir: account?.configDir }];
    });
  }, [tasks, accounts, allClis]);
  const summaryKey = JSON.stringify([summaryCandidates, activeTaskId]);
  useEffect(() => {
    const read = window.electronAPI?.getTaskSummaries;
    if (!read || summaryCandidates.length === 0) return;
    let disposed = false;
    let pending = false;
    const validIds = new Set(summaryCandidates.map((item) => item.id));
    for (const id of [...settledStoppedIdsRef.current]) {
      if (!validIds.has(id)) settledStoppedIdsRef.current.delete(id);
    }
    for (const item of summaryCandidates) {
      if (item.alive) settledStoppedIdsRef.current.delete(item.id);
    }
    const refresh = () => {
      if (document.hidden || pending) return;
      const stoppedFetchIds: string[] = [];
      const stoppedSet = new Set<string>();
      const activeCandidate = summaryCandidates.find((item) => item.id === activeTaskId);
      const toFetch = summaryCandidates
        .filter((item) => {
          if (item.alive) return true;
          // Include peers in the active task's folder when deciding whether its log can be attributed.
          if ((activeCandidate?.cliId === 'codex' || activeCandidate?.cliId === 'claude')
            && item.cliId === activeCandidate.cliId && item.configDir === activeCandidate.configDir
            && folderKey(item.cwd) === folderKey(activeCandidate.cwd)) {
            if (!settledStoppedIdsRef.current.has(item.id)) {
              stoppedFetchIds.push(item.id);
              stoppedSet.add(item.id);
            }
            return true;
          }
          if (settledStoppedIdsRef.current.has(item.id)) return false;
          stoppedFetchIds.push(item.id);
          stoppedSet.add(item.id);
          return true;
        })
        .map(({ alive: _alive, ...rest }) => ({
          ...rest,
          includeUsage: rest.id === activeTaskId && rest.cliId === 'codex',
          ...(stoppedSet.has(rest.id) ? { finalCost: true } : {}),
        }));
      if (toFetch.length === 0) return;
      pending = true;
      void read(toFetch).then((fetched) => {
        if (disposed) return;
        for (const id of stoppedFetchIds) {
          if (Object.prototype.hasOwnProperty.call(fetched, id)) settledStoppedIdsRef.current.add(id);
        }
        setSummaries((prev) => {
          const next: Record<string, TaskSummary> = {};
          let changed = false;
          for (const id of validIds) {
            if (Object.prototype.hasOwnProperty.call(fetched, id)) {
              next[id] = fetched[id];
              if (JSON.stringify(prev[id]) !== JSON.stringify(fetched[id])) changed = true;
            } else if (Object.prototype.hasOwnProperty.call(prev, id)) {
              next[id] = prev[id];
            }
          }
          if (!changed && Object.keys(prev).length === Object.keys(next).length) return prev;
          return next;
        });
      }).catch(() => {}).finally(() => { pending = false; });
    };
    refresh();
    const onVisible = () => { if (!document.hidden) refresh(); };
    const timer = window.setInterval(refresh, 5_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // summaryKey 已涵盖候选与当前任务
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summaryKey]);

  return { summaries, summariesRef };
}
