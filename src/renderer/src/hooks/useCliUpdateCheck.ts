import { useCallback, useEffect, useRef, useState } from 'react';
import type { CliUpdateInfo } from '../types';

export type CliUpdateCheckStatus = 'idle' | 'checking' | 'latest' | 'found' | 'failed';

/**
 * CLI 设置页打开时只读本机版本，安装页启用自动查新时使用主进程缓存。
 * check() 供「检查更新」按钮手动触发，绕过缓存重新联网查询。
 */
export function useCliUpdateCheck(initialCheck: false | 'updates' | 'installed') {
  const [updates, setUpdates] = useState<Record<string, CliUpdateInfo>>({});
  const [versions, setVersions] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<CliUpdateCheckStatus>('idle');
  const [error, setError] = useState('');
  const requestRef = useRef(0);
  const available = Boolean(window.electronAPI?.checkCliUpdates);

  const run = useCallback((mode: boolean | 'installed') => {
    const check = window.electronAPI?.checkCliUpdates;
    if (!check) return;
    const request = ++requestRef.current;
    const localOnly = mode === 'installed';
    if (!localOnly) {
      setStatus('checking');
      setError('');
    }
    check(mode)
      .then((result) => {
        if (request !== requestRef.current) return;
        if (result.versions) setVersions((previous) => ({ ...previous, ...result.versions }));
        if (localOnly) return;
        setUpdates(Object.fromEntries(result.updates.map((item) => [item.cliId, item])));
        // 自动检查读的是缓存，只更新「可更新」标记，按钮文字仍回到「检查更新」
        if (mode === false) {
          setStatus('idle');
        } else if (!result.ok) {
          setStatus('failed');
          setError(result.error ?? '');
        } else {
          setStatus(result.updates.length > 0 ? 'found' : 'latest');
        }
      })
      .catch((err: unknown) => {
        if (request !== requestRef.current || localOnly) return;
        setUpdates({});
        setStatus(mode === true ? 'failed' : 'idle');
        setError(err instanceof Error ? err.message : String(err));
      });
  }, []);

  useEffect(() => () => { requestRef.current++; }, []);

  useEffect(() => {
    if (initialCheck === false) return;
    run(initialCheck === 'installed' ? 'installed' : false);
    // 关闭弹窗后丢弃进行中的结果，下次打开重新检查
    return () => { requestRef.current++; };
  }, [initialCheck, run]);

  const check = useCallback(() => run(true), [run]);
  const readInstalledVersions = useCallback(() => run('installed'), [run]);

  return { updates, versions, status, error, available, check, readInstalledVersions };
}
