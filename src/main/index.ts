import { setupGitBrowse } from './git-browse';
import { app, BrowserWindow, ipcMain, shell, Menu, screen, session, Tray, type IpcMainEvent } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ptyManager } from './pty-manager';
import { quotaService } from './quota-service';
import { startSystemStats } from './system-stats';
import { setupGitBranch } from './git-branch';
import { setupGitWorktree } from './git-worktree';
import { setupGitCommit } from './git-commit';
import { setupGitConflicts } from './git-conflicts';
import { setupTaskSummary } from './task-summary';
import { setupTaskPrompts } from './task-prompts';
import { setupHandoffFiles } from './handoff-files';
import { cliInstallerService, setupCliInstaller } from './cli-installer';
import { setupCliUpdates } from './cli-updates';
import { setupWorkspaceStore } from './workspace-store';
import { registerMusicScheme, setupMusicLibrary } from './music-library';
import { registerMediaPreviewScheme, setupMediaPreview } from './media-preview';
import { registerHtmlPreviewScheme, setupHtmlPreview } from './html-preview';
import { setupFilePreview } from './file-preview';
import { setupDefinitionLocate } from './definition-locate';
import { setupProjectTree } from './project-tree';
import { setupProjectEntryOps } from './project-entry-ops';
import { setupProjectCreate } from './project-create';
import { setupProjectScripts } from './project-scripts';
import { setupRenderQueue } from './render-queue';
import { setupAnnotationFiles } from './annotation-files';
import { setupArtifactWatch } from './artifact-watch';
import { setupWritingCompare } from './writing-compare';
import { setupSubtitleEdit } from './subtitle-edit';
import { setupWritingExport } from './writing-export';
import { setupImageThumbnails } from './image-thumbnails';
import { registerBackgroundScheme, setupWorkspaceBackground } from './workspace-background';
import { bindWindowState, loadWindowState, WindowStateTracker } from './window-state';
import { t } from './i18n';
import { setupAppIpc } from './app-ipc';
import { setupTerminal } from './terminal-ipc';
import { setupQuota } from './quota-ipc';
import { cleanupPastedImages, setupClipboard } from './clipboard-ipc';
import { setupShell } from './shell-ipc';
import { setupActiveFileContext, shutdownActiveFileContext } from './active-file-context';
import { setupScreenshot } from './screenshot-ipc';
import { attachEditContextMenu } from './edit-context-menu';
import { startDiagnostics, timed, watchWindow } from './diagnostics';
import { setupUpdater } from './updater';

registerMusicScheme();
registerMediaPreviewScheme();
registerHtmlPreviewScheme();
registerBackgroundScheme();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 禁用硬件加速某些已知 Windows 终端闪烁问题（若需要可启用）
// app.disableHardwareAcceleration();

let mainWindow: BrowserWindow | null = null;
let windowStateTracker: WindowStateTracker | null = null;
let appQuitting = false;

