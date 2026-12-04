import { useState } from 'react';
import type { AppSettings } from '../types';
import { clampRainIntensity } from '../components/WorkspaceRain';
import { clampSnowIntensity } from '../components/WorkspaceSnow';
import { clampBackgroundBlur, clampBackgroundOpacity } from '../workspaceBackgrounds';
import { t } from '../i18n';

/**
 * 设置 → 外观的天气与背景控件状态：记住上次开启时的雨势 / 雪势（关闭后再打开沿用），
 * 以及选择本地背景图片的进行中与错误状态。放在设置弹窗层级，切换分页不丢失。
 */
export function useAppearanceControls(settings: AppSettings, update: (patch: Partial<AppSettings>) => void) {
  const [lastRainIntensity, setLastRainIntensity] = useState(() => {
    const current = clampRainIntensity(settings.rainIntensity, 35);
    return current > 0 ? current : 35;
  });
  const [lastSnowIntensity, setLastSnowIntensity] = useState(() => {
    const current = clampSnowIntensity(settings.snowIntensity, 0);
    return current > 0 ? current : 40;
  });
  const [bgError, setBgError] = useState('');
  const [bgSelecting, setBgSelecting] = useState(false);
  const rainIntensity = clampRainIntensity(settings.rainIntensity, 0);
  const snowIntensity = clampSnowIntensity(settings.snowIntensity, 0);
  const bgPreset = settings.workspaceBackgroundPreset ?? 'none';
  const bgOpacity = clampBackgroundOpacity(settings.workspaceBackgroundOpacity, 32);
  const bgBlur = clampBackgroundBlur(settings.workspaceBackgroundBlur, 0);
  const setRainIntensity = (value: number) => {
    const clamped = clampRainIntensity(value, 0);
    if (clamped > 0) setLastRainIntensity(clamped);
    update({ rainIntensity: clamped });
  };
  const setSnowIntensity = (value: number) => {
    const clamped = clampSnowIntensity(value, 0);
    if (clamped > 0) setLastSnowIntensity(clamped);
    update({ snowIntensity: clamped });
  };
  const handleSelectBackgroundImage = async () => {
    if (!window.electronAPI?.selectWorkspaceBackgroundImage || bgSelecting) return;
    setBgSelecting(true);
    setBgError('');
    try {
      const result = await window.electronAPI.selectWorkspaceBackgroundImage(settings.workspaceBackgroundImage || undefined);
      if (result.ok) {
        update({ workspaceBackgroundPreset: 'custom', workspaceBackgroundImage: result.path });
      } else if (!result.canceled && result.error) {
        setBgError(result.error);
      }
    } catch {
      setBgError(t('无法读取背景图片文件'));
    } finally {
      setBgSelecting(false);
    }
  };
  return { lastRainIntensity, lastSnowIntensity, bgError, setBgError, bgSelecting, rainIntensity, snowIntensity, bgPreset, bgOpacity, bgBlur, setRainIntensity, setSnowIntensity, handleSelectBackgroundImage };
}

export type AppearanceControls = ReturnType<typeof useAppearanceControls>;
