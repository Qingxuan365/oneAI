import { app, ipcMain } from 'electron';
import path from 'node:path';
import fs from 'node:fs';

// 工作区状态落盘：异步串行原子写入（先写临时文件再重命名），避免频繁阻塞主进程事件循环；退出前兜底同步落盘未完成的最新状态
function stateFile(): string {
  return path.join(app.getPath('userData'), 'workspace-state.json');
}

export function setupWorkspaceStore(): void {
  let pendingJson: string | null = null;
  let writing = false;
  // 最近收到的状态与已确认落盘的状态；退出兜底时据此判断是否还有未落盘的数据（含正在异步写入的那份）
  let latestJson: string | null = null;
  let persistedJson: string | null = null;
  // 退出兜底已同步写入最新状态后置位，此后仍在进行的异步写入不再重命名覆盖
  let finalized = false;
  let tmpSeq = 0;

  const flushAsync = async () => {
    if (writing) return;
    writing = true;
    try {
      while (pendingJson !== null) {
        const json = pendingJson;
        pendingJson = null;
        const file = stateFile();
        const tmp = `${file}.${process.pid}.${++tmpSeq}.tmp`;
        try {
          await fs.promises.mkdir(path.dirname(file), { recursive: true });
          await fs.promises.writeFile(tmp, json, 'utf-8');
          if (finalized) {
            await fs.promises.unlink(tmp).catch(() => {});
            return;
          }
          await fs.promises.rename(tmp, file);
          persistedJson = json;
        } catch (e) {
          await fs.promises.unlink(tmp).catch(() => {});
          console.error('[OneAI] 无法写入工作区状态文件:', e);
        }
      }
    } finally {
      writing = false;
    }
  };

  // before-quit 可能触发两次（第一次被推迟以等待终端收尾），每次都把尚未确认落盘的最新状态同步写入
  app.on('before-quit', () => {
    pendingJson = null;
    if (latestJson === null || latestJson === persistedJson) return;
    const json = latestJson;
    finalized = true;
    const file = stateFile();
    const tmp = `${file}.${process.pid}.quit.tmp`;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(tmp, json, 'utf-8');
      fs.renameSync(tmp, file);
      persistedJson = json;
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch {}
      console.error('[OneAI] 退出前写入工作区状态文件失败:', e);
    }
  });

  ipcMain.on('state:load', (event) => {
    try {
      event.returnValue = fs.readFileSync(stateFile(), 'utf-8');
    } catch {
      event.returnValue = null;
    }
  });

  ipcMain.on('state:save', (_event, json: unknown) => {
    if (typeof json !== 'string') return;
    latestJson = json;
    if (finalized) {
      // 退出收尾期间仍有新状态：直接交给下一次 before-quit 的同步兜底
      return;
    }
    pendingJson = json;
    void flushAsync();
  });
}
