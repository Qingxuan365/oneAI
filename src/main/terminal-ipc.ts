import { ipcMain } from 'electron';
import { ptyManager } from './pty-manager';
import { quotaService } from './quota-service';

/** 终端会话 IPC：创建、读写、尺寸、结束、重启与当前任务；实际进程由 pty-manager 管理 */
export function setupTerminal(): void {
  ipcMain.handle('terminal:create', async (_event, options) => ptyManager.createSession(options));
  ipcMain.handle('terminal:get-buffer', async (_event, { id }) => ptyManager.getSessionBuffer(id));
  ipcMain.handle('terminal:get-snapshot', async (_event, { id }) => ptyManager.getSessionSnapshot(id));
  ipcMain.handle('terminal:shell-activity', (_event, ids: unknown) =>
    Array.isArray(ids) ? ptyManager.getSessionShellActivity(ids) : null);
  ipcMain.handle('terminal:ports', (_event, ids: unknown) =>
    Array.isArray(ids) ? ptyManager.getSessionPorts(ids.filter((id): id is string => typeof id === 'string').slice(0, 100)) : null);
  ipcMain.on('terminal:acknowledge', (_event, { id, seq }) => ptyManager.acknowledge(id, seq));
  ipcMain.handle('terminal:write', async (_event, { id, data }) => ptyManager.writeSession(id, data));
  ipcMain.handle('terminal:write-review', (_event, { id, data, seq } = {}) => ptyManager.writeReviewInput(id, data, seq));
  ipcMain.handle('terminal:resize', async (_event, { id, cols, rows }) => {
    ptyManager.resizeSession(id, cols, rows);
  });
  ipcMain.handle('terminal:kill', async (_event, { id }) => {
    ptyManager.killSession(id);
  });
  ipcMain.handle('terminal:restart', async (_event, payload) => {
    const { id, ...freshOptions } = payload || {};
    return ptyManager.restartSession(id, freshOptions);
  });
  ipcMain.handle('terminal:clear-buffer', async (_event, { id }) => {
    ptyManager.clearSessionBuffer(id);
    return true;
  });
  // 当前任务：PTY 输出优先级与额度轮询的当前 CLI 都跟随它
  ipcMain.on('terminal:set-active', (_event, id: unknown, cliId?: unknown) => {
    ptyManager.setActiveSession(typeof id === 'string' && id ? id : null);
    quotaService.setActiveCli(typeof cliId === 'string' && cliId ? cliId : null);
  });
}
