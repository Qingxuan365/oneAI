import { useEffect, useRef, useState } from 'react';
import type { AppSettings } from '../types';
import { loadSavedSettings, SETTINGS_STORAGE_KEY, UI_SCALE_FONT_SIZE } from '../appSettings';
import { resolveWhiteNoise, setWhiteNoise } from '../whiteNoise';
import { setLanguage } from '../i18n';

/**
 * 应用设置：状态、写盘（200 ms 防抖，退出前兜底）、以及设置驱动的全局副作用
 * （界面语言、缩放、代码字号、白噪音、关闭到托盘、状态栏资源采样、额度账号同步、终端字号快捷键）。
 */
export function useAppSettings() {
  const [settings, setSettings] = useState<AppSettings>(loadSavedSettings);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // 先于子组件渲染切换界面语言，t() 才能在本次渲染里取到新语言的译文
  setLanguage(settings.language);

  useEffect(() => {
    const { sound, level } = resolveWhiteNoise(settings.whiteNoiseKind, settings.whiteNoiseVolume, settings.rainIntensity, settings.snowIntensity);
    setWhiteNoise(sound, level);
  }, [settings.whiteNoiseKind, settings.whiteNoiseVolume, settings.rainIntensity, settings.snowIntensity]);

  const closeToTray = settings.closeToTray === true;
  useEffect(() => {
    window.electronAPI?.setCloseToTray?.(closeToTray);
  }, [closeToTray]);

  // 状态栏关闭时让主进程停止整机资源采样并结束常驻 PowerShell，打开后恢复
  const statusBarVisible = settings.statusBarVisible !== false;
  useEffect(() => {
    window.electronAPI?.setSystemStatsEnabled?.(statusBarVisible);
  }, [statusBarVisible]);

  useEffect(() => {
    void window.electronAPI?.setQuotaAccounts?.(settings.accounts.map((a) => ({ key: a.id, cliId: a.cliId, configDir: a.configDir })));
  }, [settings.accounts]);

  // 全局界面缩放比例
  useEffect(() => {
    document.documentElement.style.fontSize = UI_SCALE_FONT_SIZE[settings.uiScale] || UI_SCALE_FONT_SIZE.comfortable;
  }, [settings.uiScale]);

  // 文件预览与编辑区的代码字号跟随终端字号，Ctrl + / - 缩放时一并生效
  useEffect(() => {
    document.documentElement.style.setProperty('--code-font-size', `${settings.terminalFontSize}px`);
  }, [settings.terminalFontSize]);

  // 写盘做 200 ms 防抖，避免拖动滑块时高频同步序列化阻塞主线程
  useEffect(() => {
    const flush = () => {
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settingsRef.current));
      } catch {}
    };
    const timer = window.setTimeout(flush, 200);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, [settings]);

  // 全局快捷键缩放终端字体（Ctrl + / Ctrl - / Ctrl 0）。在捕获阶段处理并阻止继续传播：
  // 冒泡阶段时 xterm 已把 Ctrl+- 转成 \x1f（Ctrl+_，多数 CLI 的「撤销」）发给 CLI。排除 Alt，避免 AltGr 组合被误判
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || !['=', '+', '-', '0'].includes(e.key)) return;
      e.stopPropagation();
      e.preventDefault();
      setSettings((prev) => ({
        ...prev,
        terminalFontSize: e.key === '0' ? 15 : e.key === '-' ? Math.max(12, prev.terminalFontSize - 1) : Math.min(24, prev.terminalFontSize + 1),
      }));
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, []);

  return { settings, setSettings, settingsRef };
}
