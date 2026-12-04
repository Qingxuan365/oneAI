import { useCallback, useEffect, useRef, useState } from 'react';
import type { CliInstallEvent, CliInstallPhase, CliUpdateInfo } from '../types';
import { t } from '../i18n';

export interface CliUpdateStatus {
  phase: CliInstallPhase;
  error?: string;
}

/**
 * 已安装 CLI 的新版本：启用时在启动后检查一次（主进程查询 npm 官方源并缓存 12 小时），
 * 一键更新走主进程的安装队列，按 cli:install-event 跟踪本 hook 发起的那几个 CLI，全部结束后重新检查版本。
 */
export function useCliUpdates(enabled: boolean) {
  const [updates, setUpdates] = useState<CliUpdateInfo[]>([]);
  const [statuses, setStatuses] = useState<Record<string, CliUpdateStatus>>({});
  const [checked, setChecked] = useState(false);
  const pendingRef = useRef<Set<string>>(new Set());
  const checkedOnceRef = useRef(false);

  const check = useCallback(async (force = false) => {
    const api = window.electronAPI;
    if (!api?.checkCliUpdates) return;
    try {
      const result = await api.checkCliUpdates(force);
      if (result?.ok || result?.updates?.length) setUpdates(result.updates ?? []);
    } catch {
      // 检查失败（如断网）静默跳过，下次启动再查
    } finally {
      setChecked(true);
    }
  }, []);

  useEffect(() => {
    if (!enabled || checkedOnceRef.current) return;
    checkedOnceRef.current = true;
    void check();
  }, [enabled, check]);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.onCliInstallEvent) return;
    return api.onCliInstallEvent((event: CliInstallEvent) => {
      const pending = pendingRef.current;
      if (event.type === 'status' && pending.has(event.cliId)) {
        setStatuses((prev) => ({ ...prev, [event.cliId]: { phase: event.status, ...(event.error ? { error: event.error } : {}) } }));
      } else if (event.type === 'complete' && pending.size > 0) {
        const finished = [...pending];
        pendingRef.current = new Set();
        // 成功的项重新读取本机版本后会从列表里消失；失败的项保留错误，方便重试
        void check().then(() => setStatuses((prev) => {
          const next = { ...prev };
          for (const id of finished) if (next[id]?.phase !== 'error') delete next[id];
          return next;
        }));
      }
    });
  }, [check]);

  const busy = Object.values(statuses).some((status) => status.phase === 'queued' || status.phase === 'installing');

  const runUpdates = useCallback(async (cliIds: string[]) => {
    const api = window.electronAPI;
    if (!api?.updateClis || cliIds.length === 0) return;
    pendingRef.current = new Set(cliIds);
    setStatuses((prev) => ({ ...prev, ...Object.fromEntries(cliIds.map((id) => [id, { phase: 'queued' as const }])) }));
    const result = await api.updateClis(cliIds).catch((error: unknown) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }));
    if (!result.ok) {
      // 没有真正开始执行（如已有安装任务在进行），不会收到事件，直接把错误挂到各项上
      pendingRef.current = new Set();
      const message = result.error || t('更新失败');
      setStatuses((prev) => ({ ...prev, ...Object.fromEntries(cliIds.map((id) => [id, { phase: 'error' as const, error: message }])) }));
    }
  }, []);

  return { updates, statuses, busy, checked, runUpdates };
}
