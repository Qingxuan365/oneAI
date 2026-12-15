import { app, ipcMain, type BrowserWindow } from 'electron';
import { quotaService } from './quota-service';
import { setSystemStatsEnabled } from './system-stats';
import { checkAccountLogin } from './account-login';
import { getDefaultAccountDirs, inspectAccountDir, suggestUnusedAccountDir } from './account-env';
import { listSessionHistory, deleteSessionHistory } from './session-history';
import { getDashboardStats, getUsageStats } from './usage-stats';
import { detectInstalledClis, listKnownClis } from './cli-detect';
import { getLanguage, setLanguage } from './i18n';
import { updaterService } from './updater';
import type { WindowStateTracker } from './window-state';

interface AppIpcContext {
  getWindow: () => BrowserWindow | null;
  getWindowStateTracker: () => WindowStateTracker | null;
}

/**
 * 应用级 IPC：界面语言、本机信息、CLI 检测、账号、历史会话与用量统计、资源采样开关、窗口外观。
 * 各项只做参数校验与转发，具体逻辑在对应模块。
 */
export function setupAppIpc({ getWindow, getWindowStateTracker }: AppIpcContext): void {
  ipcMain.handle('app:set-language', (_event, language) => {
    const before = getLanguage();
    setLanguage(language);
    // 额度提示等文案已按旧语言缓存，语言变化后立即重新读取一次
    if (getLanguage() !== before) {
      void quotaService.refreshAllQuotas(true);
      updaterService.refreshLocalizedNotes();
    }
  });
  ipcMain.on('app:home-dir', (event) => { event.returnValue = app.getPath('home'); });
  ipcMain.on('app:default-account-dirs', (event) => { event.returnValue = getDefaultAccountDirs(); });

  ipcMain.handle('cli:known', () => listKnownClis());
  ipcMain.handle('cli:detect', (_event, custom, refreshPath) => detectInstalledClis(Array.isArray(custom) ? custom : [], { refreshPath: refreshPath === true }));

  ipcMain.handle('account:login-status', (_event, account) => checkAccountLogin(account));
  ipcMain.handle('account:suggest-dir', (_event, cliId, usedDirs) => suggestUnusedAccountDir(cliId, usedDirs));
  ipcMain.handle('account:inspect-dir', (_event, dir) => inspectAccountDir(dir));

  ipcMain.handle('history:list', (_event, accounts, projectFolder) => listSessionHistory(
    Array.isArray(accounts) ? accounts : [],
    typeof projectFolder === 'string' ? projectFolder : undefined,
  ));
  ipcMain.handle('history:delete', (_event, items) => deleteSessionHistory(Array.isArray(items) ? items : []));
  ipcMain.handle('usage:stats', (_event, accounts) => getUsageStats(accounts));
  ipcMain.handle('dashboard:stats', (_event, accounts) => getDashboardStats(accounts));

  ipcMain.on('system:set-stats-enabled', (_event, enabled: unknown) => {
    setSystemStatsEnabled(enabled !== false);
  });

  ipcMain.handle('window:is-maximized', () => getWindow()?.isMaximized() ?? false);
  // 窗口控件覆盖层与窗口底色随主题变色并持久化；只接受 #rrggbb 与合理的高度
  ipcMain.on('window:set-title-bar-overlay', (_event, opts: { color?: unknown; symbolColor?: unknown; height?: unknown; backgroundColor?: unknown; brightness?: unknown }) => {
    const hex = /^#[0-9a-f]{6}$/i;
    if (typeof opts?.color !== 'string' || !hex.test(opts.color) || typeof opts.symbolColor !== 'string' || !hex.test(opts.symbolColor)) return;
    const height = typeof opts.height === 'number' && opts.height >= 24 && opts.height <= 80 ? Math.round(opts.height) : 44;
    const backgroundColor = typeof opts.backgroundColor === 'string' && hex.test(opts.backgroundColor) ? opts.backgroundColor : undefined;
    const win = getWindow();
    // 只压暗当前窗口，持久化仍使用原始主题色。
    const brightness = typeof opts.brightness === 'number' && opts.brightness >= 0 && opts.brightness <= 1 ? opts.brightness : 1;
    const shade = (color: string) => brightness === 1 ? color : color.replace(/[0-9a-f]{2}/gi,
      channel => Math.round(parseInt(channel, 16) * brightness).toString(16).padStart(2, '0'));
    try { win?.setTitleBarOverlay({ color: shade(opts.color), symbolColor: shade(opts.symbolColor), height }); } catch {}
    if (backgroundColor) {
      try { win?.setBackgroundColor(backgroundColor); } catch {}
    }
    getWindowStateTracker()?.updateAppearance({ color: opts.color, symbolColor: opts.symbolColor, height, backgroundColor });
  });
}
