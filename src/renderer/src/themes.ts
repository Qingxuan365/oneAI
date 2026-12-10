import { ThemeId } from './types';
import { t } from './i18n';

/** 每个主题的明暗基调，用于 color-scheme（滚动条、表单控件）。配色变量见 index.css。 */
export const THEME_MODE: Record<ThemeId, 'light' | 'dark'> = {
  light: 'light',
  dark: 'dark',
  bean: 'light',
  parchment: 'light',
  dusk: 'dark',
  nord: 'dark',
  lavender: 'light',
  mist: 'light',
  forest: 'dark',
  ink: 'dark',
  darcula: 'dark',
  monokai: 'dark',
  'solarized-dark': 'dark',
  'solarized-light': 'light',
  'idea-classic-light': 'light',
  'one-dark': 'dark',
  'github-light': 'light',
  'gruvbox-dark': 'dark',
};

export type ThemeGroup = 'basic' | 'eyecare' | 'editor';

/** 设置页展示的主题；swatch 为 [底色, 强调色] 预览。basic 为顶部的浅 / 深色，eyecare 为护眼配色，editor 为编辑器配色。 */
export const THEME_OPTIONS: ReadonlyArray<{ id: ThemeId; label: string; group: ThemeGroup; swatch: [string, string] }> = [
  { id: 'light', get label() { return t('浅色'); }, group: 'basic', swatch: ['#ffffff', '#007aff'] },
  { id: 'dark', get label() { return t('深色'); }, group: 'basic', swatch: ['#161618', '#0a84ff'] },
  { id: 'bean', get label() { return t('豆沙绿'); }, group: 'eyecare', swatch: ['#cce8cf', '#0e5e8a'] },
  { id: 'parchment', get label() { return t('羊皮纸'); }, group: 'eyecare', swatch: ['#f4ecd8', '#1e64a0'] },
  { id: 'lavender', get label() { return t('薰衣草'); }, group: 'eyecare', swatch: ['#ece8f4', '#4252b2'] },
  { id: 'mist', get label() { return t('雾灰'); }, group: 'eyecare', swatch: ['#e4e9ee', '#146096'] },
  { id: 'dusk', get label() { return t('暖夜'); }, group: 'eyecare', swatch: ['#1e1b18', '#e0a85a'] },
  { id: 'nord', get label() { return t('北极灰蓝'); }, group: 'eyecare', swatch: ['#2e3440', '#88c0d0'] },
  { id: 'forest', get label() { return t('森夜'); }, group: 'eyecare', swatch: ['#181f1b', '#7ec896'] },
  { id: 'ink', get label() { return t('墨夜'); }, group: 'eyecare', swatch: ['#161a26', '#8aaaf0'] },
  { id: 'darcula', label: 'Darcula', group: 'editor', swatch: ['#2b2b2b', '#589df6'] },
  { id: 'monokai', label: 'Monokai', group: 'editor', swatch: ['#272822', '#66d9ef'] },
  { id: 'solarized-dark', label: 'Solarized Dark', group: 'editor', swatch: ['#042029', '#268bd2'] },
  { id: 'solarized-light', label: 'Solarized Light', group: 'editor', swatch: ['#fdf6e3', '#1e76b4'] },
  { id: 'idea-classic-light', label: 'IntelliJ Light', group: 'editor', swatch: ['#ffffff', '#2470b3'] },
  { id: 'one-dark', label: 'One Dark', group: 'editor', swatch: ['#282c34', '#61afef'] },
  { id: 'github-light', label: 'GitHub Light', group: 'editor', swatch: ['#ffffff', '#0969da'] },
  { id: 'gruvbox-dark', label: 'Gruvbox Dark', group: 'editor', swatch: ['#282828', '#fabd2f'] },
];
