import { useCallback, useEffect, useRef, useState } from 'react';
import type { CliUpdateInfo } from '../types';

export type CliUpdateCheckStatus = 'idle' | 'checking' | 'latest' | 'found' | 'failed';

/**
 * 已安装 CLI 的新版本检查：enabled 变为 true 时自动检查一次（走主进程 12 小时缓存），
 * check() 供「检查更新」按钮手动触发，绕过缓存重新联网查询。失败时不显示「可更新」。
 */
export function useCliUpdateCheck(enabled: boolean) {
  const [updates, setUpdates] = useState<Record<string, CliUpdateInfo>>({});
  const [versions, setVersions] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<CliUpdateCheckStatus>('idle');
  const [error, setError] = useState('');
  const requestRef = useRef(0);
  const available = Boolean(window.electronAPI?.checkCliUpdates);

  const run = useCallback((force: boolean) => {
    const check = window.electronAPI?.checkCliUpdates;
    if (!check) return;
    const request = ++requestRef.current;
    setStatus('checking');
    setError('');
    check(force)
      .then((result) => {
        if (request !== requestRef.current) return;
        setUpdates(Object.fromEntries(result.updates.map((item) => [item.cliId, item])));
        setVersions(result.versions ?? {});
        // 自动检查读的是缓存，只更新「可更新」标记，按钮文字仍回到「检查更新」
        if (!force) {
          setStatus('idle');
        } else if (!result.ok) {
          setStatus('failed');
          setError(result.error ?? '');
        } else {
          setStatus(result.updates.length > 0 ? 'found' : 'latest');
        }
      })
      .catch((err: unknown) => {
        if (request !== requestRef.current) return;
        setUpdates({});
        setStatus(force ? 'failed' : 'idle');
        setError(err instanceof Error ? err.message : String(err));
      });
  }, []);

  useEffect(() => () => { requestRef.current++; }, []);

  useEffect(() => {
    if (!enabled) return;
    run(false);
    // 关闭弹窗后丢弃进行中的结果，下次打开重新检查
    return () => { requestRef.current++; };
  }, [enabled, run]);

  const check = useCallback(() => run(true), [run]);

  return { updates, versions, status, error, available, check };
}
