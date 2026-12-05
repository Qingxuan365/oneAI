import { useCallback, useEffect, useRef, useState } from 'react';
import type { Account, HistoryEntry } from '../types';
import type { Language } from '../../../shared/i18n';

export function sameHistoryEntries(a: HistoryEntry[], b: HistoryEntry[]): boolean {
  return a.length === b.length && a.every((item, i) => {
    const other = b[i];
    return item.id === other.id
      && item.cliId === other.cliId
      && item.updatedAt === other.updatedAt
      && item.title === other.title
      && item.cwd === other.cwd
      && item.cwdMissing === other.cwdMissing
      && item.command === other.command
      && item.accountId === other.accountId
      && item.accountName === other.accountName;
  });
}

/**
 * 历史会话：启动后稍等再读（避开启动高峰），之后每 2 分钟刷新（窗口不可见时跳过），
 * 账号配置或界面语言变化时立即重读；内容不变时保留原数组，避免重渲染。
 */
export function useSessionHistory(accounts: Account[], language: Language) {
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;
  const apply = useCallback((entries: HistoryEntry[]) => {
    setHistory((prev) => (sameHistoryEntries(prev, entries) ? prev : entries));
  }, []);

  useEffect(() => {
    const list = window.electronAPI?.listSessionHistory;
    if (!list) return;
    let disposed = false;
    let lastAt = 0;
    const refresh = (force = false) => {
      if (!force && document.hidden) return;
      lastAt = Date.now();
      void list(accountsRef.current).then((entries) => {
        if (!disposed && Array.isArray(entries)) apply(entries);
      }).catch(() => {});
    };
    const onVisible = () => {
      if (!document.hidden && Date.now() - lastAt >= 120_000) refresh(true);
    };
    const first = window.setTimeout(() => refresh(true), 1500);
    const timer = window.setInterval(() => refresh(false), 120_000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      disposed = true;
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [apply]);

  const sourceKey = JSON.stringify([language, accounts.map(({ id, cliId, name, configDir }) => [id, cliId, name, configDir])]);
  const prevSourceKeyRef = useRef(sourceKey);
  useEffect(() => {
    if (prevSourceKeyRef.current === sourceKey) return;
    prevSourceKeyRef.current = sourceKey;
    const list = window.electronAPI?.listSessionHistory;
    if (!list) return;
    let disposed = false;
    void list(accounts).then((entries) => {
      if (!disposed && Array.isArray(entries)) apply(entries);
    }).catch(() => {});
    return () => { disposed = true; };
  }, [sourceKey, accounts, apply]);

  return { history, applyHistoryEntries: apply };
}
