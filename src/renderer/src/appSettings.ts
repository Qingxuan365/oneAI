import type { AppSettings } from './types';
import { THEME_IDS } from './types';
import { clampRainIntensity } from './components/WorkspaceRain';
import { clampSnowIntensity } from './components/WorkspaceSnow';
import { clampWhiteNoiseVolume, isWhiteNoiseKind } from './whiteNoise';
import { clampBackgroundBlur, clampBackgroundOpacity, isWorkspaceBackgroundPreset } from './workspaceBackgrounds';
import { sanitizeAccounts } from './accounts';
import { sanitizeCustomClis } from './customClis';
import { sanitizeMusicStreams } from './musicStreams';
import { isLanguage, systemLanguage } from './i18n';
import { isPreviewBackgroundColor } from './previewColors';
import { DEFAULT_GREETING_MESSAGES, DEFAULT_WORK_END_TIME, DEFAULT_WORK_START_TIME, normalizeTimeString, sanitizeGreetingMessages } from './workGreeting';

/** 设置的默认值与读取校验：纯逻辑，不依赖 React */

export const SETTINGS_STORAGE_KEY = 'onedesktop_settings';

export const DEFAULT_SETTINGS: AppSettings = {
  language: systemLanguage(),
  onboardingDone: false,
  theme: 'system',
  glassMaterial: 'tinted',
  rainIntensity: 0,
  snowIntensity: 0,
  whiteNoiseKind: 'off',
  whiteNoiseVolume: 40,
  workspaceBackgroundPreset: 'none',
  workspaceBackgroundImage: '',
  workspaceBackgroundOpacity: 32,
  workspaceBackgroundBlur: 0,
  voiceReminderEnabled: true,
  taskDoneSoundEnabled: true,
  taskDoneSoundVolume: 60,
  taskDoneSoundBackgroundOnly: false,
  workReminderHours: 1,
  workStartTime: DEFAULT_WORK_START_TIME,
  workEndTime: DEFAULT_WORK_END_TIME,
  greetingMessages: DEFAULT_GREETING_MESSAGES,
  terminalFontSize: 15,
  terminalLineHeight: 1.3,
  uiScale: 'comfortable',
  closeToTray: false,
  terminalCursorStyle: 'bar',
  terminalCursorBlink: true,
  terminalSmoothScroll: false,
  terminalLinkClick: false,
  previewMinimap: true,
  previewBackgroundColor: '',
  treeCliDefaultCollapsed: true,
  cliAutoAttachActiveFile: true,
  musicDirectory: '',
  musicPlayerVisible: false,
  musicStreams: [],
  topbarDateVisible: true,
  statusBarVisible: true,
  autoCheckUpdates: true,
  ignoredUpdateVersion: '',
  accounts: [],
  customClis: [],
  pinnedCliIds: [],
};

/** 读取已保存的设置，逐项校验，非法值回落到默认值 */
export function loadSavedSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const { clockOffsetHours: _clockOffsetHours, ...saved } = JSON.parse(raw) ?? {};
      return {
        ...DEFAULT_SETTINGS,
        ...saved,
        theme: THEME_IDS.find((id) => id === saved?.theme) ?? DEFAULT_SETTINGS.theme,
        glassMaterial: saved?.glassMaterial === 'clear' || saved?.glassMaterial === 'tinted' || saved?.glassMaterial === 'solid'
          ? saved.glassMaterial
          : DEFAULT_SETTINGS.glassMaterial,
        rainIntensity: clampRainIntensity(saved?.rainIntensity, DEFAULT_SETTINGS.rainIntensity),
        snowIntensity: clampSnowIntensity(saved?.snowIntensity, DEFAULT_SETTINGS.snowIntensity),
        whiteNoiseKind: isWhiteNoiseKind(saved?.whiteNoiseKind) ? saved.whiteNoiseKind : DEFAULT_SETTINGS.whiteNoiseKind,
        whiteNoiseVolume: clampWhiteNoiseVolume(saved?.whiteNoiseVolume, DEFAULT_SETTINGS.whiteNoiseVolume),
        workspaceBackgroundPreset: isWorkspaceBackgroundPreset(saved?.workspaceBackgroundPreset)
          ? saved.workspaceBackgroundPreset
          : DEFAULT_SETTINGS.workspaceBackgroundPreset,
        workspaceBackgroundImage: typeof saved?.workspaceBackgroundImage === 'string' ? saved.workspaceBackgroundImage : '',
        workspaceBackgroundOpacity: clampBackgroundOpacity(saved?.workspaceBackgroundOpacity, DEFAULT_SETTINGS.workspaceBackgroundOpacity),
        workspaceBackgroundBlur: clampBackgroundBlur(saved?.workspaceBackgroundBlur, DEFAULT_SETTINGS.workspaceBackgroundBlur),
        previewBackgroundColor: isPreviewBackgroundColor(saved?.previewBackgroundColor) ? saved.previewBackgroundColor : '',
        treeCliDefaultCollapsed: typeof saved?.treeCliDefaultCollapsed === 'boolean'
          ? saved.treeCliDefaultCollapsed
          : DEFAULT_SETTINGS.treeCliDefaultCollapsed,
        cliAutoAttachActiveFile: typeof saved?.cliAutoAttachActiveFile === 'boolean'
          ? saved.cliAutoAttachActiveFile
          : DEFAULT_SETTINGS.cliAutoAttachActiveFile,
        workStartTime: normalizeTimeString(saved?.workStartTime, DEFAULT_WORK_START_TIME),
        workEndTime: normalizeTimeString(saved?.workEndTime, DEFAULT_WORK_END_TIME),
        greetingMessages: sanitizeGreetingMessages(saved?.greetingMessages),
        accounts: sanitizeAccounts(saved?.accounts),
        customClis: sanitizeCustomClis(saved?.customClis),
        pinnedCliIds: Array.isArray(saved?.pinnedCliIds)
          ? [...new Set<string>(saved.pinnedCliIds.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0))]
          : [],
        musicStreams: sanitizeMusicStreams(saved?.musicStreams),
        language: isLanguage(saved?.language) ? saved.language : systemLanguage(),
        onboardingDone: saved?.onboardingDone === true,
      };
    }
  } catch {}
  return DEFAULT_SETTINGS;
}

/** 界面缩放档位对应的根字号 */
export const UI_SCALE_FONT_SIZE: Record<AppSettings['uiScale'], string> = {
  compact: '14.5px',      // 90%
  standard: '16px',       // 100%
  comfortable: '17.5px',  // 110%（推荐默认）
  large: '20px',          // 125%
};
