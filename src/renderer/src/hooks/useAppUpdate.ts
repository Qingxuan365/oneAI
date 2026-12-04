import { useCallback, useEffect, useState } from 'react';
import type { UpdateState } from '../types';
import type { ConfirmOptions } from '../components/ConfirmDialog';
import { version as appVersion } from '../../../../package.json';
import { t } from '../i18n';

interface UseAppUpdateOptions {
  /** 启动时是否在后台静默检查一次（只在挂载时读取） */
  autoCheck: () => boolean;
  askConfirm: (options: ConfirmOptions) => Promise<boolean>;
  /** 当前仍在运行的终端进程数，重启安装前用来确认 */
  aliveTaskCount: () => number;
  /** 打开更新弹窗前要做的事（如关闭设置页） */
  onBeforeOpen: () => void;
  onIgnoreVersion: (version: string) => void;
}

/** 软件更新：同步主进程的更新状态，提供检查、下载、忽略与重启安装 */
export function useAppUpdate({ autoCheck, askConfirm, aliveTaskCount, onBeforeOpen, onIgnoreVersion }: UseAppUpdateOptions) {
  const [isUpdateOpen, setIsUpdateOpen] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState>(() => ({
    phase: 'idle',
    currentVersion: appVersion,
    releaseUrl: 'https://github.com/Qingxuan365/oneAI/releases',
    canAutoUpdate: false,
  }));

  // 开启自动检查时延迟 6 秒在后台静默检查一次（避开冷启动与终端恢复）
  useEffect(() => {
    let active = true;
    void window.electronAPI?.getUpdateState?.().then((state) => {
      if (active && state) setUpdateState(state);
    }).catch(() => {});
    const unsub = window.electronAPI?.onUpdateState?.((state) => setUpdateState(state));
    const timer = autoCheck()
      ? window.setTimeout(() => { void window.electronAPI?.checkForUpdates?.(false).catch(() => {}); }, 6_000)
      : 0;
    return () => {
      active = false;
      unsub?.();
      if (timer) window.clearTimeout(timer);
    };
    // 只在启动时执行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleOpenUpdate = useCallback(() => {
    onBeforeOpen();
    setIsUpdateOpen(true);
  }, [onBeforeOpen]);
  const handleCheckForUpdates = useCallback(() => {
    onBeforeOpen();
    setIsUpdateOpen(true);
    void window.electronAPI?.checkForUpdates?.(true).catch(() => {});
  }, [onBeforeOpen]);
  const handleDownloadUpdate = useCallback(() => {
    void window.electronAPI?.downloadUpdate?.().catch(() => {});
  }, []);
  const handleOpenUpdateRelease = useCallback(() => {
    void window.electronAPI?.openUpdateRelease?.().catch(() => {});
  }, []);
  const handleIgnoreUpdateVersion = useCallback((ver: string) => {
    onIgnoreVersion(ver);
    setIsUpdateOpen(false);
  }, [onIgnoreVersion]);
  const handleInstallUpdate = useCallback(async () => {
    const aliveCount = aliveTaskCount();
    if (aliveCount > 0 && !await askConfirm({
      title: t('重启并安装更新'),
      message: t('还有 {n} 个终端进程在运行，重启安装更新会全部终止。', { n: aliveCount }),
      confirmLabel: t('重启并安装'),
      danger: true,
    })) return;
    await window.electronAPI?.installUpdate?.();
  }, [askConfirm, aliveTaskCount]);

  return {
    updateState,
    isUpdateOpen,
    setIsUpdateOpen,
    handleOpenUpdate,
    handleCheckForUpdates,
    handleDownloadUpdate,
    handleOpenUpdateRelease,
    handleIgnoreUpdateVersion,
    handleInstallUpdate,
  };
}
