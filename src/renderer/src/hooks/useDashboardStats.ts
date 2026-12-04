import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Account, DashboardStats } from '../types';
import { t } from '../i18n';

/**
 * 数据面板统计：面板可见时由主进程流式解析本机会话记录；账号配置或界面语言变化、
 * 以及调用 reload 时重新读取。刷新期间保留上一份数据，避免整页闪烁。
 */
export function useDashboardStats(isActive: boolean, accounts: Account[], language?: string) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [refreshSeq, setRefreshSeq] = useState(0);
  const reload = useCallback(() => setRefreshSeq((n) => n + 1), []);

  const accountsKey = useMemo(
    () => accounts.map((a) => `${a.id}\u0000${a.cliId}\u0000${a.name}\u0000${a.configDir}`).join('\u0001'),
    [accounts],
  );

  useEffect(() => {
    if (!isActive) return;
    let disposed = false;
    const load = window.electronAPI?.getDashboardStats;
    if (!load) {
      setError(t('当前版本不支持数据面板统计'));
      return;
    }
    setLoading(true);
    setError('');
    load(accounts.map(({ id, name, cliId, configDir }) => ({ id, name, cliId, configDir })))
      .then((result) => {
        if (!disposed) setStats(result);
      })
      .catch((err) => {
        if (!disposed) setError(err instanceof Error ? err.message : t('读取数据面板数据失败'));
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => { disposed = true; };
    // accountsKey 代表账号内容，避免账号数组引用变化就重读
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, refreshSeq, accountsKey, language]);

  // 面板开着跨过本地午夜时自动重读，「今天」与各时间范围随日期切换（每次读取后重新计时）
  useEffect(() => {
    if (!isActive) return;
    const next = new Date();
    next.setHours(24, 0, 1, 0);
    const timer = window.setTimeout(reload, Math.max(1000, next.getTime() - Date.now()));
    return () => window.clearTimeout(timer);
  }, [isActive, refreshSeq, reload]);

  return { stats, loading, error, reload };
}
