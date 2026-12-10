import { useState } from 'react';
import type { AppSettings } from '../types';
import { clampBackgroundBlur, clampBackgroundOpacity } from '../workspaceBackgrounds';
import { t } from '../i18n';

/**
 * 设置 → 外观的背景控件状态：
 * 记录选择本地背景图片的进行中与错误状态。放在设置弹窗层级，切换分页不丢失。
 */
export function useAppearanceControls(settings: AppSettings, update: (patch: Partial<AppSettings>) => void) {
  const [bgError, setBgError] = useState('');
  const [bgSelecting, setBgSelecting] = useState(false);
  const bgPreset = settings.workspaceBackgroundPreset ?? 'none';
  const bgOpacity = clampBackgroundOpacity(settings.workspaceBackgroundOpacity, 32);
  const bgBlur = clampBackgroundBlur(settings.workspaceBackgroundBlur, 0);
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
  return { bgError, setBgError, bgSelecting, bgPreset, bgOpacity, bgBlur, handleSelectBackgroundImage };
}

export type AppearanceControls = ReturnType<typeof useAppearanceControls>;
