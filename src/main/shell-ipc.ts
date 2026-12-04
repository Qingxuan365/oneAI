import { app, dialog, ipcMain, shell, type BrowserWindow } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { resolveConfigDir } from './account-env';
import { t } from './i18n';

/** 系统外壳 IPC：打开外部链接、在资源管理器中打开 / 定位，以及选择目录与保存日志的原生对话框 */
export function setupShell(getWindow: () => BrowserWindow | null): void {
  // 在系统默认浏览器中打开外部超链接
  ipcMain.handle('shell:open-external', async (_event, url: string) => {
    try {
      if (url && (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('mailto:'))) {
        await shell.openExternal(url);
        return true;
      }
    } catch (e) {
      console.error('[OneAI] Error opening external URL:', e);
    }
    return false;
  });

  // 在资源管理器中打开任务的工作目录；只接受已存在的文件夹
  ipcMain.handle('shell:open-directory', async (_event, dir: string) => {
    try {
      if (typeof dir === 'string' && (await fs.promises.stat(dir)).isDirectory()) {
        return (await shell.openPath(dir)) === '';
      }
    } catch {
      // 目录不存在或无法访问
    }
    return false;
  });

  // 在系统资源管理器中定位并选中指定文件或文件夹
  ipcMain.handle('shell:reveal-in-explorer', async (_event, targetPath: string) => {
    try {
      if (typeof targetPath === 'string' && targetPath.trim()) {
        const resolved = path.resolve(targetPath);
        await fs.promises.lstat(resolved);
        shell.showItemInFolder(resolved);
        return true;
      }
    } catch {}
    return false;
  });

  // 选择目录：从当前路径（不存在时取其上级，再不行取用户主目录）开始
  ipcMain.handle('workspace:select-directory', async (_event, currentPath?: string, customTitle?: string) => {
    const win = getWindow();
    if (!win) return null;
    const resolved = resolveConfigDir(currentPath);
    let defaultPath = app.getPath('home');
    if (resolved) {
      if (fs.existsSync(resolved)) {
        defaultPath = resolved;
      } else {
        const parent = path.dirname(resolved);
        if (parent && fs.existsSync(parent)) defaultPath = parent;
      }
    }
    const dialogTitle = typeof customTitle === 'string' && customTitle.trim() ? customTitle.trim() : t('选择工作目录');
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: dialogTitle,
      defaultPath,
      properties: ['openDirectory'],
    });
    return canceled ? null : filePaths[0] || null;
  });

  // 弹出保存文件对话框，将终端完整日志存盘
  ipcMain.handle('dialog:save-log-file', async (_event, { defaultName, content }: { defaultName: string; content: string }) => {
    try {
      const win = getWindow();
      if (!win) return { success: false, error: 'No main window' };
      const { canceled, filePath } = await dialog.showSaveDialog(win, {
        title: t('导出终端会话完整日志'),
        defaultPath: defaultName || `terminal-log-${Date.now()}.txt`,
        filters: [
          { name: t('Markdown 文档 (*.md)'), extensions: ['md'] },
          { name: t('文本文件 (*.txt)'), extensions: ['txt'] },
          { name: t('所有文件 (*.*)'), extensions: ['*'] },
        ],
      });
      if (canceled || !filePath) {
        return { success: false, canceled: true };
      }
      await fs.promises.writeFile(filePath, content, 'utf-8');
      return { success: true, filePath };
    } catch (e: any) {
      console.error('[OneAI] Error saving log file:', e);
      return { success: false, error: e?.message || String(e) };
    }
  });
}