function showMainWindow() {
  // 退出收尾期间（等待 PTY worker 结束）不再把窗口重新显示出来
  if (appQuitting || !mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

function createWindow() {
  const preloadCandidate = path.join(__dirname, '../preload/index.cjs');
  const preloadPath = fs.existsSync(preloadCandidate)
    ? preloadCandidate
    : path.resolve(__dirname, '../../src/preload/index.cjs');

  const iconCandidate = path.resolve(__dirname, '../../resources/icon.png');
  const appIcon = fs.existsSync(iconCandidate) ? iconCandidate : undefined;
  const initialWindow = loadWindowState();

  // 上次是最大化时，直接按所在屏幕工作区尺寸创建窗口，让首帧按最大化尺寸渲染；
  // 否则先按还原尺寸渲染再 maximize()，显示瞬间只有左上角一块还原尺寸的画面，其余区域空白
  const restoreBounds = {
    x: initialWindow.x ?? 0,
    y: initialWindow.y ?? 0,
    width: initialWindow.width,
    height: initialWindow.height,
  };
  const startBounds = initialWindow.isMaximized
    ? screen.getDisplayMatching(restoreBounds).workArea
    : initialWindow.x !== undefined && initialWindow.y !== undefined
      ? restoreBounds
      : { width: initialWindow.width, height: initialWindow.height };

  mainWindow = new BrowserWindow({
    ...startBounds,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: initialWindow.backgroundColor,
    title: 'OneAI',
    icon: appIcon,
    webPreferences: {
      preload: preloadPath,
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
    // 隐藏原生标题栏，由顶栏承担拖动与标题栏职责；窗口控件（最小化 / 最大化 / 关闭）以覆盖层显示在右上角，颜色由渲染进程随主题同步
    titleBarStyle: 'hidden',
    titleBarOverlay: initialWindow.titleBarOverlay,
    autoHideMenuBar: true,
  });

  windowStateTracker = bindWindowState(mainWindow, initialWindow);
  watchWindow(mainWindow);

  // 应用只有一个页面：文件拖到终端以外的区域时 Chromium 会把窗口导航到该文件，整个界面被替换。
  // 一律拦截页面跳转（重新加载不经过 will-navigate，不受影响），新窗口也不打开（链接由 shell:open-external 处理）
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  // 选中文字或在输入框里右键时弹出复制 / 粘贴菜单
  attachEditContextMenu(mainWindow.webContents);
  // 应用内不开新窗口；Markdown 预览里点击的 http(s) 外链交给系统浏览器打开
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });

  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:maximized-change', true));
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:maximized-change', false));

  ptyManager.setWindow(mainWindow);
  quotaService.setWindow(mainWindow);

  // 首帧渲染完成（ready-to-show）后再一次性显示窗口，彻底消除启动空框；
  // 常驻 PowerShell 系统资源采样、配额轮询与过期截图清理延后 800 ms 启动，让出冷启动期的 CPU 与磁盘开销
  let stopSystemStats: (() => void) | null = null;
  let bgStartupTimer: NodeJS.Timeout | null = null;
  let shown = false;
  const revealWindow = () => {
    if (shown || !mainWindow || mainWindow.isDestroyed()) return;
    shown = true;
    clearTimeout(showFallbackTimer);
    if (initialWindow.isMaximized) {
      mainWindow.maximize();
      // 窗口按工作区尺寸创建，首次取消最大化时恢复到上次保存的还原尺寸
      mainWindow.once('unmaximize', () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (initialWindow.x !== undefined && initialWindow.y !== undefined) mainWindow.setBounds(restoreBounds);
        else { mainWindow.setSize(restoreBounds.width, restoreBounds.height); mainWindow.center(); }
      });
    }
    mainWindow.show();
    bgStartupTimer = setTimeout(() => {
      bgStartupTimer = null;
      if (!mainWindow || mainWindow.isDestroyed()) return;
      timed('quota polling start', () => quotaService.startPolling(30000));
      stopSystemStats = timed('system stats start', () => startSystemStats(mainWindow!));
      void timed('pasted image cleanup start', () => cleanupPastedImages());
    }, 800);
  };
  const showFallbackTimer = setTimeout(revealWindow, 3000);
  mainWindow.once('ready-to-show', revealWindow);

  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    console.log(`[Renderer Log ${level}]: ${message} (${sourceId}:${line})`);
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[Renderer Failed Load] code=${errorCode}, desc=${errorDescription}, url=${validatedURL}`);
  });

  // 区分开发与生产环境加载路径
  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  // 渲染进程崩溃或被结束时自动重载界面：PTY 会话在主进程里继续运行，重载后 terminal:create 会接回现有会话与缓冲区。
  // 1 分钟内最多重载 3 次，避免页面一加载就崩溃时无限循环
  const rendererReloads: number[] = [];
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    const win = mainWindow;
    if (details.reason === 'clean-exit' || appQuitting || !win || win.isDestroyed()) return;
    const now = Date.now();
    while (rendererReloads.length > 0 && now - rendererReloads[0] > 60_000) rendererReloads.shift();
    if (rendererReloads.length >= 3) return;
    rendererReloads.push(now);
    setTimeout(() => {
      if (!win.isDestroyed() && !appQuitting) win.webContents.reload();
    }, 500);
  });

  // 由界面确认终端和编辑草稿的状态。
  let closeConfirmed = false;
  let closeRequested = false;
  mainWindow.webContents.on('did-start-loading', () => { closeRequested = false; });
  let quitFromTray = false;
  let tray: Tray | null = null;
  const setCloseToTray = (event: IpcMainEvent, enabled: unknown) => {
    if (process.platform !== 'win32' || event.sender !== mainWindow?.webContents || typeof enabled !== 'boolean') return;
    if (!enabled) {
      if (!tray) return;
      tray.destroy();
      tray = null;
      if (!mainWindow?.isVisible()) showMainWindow();
      return;
    }
    if (tray) return;
    try {
      tray = new Tray(path.resolve(__dirname, '../../resources/icon.ico'));
      tray.setToolTip('OneAI');
      tray.on('double-click', showMainWindow);
      tray.on('right-click', () => {
        tray?.popUpContextMenu(Menu.buildFromTemplate([{
          label: t('退出 OneAI'),
          click: () => {
            if (quitFromTray || !mainWindow || mainWindow.isDestroyed()) return;
            quitFromTray = true;
            mainWindow.close();
          },
        }]));
      });
    } catch (error) {
      tray?.destroy();
      tray = null;
      console.error('[OneAI] Failed to create the tray icon:', error);
    }
  };
  ipcMain.on('window:set-close-to-tray', setCloseToTray);
  ipcMain.removeAllListeners('window:confirm-close');
  ipcMain.on('window:confirm-close', () => {
    closeConfirmed = true;
    mainWindow?.close();
  });
  // 系统关机或注销时不拦截
  mainWindow.on('session-end', () => { closeConfirmed = true; });
  mainWindow.on('close', (event) => {
    const win = mainWindow;
    if (closeConfirmed || appQuitting || !win || win.webContents.isCrashed()) return;
    if (tray && !quitFromTray) {
      event.preventDefault();
      win.hide();
      return;
    }
    event.preventDefault();
    if (closeRequested) return;
    closeRequested = true;
    if (quitFromTray) showMainWindow();
    win.webContents.send('window:close-request', ptyManager.aliveCount());
  });
  ipcMain.removeAllListeners('window:cancel-close');
  ipcMain.on('window:cancel-close', () => {
    closeRequested = false;
    quitFromTray = false;
  });

  mainWindow.on('closed', () => {
    ipcMain.removeListener('window:set-close-to-tray', setCloseToTray);
    tray?.destroy();
    tray = null;
    clearTimeout(showFallbackTimer);
    if (bgStartupTimer) {
      clearTimeout(bgStartupTimer);
      bgStartupTimer = null;
    }
    windowStateTracker = null;
    mainWindow = null;
    stopSystemStats?.();
    stopSystemStats = null;
    quotaService.stopPolling();
    cliInstallerService.cancel();
    void ptyManager.destroyAll();
  });
}

// 注册 IPC 消息通道
function setupIPC() {
  setupWorkspaceStore();
  setupWorkspaceBackground(() => mainWindow);
  setupMusicLibrary(() => mainWindow);
  setupMediaPreview();
  setupHtmlPreview();
  setupFilePreview();
  setupDefinitionLocate();
  setupProjectTree();
  setupProjectEntryOps();
  setupProjectCreate();
  setupProjectScripts();
  setupRenderQueue();
  setupAnnotationFiles();
  setupArtifactWatch();
  setupWritingCompare();
  setupSubtitleEdit();
  setupWritingExport(() => mainWindow);
  setupImageThumbnails();
  setupGitBranch();
  setupGitWorktree();
  setupGitCommit();
  setupGitBrowse();
  setupGitConflicts();
  setupTaskSummary();
  setupTaskPrompts();
  setupHandoffFiles();
  setupCliInstaller(() => mainWindow);
  setupCliUpdates();
  setupUpdater(() => mainWindow, () => {
    appQuitting = true;
    cliInstallerService.cancel();
    return ptyManager.destroyAll();
  });
  setupAppIpc({ getWindow: () => mainWindow, getWindowStateTracker: () => windowStateTracker });
  setupActiveFileContext();
  setupTerminal();
  setupQuota();
  setupClipboard();
  setupScreenshot();
  setupShell(() => mainWindow);
}

// 只允许一个实例：第二个实例拿不到 localStorage 的数据库锁，会读到空设置而重新弹出首次引导（语言、主题都像被重置），
// 还会与第一个实例同时写工作区文件。再次启动时改为聚焦已有窗口
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showMainWindow);
}

app.whenReady().then(() => {
  if (!app.hasSingleInstanceLock()) return;
  startDiagnostics();
  // 去掉 Electron 默认菜单：它的 Ctrl+W 关窗、Ctrl+R 刷新与 CLI 常用键冲突，按 Alt 还会弹出菜单栏抢走焦点。
  // 开发模式保留，方便用 Ctrl+Shift+I 打开开发者工具。
  if (!process.env.VITE_DEV_SERVER_URL) Menu.setApplicationMenu(null);
  setupIPC();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

let ptyShutdownComplete = false;
app.on('before-quit', (event) => {
  appQuitting = true;
  // localStorage（设置、引导状态）由 Chromium 延迟写盘，退出前主动刷盘，避免最近的改动丢失
  try { session.defaultSession.flushStorageData(); } catch {}
  quotaService.stopPolling();
  if (ptyShutdownComplete) return;
  // PTY worker 需要约 1.5 秒收尾（并行结束进程树并等待 node-pty 排空）。先隐藏窗口并推迟退出，
  // 收尾期间主线程保持响应，完成后再真正退出，避免整个进程同步卡住
  event.preventDefault();
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.hide();
  }
  void ptyManager.destroyAll().finally(() => {
    shutdownActiveFileContext();
    ptyShutdownComplete = true;
    app.quit();
  });
});

app.on('window-all-closed', () => {
  quotaService.stopPolling();
  void ptyManager.destroyAll();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
