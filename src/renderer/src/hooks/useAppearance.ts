import { useEffect, useState } from 'react';
import type { AppSettings, ThemeId } from '../types';
import { THEME_MODE } from '../themes';
import { findBuiltinWallpaper } from '../workspaceBackgrounds';

type AppearanceSettings = Pick<AppSettings, 'theme' | 'glassMaterial' | 'workspaceBackgroundPreset' | 'workspaceBackgroundImage'>;

/**
 * 外观：解析主题（跟随系统时监听系统明暗）、玻璃材质、工作区背景图，
 * 并同步到 <html> 的 data-* 属性，供全局 CSS 与各组件读取。
 */
export function useAppearance({ theme, glassMaterial, workspaceBackgroundPreset, workspaceBackgroundImage }: AppearanceSettings) {
  const [systemPrefersDark, setSystemPrefersDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemPrefersDark(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const resolvedTheme: ThemeId = theme === 'system'
    ? (systemPrefersDark ? 'dark' : 'light')
    : (theme in THEME_MODE ? theme : 'dark');
  const resolvedGlass = glassMaterial === 'clear' || glassMaterial === 'solid' ? glassMaterial : 'tinted';

  // 自定义本地背景图片：启动或更换路径时由主进程读取为 data URL（绝不写入 localStorage）
  const [customBgDataUrl, setCustomBgDataUrl] = useState<string | null>(null);
  useEffect(() => {
    if (workspaceBackgroundPreset !== 'custom' || !workspaceBackgroundImage) {
      setCustomBgDataUrl(null);
      return;
    }
    let cancelled = false;
    window.electronAPI?.readWorkspaceBackgroundImage?.(workspaceBackgroundImage)
      .then((res) => { if (!cancelled) setCustomBgDataUrl(res.ok ? res.dataUrl : null); })
      .catch(() => { if (!cancelled) setCustomBgDataUrl(null); });
    return () => { cancelled = true; };
  }, [workspaceBackgroundPreset, workspaceBackgroundImage]);

  const hasWorkspaceBackground = workspaceBackgroundPreset === 'custom'
    ? Boolean(customBgDataUrl)
    : Boolean(findBuiltinWallpaper(workspaceBackgroundPreset));

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.dataset.themeMode = THEME_MODE[resolvedTheme];
    root.dataset.glass = resolvedGlass;
    if (hasWorkspaceBackground) root.dataset.hasBg = 'true';
    else delete root.dataset.hasBg;
    root.style.colorScheme = THEME_MODE[resolvedTheme];
  }, [resolvedTheme, resolvedGlass, hasWorkspaceBackground]);

  // 窗口隐藏时暂停动效等开销（CSS 与动画组件读取 data-window-hidden）
  useEffect(() => {
    const syncHidden = () => { document.documentElement.dataset.windowHidden = document.hidden ? 'true' : 'false'; };
    syncHidden();
    document.addEventListener('visibilitychange', syncHidden);
    return () => document.removeEventListener('visibilitychange', syncHidden);
  }, []);

  return { resolvedTheme, resolvedGlass, customBgDataUrl, hasWorkspaceBackground };
}
